"""Barullo hero «El riad» v2: an isometric diorama of the Barullo world (Arabic style), laid out on a floor plan.

Room 7 x 7 m, open on the camera side. Left wall (x = 0): the club's glass-block wall with the red kufi neon.
Back wall (y = 7): zellige wainscot, the gallery of night photos, brass sconces and the horseshoe arch (the way in).

Floor plan (m), zones kept apart so nothing overlaps from the camera:
  DJ          booth against the glass wall, speakers either side, ring light, records
  centre      the flying rug, the mirror medal above it
  lounge      poufs + brass tea tray, front left
  tickets     the zellige kiosk «ENTRADAS», front right
  medal       the vitrine by the arch
Lanterns hang where their image falls on plain wall, never on the neon, the photos or the medal.

  blender -b --factory-startup --python riad2.py -- engine=cycles samples=384 w=3200 h=2000 tag=desktop out=<png>
  audit=1    builds the scene, projects every group into the camera, prints overlaps and crops, no render
Writes measures_<tag>.json: hotspots, the neon box and glint points, all projected from the scene (0..1, y down).
"""
import bpy, bmesh, math, os, re, sys, json, glob
import numpy as np
from mathutils import Vector, Matrix
from bpy_extras.object_utils import world_to_camera_view

ARGS = dict(a.split("=", 1) for a in (sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []))
HERE = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else ARGS.get("here", ".")
RUG = os.path.join(HERE, "rugtex")       # rug_tex_crisp.py: the same knotted design with calmer wool shading (at 2 px per knot the old one blurred to mush)
MEDTEX = "C:/Users/Veintiuno/barullo-render/logo-alfombra/tex/medal"
SVG = "C:/Users/Veintiuno/barullo-render/cadena/wordmark-kufi.svg"
FOTOS = "Z:/home/ddev/www/barullo/public/media/fotos"
ANTON = "Z:/home/ddev/www/barullo/remotion/public/fonts/Anton-Regular.ttf"
sys.path.insert(0, "Z:/home/ddev/www/barullo/tools/blender-pipeline")
import importlib, barullo_pipeline as bp
importlib.reload(bp)

sc = bpy.context.scene
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
# light groups: what blinks or turns on the web is rendered as its own pass, so the still can be split exactly
LG = ("neon", "entradas", "disco")
for _g in LG:
    if _g not in [g.name for g in bpy.context.view_layer.lightgroups]:
        bpy.context.view_layer.lightgroups.add(name=_g)
for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.curves, bpy.data.lights, bpy.data.cameras, bpy.data.images):
    for d in list(coll):
        if d.users == 0:
            coll.remove(d)

ROOM, H = 7.0, 3.6
GROUPS = {}          # audit: group name -> objects


def grp(name, *obs):
    GROUPS.setdefault(name, []).extend(o for o in obs if o is not None)
    return obs[0] if len(obs) == 1 else obs


# ================================================================ materials
def P(name, **kw):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    for k, v in kw.items():
        key = k.replace("_", " ")
        if isinstance(v, (tuple, list)) and len(v) == 3 and key in ("Base Color", "Emission Color", "Subsurface Radius"):
            v = (*v, 1.0) if key != "Subsurface Radius" else v
        p.inputs[key].default_value = v
    return m, p


def node(m, kind, **inputs):
    n = m.node_tree.nodes.new(kind)
    for k, v in inputs.items():
        if k in n.inputs:
            n.inputs[k].default_value = v
        else:
            setattr(n, k, v)            # node properties (operation, feature...) are not sockets
    return n


def L(m, a, b):
    m.node_tree.links.new(a, b)


def coords(m, kind="Object", scale=(1, 1, 1)):
    tc = node(m, "ShaderNodeTexCoord")
    mp = node(m, "ShaderNodeMapping")
    mp.inputs["Scale"].default_value = scale
    L(m, tc.outputs[kind], mp.inputs["Vector"])
    return mp.outputs["Vector"]


def image(m, path, vec, colorspace="sRGB", box=False):
    t = node(m, "ShaderNodeTexImage")
    t.image = bpy.data.images.load(path, check_existing=True)
    t.image.colorspace_settings.name = colorspace
    if box:
        t.projection, t.projection_blend = "BOX", 0.15
    L(m, vec, t.inputs["Vector"])
    return t


def bump(m, p, height, strength, dist=0.01):
    b = node(m, "ShaderNodeBump", Strength=strength, Distance=dist)
    L(m, height, b.inputs["Height"])
    L(m, b.outputs["Normal"], p.inputs["Normal"])
    return b


def noise(m, vec, scale, detail=6.0):
    n = node(m, "ShaderNodeTexNoise", Scale=scale, Detail=detail)
    L(m, vec, n.inputs["Vector"])
    return n


def metal(name, col, rough, pattern=None, pscale=1.0, pbump=0.3):
    m, p = P(name, Base_Color=col, Metallic=1.0, Roughness=rough)
    v = coords(m)
    r = node(m, "ShaderNodeMath", operation="MULTIPLY") if False else None
    nz = noise(m, v, 60.0)
    rr = node(m, "ShaderNodeMapRange")
    rr.inputs["To Min"].default_value, rr.inputs["To Max"].default_value = rough * 0.6, rough * 1.6
    L(m, nz.outputs["Fac"], rr.inputs["Value"])
    L(m, rr.outputs["Result"], p.inputs["Roughness"])
    if pattern:
        t = image(m, pattern, coords(m, scale=(pscale,) * 3), "Non-Color", box=True)
        bump(m, p, t.outputs["Color"], pbump, 0.004)
    return m


M = {}
m, p = P("floor", Base_Color=(0.011, 0.010, 0.010), Roughness=0.2, Coat_Weight=0.6, Coat_Roughness=0.05)
bump(m, p, noise(m, coords(m), 2.5).outputs["Fac"], 0.04)
M["floor"] = m
m, p = P("tadelakt", Base_Color=(0.075, 0.010, 0.009), Roughness=0.55, Coat_Weight=0.25, Coat_Roughness=0.3)   # soft sheen: a sharp coat mirrored the lanterns like ghosts
bump(m, p, noise(m, coords(m), 5.0).outputs["Fac"], 0.12)
M["plaster"] = m
M["black"] = P("black", Base_Color=(0.014, 0.014, 0.015), Roughness=0.45)[0]
M["gloss"] = P("black_gloss", Base_Color=(0.01, 0.01, 0.012), Roughness=0.12, Coat_Weight=1.0)[0]
M["rubber"] = P("rubber", Base_Color=(0.02, 0.02, 0.02), Roughness=0.7)[0]
M["brass"] = metal("brass", (0.95, 0.66, 0.32), 0.22)
M["brass_engr"] = metal("brass_engraved", (0.95, 0.66, 0.32), 0.25, os.path.join(MEDTEX, "arabesco-lines.png"), 2.2, 0.5)
M["silver"] = metal("silver", (0.92, 0.92, 0.94), 0.14)
M["alu"] = metal("alu", (0.6, 0.6, 0.62), 0.32)
m, p = P("mirror", Base_Color=(0.95, 0.95, 0.97), Metallic=1.0, Roughness=0.03)
vo = node(m, "ShaderNodeTexVoronoi", Scale=26.0)
L(m, coords(m), vo.inputs["Vector"])
vs = node(m, "ShaderNodeVectorMath", operation="SUBTRACT")
vs.inputs[1].default_value = (0.5, 0.5, 0.5)
L(m, vo.outputs["Color"], vs.inputs[0])
vk = node(m, "ShaderNodeVectorMath", operation="SCALE")
vk.inputs["Scale"].default_value = 0.6
L(m, vs.outputs[0], vk.inputs[0])
ge = node(m, "ShaderNodeNewGeometry")
va = node(m, "ShaderNodeVectorMath", operation="ADD")
L(m, ge.outputs["Normal"], va.inputs[0])
L(m, vk.outputs[0], va.inputs[1])
vn = node(m, "ShaderNodeVectorMath", operation="NORMALIZE")
L(m, va.outputs[0], vn.inputs[0])
L(m, vn.outputs[0], p.inputs["Normal"])
M["mirror"] = m
m, p = P("glass_block", Base_Color=(0.86, 0.9, 1.0), Transmission_Weight=1.0, Roughness=0.1, IOR=1.5)
bump(m, p, noise(m, coords(m), 16.0, 2.0).outputs["Fac"], 0.35)
M["glassblock"] = m
M["glass"] = P("glass", Base_Color=(1, 1, 1), Transmission_Weight=1.0, Roughness=0.0, IOR=1.45)[0]
M["neon"] = P("neon", Base_Color=(1, 0.1, 0.06), Emission_Color=(1.0, 0.09, 0.05), Emission_Strength=40.0)[0]
M["neon_white"] = P("neon_white", Base_Color=(1, 1, 1), Emission_Color=(1.0, 0.92, 0.86), Emission_Strength=18.0)[0]
M["backlight"] = P("backlight", Base_Color=(0, 0, 0), Emission_Color=(0.42, 0.16, 1.0), Emission_Strength=float(ARGS.get("backlight", 3.5)))[0]   # «La cabina» dims it: the neon lights the wall
M["screen"] = P("screen", Base_Color=(0, 0, 0), Emission_Color=(0.3, 0.6, 1.0), Emission_Strength=5.0)[0]
M["ring"] = P("ringlight", Base_Color=(1, 1, 1), Emission_Color=(1.0, 0.96, 0.92), Emission_Strength=22.0)[0]
M["led_red"] = P("led_red", Base_Color=(1, 0, 0), Emission_Color=(1.0, 0.1, 0.05), Emission_Strength=12.0)[0]
M["archglow"] = P("arch_glow", Base_Color=(0, 0, 0), Emission_Color=(1.0, 0.07, 0.04), Emission_Strength=0.35)[0]

# pierced brass for the lanterns: the medal's line pattern glows from inside
m, p = P("lantern", Base_Color=(0.95, 0.66, 0.32), Metallic=1.0, Roughness=0.28, Emission_Color=(1.0, 0.33, 0.08))
t = image(m, os.path.join(MEDTEX, "arabesco-lines.png"), coords(m, scale=(2.4,) * 3), "Non-Color", box=True)
mul = node(m, "ShaderNodeMath", operation="MULTIPLY")
mul.inputs[1].default_value = 7.0
L(m, t.outputs["Color"], mul.inputs[0])
L(m, mul.outputs["Value"], p.inputs["Emission Strength"])
M["lantern"] = m

