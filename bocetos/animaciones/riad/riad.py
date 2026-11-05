"""Barullo hero «El riad»: an isometric diorama of the Barullo world, in the spirit of Aleron Club's garage.

A corner room seen from above: the glass-block wall with the red kufi neon (the real club), the DJ booth under
its Persian cloth with the ring light, the flying-carpet rug on a polished floor, zellige wainscot in the medals'
star-and-cross, star lanterns, a mirror medal instead of a disco ball, framed flash photos of real nights.

Live Blender (MCP):  exec(open(PATH, encoding="utf-8").read())
Headless:           blender -b --factory-startup --python riad.py -- out=<png> samples=256 res=100
"""
import bpy, math, os, re, sys
import numpy as np
from mathutils import Vector

ARGS = dict(a.split("=", 1) for a in (sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []))
HERE = "C:/Users/Veintiuno/AppData/Local/Temp/claude/Z--home-ddev-www-barullo/582650ce-a26e-4d75-8b93-ffce8df72745/scratchpad/riad"
RUG = "C:/Users/Veintiuno/barullo-render/rug-fly/tex"
SVG = "C:/Users/Veintiuno/barullo-render/cadena/wordmark-kufi.svg"
FOTOS = "Z:/home/ddev/www/barullo/public/media/fotos"
sys.path.insert(0, "Z:/home/ddev/www/barullo/tools/blender-pipeline")
import importlib, barullo_pipeline as bp
importlib.reload(bp)

sc = bpy.context.scene
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.curves, bpy.data.lights, bpy.data.cameras, bpy.data.images):
    for d in list(coll):
        if d.users == 0:
            coll.remove(d)

ROOM = 7.0
H = 3.6

# ---------------------------------------------------------------- materials
def P(name, **kw):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    for k, v in kw.items():
        key = k.replace("_", " ")
        if isinstance(v, (tuple, list)) and len(v) == 3 and key in ("Base Color", "Emission Color"):
            v = (*v, 1.0)
        p.inputs[key].default_value = v
    return m, p


def noise_bump(m, p, scale, strength, detail=6.0):
    nt = m.node_tree
    tc = nt.nodes.new("ShaderNodeTexCoord")
    nz = nt.nodes.new("ShaderNodeTexNoise")
    nz.inputs["Scale"].default_value = scale
    nz.inputs["Detail"].default_value = detail
    nt.links.new(tc.outputs["Object"], nz.inputs["Vector"])
    bu = nt.nodes.new("ShaderNodeBump")
    bu.inputs["Strength"].default_value = strength
    nt.links.new(nz.outputs["Fac"], bu.inputs["Height"])
    nt.links.new(bu.outputs["Normal"], p.inputs["Normal"])
    return nz


def tex(m, p, path, scale=(1, 1, 1), coord="UV", into="Base Color", colorspace="sRGB", box=False):
    nt = m.node_tree
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = scale
    nt.links.new(tc.outputs[coord], mp.inputs["Vector"])
    t = nt.nodes.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(path, check_existing=True)
    t.image.colorspace_settings.name = colorspace
    if box:
        t.projection = "BOX"
        t.projection_blend = 0.1
    nt.links.new(mp.outputs["Vector"], t.inputs["Vector"])
    if into:
        nt.links.new(t.outputs["Color"], p.inputs[into])
    return t


