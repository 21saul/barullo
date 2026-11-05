"""Invitación Prado v3: una piscina pequeña en el césped del cartel, con el emblema de Barullo hecho flotador
(estrella roja hinchable con el hueco del emblema) y una bola de discoteca flotando en el hueco, que lanza puntos de
luz al agua, al bordillo y a la hierba. Todo por código (numpy), con la luz del cartel: sol arriba a la izquierda.

  fondo-piscina.webp   el anverso entero (césped + piscina + flotador + bola + confeti), a 4x, sin textos
  piscina.json         posiciones en px CSS para maquetar encima

python prado_piscina.py [rapido]     (rapido = media resolución para probar)
Memoria: el PC principal renderiza el cartel con la iGPU (RAM compartida); todo va en float32 y por regiones.
"""
import json, math, sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import prado_assets as PA                                            # noqa: E402
from prado_assets import lin, srgb, parse_path, OUT                  # noqa: E402

F32 = np.float32
W, H = 529, 189                                                      # px CSS (140 x 50 mm)
SS = 6                                                               # px de cálculo por px CSS
EXPORT = 4
X0 = 196                                                             # región calculada: de x = 196 al borde derecho
FAST = "rapido" in sys.argv
if FAST:
    SS = 3

Lsun = np.array([-0.42, -0.58, 0.70]); Lsun /= np.linalg.norm(Lsun)
HV = Lsun + np.array([0, 0, 1.0]); HV /= np.linalg.norm(HV)
SKY = lin((226, 229, 252)); SUN = lin((255, 248, 238))
ETA = 1 / 1.333
DEPTH = 22.0                                                         # fondo de la piscina bajo el agua (px CSS)

POOL = dict(cx=482.0, cy=94.5, a=108.0, b=74.5, n=3.3)               # borde del agua (superelipse)
COP = 9.0                                                            # ancho del bordillo
Z_COP, Z_GRASS = 3.0, 2.2                                            # alturas sobre el agua (px CSS)
FLOAT = dict(cx=462.0, cy=95.0, size=122.0, rot=11.0, hole=0.62, z=7.0)
BALL = dict(cx=462.3, cy=94.6, r=20.5, tile=2.3, tilt=(-0.42, -0.30))


# ------------------------------------------------------------------ utilidades

def grid(x0=X0, x1=W, y0=0, y1=H, ss=None):
    ss = ss or SS
    x = (np.arange(int((x1 - x0) * ss), dtype=F32) + 0.5) / ss + x0
    y = (np.arange(int((y1 - y0) * ss), dtype=F32) + 0.5) / ss + y0
    return np.meshgrid(x, y)


def nrm(v):
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


def normals_px(h):
    """Normales de un mapa de alturas en px de cálculo."""
    gy, gx = np.gradient(h)
    n = np.dstack([-gx, -gy, np.ones_like(h)]).astype(F32)
    return nrm(n)


def smooth_mask(sdf_css):
    """Cobertura con antialias a partir de una distancia con signo en px CSS (negativa dentro)."""
    return np.clip(0.5 - sdf_css * SS, 0, 1).astype(F32)


def hash01(i, j, seed=0):
    i = i.astype(np.int64); j = j.astype(np.int64)
    h = (i * 73856093) ^ (j * 19349663) ^ (seed * 83492791)
    h = (h ^ (h >> 13)) * 1274126177
    return ((h ^ (h >> 16)) & 0xFFFF).astype(F32) / 65535.0


def fbm(shape, scale_px, seed, octaves=3):
    rng = np.random.default_rng(seed)
    out = np.zeros(shape, F32); amp = 1.0; tot = 0
    for o in range(octaves):
        out += amp * ndi.gaussian_filter(rng.standard_normal(shape).astype(F32), scale_px / 2 ** o)
        tot += amp; amp *= 0.5
    out /= np.abs(out).max() + 1e-6
    return out


def sky_env(r, clouds=True, sun=1.0):
    """Cielo para reflejos de espejo: azul del espejo del cartel, nubes de algodón y el sol."""
    rz = np.clip(r[..., 2], -1, 1)
    t = np.clip(rz, 0, 1)[..., None] ** 0.7
    col = lin((226, 231, 246)) * (1 - t) + lin((128, 168, 236)) * t
    if clouds:
        u = r[..., 0] / np.maximum(rz, 0.08); v = r[..., 1] / np.maximum(rz, 0.08)
        c = (np.sin(u * 2.1 + 0.7) * np.sin(v * 1.7 - 0.4) + 0.6 * np.sin(u * 4.3 - v * 3.1 + 1.3)
             + 0.35 * np.sin(u * 9.1 + v * 7.7)) / 1.95
        c = np.clip((c + 0.05) / 0.45, 0, 1) ** 1.3 * np.clip(rz * 3, 0, 1)
        col = col * (1 - c[..., None] * 0.85) + lin((252, 252, 254)) * (c[..., None] * 0.85)
    cosg = np.clip(r @ Lsun, -1, 1)
    ang = np.arccos(cosg)
    col = col + SUN * (sun * (28.0 * np.exp(-(ang / 0.030) ** 2) + 1.4 * np.exp(-(ang / 0.14) ** 2)))[..., None]
    return col.astype(F32)


def save_rgb_export(rgb, path, ss=None, quality=94):
    ss = ss or SS
    im = Image.fromarray((np.clip(rgb, 0, 1) * 255 + 0.5).astype(np.uint8), "RGB")
    w, h = im.size
    im = im.resize((round(w * EXPORT / ss), round(h * EXPORT / ss)), Image.LANCZOS)
    if str(path).endswith(".webp"):
        im.save(path, quality=quality, method=6)
    else:
        im.save(path, optimize=True)
    return im.size


# ------------------------------------------------------------------ geometría de la piscina

def pool_fields(xx, yy):
    p = POOL
    f = (np.abs(xx - p["cx"]) / p["a"]) ** p["n"] + (np.abs(yy - p["cy"]) / p["b"]) ** p["n"]
    inside = f < 1
    d_in, (iy, ix) = ndi.distance_transform_edt(~inside, return_indices=True)    # fuera: distancia al agua
    d_w = ndi.distance_transform_edt(inside)                                       # dentro: distancia a la pared
    sdf = np.where(inside, -d_w, d_in).astype(F32) / SS
    sdf = ndi.gaussian_filter(sdf, 0.6).astype(F32)
    # parámetro de longitud de arco del punto de borde más cercano (para las juntas del bordillo)
    bx, by = xx[iy, ix], yy[iy, ix]
    phi = np.arctan2(by - p["cy"], bx - p["cx"])
    tt = np.linspace(-math.pi, math.pi, 4097)
    ct, st = np.cos(tt), np.sin(tt)
    px = p["cx"] + p["a"] * np.sign(ct) * np.abs(ct) ** (2 / p["n"])
    py = p["cy"] + p["b"] * np.sign(st) * np.abs(st) ** (2 / p["n"])
    seg = np.hypot(np.diff(px), np.diff(py))
    s_cum = np.concatenate([[0], np.cumsum(seg)])
    phis = np.arctan2(py - p["cy"], px - p["cx"])
    order = np.argsort(phis)
    s_arc = np.interp(phi, phis[order], s_cum[order]).astype(F32)
    return sdf, s_arc


# ------------------------------------------------------------------ flotador: el emblema hecho estrella hinchable

