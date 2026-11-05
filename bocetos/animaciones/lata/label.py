"""Barullo can label: dieline textures for lata.py and the web preview.
python label.py [out_dir]   -> colour, metal/roughness, height and normal maps (4096 wide) + 2048 web copies

Label: 208 mm around x 90 mm tall (330 ml can, label from z = 11 to 101 mm). Texture u = around, v = down.
Front (wordmark) centred at u = 0.25, back panel at u = 0.75, so nothing crosses the seam at u = 0.
"""
import sys, math, json, re, os
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = "Z:/home/ddev/www/barullo/"
OUT = sys.argv[1] if len(sys.argv) > 1 else "C:/Users/Veintiuno/barullo-render/lata/tex"
WEB = sys.argv[2] if len(sys.argv) > 2 else ROOT + "bocetos/web/lata/media"
CIRC, HGT = 208.0, 90.0
W = 4096
H = round(W * HGT / CIRC)
SS = 2                                   # masks are drawn at 2x and downsampled
w, h = W * SS, H * SS
PX = w / CIRC                            # drawing pixels per mm


def mm(v):
    return v * PX


def font(name, size_mm, weight=None):
    path = {"display": ROOT + "remotion/public/fonts/Anton-Regular.ttf",
            "ui": ROOT + "remotion/public/fonts/SpaceGrotesk.ttf",
            "sym": "C:/Windows/Fonts/seguisym.ttf"}[name]
    f = ImageFont.truetype(path, int(mm(size_mm)))
    if weight:
        try:
            f.set_variation_by_name(weight)
        except Exception:
            pass
    return f


def svg_polys(path, which=0):
    d = re.findall(r'd="([^"]+)"', open(path).read())[which]
    return [np.array(p, float) for p in (re.findall(r"([\d.]+) ([\d.]+)", sp) for sp in d.split("Z")) if len(p) >= 3]


def inside(pt, poly):
    x, y = pt
    j, n, c = len(poly) - 1, len(poly), False
    for i in range(n):
        xi, yi, xj, yj = poly[i][0], poly[i][1], poly[j][0], poly[j][1]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi + 1e-12) + xi:
            c = not c
        j = i
    return c


def draw_polys(dr, polys, ox, oy, s, fill=255, src_box=None):
    """Polygons in svg units -> image, outers white, holes (first point inside another poly) black.
    `s` is pixels per svg unit, (ox, oy) the image position of the svg box origin."""
    holes = [i for i, p in enumerate(polys) if any(inside(p[0], q) for j, q in enumerate(polys) if j != i)]
    for i, p in enumerate(polys):
        if i in holes:
            continue
        dr.polygon([(ox + x * s, oy + y * s) for x, y in p], fill=fill)
    for i in holes:
        dr.polygon([(ox + x * s, oy + y * s) for x, y in polys[i]], fill=0)


def star8(cx, cy, r, inner=0.765, rot=0.0):
    pts = []
    for k in range(16):
        a = rot + k * math.pi / 8
        rr = r if k % 2 == 0 else r * inner
        pts.append((cx + rr * math.cos(a), cy + rr * math.sin(a)))
    return pts


def layer():
    im = Image.new("L", (w, h), 0)
    return im, ImageDraw.Draw(im)


def text_rotated(base, txt, f, cx, cy, angle, fill=255):
    tw, th = f.getbbox(txt)[2:]
    tmp = Image.new("L", (tw + 8, th + 8), 0)
    ImageDraw.Draw(tmp).text((4, 4), txt, font=f, fill=fill)
    tmp = tmp.rotate(angle, expand=True)
    base.paste(tmp, (int(cx - tmp.width / 2), int(cy - tmp.height / 2)), tmp)


# ----------------------------------------------------------------------------- layers (drawn at 2x)
# relief levels are composed later: each mask gets its own height, roughness and colour
logo, d_logo = layer()        # wordmark + emblem: highest relief, polished (red enamel in the 'rojo' finish)
hi, d_hi = layer()            # raised details: panel text, barcode, stars, bands
mid, d_mid = layer()          # lattice lines and ribs: low relief
pat, d_pat = layer()          # lattice stars (cleared around the logo, the mascot and the panel)
rec, d_rec = layer()          # recessed areas: the back panel
keep, d_keep = layer()        # pattern is cleared here (around the logo and under the panel)

