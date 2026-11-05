"""Textures for the lamp designs (lamparas.py), drawn on the sphere / the lathe so nothing stretches.

  python lamp_tex.py <dir>
calada.png    equirectangular hole mask of the pierced brass globe: rows of 8-point stars (khatam) with dots between,
              each shape drawn in the sphere's tangent plane, so the stars stay stars from pole to equator
mameluca.png  enamel of the mosque-lamp glass (RGB) + mameluca_mask.png (1 = enamel, 0 = clear glass): a red band on
              the neck and a band of medal-star roundels on the body, gold fillets between
"""
import math, sys
from pathlib import Path
import numpy as np
from PIL import Image

OUT = Path(sys.argv[1])
MED = "C:/Users/Veintiuno/barullo-render/logo-alfombra/tex/medal/arabesco-lines.png"


def sphere_dirs(w, h):
    lon = (np.arange(w) + 0.5) / w * 2 * math.pi
    lat = math.pi / 2 - (np.arange(h) + 0.5) / h * math.pi      # row 0 = north (image top = v 1)
    lo, la = np.meshgrid(lon, lat)
    return np.stack([np.cos(la) * np.cos(lo), np.cos(la) * np.sin(lo), np.sin(la)], -1), lo, la


def calada(w=2048, h=1024):
    P, lo, la = sphere_dirs(w, h)
    mask = np.zeros((h, w), bool)
    # rows of stars between the two brass caps (|lat| < 62 deg); the count per row keeps their spacing even
    rows = [(-44, 0.13), (-15, 0.165), (15, 0.165), (44, 0.13)]
    shapes = []
    for k, (lat_d, size) in enumerate(rows):
        n = max(6, int(round(2 * math.pi * math.cos(math.radians(lat_d)) / (size * 2.3))))
        for i in range(n):
            lon_c = 2 * math.pi * (i + 0.5 * (k % 2)) / n
            shapes.append(("star", lon_c, math.radians(lat_d), size))
            shapes.append(("dot", lon_c + math.pi / n, math.radians(lat_d), size * 0.22))
    for k in range(len(rows) - 1):               # dots on the seams between rows
        lat_d = (rows[k][0] + rows[k + 1][0]) / 2
        n = max(8, int(2 * math.pi * math.cos(math.radians(lat_d)) / 0.15))
        for i in range(n):
            shapes.append(("dot", 2 * math.pi * (i + 0.25) / n, math.radians(lat_d), 0.022))
    for kind, lon_c, lat_c, s in shapes:
        c = np.array([math.cos(lat_c) * math.cos(lon_c), math.cos(lat_c) * math.sin(lon_c), math.sin(lat_c)])
        e = np.array([-math.sin(lon_c), math.cos(lon_c), 0.0])           # east
        nn = np.cross(c, e)                                               # north
        # only the pixels near the centre: a window in lat and (wrapped) lon
        dlat = s * 1.6
        r0, r1 = int((math.pi / 2 - lat_c - dlat) / math.pi * h) - 1, int((math.pi / 2 - lat_c + dlat) / math.pi * h) + 2
        r0, r1 = max(0, r0), min(h, r1)
        sub = P[r0:r1]
        d = sub - c
        u, v = d @ e, d @ nn
        front = sub @ c > 0
        if kind == "star":   # khatam: two squares, one turned 45 deg
            inside = (np.maximum(abs(u), abs(v)) < s * 0.62) | ((abs(u) + abs(v)) / math.sqrt(2) < s * 0.62)
            inside &= ~((np.maximum(abs(u), abs(v)) < s * 0.25) | ((abs(u) + abs(v)) / math.sqrt(2) < s * 0.25))  # brass star in the middle
            inside |= np.hypot(u, v) < s * 0.09                                                                    # and a pin-hole in it
        else:
            inside = np.hypot(u, v) < s
        mask[r0:r1] |= inside & front
    Image.fromarray((mask * 255).astype(np.uint8)).save(OUT / "calada.png")
    print("calada", mask.mean().round(3), "open")


def mameluca(w=2048, h=1024):
    """u goes round the lamp, v up its profile by arc length (0 = foot, 1 = rim)."""
    col = np.zeros((h, w, 3), np.float32)
    mask = np.zeros((h, w), np.float32)
    V = 1 - (np.arange(h) + 0.5) / h                     # image row -> v
    RED, GOLD, BLUE, PINK, ORANGE = (np.array(c, np.float32) / 255 for c in
                                     ((205, 22, 20), (236, 170, 60), (24, 40, 120), (240, 70, 150), (245, 150, 40)))

    def band(v0, v1, colour):
        rows = (V >= v0) & (V < v1)
        col[rows] = colour
        mask[rows] = 1

    # neck: red enamel band with gold fillets
    band(0.66, 0.92, RED)
    band(0.645, 0.66, GOLD)
    band(0.92, 0.935, GOLD)
    # body: deep blue band carrying six medal-star roundels
    band(0.30, 0.52, BLUE)
    band(0.285, 0.30, GOLD)
    band(0.52, 0.535, GOLD)
    med = np.asarray(Image.open(MED).convert("L").resize((200, 200), Image.LANCZOS), np.float32) / 255
    rr, cc = np.mgrid[-100:100, -100:100]
    disc = np.hypot(rr, cc) < 96
    fills = (PINK, ORANGE, RED)
    for i in range(6):
        cx = int((i + 0.5) / 6 * w)
        cy = int((1 - 0.41) * h)
        r0, c0 = cy - 100, cx - 100
        sl = (slice(r0, r0 + 200), slice(c0, c0 + 200))
        patch = col[sl]
        patch[disc] = fills[i % 3]
        patch[med > 0.5] = GOLD
        col[sl] = patch
    # small gold dots on the neck band
    for i in range(18):
        cx, cy = int((i + 0.5) / 18 * w), int((1 - 0.79) * h)
        d = np.hypot(*np.mgrid[-cy:h - cy, -cx:w - cx]) < 14
        col[d] = GOLD
    Image.fromarray((col * 255).astype(np.uint8)).save(OUT / "mameluca.png")
    Image.fromarray((mask * 255).astype(np.uint8)).save(OUT / "mameluca_mask.png")
    print("mameluca ok")


calada()
mameluca()
