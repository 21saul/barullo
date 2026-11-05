"""Invitación Prado v4: todo el texto como letras hinchadas tumbadas en la hierba (como SALA FANTÁSTICA), en los
colores de los objetos del cartel (laca roja, rosa chicle, amarillo margarita, azul gominola y perla), sin cápsulas;
y florecillas y objetos del prado del cartel alrededor (margaritas, bolitas magenta, estrella de gominola, bolas rojas).

  titulo-color.png     SALA en perla y FANTÁSTICA letra a letra en colores
  linea-invitacion.png INVITACIÓN ✶ 1 PERSONA
  linea-fecha.png      JUEVES 19 NOV ✿ 00:00 — 04:30
  linea-calle.png      RÚA DOS LOUREIROS, 16 ✶ SANTIAGO
  obj-*.png            objetos sueltos
  letras.json          medidas en px CSS para maquetar

Letras de los datos en Segoe UI Black, la de los nombres hinchados del cartel (prado.py font=seguibl.ttf); el título
sigue en Anton. Cálculo a 8 px por px CSS, guardado a 4x, misma luz que el resto (sol arriba a la izquierda).
python prado_letras.py [titulo] [lineas] [objetos]
"""
import json, math, sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as ndi

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import prado_assets as PA                                            # noqa: E402
from prado_assets import lin, srgb, save_rgba, OUT, ANTON            # noqa: E402
import prado_piscina as PP                                           # noqa: E402

F32 = np.float32
S = PA.S
SEGOE = "C:/Windows/Fonts/seguibl.ttf"
Lsun = PP.Lsun.astype(F32); HV = PP.HV.astype(F32)
SKY = lin((226, 229, 252)).astype(F32); SUN = lin((255, 248, 238)).astype(F32)
GRASS_ENV = (lin((60, 110, 34)) * 0.45).astype(F32)
PALETA = dict(rojo=(226, 38, 28), rosa=(255, 108, 176), amarillo=(255, 198, 30), azul=(38, 108, 242),
              perla=(250, 247, 248), magenta=(212, 34, 148))


# ------------------------------------------------------------------ relieve y materiales

def relief(mask, edge=0.8, round_css=1.0, dome=0.35):
    """Mapa de alturas de letra hinchada (el de prado_assets.pearl). mask float a S px por px CSS."""
    if round_css:
        mask = np.clip((ndi.gaussian_filter(mask, round_css * S) - 0.5) * 12 + 0.5, 0, 1)
    m = mask > 0.5
    d = ndi.distance_transform_edt(m)
    half = float(np.percentile(d[m], 99)) if m.any() else 1.0
    R = edge * half
    u = np.clip(d / R, 0, 1)
    h = R * np.sqrt(np.clip(1 - (1 - u) ** 2, 0, 1)) + dome * R * np.clip(d / half, 0, 1) ** 1.5
    h = ndi.gaussian_filter(h, 0.35 * R) * m
    h = ndi.gaussian_filter(h, 1.2).astype(F32)
    return h, mask.astype(F32), R


def normals(h):
    gy, gx = np.gradient(h)
    return PP.slopes_to_n(gx, gy)


def shade_pearl(n, bright=1.06):
    nz = n[..., 2]
    ndl = np.clip(n @ Lsun, 0, 1); ndh = np.clip(n @ HV, 0, 1)
    base = lin((250, 247, 248)); grass = lin((70, 120, 40))
    hemi = 0.5 * (1 + nz)
    col = base * (SKY * (0.46 * hemi ** 1.6 + 0.06)[..., None] + SUN * (0.72 * ndl)[..., None])
    col += grass * (0.10 * (1 - nz) ** 2)[..., None]
    side = np.arctan2(n[..., 1], n[..., 0])
    t = 0.5 + 0.5 * np.sin(side + 0.6)
    tint = lin((255, 214, 232)) * (1 - t)[..., None] + lin((214, 232, 255)) * t[..., None]
    w = (0.45 * (1 - nz) ** 1.2)[..., None]
    col = col * (1 - w) + col * tint / np.maximum(tint.mean(axis=2, keepdims=True), 1e-3) * w
    return (col * bright + (0.12 * ndh ** 12 + 0.20 * ndh ** 70)[..., None]).astype(F32)


