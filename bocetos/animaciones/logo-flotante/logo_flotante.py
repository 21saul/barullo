"""Logo flotante («chrome type»): the Barullo kufi wordmark as chrome lettering wrapped in a wreath of thorned
vines with rose leaves, and six «rosas-medalla» (the Barullo star medal layered into a rose, with a prong-set ruby).
Reference: ARTIFXT «Flourescent Adolescent» (Pinterest 848084173626196842): slow float, chrome, bloom.

blender -b --factory-startup --python logo_flotante.py -- key=value ...
  export=C:/.../logo.glb            geometry + loop animation for the web preview (Three.js)
  still=C:/.../a.png frame=40       one frame (engine=eevee|cycles, res=50)
  anim=C:/.../frames                Cycles frames of the whole loop
  fmt=wide|square                   camera distance for 21:9 or 1:1
  finish=plata|rubi                 plata: silver chrome letters (default) · rubi: red chrome letters
  loop=8 fps=30                     loop length in seconds
"""
import bpy, math, re, sys
import numpy as np
from mathutils import Vector, Matrix

sys.path.insert(0, "Z:/home/ddev/www/barullo/tools/blender-pipeline")
import barullo_pipeline as bp

ARGS = dict(a.split("=", 1) for a in sys.argv[sys.argv.index("--") + 1:] if "=" in a) if "--" in sys.argv else {}
ROOT = "Z:/home/ddev/www/barullo/"
FINISH = ARGS.get("finish", "plata")
FMT = ARGS.get("fmt", "wide")
FPS = int(ARGS.get("fps", 30))
LOOP = float(ARGS.get("loop", 8))
NF = int(round(LOOP * FPS))
W = 1.0                                             # wordmark width in metres
SVG_W = 2906.0
S = W / SVG_W

sc = bpy.context.scene
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
sc.render.fps = FPS
sc.frame_start, sc.frame_end = 1, NF

# ----------------------------------------------------------------------------- helpers

def svg_polys(path, which=0):
    d = re.findall(r'd="([^"]+)"', open(path).read())[which]
    return [np.array(p, float) for p in (re.findall(r"([\d.]+) ([\d.]+)", sp) for sp in d.split("Z")) if len(p) >= 3]


def principled(name, base, metallic=0.0, rough=0.1, coat=0.0, coat_rough=0.03, transmission=0.0, ior=1.45):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    p.inputs["Base Color"].default_value = (*base, 1)
    p.inputs["Metallic"].default_value = metallic
    p.inputs["Roughness"].default_value = rough
    p.inputs["IOR"].default_value = ior
    if "Coat Weight" in p.inputs:
        p.inputs["Coat Weight"].default_value = coat
        p.inputs["Coat Roughness"].default_value = coat_rough
    if "Transmission Weight" in p.inputs:
        p.inputs["Transmission Weight"].default_value = transmission
    return m


def link(ob, parent, location=(0, 0, 0), rotation=(0, 0, 0)):
    sc.collection.objects.link(ob)
    ob.location, ob.rotation_euler = location, rotation
    ob.parent = parent
    return ob


def curve_to_mesh(name, cu, mat, parent, location=(0, 0, 0), rotation=(0, 0, 0), smooth_angle=32):
    tmp = bpy.data.objects.new(name + "_cu", cu)
    sc.collection.objects.link(tmp)
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(tmp)
    me.name = name
    me.shade_smooth()
    me.set_sharp_from_angle(angle=math.radians(smooth_angle))
    me.materials.append(mat)
    return link(bpy.data.objects.new(name, me), parent, location, rotation)