M_FLOOR, p = P("floor", Base_Color=(0.012, 0.011, 0.011), Roughness=0.22, Coat_Weight=0.5)
nz = noise_bump(M_FLOOR, p, 3.0, 0.05)
M_PLASTER, p = P("tadelakt", Base_Color=(0.07, 0.009, 0.008), Roughness=0.6, Coat_Weight=0.2)
noise_bump(M_PLASTER, p, 6.0, 0.15)
M_BLACK, _ = P("black", Base_Color=(0.015, 0.015, 0.016), Roughness=0.4)
M_BLACKGLOSS, _ = P("black_gloss", Base_Color=(0.01, 0.01, 0.012), Roughness=0.12, Coat_Weight=1.0)
M_BRASS, _ = P("brass", Base_Color=(0.95, 0.66, 0.32), Metallic=1.0, Roughness=0.22)
M_SILVER, _ = P("silver", Base_Color=(0.92, 0.92, 0.94), Metallic=1.0, Roughness=0.15)
M_MIRROR, p = P("mirror", Base_Color=(0.95, 0.95, 0.97), Metallic=1.0, Roughness=0.03)
_nt = M_MIRROR.node_tree
_tc = _nt.nodes.new("ShaderNodeTexCoord"); _vo = _nt.nodes.new("ShaderNodeTexVoronoi"); _vo.inputs["Scale"].default_value = 22.0
_vo.feature = "F1"; _nt.links.new(_tc.outputs["Object"], _vo.inputs["Vector"])
_vn = _nt.nodes.new("ShaderNodeVectorMath"); _vn.operation = "SUBTRACT"; _vn.inputs[1].default_value = (0.5, 0.5, 0.5)
_nt.links.new(_vo.outputs["Color"], _vn.inputs[0])
_sc = _nt.nodes.new("ShaderNodeVectorMath"); _sc.operation = "SCALE"; _sc.inputs["Scale"].default_value = 0.6
_nt.links.new(_vn.outputs[0], _sc.inputs[0])
_ge = _nt.nodes.new("ShaderNodeNewGeometry"); _ad = _nt.nodes.new("ShaderNodeVectorMath"); _ad.operation = "ADD"
_nt.links.new(_ge.outputs["Normal"], _ad.inputs[0]); _nt.links.new(_sc.outputs[0], _ad.inputs[1])
_no = _nt.nodes.new("ShaderNodeVectorMath"); _no.operation = "NORMALIZE"; _nt.links.new(_ad.outputs[0], _no.inputs[0])
_nt.links.new(_no.outputs[0], p.inputs["Normal"])
M_GLASSBLOCK, p = P("glass_block", Base_Color=(0.85, 0.9, 1.0), Transmission_Weight=1.0, Roughness=0.12, IOR=1.5)
noise_bump(M_GLASSBLOCK, p, 18.0, 0.35, detail=2.0)
M_NEON, _ = P("neon", Base_Color=(1, 0.1, 0.06), Emission_Color=(1.0, 0.09, 0.05), Emission_Strength=40.0)
M_BACKLIGHT, p = P("backlight", Base_Color=(0, 0, 0), Emission_Color=(0.42, 0.16, 1.0), Emission_Strength=3.5)
M_SCREEN, _ = P("screen", Base_Color=(0, 0, 0), Emission_Color=(0.3, 0.6, 1.0), Emission_Strength=6.0)
M_RINGLIGHT, _ = P("ringlight", Base_Color=(1, 1, 1), Emission_Color=(1.0, 0.96, 0.92), Emission_Strength=25.0)
M_LANTERN, p = P("lantern_glow", Base_Color=(0.95, 0.66, 0.32), Metallic=1.0, Roughness=0.3, Emission_Color=(1.0, 0.32, 0.08))
# pierced metal: the medal's line pattern lets the flame through
_lt = tex(M_LANTERN, p, "C:/Users/Veintiuno/barullo-render/logo-alfombra/tex/medal/arabesco-lines.png", scale=(1.6, 1.6, 1.6),
          coord="Object", into=None, colorspace="Non-Color", box=True)
_m = M_LANTERN.node_tree.nodes.new("ShaderNodeMath"); _m.operation = "MULTIPLY"; _m.inputs[1].default_value = 6.0
M_LANTERN.node_tree.links.new(_lt.outputs["Color"], _m.inputs[0])
M_LANTERN.node_tree.links.new(_m.outputs["Value"], p.inputs["Emission Strength"])
M_LEATHER_R, p = P("leather_red", Base_Color=(0.42, 0.03, 0.02), Roughness=0.45, Sheen_Weight=0.3)
noise_bump(M_LEATHER_R, p, 40.0, 0.12)
M_LEATHER_B, p = P("leather_bone", Base_Color=(0.75, 0.68, 0.56), Roughness=0.5)
noise_bump(M_LEATHER_B, p, 40.0, 0.12)
M_TEA = []
for i, c in enumerate(((0.9, 0.05, 0.05), (0.05, 0.6, 0.25), (0.95, 0.6, 0.1))):
    m, _ = P(f"tea{i}", Base_Color=c, Transmission_Weight=1.0, Roughness=0.02, IOR=1.5)
    M_TEA.append(m)