def shade_candy(n, color, h=None):
    """Vinilo de color brillante (como el flotador): difuso, barniz que ve cielo arriba y hierba en los costados,
    brillo de sol nítido; un poco más claro y saturado en los cantos finos, como la gominola del cartel."""
    nz = n[..., 2]
    ndl = np.clip(n @ Lsun, 0, 1); ndh = np.clip(n @ HV, 0, 1)
    hemi = 0.5 * (1 + nz)
    base = lin(color).astype(F32)
    dif = base * (SKY * (0.34 * hemi + 0.07)[..., None] + SUN * (0.80 * ndl ** 1.1)[..., None])
    if h is not None:                                                 # gominola: luz que atraviesa los cantos
        t = np.clip(h / (np.percentile(h[h > 0], 95) + 1e-6), 0, 1) if (h > 0).any() else h
        dif = dif * (1 + 0.35 * (1 - t))[..., None]
    r = np.stack([2 * nz * n[..., 0], 2 * nz * n[..., 1], 2 * nz * nz - 1], -1)
    env = PP.sky_env(r, sun=0.0)
    w = np.clip((r[..., 2] + 0.30) / 0.45, 0, 1)[..., None]
    env = env * w + GRASS_ENV * (1 - w)
    F = (0.035 + 0.965 * (1 - nz) ** 4)[..., None]
    col = dif * (1 - F) + env * F
    col += (4.5 * ndh ** 900 + 0.70 * ndh ** 140 + 0.09 * ndh ** 16)[..., None] * SUN
    return col.astype(F32)


def shadow_alpha(alpha, shadow):
    cdx, cdy, pdx, pdy, blur = [v * S for v in shadow]
    sh_c = ndi.gaussian_filter(ndi.shift(alpha, (cdy, cdx), order=1), 0.9 * S) * 0.80
    sh_p = ndi.gaussian_filter(ndi.shift(alpha, (pdy, pdx), order=1), blur) * 0.42
    return np.clip(1 - (1 - sh_c) * (1 - sh_p), 0, 1).astype(F32)


def piece(mask, material, color=None, edge=0.8, round_css=1.0, dome=0.35, bright=1.06):
    """Una letra u objeto plano hinchado: (rgb lineal, alfa)."""
    h, m, _ = relief(mask, edge, round_css, dome)
    n = normals(h)
    if material == "perla":
        col = shade_pearl(n, bright)
    else:
        col = shade_candy(n, color, h)
    return col, np.clip(m, 0, 1)


class Layer:
    """Lienzo RGBA en lineal con sombras aparte (todas las sombras debajo de todos los cuerpos)."""

    def __init__(self, w_css, h_css):
        self.W, self.H = int(w_css * S), int(h_css * S)
        self.rgb = np.zeros((self.H, self.W, 3), F32)
        self.a = np.zeros((self.H, self.W), F32)
        self.sh = np.zeros((self.H, self.W), F32)

    def add(self, col, a, x0, y0, shadow, shadow_color=None):
        """col, a a S px; (x0, y0) esquina en px de cálculo."""
        hh, ww = a.shape
        pad = int(8 * S)
        A = np.zeros((hh + 2 * pad, ww + 2 * pad), F32); A[pad:pad + hh, pad:pad + ww] = a
        sa = shadow_alpha(A, shadow)
        ys, xs = y0 - pad, x0 - pad
        self._blend_sh(sa, xs, ys)
        i0, j0 = max(y0, 0), max(x0, 0); i1, j1 = min(y0 + hh, self.H), min(x0 + ww, self.W)
        if i0 < i1 and j0 < j1:
            sub_a = a[i0 - y0:i1 - y0, j0 - x0:j1 - x0][..., None]
            sub_c = col[i0 - y0:i1 - y0, j0 - x0:j1 - x0]
            self.rgb[i0:i1, j0:j1] = sub_c * sub_a + self.rgb[i0:i1, j0:j1] * (1 - sub_a)
            self.a[i0:i1, j0:j1] = sub_a[..., 0] + self.a[i0:i1, j0:j1] * (1 - sub_a[..., 0])

    def _blend_sh(self, sa, xs, ys):
        hh, ww = sa.shape
        i0, j0 = max(ys, 0), max(xs, 0); i1, j1 = min(ys + hh, self.H), min(xs + ww, self.W)
        if i0 < i1 and j0 < j1:
            s = sa[i0 - ys:i1 - ys, j0 - xs:j1 - xs]
            self.sh[i0:i1, j0:j1] = 1 - (1 - self.sh[i0:i1, j0:j1]) * (1 - s)

    def rgba(self):
        """Cuerpos sobre sombras; devuelve RGBA straight en sRGB."""
        sa = self.sh * (1 - self.a)
        shade = np.array([0.03, 0.07, 0.02], F32)
        out_a = self.a + sa
        body = srgb(self.rgb / np.maximum(self.a, 1e-6)[..., None])
        out_rgb = (body * self.a[..., None] + shade * sa[..., None]) / np.maximum(out_a, 1e-6)[..., None]
        return np.dstack([out_rgb, out_a])


