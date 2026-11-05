"""Re-fill where the FTCU plate and the heels were (propuesta 03 left a muddy patch there).

Three zones, each filled the way that surface behaves:
  - belly (inside the torso silhouette, between the top's hem and the waistband): skin colour from the
    real skin around the hole, spread smoothly (normalised convolution), then shaded like a cylinder
    (darker towards the flanks) with a soft navel on the midline,
  - coat (left of the torso): fur cloned from just beside it,
  - waistband and below (where the heels hung): carried across row by row.
Then fine skin grain, and the hole's edge feathered into the photo.

  python belly.py <base.png> <out.png>
"""
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter

src, dst = sys.argv[1], sys.argv[2]
img = np.asarray(Image.open(src).convert("RGB"), np.float32) / 255
H, W, _ = img.shape
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)


def poly(pts, grow=0):
    m = Image.new("L", (W, H), 0)
    ImageDraw.Draw(m).polygon(pts, fill=255)
    if grow:
        m = m.filter(ImageFilter.MaxFilter(grow))
    return np.asarray(m) > 127


def smooth_(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def gblur(a, s):
    return gaussian_filter(a.astype(np.float32), (s, s, 0) if a.ndim == 3 else s, mode="nearest")


hole = poly([(222, 441), (440, 445), (850, 492), (854, 790), (222, 772)], 9) | poly([(348, 740), (654, 740), (654, 1024), (348, 1024)], 9)
# torso silhouette and waistband, read off the reference
FL = np.interp(yy, [430, 560, 700, 860], [298, 318, 314, 316])          # left flank x: in at the waist
FR = np.interp(yy, [430, 560, 700, 860], [880, 864, 866, 864])          # right flank
WB = np.interp(xx, [300, 600, 880], [832, 818, 802])                    # waistband top y at each column
HEM = 446
torso = (xx > FL) & (xx < FR) & (yy > HEM - 4) & (yy < WB)
belly = hole & torso
coat = hole & (xx <= FL) & (yy < WB)
pants = hole & ~belly & ~coat
out = img.copy()

# pants / waistband: row by row
for y in range(H):
    xs = np.where(pants[y])[0]
    if len(xs) == 0:
        continue
    for run in np.split(xs, np.where(np.diff(xs) > 1)[0] + 1):
        x0, x1 = run[0] - 1, run[-1] + 1
        if x0 < 3 or x1 > W - 5:
            continue
        a, b = out[y, x0 - 3:x0 + 1].mean(0), out[y, x1:x1 + 4].mean(0)
        t = ((run - x0) / (x1 - x0))[:, None]
        out[y, run] = a * (1 - t) + b * t

# coat: the real fur from x 150..SRC stretched sideways up to the flank. The nap runs vertically here, so a
# horizontal stretch keeps every streak continuous: nothing repeats and there is no seam where it starts.
X0, SRC = 150, 210
coat_img = out.copy()
for y in range(H):
    if not coat[y].any():
        continue
    xs = np.arange(X0, int(FL[y, 0]) + 12)
    sx = X0 + (xs - X0) * (SRC - X0) / (FL[y, 0] + 12 - X0)
    for c in range(3):
        coat_img[y, xs, c] = np.interp(sx, np.arange(W), img[y, :, c])
coat_zone = (xx >= X0) & (xx <= FL + 12) & hole.any(1)[:, None] & (yy < WB + 6)
cz = np.clip(gaussian_filter(coat_zone.astype(np.float32), 3) * 1.6, 0, 1)
cz = np.where(coat | belly, np.maximum(cz, coat.astype(np.float32)), cz)[..., None]

# belly: normalised convolution from the real skin around the hole (torso pixels outside the hole)
known = (torso & ~hole).astype(np.float32)
# the skin just round the hole matters most; far skin (under the top) is excluded by the torso mask
num = gblur(img * known[..., None], 45)
den = gblur(known, 45)[..., None]
skin = num / np.maximum(den, 1e-4)
# where even the wide blur saw no skin, widen once more
num2, den2 = gblur(img * known[..., None], 110), gblur(known, 110)[..., None]
skin = np.where(den > 0.02, skin, num2 / np.maximum(den2, 1e-4))
skin = gblur(skin, 12)
# cylinder shading across the torso, a little darker under the top's hem, a soft navel on the midline
u = np.clip((xx - FL) / (FR - FL), 0, 1)
cyl = 0.72 + 0.28 * np.sin(np.pi * u) ** 0.6
hem = 1 - 0.18 * np.exp(-((yy - HEM) / 22) ** 2)
MID = (FL + FR) / 2
navel = 1 - 0.16 * np.exp(-(((xx - MID) / 8) ** 2 + ((yy - 750) / 15) ** 2))
navel += 0.05 * np.exp(-(((xx - MID) / 12) ** 2 + ((yy - 770) / 8) ** 2))
# the waistband presses in: a soft shadow just above it
navel *= 1 - 0.18 * np.exp(-(np.clip(WB - yy, 0, None) / 26) ** 2)
level = gblur((cyl * hem)[..., None].repeat(3, -1), 3)
skin = skin * level * navel[..., None]
skin = skin * (1 - 0.35 * np.exp(-(np.clip(xx - FL, 0, None) / 14) ** 2))[..., None]   # fur shades the flank
out = out * (1 - cz) + coat_img * cz
fl = smooth_((xx - FL) / 10 + 0.5)                       # 10 px soft flank
bw = (belly | (hole & (xx > FL - 8) & (yy < WB))).astype(np.float32) * fl
out = out * (1 - bw[..., None]) + skin * bw[..., None]

# everything in the hole gets a soft blur (no streaks), then grain, then a feathered edge
sm = gblur(out, 3.5)
rng = np.random.default_rng(3)
grain = gblur(rng.normal(0, 1, (H, W)).astype(np.float32), 0.7)[..., None]
sm = sm + grain * 0.012
feather = gblur(np.asarray(Image.fromarray((hole * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(5)), np.float32) / 255, 4)[..., None]
res = img * (1 - feather) + sm * feather
# the grey smoke at the bottom left was JPEG-blocky in the reference and the recolour exaggerates it
smoke = ((xx < 340) & (yy > 720)).astype(np.float32)
smoke = gaussian_filter(smoke, 12)[..., None]
res = res * (1 - smoke) + gaussian_filter(res, (3.5, 3.5, 0)) * smoke
# the rings on the right hand were JPEG-blocky in the reference; at the 16:9 crop (x1.9) the blocks show.
# Smooth them (only there: the chain strand just left of them stays sharp)
rings = ((xx > 792) & (xx < 912) & (yy > 140) & (yy < 372)).astype(np.float32)
rings = gaussian_filter(rings, 5)[..., None]
res = res * (1 - rings) + gaussian_filter(res, (1.6, 1.6, 0)) * rings
Image.fromarray((np.clip(res, 0, 1) * 255).astype(np.uint8)).save(dst)
print("ok")
