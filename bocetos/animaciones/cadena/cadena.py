"""Barullo hero loop «Cadena» (propuesta 03, ruta B).

A woman in a red fur coat and red crop top holds a heavy iced Cuban chain in both fists; the «barullo»
nameplate in ruby pavé hangs from it. Blacks and Barullo reds. Built from the reference the club chose.

Run headless (Windows Blender 5.2):
  blender.exe -b --factory-startup --python cadena.py -- key=value ...
Keys:
  out=<prefix>  frames=a-b | frame=n  res=<pct of 2520x1080>  samples=<n>  save=<blend>  device=hip|cpu
The loop is frames 0-191 (8 s at 24 fps); the square deliverable is the centred 1080x1080 crop.
"""
import bpy, math, sys, os, re, time
import numpy as np
from mathutils import Vector, Matrix, Euler

HERE = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else globals().get("HERE")
ROOT = "C:/Users/Veintiuno/barullo-render/cadena/"
COLGANTE = "C:/Users/Veintiuno/barullo-render/colgante/"
ARGS = globals().get("ARGS") or dict(a.split("=", 1) for a in (sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []))

FPS = 24
T = 192
W = 2 * math.pi / T
LAG = 0.5 * FPS
S = float(ARGS.get("chain_s", 3.0))          # curb link scale against the pendant's chain (~29 mm links)

sc = bpy.context.scene
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.curves, bpy.data.lights, bpy.data.cameras,
             bpy.data.node_groups, bpy.data.particles):
    for d_ in list(coll):
        if d_.users == 0:
            coll.remove(d_)
for a_ in list(bpy.data.actions):
    bpy.data.actions.remove(a_)

# body (posed) and the shared material helpers / skin shader from the pendant loop
exec(open(os.path.join(HERE, "body.py"), encoding="utf-8").read(), globals())
_src = open(os.path.join(HERE, "colgante_mats.py"), encoding="utf-8").read() if os.path.exists(os.path.join(HERE, "colgante_mats.py")) else None
if _src is None:
    _c = open(COLGANTE + "colgante.py", encoding="utf-8").read()
    _src = _c[_c.index("# ---------------------------------------------------------------- materials"):_c.index("def fabric_material")]
_ROOT_SAVE = ROOT
ROOT = COLGANTE                               # SKIN_TEX is built from ROOT inside the pasted code
exec(_src, globals())
ROOT = _ROOT_SAVE

t0 = time.time()
body, JOINTS = build_body()
print("body", len(body.data.vertices), f"{time.time() - t0:.1f}s")

# rig: the whole figure sways a little about the pelvis (everything she wears is parented to it)
PIV = Vector((0, -0.04, 0.95))
rig = bpy.data.objects.new("rig", None)
sc.collection.objects.link(rig)
rig.location = PIV
body.parent = rig
body.matrix_parent_inverse = Matrix.Translation(-PIV)


STATIC = ARGS.get("static", "1") == "1"


def rig_mat(f):
    if STATIC:
        return Matrix.Translation(PIV)
    yaw = math.radians(float(ARGS.get("sway_yaw", 1.5))) * math.sin(W * f)
    roll = math.radians(float(ARGS.get("sway_roll", 0.7))) * math.sin(W * f + 0.5)
    bob = 0.0025 * math.sin(2 * W * f + 1.2)                     # breathing, twice per loop
    return Matrix.Translation(PIV + Vector((0.003 * math.sin(W * f), 0, bob))) @ Matrix.Rotation(yaw, 4, "Z") @ Matrix.Rotation(roll, 4, "Y")


def bake(ob, path, arr, start=-1):
    ob.animation_data_create()
    if ob.animation_data.action is None:
        ob.animation_data.action = bpy.data.actions.new(ob.name + "_act")
    act = ob.animation_data.action
    fr = np.arange(len(arr)) + start
    for i in range(arr.shape[1]):
        try:
            fc = act.fcurve_ensure_for_datablock(ob, path, index=i)
        except AttributeError:
            fc = act.fcurves.new(path, index=i)
        fc.keyframe_points.add(len(arr))
        fc.keyframe_points.foreach_set("co", np.stack([fr, arr[:, i]], 1).astype(np.float32).ravel())
        for kp in fc.keyframe_points:
            kp.interpolation = "LINEAR"
        fc.update()


FR = list(range(-1, T + 1))     # one key past each end so motion blur at the seam samples real motion


def bake_mats(ob, fn):
    ob.rotation_mode = "QUATERNION"
    mats = [fn(f) for f in FR]
    q = []
    for m in mats:
        qq = m.to_quaternion()
        if q and Vector(q[-1]).dot(Vector(qq)) < 0:
            qq.negate()
        q.append(qq[:])
    bake(ob, "location", np.array([m.to_translation()[:] for m in mats]))
    bake(ob, "rotation_quaternion", np.array(q))
    sc_ = mats[0].to_scale()


bake_mats(rig, rig_mat)
rig.rotation_mode = "QUATERNION"

# ---------------------------------------------------------------- body-local helpers
me = body.data
CO = np.empty(len(me.vertices) * 3)
me.vertices.foreach_get("co", CO)
CO = CO.reshape(-1, 3)
NRM = np.empty(len(me.vertices) * 3)
me.vertices.foreach_get("normal", NRM)
NRM = NRM.reshape(-1, 3)
ARMW = np.zeros(len(CO))
HANDW = np.zeros(len(CO))
for k_ in ("L", "R"):
    wu, wf, wh, _ = JOINTS[k_]
    ARMW = np.maximum(ARMW, wu + wf)
    HANDW = np.maximum(HANDW, wh)
# JOINTS weights were computed on mirrored coordinates; they are per-vertex already, but each side only
# holds its own half: zero the other half
L_ = CO[:, 0] > 0


def hand_point(local_pts, side):
    """Rest-pose left-hand local points (a, w, n) -> posed body-local world points (mirrored for 'R')."""
    p = W0 + np.outer(local_pts[:, 0], HA) + np.outer(local_pts[:, 1], HW) + np.outer(local_pts[:, 2], HN)
    p = curl_fist(p, np.ones(len(p)))
    Rh = np.array(frame_rot(HA, HW, HA1, HW1))
    q = W1 + (p - W0) @ Rh.T
    if side == "R":
        q = q * np.array([-1.0, 1, 1])
    return q


def hole(side):
    """Centre and axis (thumb side) of the fist's hole, body-local."""
    c = hand_point(np.array([[0.106, 0.0, -0.026]]), side)[0]
    ax = hand_point(np.array([[0.106, 0.03, -0.026]]), side)[0] - c
    return Vector(c), Vector(ax).normalized()


