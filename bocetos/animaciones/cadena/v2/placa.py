"""Hero «Cadena» v2 · the «barullo» nameplate in ruby pavé, alone, on a transparent film.

The figure and the chain come from the approved still (propuesta 03); only the plate is 3D, so that as it
sways the light really runs across the stones. Each frame writes an RGBA PNG plus the screen position of the
two lugs (where the chain strands hook on) to lugs.json.

  blender.exe -b --factory-startup --python placa.py -- out=<dir> frames=0-191 samples=96 res=1100
"""
import bpy, math, sys, os, re, json, time
import numpy as np
from mathutils import Vector, Matrix
from bpy_extras.object_utils import world_to_camera_view

ARGS = dict(a.split("=", 1) for a in (sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []))
sys.path.insert(0, "Z:/home/ddev/www/barullo/tools/blender-pipeline")
import barullo_pipeline as bp

SVG = "C:/Users/Veintiuno/barullo-render/cadena/wordmark-kufi.svg"
OUT = ARGS.get("out", "C:/Users/Veintiuno/barullo-render/cadena2/plate")
T = 192
W_ = 2 * math.pi / T
os.makedirs(OUT, exist_ok=True)

sc = bpy.context.scene
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)

# ---------------------------------------------------------------- materials
def principled(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    return m, next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")


def noise_ramp(nt, scale, lo, hi, detail=6.0):
    """Object-space Noise Texture through a ColorRamp: a value between lo and hi."""
    tc = nt.nodes.new("ShaderNodeTexCoord")
    nz = nt.nodes.new("ShaderNodeTexNoise")
    nz.inputs["Scale"].default_value = scale
    nz.inputs["Detail"].default_value = detail
    nz.inputs["Roughness"].default_value = 0.6
    nt.links.new(tc.outputs["Object"], nz.inputs["Vector"])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    e = ramp.color_ramp.elements
    e[0].position, e[1].position = 0.35, 0.65          # contrast: noise sits round 0.5
    e[0].color, e[1].color = (lo, lo, lo, 1), (hi, hi, hi, 1)
    nt.links.new(nz.outputs["Fac"], ramp.inputs["Fac"])
    return ramp.outputs["Color"]


def silver(name="silver", rough=0.07, tint=(1, 1, 1)):
    """Polished metal that is not a perfect mirror: fine pores (scale 900 on a 32 cm plate, under a
    millimetre) times broad handling smudges (scale 30) vary the roughness round `rough`."""
    m, p = principled(name)
    nt = m.node_tree
    p.inputs["Metallic"].default_value = 1.0
    p.inputs["Base Color"].default_value = (0.95 * tint[0], 0.94 * tint[1], 0.94 * tint[2], 1)
    fine = noise_ramp(nt, 900.0, rough * 0.6, rough * 1.5)
    smudge = noise_ramp(nt, 30.0, 0.85, 1.6, detail=3.0)
    mul = nt.nodes.new("ShaderNodeMath")
    mul.operation = "MULTIPLY"
    nt.links.new(fine, mul.inputs[0])
    nt.links.new(smudge, mul.inputs[1])
    nt.links.new(mul.outputs["Value"], p.inputs["Roughness"])
    return m


M_SILVER = silver()
M_BED = silver("red_bed", 0.35, (0.12, 0.006, 0.01))          # the setting under the stones: red rhodium
# foil-backed stones (how pavé rhinestones are made): saturated red body, mirror facets on top.
# A clear transmissive ruby over a dark bed reads black; the foil is what gives the red its light.
# The render comes out pink (the studio reflects in every facet, which is also what defines each stone);
# grade.ruby() in the compositing step takes it to ruby and keeps the glints white.
M_RUBY, p = principled("ruby")
p.inputs["Base Color"].default_value = (0.85, 0.012, 0.035, 1)
p.inputs["Roughness"].default_value = 0.02
p.inputs["IOR"].default_value = 1.77
p.inputs["Specular IOR Level"].default_value = float(ARGS.get("spec", 0.8))
p.inputs["Coat Weight"].default_value = float(ARGS.get("coat", 1.0))
p.inputs["Coat Roughness"].default_value = 0.0
p.inputs["Coat IOR"].default_value = 1.77
if "Thin Film Thickness" in p.inputs:                         # a faint rainbow fire on the facets
    p.inputs["Thin Film Thickness"].default_value = 180.0

# ---------------------------------------------------------------- the wordmark, extruded (from cadena.py)
PLATE_W = 0.32
SVG_S = PLATE_W / 2906
LUG_V = 360.0
LUG_U = (-38.0, 2872.0)
U0 = sum(LUG_U) / 2
THICK = 0.009
BEVEL = 0.0018
LUG_R, LUG_HOLE = 78.0, 36.0


def svg_polys(path):
    d = re.search(r'd="([^"]+)"', open(path).read()).group(1)
    return [np.array(p, float) for p in (re.findall(r"([\d.]+) ([\d.]+)", sp) for sp in d.split("Z")) if len(p) >= 3]


def area2(p):
    return 0.5 * (p[:, 0] * np.roll(p[:, 1], -1) - np.roll(p[:, 0], -1) * p[:, 1]).sum()


def to_plate(p):
    return np.stack([(p[:, 0] - U0) * SVG_S, (LUG_V - p[:, 1]) * SVG_S], 1)


def span_at(poly, y):
    xs = []
    for a, b in zip(poly, np.roll(poly, -1, 0)):
        if (a[1] - y) * (b[1] - y) < 0:
            xs.append(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]))
    return (min(xs), max(xs)) if xs else None