def glyph_mask(ch, font, x, base_y, W, H):
    """Máscara de un carácter en un recorte ajustado (con su origen) para no calcular el lienzo entero."""
    bb = font.getbbox(ch, anchor="ls")
    m = int(3 * S)
    x0 = int(math.floor(x + bb[0])) - m; y0 = int(math.floor(base_y + bb[1])) - m
    w = int(bb[2] - bb[0]) + 2 * m + 2; h = int(bb[3] - bb[1]) + 2 * m + 2
    im = Image.new("L", (w, h), 0)
    ImageDraw.Draw(im).text((x - x0, base_y - y0), ch, font=font, fill=255, anchor="ls")
    return np.asarray(im).astype(F32) / 255, x0, y0


def save_layer(layer, name, crop_pad_css=1):
    out = layer.rgba()
    nz = np.nonzero(out[..., 3].max(axis=1) > 0.004)[0]; nzx = np.nonzero(out[..., 3].max(axis=0) > 0.004)[0]
    y0, y1 = max(nz[0] - S, 0), min(nz[-1] + S, out.shape[0])
    x0, x1 = max(nzx[0] - S, 0), min(nzx[-1] + S, out.shape[1])
    y0 -= y0 % S; x0 -= x0 % S
    y1 = min(y1 + (S - y1 % S) % S, out.shape[0]); x1 = min(x1 + (S - x1 % S) % S, out.shape[1])
    size = save_rgba(out[y0:y1, x0:x1], OUT / f"{name}.png")
    return size, (x0 / S, y0 / S)


def star_mask_px(size_css, rot_deg, points=8, inner=None):
    """Estrella del emblema (points=8) o estrella de n puntas, en un recorte a S px. Devuelve (máscara, N)."""
    N = int((size_css + 6) * S)
    c = N / 2
    if points == 8 and inner is None:
        P = PP.emblem_star(0, 0, size_css, rot_deg) * S + c
    else:
        R = size_css / 2 * S; r = R * (inner or 0.5)
        P = []
        for k in range(points * 2):
            a = math.radians(rot_deg - 90) + k * math.pi / points
            rr = R if k % 2 == 0 else r
            P.append((c + rr * math.cos(a), c + rr * math.sin(a)))
        P = np.array(P)
    ss = 2
    im = Image.new("L", (N * ss, N * ss), 0)
    ImageDraw.Draw(im).polygon([(x * ss, y * ss) for x, y in P], fill=255)
    return np.asarray(im.resize((N, N), Image.LANCZOS)).astype(F32) / 255, N


def titulo_color(big=78, small=20, gap=20, colors=("rojo", "rosa", "amarillo", "azul"), sala="perla", name="titulo-color"):
    """SALA espaciada y FANTÁSTICA letra a letra en colores (misma maqueta que prado_assets.titulo)."""
    pad = 12
    fb = ImageFont.truetype(str(ANTON), big * S)
    fs = ImageFont.truetype(str(ANTON), small * S)
    cap_b = fb.getbbox("FANT", anchor="ls")[1]
    cap_s = fs.getbbox("SALA", anchor="ls")[1]
    acc = fb.getbbox("Á", anchor="ls")[1]
    T = pad * S + max(0, (cap_b - acc) - gap * S)
    base_s, base_b = T - cap_s, T + gap * S - cap_b
    sp = 0.36 * small * S
    w_s = sum(fs.getlength(c) for c in "SALA") + 3 * sp
    w_b = fb.getlength("FANTÁSTICA")
    Wc, Hc = max(w_s, w_b) + 2 * pad * S, base_b + pad * S
    lay = Layer(Wc / S, Hc / S)
    x = pad * S
    for i, ch in enumerate("SALA"):
        cname = sala if isinstance(sala, str) else sala[i % len(sala)]
        mk, x0, y0 = glyph_mask(ch, fs, x, base_s, 0, 0)
        col, a = piece(mk, "perla" if cname == "perla" else "candy", PALETA.get(cname), edge=0.9, round_css=0.35)
        lay.add(col, a, x0, y0, (0.4, 0.6, 1.4, 2.0, 1.6))
        x += fs.getlength(ch) + sp
    word = "FANTÁSTICA"
    for i, ch in enumerate(word):
        xi = pad * S + fb.getlength(word[:i])
        cname = colors[i % len(colors)]
        mk, x0, y0 = glyph_mask(ch, fb, xi, base_b, 0, 0)
        col, a = piece(mk, "perla" if cname == "perla" else "candy", PALETA[cname], edge=0.8, round_css=1.1)
        lay.add(col, a, x0, y0, (0.7, 1.0, 3.2, 4.4, 3.6))
    size, (ox, oy) = save_layer(lay, name)
    info = dict(png_css=[size[0] / PA.EXPORT, size[1] / PA.EXPORT], text_left=pad - ox, sala_cap_top=T / S - oy,
                fant_cap_top=(T + gap * S) / S - oy, fant_base=base_b / S - oy, colores=list(colors))
    print(name, info)
    return info


