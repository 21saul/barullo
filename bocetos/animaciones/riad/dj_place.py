"""Re-lay the DJ corner so nothing in it covers anything from the camera: both speakers, the ring light, the crates.

  python dj_place.py measures_audit_desktop.json
Same projection as riad2.py (final desktop camera); objects as boxes, everything else from the measured hulls.
"""
import json, sys, itertools
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import binary_dilation
from scipy.spatial import ConvexHull

m = json.load(open(sys.argv[1]))
ORTHO, ASP, TGT = 14.4, 2.4, np.array([3.40, 3.80, 1.62])
d = np.array([1.0, -0.85, 0.82]); d /= np.linalg.norm(d)
f = -d
r = np.cross(f, [0, 0, 1]); r /= np.linalg.norm(r)
u = np.cross(r, f)
PW, PH = 2400, 1000


def proj(P):
    v = np.asarray(P, float) - TGT
    return (0.5 + v @ r / ORTHO, 0.5 - v @ u / (ORTHO / ASP))


# sanity: the rug quad must match the measure
rug = m["rug"]
print("rug corner check", [round(c, 4) for c in proj((2.70 + 0.8095, 4.20 - 1.7, 0.012))], "~", rug)


def boxpoly(x0, x1, y0, y1, z0, z1):
    pts = np.array([proj((x, y, z)) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)])
    return pts[ConvexHull(pts).vertices].tolist()


def mask(polys):
    im = Image.new("L", (PW, PH), 0)
    dr = ImageDraw.Draw(im)
    for p in polys:
        dr.polygon([(x * PW, y * PH) for x, y in p], fill=255)
    return np.asarray(im) > 0


AIR = 10
fixed = np.zeros((PH, PW), bool)
for g, polys in m["hulls"].items():
    if g in ("speakers", "ringlight", "records", "booth") or not polys:
        continue
    fixed |= mask(polys)
fixed |= mask([rug])
BX, BY = 1.1, 3.3
booth = mask([boxpoly(BX - 0.46, BX + 0.46, BY - 1.29, BY + 1.29, 0, 1.2)])   # body + gear on top
neon = mask(m["hulls"]["neon"])


def spk(y):
    return mask([boxpoly(0.2, 0.8, y - 0.3, y + 0.3, 0, 1.5)])


def clear(a, *others):
    ad = binary_dilation(a, iterations=AIR)
    return all(not (ad & o).any() for o in others)


resL = [y for y in np.arange(0.2, 1.81, 0.05) if clear(spk(y), booth, fixed)]
resR = [y for y in np.arange(4.9, 6.41, 0.05) if clear(spk(y), booth, fixed)]
print("left speaker y:", [round(y, 2) for y in resL])
print("right speaker y:", [round(y, 2) for y in resR])
yl = min(resL, key=lambda y: abs(y - 1.45)) if resL else None
yr = min(resR, key=lambda y: abs(y - 5.15)) if resR else None
print("chosen speakers", yl, yr)
if yl is None or yr is None:
    sys.exit()
SL, SR = spk(yl), spk(yr)

# ring light: on the booth top (base z 1.05) at a free end, or on its own floor stand; ring 0.3 wide, top 0.75 above base
rings = []
for rx, ry in itertools.product(np.arange(0.75, 1.46, 0.05), np.concatenate([np.arange(2.05, 2.46, 0.05), np.arange(4.05, 4.56, 0.05)])):
    for mast in (0.3, 0.42):
        pm = mask([boxpoly(rx - 0.09, rx + 0.09, ry - 0.16, ry + 0.16, 1.05 + mast - 0.15, 1.05 + mast + 0.17)])   # the ring itself
        if clear(pm, SL, SR, fixed, neon):
            rings.append((round(abs(ry - 4.32) + abs(rx - 1.0), 2), round(rx, 2), round(ry, 2), mast))
rings.sort()
print("ring light (dist, x, y, mast):", rings[:6])

# crates: two side by side (0.5 apart in x), front left
crates = []
for cx, cy in itertools.product(np.arange(0.9, 2.41, 0.05), np.arange(0.1, 1.81, 0.05)):
    cm = mask([boxpoly(cx - 0.21, cx + 0.71, cy - 0.21, cy + 0.21, 0, 0.55)])
    if clear(cm, SL, SR, booth, fixed):
        crates.append((round(abs(cx - 1.2) + abs(cy - 0.55), 2), round(cx, 2), round(cy, 2)))
crates.sort()
print("crates (dist, x of the first, y):", crates[:6])