# leather with stitched star pattern (poufs)
for name, col in (("leather_red", (0.42, 0.03, 0.02)), ("leather_bone", (0.72, 0.64, 0.5)), ("leather_black", (0.03, 0.025, 0.025))):
    m, p = P(name, Base_Color=col, Roughness=0.42, Sheen_Weight=0.35, Coat_Weight=0.15)
    t = image(m, os.path.join(HERE, "zellige_h.png"), coords(m, scale=(1.3,) * 3), "Non-Color", box=True)
    mx = node(m, "ShaderNodeMath", operation="MULTIPLY_ADD")
    L(m, t.outputs["Color"], mx.inputs[0])
    mx.inputs[1].default_value, mx.inputs[2].default_value = 0.6, 0.0
    nz = noise(m, coords(m), 50.0)
    ad = node(m, "ShaderNodeMath", operation="ADD")
    L(m, mx.outputs["Value"], ad.inputs[0])
    L(m, nz.outputs["Fac"], ad.inputs[1])
    bump(m, p, ad.outputs["Value"], 0.25, 0.006)
    M[name] = m

# zellige (wainscot, kiosk, pots, arch frame)
m, p = P("zellige", Roughness=0.08, Coat_Weight=1.0)
v = coords(m, scale=(1 / 1.4,) * 3)
t = image(m, os.path.join(HERE, "zellige_col.png"), v, box=True)
L(m, t.outputs["Color"], p.inputs["Base Color"])
h = image(m, os.path.join(HERE, "zellige_h.png"), v, "Non-Color", box=True)
bump(m, p, h.outputs["Color"], 0.6)
M["zellige"] = m
m, p = P("zellige_small", Roughness=0.08, Coat_Weight=1.0)
v = coords(m, scale=(2.6,) * 3)
t = image(m, os.path.join(HERE, "zellige_col.png"), v, box=True)
L(m, t.outputs["Color"], p.inputs["Base Color"])
h = image(m, os.path.join(HERE, "zellige_h.png"), v, "Non-Color", box=True)
bump(m, p, h.outputs["Color"], 0.5)
M["zellige_s"] = m

m, p = P("rug", Roughness=float(ARGS.get("rugrough", 0.9)), Sheen_Weight=float(ARGS.get("rugsheen", 0.6)))
_rt = image(m, os.path.join(RUG, "albedo.png"), coords(m, "UV"))
if float(ARGS.get("rugmul", 1.0)) != 1.0:      # a darker wool keeps its red: at full brightness the lit middle went pink-grey
    _rm = node(m, "ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY")
    next(i for i in _rm.inputs if i.name == "Factor" and i.type == "VALUE").default_value = 1.0
    L(m, _rt.outputs["Color"], next(i for i in _rm.inputs if i.name == "A" and i.type == "RGBA"))
    _k = float(ARGS["rugmul"])
    next(i for i in _rm.inputs if i.name == "B" and i.type == "RGBA").default_value = (_k, _k, _k, 1.0)
    L(m, next(o for o in _rm.outputs if o.type == "RGBA"), p.inputs["Base Color"])
else:
    L(m, _rt.outputs["Color"], p.inputs["Base Color"])
nm = node(m, "ShaderNodeNormalMap")
nm.inputs["Strength"].default_value = 0.35        # the knot relief is sub-pixel here: at full strength it only adds noise
L(m, image(m, os.path.join(RUG, "normal.png"), coords(m, "UV"), "Non-Color").outputs["Color"], nm.inputs["Color"])
L(m, nm.outputs["Normal"], p.inputs["Normal"])
M["rug"] = m
m, p = P("booth_cloth", Roughness=0.85, Sheen_Weight=0.8)
L(m, image(m, os.path.join(RUG, "albedo.png"), coords(m, scale=(0.55,) * 3), box=True).outputs["Color"], p.inputs["Base Color"])
M["cloth"] = m
# the booth's kilim: bands drawn as vectors (kilim_tex.py), one tile per metre, box-projected on the body
m, p = P("booth_kilim", Roughness=0.72, Sheen_Weight=0.5)
_v = coords(m)
L(m, image(m, os.path.join(HERE, "kilim_col.png"), _v, box=True).outputs["Color"], p.inputs["Base Color"])
bump(m, p, image(m, os.path.join(HERE, "kilim_h.png"), _v, "Non-Color", box=True).outputs["Color"], 0.3, 0.003)
M["kilim"] = m
# DJ gear: anthracite bodies with a soft coat, matte knobs, LEDs and displays
M["cdj"] = P("cdj", Base_Color=(0.028, 0.028, 0.03), Roughness=0.32, Coat_Weight=0.5, Coat_Roughness=0.18)[0]
M["cdj_matte"] = P("cdj_matte", Base_Color=(0.06, 0.06, 0.063), Roughness=0.65)[0]
M["platter"] = P("platter", Base_Color=(0.02, 0.02, 0.022), Roughness=0.28, Coat_Weight=0.7, Coat_Roughness=0.08)[0]
M["led_blue"] = P("led_blue", Base_Color=(0.2, 0.6, 1.0), Emission_Color=(0.3, 0.65, 1.0), Emission_Strength=16.0)[0]
M["led_green"] = P("led_green", Base_Color=(0.2, 1.0, 0.4), Emission_Color=(0.25, 1.0, 0.4), Emission_Strength=12.0)[0]
M["led_amber"] = P("led_amber", Base_Color=(1.0, 0.6, 0.2), Emission_Color=(1.0, 0.62, 0.15), Emission_Strength=12.0)[0]
M["led_white"] = P("led_white", Base_Color=(1, 1, 1), Emission_Color=(1.0, 0.95, 0.9), Emission_Strength=9.0)[0]
M["led_white_dim"] = P("led_white_dim", Base_Color=(1, 1, 1), Emission_Color=(1.0, 0.95, 0.9), Emission_Strength=2.0)[0]
M["led_strip"] = P("led_strip", Base_Color=(1, 0.1, 0.05), Emission_Color=(1.0, 0.1, 0.05), Emission_Strength=9.0)[0]
M["pads"] = [P(f"pad{i}", Base_Color=c, Emission_Color=c, Emission_Strength=8.0)[0] for i, c in enumerate(
    ((0.2, 0.9, 1.0), (1.0, 0.2, 0.75), (0.3, 1.0, 0.4), (1.0, 0.7, 0.2), (0.35, 0.4, 1.0), (1.0, 0.15, 0.1), (1.0, 1.0, 1.0), (0.7, 0.3, 1.0)))]
for _nm, _f, _s in (("cdj_screen", "cdj_screen.png", 5.0), ("jog_screen", "jog_screen.png", 4.0)):
    m, p = P(_nm, Base_Color=(0, 0, 0), Roughness=0.2)
    t = image(m, os.path.join(HERE, _f), coords(m, "Generated"))
    t.extension = "EXTEND"
    L(m, t.outputs["Color"], p.inputs["Emission Color"])
    p.inputs["Emission Strength"].default_value = _s
    M[_nm] = m
m, p = P("speaker_grille", Base_Color=(0.02, 0.02, 0.022), Roughness=0.8)
w = node(m, "ShaderNodeTexWave", Scale=180.0)
L(m, coords(m), w.inputs["Vector"])
bump(m, p, w.outputs["Fac"], 0.2, 0.002)
M["grille"] = m
for i, c in enumerate(((0.85, 0.04, 0.05), (0.05, 0.55, 0.22), (0.95, 0.62, 0.1), (0.1, 0.25, 0.8))):
    M[f"tea{i}"] = P(f"tea{i}", Base_Color=c, Transmission_Weight=1.0, Roughness=0.02, IOR=1.5)[0]
M["terracotta"] = P("terracotta", Base_Color=(0.45, 0.13, 0.06), Roughness=0.8)[0]
m, p = P("agave", Base_Color=(0.07, 0.18, 0.09), Roughness=0.5, Coat_Weight=0.3)
M["agave"] = m


# ================================================================ geometry helpers
def link(ob):
    sc.collection.objects.link(ob)
    return ob


def finish(ob, bevel=0.0, seg=3, smooth_angle=30):
    if bevel:
        md = ob.modifiers.new("bevel", "BEVEL")
        md.width, md.segments, md.limit_method, md.harden_normals = bevel, seg, "ANGLE", True
    if ob.type == "MESH":
        ob.data.shade_smooth()
        ob.data.set_sharp_from_angle(angle=math.radians(smooth_angle))
    return ob


def box(name, size, loc, mat, bevel=0.0, rot=(0, 0, 0)):
    me = bpy.data.meshes.new(name)
    sx, sy, sz = (s / 2 for s in size)
    me.from_pydata([(-sx, -sy, -sz), (sx, -sy, -sz), (sx, sy, -sz), (-sx, sy, -sz), (-sx, -sy, sz), (sx, -sy, sz), (sx, sy, sz), (-sx, sy, sz)], [],
                   [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)])
    me.materials.append(mat)
    ob = link(bpy.data.objects.new(name, me))
    ob.location, ob.rotation_euler = loc, rot
    return finish(ob, bevel)


def mesh_ob(name, verts, faces, mat, loc=(0, 0, 0), smooth=40):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.validate()
    me.materials.append(mat)
    ob = link(bpy.data.objects.new(name, me))
    ob.location = loc
    return finish(ob, smooth_angle=smooth)


def lathe(name, profile, mat, loc, seg=48, smooth=60):
    """Surface of revolution of a (r, z) profile about Z."""
    verts, faces = [], []
    n = len(profile)
    for i in range(seg):
        a = 2 * math.pi * i / seg
        verts += [(r * math.cos(a), r * math.sin(a), z) for r, z in profile]
    for i in range(seg):
        j = (i + 1) % seg
        for k in range(n - 1):
            faces.append((i * n + k, j * n + k, j * n + k + 1, i * n + k + 1))
    return mesh_ob(name, verts, faces, mat, loc, smooth)