def extruded(name, polys, depth, bevel, mat, parent, scale, centre, location=(0, 0, 0), res=6, cup=0.0, cup_r=1.0):
    """2D outlines (svg units) -> bevelled slab standing in the XZ plane, facing -Y.
    cup > 0 bends the slab towards the camera with the square of the radius (petals)."""
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions, cu.fill_mode = "2D", "BOTH"
    cu.extrude = max(depth / 2 - bevel, 1e-5)
    cu.bevel_depth, cu.bevel_resolution, cu.offset = bevel, res, -bevel
    for p in polys:
        sp = cu.splines.new("POLY")
        sp.points.add(len(p) - 1)
        for pt, (x, y) in zip(sp.points, p):
            pt.co = ((x - centre[0]) * scale, (centre[1] - y) * scale, 0, 1)
        sp.use_cyclic_u = True
    ob = curve_to_mesh(name, cu, mat, parent, location, (math.pi / 2, 0, 0))
    if cup:
        for v in ob.data.vertices:
            v.co.z += cup * (math.hypot(v.co.x, v.co.y) / cup_r) ** 2
    return ob


def catmull(points, n_per=18):
    """Catmull-Rom through 3D control points -> dense polyline."""
    P = np.array(points, float)
    P = np.vstack([P[0] + (P[0] - P[1]), P, P[-1] + (P[-1] - P[-2])])
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for t in np.linspace(0, 1, n_per, endpoint=False):
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                              + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    out.append(P[-2])
    return np.array(out)


def facing(dirn, tilt=0.0):
    """Euler for an object whose local X runs along `dirn` (in the logo plane) and local Z faces the camera (-Y),
    then rolled `tilt` radians about its own X."""
    x = Vector(dirn).normalized()
    y = Vector((0, -1, 0)).cross(x).normalized()
    z = x.cross(y).normalized()
    return (Matrix((x, y, z)).transposed().to_4x4() @ Matrix.Rotation(tilt, 4, "X")).to_euler()


VINES = {}


def vine(name, ctrl, radius, mat, parent, taper=(1.0, 0.08), thorns=True, seed=0, thorn_len=0.036, pitch=0.052):
    """A tapering tube along a Catmull-Rom path, in logo space (x right, z up, y depth: +y is behind)."""
    pts = catmull(ctrl)
    VINES[name] = pts
    n = len(pts)
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth, cu.bevel_resolution = radius, 5
    cu.use_fill_caps = True
    sp = cu.splines.new("POLY")
    sp.points.add(n - 1)
    for i, (pt, p) in enumerate(zip(sp.points, pts)):
        u = i / (n - 1)
        pt.co = (p[0], p[1], p[2], 1)
        pt.radius = taper[0] + (taper[1] - taper[0]) * (u ** 1.6)
    ob = curve_to_mesh(name, cu, mat, parent, smooth_angle=60)
    if not thorns:
        return ob
    rng = np.random.default_rng(seed)
    seg = np.diff(pts, axis=0)
    seglen = np.linalg.norm(seg, axis=1)
    cum = np.concatenate([[0], np.cumsum(seglen)])
    total = cum[-1]
    d, k = 0.035, 0
    while d < total * 0.93:
        i = min(max(int(np.searchsorted(cum, d)) - 1, 0), n - 2)
        p = pts[i]
        t = seg[i] / (seglen[i] + 1e-9)
        u = d / total
        r_here = radius * (taper[0] + (taper[1] - taper[0]) * (u ** 1.6))
        side = np.cross(t, [0, 1, 0])                     # in the logo plane, perpendicular to the vine
        side /= np.linalg.norm(side) + 1e-9
        sgn = 1 if k % 2 == 0 else -1
        lean = rng.uniform(-0.35, 0.35)
        dirn = sgn * side + lean * t + np.array([0, -0.45, 0])   # tilted towards the camera (-y)
        dirn /= np.linalg.norm(dirn)
        L = thorn_len * rng.uniform(0.6, 1.0) * (0.5 + r_here / radius)
        thorn(f"{name}_t{k}", p + side * sgn * r_here * 0.5, dirn, L, 0.008 * (0.4 + r_here / radius), mat, parent)
        d += pitch * rng.uniform(0.8, 1.25)
        k += 1
    return ob


