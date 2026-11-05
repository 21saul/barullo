# Dark bronze lattice relief with turquoise rosettes (oro turquesa palette), 140 x 50 mm + 3 mm bleed.
import math, sys, numpy as np
from PIL import Image, ImageDraw, ImageFilter
out = sys.argv[1]
S = 10                                   # px per card px
MM = 96/25.4; CWT, CHT = 140*MM, 50*MM; B = 3*MM
W, H = round((CWT+2*B)*S), round((CHT+2*B)*S)
CX, CY = W/2, H/2
def P(v): return v*S

# diagonal lattice: u = dx - dy and v = dx + dy at multiples of sp
sp = P(14)
lat = Image.new('L', (W, H), 0); d = ImageDraw.Draw(lat)
for k in range(-int((W+H)/sp)-3, int((W+H)/sp)+4):
    c = k*sp
    d.line([(CX+c-CY, 0), (CX+c-CY+H, H)], fill=255, width=int(P(1.1)))
    d.line([(CX+c+CY, 0), (CX+c+CY-H, H)], fill=255, width=int(P(1.1)))

# eight-petal rosettes in every other diamond
ros = Image.new('L', (W, H), 0); rd = ImageDraw.Draw(ros)
n = int((W+H)/sp)+4
for i in range(-n, n):
    for j in range(-n, n):
        if (i+j) % 2: continue
        u, v = (i+.5)*sp, (j+.5)*sp
        x, y = CX+(u+v)/2, CY+(v-u)/2
        if not (-sp < x < W+sp and -sp < y < H+sp): continue
        for p in range(8):
            a = p*math.pi/4
            px, py = x+P(2.1)*math.cos(a), y+P(2.1)*math.sin(a)
            rd.ellipse([px-P(1.15), py-P(1.15), px+P(1.15), py+P(1.15)], fill=255)
        rd.ellipse([x-P(.75), y-P(.75), x+P(.75), y+P(.75)], fill=0)

# keep the pattern inside the frame
clip = Image.new('L', (W, H), 0)
ImageDraw.Draw(clip).rectangle([P(B+15), P(B+15), W-P(B+15), H-P(B+15)], fill=255)
lat = Image.fromarray(np.minimum(np.asarray(lat), np.asarray(clip)))
ros = Image.fromarray(np.minimum(np.asarray(ros), np.asarray(clip)))

# frame with concave corners plus a row of beads, like the medal's rim
fr = Image.new('L', (W, H), 0); fd = ImageDraw.Draw(fr)
x0, y0, x1, y1 = P(B+9), P(B+9), W-P(B+9), H-P(B+9); nt = P(11); w = int(P(2.0))
for a, b in (((x0+nt, y0), (x1-nt, y0)), ((x0+nt, y1), (x1-nt, y1)), ((x0, y0+nt), (x0, y1-nt)), ((x1, y0+nt), (x1, y1-nt))):
    fd.line([a, b], fill=255, width=w)
for cx, cy, a0 in ((x0, y0, 0), (x1, y0, 90), (x1, y1, 180), (x0, y1, 270)):
    fd.arc([cx-nt, cy-nt, cx+nt, cy+nt], a0, a0+90, fill=255, width=w)
bd = Image.new('L', (W, H), 0); bdd = ImageDraw.Draw(bd)
i0, j0, i1, j1 = P(B+12.6), P(B+12.6), W-P(B+12.6), H-P(B+12.6); st = P(3.2); r = P(.65)
for (ax, ay), (bx, by) in (((i0+nt, j0), (i1-nt, j0)), ((i0+nt, j1), (i1-nt, j1)), ((i0, j0+nt), (i0, j1-nt)), ((i1, j0+nt), (i1, j1-nt))):
    L = math.hypot(bx-ax, by-ay); k = int(L/st)
    for t in range(k+1):
        px, py = ax+(bx-ax)*t/k, ay+(by-ay)*t/k
        bdd.ellipse([px-r, py-r, px+r, py+r], fill=255)

def Hm(img, blur): return np.asarray(img.filter(ImageFilter.GaussianBlur(blur*S/2)), np.float32)/255
hl, hr, hf, hb = Hm(lat, 1.1), Hm(ros, .9), Hm(fr, 1.4), Hm(bd, .8)
h = hl + hr*.8 + hf*1.2 + hb
gy, gx = np.gradient(h*6)
nrm = np.dstack([-gx, -gy, np.ones_like(h)]); nrm /= np.linalg.norm(nrm, axis=2, keepdims=True)
Lv = np.array([-.5, -.6, .62], np.float32); Lv /= np.linalg.norm(Lv)
sh = nrm@Lv - Lv[2]
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
dd = np.sqrt(((xx/W-.5)/0.8)**2+((yy/H-.45)/1.0)**2); t = np.clip(dd/0.75, 0, 1)[..., None]
a, b, c = (np.array(v, np.float32) for v in ((40, 30, 18), (22, 16, 9), (8, 6, 3)))
base = np.where(t < .5, a+(b-a)*(t/.5), b+(c-b)*((t-.5)/.5))
img = base*(1+sh[..., None]*4.5)
img *= 1+np.random.default_rng(7).normal(0, .03, (H, W, 1)).astype(np.float32)
img += np.clip(hl+hf+hb, 0, 1)[..., None]*np.array([62, 46, 22], np.float32)
rm = np.clip(hr*1.2, 0, 1)[..., None]*.85
img = img*(1-rm) + rm*np.array([30, 74, 72], np.float32)*(1+sh[..., None]*2.5)
img = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))
img.save(f'{out}/tira-celosia-sangrado.png', optimize=True)
bx, by = round(B*S), round(B*S)
trim = img.crop((bx, by, bx+round(CWT*S), by+round(CHT*S)))
trim.save(f'{out}/tira-celosia.png')
trim.resize((round(CWT*4), round(CHT*4)), Image.LANCZOS).save(f'{out}/tira-celosia.webp', quality=92, method=4)
print(img.size, trim.size)