def cyl(name, r, h, loc, mat, rot=(0, 0, 0), verts=48, bevel=0.0):
    ob = lathe(name, [(0, -h / 2), (r, -h / 2), (r, h / 2), (0, h / 2)], mat, (0, 0, 0), seg=verts, smooth=30)
    ob.location, ob.rotation_euler = loc, rot
    return finish(ob, bevel) if bevel else ob


def torus(name, R, r, loc, mat, rot=(0, 0, 0), seg=48, mseg=12, arc=2 * math.pi):
    verts, faces = [], []
    closed = arc >= 2 * math.pi - 1e-6
    n = seg if closed else seg + 1
    for i in range(n):
        a = arc * i / seg
        for k in range(mseg):
            b = 2 * math.pi * k / mseg
            verts.append(((R + r * math.cos(b)) * math.cos(a), (R + r * math.cos(b)) * math.sin(a), r * math.sin(b)))
    for i in range(seg):
        j = (i + 1) % n if closed else i + 1
        for k in range(mseg):
            faces.append((i * mseg + k, j * mseg + k, j * mseg + (k + 1) % mseg, i * mseg + (k + 1) % mseg))
    ob = mesh_ob(name, verts, faces, mat, loc, 80)
    ob.rotation_euler = rot
    return ob


def star_pts(R, rot=22.5, inner=None):
    ri = inner if inner else R * math.cos(math.radians(45)) / math.cos(math.radians(22.5))
    return [((R if k % 2 == 0 else ri) * math.cos(math.radians(22.5 * k + rot)),
             (R if k % 2 == 0 else ri) * math.sin(math.radians(22.5 * k + rot))) for k in range(16)]


def curve(name, polys, extrude=0.0, bevel=0.0, mat=None, fill="BOTH", res=3):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "2D" if fill != "NONE" else "3D"
    if fill != "NONE":
        cu.fill_mode = fill
    cu.extrude, cu.bevel_depth, cu.bevel_resolution = extrude, bevel, res
    for pts in polys:
        sp = cu.splines.new("POLY")
        sp.points.add(len(pts) - 1)
        for pt, (x, y) in zip(sp.points, pts):
            pt.co = (x, y, 0, 1)
        sp.use_cyclic_u = True
    if mat:
        cu.materials.append(mat)
    return link(bpy.data.objects.new(name, cu))


def parent(root, *obs):
    for o in obs:
        o.parent = root
    return obs


def empty(name, loc=(0, 0, 0), rot=(0, 0, 0)):
    e = link(bpy.data.objects.new(name, None))
    e.location, e.rotation_euler = loc, rot
    return e


def light(name, kind, loc, energy, color=(1, 1, 1), size=0.1, target=None, spot=None, blend=0.9):
    lt = bpy.data.lights.new(name, kind)
    lt.energy, lt.color = energy, color
    if kind == "AREA":
        lt.size = size
    else:
        lt.shadow_soft_size = size
    if spot:
        lt.spot_size, lt.spot_blend = math.radians(spot), blend
    ob = link(bpy.data.objects.new(name, lt))
    ob.location = loc
    ob.visible_camera = False          # a lamp is seen through what it lights, never as a floating quad
    if target is not None:
        ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return ob


# ================================================================ room shell
grp("floor", box("floor", (ROOM + 6, ROOM + 6, 0.2), (ROOM / 2 + 2.6, ROOM / 2 - 2.6, -0.1), M["floor"]))
# walls run on past the old frame, so a panoramic frame has room on both sides instead of void
XR = float(ARGS.get("wall_r", ROOM + 0.2))      # right end of the back wall
YL = float(ARGS.get("wall_l", 0.0))             # near end of the left wall (negative: it comes towards the camera)
wall_back = grp("wall_back", box("wall_back", (XR + 0.2, 0.3, H), ((XR - 0.2) / 2, ROOM + 0.15, H / 2), M["plaster"]))
zel = grp("wall_back", box("zellige", (XR - 0.2, 0.04, 1.15), ((XR - 0.2) / 2, ROOM - 0.02, 0.575), M["zellige"]))
zel_cap = grp("wall_back", box("zellige_cap", (XR - 0.2, 0.08, 0.06), ((XR - 0.2) / 2, ROOM - 0.04, 1.18), M["brass"], bevel=0.01))
GB0, GB1, GBZ = 0.9, 5.7, 3.0
box("wall_left_a", (0.3, GB0 - YL, H), (-0.15, (GB0 + YL) / 2, H / 2), M["plaster"])
box("wall_left_b", (0.3, ROOM - GB1, H), (-0.15, (GB1 + ROOM) / 2, H / 2), M["plaster"])
box("wall_left_top", (0.3, GB1 - GB0, H - GBZ), (-0.15, (GB0 + GB1) / 2, (GBZ + H) / 2), M["plaster"])
box("backlight", (0.02, GB1 - GB0, GBZ), (-0.6, (GB0 + GB1) / 2, GBZ / 2), M["backlight"])
box("backbox", (0.05, GB1 - GB0 + 0.6, GBZ + 0.4), (-0.75, (GB0 + GB1) / 2, GBZ / 2), M["black"])
CELL = 0.3
blk = box("glass_block", (0.12, CELL - 0.012, CELL - 0.012), (-0.06, GB0 + CELL / 2, CELL / 2), M["glassblock"], bevel=0.025)
for ax, cnt in (((0, 1 + 0.012 / (CELL - 0.012), 0), int((GB1 - GB0) / CELL)), ((0, 0, 1 + 0.012 / (CELL - 0.012)), int(GBZ / CELL))):
    a = blk.modifiers.new("arr", "ARRAY")
    a.count, a.relative_offset_displace = cnt, ax
grp("glasswall", blk)
box("glass_frame", (0.14, GB1 - GB0 + 0.06, 0.06), (-0.06, (GB0 + GB1) / 2, GBZ + 0.03), M["brass"], bevel=0.008)

# the red kufi neon, mounted on brass stand-offs
d = re.search(r'd="([^"]+)"', open(SVG).read()).group(1)
polys = [np.array(p, float) for p in (re.findall(r"([\d.]+) ([\d.]+)", s_) for s_ in d.split("Z")) if len(p) >= 3]
NW, NZ = 2.5, 1.85
k = NW / 2906
neon = curve("neon", [[(x * k - NW / 2, (980 - y) * k) for x, y in p] for p in polys], bevel=0.012, mat=M["neon"], fill="NONE")
neon.rotation_euler = (math.radians(90), 0, math.radians(90))
NY = (GB0 + GB1) / 2
neon.location = (0.1, NY, NZ)
grp("neon", neon)
neon.lightgroup = "neon"
for dy in (-1.1, -0.35, 0.4, 1.1):
    cyl("standoff", 0.008, 0.1, (0.05, NY + dy, NZ + 0.3), M["brass"], rot=(0, math.radians(90), 0), verts=10)

# ================================================================ DJ zone: booth, gear, speakers, ring light, records
BX, BY = 1.1, 3.3
BL, BD, BH = 2.6, 0.95, 1.0                      # the console: a real booth, longer and deeper than the old table
grp("booth", box("booth", (BD, BL, BH - 0.03), (BX, BY, (BH - 0.03) / 2), M["kilim"], bevel=0.02))
grp("booth", box("booth_band", (BD + 0.04, BL + 0.04, 0.03), (BX, BY, BH - 0.015), M["brass"], bevel=0.006))
grp("booth", box("booth_top", (BD + 0.08, BL + 0.08, 0.04), (BX, BY, BH + 0.02), M["gloss"], bevel=0.012))
BT = BH + 0.04                                   # the top's surface, where the gear stands
# a red LED line along the top's front edge, the club's colour on the booth
grp("booth", box("booth_led", (0.006, BL - 0.08, 0.008), (BX + BD / 2 + 0.041, BY, BH + 0.004), M["led_strip"]))


def sloped(name, W2, D2, mat):
    """A unit body whose top rises from 0.075 at the DJ's side (-x) to 0.105 at the far edge, the way players and
    mixers do; returns the body, a function giving the top's height at a local x, and the top's tilt."""
    body = mesh_ob(name, [(-D2, -W2, 0), (D2, -W2, 0), (D2, W2, 0), (-D2, W2, 0),
                          (-D2, -W2, 0.075), (D2, -W2, 0.105), (D2, W2, 0.105), (-D2, W2, 0.075)],
                   [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], mat)
    finish(body, 0.006)
    return body, (lambda px: 0.075 + (px + D2) / (2 * D2) * 0.03), (0, -math.atan2(0.03, 2 * D2), 0)


def cdj(x, y):
    """A pro media player at the booth's scale: the platter with its LED ring and centre display, the big display
    at the far edge, eight colour pads, play and cue, the pitch fader, the browse knob."""
    root = empty("cdj", (x, y, BT))
    body, top, rot = sloped("cdj_body", 0.22, 0.21, M["cdj"])
    parts = [body]
    jx, jz = -0.02, top(-0.02)
    parts += [cyl("jog", 0.105, 0.012, (jx, 0, jz + 0.005), M["platter"], rot=rot, bevel=0.003),
              torus("jog_rim", 0.105, 0.005, (jx, 0, jz + 0.011), M["silver"], rot=rot, seg=48, mseg=8),
              torus("jog_led", 0.074, 0.0025, (jx, 0, jz + 0.0125), M["led_blue"], rot=rot, seg=48, mseg=6),
              cyl("jog_ctr", 0.05, 0.004, (jx, 0, jz + 0.0135), M["jog_screen"], rot=rot, verts=32)]
    sx = 0.135
    parts.append(box("cdj_screen_frame", (0.1, 0.205, 0.012), (sx, 0, top(sx) + 0.006), M["cdj_matte"], rot=rot, bevel=0.003))
    parts.append(box("cdj_screen", (0.085, 0.19, 0.004), (sx, 0, top(sx) + 0.0125), M["cdj_screen"], rot=rot))
    for i in range(8):                            # hot-cue pads along the DJ's edge
        parts.append(box("pad", (0.016, 0.02, 0.004), (-0.17, -0.19 + i * 0.027, top(-0.17) + 0.003), M["pads"][i], rot=rot))
    parts.append(cyl("play", 0.017, 0.006, (-0.165, 0.07, top(-0.165) + 0.004), M["led_green"], rot=rot, verts=20))
    parts.append(cyl("cue", 0.017, 0.006, (-0.165, 0.12, top(-0.165) + 0.004), M["led_amber"], rot=rot, verts=20))
    parts.append(box("pitch_slot", (0.17, 0.006, 0.002), (-0.03, 0.19, top(-0.03) + 0.002), M["rubber"], rot=rot))
    parts.append(box("pitch", (0.022, 0.014, 0.012), (-0.01, 0.19, top(-0.01) + 0.007), M["alu"], rot=rot, bevel=0.002))
    for i in range(6):                            # the buttons by the display
        parts.append(cyl("btn", 0.005, 0.004, (0.07, -0.16 + i * 0.03, top(0.07) + 0.003), M["led_white"], rot=rot, verts=10))
    parts.append(cyl("browse", 0.014, 0.012, (0.165, 0.16, top(0.165) + 0.006), M["alu"], rot=rot, verts=20))
    parent(root, *parts)
    return root


