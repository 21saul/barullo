"""Assets de la invitación «Prado» (Sala Fantástica, 19-11-2026): estilo B (gran titular) y su reverso, con el mundo
del cartel animado (bocetos/animaciones/carteles/08-fantastica-prado).

Todo sale de renders que ya existen del cartel, sin lanzar Blender:
  fondo-anverso.webp   césped limpio del fotograma 1 (antes de que aparezca nada), franja baja del encuadre story
  chapa-floral.png     la chapa floral v3 (moneda de oro, pétalos de esmalte, rubí), recortada del primer plano v3_chapa2
  titulo-perla.png     SALA / FANTÁSTICA en Anton como letras de perla hinchadas (mapa de alturas por distancia al borde
                       y la misma luz que el cartel: sol arriba a la izquierda, cielo lavanda, sombra en la hierba)
  logo-perla.png       el wordmark suavizado del cartel (wm-rojo-suave.svg) hinchado igual, para la cabecera
  reverso-prado.webp   el logo de perla tumbado en la hierba del fotograma 330, centrado como el reverso lacado

python prado_assets.py            (escribe en ../prado/)
Las letras se calculan a 8 px por px CSS y se guardan a 4x (la entrada mide 529x189 px CSS = 140x50 mm).
"""
import json, math, re, sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as ndi

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[3]
sys.path.insert(0, str(REPO / "tools/blender-pipeline/barullo_pipeline"))
from paths import RENDER  # noqa: E402  (solo el módulo de rutas: el paquete entero importa bpy)

OUT = HERE.parent / "prado"
OUT.mkdir(exist_ok=True)
FR = RENDER / "carteles/fantastica-prado"
ANTON = REPO / "remotion/public/fonts/Anton-Regular.ttf"
WM = HERE.parent / "assets/wm-rojo-suave.svg"
S = 8            # px de cálculo por px CSS
EXPORT = 4       # px guardados por px CSS


# ------------------------------------------------------------------ perla hinchada

def srgb(lin):
    lin = np.clip(lin, 0, 1)
    return np.where(lin <= 0.0031308, lin * 12.92, 1.055 * lin ** (1 / 2.4) - 0.055)