def bar(p, q, w):
    p, q = np.array(p, float), np.array(q, float)
    d = (q - p) / np.linalg.norm(q - p)
    n = np.array([-d[1], d[0]]) * w / 2
    p, q = p - d * 22, q + d * 22
    return np.array([p + n, q + n, q - n, p - n])


def circle(c, r, n=40):
    a = np.linspace(0, 2 * math.pi, n, endpoint=False)
    return np.stack([c[0] + r * np.cos(a), c[1] + r * np.sin(a)], 1)


polys = svg_polys(SVG)
outer = [p for p in polys if area2(p) > 0]
letters = sorted([p for p in outer if area2(p) > 60000], key=lambda p: p[:, 0].min())
dots = [p for p in outer if area2(p) <= 60000]
links_svg = []
for a_, b_ in zip(letters[:-1], letters[1:]):
    sa, sb = span_at(a_, 650.0), span_at(b_, 650.0)
    if sa and sb and sb[0] > sa[1] - 5:
        links_svg.append(bar((sa[1], 650.0), (sb[0], 650.0), 46))
for dp in dots:
    best = None
    for lp in letters:
        for v in dp:
            for a_, b_ in zip(lp, np.roll(lp, -1, 0)):
                ab = b_ - a_
                t_ = np.clip((v - a_) @ ab / (ab @ ab), 0, 1)
                q_ = a_ + t_ * ab
                dd = np.linalg.norm(v - q_)
                if best is None or dd < best[0]:
                    best = (dd, v, q_)
    links_svg.append(bar(best[1], best[2], 40))
lugs_svg = []
for u in LUG_U:
    lugs_svg += [circle((u, LUG_V), LUG_R), circle((u, LUG_V), LUG_HOLE, 28)]


def extruded(name, polys_svg, depth, z_off, bevel, mats):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "2D"
    cu.fill_mode = "BOTH"
    cu.extrude = max(depth / 2 - bevel, 1e-5)
    cu.bevel_depth = bevel
    cu.bevel_resolution = 4
    cu.offset = -bevel
    for p in polys_svg:
        q = to_plate(p)
        sp_ = cu.splines.new("POLY")
        sp_.points.add(len(q) - 1)
        for pt, (x_, y_) in zip(sp_.points, q):
            pt.co = (x_, y_, 0, 1)
        sp_.use_cyclic_u = True
    tmp = bpy.data.objects.new(name + "_cu", cu)
    sc.collection.objects.link(tmp)
    bpy.context.view_layer.update()
    me_ = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(tmp)
    me_.name = name
    me_.shade_smooth()
    me_.set_sharp_from_angle(angle=math.radians(32))
    for m_ in mats:
        me_.materials.append(m_)
    if len(mats) > 1:
        for p_ in me_.polygons:
            p_.material_index = 0 if abs(p_.normal.z) > 0.999 else 1
    ob = bpy.data.objects.new(name, me_)
    sc.collection.objects.link(ob)
    ob.location = (0, 0, z_off)
    return ob


