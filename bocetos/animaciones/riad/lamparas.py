"""Ceiling lamps for «El riad»: six Arabic designs, each one alone at the hero's isometric angle and scale, to choose from.

  blender -b --factory-startup --python lamparas.py -- out=<dir> [only=calada,fanous] [samples=64]
Writes <out>/lampara-<name>.png (800 x 1000, 1.5 m of room in the frame height, the same for all: sizes compare).
riad2.py imports build() from here to hang the chosen one; loc is the centre of the lamp's body.

  estrella   the current one: 8-point star column of pierced brass, the medal's lines glow
  calada     pierced brass globe: real holes (stars and dots), the bulb throws the pattern on walls and floor
  mosaico    three Turkish mosaic-glass globes at three heights
  fanous     octagonal lantern, coloured glass panes with the medal star in brass, onion dome, crescent finial
  mameluca   Mamluk mosque lamp: glowing glass vase with an enamelled neck and medal roundels, three chains
  thurayya   mosque chandelier: an engraved brass ring of glass oil cups with flames, four chains to a crown
"""
import bpy, math, os, sys
from mathutils import Vector

ARGS = dict(a.split("=", 1) for a in (sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []) if "=" in a)
HERE = os.path.dirname(os.path.abspath(__file__))
MEDTEX = "C:/Users/Veintiuno/barullo-render/logo-alfombra/tex/medal"
BRASS = (0.95, 0.66, 0.32)
WARM = (1.0, 0.36, 0.1)
CEIL = 3.6 + 1.5          # chains run up out of frame


# ================================================================ small kit (same idiom as riad2.py)
def link(ob):
    bpy.context.scene.collection.objects.link(ob)
    return ob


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


def node(m, kind, **inputs):
    n = m.node_tree.nodes.new(kind)
    for k, v in inputs.items():
        if k in n.inputs:
            n.inputs[k].default_value = v
        else:
            setattr(n, k, v)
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


def mix_out(m, fac, a, b):
    """Material output = mix(a, b) by fac (0 = a)."""
    mx = node(m, "ShaderNodeMixShader")
    L(m, fac, mx.inputs[0])
    L(m, a, mx.inputs[1])
    L(m, b, mx.inputs[2])
    out = next(n for n in m.node_tree.nodes if n.type == "OUTPUT_MATERIAL")
    L(m, mx.outputs[0], out.inputs["Surface"])
    return mx


def finish(ob, smooth_angle=30):
    if ob.type == "MESH":
        ob.data.shade_smooth()
        ob.data.set_sharp_from_angle(angle=math.radians(smooth_angle))
    return ob


