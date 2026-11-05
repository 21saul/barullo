"""Composite the «Cadena» loop: static figure (rendered once) + chain/plate layer (every frame, RGBA with the
figure as shadow catcher) + star glints + a slow push-in + looping red haze in the background.

  python -I comp.py <bg.png> <jewel_dir> <out_dir> [first last]
Every motion term is periodic in the 192-frame loop, so frame 191 runs into frame 0 without a seam.
"""
import sys, math
from pathlib import Path
import numpy as np
from PIL import Image

BG, JDIR, OUT = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
A, B = (int(sys.argv[4]), int(sys.argv[5])) if len(sys.argv) > 5 else (0, 191)
T = 192
OUT.mkdir(parents=True, exist_ok=True)
bg = np.asarray(Image.open(BG).convert("RGB"), np.float32) / 255
H, W, _ = bg.shape
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)


def star_kernel(size=161, rays=4, angle=15.0, fade=0.86):
    k = np.zeros((size, size), np.float32)
    c = size // 2
    for r in range(rays):
        a = math.radians(angle + 180.0 * r / rays)
        for t in range(-c, c + 1):
            x, y = int(round(c + t * math.cos(a))), int(round(c + t * math.sin(a)))
            k[y, x] = max(k[y, x], fade ** abs(t / 2.0))
    k[c, c] = 0
    return k / k.sum()


KER = star_kernel()


def fft_conv(img, ker):
    ph, pw = img.shape[0] + ker.shape[0], img.shape[1] + ker.shape[1]
    F = np.fft.rfft2(img, (ph, pw)) * np.fft.rfft2(ker, (ph, pw))
    r = np.fft.irfft2(F, (ph, pw))
    o = ker.shape[0] // 2
    return r[o:o + img.shape[0], o:o + img.shape[1]]


def blur(img, s):
    # separable gaussian via FFT on each channel
    n = int(s * 3) * 2 + 1
    g = np.exp(-0.5 * ((np.arange(n) - n // 2) / s) ** 2)
    g /= g.sum()
    k = np.outer(g, g).astype(np.float32)
    return fft_conv(img, k)


# looping haze: a sum of travelling waves whose phases advance by whole turns per loop
rng = np.random.default_rng(5)
WAVES = [(rng.uniform(1.5, 5) * 2 * math.pi / W, rng.uniform(-1, 1) * rng.uniform(1, 3) * 2 * math.pi / H,
          rng.uniform(0, 2 * math.pi), int(rng.choice([-2, -1, 1, 2])), rng.uniform(0.4, 1)) for _ in range(9)]
dark = np.clip((0.05 - bg.max(2)) / 0.05, 0, 1)                    # only where the plate is black background
low = np.clip((yy / H - 0.35) / 0.65, 0, 1) ** 1.4
side = np.clip(np.abs(xx / W - 0.5) * 2.4 - 0.3, 0, 1)
hz_mask = dark * (0.35 * low + 0.65 * side * (0.4 + 0.6 * low))


def haze(f):
    v = np.zeros((H // 8, W // 8), np.float32)
    ys, xs = np.mgrid[0:H // 8, 0:W // 8].astype(np.float32) * 8
    for kx, ky, ph, n, a in WAVES:
        v += a * np.sin(kx * xs + ky * ys + ph + n * 2 * math.pi * f / T)
    v = (v - v.min()) / (v.max() - v.min() + 1e-6)
    v = np.asarray(Image.fromarray((v * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC), np.float32) / 255
    return np.clip(v - 0.35, 0, 1) ** 1.5 * hz_mask


RED = np.array([0.85, 0.04, 0.035], np.float32)
for f in range(A, B + 1):
    out = OUT / f"f_{f:04d}.png"
    if out.exists():
        continue
    j = np.asarray(Image.open(JDIR / f"j_{f:04d}.png").convert("RGBA"), np.float32) / 255
    al = j[..., 3:4]
    img = bg * (1 - al) + j[..., :3] * al
    img = img + haze(f)[..., None] * RED * 0.55
    # star glints from the jewellery's hottest pixels only (gems and chain facets)
    lum = (j[..., :3] * al).max(2)
    hot = np.clip(lum - 0.9, 0, None) ** 1.5 * 30
    img = img + fft_conv(hot, KER)[..., None] * np.array([1.0, 0.86, 0.86]) * 1.3
    img = img + blur(np.clip(lum - 0.7, 0, None), 6)[..., None] * np.array([1.0, 0.3, 0.3]) * 0.2
    # slow push-in, 1.2 % at the middle of the loop, centred a little above the plate
    s = 1 + 0.012 * (0.5 - 0.5 * math.cos(2 * math.pi * f / T))
    im = Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8))
    if s > 1.0001:
        cx, cy = W * 0.5, H * 0.55
        im = im.transform((W, H), Image.AFFINE, (1 / s, 0, cx - cx / s, 0, 1 / s, cy - cy / s), resample=Image.BICUBIC)
    im.save(out, compress_level=1)
    print("comp", f, flush=True)
