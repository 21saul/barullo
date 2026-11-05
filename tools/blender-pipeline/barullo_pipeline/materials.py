"""PBR texture sets into a Principled BSDF.

    mat = pbr_material("MAT-steel", "C:/tex/metal_plate_02")       # a folder: maps found by file name
    mat = pbr_material("MAT-x", {"base_color": "a.jpg", "roughness": "b.png"})   # or explicit paths
    assign(obj, mat)

Recognised maps (by tokens in the file name, case-insensitive): base colour, metallic, roughness or
smoothness/gloss (inverted), normal (OpenGL, or DirectX with the green channel flipped), AO, height or
displacement, opacity, emission. Data maps are read as Non-Color so they aren't gamma-shifted.
"""
from pathlib import Path
import re
import bpy

EXTS = {".png", ".jpg", ".jpeg", ".tif", ".tiff", ".exr", ".tga", ".webp", ".bmp"}
# order matters: the first rule that matches a file wins (e.g. "nor_dx" before "nor")
RULES = [
    ("normal_dx", r"(nor|normal)[_-]?dx|directx"),
    ("normal", r"normal|nor[_-]?gl|(^|[_-])nor($|[_-])|nrm"),
    ("base_color", r"base[_-]?colou?r|albedo|diff(use)?|(^|[_-])col(or|our)?($|[_-])|basecolor"),
    ("metallic", r"metal(lic|ness)?|(^|[_-])mtl($|[_-])"),
    ("roughness", r"rough(ness)?|(^|[_-])rgh($|[_-])"),
    ("smoothness", r"smooth(ness)?|gloss(iness)?"),
    ("ao", r"(^|[_-])ao($|[_-])|ambient[_-]?occlusion|occlusion"),
    ("height", r"height|disp(lacement)?|bump"),
    ("opacity", r"opacity|alpha|mask"),
    ("emission", r"emiss(ion|ive)|emit"),
]
COLOR_MAPS = {"base_color", "emission"}


def find_maps(folder, prefix=None):
    """{map kind: path} for the images in `folder`; higher resolution wins when a set ships several.

    A folder holding several sets is split by the name before the map token ("rock_02" in
    "rock_02_rough_4k.jpg"): `prefix` picks one, otherwise the most complete set is used.
    """
    sets = {}
    for p in sorted(Path(folder).iterdir(), key=lambda p: -p.stat().st_size):
        if p.suffix.lower() not in EXTS:
            continue
        stem = p.stem.lower()
        for kind, rx in RULES:
            m = re.search(rx, stem)
            if m:
                key = stem[:m.start()].rstrip("_- .")
                sets.setdefault(key, {}).setdefault(kind, p)
                break
    if not sets:
        return {}
    if prefix is not None:
        return sets.get(prefix.lower().rstrip("_- ."), {})
    return max(sets.values(), key=len)


def _image(path, color):
    img = bpy.data.images.load(str(path), check_existing=True)
    img.colorspace_settings.name = "sRGB" if color else "Non-Color"
    return img