def emblem_star(cx, cy, size, rot_deg, scale=1.0):
    """Contorno exterior de la estrella de public/media/brand/emblema.svg en px CSS (centro, punta a punta, giro)."""
    import re
    src = (PA.REPO / "public/media/brand/emblema.svg").read_text(encoding="utf-8")
    d1 = re.findall(r'\sd="([^"]+)"', src)[1]
    P = np.array(parse_path(d1)[0], float)
    P = P - np.array([489.0, 470.0])
    k = size / 2 / 451.13 * scale
    a = math.radians(rot_deg)
    R = np.array([[math.cos(a), -math.sin(a)], [math.sin(a), math.cos(a)]])
    return (P * k) @ R.T + np.array([cx, cy])


def poly_sdf(xx, yy, P):
    """Distancia con signo a un polígono cerrado (negativa dentro), en las unidades de xx, yy."""
    d2 = np.full(xx.shape, np.inf, F32)
    sign = np.ones(xx.shape, F32)
    N = len(P)
    for i in range(N):
        ax, ay = P[i]; bx, by = P[(i + 1) % N]
        ex, ey = bx - ax, by - ay
        wx, wy = xx - ax, yy - ay
        t = np.clip((wx * ex + wy * ey) / (ex * ex + ey * ey), 0, 1)
        dx, dy = wx - ex * t, wy - ey * t
        d2 = np.minimum(d2, dx * dx + dy * dy)
        c1 = yy >= ay; c2 = yy < by; c3 = ex * wy > ey * wx
        flip = (c1 & c2 & c3) | (~c1 & ~c2 & ~c3)
        sign = np.where(flip, -sign, sign)
    return (sign * np.sqrt(d2)).astype(F32)


def float_geometry(xx, yy):
    """Mapa de alturas (px CSS sobre el agua) del flotador, su máscara y datos para sombrear.
    Tubo de vinilo: pestaña soldada de 0,8 px en los dos cantos, tubo redondo, puntas algo más hinchadas,
    arrugas en las esquinas entrantes y una válvula blanca."""
    f = FLOAT
    Po = emblem_star(f["cx"], f["cy"], f["size"], f["rot"])
    Pi = emblem_star(f["cx"], f["cy"], f["size"], f["rot"], scale=f["hole"])
    so = poly_sdf(xx, yy, Po)
    si = poly_sdf(xx, yy, Pi)
    band_sdf = np.maximum(so, -si)                                    # <0 dentro del tubo
    d = -band_sdf                                                     # distancia al canto más cercano (dentro)
    half = (1 - f["hole"]) * 0.70711 * f["size"] / 2 / 2              # medio ancho del tubo
    # mínimo suave de las distancias a las 32 aristas: el lomo dobla las esquinas redondo, como un tubo inflado
    k = 1.7
    acc = np.zeros_like(d)
    for P in (Po, Pi):
        for i in range(len(P)):
            ax, ay = P[i]; bx, by = P[(i + 1) % len(P)]
            ex, ey = bx - ax, by - ay
            wx, wy = xx - ax, yy - ay
            tt = np.clip((wx * ex + wy * ey) / (ex * ex + ey * ey), 0, 1)
            acc += np.exp(-np.hypot(wx - ex * tt, wy - ey * tt) / k)
    dsm = np.clip(-k * np.log(np.maximum(acc, 1e-30)), 0, None)
    dsm = np.minimum(dsm, d)
    FL = 0.8
    hw = half - FL
    u = np.clip((dsm - FL) / hw, 0, 1.8)
    Ht = f["z"]; Hm = 2.4
    prof = np.sqrt(np.clip(1 - (1 - np.minimum(u, 1)) ** 2, 0, 1)) ** 0.85 + 0.16 * np.clip(u - 1, 0, 0.8)
    h = Hm + (Ht - Hm) * prof
    h = np.where(d < FL, Hm - 0.25 + 0.25 * np.clip(d / FL, 0, 1), h)
    # arrugas en las esquinas entrantes del tubo: valles del contorno exterior y puntas del hueco
    rng = np.random.default_rng(21)
    corners = []
    for P, sgn in ((Po, 1), (Pi, -1)):
        c = np.array([f["cx"], f["cy"]])
        rad = np.hypot(*(P - c).T)
        idx = np.argsort(rad)[:8] if sgn == 1 else np.argsort(rad)[-8:]   # valles fuera, puntas dentro
        for i in idx:
            v = P[i]; inward = (c - v) * sgn; inward /= np.linalg.norm(inward)
            corners.append((v, inward))
    wr = np.zeros_like(h)
    for v, dirv in corners:
        for k in range(3):
            ang = rng.normal(0, 0.45)
            ca, sa = math.cos(ang), math.sin(ang)
            dvec = np.array([dirv[0] * ca - dirv[1] * sa, dirv[0] * sa + dirv[1] * ca])
            rx, ry = xx - v[0], yy - v[1]
            along = rx * dvec[0] + ry * dvec[1]
            perp = -rx * dvec[1] + ry * dvec[0]
            Lc = rng.uniform(2.5, 5.0)
            m = np.exp(-(perp / 0.32) ** 2) * np.clip(along / 0.8, 0, 1) * np.exp(-np.clip(along, 0, None) / Lc)
            wr += rng.uniform(0.18, 0.32) * m
    h = h + wr * (d > FL)
    # válvula: disco blanco con tapón, en el tramo de abajo a la derecha
    ang = math.radians(f["rot"] + 33.0)
    rv = f["size"] / 2 * (1 + f["hole"]) / 2 * 0.80
    vx, vy = f["cx"] + rv * math.cos(ang), f["cy"] + rv * math.sin(ang)
    rr = np.hypot(xx - vx, yy - vy)
    base_v = np.clip((1.95 - rr) / 0.25, 0, 1)
    cap_v = np.clip((1.05 - rr) / 0.2, 0, 1)
    h = h + 0.45 * base_v * np.sqrt(np.clip(1 - (rr / 1.95) ** 2, 0, 1)) + 0.75 * cap_v
    cover = smooth_mask(band_sdf)
    h = np.where(cover > 0, h, 0).astype(F32)
    hs = ndi.gaussian_filter(h, 0.22 * SS).astype(F32)
    hs = np.where(cover > 0, hs, 0)
    return dict(h=hs, cover=cover, d=d.astype(F32), half=half, valve=(base_v > 0.2).astype(F32), vxy=(vx, vy),
                so=so, si=si, Po=Po, Pi=Pi)


# ------------------------------------------------------------------ bola de discoteca

def rot_to(axis):
    """Matriz que lleva el eje z local a axis."""
    a = np.asarray(axis, float); a /= np.linalg.norm(a)
    z = np.array([0, 0, 1.0])
    v = np.cross(z, a); s = np.linalg.norm(v); c = z @ a
    if s < 1e-9:
        return np.eye(3)
    vx = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + vx + vx @ vx * ((1 - c) / s ** 2)


