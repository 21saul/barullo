"""The disco piece of «El riad» (the mirror star that hangs over the rug): six options, alone, at the hero's angle and scale.

  blender -b --factory-startup --python bolas.py -- out=<dir> [only=clasica,...] [samples=64]
Writes <out>/bola-<name>.png. Same preview corner as lamparas.py (whose kit this reuses), plus the spot that hits
the piece in the riad. The balls throw their dots on the walls through a gobo light at their centre (Cycles cannot
find a spot's reflection off a thousand small mirrors on its own), coloured like their tiles.

  estrella   the current one: flat 8-point star, faceted mirror, brass rim
  clasica    the classic silver ball of square mirror tiles, white dots all over the walls
  dorada     gold tiles under a pierced brass crown, a red tassel below, amber dots
  khatam     the 8-point star in 3D, cut like a gem, faceted mirror and brass edge, rose dots
  racimo     three balls at three heights: silver, gold and red, each with its own dots
  roja       a ball of red, pink and silver mirror, red and pink dots
"""
import bpy, math, os, sys
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lamparas as K

_B = {}


def mirror(key):
    """Mirror tiles in four tints, the faceted mirror of the current star, the grout and the tassel's silk."""
    if key in _B:
        return _B[key]
    tints = {"silver": (0.95, 0.95, 0.97), "gold": (1.0, 0.74, 0.36), "red": (0.95, 0.12, 0.1), "pink": (1.0, 0.32, 0.62)}
    if key in tints:
        m, _ = K.P("b_" + key, Base_Color=tints[key], Metallic=1.0, Roughness=0.035)
    elif key == "grout":
        m, _ = K.P("b_grout", Base_Color=(0.02, 0.02, 0.022), Roughness=0.6)
    elif key == "silk":
        m, _ = K.P("b_silk", Base_Color=(0.6, 0.03, 0.03), Roughness=0.45, Sheen_Weight=1.0)
    elif key == "facets":       # riad2.py's mirror: a voronoi of tilted facets in one mirror surface
        m, p = K.P("b_facets", Base_Color=(0.95, 0.95, 0.97), Metallic=1.0, Roughness=0.03)
        vo = K.node(m, "ShaderNodeTexVoronoi", Scale=26.0)
        K.L(m, K.coords(m), vo.inputs["Vector"])
        vs = K.node(m, "ShaderNodeVectorMath", operation="SUBTRACT")
        vs.inputs[1].default_value = (0.5, 0.5, 0.5)
        K.L(m, vo.outputs["Color"], vs.inputs[0])
        vk = K.node(m, "ShaderNodeVectorMath", operation="SCALE")
        vk.inputs["Scale"].default_value = 0.6
        K.L(m, vs.outputs[0], vk.inputs[0])
        ge = K.node(m, "ShaderNodeNewGeometry")
        va = K.node(m, "ShaderNodeVectorMath", operation="ADD")
        K.L(m, ge.outputs["Normal"], va.inputs[0])
        K.L(m, vk.outputs[0], va.inputs[1])
        vn = K.node(m, "ShaderNodeVectorMath", operation="NORMALIZE")
        K.L(m, va.outputs[0], vn.inputs[0])
        K.L(m, vn.outputs[0], p.inputs["Normal"])
    _B[key] = m
    return m


GOBO_IMAGE = None       # riad2.py sets it: an equirectangular field of dots (gobo_tex.py) instead of the voronoi
SYM = None              # ...and the tile rows' symmetry, so a part turn maps the ball onto itself


