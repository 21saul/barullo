"""Lata Barullo: a 330 ml can in dark chrome with the whole label embossed in the metal (the reference is the
«nkbs gaseosa» prototype by noakabes on Pinterest, 848084173626196850): slow spin, tilted, condensation, black.

blender -b --factory-startup --python lata.py -- key=value ...
  export=C:/.../lata.glb           geometry + UVs + loop (untextured: the web preview loads the maps itself)
  still=C:/.../a.png frame=60      one frame (engine=eevee|cycles, res=50)
  anim=C:/.../frames               Cycles frames of the whole loop
  finish=cromo|rojo                cromo: all chrome, logo polished on satin · rojo: logo in red enamel
  fmt=square|wide                  1080x1080 or 2240x960
  loop=12 fps=30                   one full turn per loop
"""
import bpy, math, sys
import numpy as np
from mathutils import Vector, Quaternion

sys.path.insert(0, "Z:/home/ddev/www/barullo/tools/blender-pipeline")
import barullo_pipeline as bp

ARGS = dict(a.split("=", 1) for a in sys.argv[sys.argv.index("--") + 1:] if "=" in a) if "--" in sys.argv else {}
TEX = ARGS.get("tex", "C:/Users/Veintiuno/barullo-render/lata/tex")
FINISH = ARGS.get("finish", "cromo")
FMT = ARGS.get("fmt", "square")
FPS = int(ARGS.get("fps", 30))
LOOP = float(ARGS.get("loop", 12))
NF = int(round(LOOP * FPS))

sc = bpy.context.scene
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
sc.render.fps = FPS
sc.frame_start, sc.frame_end = 1, NF

# ----------------------------------------------------------------------------- the can (metres; 330 ml standard)
# profile (radius, height) in mm from the base chime up to the lid; the label wraps z = 11..101
PROFILE = [
    (0.0, 6.0), (10.0, 6.2), (18.0, 5.0), (23.0, 2.2), (25.5, 0.4), (26.8, 0.0), (28.2, 0.3), (30.2, 1.6), (32.0, 4.2),
    (33.0, 7.5), (33.15, 11.0), (33.15, 101.0), (33.0, 103.0), (31.5, 105.8), (29.3, 108.6), (27.6, 111.2), (27.1, 113.2),
    (27.4, 114.3), (28.4, 115.0), (28.9, 115.8), (28.3, 116.4), (27.2, 116.0), (26.5, 114.6), (26.2, 113.2), (0.0, 113.0),
]
LABEL_Z = (11.0, 101.0)
SEG = 160


def can_mesh(name):
    """Lathe of the profile with a seam column so the label UV does not wrap; v = 0 at the top of the label."""
    verts, faces, uvs = [], [], []
    rings = []
    for (r, z) in PROFILE:
        ring = []
        for j in range(SEG + 1):
            a = 2 * math.pi * j / SEG
            verts.append((r * 1e-3 * math.cos(a), r * 1e-3 * math.sin(a), z * 1e-3))
            ring.append(len(verts) - 1)
        rings.append(ring)
    def uv(j, z):
        return (j / SEG, (z - LABEL_Z[0]) / (LABEL_Z[1] - LABEL_Z[0]))
    for i in range(len(PROFILE) - 1):
        (r0, z0), (r1, z1) = PROFILE[i], PROFILE[i + 1]
        for j in range(SEG):
            a, b, c, d = rings[i][j], rings[i][j + 1], rings[i + 1][j + 1], rings[i + 1][j]
            if r0 < 1e-6:
                faces.append((a, c, d)); uvs.append((uv(j, z0), uv(j + 1, z1), uv(j, z1)))
            elif r1 < 1e-6:
                faces.append((a, b, c)); uvs.append((uv(j, z0), uv(j + 1, z0), uv(j + 1, z1)))
            else:
                faces.append((a, b, c, d)); uvs.append((uv(j, z0), uv(j + 1, z0), uv(j + 1, z1), uv(j, z1)))
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    layer = me.uv_layers.new(name="UVMap")
    k = 0
    for f, fuv in zip(me.polygons, uvs):
        for li, u in zip(f.loop_indices, fuv):
            layer.data[li].uv = u
    me.validate()
    me.shade_smooth()
    me.set_sharp_from_angle(angle=math.radians(40))
    return me


def material_slots(me):
    """Slot 0: the label band (z inside LABEL_Z); slot 1: bare aluminium for the rest."""
    for f in me.polygons:
        zc = sum(me.vertices[v].co.z for v in f.vertices) / len(f.vertices) * 1e3
        f.material_index = 0 if LABEL_Z[0] - 0.5 <= zc <= LABEL_Z[1] + 0.5 else 1