def ball_tiles(xx, yy):
    """Teselas de la bola vistas desde arriba: id de tesela por píxel, normal de cada tesela (con su pequeño desvío),
    distancia a la junta y cobertura."""
    b = BALL
    R = b["r"]
    dx, dy = (xx - b["cx"]) / R, (yy - b["cy"]) / R
    rr = dx * dx + dy * dy
    cover = np.clip((1 - np.sqrt(rr)) * R * SS + 0.5, 0, 1).astype(F32)
    nz = np.sqrt(np.clip(1 - rr, 0, 1))
    n = np.dstack([dx, dy, nz]).astype(F32)
    M = rot_to([b["tilt"][0], b["tilt"][1], 1.0]).astype(F32)
    nl = n @ M                                                        # a coordenadas locales (M ortogonal)
    lat = np.arcsin(np.clip(nl[..., 2], -1, 1)); lon = np.arctan2(nl[..., 1], nl[..., 0])
    dl = b["tile"] / R
    i = np.floor((lat + math.pi / 2) / dl)
    latc = -math.pi / 2 + (i + 0.5) * dl
    Ni = np.maximum(1, np.round(2 * math.pi * np.cos(latc) / dl))
    dlon = 2 * math.pi / Ni
    j = np.floor((lon + math.pi) / dlon)
    lonc = -math.pi + (j + 0.5) * dlon
    fl = (lat + math.pi / 2) / dl - i
    fo = (lon + math.pi) / dlon - j
    e_lat = np.minimum(fl, 1 - fl) * dl * R
    e_lon = np.minimum(fo, 1 - fo) * dlon * R * np.cos(lat)
    edge = np.minimum(e_lat, e_lon).astype(F32)                       # px CSS hasta la junta
    key = (i * 4096 + j).astype(np.int64)
    return dict(key=key, latc=latc, lonc=lonc, i=i, j=j, M=M, cover=cover, edge=edge, nz=nz.astype(F32))


