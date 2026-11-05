"""Escena de Blender del cartel «DJ Conguchu en bandeja» (cabeza envasada al vacío, bucle de 8 s).

  blender.exe -b --factory-startup --python bandeja.py -- <trabajo> <salida> <still|anim> <frames> <muestras> <res%> <color>

  trabajo  C:/Users/Veintiuno/barullo-render/carteles/conguchu-bandeja (assets/ de prep.py, fuentes en carteles/public/fonts)
  frames   "40" para un fijo, "1-240" para el bucle
  color    verde | amarilla | roja (bandeja de corcho)

Todo lo que se mueve va con drivers sobre `frame`, así el fotograma 241 es el 1: HDRI y una luz en tira giran una vuelta,
la cámara describe una elipse pequeña y la cabeza «respira» dos veces bajo el film.
"""
import math, os, sys, time
import bpy
import numpy as np

argv = sys.argv[sys.argv.index('--') + 1:]
WORK, OUT, MODE, FRAMES, SAMPLES, RES, COLOR = argv[:7]
SAMPLES, RES = int(SAMPLES), int(RES)
A = os.path.join(WORK, 'assets')
FONTS = os.path.join(os.path.dirname(WORK.rstrip('/\\')), 'public', 'fonts')
LOOP = int(os.environ.get('LOOP', 240))
os.makedirs(OUT, exist_ok=True)

z = np.load(os.path.join(A, 'heights.npz'))
X0, Y0, DX, HEAD_W, HEAD_H, HCX, HCY, FLOOR_Z, TW, TH = [float(v) for v in z['meta']]
TRAY, FILM, HEAD, D, SUP = z['tray'], z['film'], z['head'], z['d'], z['support']
NR, NC = FILM.shape

for ob in list(bpy.data.objects): bpy.data.objects.remove(ob)
sc = bpy.context.scene
col = sc.collection


def srgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(((v + 0.055) / 1.055) ** 2.4 if v > 0.04045 else v / 12.92 for v in c) + (1.0,)


# ---------------- mallas ----------------
def grid_mesh(name, Zg, x0, y0, dx, dy, keep, flip_rows=False):
    R, C = Zg.shape
    idx = -np.ones((R, C), np.int64); idx[keep] = np.arange(keep.sum())
    rr, cc = np.nonzero(keep)
    ys = (y0 - rr * dy) if flip_rows else (y0 + rr * dy)
    verts = np.stack([x0 + cc * dx, ys, Zg[rr, cc]], 1).astype(np.float32)
    q = keep[:-1, :-1] & keep[1:, :-1] & keep[1:, 1:] & keep[:-1, 1:]
    r, c = np.nonzero(q)
    faces = np.stack([idx[r, c], idx[r, c + 1], idx[r + 1, c + 1], idx[r + 1, c]], 1)
    if flip_rows: faces = faces[:, ::-1]
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(verts)); me.vertices.foreach_set('co', verts.ravel())
    me.loops.add(faces.size); me.loops.foreach_set('vertex_index', faces.ravel().astype(np.int32))
    me.polygons.add(len(faces)); me.polygons.foreach_set('loop_start', (np.arange(len(faces)) * 4).astype(np.int32))
    me.update(calc_edges=True)
    uv = np.stack([cc / (C - 1), 1 - rr / (R - 1) if flip_rows else rr / (R - 1)], 1).astype(np.float32)
    lay = me.uv_layers.new(name='UVMap')
    lay.data.foreach_set('uv', uv[faces.ravel()].ravel())
    me.shade_smooth()
    ob = bpy.data.objects.new(name, me); col.objects.link(ob)
    return ob, verts, rr, cc


def sd_rrect(px, py, w=None, h=None, r=0.34):
    w = TW if w is None else w; h = TH if h is None else h
    qx = np.abs(px) - (w / 2 - r); qy = np.abs(py) - (h / 2 - r)
    return np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r


def snap_edge(ob, verts, cut):
    """Lleva al contorno exacto d=cut los vértices del borde (la rejilla lo deja en escalera)."""
    x, y = verts[:, 0].copy(), verts[:, 1].copy()
    d = -sd_rrect(x, y)
    m = d < cut + 2.2 * DX
    e = 1e-4
    gx = (-sd_rrect(x[m] + e, y[m]) + sd_rrect(x[m] - e, y[m])) / (2 * e)
    gy = (-sd_rrect(x[m], y[m] + e) + sd_rrect(x[m], y[m] - e)) / (2 * e)
    gn = np.hypot(gx, gy) + 1e-9
    step = (cut - d[m])
    x[m] += step * gx / gn; y[m] += step * gy / gn
    verts[:, 0], verts[:, 1] = x, y
    ob.data.vertices.foreach_set('co', verts.ravel()); ob.data.update()
    return verts


