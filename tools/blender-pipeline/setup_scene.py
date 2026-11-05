"""Apply the pipeline to a .blend from the command line and save it.

  blender -b escena.blend -P tools/blender-pipeline/setup_scene.py -- --rig barullo --quality animation --target 0 0 1
  blender -b escena.blend -P tools/blender-pipeline/setup_scene.py -- --render      (also renders the animation)
"""
import sys, argparse
from pathlib import Path
import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
import barullo_pipeline as bp

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
ap = argparse.ArgumentParser()
ap.add_argument("--quality", default="animation", choices=list(bp.PRESETS))
ap.add_argument("--rig", default="contrast", choices=list(bp.RIGS))
ap.add_argument("--hdri", default=bp.DEFAULT_HDRI)
ap.add_argument("--hdri-strength", type=float, default=0.25)
ap.add_argument("--target", type=float, nargs=3, default=(0, 0, 1))
ap.add_argument("--rig-scale", type=float, default=1.0)
ap.add_argument("--intensity", type=float, default=1.0)
ap.add_argument("--render", action="store_true")
a = ap.parse_args(argv)

print(bp.setup(quality=a.quality, rig=a.rig, hdri=a.hdri, hdri_strength=a.hdri_strength, target=tuple(a.target),
               rig_scale=a.rig_scale, intensity=a.intensity))
if bpy.data.filepath:
    bpy.ops.wm.save_mainfile()
if a.render:
    bpy.ops.render.render(animation=True)