HOLE = {s_: hole(s_) for s_ in ("L", "R")}
print("holes", {k: (tuple(round(x, 3) for x in v[0]), tuple(round(x, 2) for x in v[1])) for k, v in HOLE.items()})

# ---------------------------------------------------------------- materials
SKIN = skin_material()
me.materials.append(SKIN)


def nail_mask_material(base):
    """Skin with red lacquered nails painted where the attribute 'nail' is 1."""
    return base


def satin(name, col, rough=0.22, coat=0.6, sheen=0.4):
    mat = bpy.data.materials.new(name)
    nt, p = principled(mat)
    oc = obj_coords(nt)
    inp(p, "Base Color").default_value = col
    nt.links.new(math_node(nt, "ADD", math_node(nt, "MULTIPLY", noise(nt, oc, 60, 3), 0.08), rough), inp(p, "Roughness"))
    inp(p, "Coat Weight").default_value = coat
    inp(p, "Coat Roughness").default_value = 0.06
    inp(p, "Sheen Weight").default_value = sheen
    inp(p, "Sheen Tint").default_value = (1, 0.5, 0.5, 1)
    wr = noise(nt, oc, 14, 4, 0.55)
    nt.links.new(bump(nt, wr, 0.12, 0.004), inp(p, "Normal"))
    return mat


def metal(name, base, rough, tint=(1, 1, 1), iced=0.0, iced_scale=900.0):
    mat = bpy.data.materials.new(name)
    nt, p = principled(mat)
    inp(p, "Metallic").default_value = 1.0
    inp(p, "Base Color").default_value = (base * tint[0], base * tint[1], base * tint[2], 1)
    oc = obj_coords(nt)
    nt.links.new(math_node(nt, "ADD", math_node(nt, "MULTIPLY", noise(nt, oc, 400, 3, 0.6), 0.04), rough), inp(p, "Roughness"))
    if iced > 0:
        # iced-out finish: tiny randomly tilted facets, each flashing on its own as the link turns
        oi = nt.nodes.new("ShaderNodeObjectInfo")
        off = nt.nodes.new("ShaderNodeVectorMath")
        off.operation = "MULTIPLY_ADD"
        nt.links.new(oc, off.inputs[0])
        off.inputs[1].default_value = (1, 1, 1)
        rnd = nt.nodes.new("ShaderNodeCombineXYZ")
        for k in range(3):
            nt.links.new(math_node(nt, "MULTIPLY", oi.outputs["Random"], 17.3 + 9 * k), rnd.inputs[k])
        nt.links.new(rnd.outputs[0], off.inputs[2])
        vor = nt.nodes.new("ShaderNodeTexVoronoi")
        vor.inputs["Scale"].default_value = iced_scale
        nt.links.new(off.outputs[0], vor.inputs["Vector"])
        cen = nt.nodes.new("ShaderNodeVectorMath")
        cen.operation = "MULTIPLY_ADD"
        nt.links.new(vor.outputs["Color"], cen.inputs[0])
        cen.inputs[1].default_value = (2 * iced, 2 * iced, 2 * iced)
        cen.inputs[2].default_value = (-iced, -iced, -iced)
        geo = nt.nodes.new("ShaderNodeNewGeometry")
        add = nt.nodes.new("ShaderNodeVectorMath")
        add.operation = "ADD"
        nt.links.new(geo.outputs["Normal"], add.inputs[0])
        nt.links.new(cen.outputs[0], add.inputs[1])
        nrm = nt.nodes.new("ShaderNodeVectorMath")
        nrm.operation = "NORMALIZE"
        nt.links.new(add.outputs[0], nrm.inputs[0])
        nt.links.new(nrm.outputs[0], inp(p, "Normal"))
    return mat


def gem_mat(name, col, ior=1.77):
    mat = bpy.data.materials.new(name)
    nt, p = principled(mat)
    inp(p, "Base Color").default_value = col
    inp(p, "Transmission Weight").default_value = 1.0
    inp(p, "IOR").default_value = ior
    inp(p, "Roughness").default_value = 0.0
    return mat


RED_TOP = satin("top_red", (0.42, 0.003, 0.012, 1), 0.3, 0.22)
RED_PANTS = satin("pants_red", (0.36, 0.003, 0.01, 1), 0.2, 0.5)
M_CHAIN = metal("chain_iced", float(ARGS.get("chain_base", 0.85)), 0.06, (1.0, 0.985, 0.985),
                iced=float(ARGS.get("iced", 0.28)), iced_scale=float(ARGS.get("iced_scale", 600)))
M_SILVER = metal("silver", 0.92, 0.05)
M_BODY = metal("plate_body", 0.9, 0.05, (1.0, 0.07, 0.09))
M_RUBY = gem_mat("ruby", (1.0, 0.02, 0.06, 1))
M_NAIL = satin("nail", (0.55, 0.004, 0.02, 1), 0.08, 1.0, 0.0)

# ---------------------------------------------------------------- garments cut from the posed body
def sub_mesh(name, face_ok, offset, mat, solid=0.0):
    pol = np.empty(len(me.polygons) * 4, np.int64)
    loop_tot = np.empty(len(me.polygons), np.int64)
    me.polygons.foreach_get("loop_total", loop_tot)
    if (loop_tot != 4).any():
        raise RuntimeError("expected quads")
    me.polygons.foreach_get("vertices", pol)
    pol = pol.reshape(-1, 4)
    keep = face_ok(pol)
    used = np.unique(pol[keep])
    remap = -np.ones(len(CO), np.int64)
    remap[used] = np.arange(len(used))
    v = CO[used] + NRM[used] * offset
    nm = bpy.data.meshes.new(name)
    nm.from_pydata(v.tolist(), [], remap[pol[keep]].tolist())
    nm.shade_smooth()
    nm.materials.append(mat)
    ob = bpy.data.objects.new(name, nm)
    sc.collection.objects.link(ob)
    ob.parent = rig
    ob.matrix_parent_inverse = Matrix.Translation(-PIV)
    if solid:
        md = ob.modifiers.new("solid", "SOLIDIFY")
        md.thickness = solid
        md.offset = 1.0
    return ob


TORSO = (ARMW < 0.02) & (HANDW < 0.02)
z = CO[:, 2]
# crop top: covers the bust, wide band under it, square-ish neckline
TOP_LO = float(ARGS.get("top_lo", 1.105))


def top_hi(x):
    return 1.3 + 0.008 * smooth((np.abs(x) - 0.08) / 0.06)       # bandeau: straight across


