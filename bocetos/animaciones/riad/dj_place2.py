"""Place the two speakers as a pair (same distance from the glass wall, same height, flanking the booth) and the
crates, so nothing in the DJ corner covers anything from the camera; the ball may rise or slide a little to make room.

  python dj_place2.py measures_a5_desktop.json
Same projection as riad2.py's final desktop camera; the speakers, crates and ball as boxes, everything else from the
measured hulls. Prints the best candidates: speaker x, left y, right y, height, ball y, ball z, crates x, y.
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
AIR = 10                       # px of air between any two things (6 mm per px here)
BX, BY = 1.1, 3.3


def proj(P):
    v = np.asarray(P, float) - TGT
    return (0.5 + v @ r / ORTHO, 0.5 - v @ u / (ORTHO / ASP))


def boxpoly(x0, x1, y0, y1, z0, z1):
    pts = np.array([proj((x, y, z)) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)])
    return pts[ConvexHull(pts).vertices].tolist()


def mask(polys):
    im = Image.new("L", (PW, PH), 0)
    dr = ImageDraw.Draw(im)
    for p in polys:
        dr.polygon([(x * PW, y * PH) for x, y in p], fill=255)
    return np.asarray(im) > 0


def dil(a):
    return binary_dilation(a, iterations=AIR)


def clear(a, *others_dilated):
    """a must stay AIR px away from each of the others, which come already dilated."""
    return all(not (a & o).any() for o in others_dilated)


print("rug corner check", [round(c, 4) for c in proj((2.70 + 0.8095, 4.20 - 1.7, 0.012))], "~ one of", m["rug"])
fixed = np.zeros((PH, PW), bool)
for g, polys in m["hulls"].items():
    if g in ("speakers", "records", "mirror") or not polys:
        continue
    fixed |= mask(polys)
fixed |= mask([m["rug"]])
fixed = dil(fixed)
booth = mask(m["hulls"]["booth"])


def ball(my, mz, R=0.42):
    """The sphere projects as a circle (orthographic camera); the cap and motor sit on top of it."""
    cx, cy = proj((2.75, my, mz))
    circle = [(cx + R / ORTHO * np.cos(a), cy + R / (ORTHO / ASP) * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 36, endpoint=False)]
    cap = boxpoly(2.75 - 0.055, 2.75 + 0.055, my - 0.055, my + 0.055, mz + R, mz + R + 0.13)
    return mask([circle, cap])


def spk(x, y, h):
    return mask([boxpoly(x - 0.3, x + 0.3, y - 0.3, y + 0.3, 0, h)])


res = []
balls = {}
for my, mz in itertools.product((4.25, 4.35, 4.45, 4.55, 4.65), (3.3, 3.4, 3.5)):
    b = ball(my, mz)
    if clear(b, fixed):
        balls[(my, mz)] = dil(b)
print("ball positions clear of the room:", sorted(balls))
for h in (1.3, 1.25, 1.2, 1.15):
    for x in np.arange(0.9, 1.45, 0.05):
        x = round(float(x), 2)
        lefts = [round(float(y), 2) for y in np.arange(0.5, 1.9, 0.05) if clear(spk(x, y, h), fixed)]
        for (my, mz), b in balls.items():
            rights = [round(float(y), 2) for y in np.arange(5.0, 6.5, 0.05) if clear(spk(x, y, h), fixed, b)]
            for yl, yr in itertools.product(lefts, rights):
                sym = abs((yl - BY) + (yr - BY))           # 0 = perfectly symmetric about the booth
                res.append((x, sym, abs(my - 4.25) * 2 + abs(mz - 3.3), 1.3 - h, yl, yr, h, my, mz))
# a balanced pick, not the extreme one: a little back (x ~1.1-1.2), tall, the ball moved as little as possible,
# the pair symmetric and not too far out along the wall
res = [c for c in res if c[6] >= 1.25 and 1.05 <= c[0] <= 1.25]
res.sort(key=lambda c: 0.6 * c[2] + 3 * c[3] + 0.5 * c[1] + 0.8 * (c[0] - 1.05) + 0.3 * (abs(c[4] - 1.0) + abs(c[5] - 5.6)))
print("candidates (x, asym, ball move, height loss, yL, yR, h, ball y, ball z): best first by x, then symmetry")
seen = set()
for c in res:
    key = (c[0], c[6], c[7], c[8])
    if key in seen:
        continue
    seen.add(key)
    print("  ", c)
    if len(seen) >= 24:
        break
if not res:
    sys.exit("nothing fits")
best = res[0]
x, _, _, _, yl, yr, h, my, mz = best
print("CHOSEN spk=%.2f,%.2f,%.2f,%.2f mmy=%.2f mmz=%.2f" % (x, yl, yr, h, my, mz))
SL, SR, B = dil(spk(x, yl, h)), dil(spk(x, yr, h)), balls[(my, mz)]
# the crates must also stay whole inside the square mobile frame (ortho 9.4 on 3.41, 3.76, 1.84)
MT, MO = np.array([3.41, 3.76, 1.84]), 9.4


def mproj(P):
    v = np.asarray(P, float) - MT
    return (0.5 + v @ r / MO, 0.5 - v @ u / MO)


def in_mobile(x0, x1, y0, y1, z0, z1, pad=0.03):
    pts = [mproj((x, y, z)) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
    return all(pad < px < 1 - pad and pad < py < 1 - pad for px, py in pts)


crates = []
for cx, cy in itertools.product(np.arange(0.9, 2.61, 0.05), np.arange(-0.4, 1.61, 0.05)):
    cm = mask([boxpoly(cx - 0.21, cx + 0.71, cy - 0.21, cy + 0.21, 0, 0.55)])
    if clear(cm, SL, SR, fixed, B) and in_mobile(cx - 0.21, cx + 0.71, cy - 0.21, cy + 0.21, 0, 0.55):
        crates.append((round(abs(cx - 1.2) + abs(cy - 0.25), 2), round(float(cx), 2), round(float(cy), 2)))
crates.sort()
print("crates (dist from the old place, x of the first, y):", crates[:8])
json.dump({"spk": [x, yl, yr, h], "mmy": my, "mmz": mz, "crates": crates[0][1:] if crates else None}, open("place5.json", "w"))
