"""The blink overlays: where the still changes when a neon goes off, cropped out of the «off» picture.

  python overlays.py <dir> <tag>
Reads <tag>_base.png, <tag>_neon_off.png, <tag>_entr_off.png (from comp.py), takes each neon's own light (base minus
off, display-referred), finds the box where it adds more than ~2 %, pads it, and writes it cropped as
<tag>_neon_off_crop.webp / <tag>_entr_off_crop.webp plus overlays_<tag>.json with the boxes as fractions of the
frame (x, y, w, h from the top left). The web subtracts it from the still (mix-blend-mode: difference) at the
blink's opacity.
"""
import json, os, sys
import numpy as np
from PIL import Image

D, TAG = sys.argv[1], sys.argv[2]


def load(name):
    a = np.asarray(Image.open(os.path.join(D, f"{TAG}_{name}.png")))
    if a.ndim == 3 and a.shape[2] == 4:
        a = a[..., :3]
    return a.astype(np.int32)


base = load("base")
H, W = base.shape[:2]
out = {}
for key, name in (("neon", "neon_off"), ("entradas", "entr_off")):
    off = load(name)
    scale = 257 if base.max() > 255 else 1
    # the neon's own light: base minus off (it never goes below zero: the neon only adds). On the web it sits
    # over the still with mix-blend-mode: difference, so at opacity a the still becomes still - a * light.
    light = np.clip(base - off, 0, None) // scale
    strong = light.max(axis=2) > 6                              # the box: where the neon adds more than ~2 %
    ys, xs = np.nonzero(strong)
    pad = 12
    x0, x1 = max(0, xs.min() - pad), min(W, xs.max() + pad + 1)
    y0, y1 = max(0, ys.min() - pad), min(H, ys.max() + pad + 1)
    crop = light[y0:y1, x0:x1].astype(np.uint8)
    Image.fromarray(crop).save(os.path.join(D, f"{TAG}_{name}_crop.webp"), quality=90, method=6)
    out[key] = {"x": round(x0 / W, 5), "y": round(y0 / H, 5), "w": round((x1 - x0) / W, 5), "h": round((y1 - y0) / H, 5),
                "px": [int(x0), int(y0), int(x1), int(y1)]}
    print(key, "adds >2% on", int(strong.sum()), "px; box", out[key]["px"], "crop", crop.shape[1], "x", crop.shape[0],
          os.path.getsize(os.path.join(D, f"{TAG}_{name}_crop.webp")) // 1024, "KB")
json.dump(out, open(os.path.join(D, f"overlays_{TAG}.json"), "w"), indent=1)