def mixer(x, y):
    """A four-channel club mixer: channel faders, EQ columns, VU strips, the crossfader, master knobs at the ends."""
    root = empty("mixer", (x, y, BT))
    body, top, rot = sloped("mixer_body", 0.18, 0.21, M["cdj"])
    parts = [body]
    for i in range(4):
        yy = -0.105 + i * 0.07
        parts.append(box("fader_slot", (0.11, 0.006, 0.002), (-0.1, yy, top(-0.1) + 0.002), M["rubber"], rot=rot))
        fx = -0.1 + 0.035 * math.sin(i * 1.7 + 0.4)
        parts.append(box("fader", (0.014, 0.024, 0.016), (fx, yy, top(fx) + 0.009), M["alu"], rot=rot, bevel=0.002))
        for j in range(4):
            kx = -0.02 + j * 0.05
            parts.append(cyl("knob", 0.011, 0.016, (kx, yy, top(kx) + 0.008), M["cdj_matte"], rot=rot, verts=16))
            parts.append(box("knob_mark", (0.012, 0.002, 0.002), (kx, yy, top(kx) + 0.017), M["led_white_dim"], rot=rot))
        vx = 0.18                                 # VU: green, amber, a red dot
        parts.append(box("vu_g", (0.03, 0.006, 0.003), (vx - 0.012, yy + 0.022, top(vx) + 0.003), M["led_green"], rot=rot))
        parts.append(box("vu_a", (0.012, 0.006, 0.003), (vx + 0.011, yy + 0.022, top(vx) + 0.003), M["led_amber"], rot=rot))
        parts.append(box("vu_r", (0.005, 0.006, 0.003), (vx + 0.021, yy + 0.022, top(vx) + 0.003), M["led_red"], rot=rot))
    parts.append(box("xfader_slot", (0.006, 0.12, 0.002), (-0.185, 0, top(-0.185) + 0.002), M["rubber"], rot=rot))
    parts.append(box("xfader", (0.024, 0.014, 0.016), (-0.185, 0.02, top(-0.185) + 0.009), M["alu"], rot=rot, bevel=0.002))
    for yy in (-0.155, 0.155):
        for kx in (0.06, 0.12):
            parts.append(cyl("knob", 0.013, 0.018, (kx, yy, top(kx) + 0.009), M["cdj_matte"], rot=rot, verts=16))
    parent(root, *parts)
    return root


GX = BX + 0.03                                   # the gear a little forward on the top: room for the DJ's hands behind
grp("booth", cdj(GX, BY - 0.56), mixer(GX, BY), cdj(GX, BY + 0.56))
# headphones resting on the booth's near end
hp = empty("headphones", (BX + 0.14, BY - 1.06, BT + 0.01), (0, 0, math.radians(25)))
parent(hp, torus("hp_band", 0.09, 0.008, (0, 0, 0.0), M["black"], rot=(math.radians(90), 0, 0), arc=math.pi, seg=24, mseg=8),
       cyl("hp_cup", 0.045, 0.035, (0.09, 0, 0.0), M["black"], rot=(math.radians(90), 0, 0), bevel=0.01),
       cyl("hp_cup", 0.045, 0.035, (-0.09, 0, 0.0), M["black"], rot=(math.radians(90), 0, 0), bevel=0.01))
hp.rotation_euler = (math.radians(-80), 0, math.radians(25))
grp("booth", hp)


def speaker(x, y, h=1.3):
    root = empty("speaker", (x, y, 0))
    k = h / 1.5
    parts = [box("spk_box", (0.6, 0.6, h), (0, 0, h / 2), M["black"], bevel=0.02),
             box("spk_frame", (0.02, 0.56, h - 0.1), (0.3, 0, h / 2), M["cdj_matte"], bevel=0.006),
             box("spk_grille", (0.012, 0.5, h - 0.16), (0.306, 0, h / 2), M["grille"])]
    for z, r in ((0.42 * k, 0.2), (1.02 * k, 0.12)):
        parts.append(cyl("cone", r, 0.03, (0.31, 0, z), M["gloss"], rot=(0, math.radians(90), 0), bevel=0.004))
        parts.append(torus("cone_rim", r, 0.01, (0.32, 0, z), M["silver"], rot=(0, math.radians(90), 0), seg=40, mseg=8))
    parts.append(cyl("tweeter", 0.04, 0.02, (0.31, 0, 1.32 * k), M["silver"], rot=(0, math.radians(90), 0), verts=24))
    parts.append(cyl("spk_led", 0.006, 0.006, (0.315, 0.22, 0.08), M["led_blue"], rot=(0, math.radians(90), 0), verts=10))
    parts.append(cyl("port", 0.045, 0.02, (0.31, -0.18, 0.1), M["rubber"], rot=(0, math.radians(90), 0), verts=24))
    parent(root, *parts)
    return root


# both at the same distance from the glass wall and the same height, flanking the booth (dj_place2.py searched the
# pair that covers nothing from the camera: the right one must clear the booth's far end and stay under the ball)
SPX, SPL, SPR, SPH = (float(v) for v in ARGS.get("spk", "1.2,1.25,5.7,1.25").split(","))
grp("speakers", speaker(SPX, SPL, SPH), speaker(SPX, SPR, SPH))

# ring light on a short stand at the booth's far end, the way it sits in the club's photos
rl = empty("ringlight", (BX - 0.1, BY + 1.06, BT), (0, 0, math.radians(-30)))
parent(rl, cyl("rl_base", 0.07, 0.02, (0, 0, 0.01), M["black"], verts=20),
       cyl("rl_mast", 0.008, 0.42, (0, 0, 0.22), M["black"], verts=10),
       torus("ring_light", 0.15, 0.016, (0, 0, 0.58), M["ring"], rot=(0, math.radians(90), 0), seg=40, mseg=10),
       box("phone", (0.008, 0.07, 0.14), (0, 0, 0.58), M["gloss"]))
grp("booth", rl)          # it stands on the booth, like the headphones

# record crates, the sleeves are the club's own photos
sleeves = sorted(glob.glob(FOTOS + "/*/0[2-6].jpg"))[:12]
CRX, CRY = (float(v) for v in ARGS.get("crates", "1.2,0.25").split(","))
for c, (cx, cy) in enumerate(((CRX, CRY), (CRX + 0.5, CRY))):
    crate = box("crate", (0.42, 0.42, 0.32), (cx, cy, 0.16), M["brass"] if c else M["black"], bevel=0.01)
    grp("records", crate)
    for i in range(6):
        m, p = P(f"sleeve{c}{i}", Roughness=0.5)
        L(m, image(m, sleeves[(c * 6 + i) % len(sleeves)], coords(m, "Generated")).outputs["Color"], p.inputs["Base Color"])
        sl = box("sleeve", (0.31, 0.012, 0.31), (cx, cy - 0.14 + i * 0.052, 0.36), m, rot=(math.radians(-14), 0, 0))
        grp("records", sl)

# ================================================================ centre: the rug on the floor and the mirror piece above it
# placed by place.py: the largest rug nothing covers from the camera, with air around every piece
RX, RY = float(ARGS.get("rx", 2.70)), float(ARGS.get("ry", 4.20))
RW = float(ARGS.get("rw", 3.4))
RD = RW * 1600 / 3360
bpy.ops.mesh.primitive_plane_add(size=1, location=(RX, RY, 0.012))
rug = bpy.context.active_object
rug.name = "rug"
for v in rug.data.vertices:          # flat on the floor: the old flying rug floated and waved over everything
    v.co.x, v.co.y = v.co.x * RW, v.co.y * RD
rug.rotation_euler = (0, 0, math.radians(90))
rug.data.materials.append(M["rug"])
sol = rug.modifiers.new("solid", "SOLIDIFY")
sol.thickness = 0.01
finish(rug)
# wool fringes on the two short ends, lying on the floor (rug local x -> world: rotated 90 deg about z)
M["fringe"] = P("fringe", Base_Color=(0.78, 0.7, 0.56), Roughness=0.85, Sheen_Weight=0.8)[0]
fr_bm = bmesh.new()
_rng = np.random.default_rng(4)
for end in (-1, 1):
    for ly in np.arange(-RD / 2 + 0.025, RD / 2 - 0.02, 0.022):
        ln = 0.07 + _rng.uniform(-0.012, 0.012)
        lx0, lx1 = end * RW / 2, end * (RW / 2 + ln)
        tilt = _rng.uniform(-0.006, 0.006)
        a, b = Vector((RX - ly, RY + lx0, 0.004)), Vector((RX - ly - tilt, RY + lx1, 0.003))
        d = (b - a)
        m_ = Matrix.Translation((a + b) / 2) @ d.to_track_quat("Z", "Y").to_matrix().to_4x4()
        bmesh.ops.create_cone(fr_bm, cap_ends=True, segments=5, radius1=0.0032, radius2=0.0026, depth=d.length, matrix=m_)
fr_me = bpy.data.meshes.new("rug_fringe")
fr_bm.to_mesh(fr_me)
fr_bm.free()
fr_me.materials.append(M["fringe"])
fringe = link(bpy.data.objects.new("rug_fringe", fr_me))
grp("rug", rug, fringe)

