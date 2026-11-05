# Lata Barullo (cromo grabado)

Una lata de 330 ml en cromo oscuro con toda la etiqueta grabada en el metal, gotas de condensación y giro lento e
inclinado sobre negro. Referencia: «prototipo nkbs gaseosa» de noakabes en Pinterest (848084173626196850). Encargo:
lo mismo pero con el logo de Barullo y que se lea.

Estado (2026-10-27): boceto aprobado con cambios (luz roja a la izquierda y detrás, sin diablillo ni chapa junto al
logo, girih de estrellas y cruces, frisos de sebka, rótulos verticales en la costura y el lado) y **render cuadrado en
marcha**: `C:/Users/Veintiuno/barullo-render/lata/render-square.cmd` (proceso independiente vía WMI, reanudable),
324 fotogramas (13,5 s a 24 fps) a 1080×1080, Cycles 128 muestras, umbral 0,02, ~2 min/fotograma en la Radeon (HIP)
con otro Blender (riad2) compitiendo; salida en `.../lata/square/f_0001.png…f_0324.png`, log `.../lata/render-square.log`.
Segunda revisión del usuario antes de relanzar: la luz roja en diagonal (tira ancha arriba a la izquierda, `roll=38`)
para que barra las letras a lo ancho, y el giro un punto más lento (12 → 13,5 s). Los 6 fotogramas de la primera
tanda están en `square-v1-luz-horizontal/`.
Página: https://claude.ai/artifact/CnDerQ7Z5j4yCbckon4w1G.

**Pausado el 27-10 a las 16:19 con 210/324 fotogramas** a petición del usuario (vía la sesión barullo-da), para
dejar la GPU a los viajes de cámara de agenda, club, galería y «propón tu noche» (hasta ~31-10). Un vigilante
desatendido, `C:/Users/Veintiuno/barullo-render/lata/wait-gpu-libre.cmd`, comprueba cada 2 min si existe
`C:/Users/Veintiuno/barullo-render/gpu-libre.txt` (lo crea la cadena de la otra sesión al acabar) y relanza
`render-square.cmd`, que salta los fotogramas ya hechos. Para reanudar a mano: matar antes el vigilante.
 Pendiente: codificar (webm/mp4 ≤ 2 MB + póster, nombres
versionados), copiar a las dos copias de la web, `docs/lata.md`, y el apaisado si se quiere para la home.

## Ficheros

- `label.py`: genera la etiqueta por código (Pillow + NumPy) en `C:/Users/Veintiuno/barullo-render/lata/tex/`:
  `color-cromo`, `color-rojo`, `mr-*` (G rugosidad, B metal, empaquetado glTF), `normal`, `height`, `rough`, a 4096×1772,
  y copias de 2048 px en `bocetos/web/lata/media/`. Dibuja a 2× y reduce. Fuentes: Anton y Space Grotesk (variable:
  `set_variation_by_name`), Segoe UI Symbol para ♻.
- `raster-diablillo.mjs`: rasteriza `public/media/brand/diablillo/diablillo.svg` con Playwright (Chromium de
  `ms-playwright/chromium-1234/chrome-win64`); ejecutar desde la raíz del repo para que Node resuelva el módulo.
- `lata.py`: la lata en Blender 5.2 (perfil torneado con costura UV, tapa con anilla y remache), material de etiqueta con
  los mapas, sala negra con tiras, giro de una vuelta por bucle, export GLB sin texturas y render EEVEE/Cycles.
- Página del boceto: `bocetos/web/lata/index.html` (+ `media/lata.js`: el GLB en base64; los mapas se cargan como
  imágenes propias de la página).

## Uso

```bash
python3 label.py                                                # texturas (≈70 s)
B="/c/Program Files/Blender Foundation/Blender 5.2/blender.exe"; OUT=C:/Users/Veintiuno/barullo-render/lata
"$B" -b --factory-startup --python lata.py -- export=$OUT/lata.glb still=$OUT/f1.png frame=1 res=60 samples=32
"$B" -b --factory-startup --python lata.py -- finish=rojo still=$OUT/f300.png frame=300 engine=cycles quality=preview
"$B" -b --factory-startup --python lata.py -- anim=$OUT/square engine=cycles fmt=square                 # final
```

Argumentos de `lata.py`: `finish=cromo|rojo`, `fmt=square|wide`, `loop=12 fps=30`, `tilt=24`, `relief=1.0` (fuerza del
mapa de normales), `hdri_rot`, `glow`, `res`, `samples` (EEVEE), `blend=ruta`.

## Etiqueta (208 × 90 mm, u alrededor, v hacia abajo)

- Frente en u = 0,25: wordmark kufi de 84 mm (de `wordmark.json`, agujeros detectados por contención).
- Lado u = 0,5: la frase «Fiesta de música urbana y cultura club» en vertical (el diablillo se quitó a petición).
- Dorso u = 0,75: panel rehundido de 62 × 68 mm con «330 ml», avisos, tabla «Información nocturna» (ramas, azúcares,
  reguetón, aforo), pie con horario y web, emblema, ♻, código de barras y «Edición limitada · Noche 01» en vertical.
- Costura u = 0: «BARULLO CLUB · VIGO» en vertical, dibujado dos veces para que cierre (la chapa del emblema se quitó).
- Fondo: girih de estrella y cruz (estrellas de 8 puntas de 6,9 mm en malla de 15 mm, doble contorno como
  zellige, estrella pequeña en cada cruz); frisos de sebka (zigzag con estrellas) de 6 mm arriba y abajo.
- Niveles de relieve: panel −0,12, contornos del girih +0,12, texto, frisos y estrellas +0,20, logo +0,34 sobre 0,5;
  desenfoque de 1,2 px. Capas separadas: la limpieza alrededor del logo sólo borra el girih, nunca el texto.
- Gotas: 620 casquetes esféricos en el mapa de normales y brillo 0,02 en la rugosidad.

## Trampas

- Blender 5.2: `action.fcurves` ya no existe (acciones con slots); para interpolación lineal, fijar
  `preferences.edit.keyframe_new_interpolation_type` antes de insertar claves.
- UV en Blender: v = 0 es la parte baja de la imagen. El exportador glTF invierte v; en three.js las texturas cargadas a
  mano llevan `flipY = false` para coincidir con la geometría glTF.
- Si dos slots de material llevan el mismo material, el exportador glTF los funde en una sola primitiva: el slot de
  la etiqueta necesita un material propio (aunque sea liso) antes de exportar.
- El rig rojo de la casa y el HDRI a más de 0,1 lavan el cromo negro: sala negra con tiras finas y HDRI a 0,05.
  La luz roja va en diagonal desde arriba a la izquierda (`red_diag`, rectángulo 0,12 × 1,1 m con `roll=38`): su
  reflejo cruza las letras y las ilumina a lo ancho al girar. Horizontal desde la izquierda sólo hacía un filo.
- `area(..., roll=)`: el giro sobre el propio eje se aplica con `quat @ Quaternion((0,0,1), roll)` tras el `to_track_quat`.
- Reanudar: `use_overwrite=False` y `use_placeholder=False`; el `.cmd` borra ficheros de 0 bytes y relanza hasta que
  exista el último fotograma.
- La limpieza del patrón alrededor del logo debe ir en capas separadas del texto, o borra la mascota y el centro del emblema.
- Playwright: el Chromium instalado está en `chrome-win64/`, no en `chrome-win/`.