def principled(name, base, metallic=1.0, rough=0.2):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    p.inputs["Base Color"].default_value = (*base, 1)
    p.inputs["Metallic"].default_value = metallic
    p.inputs["Roughness"].default_value = rough
    return m, p


def tex(nt, path, non_color=False):
    t = nt.nodes.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(path)
    if non_color:
        t.image.colorspace_settings.name = "Non-Color"
    return t


def label_material(finish):
    """Colour, roughness and metallic from the label maps, relief from the normal map (same maps as the web)."""
    m, p = principled("MAT-label", (0.5, 0.5, 0.5))
    nt = m.node_tree
    L = nt.links.new
    col = tex(nt, f"{TEX}/color-{finish}.png")
    L(col.outputs["Color"], p.inputs["Base Color"])
    mr = tex(nt, f"{TEX}/mr-{finish}.png", True)
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    L(mr.outputs["Color"], sep.inputs["Color"])
    L(sep.outputs["Green"], p.inputs["Roughness"])
    L(sep.outputs["Blue"], p.inputs["Metallic"])
    nm = tex(nt, f"{TEX}/normal.png", True)
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.inputs["Strength"].default_value = float(ARGS.get("relief", 1.0))
    L(nm.outputs["Color"], nmap.inputs["Color"])
    L(nmap.outputs["Normal"], p.inputs["Normal"])
    return m


root = bpy.data.objects.new("RIG-tilt", None)          # the tilt; the can spins inside it
sc.collection.objects.link(root)
root.rotation_euler = (math.radians(float(ARGS.get("tilt", 24))), math.radians(8), 0)
spin = bpy.data.objects.new("RIG-spin", None)
sc.collection.objects.link(spin)
spin.parent = root
spin.location = (0, 0, -0.058)                          # spin about the can's middle

me = can_mesh("can")
material_slots(me)
can = bpy.data.objects.new("can", me)
sc.collection.objects.link(can)
can.parent = spin
M_ALU = principled("MAT-alu", (0.30, 0.30, 0.32), 1.0, 0.20)[0]   # the lid and base in the same black chrome
me.materials.append(principled("MAT-label", (0.5, 0.5, 0.5))[0])   # plain placeholder: swapped for the textured one after export
me.materials.append(M_ALU)

# lid: opening score and the tab (a flat ring with a rivet), sitting in the recess
lid_z = 0.1131
bpy.ops.mesh.primitive_torus_add(major_radius=0.0085, minor_radius=0.0016, major_segments=48, minor_segments=10)
tab = bpy.context.object
tab.name = "tab"
tab.scale = (1.0, 0.72, 0.45)
tab.location = (0.004, 0, lid_z + 0.0012)
tab.parent = spin
tab.data.shade_smooth()
tab.data.materials.append(M_ALU)
bpy.ops.mesh.primitive_cylinder_add(radius=0.0022, depth=0.0016, vertices=24)
rivet = bpy.context.object
rivet.name = "rivet"
rivet.location = (-0.0025, 0, lid_z + 0.0008)
rivet.parent = spin
rivet.data.shade_smooth()
rivet.data.materials.append(M_ALU)
bpy.ops.mesh.primitive_cylinder_add(radius=0.0115, depth=0.0006, vertices=48)
score = bpy.context.object                               # the teardrop-ish opening, suggested by a shallow disc
score.name = "score"
score.scale = (1.0, 0.75, 1.0)
score.location = (0.0105, 0, lid_z - 0.0002)
score.parent = spin
score.data.materials.append(principled("MAT-score", (0.5, 0.5, 0.52), 1.0, 0.35)[0])

# ----------------------------------------------------------------------------- the spin (perfect loop: one turn)
# the label front (u = 0.25) faces the camera at t = 0; one key per frame, so interpolation hardly matters
try:
    bpy.context.preferences.edit.keyframe_new_interpolation_type = "LINEAR"
except Exception:
    pass
for f in range(1, NF + 1):
    t = (f - 1) / NF
    spin.rotation_euler = (0, 0, math.pi - 2 * math.pi * t)
    spin.keyframe_insert("rotation_euler", frame=f)
sc.frame_set(1)

# ----------------------------------------------------------------------------- export (untextured) for the web
if "export" in ARGS:
    for o in bpy.data.objects:
        o.select_set(o in (root, spin, can, tab, rivet, score))
    kw = dict(filepath=ARGS["export"], export_format="GLB", use_selection=True, export_apply=True,
              export_animations=True, export_yup=True, export_cameras=False, export_lights=False)
    try:
        bpy.ops.export_scene.gltf(**kw)
    except TypeError:
        bpy.ops.export_scene.gltf(filepath=ARGS["export"], export_format="GLB", use_selection=True)
    print("EXPORTED", ARGS["export"])