MM = Vector((2.75, float(ARGS.get("mmy", 4.25)), float(ARGS.get("mmz", 3.3))))   # over the rug (place.py: it covers nothing)
BOLA = ARGS.get("bola", "clasica")
if BOLA == "estrella":
    mm = curve("mirror_medal", [star_pts(0.54)], extrude=0.08, bevel=0.02, mat=M["mirror"])
    mm.rotation_euler = (math.radians(90), 0, math.radians(32))
    mm.location = MM
    mm_rim = curve("mirror_rim", [star_pts(0.54)], bevel=0.016, mat=M["brass"], fill="NONE")
    mm_rim.rotation_euler, mm_rim.location = mm.rotation_euler, MM
    grp("mirror", mm, mm_rim, cyl("mm_chain", 0.006, 1.6, (MM.x, MM.y, MM.z + 0.6 + 0.8), M["brass"], verts=8))
else:                                 # one of the options in bolas.py, built at the same point
    sys.path.insert(0, HERE)
    import bolas
    importlib.reload(bolas)
    bolas.GOBO_IMAGE = os.path.join(HERE, "gobo12.png")      # 12-fold dots: a 30 deg turn closes the loop
    bolas.SYM = 12
    _before = set(bpy.data.objects)
    bolas.BOLAS[BOLA]("bola_" + BOLA, tuple(MM), **({"R": float(ARGS["bolar"])} if "bolar" in ARGS else {}))
    _new = [o for o in bpy.data.objects if o not in _before]
    for o in _new:
        if o.type == "LIGHT":
            o.lightgroup = "disco"
        if o.type == "LIGHT" and o.data.type == "POINT" and o.data.use_nodes:
            o.data.energy *= float(ARGS.get("dots", 3.0))     # the walls are 2-4 m away here, 1 m in the preview
    mm = next(o for o in _new if o.type in ("MESH", "CURVE") and "chain" not in o.name)
    grp("mirror", *[o for o in _new if o.type in ("MESH", "CURVE", "EMPTY") and o.parent is None])
light("mm_spot", "SPOT", (6.6, 1.0, 5.5), float(ARGS.get("mmspot", 260)), (1, 0.92, 0.88), size=0.02, target=MM, spot=10).lightgroup = "disco"

# ================================================================ back wall: gallery, sconces, the arch, the vitrine
def framed(path, cx, cz, w):
    img = bpy.data.images.load(path, check_existing=True)
    hgt = w * img.size[1] / img.size[0]
    fr = box("frame", (w + 0.1, 0.05, hgt + 0.1), (cx, ROOM - 0.03, cz), M["brass"], bevel=0.012)
    mat_ = box("passe", (w + 0.04, 0.05, hgt + 0.04), (cx, ROOM - 0.04, cz), M["black"])
    m, p = P("photo_" + os.path.basename(os.path.dirname(path)) + os.path.basename(path), Roughness=0.3)
    t = image(m, path, coords(m, "UV"))
    L(m, t.outputs["Color"], p.inputs["Base Color"])
    L(m, t.outputs["Color"], p.inputs["Emission Color"])
    p.inputs["Emission Strength"].default_value = 0.5
    bpy.ops.mesh.primitive_plane_add(size=1, location=(cx, ROOM - 0.07, cz), rotation=(math.radians(90), 0, 0))
    pl = bpy.context.active_object
    pl.scale = (w, hgt, 1)
    pl.data.materials.append(m)
    grp("gallery", fr, mat_, pl)
    return hgt


GZ = float(ARGS.get("gz", 1.95))     # 1.95: at 1.8 the vitrine's corner stood in front of the third photo
_hs = [framed(path, cx, GZ, 0.85) for path, cx in ((f"{FOTOS}/2025-07-18/01.jpg", 1.15), (f"{FOTOS}/2025-09-05/07.jpg", 2.15),
                                                   (f"{FOTOS}/2025-10-10/02.jpg", 3.15))]


def sconce(x, z):
    root = empty("sconce", (x, ROOM - 0.02, z))
    back = curve("sconce_back", [star_pts(0.13)], extrude=0.012, mat=M["brass"])
    back.rotation_euler = (math.radians(90), 0, 0)
    glow = curve("sconce_glow", [star_pts(0.085)], extrude=0.03, mat=M["lantern"])
    glow.rotation_euler, glow.location = (math.radians(90), 0, 0), (0, -0.035, 0)
    parent(root, back, glow)
    light("sconce_light", "POINT", (x, ROOM - 0.25, z), 12, (1.0, 0.35, 0.12), size=0.05)
    grp("sconces", root)


for x in (0.45, 3.85):     # flanking the gallery at the photos' height: between the frames they covered their corners
    sconce(x, GZ)


def arch_pts(w, h, n=56):
    r = 0.6 * w
    dd = math.acos(w / (2 * r))
    cy = h - r
    ys = cy - r * math.sin(dd)
    pts = [(-w / 2, 0.0), (-w / 2, ys)]
    pts += [(r * math.cos(a), cy + r * math.sin(a)) for a in np.linspace(math.pi + dd, -dd, n)[1:-1]]
    return pts + [(w / 2, ys), (w / 2, 0.0)]


AX, AW, AH = 5.45, 1.15, 2.45
inner = arch_pts(AW, AH)
outer = arch_pts(AW + 0.36, AH + 0.2)
frame_ = curve("arch_frame", [outer, inner[::-1]], extrude=0.03, mat=M["zellige_s"])
frame_.rotation_euler, frame_.location = (math.radians(90), 0, 0), (AX, ROOM - 0.05, 0)
bead = curve("arch_bead", [inner], bevel=0.022, mat=M["brass"], fill="NONE")
bead.rotation_euler, bead.location = (math.radians(90), 0, 0), (AX, ROOM - 0.085, 0)
bead2 = curve("arch_bead2", [outer], bevel=0.016, mat=M["brass"], fill="NONE")
bead2.rotation_euler, bead2.location = (math.radians(90), 0, 0), (AX, ROOM - 0.085, 0)
grp("arch", frame_, bead, bead2)
# the doorway is open: the arch is cut out of the wall and its zellige, and beyond it lies another room, dark,
# lit only by a lamp out of sight; its floor and the near side of its wall catch a little warm light
_cut = [(x, -0.1 if z <= 0.0 else z) for x, z in inner]
_n = len(_cut)
cutter = mesh_ob("arch_cutter", [(AX + x, ROOM - 0.3, z) for x, z in _cut] + [(AX + x, ROOM + 0.6, z) for x, z in _cut],
                 [tuple(range(_n))[::-1], tuple(range(_n, 2 * _n))] + [(i, (i + 1) % _n, _n + (i + 1) % _n, _n + i) for i in range(_n)],
                 M["black"])
cutter.hide_render = cutter.hide_viewport = True
for ob_ in (wall_back, zel, zel_cap):
    bo = ob_.modifiers.new("doorway", "BOOLEAN")
    bo.operation, bo.solver, bo.object = "DIFFERENCE", "EXACT", cutter
m, p = P("plaster_dark", Base_Color=(0.03, 0.006, 0.005), Roughness=0.6)
bump(m, p, noise(m, coords(m), 5.0).outputs["Fac"], 0.12)
M["plaster_dark"] = m
# beyond the wall: only what the arch frames (nothing here shows over the wall top or past its end)
box("next_wall", (0.2, 1.6, 1.5), (AX - 2.05, ROOM + 1.1, 0.75), M["plaster_dark"])
box("next_floor", (4.4, 3.0, 0.2), (AX - 0.6, ROOM + 1.5, -0.1), M["floor"])
light("next_lamp", "AREA", (AX - 0.2, ROOM + 1.6, 1.1), float(ARGS.get("next", 14.0)), (1.0, 0.32, 0.1), size=0.6, target=(AX - 1.9, ROOM + 1.0, 0.3))
# a bead curtain across the doorway
M["bead"] = metal("bead", (0.55, 0.06, 0.04), 0.22)
for i in range(9):            # sparse, so the dark room behind reads through it
    x = -AW / 2 + 0.09 + i * (AW - 0.18) / 8
    top = max(z for (xx, z) in inner if abs(xx - x) < 0.08) - 0.05
    n = int(top / 0.085)
    s_ = bpy.data.meshes.new("strand")
    bm = bmesh.new()
    for j in range(n):
        bmesh.ops.create_uvsphere(bm, u_segments=8, v_segments=5, radius=0.012,
                                  matrix=Matrix.Translation((AX + x, ROOM - 0.12, top - j * 0.085)))
    bm.to_mesh(s_)
    bm.free()
    s_.materials.append(M["bead"])
    grp("arch", link(bpy.data.objects.new("strand", s_)))
# the arch's red light washes the frame and the beads from the side, not into the next room
light("arch_light", "AREA", (AX + 0.9, ROOM - 0.7, 1.6), float(ARGS.get("archl", 14)), (1.0, 0.1, 0.05), size=1.0, target=(AX, ROOM - 0.05, 1.2))

# the medal on its plinth under a spot, between the gallery and the arch. No glass box: lit from above it read as
# a glowing panel, and the medal inside was seen on edge. Now it faces the camera, bigger, on a brass stand.
VX, VY = 4.36, 6.4
MEDAL_IMG = ARGS.get("medal", "Z:/home/ddev/www/barullo/bocetos/disenos/logo/estilos/oro-girih-rubi/medalla.png")
m, p = P("medal", Metallic=0.7, Roughness=0.22, Coat_Weight=0.8, Coat_Roughness=0.1)
t = image(m, MEDAL_IMG, coords(m, "UV"))
t.extension = "CLIP"
L(m, t.outputs["Color"], p.inputs["Base Color"])
L(m, t.outputs["Alpha"], p.inputs["Alpha"])
M["medal"] = m
vit = [box("plinth", (0.5, 0.5, 1.0), (VX, VY, 0.5), M["gloss"], bevel=0.01),
       box("plinth_cap", (0.56, 0.56, 0.04), (VX, VY, 1.02), M["brass"], bevel=0.008)]