def gobo(name, c, energy, color, scale=13.0, dot=0.2, seed=0.0):
    """Point light at the ball's centre whose emission is a field of dots by direction: the ball's reflections.
    With GOBO_IMAGE the field is an image looked up by direction, turned about Z by the value node «gobo_angle»."""
    lt = bpy.data.lights.new(name, "POINT")
    lt.energy, lt.color, lt.shadow_soft_size = energy, color, 0.0
    lt.use_nodes = True
    nt = lt.node_tree
    em = next(n for n in nt.nodes if n.type == "EMISSION")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    if GOBO_IMAGE:
        rot = nt.nodes.new("ShaderNodeVectorRotate")
        rot.rotation_type = "AXIS_ANGLE"
        rot.inputs["Axis"].default_value = (0, 0, 1)
        val = nt.nodes.new("ShaderNodeValue")
        val.name = val.label = "gobo_angle"
        val.outputs[0].default_value = 0.0
        env = nt.nodes.new("ShaderNodeTexEnvironment")
        env.image = bpy.data.images.load(GOBO_IMAGE, check_existing=True)
        env.image.colorspace_settings.name = "Non-Color"
        env.interpolation = "Cubic"
        nt.links.new(tc.outputs["Normal"], rot.inputs["Vector"])
        nt.links.new(val.outputs[0], rot.inputs["Angle"])
        nt.links.new(rot.outputs["Vector"], env.inputs["Vector"])
        nt.links.new(env.outputs["Color"], em.inputs["Strength"])
    else:
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Location"].default_value = (seed, seed * 0.7, seed * 0.3)
        vo = nt.nodes.new("ShaderNodeTexVoronoi")
        vo.inputs["Scale"].default_value = scale
        mr = nt.nodes.new("ShaderNodeMapRange")
        mr.clamp = True
        mr.inputs["From Min"].default_value, mr.inputs["From Max"].default_value = dot * 0.75, dot
        mr.inputs["To Min"].default_value, mr.inputs["To Max"].default_value = 1.0, 0.0
        nt.links.new(tc.outputs["Normal"], mp.inputs["Vector"])
        nt.links.new(mp.outputs["Vector"], vo.inputs["Vector"])
        nt.links.new(vo.outputs["Distance"], mr.inputs["Value"])
        nt.links.new(mr.outputs["Result"], em.inputs["Strength"])
    ob = K.link(bpy.data.objects.new(name, lt))
    ob.location = c
    return ob


def tile_ball(name, R, c, mats, weights=None, tile=0.028, seed=1):
    """A mirror ball of real tiles: rows by latitude, each row as many tiles as fit, a gap of grout between them."""
    rng = np.random.default_rng(seed)
    verts, faces, idx = [], [], []
    rows = max(8, int(round(math.pi * R / tile)))
    g = 0.14
    for i in range(rows):
        la0 = -math.pi / 2 + math.pi * i / rows
        la1 = la0 + math.pi / rows
        n = max(3, int(round(2 * math.pi * R * math.cos((la0 + la1) / 2) / tile)))
        if SYM:
            n = max(SYM, SYM * int(round(n / SYM)))
        off = rng.uniform(0, 1)
        for j in range(n):
            lo0 = 2 * math.pi * (j + off) / n
            lo1 = lo0 + 2 * math.pi / n
            a0, a1 = lo0 + (lo1 - lo0) * g / 2, lo1 - (lo1 - lo0) * g / 2
            b0, b1 = la0 + (la1 - la0) * g / 2, la1 - (la1 - la0) * g / 2
            k = len(verts)
            for lo, la in ((a0, b0), (a1, b0), (a1, b1), (a0, b1)):
                verts.append((R * math.cos(la) * math.cos(lo), R * math.cos(la) * math.sin(lo), R * math.sin(la)))
            faces.append((k, k + 1, k + 2, k + 3))
            idx.append(int(rng.choice(len(mats), p=weights)) if weights else 0)
    ob = K.mesh_ob(name, verts, faces, mats[0], c, smooth=1)
    for m in mats[1:]:
        ob.data.materials.append(m)
    for poly, i in zip(ob.data.polygons, idx):
        poly.material_index = i
    grout = K.lathe(name + "_grout", [(R * 0.985 * math.sin(t), -R * 0.985 * math.cos(t)) for t in (math.pi * k / 24 for k in range(25))],
                    mirror("grout"), c, seg=48, smooth=80)
    K.no_shadow(ob, grout)       # the gobo inside must get out
    return ob


