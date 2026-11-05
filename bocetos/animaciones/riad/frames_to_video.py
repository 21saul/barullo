"""The disco loop for the web: each frame minus the base plate (both display-referred, from the same compositor),
so the page can add the result over the still and get the complete frame back.

  python frames_to_video.py <frames_dir> <base_half.png> <out_prefix> [fps] [measures_<tag>.json]
Writes <out_prefix>.webm (VP9), <out_prefix>.mp4 (H.264), <out_prefix>-poster.png and .webp (frame 0: what shows
before the video plays, and all that shows when motion is off). Prints the sizes and the largest difference.
"""
import glob, json, os, subprocess, sys
import numpy as np
from PIL import Image

from scipy.ndimage import median_filter

FR, BASE, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
FPS = int(sys.argv[4]) if len(sys.argv) > 4 else 24
MEASURES = sys.argv[5] if len(sys.argv) > 5 else None     # riad2.py's measures: the ball's box keeps its raw glints
base = np.asarray(Image.open(BASE)).astype(np.int32)
if base.ndim == 3 and base.shape[2] == 4:
    base = base[..., :3]
H, W = base.shape[:2]
BALL = None
if MEASURES:
    x0, y0, x1, y1 = json.load(open(MEASURES))["mirror_core"]
    BALL = (max(0, int(x0 * W) - 6), max(0, int(y0 * H) - 6), min(W, int(x1 * W) + 6), min(H, int(y1 * H) + 6))
    print("ball box (raw glints kept)", BALL)


def despeckle(d):
    """A 3x3 median outside the ball: the frames carry 32 samples without denoising, and their lone bright pixels
    (glossy fireflies of the gobo on the coat of the floor and tiles) would dance over the still. The dots are far
    bigger than 3 px and keep their shape; the ball's own glints are the point, so its box stays raw."""
    out = np.stack([median_filter(d[..., c], size=3) for c in range(3)], -1)
    if BALL:
        out[BALL[1]:BALL[3], BALL[0]:BALL[2]] = d[BALL[1]:BALL[3], BALL[0]:BALL[2]]
    return out
frames = sorted(glob.glob(os.path.join(FR, "f_*.png")))
assert frames, "no frames"
dd = os.path.join(FR, "diff")
os.makedirs(dd, exist_ok=True)
peak = 0
for i, f in enumerate(frames):
    a = np.asarray(Image.open(f)).astype(np.int32)
    if a.ndim == 3 and a.shape[2] == 4:
        a = a[..., :3]
    assert a.shape == base.shape, (a.shape, base.shape)
    scale = 257 if a.max() > 255 else 1
    dif = np.clip(a - base, 0, None) // scale if scale == 257 else np.clip(a - base, 0, 255)
    dif = despeckle(dif.astype(np.uint8))
    peak = max(peak, int(dif.max()))
    Image.fromarray(dif.astype(np.uint8)).save(os.path.join(dd, f"d_{i:04d}.png"))
print("frames", len(frames), "peak difference", peak, "/ 255")
seq = os.path.join(dd, "d_%04d.png")
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(FPS), "-i", seq, "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "22",
                "-row-mt", "1", "-deadline", "good", "-cpu-used", "2", "-pix_fmt", "yuv420p", "-an", OUT + ".webm"], check=True)
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(FPS), "-i", seq, "-c:v", "libx264", "-crf", "18", "-preset", "slow",
                "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an", OUT + ".mp4"], check=True)
p0 = Image.open(os.path.join(dd, "d_0000.png"))
p0.save(OUT + "-poster.png", optimize=True)
p0.save(OUT + "-poster.webp", quality=92, method=6)
for ext in (".webm", ".mp4", "-poster.png", "-poster.webp"):
    print(" ", OUT + ext, os.path.getsize(OUT + ext) // 1024, "KB")