MR, MZ = 0.27, 1.38
_dir = Vector((1.0, -0.85, 0.82)).normalized()           # towards the camera
_rot = _dir.to_track_quat("Z", "Y").to_euler()
bpy.ops.mesh.primitive_plane_add(size=2 * MR, location=(VX, VY, MZ), rotation=_rot)
med = bpy.context.active_object
med.name = "medal"
med.data.materials.append(M["medal"])
_back = Vector((VX, VY, MZ)) - _dir * 0.012
post = cyl("medal_post", 0.012, 0.22, (VX, VY, 1.15), M["brass"], verts=12)
strut = cyl("medal_strut", 0.008, (_back - Vector((VX, VY, 1.26))).length, (Vector((VX, VY, 1.26)) + _back) / 2, M["brass"], verts=10)
strut.rotation_euler = (_back - Vector((VX, VY, 1.26))).to_track_quat("Z", "Y").to_euler()
grp("vitrine", *vit, med, post, strut)
light("vitrine_spot", "SPOT", (VX + 0.6, VY - 1.2, 2.6), 90, (1, 0.95, 0.9), size=0.05, target=(VX, VY, MZ), spot=14)

# ================================================================ lounge: poufs + brass tea tray
def pouf(x, y, mat):
    prof = [(0, 0), (0.25, 0.0), (0.32, 0.05), (0.34, 0.16), (0.32, 0.29), (0.24, 0.35), (0, 0.36)]
    return lathe("pouf", prof, mat, (x, y, 0), seg=40, smooth=70)


TX, TY = 3.95, 1.4
grp("lounge", pouf(TX - 0.75, TY + 0.15, M["leather_bone"]), pouf(TX + 0.2, TY - 0.7, M["leather_red"]),
    pouf(TX + 0.75, TY + 0.35, M["leather_black"]))
grp("lounge", cyl("tray", 0.42, 0.025, (TX, TY, 0.46), M["brass_engr"], bevel=0.008),
    torus("tray_rim", 0.42, 0.012, (TX, TY, 0.475), M["brass"], seg=48, mseg=8),
    lathe("tray_stand", [(0.0, 0), (0.16, 0), (0.05, 0.12), (0.035, 0.3), (0.12, 0.45), (0, 0.45)], M["brass"], (TX, TY, 0), seg=8, smooth=20))
pot = lathe("teapot", [(0, 0), (0.07, 0.0), (0.095, 0.05), (0.09, 0.1), (0.05, 0.14), (0.03, 0.16), (0.04, 0.2), (0.012, 0.23), (0, 0.24)],
            M["silver"], (TX - 0.12, TY + 0.08, 0.475), seg=32, smooth=70)
spout = cyl("spout", 0.01, 0.15, (TX - 0.12 + 0.12, TY + 0.08, 0.475 + 0.1), M["silver"], rot=(0, math.radians(55), 0), verts=12)
grp("lounge", pot, spout)
for i in range(4):
    a = math.radians(30 + i * 75)
    grp("lounge", lathe("tea_glass", [(0, 0), (0.03, 0), (0.028, 0.03), (0.036, 0.1), (0.0, 0.1)], M[f"tea{i}"],
                        (TX + 0.24 * math.cos(a), TY + 0.24 * math.sin(a), 0.475), seg=20, smooth=60))

# ================================================================ tickets: the zellige kiosk, Anton neon
KX, KY = 6.4, 3.55        # 3.55: at 3.7 the sign touched the vitrine's foot from the camera
kiosk = empty("kiosk_root", (KX, KY, 0), (0, 0, math.radians(-35)))
kparts = [box("kiosk", (0.6, 1.3, 1.05), (0, 0, 0.525), M["zellige"], bevel=0.01),
          box("kiosk_top", (0.7, 1.4, 0.05), (0, 0, 1.075), M["brass"], bevel=0.01),
          box("kiosk_sign", (0.05, 1.3, 0.42), (-0.2, 0, 1.62), M["black"], bevel=0.012)]   # matte: a gloss panel mirrored the lamp in the middle of the word
for yy in (-0.6, 0.6):
    kparts.append(cyl("kiosk_post", 0.012, 0.56, (-0.2, yy, 1.38), M["brass"], verts=8))
font = bpy.data.fonts.load(ANTON, check_existing=True)
tcu = bpy.data.curves.new("entradas", "FONT")
tcu.body, tcu.font, tcu.size, tcu.extrude = "ENTRADAS", font, 0.26, 0.004
tcu.align_x, tcu.align_y, tcu.space_character = "CENTER", "CENTER", 1.06
tcu.materials.append(M["neon"])
tx = link(bpy.data.objects.new("entradas", tcu))
tx.location, tx.rotation_euler = (-0.17, 0, 1.62), (math.radians(90), 0, math.radians(90))
tx.lightgroup = "entradas"
kparts.append(tx)
for i in range(5):
    tk = box("ticket", (0.16, 0.07, 0.003), (0.05, -0.32 + i * 0.012, 1.104 + i * 0.003), M["leather_bone"])
    tk.rotation_euler = (0, 0, math.radians(8 * i - 15))
    kparts.append(tk)
kparts.append(lathe("kiosk_lamp", [(0, 0), (0.05, 0), (0.012, 0.02), (0.012, 0.22), (0.09, 0.3), (0.0, 0.32)], M["brass"], (0.1, 0.42, 1.1), seg=24))
parent(kiosk, *kparts)
grp("kiosk", kiosk)
light("kiosk_light", "POINT", (KX, KY, 1.5), 15, (1.0, 0.3, 0.1), size=0.1)

# ================================================================ plants: agave in zellige pots
def agave(x, y, scale=1.0, seed=1):
    rng = np.random.default_rng(seed)
    root = empty("plant", (x, y, 0))
    parts = [lathe("pot", [(0, 0), (0.17, 0), (0.22, 0.12), (0.2, 0.36), (0.23, 0.42), (0, 0.42)], M["zellige_s"], (0, 0, 0), seg=40, smooth=60)]
    for i in range(22):
        a = rng.uniform(0, 2 * math.pi)
        tilt = rng.uniform(20, 70)
        ln = rng.uniform(0.35, 0.6) * scale
        leaf = lathe("leaf", [(0, 0), (0.035 * scale, 0.05 * ln), (0.02 * scale, 0.6 * ln), (0, ln)], M["agave"], (0, 0, 0), seg=6, smooth=30)
        leaf.scale = (1, 0.35, 1)
        leaf.rotation_euler = (0, math.radians(tilt), a)
        leaf.location = (0, 0, 0.4)
        parts.append(leaf)
    parent(root, *parts)
    return root


# (no plants: in the back corners they fell right behind the mirror medal or the arch)

# ================================================================ hanging Moroccan lanterns (8-point star columns)
def lantern(name, x, y, z, R=0.2, h=0.42, hanging=True):
    pts = star_pts(R)
    n = len(pts)
    verts = [(0, 0, -0.16)]                                     # bottom point
    verts += [(px * 0.55, py * 0.55, -0.06) for px, py in pts]  # lower ring
    verts += [(px, py, 0.0) for px, py in pts]                  # body bottom
    verts += [(px, py, h) for px, py in pts]                    # body top
    verts += [(px * 0.6, py * 0.6, h + 0.08) for px, py in pts]  # dome
    verts += [(0, 0, h + 0.2)]                                  # top
    faces = [(0, 1 + (i + 1) % n, 1 + i) for i in range(n)]
    for ring in range(4):
        b = 1 + ring * n
        faces += [(b + i, b + (i + 1) % n, b + n + (i + 1) % n, b + n + i) for i in range(n)]
    top = 1 + 4 * n
    b = 1 + 3 * n
    faces += [(b + i, b + (i + 1) % n, top) for i in range(n)]
    root = empty(name, (x, y, z), (0, 0, math.radians(15)))
    body = mesh_ob(name + "_body", verts, faces, M["lantern"], smooth=20)
    rings = []
    for zz, s in ((0.0, 1.0), (h, 1.0)):
        r = curve(name + "_ring", [[(px * s, py * s) for px, py in pts]], bevel=0.008, mat=M["brass"], fill="NONE")
        r.location = (0, 0, zz)
        rings.append(r)
    fin = lathe(name + "_finial", [(0, 0), (0.025, 0.0), (0.012, 0.05), (0.02, 0.08), (0, 0.12)], M["brass"], (0, 0, h + 0.18), seg=12)
    if hanging:
        extra = [cyl(name + "_chain", 0.005, H + 1.5 - z, (0, 0, (H + 1.5 - z) / 2 + h + 0.25), M["brass"], verts=8)]
    else:   # a floor lantern: brass stand and foot
        extra = [cyl(name + "_stand", 0.012, z - 0.16, (0, 0, -(z - 0.16) / 2 - 0.16), M["brass"], verts=10),
                 lathe(name + "_foot", [(0, 0), (0.16, 0), (0.12, 0.03), (0.03, 0.06), (0, 0.06)], M["brass"], (0, 0, -z), seg=24)]
    parent(root, body, fin, *extra, *rings)
    light(name + "_light", "POINT", (x, y, z + h / 2), 22, (1.0, 0.36, 0.1), size=0.08)
    grp("lantern_" + name, root)
    return root


# With the rug on the floor and the ball over it, a hanging lantern only fits right against the ball: the ball is
# the ceiling piece now. Two lanterns stand on the floor where they cover nothing (place.py): a low one in the
# tea corner and a tall one between the kiosk and the doorway.
lantern("l1", 2.9, 0.7, 0.25, R=0.17, h=0.36, hanging=False)
lantern("l2", 6.9, 4.8, 0.95, R=0.17, h=0.36, hanging=False)

# ================================================================ camera, key light, render settings
cam = link(bpy.data.objects.new("cam", bpy.data.cameras.new("cam")))
sc.camera = cam
tgt = Vector(tuple(float(v) for v in ARGS.get("tgt", "3.45,3.75,1.5").split(",")))
if ARGS.get("cam", "ortho") == "persp":
    # «La cabina» (héroe de /agenda, 2026-10-27): the same room through a real lens, from the floor. The camera is
    # placed by hand (campos) and aimed at camtgt; tgt keeps aiming the key light, so the lighting is the home's.
    cam.data.type = "PERSP"
    cam.data.lens = float(ARGS.get("lens", 32))
    cam.data.sensor_width = 36
    cam.data.sensor_fit = "HORIZONTAL" if ARGS.get("fit", "h") == "h" else "VERTICAL"
    cam.location = Vector(tuple(float(v) for v in ARGS["campos"].split(",")))
    camtgt = Vector(tuple(float(v) for v in ARGS.get("camtgt", "1.0,3.35,1.2").split(",")))
    cam.rotation_euler = (camtgt - cam.location).to_track_quat("-Z", "Y").to_euler()
    cam.data.shift_x, cam.data.shift_y = float(ARGS.get("shiftx", 0)), float(ARGS.get("shifty", 0))
    if ARGS.get("dof"):                                 # f-stop: a little depth of field, focused on the gear
        cam.data.dof.use_dof = True
        cam.data.dof.focus_distance = (camtgt - cam.location).length
        cam.data.dof.aperture_fstop = float(ARGS["dof"])