TOP_V = TORSO & (z > TOP_LO - 0.006) & (z < top_hi(CO[:, 0]) + 0.006) & (np.abs(CO[:, 0]) < 0.21)
top = sub_mesh("crop_top", lambda P: TOP_V[P].all(1), 0.0035, RED_TOP, 0.0025)
# snap the cut edges onto the lines (the face cut leaves a staircase)
tm = top.data
tco = np.array([v.co[:] for v in tm.vertices])
edge_count = np.zeros(len(tco), int)
from collections import Counter
cnt = Counter(tuple(sorted(e.vertices)) for p_ in tm.polygons for e in [type("E", (), {"vertices": (p_.vertices[i], p_.vertices[(i + 1) % len(p_.vertices)])}) for i in range(len(p_.vertices))])
bd = np.zeros(len(tco), bool)
for (i_, j_), c_ in cnt.items():
    if c_ == 1:
        bd[i_] = bd[j_] = True
hi_ = top_hi(tco[:, 0])
up = bd & (tco[:, 2] > (hi_ + TOP_LO) / 2)
lo = bd & ~up & (np.abs(tco[:, 0]) < 0.17)
tco[up, 2] = hi_[up] + 0.002
tco[lo, 2] = TOP_LO
tm.vertices.foreach_set("co", tco.ravel())
tm.update()
PANTS_V = TORSO & (z < float(ARGS.get("pants_hi", 0.975))) & (z > 0.6)
pants = sub_mesh("pants", lambda P: PANTS_V[P].all(1), 0.004, RED_PANTS, 0.003)

# fur coat: worn low on the arms, open in front: sleeves from the shoulder to a cuff over the wrist, plus the back
back = (CO[:, 1] > 0.02) & (z > 0.95) & (z < 1.42)
shoulder = (z > 1.27) & (np.abs(CO[:, 0]) > 0.11) & (CO[:, 1] > -0.07)
COAT_V = ((ARMW > 0.15) | back | shoulder) & (HANDW < 0.45) & (z > 0.9)
coat = sub_mesh("coat", lambda P: COAT_V[P].all(1), float(ARGS.get("coat_off", 0.03)), None)
coat.data.materials.clear()
M_COAT_SKIN = satin("coat_base", (0.18, 0.004, 0.01, 1), 0.6, 0.0, 0.8)
coat.data.materials.append(M_COAT_SKIN)
sm_ = coat.modifiers.new("smooth", "SMOOTH")
sm_.factor, sm_.iterations = 0.8, 12


def fur_material():
    mat = bpy.data.materials.new("fur")
    mat.use_nodes = True
    nt = mat.node_tree
    for n in list(nt.nodes):
        if n.type != "OUTPUT_MATERIAL":
            nt.nodes.remove(n)
    out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
    hb = nt.nodes.new("ShaderNodeBsdfHairPrincipled")
    try:
        hb.parametrization = "COLOR"
    except TypeError:
        pass
    hi = nt.nodes.new("ShaderNodeHairInfo")
    # tips lighter and pinker, roots deep red: reads as dense faux fur
    col = ramp(nt, hi.outputs["Intercept"], [(0.0, (0.03, 0.0005, 0.002, 1)), (0.6, (0.3, 0.003, 0.01, 1)), (1.0, (0.5, 0.012, 0.025, 1))])
    var = nt.nodes.new("ShaderNodeMix")
    var.data_type = "RGBA"
    var.blend_type = "MULTIPLY"
    nt.links.new(hi.outputs["Random"], var.inputs["Factor"])
    nt.links.new(col, var.inputs["A"])
    var.inputs["B"].default_value = (0.75, 0.7, 0.7, 1)
    nt.links.new(var.outputs["Result"], hb.inputs["Color"])
    for k, v in (("Roughness", 0.32), ("Radial Roughness", 0.45), ("Coat", 0.15), ("IOR", 1.55), ("Random Roughness", 0.3)):
        if k in hb.inputs:
            hb.inputs[k].default_value = v
    nt.links.new(hb.outputs[0], out.inputs["Surface"])
    return mat


M_FUR = fur_material()
coat.data.materials.append(M_FUR)
ps_mod = coat.modifiers.new("fur", "PARTICLE_SYSTEM")
if ARGS.get("nofur") == "1":
    ps_mod.show_render = False
pset = ps_mod.particle_system.settings
pset.type = "HAIR"
pset.count = int(ARGS.get("fur_n", 7000))
FUR = dict(hair_step=5, display_step=3, render_step=4,
           child_type="INTERPOLATED", rendered_child_count=int(ARGS.get("fur_child", 30)), child_percent=6,
           clump_factor=0.3, clump_shape=-0.25, roughness_1=0.02, roughness_1_size=0.8, roughness_endpoint=0.02,
           roughness_2=0.035, roughness_2_size=0.4, roughness_2_threshold=0.6, child_length=1.0, child_length_threshold=0.25, kink="CURL",
           kink_amplitude=0.01, kink_frequency=1.2, normal_factor=1.0, tangent_factor=0.0, material_slot="fur",
           root_radius=1.0, tip_radius=0.0, radius_scale=float(ARGS.get("fur_r", 0.0016)), use_parent_particles=False,
           hair_length=float(ARGS.get("fur_len", 0.085)))        # last: setting the emission factors rescales it
for k_, v_ in FUR.items():
    try:
        setattr(pset, k_, v_)
    except (AttributeError, TypeError) as e:
        print("fur setting skipped", k_, e)
try:
    pset.object_align_factor[2] = float(ARGS.get("fur_drop", -0.03))   # the long pile droops a little
except AttributeError:
    pass
print("coat", len(coat.data.vertices))

# ---------------------------------------------------------------- jewellery on the hands
def mesh_from_local(name, pts_local, faces, side, mat):
    p = hand_point(pts_local, side)
    nm = bpy.data.meshes.new(name)
    nm.from_pydata(p.tolist(), [], faces)
    nm.shade_smooth()
    nm.materials.append(mat)
    ob = bpy.data.objects.new(name, nm)
    sc.collection.objects.link(ob)
    ob.parent = rig
    ob.matrix_parent_inverse = Matrix.Translation(-PIV)
    return ob


def band_ring(name, side, finger, frac, r, width, thick, mat):
    """A ring round finger k (0 pinky .. 3 index) at fraction frac of its proximal phalanx, built in the
    rest hand and carried through the same fist curl and pose as the finger."""
    wc, tip = FINGERS[finger]
    L = (0.072, 0.092, 0.098, 0.09)[finger]
    a0 = tip - L + frac * 0.46 * L
    U, V = 40, 8
    pts, faces = [], []
    for i in range(U):
        t = 2 * math.pi * i / U
        for j in range(V):
            ph = 2 * math.pi * j / V
            rr = r + thick * (0.5 + 0.5 * math.cos(ph))
            da = 0.5 * width * math.sin(ph)
            pts.append((a0 + da, wc + rr * math.cos(t), -0.004 + rr * math.sin(t)))
    for i in range(U):
        for j in range(V):
            faces.append((i * V + j, ((i + 1) % U) * V + j, ((i + 1) % U) * V + (j + 1) % V, i * V + (j + 1) % V))
    return mesh_from_local(name, np.array(pts), faces, side, mat)