def pbr_material(name, maps, scale=1.0, projection="UV", displacement=0.0, ao_strength=1.0,
                 normal_strength=1.0, metallic=None, roughness=None, prefix=None):
    """Build a node material from a texture set.

    maps         a folder, or {kind: path} with the kinds listed in RULES.
    prefix       which set to take from a folder holding several (see find_maps).
    scale        texture repeats (UV) or metres per tile (BOX projection).
    projection   "UV", or "BOX" for meshes without UVs (triplanar from object coordinates).
    displacement 0: height drives a bump; > 0: true displacement in metres (needs dense geometry).
    metallic / roughness  constant values used when the set has no such map.
    """
    if not isinstance(maps, dict):
        maps = find_maps(maps, prefix)
    maps = {k: Path(v) for k, v in maps.items()}
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    N, L = nt.nodes.new, nt.links.new
    out = N("ShaderNodeOutputMaterial"); out.location = (700, 0)
    bsdf = N("ShaderNodeBsdfPrincipled"); bsdf.location = (300, 0)
    L(bsdf.outputs["BSDF"], out.inputs["Surface"])

    coord = N("ShaderNodeTexCoord"); coord.location = (-1200, 0)
    mapping = N("ShaderNodeMapping"); mapping.location = (-1000, 0)
    mapping.inputs["Scale"].default_value = (scale,) * 3
    L(coord.outputs["Object" if projection == "BOX" else "UV"], mapping.inputs["Vector"])

    y = 400
    tex = {}
    for kind, path in maps.items():
        node = N("ShaderNodeTexImage")
        node.location = (-700, y); y -= 280
        node.label = kind
        node.image = _image(path, kind in COLOR_MAPS)
        if projection == "BOX":
            node.projection = "BOX"
            node.projection_blend = 0.2
        L(mapping.outputs["Vector"], node.inputs["Vector"])
        tex[kind] = node

    def socket(name):
        return bsdf.inputs[name]

    if "base_color" in tex:
        col = tex["base_color"].outputs["Color"]
        if "ao" in tex and ao_strength > 0:
            mul = N("ShaderNodeMix"); mul.location = (-250, 450)
            mul.data_type = "RGBA"; mul.blend_type = "MULTIPLY"
            mul.inputs["Factor"].default_value = ao_strength
            L(col, mul.inputs["A"]); L(tex["ao"].outputs["Color"], mul.inputs["B"])
            col = mul.outputs["Result"]
        L(col, socket("Base Color"))
    if "metallic" in tex:
        L(tex["metallic"].outputs["Color"], socket("Metallic"))
    elif metallic is not None:
        socket("Metallic").default_value = metallic
    if "roughness" in tex:
        L(tex["roughness"].outputs["Color"], socket("Roughness"))
    elif "smoothness" in tex:
        inv = N("ShaderNodeInvert"); inv.location = (-250, 0)
        L(tex["smoothness"].outputs["Color"], inv.inputs["Color"])
        L(inv.outputs["Color"], socket("Roughness"))
    elif roughness is not None:
        socket("Roughness").default_value = roughness
    if "opacity" in tex:
        L(tex["opacity"].outputs["Color"], socket("Alpha"))
    if "emission" in tex:
        L(tex["emission"].outputs["Color"], socket("Emission Color"))
        socket("Emission Strength").default_value = 1.0

    normal = None
    nkind = "normal" if "normal" in tex else "normal_dx" if "normal_dx" in tex else None
    if nkind:
        col = tex[nkind].outputs["Color"]
        if nkind == "normal_dx":
            # DirectX normals have green pointing down: flip it for Blender (OpenGL)
            sep = N("ShaderNodeSeparateColor"); sep.location = (-400, -300)
            comb = N("ShaderNodeCombineColor"); comb.location = (-250, -300)
            inv = N("ShaderNodeMath"); inv.operation = "SUBTRACT"; inv.location = (-330, -420)
            inv.inputs[0].default_value = 1.0
            L(col, sep.inputs["Color"])
            L(sep.outputs["Red"], comb.inputs["Red"])
            L(sep.outputs["Green"], inv.inputs[1]); L(inv.outputs["Value"], comb.inputs["Green"])
            L(sep.outputs["Blue"], comb.inputs["Blue"])
            col = comb.outputs["Color"]
        nm = N("ShaderNodeNormalMap"); nm.location = (0, -300)
        nm.inputs["Strength"].default_value = normal_strength
        L(col, nm.inputs["Color"])
        normal = nm.outputs["Normal"]

    if "height" in tex:
        if displacement > 0:
            disp = N("ShaderNodeDisplacement"); disp.location = (300, -500)
            disp.inputs["Scale"].default_value = displacement
            disp.inputs["Midlevel"].default_value = 0.5
            L(tex["height"].outputs["Color"], disp.inputs["Height"])
            if normal:
                L(normal, disp.inputs["Normal"])
            L(disp.outputs["Displacement"], out.inputs["Displacement"])
            mat.displacement_method = "BOTH"
        else:
            bump = N("ShaderNodeBump"); bump.location = (100, -500)
            bump.inputs["Strength"].default_value = 0.3
            L(tex["height"].outputs["Color"], bump.inputs["Height"])
            if normal:
                L(normal, bump.inputs["Normal"])
            normal = bump.outputs["Normal"]
    if normal:
        L(normal, socket("Normal"))
    return mat


def assign(obj, mat, replace=True):
    if replace:
        obj.data.materials.clear()
    obj.data.materials.append(mat)
    return obj