def sample(Zg, x, y):
    fx = (x - X0) / DX; fy = (y - Y0) / DX
    i0 = np.clip(np.floor(fy).astype(int), 0, NR - 2); j0 = np.clip(np.floor(fx).astype(int), 0, NC - 2)
    ty = np.clip(fy - i0, 0, 1); tx = np.clip(fx - j0, 0, 1)
    return (Zg[i0, j0] * (1 - tx) * (1 - ty) + Zg[i0, j0 + 1] * tx * (1 - ty)
            + Zg[i0 + 1, j0] * (1 - tx) * ty + Zg[i0 + 1, j0 + 1] * tx * ty)


# ---------------- materiales ----------------
def nodes(mat):
    mat.use_nodes = True; nt = mat.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial'); return nt, out


def img_node(nt, path, non_color=False):
    n = nt.nodes.new('ShaderNodeTexImage'); n.image = bpy.data.images.load(path, check_existing=True)
    if non_color: n.image.colorspace_settings.name = 'Non-Color'
    n.interpolation = 'Cubic'; return n


TRAY_COLS = {'verde': '#2FA84A', 'amarilla': '#D8A21E', 'roja': '#E63B2E'}
m_tray = bpy.data.materials.new('corcho'); nt, out = nodes(m_tray)
bs = nt.nodes.new('ShaderNodeBsdfPrincipled')
bs.inputs['Base Color'].default_value = srgb(TRAY_COLS[COLOR])
bs.inputs['Roughness'].default_value = 0.42
bs.inputs['Subsurface Weight'].default_value = 0.25
bs.inputs['Subsurface Radius'].default_value = (0.02, 0.012, 0.01)
bs.inputs['Subsurface Scale'].default_value = 0.4
vor = nt.nodes.new('ShaderNodeTexVoronoi'); vor.inputs['Scale'].default_value = 260; vor.feature = 'DISTANCE_TO_EDGE'
nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 30
mx = nt.nodes.new('ShaderNodeMath'); mx.operation = 'ADD'
nt.links.new(vor.outputs['Distance'], mx.inputs[0]); nt.links.new(nz.outputs['Fac'], mx.inputs[1])
bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.18; bump.inputs['Distance'].default_value = 0.002
nt.links.new(mx.outputs[0], bump.inputs['Height']); nt.links.new(bump.outputs['Normal'], bs.inputs['Normal'])
nt.links.new(bs.outputs[0], out.inputs[0])

m_head = bpy.data.materials.new('cabeza'); nt, out = nodes(m_head)
bs = nt.nodes.new('ShaderNodeBsdfPrincipled'); tex = img_node(nt, os.path.join(A, 'head.png'))
nt.links.new(tex.outputs['Color'], bs.inputs['Base Color']); nt.links.new(tex.outputs['Alpha'], bs.inputs['Alpha'])
bs.inputs['Roughness'].default_value = 0.5
bs.inputs['Subsurface Weight'].default_value = 0.08
bs.inputs['Subsurface Radius'].default_value = (0.03, 0.012, 0.008)
bs.inputs['Subsurface Scale'].default_value = 0.2
nt.links.new(tex.outputs['Color'], bs.inputs['Emission Color'])
bs.inputs['Emission Strength'].default_value = 0.10   # la foto ya trae su luz: un pelín de autoiluminación la mantiene viva
nt.links.new(bs.outputs[0], out.inputs[0])