def box_on_finger(name, side, finger, frac, size, h, mat):
    wc, tip = FINGERS[finger]
    L = (0.072, 0.092, 0.098, 0.09)[finger]
    a0 = tip - L + frac * 0.46 * L
    s2 = size / 2
    n0 = 0.008
    pts = [(a0 + dx * s2, wc + dy * s2, n0 + dz * h) for dz in (0, 1) for dy in (-1, 1) for dx in (-1, 1)]
    faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    ob = mesh_from_local(name, np.array(pts, float), faces, side, mat)
    bv = ob.modifiers.new("bevel", "BEVEL")
    bv.width = size * 0.12
    bv.segments = 3
    return ob


rings = [
    band_ring("ring_L_index", "L", 3, 0.55, 0.0098, 0.007, 0.0022, M_SILVER),
    box_on_finger("ring_L_ruby", "L", 3, 0.55, 0.019, 0.009, M_RUBY),
    band_ring("ring_R_index", "R", 3, 0.5, 0.0098, 0.012, 0.0026, M_SILVER),
    band_ring("ring_R_middle", "R", 2, 0.5, 0.0102, 0.012, 0.0026, M_SILVER),
    box_on_finger("ring_R_signet", "R", 2, 0.5, 0.02, 0.006, M_SILVER),
    band_ring("ring_R_ring", "R", 1, 0.6, 0.0095, 0.006, 0.002, M_SILVER),
]


def nails(side):
    obs = []
    for k, (wc, tip) in enumerate(FINGERS):
        U, V = 6, 10
        pts, faces = [], []
        for j in range(V):
            a_ = tip - 0.011 + 0.026 * j / (V - 1)            # long almond nails past the fingertip
            taper = 1.0 - max(0.0, (a_ - tip) / 0.015) ** 1.3
            half = 0.0045 * max(taper, 0.08)
            for i in range(U):
                u = -1 + 2 * i / (U - 1)
                pts.append((a_, wc + u * half, 0.0085 - 0.003 * u * u - 0.004 * max(0.0, a_ - tip) / 0.015))
        for j in range(V - 1):
            for i in range(U - 1):
                faces.append((j * U + i, j * U + i + 1, (j + 1) * U + i + 1, (j + 1) * U + i))
        ob = mesh_from_local(f"nail_{side}{k}", np.array(pts), faces, side, M_NAIL)
        sol = ob.modifiers.new("solid", "SOLIDIFY")
        sol.thickness = 0.0012
        obs.append(ob)
    return obs


for s_ in ("L", "R"):
    nails(s_)

# ---------------------------------------------------------------- nameplate (kufi wordmark) with ruby pavé
PLATE_W = float(ARGS.get("plate_w", 0.32))
SVG_S = PLATE_W / 2906
LUG_V = 360.0
LUG_U = (-38.0, 2872.0)
U0 = sum(LUG_U) / 2
THICK = 0.008
BEVEL = 0.0016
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


polys = svg_polys(ROOT + "wordmark-kufi.svg")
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


def extruded(name, polys_svg, depth, z_off, bevel, mats, xy=to_plate):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "2D"
    cu.fill_mode = "BOTH"
    cu.extrude = max(depth / 2 - bevel, 1e-5)
    cu.bevel_depth = bevel
    cu.bevel_resolution = 4
    cu.offset = -bevel
    for p in polys_svg:
        q = xy(p)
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
    ob.hide_render = True
    ob.hide_viewport = True
    return ob


GEM_D = float(ARGS.get("gem_d", 0.0022))
GEM = brilliant("gem_brilliant", GEM_D)


def pave_modifier(ob, gem, spacing=1.04, seed=0):
    ng = bpy.data.node_groups.new("pave_" + ob.name, "GeometryNodeTree")
    ng.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    ng.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    N, L = ng.nodes, ng.links
    gi, go = N.new("NodeGroupInput"), N.new("NodeGroupOutput")
    nrm = N.new("GeometryNodeInputNormal")
    sep = N.new("ShaderNodeSeparateXYZ")
    L.new(nrm.outputs[0], sep.inputs[0])
    cmp_ = N.new("FunctionNodeCompare")
    cmp_.data_type = "FLOAT"
    cmp_.operation = "GREATER_THAN"
    L.new(sep.outputs["Z"], cmp_.inputs[0])
    cmp_.inputs[1].default_value = 0.999
    dist = N.new("GeometryNodeDistributePointsOnFaces")
    dist.distribute_method = "POISSON"
    L.new(gi.outputs[0], dist.inputs["Mesh"])
    L.new(cmp_.outputs[0], dist.inputs["Selection"])
    dist.inputs["Distance Min"].default_value = GEM_D * spacing
    dist.inputs["Density Max"].default_value = 4.0 / (GEM_D * GEM_D)
    dist.inputs["Seed"].default_value = seed
    oi = N.new("GeometryNodeObjectInfo")
    oi.inputs[0].default_value = gem
    oi.transform_space = "ORIGINAL"
    iop = N.new("GeometryNodeInstanceOnPoints")
    L.new(dist.outputs["Points"], iop.inputs["Points"])
    L.new(oi.outputs["Geometry"], iop.inputs["Instance"])
    L.new(dist.outputs["Rotation"], iop.inputs["Rotation"])
    rnd = N.new("FunctionNodeRandomValue")
    rnd.data_type = "FLOAT"
    rnd.inputs["Min"].default_value = 0.82
    rnd.inputs["Max"].default_value = 1.0
    L.new(rnd.outputs["Value"], iop.inputs["Scale"])
    # stones never sit coplanar: the scatter of tilts makes neighbours flash at different moments
    rot = N.new("GeometryNodeRotateInstances")
    L.new(iop.outputs[0], rot.inputs["Instances"])
    rr = N.new("FunctionNodeRandomValue")
    rr.data_type = "FLOAT_VECTOR"
    tilt = math.radians(float(ARGS.get("gem_tilt", 8)))
    rr.inputs[0].default_value = (-tilt, -tilt, 0)
    rr.inputs[1].default_value = (tilt, tilt, math.pi)
    rr.inputs["Seed"].default_value = seed + 3
    L.new(rr.outputs[0], rot.inputs["Rotation"])
    rot.inputs["Local Space"].default_value = True
    join = N.new("GeometryNodeJoinGeometry")
    L.new(rot.outputs[0], join.inputs[0])
    L.new(gi.outputs[0], join.inputs[0])
    L.new(join.outputs[0], go.inputs[0])
    md = ob.modifiers.new("pave", "NODES")
    md.node_group = ng
    return md