def tile_normals(keys, latc, lonc, M, seed=5):
    """Normal (mundo) de cada tesela única, con un desvío aleatorio de hasta ~2 grados."""
    nl = np.stack([np.cos(latc) * np.cos(lonc), np.cos(latc) * np.sin(lonc), np.sin(latc)], -1)
    n = nl @ M.T
    ii = (keys // 4096).astype(np.int64); jj = (keys % 4096).astype(np.int64)
    jit = np.stack([hash01(ii, jj, seed), hash01(ii, jj, seed + 1), hash01(ii, jj, seed + 2)], -1) - 0.5
    n = n + 0.07 * jit
    return nrm(n.astype(F32))


# ------------------------------------------------------------------ agua: olas, sombras, cáusticas

_rng = np.random.default_rng(42)
WAVES = []
for _k in range(14):
    _lam = float(_rng.uniform(6.5, 15.0)); _ang = float(_rng.normal(0.5, 1.0))
    WAVES.append((2 * math.pi / _lam * math.cos(_ang), 2 * math.pi / _lam * math.sin(_ang),
                  0.0165 * _lam * float(_rng.uniform(0.55, 1.0)), float(_rng.uniform(0, 2 * math.pi))))


def wave_slopes(x, y, amp=1.0):
    hx = np.zeros_like(x); hy = np.zeros_like(x)
    for kx, ky, A, ph in WAVES:
        c = np.cos(kx * x + ky * y + ph) * (A * amp)
        hx += c * kx; hy += c * ky
    return hx, hy


def refract(i, n, eta=ETA):
    """i: dirección incidente (unitaria, hacia la superficie), n: normal hacia arriba."""
    cosi = -(i * n).sum(-1, keepdims=True)
    k = 1 - eta ** 2 * (1 - cosi ** 2)
    return eta * i + (eta * cosi - np.sqrt(np.clip(k, 0, None))) * n


def slopes_to_n(hx, hy):
    return nrm(np.stack([-hx, -hy, np.ones_like(hx)], -1).astype(F32))


def heightfield_shadow(Hs, extra=0.05):
    """1 donde el sol queda tapado por el propio mapa de alturas (px CSS), rayos hacia arriba a la izquierda."""
    dl = Lsun[:2] / np.linalg.norm(Lsun[:2]); tanE = Lsun[2] / np.linalg.norm(Lsun[:2])
    smax = float(Hs.max() - Hs.min()) / tanE + 0.5
    sh = np.zeros(Hs.shape, bool)
    s = 0.35
    while s <= smax:
        shf = ndi.shift(Hs, (-dl[1] * s * SS, -dl[0] * s * SS), order=1, mode="nearest")
        sh |= shf > Hs + s * tanE + extra
        s += 0.35
    return sh


def splat(img, x, y, w, x0, y0, res):
    """Suma bilineal de pesos w en img (rejilla de res celdas por px CSS con origen en x0, y0)."""
    gx = (x - x0) * res - 0.5; gy = (y - y0) * res - 0.5
    ix = np.floor(gx).astype(np.int64); iy = np.floor(gy).astype(np.int64)
    fx = (gx - ix).astype(F32); fy = (gy - iy).astype(F32)
    Hh, Ww = img.shape
    for ox, oy, ww in ((0, 0, (1 - fx) * (1 - fy)), (1, 0, fx * (1 - fy)), (0, 1, (1 - fx) * fy), (1, 1, fx * fy)):
        jx, jy = ix + ox, iy + oy
        ok = (jx >= 0) & (jx < Ww) & (jy >= 0) & (jy < Hh)
        img += np.bincount(jy[ok] * Ww + jx[ok], weights=(w * ww)[ok], minlength=Hh * Ww).reshape(Hh, Ww).astype(F32)


def sample(arr, x, y, x0=X0, y0=0.0, res=None, order=1, mode="nearest"):
    res = res or SS
    return ndi.map_coordinates(arr, [(y - y0) * res - 0.5, (x - x0) * res - 0.5], order=order, mode=mode)


def floor_albedo(xf, yf):
    """Gresite de 2,5 px CSS con junta clara: casi todo aguamarina, alguna más oscura, alguna blanca."""
    T = 2.5
    i = np.floor(xf / T); j = np.floor(yf / T)
    fx = xf / T - i; fy = yf / T - j
    e = np.minimum(np.minimum(fx, 1 - fx), np.minimum(fy, 1 - fy)) * T
    grout = np.clip((0.24 - e) / 0.12, 0, 1)[..., None]
    hsh = hash01(i, j, 3)
    c0 = lin((150, 226, 226)); c1 = lin((116, 206, 218)); c2 = lin((204, 240, 236)); c3 = lin((82, 176, 204))
    col = np.where((hsh < 0.20)[..., None], c1, c0)
    col = np.where(((hsh > 0.88) & (hsh < 0.95))[..., None], c2, col)
    col = np.where((hsh >= 0.95)[..., None], c3, col)
    col = col * (0.94 + 0.12 * hash01(i, j, 9))[..., None]
    gcol = lin((214, 230, 230))
    return (col * (1 - grout) + gcol * grout).astype(F32)


# ------------------------------------------------------------------ rayos por la escena (reflejos de la bola)

def march(p, r, Hs, hmax, max_len=280.0, step=0.3):
    """Avanza rayos (N,3) por el mapa de alturas hasta tocarlo. Devuelve (tocado, punto)."""
    pos = p.astype(np.float64).copy(); r = r.astype(np.float64)
    N = len(p)
    alive = np.ones(N, bool); hit = np.zeros(N, bool); hp = np.zeros((N, 3))
    for _ in range(int(max_len / step)):
        idx = np.nonzero(alive)[0]
        if not len(idx):
            break
        pos[idx] += r[idx] * step
        hz = sample(Hs, pos[idx, 0], pos[idx, 1])
        nh = pos[idx, 2] <= hz
        hit[idx[nh]] = True; hp[idx[nh]] = pos[idx[nh]]; alive[idx[nh]] = False
        q = idx[~nh]
        out = (pos[q, 0] < X0) | (pos[q, 0] > W) | (pos[q, 1] < 0) | (pos[q, 1] > H) | ((r[q, 2] > 0) & (pos[q, 2] > hmax))
        alive[q[out]] = False
    return hit, hp


def draw_spot(img, cx, cy, ux, uy, a_par, a_perp, val, x0=X0, y0=0.0):
    """Mancha de luz elíptica (borde casi duro, como el sol en una tesela de espejo) sumada a img (rejilla SS)."""
    rad = a_par + 1.0
    i0 = max(int((cy - rad - y0) * SS), 0); i1 = min(int((cy + rad - y0) * SS) + 1, img.shape[0])
    j0 = max(int((cx - rad - x0) * SS), 0); j1 = min(int((cx + rad - x0) * SS) + 1, img.shape[1])
    if i0 >= i1 or j0 >= j1:
        return
    yy = (np.arange(i0, i1, dtype=F32)[:, None] + 0.5) / SS + y0 - cy
    xx = (np.arange(j0, j1, dtype=F32)[None, :] + 0.5) / SS + x0 - cx
    dp = xx * ux + yy * uy; dq = -xx * uy + yy * ux
    q = (dp / a_par) ** 2 + (dq / a_perp) ** 2
    img[i0:i1, j0:j1] += (val * np.exp(-q ** 2.2)).astype(F32)


# ------------------------------------------------------------------ escena

def scene():
    xx, yy = grid()
    NYr, NXr = xx.shape
    src = Image.open(OUT / "fondo-anverso.webp").convert("RGB")
    kx, ky = src.width / W, src.height / H
    lawn = src.resize((NXr, NYr), Image.LANCZOS, box=(X0 * kx, 0, src.width, src.height))
    lawn = lin(np.asarray(lawn)).astype(F32)

    sdf, s_arc = pool_fields(xx, yy)
    water = smooth_mask(sdf)
    inner_cop = smooth_mask(sdf - COP)
    coping = np.clip(inner_cop - water, 0, 1)
    print("piscina ok")

    # bordillo: canto romo hacia el agua, junta cada 15 px, textura de piedra
    t = np.clip(sdf, 0, None)
    rb = 2.6
    hc = np.where(t < rb, Z_COP - rb + np.sqrt(np.clip(rb ** 2 - (rb - t) ** 2, 0, None)), Z_COP)
    hc = hc - 0.8 * (1 - np.sqrt(np.clip(1 - np.clip((t - (COP - 1.0)) / 1.0, 0, 1) ** 2, 0, 1)))
    BL = 15.0
    sj = np.mod(s_arc, BL); dj = np.minimum(sj, BL - sj)
    hc = hc - 0.30 * np.exp(-(dj / 0.26) ** 2) * (t > 0.3)
    stone = fbm(xx.shape, 0.9 * SS, 4)
    hc = (hc + 0.025 * stone).astype(F32)
    Hs = np.where(sdf < 0, 0.0, np.where(sdf < COP, hc, Z_GRASS)).astype(F32)

    # flotador y bola en la caja de la piscina
    bx0, bx1, by0, by1 = 370, W, 4, 186
    sl = (slice(int(by0 * SS), int(by1 * SS)), slice(int((bx0 - X0) * SS), int((bx1 - X0) * SS)))
    fx, fy = xx[sl], yy[sl]
    fl = float_geometry(fx, fy)
    fcover = np.zeros_like(xx); fcover[sl] = fl["cover"]
    fh = np.zeros_like(xx); fh[sl] = fl["h"]
    bt = ball_tiles(fx, fy)
    bcover = np.zeros_like(xx); bcover[sl] = bt["cover"]
    bz = np.zeros_like(xx); bz[sl] = BALL["r"] * bt["nz"] * (bt["cover"] > 0)
    Hs_nb = np.maximum(Hs, np.where(fcover > 0.5, fh, 0)).astype(F32)       # sin la bola (para sus rayos)
    Hs_all = np.maximum(Hs_nb, bz).astype(F32)
    print("flotador y bola ok")

    sh = heightfield_shadow(Hs_all)
    shf = ndi.gaussian_filter(sh.astype(F32), 0.45 * SS).astype(F32)
    print("sombras ok")
    return locals()


SIG = np.array([0.0165, 0.0031, 0.0042], F32)                        # absorción del agua por px CSS (R, G, B)
SCAT = lin((14, 104, 116)).astype(F32) * 0.40                          # luz que el agua devuelve (turquesa)


def disco_spots(d):
    """Puntos de luz: el sol reflejado por cada tesela de la bola. Devuelve (en superficies, en el fondo)."""
    bt, sl = d["bt"], d["sl"]
    R = BALL["r"]; dl = BALL["tile"] / R
    # todas las teselas de la mitad de arriba (también las que no se ven de frente), no solo las del recorte
    allk = []
    for i in range(int(math.pi / dl) + 1):
        lc = -math.pi / 2 + (i + 0.5) * dl
        n_i = max(1, round(2 * math.pi * math.cos(lc) / dl))
        for j in range(n_i):
            allk.append((i, j, lc, -math.pi + (j + 0.5) * 2 * math.pi / n_i))
    allk = np.array(allk)
    kk = (allk[:, 0] * 4096 + allk[:, 1]).astype(np.int64)
    n = tile_normals(kk, allk[:, 2], allk[:, 3], bt["M"])
    up = n[:, 2] > 0.02
    ndl = n @ Lsun
    ok = up & (ndl > 0.05)
    n = n[ok]; ndl = ndl[ok]
    p = np.stack([BALL["cx"] + R * n[:, 0], BALL["cy"] + R * n[:, 1], R * n[:, 2]], -1)
    s = -Lsun[None, :]
    r = s + 2 * ndl[:, None] * n
    down = r[:, 2] < -0.01
    p, r, n = p[down], r[down], n[down]
    p = p + r * 0.6
    hit, hp = march(p, r, d["Hs_nb"], float(d["Hs_nb"].max()) + 0.5)
    surf = np.zeros_like(d["xx"]); flo = np.zeros_like(d["xx"])
    tile = BALL["tile"]
    cnt = dict(agua=0, flotador=0, bordillo=0, hierba=0)
    for k in np.nonzero(hit)[0]:
        x, y, z = hp[k]
        rr = r[k]
        hxy = math.hypot(rr[0], rr[1]) + 1e-9
        ux, uy = rr[0] / hxy, rr[1] / hxy
        wv = float(sample(d["water"], np.array([x]), np.array([y]))[0])
        fv = float(sample(d["fcover"], np.array([x]), np.array([y]))[0])
        a_perp = 0.42 * tile
        if fv > 0.5 or wv < 0.5:
            cz = abs(rr[2])
            draw_spot(surf, x, y, ux, uy, min(a_perp / max(cz, 0.12), 7 * tile), a_perp, 1.9 * cz)
            cv = float(sample(d["coping"], np.array([x]), np.array([y]))[0])
            cnt["flotador" if fv > 0.5 else ("bordillo" if cv > 0.5 else "hierba")] += 1
        else:
            tr = refract(rr[None, :], np.array([[0, 0, 1.0]]))[0]
            xf = x + tr[0] * DEPTH / -tr[2]; yf = y + tr[1] * DEPTH / -tr[2]
            tz = abs(tr[2]); thx = math.hypot(tr[0], tr[1]) + 1e-9
            draw_spot(flo, xf, yf, tr[0] / thx, tr[1] / thx, min(a_perp / max(tz, 0.2), 5 * tile), a_perp, 1.9 * tz)
            cnt["agua"] += 1
    print("puntos de luz", cnt)
    return surf, flo


def caustics(d, flo):
    """Cáusticas en el fondo: rayos de sol refractados por las olas desde el agua abierta (no tapada)."""
    xx, yy = d["xx"], d["yy"]
    emit = d["water"] * (1 - d["fcover"]) * (1 - d["bcover"]) * (1 - d["shf"])
    rip_gx, rip_gy = d["rip_gx"], d["rip_gy"]
    CB = SS / 2
    x0c, y0c = 360.0, 0.0
    cnt = np.zeros((int(H * CB), int((W + 30 - x0c) * CB)), F32)
    iy, ix = np.nonzero(emit > 0.02)
    rng = np.random.default_rng(11)
    for rep in range(4):
        jx = (rng.random(len(ix)) - 0.5) / SS; jy = (rng.random(len(ix)) - 0.5) / SS
        x = xx[iy, ix] + jx; y = yy[iy, ix] + jy
        hx, hy = wave_slopes(x, y)
        hx += rip_gx[iy, ix]; hy += rip_gy[iy, ix]
        n = slopes_to_n(hx, hy)
        t = refract(np.broadcast_to(-Lsun.astype(F32), n.shape), n)
        xf = x + t[:, 0] * DEPTH / -t[:, 2]; yf = y + t[:, 1] * DEPTH / -t[:, 2]
        splat(cnt, xf, yf, emit[iy, ix], x0c, y0c, CB)
    cnt = ndi.gaussian_filter(cnt / (4 * SS * SS / CB ** 2), 0.6)
    return cnt, (x0c, y0c, CB)


def vinyl(n, base_srgb, lit, spots, ao, env_low):
    """Vinilo brillante de flotador: difuso del color, barniz con cielo arriba y agua en los costados, sol."""
    nz = n[..., 2]
    ndl = np.clip(n @ Lsun.astype(F32), 0, 1); hemi = 0.5 * (1 + nz)
    base = lin(base_srgb).astype(F32)
    dif = base * (SKY * (0.30 * hemi + 0.05)[..., None] + SUN * (0.80 * ndl ** 1.15 * lit + 0.46 * spots)[..., None])
    r = np.stack([2 * nz * n[..., 0], 2 * nz * n[..., 1], 2 * nz * nz - 1], -1)
    env = sky_env(r, sun=lit)
    w = np.clip((r[..., 2] + 0.30) / 0.45, 0, 1)[..., None]
    env = env * w + env_low * (1 - w)
    F = (0.028 + 0.972 * (1 - nz) ** 4)[..., None]
    col = dif * (1 - F) + env * F
    ndh = np.clip(n @ HV.astype(F32), 0, 1)
    col += (lit * (5.0 * ndh ** 1100 + 0.75 * ndh ** 150 + 0.10 * ndh ** 18))[..., None] * SUN.astype(F32)
    return col * (1 - 0.55 * ao)[..., None]


def terrazzo(xx, yy, stone):
    base = lin((237, 233, 226)).astype(F32) * (0.965 + 0.05 * stone)[..., None]
    c = 0.55
    ci, cj = np.floor(xx / c), np.floor(yy / c)
    hv = hash01(ci, cj, 17); hk = hash01(ci, cj, 23)
    ox = (hash01(ci, cj, 29) - 0.5) * 0.25; oy = (hash01(ci, cj, 31) - 0.5) * 0.25
    rr = np.hypot(xx / c - ci - 0.5 - ox, yy / c - cj - 0.5 - oy) * c
    fleck = (hv > 0.955) & (rr < 0.10 + 0.06 * hk)
    cols = [lin((186, 182, 176)), lin((214, 92, 76)), lin((150, 206, 212)), lin((150, 146, 140))]
    out = base.copy()
    for k, cc in enumerate(cols):
        m = fleck & (hk >= k / 4) & (hk < (k + 1) / 4)
        out[m] = cc
    return out


def render(out_path=None):
    d = scene()
    xx, yy, sl, fl, bt = d["xx"], d["yy"], d["sl"], d["fl"], d["bt"]
    # ondas: anillos alrededor del flotador y de la bola
    so = np.full_like(xx, 99.0); so[sl] = fl["so"]
    si = np.full_like(xx, 99.0); si[sl] = fl["si"]
    rball = np.hypot(xx - BALL["cx"], yy - BALL["cy"])
    d1 = np.clip(so, 0, None)
    rip = 0.16 * np.sin(2 * np.pi * d1 / 4.0 - 1.0) * np.exp(-d1 / 8.0) * np.clip(d1 / 1.0, 0, 1)
    hole = (si < 0) & (rball > BALL["r"])
    d2 = np.clip(np.minimum(-si, rball - BALL["r"]), 0, None)
    rip += np.where(hole, 0.12 * np.sin(2 * np.pi * d2 / 3.2 - 0.4) * np.exp(-d2 / 5.0) * np.clip(d2 / 0.8, 0, 1), 0)
    rip = (rip * d["water"]).astype(F32)
    gy, gx = np.gradient(rip)
    d["rip_gx"], d["rip_gy"] = gx * SS, gy * SS
    surf, flo = disco_spots(d)
    caus, (x0c, y0c, CB) = caustics(d, flo)
    print("cáusticas ok", float(caus.mean()), float(caus.max()))

    # agua vista desde arriba
    X, Y = xx[sl], yy[sl]
    hx, hy = wave_slopes(X, Y); hx += d["rip_gx"][sl]; hy += d["rip_gy"][sl]
    n = slopes_to_n(hx, hy)
    tv = refract(np.broadcast_to(np.array([0, 0, -1], F32), n.shape), n)
    xf = X + tv[..., 0] * DEPTH / -tv[..., 2]; yf = Y + tv[..., 1] * DEPTH / -tv[..., 2]
    alb = floor_albedo(xf, yf)
    Ec = sample(caus, xf, yf, x0=x0c, y0=y0c, res=CB)
    Ef = sample(flo, xf, yf)
    occw = 1 - 0.55 * np.exp(-np.clip(-sample(d["sdf"], xf, yf), 0, None) / 6.0)
    fblur = ndi.gaussian_filter(d["fcover"], 0.5 * DEPTH * SS)
    occf = 1 - 0.55 * sample(fblur, xf, yf)
    E = SKY * (0.34 * occw * occf)[..., None] + SUN * (0.66 * 0.70 * 0.97 * Ec + 0.66 * Ef)[..., None]
    Tr = np.exp(-SIG * DEPTH * 2.1)
    wcol = alb * E * Tr + SCAT * (0.55 + 0.45 * (1 - d["shf"][sl]))[..., None]
    nz = n[..., 2]
    r = np.stack([2 * nz * n[..., 0], 2 * nz * n[..., 1], 2 * nz * nz - 1], -1)
    Fw = (0.02 + 0.98 * (1 - nz) ** 5)[..., None]
    wcol = wcol * (1 - Fw) + sky_env(r, sun=1 - d["shf"][sl]) * Fw
    wcol *= (1 - 0.32 * np.exp(-np.clip(-d["sdf"][sl], 0, None) / 0.5))[..., None]          # junta agua-piedra
    wcol *= (1 - 0.30 * np.exp(-np.clip(so[sl], 0, None) / 0.45) * (so[sl] > 0))[..., None]   # menisco del flotador
    wcol *= (1 - 0.22 * np.exp(-np.clip(rball[sl] - BALL["r"], 0, None) / 0.45) * (rball[sl] > BALL["r"]))[..., None]
    print("agua ok")

    # bordillo
    hc = d["hc"]
    gyc, gxc = np.gradient(hc)
    nC = slopes_to_n(gxc * SS, gyc * SS)
    ndlC = np.clip(nC @ Lsun.astype(F32), 0, 1); hemiC = 0.5 * (1 + nC[..., 2])
    t = np.clip(d["sdf"], 0, None)
    stone = d["stone"]
    baseC = terrazzo(xx, yy, stone)
    wet = np.exp(-t / 0.9)[..., None]
    baseC = baseC * (1 - 0.16 * wet)
    litC = 1 - d["shf"]
    ccol = baseC * (SKY * (0.44 * hemiC + 0.12)[..., None] + SUN * (0.66 * ndlC * litC + 0.46 * surf)[..., None])
    ccol += SUN * ((0.05 + 0.25 * wet[..., 0]) * np.clip(nC @ HV.astype(F32), 0, 1) ** 30 * litC)[..., None]
    sj = np.mod(d["s_arc"], 15.0); dj = np.minimum(sj, 15.0 - sj)
    ccol *= (1 - 0.40 * np.exp(-(dj / 0.32) ** 2) * (t > 0.3))[..., None]
    # hierba: sombra del bordillo, oclusión junto a la piedra y puntos de luz
    tg = np.clip(d["sdf"] - COP, 0, None)
    lawn = d["lawn"] * (1 - 0.55 * d["shf"])[..., None] * (1 - 0.38 * np.exp(-tg / 1.1))[..., None]
    lawn = lawn * (1 + 0.95 * surf)[..., None]

    # flotador
    hF = fl["h"]
    gyf, gxf = np.gradient(hF)
    nF = slopes_to_n(gxf * SS, gyf * SS)
    aoF = np.clip((ndi.gaussian_filter(hF, 1.2 * SS) - hF) / 0.6, 0, 1) * (fl["cover"] > 0)
    env_low = lin((70, 178, 190)).astype(F32) * 0.9
    fcol = vinyl(nF, (226, 38, 28), 1 - d["shf"][sl], surf[sl], aoF, env_low)
    flange = np.clip(1 - (fl["d"] - 0.0) / 0.8, 0, 1)[..., None]
    fcol = fcol * (1 + 0.10 * flange)
    vcol = vinyl(nF, (242, 240, 236), 1 - d["shf"][sl], surf[sl], aoF, env_low)
    fcol = np.where(fl["valve"][..., None] > 0.5, vcol, fcol)
    print("flotador ok")

    rgb = lawn.copy()
    rgb = rgb * (1 - d["coping"][..., None]) + ccol * d["coping"][..., None]
    reg = rgb[sl]
    wm = d["water"][sl][..., None]
    reg = reg * (1 - wm) + wcol * wm
    fm = fl["cover"][..., None]
    reg = reg * (1 - fm) + fcol * fm
    rgb[sl] = reg
    d.update(rgb=rgb, surf=surf, flo=flo, caus=caus)
    return d


# ------------------------------------------------------------------ bola, confeti, margarita, briznas, destellos

def ball_render(d):
    """Teselas de espejo que reflejan la escena de verdad (el flotador rojo alrededor, el agua, el cielo)."""
    bt, sl, rgb = d["bt"], d["sl"], d["rgb"]
    m = bt["cover"] > 0
    keys, inv = np.unique(bt["key"][m], return_inverse=True)
    R = BALL["r"]; dl = BALL["tile"] / R
    ii = keys // 4096; jj = keys % 4096
    latc = -math.pi / 2 + (ii + 0.5) * dl
    Ni = np.maximum(1, np.round(2 * math.pi * np.cos(latc) / dl))
    lonc = -math.pi + (jj + 0.5) * 2 * math.pi / Ni
    nT = tile_normals(keys, latc, lonc, bt["M"])
    order = np.argsort(-(nT @ HV.astype(F32)))
    nT[order[0]] = HV
    nT[order[1]] = nrm((0.25 * nT[order[1]] + 0.75 * HV)[None, :])[0] * 1.0
    nz = nT[:, 2]
    rv = np.stack([2 * nz * nT[:, 0], 2 * nz * nT[:, 1], 2 * nz * nz - 1], -1)
    p = np.stack([BALL["cx"] + R * nT[:, 0], BALL["cy"] + R * nT[:, 1], R * np.clip(nz, 0, None)], -1)
    hit, hp = march(p + rv * 0.5, rv, d["Hs_nb"], float(d["Hs_nb"].max()) + 0.5)
    rad = sky_env(rv)
    if hit.any():
        hx, hy = hp[hit, 0], hp[hit, 1]
        sc = np.stack([sample(rgb[..., c], hx, hy) for c in range(3)], -1)
        wv = sample(d["water"], hx, hy)[:, None]
        cz = np.abs(rv[hit, 2])[:, None]
        Fw = 0.02 + 0.98 * (1 - cz) ** 5                         # el agua refleja el cielo al mirarla rasante
        refl = sky_env(rv[hit] * np.array([1, 1, -1.0]))
        sc = sc * (1 - wv * Fw) + refl * (wv * Fw)
        rad[hit] = sc
    tcol = (0.86 * rad * np.array([0.96, 0.98, 1.0])).astype(F32)
    col = np.zeros(bt["key"].shape + (3,), F32)
    col[m] = tcol[inv]
    edge = bt["edge"]
    gw = 0.15 * (0.55 + 0.45 * bt["nz"])                              # junta más fina en el canto (escorzo)
    grout = np.clip((gw - edge) / 0.07, 0, 1)[..., None]
    bevel = np.clip(1 - np.abs(edge - gw - 0.08) / 0.07, 0, 1)[..., None] * 0.16
    col = col * (1 + bevel) * (1 - grout) + (col * 0.28 + 0.015) * grout
    cov = bt["cover"][..., None]
    reg = rgb[sl]
    rgb[sl] = reg * (1 - cov) + col * cov
    lum = (tcol @ np.array([0.2126, 0.7152, 0.0722], F32))
    top = np.argsort(lum)[::-1][:6]
    glints = [(float(p[k, 0]), float(p[k, 1]), float(lum[k])) for k in top if lum[k] > 2.0]
    return glints


def star_flare(rgb, x, y, size, power, rot_deg=12.0):
    """Destello de cuatro rayos largos y cuatro cortos (suma en lineal)."""
    rad = size * 1.1
    i0 = max(int((y - rad) * SS), 0); i1 = min(int((y + rad) * SS) + 1, rgb.shape[0])
    j0 = max(int((x - rad - X0) * SS), 0); j1 = min(int((x + rad - X0) * SS) + 1, rgb.shape[1])
    if i0 >= i1 or j0 >= j1:
        return
    yy = (np.arange(i0, i1, dtype=F32)[:, None] + 0.5) / SS - y
    xx = (np.arange(j0, j1, dtype=F32)[None, :] + 0.5) / SS + X0 - x
    r = np.hypot(xx, yy) + 1e-6
    a = np.arctan2(yy, xx) - math.radians(rot_deg)
    v = np.zeros_like(r)
    for k, (Lr, wd) in enumerate(((size, 0.16), (size * 0.45, 0.12))):
        for q in range(4):
            ang = a - (q * math.pi / 2 + (k * math.pi / 4))
            perp = np.abs(r * np.sin(ang)); along = r * np.cos(ang)
            v += np.exp(-(perp / wd) ** 2) * np.clip(1 - along / Lr, 0, 1) ** 2 * (along > 0)
    v += 0.9 * np.exp(-(r / (0.10 * size + 0.3)) ** 2) + 0.25 * np.exp(-(r / (0.35 * size)) ** 2)
    rgb[i0:i1, j0:j1] += (power * v)[..., None] * SUN.astype(F32)


def lin01(c):
    c = np.asarray(c, F32)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(F32)


def resample_rgba(rgb, a, k):
    """Reescala RGBA (straight) por k en premultiplicado."""
    pre = [ndi.zoom(rgb[..., c] * a, k, order=1) for c in range(3)]
    aa = np.clip(ndi.zoom(a, k, order=1), 0, 1)
    out = np.stack(pre, -1) / np.maximum(aa, 1e-6)[..., None]
    return out.astype(F32), aa.astype(F32)


def paste(rgb, layer, a, x, y):
    """Compone layer (lineal) con alfa a centrado en (x, y) px CSS sobre rgb (rejilla de la región)."""
    hh, ww = a.shape
    i0 = int(round(y * SS - hh / 2)); j0 = int(round((x - X0) * SS - ww / 2))
    ri0, rj0 = max(i0, 0), max(j0, 0)
    ri1, rj1 = min(i0 + hh, rgb.shape[0]), min(j0 + ww, rgb.shape[1])
    if ri0 >= ri1 or rj0 >= rj1:
        return
    li, lj = ri0 - i0, rj0 - j0
    A = a[li:li + ri1 - ri0, lj:lj + rj1 - rj0][..., None]
    rgb[ri0:ri1, rj0:rj1] = rgb[ri0:ri1, rj0:rj1] * (1 - A) + layer[li:li + ri1 - ri0, lj:lj + rj1 - rj0] * A


def darken_blob(rgb, x, y, rx, ry, amount, blur):
    i0 = max(int((y - ry - 3 * blur) * SS), 0); i1 = min(int((y + ry + 3 * blur) * SS) + 1, rgb.shape[0])
    j0 = max(int((x - rx - 3 * blur - X0) * SS), 0); j1 = min(int((x + rx + 3 * blur - X0) * SS) + 1, rgb.shape[1])
    yy = (np.arange(i0, i1, dtype=F32)[:, None] + 0.5) / SS - y
    xx = (np.arange(j0, j1, dtype=F32)[None, :] + 0.5) / SS + X0 - x
    m = ((xx / rx) ** 2 + (yy / ry) ** 2 < 1).astype(F32)
    m = ndi.gaussian_filter(m, blur * SS)
    rgb[i0:i1, j0:j1] *= (1 - amount * m)[..., None]


def sequin(x, y, r, n, kind, seed):
    """Lentejuela vista desde arriba: disco inclinado con agujero, metal de color, pellizco de sol si mira bien."""
    N = int((2 * r + 2) * SS) | 1
    c = N / 2
    yy, xx = (np.mgrid[0:N, 0:N].astype(F32) + 0.5 - c) / SS
    n = np.asarray(n, F32); n /= np.linalg.norm(n)
    t = np.array([n[0], n[1]], F32); tl = np.linalg.norm(t)
    t = t / tl if tl > 1e-6 else np.array([1, 0], F32)
    along = xx * t[0] + yy * t[1]; perp = -xx * t[1] + yy * t[0]
    q = (along / (r * max(n[2], 0.2))) ** 2 + (perp / r) ** 2
    a = np.clip((1 - np.sqrt(q)) * r * SS + 0.5, 0, 1)
    hole = np.clip((np.sqrt(q) - 0.24) * r * SS + 0.5, 0, 1)
    a = a * hole
    rv = np.array([2 * n[2] * n[0], 2 * n[2] * n[1], 2 * n[2] ** 2 - 1], F32)
    env = sky_env(rv[None, None, :])[0, 0]
    rim = np.clip(1 - (1 - np.sqrt(q)) * r / 0.18, 0, 1)
    if kind == "rojo":
        col = env * np.array([0.92, 0.16, 0.12], F32) + lin((226, 38, 28)) * 0.10
    elif kind == "perla":
        col = env * 0.30 + lin((250, 244, 248)) * 0.62 * (0.5 + 0.5 * max(float(n @ Lsun), 0))
        col = col * np.array([1.0, 0.97, 1.02], F32)
    else:
        col = env * 0.86
    rgb = np.broadcast_to(col, (N, N, 3)).astype(F32) * (1 - 0.35 * rim)[..., None]
    return rgb, a.astype(F32), float(np.dot(np.minimum(col, 50), [0.2126, 0.7152, 0.0722]))


def petal(length, width, ang_deg):
    N = int((length + 2) * SS) | 1
    c = N / 2
    yy, xx = (np.mgrid[0:N, 0:N].astype(F32) + 0.5 - c) / SS
    a = math.radians(ang_deg)
    u = xx * math.cos(a) + yy * math.sin(a); v = -xx * math.sin(a) + yy * math.cos(a)
    wv = width / 2 * (0.75 + 0.25 * np.clip((u + length / 2) / length, 0, 1))
    e = (u / (length / 2)) ** 2 + (v / wv) ** 2
    al = np.clip((1 - np.sqrt(e)) * width / 2 * SS + 0.5, 0, 1)
    h = 0.35 * width * np.sqrt(np.clip(1 - e, 0, 1)) - 0.08 * width * np.exp(-(v / (0.18 * wv + 1e-6)) ** 2)
    gy, gx = np.gradient(h * SS)
    nn = slopes_to_n(gx, gy)
    ndl = np.clip(nn @ Lsun.astype(F32), 0, 1); hemi = 0.5 * (1 + nn[..., 2])
    col = lin((250, 249, 244)).astype(F32) * (SKY * (0.46 * hemi + 0.12)[..., None] + SUN * (0.62 * ndl)[..., None])
    return col.astype(F32), al.astype(F32)


def blades_over_coping(d, rgb, count=170, seed=3):
    """Briznas de la hierba que montan sobre el canto exterior del bordillo (dibujadas a 2x y reducidas)."""
    sdf, lawn = d["sdf"], d["lawn"]
    rng = np.random.default_rng(seed)
    band = (sdf > COP + 0.2) & (sdf < COP + 2.6)
    iy, ix = np.nonzero(band)
    pick = rng.choice(len(iy), size=min(count, len(iy)), replace=False)
    gy, gx = np.gradient(sdf)
    lum = lawn @ np.array([0.2126, 0.7152, 0.0722], F32)
    bright = lawn[lum > np.percentile(lum, 88)]
    K = 2
    Hh, Ww = sdf.shape
    lay = Image.new("RGBA", (Ww * K, Hh * K), (0, 0, 0, 0))
    shl = Image.new("L", (Ww * K, Hh * K), 0)
    dr = ImageDraw.Draw(lay); ds = ImageDraw.Draw(shl)
    for k in pick:
        y0, x0 = iy[k], ix[k]
        nx, ny = -gx[y0, x0], -gy[y0, x0]
        nl = math.hypot(nx, ny) + 1e-9
        ang = math.atan2(ny / nl, nx / nl) + rng.normal(0, 0.65)
        Lb = rng.uniform(1.8, 5.2) * SS * K
        wb = max(1, int(rng.uniform(0.30, 0.50) * SS * K))
        bend = rng.normal(0, 0.35)
        pts = []
        for tt in np.linspace(0, 1, 6):
            a2 = ang + bend * tt
            pts.append(((x0 + 0.5) * K + math.cos(a2) * Lb * tt, (y0 + 0.5) * K + math.sin(a2) * Lb * tt))
        cc = bright[rng.integers(len(bright))]
        cs = tuple(int(v) for v in (np.clip(srgb(cc * rng.uniform(0.85, 1.15)), 0, 1) * 255))
        dr.line(pts, fill=cs + (255,), width=wb, joint="curve")
        off = (0.35 * SS * K, 0.48 * SS * K)
        ds.line([(px + off[0], py + off[1]) for px, py in pts], fill=150, width=wb + 1, joint="curve")
    la = np.asarray(lay).astype(F32) / 255
    sh = ndi.gaussian_filter(np.asarray(shl).astype(F32) / 255, 0.35 * SS * K)
    pre = la[..., :3] * la[..., 3:4]
    pre = pre.reshape(Hh, K, Ww, K, 3).mean(axis=(1, 3)); al = la[..., 3].reshape(Hh, K, Ww, K).mean(axis=(1, 3))
    sh = sh.reshape(Hh, K, Ww, K).mean(axis=(1, 3))
    onc = d["coping"]
    rgb *= (1 - 0.45 * sh * onc)[..., None]
    col = lin01(pre / np.maximum(al, 1e-6)[..., None])
    rgb[:] = rgb * (1 - al[..., None]) + col * al[..., None]


DAISY = dict(x=503.0, y=33.0, diam=15.0, seed=8)
PETALS = [(403.0, 145.0, 5.6, 1.8, 35.0), (397.0, 138.0, 5.2, 1.7, -62.0), (513.0, 158.0, 5.4, 1.8, 80.0)]


def place_sequins(d, seed=12):
    """Confeti de lentejuelas: unas flotando, unas en el bordillo, unas pocas en la hierba junto a la piscina."""
    rng = np.random.default_rng(seed)
    sdf, fc = d["sdf"], d["fcover"]
    out = []
    want = dict(agua=7, bordillo=4, hierba=5, flotador=0)
    kinds = ["rojo", "perla", "plata", "rojo", "plata"]
    tries = 0
    while any(v > 0 for v in want.values()) and tries < 20000:
        tries += 1
        x = rng.uniform(300, 527); y = rng.uniform(4, 185)
        v = float(sample(sdf, np.array([x]), np.array([y]))[0])
        f = float(sample(fc, np.array([x]), np.array([y]))[0])
        rb = math.hypot(x - BALL["cx"], y - BALL["cy"])
        if f > 0.5:
            where = "flotador"
        elif v < -2.0:
            where = "agua" if rb > BALL["r"] + 2 else None
        elif 0.8 < v < COP - 0.8:
            where = "bordillo"
        elif v > COP + 1.5:
            where = "hierba" if (x > 318 and (y < 14 or y > 150 or x > 352)) else None
        else:
            where = None
        if where is None or want.get(where, 0) <= 0:
            continue
        if where == "flotador":
            dd = d["fl"]["d"]; sl = d["sl"]
            dv = float(sample(dd, np.array([x]), np.array([y]), x0=370.0, y0=4.0)[0])
            if dv < 2.5:
                continue
        if any(math.hypot(x - o[0], y - o[1]) < 13 for o in out):
            continue
        tilt = {"agua": 0.12, "bordillo": 0.18, "hierba": 0.55, "flotador": 0.25}[where]
        if rng.random() < 0.36:
            n = HV + rng.normal(0, 0.04, 3)
        else:
            n = np.array([rng.normal(0, tilt), rng.normal(0, tilt), 1.0])
        out.append((x, y, rng.uniform(1.5, 2.1), n, kinds[rng.integers(len(kinds))], where))
        want[where] -= 1
    return out


def finish(d, out_path):
    rgb = d["rgb"]
    glints = ball_render(d)
    print("bola ok, destellos", [(round(g[0], 1), round(g[1], 1), round(g[2], 1)) for g in glints])
    # margarita flotando (con su sombra en el fondo, corrida por la profundidad) y pétalos sueltos
    from prado_medalla import daisy
    drgb, da = daisy(DAISY["diam"], n_pet=19, seed=DAISY["seed"])
    drgb, da = resample_rgba(lin01(drgb), da.astype(F32), SS / PA.S)
    off = DEPTH * 0.636 * np.array([0.586, 0.810])
    darken_blob(rgb, DAISY["x"] + off[0], DAISY["y"] + off[1], DAISY["diam"] * 0.40, DAISY["diam"] * 0.40, 0.30, 1.4)
    darken_blob(rgb, DAISY["x"] + 0.4, DAISY["y"] + 0.6, DAISY["diam"] * 0.44, DAISY["diam"] * 0.44, 0.18, 0.6)
    paste(rgb, drgb, da, DAISY["x"], DAISY["y"])
    for (x, y, Lp, Wp, ang) in PETALS:
        pc, pa = petal(Lp, Wp, ang)
        darken_blob(rgb, x + off[0], y + off[1], Lp * 0.45, Wp * 0.6, 0.22, 0.9)
        darken_blob(rgb, x + 0.25, y + 0.35, Lp * 0.5, Wp * 0.55, 0.20, 0.3)
        paste(rgb, pc, pa, x, y)
    # briznas sobre el bordillo
    blades_over_coping(d, rgb)
    # confeti
    seqs = place_sequins(d)
    sparkle = []
    for k, (x, y, r, n, kind, where) in enumerate(seqs):
        sc, sa, lum = sequin(x, y, r, n, kind, k)
        darken_blob(rgb, x + 0.3, y + 0.42, r * 0.95, r * 0.95, 0.40, 0.25)
        if where == "agua":
            darken_blob(rgb, x + off[0], y + off[1], r * 0.9, r * 0.9, 0.25, 0.6)
        paste(rgb, sc, sa, x, y)
        if lum > 2.5:
            sparkle.append((x, y, lum))
    print("confeti", len(seqs), "con brillo", len(sparkle))
    for k, (x, y, l) in enumerate(glints[:3]):
        star_flare(rgb, x, y, (13.0, 6.5, 4.5)[k], (1.05, 0.5, 0.35)[k], rot_deg=14 + 9 * k)
    for k, (x, y, l) in enumerate(sorted(sparkle, key=lambda q: -q[2])[:6]):
        star_flare(rgb, x, y, 4.2 - 0.4 * k, 0.42, rot_deg=10 + 17 * k)
    out = srgb(rgb)
    if out_path:
        # región sobre el césped entero a 4x, con un fundido de 8 px CSS en el borde izquierdo
        src = Image.open(OUT / "fondo-anverso.webp").convert("RGB")
        base = np.asarray(src.resize((W * EXPORT, H * EXPORT), Image.LANCZOS)).astype(F32) / 255
        reg = Image.fromarray((np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8), "RGB")
        reg = np.asarray(reg.resize(((W - X0) * EXPORT, H * EXPORT), Image.LANCZOS)).astype(F32) / 255
        ramp = np.clip((np.arange(reg.shape[1]) / EXPORT) / 8.0, 0, 1)[None, :, None]
        j0 = X0 * EXPORT
        base[:, j0:] = base[:, j0:] * (1 - ramp) + reg * ramp
        im = Image.fromarray((np.clip(base, 0, 1) * 255 + 0.5).astype(np.uint8), "RGB")
        im.save(out_path, quality=93, method=6)
        info = dict(pool=dict(water=POOL, coping=COP), float=FLOAT, ball=BALL, daisy=DAISY, size=im.size)
        (Path(out_path).parent / "piscina.json").write_text(json.dumps(info, indent=1, default=float))
        print("guardado", out_path, im.size)
    return out


if __name__ == "__main__":
    d = render()
    dest = OUT / "fondo-piscina.webp" if not FAST else Path(sys.argv[-1] if sys.argv[-1].endswith(".webp") else OUT / "fondo-piscina-rapido.webp")
    finish(d, dest)