M_ZELLIGE, p = P("zellige", Roughness=0.08, Coat_Weight=1.0)
tex(M_ZELLIGE, p, os.path.join(HERE, "zellige_col.png"), scale=(1 / 1.4, 1 / 1.4, 1), coord="Object", box=True)
th = tex(M_ZELLIGE, p, os.path.join(HERE, "zellige_h.png"), scale=(1 / 1.4, 1 / 1.4, 1), coord="Object", into=None,
         colorspace="Non-Color", box=True)
bu = M_ZELLIGE.node_tree.nodes.new("ShaderNodeBump")
bu.inputs["Strength"].default_value = 0.6
M_ZELLIGE.node_tree.links.new(th.outputs["Color"], bu.inputs["Height"])
M_ZELLIGE.node_tree.links.new(bu.outputs["Normal"], p.inputs["Normal"])

M_RUG, p = P("rug", Roughness=0.9, Sheen_Weight=0.6)
tex(M_RUG, p, os.path.join(RUG, "albedo.png"))
nt = tex(M_RUG, p, os.path.join(RUG, "normal.png"), into=None, colorspace="Non-Color")
nm = M_RUG.node_tree.nodes.new("ShaderNodeNormalMap")
M_RUG.node_tree.links.new(nt.outputs["Color"], nm.inputs["Color"])
M_RUG.node_tree.links.new(nm.outputs["Normal"], p.inputs["Normal"])
M_CLOTH, p = P("booth_cloth", Roughness=0.85, Sheen_Weight=0.8)
tex(M_CLOTH, p, os.path.join(RUG, "albedo.png"), scale=(0.55, 0.55, 0.55), coord="Object", box=True)


# ---------------------------------------------------------------- geometry helpers
def link(ob):
    sc.collection.objects.link(ob)
    return ob