def linea(name, segments, size_css, tracking=0.03, edge=0.9, bright=1.06):
    """Una línea de letras hinchadas en Segoe UI Black. segments: (texto, color), o ("*estrella*", color) y
    ("*margarita*", None) como separadores."""
    font = ImageFont.truetype(SEGOE, int(round(size_css * S)))
    cap = -font.getbbox("H", anchor="ls")[1]
    top_acc = -font.getbbox("ÁÚÓ", anchor="ls")[1]
    k = cap / S / 12.0
    shadow = tuple(v * max(k, 0.55) for v in (0.5, 0.7, 1.9, 2.6, 2.1))
    trk = tracking * size_css * S
    sep_w = cap * 1.05
    gap = 0.42 * cap
    star_w = cap * 1.22
    widths = []
    for txt, cname in segments:
        if txt == "*estrella*":
            widths.append(star_w + 2 * gap)
        elif txt.startswith("*"):
            widths.append(sep_w * 1.25 + 2 * gap)
        else:
            widths.append(font.getlength(txt) + trk * (len(txt) - 1))
    pad = 8 * S
    Wc = sum(widths) + 2 * pad
    base = pad + top_acc
    Hc = base + 0.35 * cap + pad
    lay = Layer(Wc / S, Hc / S)
    x = pad
    for (txt, cname), w in zip(segments, widths):
        if txt == "*estrella*":
            mk, N = star_mask_px(star_w / S, 0.0)
            col, a = piece(mk, "candy", PALETA[cname or "rojo"], edge=0.85, round_css=0.08, dome=0.6)
            lay.add(col, a, int(x + gap + star_w / 2 - N / 2), int(base - cap / 2 - N / 2), shadow)
        elif txt == "*margarita*":
            from prado_medalla import daisy
            drgb, da = daisy(sep_w / S * 1.25, n_pet=17, seed=13)
            dn = da.shape[0]
            lay.add(PP.lin01(drgb), da.astype(F32), int(x + gap + sep_w * 1.25 / 2 - dn / 2), int(base - cap / 2 - dn / 2), shadow)
        else:
            for i, ch in enumerate(txt):
                if ch == " ":
                    continue
                xi = x + font.getlength(txt[:i]) + trk * i
                mk, x0, y0 = glyph_mask(ch, font, xi, base, 0, 0)
                col, a = piece(mk, "perla" if cname == "perla" else "candy", PALETA.get(cname), edge=edge, round_css=0.3,
                               bright=bright)
                lay.add(col, a, x0, y0, shadow)
        x += w
    size, (ox, oy) = save_layer(lay, name)
    info = dict(png_css=[size[0] / PA.EXPORT, size[1] / PA.EXPORT], text_left=pad / S - ox,
                cap_top=(base - cap) / S - oy, base=base / S - oy, cap=cap / S)
    print(name, info)
    return info


# ------------------------------------------------------------------ objetos del prado

def sphere_piece(R_css, color):
    N = int((2 * R_css + 2) * S) | 1
    c = N / 2
    yy, xx = (np.mgrid[0:N, 0:N].astype(F32) + 0.5 - c) / S
    rr = np.hypot(xx, yy) / R_css
    a = np.clip((1 - rr) * R_css * S + 0.5, 0, 1)
    nz = np.sqrt(np.clip(1 - rr ** 2, 0, 1))
    n = PP.nrm(np.dstack([xx / R_css, yy / R_css, nz]).astype(F32))
    return shade_candy(n, color), a.astype(F32)


