"""Search the rug's place and size, and both lanterns', so nothing covers anything (projection = riad2.py's camera)."""
import json, sys, itertools
import numpy as np
from PIL import Image, ImageDraw

m = json.load(open(sys.argv[1]))
ORTHO, ASP = float(sys.argv[2]), float(sys.argv[3])
TGT = np.array([3.45, 3.75, 1.5])
d = np.array([1.0, -0.85, 0.82]); d /= np.linalg.norm(d)
f = -d
r = np.cross(f, [0, 0, 1]); r /= np.linalg.norm(r)
u = np.cross(r, f)
W, Hh = ORTHO, ORTHO / ASP


def proj(P):
    v = np.asarray(P, float) - TGT
    return (0.5 + v @ r / W, 0.5 - v @ u / Hh)


def rugquad(rx, ry, rw):
    rd = rw * 1600 / 3360
    # rotated 90 deg: long side along world y
    return [proj((rx + sx * rd / 2, ry + sy * rw / 2, 0.012)) for sx, sy in ((1, -1), (1, 1), (-1, 1), (-1, -1))]


print("check projection:", [tuple(round(c, 4) for c in p) for p in rugquad(3.9, 3.85, 3.5)], "vs", m["rug"])
PW, PH = 1680, 800


def mask(polys):
    im = Image.new("L", (PW, PH), 0)
    dr = ImageDraw.Draw(im)
    for poly in polys:
        dr.polygon([(x * PW, y * PH) for x, y in poly], fill=255)
    return np.asarray(im) > 0


fixed = {g: mask(p) for g, p in m["hulls"].items() if g not in ("rug", "lantern_l0", "lantern_l1") and p}
front = np.zeros((PH, PW), bool)
for g, k in fixed.items():
    front |= k


def lantern_box(x, y, zb, R, h, hanging):
    """Hull of a lantern: body + finial (+ stand to the floor when standing)."""
    zs = (zb - 0.16, zb + h + 0.3) if hanging else (0.0, zb + h + 0.3)
    pts = [proj((x + dx, y + dy, z)) for dx in (-R, R) for dy in (-R, R) for z in zs]
    from scipy.spatial import ConvexHull
    pts = np.array(pts)
    hh = ConvexHull(pts)
    return [pts[i].tolist() for i in hh.vertices]


best = []
for rx, ry, rw in itertools.product(np.arange(2.4, 3.21, 0.1), np.arange(3.4, 4.21, 0.1), (2.6, 2.8, 3.0)):
    rq = mask([rugquad(rx, ry, rw)])
    cov = (rq & front).sum() / rq.sum()
    # physical clearance: booth front x 1.53 (+0.35), vitrine y 6.15, lounge (poufs to y ~2.1)
    rd = rw * 1600 / 3360
    if rx - rd / 2 < 1.53 + 0.35 or ry + rw / 2 > 6.0 or ry - rw / 2 < 2.15:
        continue
    best.append((round(cov * 100, 2), round(rx, 2), round(ry, 2), rw))
best.sort(key=lambda t: (t[0], -t[3]))
print("rug: covered %, rx, ry, rw")
for b in best[:12]:
    print("  ", b)
json.dump(best[:12], open("place_rug.json", "w"))
