"""The DJ booth's front: a Moroccan kilim, woven bands on black, drawn as vectors at 4x and downsampled, so the
pattern stays crisp at any render size (the old booth wore the rug's knotted albedo stretched 2x: a blur).

  python kilim_tex.py -> kilim_col.png (sRGB, 2048 px = 1 m, tiles both ways), kilim_h.png (relief for the bump)
"""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

S = 4                      # supersampling
T = 2048                   # texels per metre
W = H = T * S
BLACK, RED, DRED, BONE, GOLD, PINK = "#141010", "#E2261C", "#9E1510", "#F2EBDD", "#F6A43C", "#FF4FA8"

im = Image.new("RGB", (W, H), BLACK)
hm = Image.new("L", (W, H), 0)
dr, dh = ImageDraw.Draw(im), ImageDraw.Draw(hm)


def band(y0, y1, col, hval=90):
    dr.rectangle((0, y0 * S, W, y1 * S), fill=col)
    dh.rectangle((0, y0 * S, W, y1 * S), fill=hval)


def poly(pts, col, hval=160):
    p = [(x * S, y * S) for x, y in pts]
    dr.polygon(p, fill=col)
    dh.polygon(p, fill=hval)


def lozenges(yc, h, period, col, outline, core, hooks=True):
    """A row of diamonds (width = period*0.72) with a thin outline and a small star core; hooks at the tips."""
    w = period * 0.72
    for k in range(int(T / period) + 2):
        xc = k * period + period / 2
        o = h * 0.09
        poly([(xc, yc - h / 2), (xc + w / 2, yc), (xc, yc + h / 2), (xc - w / 2, yc)], outline, 150)
        poly([(xc, yc - h / 2 + o * 1.4), (xc + w / 2 - o * 1.4, yc), (xc, yc + h / 2 - o * 1.4), (xc - w / 2 + o * 1.4, yc)], col, 170)
        r = h * 0.16
        poly([(xc, yc - r), (xc + r * 0.45, yc - r * 0.45), (xc + r, yc), (xc + r * 0.45, yc + r * 0.45), (xc, yc + r),
              (xc - r * 0.45, yc + r * 0.45), (xc - r, yc), (xc - r * 0.45, yc - r * 0.45)], core, 200)
        if hooks:      # ram's-horn hooks on the side tips, in the gap between diamonds
            g = period - w
            for sgn in (-1, 1):
                x0 = xc + sgn * w / 2
                poly([(x0, yc - o / 2), (x0 + sgn * g * 0.55, yc - o / 2), (x0 + sgn * g * 0.55, yc - h * 0.22),
                      (x0 + sgn * g * 0.55 - sgn * o, yc - h * 0.22), (x0 + sgn * g * 0.55 - sgn * o, yc + o / 2), (x0, yc + o / 2)], outline, 150)


def teeth(y0, y1, period, col_a, col_b):
    band(y0, y1, col_b, 100)
    for k in range(int(T / period) + 2):
        x = k * period
        poly([(x, y1), (x + period / 2, y0), (x + period, y1)], col_a, 140)


def zigzag(y0, y1, period, col, thick):
    for k in range(int(T / period) + 2):
        x = k * period
        pts = [(x, y1), (x + period / 2, y0), (x + period, y1), (x + period, y1 - thick), (x + period / 2, y0 + thick * 0.9), (x, y1 - thick)]
        # as a closed polygon for the stroke
        poly([(x, y1 + thick * 0.5), (x + period / 2, y0 + thick * 0.5), (x + period, y1 + thick * 0.5),
              (x + period, y1 - thick * 0.5), (x + period / 2, y0 - thick * 0.5), (x, y1 - thick * 0.5)], col, 150)


def stripes(y, spec):
    for h, col in spec:
        band(y, y + h, col, 110)
        y += h
    return y


# ---- layout (texels; the tile is 2048 = 1 m, the motif rows repeat every 1 m vertically) ----
y = 0
y = stripes(y, [(28, BONE), (14, RED), (28, BONE)])
y += 40
teeth(y, y + 70, 140, RED, BLACK); y += 70
y += 30
y = stripes(y, [(10, GOLD), (16, BLACK), (10, GOLD)])
y += 60
lozenges(y + 150, 300, 420, RED, BONE, GOLD); y += 300
y += 60
y = stripes(y, [(10, GOLD), (16, BLACK), (10, GOLD)])
y += 30
zigzag(y, y + 90, 180, PINK, 18); y += 90
y += 30
y = stripes(y, [(28, BONE), (14, RED), (28, BONE)])
y += 60
lozenges(y + 110, 220, 300, DRED, GOLD, BONE, hooks=False); y += 220
y += 60
teeth(y, y + 70, 140, RED, BLACK); y += 70
y += 40
y = stripes(y, [(10, GOLD), (16, BLACK), (10, GOLD)])
print("layout height", y, "of", T)

out = im.resize((T, T), Image.LANCZOS)
# weave: a faint warp/weft modulation so the flat colours read as cloth, 1 texel of relief
a = np.asarray(out).astype(float)
yy, xx = np.mgrid[0:T, 0:T]
weave = 1 + 0.035 * np.sin(xx * np.pi / 2) * np.sin(yy * np.pi / 2)
a = np.clip(a * weave[..., None], 0, 255)
Image.fromarray(a.astype(np.uint8)).save("kilim_col.png")
hh = hm.resize((T, T), Image.LANCZOS).filter(ImageFilter.GaussianBlur(1.2))
hh = np.asarray(hh).astype(float) + 20 * np.sin(xx * np.pi / 2) * np.sin(yy * np.pi / 2)
Image.fromarray(np.clip(hh, 0, 255).astype(np.uint8)).save("kilim_h.png")
print("ok kilim")
