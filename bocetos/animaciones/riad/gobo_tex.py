"""The mirror ball's dots as an equirectangular gobo with 12-fold symmetry: rotating it 30 deg gives the same
picture, so a loop of 30 deg of ball rotation closes without a jump. Rows of dots by elevation, each row's count a
multiple of 12, the dots jittered, sized and dimmed at random inside one 30-deg wedge and repeated 12 times.

  python gobo_tex.py -> gobo12.png (4096 x 2048, linear grey)
"""
import math
import numpy as np
from PIL import Image

S = 12
W, H = 4096, 2048
rng = np.random.default_rng(21)
# directions of every texel (Blender's equirectangular mapping: u along azimuth, v along elevation)
v = (np.arange(H) + 0.5) / H
u = (np.arange(W) + 0.5) / W
lat = (v - 0.5) * math.pi                        # -pi/2 .. pi/2
lon = (u - 0.5) * 2 * math.pi
LON, LAT = np.meshgrid(lon, lat)
cl = np.cos(LAT)
D = np.stack([cl * np.cos(LON), cl * np.sin(LON), np.sin(LAT)], -1)

dots = []          # (lon, lat, radius_rad, brightness) inside the first wedge
for k, lat_deg in enumerate(np.arange(-72, 58, 7.0)):
    latr = math.radians(lat_deg)
    n = max(S, S * int(round(44 * math.cos(latr) / S)))          # dots in the full circle
    step = 2 * math.pi / n
    per = n // S                                                  # dots per wedge
    for j in range(per):
        lo = (j + 0.5 * (k % 2)) * step + rng.uniform(-0.22, 0.22) * step
        la = latr + math.radians(rng.uniform(-1.6, 1.6))
        r = math.radians(rng.uniform(1.5, 2.3)) * (1.0 - 0.25 * abs(lat_deg) / 72)
        b = rng.uniform(0.55, 1.0)
        dots.append((lo, la, r, b))
print("dots per wedge", len(dots), "total", len(dots) * S)

img = np.zeros((H, W), np.float32)
for lo0, la0, r, b in dots:
    for w in range(S):
        lo = lo0 + w * 2 * math.pi / S
        c = np.array([math.cos(la0) * math.cos(lo), math.cos(la0) * math.sin(lo), math.sin(la0)])
        # only the band of rows around the dot
        i0, i1 = int((la0 - r * 2.5) / math.pi * H + H / 2), int((la0 + r * 2.5) / math.pi * H + H / 2) + 1
        i0, i1 = max(0, i0), min(H, i1)
        cosang = np.clip(D[i0:i1] @ c, -1, 1)
        ang = np.arccos(cosang)
        edge = np.clip((r - ang) / (r * 0.35), 0, 1)              # soft rim, full inside
        img[i0:i1] = np.maximum(img[i0:i1], b * edge * edge * (3 - 2 * edge))
Image.fromarray((np.clip(img, 0, 1) * 65535).astype(np.uint16)).save("gobo12.png")
print("ok gobo", img.mean())