# wordmark, 84 mm wide, centred at u = 0.25, a little above the middle
WM = json.load(open(ROOT + "bocetos/disenos/logo/lettering-kufi/wordmark.json"))
s = mm(84.0) / WM["w"]
wx, wy = mm(CIRC * 0.25) - mm(84.0) / 2, mm(27.0)
draw_polys(d_logo, [np.array(p) for p in WM["polys"]], wx, wy, s)
d_keep.rectangle([wx - mm(7), wy - mm(7), wx + mm(84) + mm(7), wy + WM["h"] * s + mm(7)], fill=255)

EM_RING = svg_polys(ROOT + "public/media/brand/emblema.svg", 1)
EM_IN = svg_polys(ROOT + "public/media/brand/emblema.svg", 0)

# the seam (u = 0.0 / 1.0): a line of type drawn twice so it wraps; no badge here, the logo breathes
for ox in (0.0, float(w)):
    text_rotated(hi, "BARULLO CLUB · VIGO", font("display", 4.4), ox, mm(45.0), 90)
    d_keep.rectangle([ox - mm(4.5), mm(10), ox + mm(4.5), mm(80)], fill=255)
# the other side (u = 0.5): the tagline, vertical as well
text_rotated(hi, "FIESTA DE MÚSICA URBANA Y CULTURA CLUB", font("display", 3.6), mm(CIRC * 0.5), mm(45.0), 90)
d_keep.rectangle([mm(CIRC * 0.5) - mm(4), mm(10), mm(CIRC * 0.5) + mm(4), mm(80)], fill=255)

# girih: star-and-cross tessellation. Eight-point stars on a square grid, almost touching, as double outlines
# (the interlace of zellige), with a small solid star in every cross-shaped gap
P = mm(15.0)
R = mm(6.9)
cols, rows = int(w / P) + 2, int(h / P) + 2
for j in range(rows):
    for i in range(cols):
        cx, cy = i * P, j * P
        for rr, wd in ((R, mm(0.55)), (R * 0.80, mm(0.40))):
            pts = star8(cx, cy, rr, rot=math.pi / 8)
            d_mid.line(pts + [pts[0]], fill=255, width=int(wd), joint="curve")
        d_pat.polygon(star8(cx + P / 2, cy + P / 2, mm(2.0), rot=0.0), fill=255)
        d_pat.polygon(star8(cx, cy, mm(1.3), rot=math.pi / 8), fill=255)

# friezes near the neck and the base: a sebka zigzag with a small star in every bay, 6 mm tall
for y0 in (mm(1.2), h - mm(7.2)):
    step = mm(6.0)
    zig = []
    x = -step
    k = 0
    while x < w + step:
        zig.append((x, y0 + (mm(0.6) if k % 2 == 0 else mm(5.4))))
        x += step / 2
        k += 1
    d_hi.line(zig, fill=255, width=int(mm(0.5)), joint="curve")
    x = 0.0
    while x < w:
        d_hi.polygon(star8(x + step / 2, y0 + mm(1.9), mm(1.05), rot=math.pi / 8), fill=255)
        d_hi.polygon(star8(x, y0 + mm(4.1), mm(1.05), rot=math.pi / 8), fill=255)
        x += step
d_keep.rectangle([0, 0, w, mm(8.4)], fill=255)
d_keep.rectangle([0, h - mm(8.4), w, h], fill=255)