def box(name, size, loc, mat, bevel=0.0, seg=3):
    me = bpy.data.meshes.new(name)
    sx, sy, sz = (s / 2 for s in size)
    v = [(-sx, -sy, -sz), (sx, -sy, -sz), (sx, sy, -sz), (-sx, sy, -sz), (-sx, -sy, sz), (sx, -sy, sz), (sx, sy, sz), (-sx, sy, sz)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    me.from_pydata(v, [], f)
    me.materials.append(mat)
    ob = link(bpy.data.objects.new(name, me))
    ob.location = loc
    if bevel:
        md = ob.modifiers.new("bevel", "BEVEL")
        md.width = bevel
        md.segments = seg
        md.limit_method = "ANGLE"
        md.harden_normals = True
    # smooth only across the bevels: a smooth-shaded 8-vertex box bends its normals over every face, and a
    # glossy floor then mirrors the room as if it were a bowl (rings of light)
    me.shade_smooth()
    me.set_sharp_from_angle(angle=math.radians(30))
    return ob


def cyl(name, r, h, loc, mat, rot=(0, 0, 0), verts=48, bevel=0.0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=h, location=loc, rotation=rot)
    ob = bpy.context.active_object
    ob.name = name
    ob.data.materials.append(mat)
    if bevel:
        md = ob.modifiers.new("bevel", "BEVEL")
        md.width = bevel
        md.segments = 3
        md.limit_method = "ANGLE"
    bpy.ops.object.shade_smooth()
    return ob


def star_pts(R, rot=22.5):
    ri = R * math.cos(math.radians(45)) / math.cos(math.radians(22.5))
    return [((R if k % 2 == 0 else ri) * math.cos(math.radians(22.5 * k + rot)),
             (R if k % 2 == 0 else ri) * math.sin(math.radians(22.5 * k + rot))) for k in range(16)]


def curve_from_polys(name, polys, extrude=0.0, bevel=0.0, mat=None, fill="BOTH", res=0):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "2D" if fill != "NONE" else "3D"
    if fill != "NONE":
        cu.fill_mode = fill
    cu.extrude = extrude
    cu.bevel_depth = bevel
    cu.bevel_resolution = res if res else 3
    for pts in polys:
        sp = cu.splines.new("POLY")
        sp.points.add(len(pts) - 1)
        for pt, (x, y) in zip(sp.points, pts):
            pt.co = (x, y, 0, 1)
        sp.use_cyclic_u = True
    ob = link(bpy.data.objects.new(name, cu))
    if mat:
        cu.materials.append(mat)
    return ob


# ---------------------------------------------------------------- room shell
floor = box("floor", (ROOM + 6.0, ROOM + 6.0, 0.2), (ROOM / 2 + 2.6, ROOM / 2 - 2.6, -0.1), M_FLOOR)
wall_b = box("wall_back", (ROOM + 0.4, 0.3, H), (ROOM / 2, ROOM + 0.15, H / 2), M_PLASTER)
wainscot = box("zellige", (ROOM, 0.04, 1.15), (ROOM / 2, ROOM - 0.02, 0.575), M_ZELLIGE)
cap = box("zellige_cap", (ROOM, 0.08, 0.06), (ROOM / 2, ROOM - 0.04, 1.18), M_BRASS, bevel=0.01)

# left wall: plaster with a glass-block panel lit from behind (the real club's wall)
GB0, GB1, GBZ = 0.9, 5.7, 3.0
box("wall_left_a", (0.3, GB0, H), (-0.15, GB0 / 2, H / 2), M_PLASTER)
box("wall_left_b", (0.3, ROOM - GB1, H), (-0.15, (GB1 + ROOM) / 2, H / 2), M_PLASTER)
box("wall_left_top", (0.3, GB1 - GB0, H - GBZ), (-0.15, (GB0 + GB1) / 2, (GBZ + H) / 2), M_PLASTER)
backlight = box("backlight", (0.02, GB1 - GB0, GBZ), (-0.6, (GB0 + GB1) / 2, GBZ / 2), M_BACKLIGHT)
box("backbox", (0.05, GB1 - GB0 + 0.6, GBZ + 0.4), (-0.75, (GB0 + GB1) / 2, GBZ / 2), M_BLACK)
CELL = 0.3
blk = box("glass_block", (0.12, CELL - 0.012, CELL - 0.012), (-0.06, GB0 + CELL / 2, CELL / 2), M_GLASSBLOCK, bevel=0.025)
a1 = blk.modifiers.new("arr_y", "ARRAY")
a1.count = int((GB1 - GB0) / CELL)
a1.relative_offset_displace = (0, 1.0 + 0.012 / (CELL - 0.012), 0)
a2 = blk.modifiers.new("arr_z", "ARRAY")
a2.count = int(GBZ / CELL)
a2.relative_offset_displace = (0, 0, 1.0 + 0.012 / (CELL - 0.012))

# the red kufi neon on the glass blocks
d = re.search(r'd="([^"]+)"', open(SVG).read()).group(1)
polys = [np.array(p, float) for p in (re.findall(r"([\d.]+) ([\d.]+)", sp) for sp in d.split("Z")) if len(p) >= 3]
NW = 2.6
k = NW / 2906
neon_polys = [[(x * k - NW / 2, (980 - y) * k) for x, y in p] for p in polys]
neon = curve_from_polys("neon", neon_polys, bevel=0.013, mat=M_NEON, fill="NONE")
neon.rotation_euler = (math.radians(90), 0, math.radians(90))
neon.location = (0.09, (GB0 + GB1) / 2, 1.95)

# ---------------------------------------------------------------- DJ booth (Persian cloth, decks, ring light)
BX, BY = 1.15, 3.3
box("booth", (0.85, 2.5, 1.0), (BX, BY, 0.5), M_CLOTH, bevel=0.03)
box("booth_top", (0.9, 2.55, 0.05), (BX, BY, 1.025), M_BLACKGLOSS, bevel=0.01)
for dy in (-0.75, 0.75):
    box("cdj", (0.42, 0.34, 0.1), (BX, BY + dy, 1.1), M_BLACK, bevel=0.012)
    cyl("platter", 0.12, 0.02, (BX + 0.04, BY + dy, 1.16), M_SILVER, bevel=0.004)
    box("cdj_screen", (0.08, 0.12, 0.012), (BX - 0.14, BY + dy, 1.155), M_SCREEN)
box("mixer", (0.38, 0.3, 0.1), (BX, BY, 1.1), M_BLACK, bevel=0.012)
for i in range(4):
    cyl("knob", 0.016, 0.03, (BX - 0.1 + i * 0.06, BY - 0.06, 1.165), M_SILVER)
bpy.ops.mesh.primitive_torus_add(major_radius=0.26, minor_radius=0.022, location=(1.9, BY + 1.55, 1.75), rotation=(0, math.radians(90), math.radians(-35)))
ring = bpy.context.active_object
ring.name = "ring_light"
ring.data.materials.append(M_RINGLIGHT)
cyl("tripod", 0.012, 1.6, (1.9, BY + 1.55, 0.8), M_BLACK)

# speakers flanking the booth
for sy in (BY - 1.85, BY + 1.85):
    box("speaker", (0.6, 0.6, 1.5), (0.55, sy, 0.75), M_BLACK, bevel=0.02)
    for z, r in ((0.45, 0.2), (1.05, 0.12), (1.33, 0.05)):
        cyl("cone", r, 0.04, (0.86, sy, z), M_BLACKGLOSS, rot=(0, math.radians(90), 0), bevel=0.005)
        bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=0.012, location=(0.88, sy, z), rotation=(0, math.radians(90), 0))
        bpy.context.active_object.data.materials.append(M_SILVER)

