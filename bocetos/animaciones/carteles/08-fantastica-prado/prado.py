"""Cartel «Prado» · Barullo en Sala Fantástica (Santiago), jueves 19-11-2026.  (v3, 03-11-2026: look v2 + chapas, nubes, plumas)

Un prado de césped visto desde arriba en diagonal, con margaritas y matas, formas de flor hinchadas en cromo, un
espejo que refleja el cielo, y los nombres de los DJs y el logo BARULLO como letras hinchadas de perla que se
inflan sobre la hierba. Bucle perfecto de LOOP segundos. Referencia: «DEJA CHILAMBO» (Pinterest), adaptada con los
acentos rojos de Barullo.

blender -b --factory-startup --python prado.py -- clave=valor ...
  fmt=story|feed            1080x1920 / 1080x1350 (w= h= fuerzan otra resolución)
  still=C:/.../a.png frame=330      un fotograma
  anim=C:/.../carpeta   a=1 b=600   fotogramas a..b (salta los que existen) como f_0001.png ...
  engine=eevee|cycles   quality=preview|animation|final   samples=96   res=50 (porcentaje)
  fps=60 loop=10        lineup=BOUZXS,CONGUCHU   font=C:/Windows/Fonts/seguibl.ttf   seed=0
  grass=70000 child=14  hebras madre e hijas por madre (la densidad del césped)
  audit=1               imprime dónde cae cada elemento en el encuadre (0..1) y acaba
  blend=C:/.../a.blend  guarda la escena
Toda la animación sale de t = (frame-1)/NF en un manejador de cambio de fotograma: determinista y reanudable.
"""
import bpy, bmesh, math, os, re, sys
import numpy as np
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view

# Raíz del repo a partir de este fichero (Z:/home/ddev/www/barullo/ en el PC principal, D:/Barullo/ en el remoto).
_ESTE = os.path.abspath(globals().get("__file__", "Z:/home/ddev/www/barullo/bocetos/animaciones/carteles/08-fantastica-prado/prado.py"))
ROOT = os.path.abspath(os.path.join(os.path.dirname(_ESTE), "..", "..", "..", "..")).replace("\\", "/") + "/"
sys.path.insert(0, ROOT + "tools/blender-pipeline")
import barullo_pipeline as bp

ARGS = dict(a.split("=", 1) for a in sys.argv[sys.argv.index("--") + 1:] if "=" in a) if "--" in sys.argv else {}
FMT = ARGS.get("fmt", "story")
FPS = int(ARGS.get("fps", 60))
LOOP = float(ARGS.get("loop", 10))
NF = int(round(LOOP * FPS))
SEED = int(ARGS.get("seed", 0))
LINEUP = [s.strip().upper() for s in ARGS.get("lineup", "BOUZXS,CONGUCHU").split(",") if s.strip()]
FONT = ARGS.get("font", "C:/Windows/Fonts/seguibl.ttf")
ENGINE = ARGS.get("engine", "eevee")

# encuadre por formato: cámara inclinada mirando al escenario (origen), y dónde se tumban nombres y logo
FORMATS = {
    "story": dict(w=1080, h=1920, lens=34, dist=2.45, tilt=57, tgt=(0, 0.10, 0.0),
                  names=[(-0.06, -0.04), (0.04, -0.34)], logo=(0, 0.56), emblem=(-0.34, 0.80), mirror=(0.30, 0.98),
                  logo_w=0.88, name_h=0.135, name_w=0.68),
    "feed": dict(w=1080, h=1350, lens=38, dist=2.35, tilt=57, tgt=(0, 0.08, 0.0),
                 names=[(-0.10, -0.04), (0.06, -0.30)], logo=(0, 0.44), emblem=(-0.42, 0.62), mirror=(0.40, 0.70),
                 logo_w=0.84, name_h=0.135, name_w=0.64),
}
F = FORMATS[FMT]
W_, H_ = int(ARGS.get("w", F["w"])), int(ARGS.get("h", F["h"]))
rng = np.random.default_rng(SEED)

sc = bpy.context.scene
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
sc.render.fps = FPS
sc.frame_start, sc.frame_end = 1, NF


# ----------------------------------------------------------------------------- helpers

def link(ob, parent=None, loc=(0, 0, 0), rot=(0, 0, 0), scale=1.0):
    sc.collection.objects.link(ob)
    ob.location, ob.rotation_euler = loc, rot
    ob.scale = (scale,) * 3 if isinstance(scale, (int, float)) else scale
    ob.parent = parent
    return ob


def empty(name, parent=None, loc=(0, 0, 0), rot=(0, 0, 0)):
    return link(bpy.data.objects.new(name, None), parent, loc, rot)


def principled(name, base, metallic=0.0, rough=0.2, coat=0.0, coat_rough=0.03, sheen=0.0, sheen_tint=(1, 1, 1),
               subsurface=0.0, ior=1.45, spec=0.5):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    p.inputs["Base Color"].default_value = (*base, 1)
    p.inputs["Metallic"].default_value = metallic
    p.inputs["Roughness"].default_value = rough
    p.inputs["IOR"].default_value = ior
    p.inputs["Coat Weight"].default_value = coat
    p.inputs["Coat Roughness"].default_value = coat_rough
    p.inputs["Sheen Weight"].default_value = sheen
    p.inputs["Sheen Tint"].default_value = (*sheen_tint, 1)
    if "Specular IOR Level" in p.inputs:
        p.inputs["Specular IOR Level"].default_value = spec
    if subsurface:
        p.inputs["Subsurface Weight"].default_value = subsurface
        p.inputs["Subsurface Radius"].default_value = (0.02, 0.01, 0.008)
    return m


def tactile(m, scale=160.0, rough_lo=0.05, rough_hi=0.16, bump=0.05, wrinkle=0.0, seed=0.0):
    """Micro-imperfecciones: ruido fino en la rugosidad y en el relieve (vinilo, plástico hinchado), y opcionalmente
    pliegues suaves de mayor escala (`wrinkle`) para que los cojines no sean superficies matemáticas."""
    nt = m.node_tree
    p = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    fine = nt.nodes.new("ShaderNodeTexNoise")
    fine.inputs["Scale"].default_value = scale; fine.inputs["Detail"].default_value = 6
    fine.inputs["Roughness"].default_value = 0.7
    if "4D" in [i.identifier for i in fine.bl_rna.properties["noise_dimensions"].enum_items]:
        fine.noise_dimensions = "4D"
        if "W" in fine.inputs:
            fine.inputs["W"].default_value = seed
    rng = nt.nodes.new("ShaderNodeMapRange")
    rng.inputs["From Min"].default_value, rng.inputs["From Max"].default_value = 0.35, 0.65
    rng.inputs["To Min"].default_value, rng.inputs["To Max"].default_value = rough_lo, rough_hi
    nt.links.new(tc.outputs["Object"], fine.inputs["Vector"])
    nt.links.new(fine.outputs["Fac"], rng.inputs["Value"])
    nt.links.new(rng.outputs["Result"], p.inputs["Roughness"])
    bmp = nt.nodes.new("ShaderNodeBump")
    bmp.inputs["Strength"].default_value = bump; bmp.inputs["Distance"].default_value = 0.0006
    nt.links.new(fine.outputs["Fac"], bmp.inputs["Height"])
    last = bmp
    if wrinkle:
        wn = nt.nodes.new("ShaderNodeTexNoise")
        wn.inputs["Scale"].default_value = scale / 9.0; wn.inputs["Detail"].default_value = 3
        wn.inputs["Roughness"].default_value = 0.5; wn.inputs["Distortion"].default_value = 0.6
        wb = nt.nodes.new("ShaderNodeBump")
        wb.inputs["Strength"].default_value = wrinkle; wb.inputs["Distance"].default_value = 0.004
        nt.links.new(tc.outputs["Object"], wn.inputs["Vector"])
        nt.links.new(wn.outputs["Fac"], wb.inputs["Height"])
        nt.links.new(bmp.outputs["Normal"], wb.inputs["Normal"])
        last = wb
    nt.links.new(last.outputs["Normal"], p.inputs["Normal"])
    if "Coat Normal" in p.inputs:
        nt.links.new(bmp.outputs["Normal"], p.inputs["Coat Normal"])
    return m


def pearl(name, base=(0.93, 0.90, 0.90), tint_a=(1.0, 0.62, 0.82), tint_b=(0.60, 0.86, 1.0), amount=0.6):
    """Perla: base casi blanca, barniz, y un tinte rosa/azul según el ángulo (iridiscencia barata)."""
    m = principled(name, base, 0.0, 0.06, coat=1.0, coat_rough=0.015, sheen=0.5, sheen_tint=tint_a, subsurface=0.12, ior=1.55)
    nt = m.node_tree
    p = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    lw = nt.nodes.new("ShaderNodeLayerWeight"); lw.inputs["Blend"].default_value = 0.55
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (*tint_a, 1)
    ramp.color_ramp.elements[1].color = (*tint_b, 1)
    mix = nt.nodes.new("ShaderNodeMix"); mix.data_type = "RGBA"
    mix.inputs["Factor"].default_value = amount
    mix.inputs[6].default_value = (*base, 1)
    nt.links.new(lw.outputs["Facing"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], mix.inputs[7])
    nt.links.new(mix.outputs[2], p.inputs["Base Color"])
    return m


def spots(name, base, spot, scale=60.0, cover=0.42, metallic=0.0, rough=0.12, coat=1.0):
    """Lacado con manchas de leopardo (Voronoi)."""
    m = principled(name, base, metallic, rough, coat=coat)
    nt = m.node_tree
    p = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    vor = nt.nodes.new("ShaderNodeTexVoronoi"); vor.inputs["Scale"].default_value = scale
    vor.inputs["Randomness"].default_value = 1.0
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[0].color = cover - 0.04, (*spot, 1)
    ramp.color_ramp.elements[1].position, ramp.color_ramp.elements[1].color = cover + 0.04, (*base, 1)
    nt.links.new(tc.outputs["Object"], vor.inputs["Vector"])
    nt.links.new(vor.outputs["Distance"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], p.inputs["Base Color"])
    return m