def along(name, frac):
    """Point and unit tangent at a fraction of a vine's length."""
    pts = VINES[name]
    seg = np.diff(pts, axis=0)
    seglen = np.linalg.norm(seg, axis=1)
    cum = np.concatenate([[0], np.cumsum(seglen)])
    i = min(max(int(np.searchsorted(cum, frac * cum[-1])) - 1, 0), len(pts) - 2)
    return pts[i], seg[i] / (seglen[i] + 1e-9)


THORN_MESH = None


def thorn(name, pos, dirn, length, r, mat, parent):
    """A slightly curved spike: a cone bent back by its own tip."""
    global THORN_MESH
    if THORN_MESH is None:
        import bmesh
        bm = bmesh.new()
        rings, segs = 6, 10
        prev = base = None
        for j in range(rings + 1):
            v = j / rings
            rr = (1 - v) ** 1.35
            bend = 0.22 * v * v
            ring = [bm.verts.new((rr * math.cos(a) + bend, rr * math.sin(a), v)) for a in np.linspace(0, 2 * math.pi, segs, endpoint=False)]
            if prev:
                for a in range(segs):
                    bm.faces.new((prev[a], prev[(a + 1) % segs], ring[(a + 1) % segs], ring[a]))
            else:
                base = ring
            prev = ring
        bm.faces.new(list(reversed(base)))
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
        THORN_MESH = bpy.data.meshes.new("thorn")
        bm.to_mesh(THORN_MESH)
        THORN_MESH.shade_smooth()
        THORN_MESH.materials.append(mat)
    ob = bpy.data.objects.new(name, THORN_MESH)
    link(ob, parent, Vector(pos), Vector(dirn).to_track_quat("Z", "Y").to_euler())
    ob.scale = (r, r, length)
    return ob


LEAF_MESH = None


def leaf_mesh(mat):
    """A rose leaflet: ovate, serrated towards the tip, folded along the midrib, tip curling up, midrib and
    pinnate veins engraved as shallow grooves, with a short petiole. Length 7.2 cm."""
    import bmesh
    L, Wm, nu, nv = 0.072, 0.040, 48, 14
    bm = bmesh.new()
    rows = []
    for i in range(nu + 1):
        u = i / nu
        base = Wm * (math.sin(math.pi * u ** 0.72) ** 0.9) * (1 - 0.12 * u)
        teeth = 0.0026 * (((u * 11.0) % 1.0) ** 1.7) * math.sin(math.pi * u) ** 0.5
        w = max(base + teeth, 0.0006)
        row = []
        for j in range(nv + 1):
            v = -1 + 2 * j / nv
            x, y = u * L, v * w
            z = abs(y) * 0.40 + 0.11 * L * u ** 4                       # V fold + tip curl
            z -= 0.0006 * max(0.0, 1 - abs(y) / 0.0016)                   # midrib groove
            for k in range(7):                                             # pinnate veins at 55 degrees
                x0 = (0.08 + 0.125 * k) * L
                if x > x0:
                    dist = abs(abs(y) - (x - x0) * 1.43) * 0.57
                    z -= 0.0004 * max(0.0, 1 - dist / 0.0011)
            row.append(bm.verts.new((x, y, z)))
        rows.append(row)
    for i in range(nu):
        for j in range(nv):
            bm.faces.new((rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.0014)
    bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=0.0024, radius2=0.0017, depth=0.024,
                          matrix=Matrix.Translation((-0.010, 0, 0.0008)) @ Matrix.Rotation(math.pi / 2, 4, "Y"))
    me = bpy.data.meshes.new("leaf")
    bm.to_mesh(me)
    me.shade_smooth()
    me.set_sharp_from_angle(angle=math.radians(55))
    me.materials.append(mat)
    return me


