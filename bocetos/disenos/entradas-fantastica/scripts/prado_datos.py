"""Datos de la invitación Prado v3 como flotadores hinchables de perla (como las letras), con las cámaras soldadas de
una colchoneta: la barra de abajo repite la barra de datos del cartel (dirección | jueves y horario | 19.11 en rojo)
y la etiqueta de arriba dice INVITACIÓN · 1 PERSONA. Los textos van encima en HTML (editables, tinta en multiply).

  barra-datos.png      barra de tres cámaras (perla, perla, vinilo rojo) con su sombra en la hierba, a 4x
  etiqueta.png         píldora de una cámara para INVITACIÓN · 1 PERSONA
  datos.json           medidas en px CSS: tamaño del png, dónde empieza el flotador, límites de cada cámara

python prado_datos.py
"""
import json, math, sys
from pathlib import Path

import numpy as np
from scipy import ndimage as ndi

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import prado_assets as PA                                            # noqa: E402
from prado_assets import lin, srgb, save_rgba, OUT                   # noqa: E402
import prado_piscina as PP                                           # noqa: E402

F32 = np.float32
S = PA.S                                                             # 8 px de cálculo por px CSS
Lsun = PP.Lsun.astype(F32); HV = PP.HV.astype(F32)
PAD = 10                                                             # margen para la sombra (px CSS)

# barra: anchos medidos en Chrome con las fuentes de verdad (Anton 13 px +0,035em; Space Mono 5,8 px +0,2em)
BAR = dict(h=32.0, chambers=[(147.0, "perla"), (95.0, "perla"), (62.0, "rojo")], seam=1.3)
TAG = dict(h=18.0, chambers=[(150.0, "perla")], seam=1.3)


def stadium_sdf(x, y, x0, y0, w, h):
    r = h / 2
    cx, cy = x0 + w / 2, y0 + h / 2
    qx = np.abs(x - cx) - (w / 2 - r); qy = np.abs(y - cy) - (h / 2 - r)
    return (np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r).astype(F32)


def pearl_shade(n, gloss=1.0):
    """La perla de las letras (prado_assets.pearl) sobre unas normales dadas, con un brillo de vinilo encima."""
    nz = n[..., 2]
    ndl = np.clip(n @ Lsun, 0, 1); ndh = np.clip(n @ HV, 0, 1)
    base = lin((250, 247, 248)); sky = lin((226, 229, 252)); sun = lin((255, 248, 238)); grass = lin((70, 120, 40))
    hemi = 0.5 * (1 + nz)
    col = base * (sky * (0.46 * hemi ** 1.6 + 0.06)[..., None] + sun * (0.72 * ndl)[..., None])
    col += grass * (0.10 * (1 - nz) ** 2)[..., None]
    side = np.arctan2(n[..., 1], n[..., 0])
    t = 0.5 + 0.5 * np.sin(side + 0.6)
    tint = lin((255, 214, 232)) * (1 - t)[..., None] + lin((214, 232, 255)) * t[..., None]
    w = (0.45 * (1 - nz) ** 1.2)[..., None]
    col = col * (1 - w) + col * tint / np.maximum(tint.mean(axis=2, keepdims=True), 1e-3) * w
    col = col * 1.04 + (gloss * (0.10 * ndh ** 12 + 0.16 * ndh ** 70 + 1.4 * ndh ** 600))[..., None]
    return col.astype(F32)