plate_root = bpy.data.objects.new("plate_root", None)
sc.collection.objects.link(plate_root)
plate = extruded("plate_letters", polys, THICK, 0.0, BEVEL, [M_BODY, M_SILVER])
plate_links = extruded("plate_links", links_svg, THICK * 0.5, -THICK * 0.2, 0.0005, [M_SILVER])
plate_lugs = extruded("plate_lugs", lugs_svg, THICK * 0.45, 0.0, 0.0006, [M_SILVER])
pave_modifier(plate, GEM, seed=1)
for ob in (plate, plate_links, plate_lugs):
    ob.parent = plate_root


def torus(name, major, minor, seg=40, mseg=12, mat=None):
    verts = []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        for k in range(mseg):
            b = 2 * math.pi * k / mseg
            rr2 = major + minor * math.cos(b)
            verts.append((rr2 * math.cos(a), rr2 * math.sin(a), minor * math.sin(b)))
    faces = [(i * mseg + k, ((i + 1) % seg) * mseg + k, ((i + 1) % seg) * mseg + (k + 1) % mseg, i * mseg + (k + 1) % mseg)
             for i in range(seg) for k in range(mseg)]
    me_ = bpy.data.meshes.new(name)
    me_.from_pydata(verts, [], faces)
    me_.shade_smooth()
    if mat:
        me_.materials.append(mat)
    ob = bpy.data.objects.new(name, me_)
    sc.collection.objects.link(ob)
    return ob


RING_MAJ, RING_MIN = 0.0068, 0.0017
ring_top = {}
for side, u in ((-1, LUG_U[0]), (1, LUG_U[1])):
    lx = (u - U0) * SVG_S
    jr = torus(f"jump_ring_{side}", RING_MAJ, RING_MIN, mat=M_SILVER)
    jr.rotation_euler = (0, math.pi / 2, 0)
    jr.location = (lx, RING_MAJ - LUG_HOLE * SVG_S * 0.5, 0)
    jr.parent = plate_root
    ring_top[side] = Vector((lx, 2 * RING_MAJ - LUG_HOLE * SVG_S * 0.5, 0))

FRAME = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0))).to_4x4()    # plate local (x, y up, z normal) -> world, normal = -Y


def fist_world(f, side):
    c, ax = HOLE[side]
    R = rig_mat(f)
    return R @ (c - PIV), (R.to_3x3() @ ax).normalized()


LH = float(ARGS.get("lh", 0.16))       # fists -> lug line


def plate_mat(f):
    """The plate hangs below the fists and trails them: it sits where the fists' midpoint was LAG frames
    ago, turns a little left and right (that is what makes the pavé flash) and rocks fore and aft."""
    cl, _ = fist_world(f - LAG, "L")
    cr, _ = fist_world(f - LAG, "R")
    mid = (cl + cr) / 2
    swing = math.radians(float(ARGS.get("plate_swing", 1.6))) * math.sin(W * (f - LAG) + 0.5)
    yaw = math.radians(float(ARGS.get("yaw", 7))) * math.sin(W * f - 1.1) + math.radians(1.2) * math.sin(2 * W * f + 0.4)
    pitch = math.radians(2.0) * math.sin(2 * W * f + 0.9) - math.radians(4)
    return (Matrix.Translation(mid) @ Matrix.Rotation(yaw, 4, "Z") @ Matrix.Rotation(swing, 4, "Y") @
            Matrix.Rotation(pitch, 4, "X") @ Matrix.Translation((0, 0.012, -LH)) @ FRAME)


bake_mats(plate_root, plate_mat)

# ---------------------------------------------------------------- cuban curb chain (from colgante.py, x S, iced)
FAT = float(ARGS.get("chain_fat", 1.4))     # thicker wire than the pendant chain: a heavy iced cuban
LINK_L, LINK_W, LINK_R, LINK_H = 0.0098 * S, 0.0071 * S, 0.00118 * S * FAT, 0.001 * S * FAT
PITCH = 0.0062 * S
RZ = 0.8 * LINK_R


def curb_link(name, twist):
    a, b = LINK_L / 2 - LINK_R, LINK_W / 2 - LINK_R
    S_, M = 72, 16
    zc = 0.62 * (LINK_H + RZ)
    verts = []
    for i in range(S_):
        t = 2 * math.pi * i / S_
        c = Vector((a * math.cos(t), b * math.sin(t), twist * LINK_H * math.sin(2 * t)))
        nn = Vector((b * math.cos(t), a * math.sin(t), 0)).normalized()
        for k in range(M):
            ph = 2 * math.pi * k / M
            v = c + nn * LINK_R * math.cos(ph) + Vector((0, 0, RZ * math.sin(ph)))
            v.z = max(-zc, min(zc, v.z))
            verts.append(v[:])
    faces = [(i * M + k, ((i + 1) % S_) * M + k, ((i + 1) % S_) * M + (k + 1) % M, i * M + (k + 1) % M)
             for i in range(S_) for k in range(M)]
    me_ = bpy.data.meshes.new(name)
    me_.from_pydata(verts, [], faces)
    me_.shade_smooth()
    me_.set_sharp_from_angle(angle=math.radians(38))
    me_.materials.append(M_CHAIN)
    return me_


LINK_ME = (curb_link("curb_a", 1), curb_link("curb_b", -1))


def catenary(span, h, L, n=120):
    target = math.sqrt(max(L * L - h * h, 1e-9))
    lo, hi = 1e-4, 50.0
    for _ in range(80):
        a = math.sqrt(lo * hi)
        if 2 * a * math.sinh(span / (2 * a)) > target:
            lo = a
        else:
            hi = a
    a = math.sqrt(lo * hi)
    x0 = span / 2 - a * math.atanh(max(min(h / L, 0.999), -0.999))
    xs = np.linspace(0, span, n)
    ys = a * np.cosh((xs - x0) / a)
    return np.stack([xs, ys - ys[0]], 1)


def hang(a, b, L, n=120):
    """Points of a chain of length L hanging between a and b (world), in their vertical plane."""
    hor = Vector((b.x - a.x, b.y - a.y, 0))
    span = max(hor.length, 1e-5)
    ex = hor / span
    c2 = catenary(span, b.z - a.z, L, n)
    return [a + ex * x + Vector((0, 0, y)) for x, y in c2]


LOOP_L = float(ARGS.get("loop_l", 0.36))


