"""Put «El riad» v5 on the web, in both site copies: the still encoded by hand at three widths (AVIF, WebP, JPEG),
the two blink overlays, the disco loop, and the generated HERO_RIAD block; the v4 files go if nothing names them.

  python to_web.py
Reads, next to this file: desktop_base.png / movil_base.png and overlays (comp.py + overlays.py), disco5_<tag>.*
(frames_to_video.py), measures_<tag>.json (riad2.py).
"""
import shutil, subprocess, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SITES = [Path("Z:/home/ddev/www/barullo"), Path("C:/DEV/barullo")]
V = "hero-riad-v5"
FORMATS = {"desktop": ("wide", "1920,2560,3840"), "movil": ("movil", "800,1200,1600")}
OLD = ("hero-riad-v4", ("hero-riad-v4-wide.jpg", "hero-riad-v4-movil.jpg"))

first = SITES[0] / "public/media/brand"
ENC = HERE / "enc5"                       # the encodes, kept here (slow: they can run while the frames render)
ENC.mkdir(exist_ok=True)
for tag, (name, widths) in FORMATS.items():
    encoded = [ENC / f"{V}-{name}-{w}.{ext}" for w in widths.split(",") for ext in ("avif", "webp", "jpg")]
    if not all(f.exists() for f in encoded):
        subprocess.run(["node", str(HERE / "hero_encode.js"), str(HERE / f"{tag}_base.png"), str(ENC), f"{V}-{name}", widths], check=True)
    copies = []
    for f in encoded:
        shutil.copyfile(f, first / f.name)
        copies.append(first / f.name)
    for src, dst in ((HERE / f"{tag}_neon_off_crop.webp", f"{V}-{name}-neon-off.webp"), (HERE / f"{tag}_entr_off_crop.webp", f"{V}-{name}-entradas-off.webp"),
                     (HERE / f"disco5_{tag}.webm", f"{V}-{name}-disco.webm"), (HERE / f"disco5_{tag}.mp4", f"{V}-{name}-disco.mp4"),
                     (HERE / f"disco5_{tag}-poster.webp", f"{V}-{name}-disco-poster.webp")):
        shutil.copyfile(src, first / dst)
        copies.append(first / dst)
    for site in SITES[1:]:
        for f in copies:
            shutil.copyfile(f, site / "public/media/brand" / f.name)
    print(tag, "->", len(copies), "files per site")

for site in SITES:
    subprocess.run([sys.executable, str(HERE / "measures_to_ts.py"), str(HERE), str(site / "src/content/brand.ts")], check=True)
    refs = subprocess.run(["grep", "-rl", OLD[0], str(site / "src")], capture_output=True, text=True).stdout.strip()
    if refs:
        print("  v4 still referenced, kept:", refs)
        continue
    for old in OLD[1]:
        q = site / "public/media/brand" / old
        if q.exists():
            q.unlink()
            print("  removed", q)