m_film = bpy.data.materials.new('film'); nt, out = nodes(m_film)
haze = img_node(nt, os.path.join(A, 'film_haze.png'), True)
tr = nt.nodes.new('ShaderNodeBsdfTransparent'); tr.inputs['Color'].default_value = (0.985, 0.99, 0.99, 1)
gl = nt.nodes.new('ShaderNodeBsdfGlossy'); gl.inputs['Color'].default_value = (1, 1, 1, 1)
rmap = nt.nodes.new('ShaderNodeMapRange'); rmap.inputs['To Min'].default_value = 0.05; rmap.inputs['To Max'].default_value = 0.16
nt.links.new(haze.outputs['Color'], rmap.inputs['Value']); nt.links.new(rmap.outputs[0], gl.inputs['Roughness'])
fz = nt.nodes.new('ShaderNodeFresnel'); fz.inputs['IOR'].default_value = 1.5
fine = nt.nodes.new('ShaderNodeTexNoise'); fine.inputs['Scale'].default_value = 55; fine.inputs['Detail'].default_value = 6
bmp = nt.nodes.new('ShaderNodeBump'); bmp.inputs['Strength'].default_value = 0.06
nt.links.new(fine.outputs['Fac'], bmp.inputs['Height']); nt.links.new(bmp.outputs['Normal'], gl.inputs['Normal']); nt.links.new(bmp.outputs['Normal'], fz.inputs['Normal'])
add = nt.nodes.new('ShaderNodeMath'); add.operation = 'ADD'; add.use_clamp = True; add.inputs[1].default_value = 0.035
nt.links.new(fz.outputs[0], add.inputs[0])
m1 = nt.nodes.new('ShaderNodeMixShader'); nt.links.new(add.outputs[0], m1.inputs[0]); nt.links.new(tr.outputs[0], m1.inputs[1]); nt.links.new(gl.outputs[0], m1.inputs[2])
tl = nt.nodes.new('ShaderNodeBsdfTranslucent'); tl.inputs['Color'].default_value = (0.9, 0.9, 0.92, 1)
df = nt.nodes.new('ShaderNodeBsdfDiffuse'); df.inputs['Color'].default_value = (0.85, 0.86, 0.88, 1)
m2 = nt.nodes.new('ShaderNodeMixShader'); m2.inputs[0].default_value = 0.5; nt.links.new(tl.outputs[0], m2.inputs[1]); nt.links.new(df.outputs[0], m2.inputs[2])
hz = nt.nodes.new('ShaderNodeMath'); hz.operation = 'MULTIPLY'; hz.inputs[1].default_value = 0.26
nt.links.new(haze.outputs['Color'], hz.inputs[0])
m3 = nt.nodes.new('ShaderNodeMixShader'); nt.links.new(hz.outputs[0], m3.inputs[0]); nt.links.new(m1.outputs[0], m3.inputs[1]); nt.links.new(m2.outputs[0], m3.inputs[2])
nt.links.new(m3.outputs[0], out.inputs[0])

m_drop = bpy.data.materials.new('gota'); nt, out = nodes(m_drop)
g = nt.nodes.new('ShaderNodeBsdfGlass'); g.inputs['IOR'].default_value = 1.33; g.inputs['Roughness'].default_value = 0.0
nt.links.new(g.outputs[0], out.inputs[0])

m_lab = bpy.data.materials.new('etiqueta'); nt, out = nodes(m_lab)
bs = nt.nodes.new('ShaderNodeBsdfPrincipled'); tex = img_node(nt, os.path.join(A, 'etiqueta.png'))
nt.links.new(tex.outputs['Color'], bs.inputs['Base Color']); bs.inputs['Roughness'].default_value = 0.28
nt.links.new(tex.outputs['Color'], bs.inputs['Emission Color']); bs.inputs['Emission Strength'].default_value = 0.08
nt.links.new(bs.outputs[0], out.inputs[0])

m_floor = bpy.data.materials.new('terciopelo'); nt, out = nodes(m_floor)
bs = nt.nodes.new('ShaderNodeBsdfPrincipled'); bs.inputs['Base Color'].default_value = (0.004, 0.004, 0.004, 1)
bs.inputs['Roughness'].default_value = 0.95; bs.inputs['Specular IOR Level'].default_value = 0.1
bs.inputs['Sheen Weight'].default_value = 0.4; bs.inputs['Sheen Tint'].default_value = (0.05, 0.05, 0.06, 1)
nt.links.new(bs.outputs[0], out.inputs[0])


def emit_mat(name, hexcol, strength=1.0):
    m = bpy.data.materials.new(name); nt, out = nodes(m)
    e = nt.nodes.new('ShaderNodeEmission'); e.inputs['Color'].default_value = srgb(hexcol); e.inputs['Strength'].default_value = strength
    nt.links.new(e.outputs[0], out.inputs[0]); return m


m_hueso = emit_mat('hueso', '#EFE8DA', 1.0)
m_rojo = emit_mat('rojo', '#E63B2E', 1.4)