def loop_path(f):
    """Slack loop from fist to fist: out of each thumb side, then hanging between them, swinging fore
    and aft about the line through the fists."""
    cl, al = fist_world(f, "L")
    cr, ar = fist_world(f, "R")
    a = cl + al * 0.028
    b = cr + ar * 0.028
    P = hang(a, b, LOOP_L)
    axis = (b - a).normalized()
    phi = math.radians(float(ARGS.get("loop_swing", 6))) * math.sin(W * (f - 0.7 * LAG) - 0.5) + math.radians(8)
    rot = Matrix.Rotation(phi, 3, axis)
    P = [a + rot @ (p - a) for p in P]
    return np.array([p[:] for p in [cl - al * 0.03, cl] + P + [cr, cr - ar * 0.03]])


def strand_path(f, side):
    """From the fist's pinky side down to the plate's jump ring: nearly straight (it carries the plate),
    with a slight bow and a small wave travelling down."""
    s_key = "L" if side > 0 else "R"
    c, ax = fist_world(f, s_key)
    top = c - ax * 0.026
    ring = plate_mat(f) @ ring_top[side]
    t = np.linspace(0, 1, 70)[:, None]
    P = np.array(top)[None] * (1 - t) + np.array(ring)[None] * t
    bow = 4 * t * (1 - t)
    P[:, 0:1] += side * 0.006 * bow
    P[:, 1:2] -= 0.004 * bow
    wave = 0.0022 * np.sin(2 * W * f - 9.0 * t[:, 0]) * np.sin(math.pi * t[:, 0])
    P[:, 0] += wave
    head = np.array([c + ax * 0.03, c])
    return np.concatenate([head, P])


def place_links(P, n, f_idx, LOC, ROT, face=Vector((0, -1, 0))):
    seg = np.linalg.norm(np.diff(P, axis=0), axis=1)
    s_ = np.concatenate([[0], np.cumsum(seg)])
    for i in range(n):
        s = (i + 0.5) * PITCH
        j = min(max(np.searchsorted(s_, s), 1), len(P) - 1)
        u = (s - s_[j - 1]) / max(s_[j] - s_[j - 1], 1e-9)
        pos = Vector(P[j - 1] + (P[j] - P[j - 1]) * u)
        tg = Vector(P[min(j + 1, len(P) - 1)] - P[max(j - 2, 0)]).normalized()
        zt = (face - tg * face.dot(tg)).normalized()
        m3 = Matrix((tg, zt.cross(tg), zt)).transposed()
        q = m3.to_quaternion()
        if f_idx and Vector(ROT[i, f_idx - 1]).dot(Vector(q)) < 0:
            q.negate()
        LOC[i, f_idx] = pos[:]
        ROT[i, f_idx] = q[:]


chain_obs = []


def build_chain(name, path_fn):
    P0 = path_fn(0)
    n = int(np.linalg.norm(np.diff(P0, axis=0), axis=1).sum() / PITCH) - 1
    LOC = np.zeros((n, len(FR), 3))
    ROT = np.zeros((n, len(FR), 4))
    for fi, f in enumerate(FR):
        place_links(path_fn(f), n, fi, LOC, ROT)
    for i in range(n):
        ob = bpy.data.objects.new(f"{name}_{i:03d}", LINK_ME[i % 2])
        sc.collection.objects.link(ob)
        ob.rotation_mode = "QUATERNION"
        bake(ob, "location", LOC[i])
        bake(ob, "rotation_quaternion", ROT[i])
        chain_obs.append(ob)
    return n


t0 = time.time()
print("chain links", build_chain("loop", loop_path), build_chain("strand_l", lambda f: strand_path(f, -1)),
      build_chain("strand_r", lambda f: strand_path(f, 1)), f"{time.time() - t0:.1f}s")

# ---------------------------------------------------------------- red smoke and background
def haze(name, loc, size, strength, z_fade=True, scale=1.4):
    m_ = bpy.data.meshes.new(name)
    m_.from_pydata([(-size[0], 0, -size[1]), (size[0], 0, -size[1]), (size[0], 0, size[1]), (-size[0], 0, size[1])], [], [(0, 1, 2, 3)])
    ob = bpy.data.objects.new(name, m_)
    sc.collection.objects.link(ob)
    ob.location = loc
    mat = bpy.data.materials.new(name)
    nt, p = principled(mat)
    nt.nodes.remove(p)
    outn = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (0.9, 0.03, 0.03, 1)
    tr = nt.nodes.new("ShaderNodeBsdfTransparent")
    mix = nt.nodes.new("ShaderNodeMixShader")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    off = nt.nodes.new("ShaderNodeCombineXYZ")
    for k, ex_ in ((0, f"0.3*cos(2*pi*frame/{T})"), (2, f"0.3*sin(2*pi*frame/{T})")):
        fc = off.inputs[k].driver_add("default_value")
        fc.driver.type = "SCRIPTED"
        fc.driver.expression = ex_
    add = nt.nodes.new("ShaderNodeVectorMath")
    add.operation = "ADD"
    nt.links.new(tc.outputs["Object"], add.inputs[0])
    nt.links.new(off.outputs[0], add.inputs[1])
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (0.8, 1, 2.0)
    nt.links.new(add.outputs[0], mp.inputs["Vector"])
    nz = noise(nt, mp.outputs[0], scale, 6, 0.62)
    dens = math_node(nt, "POWER", math_node(nt, "SUBTRACT", nz, 0.3, True), 1.6)
    sepz = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sepz.inputs[0])
    if z_fade:
        dens = math_node(nt, "MULTIPLY", dens, math_node(nt, "SUBTRACT", 1.0, math_node(nt, "MULTIPLY", math_node(nt, "ADD", sepz.outputs["Z"], size[1]), 0.9 / size[1]), True))
    edge = math_node(nt, "SUBTRACT", 1.0, math_node(nt, "POWER", math_node(nt, "ABSOLUTE", math_node(nt, "MULTIPLY", sepz.outputs["X"], 1 / size[0])), 3.0), True)
    dens = math_node(nt, "MULTIPLY", dens, edge)
    nt.links.new(math_node(nt, "MULTIPLY", dens, strength), em.inputs["Strength"])
    nt.links.new(math_node(nt, "MINIMUM", math_node(nt, "MULTIPLY", dens, 1.6), 1.0), mix.inputs[0])
    nt.links.new(tr.outputs[0], mix.inputs[1])
    nt.links.new(em.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], outn.inputs["Surface"])
    m_.materials.append(mat)
    ob.visible_shadow = False
    ob.visible_diffuse = False
    return ob


haze("smoke_back", (0, 0.55, 1.0), (1.4, 0.55), float(ARGS.get("smoke", 1.6)))
haze("smoke_front_l", (-0.42, -0.55, 1.02), (0.35, 0.12), float(ARGS.get("smoke_f", 0.9)), scale=2.2)