# back panel: recessed card at u = 0.75, 62 x 68 mm, raised type inside
PW, PH = mm(62.0), mm(68.0)
px0, py0 = mm(CIRC * 0.75) - PW / 2, mm(11.0)
d_rec.rounded_rectangle([px0, py0, px0 + PW, py0 + PH], radius=mm(2.0), fill=255)
d_keep.rectangle([px0 - mm(4), py0 - mm(4), px0 + PW + mm(4), py0 + PH + mm(4)], fill=255)
d_hi.rounded_rectangle([px0, py0, px0 + PW, py0 + PH], radius=mm(2.0), outline=255, width=int(mm(0.5)))
d_hi.text((px0 + mm(3), py0 + mm(2)), "330 ml", font=font("display", 9.0), fill=255)
d_hi.text((px0 + mm(27.5), py0 + mm(8.6)), "bebida de club", font=font("ui", 2.6, "Medium"), fill=255)
d_hi.text((px0 + mm(3), py0 + mm(17.5)), "Agítese en la pista. Mantener en frío hasta las 23:59.", font=font("ui", 2.2, "Medium"), fill=255)
d_hi.text((px0 + mm(3), py0 + mm(20.6)), "No apto para quien no baila.", font=font("ui", 2.2, "Medium"), fill=255)
# nutrition-style table
ty = py0 + mm(24.5)
d_hi.rectangle([px0 + mm(3), ty, px0 + mm(39), ty + mm(4.6)], fill=255)
d_hi.text((px0 + mm(4), ty + mm(0.7)), "INFORMACIÓN NOCTURNA", font=font("display", 3.2), fill=0)
rowsT = [("Energía", "toda la noche"), ("Techno", "35 %"), ("Urbano", "40 %"), ("DnB · Afro", "25 %"),
         ("Azúcares", "0 g"), ("Reguetón", "sin límite"), ("Aforo", "400 · +18")]
fr = font("ui", 2.5, "Medium")
for k, (a, b) in enumerate(rowsT):
    yy = ty + mm(6.0) + k * mm(3.4)
    d_hi.text((px0 + mm(3.5), yy), a, font=fr, fill=255)
    d_hi.text((px0 + mm(39) - fr.getbbox(b)[2], yy), b, font=fr, fill=255)
    d_hi.line([(px0 + mm(3), yy + mm(3.1)), (px0 + mm(39), yy + mm(3.1))], fill=255, width=int(mm(0.18)))
fy = py0 + mm(58.5)
for k, line in enumerate(("Hecho en Vigo, Galicia.", "Jue 23:59–05:30 · Vie y Sáb 23:59–06:30",
                          "barulloclub.com · @barulloclub")):
    d_hi.text((px0 + mm(3), fy + k * mm(2.8)), line, font=font("ui", 2.1, "Medium" if k else "Bold"), fill=255)
# right column: emblem, recycling glyph, barcode
draw_polys(d_hi, EM_RING, px0 + mm(43.5), py0 + mm(2.5), mm(13.0) / 921.0)
d_hi.text((px0 + mm(44.5), py0 + mm(21.5)), "\u267b", font=font("sym", 9.0), fill=255)
d_hi.text((px0 + mm(43.5), py0 + mm(31.5)), "lata · aluminio", font=font("ui", 1.9, "Medium"), fill=255)
rng = np.random.default_rng(3)
bx, by = px0 + mm(41), py0 + mm(46)
x = bx
while x < bx + mm(15.5):
    wdt = mm(rng.choice([0.33, 0.33, 0.66, 1.0]))
    d_hi.rectangle([x, by, x + wdt, by + mm(11)], fill=255)
    x += wdt + mm(rng.choice([0.33, 0.66]))
d_hi.text((bx, by + mm(11.6)), "8 42237 00360 1", font=font("ui", 1.9, "Medium"), fill=255)
text_rotated(hi, "EDICIÓN LIMITADA · NOCHE 01", font("display", 2.8), px0 + PW - mm(2.6), py0 + PH / 2, 90)

# ----------------------------------------------------------------------------- compose the maps at 1x
def down(im):
    return np.asarray(im.resize((W, H), Image.LANCZOS)).astype(np.float32) / 255


L_logo, L_hi, L_mid, L_pat, L_rec, L_keep = (down(x) for x in (logo, hi, mid, pat, rec, keep))
L_pat = L_pat * (1 - L_keep)                                       # the lattice stops around the logo, mascot and panel
L_mid = L_mid * (1 - L_keep)
L_hi = np.clip(np.maximum(L_hi, L_pat) * (1 - L_logo), 0, 1)

