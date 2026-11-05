"""Hero «Cadena» v2 · compositing. The approved still (propuesta 03) comes alive:

  - the «barullo» plate is the Blender render (placa.py), graded to ruby, hung on the strands of the
    photographed chain and swaying with them,
  - the strands reach the plate through links cut from the photographed chain itself and two jump rings,
  - the ice on the chain twinkles, a light sweep runs along it once a loop, star glints flash on the pavé,
  - red haze drifts at the sides and the camera breathes in a little.

  python comp2.py <base.png> <plate_dir> <out_dir> <first> <last> <sq|wide> [band_top]
sq   -> out_dir/sq/f_####.png, 1080x1080: the whole still, a little closer.
wide -> out_dir/wide/f_####.png, 1920x1080: the photo scaled evenly to 1920 wide (never stretched in one
        axis), a 16:9 band cropped from it, fists to plate. band_top is in photo px (default 80).
Every motion term is periodic in the 192-frame loop, so frame 191 runs into frame 0 without a seam.
"""
import sys, math, json
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

sys.path.insert(0, str(Path(__file__).parent))
from grade import ruby
from scipy.ndimage import gaussian_filter

BASE, PDIR, OUT = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
A, B = (int(sys.argv[4]), int(sys.argv[5])) if len(sys.argv) > 5 else (0, 191)
MODE = sys.argv[6] if len(sys.argv) > 6 else "sq"
BAND_TOP = float(sys.argv[7]) if len(sys.argv) > 7 else 80.0
T = 192
W_ = 2 * math.pi / T
C = 1080 if MODE == "sq" else 1920          # square working canvas; wide crops its 16:9 band at the end
K = C / 1024                                # base photo -> canvas, the same in x and y
(OUT / MODE).mkdir(parents=True, exist_ok=True)

base_im = Image.open(BASE).convert("RGB").resize((C, C), Image.LANCZOS)
base_im = base_im.filter(ImageFilter.UnsharpMask(radius=1.4, percent=45, threshold=2))
base = np.asarray(base_im, np.float32) / 255
yy, xx = np.mgrid[0:C, 0:C].astype(np.float32)


def hsv_s_v(a):
    mx, mn = a.max(-1), a.min(-1)
    return np.where(mx > 1e-5, (mx - mn) / np.maximum(mx, 1e-5), 0), mx


S_, V_ = hsv_s_v(base)

# ---------------------------------------------------------------- where the plate goes
# strand ends in the photo and the lug points of the approved still (1024 px), scaled to the canvas
EL, ER = np.array([331, 430]) * K, np.array([757, 468]) * K
AL, AR = np.array([328, 474]) * K, np.array([802, 520]) * K
PIV = (AL + AR) / 2
meta = json.load(open(PDIR / "meta.json"))
RW, RH = meta["res"]
lugs = json.load(open(PDIR / "lugs.json"))
lug_px = {int(f): np.array(v) * [RW, RH] for f, v in lugs.items()}
mean = np.mean([v for v in lug_px.values()], 0)
Lr, Rr = mean
SCALE = np.linalg.norm(AR - AL) / np.linalg.norm(Rr - Lr)
ALPHA = math.atan2(*(AR - AL)[::-1]) - math.atan2(*(Rr - Lr)[::-1])


def rot(a):
    return np.array([[math.cos(a), -math.sin(a)], [math.sin(a), math.cos(a)]])


T0 = AL - SCALE * rot(ALPHA) @ Lr             # M(p) = SCALE R(ALPHA) p + T0 maps the mean lugs onto AL, AR
# a touch bigger and lower than the still: the plate is the star, and it covers more of the re-filled belly
GROW, DROP = 1.16, np.array([0.0, 10.0 * K])
SCALE, T0 = SCALE * GROW, PIV + GROW * (T0 - PIV) + DROP


def sway(f):
    """The 2D part of the sway (the 3D twist is in the render): two swings per loop, a slight roll."""
    th = math.radians(0.9) * math.sin(2 * W_ * f + 0.2)
    d = np.array([5.5 * math.sin(2 * W_ * f + 0.2), 1.2 * (1 - math.cos(4 * W_ * f + 0.4)) / 2])
    return th, d