# ---------------------------------------------------------------- the rug on the floor
bpy.ops.mesh.primitive_plane_add(size=1, location=(3.9, 3.4, 0.012))
rug = bpy.context.active_object
rug.name = "rug"
rug.scale = (3.6, 3.6 * 1600 / 3360, 1)
rug.rotation_euler = (0, 0, math.radians(90))
rug.data.materials.append(M_RUG)

# ---------------------------------------------------------------- framed flash photos on the back wall
def framed(path, cx, cz, w):
    img = bpy.data.images.load(path, check_existing=True)
    hgt = w * img.size[1] / img.size[0]
    box("frame", (w + 0.12, 0.05, hgt + 0.12), (cx, ROOM - 0.03, cz), M_BLACKGLOSS, bevel=0.01)
    m, p = P("photo_" + os.path.basename(os.path.dirname(path)) + os.path.basename(path), Roughness=0.3)
    t = m.node_tree.nodes.new("ShaderNodeTexImage")
    t.image = img
    m.node_tree.links.new(t.outputs["Color"], p.inputs["Base Color"])
    em = p.inputs["Emission Strength"]
    em.default_value = 0.6
    m.node_tree.links.new(t.outputs["Color"], p.inputs["Emission Color"])
    bpy.ops.mesh.primitive_plane_add(size=1, location=(cx, ROOM - 0.06, cz), rotation=(math.radians(90), 0, 0))
    pl = bpy.context.active_object
    pl.scale = (w, hgt, 1)
    pl.data.materials.append(m)


framed(f"{FOTOS}/2025-07-18/01.jpg", 1.85, 2.3, 1.0)
framed(f"{FOTOS}/2025-09-05/07.jpg", 3.15, 2.45, 1.0)
framed(f"{FOTOS}/2025-10-10/02.jpg", 4.45, 2.3, 1.0)

# ---------------------------------------------------------------- star lanterns + the mirror medal
def lantern(x, y, z, R=0.28, depth=0.22):
    pts = star_pts(R)
    body = curve_from_polys("lantern", [pts], extrude=depth / 2, mat=M_LANTERN)
    body.rotation_euler = (math.radians(90), 0, math.radians(45))
    body.location = (x, y, z)
    frame = curve_from_polys("lantern_frame", [pts], bevel=0.014, mat=M_BRASS, fill="NONE")
    frame.rotation_euler = body.rotation_euler
    frame.location = (x, y, z)
    cyl("chain", 0.006, H + 1 - z, (x, y, (z + H + 1) / 2 + R * 0.5), M_BRASS, verts=8)
    lt = bpy.data.lights.new("lantern_light", "POINT")
    lt.energy = 25
    lt.color = (1.0, 0.35, 0.12)
    lt.shadow_soft_size = 0.15
    lo = link(bpy.data.objects.new("lantern_light", lt))
    lo.location = (x, y, z - 0.05)


lantern(3.0, 2.2, 2.85)
lantern(4.9, 4.6, 3.1, R=0.34)
lantern(2.4, 5.4, 3.25, R=0.24)

