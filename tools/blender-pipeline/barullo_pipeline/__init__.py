"""Barullo render pipeline: one call leaves a scene ready for a cinematic Cycles render.

    import sys; sys.path.insert(0, "Z:/home/ddev/www/barullo/tools/blender-pipeline")
    import barullo_pipeline as bp
    bp.setup(target=(0, 0, 1), rig="barullo")          # render + world + lights + compositor
    mat = bp.pbr_material("MAT-steel", "C:/tex/metal_plate")
    bp.assign(obj, mat)

Each part also works alone (setup_render, setup_hdri, three_point_rig, setup_compositor) and takes a
dataclass for its settings, so a project only overrides what it needs.
"""
import importlib
from . import paths, render, world, lights, materials, compositor

# picks up edits when re-imported in a live Blender session (MCP)
for _m in (paths, render, world, lights, materials, compositor):
    importlib.reload(_m)

from .paths import REPO, RENDER

from .render import RenderSettings, PRESETS, setup_render, enable_gpu
from .world import setup_hdri, resolve_hdri, DEFAULT_HDRI, HDRI_DIR
from .lights import Light, ThreePoint, RIGS, three_point_rig
from .materials import pbr_material, find_maps, assign
from .compositor import LensFX, setup_compositor


def setup(scene=None, quality="animation", hdri=DEFAULT_HDRI, hdri_strength=0.25, hdri_rotation=0.0,
          background=(0.004, 0.004, 0.004), target=(0, 0, 1), rig="contrast", rig_scale=1.0,
          intensity=1.0, lens: LensFX | None = None):
    """Render settings, HDRI world, three-point rig and lens compositor in one go. Returns a report dict."""
    import bpy
    scene = scene or bpy.context.scene
    report = setup_render(scene, quality)
    setup_hdri(scene, hdri, strength=hdri_strength, rotation_deg=hdri_rotation, background=background)
    rig_obs = three_point_rig(scene, target=target, rig=rig, scale=rig_scale, intensity=intensity)
    setup_compositor(scene, lens)
    report["lights"] = [o.name for k, o in rig_obs.items() if k not in ("target", "root")]
    report["hdri"] = hdri
    return report