def grass_material(name):
    """Hierba: verde que varía por hebra y se oscurece hacia la raíz, con algo de translucidez."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
    p.inputs["Roughness"].default_value = 0.55
    if "Specular IOR Level" in p.inputs:
        p.inputs["Specular IOR Level"].default_value = 0.35
    hi = nt.nodes.new("ShaderNodeHairInfo")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (0.055, 0.22, 0.035, 1)      # verde profundo
    ramp.color_ramp.elements[1].color = (0.30, 0.62, 0.10, 1)        # verde fresco
    e = ramp.color_ramp.elements.new(0.5); e.color = (0.14, 0.42, 0.06, 1)
    root = nt.nodes.new("ShaderNodeValToRGB")                         # raíz oscura -> punta clara
    root.color_ramp.elements[0].color = (0.25, 0.25, 0.25, 1)
    root.color_ramp.elements[1].color = (1.05, 1.05, 1.0, 1)
    mul = nt.nodes.new("ShaderNodeMix"); mul.data_type = "RGBA"; mul.blend_type = "MULTIPLY"
    mul.inputs["Factor"].default_value = 1.0
    nt.links.new(hi.outputs["Random"], ramp.inputs["Fac"])
    nt.links.new(hi.outputs["Intercept"], root.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], mul.inputs[6])
    nt.links.new(root.outputs["Color"], mul.inputs[7])
    # v2: manchas de prado (posición en el mundo -> ruido grande) y puntas secas en algunas zonas
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    patch = nt.nodes.new("ShaderNodeTexNoise")
    patch.inputs["Scale"].default_value = float(ARGS.get("patch", 1.6)); patch.inputs["Detail"].default_value = 5
    patch.inputs["Roughness"].default_value = 0.55; patch.inputs["Distortion"].default_value = 0.4
    pr = nt.nodes.new("ShaderNodeValToRGB")
    pr.color_ramp.elements[0].position, pr.color_ramp.elements[0].color = 0.30, (0.45, 0.55, 0.30, 1)   # oscuro-apagado
    pr.color_ramp.elements[1].position, pr.color_ramp.elements[1].color = 0.70, (1.25, 1.30, 0.95, 1)   # verde intenso
    e2 = pr.color_ramp.elements.new(0.50); e2.color = (1.0, 1.0, 1.0, 1)
    e3 = pr.color_ramp.elements.new(0.86); e3.color = (1.35, 1.15, 0.45, 1)                           # seco amarillento
    pm = nt.nodes.new("ShaderNodeMix"); pm.data_type = "RGBA"; pm.blend_type = "MULTIPLY"
    pm.inputs["Factor"].default_value = 1.0
    nt.links.new(geo.outputs["Position"], patch.inputs["Vector"])
    nt.links.new(patch.outputs["Fac"], pr.inputs["Fac"])
    nt.links.new(mul.outputs[2], pm.inputs[6])
    nt.links.new(pr.outputs["Color"], pm.inputs[7])
    dry = nt.nodes.new("ShaderNodeTexNoise"); dry.inputs["Scale"].default_value = 5.0; dry.inputs["Detail"].default_value = 3
    dm = nt.nodes.new("ShaderNodeMath"); dm.operation = "MULTIPLY"
    dr = nt.nodes.new("ShaderNodeMapRange")
    dr.inputs["From Min"].default_value, dr.inputs["From Max"].default_value = 0.30, 0.62
    dr.inputs["To Min"].default_value, dr.inputs["To Max"].default_value = 0.0, float(ARGS.get("dry", 0.55))
    tip = nt.nodes.new("ShaderNodeMix"); tip.data_type = "RGBA"
    tip.inputs[7].default_value = (0.62, 0.60, 0.22, 1)                                                # punta seca
    nt.links.new(geo.outputs["Position"], dry.inputs["Vector"])
    nt.links.new(dry.outputs["Fac"], dr.inputs["Value"])
    nt.links.new(dr.outputs["Result"], dm.inputs[0])
    nt.links.new(hi.outputs["Intercept"], dm.inputs[1])
    nt.links.new(dm.outputs["Value"], tip.inputs["Factor"])
    nt.links.new(pm.outputs[2], tip.inputs[6])
    nt.links.new(tip.outputs[2], p.inputs["Base Color"])
    mul = tip
    tr = nt.nodes.new("ShaderNodeBsdfTranslucent")
    nt.links.new(mul.outputs[2], tr.inputs["Color"])
    mix = nt.nodes.new("ShaderNodeMixShader"); mix.inputs["Fac"].default_value = 0.18
    nt.links.new(p.outputs["BSDF"], mix.inputs[1])
    nt.links.new(tr.outputs["BSDF"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
    return m


# ---- contornos: SVG (M/L/C/Z absolutos) y polígonos sintéticos

def parse_path(d):
    """Path SVG con M, L, C y Z absolutos -> lista de polígonos (np arrays Nx2)."""
    toks = re.findall(r"[MLCZ]|-?\d*\.?\d+(?:e-?\d+)?", d)
    polys, cur, i, cmd = [], [], 0, None
    while i < len(toks):
        t = toks[i]
        if t in "MLCZ":
            cmd = t; i += 1
            if cmd == "Z":
                if len(cur) >= 3:
                    polys.append(np.array(cur, float))
                cur = []
            continue
        if cmd in ("M", "L"):
            cur.append((float(toks[i]), float(toks[i + 1]))); i += 2
        elif cmd == "C":
            x0, y0 = cur[-1]
            c = [float(v) for v in toks[i:i + 6]]; i += 6
            for s in np.linspace(0, 1, 9)[1:]:
                u = 1 - s
                cur.append((u ** 3 * x0 + 3 * u * u * s * c[0] + 3 * u * s * s * c[2] + s ** 3 * c[4],
                            u ** 3 * y0 + 3 * u * u * s * c[1] + 3 * u * s * s * c[3] + s ** 3 * c[5]))
    if len(cur) >= 3:
        polys.append(np.array(cur, float))
    return polys


def svg_polys(path, which=None):
    ds = re.findall(r'\sd="([^"]+)"', open(path, encoding="utf-8").read())
    out = []
    for k, d in enumerate(ds):
        if which is None or k in which:
            out += parse_path(d)
    return out


def flower_poly(petals=6, depth=0.36, n=240):
    th = np.linspace(0, 2 * math.pi, n, endpoint=False)
    r = 1 + depth * 0.5 * np.cos(petals * th) + depth * 0.5 * np.cos(petals * th) ** 3
    return [np.stack([r * np.cos(th), r * np.sin(th)], 1)]


def flat_from_polys(name, polys, scale, centre=None, flip_y=True):
    """Polígonos (unidades svg) -> malla plana rellena en XY, centrada, en metros."""
    allp = np.vstack(polys)
    if centre is None:
        centre = ((allp[:, 0].min() + allp[:, 0].max()) / 2, (allp[:, 1].min() + allp[:, 1].max()) / 2)
    cu = bpy.data.curves.new(name + "_cu", "CURVE")
    cu.dimensions, cu.fill_mode = "2D", "FRONT"
    for p in polys:
        sp = cu.splines.new("POLY")
        sp.points.add(len(p) - 1)
        for pt, (x, y) in zip(sp.points, p):
            pt.co = ((x - centre[0]) * scale, ((centre[1] - y) if flip_y else (y - centre[1])) * scale, 0, 1)
        sp.use_cyclic_u = True
    tmp = bpy.data.objects.new(name + "_tmp", cu)
    sc.collection.objects.link(tmp)
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(tmp)
    return me


def flat_from_text(name, text, font_path, size, spacing=1.0, width=None, max_size=None):
    """Texto -> malla plana. Con width= se escala para que mida ese ancho (tope max_size de cuerpo)."""
    if width is not None:
        probe = flat_from_text(name + "_probe", text, font_path, 1.0, spacing)
        xs = [v.co.x for v in probe.vertices]
        bpy.data.meshes.remove(probe)
        size = width / max(max(xs) - min(xs), 1e-6)
        if max_size:
            size = min(size, max_size)
    cu = bpy.data.curves.new(name + "_cu", "FONT")
    cu.body = text
    cu.font = bpy.data.fonts.load(font_path, check_existing=True)
    cu.size, cu.space_character, cu.align_x, cu.align_y = size, spacing, "CENTER", "CENTER"
    cu.resolution_u, cu.fill_mode = 10, "FRONT"
    tmp = bpy.data.objects.new(name + "_tmp", cu)
    sc.collection.objects.link(tmp)
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(tmp)
    return me


def boundary_segments(me):
    """Aristas con una sola cara (el contorno de una malla plana) -> (M,2,2) en XY."""
    count = {}
    for poly in me.polygons:
        for e in poly.edge_keys:
            count[e] = count.get(e, 0) + 1
    co = np.array([v.co[:2] for v in me.vertices])
    segs = [(co[a], co[b]) for (a, b), c in count.items() if c == 1]
    return np.array(segs)


def dist_to_segments(P, S):
    """Distancia mínima de cada punto P (N,2) a los segmentos S (M,2,2)."""
    A, B = S[:, 0], S[:, 1]
    AB = B - A
    L2 = (AB ** 2).sum(1) + 1e-12
    out = np.full(len(P), np.inf)
    for i in range(0, len(P), 2048):
        p = P[i:i + 2048]
        t = ((p[:, None, :] - A[None]) * AB[None]).sum(2) / L2[None]
        t = np.clip(t, 0, 1)
        q = A[None] + t[..., None] * AB[None]
        d = np.sqrt(((p[:, None, :] - q) ** 2).sum(2))
        out[i:i + 2048] = d.min(1)
    return out


def pillow(name, flat, mat, H=0.015, Hb=0.004, R=None, side=0.3, voxel=0.0035, thick=0.012, parent=None):
    """Malla plana -> cojín hinchado con shape key «inflada» (0 = losa plana, 1 = hinchado).
    H/Hb altura del domo arriba/abajo, R radio del domo (por defecto hasta el centro del trazo más ancho),
    side empuja los laterales hacia fuera (fracción de H)."""
    S = boundary_segments(flat)
    bm = bmesh.new()
    bm.from_mesh(flat)
    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=thick)
    bmesh.ops.translate(bm, verts=bm.verts, vec=(0, 0, thick / 2))
    slab = bpy.data.meshes.new(name + "_slab")
    bm.to_mesh(slab); bm.free()
    tmp = bpy.data.objects.new(name + "_tmp", slab)
    sc.collection.objects.link(tmp)
    remesh = tmp.modifiers.new("remesh", "REMESH")
    remesh.mode, remesh.voxel_size, remesh.use_smooth_shade = "VOXEL", voxel, True
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(tmp)
    bpy.data.meshes.remove(slab)
    bpy.data.meshes.remove(flat)
    me.name = name
    co = np.array([v.co[:] for v in me.vertices])
    nrm = np.array([v.vector[:] for v in me.vertex_normals])
    d = dist_to_segments(co[:, :2], S)
    if R is None:
        R = max(d.max() * 0.98, 1e-4)
    u = np.clip(d / R, 0, 1)
    prof = np.sqrt(np.clip(1 - (1 - u) ** 2, 0, 1))              # cuarto de círculo desde el borde, meseta en el centro
    top = nrm[:, 2] > 0.35
    bot = nrm[:, 2] < -0.35
    sid = ~top & ~bot
    inflated = co.copy()
    inflated[top, 2] += H * prof[top]
    inflated[bot, 2] -= Hb * prof[bot]
    inflated[top, :2] += nrm[top, :2] * (H * side * 0.25)
    inflated[sid, :2] += nrm[sid, :2] * (H * side)
    flat_co = co.copy()                                            # losa deshinchada
    flat_co[:, 2] *= 0.35
    ob = bpy.data.objects.new(name, me)
    link(ob, parent)
    me.materials.append(mat)
    me.shade_smooth()
    ob.shape_key_add(name="Basis")
    for v, c in zip(ob.data.shape_keys.key_blocks["Basis"].data, flat_co):
        v.co = c
    k = ob.shape_key_add(name="inflada")
    for v, c in zip(k.data, inflated):
        v.co = c
    k.value = 1.0
    sm = ob.modifiers.new("suave", "SMOOTH")
    sm.factor, sm.iterations = 0.6, 4
    sub = ob.modifiers.new("sub", "SUBSURF")
    sub.levels, sub.render_levels = 1, 1
    return ob


# ----------------------------------------------------------------------------- materials

RED = (0.80, 0.05, 0.03)
M_SOIL = principled("MAT-suelo", (0.05, 0.10, 0.03), 0.0, 0.9, spec=0.1)
M_GRASS = grass_material("MAT-hierba")
M_PEARL = pearl("MAT-perla")
M_PEARL_LOGO = pearl("MAT-perla-logo", base=(0.95, 0.92, 0.88), tint_a=(1.0, 0.70, 0.72), tint_b=(0.80, 0.90, 1.0), amount=0.5)
M_CHROME_BLUE = principled("MAT-cromo-azul", (0.30, 0.55, 1.0), 1.0, 0.05)
M_CHROME_GOLD = principled("MAT-cromo-oro", (1.0, 0.72, 0.30), 1.0, 0.08)
M_CHROME = principled("MAT-cromo", (0.95, 0.95, 0.97), 1.0, 0.04)
M_RED_CHROME = principled("MAT-cromo-rojo", RED, 1.0, 0.06)
M_RED_LAC = principled("MAT-laca-roja", (0.78, 0.05, 0.04), 0.0, 0.10, coat=1.0)
M_SPOTS = spots("MAT-manchas", (1.0, 0.45, 0.72), (0.12, 0.02, 0.04), scale=55, cover=0.40)
M_MIRROR = principled("MAT-espejo", (1.0, 1.0, 1.0), 1.0, 0.01)
M_GOLD = principled("MAT-oro", (1.0, 0.78, 0.38), 1.0, 0.12)
M_PETAL = principled("MAT-petalo", (0.97, 0.96, 0.92), 0.0, 0.45, subsurface=0.3, spec=0.3)
M_PETAL_RED = principled("MAT-petalo-rojo", (0.85, 0.07, 0.05), 0.0, 0.40, subsurface=0.2, spec=0.3)
M_CENTER = principled("MAT-centro", (1.0, 0.72, 0.10), 0.0, 0.6, spec=0.2)
M_BUSH = principled("MAT-mata", (0.62, 0.12, 0.55), 0.0, 0.5, subsurface=0.2, spec=0.3)
M_BUSH2 = principled("MAT-mata2", (0.80, 0.25, 0.70), 0.0, 0.5, subsurface=0.2, spec=0.3)
M_LEAF = principled("MAT-hoja", (0.08, 0.30, 0.05), 0.0, 0.5, spec=0.3)
M_WING = principled("MAT-ala", (0.85, 0.06, 0.04), 0.0, 0.35, coat=0.3)
M_BODY = principled("MAT-cuerpo", (0.08, 0.05, 0.04), 0.0, 0.5)
# v2: imperfecciones. Cromo = huellas y polvo finos; laca/manchas = plástico con pliegues; perla = vinilo hinchado.
for _m, _lo, _hi, _b, _w in ((M_CHROME_BLUE, 0.03, 0.15, 0.035, 0.0), (M_CHROME_GOLD, 0.05, 0.20, 0.035, 0.0),
                             (M_CHROME, 0.03, 0.12, 0.03, 0.0), (M_RED_CHROME, 0.04, 0.15, 0.035, 0.0),
                             (M_GOLD, 0.10, 0.26, 0.05, 0.0), (M_RED_LAC, 0.06, 0.18, 0.07, 0.16),
                             (M_SPOTS, 0.08, 0.22, 0.07, 0.16)):
    tactile(_m, 150.0, _lo, _hi, _b, _w)
tactile(M_PEARL, 230.0, 0.04, 0.17, 0.06, float(ARGS.get("wrinkle", 0.28)))
tactile(M_PEARL_LOGO, 230.0, 0.04, 0.17, 0.06, float(ARGS.get("wrinkle", 0.28)), seed=3.0)


def enamel_flower(name, petals=12, cols=((1.0, 0.62, 0.74), (0.80, 0.05, 0.03), (1.0, 0.72, 0.45)), metal=(1.0, 0.72, 0.30)):
    """Esmalte floral radial sobre oro: pétalos por ángulo (coseno), tres tonos alternos, línea de oro entre pétalos."""
    m = principled(name, metal, 1.0, 0.10)
    nt = m.node_tree
    p = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ"); nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])
    ang = nt.nodes.new("ShaderNodeMath"); ang.operation = "ARCTAN2"
    nt.links.new(sep.outputs["Y"], ang.inputs[0]); nt.links.new(sep.outputs["X"], ang.inputs[1])
    rad = nt.nodes.new("ShaderNodeVectorMath"); rad.operation = "LENGTH"; nt.links.new(tc.outputs["Object"], rad.inputs[0])
    mulA = nt.nodes.new("ShaderNodeMath"); mulA.operation = "MULTIPLY"; mulA.inputs[1].default_value = petals
    nt.links.new(ang.outputs["Value"], mulA.inputs[0])
    cs = nt.nodes.new("ShaderNodeMath"); cs.operation = "COSINE"; nt.links.new(mulA.outputs["Value"], cs.inputs[0])
    # pétalo = coseno alto (estrecho cerca del centro, ancho fuera): umbral que baja con el radio
    thr = nt.nodes.new("ShaderNodeMapRange")
    thr.inputs["From Min"].default_value, thr.inputs["From Max"].default_value = 0.30, 0.92
    thr.inputs["To Min"].default_value, thr.inputs["To Max"].default_value = 0.75, 0.05
    nt.links.new(rad.outputs["Value"], thr.inputs["Value"])
    pet = nt.nodes.new("ShaderNodeMath"); pet.operation = "GREATER_THAN"
    nt.links.new(cs.outputs["Value"], pet.inputs[0]); nt.links.new(thr.outputs["Result"], pet.inputs[1])
    ring = nt.nodes.new("ShaderNodeMath"); ring.operation = "GREATER_THAN"; ring.inputs[1].default_value = 0.34
    nt.links.new(rad.outputs["Value"], ring.inputs[0])
    ring2 = nt.nodes.new("ShaderNodeMath"); ring2.operation = "LESS_THAN"; ring2.inputs[1].default_value = 0.93
    nt.links.new(rad.outputs["Value"], ring2.inputs[0])
    fill = nt.nodes.new("ShaderNodeMath"); fill.operation = "MULTIPLY"; nt.links.new(pet.outputs["Value"], fill.inputs[0]); nt.links.new(ring.outputs["Value"], fill.inputs[1])
    fill2 = nt.nodes.new("ShaderNodeMath"); fill2.operation = "MULTIPLY"; nt.links.new(fill.outputs["Value"], fill2.inputs[0]); nt.links.new(ring2.outputs["Value"], fill2.inputs[1])
    # índice de color: floor((ang+pi)/(2pi)*petals) mod 3
    a2 = nt.nodes.new("ShaderNodeMath"); a2.operation = "ADD"; a2.inputs[1].default_value = math.pi; nt.links.new(ang.outputs["Value"], a2.inputs[0])
    a3 = nt.nodes.new("ShaderNodeMath"); a3.operation = "MULTIPLY"; a3.inputs[1].default_value = petals / (2 * math.pi); nt.links.new(a2.outputs["Value"], a3.inputs[0])
    a4 = nt.nodes.new("ShaderNodeMath"); a4.operation = "FLOOR"; nt.links.new(a3.outputs["Value"], a4.inputs[0])
    a5 = nt.nodes.new("ShaderNodeMath"); a5.operation = "MODULO"; a5.inputs[1].default_value = 3.0; nt.links.new(a4.outputs["Value"], a5.inputs[0])
    a6 = nt.nodes.new("ShaderNodeMath"); a6.operation = "DIVIDE"; a6.inputs[1].default_value = 2.0; nt.links.new(a5.outputs["Value"], a6.inputs[0])
    ramp = nt.nodes.new("ShaderNodeValToRGB"); ramp.color_ramp.interpolation = "CONSTANT"
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[0].color = 0.0, (*cols[0], 1)
    ramp.color_ramp.elements[1].position, ramp.color_ramp.elements[1].color = 0.4, (*cols[1], 1)
    e3 = ramp.color_ramp.elements.new(0.9); e3.color = (*cols[2], 1)
    nt.links.new(a6.outputs["Value"], ramp.inputs["Fac"])
    mixc = nt.nodes.new("ShaderNodeMix"); mixc.data_type = "RGBA"
    mixc.inputs[6].default_value = (*metal, 1); nt.links.new(ramp.outputs["Color"], mixc.inputs[7]); nt.links.new(fill2.outputs["Value"], mixc.inputs["Factor"])
    nt.links.new(mixc.outputs[2], p.inputs["Base Color"])
    inv = nt.nodes.new("ShaderNodeMath"); inv.operation = "SUBTRACT"; inv.inputs[0].default_value = 1.0; nt.links.new(fill2.outputs["Value"], inv.inputs[1])
    nt.links.new(inv.outputs["Value"], p.inputs["Metallic"])
    nt.links.new(fill2.outputs["Value"], p.inputs["Coat Weight"]); p.inputs["Coat Roughness"].default_value = 0.03
    bmp = nt.nodes.new("ShaderNodeBump"); bmp.invert = True; bmp.inputs["Strength"].default_value = 0.5; bmp.inputs["Distance"].default_value = 0.0008
    nt.links.new(fill2.outputs["Value"], bmp.inputs["Height"]); nt.links.new(bmp.outputs["Normal"], p.inputs["Normal"])
    return m


M_COIN = principled("MAT-moneda", (1.0, 0.72, 0.30), 1.0, 0.30); tactile(M_COIN, 400.0, 0.22, 0.38, 0.05)
M_ENAM = [principled("MAT-esm-rosa", (1.0, 0.55, 0.70), 0.0, 0.08, coat=1.0), principled("MAT-esm-rojo", (0.80, 0.05, 0.03), 0.0, 0.08, coat=1.0),
          principled("MAT-esm-melocoton", (1.0, 0.70, 0.42), 0.0, 0.08, coat=1.0)]
M_ENAMEL = enamel_flower("MAT-esmalte-floral")
M_RUBY = principled("MAT-rubi", (0.75, 0.01, 0.03), 0.0, 0.06, coat=1.0, subsurface=0.3)   # cabujón: el cristal en piezas pequeñas lee como panel
M_COTTON = principled("MAT-algodon", (0.97, 0.97, 0.98), 0.0, 1.0, subsurface=1.0, spec=0.2)
M_PLUME = principled("MAT-pluma", (0.85, 0.12, 0.55), 0.0, 0.6, subsurface=0.3, spec=0.3)
M_LADY = spots("MAT-mariquita", (0.85, 0.05, 0.03), (0.03, 0.02, 0.02), scale=420, cover=0.30, rough=0.08, coat=1.0)

# ----------------------------------------------------------------------------- ground + grass

GX, GY = 3.6, 5.0           # el prado sobra por todos los lados del encuadre
bm = bmesh.new()
bmesh.ops.create_grid(bm, x_segments=36, y_segments=50, size=1.0)
for v in bm.verts:
    v.co.x *= GX / 2; v.co.y *= GY / 2
ground_me = bpy.data.meshes.new("suelo")
bm.to_mesh(ground_me); bm.free()
ground = link(bpy.data.objects.new("suelo", ground_me))
ground_me.materials.append(M_SOIL)
ground_me.materials.append(M_GRASS)

COUNT = int(ARGS.get("grass", 70000))
CHILD = int(ARGS.get("child", 14))
mod = ground.modifiers.new("hierba", "PARTICLE_SYSTEM")
ps = ground.particle_systems[-1]
st = ps.settings
st.type, st.count = "HAIR", COUNT
st.hair_length = 0.055
st.emit_from, st.use_emit_random, st.distribution = "FACE", True, "RAND"
st.use_advanced_hair = False        # en modo avanzado la longitud sale de la velocidad, no de hair_length
st.hair_step = int(ARGS.get("hairstep", 3))
st.normal_factor, st.factor_random = 0.014, 0.004    # el largo real = 4 x normal_factor (+ azar); hair_length solo lo refleja
st.length_random = 0.65
st.use_hair_bspline = True
st.child_type = "INTERPOLATED"
for attr, val in (("child_percent", 2), ("rendered_child_count", CHILD), ("child_radius", 0.08), ("child_roundness", 0.5),
                  ("clump_factor", 0.62), ("clump_shape", 0.35), ("use_clump_noise", True), ("clump_noise_size", 0.35),
                  ("roughness_1", 0.004), ("roughness_1_size", 0.6), ("roughness_2", 0.08), ("roughness_2_size", 0.3),
                  ("roughness_endpoint", 0.04), ("child_length", 1.0), ("child_length_threshold", 0.2),
                  ("radius_scale", 0.0013), ("root_radius", 1.0), ("tip_radius", 0.05), ("shape", -0.35),
                  ("use_close_tip", True), ("material", 2), ("display_step", 2), ("render_step", 4)):
    if hasattr(st, attr):
        setattr(st, attr, val)
    else:
        print("particle attr missing:", attr)
ps.seed = SEED

# ----------------------------------------------------------------------------- flowers and bushes

def daisy_mesh():
    """Margarita: 11 pétalos (elipses levantadas en la punta) y un botón amarillo. Tamaño 1 = radio 1."""
    bm = bmesh.new()
    n = 11
    prof = [(0.30 + 0.70 * u, 0.16 * math.sin(math.pi * u) ** 0.8, 0.02 + 0.09 * u * u) for u in np.linspace(0, 1, 7)]
    for k in range(n):
        a = 2 * math.pi * k / n + 0.08 * math.sin(3.1 * k)
        ca, sa = math.cos(a), math.sin(a)
        ring = [(x, y, z) for x, y, z in prof[1:]] + [(x, -y, z) for x, y, z in reversed(prof[:-1])]
        verts = [bm.verts.new((x * ca - y * sa, x * sa + y * ca, z)) for x, y, z in ring]
        f = bm.faces.new(verts)
        f.material_index = 0
    ring = [bm.verts.new((0.33 * math.cos(a), 0.33 * math.sin(a), 0.03)) for a in np.linspace(0, 2 * math.pi, 14, endpoint=False)]
    top = bm.verts.new((0, 0, 0.12))
    for i in range(14):
        f = bm.faces.new((ring[i], ring[(i + 1) % 14], top))
        f.material_index = 1
    me = bpy.data.meshes.new("margarita")
    bm.to_mesh(me); bm.free()
    me.shade_smooth()
    me.materials.append(M_PETAL)
    me.materials.append(M_CENTER)
    return me


def blob_mesh(name, mat, sub=1):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1.0)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    me.shade_smooth()
    me.materials.append(mat)
    return me


DAISY = daisy_mesh()
DAISY_RED = DAISY.copy(); DAISY_RED.materials[0] = M_PETAL_RED
BLOB = blob_mesh("mata", M_BUSH)
BLOB2 = blob_mesh("mata2", M_BUSH2)
LEAF = blob_mesh("hoja", M_LEAF, 0)
STEM = blob_mesh("tallo", M_LEAF, 0)

CLUSTERS = []


def cluster(name, centre, kind, n, radius, t0, size=1.0):
    """Un grupo de flores con su empty: el empty escala de 0 a 1 al aparecer."""
    e = empty(name, loc=(centre[0], centre[1], 0))
    for i in range(n):
        a, rr = rng.uniform(0, 2 * math.pi), radius * math.sqrt(rng.uniform(0.05, 1))
        x, y = rr * math.cos(a), rr * math.sin(a)
        if kind == "daisy":
            me = DAISY_RED if rng.uniform() < 0.12 else DAISY
            s = size * rng.uniform(0.028, 0.040)
            z = rng.uniform(0.02, 0.05)
            link(bpy.data.objects.new(f"{name}_{i}", me), e, (x, y, z),
                 (rng.uniform(-0.35, 0.35), rng.uniform(-0.35, 0.35), rng.uniform(0, 6.3)), s)
            link(bpy.data.objects.new(f"{name}_s{i}", STEM), e, (x, y, z / 2), (0, 0, 0), (0.004, 0.004, z / 2))
        else:
            me = BLOB if rng.uniform() < 0.6 else BLOB2
            s = size * rng.uniform(0.007, 0.013)
            link(bpy.data.objects.new(f"{name}_{i}", me), e, (x, y, rng.uniform(0.015, 0.05)),
                 (0, 0, rng.uniform(0, 6.3)), (s, s * rng.uniform(0.8, 1.2), s * 0.8))
            if i % 3 == 0:
                link(bpy.data.objects.new(f"{name}_l{i}", LEAF), e, (x * 1.1, y * 1.1, 0.012),
                     (rng.uniform(-0.5, 0.5), rng.uniform(-0.5, 0.5), rng.uniform(0, 6.3)), (0.03, 0.016, 0.004))
    CLUSTERS.append((e, t0))
    return e


# ----------------------------------------------------------------------------- stage layout

NAMES, LOGO_OBS, SHAPES = [], [], []
names_pos = F["names"]
for i, nm in enumerate(LINEUP):
    x, y = names_pos[i % len(names_pos)]
    if i >= len(names_pos):
        y -= 0.30 * (i - len(names_pos) + 1)
    flat = flat_from_text(f"nombre{i}", nm, FONT, 0.1, spacing=1.02, width=F["name_w"], max_size=F["name_h"])
    ob = pillow(f"nombre{i}", flat, M_PEARL, H=0.028, Hb=0.004, side=0.3, voxel=0.0032)
    ob.location = (x, y, 0.030)
    ob.rotation_euler = (0, 0, math.radians(rng.uniform(-5, 5)))
    NAMES.append((ob, 0.14 + 0.11 * i))

# el logo: wordmark suavizado (perla) y el emblema (cromo rojo) tumbados arriba
WM = svg_polys(ROOT + "bocetos/disenos/entradas-fantastica/assets/wm-rojo-suave.svg")
wm_flat = flat_from_polys("logo", WM, F["logo_w"] / 2906.0)
logo = pillow("logo", wm_flat, M_PEARL_LOGO, H=0.034, Hb=0.005, side=0.3, voxel=0.0035)
logo.location = (F["logo"][0], F["logo"][1], 0.030)
logo.rotation_euler = (0, 0, math.radians(-2))
LOGO_OBS.append((logo, 0.36))
if int(ARGS.get("hedge", 0)):                          # v3 opción B: el logo como letras de seto (hierba recortada)
    logo.data.materials[0] = M_LEAF
    logo.data.materials.append(M_GRASS)
    hm = logo.modifiers.new("seto", "PARTICLE_SYSTEM")
    hps = logo.particle_systems[-1]; hst = hps.settings
    hst.type, hst.count = "HAIR", int(ARGS.get("hedgen", 24000))
    hst.emit_from, hst.use_emit_random, hst.distribution = "FACE", True, "RAND"
    hst.use_advanced_hair = False
    hst.hair_step = 3
    hst.normal_factor, hst.factor_random = 0.0035, 0.0012
    hst.length_random = 0.5
    hst.use_hair_bspline = True
    hst.child_type = "INTERPOLATED"
    for attr, val in (("child_percent", 2), ("rendered_child_count", 6), ("child_radius", 0.02), ("clump_factor", 0.5),
                      ("roughness_2", 0.03), ("radius_scale", 0.0010), ("tip_radius", 0.05), ("material", 2), ("render_step", 4)):
        if hasattr(hst, attr):
            setattr(hst, attr, val)
    hps.seed = SEED + 7
EMBLEM_POLYS = svg_polys(ROOT + "public/media/brand/emblema.svg", which=(1, 0))
em_flat = flat_from_polys("emblema", EMBLEM_POLYS, 0.16 / 902.0)
emblem = pillow("emblema", em_flat, M_RED_CHROME, H=0.012, Hb=0.012, side=0.4, voxel=0.0025)
emblem.location = (F["emblem"][0], F["emblem"][1], 0.045)
LOGO_OBS.append((emblem, 0.44))

# formas hinchadas de cromo tumbadas por el prado: (nombre, contorno, posición, tamaño, material, t0)
SHAPE_DEFS = [
    ("flor_azul", flower_poly(6, 0.40), (-0.40, 0.32), 0.22, M_CHROME_BLUE, 0.10),
    ("flor_oro", flower_poly(5, 0.36), (0.34, -0.56), 0.16, M_CHROME_GOLD, 0.16),
    ("flor_manchas", flower_poly(5, 0.42), (0.36, 0.26), 0.18, M_SPOTS, 0.13),
    ("estrella_roja", EMBLEM_POLYS, (-0.33, -0.52), 0.17, M_RED_LAC, 0.19),
    ("flor_perla", flower_poly(7, 0.30), (-0.08, 1.04), 0.14, M_CHROME, 0.22),
]
for name, polys, pos, size, mat, t0 in SHAPE_DEFS:
    allp = np.vstack(polys)
    w = allp[:, 0].max() - allp[:, 0].min()
    fl = flat_from_polys(name, polys, size / w)
    ob = pillow(name, fl, mat, H=size * 0.14, Hb=size * 0.10, side=0.6, voxel=size * 0.022)
    ob.location = (pos[0], pos[1], 0.035)
    ob.rotation_euler = (0, 0, rng.uniform(0, 6.3))
    SHAPES.append((ob, t0))

# el espejo ovalado con borde de oro, y el emblema flotando sobre él
mx, my = F["mirror"]
mir_root = empty("espejo", loc=(mx, my, 0.04), rot=(0, 0, math.radians(-28)))
mir = link(bpy.data.objects.new("espejo_cristal", blob_mesh("disco", M_MIRROR, 3)), mir_root, (0, 0, 0), (0, 0, 0), (0.21, 0.135, 0.004))
bpy.ops.mesh.primitive_torus_add(major_radius=1.0, minor_radius=0.035, major_segments=96, minor_segments=16)
rim = bpy.context.object
rim.name = "espejo_borde"
rim.data.shade_smooth()
rim.data.materials.append(M_GOLD)
rim.parent, rim.location, rim.scale = mir_root, (0, 0, 0.004), (0.21, 0.135, 0.21)
flo_flat = flat_from_polys("flotante", EMBLEM_POLYS, 0.11 / 902.0)
floating = pillow("flotante", flo_flat, M_RED_CHROME, H=0.010, Hb=0.010, side=0.4, voxel=0.0022, parent=mir_root)
floating.location = (0.02, 0.0, 0.13)
SHAPES.append((mir_root, 0.08))

# ---- v3: chapas florales de Barullo tumbadas en la hierba (moneda de oro + flor esmaltada + rubí cabujón)
def sphere(name, mat, r, loc=(0, 0, 0), parent=None, sz=1.0):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=32, ring_count=16)
    ob = bpy.context.object; ob.name = name; ob.data.shade_smooth(); ob.data.materials.append(mat)
    ob.parent, ob.location, ob.scale = parent, loc, (1, 1, sz)
    return ob

def floral_medal(name, pos, rot_z, tilt, r=0.085):
    root = empty(name, loc=(pos[0], pos[1], 0.045), rot=(math.radians(tilt[0]), math.radians(tilt[1]), math.radians(rot_z)))
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=r * 0.14, vertices=96)
    coin = bpy.context.object; coin.name = name + "_moneda"; coin.data.shade_smooth(); coin.parent = root
    bv = coin.modifiers.new("b", "BEVEL"); bv.width = r * 0.03; bv.segments = 3
    coin.data.materials.append(M_COIN)
    fl_me = flat_from_polys(name + "_flor", flower_poly(12, 0.30, n=360), 1.0)
    allp = np.asarray([v.co[:2] for v in fl_me.vertices]); w = allp[:, 0].max() - allp[:, 0].min()
    fl = link(bpy.data.objects.new(name + "_flor", fl_me), root, (0, 0, r * 0.07), (0, 0, 0), r * 1.7 / w)
    so = fl.modifiers.new("s", "SOLIDIFY"); so.thickness = r * 0.06; so.offset = 1.0
    bv2 = fl.modifiers.new("b", "BEVEL"); bv2.width = r * 0.01; bv2.segments = 2
    fl_me.materials.append(M_COIN)
    for ring_, (n_, rad_, L_, W_, z_) in enumerate(((12, 0.56, 0.30, 0.115, 0.0), (8, 0.33, 0.17, 0.085, 0.01))):
        for k in range(n_):
            a = k * 2 * math.pi / n_ + (math.pi / n_ if ring_ else 0)
            bpy.ops.mesh.primitive_uv_sphere_add(radius=1.0, segments=24, ring_count=12)
            pe = bpy.context.object; pe.name = f"{name}_petalo{ring_}_{k}"; pe.data.shade_smooth()
            pe.data.materials.append(M_ENAM[(k + ring_) % 3]); pe.parent = root
            pe.location = (math.cos(a) * rad_ * r, math.sin(a) * rad_ * r, r * (0.13 + z_))
            pe.scale = (L_ * r, W_ * r, 0.045 * r); pe.rotation_euler = (0, 0, a)
    gz = r * 0.13
    sphere(name + "_rubi", M_RUBY, r * 0.24, (0, 0, gz), root, 0.55)
    bpy.ops.mesh.primitive_torus_add(major_radius=r * 0.245, minor_radius=r * 0.035, major_segments=48, minor_segments=10)
    bz = bpy.context.object; bz.data.shade_smooth(); bz.data.materials.append(M_COIN); bz.parent = root; bz.location = (0, 0, gz)
    for k in range(8):
        a = k * math.pi / 4 + math.pi / 8
        sphere(f"{name}_garra{k}", M_COIN, r * 0.03, (math.cos(a) * r * 0.24, math.sin(a) * r * 0.24, gz + r * 0.07), root)
    for k in range(40):
        a = k * 2 * math.pi / 40
        sphere(f"{name}_punto{k}", M_COIN, r * 0.022, (math.cos(a) * r * 0.92, math.sin(a) * r * 0.92, r * 0.08), root)
    return root

M_MOSS = M_GRASS.copy(); M_MOSS.name = "MAT-musgo"
_ramps = [n for n in M_MOSS.node_tree.nodes if n.type == "VALTORGB" and len(n.color_ramp.elements) == 3 and n.color_ramp.elements[0].color[1] < 0.3]
if _ramps:                                                      # la rampa por hebra: tonos de musgo (amarillo-verde)
    for e, c in zip(_ramps[0].color_ramp.elements, ((0.16, 0.30, 0.04, 1), (0.36, 0.54, 0.10, 1), (0.66, 0.72, 0.20, 1))):
        e.color = c
M_SOILDARK = principled("MAT-tierra", (0.06, 0.05, 0.03), 0.0, 0.95, spec=0.1)

def moss_medal(name, pos, rot_z, tilt, r=0.08, shape="round", hair=9000):
    """Chapa de musgo: placa de oro, cara de tierra con musgo de pelo corto, margaritas y matas diminutas, rubí engastado."""
    root = empty(name, loc=(pos[0], pos[1], 0.045), rot=(math.radians(tilt[0]), math.radians(tilt[1]), math.radians(rot_z)))
    if shape == "round":
        bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=r * 0.16, vertices=96)
        base = bpy.context.object; bv = base.modifiers.new("b", "BEVEL"); bv.width = r * 0.03; bv.segments = 3
        bpy.ops.mesh.primitive_cylinder_add(radius=r * 0.90, depth=r * 0.06, vertices=96, location=(0, 0, r * 0.08))
        face = bpy.context.object
        bpy.ops.mesh.primitive_torus_add(major_radius=r * 0.90, minor_radius=r * 0.035, major_segments=96, minor_segments=10, location=(0, 0, r * 0.10))
        rim = bpy.context.object; rim.data.shade_smooth(); rim.data.materials.append(M_COIN); rim.parent = root
    else:
        allp = np.vstack(EMBLEM_POLYS); w = allp[:, 0].max() - allp[:, 0].min()          # malla ya en metros: el pelo escala con el objeto
        me1 = flat_from_polys(name + "_placa", EMBLEM_POLYS, 2.1 * r / w); me2 = flat_from_polys(name + "_cara", EMBLEM_POLYS, 1.86 * r / w)
        base = link(bpy.data.objects.new(name + "_placa", me1), None, (0, 0, 0))
        so = base.modifiers.new("s", "SOLIDIFY"); so.thickness = r * 0.16; so.offset = 0
        bv = base.modifiers.new("b", "BEVEL"); bv.width = r * 0.02; bv.segments = 2
        face = link(bpy.data.objects.new(name + "_cara", me2), None, (0, 0, r * 0.08))
        so2 = face.modifiers.new("s", "SOLIDIFY"); so2.thickness = r * 0.06; so2.offset = 1
    base.name = name + "_base"; base.data.shade_smooth(); base.data.materials.append(M_COIN); base.parent = root
    face.name = name + "_cara"; face.parent = root
    face.data.materials.append(M_SOILDARK); face.data.materials.append(M_MOSS)
    bpy.context.view_layer.objects.active = face
    hm = face.modifiers.new("musgo", "PARTICLE_SYSTEM"); hps = face.particle_systems[-1]; hst = hps.settings
    hst.type, hst.count = "HAIR", hair
    hst.emit_from, hst.use_emit_random, hst.distribution = "FACE", True, "RAND"
    hst.use_advanced_hair = False; hst.hair_step = 3
    hst.hair_length = r * 0.035                                   # musgo: hebras de ~3 mm
    hst.normal_factor, hst.factor_random = 0.0016, 0.0006; hst.length_random = 0.5; hst.use_hair_bspline = True
    hst.child_type = "INTERPOLATED"
    for attr, val in (("child_percent", 2), ("rendered_child_count", 10), ("child_radius", 0.004), ("clump_factor", 0.7), ("clump_shape", 0.4),
                      ("roughness_2", 0.0015), ("roughness_2_size", 0.1), ("roughness_endpoint", 0.0), ("radius_scale", 0.0006), ("tip_radius", 0.25),
                      ("material", 2), ("render_step", 4)):
        if hasattr(hst, attr):
            setattr(hst, attr, val)
    hps.seed = SEED + 11 + abs(int(rot_z))
    # florecillas: margaritas (blancas y una roja), bolitas moradas y hojitas, repartidas sin pisar el centro
    _r = np.random.default_rng(SEED + abs(int(rot_z)))
    for k in range(14):
        a, d = _r.uniform(0, 6.28), _r.uniform(0.40, 0.78) * r
        kind = _r.integers(0, 10)
        if kind < 5:
            me = DAISY_RED if kind == 0 else DAISY; sz = r * _r.uniform(0.09, 0.13)
            link(bpy.data.objects.new(f"{name}_m{k}", me), root, (math.cos(a) * d, math.sin(a) * d, r * 0.12), (0, 0, _r.uniform(0, 6.28)), sz)
        elif kind < 8:
            sz = r * _r.uniform(0.035, 0.05)
            link(bpy.data.objects.new(f"{name}_b{k}", BLOB if kind < 7 else BLOB2), root, (math.cos(a) * d, math.sin(a) * d, r * 0.12 + sz), (0, 0, 0), sz)
        else:
            sz = r * 0.05
            link(bpy.data.objects.new(f"{name}_h{k}", LEAF), root, (math.cos(a) * d, math.sin(a) * d, r * 0.12), (0, 0, a), (sz * 1.6, sz, sz * 0.3))
    gz = r * 0.14
    sphere(name + "_rubi", M_RUBY, r * 0.22, (0, 0, gz), root, 0.55)
    bpy.ops.mesh.primitive_torus_add(major_radius=r * 0.225, minor_radius=r * 0.035, major_segments=48, minor_segments=10)
    bz = bpy.context.object; bz.data.shade_smooth(); bz.data.materials.append(M_COIN); bz.parent = root; bz.location = (0, 0, gz)
    for k in range(8):
        a = k * math.pi / 4 + math.pi / 8
        sphere(f"{name}_garra{k}", M_COIN, r * 0.028, (math.cos(a) * r * 0.22, math.sin(a) * r * 0.22, gz + r * 0.065), root)
    return root

MEDALS = [((-0.40, -0.06), 25, (12, -8)), ((0.36, -0.10), -40, (-10, 14)), ((-0.40, 1.02), 70, (8, 10)),
          ((-0.39, -0.30), 10, (-14, 6)), ((0.12, 0.18), 55, (10, 4))]
if FMT == "feed":
    MEDALS[2] = ((-0.40, 0.92), 70, (8, 10))
KINDS = ("floral", "moss", "floral", "moss", "floral")           # tres chapas esmaltadas y dos de musgo
for i, (pos, rz, tilt) in enumerate(MEDALS):
    if KINDS[i] == "moss":
        SHAPES.append((moss_medal(f"chapa{i}", pos, rz, tilt, r=(0.080, 0.075, 0.070, 0.062, 0.055)[i], shape="round"), 0.12 + 0.04 * i))
        continue
    SHAPES.append((floral_medal(f"chapa{i}", pos, rz, tilt, r=(0.080, 0.075, 0.070, 0.060, 0.055)[i]), 0.12 + 0.04 * i))

# ---- v3: nubes de algodón flotando sobre el prado (esferas solapadas; sin sombra para no ensuciar las letras)
def cloud(name, pos, z, w):
    root = empty(name, loc=(pos[0], pos[1], z))
    k = 0
    for dx, dy, dz, rr in ((0, 0, 0, 0.5), (-0.45, 0.05, -0.08, 0.36), (0.42, -0.02, -0.06, 0.38), (-0.2, 0.22, 0.05, 0.3),
                           (0.18, 0.2, 0.08, 0.32), (0.05, -0.22, -0.1, 0.3), (0.7, 0.1, -0.14, 0.26), (-0.75, -0.05, -0.12, 0.24)):
        ob = sphere(f"{name}_{k}", M_COTTON, rr * w, (dx * w, dy * w, dz * w), root, 0.8); ob.visible_shadow = False; k += 1
    return root
CLOUDS = ([cloud("nube0", (-0.50, 0.88), 0.40, 0.15), cloud("nube1", (0.54, -0.30), 0.40, 0.13)] if FMT == "story" else
          [cloud("nube0", (-0.48, 0.72), 0.40, 0.14), cloud("nube1", (0.42, -0.30), 0.40, 0.12)])
for i, c in enumerate(CLOUDS):
    SHAPES.append((c, 0.05 + 0.05 * i))

# ---- v3: plumas magenta altas (astilbe) en grupos por los bordes
def plume(name, pos, h=0.11):
    root = empty(name, loc=(pos[0], pos[1], 0))
    bpy.ops.mesh.primitive_cylinder_add(radius=0.0022, depth=h, vertices=8); st_ = bpy.context.object
    st_.parent = root; st_.location = (0, 0, h / 2); st_.data.materials.append(M_LEAF)
    for k in range(16):
        f = k / 15.0
        rr = 0.012 * (1 - f) + 0.003
        a = k * 2.4
        sphere(f"{name}_{k}", M_PLUME, rr, (math.cos(a) * rr * 0.6, math.sin(a) * rr * 0.6, h * (0.45 + 0.55 * f)), root)
    return root
PLUMES = []
for i, (px, py) in enumerate(((-0.52, 0.64), (-0.49, 0.56), (-0.54, 0.72), (0.50, 0.58), (0.47, 0.66), (0.53, 0.50),
                              (0.42, -0.40), (0.46, -0.46), (-0.50, -0.20), (-0.47, -0.26))):
    PLUMES.append(plume(f"pluma{i}", (px, py), h=rng.uniform(0.09, 0.14)))
    SHAPES.append((PLUMES[-1], 0.10 + 0.012 * i))

# ---- v3: mariquitas sobre las letras
def ladybird(name, pos, z, rz):
    root = empty(name, loc=(pos[0], pos[1], z), rot=(0, 0, math.radians(rz)))
    sphere(name + "_c", M_LADY, 0.011, (0, 0, 0), root, 0.6)
    sphere(name + "_h", M_BODY, 0.0055, (0.009, 0, 0.001), root, 0.7)
    return root
LADYS = [ladybird("mariquita0", (NAMES[0][0].location.x + 0.22, NAMES[0][0].location.y + 0.02), 0.058, 30),
         ladybird("mariquita1", (F["logo"][0] - 0.30, F["logo"][1] + 0.01), 0.064, -60),
         ladybird("mariquita2", (0.22, 0.12), 0.012, 110)]
for i, l in enumerate(LADYS):
    SHAPES.append((l, 0.40 + 0.05 * i))

# la medalla «o» que cruza volando (en lugar del avión) y dos mariposas rojas
med_flat = flat_from_polys("medalla", EMBLEM_POLYS, 0.09 / 902.0)
medal = pillow("medalla", med_flat, M_CHROME, H=0.008, Hb=0.008, side=0.4, voxel=0.002)
medal_root = empty("medalla_root")
medal.parent = medal_root


def butterfly(name):
    root = empty(name)
    link(bpy.data.objects.new(name + "_c", blob_mesh(name + "_c", M_BODY, 1)), root, (0, 0, 0), (0, 0, 0), (0.004, 0.012, 0.004))
    wings = []
    for sgn in (1, -1):
        bm = bmesh.new()
        pts = [(0, 0.009), (0.012, 0.016), (0.026, 0.016), (0.030, 0.006), (0.024, -0.004), (0.028, -0.014), (0.018, -0.020), (0.008, -0.014), (0, -0.006)]
        vs = [bm.verts.new((sgn * x, y, 0)) for x, y in pts]
        bm.faces.new(vs if sgn > 0 else list(reversed(vs)))
        me = bpy.data.meshes.new(name + "_w")
        bm.to_mesh(me); bm.free()
        me.materials.append(M_WING)
        wings.append(link(bpy.data.objects.new(f"{name}_w{sgn}", me), root))
    return root, wings


BUTTERFLIES = [butterfly("mariposa0"), butterfly("mariposa1")]

# flores: grupos repartidos fuera de la zona de nombres y logo
KEEP = [(x - 0.55, y - 0.10, x + 0.55, y + 0.10) for x, y in [ob.location[:2] for ob, _ in NAMES]]
KEEP.append((F["logo"][0] - 0.50, F["logo"][1] - 0.10, F["logo"][0] + 0.50, F["logo"][1] + 0.10))
KEEP += [(p[0] - s * 0.6, p[1] - s * 0.6, p[0] + s * 0.6, p[1] + s * 0.6) for _, _, p, s, _, _ in SHAPE_DEFS]
KEEP.append((mx - 0.26, my - 0.20, mx + 0.26, my + 0.20))
KEEP.append((F["emblem"][0] - 0.12, F["emblem"][1] - 0.12, F["emblem"][0] + 0.12, F["emblem"][1] + 0.12))
KEEP += [(p[0] - 0.11, p[1] - 0.11, p[0] + 0.11, p[1] + 0.11) for p, _, _ in MEDALS]
KEEP += [(p.location.x - 0.04, p.location.y - 0.04, p.location.x + 0.04, p.location.y + 0.04) for p in PLUMES]

# césped más ralo y corto bajo nombres, logo y formas: grupo de vértices como máscara de densidad y longitud
STAGE = [(x - 0.42, y - 0.09, x + 0.42, y + 0.09) for x, y in [ob.location[:2] for ob, _ in NAMES]]
STAGE.append((F["logo"][0] - 0.44, F["logo"][1] - 0.09, F["logo"][0] + 0.44, F["logo"][1] + 0.09))
STAGE += [(p[0] - s * 0.5, p[1] - s * 0.5, p[0] + s * 0.5, p[1] + s * 0.5) for _, _, p, s, _, _ in SHAPE_DEFS]
MIRROR_BOX = (mx - 0.22, my - 0.16, mx + 0.22, my + 0.16)
LOW_BOXES = [MIRROR_BOX] + [(p[0] - 0.10, p[1] - 0.10, p[0] + 0.10, p[1] + 0.10) for p, _, _ in MEDALS]
vg = ground.vertex_groups.new(name="escenario")
for v in ground_me.vertices:
    inside = any(x0 < v.co.x < x1 and y0 < v.co.y < y1 for x0, y0, x1, y1 in STAGE)
    under_mirror = any(x0 < v.co.x < x1 and y0 < v.co.y < y1 for x0, y0, x1, y1 in LOW_BOXES)   # v2: espejo y chapas a 4 cm
    vg.add([v.index], float(ARGS.get("mirrorw", 0.35)) if under_mirror else (0.55 if inside else 1.0), "REPLACE")
ps.vertex_group_density = "escenario"
ps.vertex_group_length = "escenario"


def free(x, y, r):
    return all(not (x0 - r < x < x1 + r and y0 - r < y < y1 + r) for x0, y0, x1, y1 in KEEP)


placed = 0
tries = 0
while placed < int(ARGS.get("clusters", 40)) and tries < 6000:
    tries += 1
    x, y = rng.uniform(-0.95, 0.95), rng.uniform(-0.48, 1.30)
    r = rng.uniform(0.10, 0.19)
    if not free(x, y, r * 0.7) or any(math.hypot(x - c.location.x, y - c.location.y) < r + 0.12 for c, _ in CLUSTERS):
        continue
    kind = "daisy" if placed % 2 == 0 else "bush"
    cluster(f"grupo{placed}", (x, y), kind, int(rng.integers(14, 26)) if kind == "daisy" else int(rng.integers(60, 90)), r * 0.8, 0.02 + 0.016 * placed)
    KEEP.append((x - r, y - r, x + r, y + r))
    placed += 1

# ----------------------------------------------------------------------------- world, lights, camera

world = bpy.data.worlds.new("WLD-cielo")
sc.world = world
world.use_nodes = True
nt = world.node_tree
nt.nodes.clear()
N, L = nt.nodes.new, nt.links.new
# v2: cielo físico (Nishita). Sin disco solar: el sol es la lámpara de abajo, que da sombras controlables.
sky = N("ShaderNodeTexSky")
_skies = [i.identifier for i in sky.bl_rna.properties["sky_type"].enum_items]
sky.sky_type = next(k for k in ("MULTIPLE_SCATTERING", "NISHITA", "HOSEK_WILKIE") if k in _skies)   # 5.2: Nishita = Multiple Scattering
print("SKY", sky.sky_type)
sky.sun_disc = False
sky.sun_elevation = math.radians(float(ARGS.get("sunel", 38)))
sky.sun_rotation = math.radians(float(ARGS.get("sunrot", 215)))
sky.altitude = 0
sky.air_density, sky.ozone_density = 1.0, 1.2
setattr(sky, "aerosol_density" if hasattr(sky, "aerosol_density") else "dust_density", float(ARGS.get("dust", 1.6)))
tc = N("ShaderNodeTexCoord")
noise = N("ShaderNodeTexNoise"); noise.inputs["Scale"].default_value = 2.2; noise.inputs["Detail"].default_value = 7
noise.inputs["Roughness"].default_value = 0.62
clouds = N("ShaderNodeValToRGB")
clouds.color_ramp.elements[0].position, clouds.color_ramp.elements[0].color = 0.52, (0, 0, 0, 1)
clouds.color_ramp.elements[1].position, clouds.color_ramp.elements[1].color = 0.70, (1, 1, 1, 1)
cmul = N("ShaderNodeMath"); cmul.operation = "MULTIPLY"; cmul.inputs[1].default_value = float(ARGS.get("clouds", 0.9))
mixc = N("ShaderNodeMix"); mixc.data_type = "RGBA"; mixc.blend_type = "ADD"
bgn = N("ShaderNodeBackground"); bgn.inputs["Strength"].default_value = float(ARGS.get("sky", 0.12))   # cielo físico: 0,12 calibrado 03-11
out = N("ShaderNodeOutputWorld")
L(tc.outputs["Generated"], noise.inputs["Vector"])
L(noise.outputs["Fac"], clouds.inputs["Fac"])
L(clouds.outputs["Color"], cmul.inputs[0])
L(cmul.outputs["Value"], mixc.inputs["Factor"])
L(sky.outputs["Color"], mixc.inputs[6])
L(sky.outputs["Color"], mixc.inputs[7])
L(mixc.outputs[2], bgn.inputs["Color"])
L(bgn.outputs["Background"], out.inputs["Surface"])

sun_d = bpy.data.lights.new("sol", "SUN")
sun_d.energy, sun_d.color, sun_d.angle = float(ARGS.get("sun", 4.5)), (1.0, 0.93, 0.82), math.radians(1.1)
sun = link(bpy.data.objects.new("sol", sun_d), loc=(-1.5, -1.0, 2.0))
sun.rotation_euler = (Vector((0, 0, 0)) - Vector(sun.location)).to_track_quat("-Z", "Y").to_euler()
if float(ARGS.get("fill", 0)) > 0:          # v2: sin relleno de estudio; el cielo hace de relleno
    fill_d = bpy.data.lights.new("relleno", "AREA")
    fill_d.shape, fill_d.size, fill_d.energy, fill_d.color = "SQUARE", 3.0, float(ARGS.get("fill", 0)), (0.92, 0.95, 1.0)
    fill = link(bpy.data.objects.new("relleno", fill_d), loc=(0.8, -2.2, 2.4))
    fill.rotation_euler = (Vector((0, 0.2, 0)) - Vector(fill.location)).to_track_quat("-Z", "Y").to_euler()

cam = bpy.data.cameras.new("cam")
cam.lens, cam.sensor_fit, cam.sensor_height, cam.sensor_width = float(ARGS.get("lens", F["lens"])), "VERTICAL", 24.0, 36.0
cam.clip_start = 0.05
co = link(bpy.data.objects.new("cam", cam))
tilt = math.radians(float(ARGS.get("tilt", F["tilt"])))
dist = float(ARGS.get("dist", F["dist"]))
tgt = Vector(F["tgt"])
CAM_HOME = tgt + Vector((0, -dist * math.cos(tilt), dist * math.sin(tilt)))
co.location = CAM_HOME
co.rotation_euler = (tgt - CAM_HOME).to_track_quat("-Z", "Y").to_euler()
sc.camera = co
sc.render.resolution_x, sc.render.resolution_y = W_, H_
sc.render.resolution_percentage = int(ARGS.get("res", 100))

# ----------------------------------------------------------------------------- animation (t = 0..1 over the loop)

def clamp(x, a=0.0, b=1.0):
    return max(a, min(b, x))


def win(t, t0, d):
    return clamp((t - t0) / d)


def ease_out_back(u, s=1.4):
    u = clamp(u)
    return 1 + (s + 1) * (u - 1) ** 3 + s * (u - 1) ** 2


def ease_in_back(u, s=1.2):
    u = clamp(u)
    return (s + 1) * u ** 3 - s * u ** 2


T_EXIT = 0.80


def smooth(u):
    u = clamp(u)
    return u * u * (3 - 2 * u)
NFLAP = int(round(9 * LOOP))


def pop(t, t0, d=0.09, t1=T_EXIT, d1=0.10):
    """Escala de un elemento que aparece con rebote y se encoge al final del bucle."""
    return max(0.0, ease_out_back(win(t, t0, d)) * (1 - smooth(win(t, t1, d1))))


def inflate(t, t0, d=0.16, t1=T_EXIT, d1=0.10):
    """Shape key: se hincha con sobreimpulso y un temblor que se apaga; se deshincha al final."""
    u = win(t, t0, d)
    v = ease_out_back(u, 1.1) + (math.exp(-4.5 * u) * math.sin(2 * math.pi * 2.6 * u) * 0.10 if 0 < u < 1 else 0)
    return clamp(v, 0, 1.12) * (1 - smooth(win(t, t1, d1)))


def anim(scene, depsgraph=None):
    f = scene.frame_current
    t = ((f - 1) % NF) / NF
    for e, t0 in CLUSTERS:
        s = pop(t, t0, 0.10, T_EXIT + 0.03, 0.13)
        e.scale = (s, s, s)
    for ob, t0 in SHAPES:
        s = pop(t, t0, 0.11, T_EXIT + 0.02, 0.13)
        ob.scale = (s, s, s)
    for ob, t0 in NAMES + LOGO_OBS:
        ob.data.shape_keys.key_blocks["inflada"].value = inflate(t, t0, 0.17, T_EXIT, 0.12)
        s = min(1.0, ease_out_back(win(t, t0, 0.10), 0.6)) * (1 - smooth(win(t, T_EXIT + 0.04, 0.12)))
        ob.scale = (max(s, 0.001),) * 3
    # el emblema flotando sobre el espejo: gira y sube y baja (ciclos enteros)
    floating.rotation_euler = (math.radians(12) * math.sin(2 * math.pi * t), 0, 2 * math.pi * t)
    floating.location.z = 0.16 + 0.02 * math.sin(4 * math.pi * t)
    # la medalla cruza en un arco de izquierda a derecha entre t=0.50 y 0.74, girando; si no, bajo tierra
    u = win(t, 0.50, 0.24)
    if 0 < u < 1:
        medal_root.location = (-1.3 + 2.6 * u, 0.35 - 0.6 * u, 0.30 + 0.30 * math.sin(math.pi * u))
    else:
        medal_root.location = (0, 0, -3)
    medal_root.rotation_euler = (math.radians(70) + 0.3 * math.sin(2 * math.pi * u), 0, 6 * math.pi * u)
    # mariposas: un ciclo entero de vuelo por bucle, aleteo rápido (NFLAP ciclos)
    for k, (root, wings) in enumerate(BUTTERFLIES):
        ph = 2 * math.pi * (t + 0.5 * k)
        root.location = (0.35 * math.cos(ph) + (0.45 if k else -0.55), 0.45 * math.sin(ph) + (0.1 if k else -0.3), 0.14 + 0.05 * math.sin(3 * ph))
        root.rotation_euler = (0.25 * math.sin(ph), 0, ph + math.pi / 2)
        flap = math.radians(55) * math.sin(2 * math.pi * NFLAP * t + k)
        wings[0].rotation_euler = (0, -flap, 0)
        wings[1].rotation_euler = (0, flap, 0)
    # deriva mínima de la cámara (un ciclo entero)
    co.location = CAM_HOME + Vector((0.012 * math.sin(2 * math.pi * t), 0.008 * math.sin(2 * math.pi * t + 1.0), 0.006 * math.cos(2 * math.pi * t)))


bpy.app.handlers.frame_change_pre.clear()
bpy.app.handlers.frame_change_pre.append(anim)
sc.frame_set(int(ARGS.get("frame", 330)))

# ----------------------------------------------------------------------------- audit

if "audit" in ARGS:
    dg = bpy.context.evaluated_depsgraph_get()
    for psys in ground.evaluated_get(dg).particle_systems:
        ks = [k.co.copy() for k in psys.particles[0].hair_keys]
        print("HAIR", len(psys.particles), "padres, hijas", len(psys.child_particles), "keys", len(ks), "largo", round((ks[-1] - ks[0]).length, 4), [round(v, 3) for v in ks[0]], [round(v, 3) for v in ks[-1]])
    print("CAM", [round(v, 3) for v in co.location], [round(math.degrees(v)) for v in co.rotation_euler])
    print(f"AUDIT fmt={FMT} {W_}x{H_} lens={cam.lens} dist={dist} tilt={math.degrees(tilt):.0f}  (x,y en 0..1 desde abajo-izquierda)")
    for ob in [o for o, _ in NAMES + LOGO_OBS + SHAPES] + [mir]:
        ev = ob.evaluated_get(dg)
        pts = [world_to_camera_view(sc, co, ev.matrix_world @ Vector(c)) for c in ev.bound_box]
        xs, ys = [p.x for p in pts], [p.y for p in pts]
        print(f"  {ob.name:14s} x {min(xs):.2f}..{max(xs):.2f}  y {min(ys):.2f}..{max(ys):.2f}")
    sys.exit(0)

# ----------------------------------------------------------------------------- render

if ENGINE == "cycles":
    rep = bp.setup_render(sc, ARGS.get("quality", "animation"))
    cy = sc.cycles
    cy.samples = int(ARGS.get("samples", 96))
    cy.adaptive_threshold = float(ARGS.get("thr", 0.02))
    cy.adaptive_min_samples = int(ARGS.get("minspp", 24))
    cy.filter_width = 1.25
    cy.use_auto_tile, cy.tile_size = True, int(ARGS.get("tile", 1024))
    if ARGS.get("oidncpu") and hasattr(cy, "denoising_use_gpu"):
        cy.denoising_use_gpu = False               # OIDN en CPU: la iGPU comparte la RAM y se queda sin memoria
    sc.render.use_persistent_data = False
    sc.render.use_motion_blur = False
    if hasattr(sc, "cycles_curves"):
        try:
            sc.cycles_curves.shape = ARGS.get("curves", "RIBBONS")
            sc.cycles_curves.subdivisions = int(ARGS.get("curvesub", 0))
        except Exception as e:
            print("curves", e)
    print("RENDER", rep)
else:
    sc.render.engine = "BLENDER_EEVEE"
    ee = sc.eevee
    for attr, val in (("use_raytracing", True), ("taa_render_samples", int(ARGS.get("samples", 48))), ("use_shadows", True),
                      ("shadow_ray_count", 2), ("shadow_step_count", 4)):
        if hasattr(ee, attr):
            setattr(ee, attr, val)
    if hasattr(ee, "ray_tracing_options"):
        ee.ray_tracing_options.resolution_scale = "1"
    sc.view_settings.view_transform = "Khronos PBR Neutral"
    sc.render.filter_size = 1.25
sc.render.fps = FPS
sc.render.resolution_x, sc.render.resolution_y = W_, H_
sc.render.resolution_percentage = int(ARGS.get("res", 100))
sc.render.film_transparent = False
# capas: world (todo menos los nombres) y names (solo los nombres, el resto holdout y el prado recoge sus sombras),
# para poder cambiar el line-up sin repetir el render del prado. all = todo junto.
LAYER = ARGS.get("layer", "all")
NAME_OBS = {ob for ob, _ in NAMES}
if LAYER == "world":
    for ob in NAME_OBS:
        ob.hide_render = True
elif LAYER == "names":
    sc.render.film_transparent = True
    for ob in bpy.data.objects:
        if ob.type == "MESH" and ob not in NAME_OBS and ob is not ground:
            ob.is_holdout = True
            ob.visible_shadow = False          # solo los nombres proyectan sombra en esta pasada
    ground.is_shadow_catcher = True
    for m in ground.modifiers:                  # el prado recoge la sombra como suelo liso: pasada barata
        if m.type == "PARTICLE_SYSTEM":
            m.show_render = False
sc.view_settings.exposure = float(ARGS.get("exposure", 0.0))
bp.setup_compositor(sc, bp.LensFX(glow_threshold=0.9, glow_strength=float(ARGS.get("glow", 0.30)), glow_size=0.5,
                                  dispersion=0.004, distortion=-0.004))
_looks = [i.identifier for i in sc.view_settings.bl_rna.properties["look"].enum_items]
print("LOOKS", _looks)
_want = ARGS.get("look", "High Contrast")
_hit = next((l for l in _looks if l == _want or l.endswith("- " + _want)), None)
if _hit:
    sc.view_settings.look = _hit
    print("LOOK", _hit)
else:                                            # Khronos PBR Neutral no trae looks: contraste en el compositor
    _nt = sc.compositing_node_group
    _bal = next(n for n in _nt.nodes if n.bl_idname == "CompositorNodeColorBalance")
    _out = next(n for n in _nt.nodes if n.bl_idname == "NodeGroupOutput")
    _bc = _nt.nodes.new("CompositorNodeBrightContrast"); _bc.location = (450, 0)
    _bc.inputs["Contrast"].default_value = float(ARGS.get("contrast", 8.0))
    for _l in list(_nt.links):
        if _l.from_node == _bal and _l.to_node == _out:
            _nt.links.remove(_l)
    _nt.links.new(_bal.outputs["Image"], _bc.inputs["Image"])
    _nt.links.new(_bc.outputs["Image"], _out.inputs["Image"])
    print("LOOK compositor contrast")
sc.render.image_settings.file_format = "PNG"
sc.render.image_settings.color_depth = "16" if ENGINE == "cycles" else "8"
sc.render.image_settings.compression = 30

if "closeup" in ARGS:                                  # closeup=chapa0: cámara cenital-oblicua cerca de ese objeto (fichas de detalle)
    _ob = bpy.data.objects[ARGS["closeup"]]
    _d = float(ARGS.get("cdist", 0.30))
    co.location = Vector(_ob.location) + Vector((0.02, -_d * 0.55, _d * 0.85))
    co.rotation_euler = (Vector(_ob.location) - co.location).to_track_quat("-Z", "Y").to_euler()
    cam.lens = float(ARGS.get("clens", 60))
    _cloc, _crot = co.location.copy(), co.rotation_euler.copy()
    def _closeup_cam(scene, dg=None):
        co.location, co.rotation_euler = _cloc, _crot
    bpy.app.handlers.frame_change_pre.append(_closeup_cam)
    bpy.app.handlers.frame_change_post.append(_closeup_cam)
if "border" in ARGS:                                   # border=x0,y0,x1,y1 (0..1, y desde abajo); cropborder=1 recorta
    _b = [float(v) for v in ARGS["border"].split(",")]
    sc.render.use_border, sc.render.use_crop_to_border = True, bool(int(ARGS.get("cropborder", 0)))
    sc.render.border_min_x, sc.render.border_min_y, sc.render.border_max_x, sc.render.border_max_y = _b
if "still" in ARGS:
    sc.frame_set(int(ARGS.get("frame", 330)))
    sc.render.filepath = ARGS["still"]
    bpy.ops.render.render(write_still=True)
    print("RENDERED", ARGS["still"])
elif "anim" in ARGS:
    sc.frame_start, sc.frame_end = int(ARGS.get("a", 1)), int(ARGS.get("b", NF))
    sc.render.filepath = ARGS["anim"].rstrip("/") + "/f_"
    sc.render.use_overwrite = False
    bpy.ops.render.render(animation=True)
    print("RENDERED", ARGS["anim"], sc.frame_start, sc.frame_end)

if "blend" in ARGS:
    bpy.ops.wm.save_as_mainfile(filepath=ARGS["blend"])
    print("SAVED", ARGS["blend"])