def float_bar(spec, seed=4):
    """Colchoneta de cámaras: estadio con soldaduras rectas entre cámaras, pestaña en el canto, arrugas donde la
    soldadura llega al borde. Devuelve RGBA (con sombra) a S y las medidas."""
    Hb = spec["h"]
    widths = [w for w, _ in spec["chambers"]]
    Wb = sum(widths)
    N_w, N_h = int((Wb + 2 * PAD) * S), int((Hb + 2 * PAD) * S)
    x = (np.arange(N_w, dtype=F32) + 0.5) / S - PAD
    y = (np.arange(N_h, dtype=F32) + 0.5) / S - PAD
    xx, yy = np.meshgrid(x, y)
    sdf = stadium_sdf(xx, yy, 0.0, 0.0, Wb, Hb)
    cover = np.clip(0.5 - sdf * S, 0, 1).astype(F32)
    seams = np.cumsum(widths)[:-1]
    ws = spec["seam"]
    # almohada: perfil redondo a lo ancho del tubo (distancia al canto) por perfil redondo junto a cada soldadura;
    # el producto de dos perfiles con tangente horizontal en su máximo no deja aristas en el eje ni ingletes
    half = Hb / 2
    d_out = np.clip(-sdf, 0, None)
    def prof(t):
        return np.sqrt(np.clip(1 - (1 - np.clip(t, 0, 1)) ** 2, 0, 1)) ** 0.8
    P = prof((d_out - 0.7) / (half - 0.7))
    Q = np.ones_like(P)
    dsm = d_out.copy()
    for sx in seams:
        ds = np.abs(xx - sx) - ws / 2
        Q = np.minimum(Q, prof(ds / half))
        dsm = np.minimum(dsm, np.clip(ds, 0, None))
    Hm, Ht = 1.5, Hb * 0.30
    h = Hm + (Ht - Hm) * P * Q
    h = np.where(dsm < 0.7, Hm - 0.25 + 0.25 * np.clip(dsm / 0.7, 0, 1), h)
    # arrugas: donde cada soldadura toca el canto, hacia dentro de las dos cámaras
    rng = np.random.default_rng(seed)
    for sx in seams:
        for ey, sgn in ((0.0, 1), (Hb, -1)):
            for side in (-1, 1):
                for _ in range(2):
                    ang = math.radians(rng.uniform(25, 60)) * side
                    dx_, dy_ = math.sin(ang), math.cos(ang) * sgn
                    rx, ry = xx - (sx + side * ws / 2), yy - ey
                    along = rx * dx_ + ry * dy_; perp = -rx * dy_ + ry * dx_
                    Lc = rng.uniform(2.0, 3.6)
                    m = np.exp(-(perp / 0.28) ** 2) * np.clip(along / 0.6, 0, 1) * np.exp(-np.clip(along, 0, None) / Lc)
                    h = h + rng.uniform(0.16, 0.26) * m * (dsm > 0.7)
    h = np.where(cover > 0, h, 0).astype(F32)
    h = ndi.gaussian_filter(h, 0.25 * S).astype(F32)
    gy, gx = np.gradient(h * S)
    n = PP.slopes_to_n(gx, gy)
    ao = np.clip((ndi.gaussian_filter(h, 1.1 * S) - h) / 0.5, 0, 1) * (cover > 0)
    col = pearl_shade(n)
    x_left = 0.0
    for (wk, mat) in spec["chambers"]:
        if mat == "rojo":
            env_low = (lin((60, 110, 34)) * 0.45).astype(F32)
            red = PP.vinyl(n, (226, 38, 28), np.ones_like(h), np.zeros_like(h), np.zeros_like(h), env_low)
            sel = ((xx >= x_left + (ws / 2 if x_left > 0 else -99)) & (xx < x_left + wk + 99))[..., None]
            col = np.where(sel, red, col)
        x_left += wk
    col = col * (1 - 0.45 * ao)[..., None]
    # soldaduras: tira plana un poco más clara con una raya fina
    for sx in seams:
        ds = np.abs(xx - sx)
        line = np.exp(-(ds / 0.16) ** 2) * (sdf < -0.6)
        col = col * (1 - 0.30 * line)[..., None]
    rgb = srgb(col)
    # sombra en la hierba: de contacto y proyectada, como la de las letras
    cdx, cdy, pdx, pdy, blur = [v * S for v in (0.6, 0.9, 3.0, 4.2, 3.2)]
    sh_c = ndi.gaussian_filter(ndi.shift(cover, (cdy, cdx), order=1), 0.9 * S) * 0.80
    sh_p = ndi.gaussian_filter(ndi.shift(cover, (pdy, pdx), order=1), blur) * 0.42
    sa = np.clip(1 - (1 - sh_c) * (1 - sh_p), 0, 1) * (1 - cover)
    shade = np.array([0.03, 0.07, 0.02])
    out_a = cover + sa
    out_rgb = (rgb * cover[..., None] + shade * sa[..., None]) / np.maximum(out_a, 1e-6)[..., None]
    edges = [0.0] + list(np.cumsum(widths))
    return np.dstack([out_rgb, out_a]), dict(png_css=[N_w / S, N_h / S], pad=PAD, w=Wb, h=Hb,
                                             chambers=[[float(edges[i]), float(edges[i + 1])] for i in range(len(widths))])


if __name__ == "__main__":
    info = {}
    for name, spec in (("barra-datos", BAR), ("etiqueta", TAG)):
        rgba, meta = float_bar(spec)
        size = save_rgba(rgba, OUT / f"{name}.png")
        meta["png_px"] = list(size)
        info[name] = meta
        print(name, meta)
    (OUT / "datos.json").write_text(json.dumps(info, indent=1))