def brilliant(name, d):
    r = d / 2
    n = 16
    v = [(0, 0, -0.43 * d)]
    v += [(r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n), 0.0) for i in range(n)]
    v += [(0.78 * r * math.cos(2 * math.pi * (i + .5) / n), 0.78 * r * math.sin(2 * math.pi * (i + .5) / n), 0.1 * d) for i in range(n)]
    v += [(0.53 * r * math.cos(2 * math.pi * i / n * 2), 0.53 * r * math.sin(2 * math.pi * i / n * 2), 0.16 * d) for i in range(n // 2)]
    f = [(0, 1 + (i + 1) % n, 1 + i) for i in range(n)]
    f += [(1 + i, 1 + (i + 1) % n, 1 + n + i) for i in range(n)]
    f += [(1 + n + i, 1 + (i + 1) % n, 1 + n + (i + 1) % n) for i in range(n)]
    tb = 1 + 2 * n
    for j in range(n // 2):
        a, b = 2 * j, 2 * j + 1
        f += [(1 + n + a, 1 + n + b, tb + j), (1 + n + b, 1 + n + (b + 1) % n, tb + (j + 1) % (n // 2), tb + j)]
    f += [tuple(tb + j for j in range(n // 2))]
    me_ = bpy.data.meshes.new(name)
    me_.from_pydata(v, [], f)
    me_.validate()
    me_.materials.append(M_RUBY)
    ob = bpy.data.objects.new(name, me_)
    sc.collection.objects.link(ob)
    ob.hide_render = ob.hide_viewport = True
    return ob


GEM_D = float(ARGS.get("gem_d", 0.0034))
GEM = brilliant("gem_brilliant", GEM_D)


def inside(px, py, polys_):
    """Even-odd point-in-polygon over every outline (holes included), vectorised."""
    c = np.zeros(len(px), bool)
    for p in polys_:
        x0, y0 = p[:, 0], p[:, 1]
        x1, y1 = np.roll(x0, -1), np.roll(y0, -1)
        for a, b, cc, dd in zip(x0, y0, x1, y1):
            m = (b > py) != (dd > py)
            xi = a + (py - b) * (cc - a) / np.where(dd - b == 0, 1e-12, dd - b)
            c ^= m & (px < xi)
    return c


def edge_dist(px, py, polys_):
    d = np.full(len(px), 1e9)
    for p in polys_:
        a, b = p, np.roll(p, -1, 0)
        for (ax, ay), (bx, by) in zip(a, b):
            ex, ey = bx - ax, by - ay
            t = np.clip(((px - ax) * ex + (py - ay) * ey) / max(ex * ex + ey * ey, 1e-12), 0, 1)
            d = np.minimum(d, np.hypot(px - ax - t * ex, py - ay - t * ey))
    return d


def pave_points(polys_, d, pitch=1.04, inset=0.62):
    """Stones on a hexagonal lattice inside the letters, kept clear of the bevel: how pavé is set."""
    P = [to_plate(p) for p in polys_]
    allp = np.concatenate(P)
    x0, y0 = allp.min(0)
    x1, y1 = allp.max(0)
    s = d * pitch
    ys = np.arange(y0, y1, s * math.sqrt(3) / 2)
    pts = []
    for j, y in enumerate(ys):
        xs = np.arange(x0 + (s / 2 if j % 2 else 0), x1, s)
        pts.append(np.stack([xs, np.full_like(xs, y)], 1))
    pts = np.concatenate(pts)
    ok = inside(pts[:, 0], pts[:, 1], P)
    pts = pts[ok]
    ok = edge_dist(pts[:, 0], pts[:, 1], P) > d * inset + BEVEL
    return pts[ok]


def pave_object(name, pts, z, gem, seed=0):
    me_ = bpy.data.meshes.new(name)
    me_.from_pydata([(x, y, z) for x, y in pts], [], [])
    ob = bpy.data.objects.new(name, me_)
    sc.collection.objects.link(ob)
    ng = bpy.data.node_groups.new("pave_" + name, "GeometryNodeTree")
    ng.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    ng.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    N, L = ng.nodes, ng.links
    gi, go = N.new("NodeGroupInput"), N.new("NodeGroupOutput")
    oi = N.new("GeometryNodeObjectInfo")
    oi.inputs[0].default_value = gem
    oi.transform_space = "ORIGINAL"
    iop = N.new("GeometryNodeInstanceOnPoints")
    L.new(gi.outputs[0], iop.inputs["Points"])
    L.new(oi.outputs["Geometry"], iop.inputs["Instance"])
    rnd = N.new("FunctionNodeRandomValue")
    rnd.data_type = "FLOAT"
    rnd.inputs["Min"].default_value = 0.92
    rnd.inputs["Max"].default_value = 1.0
    rnd.inputs["Seed"].default_value = seed
    L.new(rnd.outputs["Value"], iop.inputs["Scale"])
    # stones never sit coplanar: the scatter of tilts makes neighbours flash at different moments
    rot = N.new("GeometryNodeRotateInstances")
    L.new(iop.outputs[0], rot.inputs["Instances"])
    rr = N.new("FunctionNodeRandomValue")
    rr.data_type = "FLOAT_VECTOR"
    tilt = math.radians(float(ARGS.get("gem_tilt", 16)))
    rr.inputs[0].default_value = (-tilt, -tilt, 0)
    rr.inputs[1].default_value = (tilt, tilt, math.pi)
    rr.inputs["Seed"].default_value = seed + 3
    L.new(rr.outputs[0], rot.inputs["Rotation"])
    rot.inputs["Local Space"].default_value = True
    L.new(rot.outputs[0], go.inputs[0])
    md = ob.modifiers.new("pave", "NODES")
    md.node_group = ng
    return ob


root = bpy.data.objects.new("plate_root", None)
sc.collection.objects.link(root)
plate = extruded("plate_letters", polys, THICK, 0.0, BEVEL, [M_BED, M_SILVER])
plate_links = extruded("plate_links", links_svg, THICK * 0.5, -THICK * 0.2, 0.0005, [M_SILVER])
plate_lugs = extruded("plate_lugs", lugs_svg, THICK * 0.45, 0.0, 0.0006, [M_SILVER])
PTS = pave_points(polys, GEM_D, float(ARGS.get("pitch", 1.0)))
print("stones", len(PTS))
pave = pave_object("pave", PTS, THICK / 2 - 0.0002, GEM, seed=1)
for ob in (plate, plate_links, plate_lugs, pave):
    ob.parent = root
LUGS = [Vector(((u - U0) * SVG_S, 0.0, 0.0)) for u in LUG_U]   # lug centres, plate local (y = 0 is LUG_V)

# plate local: x right, y up, z towards the camera. Centre of the letters for the pivot of the turns.
allp = np.concatenate([to_plate(p) for p in letters])
CX, CY = (allp[:, 0].min() + allp[:, 0].max()) / 2, (allp[:, 1].min() + allp[:, 1].max()) / 2
PLATE_H = allp[:, 1].max() - allp[:, 1].min()


def plate_matrix(f):
    """Hung from two strands the plate barely rolls; it twists (yaw) and rocks (pitch). Every term is
    periodic in the 192-frame loop: two sways per loop, a slower twist on top."""
    yaw = math.radians(float(ARGS.get("yaw", 9))) * math.sin(W_ * f - 1.1) + math.radians(2.5) * math.sin(2 * W_ * f + 0.4)
    pitch = math.radians(-6) + math.radians(2.5) * math.sin(2 * W_ * f + 0.9)
    roll = math.radians(1.2) * math.sin(2 * W_ * f + 0.2)
    # pivot at the lug line, so the lugs stay where the strands hold them
    return (Matrix.Rotation(yaw, 4, "Y") @ Matrix.Rotation(pitch, 4, "X") @ Matrix.Rotation(roll, 4, "Z"))


# ---------------------------------------------------------------- camera: orthographic, square on
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
sc.collection.objects.link(cam)
sc.camera = cam
cam.data.type = "ORTHO"
MARGIN = 1.12
cam.data.ortho_scale = PLATE_W * MARGIN
cam.location = (CX, CY, 1.0)
RES = int(ARGS.get("res", 1300))
ASPECT = 0.46
sc.render.resolution_x, sc.render.resolution_y = RES, int(RES * ASPECT)

# ---------------------------------------------------------------- look: pipeline + jewellery lights
q = ARGS.get("quality", "animation")
cfg = bp.PRESETS[q]
cfg.film_transparent = True
cfg.motion_blur = False             # the plate moves a few pixels a frame; blur would soften the stones
cfg.resolution = (sc.render.resolution_x, sc.render.resolution_y)
cfg.samples = int(ARGS.get("samples", 64))
cfg.transmission_bounces = 12
cfg.glossy_bounces = 6
cfg.max_bounces = 14
cfg.exposure = float(ARGS.get("exposure", 0.0))
cfg.view_transform = ARGS.get("view", "Khronos PBR Neutral")
print(bp.setup_render(sc, cfg))
bp.setup_hdri(sc, "studio_small_09", strength=float(ARGS.get("env", 0.6)), rotation_deg=float(ARGS.get("env_rot", 40)),
              background=(0, 0, 0), saturation=0.0)
rig = bp.RIGS["studio"]
rig.key.energy, rig.fill.energy, rig.rim.energy = (float(ARGS.get(k, d)) for k, d in (("key", 6), ("fill", 1.5), ("rim", 4)))
# the photo's light: a pinkish-white key (its chain highlights read 1 : 0.93 : 0.94) and red everywhere else
rig.key.color = (1.0, 0.93, 0.94)
rig.fill.color = (1.0, 0.45, 0.45)
rig.rim.color = (1.0, 0.7, 0.68)
rig.key.size = float(ARGS.get("key_size", 0.5))
rig.fill.size = float(ARGS.get("fill_size", 1.0))
lights = bp.three_point_rig(sc, target=(CX, CY, 0), rig=rig, scale=0.5)
# tiny hard sources: the pin-point flashes in the stones
for i, (x, y, z, e) in enumerate(((-0.25, 0.35, 0.9, 1.6), (0.3, 0.25, 0.8, 1.2), (0.05, -0.2, 0.7, 0.8))):
    lp = bpy.data.objects.new(f"spark{i}", bpy.data.lights.new(f"spark{i}", "POINT"))
    lp.data.energy = e * float(ARGS.get("spark", 2.5)) * 10
    lp.data.shadow_soft_size = 0.004
    lp.location = (CX + x, CY + y, z)
    lp.visible_diffuse = False      # glints only: lighting the red body would wash it towards pink
    lp.visible_transmission = False
    sc.collection.objects.link(lp)
# Color Balance: the plate's silver brought to the cast the photo's chain has (measured, see README)
trip = lambda k, d: tuple(float(x) for x in ARGS.get(k, d).split(","))
bp.setup_compositor(sc, bp.LensFX(glow_threshold=1.2, glow_strength=0.12, glow_size=0.4, distortion=0.0, dispersion=0.0,
                                  lift=trip("lift", "1,1.03,1.03"), gamma=trip("gamma", "1,0.8,0.86"), gain=trip("gain", "1,0.9,0.91")))

# ---------------------------------------------------------------- frames
fr = ARGS.get("frames")
frames = range(*[int(x) + k for k, x in enumerate(fr.split("-"))]) if fr else [int(ARGS.get("frame", 0))]
lugs_path = os.path.join(OUT, "lugs.json")
lugs = json.load(open(lugs_path)) if os.path.exists(lugs_path) else {}
for f in frames:
    root.matrix_world = plate_matrix(f)
    bpy.context.view_layer.update()
    lugs[str(f)] = [[(p := world_to_camera_view(sc, cam, root.matrix_world @ L_))[0], 1 - p[1]] for L_ in LUGS]
    path = os.path.join(OUT, f"p_{f:04d}.png")
    if not os.path.exists(path) or ARGS.get("force") == "1":
        sc.render.filepath = path
        t = time.time()
        bpy.ops.render.render(write_still=True)
        print("frame", f, f"{time.time() - t:.1f}s", flush=True)
json.dump(lugs, open(lugs_path, "w"))
meta = {"res": [sc.render.resolution_x, sc.render.resolution_y], "ortho": cam.data.ortho_scale, "plate_w": PLATE_W,
        "letters_bbox": [float(allp[:, 0].min()), float(allp[:, 1].min()), float(allp[:, 0].max()), float(allp[:, 1].max())],
        "cam_xy": [CX, CY]}
json.dump(meta, open(os.path.join(OUT, "meta.json"), "w"))