def mesh_ob(name, verts, faces, mat, loc=(0, 0, 0), smooth=40, uvs=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    if uvs is not None:
        lay = me.uv_layers.new(name="UVMap")
        for poly in me.polygons:
            for li in poly.loop_indices:
                lay.data[li].uv = uvs[me.loops[li].vertex_index]
    me.validate()
    me.materials.append(mat)
    ob = link(bpy.data.objects.new(name, me))
    ob.location = loc
    return finish(ob, smooth)


def lathe(name, profile, mat, loc=(0, 0, 0), seg=48, smooth=60, rot=0.0):
    """Surface of revolution of a (r, z) profile about Z; UVs: u round, v up the profile by arc length."""
    n = len(profile)
    arc = [0.0]
    for (r0, z0), (r1, z1) in zip(profile, profile[1:]):
        arc.append(arc[-1] + math.hypot(r1 - r0, z1 - z0))
    verts, uvs, faces = [], [], []
    for i in range(seg + 1):                 # seam column doubled so the texture wraps cleanly
        a = 2 * math.pi * i / seg + rot
        verts += [(r * math.cos(a), r * math.sin(a), z) for r, z in profile]
        uvs += [(i / seg, s / arc[-1]) for s in arc]
    for i in range(seg):
        for k in range(n - 1):
            faces.append((i * n + k, (i + 1) * n + k, (i + 1) * n + k + 1, i * n + k + 1))
    ob = mesh_ob(name, verts, faces, mat, loc, smooth, uvs)
    # weld the seam for shading (UVs stay split)
    return ob


def cyl(name, r, h, loc, mat, verts=12):
    return lathe(name, [(0, -h / 2), (r, -h / 2), (r, h / 2), (0, h / 2)], mat, loc, seg=verts, smooth=30)


def rod(name, a, b, r, mat):
    """A thin cylinder from a to b (chains)."""
    a, b = Vector(a), Vector(b)
    ob = cyl(name, r, (b - a).length, (a + b) / 2, mat, verts=8)
    ob.rotation_euler = (b - a).to_track_quat("Z", "Y").to_euler()
    return ob


def torus(name, R, r, loc, mat, rot=(0, 0, 0), seg=48, mseg=10, arc=2 * math.pi):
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


def star_pts(R, rot=22.5):
    ri = R * math.cos(math.radians(45)) / math.cos(math.radians(22.5))
    return [((R if k % 2 == 0 else ri) * math.cos(math.radians(22.5 * k + rot)),
             (R if k % 2 == 0 else ri) * math.sin(math.radians(22.5 * k + rot))) for k in range(16)]


def curve(name, polys, extrude=0.0, bevel=0.0, mat=None, fill="BOTH"):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "2D" if fill != "NONE" else "3D"
    if fill != "NONE":
        cu.fill_mode = fill
    cu.extrude, cu.bevel_depth, cu.bevel_resolution = extrude, bevel, 3
    for pts in polys:
        sp = cu.splines.new("POLY")
        sp.points.add(len(pts) - 1)
        for pt, (x, y) in zip(sp.points, pts):
            pt.co = (x, y, 0, 1)
        sp.use_cyclic_u = True
    if mat:
        cu.materials.append(mat)
    return link(bpy.data.objects.new(name, cu))


def empty(name, loc=(0, 0, 0), rot=(0, 0, 0)):
    e = link(bpy.data.objects.new(name, None))
    e.location, e.rotation_euler = loc, rot
    return e


def light(name, loc, energy, color=WARM, size=0.03):
    lt = bpy.data.lights.new(name, "POINT")
    lt.energy, lt.color, lt.shadow_soft_size = energy, color, size
    ob = link(bpy.data.objects.new(name, lt))
    ob.location = loc
    return ob


def no_shadow(*obs):
    """Shades that glow by emission: the lamp's light must get out through them."""
    for o in obs:
        o.visible_shadow = False
    return obs


# ================================================================ materials (built once, on demand)
_M = {}


def mat(key):
    if key in _M:
        return _M[key]
    if key == "brass":
        m, p = P("l_brass", Base_Color=BRASS, Metallic=1.0, Roughness=0.24)
    elif key == "brass_dark":
        m, p = P("l_brass_dark", Base_Color=(0.55, 0.36, 0.16), Metallic=1.0, Roughness=0.35)
    elif key == "brass_engr":
        m, p = P("l_brass_engr", Base_Color=BRASS, Metallic=1.0, Roughness=0.26)
        t = image(m, os.path.join(MEDTEX, "arabesco-lines.png"), coords(m, scale=(2.2,) * 3), "Non-Color", box=True)
        b = node(m, "ShaderNodeBump", Strength=0.5, Distance=0.004)
        L(m, t.outputs["Color"], b.inputs["Height"])
        L(m, b.outputs["Normal"], p.inputs["Normal"])
    elif key == "lantern":      # pierced brass: the medal's lines glow from inside (the current lantern)
        m, p = P("l_lantern", Base_Color=BRASS, Metallic=1.0, Roughness=0.28, Emission_Color=(1.0, 0.33, 0.08))
        t = image(m, os.path.join(MEDTEX, "arabesco-lines.png"), coords(m, scale=(2.4,) * 3), "Non-Color", box=True)
        mul = node(m, "ShaderNodeMath", operation="MULTIPLY")
        mul.inputs[1].default_value = 7.0
        L(m, t.outputs["Color"], mul.inputs[0])
        L(m, mul.outputs["Value"], p.inputs["Emission Strength"])
    elif key == "calada":       # real holes: the mask is the transparency, the brass casts the pattern
        m, p = P("l_calada", Base_Color=BRASS, Metallic=1.0, Roughness=0.3)
        t = image(m, os.path.join(HERE, "calada.png"), coords(m, "UV"), "Non-Color")
        mix_out(m, t.outputs["Color"], p.outputs["BSDF"], node(m, "ShaderNodeBsdfTransparent").outputs[0])
    elif key == "glass":
        m, p = P("l_glass", Base_Color=(1, 0.97, 0.92), Transmission_Weight=1.0, Roughness=0.02, IOR=1.5)
    elif key == "flame":
        m, p = P("l_flame", Base_Color=(1, 0.6, 0.2), Emission_Color=(1.0, 0.55, 0.18), Emission_Strength=60.0)
    elif key == "oil":
        m, p = P("l_oil", Base_Color=(0.9, 0.5, 0.1), Emission_Color=(1.0, 0.45, 0.1), Emission_Strength=1.5, Roughness=0.05)
    elif key.startswith("mosaic"):
        pal = {"mosaic0": [(0.85, 0.04, 0.03), (1.0, 0.42, 0.05), (0.95, 0.12, 0.45), (1.0, 0.7, 0.15), (0.5, 0.02, 0.02)],
               "mosaic1": [(0.95, 0.12, 0.45), (0.45, 0.08, 0.75), (0.85, 0.04, 0.03), (1.0, 0.42, 0.05), (0.15, 0.25, 0.85)],
               "mosaic2": [(1.0, 0.42, 0.05), (1.0, 0.7, 0.15), (0.85, 0.04, 0.03), (0.05, 0.5, 0.45), (0.95, 0.12, 0.45)]}[key]
        m, glass = P("l_" + key, Roughness=0.06, Coat_Weight=1.0)
        v = coords(m)
        vo = node(m, "ShaderNodeTexVoronoi", Scale=34.0)
        L(m, v, vo.inputs["Vector"])
        ve = node(m, "ShaderNodeTexVoronoi", Scale=34.0, feature="DISTANCE_TO_EDGE")
        L(m, v, ve.inputs["Vector"])
        sep = node(m, "ShaderNodeSeparateColor")
        L(m, vo.outputs["Color"], sep.inputs["Color"])
        ramp = node(m, "ShaderNodeValToRGB")
        cr = ramp.color_ramp
        cr.interpolation = "CONSTANT"
        while len(cr.elements) < len(pal):
            cr.elements.new(0.5)
        for i, (el, c) in enumerate(zip(cr.elements, pal)):
            el.position, el.color = i / len(pal), (*c, 1)
        L(m, sep.outputs[0], ramp.inputs["Fac"])
        L(m, ramp.outputs["Color"], glass.inputs["Base Color"])
        L(m, ramp.outputs["Color"], glass.inputs["Emission Color"])
        glass.inputs["Emission Strength"].default_value = 2.2
        b = node(m, "ShaderNodeBump", Strength=0.35, Distance=0.004, invert=True)    # each tessera a little dome
        L(m, vo.outputs["Distance"], b.inputs["Height"])
        L(m, b.outputs["Normal"], glass.inputs["Normal"])
        grout = node(m, "ShaderNodeBsdfPrincipled")
        grout.inputs["Base Color"].default_value = (*BRASS, 1)
        grout.inputs["Metallic"].default_value, grout.inputs["Roughness"].default_value = 1.0, 0.4
        g = node(m, "ShaderNodeMapRange", clamp=True)
        g.inputs["From Min"].default_value, g.inputs["From Max"].default_value = 0.035, 0.06
        g.inputs["To Min"].default_value, g.inputs["To Max"].default_value = 1.0, 0.0
        L(m, ve.outputs["Distance"], g.inputs["Value"])
        mix_out(m, g.outputs["Result"], glass.outputs["BSDF"], grout.outputs["BSDF"])
    elif key.startswith("pane"):  # fanous glass: colour glows, the medal star drawn over it in brass
        c = {"pane0": (0.9, 0.05, 0.03), "pane1": (1.0, 0.42, 0.05), "pane2": (0.95, 0.12, 0.45)}[key]
        m, glass = P("l_" + key, Base_Color=c, Emission_Color=c, Emission_Strength=1.8, Roughness=0.08, Coat_Weight=1.0)
        uv = coords(m, "UV", scale=(1.0, 3.0, 1.0))
        t = image(m, os.path.join(MEDTEX, "arabesco-lines.png"), uv, "Non-Color")
        br = node(m, "ShaderNodeBsdfPrincipled")
        br.inputs["Base Color"].default_value = (*BRASS, 1)
        br.inputs["Metallic"].default_value, br.inputs["Roughness"].default_value = 1.0, 0.3
        mix_out(m, t.outputs["Color"], glass.outputs["BSDF"], br.outputs["BSDF"])
    elif key == "mameluca":     # glowing glass, enamel bands where the mask says so
        m, glass = P("l_mameluca", Base_Color=(0.7, 0.4, 0.16), Emission_Color=(1.0, 0.48, 0.15), Emission_Strength=1.0,
                     Roughness=0.04, Coat_Weight=1.0, Transmission_Weight=0.4)
        uv = coords(m, "UV")
        col = image(m, os.path.join(HERE, "mameluca.png"), uv)
        msk = image(m, os.path.join(HERE, "mameluca_mask.png"), uv, "Non-Color")
        en = node(m, "ShaderNodeBsdfPrincipled")
        L(m, col.outputs["Color"], en.inputs["Base Color"])
        L(m, col.outputs["Color"], en.inputs["Emission Color"])
        en.inputs["Emission Strength"].default_value = 0.9
        en.inputs["Roughness"].default_value, en.inputs["Coat Weight"].default_value = 0.2, 1.0
        mix_out(m, msk.outputs["Color"], glass.outputs["BSDF"], en.outputs["BSDF"])
    else:
        raise KeyError(key)
    _M[key] = m
    return m


def chain_up(name, top):
    return rod(name + "_chain", top, (top[0], top[1], CEIL), 0.005, mat("brass"))


# ================================================================ the six designs; each returns (root, size)
def estrella(name, c, R=0.24, h=0.42):
    """The current lantern: 8-point star column, pierced brass, a brass ring at each end."""
    pts = star_pts(R)
    n = len(pts)
    z0 = -h / 2
    verts = [(0, 0, z0 - 0.16)]
    verts += [(px * 0.55, py * 0.55, z0 - 0.06) for px, py in pts]
    verts += [(px, py, z0) for px, py in pts]
    verts += [(px, py, z0 + h) for px, py in pts]
    verts += [(px * 0.6, py * 0.6, z0 + h + 0.08) for px, py in pts]
    verts += [(0, 0, z0 + h + 0.2)]
    faces = [(0, 1 + (i + 1) % n, 1 + i) for i in range(n)]
    for ring in range(4):
        b = 1 + ring * n
        faces += [(b + i, b + (i + 1) % n, b + n + (i + 1) % n, b + n + i) for i in range(n)]
    top, b = 1 + 4 * n, 1 + 3 * n
    faces += [(b + i, b + (i + 1) % n, top) for i in range(n)]
    root = empty(name, c, (0, 0, math.radians(15)))
    parts = [mesh_ob(name + "_body", verts, faces, mat("lantern"), smooth=20)]
    for zz in (z0, z0 + h):
        r = curve(name + "_ring", [pts], bevel=0.008, mat=mat("brass"), fill="NONE")
        r.location = (0, 0, zz)
        parts.append(r)
    parts.append(lathe(name + "_finial", [(0, 0), (0.025, 0.0), (0.012, 0.05), (0.02, 0.08), (0, 0.12)], mat("brass"), (0, 0, z0 + h + 0.18), seg=12))
    for p in parts:
        p.parent = root
    chain_up(name, (c[0], c[1], c[2] + z0 + h + 0.3))
    light(name + "_light", c, 22, size=0.08)
    return root


def calada(name, c, R=0.21, Hh=0.18):
    """Pierced brass globe: the holes are real, so the bulb draws stars on the walls and the floor."""
    prof = [(R * math.sin(t), -Hh * math.cos(t)) for t in (math.pi * k / 40 for k in range(41))]
    globe = lathe(name + "_globe", prof, mat("calada"), c, seg=96, smooth=80)
    cap = lathe(name + "_cap", [(0, Hh + 0.004), (0.075, Hh - 0.012), (0.08, Hh - 0.005), (0.05, Hh + 0.02), (0.022, Hh + 0.05),
                                (0.03, Hh + 0.075), (0.012, Hh + 0.1), (0, Hh + 0.11)], mat("brass"), c, seg=32)
    foot = lathe(name + "_foot", [(0, -Hh - 0.004), (0.07, -Hh + 0.012), (0.075, -Hh + 0.004), (0.04, -Hh - 0.02),
                                  (0.025, -Hh - 0.06), (0.012, -Hh - 0.1), (0, -Hh - 0.12)], mat("brass"), c, seg=32)
    bulb = lathe(name + "_bulb", [(0, -0.03), (0.022, -0.015), (0.022, 0.015), (0, 0.03)], mat("flame"), c, seg=16)
    no_shadow(bulb)
    chain_up(name, (c[0], c[1], c[2] + Hh + 0.1))
    light(name + "_light", c, 45, size=0.012)
    return globe


def mosaico(name, c):
    """Three Turkish mosaic globes, each a different palette of glass, hung at three heights from one canopy."""
    out = []
    for i, (dx, dy, dz, r, key) in enumerate(((-0.17, 0.08, 0.06, 0.15, "mosaic0"), (0.16, -0.06, -0.12, 0.13, "mosaic1"),
                                              (0.02, 0.2, -0.3, 0.105, "mosaic2"))):
        cc = (c[0] + dx, c[1] + dy, c[2] + dz)
        prof = [(r * math.sin(t) * (1.0 + 0.06 * math.sin(2 * t)), -r * 0.92 * math.cos(t)) for t in (math.pi * k / 28 for k in range(3, 26))]
        prof = [(0.03, prof[0][1] - 0.01)] + prof + [(0.035, prof[-1][1] + 0.01)]
        g = lathe(f"{name}_globe{i}", prof, mat(key), cc, seg=64, smooth=80)
        no_shadow(g)
        top = prof[-1][1]
        cap = lathe(f"{name}_cap{i}", [(0, top + 0.06), (0.012, top + 0.055), (0.02, top + 0.03), (0.05, top + 0.01), (0.055, top - 0.005), (0, top - 0.005)],
                    mat("brass"), cc, seg=24)
        bot = prof[0][1]
        drop = lathe(f"{name}_drop{i}", [(0, bot + 0.005), (0.045, bot + 0.005), (0.04, bot - 0.012), (0.018, bot - 0.03), (0.012, bot - 0.06), (0.02, bot - 0.075),
                                          (0, bot - 0.1)], mat("brass"), cc, seg=24)
        rod(f"{name}_chain{i}", (cc[0], cc[1], cc[2] + top + 0.06), (c[0], c[1], c[2] + 0.55), 0.004, mat("brass"))
        light(f"{name}_light{i}", cc, 12, size=0.03)
        out.append(g)
    canopy = lathe(name + "_canopy", [(0, -0.02), (0.07, -0.02), (0.05, 0.02), (0, 0.03)], mat("brass_engr"), (c[0], c[1], c[2] + 0.55), seg=32)
    chain_up(name, (c[0], c[1], c[2] + 0.58))
    return out[0]


def fanous(name, c, R=0.17, h=0.4, k=0.8):
    """Moroccan fanous: octagonal, three colours of glass with the Barullo medal in brass, pierced onion dome, crescent."""
    root = empty(name, c)
    parts = []
    ang = [math.radians(22.5 + 45 * i) for i in range(9)]
    for i in range(8):
        a0, a1 = ang[i], ang[i + 1]
        ri = R * 0.985
        v = [(ri * math.cos(a0), ri * math.sin(a0), -h / 2), (ri * math.cos(a1), ri * math.sin(a1), -h / 2),
             (ri * math.cos(a1), ri * math.sin(a1), h / 2), (ri * math.cos(a0), ri * math.sin(a0), h / 2)]
        pane = mesh_ob(f"{name}_pane{i}", v, [(0, 1, 2, 3)], mat(f"pane{i % 3}"), smooth=5, uvs=[(0, 0), (1, 0), (1, 1), (0, 1)])
        no_shadow(pane)
        parts.append(pane)
        parts.append(rod(f"{name}_post{i}", (R * math.cos(a0), R * math.sin(a0), -h / 2 - 0.012), (R * math.cos(a0), R * math.sin(a0), h / 2 + 0.012), 0.007, mat("brass")))
    octo = [(R * math.cos(a), R * math.sin(a)) for a in ang[:8]]
    for zz in (-h / 2, h / 2, h / 2 + 0.055):
        r = curve(name + "_ring", [octo], bevel=0.009, mat=mat("brass"), fill="NONE")
        r.location = (0, 0, zz)
        parts.append(r)
    crest = lathe(name + "_crest", [(R, h / 2), (R * 1.01, h / 2 + 0.055)], mat("lantern"), (0, 0, 0), seg=8, smooth=5, rot=math.radians(22.5))
    no_shadow(crest)
    dome = lathe(name + "_dome", [(R * 1.0, h / 2 + 0.055), (R * 1.08, h / 2 + 0.1), (R * 1.0, h / 2 + 0.16), (R * 0.72, h / 2 + 0.22),
                                  (R * 0.38, h / 2 + 0.27), (R * 0.18, h / 2 + 0.31), (0.02, h / 2 + 0.345), (0, h / 2 + 0.35)],
                 mat("lantern"), (0, 0, 0), seg=8, smooth=5, rot=math.radians(22.5))
    no_shadow(dome)
    base = lathe(name + "_base", [(0, -h / 2 - 0.15), (0.02, -h / 2 - 0.14), (0.06, -h / 2 - 0.1), (R * 0.75, -h / 2 - 0.04), (R, -h / 2)],
                 mat("brass_engr"), (0, 0, 0), seg=8, smooth=5, rot=math.radians(22.5))
    drop = lathe(name + "_drop", [(0, -h / 2 - 0.15), (0.022, -h / 2 - 0.17), (0.012, -h / 2 - 0.21), (0.02, -h / 2 - 0.23), (0, -h / 2 - 0.26)],
                 mat("brass"), (0, 0, 0), seg=16)
    neck = lathe(name + "_neck", [(0.022, h / 2 + 0.345), (0.03, h / 2 + 0.37), (0.012, h / 2 + 0.4), (0.024, h / 2 + 0.42), (0.008, h / 2 + 0.45)],
                 mat("brass"), (0, 0, 0), seg=16)
    # the crescent (hilal) on top, facing the camera
    out_c = [(0.06 * math.cos(t), 0.06 * math.sin(t)) for t in (2 * math.pi * k / 48 for k in range(48))]
    cres = [(x, y) for x, y in out_c if math.hypot(x - 0.025, y - 0.012) > 0.05]
    inner = [(0.025 + 0.05 * math.cos(t), 0.012 + 0.05 * math.sin(t)) for t in (2 * math.pi * k / 48 for k in range(48))]
    inner = [(x, y) for x, y in inner if math.hypot(x, y) < 0.06][::-1]
    hilal = curve(name + "_hilal", [cres + inner], extrude=0.006, mat=mat("brass"))
    hilal.rotation_euler = (math.radians(90), 0, math.radians(40))
    hilal.location = (0, 0, h / 2 + 0.5)
    parts += [crest, dome, base, drop, neck, hilal]
    for p in parts:
        p.parent = root
    root.scale = (k, k, k)
    chain_up(name, (c[0], c[1], c[2] + k * (h / 2 + 0.45)))
    light(name + "_light", c, 30, size=0.03)
    return root


def mameluca(name, c):
    """Mamluk mosque lamp: a glass vase glowing from inside, enamelled bands, six glass loops, three chains to a hook."""
    prof = [(0.0, 0.0), (0.055, 0.0), (0.062, 0.012), (0.045, 0.03), (0.075, 0.06), (0.125, 0.11), (0.145, 0.16), (0.135, 0.2), (0.1, 0.235),
            (0.088, 0.26), (0.095, 0.3), (0.118, 0.36), (0.148, 0.42), (0.162, 0.45)]
    base = Vector(c) - Vector((0, 0, 0.23))
    body = lathe(name + "_glass", prof, mat("mameluca"), base, seg=72, smooth=70)
    no_shadow(body)
    loops = []
    for i in range(6):
        a = 2 * math.pi * i / 6
        p = base + Vector((0.146 * math.cos(a), 0.146 * math.sin(a), 0.165))
        lp = torus(f"{name}_loop{i}", 0.017, 0.004, p, mat("glass"), rot=(math.radians(90), 0, a + math.pi / 2), seg=20, mseg=6)
        loops.append(lp)
    hook = base + Vector((0, 0, 0.75))
    for i in range(0, 6, 2):
        a = 2 * math.pi * i / 6
        rod(f"{name}_chain{i}", base + Vector((0.16 * math.cos(a), 0.16 * math.sin(a), 0.18)), hook, 0.003, mat("brass"))
    lathe(name + "_hook", [(0, -0.02), (0.035, -0.01), (0.04, 0.0), (0.02, 0.02), (0.012, 0.05), (0, 0.06)], mat("brass_engr"), hook, seg=24)
    # inside: the oil glass on its stem and the flame
    lathe(name + "_cup", [(0.0, 0.05), (0.008, 0.05), (0.008, 0.12), (0.04, 0.17), (0.0, 0.17)], mat("glass"), base, seg=24)
    lathe(name + "_oil", [(0, 0.16), (0.036, 0.16), (0.034, 0.168), (0, 0.168)], mat("oil"), base, seg=24)
    fl = lathe(name + "_flame", [(0, 0.168), (0.007, 0.178), (0.006, 0.19), (0, 0.205)], mat("flame"), base, seg=12)
    no_shadow(fl)
    chain_up(name, tuple(hook + Vector((0, 0, 0.06))))
    light(name + "_light", base + Vector((0, 0, 0.19)), 12, size=0.02)
    return body


def thurayya(name, c, R=0.4):
    """Mosque chandelier: an engraved brass band holding ten glass oil cups, four chains to a pierced crown."""
    band = lathe(name + "_band", [(R - 0.012, -0.03), (R + 0.012, -0.03), (R + 0.012, 0.03), (R - 0.012, 0.03), (R - 0.012, -0.03)],
                 mat("brass_engr"), c, seg=96, smooth=30)
    for zz in (-0.03, 0.03):
        torus(name + "_lip", R, 0.007, (c[0], c[1], c[2] + zz), mat("brass"), seg=96, mseg=8)
    for i in range(10):
        a = 2 * math.pi * (i + 0.5) / 10
        p = (c[0] + R * math.cos(a), c[1] + R * math.sin(a), c[2] - 0.03)
        cup = lathe(f"{name}_cup{i}", [(0.0, -0.11), (0.01, -0.11), (0.014, -0.08), (0.042, -0.02), (0.048, 0.035), (0.046, 0.04)],
                    mat("glass"), p, seg=24)
        no_shadow(cup)
        lathe(f"{name}_oil{i}", [(0, -0.03), (0.038, -0.03), (0.04, -0.022), (0, -0.022)], mat("oil"), p, seg=20)
        fl = lathe(f"{name}_flame{i}", [(0, -0.022), (0.006, -0.012), (0.005, 0.0), (0, 0.016)], mat("flame"), p, seg=10)
        no_shadow(fl)
        light(f"{name}_light{i}", (p[0], p[1], p[2] + 0.0), 3.5, (1.0, 0.45, 0.14), size=0.01)
    crown = (c[0], c[1], c[2] + 0.55)
    for i in range(4):
        a = 2 * math.pi * i / 4 + math.radians(18)
        rod(f"{name}_chain{i}", (c[0] + R * math.cos(a), c[1] + R * math.sin(a), c[2] + 0.03), crown, 0.004, mat("brass"))
    ball = lathe(name + "_crown", [(0, -0.06), (0.05, -0.04), (0.06, 0.0), (0.05, 0.04), (0, 0.06)], mat("lantern"), crown, seg=24)
    no_shadow(ball)
    light(name + "_crown_light", crown, 2, size=0.01)
    rod(name + "_pendant_rod", crown, (c[0], c[1], c[2] - 0.12), 0.003, mat("brass"))
    lathe(name + "_pendant", [(0, 0.0), (0.03, -0.02), (0.035, -0.05), (0.015, -0.09), (0.02, -0.11), (0, -0.14)], mat("brass"), (c[0], c[1], c[2] - 0.12), seg=24)
    chain_up(name, (crown[0], crown[1], crown[2] + 0.06))
    return band


DESIGNS = {"estrella": estrella, "calada": calada, "mosaico": mosaico, "fanous": fanous, "mameluca": mameluca, "thurayya": thurayya}


def build(kind, c):
    """Hang design `kind` with its body centred on c; returns the objects it added (for the audit in riad2.py)."""
    before = set(bpy.data.objects)
    DESIGNS[kind](f"lamp_{kind}", tuple(c))
    return [o for o in bpy.data.objects if o not in before]


# ================================================================ preview stage: a corner of the riad around one piece
def preview(designs, prefix, ortho=1.5, extra=None):
    """Render each of `designs` (name -> builder(name, centre)) alone in the corner. extra(centre) adds shared lights."""
    sys.path.insert(0, "Z:/home/ddev/www/barullo/tools/blender-pipeline")
    import barullo_pipeline as bp
    sc = bpy.context.scene
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    OUT = ARGS.get("out", HERE)
    only = ARGS.get("only", ",".join(designs)).split(",")

    tad, p = P("tadelakt", Base_Color=(0.075, 0.010, 0.009), Roughness=0.55, Coat_Weight=0.25)
    nz = node(tad, "ShaderNodeTexNoise", Scale=5.0)
    L(tad, coords(tad), nz.inputs["Vector"])
    b = node(tad, "ShaderNodeBump", Strength=0.12)
    L(tad, nz.outputs["Fac"], b.inputs["Height"])
    L(tad, b.outputs["Normal"], p.inputs["Normal"])
    floor, _ = P("floor", Base_Color=(0.011, 0.010, 0.010), Roughness=0.2, Coat_Weight=0.6, Coat_Roughness=0.05)

    def plane(name, size, loc, rot, m):
        me = bpy.data.meshes.new(name)
        sx, sy = size[0] / 2, size[1] / 2
        me.from_pydata([(-sx, -sy, 0), (sx, -sy, 0), (sx, sy, 0), (-sx, sy, 0)], [], [(0, 1, 2, 3)])
        me.materials.append(m)
        ob = link(bpy.data.objects.new(name, me))
        ob.location, ob.rotation_euler = loc, rot
        return ob

    C = Vector((0, 0, 2.4))                       # centre of the piece; floor 2.4 m below as in the riad
    plane("back", (8, 8), (0, 1.0, 2), (math.radians(90), 0, 0), tad)
    plane("left", (8, 8), (-1.0, 0, 2), (0, math.radians(90), 0), tad)
    plane("floor", (8, 8), (0, 0, 0), (0, 0, 0), floor)

    cam = link(bpy.data.objects.new("cam", bpy.data.cameras.new("cam")))
    sc.camera = cam
    cam.data.type, cam.data.ortho_scale, cam.data.clip_end = "ORTHO", float(ARGS.get("ortho", ortho)), 100
    dirv = Vector((1.0, -0.85, 0.82)).normalized()
    tgt = C + Vector((0, 0, -0.12))               # the piece a touch above the middle, the riad walls behind
    cam.location = tgt + dirv * 20
    cam.rotation_euler = (-dirv).to_track_quat("-Z", "Y").to_euler()

    def area(name, loc, energy, color, size, target):
        lt = bpy.data.lights.new(name, "AREA")
        lt.energy, lt.color, lt.size = energy, color, size
        ob = link(bpy.data.objects.new(name, lt))
        ob.location = loc
        ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()

    area("key", (3, -2.5, 4.5), 40, (1.0, 0.9, 0.85), 3.0, C)           # the room's key, dim
    area("glasswall", (-0.9, -0.5, 1.5), 25, (0.45, 0.2, 1.0), 2.5, C)  # purple from the glass-block wall
    if extra:
        extra(C)

    world = sc.world or bpy.data.worlds.new("w")
    sc.world = world
    world.use_nodes = True
    next(n for n in world.node_tree.nodes if n.type == "BACKGROUND").inputs["Color"].default_value = (0.002, 0.002, 0.003, 1)

    cfg = bp.PRESETS["animation"]
    cfg.resolution, cfg.resolution_percentage = (800, 1000), int(ARGS.get("pct", 100))
    cfg.samples, cfg.adaptive_threshold, cfg.motion_blur = int(ARGS.get("samples", 64)), 0.03, False
    bp.setup_render(sc, cfg)
    bp.setup_compositor(sc, bp.LensFX(glow_threshold=1.0, glow_strength=0.45, glow_size=0.7, distortion=0.0, dispersion=0.003))

    groups = {}
    for k in only:
        before = set(bpy.data.objects)
        designs[k](f"{prefix}_{k}", tuple(C))
        groups[k] = [o for o in bpy.data.objects if o not in before]
    for k in only:
        for kk, obs in groups.items():
            for o in obs:
                o.hide_render = kk != k
        sc.render.filepath = os.path.join(OUT, f"{prefix}-{k}.png")
        bpy.ops.render.render(write_still=True)
        print("rendered", k, flush=True)


if __name__ == "__main__":
    preview(DESIGNS, "lampara")
