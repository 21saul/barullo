"""Cartel «DJ Conguchu en bandeja»: prepara texturas y alturas para la escena de Blender (bandeja.py).

  python prep.py <trabajo>        (trabajo = C:/Users/Veintiuno/barullo-render/carteles/conguchu-bandeja)

Lee <trabajo>/assets/anton-cut.png (recorte de rembg, ver 04-dj-plantillas/prep_foto.py) y escribe en <trabajo>/assets:
  head.png         la cabeza recortada (pelo, cara y cuello; la sudadera fuera)
  heights.npz      rejillas de altura: bandeja, cabeza y film (ya tensado y con arrugas)
  film_haze.png    mapa de vaho/arrugas del film (lo blanco de las referencias)
  etiqueta.png     la etiqueta de precio con los datos de la noche (conguchu.json)
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy import ndimage as ndi

W = sys.argv[1] if len(sys.argv) > 1 else 'C:/Users/Veintiuno/barullo-render/carteles/conguchu-bandeja'
A = os.path.join(W, 'assets')
HERE = os.path.dirname(os.path.abspath(__file__))
rng = np.random.default_rng(7)

# ---------- geometría base (unidades de Blender) ----------
TW, TH, TR = 2.0, 2.75, 0.34          # bandeja: ancho, alto, radio de esquina
RIM_Z, FLOOR_Z = 0.25, 0.03
DX = 0.006                             # paso de la rejilla fina
X0, X1, Y0, Y1 = -1.16, 1.16, -1.50, 1.50
HEAD_W, HEAD_C = 1.62, (0.0, 0.02)     # ancho de la cabeza en mundo y su centro
HEAD_HMAX = 0.40

xs = np.arange(X0, X1 + 1e-9, DX); ys = np.arange(Y0, Y1 + 1e-9, DX)
GX, GY = np.meshgrid(xs, ys)           # [fila=y, col=x]


def sd_rrect(px, py, w, h, r):
    qx = np.abs(px) - (w / 2 - r); qy = np.abs(py) - (h / 2 - r)
    out = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0))
    return out + np.minimum(np.maximum(qx, qy), 0) - r


def smooth(t):
    t = np.clip(t, 0, 1); return t * t * (3 - 2 * t)


d = -sd_rrect(GX, GY, TW, TH, TR)      # distancia hacia dentro desde el borde exterior
tray = np.zeros_like(d)
m = (d > -0.09) & (d <= 0.0);   tray[m] = RIM_Z * 0.86 * smooth((d[m] + 0.09) / 0.09)          # pared exterior
m = (d > 0.0) & (d <= 0.13);    t = (d[m] - 0.065) / 0.065
tray[m] = RIM_Z * 0.86 + RIM_Z * 0.14 * np.sqrt(np.clip(1 - t * t, 0, 1))                       # labio redondeado
m = (d > 0.13) & (d <= 0.40);   tray[m] = RIM_Z * 0.86 - (RIM_Z * 0.86 - FLOOR_Z) * smooth((d[m] - 0.13) / 0.27)  # pared interior
m = d > 0.40;                   tray[m] = FLOOR_Z
# nervios del fondo, como las bandejas de corcho blanco
rib = d > 0.46
tray[rib] += 0.006 * smooth((d[rib] - 0.46) / 0.05) * (np.abs(np.sin(GY[rib] * 9.0)) ** 8)

# ---------- cabeza ----------
cut = Image.open(os.path.join(A, 'anton-cut.png')).convert('RGBA')
cw, ch = cut.size
s = cw / 1500.0                        # las coordenadas de abajo son de la vista a 1500 px
al = np.asarray(cut.getchannel('A')).astype(np.float32) / 255
yy, xx = np.mgrid[0:ch, 0:cw]
keep = np.ones_like(al)
neck = yy > 1185 * s                   # por debajo de la barbilla sólo el cuello
halfw = np.interp(yy, [1185 * s, 1300 * s, 1420 * s, 1540 * s], [290 * s, 215 * s, 200 * s, 165 * s])
keep[neck] = np.clip(1 - (np.abs(xx[neck] - 745 * s) - halfw[neck]) / (25 * s), 0, 1)
keep *= np.clip((1545 * s - yy) / (110 * s), 0, 1)       # el cuello se funde antes del cuello de la sudadera
al2 = ndi.gaussian_filter(al * keep, 1.2)
bx0, by0, bx1, by1 = int(215 * s), int(170 * s), int(1250 * s), int(1660 * s)
rgba = np.asarray(cut).copy(); rgba[..., 3] = (np.clip(al2, 0, 1) * 255).astype(np.uint8)
head = Image.fromarray(rgba).crop((bx0, by0, bx1, by1))
# un poco de contraste y calidez de estudio: la foto es de móvil con luz de casa
rgb = np.asarray(head.convert('RGB')).astype(np.float32) / 255
rgb = np.clip((rgb - 0.5) * 1.08 + 0.5, 0, 1) ** 1.04
rgb[..., 2] *= 0.95
head = Image.merge('RGBA', [*Image.fromarray((rgb * 255).astype(np.uint8)).split(), head.getchannel('A')])
head.save(os.path.join(A, 'head.png'))
hw_px, hh_px = head.size
HEAD_H = HEAD_W * hh_px / hw_px

# altura de la cabeza: cúpula a partir de la distancia al borde + nariz, frente y barbilla
ha = np.asarray(head.getchannel('A')).astype(np.float32) / 255
sm = 4
ha_s = ha[::sm, ::sm]
dist = ndi.distance_transform_edt(ha_s > 0.5).astype(np.float32)
dome = np.clip(dist / (dist.max() * 0.62), 0, 1)
dome = np.sin(dome * np.pi / 2) ** 0.8
hy, hx = np.mgrid[0:ha_s.shape[0], 0:ha_s.shape[1]].astype(np.float32) * sm


def bump(cx, cy, rx, ry, amp):
    cx, cy = (cx * s - bx0), (cy * s - by0)
    return amp * np.exp(-(((hx - cx) / (rx * s)) ** 2 + ((hy - cy) / (ry * s)) ** 2))


hh = dome + bump(745, 1000, 70, 120, 0.16) + bump(745, 1150, 160, 60, 0.05) \
    + bump(745, 820, 420, 70, 0.07) + bump(740, 1330, 150, 70, 0.06)
hh = ndi.gaussian_filter(hh, 2.0) * (ha_s > 0.02)
hh = ndi.gaussian_filter(hh, 1.0)
hh = hh / hh.max() * HEAD_HMAX

# cabeza sobre la rejilla de la bandeja
u = (GX - (HEAD_C[0] - HEAD_W / 2)) / HEAD_W * (hh.shape[1] - 1)
v = ((HEAD_C[1] + HEAD_H / 2) - GY) / HEAD_H * (hh.shape[0] - 1)
head_on_grid = ndi.map_coordinates(hh, [v, u], order=1, mode='constant', cval=0.0)
support = np.maximum(tray, FLOOR_Z + head_on_grid)


# ---------- film tensado: membrana con un poco de peso sobre los apoyos ----------
def relax(f, sup, iters, sag, fixed):
    for _ in range(iters):
        avg = 0.25 * (np.roll(f, 1, 0) + np.roll(f, -1, 0) + np.roll(f, 1, 1) + np.roll(f, -1, 1))
        f = np.maximum(sup, avg - sag)
        f[fixed] = sup[fixed]
    return f


outside = d < -0.02
c = 4
sup_c = support[::c, ::c]; f = relax(sup_c.copy(), sup_c, 6000, 2.2e-4, outside[::c, ::c])
f = ndi.zoom(f, (support.shape[0] / f.shape[0], support.shape[1] / f.shape[1]), order=1)[:support.shape[0], :support.shape[1]]
f = relax(np.maximum(f, support), support, 400, 1.4e-5, outside)

# arrugas: pliegues que salen de las esquinas + vaho
touch = np.clip(1 - (f - support) / 0.02, 0, 1)            # 1 donde el film toca algo
wr = np.zeros_like(f); haze = np.zeros_like(f)
corners = [(sx * (TW / 2 - 0.16), sy * (TH / 2 - 0.16)) for sx in (-1, 1) for sy in (-1, 1)]
for (cx, cy) in corners:
    for k in range(9):
        ang = np.arctan2(HEAD_C[1] - cy, HEAD_C[0] - cx) + rng.normal(0, 0.38)
        nx, ny = -np.sin(ang), np.cos(ang)
        along = (GX - cx) * np.cos(ang) + (GY - cy) * np.sin(ang)
        across = (GX - cx) * nx + (GY - cy) * ny
        L = rng.uniform(0.35, 0.95); wdt = rng.uniform(0.006, 0.022)
        prof = np.exp(-(across / wdt) ** 2) * np.clip(along / 0.05, 0, 1) * np.clip(1 - along / L, 0, 1) ** 1.5
        wr += rng.choice([-1, 1]) * rng.uniform(0.004, 0.012) * prof
        haze += prof * rng.uniform(0.3, 1.0)
for k in range(26):                                          # pliegues sueltos, más finos
    cx, cy = rng.uniform(-0.8, 0.8), rng.uniform(-1.15, 1.15)
    ang = rng.uniform(0, np.pi); L = rng.uniform(0.15, 0.6); wdt = rng.uniform(0.004, 0.012)
    along = (GX - cx) * np.cos(ang) + (GY - cy) * np.sin(ang)
    across = -(GX - cx) * np.sin(ang) + (GY - cy) * np.cos(ang)
    prof = np.exp(-(across / wdt) ** 2) * np.clip(1 - np.abs(along) / L, 0, 1)
    wr += rng.choice([-1, 1]) * rng.uniform(0.002, 0.006) * prof
    haze += prof * rng.uniform(0.15, 0.6)
# mancha blanca arriba, como en las dos referencias (film arrugado sobre el pelo)
for k in range(5):
    cx, cy = rng.uniform(-0.35, 0.35), rng.uniform(0.75, 1.15)
    haze += 0.9 * np.exp(-(((GX - cx) / rng.uniform(0.06, 0.2)) ** 2 + ((GY - cy) / rng.uniform(0.15, 0.32)) ** 2))
noise = ndi.gaussian_filter(rng.normal(0, 1, f.shape), 6) * 0.03 + ndi.gaussian_filter(rng.normal(0, 1, f.shape), 2) * 0.004
film = f + 0.006 + (wr + noise * 0.08) * (1 - 0.75 * touch)
film = ndi.gaussian_filter(film, 0.7)
haze = np.clip(ndi.gaussian_filter(haze, 1.2) * 0.7, 0, 1)
Image.fromarray((haze[::-1] * 255).astype(np.uint8)).save(os.path.join(A, 'film_haze.png'))

np.savez_compressed(os.path.join(A, 'heights.npz'), tray=tray.astype(np.float32), film=film.astype(np.float32),
                    head=hh.astype(np.float32), d=d.astype(np.float32), support=support.astype(np.float32),
                    meta=np.array([X0, Y0, DX, HEAD_W, HEAD_H, HEAD_C[0], HEAD_C[1], FLOOR_Z, TW, TH], np.float32))

# ---------- etiqueta ----------
data = json.load(open(os.path.join(HERE, 'conguchu.json'), encoding='utf-8'))
F = 'C:/Windows/Fonts/'
def fnt(n, sz): return ImageFont.truetype(F + n, sz)
LW, LH = 1100, 960
lab = Image.new('RGB', (LW, LH), (250, 249, 244)); g = ImageDraw.Draw(lab)
g.rectangle((0, 0, LW, 190), fill=(255, 214, 0))
title = data['dj']; sz = 150
while fnt('arialbd.ttf', sz).getlength(title) > LW - 80: sz -= 4
g.text((LW / 2, 98), title, font=fnt('arialbd.ttf', sz), fill=(20, 20, 20), anchor='mm')
y = 215
rows = [('Producto:', data['producto']), ('Género:', data['genero']), ('Lugar:', data['sala']), ('Hora:', data['horario'])]
for k, v in rows:
    g.text((40, y), k, font=fnt('arial.ttf', 40), fill=(60, 60, 60))
    g.text((260, y), v, font=fnt('arialbd.ttf', 40), fill=(20, 20, 20)); y += 56
g.line((30, y + 6, LW - 30, y + 6), fill=(30, 30, 30), width=3)
bx, by = 40, y + 30                                          # código de barras
code = rng.integers(0, 2, 70)
x = bx
for i, b in enumerate(code):
    wbar = 4 if b else 7
    if i % 2 == 0: g.rectangle((x, by, x + wbar, by + 170), fill=(15, 15, 15))
    x += wbar + 2
g.text((bx, by + 182), '8 4' + ''.join(str(int(c)) for c in rng.integers(0, 10, 11)), font=fnt('consola.ttf', 34), fill=(20, 20, 20))
px0 = x + 30                                                 # el precio es la fecha
g.text((px0, by - 6), 'Peso neto', font=fnt('arial.ttf', 30), fill=(60, 60, 60))
g.text((px0, by + 26), data['peso'], font=fnt('arialbd.ttf', 48), fill=(20, 20, 20))
g.rectangle((px0, by + 100, LW - 30, by + 230), fill=(230, 59, 46))
g.text((px0 + 16, by + 106), data['dia'], font=fnt('arialbd.ttf', 34), fill=(255, 255, 255))
g.text((LW - 46, by + 172), data['fecha'], font=fnt('arialbd.ttf', 84), fill=(255, 255, 255), anchor='rm')
y = by + 260
g.rectangle((30, y, LW - 30, LH - 30), outline=(230, 59, 46), width=4)
fs = fnt('consola.ttf', 30); line = ''; yy2 = y + 18
for w in data['letra_pequena'].split():
    if fs.getlength(line + ' ' + w) > LW - 110: g.text((52, yy2), line.strip(), font=fs, fill=(30, 30, 30)); yy2 += 38; line = ''
    line += ' ' + w
g.text((52, yy2), line.strip(), font=fs, fill=(30, 30, 30))
lab = lab.filter(ImageFilter.GaussianBlur(0.6))
lab.save(os.path.join(A, 'etiqueta.png'))
print('OK head', head.size, 'grid', f.shape, 'film max', float(film.max()), 'head', HEAD_W, HEAD_H)