height = 0.5 - 0.12 * L_rec + 0.12 * L_mid + 0.20 * L_hi + 0.34 * L_logo
height = np.clip(height, 0, 1)
height = np.asarray(Image.fromarray((height * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))).astype(np.float32) / 255

relief = np.clip(L_mid + L_hi + L_logo, 0, 1)
rough = 0.30 - 0.24 * relief + 0.04 * L_rec
base = 0.20 + 0.36 * relief - 0.05 * L_rec                           # black chrome, brighter on the raised parts
color_cromo = np.stack([base, base, base * 1.03], -1)
metal_cromo = np.ones_like(base)
RED = np.array([0.72, 0.035, 0.025], np.float32)
color_rojo = color_cromo * (1 - L_logo[..., None]) + RED * L_logo[..., None]
metal_rojo = 1 - L_logo
rough_rojo = rough * (1 - L_logo) + 0.10 * L_logo

# condensation: spherical caps in the normal map, glossy in roughness
rng = np.random.default_rng(11)
nx = np.zeros_like(height); ny = np.zeros_like(height); nz = np.ones_like(height)
drop = np.zeros_like(height)
N_DROPS = 620
for k in range(N_DROPS):
    r = int(rng.uniform(6, 20) if rng.random() < 0.8 else rng.uniform(20, 46))
    cx, cy = int(rng.uniform(0, W)), int(rng.uniform(r + 2, H - r - 2))
    yy, xx = np.mgrid[-r:r + 1, -r:r + 1]
    m = xx * xx + yy * yy <= r * r
    zz = np.sqrt(np.clip(r * r - xx * xx - yy * yy, 0, None))
    xs = (np.arange(cx - r, cx + r + 1)) % W
    sl = (slice(cy - r, cy + r + 1), xs)
    nx[sl] = np.where(m, xx / r * 0.9, nx[sl]); ny[sl] = np.where(m, -yy / r * 0.9, ny[sl]); nz[sl] = np.where(m, zz / r, nz[sl])
    drop[sl] = np.where(m, 1.0, drop[sl])
rough = rough * (1 - drop) + 0.02 * drop
rough_rojo = rough_rojo * (1 - drop) + 0.02 * drop

# relief normals from the height (tangent space, +y up), droplets on top
K = 18.0 * (W / 4096)
gx = np.roll(height, -1, 1) - np.roll(height, 1, 1)
gy = np.roll(height, -1, 0) - np.roll(height, 1, 0)
rnx, rny, rnz = -gx * K, gy * K, np.ones_like(height)
fx = np.where(drop > 0, nx, rnx); fy = np.where(drop > 0, ny, rny); fz = np.where(drop > 0, nz, rnz)
ln = np.sqrt(fx * fx + fy * fy + fz * fz)
normal = np.stack([fx / ln, fy / ln, fz / ln], -1) * 0.5 + 0.5


def save(name, arr, mode="RGB", web=True, jpg=False):
    a = (np.clip(arr, 0, 1) * 255).astype(np.uint8)
    im = Image.fromarray(a if mode == "RGB" else a[..., 0] if a.ndim == 3 else a, mode)
    os.makedirs(OUT, exist_ok=True); os.makedirs(WEB, exist_ok=True)
    im.save(f"{OUT}/{name}.png")
    if web:
        sm = im.resize((2048, round(2048 * H / W)), Image.LANCZOS)
        sm.save(f"{WEB}/{name}.jpg", quality=88) if jpg else sm.save(f"{WEB}/{name}.png", optimize=True)


save("color-cromo", color_cromo, jpg=True)
save("color-rojo", color_rojo, jpg=True)
save("mr-cromo", np.stack([np.zeros_like(rough), rough, metal_cromo], -1))      # glTF packing: G roughness, B metallic
save("mr-rojo", np.stack([np.zeros_like(rough), rough_rojo, metal_rojo], -1))
save("normal", normal)
save("height", np.stack([height] * 3, -1), web=False)
save("rough", np.stack([rough] * 3, -1), web=False)
print("label ok", W, H)
