"""The rug fix (2026-10-26, sheen 0.6 -> 0.15): splice the rug-region renders into both stills' passes, redo the
splits, the blink overlays and the encodes, and put it all on the web. The disco loops stay (they are the ball's
light alone, independent of the still)."""
import glob, os, shutil, subprocess, sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
B = r"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"
SIZES = {"desktop": (3840, 1600), "movil": (1600, 1600)}
for tag, (w, h) in SIZES.items():
    subprocess.run([B, "-b", "--factory-startup", "--python", os.path.join(HERE, "comp.py"), "--", f"exr={HERE}/final5_{tag}.exr", f"w={w}", f"h={h}",
                    f"out={HERE}", f"tag={tag}", f"patch={HERE}/rugpatch_{tag}.exr", f"mask={HERE}/rugmask_{tag}.png"],
                   check=True, stdout=open(os.path.join(HERE, f"rugfix_comp_{tag}.log"), "w"), stderr=subprocess.STDOUT)
    subprocess.run([sys.executable, os.path.join(HERE, "overlays.py"), HERE, tag], check=True)
    # what changed against the old still: only inside the mask (the rug and the air around it)
    old = np.asarray(Image.open(os.path.join(HERE, "v5a", f"{tag}_base.png")).convert("RGB")).astype(int)
    new = np.asarray(Image.open(os.path.join(HERE, f"{tag}_base.png")).convert("RGB")).astype(int)
    mask = np.asarray(Image.open(os.path.join(HERE, f"rugmask_{tag}.png"))).astype(float) / 255
    d = np.abs(new - old).max(axis=2)
    print(tag, "changed px outside the mask (>3):", int(((mask == 0) & (d > 3)).sum()), " inside:", int(((mask == 1) & (d > 3)).sum()),
          " max diff outside:", int(d[mask == 0].max()))
for f in glob.glob(os.path.join(HERE, "enc5", "hero-riad-v5-*")):
    os.remove(f)
subprocess.run([sys.executable, os.path.join(HERE, "to_web.py")], check=True)
print("rugfix done")