def leaf(name, pos, dirn, parent, tilt=0.0, scale=1.0, back=0.0):
    """One leaflet with its base at `pos`, pointing along `dirn` in the logo plane, rolled by `tilt`."""
    ob = bpy.data.objects.new(name, LEAF_MESH)
    p = Vector(pos) + Vector((0, back, 0))
    link(ob, parent, p, facing(dirn, tilt))
    ob.scale = (scale, scale, scale)
    return ob


def leaflets(name, pos, dirn, parent, n=3, spread=0.75, scale=0.9, tilt=0.3, back=0.0):
    """A rose leaf is compound: `n` leaflets fanning from one petiole."""
    d = Vector(dirn).normalized()
    for k in range(n):
        a = (k - (n - 1) / 2) * spread
        dk = Vector((d.x * math.cos(a) - d.z * math.sin(a), 0, d.x * math.sin(a) + d.z * math.cos(a)))
        leaf(f"{name}_{k}", Vector(pos) + dk * 0.012, dk, parent, tilt=tilt * (1 if k % 2 else -1), scale=scale * (1 if k == (n - 1) // 2 else 0.82), back=back)


def rose(name, x, z, spin_deg, tilt_deg, parent):
    """«Rosa-medalla»: the Barullo star medal opened into a rose. A silver star base, three enamel star layers
    turned 22.5 degrees from each other and cupped towards the camera like petals, each on a thin silver rim,
    and a prong-set faceted ruby in the centre, as on the medal."""
    pv = bpy.data.objects.new(name, None)
    link(pv, parent, (x, -0.038, z), (math.radians(tilt_deg), math.radians(spin_deg), 0))
    D = 0.096
    extruded(f"{name}_base", [EM_OUT, EM_IN], 0.012, 0.0025, M_RING, pv, D / 921.0, (489, 470))
    h = 0.004
    for k, (d, rot) in enumerate(((0.084, 22.5), (0.066, 0.0), (0.048, 22.5))):
        lay = bpy.data.objects.new(f"{name}_p{k}", None)
        link(lay, pv, (0, -h, 0), (0, math.radians(rot), 0))
        sc_ = d / 921.0
        extruded(f"{name}_rim{k}", [EM_OUT], 0.006, 0.0015, M_RING, lay, sc_ * 1.06, (489, 470), cup=0.010 + 0.004 * k, cup_r=d / 2)
        extruded(f"{name}_petal{k}", [EM_OUT], 0.008, 0.0022, M_PETAL, lay, sc_, (489, 470), location=(0, -0.0015, 0), cup=0.010 + 0.004 * k, cup_r=d / 2)
        h += 0.0075
    r = 0.0105
    hg = h + 0.004
    bpy.ops.mesh.primitive_cylinder_add(radius=r * 0.97, depth=0.002, vertices=32)
    foil = bpy.context.object
    foil.name = f"{name}_foil"
    foil.data.materials.append(M_FOIL)
    foil.parent = pv
    foil.location, foil.rotation_euler = (0, -(hg - r * 0.45), 0), (math.pi / 2, 0, 0)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=r)
    gem = bpy.context.object
    gem.name = f"{name}_gem"
    gem.data.materials.append(M_GEM)
    gem.parent = pv
    gem.location, gem.rotation_euler, gem.scale = (0, -hg, 0), (math.pi / 2, 0, 0), (1, 1, 0.62)
    bpy.ops.mesh.primitive_torus_add(major_radius=r * 1.02, minor_radius=r * 0.13, major_segments=40, minor_segments=10)
    bez = bpy.context.object
    bez.name = f"{name}_bezel"
    bez.data.shade_smooth()
    bez.data.materials.append(M_RING)
    bez.parent = pv
    bez.location, bez.rotation_euler = (0, -hg, 0), (math.pi / 2, 0, 0)
    for k in range(8):
        a = k * math.pi / 4 + math.pi / 8
        bpy.ops.mesh.primitive_uv_sphere_add(radius=r * 0.12, segments=12, ring_count=8)
        pr = bpy.context.object
        pr.name = f"{name}_prong{k}"
        pr.data.shade_smooth()
        pr.data.materials.append(M_RING)
        pr.parent = pv
        pr.location = (math.cos(a) * r * 0.98, -(hg + r * 0.3), math.sin(a) * r * 0.98)
    return pv


# ----------------------------------------------------------------------------- materials

CHROME_HI, CHROME_MID, RED_CHROME = (0.95, 0.95, 0.97), (0.56, 0.57, 0.60), (0.80, 0.045, 0.03)
FINISHES = {
    "plata": dict(letters=(CHROME_HI, 1.0, 0.045), wreath=(CHROME_MID, 1.0, 0.10)),
    "rubi": dict(letters=(RED_CHROME, 1.0, 0.07), wreath=(CHROME_MID, 1.0, 0.10)),
}
F = FINISHES[FINISH]
M_LET = principled("MAT-letters", *F["letters"])
M_WRE = principled("MAT-wreath", *F["wreath"])
M_RING = principled("MAT-bezel", CHROME_HI, 1.0, 0.06)                              # silver rims, bezel, prongs
M_PETAL = principled("MAT-petal", (0.70, 0.025, 0.02), 0.0, 0.12, coat=1.0)        # red enamel petals
M_GEM = principled("MAT-gem", (0.95, 0.02, 0.06), 0.0, 0.0, transmission=1.0, ior=1.77)
M_FOIL = principled("MAT-foil", (0.97, 0.97, 0.98), 1.0, 0.02)

# ----------------------------------------------------------------------------- geometry

root = bpy.data.objects.new("RIG-logo", None)
sc.collection.objects.link(root)
root.rotation_mode = "XYZ"

# letters: kufi wordmark, bevelled chrome, standing in XZ facing the camera (-Y)
DEPTH, BEVEL = 0.07, 0.014
polys = svg_polys(ROOT + "public/media/brand/wordmark-kufi.svg")
letters = extruded("letters", polys, DEPTH, BEVEL, M_LET, root, S, (SVG_W / 2, 980 / 2))

# wreath of vines (logo space: x right, z up; +y is behind the letters)
Y_B = 0.02         # horns run just behind the letters' mid-plane
Y_V = 0.055        # the weaving vines sit fully behind the letters
H = [  # left horns; mirrored for the right side
    [(-0.02, Y_B + 0.02, -0.04), (-0.25, Y_B, 0.02), (-0.44, Y_B - 0.01, 0.09), (-0.58, Y_B, 0.17), (-0.63, Y_B - 0.01, 0.25), (-0.56, Y_B, 0.27)],
    [(0.00, Y_B + 0.02, 0.03), (-0.24, Y_B, -0.06), (-0.43, Y_B - 0.01, -0.14), (-0.56, Y_B, -0.21), (-0.60, Y_B - 0.01, -0.27), (-0.53, Y_B, -0.28)],
]
for k, ctrl in enumerate(H):
    vine(f"horn_L{k}", ctrl, 0.014 - 0.001 * k, M_WRE, root, seed=10 + k)
    vine(f"horn_R{k}", [(-x, y, z) for x, y, z in ctrl], 0.014 - 0.001 * k, M_WRE, root, seed=20 + k)
vine("vine_A", [(-0.52, Y_V, -0.21), (-0.27, Y_V, 0.06), (0.00, Y_V, -0.11), (0.26, Y_V, 0.08), (0.53, Y_V, -0.15)],
     0.012, M_WRE, root, taper=(0.55, 0.55), seed=31)
vine("vine_B", [(-0.50, Y_V, 0.21), (-0.20, Y_V, -0.05), (0.06, Y_V, 0.13), (0.31, Y_V, -0.06), (0.54, Y_V, 0.17)],
     0.012, M_WRE, root, taper=(0.55, 0.55), seed=32)

# rose leaves: compound leaves on the horns, single leaflets on the weaving vines
LEAF_MESH = leaf_mesh(M_WRE)
rng = np.random.default_rng(7)
for vn in ("horn_L0", "horn_R0", "horn_L1", "horn_R1"):
    for j, frac in enumerate((0.30, 0.55, 0.80)):
        p, t = along(vn, frac)
        side = np.cross(t, [0, 1, 0]); side /= np.linalg.norm(side) + 1e-9
        sgn = 1 if (j % 2 == 0) else -1
        d = t * 0.55 + side * sgn * 0.85
        if j == 1:
            leaflets(f"{vn}_lf{j}", p + side * sgn * 0.008, d, root, n=3, tilt=0.35, back=0.004)
        else:
            leaf(f"{vn}_lf{j}", p + side * sgn * 0.008, d, root, tilt=rng.uniform(-0.5, 0.5), scale=rng.uniform(0.8, 1.0), back=0.004)
for vn, fracs in (("vine_A", (0.18, 0.42, 0.66, 0.88)), ("vine_B", (0.12, 0.36, 0.60, 0.84))):
    for j, frac in enumerate(fracs):
        p, t = along(vn, frac)
        side = np.cross(t, [0, 1, 0]); side /= np.linalg.norm(side) + 1e-9
        sgn = 1 if (j % 2 == 0) else -1
        leaf(f"{vn}_lf{j}", p + side * sgn * 0.006, t * 0.5 + side * sgn, root, tilt=rng.uniform(-0.6, 0.6), scale=0.85, back=0.0)

# the six rosas-medalla where the reference has its roses, each with two leaflets peeking out behind
EM_OUT = svg_polys(ROOT + "public/media/brand/emblema.svg", 1)[0]
EM_IN = svg_polys(ROOT + "public/media/brand/emblema.svg", 0)[0]
ROSES = [(-0.45, 0.10, 8, -6), (-0.27, -0.15, -12, 5), (-0.05, 0.15, 5, 4), (0.17, 0.16, -7, -5), (0.47, 0.16, 11, 6), (0.30, -0.17, -4, -4)]
for i, (x, z, spin, tilt) in enumerate(ROSES):
    rose(f"rose{i}", x, z, spin, tilt, root)
    for k, ang in enumerate((-2.25, -0.95)):
        d = (math.cos(ang), 0, math.sin(ang))
        leaf(f"rose{i}_lf{k}", (x + d[0] * 0.03, 0.02, z + d[2] * 0.03), d, root, tilt=0.25 * (1 if k else -1), scale=0.85)

# ----------------------------------------------------------------------------- the float (perfect loop)

for f in range(1, NF + 1):
    t = (f - 1) / NF
    root.rotation_euler = (math.radians(6.0) * math.sin(4 * math.pi * t + 0.9),
                           math.radians(2.0) * math.sin(2 * math.pi * t + 2.0),
                           math.radians(13.0) * math.sin(2 * math.pi * t))
    root.location = (0, 0, 0.015 * math.sin(4 * math.pi * t + 0.3))
    root.keyframe_insert("rotation_euler", frame=f)
    root.keyframe_insert("location", frame=f)
sc.frame_set(1)

# ----------------------------------------------------------------------------- export for the web preview

if "export" in ARGS:
    for o in bpy.data.objects:
        o.select_set(o == root or o.parent is not None)
    kw = dict(filepath=ARGS["export"], export_format="GLB", use_selection=True, export_apply=True,
              export_animations=True, export_yup=True, export_cameras=False, export_lights=False)
    try:
        bpy.ops.export_scene.gltf(**kw)
    except TypeError:
        bpy.ops.export_scene.gltf(filepath=ARGS["export"], export_format="GLB", use_selection=True)
    print("EXPORTED", ARGS["export"])

# ----------------------------------------------------------------------------- look: world, lights, camera, lens

bp.setup_hdri(sc, "studio_small_09", strength=0.7, rotation_deg=float(ARGS.get("hdri_rot", 35)), background=(0.004, 0.004, 0.004))
rig = bp.RIGS["studio"]                      # neutral: the only red in the piece is the roses
rig.key.energy, rig.rim.energy, rig.fill.energy = 45, 90, 12
bp.three_point_rig(sc, target=(0, 0, 0), rig=rig, scale=1.6)


def area(name, loc, size, energy, color=(1, 1, 1), target=(0, 0, 0), shape="SQUARE", size_y=None):
    lt = bpy.data.lights.new(name, "AREA")
    lt.shape, lt.size, lt.energy, lt.color = shape, size, energy, color
    if size_y:
        lt.size_y = size_y
    o = bpy.data.objects.new(name, lt)
    sc.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return o


# a warm rim behind for the edge light on the bevels, kept well below the first version's glare
area("rim_top", (-0.6, 0.9, 1.3), 2.4, 170, (1.0, 0.90, 0.70), shape="RECTANGLE", size_y=0.5)
area("rim_low", (0.9, 0.7, -1.2), 2.0, 45, (1.0, 0.35, 0.25), shape="RECTANGLE", size_y=0.4)   # one red accent, low right
area("key_soft", (-1.3, -1.9, 1.0), 1.6, 80, (1.0, 0.97, 0.92))

cam = bpy.data.cameras.new("cam")
cam.lens = 62
cam.sensor_fit = "HORIZONTAL"
co = bpy.data.objects.new("cam", cam)
sc.collection.objects.link(co)
dist = 2.55 if FMT == "wide" else 3.1
co.location = (0, -dist, 0.02)
co.rotation_euler = (Vector((0, 0, 0)) - Vector(co.location)).to_track_quat("-Z", "Z").to_euler()
sc.camera = co
sc.render.resolution_x, sc.render.resolution_y = (2240, 960) if FMT == "wide" else (1080, 1080)
sc.render.resolution_percentage = int(ARGS.get("res", 100))

# ----------------------------------------------------------------------------- render

ENGINE = ARGS.get("engine", "eevee")
if "still" in ARGS or "anim" in ARGS:
    if ENGINE == "cycles":
        bp.setup_render(sc, ARGS.get("quality", "preview" if "still" in ARGS else "animation"))
        sc.render.fps = FPS
        sc.render.resolution_x, sc.render.resolution_y = (2240, 960) if FMT == "wide" else (1080, 1080)
        sc.render.resolution_percentage = int(ARGS.get("res", 100))
    else:
        sc.render.engine = "BLENDER_EEVEE"
        ee = sc.eevee
        for attr, val in (("use_raytracing", True), ("taa_render_samples", int(ARGS.get("samples", 48))), ("use_shadows", True)):
            if hasattr(ee, attr):
                setattr(ee, attr, val)
        if hasattr(ee, "ray_tracing_options"):
            ee.ray_tracing_options.resolution_scale = "1"
        sc.view_settings.view_transform = "Khronos PBR Neutral"
    bp.setup_compositor(sc, bp.LensFX(glow_strength=float(ARGS.get("glow", 0.22)), glow_size=0.5, dispersion=0.006))
    sc.render.image_settings.file_format = "PNG"
    if "still" in ARGS:
        sc.frame_set(int(ARGS.get("frame", 1)))
        sc.render.filepath = ARGS["still"]
        bpy.ops.render.render(write_still=True)
        print("RENDERED", ARGS["still"])
    else:
        sc.render.filepath = ARGS["anim"].rstrip("/") + "/f_"
        bpy.ops.render.render(animation=True)
        print("RENDERED", ARGS["anim"])

if "blend" in ARGS:
    bpy.ops.wm.save_as_mainfile(filepath=ARGS["blend"])
    print("SAVED", ARGS["blend"])
