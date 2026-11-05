"""Pinks -> Barullo reds, as in propuesta 03 (p3/mock.py), but with a soft weight: the hard hue cut left
stepped, light fringes round the hands. Here the weight is a smooth function of hue and saturation and
is feathered a little, so the edge pixels (half skin, half background) blend like the photo's own
anti-aliasing. belly.py then re-fills where the FTCU plate and the heels were.

  python recolor.py <ref.png> <out.png>
"""
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

ref, dst = sys.argv[1:3]
a = np.asarray(Image.open(ref).convert("RGB"), np.float32) / 255


def rgb2hsv(c):
    r, g, b = c[..., 0], c[..., 1], c[..., 2]
    mx, mn = c.max(-1), c.min(-1)
    d = mx - mn
    h = np.zeros_like(mx)
    m = d > 1e-6
    rr = m & (mx == r)
    gg = m & (mx == g) & ~rr
    bb = m & ~rr & ~gg
    h[rr] = ((g - b)[rr] / d[rr]) % 6
    h[gg] = (b - r)[gg] / d[gg] + 2
    h[bb] = (r - g)[bb] / d[bb] + 4
    return h * 60, np.where(mx > 1e-6, d / np.maximum(mx, 1e-6), 0), mx


def hsv2rgb(h, s, v):
    h = (h % 360) / 60
    i = np.floor(h).astype(int) % 6
    f = h - np.floor(h)
    p, q, t = v * (1 - s), v * (1 - s * f), v * (1 - s * (1 - f))
    out = np.zeros(h.shape + (3,), np.float32)
    for k, (R, G, B) in enumerate(((v, t, p), (q, v, p), (p, v, t), (p, q, v), (t, p, v), (v, p, q))):
        sel = i == k
        out[sel] = np.stack([R[sel], G[sel], B[sel]], -1)
    return out


def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


h, s, v = rgb2hsv(a)
# The still squeezed every pink into one value (~0.55), which turned the fur into flat plastic. Here the
# value keeps its range (shadows to deep crimson, the light on the fur stays light) and the brightest
# fluff keeps a little less saturation, so the rim of the fur glows instead of drawing a stripe.
v2 = 0.04 + 0.78 * v ** 1.55
s2 = np.clip(s * 1.6 + 0.3, 0, 1) * (1 - 0.3 * np.clip((v - 0.86) / 0.14, 0, 1))
hue = 352 + 6 * np.clip((v - 0.4) / 0.6, 0, 1)          # shadows a touch cooler (crimson), lights warmer
rec = hsv2rgb(hue, s2, v2)
# soft weight: pinks/magentas/violets (250..345) fully, fading over 18° into the skin hues; silver
# (unsaturated) stays silver
w = smooth((h - 245) / 25) * smooth((350 - h) / 18) * smooth((s - 0.05) / 0.12)
w = gaussian_filter(w, 0.9)
out = a * (1 - w[..., None]) + rec * w[..., None]

Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8)).save(dst)
print("ok")