mm = curve_from_polys("mirror_medal", [star_pts(0.62)], extrude=0.07, bevel=0.02, mat=M_MIRROR)
mm.rotation_euler = (math.radians(90), 0, math.radians(30))
mm.location = (4.1, 3.6, 3.15)
cyl("mm_chain", 0.006, 1.5, (4.1, 3.6, 4.5), M_SILVER, verts=8)
mms = bpy.data.lights.new("mm_spot", "SPOT"); mms.energy = 160; mms.spot_size = math.radians(9); mms.spot_blend = 0.9; mms.color = (1, 0.92, 0.88); mms.shadow_soft_size = 0.02
mmo = link(bpy.data.objects.new("mm_spot", mms)); mmo.location = (6.6, 1.0, 5.5)
mmo.rotation_euler = (Vector((4.1, 3.6, 3.15)) - mmo.location).to_track_quat("-Z", "Y").to_euler()

# ---------------------------------------------------------------- poufs and a brass tea tray
for (x, y, m_) in ((4.4, 0.9, M_LEATHER_R), (3.3, 0.7, M_LEATHER_B), (4.9, 1.7, M_LEATHER_B)):
    cyl("pouf", 0.32, 0.38, (x, y, 0.19), m_, bevel=0.1, verts=40)
cyl("tray", 0.46, 0.03, (3.9, 1.5, 0.45), M_BRASS, bevel=0.01)
cyl("tray_leg", 0.05, 0.43, (3.9, 1.5, 0.215), M_BRASS)
for i, m_ in enumerate(M_TEA):
    a = i * 2.1
    cyl("tea", 0.035, 0.1, (3.9 + 0.2 * math.cos(a), 1.5 + 0.2 * math.sin(a), 0.52), m_, verts=16)


# ---------------------------------------------------------------- more of the Barullo world
# a horseshoe arch in the back wall: the way in, glowing red beyond
def arch_pts(w, h, n=48):
    """Horseshoe arch: straight jambs, then a circle wider than the opening that dips below its centre."""
    r = 0.6 * w
    d = math.acos(w / (2 * r))
    cy = h - r
    ys = cy - r * math.sin(d)
    pts = [(-w / 2, 0.0), (-w / 2, ys)]
    for ang in np.linspace(math.pi + d, -d, n)[1:-1]:
        pts.append((r * math.cos(ang), cy + r * math.sin(ang)))
    pts += [(w / 2, ys), (w / 2, 0.0)]
    return pts


AW, AH, AX = 1.2, 2.5, 5.85
M_ARCHGLOW, _ = P("arch_glow", Base_Color=(0, 0, 0), Emission_Color=(1.0, 0.07, 0.04), Emission_Strength=0.3)
ap = arch_pts(AW, AH)
inner = curve_from_polys("arch_in", [ap], extrude=0.0, mat=M_ARCHGLOW)
inner.rotation_euler = (math.radians(90), 0, 0)
inner.location = (AX, ROOM - 0.045, 0.0)
rim = curve_from_polys("arch_rim", [ap], bevel=0.035, mat=M_BRASS, fill="NONE")
rim.rotation_euler = (math.radians(90), 0, 0)
rim.location = (AX, ROOM - 0.07, 0.0)
lt = bpy.data.lights.new("arch_light", "AREA"); lt.energy = 25; lt.size = 1.0; lt.color = (1.0, 0.12, 0.06)
lo = link(bpy.data.objects.new("arch_light", lt)); lo.location = (AX, ROOM - 0.4, 1.4); lo.rotation_euler = (math.radians(90), 0, 0)

# vinyl crates beside the booth: sleeves are the club's own photos
import glob
sleeves = sorted(glob.glob(FOTOS + "/*/0[2-6].jpg"))[:12]
for c, (cx, cy) in enumerate(((1.0, 0.95), (1.55, 0.95))):
    box("crate", (0.42, 0.42, 0.34), (cx, cy, 0.17), M_BRASS if c else M_BLACK, bevel=0.01)
    for i in range(6):
        path = sleeves[(c * 6 + i) % len(sleeves)]
        m, p = P(f"sleeve{c}{i}", Roughness=0.5)
        t = m.node_tree.nodes.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(path, check_existing=True)
        tc = m.node_tree.nodes.new("ShaderNodeTexCoord")
        m.node_tree.links.new(tc.outputs["Generated"], t.inputs["Vector"])
        m.node_tree.links.new(t.outputs["Color"], p.inputs["Base Color"])
        sl = box("sleeve", (0.31, 0.012, 0.31), (cx, cy - 0.15 + i * 0.055, 0.36), m)
        sl.rotation_euler = (math.radians(-12), 0, 0)