# ---------------- objetos ----------------
tray_ob, tverts, *_ = grid_mesh('bandeja', TRAY, X0, Y0, DX, DX, D > -0.095)
snap_edge(tray_ob, tverts, -0.095)
tray_ob.data.materials.append(m_tray)

HR, HC = HEAD.shape
hkeep = HEAD > 1e-4
hkeep = hkeep | np.roll(hkeep, 1, 0) | np.roll(hkeep, -1, 0) | np.roll(hkeep, 1, 1) | np.roll(hkeep, -1, 1)
hdx = HEAD_W / (HC - 1); hdy = HEAD_H / (HR - 1)
head_ob, hverts, hrr, hcc = grid_mesh('cabeza', FLOOR_Z + 0.002 + HEAD, HCX - HEAD_W / 2, HCY + HEAD_H / 2, hdx, hdy, hkeep, flip_rows=True)
head_ob.data.materials.append(m_head)

film_ob, fverts, frr, fcc = grid_mesh('film', FILM, X0, Y0, DX, DX, D > -0.075)
fverts = snap_edge(film_ob, fverts, -0.075)
film_ob.data.materials.append(m_film)

# respiración: la cabeza sube un poco y el film con ella donde la toca
def breath_key(ob, base, delta, name):
    ob.shape_key_add(name='Basis'); k = ob.shape_key_add(name=name)
    co = base.copy(); co[:, 2] += delta
    k.data.foreach_set('co', co.ravel()); return k


hdelta = 0.05 * (HEAD[hrr, hcc] / HEAD.max())
kh = breath_key(head_ob, hverts, hdelta, 'respira')
touch = np.clip(1 - (FILM - SUP) / 0.03, 0, 1)
head_rel = np.clip((SUP - FLOOR_Z) / HEAD.max(), 0, 1) * (SUP > TRAY + 1e-4)
fdelta = 0.05 * (head_rel * touch)[frr, fcc]
kf = breath_key(film_ob, fverts, fdelta, 'respira')
for k in (kh, kf):
    fc = k.driver_add('value'); fc.driver.type = 'SCRIPTED'
    fc.driver.expression = f'0.5 - 0.5*cos(frame/{LOOP}*4*pi)'

# gotas de agua sobre el film
rng = np.random.default_rng(11)
import bmesh
bm = bmesh.new()
n = 0
while n < 140:
    x, y = rng.uniform(-0.82, 0.82), rng.uniform(-1.2, 1.2)
    if abs(x) < 0.3 and -0.5 < y < 0.6 and rng.random() < 0.8: continue   # pocas sobre la cara
    r = rng.choice([rng.uniform(0.004, 0.009), rng.uniform(0.01, 0.022)], p=[0.75, 0.25])
    zz = float(sample(FILM, np.array([x]), np.array([y]))[0])
    m = bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=r)
    for v in m['verts']:
        v.co.z = max(v.co.z, -r * 0.1) * 0.55 + zz + 0.002
        v.co.x += x; v.co.y += y
    n += 1
me = bpy.data.meshes.new('gotas'); bm.to_mesh(me); bm.free(); me.shade_smooth()
drops = bpy.data.objects.new('gotas', me); col.objects.link(drops); drops.data.materials.append(m_drop)

# etiqueta pegada encima del film
LWU, LHU = 0.80, 0.80 * 960 / 1100
LC, LROT = (0.40, 0.90), math.radians(-5)
gu, gv = np.meshgrid(np.linspace(-0.5, 0.5, 70), np.linspace(-0.5, 0.5, 62))
lx = LC[0] + (gu * LWU) * math.cos(LROT) - (gv * LHU) * math.sin(LROT)
ly = LC[1] + (gu * LWU) * math.sin(LROT) + (gv * LHU) * math.cos(LROT)
lz = sample(FILM, lx.ravel(), ly.ravel()).reshape(lx.shape) + 0.004
verts = np.stack([lx.ravel(), ly.ravel(), lz.ravel()], 1)
R, C = lx.shape
faces = [(i * C + j, i * C + j + 1, (i + 1) * C + j + 1, (i + 1) * C + j) for i in range(R - 1) for j in range(C - 1)]
me = bpy.data.meshes.new('etiqueta'); me.from_pydata(verts.tolist(), [], faces)
uvl = me.uv_layers.new(name='UVMap')
uvs = np.stack([gu.ravel() + 0.5, gv.ravel() + 0.5], 1)
lv = np.array([l.vertex_index for l in me.loops]); uvl.data.foreach_set('uv', uvs[lv].ravel().astype(np.float32))
me.shade_smooth(); lab = bpy.data.objects.new('etiqueta', me); col.objects.link(lab); lab.data.materials.append(m_lab)
# la etiqueta también respira con el film que tiene debajo
lab.parent = None

bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, -0.001)); floor = bpy.context.object; floor.data.materials.append(m_floor)

# ---------------- textos ----------------
anton = bpy.data.fonts.load(os.path.join(FONTS, 'Anton-Regular.ttf')) if os.path.exists(os.path.join(FONTS, 'Anton-Regular.ttf')) else None
mono = bpy.data.fonts.load(os.path.join(FONTS, 'SpaceMono-Bold.ttf'))


def text(body, font, width, top, mat, spacing=1.0):
    cu = bpy.data.curves.new(body[:12], 'FONT'); cu.body = body; cu.font = font
    cu.align_x = 'CENTER'; cu.align_y = 'TOP'; cu.space_character = spacing
    ob = bpy.data.objects.new(body[:12], cu); col.objects.link(ob); ob.data.materials.append(mat)
    ob.visible_glossy = False                        # que el título no se refleje en el labio de la bandeja
    bpy.context.view_layer.update()
    s = width / max(ob.dimensions.x, 1e-6); ob.scale = (s, s, s)
    ob.location = (0, top, 0.002); bpy.context.view_layer.update()
    from mathutils import Vector
    ys = [(ob.matrix_world @ Vector(cn)).y for cn in ob.bound_box]
    ob.location.y += top - max(ys); bpy.context.view_layer.update()
    return ob, max(ys) - min(ys)                     # alto real de la caja, no el de la línea


TOP_TXT, BOT = TH / 2 + 0.30, -TH / 2 - 0.16
text('BARULLO CLVB  PRESENTA', mono, 1.30, TOP_TXT, m_hueso, 1.1)
t1, h1 = text('DJ CONGUCHU', anton, 2.30, BOT, m_hueso)
t2, h2 = text('VIERNES 20.11  ·  KINGSTON CLUB  ·  VIGO', mono, 2.20, BOT - h1 - 0.12, m_rojo)
t3, h3 = text('1:00 — 4:30   ELECTRÓNICA · BREAKS', mono, 1.70, BOT - h1 - h2 - 0.22, m_hueso)

# ---------------- luces y mundo ----------------
w = bpy.data.worlds.new('mundo'); sc.world = w; w.use_nodes = True; nt = w.node_tree; nt.nodes.clear()
wo = nt.nodes.new('ShaderNodeOutputWorld'); env = nt.nodes.new('ShaderNodeTexEnvironment')
env.image = bpy.data.images.load(os.path.join(WORK, '..', '..', 'logo-alfombra', 'hdri', 'studio_small_09.hdr'))
tc = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping')
nt.links.new(tc.outputs['Generated'], mp.inputs['Vector']); nt.links.new(mp.outputs[0], env.inputs['Vector'])
bg = nt.nodes.new('ShaderNodeBackground'); bg.inputs['Strength'].default_value = 0.22; nt.links.new(env.outputs[0], bg.inputs[0])
blk = nt.nodes.new('ShaderNodeBackground'); blk.inputs['Color'].default_value = (0, 0, 0, 1)
lp = nt.nodes.new('ShaderNodeLightPath'); mxw = nt.nodes.new('ShaderNodeMixShader')
nt.links.new(lp.outputs['Is Camera Ray'], mxw.inputs[0]); nt.links.new(bg.outputs[0], mxw.inputs[1]); nt.links.new(blk.outputs[0], mxw.inputs[2])
nt.links.new(mxw.outputs[0], wo.inputs[0])
mp.vector_type = 'POINT'
fc = mp.inputs['Rotation'].driver_add('default_value', 2); fc.driver.type = 'SCRIPTED'; fc.driver.expression = f'frame/{LOOP}*2*pi'


