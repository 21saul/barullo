"""Dense closed outlines -> straight lines + cubic Beziers (Schneider's curve fitting).

Long segments of a ring stay as lines; every run of short ones between them is fitted with cubics whose end
tangents follow the neighbouring lines, so a fillet stays tangent to its edges. `tol` is the largest distance
allowed between a fitted curve and the dense points.
"""
import re
import numpy as np

LINE = 5.0     # a segment longer than this is a straight edge


def _bez(c, t):
    t = np.asarray(t)[:, None]
    return (1 - t) ** 3 * c[0] + 3 * (1 - t) ** 2 * t * c[1] + 3 * (1 - t) * t * t * c[2] + t ** 3 * c[3]


def _bez1(c, t):
    t = np.asarray(t)[:, None]
    return 3 * (1 - t) ** 2 * (c[1] - c[0]) + 6 * (1 - t) * t * (c[2] - c[1]) + 3 * t * t * (c[3] - c[2])


def _bez2(c, t):
    t = np.asarray(t)[:, None]
    return 6 * (1 - t) * (c[2] - 2 * c[1] + c[0]) + 6 * t * (c[3] - 2 * c[2] + c[1])


def _unit(v):
    n = np.linalg.norm(v)
    return v / n if n > 1e-12 else v


def _chord(d):
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(d, axis=0), axis=1))])
    return s / s[-1]


def _generate(d, u, t1, t2):
    a1, a2 = t1[None, :] * (3 * (1 - u) ** 2 * u)[:, None], t2[None, :] * (3 * (1 - u) * u * u)[:, None]
    C = np.array([[np.sum(a1 * a1), np.sum(a1 * a2)], [np.sum(a1 * a2), np.sum(a2 * a2)]])
    tmp = d - _bez(np.array([d[0], d[0], d[-1], d[-1]]), u)
    X = np.array([np.sum(a1 * tmp), np.sum(a2 * tmp)])
    det = C[0, 0] * C[1, 1] - C[0, 1] * C[1, 0]
    seg = np.linalg.norm(d[-1] - d[0])
    if abs(det) > 1e-12:
        al = (X[0] * C[1, 1] - X[1] * C[0, 1]) / det
        ar = (C[0, 0] * X[1] - C[1, 0] * X[0]) / det
    else:
        al = ar = seg / 3
    if al < 1e-6 * seg or ar < 1e-6 * seg:
        al = ar = seg / 3
    return np.array([d[0], d[0] + t1 * al, d[-1] + t2 * ar, d[-1]])


def _reparam(c, d, u):
    q, q1, q2 = _bez(c, u), _bez1(c, u), _bez2(c, u)
    num = np.sum((q - d) * q1, axis=1)
    den = np.sum(q1 * q1 + (q - d) * q2, axis=1)
    with np.errstate(divide="ignore", invalid="ignore"):
        nu = np.where(np.abs(den) > 1e-12, u - num / den, u)
    return np.clip(nu, 0, 1)


def _err(c, d, u):
    e = np.linalg.norm(_bez(c, u) - d, axis=1)
    i = int(np.argmax(e))
    return e[i], i


def fit(d, t1, t2, tol, out):
    if len(d) == 2:
        dist = np.linalg.norm(d[1] - d[0]) / 3
        out.append(np.array([d[0], d[0] + t1 * dist, d[1] + t2 * dist, d[1]]))
        return
    u = _chord(d)
    c = _generate(d, u, t1, t2)
    e, split = _err(c, d, u)
    if e < tol:
        out.append(c)
        return
    if e < tol * 8:
        for _ in range(30):
            u = _reparam(c, d, u)
            c = _generate(d, u, t1, t2)
            e, split = _err(c, d, u)
            if e < tol:
                out.append(c)
                return
    split = min(max(split, 1), len(d) - 2)
    tc = _unit(d[split - 1] - d[split + 1])
    fit(d[:split + 1], t1, tc, tol, out)
    fit(d[split:], -tc, t2, tol, out)


def ring_to_path(coords, tol=0.12, nd=2):
    """One closed ring (list of (x, y)) -> SVG path data made of M, L, C and Z."""
    p = np.asarray(coords, float)
    if np.allclose(p[0], p[-1]):
        p = p[:-1]
    n = len(p)
    is_line = np.linalg.norm(np.roll(p, -1, axis=0) - p, axis=1) > LINE     # segment i: p[i] -> p[i+1]
    start = int(np.argmax(is_line)) if is_line.any() else 0                 # begin on a line: no run wraps
    p, is_line = np.roll(p, -start, axis=0), np.roll(is_line, -start)
    f = lambda v: f"{v[0]:.{nd}f} {v[1]:.{nd}f}"
    cmds = [f"M{f(p[0])}"]
    i = 0
    while i < n:
        if is_line[i]:
            if i + 1 < n:
                cmds.append(f"L{f(p[i + 1])}")
            i += 1
            continue
        k = i
        while k < n and not is_line[k]:
            k += 1
        run = p[i:k + 1] if k < n else np.vstack([p[i:], p[:1]])
        prev = p[i] - p[i - 1] if is_line[i - 1] else run[1] - run[0]
        nxt = p[(k + 1) % n] - p[k % n] if is_line[k % n] else run[-1] - run[-2]
        segs = []
        fit(run, _unit(prev), -_unit(nxt), tol, segs)
        cmds += [f"C{f(c[1])} {f(c[2])} {f(c[3])}" for c in segs]
        i = k
    return " ".join(cmds) + " Z"


def sample_path(d, per=24):
    """A path made of M/L/C/Z back to dense rings (to check the fit)."""
    toks = re.findall(r"[MLCZ]|-?[\d.]+", d)
    rings, cur, i = [], [], 0
    while i < len(toks):
        t = toks[i]
        if t == "M":
            cur = [np.array([float(toks[i + 1]), float(toks[i + 2])])]
            i += 3
        elif t == "L":
            cur.append(np.array([float(toks[i + 1]), float(toks[i + 2])]))
            i += 3
        elif t == "C":
            c = np.array([cur[-1]] + [[float(toks[i + 1 + 2 * k]), float(toks[i + 2 + 2 * k])] for k in range(3)])
            cur.extend(_bez(c, np.linspace(0, 1, per + 1)[1:]))
            i += 7
        else:
            rings.append(np.array(cur))
            i += 1
    return rings