def cap(name, c, R, motor=True):
    top = (c[0], c[1], c[2] + R)
    K.lathe(name + "_cap", [(0, 0.035), (0.045, 0.028), (0.055, 0.005), (0.05, -0.012), (0, -0.012)], K.mat("brass"), top, seg=32)
    if motor:
        K.lathe(name + "_motor", [(0, 0.035), (0.03, 0.035), (0.03, 0.09), (0, 0.09)], mirror("grout"), top, seg=24)
    return (top[0], top[1], top[2] + (0.09 if motor else 0.035))


def spot_on(name, c, energy=90):
    """The narrow spot that hits the piece in the riad (riad2.py mm_spot), from the camera side, high."""
    lt = bpy.data.lights.new(name, "SPOT")
    lt.energy, lt.color, lt.spot_size, lt.spot_blend, lt.shadow_soft_size = energy, (1, 0.92, 0.88), math.radians(16), 0.6, 0.02
    ob = K.link(bpy.data.objects.new(name, lt))
    ob.location = Vector(c) + Vector((1.9, -1.6, 1.9))
    ob.rotation_euler = (Vector(c) - ob.location).to_track_quat("-Z", "Y").to_euler()


# ================================================================ the six options
def estrella(name, c):
    mm = K.curve(name + "_star", [K.star_pts(0.54)], extrude=0.08, mat=mirror("facets"))
    mm.data.bevel_depth = 0.02
    rim = K.curve(name + "_rim", [K.star_pts(0.54)], bevel=0.016, mat=K.mat("brass"), fill="NONE")
    for o in (mm, rim):
        o.rotation_euler, o.location = (math.radians(90), 0, math.radians(32)), c
    K.rod(name + "_chain", (c[0], c[1], c[2] + 0.54), (c[0], c[1], K.CEIL), 0.006, K.mat("brass"))


def clasica(name, c, R=0.3):
    tile_ball(name, R, c, [mirror("silver")])
    K.chain_up(name, cap(name, c, R))
    gobo(name + "_dots", c, 450, (1.0, 0.95, 0.9))


def dorada(name, c, R=0.28):
    tile_ball(name, R, c, [mirror("gold")], seed=2)
    # pierced brass crown over the top third, the medal's lines glowing; drop and red silk tassel below
    crown = K.lathe(name + "_crown", [(R * 1.01 * math.cos(t), R * 1.01 * math.sin(t)) for t in (math.radians(a) for a in range(38, 91, 4))] + [(0, R * 1.01)],
                    K.mat("lantern"), c, seg=48, smooth=60)
    K.torus(name + "_crown_rim", R * 1.01 * math.cos(math.radians(38)), 0.009, (c[0], c[1], c[2] + R * 1.01 * math.sin(math.radians(38))), K.mat("brass"), seg=48, mseg=8)
    K.no_shadow(crown)
    fin = (c[0], c[1], c[2] + R + 0.01)
    K.lathe(name + "_finial", [(0, 0), (0.03, 0.0), (0.014, 0.04), (0.024, 0.07), (0, 0.11)], K.mat("brass"), fin, seg=16)
    bot = (c[0], c[1], c[2] - R)
    K.lathe(name + "_drop", [(0, 0.01), (0.045, 0.0), (0.03, -0.03), (0.012, -0.06), (0.02, -0.08), (0, -0.1)], K.mat("brass"), bot, seg=24)
    for i in range(28):
        a = 2 * math.pi * i / 28
        top = Vector(bot) + Vector((0.012 * math.cos(a), 0.012 * math.sin(a), -0.09))
        K.rod(f"{name}_silk{i}", top, top + Vector((0.035 * math.cos(a), 0.035 * math.sin(a), -0.16)), 0.0035, mirror("silk"))
    K.chain_up(name, (fin[0], fin[1], fin[2] + 0.11))
    gobo(name + "_dots", c, 420, (1.0, 0.62, 0.25), seed=3.0)


