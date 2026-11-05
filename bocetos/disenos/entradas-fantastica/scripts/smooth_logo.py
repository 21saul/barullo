# Turn the traced polygon wordmark into smooth bezier outlines: sharp corners stay sharp,
# runs of gently turning points become Catmull-Rom curves.
import re, sys, math
src, out, color = sys.argv[1], sys.argv[2], sys.argv[3]
s = open(src, encoding='utf-8').read()
vb = re.search(r'viewBox="([^"]+)"', s).group(1)
d = re.search(r'\sd="([^"]+)"', s).group(1)
subs = []
for part in re.split(r'(?=M)', d.strip()):
    pts = [tuple(map(float, m)) for m in re.findall(r'(-?[\d.]+)[ ,](-?[\d.]+)', part)]
    if len(pts) > 2:
        if pts[0] == pts[-1]: pts = pts[:-1]
        subs.append(pts)
CORNER = math.radians(38)
def ang(a, b, c):
    v1 = (b[0]-a[0], b[1]-a[1]); v2 = (c[0]-b[0], c[1]-b[1])
    t = math.atan2(v1[0]*v2[1]-v1[1]*v2[0], v1[0]*v2[0]+v1[1]*v2[1]); return abs(t)
paths = []
for P in subs:
    n = len(P)
    corner = [ang(P[i-1], P[i], P[(i+1) % n]) > CORNER for i in range(n)]
    seg = ['M%.2f %.2f' % P[0]]
    for i in range(n):
        p0, p1, p2, p3 = P[i-1], P[i], P[(i+1) % n], P[(i+2) % n]
        L = math.dist(p1, p2)
        if L < 1e-6: continue
        # tangent at p1 / p2 (zero-length handle at corners -> straight join)
        def tan(a, b, c, sharp):
            if sharp: return (0.0, 0.0)
            tx, ty = c[0]-a[0], c[1]-a[1]; m = math.hypot(tx, ty) or 1
            return (tx/m, ty/m)
        t1 = tan(p0, p1, p2, corner[i]); t2 = tan(p1, p2, p3, corner[(i+1) % n])
        k = L/3
        c1 = (p1[0]+t1[0]*k, p1[1]+t1[1]*k) if t1 != (0.0, 0.0) else p1
        c2 = (p2[0]-t2[0]*k, p2[1]-t2[1]*k) if t2 != (0.0, 0.0) else p2
        if c1 == p1 and c2 == p2: seg.append('L%.2f %.2f' % p2)
        else: seg.append('C%.2f %.2f %.2f %.2f %.2f %.2f' % (*c1, *c2, *p2))
    seg.append('Z'); paths.append(' '.join(seg))
open(out, 'w', encoding='utf-8').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}"><path fill="{color}" fill-rule="evenodd" d="{" ".join(paths)}"/></svg>')
print(len(subs), 'subpaths ->', out)