else:
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = float(ARGS.get("ortho", 9.4))
    dirv = Vector((1.0, -0.85, 0.82)).normalized()
    cam.location = tgt + dirv * 30
    cam.rotation_euler = (-dirv).to_track_quat("-Z", "Y").to_euler()
cam.data.clip_end = 100
light("key", "AREA", (6.5, -1.5, 6.5), float(ARGS.get("key", 110)), (1.0, 0.9, 0.85), size=4.0, target=tgt)

W_, H_ = int(ARGS.get("w", 2400)), int(ARGS.get("h", 1500))
ANIM = ARGS.get("anim") == "1"
if ARGS.get("engine", "eevee") == "cycles":
    cfg = bp.PRESETS[ARGS.get("quality", "final")]
    cfg.resolution = (W_, H_)
    cfg.resolution_percentage = int(ARGS.get("pct", 100))
    cfg.samples = int(ARGS.get("samples", 384))
    cfg.adaptive_threshold = float(ARGS.get("thr", 0.008))
    cfg.min_samples = int(ARGS.get("minspp", 32))
    cfg.motion_blur = False
    cfg.denoise = ARGS.get("denoise", "1") == "1"
    cfg.persistent_data = ANIM                 # a still has nothing to keep between frames, and memory is tight
    bp.setup_render(sc, cfg)
    sc.cycles.use_auto_tile = True            # render in tiles cached to disk: the full frame never sits on the GPU at once
    sc.cycles.tile_size = int(ARGS.get("tile", 1024))
    sc.render.filter_size = float(ARGS.get("filter", 1.25))     # 1.5 (the default) softened every edge and texture
    bp.setup_compositor(sc, bp.LensFX(glow_threshold=1.0, glow_strength=0.45, glow_size=0.7, distortion=0.0, dispersion=0.003))
else:
    for eng in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
        try:
            sc.render.engine = eng
            break
        except TypeError:
            pass
    sc.render.resolution_x, sc.render.resolution_y = W_, H_
world = sc.world or bpy.data.worlds.new("w")
sc.world = world
world.use_nodes = True
bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs["Color"].default_value = (0.002, 0.002, 0.003, 1)

# ================================================================ measures: project the scene into the camera
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()


def proj(p):
    v = world_to_camera_view(sc, cam, Vector(p))
    return (v.x, 1 - v.y)


def descendants(o):
    out = [o]
    for c in o.children:
        out += descendants(c)
    return out