# ---------------------------------------------------------------- camera
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
sc.collection.objects.link(cam)
sc.camera = cam
cam.data.lens = float(ARGS.get("lens", 85))
cam.data.sensor_fit = "HORIZONTAL"
cam.data.sensor_width = 36
FRAME_W = float(ARGS.get("frame_w", 0.98))
LOOK = Vector((0, -0.28, float(ARGS.get("look_z", 1.19))))
DIST = FRAME_W * cam.data.lens / 36
cam.location = LOOK + Vector((0, -DIST, 0.03))
cam.rotation_euler = (LOOK - cam.location).to_track_quat("-Z", "Y").to_euler()
cam.data.dof.use_dof = True
cam.data.dof.focus_distance = DIST
cam.data.dof.aperture_fstop = float(ARGS.get("fstop", 3.2))
cam.data.dof.aperture_blades = 7


def drv(ob, path, idx, expr):
    fc = ob.driver_add(path, idx) if idx is not None else ob.driver_add(path)
    fc.driver.type = "SCRIPTED"
    fc.driver.expression = expr
    return fc


drv(cam, "location", 0, f"0.004*sin(2*pi*frame/{T}+0.4)")
drv(cam, "location", 2, f"{cam.location.z}+0.003*sin(4*pi*frame/{T}+1.1)")
drv(cam.data, "lens", None, f"{cam.data.lens}+1.4*(0.5-0.5*cos(2*pi*frame/{T}))")

# ---------------------------------------------------------------- light
def aim(ob, target):
    ob.rotation_euler = (Vector(target) - ob.location).to_track_quat("-Z", "Y").to_euler()


def area(name, size, loc, target, energy, color=(1, 1, 1)):
    ld = bpy.data.lights.new(name, "AREA")
    ld.shape = "RECTANGLE"
    ld.size, ld.size_y = size
    ld.energy = energy
    ld.color = color
    ob = bpy.data.objects.new(name, ld)
    sc.collection.objects.link(ob)
    ob.location = loc
    aim(ob, target)
    return ob


def point(name, loc, energy, radius=0.005, color=(1, 1, 1)):
    ld = bpy.data.lights.new(name, "POINT")
    ld.energy = energy
    ld.shadow_soft_size = radius
    ld.color = color
    ob = bpy.data.objects.new(name, ld)
    sc.collection.objects.link(ob)
    ob.location = loc
    return ob


E = float(ARGS.get("light", 1.0))
C0 = Vector((0, -0.25, 1.18))
RED = (1.0, 0.05, 0.04)
area("key", (1.2, 0.8), (0.45, -1.6, 1.9), C0, float(ARGS.get("key", 55)) * E, (1.0, 0.86, 0.86))
area("key_strip", (1.6, 0.12), (-0.2, -1.4, 1.65), C0, 30 * E, (1.0, 0.95, 0.95))
area("rim_l", (0.25, 1.4), (-1.0, 0.6, 1.35), (-0.25, 0, 1.15), float(ARGS.get("rim", 200)) * E, RED)
area("rim_r", (0.25, 1.4), (1.0, 0.6, 1.35), (0.25, 0, 1.15), float(ARGS.get("rim", 200)) * E, RED)
area("fill", (1.5, 1.2), (-1.3, -1.4, 0.8), C0, 10 * E, (1.0, 0.3, 0.3))
area("under", (1.0, 0.3), (0.0, -0.9, 0.55), C0, 12 * E, RED)
for i, (x_, z_, e_) in enumerate(((-0.55, 1.75, 7), (0.5, 1.9, 9), (0.8, 1.2, 5), (-0.35, 0.8, 4))):
    point(f"glint_{i}", (x_, -1.4, z_), e_ * E)
sw = point("sweep", (0, -1.2, 1.5), float(ARGS.get("sweep", 14)) * E, 0.006)
drv(sw, "location", 0, f"-0.9*cos(2*pi*frame/{T})")
drv(sw, "location", 2, f"1.5+0.12*sin(2*pi*frame/{T})")

# the plate is 3 cm off the belly: its shadow from the big softboxes read as a dark box, so it casts none
for ob_ in sc.objects:
    if ob_.name.startswith(("plate", "jump_ring")):
        ob_.visible_shadow = False

# product softbox for the plate: where its faces mirror the camera, light-linked to the jewellery only
JEWEL = bpy.data.collections.new("jewel")
for ob_ in sc.objects:
    if ob_.name.startswith(("plate", "jump_ring", "loop_", "strand_")):
        JEWEL.objects.link(ob_)
for nm_, loc_, sz_, en_ in (("plate_box", (0.35, -2.3, 1.75), (0.9, 0.5), float(ARGS.get("plate_box", 22))),
                            ("plate_strip", (-0.5, -2.0, 1.45), (0.08, 0.8), float(ARGS.get("plate_strip", 16)))):
    pb_ = area(nm_, sz_, loc_, (0, -0.3, 1.04), en_ * E)
    pb_.data.diffuse_factor = 0.0
    try:
        pb_.light_linking.receiver_collection = JEWEL
    except AttributeError as e:
        print("no light linking", e)

world = bpy.data.worlds.new("world")
sc.world = world
world.use_nodes = True
wn = world.node_tree
bg = next(n for n in wn.nodes if n.type == "BACKGROUND")
env = wn.nodes.new("ShaderNodeTexEnvironment")
env.image = bpy.data.images.load(ROOT + "studio_small_09.hdr")
tint = wn.nodes.new("ShaderNodeMix")
tint.data_type = "RGBA"
tint.blend_type = "MULTIPLY"
tint.inputs["Factor"].default_value = 0.7
wn.links.new(env.outputs["Color"], tint.inputs["A"])
tint.inputs["B"].default_value = (1.0, 0.15, 0.13, 1)
wn.links.new(tint.outputs["Result"], bg.inputs["Color"])
bg.inputs["Strength"].default_value = float(ARGS.get("env", 0.12))
lp = wn.nodes.new("ShaderNodeLightPath")
black = wn.nodes.new("ShaderNodeBackground")
black.inputs["Color"].default_value = (0.004, 0.0, 0.0, 1)
mixs = wn.nodes.new("ShaderNodeMixShader")
outw = next(n for n in wn.nodes if n.type == "OUTPUT_WORLD")
wn.links.new(lp.outputs["Is Camera Ray"], mixs.inputs[0])
wn.links.new(bg.outputs[0], mixs.inputs[1])
wn.links.new(black.outputs[0], mixs.inputs[2])
wn.links.new(mixs.outputs[0], outw.inputs[0])

