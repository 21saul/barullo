# Assets for the "obsidiana nº 12" tickets: medal crop, banknote guilloche (vector SVG) and an obsidian glass texture.
# python obsidiana_assets.py <medalla.png> <out_dir>
import math, sys
import numpy as np
from PIL import Image

src, out = sys.argv[1], sys.argv[2]
WINE, CARM, METAL, OBS = '#6B2236', '#C53131', '#CFA3A0', '#0A0608'

m = Image.open(src); m = m.crop(m.split()[-1].getbbox())
m.save(f'{out}/medalla-obsidiana-hd.webp', quality=92, method=6)
print('medal', m.size)

def pts_d(pts, close=True):
    return 'M' + ' L'.join(f'{x:.2f} {y:.2f}' for x, y in pts) + (' Z' if close else '')

def rosette(cx, cy, R, a1, a2, n, k1=9, k2=27, steps=420):
    out = []
    for i in range(n):
        ph = 2*math.pi*i/n
        p = []
        for s in range(steps):
            t = 2*math.pi*s/steps
            r = R + a1*math.sin(k1*t+ph) + a2*math.sin(k2*t-2*ph)
            p.append((cx+r*math.cos(t), cy+r*math.sin(t)))
        out.append(pts_d(p))
    return out

def hband(x0, x1, yc, A, P, n, step=1.2):
    out = []
    for i in range(n):
        ph = 2*math.pi*i/n
        p = [(x, yc+A*math.sin(2*math.pi*x/P+ph)) for x in np.arange(x0, x1+step, step)]
        out.append(pts_d(p, False))
    return out

def vband(y0, y1, xc, A, P, n, step=1.2):
    out = []
    for i in range(n):
        ph = 2*math.pi*i/n
        p = [(xc+A*math.sin(2*math.pi*y/P+ph), y) for y in np.arange(y0, y1+step, step)]
        out.append(pts_d(p, False))
    return out

def field(x0, x1, y0, y1, gap, A, P):
    out, j = [], 0
    y = y0
    while y <= y1:
        p = [(x, y+A*math.sin(2*math.pi*x/P+j*.55)) for x in np.arange(x0, x1+1.5, 1.5)]
        out.append(pts_d(p, False)); y += gap; j += 1
    return out

def g(paths, color, width, opacity):
    return (f'<g fill="none" stroke="{color}" stroke-width="{width}" stroke-opacity="{opacity}">'
            + ''.join(f'<path d="{d}"/>' for d in paths) + '</g>')

def frame(W, H):
    s = []
    s.append(f'<rect x="5.5" y="5.5" width="{W-11}" height="{H-11}" fill="none" stroke="{METAL}" stroke-width=".8" stroke-opacity=".8"/>')
    s.append(f'<rect x="19.5" y="19.5" width="{W-39}" height="{H-39}" fill="none" stroke="{METAL}" stroke-width=".5" stroke-opacity=".6"/>')
    s.append(g(hband(8, W-8, 12.5, 3.2, 16, 6) + hband(8, W-8, H-12.5, 3.2, 16, 6), METAL, .45, .55))
    s.append(g(vband(19, H-19, 12.5, 3.2, 16, 6) + vband(19, H-19, W-12.5, 3.2, 16, 6), METAL, .45, .55))
    for cx, cy in ((12.5, 12.5), (W-12.5, 12.5), (W-12.5, H-12.5), (12.5, H-12.5)):
        s.append(f'<circle cx="{cx}" cy="{cy}" r="5.2" fill="{OBS}" stroke="{METAL}" stroke-width=".6"/>')
        s.append(f'<circle cx="{cx}" cy="{cy}" r="2" fill="{CARM}"/>')
    return ''.join(s)

def svg(W, H, body):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">{body}</svg>'

# front: portrait oval on the left, denomination rosette on the right
W, H = 529, 189
b = [g(field(160, 420, 30, 162, 6.5, 2.2, 42), WINE, .5, .55)]
b.append(g(rosette(88, 94.5, 78, 13, 5, 30), WINE, .5, .9))
b.append(g(rosette(88, 94.5, 78, 13, 5, 10, k1=18, k2=36), CARM, .35, .45))
b.append(f'<ellipse cx="88" cy="94.5" rx="62" ry="73" fill="{OBS}"/>')
b.append(f'<ellipse cx="88" cy="94.5" rx="62" ry="73" fill="none" stroke="{METAL}" stroke-width=".9"/>')
b.append(f'<ellipse cx="88" cy="94.5" rx="66" ry="77" fill="none" stroke="{METAL}" stroke-width=".5" stroke-dasharray="1 2.2"/>')
b.append(g(rosette(470, 94.5, 54, 10, 4, 24, k1=12, k2=24), WINE, .45, .9))
b.append(frame(W, H))
open(f'{out}/billete-anverso.svg', 'w').write(svg(W, H, ''.join(b)))

# back: wave field + big central rosette behind a cartouche
b = [g(field(22, W-22, 26, H-24, 5.5, 2.4, 48), WINE, .45, .5)]
b.append(g(rosette(264.5, 94.5, 92, 22, 7, 40, k1=11, k2=33), WINE, .5, .9))
b.append(g(rosette(264.5, 94.5, 92, 22, 7, 12, k1=22, k2=44), CARM, .35, .4))
b.append(f'<rect x="122" y="32" width="285" height="125" rx="10" fill="{OBS}" fill-opacity=".92"/>')
b.append(f'<rect x="122" y="32" width="285" height="125" rx="10" fill="none" stroke="{METAL}" stroke-width=".8"/>')
b.append(f'<rect x="126.5" y="36.5" width="276" height="116" rx="7" fill="none" stroke="{METAL}" stroke-width=".45" stroke-dasharray="1 2.2"/>')
b.append(frame(W, H))
open(f'{out}/billete-reverso.svg', 'w').write(svg(W, H, ''.join(b)))
print('svgs ok')

# obsidian glass, portrait 50 x 140 mm at 4x the canvas size
H, W = 2116, 756
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
warp = 18*np.sin(xx/170+yy/260) + 12*np.sin(yy/140-xx/310)
h = np.zeros((H, W), np.float32)
for cx, cy, per, amp, dec in ((-260, 330, 46, 1.0, 900), (1010, 1180, 58, .9, 1000), (300, 2480, 52, .8, 900), (900, -200, 40, .6, 700)):
    d = np.sqrt((xx-cx)**2+(yy-cy)**2)+warp
    h += amp*np.sin(d/per*2*np.pi + np.sin(d/(per*5)))*np.exp(-d/dec)
gy, gx = np.gradient(h*28)
nrm = np.dstack([-gx, -gy, np.ones_like(h)]); nrm /= np.linalg.norm(nrm, axis=2, keepdims=True)
L = np.array([-.45, -.55, .7], np.float32); L /= np.linalg.norm(L)
V = np.array([0, 0, 1], np.float32); Hv = (L+V)/np.linalg.norm(L+V)
diff = np.clip(nrm@L, 0, 1); spec = np.clip(nrm@Hv, 0, 1)**60
vig = np.clip(1-np.sqrt(((xx/W-.5)/.9)**2+((yy/H-.5)/1.1)**2), 0, 1)
img = (np.array([9, 5, 7], np.float32)
       + (diff**3)[..., None]*np.array([70, 22, 36], np.float32)*.45
       + spec[..., None]*np.array([210, 160, 168], np.float32)*.55)
img *= (.75+.25*vig)[..., None]
Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).save(f'{out}/obsidiana-vertical.webp', quality=92, method=4)
print('texture ok')
