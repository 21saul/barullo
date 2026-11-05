"""Hojas de contacto de una grabación.
  python sheet.py <dir> full <out.jpg> t1 t2 ...        cuadros enteros (reducidos a 533 px de ancho) en esos instantes
  python sheet.py <dir> band <out.jpg> y0 y1 t0 t1 step  la banda y0..y1 de cada cuadro entre t0 y t1 (cada `step` s), apilada
"""
import json, sys
from pathlib import Path
from PIL import Image, ImageDraw

d, kind, out = Path(sys.argv[1]), sys.argv[2], sys.argv[3]
times = json.load(open(d / "times.json"))
idx = lambda t: min(range(len(times)), key=lambda k: abs(times[k] - t))
frame = lambda i: Image.open(d / f"f_{i:04d}.jpg").convert("RGB")

if kind == "full":
    ts = [float(x) for x in sys.argv[4:]]
    W = 533
    tiles = []
    for t in ts:
        i = idx(t)
        im = frame(i)
        im = im.resize((W, round(W * im.height / im.width)))
        ImageDraw.Draw(im).text((6, 4), f"{times[i]:+.2f}s #{i}", fill=(0, 255, 0))
        tiles.append(im)
    cols = 3
    rows = (len(tiles) + cols - 1) // cols
    H = tiles[0].height
    sheet = Image.new("RGB", (W * cols, H * rows), (40, 40, 40))
    for k, im in enumerate(tiles):
        sheet.paste(im, ((k % cols) * W, (k // cols) * H))
    sheet.save(out, quality=85)
else:
    y0, y1, t0, t1, step = [float(x) for x in sys.argv[4:9]]
    y0, y1 = int(y0), int(y1)
    ts = []
    t = t0
    while t <= t1 + 1e-9:
        ts.append(t)
        t += step
    strips = []
    for t in ts:
        i = idx(t)
        im = frame(i).crop((0, y0, frame(i).width, y1))
        ImageDraw.Draw(im).text((6, 2), f"{times[i]:+.2f}s #{i}", fill=(0, 255, 0))
        strips.append(im)
    W = strips[0].width
    H = y1 - y0
    sheet = Image.new("RGB", (W, (H + 2) * len(strips)), (255, 0, 255))
    for k, im in enumerate(strips):
        sheet.paste(im, (0, k * (H + 2)))
    if W > 1200:
        sheet = sheet.resize((1200, round(sheet.height * 1200 / W)))
    sheet.save(out, quality=85)
print("ok", out)