def plate_xf(f):
    th, d = sway(f)
    beta = ALPHA + th
    Tf = rot(th) @ (T0 - PIV) + PIV + d
    return beta, Tf                            # canvas = SCALE R(beta) p + Tf


def to_canvas(f, p):
    beta, Tf = plate_xf(f)
    return SCALE * rot(beta) @ p + Tf


def warp_to_canvas(img_rgba, scale, beta, Tf, size=(C, C)):
    """Premultiplied warp: downscale with Lanczos first (no aliasing), then rotate and place."""
    im = Image.fromarray((np.clip(img_rgba, 0, 1) * 255).astype(np.uint8), "RGBA").convert("RGBa")
    w, h = im.size
    im = im.resize((max(1, round(w * scale)), max(1, round(h * scale))), Image.LANCZOS)
    sx = im.size[0] / w
    # canvas = R(beta) r + Tf with r in the resized image: inverse r = R(-beta)(canvas - Tf)
    Ri = rot(-beta)
    c0 = -Ri @ Tf
    out = im.transform(size, Image.AFFINE, (Ri[0, 0], Ri[0, 1], c0[0], Ri[1, 0], Ri[1, 1], c0[1]),
                       resample=Image.BICUBIC)
    a = np.asarray(out.convert("RGBA"), np.float32) / 255
    return a


# ---------------------------------------------------------------- strand extensions cut from the photo
def cut_sprite(x0, y0, x1, y1):
    patch = base[int(y0 * K):int(y1 * K), int(x0 * K):int(x1 * K)]
    s, v = hsv_s_v(patch)
    # silver: low saturation, or bright; the red background and the shadows inside the links drop out
    m = np.clip((0.5 - s) / 0.22, 0, 1) * np.clip((v - 0.28) / 0.15, 0, 1)
    m = np.maximum(m, np.clip((v - 0.8) / 0.1, 0, 1) * np.clip((0.6 - s) / 0.2, 0, 1))
    m = np.asarray(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.7)), np.float32) / 255
    w = patch.shape[1]
    edge = np.clip(np.minimum(np.arange(w), w - 1 - np.arange(w)) / 4, 0, 1)[None, :]
    return np.concatenate([patch, (m * edge)[..., None]], -1)


# two lengths of chain end to end: the bigger plate hangs further from the strands than in the still
SPR_L = np.concatenate([cut_sprite(300, 335, 362, 412)] * 2, 0)
SPR_R = np.concatenate([cut_sprite(728, 365, 790, 442)] * 2, 0)


def place_sprite(spr, top, bottom, overlap=10.0):
    """Sprite hangs from `top` (its top-centre) towards `bottom`, cut where it reaches it."""
    d = bottom - top
    L = np.linalg.norm(d)
    dr = d / L
    pp = np.array([dr[1], -dr[0]])
    E = top - dr * overlap
    h, w = spr.shape[:2]
    c = -(E @ pp) + w / 2
    f_ = -(E @ dr)
    im = Image.fromarray((spr * 255).astype(np.uint8), "RGBA").convert("RGBa")
    out = im.transform((C, C), Image.AFFINE, (pp[0], pp[1], c, dr[0], dr[1], f_), resample=Image.BICUBIC)
    a = np.asarray(out.convert("RGBA"), np.float32) / 255
    v = (xx - E[0]) * dr[0] + (yy - E[1]) * dr[1]
    a[..., 3] *= np.clip((L + overlap - v) / 5, 0, 1)
    return a