# a vitrine: the ruby medal on a plinth under a spot
VX, VY = 6.4, 3.4
box("plinth", (0.55, 0.55, 1.0), (VX, VY, 0.5), M_BLACKGLOSS, bevel=0.01)
M_GLASS, _ = P("vitrine", Base_Color=(1, 1, 1), Transmission_Weight=1.0, Roughness=0.0, IOR=1.45)
box("vitrine", (0.5, 0.5, 0.62), (VX, VY, 1.32), M_GLASS, bevel=0.004)
MEDTEX = "C:/Users/Veintiuno/barullo-render/logo-alfombra/tex/medal"
M_MEDAL, p = P("medal_face", Metallic=1.0, Roughness=0.2)
tm = tex(M_MEDAL, p, MEDTEX + "/arabesco-col.png", scale=(1.0, 1.0, 1), coord="Generated")
medal = curve_from_polys("medal", [star_pts(0.19)], extrude=0.025, bevel=0.008, mat=M_MEDAL)
medal.data.materials.append(M_SILVER)
medal.rotation_euler = (math.radians(90), 0, math.radians(-40))
medal.location = (VX, VY, 1.3)
gem = cyl("medal_gem", 0.045, 0.06, (VX - 0.02, VY - 0.025, 1.3), bpy.data.materials.get("tea0"), rot=(math.radians(90), 0, math.radians(-40)), verts=12)
sp = bpy.data.lights.new("vitrine_spot", "SPOT"); sp.energy = 60; sp.spot_size = math.radians(18); sp.spot_blend = 0.9; sp.color = (1, 0.95, 0.9)
so = link(bpy.data.objects.new("vitrine_spot", sp)); so.location = (VX, VY, 3.4); so.rotation_euler = (0, 0, 0)

# the rug flies a little, like the one on /club
rug.location.z = 0.42
wv = rug.modifiers.new("subd", "SUBSURF"); wv.levels = 0; wv.render_levels = 0
bpy.ops.object.select_all(action="DESELECT")
rug.select_set(True); bpy.context.view_layer.objects.active = rug
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.subdivide(number_cuts=40); bpy.ops.object.mode_set(mode="OBJECT")
for v in rug.data.vertices:
    v.co.z = 0.05 * math.sin(v.co.x * 9.0) + 0.03 * math.sin(v.co.y * 7.0 + 1.0)
rug.modifiers.remove(wv)
sol = rug.modifiers.new("solid", "SOLIDIFY"); sol.thickness = 0.012
bpy.ops.object.shade_smooth()
shadow_lt = bpy.data.lights.new("rug_glow", "AREA"); shadow_lt.energy = 25; shadow_lt.size = 2.5; shadow_lt.color = (1.0, 0.25, 0.12)
rlo = link(bpy.data.objects.new("rug_glow", shadow_lt)); rlo.location = (3.9, 3.4, 0.2); rlo.rotation_euler = (math.radians(180), 0, 0)


# the ticket kiosk (the web hotspot for tickets): front (+x local) turned towards the camera
KIOSK = link(bpy.data.objects.new("kiosk_root", None))
def kpart(ob):
    ob.parent = KIOSK
    return ob
kpart(box("kiosk", (0.6, 1.3, 1.05), (0, 0, 0.525), M_ZELLIGE, bevel=0.01))
kpart(box("kiosk_top", (0.7, 1.4, 0.05), (0, 0, 1.075), M_BRASS, bevel=0.01))
kpart(box("kiosk_sign", (0.05, 1.3, 0.42), (-0.2, 0, 1.62), M_BLACKGLOSS, bevel=0.01))
for yy in (-0.6, 0.6):
    kpart(cyl("kiosk_post", 0.012, 0.6, (-0.2, yy, 1.38), M_BRASS, verts=8))