def obj_bolitas(name, n=22, spread=7.5, rmin=1.1, rmax=1.9, seed=2, colors=("magenta", "rosa", "magenta")):
    """Mata de flores de bolitas magenta (las del cartel)."""
    rng = np.random.default_rng(seed)
    pts = []
    tries = 0
    while len(pts) < n and tries < 4000:
        tries += 1
        rr = spread * math.sqrt(rng.random()); a = rng.uniform(0, 2 * math.pi)
        x, y = rr * math.cos(a), rr * 0.85 * math.sin(a)
        r = rng.uniform(rmin, rmax) * (1 - 0.25 * rr / spread)
        if all(math.hypot(x - p[0], y - p[1]) > 0.8 * (r + p[2]) for p in pts):
            pts.append((x, y, r, colors[rng.integers(len(colors))]))
    W = 2 * spread + 2 * rmax + 16
    lay = Layer(W, W)
    for x, y, r, cname in sorted(pts, key=lambda p: p[2]):
        col, a = sphere_piece(r, PALETA[cname])
        N = a.shape[0]
        lay.add(col, a, int((W / 2 + x) * S - N / 2), int((W / 2 + y) * S - N / 2), (0.3, 0.45, 0.9, 1.3, 1.0))
    size, (ox, oy) = save_layer(lay, name)
    return dict(png_css=[size[0] / PA.EXPORT, size[1] / PA.EXPORT], center=[W / 2 - ox, W / 2 - oy])


def obj_estrella(name, size=26, points=5, rot=-12, color="azul", inner=0.52, dots=None):
    """Estrella de gominola del cartel (azul), o la rosa con lunares granate."""
    mk, N = star_mask_px(size, rot, points=points, inner=inner)
    col, a = piece(mk, "candy", PALETA[color], edge=0.95, round_css=0.9, dome=0.9)
    if dots:
        rng = np.random.default_rng(5)
        yy, xx = np.mgrid[0:N, 0:N].astype(F32)
        for _ in range(dots):
            cx, cy = rng.uniform(0.28, 0.72) * N, rng.uniform(0.28, 0.72) * N
            r = rng.uniform(0.55, 1.0) * S
            m = np.clip((r - np.hypot(xx - cx, yy - cy)) / 2.0, 0, 1) * (a > 0.9)
            col = col * (1 - m[..., None]) + col * np.array([0.30, 0.05, 0.12], F32) * m[..., None]
    W = size + 22
    lay = Layer(W, W)
    lay.add(col, a, int(W * S / 2 - N / 2 - 2 * S), int(W * S / 2 - N / 2 - 2 * S), (0.6, 0.9, 2.6, 3.6, 2.8))
    size_px, (ox, oy) = save_layer(lay, name)
    return dict(png_css=[size_px[0] / PA.EXPORT, size_px[1] / PA.EXPORT])


def obj_margaritas(name, sizes=(15.0, 11.5, 9.0), offs=((0, 0), (11.5, 6.5), (3.5, 12.0)), seed=21):
    from prado_medalla import daisy
    W = 46
    lay = Layer(W, W)
    for k, (dsz, (ox_, oy_)) in enumerate(zip(sizes, offs)):
        drgb, da = daisy(dsz, n_pet=19 if dsz > 12 else 17, seed=seed + k)
        dn = da.shape[0]
        lay.add(PP.lin01(drgb), da.astype(F32), int((16 + ox_ + dsz / 2) * S - dn / 2),
                int((14 + oy_ + dsz / 2) * S - dn / 2), (0.4, 0.6, 1.4, 2.0, 1.4))
    size, (ox, oy) = save_layer(lay, name)
    return dict(png_css=[size[0] / PA.EXPORT, size[1] / PA.EXPORT])


def obj_bolas(name, rs=(2.6, 2.0), offs=((0, 0), (6.5, 3.5)), color="rojo"):
    W = 24
    lay = Layer(W, W)
    for r, (x, y) in zip(rs, offs):
        col, a = sphere_piece(r, PALETA[color])
        N = a.shape[0]
        lay.add(col, a, int((8 + x) * S - N / 2), int((8 + y) * S - N / 2), (0.35, 0.5, 1.2, 1.7, 1.2))
    size, (ox, oy) = save_layer(lay, name)
    return dict(png_css=[size[0] / PA.EXPORT, size[1] / PA.EXPORT])