def lin(c):
    c = np.asarray(c, float) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def pearl(mask, edge=0.8, round_css=1.0, dome=0.35, shadow=(0.7, 1.0, 3.2, 4.4, 3.6), gloss=1.0, expo=1.06):
    """Letra de perla hinchada sobre la hierba. mask float 0..1 a S px por px CSS.
    edge = radio del canto redondo en fracción del medio grosor de asta; round_css = esquinas suavizadas en planta;
    dome = cuánto sube el lomo hacia el centro (cojín, no tabla). shadow = (contacto dx, dy, proyectada dx, dy,
    desenfoque) en px CSS. Devuelve RGBA float con la sombra sobre transparente."""
    if round_css:
        mask = np.clip((ndi.gaussian_filter(mask, round_css * S) - 0.5) * 12 + 0.5, 0, 1)
    m = mask > 0.5
    d = ndi.distance_transform_edt(m)
    half = float(np.percentile(d[m], 99))                          # medio grosor de asta
    R = edge * half
    u = np.clip(d / R, 0, 1)
    h = R * np.sqrt(np.clip(1 - (1 - u) ** 2, 0, 1))              # canto: vertical en el borde, redondo
    h += dome * R * np.clip(d / half, 0, 1) ** 1.5                 # lomo que sube suave hacia el eje
    h = ndi.gaussian_filter(h, 0.35 * R) * m                       # sin aristas en el eje medio
    h = ndi.gaussian_filter(h, 1.2)
    gy, gx = np.gradient(h)
    n = np.dstack([-gx, -gy, np.ones_like(h)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    L = np.array([-0.42, -0.58, 0.70]); L /= np.linalg.norm(L)     # sol arriba a la izquierda, como el cartel
    H = L + np.array([0, 0, 1.0]); H /= np.linalg.norm(H)
    ndl = np.clip(n @ L, 0, 1)
    ndh = np.clip(n @ H, 0, 1)
    nz = n[..., 2]
    base = lin((250, 247, 248))
    sky = lin((226, 229, 252))                                     # cielo lavanda en las caras que no ven el sol
    sun = lin((255, 248, 238))
    grass = lin((70, 120, 40))
    hemi = 0.5 * (1 + nz)
    col = base * (sky * (0.46 * hemi ** 1.6 + 0.06)[..., None] + sun * (0.72 * ndl)[..., None])
    col += grass * (0.10 * (1 - nz) ** 2)[..., None]               # rebote verde de la hierba en los costados
    side = np.arctan2(n[..., 1], n[..., 0])                        # nácar: rosa / azul según la pendiente
    t = 0.5 + 0.5 * np.sin(side + 0.6)
    tint = lin((255, 214, 232)) * (1 - t)[..., None] + lin((214, 232, 255)) * t[..., None]
    w = (0.45 * (1 - nz) ** 1.2)[..., None]
    col = col * (1 - w) + col * tint / np.maximum(tint.mean(axis=2, keepdims=True), 1e-3) * w
    col = col * expo + (gloss * (0.12 * ndh ** 12 + 0.20 * ndh ** 70))[..., None]
    rgb = srgb(col)
    a = np.clip(mask, 0, 1)
    cdx, cdy, pdx, pdy, blur = [v * S for v in shadow]             # sombra: contacto corta + proyectada suave
    sh_c = ndi.gaussian_filter(ndi.shift(mask, (cdy, cdx), order=1), 0.9 * S) * 0.80
    sh_p = ndi.gaussian_filter(ndi.shift(mask, (pdy, pdx), order=1), blur) * 0.42
    sa = np.clip(1 - (1 - sh_c) * (1 - sh_p), 0, 1) * (1 - a)
    shade = np.array([0.03, 0.07, 0.02])
    out_a = a + sa
    out_rgb = (rgb * a[..., None] + shade * sa[..., None]) / np.maximum(out_a, 1e-6)[..., None]
    return np.dstack([out_rgb, out_a]), R


def save_rgba(arr, path, scale_from=S, scale_to=EXPORT):
    im = Image.fromarray((np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8), "RGBA")
    if scale_from != scale_to:
        w, h = im.size
        # reducir en premultiplicado para que el borde no se aclare
        pre = np.asarray(im).astype(float) / 255
        pre[..., :3] *= pre[..., 3:4]
        pim = Image.fromarray((pre * 255 + 0.5).astype(np.uint8), "RGBA")
        pim = pim.resize((round(w * scale_to / scale_from), round(h * scale_to / scale_from)), Image.LANCZOS)
        p = np.asarray(pim).astype(float) / 255
        p[..., :3] /= np.maximum(p[..., 3:4], 1e-6)
        im = Image.fromarray((np.clip(p, 0, 1) * 255 + 0.5).astype(np.uint8), "RGBA")
    im.save(path, optimize=True)
    return im.size


def radius_for(mask, q=90):
    d = ndi.distance_transform_edt(mask > 0.5)
    return float(np.percentile(d[d > 0], q))


# ------------------------------------------------------------------ título SALA / FANTÁSTICA

def titulo(big=78, small=20, gap=20):
    """SALA espaciada y FANTÁSTICA debajo; gap = de la cabeza de SALA a la de FANTÁSTICA (px CSS). La tilde de la Á
    sube junto a SALA en vez de robar altura."""
    pad = 12                                                        # px CSS de margen para la sombra
    fb = ImageFont.truetype(str(ANTON), big * S)
    fs = ImageFont.truetype(str(ANTON), small * S)
    cap_b = fb.getbbox("FANT", anchor="ls")[1]                     # negativo: cabeza sobre la línea base
    cap_s = fs.getbbox("SALA", anchor="ls")[1]
    acc = fb.getbbox("Á", anchor="ls")[1]
    T = pad * S + max(0, (cap_b - acc) - gap * S)                  # cabeza de SALA
    base_s, base_b = T - cap_s, T + gap * S - cap_b
    sp = 0.36 * small * S
    w_s = sum(fs.getlength(c) for c in "SALA") + 3 * sp
    w_b = fb.getlength("FANTÁSTICA")
    img = Image.new("L", (int(max(w_s, w_b) + 2 * pad * S), int(base_b + pad * S)), 0)
    d = ImageDraw.Draw(img)
    x = pad * S
    for ch in "SALA":
        d.text((x, base_s), ch, font=fs, fill=255, anchor="ls")
        x += fs.getlength(ch) + sp
    d.text((pad * S, base_b), "FANTÁSTICA", font=fb, fill=255, anchor="ls")
    mask = np.asarray(img).astype(float) / 255
    yy, xx = np.mgrid[0:mask.shape[0], 0:mask.shape[1]]
    is_s = (yy < base_s + 2 * S) & (xx < pad * S + w_s + 2 * S)    # SALA; la tilde de la Á queda a su derecha
    m_s, m_b = mask * is_s, mask * ~is_s
    a, rs = pearl(m_s, edge=0.9, round_css=0.35, shadow=(0.4, 0.6, 1.4, 2.0, 1.6))
    b, rb = pearl(m_b, edge=0.8, round_css=1.1, shadow=(0.7, 1.0, 3.2, 4.4, 3.6))
    out = np.zeros_like(a)                                          # unir en premultiplicado (no se tocan)
    for layer in (a, b):
        al = layer[..., 3:4]
        out[..., :3] = layer[..., :3] * al + out[..., :3] * (1 - al)
        out[..., 3:4] = al + out[..., 3:4] * (1 - al)
    out[..., :3] /= np.maximum(out[..., 3:4], 1e-6)
    nz = np.nonzero(out[..., 3].max(axis=1) > 0.004)[0]; nzx = np.nonzero(out[..., 3].max(axis=0) > 0.004)[0]
    y0, y1 = max(nz[0] - S, 0), min(nz[-1] + S, out.shape[0])
    x0, x1 = max(nzx[0] - S, 0), min(nzx[-1] + S, out.shape[1])
    y0 -= y0 % S; x0 -= x0 % S                                      # recorte en px CSS enteros
    y1 = min(y1 + (S - y1 % S) % S, out.shape[0]); x1 = min(x1 + (S - x1 % S) % S, out.shape[1])
    out = out[y0:y1, x0:x1]
    size = save_rgba(out, OUT / "titulo-perla.png")
    info = dict(png_css=[size[0] / EXPORT, size[1] / EXPORT], text_left=(pad * S - x0) / S, sala_cap_top=(T - y0) / S,
                fant_cap_top=(T + gap * S - y0) / S, fant_base=(base_b - y0) / S, radius_px_css=[rs / S, rb / S])
    print("titulo", info)
    return info


# ------------------------------------------------------------------ logo de perla (wordmark del cartel)

def parse_path(d):
    toks = re.findall(r"[MLCZ]|-?\d*\.?\d+(?:e-?\d+)?", d)
    polys, cur, i, cmd = [], [], 0, None
    while i < len(toks):
        t = toks[i]
        if t in "MLCZ":
            cmd = t; i += 1
            if cmd == "Z":
                if len(cur) >= 3:
                    polys.append(cur)
                cur = []
            continue
        if cmd in ("M", "L"):
            cur.append((float(toks[i]), float(toks[i + 1]))); i += 2
        elif cmd == "C":
            x0, y0 = cur[-1]
            c = [float(v) for v in toks[i:i + 6]]; i += 6
            for s in np.linspace(0, 1, 13)[1:]:
                u = 1 - s
                cur.append((u ** 3 * x0 + 3 * u * u * s * c[0] + 3 * u * s * s * c[2] + s ** 3 * c[4],
                            u ** 3 * y0 + 3 * u * u * s * c[1] + 3 * u * s * s * c[3] + s ** 3 * c[5]))
    if len(cur) >= 3:
        polys.append(cur)
    return polys


def logo(width_css=60):
    src = WM.read_text(encoding="utf-8")
    vb = [float(v) for v in re.search(r'viewBox="([^"]+)"', src).group(1).split()]
    k = width_css * S / vb[2]
    pad = 6
    Wp, Hp = int((width_css + 2 * pad) * S), int((vb[3] * k) + 2 * pad * S)
    acc = np.zeros((Hp, Wp), bool)
    for dd in re.findall(r'\sd="([^"]+)"', src):
        for poly in parse_path(dd):
            im = Image.new("1", (Wp, Hp), 0)
            ImageDraw.Draw(im).polygon([((x - vb[0]) * k + pad * S, (y - vb[1]) * k + pad * S) for x, y in poly], fill=1)
            acc ^= np.asarray(im, bool)                             # evenodd
    mask = ndi.gaussian_filter(acc.astype(float), 0.6)
    out, _ = pearl(mask, edge=0.9, round_css=0.3, shadow=(0.3, 0.45, 0.9, 1.3, 1.0))
    size = save_rgba(out, OUT / "logo-perla.png")
    info = dict(png_css=[size[0] / EXPORT, size[1] / EXPORT], logo_left=pad, logo_top=pad, logo_w=width_css, logo_h=vb[3] * k / S)
    print("logo", info)
    return info


# ------------------------------------------------------------------ chapa floral (primer plano v3_chapa2)

def chapa():
    src = Image.open(FR / "sketch/v3_chapa2.png").convert("RGB")
    cx, cy, a, b, ang = 378.06, 385.14, 268.05 - 2.6, 281.71 - 2.6, math.radians(79.26)   # elipse ajustada al canto
    ss = 4
    w, h = src.size
    yy, xx = np.mgrid[0:h * ss, 0:w * ss] / ss
    dx, dy = xx - cx, yy - cy
    ca, sa = math.cos(ang), math.sin(ang)
    u = dx * ca + dy * sa
    v = -dx * sa + dy * ca
    inside = ((u / a) ** 2 + (v / b) ** 2 <= 1).astype(np.float32)
    alpha = inside.reshape(h, ss, w, ss).mean(axis=(1, 3))
    rgba = np.dstack([np.asarray(src), (alpha * 255).astype(np.uint8)])
    im = Image.fromarray(rgba, "RGBA")
    ys, xs = np.nonzero(alpha > 0)
    im = im.crop((xs.min() - 2, ys.min() - 2, xs.max() + 3, ys.max() + 3))
    k = 1.6
    im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    from PIL import ImageFilter
    rgb = im.convert("RGB").filter(ImageFilter.UnsharpMask(radius=1.6, percent=45, threshold=2))
    im = Image.merge("RGBA", (*rgb.split(), im.getchannel("A")))
    # briznas del primer plano que cruzan la chapa (verdes sobre el oro, lila sobre el pétalo rosa): en recorte parecen
    # arañazos. Líneas finas = lo que un cierre morfológico de 9 px borra, con tono de hierba o lila, en el cuadrante
    # de abajo a la izquierda (donde están); se rellenan con el píxel limpio más cercano.
    arr = np.asarray(im).astype(float)
    c, al = arr[..., :3], arr[..., 3]
    clo = np.dstack([ndi.grey_closing(c[..., i], size=(9, 9)) for i in range(3)])
    r_, g_, b_ = c[..., 0], c[..., 1], c[..., 2]
    tone = ((g_ > r_ * 1.04) & (g_ > b_ * 1.15)) | ((b_ > r_) & (b_ > g_ * 1.08))
    yy, xx = np.mgrid[0:c.shape[0], 0:c.shape[1]]
    cand = ((clo - c).max(axis=2) > 14) & tone & (al > 250) & (xx < 345) & (yy > 380) & (yy < 815)
    lab, _ = ndi.label(ndi.binary_dilation(cand, iterations=2))
    blade = np.zeros_like(cand)
    for i, sl in enumerate(ndi.find_objects(lab), 1):
        comp = lab[sl] == i
        if comp.sum() > 30 and max(comp.shape) > 22:
            blade[sl] |= comp
    blade = ndi.binary_dilation(blade, iterations=1)
    _, (iy, ix) = ndi.distance_transform_edt(blade, return_indices=True)
    fill = c[iy, ix]
    soft = np.dstack([ndi.gaussian_filter(fill[..., i], 2.0) for i in range(3)])
    c = np.where(blade[..., None], soft, c)
    # canto: el antialias de la elipse arrastra hierba; quitarle el verde al borde
    edge = (al > 0) & (al < 250)
    gray = c.mean(axis=2, keepdims=True)
    warm = np.dstack([gray[..., 0] * 1.08, gray[..., 0] * 0.98, gray[..., 0] * 0.80])
    c = np.where(edge[..., None], warm, c)
    im = Image.fromarray(np.dstack([np.clip(c, 0, 255), al]).astype(np.uint8), "RGBA")
    print("briznas", int(blade.sum()), "px")
    im.save(OUT / "chapa-floral.png", optimize=True)
    print("chapa", im.size)


# ------------------------------------------------------------------ fondos sacados de los fotogramas

def fondos():
    f1 = Image.open(FR / "story_world/f_0001.png").convert("RGB")
    f1.crop((0, 1480, 1080, 1866)).save(OUT / "fondo-anverso.webp", quality=93, method=6)
    f330 = Image.open(FR / "story_world/f_0330.png").convert("RGB")
    f330.crop((0, 323, 1080, 709)).save(OUT / "reverso-prado.webp", quality=93, method=6)
    print("fondos ok")


if __name__ == "__main__":
    what = sys.argv[1:] or ["fondos", "chapa", "logo", "titulo"]
    info = {}
    for wname in what:
        r = globals()[wname]()
        if r:
            info[wname] = r
    if info:
        p = OUT / "medidas.json"
        old = json.loads(p.read_text()) if p.exists() else {}
        old.update(info)
        p.write_text(json.dumps(old, indent=1))
