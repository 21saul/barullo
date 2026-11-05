"""World environment: an HDRI for the global light, with the option of seeing a flat colour behind the subject."""
import math
from pathlib import Path
import bpy

from .paths import HDRI as HDRI_DIR   # shared library (barullo-render/hdri on either PC): drop new .hdr/.exr files here
DEFAULT_HDRI = "studio_small_09"


def resolve_hdri(name):
    """A path, or the stem of a file in HDRI_DIR ("studio_small_09")."""
    p = Path(name)
    if p.exists():
        return p
    for ext in (".hdr", ".exr"):
        if (HDRI_DIR / f"{name}{ext}").exists():
            return HDRI_DIR / f"{name}{ext}"
    have = sorted(f.stem for f in HDRI_DIR.glob("*.*")) if HDRI_DIR.exists() else []
    raise FileNotFoundError(f"{name} (library {HDRI_DIR}: {have})")


def setup_hdri(scene=None, path=DEFAULT_HDRI, strength=1.0, rotation_deg=0.0, background=(0.0, 0.0, 0.0),
               background_visible=False, saturation=1.0):
    """Light the scene with an equirectangular HDRI (`path`: a file, or a name in HDRI_DIR).

    rotation_deg  turns the HDRI about Z (where the brightest window lands on the subject).
    background_visible  False: the camera sees `background` (a flat studio colour) while reflections and
                        light still come from the HDRI. True: the HDRI itself is the backdrop.
    saturation  < 1 tames a coloured HDRI so it doesn't tint brand colours.
    """
    scene = scene or bpy.context.scene
    path = resolve_hdri(path)
    world = scene.world or bpy.data.worlds.new("WLD-pipeline")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    N, L = nt.nodes.new, nt.links.new

    coord = N("ShaderNodeTexCoord"); coord.location = (-1000, 0)
    mapping = N("ShaderNodeMapping"); mapping.location = (-800, 0)
    mapping.inputs["Rotation"].default_value[2] = math.radians(rotation_deg)
    env = N("ShaderNodeTexEnvironment"); env.location = (-600, 0)
    env.image = bpy.data.images.load(str(path), check_existing=True)
    env.interpolation = "Cubic"
    hsv = N("ShaderNodeHueSaturation"); hsv.location = (-350, 0)
    hsv.inputs["Saturation"].default_value = saturation
    light = N("ShaderNodeBackground"); light.location = (-150, 80)
    light.inputs["Strength"].default_value = strength
    flat = N("ShaderNodeBackground"); flat.location = (-150, -100)
    flat.inputs["Color"].default_value = (*background, 1.0)
    flat.inputs["Strength"].default_value = 1.0
    path_ = N("ShaderNodeLightPath"); path_.location = (-150, 320)
    mix = N("ShaderNodeMixShader"); mix.location = (100, 0)
    out = N("ShaderNodeOutputWorld"); out.location = (300, 0)

    L(coord.outputs["Generated"], mapping.inputs["Vector"])
    L(mapping.outputs["Vector"], env.inputs["Vector"])
    L(env.outputs["Color"], hsv.inputs["Color"])
    L(hsv.outputs["Color"], light.inputs["Color"])
    if background_visible:
        L(light.outputs["Background"], out.inputs["Surface"])
    else:
        # camera rays see the flat colour, every other ray (light, reflections) sees the HDRI
        L(path_.outputs["Is Camera Ray"], mix.inputs["Fac"])
        L(light.outputs["Background"], mix.inputs[1])
        L(flat.outputs["Background"], mix.inputs[2])
        L(mix.outputs["Shader"], out.inputs["Surface"])
    # importance sampling of the HDRI: the bright spots get the samples
    world.cycles.sampling_method = "MANUAL"
    world.cycles.sample_map_resolution = 2048
    return world