def jump_ring(center, r=9.5 * K, thick=3.4 * K, tilt=0.0, ss=4):
    """A round-wire silver ring seen almost edge-on, drawn supersampled."""
    R = int(r * 2 + thick * 2 + 6)
    n = R * 2 * ss
    y, x = (np.mgrid[0:n, 0:n] / ss - R).astype(np.float32)
    ca, sa = math.cos(tilt), math.sin(tilt)
    u, v = x * ca + y * sa, -x * sa + y * ca
    rx, ry = r * 0.62, r
    rr = np.sqrt((u / rx) ** 2 + (v / ry) ** 2)
    dist = np.abs(rr - 1) * min(rx, ry)
    a = np.clip((thick / 2 - dist) * 1.5, 0, 1)
    # round wire: bright along the wire's crest, darker at its flanks; top lit
    crest = np.clip(1 - dist / (thick / 2), 0, 1)
    shade = 0.35 + 0.65 * crest ** 0.6 * (0.75 + 0.25 * np.clip(-v / ry, -1, 1))
    spec = np.exp(-((u + rx * 0.5) ** 2 + (v + ry * 0.7) ** 2) / (thick ** 2)) * 1.2
    col = np.clip(np.stack([shade * 0.96 + spec, shade * 0.93 + spec, shade * 0.94 + spec], -1), 0, 1)
    rgba = np.concatenate([col, a[..., None]], -1)
    im = Image.fromarray((rgba * 255).astype(np.uint8), "RGBA").convert("RGBa").resize((R * 2, R * 2), Image.LANCZOS)
    canvas = Image.new("RGBa", (C, C))
    canvas.paste(im, (int(round(center[0] - R)), int(round(center[1] - R))))
    return np.asarray(canvas.convert("RGBA"), np.float32) / 255


def over(dst, src):
    a = src[..., 3:4]
    return dst * (1 - a) + src[..., :3] * a


# ---------------------------------------------------------------- light on the photographed chain
chain_m = np.clip((0.32 - S_) / 0.14, 0, 1) * np.clip((V_ - 0.55) / 0.2, 0, 1)
chain_m *= (yy < 560 * K) & (xx > 240 * K) & (xx < 880 * K)
chain_m = chain_m.astype(np.float32)
rng = np.random.default_rng(7)
CELL = max(3, round(5 * K / (1080 / 1024)))     # twinkle cells keep their size on the photo
gh, gw = C // CELL + 1, C // CELL + 1
TW_PH = rng.uniform(0, 2 * math.pi, (gh, gw)).astype(np.float32)
TW_N = rng.integers(2, 6, (gh, gw)).astype(np.float32)        # whole cycles per loop: seamless


def twinkle(f):
    # upsampled smoothly *before* the power: each twinkle is a round point of light, not a square cell
    t = 0.5 + 0.5 * np.sin(TW_N * W_ * f + TW_PH)
    t = np.asarray(Image.fromarray(t.astype(np.float32), "F").resize((gw * CELL, gh * CELL), Image.BICUBIC),
                   np.float32)[:C, :C]
    return np.clip(t, 0, 1) ** 8


def sweep(f):
    """A soft band of light that runs down-right along the chain once per loop (off-frame at the seam)."""
    u = (xx * 0.8 + yy * 0.6) / (C * 1.4)
    c = -0.25 + 1.5 * (f / T)
    return np.exp(-((u - c) / 0.05) ** 2)


# ---------------------------------------------------------------- glints
def star_kernel(size=151, rays=4, angle=0.0, fade=0.88, diag=0.35):
    k = np.zeros((size, size), np.float32)
    c = size // 2
    for r in range(rays * 2):
        main = r % 2 == 0
        a = math.radians(angle + 45.0 * r)      # long rays on the axes, short ones on the diagonals
        amp = 1.0 if main else diag
        for t in range(-c, c + 1):
            x, y = int(round(c + t * math.cos(a))), int(round(c + t * math.sin(a)))
            k[y, x] = max(k[y, x], amp * (fade if main else fade * 0.9) ** abs(t / 2.0))
    k[c, c] = 0
    return k / k.sum()


KER = star_kernel()


def fft_conv(img, ker):
    ph, pw = img.shape[0] + ker.shape[0], img.shape[1] + ker.shape[1]
    F = np.fft.rfft2(img, (ph, pw)) * np.fft.rfft2(ker, (ph, pw))
    r = np.fft.irfft2(F, (ph, pw))
    o = ker.shape[0] // 2
    return r[o:o + img.shape[0], o:o + img.shape[1]].astype(np.float32)


