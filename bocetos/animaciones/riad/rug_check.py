"""How much of the rug, and of the other key pieces, each object covers in the frame (from riad2.py's measures).

  python rug_check.py measures_<tag>.json
Hulls are the projected convex hull of every object; the rug is its projected quad. Prints the share of the rug
hidden behind each group, crops at the frame edge, and hull-to-hull overlaps between the key pieces.
"""
import json, sys
import numpy as np
from PIL import Image, ImageDraw

m = json.load(open(sys.argv[1]))
W, H = 1600, 1000


def mask(polys):
    im = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(im)
    for poly in polys:
        d.polygon([(x * W, y * H) for x, y in poly], fill=255)
    return np.asarray(im) > 0


rug = mask([m["rug"]])
print(f"rug in frame: {rug.mean() * 100:.1f}% of the image")
hidden = np.zeros_like(rug)
for g, polys in sorted(m["hulls"].items()):
    if g == "rug" or not polys:
        continue
    k = mask(polys)
    share = (k & rug).sum() / max(1, rug.sum())
    hidden |= k & rug
    if share > 0.001:
        print(f"  {g:14s} covers {share * 100:5.1f}% of the rug")
print(f"rug visible: {(1 - hidden.sum() / max(1, rug.sum())) * 100:.1f}%")

KEY = ["neon", "booth", "speakers", "mirror", "gallery", "sconces", "arch", "vitrine", "kiosk", "lounge", "ringlight", "records",
       "lantern_l0", "lantern_l1"]
masks = {g: mask(m["hulls"][g]) for g in KEY if m["hulls"].get(g)}
for i, a in enumerate(masks):
    for b in list(masks)[i + 1:]:
        inter = (masks[a] & masks[b]).sum()
        small = min(masks[a].sum(), masks[b].sum())
        if small and inter / small > 0.01:
            print(f"  OVER {a} x {b}: {inter / small * 100:.1f}% of the smaller")
for g, polys in m["hulls"].items():
    for poly in polys:
        xs, ys = [p[0] for p in poly], [p[1] for p in poly]
        if min(xs) < 0.004 or min(ys) < 0.004 or max(xs) > 0.996 or max(ys) > 0.996:
            if g not in ("floor", "wall_back", "glasswall", "rug"):
                print(f"  CROP {g}: x {min(xs):.3f}..{max(xs):.3f} y {min(ys):.3f}..{max(ys):.3f}")
            break