def area(name, loc, size, size_y, power, color=(1, 1, 1), target=(0, 0, 0)):
    ld = bpy.data.lights.new(name, 'AREA'); ld.shape = 'RECTANGLE'; ld.size = size; ld.size_y = size_y
    ld.energy = power; ld.color = color
    ob = bpy.data.objects.new(name, ld); col.objects.link(ob); ob.location = loc
    v = np.array(target) - np.array(loc); ob.rotation_mode = 'QUATERNION'
    from mathutils import Vector
    ob.rotation_quaternion = Vector(v).to_track_quat('-Z', 'Y'); return ob


# clave y relleno sólo iluminan: sus reflejos en el film eran manchas blancas fijas sobre la cara.
# Los brillos del film salen de la tira que gira, la contra y el HDRI, y se mueven con el bucle.
for lo in (area('clave', (-3.0, 3.2, 6.5), 3.0, 2.0, 900, (1.0, 0.97, 0.93)),
           area('relleno', (0.5, -2.5, 8.0), 5.0, 5.0, 380, (0.95, 0.97, 1.0))):
    lo.visible_glossy = False
area('contra', (3.5, -3.5, 2.5), 4.0, 0.6, 260, (1.0, 0.92, 0.86))
piv = bpy.data.objects.new('pivote', None); col.objects.link(piv)
tira = area('tira', (3.2, 0, 4.2), 0.25, 7.0, 340, (1, 1, 1))
tira.parent = piv
fc = piv.driver_add('rotation_euler', 2); fc.driver.type = 'SCRIPTED'; fc.driver.expression = f'frame/{LOOP}*2*pi'

# ---------------- cámara ----------------
CY = -0.42
tgt = bpy.data.objects.new('mira', None); col.objects.link(tgt); tgt.location = (0, CY, 0.15)
cd = bpy.data.cameras.new('cam'); cd.lens = 85; cd.sensor_fit = 'VERTICAL'; cd.sensor_height = 36
cam = bpy.data.objects.new('cam', cd); col.objects.link(cam); sc.camera = cam
HV = 4.55
DIST = (HV / 2) / (18 / 85)
for i, expr in enumerate([f'0.05*sin(frame/{LOOP}*2*pi)', f'{CY - 0.7} + 0.04*cos(frame/{LOOP}*2*pi)',
                          f'{DIST:.4f}*(1 - 0.03*(0.5 - 0.5*cos(frame/{LOOP}*2*pi)))']):
    fc = cam.driver_add('location', i); fc.driver.type = 'SCRIPTED'; fc.driver.expression = expr
cam.rotation_euler = (math.atan2(0.7, DIST), 0, 0)   # cenital con 4° de inclinación; sin Track To (gira la imagen)

# ---------------- render ----------------
r = sc.render; r.engine = 'CYCLES'; sc.cycles.device = 'CPU'
if os.environ.get('ENGINE') == 'eevee':
    r.engine = 'BLENDER_EEVEE'
    ee = sc.eevee; ee.taa_render_samples = SAMPLES; ee.use_raytracing = True
    ee.ray_tracing_options.resolution_scale = '1'; ee.use_shadows = True
    for m in bpy.data.materials: m.surface_render_method = 'DITHERED'
r.resolution_x, r.resolution_y, r.resolution_percentage = 1080, 1920, RES
r.fps = 30; sc.frame_start, sc.frame_end = 1, LOOP
sc.cycles.samples = SAMPLES; sc.cycles.use_adaptive_sampling = True; sc.cycles.adaptive_threshold = 0.02
sc.cycles.use_denoising = True
sc.cycles.max_bounces = 10; sc.cycles.transparent_max_bounces = 24; sc.cycles.transmission_bounces = 10
sc.cycles.caustics_reflective = False; sc.cycles.caustics_refractive = False
sc.cycles.sample_clamp_indirect = 8
r.use_persistent_data = True
sc.view_settings.view_transform = 'AgX'
try: sc.view_settings.look = 'AgX - Medium High Contrast'
except Exception: pass
r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGB'

t0 = time.time()
if MODE == 'still':
    sc.frame_set(int(FRAMES)); r.filepath = os.path.join(OUT, f'still_{COLOR}_{FRAMES}.png')
    bpy.ops.render.render(write_still=True)
else:
    a, b = [int(v) for v in FRAMES.split('-')]
    sc.frame_start, sc.frame_end = a, b
    r.use_overwrite = False; r.use_placeholder = True    # relanzar retoma donde se quedó
    r.filepath = os.path.join(OUT, 'f'); bpy.ops.render.render(animation=True)
print(f'RENDER_OK {MODE} {FRAMES} {time.time() - t0:.1f}s')