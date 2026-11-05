# Logo flotante («chrome type»)

El wordmark kufi de Barullo como lettering cromado, envuelto en una corona de espinas con hojas de rosa y seis
«rosas-medalla» (la medalla de estrella abierta en capas como pétalos, con rubí engastado), flotando sobre negro. Referencia: pin de ARTIFXT «Flourescent
Adolescent» (Pinterest 848084173626196842): flotación lenta, cromo biselado, resplandor, ornamento orgánico.

Estado (2026-10-27, v4): segundo boceto tras la revisión del usuario (menos brillo, rosas como la medalla, hojas
bien hechas, plata por defecto porque el rojo en las letras leía a Navidad). Luz neutra de estudio con un acento rojo. Artifact con visor 3D en tiempo real
(three.js, geometría exportada de Blender), dos bocetos EEVEE y notas: https://claude.ai/artifact/XhKEZ98da8TMDARAH4NXk2

## Ficheros

- `logo_flotante.py`: construye toda la escena en Blender 5.2 (batch, `--factory-startup`). Lee
  `public/media/brand/wordmark-kufi.svg` y `public/media/brand/emblema.svg` directamente del repo y usa
  `tools/blender-pipeline` para HDRI, rig de luces y compositor (glare).
- Salidas en `C:/Users/Veintiuno/barullo-render/logo-flotante/` (GLB, stills, .blend).
- Página del boceto: `bocetos/web/logo-flotante/index.html` (+ `media/logo.js`, el GLB en base64 porque los
  artifacts no sirven `.glb` ni dejan hacer fetch de `data:`).

## Uso

```bash
B="/c/Program Files/Blender Foundation/Blender 5.2/blender.exe"
OUT=C:/Users/Veintiuno/barullo-render/logo-flotante
"$B" -b --factory-startup --python logo_flotante.py -- export=$OUT/logo.glb            # geometría + bucle para la web
"$B" -b --factory-startup --python logo_flotante.py -- still=$OUT/f40.png frame=40 res=50 samples=24   # EEVEE rápido
"$B" -b --factory-startup --python logo_flotante.py -- still=$OUT/f40c.png frame=40 engine=cycles quality=preview
"$B" -b --factory-startup --python logo_flotante.py -- anim=$OUT/wide engine=cycles fmt=wide          # final
```

Argumentos: `finish=rubi|plata`, `fmt=wide|square` (2240×960 / 1080×1080), `loop=8 fps=30`, `res=`, `samples=`
(EEVEE), `hdri_rot=`, `blend=ruta.blend` para guardar la escena.

## Cómo está hecho

- **Letras**: contornos del SVG → curva 2D con relleno, extrusión 7 cm y bisel redondo 1,4 cm (`offset=-bevel`
  para que la silueta no engorde), convertida a malla con suavizado por ángulo.
- **Corona**: cuatro cuernos (dos arriba, dos abajo, espejados) y dos tallos que se cruzan por detrás. Cada uno es
  una Catmull-Rom densa como spline POLY con `radius` por punto (el tubo afina hacia la punta sin objeto taper).
  Las espinas son un cono curvado instanciado (una sola malla) cada ~5 cm alternando lado e inclinado hacia cámara;
  las hojas, una almendra 2D con bisel orientada con una matriz (eje largo a lo largo del tallo, normal a cámara).
- **Hojas de rosa** (`leaf_mesh`): rejilla 48×14 con anchura ovalada, dientes de sierra hacia la punta, pliegue en V
  por el nervio, punta curvada, nervio central y siete nervios pinnados grabados como surcos (0,4–0,6 mm) que el
  cromo dibuja; `bmesh.ops.solidify` 1,4 mm y un peciolo. Orientación con `facing()` (eje largo en el plano, normal
  a cámara) más un giro propio para que no queden planas. Compuestas de tres foliolos en los cuernos, sueltas en los
  tallos y a pares detrás de cada rosa.
- **Rosas-medalla** (`rose`): base de estrella en plata, tres capas de estrella (84, 66 y 48 mm) giradas 22,5° entre
  sí y ahuecadas hacia cámara (`cup`: z += k·(r/R)²), cada una sobre un filo de plata un 6 % mayor; rubí facetado
  (icoesfera achatada, transmisión, IOR 1,77) con lámina de plata debajo, bisel toroidal y ocho bolitas, como en
  `bocetos/scripts/medal.py`. Falta el grabado de la medalla para el render final.
- **Flotación**: bucle perfecto de 8 s: guiñada ±13° (1 ciclo), cabeceo ±6° (2 ciclos), balanceo ±2°, vaivén 1,5 cm.
  Clave por fotograma en el empty raíz para que el exportador glTF lo hornee tal cual.
- **Luz**: HDRI `studio_small_09` (0,7) con fondo negro para cámara, rig `barullo` de la pipeline y tres áreas
  propias: dos tiras cálidas detrás (el filo que florece en los biseles) y una key suave.

## Trampas

- `to_track_quat` no admite ejes negativos como "up": para orientar las hojas se construye la matriz a mano.
- EEVEE lava el esmalte (sale rosa) y aplana el cromo rojo: sirve para composición, no para juzgar material.
- El rig `barullo` (luces rojas) tiñe el cromo plateado de rosa; para esta pieza, rig `studio` y un solo acento rojo.
- Los artifacts no sirven `.glb` y su CSP bloquea el fetch de URIs `data:` (un glTF JSON con búfer embebido tampoco
  carga). Lo que funciona: el GLB en base64 dentro de un script propio (`media/logo.js`, `window.LOGO_GLB`) y
  `GLTFLoader.parse(arrayBuffer)`, sin ninguna petición.
- Con OrbitControls hay que desactivar el zoom por rueda o secuestra el scroll de la página.