def flare_stamp(r):
    n = int(r * 2.2) | 1
    y, x = (np.mgrid[0:n, 0:n] - n // 2).astype(np.float32)
    d = np.hypot(x, y) + 1e-3
    rays = (np.exp(-np.abs(y) / (r * 0.025)) * np.clip(1 - np.abs(x) / r, 0, 1) ** 2 +
            np.exp(-np.abs(x) / (r * 0.025)) * np.clip(1 - np.abs(y) / r, 0, 1) ** 2)
    u, v = (x + y) / math.sqrt(2), (x - y) / math.sqrt(2)
    rays += 0.4 * (np.exp(-np.abs(v) / (r * 0.02)) * np.clip(1 - np.abs(u) / (r * 0.45), 0, 1) ** 2 +
                   np.exp(-np.abs(u) / (r * 0.02)) * np.clip(1 - np.abs(v) / (r * 0.45), 0, 1) ** 2)
    core = np.exp(-(d / (r * 0.06)) ** 2) + 0.35 * np.exp(-(d / (r * 0.22)) ** 2)
    return np.clip(rays + core, 0, 2)


STAMP = flare_stamp(46 * K)
# hero flares on the plate, in plate-render pixels (as fractions of the render), each with its own beat
FLARES = [((0.13, 0.40), 1.0, 2, 0.3), ((0.41, 0.52), 0.7, 3, 2.1), ((0.70, 0.30), 0.85, 2, 4.0),
          ((0.86, 0.55), 1.1, 3, 5.2), ((0.56, 0.62), 0.6, 2, 1.2)]


def add_stamp(acc, center, amp):
    if amp < 0.01:
        return
    h, w = STAMP.shape
    x0, y0 = int(round(center[0])) - w // 2, int(round(center[1])) - h // 2
    xs0, ys0 = max(0, -x0), max(0, -y0)
    xs1, ys1 = min(w, C - x0), min(h, C - y0)
    if xs1 <= xs0 or ys1 <= ys0:
        return
    acc[y0 + ys0:y0 + ys1, x0 + xs0:x0 + xs1] += STAMP[ys0:ys1, xs0:xs1] * amp


# ---------------------------------------------------------------- haze and the wide frame
hz_rng = np.random.default_rng(5)
WAVES = [(hz_rng.uniform(1.5, 5) * 2 * math.pi, hz_rng.uniform(-1, 1) * hz_rng.uniform(1, 3) * 2 * math.pi,
          hz_rng.uniform(0, 2 * math.pi), int(hz_rng.choice([-2, -1, 1, 2])), hz_rng.uniform(0.4, 1)) for _ in range(9)]


def haze(f, h, w):
    v = np.zeros((h // 8, w // 8), np.float32)
    ys, xs = np.mgrid[0:h // 8, 0:w // 8].astype(np.float32)
    ys, xs = ys / (h // 8), xs / (h // 8)                 # same spatial scale in both formats
    for kx, ky, ph, n, a in WAVES:
        v += a * np.sin(kx * xs + ky * ys + ph + n * 2 * math.pi * f / T)
    v = (v - v.min()) / (v.max() - v.min() + 1e-6)
    v = np.asarray(Image.fromarray((v * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC), np.float32) / 255
    return np.clip(v - 0.35, 0, 1) ** 1.5


def side_mask(h, w, cx_frac=0.5, inner=0.30):
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    dx = np.abs(x - w * cx_frac) / (h * 0.5)
    low = np.clip((y / h - 0.45) / 0.55, 0, 1)
    return np.clip((dx - inner) / 0.5, 0, 1) * 0.8 + 0.25 * low


WH, WW = 1080, 1920
HZ = side_mask(C, C, inner=0.45) if MODE == "sq" else side_mask(WH, WW, inner=0.9)
RED = np.array([0.85, 0.04, 0.035], np.float32)


# square: closer than the still (the chain fills the frame, the re-filled hem drops out).
# wide: no extra zoom, the band already is the close-up; breathe round the band's centre.
if MODE == "sq":
    ZOOM, ZOOM_CY = 1.12, 0.40
else:
    ZOOM, ZOOM_CY = 1.0, (BAND_TOP + 1024 * WH / C / 2) / 1024


def push(im, f, cy=ZOOM_CY):
    s = ZOOM * (1 + 0.018 * (0.5 - 0.5 * math.cos(W_ * f)))
    W, H = im.size
    cx, cy = W * 0.5, H * cy
    return im.transform((W, H), Image.AFFINE, (1 / s, 0, cx - cx / s, 0, 1 / s, cy - cy / s), resample=Image.BICUBIC)


def blur_small(a, s, down=4):
    h, w = a.shape[:2]
    im = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).resize((w // down, h // down), Image.BILINEAR)
    im = im.filter(ImageFilter.GaussianBlur(s / down)).resize((w, h), Image.BICUBIC)
    return np.asarray(im, np.float32) / 255


# ---------------------------------------------------------------- frames
Y0 = int(round(BAND_TOP * K))
for f in range(A, B + 1):
    o = OUT / MODE / f"f_{f:04d}.png"
    if o.exists():
        continue
    p = np.asarray(Image.open(PDIR / f"p_{f:04d}.png").convert("RGBA"), np.float32) / 255
    p = ruby(p, gamma=1.6, sat=0.97, depth=0.72)
    beta, Tf = plate_xf(f)
    plate = warp_to_canvas(p, SCALE, beta, Tf)

    img = base.copy()
    # light on the photographed chain: ice twinkle + the sweep
    tw = twinkle(f)
    hot_chain = chain_m * np.clip((V_ - 0.62) / 0.3, 0, 1)
    img = img + (hot_chain * tw * 0.55)[..., None] * np.array([1.0, 0.95, 0.95])
    img = img + (chain_m * sweep(f) * 0.45)[..., None] * np.array([1.0, 0.9, 0.9])

    lugL, lugR = (to_canvas(f, q) for q in lug_px[f])
    ringL, ringR = lugL - np.array([0, 8.5 * K]), lugR - np.array([0, 8.5 * K])
    # the plate hangs a few centimetres in front of the belly: a soft shadow down and to the right
    sh = gaussian_filter(np.roll(plate[..., 3], (int(20 * K), int(9 * K)), (0, 1)), 11 * K)
    img = img * (1 - 0.5 * sh[..., None])
    img = over(img, plate)
    img = over(img, place_sprite(SPR_L, EL - [0, 14 * K], ringL - np.array([0, 7 * K])))
    img = over(img, place_sprite(SPR_R, ER - [0, 14 * K], ringR - np.array([0, 7 * K])))
    img = over(img, jump_ring(ringL, tilt=math.atan2(*(ringL - EL)[::-1]) - math.pi / 2))
    img = over(img, jump_ring(ringR, tilt=math.atan2(*(ringR - ER)[::-1]) - math.pi / 2))

    # glints: star kernel on the hottest pixels (pavé + chain), plus the hero flares
    pl = (plate[..., :3] * plate[..., 3:4]).max(2)
    hot = np.clip(pl - 0.86, 0, None) ** 1.5 * 22 + (hot_chain * tw) ** 2 * 0.35
    glow = fft_conv(hot, KER)
    acc = np.zeros((C, C), np.float32)
    for (u, v), sz, n, ph in FLARES:
        e = max(0.0, math.sin(n * W_ * f + ph)) ** 6 * sz
        add_stamp(acc, to_canvas(f, np.array([u * RW, v * RH])), e)
    img = img + (glow * 1.4)[..., None] * np.array([1.0, 0.88, 0.88]) + acc[..., None] * np.array([1.0, 0.9, 0.9]) * 0.9
    img = img + blur_small(np.clip(pl - 0.7, 0, None) * 1.5, 7)[..., None] * np.array([1.0, 0.25, 0.25]) * 0.35
    img = np.clip(img, 0, 1)

    img = np.asarray(push(Image.fromarray((img * 255).astype(np.uint8)), f), np.float32) / 255
    if MODE == "wide":
        img = img[Y0:Y0 + WH]                   # crop top and bottom; the width is the photo's own
    h_, w_ = img.shape[:2]
    img = img + (haze(f, h_, w_) * HZ)[..., None] * RED * (0.35 if MODE == "sq" else 0.25)
    Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8)).save(o, compress_level=1)
    print("comp", MODE, f, flush=True)