def khatam(name, c, R=0.44, d=0.16):
    """The 8-point star in 3D: its outline at the waist, an apex front and back, every face a mirror facet."""
    pts = K.star_pts(R)
    n = len(pts)
    verts = [(x, 0.0, y) for x, y in pts] + [(0, -d, 0), (0, d, 0)]
    faces = [(i, (i + 1) % n, n) for i in range(n)] + [((i + 1) % n, i, n + 1) for i in range(n)]
    root = K.empty(name, c, (0, 0, math.radians(32)))
    gem = K.mesh_ob(name + "_gem", verts, faces, mirror("facets"), smooth=1)
    rim = K.curve(name + "_rim", [pts], bevel=0.012, mat=K.mat("brass"), fill="NONE")
    rim.rotation_euler = (math.radians(90), 0, 0)
    for o in (gem, rim):
        o.parent = root
    K.no_shadow(gem)
    K.rod(name + "_chain", (c[0], c[1], c[2] + R), (c[0], c[1], K.CEIL), 0.006, K.mat("brass"))
    gobo(name + "_dots", c, 360, (1.0, 0.75, 0.8), scale=11.0, seed=5.0)


def racimo(name, c):
    canopy = (c[0], c[1], c[2] + 0.62)
    for i, (dx, dy, dz, R, tint, col, e) in enumerate(((-0.2, 0.05, 0.12, 0.2, "silver", (1.0, 0.95, 0.9), 80),
                                                       (0.2, 0.1, -0.05, 0.15, "gold", (1.0, 0.62, 0.25), 60),
                                                       (-0.1, -0.12, -0.38, 0.12, "red", (1.0, 0.15, 0.1), 50))):
        cc = (c[0] + dx, c[1] + dy, c[2] + dz)
        tile_ball(f"{name}_{i}", R, cc, [mirror(tint)], tile=0.024, seed=7 + i)
        K.rod(f"{name}_chain{i}", cap(f"{name}_{i}", cc, R, motor=False), canopy, 0.004, K.mat("brass"))
        gobo(f"{name}_dots{i}", cc, e * 3, col, seed=i * 1.7)
    K.lathe(name + "_canopy", [(0, -0.02), (0.07, -0.02), (0.05, 0.02), (0, 0.03)], K.mat("brass_engr"), canopy, seg=32)
    K.chain_up(name, (canopy[0], canopy[1], canopy[2] + 0.03))


def roja(name, c, R=0.3):
    tile_ball(name, R, c, [mirror("red"), mirror("pink"), mirror("silver")], weights=[0.5, 0.3, 0.2], seed=11)
    K.chain_up(name, cap(name, c, R))
    gobo(name + "_dots_r", c, 320, (1.0, 0.12, 0.08), seed=0.0)
    gobo(name + "_dots_p", c, 240, (1.0, 0.3, 0.6), scale=12.0, seed=9.0)


def room_glow(C):
    """What the piece would mirror in the riad, seen only in reflections: the purple glass wall and the red arch."""
    for name, loc, rot, size, col in (("glow_glasswall", (-2.6, 0.2, 2.4), (0, math.radians(90), 0), (3.0, 2.6), (0.45, 0.2, 1.0)),
                                      ("glow_arch", (1.3, 0.85, 2.0), (math.radians(90), 0, 0), (0.7, 1.4), (1.0, 0.08, 0.05))):
        m, _ = K.P("m_" + name, Base_Color=(0, 0, 0), Emission_Color=col, Emission_Strength=2.5)
        me = bpy.data.meshes.new(name)
        sx, sy = size[0] / 2, size[1] / 2
        me.from_pydata([(-sx, -sy, 0), (sx, -sy, 0), (sx, sy, 0), (-sx, sy, 0)], [], [(0, 1, 2, 3)])
        me.materials.append(m)
        ob = K.link(bpy.data.objects.new(name, me))
        ob.location, ob.rotation_euler = loc, rot
        ob.visible_camera = False


BOLAS = {"estrella": estrella, "clasica": clasica, "dorada": dorada, "khatam": khatam, "racimo": racimo, "roja": roja}

if __name__ == "__main__":
    K.preview(BOLAS, "bola", ortho=1.8, extra=lambda C: (spot_on("disco_spot", C), room_glow(C)))