# ---------------------------------------------------------------- compositor: star glints + soft bloom
def compositor():
    ng = bpy.data.node_groups.new("comp", "CompositorNodeTree")
    ng.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    N = ng.nodes
    rl = N.new("CompositorNodeRLayers")
    star = N.new("CompositorNodeGlare")
    star.inputs["Type"].default_value = "Streaks"
    star.inputs["Quality"].default_value = "High"
    star.inputs["Threshold"].default_value = float(ARGS.get("star_th", 4.0))
    star.inputs["Strength"].default_value = float(ARGS.get("star", 0.35))
    star.inputs["Streaks"].default_value = 4
    star.inputs["Streaks Angle"].default_value = math.radians(15)
    star.inputs["Fade"].default_value = 0.88
    star.inputs["Size"].default_value = float(ARGS.get("star_size", 0.55))
    star.inputs["Color Modulation"].default_value = 0.12
    bloom = N.new("CompositorNodeGlare")
    bloom.inputs["Type"].default_value = "Bloom"
    bloom.inputs["Quality"].default_value = "High"
    bloom.inputs["Threshold"].default_value = float(ARGS.get("bloom_th", 1.6))
    bloom.inputs["Strength"].default_value = float(ARGS.get("bloom", 0.06))
    bloom.inputs["Size"].default_value = 0.7
    go = N.new("NodeGroupOutput")
    ng.links.new(rl.outputs["Image"], star.inputs["Image"])
    ng.links.new(star.outputs["Image"], bloom.inputs["Image"])
    ng.links.new(bloom.outputs["Image"], go.inputs[0])
    sc.compositing_node_group = ng


try:
    compositor()
except Exception as e:
    print("compositor skipped:", e)

# ---------------------------------------------------------------- render settings
try:
    sc.render.engine = "CYCLES"
except TypeError as e:
    print(e)
cy = sc.cycles
cy.device = "CPU"
if ARGS.get("device", "hip") == "hip":
    cp = bpy.context.preferences.addons["cycles"].preferences
    try:
        cp.compute_device_type = "HIP"
        cp.refresh_devices()
        for d in cp.devices:
            d.use = d.type == "HIP"
        if any(d.use for d in cp.devices):
            cy.device = "GPU"
    except (TypeError, AttributeError) as e:
        print("no HIP", e)
print("cycles device", cy.device)
cy.samples = int(ARGS.get("samples", 64))
cy.use_adaptive_sampling = True
cy.adaptive_threshold = float(ARGS.get("noise", 0.02))
cy.use_denoising = True
for attr_, val_ in (("denoising_prefilter", "ACCURATE"), ("denoising_quality", "HIGH"), ("denoising_input_passes", "RGB_ALBEDO_NORMAL")):
    try:
        setattr(cy, attr_, val_)
    except (AttributeError, TypeError):
        pass
cy.max_bounces = int(ARGS.get("bounces", 6))
cy.diffuse_bounces = 1
cy.glossy_bounces = 3
cy.transmission_bounces = int(ARGS.get("tbounces", 4))
cy.transparent_max_bounces = 8
cy.volume_bounces = 0
cy.caustics_reflective = False
cy.caustics_refractive = False
cy.blur_glossy = 0.4
cy.sample_clamp_indirect = 10.0
sc.render.use_persistent_data = True
if ARGS.get("blur", "1") == "1":
    sc.render.use_motion_blur = True
    sc.render.motion_blur_shutter = 0.4
sc.render.resolution_x = 2520
sc.render.resolution_y = 1080
sc.render.resolution_percentage = int(ARGS.get("res", 100))
sc.render.image_settings.file_format = "PNG"
sc.render.image_settings.color_depth = "8"
vs = sc.view_settings
# AgX desaturates bright reds towards pink; Khronos PBR Neutral keeps the Barullo reds red
for vt in (ARGS.get("view", "Khronos PBR Neutral"), "AgX", "Filmic"):
    try:
        vs.view_transform = vt
        break
    except TypeError:
        pass
if vs.view_transform == "AgX":
    for lk in ("AgX - Punchy", "Punchy"):
        try:
            vs.look = lk
            break
        except TypeError:
            pass
vs.exposure = float(ARGS.get("exposure", -0.65))
sc.render.fps = FPS
sc.frame_start, sc.frame_end = 0, T - 1

# layers: the figure is rendered once ("bg"); the chain and plate every frame ("jewel"), over the figure as a
# shadow catcher so fingers still cover the chain and the chain still shadows the top
LAYER = ARGS.get("layer", "all")
JEWEL_NAMES = set(o.name for o in JEWEL.objects)
if LAYER == "bg":
    for ob_ in JEWEL.objects:
        ob_.hide_render = True
elif LAYER == "jewel":
    sc.render.film_transparent = True
    MATTE = bpy.data.materials.new("matte")
    MATTE.use_nodes = True
    _p = next(n for n in MATTE.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    _p.inputs["Roughness"].default_value = 1.0
    _p.inputs["Specular IOR Level"].default_value = 0.0
    # only the strip where the chain and plate can be (with room for the push-in): the rest is empty
    sc.render.use_border = True
    sc.render.use_crop_to_border = False
    sc.render.border_min_x, sc.render.border_max_x = 0.27, 0.73
    sc.render.border_min_y, sc.render.border_max_y = 0.06, 0.72
    for ob_ in sc.objects:
        if ob_.name in JEWEL_NAMES or ob_.type in ("LIGHT", "CAMERA", "EMPTY") or ob_.name == "gem_brilliant":
            continue
        if ob_.name in ("coat",) or ob_.name.startswith("smoke"):
            ob_.hide_render = True
        else:
            ob_.is_shadow_catcher = True
            # matte stand-in: catch shadows only, not glossy reflections (those came back as ghosts)
            if ob_.type == "MESH":
                ob_.data.materials.clear()
                ob_.data.materials.append(MATTE)
    try:
        sc.compositing_node_group = None
    except Exception:
        pass

for nm_ in ARGS.get("hide", "").split(","):
    if nm_ in bpy.data.objects:
        bpy.data.objects[nm_].hide_render = True

if "save" in ARGS:
    bpy.ops.wm.save_as_mainfile(filepath=ARGS["save"])

out_prefix = ARGS.get("out", ROOT + "frames/f_")
if "frame" in ARGS:
    sc.frame_set(int(ARGS["frame"]))
    sc.render.filepath = out_prefix + f"{int(ARGS['frame']):04d}.png"
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    print("RENDER_SECONDS", round(time.time() - t0, 1))
elif "frames" in ARGS:
    a, b = map(int, ARGS["frames"].split("-"))
    step = int(ARGS.get("step", 1))
    for f in range(a, b + 1, step):
        fp = out_prefix + f"{f:04d}.png"
        if os.path.exists(fp) and os.path.getsize(fp) > 0:
            continue
        sc.frame_set(f)
        sc.render.filepath = fp
        t0_ = time.time()
        bpy.ops.render.render(write_still=True)
        print("RENDERED", fp, f"{time.time() - t0_:.0f}s", flush=True)
print("DONE")
