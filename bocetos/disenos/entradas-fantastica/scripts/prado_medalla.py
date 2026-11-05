"""Medalla de la invitación «Prado» (v2): la estrella de Barullo en laca roja hinchada con una margarita en el centro,
como un broche tumbado en la hierba. Misma luz y mismo método que las letras de perla de prado_assets.py (mapa de
alturas por distancia al borde), sin Blender.

  estrella-margarita.png   la medalla (con su sombra en la hierba), a 4x
  margarita-s.png          margarita suelta pequeña para sembrar alrededor

python prado_medalla.py [estrella] [margarita]
"""
import math, re, sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

sys.path.insert(0, str(Path(__file__).resolve().parent))
from prado_assets import OUT, REPO, S, lin, parse_path, save_rgba, srgb  # noqa: E402

EMBLEMA = REPO / "public/media/brand/emblema.svg"
L = np.array([-0.42, -0.58, 0.70]); L /= np.linalg.norm(L)          # sol del cartel: arriba a la izquierda
V = np.array([0.0, 0.0, 1.0])
HV = (L + V) / np.linalg.norm(L + V)
SKY = lin((226, 229, 252)); SUN = lin((255, 248, 238)); GRASS = lin((60, 110, 34))


def normals(h):
    gy, gx = np.gradient(h)
    n = np.dstack([-gx, -gy, np.ones_like(h)])
    return n / np.linalg.norm(n, axis=2, keepdims=True)


def cushion(mask, edge_css, dome, round_css=0.0, wrinkle=0.0, seed=0):
    """Altura de cojín: canto redondo de edge_css px CSS (fijo, como un globo de vinilo) y un lomo que sube
    dome * medio grosor hacia el eje (en una estrella marca las aristas hacia las puntas)."""
    if round_css:
        mask = np.clip((ndi.gaussian_filter(mask, round_css * S) - 0.5) * 12 + 0.5, 0, 1)
    m = mask > 0.5
    d = ndi.distance_transform_edt(m)
    half = float(d.max())
    R = edge_css * S
    u = np.clip(d / R, 0, 1)
    h = R * np.sqrt(np.clip(1 - (1 - u) ** 2, 0, 1)) + dome * half * np.sqrt(np.clip(d / half, 0, 1))
    h = ndi.gaussian_filter(h, 0.30 * R) * m
    if wrinkle:                                                       # pliegues finos de plástico hinchado
        rng = np.random.default_rng(seed)
        nse = ndi.gaussian_filter(rng.standard_normal(h.shape), 7.0 * S)
        nse /= np.abs(nse).max()
        h = h + wrinkle * half * nse * np.clip(d / (0.4 * half), 0, 1)
    return ndi.gaussian_filter(h, 1.0) * m, mask


def shadow_layer(alpha, shadow, shade):
    cdx, cdy, pdx, pdy, blur = [v * S for v in shadow]
    sh_c = ndi.gaussian_filter(ndi.shift(alpha, (cdy, cdx), order=1), 0.9 * S) * 0.75
    sh_p = ndi.gaussian_filter(ndi.shift(alpha, (pdy, pdx), order=1), blur) * 0.45
    return np.clip(1 - (1 - sh_c) * (1 - sh_p), 0, 1), np.asarray(shade, float)


def over(top, bottom):
    """RGBA straight sobre RGBA straight."""
    ta, ba = top[..., 3:4], bottom[..., 3:4]
    a = ta + ba * (1 - ta)
    rgb = (top[..., :3] * ta + bottom[..., :3] * ba * (1 - ta)) / np.maximum(a, 1e-6)
    return np.dstack([rgb, a])


def with_shadow(rgb, alpha, shadow, shade):
    sa, sc = shadow_layer(alpha, shadow, shade)
    sa = sa * (1 - alpha)
    return over(np.dstack([rgb, alpha]), np.dstack([np.broadcast_to(sc, rgb.shape), sa]))