me.materials[0] = label_material(FINISH)

# ----------------------------------------------------------------------------- look: a black room with thin strips
bp.setup_hdri(sc, "studio_small_09", strength=float(ARGS.get("hdri", 0.05)), rotation_deg=float(ARGS.get("hdri_rot", 20)), background=(0.003, 0.003, 0.003))


def area(name, loc, size, energy, color=(1, 1, 1), target=(0, 0, 0.0), shape="RECTANGLE", size_y=0.05, roll=0.0):
    """A rectangle light aimed at `target`; `roll` (degrees) turns it about its own axis, so a long strip can
    sweep the can diagonally instead of running parallel to its axis."""
    lt = bpy.data.lights.new(name, "AREA")
    lt.shape, lt.size, lt.size_y, lt.energy, lt.color = shape, size, size_y, energy, color
    o = bpy.data.objects.new(name, lt)
    sc.collection.objects.link(o)
    o.location = loc
    q = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y")
    o.rotation_euler = (q @ Quaternion((0, 0, 1), math.radians(roll))).to_euler()
    return o


# the key: a tall white strip on the right (the chrome's long line); the red: a wide strip from the upper left,
# rolled 40 degrees so its reflection crosses the lettering diagonally and lights the full width of the letters as
# they turn into it; a faint red kick behind for the rim, a top bar and a whisper of fill
area("strip_R", (0.42, -0.30, 0.02), 0.025, 45, (1.0, 0.98, 0.95), size_y=0.9, roll=12)
area("strip_L", (-0.46, -0.22, 0.12), 0.02, 10, (1.0, 0.98, 0.95), size_y=0.8, roll=-10)
area("red_diag", (-0.42, -0.36, 0.16), 0.12, float(ARGS.get("red", 34)), (1.0, 0.22, 0.14), size_y=1.1, roll=38)
area("kick_red", (-0.36, 0.45, -0.10), 0.3, 8, (1.0, 0.25, 0.18), size_y=0.3)
area("strip_top", (0.05, 0.25, 0.55), 0.8, 30, (1.0, 0.95, 0.88), size_y=0.06)
area("fill", (-0.3, -0.6, 0.0), 0.5, 6, (0.9, 0.92, 1.0), size_y=0.5)

cam = bpy.data.cameras.new("cam")
cam.lens = 85
cam.sensor_fit = "HORIZONTAL" if FMT == "wide" else "VERTICAL"
co = bpy.data.objects.new("cam", cam)
sc.collection.objects.link(co)
dist = 0.60 if FMT == "square" else 0.56
co.location = (0.0, -dist, 0.03)
co.rotation_euler = (Vector((0, 0, 0.0)) - Vector(co.location)).to_track_quat("-Z", "Z").to_euler()
sc.camera = co
sc.render.resolution_x, sc.render.resolution_y = (1080, 1080) if FMT == "square" else (2240, 960)
sc.render.resolution_percentage = int(ARGS.get("res", 100))

# ----------------------------------------------------------------------------- render
ENGINE = ARGS.get("engine", "eevee")
if "still" in ARGS or "anim" in ARGS:
    if ENGINE == "cycles":
        bp.setup_render(sc, ARGS.get("quality", "preview" if "still" in ARGS else "animation"))
        if "csamples" in ARGS:
            sc.cycles.samples = int(ARGS["csamples"])
        if "cthreshold" in ARGS:
            sc.cycles.adaptive_threshold = float(ARGS["cthreshold"])
        sc.render.fps = FPS
        sc.render.resolution_x, sc.render.resolution_y = (1080, 1080) if FMT == "square" else (2240, 960)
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
    bp.setup_compositor(sc, bp.LensFX(glow_strength=float(ARGS.get("glow", 0.18)), glow_size=0.45, dispersion=0.005))
    sc.render.image_settings.file_format = "PNG"
    if "still" in ARGS:
        sc.frame_set(int(ARGS.get("frame", 1)))
        sc.render.filepath = ARGS["still"]
        bpy.ops.render.render(write_still=True)
        print("RENDERED", ARGS["still"])
    else:
        sc.render.filepath = ARGS["anim"].rstrip("/") + "/f_"
        sc.render.use_overwrite = False                     # resumable: existing frames are skipped
        sc.render.use_placeholder = False                   # a killed frame leaves no empty file behind
        bpy.ops.render.render(animation=True)
        print("RENDERED", ARGS["anim"])

if "blend" in ARGS:
    bpy.ops.wm.save_as_mainfile(filepath=ARGS["blend"])
    print("SAVED", ARGS["blend"])
