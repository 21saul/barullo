# Black lacquer khatam relief, print resolution, with 3 mm bleed.
import math, sys, numpy as np
from PIL import Image, ImageDraw, ImageFilter
out = sys.argv[1]
S = 10
MM = 96/25.4; CWT, CHT = 140*MM, 50*MM; BX = BY = 3*MM
CW, CH = CWT+2*BX, CHT+2*BY
W, H = round(CW*S), round(CH*S)
CX, CY = W/2, H/2
def P(v): return v*S

def star8(cx, cy, R):
    r = R*math.cos(math.pi/4)/math.cos(math.pi/8)
    return [(cx+(R if k%2==0 else r)*math.cos(k*math.pi/8-math.pi/2), cy+(R if k%2==0 else r)*math.sin(k*math.pi/8-math.pi/2)) for k in range(16)]

m = Image.new('L', (W, H), 0); d = ImageDraw.Draw(m)
tile, R = P(36), P(12)
for gy in range(-3, int(H/tile)+4):
    for gx in range(-3, int(W/tile)+4):
        for cx, cy in ((gx*tile+CX % tile, gy*tile+CY % tile), (gx*tile+tile/2+CX % tile, gy*tile+tile/2+CY % tile)):
            p = star8(cx, cy, R); d.line(p+[p[0]], fill=255, width=int(P(2.2)), joint='curve')
            q = star8(cx, cy, R*.7); d.line(q+[q[0]], fill=255, width=int(P(.8)), joint='curve')
            d.ellipse([cx-P(2.4), cy-P(2.4), cx+P(2.4), cy+P(2.4)], fill=255)
f = Image.new('L', (W, H), 0); fd = ImageDraw.Draw(f)
x0, y0, x1, y1 = P(BX+9), P(BY+9), W-P(BX+9), H-P(BY+9); n = P(11); w = int(P(2.4))
for a, b in (((x0+n, y0), (x1-n, y0)), ((x0+n, y1), (x1-n, y1)), ((x0, y0+n), (x0, y1-n)), ((x1, y0+n), (x1, y1-n))):
    fd.line([a, b], fill=255, width=w)
for cx, cy, a0 in ((x0, y0, 0), (x1, y0, 90), (x1, y1, 180), (x0, y1, 270)):
    fd.arc([cx-n, cy-n, cx+n, cy+n], a0, a0+90, fill=255, width=w)

def Hm(img, blur): return np.asarray(img.filter(ImageFilter.GaussianBlur(blur*S/2)), np.float32)/255
h = Hm(m, 1.5) + Hm(f, 1.5)
gy, gx = np.gradient(h*6*(6/S)*S/6)
nrm = np.dstack([-gx, -gy, np.ones_like(h)]); nrm /= np.linalg.norm(nrm, axis=2, keepdims=True)
L = np.array([-.5, -.6, .62], np.float32); L /= np.linalg.norm(L)
sh = nrm@L - L[2]
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
dd = np.sqrt(((xx/W-.5)/0.8)**2+((yy/H-.45)/1.0)**2); t = np.clip(dd/0.75, 0, 1)[..., None]
a, b, c = (np.array(v, np.float32) for v in ((44,22,20), (24,12,11), (8,4,4)))
base = np.where(t < .5, a+(b-a)*(t/.5), b+(c-b)*((t-.5)/.5))
img = base*(1+sh[..., None]*4.5)
img *= 1+np.random.default_rng(7).normal(0, .03, (H, W, 1)).astype(np.float32)
img += np.clip(h, 0, 1)[..., None]*np.array([40, 6, 4], np.float32)
img = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))
img.save(f'{out}/tira-lacado-sangrado.png', optimize=True)
bx, by = round(BX*S), round(BY*S)
trim = img.crop((bx, by, bx+round(CWT*S), by+round(CHT*S))); trim.save(f'{out}/tira-lacado-sangrado.png'.replace('-sangrado.png','.png')); trim.resize((round(CWT*4), round(CHT*4)), Image.LANCZOS).save(f'{out}/tira-lacado.webp', quality=92, method=4)
print(img.size, trim.size)