def lacquer(h, base_srgb):
    """Laca brillante: difuso del color + capa de barniz que refleja cielo arriba y hierba en los cantos + brillo del sol."""
    n = normals(h)
    nz = n[..., 2]
    ndl = np.clip(n @ L, 0, 1); ndh = np.clip(n @ HV, 0, 1)
    hemi = 0.5 * (1 + nz)
    base = lin(base_srgb)
    dif = base * (SKY * (0.26 * hemi + 0.03)[..., None] + SUN * (0.82 * ndl ** 1.3)[..., None])
    rz = 2 * nz ** 2 - 1                                              # z del rayo reflejado (vista cenital)
    t = np.clip(rz, 0, 1)[..., None]
    sky_env = (lin((205, 208, 215)) * (1 - t) + lin((172, 182, 206)) * t) * 1.15
    w = np.clip((rz + 0.45) / 0.9, 0, 1)[..., None]                   # cielo arriba, hierba en los cantos, sin corte
    env = GRASS * 0.5 * (1 - w) + sky_env * w
    F = (0.018 + 0.982 * (1 - nz) ** 4)[..., None]
    col = dif * (1 - F) + env * F
    col += (6.0 * ndh ** 1200 + 0.85 * ndh ** 160 + 0.10 * ndh ** 20)[..., None]
    return srgb(col)


def matte_white(h, base_srgb=(250, 249, 244), ao=None):
    n = normals(h)
    nz = n[..., 2]
    ndl = np.clip(n @ L, 0, 1); ndh = np.clip(n @ HV, 0, 1)
    hemi = 0.5 * (1 + nz)
    col = lin(base_srgb) * (SKY * (0.46 * hemi + 0.12)[..., None] + SUN * (0.62 * ndl)[..., None])
    col += GRASS * (0.08 * (1 - nz) ** 2)[..., None]
    col *= 1.05
    if ao is not None:
        col *= (1 - 0.45 * ao)[..., None]
    col += (0.06 * ndh ** 20)[..., None]
    return srgb(col)


# ------------------------------------------------------------------ margarita

def daisy(diam_css, n_pet=21, seed=3, centre_frac=0.30, tilt=0.0):
    """Margarita vista desde arriba: pétalos en dos alturas (elipsoides con surco), botón amarillo de flósculos."""
    rng = np.random.default_rng(seed)
    pad = 6
    R = diam_css / 2 * S
    N = int((diam_css + 2 * pad) * S)
    c = N / 2
    yy, xx = np.mgrid[0:N, 0:N].astype(float)
    X, Y = xx - c, yy - c
    h = np.zeros((N, N)); cover = np.zeros((N, N))
    rc = centre_frac * R
    base_ang = rng.uniform(0, 2 * math.pi)
    for k in range(n_pet):
        ang = base_ang + 2 * math.pi * k / n_pet + rng.normal(0, 0.05)
        Lp = R * rng.uniform(0.80, 0.98) - rc * 0.55
        Wp = R * rng.uniform(0.15, 0.19)
        mid = rc * 0.55 + Lp / 2
        ca, sa = math.cos(ang), math.sin(ang)
        u = (X - mid * ca) * ca + (Y - mid * sa) * sa
        v = -(X - mid * ca) * sa + (Y - mid * sa) * ca
        # pétalo de lengüeta: algo más ancho hacia la punta, punta redonda
        wv = Wp / 2 * (0.78 + 0.22 * np.clip((u + Lp / 2) / Lp, 0, 1))
        e = (u / (Lp / 2)) ** 2 + (v / wv) ** 2
        inside = e < 1
        z = (0.10 if k % 2 else 0.0) * R + rng.uniform(0, 0.03) * R
        hk = 0.38 * Wp * np.sqrt(np.clip(1 - e, 0, 1))
        hk -= 0.10 * Wp * np.exp(-(v / (0.16 * wv + 1e-6)) ** 2) * np.clip(1 - e, 0, 1) ** 0.5   # surco central
        hk += z + 0.04 * R * np.clip(u / (Lp / 2), -1, 1)              # las puntas se levantan un poco
        upd = inside & (hk > h)
        h = np.where(upd, hk, h); cover = np.maximum(cover, inside.astype(float))
    r = np.hypot(X, Y)
    ao = np.clip((ndi.gaussian_filter(h, 1.6 * S) - h) / (0.05 * R), 0, 1) * cover
    rgb = matte_white(ndi.gaussian_filter(h, 0.8), ao=ao)
    # botón: cúpula con flósculos (granulado) amarillo que tira a naranja en el borde
    ci = r < rc
    hc = 0.22 * R + 0.42 * rc * np.sqrt(np.clip(1 - (r / rc) ** 2, 0, 1))
    gr = ndi.gaussian_filter(rng.standard_normal((N, N)), 0.35 * S)
    hc = hc + 0.012 * R * gr / np.abs(gr).max()
    nc = normals(ndi.gaussian_filter(hc, 0.6))
    ndl = np.clip(nc @ L, 0, 1); hemi = 0.5 * (1 + nc[..., 2])
    edge_t = np.clip((r / rc - 0.55) / 0.45, 0, 1)[..., None]
    yel = lin((250, 205, 40)) * (1 - edge_t) + lin((222, 140, 18)) * edge_t
    colc = yel * (SKY * (0.35 * hemi + 0.08)[..., None] + SUN * (0.80 * ndl)[..., None])
    colc += (0.12 * np.clip(nc @ HV, 0, 1) ** 40)[..., None]
    rgb = np.where(ci[..., None], srgb(colc), rgb)
    alpha = np.clip(ndi.gaussian_filter(np.maximum(cover, ci.astype(float)), 0.5 * S / 4), 0, 1)
    return rgb, alpha


