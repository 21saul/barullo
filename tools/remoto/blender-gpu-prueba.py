"""Comprueba qué GPU ve Cycles y hace un render corto de prueba con la escena por defecto.

Uso:  blender -b --factory-startup --python blender-gpu-prueba.py -- [salida.png] [muestras]
"""
import sys
import time

import bpy

args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
salida = args[0] if args else "//prueba-gpu.png"
muestras = int(args[1]) if len(args) > 1 else 128

prefs = bpy.context.preferences.addons["cycles"].preferences
elegido = None
for tipo in ("OPTIX", "CUDA", "HIP", "ONEAPI", "METAL"):
    try:
        prefs.compute_device_type = tipo
    except TypeError:
        continue
    prefs.refresh_devices()
    gpus = [d.name for d in prefs.devices if d.type == tipo]
    print(f"{tipo}: {gpus or 'ninguna'}")
    if gpus and not elegido:
        elegido = tipo

if elegido:
    prefs.compute_device_type = elegido
    prefs.refresh_devices()
    for d in prefs.devices:
        d.use = d.type == elegido

esc = bpy.context.scene
esc.render.engine = "CYCLES"
esc.cycles.device = "GPU" if elegido else "CPU"
esc.cycles.samples = muestras
esc.render.resolution_x, esc.render.resolution_y, esc.render.resolution_percentage = 1280, 720, 100
esc.render.filepath = salida

t = time.time()
bpy.ops.render.render(write_still=True)
print(f"RENDER {elegido or 'CPU'}: {time.time() - t:.1f} s, {muestras} muestras, 1280x720 -> {salida}")