def rect(obs):
    xs, ys = [], []
    for o0 in obs:
        for o in descendants(o0):
            if o.type not in ("MESH", "CURVE", "FONT") or "chain" in o.name:
                continue   # chains run up out of frame on purpose
            ev = o.evaluated_get(dg)
            me = ev.to_mesh()
            mw = ev.matrix_world
            co = np.empty(len(me.vertices) * 3)
            me.vertices.foreach_get("co", co)
            for c in co.reshape(-1, 3)[:: max(1, len(me.vertices) // 400)]:
                x, y = proj(mw @ Vector(c))
                xs.append(x)
                ys.append(y)
            ev.to_mesh_clear()
    return (min(xs), min(ys), max(xs), max(ys)) if xs else None


R = {g: rect(obs) for g, obs in GROUPS.items()}


def hulls(obs):
    """Projected convex hull of each top-level object (with its children): what it covers in the frame."""
    from mathutils.geometry import convex_hull_2d
    out = []
    for o0 in obs:
        pts = []
        for o in descendants(o0):
            if o.type not in ("MESH", "CURVE", "FONT") or "chain" in o.name:
                continue
            ev = o.evaluated_get(dg)
            me = ev.to_mesh()
            co = np.empty(len(me.vertices) * 3)
            me.vertices.foreach_get("co", co)
            mw = ev.matrix_world
            pts += [proj(mw @ Vector(c)) for c in co.reshape(-1, 3)[:: max(1, len(me.vertices) // 600)]]
            ev.to_mesh_clear()
        if len(pts) >= 3:
            idx = convex_hull_2d(pts)
            out.append([[round(pts[i][0], 4), round(pts[i][1], 4)] for i in idx])
    return out


HULLS = {g: hulls(obs) for g, obs in GROUPS.items() if g not in ("floor", "wall_back", "glasswall")}
for nm in ("l0", "l1"):
    if f"lantern_{nm}" in HULLS:
        HULLS[f"lantern_{nm}"] = HULLS[f"lantern_{nm}"]
rects_mm = rect([mm])
TAG = ARGS.get("tag", "desktop")
measures = {
    "spots": {k: [round(c, 4) for c in proj(v)] for k, v in {
        "agenda": (BX, BY, 1.15), "entradas": (KX, KY, 0.62), "galeria": (2.15, ROOM - 0.1, GZ),
        "club": (RX, RY, 0.02), "propon": (AX, ROOM - 0.1, 1.2), "medalla": (VX, VY, 1.3)}.items()},
    "neon": [round(c, 4) for c in R["neon"]],
    "glints": [[round(c, 4) for c in proj(MM + Vector((dx, dy, dz)))] for dx, dy, dz in
               ((-0.25, 0.2, 0.25), (0.22, -0.18, -0.2), (0.05, 0.0, 0.42), (0.3, -0.25, 0.15), (-0.2, 0.15, -0.35))],
    "rects": {k: [round(c, 4) for c in v] for k, v in R.items() if v},
    "mirror_core": [round(c, 4) for c in rects_mm],     # the ball (or star) alone, without cap and chain: the glints
    "hulls": HULLS,
    "rug": [[round(c, 4) for c in proj(rug.matrix_world @ Vector((x * RW, y * RD, 0)))] for x, y in ((-0.5, -0.5), (0.5, -0.5), (0.5, 0.5), (-0.5, 0.5))],
}
json.dump(measures, open(os.path.join(HERE, f"measures_{TAG}.json"), "w"), indent=1)

if ARGS.get("audit") == "1":
    # pairs that must not cover each other from the camera (floor, walls and rug are allowed under things)
    keys = [k for k in R if R[k] and k not in ("floor", "wall_back", "glasswall", "rug")]
    print("AUDIT", TAG)
    for k in keys:
        x0, y0, x1, y1 = R[k]
        if x0 < 0.005 or y0 < 0.005 or x1 > 0.995 or y1 > 0.995:
            print(f"  CROP  {k:10s} {x0:.3f} {y0:.3f} {x1:.3f} {y1:.3f}")
    for i, a in enumerate(keys):
        for b in keys[i + 1:]:
            A, B = R[a], R[b]
            ix = max(0, min(A[2], B[2]) - max(A[0], B[0]))
            iy = max(0, min(A[3], B[3]) - max(A[1], B[1]))
            inter = ix * iy
            small = min((A[2] - A[0]) * (A[3] - A[1]), (B[2] - B[0]) * (B[3] - B[1]))
            if small > 0 and inter / small > 0.06:
                print(f"  OVER  {a:10s} x {b:10s} {inter / small:.0%} of the smaller")
    print("AUDIT end")
    if ARGS.get("search") == "1":
        # where can a lantern (0.5 m wide, 0.85 m tall with its finial) hang without covering anything that matters?
        keep = [R[k] for k in ("neon", "booth", "speakers", "mirror", "gallery", "sconces", "arch", "vitrine", "kiosk", "lounge", "ringlight", "records") if R.get(k)]
        found = []
        for lx in np.arange(1.5, 6.6, 0.3):
            for ly in np.arange(0.6, 6.6, 0.3):
                for lz in (2.3, 2.5, 2.7):
                    pts = [proj((lx + dx, ly + dy, lz + dz)) for dx in (-0.25, 0.25) for dy in (-0.25, 0.25) for dz in (-0.2, 0.65)]
                    r = (min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts))
                    if r[0] < 0.04 or r[1] < 0.04 or r[2] > 0.96 or r[3] > 0.96:
                        continue
                    pad = 0.012
                    if any(not (r[2] + pad < q[0] or q[2] + pad < r[0] or r[3] + pad < q[1] or q[3] + pad < r[1]) for q in keep):
                        continue
                    found.append((round(float(lx), 2), round(float(ly), 2), lz, [round(c, 3) for c in r]))
        print("LANTERN SPOTS", len(found))
        for f_ in found[:: max(1, len(found) // 40)]:
            print("  ", f_)
elif ANIM:
    # ---- the disco alone, turning: frames of the dots and the ball's glints over the still's base plate ----
    # Everything else goes dark (lights off, emitters black, world black), so the frame is exactly the disco's light.
    # The compositor adds the still's base (its render minus the disco pass, at this resolution) before the glare, so
    # each frame is the complete picture; the web then shows frame minus base over the still, added.
    for o in sc.objects:
        if o.type == "LIGHT" and o.lightgroup != "disco":
            o.hide_render = True
    for m_ in bpy.data.materials:
        if not m_.use_nodes:
            continue
        for n in m_.node_tree.nodes:
            if n.type == "BSDF_PRINCIPLED":
                for lk in list(m_.node_tree.links):
                    if lk.to_socket == n.inputs["Emission Strength"]:
                        m_.node_tree.links.remove(lk)
                n.inputs["Emission Strength"].default_value = 0.0
            if n.type == "EMISSION":
                n.inputs["Strength"].default_value = 0.0
    bg.inputs["Strength"].default_value = 0.0
    nt = sc.compositing_node_group
    rl = next(n for n in nt.nodes if n.type == "R_LAYERS")
    glare = next(n for n in nt.nodes if n.type == "GLARE")
    for lk in list(nt.links):
        if lk.from_node == rl and lk.to_node == glare:
            nt.links.remove(lk)
    base = nt.nodes.new("CompositorNodeImage")
    base.image = bpy.data.images.load(ARGS["base"])
    base.image.colorspace_settings.name = "Linear Rec.709"
    mix = nt.nodes.new("ShaderNodeMix")               # Blender 5: the shader Mix node is the compositor's too
    mix.data_type, mix.blend_type = "RGBA", "ADD"
    next(i for i in mix.inputs if i.name == "Factor" and i.type == "VALUE").default_value = 1.0
    nt.links.new(rl.outputs["Image"], next(i for i in mix.inputs if i.name == "A" and i.type == "RGBA"))
    nt.links.new(base.outputs["Image"], next(i for i in mix.inputs if i.name == "B" and i.type == "RGBA"))
    nt.links.new(next(o for o in mix.outputs if o.type == "RGBA"), glare.inputs["Image"])
    # the turn: the ball by +30 deg over the loop, the dots the same way (their lookup turns by -30)
    FR = int(ARGS.get("frames", 150))
    sc.frame_start, sc.frame_end = int(ARGS.get("f0", 0)), int(ARGS.get("f1", FR - 1))
    ball = bpy.data.objects.get("bola_" + BOLA)
    turn = 2 * math.pi / 12
    if ball is not None:
        ball.rotation_euler = (0, 0, 0)
        ball.keyframe_insert("rotation_euler", index=2, frame=0)
        ball.rotation_euler = (0, 0, turn)
        ball.keyframe_insert("rotation_euler", index=2, frame=FR)
    for o in sc.objects:
        if o.type == "LIGHT" and o.data.use_nodes:
            val = o.data.node_tree.nodes.get("gobo_angle")
            if val is not None:
                val.outputs[0].default_value = 0.0
                val.outputs[0].keyframe_insert("default_value", frame=0)
                val.outputs[0].default_value = -turn
                val.outputs[0].keyframe_insert("default_value", frame=FR)

    def fcurves(ad):
        act = ad.action if ad else None
        if act is None:
            return []
        if hasattr(act, "fcurves") and len(act.fcurves):
            return list(act.fcurves)
        out = []
        for layer in act.layers:
            for strip in layer.strips:
                for cb in getattr(strip, "channelbags", []):
                    out.extend(cb.fcurves)
        return out

    for ad in [ball.animation_data if ball else None] + [o.data.node_tree.animation_data for o in sc.objects if o.type == "LIGHT" and o.data.use_nodes]:
        for fc in fcurves(ad):
            for kp in fc.keyframe_points:
                kp.interpolation = "LINEAR"
    ims = sc.render.image_settings
    ims.file_format, ims.color_mode, ims.color_depth, ims.compression = "PNG", "RGB", "16", 30
    sc.render.filepath = ARGS["out"]
    bpy.ops.render.render(animation=True)
elif ARGS.get("travel") == "1" and ARGS.get("cam") == "persp":
    # ---- the camera travel from the home's view to this shot («La cabina», 2026-10-27): FR frames, eased ----
    # The home is orthographic; the first frame is a long lens far away along the home's view direction, which
    # frames the same width at the home's target and reads as the home within a pixel or two. The last frame is
    # exactly the still's camera, so the clip lands on the section's hero. Disco lights stay off, like the still.
    # The move: the camera always looks at a point that slides from the home's target to the shot's target, while
    # its direction turns, its distance shrinks and the framed width narrows, all eased per frame. (A straight line
    # between the two poses looked over the room halfway: black frames.)
    for o in sc.objects:
        if o.type == "LIGHT" and o.lightgroup == "disco":
            o.hide_render = True
    FR = int(ARGS.get("frames", 48))
    ortho_w = float(ARGS.get("ortho", 14.4))                  # the home frame's width in metres
    htgt = Vector(tuple(float(v) for v in ARGS.get("htgt", "3.40,3.80,1.62").split(",")))
    hdir = Vector((1.0, -0.85, 0.82)).normalized()
    far = float(ARGS.get("far", 120.0))                    # 120 m with a 300 mm lens: the first frame matches the home plate to ~1 px
    cam.data.clip_end = far + 60
    vfit = cam.data.sensor_fit == "VERTICAL"
    extent0 = ortho_w * (H_ / W_) if vfit else ortho_w
    sensor = cam.data.sensor_height if vfit else cam.data.sensor_width
    end_loc, end_lens = cam.location.copy(), cam.data.lens
    end_shift = (cam.data.shift_x, cam.data.shift_y)
    end_dir = end_loc - camtgt
    end_dist = end_dir.length
    end_dir.normalize()
    end_width = sensor / end_lens * end_dist            # width framed at the shot's target
    cam.rotation_mode = "QUATERNION"
    for f_ in range(FR):
        u = f_ / (FR - 1)
        e = u * u * (3 - 2 * u)                          # ease in and out
        tgt_f = htgt.lerp(camtgt, e)
        dir_f = hdir.lerp(end_dir, e).normalized()
        dist_f = far * (end_dist / far) ** e              # geometric: the lens opens evenly, not all at the end
        width_f = extent0 + (end_width - extent0) * e
        cam.location = tgt_f + dir_f * dist_f
        cam.rotation_quaternion = (-dir_f).to_track_quat("-Z", "Y")
        cam.data.lens = sensor * dist_f / width_f
        cam.data.shift_x, cam.data.shift_y = end_shift[0] * e, end_shift[1] * e
        cam.keyframe_insert("location", frame=f_)
        cam.keyframe_insert("rotation_quaternion", frame=f_)
        for prop in ("lens", "shift_x", "shift_y"):
            cam.data.keyframe_insert(prop, frame=f_)
    # The panel behind the glass blocks dims from the home's level (backlight0) to this shot's (backlight) over the
    # first half of the travel: frame 0 is lit like the home plate, the end like the still, and the dim reads as the
    # lights settling as the camera flies in. (The wall and its purple bounce were the one visible jump at the cut.)
    bl0, bl1 = float(ARGS.get("backlight0", 3.5)), float(ARGS.get("backlight", 3.5))
    blf = int(ARGS.get("blframes", FR // 2))
    if bl0 != bl1:
        sock = next(n for n in M["backlight"].node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Emission Strength"]
        for f_ in range(blf + 1):
            u = f_ / blf
            sock.default_value = bl0 + (bl1 - bl0) * u * u * (3 - 2 * u)
            sock.keyframe_insert("default_value", frame=f_)
    # The same ramp for lamps a hero turns up (the room behind the arch, `next`; the arch light, `archl`): the travel
    # starts at the home's level (`next0`, `archl0`) and settles on the hero's over the first half.
    for lamp, key, home_default in (("next_lamp", "next", 14.0), ("arch_light", "archl", 14.0)):
        ob = bpy.data.objects.get(lamp)
        e0, e1 = float(ARGS.get(key + "0", home_default)), float(ARGS.get(key, home_default))
        if ob is not None and (key + "0") in ARGS and e0 != e1:
            for f_ in range(blf + 1):
                u = f_ / blf
                ob.data.energy = e0 + (e1 - e0) * u * u * (3 - 2 * u)
                ob.data.keyframe_insert("energy", frame=f_)
    sc.frame_start, sc.frame_end = int(ARGS.get("f0", 0)), int(ARGS.get("f1", FR - 1))
    # motion blur on the move (shutter 0.5): the camera travel reads as film, not as a slideshow of stills
    sc.render.use_motion_blur = ARGS.get("mblur", "1") == "1"
    sc.render.motion_blur_shutter = float(ARGS.get("shutter", 0.5))
    ims = sc.render.image_settings
    ims.file_format, ims.color_mode, ims.color_depth, ims.compression = "PNG", "RGB", "8", 30
    sc.render.filepath = ARGS["out"]
    # Resumable: frames already on disk are skipped, so a stopped travel (sleep, a pause the user asks for) continues
    # where it was instead of starting again (each frame is minutes at full quality).
    sc.render.use_overwrite = False
    sc.render.use_placeholder = False
    bpy.ops.render.render(animation=True)
elif ARGS.get("out"):
    # the still is the web's base plate: the disco lights stay off here (their light is the animated layer, rendered
    # in anim mode over this very picture), and the denoiser's guides go out with the passes for comp.py
    if ARGS.get("disco", "0") != "1":
        for o in sc.objects:
            if o.type == "LIGHT" and o.lightgroup == "disco":
                o.hide_render = True
    bpy.context.view_layer.cycles.denoising_store_passes = True
    if ARGS.get("border"):
        bx0, by0, bx1, by1 = (float(v) for v in ARGS["border"].split(","))
        sc.render.use_border, sc.render.use_crop_to_border = True, ARGS.get("cropborder", "1") == "1"
        sc.render.border_min_x, sc.render.border_max_x = bx0, bx1
        sc.render.border_min_y, sc.render.border_max_y = 1 - by1, 1 - by0
    # the passes (combined and the three light groups, linear) as a multilayer EXR next to the PNG, through a File
    # Output node (Blender 5 saves the render result as one layer only)
    out = ARGS["out"]
    nt = sc.compositing_node_group
    rl = next(n for n in nt.nodes if n.type == "R_LAYERS")
    fo = nt.nodes.new("CompositorNodeOutputFile")
    fo.directory, fo.file_name = os.path.dirname(out), os.path.splitext(os.path.basename(out))[0]
    fo.format.file_format, fo.format.color_depth, fo.format.exr_codec = "OPEN_EXR_MULTILAYER", "16", "ZIP"
    fo.save_as_render = False
    fo.file_output_items.clear()
    for pname in ["Image", "Combined_neon", "Combined_entradas", "Denoising Albedo", "Denoising Normal"]:
        it = fo.file_output_items.new(socket_type="RGBA", name=pname)
        it.save_as_render = False
        nt.links.new(rl.outputs[pname], fo.inputs[pname])
    ims = sc.render.image_settings
    ims.file_format, ims.color_mode, ims.color_depth, ims.compression = "PNG", "RGB", "16", 30
    sc.render.filepath = out
    bpy.ops.render.render(write_still=True)
print("riad2 ok", len(sc.objects), "objects")