def lineas():
    out = {}
    out["linea-invitacion"] = linea("linea-invitacion", [("INVITACIÓN", "amarillo"), ("*estrella*", "rojo"),
                                                          ("1 PERSONA", "perla")], 11.5)
    out["linea-fecha"] = linea("linea-fecha", [("JUEVES", "perla"), (" 19 NOV", "rosa"), ("*margarita*", None),
                                               ("00:00 — 04:30", "perla")], 17.0)
    out["linea-calle"] = linea("linea-calle", [("RÚA DOS LOUREIROS, 16", "perla"), ("*estrella*", "rojo"),
                                               ("SANTIAGO", "amarillo")], 12.0)
    return out


def lineas_v5():
    """Variante con el título en perla, un pelín rediseñada (05-11): textos solo en tonos claros (perla, amarillo,
    rosa); el rojo, el azul y el magenta van en los objetos."""
    out = {}
    out["linea-invitacion-v5"] = linea("linea-invitacion-v5", [("*estrella*", "rojo"), ("INVITACIÓN", "rosa"),
                                                                ("*estrella*", "rojo")], 13.5, tracking=0.06)
    out["linea-fecha-v5"] = linea("linea-fecha-v5", [("JUEVES", "perla"), (" 19 NOV", "amarillo"), ("*margarita*", None),
                                                     ("00:00 — 04:30", "perla")], 17.0, bright=1.12)
    out["linea-calle-v5"] = linea("linea-calle-v5", [("RÚA DOS LOUREIROS, 16", "perla"), ("*estrella*", "rojo"),
                                                     ("SANTIAGO", "rosa")], 15.5, tracking=0.035, bright=1.14)
    return out


def lineas_v6():
    """v5 con los retoques del 05-11: sin estrellitas rojas, la calle en rosa (SANTIAGO en perla, con punto medio),
    raya corta (semirraya) en el horario."""
    out = {}
    out["linea-invitacion-v6"] = linea("linea-invitacion-v6", [("INVITACIÓN", "rosa")], 13.5, tracking=0.06)
    out["linea-fecha-v6"] = linea("linea-fecha-v6", [("JUEVES", "perla"), (" 19 NOV", "amarillo"), ("*margarita*", None),
                                                     ("00:00 – 04:30", "perla")], 17.0, bright=1.12)
    out["linea-calle-v6"] = linea("linea-calle-v6", [("RÚA DOS LOUREIROS, 16", "rosa"),
                                                     (" · SANTIAGO", "perla")], 15.5, tracking=0.035, bright=1.14)
    return out


def lineas_v7():
    """05-11: la calle en amarillo (en v6 iba en rosa); mismo tamaño y misma maqueta."""
    return {"linea-calle-v7": linea("linea-calle-v7", [("RÚA DOS LOUREIROS, 16", "amarillo"),
                                                       (" · SANTIAGO", "perla")], 15.5, tracking=0.035, bright=1.14)}


def objetos():
    return {"obj-bolitas": obj_bolitas("obj-bolitas", n=30, spread=9.0, rmin=1.2, rmax=2.1),
            "obj-bolitas-2": obj_bolitas("obj-bolitas-2", n=14, spread=5.5, seed=9),
            "obj-estrella-azul": obj_estrella("obj-estrella-azul", 26, 5, -14, "azul", inner=0.47),
            "obj-estrella-rosa": obj_estrella("obj-estrella-rosa", 21, 5, 18, "rosa", inner=0.47, dots=9),
            "obj-margaritas": obj_margaritas("obj-margaritas", sizes=(18.0, 13.5, 10.5), offs=((0, 0), (14.0, 7.5), (4.0, 14.5))),
            "obj-bolas": obj_bolas("obj-bolas")}


if __name__ == "__main__":
    what = sys.argv[1:] or ["titulo", "lineas", "objetos"]
    p = OUT / "letras.json"
    info = json.loads(p.read_text()) if p.exists() else {}
    if "titulo" in what:
        info["titulo-color"] = titulo_color()
    if "lineas" in what:
        info.update(lineas())
    if "v5" in what:
        info.update(lineas_v5())
    if "v6" in what:
        info.update(lineas_v6())
    if "v7" in what:
        info.update(lineas_v7())
    if "objetos" in what:
        info.update(objetos())
    p.write_text(json.dumps(info, indent=1))