bpy.ops.object.text_add(location=(-0.17, 0, 1.6), rotation=(math.radians(90), 0, math.radians(90)))
tx = bpy.context.active_object
tx.data.body = "ENTRADAS"
tx.data.align_x = "CENTER"; tx.data.align_y = "CENTER"
tx.data.size = 0.22; tx.data.extrude = 0.006
tx.data.materials.append(M_NEON)
kpart(tx)
for i in range(5):
    tk = kpart(box("ticket", (0.16, 0.07, 0.003), (0.05, -0.3 + i * 0.012, 1.104 + i * 0.003), bpy.data.materials.get("leather_bone")))
    tk.rotation_euler = (0, 0, math.radians(8 * i - 15))
KIOSK.location = (6.3, 5.3, 0)
KIOSK.rotation_euler = (0, 0, math.radians(-35))

# ---------------------------------------------------------------- camera, light, render
cam = link(bpy.data.objects.new("cam", bpy.data.cameras.new("cam")))
sc.camera = cam
cam.data.type = "ORTHO"
cam.data.ortho_scale = float(ARGS.get("ortho", 8.9))
tgt = Vector(tuple(float(v) for v in ARGS.get("tgt", "3.5,3.7,1.25").split(",")))
dirv = Vector((1.0, -0.85, 0.82)).normalized()
cam.location = tgt + dirv * 30
cam.rotation_euler = (-dirv).to_track_quat("-Z", "Y").to_euler()
cam.data.clip_end = 100

key = bpy.data.lights.new("key", "AREA")
key.energy = float(ARGS.get("key", 120))
key.size = 4.0
key.color = (1.0, 0.9, 0.85)
ko = link(bpy.data.objects.new("key", key))
ko.location = (6.5, -1.5, 6.5)
ko.rotation_euler = (tgt - ko.location).to_track_quat("-Z", "Y").to_euler()

engine = ARGS.get("engine", "eevee")
if engine == "cycles":
    cfg = bp.PRESETS[ARGS.get("quality", "final")]
    cfg.resolution = (int(ARGS.get("w", 2400)), int(ARGS.get("h", 1500)))
    cfg.samples = int(ARGS.get("samples", 256))
    cfg.motion_blur = False
    cfg.exposure = float(ARGS.get("exposure", 0.0))
    bp.setup_render(sc, cfg)
    bp.setup_compositor(sc, bp.LensFX(glow_threshold=1.0, glow_strength=0.5, glow_size=0.7, distortion=0.0, dispersion=0.004))
else:
    for eng in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
        try:
            sc.render.engine = eng
            break
        except TypeError:
            pass
    sc.render.resolution_x, sc.render.resolution_y = int(ARGS.get("w", 2400)), int(ARGS.get("h", 1500))
    sc.view_settings.view_transform = "AgX"
world = sc.world or bpy.data.worlds.new("w")
sc.world = world
world.use_nodes = True
bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs["Color"].default_value = (0.002, 0.002, 0.003, 1)
bg.inputs["Strength"].default_value = 1.0

# hotspots for the web: where each object lands on the image (0..1, y down)
import json
from bpy_extras.object_utils import world_to_camera_view
HOT = {"agenda": (BX, BY, 1.2), "entradas": (6.3, 5.3, 1.8), "galeria": (3.15, ROOM - 0.1, 2.45),
       "club": (3.9, 3.4, 0.5), "propon": (AX, ROOM - 0.1, 1.3), "medalla": (4.1, 3.6, 3.15)}
bpy.context.view_layer.update()
hot = {k: [round(c, 4) for c in (world_to_camera_view(sc, cam, Vector(v))[0], 1 - world_to_camera_view(sc, cam, Vector(v))[1])] for k, v in HOT.items()}
json.dump(hot, open(os.path.join(HERE, "hotspots_" + ARGS.get("tag", "desktop") + ".json"), "w"), indent=1)
print("hotspots", hot)
if ARGS.get("nocomp") == "1":
    sc.compositing_node_group = None
if ARGS.get("nospots") == "1":
    for o in list(sc.objects):
        if o.type == "LIGHT" and o.data.type == "SPOT":
            bpy.data.objects.remove(o)
if ARGS.get("hide"):
    for o in list(sc.objects):
        if any(o.name.startswith(h) for h in ARGS["hide"].split(",")):
            o.hide_render = True
if ARGS.get("out"):
    sc.render.filepath = ARGS["out"]
    bpy.ops.render.render(write_still=True)
print("riad ok", len(sc.objects), "objects")