# ------------------------------------------------------------------ estrella de laca con margarita

def star_mask(size_css, rot_deg, pad=16):
    src = EMBLEMA.read_text(encoding="utf-8")
    d1 = re.findall(r'\sd="([^"]+)"', src)[1]
    outer = parse_path(d1)[0]                                         # el contorno de la estrella, sin el hueco
    P = np.array(outer, float)
    cx, cy = (P[:, 0].min() + P[:, 0].max()) / 2, (P[:, 1].min() + P[:, 1].max()) / 2
    k = size_css * S / (P[:, 0].max() - P[:, 0].min())
    N = int((size_css + 2 * pad) * S)
    a = math.radians(rot_deg)
    pts = [((x - cx) * k * math.cos(a) - (y - cy) * k * math.sin(a) + N / 2,
            (x - cx) * k * math.sin(a) + (y - cy) * k * math.cos(a) + N / 2) for x, y in P]
    ss = 2
    im = Image.new("L", (N * ss, N * ss), 0)
    ImageDraw.Draw(im).polygon([(x * ss, y * ss) for x, y in pts], fill=255)
    return np.asarray(im.resize((N, N), Image.LANCZOS)).astype(float) / 255, N


def estrella(size_css=192, rot=8.0, daisy_css=86):
    mask, N = star_mask(size_css, rot)
    h, mask = cushion(mask, edge_css=7.0, dome=0.20, round_css=1.1, wrinkle=0.006, seed=11)
    red = lacquer(h, (226, 38, 28))
    star = with_shadow(red, mask, (0.8, 1.2, 4.2, 6.0, 4.5), (0.03, 0.07, 0.02))
    # margarita en el centro, con su sombra corta sobre la laca
    drgb, da = daisy(daisy_css, seed=5)
    dn = drgb.shape[0]
    dl = with_shadow(drgb, da, (0.5, 0.8, 1.8, 2.6, 2.0), (0.16, 0.01, 0.01))
    o = (N - dn) // 2
    canvas = np.zeros_like(star)
    canvas[o:o + dn, o:o + dn] = dl
    out = over(canvas, star)
    nz = np.nonzero(out[..., 3].max(axis=1) > 0.004)[0]; nzx = np.nonzero(out[..., 3].max(axis=0) > 0.004)[0]
    y0, y1 = nz[0] - nz[0] % S, min(nz[-1] + S, N); x0, x1 = nzx[0] - nzx[0] % S, min(nzx[-1] + S, N)
    out = out[y0:y1, x0:x1]
    size = save_rgba(out, OUT / "estrella-margarita.png")
    print("estrella", size, "centro css", ((N / 2 - x0) / S, (N / 2 - y0) / S))


def margarita(diam_css=26, seed=9):
    rgb, a = daisy(diam_css, n_pet=19, seed=seed)
    out = with_shadow(rgb, a, (0.4, 0.6, 1.4, 2.0, 1.4), (0.03, 0.07, 0.02))
    size = save_rgba(out, OUT / "margarita-s.png")
    print("margarita", size)


if __name__ == "__main__":
    for w in (sys.argv[1:] or ["estrella", "margarita"]):
        globals()[w]()
