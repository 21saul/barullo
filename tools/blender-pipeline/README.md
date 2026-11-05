# Pipeline de render (Blender 5.2 · Cycles)

Base común para las animaciones de Barullo: una llamada deja la escena con acabado cinematográfico y en cada
proyecto solo hay que preocuparse de la geometría y el movimiento.

```python
import sys; sys.path.insert(0, "Z:/home/ddev/www/barullo/tools/blender-pipeline")
import barullo_pipeline as bp
bp.setup(target=(0, 0, 1), rig="barullo", quality="animation")   # render + HDRI + luces + compositor
bp.assign(obj, bp.pbr_material("MAT-acero", "C:/tex/metal_plate_02"))
```

Desde consola: `blender -b escena.blend -P tools/blender-pipeline/setup_scene.py -- --rig barullo --target 0 0 1`.
En Blender vivo (MCP) se puede reimportar con `importlib.reload(bp)` tras editar los módulos.

| Módulo | Qué hace |
| --- | --- |
| `render.py` | Cycles en GPU: elige el mejor backend que exista (OptiX › CUDA › HIP › oneAPI › Metal). Muestreo adaptativo, denoiser (OptiX en NVIDIA y OpenImageDenoise en el resto), motion blur de 180°, rebotes acotados, clamp indirecto, datos persistentes entre fotogramas, semilla fija para que el ruido no parpadee y view transform Khronos PBR Neutral, porque AgX lleva los rojos a rosa. Presets: `preview`, `animation`, `final`. |
| `world.py` | El HDRI ilumina y se refleja, pero la cámara ve un fondo plano (negro por defecto). Tiene rotación, saturación y muestreo por importancia. La biblioteca compartida está en `barullo-render/hdri/`: `C:/Users/Veintiuno/barullo-render` en el PC principal, `D:/barullo-render` en el remoto (lo resuelve `paths.py`). Se puede dar el nombre (`studio_small_09`) o una ruta. |
| `lights.py` | Rig de 3 puntos con area lights (key, fill y rim). El rim es una tira con rejilla (`spread`). Las luces cuelgan de `RIG-lights` y apuntan a `RIG-target`: mover el target las reorienta y escalar el padre agranda el rig. La energía se escala con la distancia². Rigs: `contrast` (rojo, azul y blanco cálido), `barullo` (rojos sobre negro) y `studio` (neutro). |
| `materials.py` | Sets PBR al Principled BSDF: detecta los mapas por el nombre del archivo (color, metallic, roughness o smoothness invertido, normal OpenGL o DirectX con el verde invertido, AO multiplicado, height como bump o como desplazamiento real, opacity y emission). Pone Non-Color en los mapas de datos. Admite proyección UV o BOX (triplanar) y, si en una carpeta hay varios sets, elige uno con `prefix`. |
| `compositor.py` | Render Layers › Glare (Fog Glow, umbral 1.0: solo brilla lo que pasa del blanco) › Lens Distortion (barril −0.008 y dispersión 0.012) › salida. En Blender 5 ya no existen `scene.node_tree` ni el nodo Composite: el grupo `COMP-<escena>` va en `scene.compositing_node_group` y su salida Image es lo que se guarda. |

Todo se ajusta con dataclasses (`RenderSettings`, `ThreePoint`/`Light`, `LensFX`), así que un proyecto solo sobreescribe
lo que necesita:

```python
rig = bp.RIGS["barullo"]; rig.key.energy = 80; rig.rim.azimuth = 140
bp.three_point_rig(target=(0, 0, 1.2), rig=rig, scale=1.5)
bp.setup_compositor(lens=bp.LensFX(glow_strength=0.5, dispersion=0.02))
```

`prueba-barullo.png`: escena de prueba (cromo, set PBR y aro emisivo) con el rig `barullo` en preview, que tarda 9 s en
la Radeon integrada.
