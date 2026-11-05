"""Barullo kufi wordmark, redrawn clean for print.

The brand wordmark (bocetos/disenos/logo/lettering-kufi/wordmark.json, 2906 x 980) is a trace: its edges wobble
5-10 units and its straight strokes lean. This rebuilds every contour from the same measurements with clean
geometry (true verticals and horizontals, circular corners, fitted curves, regular octagrams), so the letters keep
their shape and lose the wobble.

  python logo_limpio.py <out_dir> [wordmark.json [--png]]
writes barullo-logo-limpio.svg (lines and cubic Beziers in the same 2906 x 980 box as the brand file) and, given
the trace, how far every traced vertex lies from the new outline (with --png also an overlay, logo_check.png:
white both, red only the trace, blue only the new outline).
"""
import math, sys, json
import numpy as np
from shapely.geometry import Polygon, MultiPolygon
from shapely.ops import unary_union
from shapely import affinity

W, H = 2906, 980
B = 771.0          # baseline: the bottom of every letter
Q = 48             # segments per quarter circle when rounding


def cubic(p0, p1, p2, p3, n=160):
    t = np.linspace(0, 1, n)[:, None]
    p0, p1, p2, p3 = (np.array(p, float) for p in (p0, p1, p2, p3))
    pts = (1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t * t * p2 + t ** 3 * p3
    return [tuple(p) for p in pts]


def arc(c, r, a0, a1, n=64):
    """Circle arc in screen space (y down): 0 deg = +x, 90 deg = +y (down)."""
    return [(c[0] + r * math.cos(math.radians(a)), c[1] + r * math.sin(math.radians(a))) for a in np.linspace(a0, a1, n)]


def soften(g, convex, concave):
    """Round every convex corner by `convex` and every concave one by `concave`."""
    if concave:
        g = g.buffer(concave, quad_segs=Q).buffer(-concave, quad_segs=Q)
    if convex:
        g = g.buffer(-convex, quad_segs=Q).buffer(convex, quad_segs=Q)
    return g


R_SMALL, R_IN = 13.0, 10.0     # the small corners of the strokes, convex and concave

# ---- ascenders: the b's stem and the two l's share one pen cut --------------------------------------------------
STEM = 140.0
# The pen cuts, as cubics relative to the stem's left edge (fitted by least squares to the trace's vertices:
# every vertex lands within 2.3 units).
TOP = ((0.0, 93.0), (43.8, 54.5), (87.7, 21.5), (STEM, 11.8))       # top of the b and the l's, rising to the right
FOOT = ((0.0, B), (40.0, B), (101.4, 720.0), (STEM, 695.7))        # foot of the l's, rising to the right


def cut(x0, c):
    return cubic(*[(x0 + x, y) for x, y in c])


def ell(x0):
    """An l: the stem between its two pen cuts."""
    return soften(Polygon(cut(x0, TOP) + cut(x0, FOOT)[::-1]), R_SMALL, 0)


def b_letter():
    x0, x1 = 16.0, 16.0 + STEM
    pts = [(x0, B)] + cut(x0, TOP) + [(x1, 387.5)]
    pts += cubic((185.8, 387.5), (371.1, 387.5), (519.4, 471.2), (519.4, 676.0))       # the bowl
    pts += arc((519.4 - 34, B - 34), 34, 0, 90)
    outer = soften(Polygon(pts), R_SMALL, R_IN)
    hole = [(130.0, 505.0)]
    hole += cubic((210.5, 505.0), (335.6, 505.0), (396.7, 559.7), (394.1, 645.0))     # the counter
    hole += [(130.0, 645.0)]
    hole = soften(Polygon(hole), R_SMALL, 0)
    return outer.difference(hole)


def diamond(c, h, r):
    p = Polygon([(c[0], c[1] - h), (c[0] + h, c[1]), (c[0], c[1] + h), (c[0] - h, c[1])])
    return soften(p, r, 0)


HORN = ((926.5, 347.6), (957.0, 311.0))     # second handle and end of the rising stroke


def a_r():
    pts = arc((550 + 128, B - 128), 128, 90, 180)               # bottom-left of the a's bowl
    pts += arc((550 + 116, 411.5 + 116), 116, 180, 270)[1:]     # top-left
    pts += cubic((767.0, 411.5), (871.9, 411.5), *HORN)         # the stroke rising to the horn
    pts += [(970.0, 309.0), (970.0, 633.5), (1066.5, 633.5)]   # the horn's blunt cap, the notch between a and r
    pts += arc((1066.5 + 117, 346.0 + 117), 117, 180, 270)      # r: top-left shoulder
    pts += [(1377.5, 346.0), (1377.5, 483.0), (1204.0, 483.0), (1204.0, B)]
    outer = soften(Polygon(pts), 13.0, 13.0)
    hole = arc((675.5 + 49, 639.5 - 49), 49, 90, 180)
    hole += arc((675.5 + 49, 512.0 + 49), 49, 180, 270)[1:]
    hole += [(837.5, 512.0), (837.5, 639.5)]
    hole = soften(Polygon(hole), R_SMALL, 0)
    return outer.difference(hole)


def u_letter():
    x0, x1, y0 = 1377.5, 1995.5, 405.5
    Rb, Rt = 151.0, 157.0
    pts = arc((x0 + Rb, B - Rb), Rb, 90, 180)
    pts += arc((x0 + Rt, y0 + Rt), Rt, 180, 270)[1:]
    pts += [(1611.5, y0), (1611.5, 543.5)]
    pts += arc((1515.5 + 40, 543.5 + 40), 40, 270, 180)          # the counter, left end
    pts += arc((1515.5 + 40, 633.5 - 40), 40, 180, 90)[1:]
    pts += arc((1856.5 - 28, 633.5 - 28), 28, 90, 0)             # right end
    pts += arc((1856.5 - 28, 543.5 + 28), 28, 0, -90)[1:]
    pts += [(1762.5, 543.5), (1762.5, y0)]
    pts += arc((x1 - Rt, y0 + Rt), Rt, 270, 360)
    pts += arc((x1 - Rb, B - Rb), Rb, 0, 90)[1:]
    return soften(Polygon(pts), 17.0, R_IN)


def octagram(c, half, r_out, r_in=0.0):
    sq = Polygon([(c[0] - half, c[1] - half), (c[0] + half, c[1] - half), (c[0] + half, c[1] + half), (c[0] - half, c[1] + half)])
    return soften(unary_union([sq, affinity.rotate(sq, 45, origin=c)]), r_out, r_in)


def star(c, half, diag, r_out, r_in):
    """Two squares on one centre: the upright one of half side `half`, the turned one with tips at `diag`."""
    sq = Polygon([(c[0] - half, c[1] - half), (c[0] + half, c[1] - half), (c[0] + half, c[1] + half), (c[0] - half, c[1] + half)])
    d = Polygon([(c[0], c[1] - diag), (c[0] + diag, c[1]), (c[0], c[1] + diag), (c[0] - diag, c[1])])
    return soften(unary_union([sq, d]), r_out, r_in)


STAR_C = (2632.0, 510.5)


def star_o():
    """The o: a regular eight-point star; its window is the same star cut chunkier (tips at 115, sides at 77)."""
    return star(STAR_C, 185.0, 185.0 * math.sqrt(2), 22.0, 5.0).difference(star(STAR_C, 77.0, 115.0, 18.0, 5.0))


def build():
    return [b_letter(), diamond((237.5, 891.5), 76.0, 12.0), a_r(), diamond((1688.0, 323.5), 85.0, 12.0),
            u_letter(), ell(2036.5), ell(2219.5), star_o()]


def rings(geom):
    for p in (list(geom.geoms) if isinstance(geom, MultiPolygon) else [geom]):
        yield p.exterior, False
        for r in p.interiors:
            yield r, True


def to_svg_path(geom, nd=2):
    return " ".join("M" + " L".join(f"{x:.{nd}f} {y:.{nd}f}" for x, y in list(r.coords)[:-1]) + " Z" for r, _ in rings(geom))


def raster(parts, K):
    from PIL import Image, ImageDraw
    im = Image.new("L", (W * K, H * K), 0)
    d = ImageDraw.Draw(im)
    for g in parts:
        for p in (list(g.geoms) if isinstance(g, MultiPolygon) else [g]):
            d.polygon([(x * K, y * K) for x, y in p.exterior.coords], fill=255)
            for r in p.interiors:
                d.polygon([(x * K, y * K) for x, y in r.coords], fill=0)
    return np.asarray(im) > 127


def trace_parts(path):
    """The brand trace as shapely polygons (holes are the contours that sit inside another one)."""
    polys = [Polygon(p) for p in json.load(open(path))["polys"]]
    inner = [any(j != i and polys[j].contains(p) for j in range(len(polys))) for i, p in enumerate(polys)]
    out = []
    for o, io in zip(polys, inner):
        if io:
            continue
        for h, ih in zip(polys, inner):
            if ih and o.contains(h):
                o = o.difference(h)
        out.append(o)
    return out


def compare(parts, trace_json, out, K=4):
    from PIL import Image
    from scipy.ndimage import distance_transform_edt, label
    a = raster(trace_parts(trace_json), K)
    b = raster(parts, K)
    only_old, only_new = a & ~b, b & ~a
    iou = (a & b).sum() / (a | b).sum()
    da = distance_transform_edt(~a) / K
    db = distance_transform_edt(~b) / K
    print(f"IoU {iou:.4f}  new outside old max {da[only_new].max():.1f}u  old outside new max {db[only_old].max():.1f}u")
    rgb = np.zeros(a.shape + (3,), np.uint8)
    rgb[a & b] = (235, 235, 235)
    rgb[only_old] = (255, 40, 40)
    rgb[only_new] = (40, 140, 255)
    Image.fromarray(rgb).resize((W, H), Image.LANCZOS).save(f"{out}/logo_check.png")
    from scipy.ndimage import maximum, center_of_mass, sum as nsum
    for name, m, dist in (("trace only", only_old, db), ("new only", only_new, da)):
        lab, n = label(m)
        idx = np.arange(1, n + 1)
        size = nsum(m, lab, idx) / K / K
        mx = maximum(dist, lab, idx)
        com = center_of_mass(m, lab, idx)
        bands = sorted(((d, int(c[1] / K), int(c[0] / K)) for d, s, c in zip(mx, size, com) if s >= 30), reverse=True)
        print(" ", name, " ".join(f"{d:.0f}u@{x},{y}" for d, x, y in bands[:14]))


def vertex_report(parts, trace_json, tol=4.0):
    """Signed distance from every vertex of the trace (points that lie on the drawn edge) to the new outline:
    + the trace pokes out of the new shape, - it sits inside. Chords between vertices are ignored on purpose."""
    from shapely.geometry import Point
    shape = unary_union(parts)
    edge = shape.boundary
    rows = []
    for k, poly in enumerate(json.load(open(trace_json))["polys"]):
        for x, y in poly:
            d = edge.distance(Point(x, y))
            if shape.contains(Point(x, y)):
                d = -d
            rows.append((k, x, y, d))
    ds = np.array([r[3] for r in rows])
    print(f"vertices {len(rows)}  mean |d| {np.abs(ds).mean():.2f}u  rms {np.sqrt((ds ** 2).mean()):.2f}u  max out {ds.max():.1f}u  max in {-ds.min():.1f}u")
    for k, x, y, d in rows:
        if abs(d) > tol:
            print(f"  #{k} ({x:g},{y:g}) {d:+.1f}")


def bezier_svg(parts, fill="#E2261C", tol=0.12):
    """The final file: straight edges as lines, everything else as cubic Beziers (within `tol` units)."""
    from beziers import ring_to_path
    d = " ".join(ring_to_path(list(r.coords), tol) for g in parts for r, _ in rings(g))
    return d, (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}">'
               f'<path fill="{fill}" fill-rule="evenodd" d="{d}"/></svg>')


def check_bezier(parts, d):
    """Largest distance between the Bezier outline and the dense geometry it was fitted to."""
    from beziers import sample_path
    dense = unary_union([g.boundary for g in parts])
    from shapely.geometry import MultiPoint
    pts = np.vstack(sample_path(d))
    return max(dense.distance(MultiPoint([tuple(q)])) for q in pts[::3])


if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "."
    parts = build()
    d, svg = bezier_svg(parts)
    open(f"{out}/barullo-logo-limpio.svg", "w").write(svg)
    print(f"bezier outline: {d.count('C')} curves, {d.count('L')} lines, {len(svg) // 1024} KB, "
          f"max distance to the geometry {check_bezier(parts, d):.3f}u")
    if len(sys.argv) > 2 and sys.argv[2].endswith(".json"):
        vertex_report(parts, sys.argv[2])
        if "--png" in sys.argv:
            compare(parts, sys.argv[2], out)
