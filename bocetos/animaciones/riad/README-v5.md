# «El riad» v5 (2026-10-26): el héroe de la home, con vida

Diorama isométrico del club en Blender 5.2 (Cycles, HIP). Esta versión arregla lo que pedía la revisión del 26-10 y le
da movimiento sin vídeo de fondo: los dos neones parpadean y la bola de espejos gira con sus destellos por la sala.

## Qué cambió respecto a v4

- **Cabina de DJ**: consola de 2,6 × 0,95 × 1,0 m con frente de kilim (bandas dibujadas como vectores en
  `kilim_tex.py`, una loseta por metro: nítido a cualquier tamaño; antes llevaba la textura de nudos de la alfombra
  estirada ×2), cinta de latón, tapa negra brillante y una línea LED roja en el canto. Encima, dos reproductores a
  escala real (plato con anillo LED y pantalla central, pantalla grande con forma de onda, 8 pads de colores,
  play/cue, pitch) y una mesa de mezclas de 4 canales (faders, columnas de EQ, vúmetros, crossfader). Auriculares en
  el extremo cercano, aro de luz en el lejano.
- **Altavoces**: los dos a la misma distancia de la pared de pavés (x = 1,15 m) y la misma altura (1,3 m), flanqueando
  la cabina en y = 0,9 y 5,7. `dj_place2.py` buscó la pareja que no tapa nada desde la cámara: el derecho tiene que
  librar el extremo de la cabina y quedar bajo la bola, así que la bola sube 20 cm (z = 3,5) y las cajas de discos pasan
  a (1,85, −0,3). Las cajas se comprueban también dentro del encuadre móvil.
- **La medalla**: sin vitrina (el cristal iluminado desde arriba se leía como un panel luminoso, y la medalla se veía
  de canto). Ahora es un plano con el diseño real (`bocetos/disenos/logo/estilos/oro-girih-rubi/medalla.png`, recortado
  por su alfa) de 54 cm, orientado a cámara, sobre un pie de latón en el plinto, bajo su foco.
- **Alfombra**: `rug_tex_crisp.py` regenera el albedo con el sombreado de nudos mucho más suave (a 2 px por nudo el
  relieve se convertía en papilla), y el mapa de normales entra al 35 %.
- **Definición**: filtro de píxel 1,25 (el 1,5 por defecto ablandaba cada borde y textura). En la web la imagen va
  codificada a mano (`hero_encode.js`: AVIF 88, WebP 90, JPEG 90 a 1920/2560/3840 y 800/1200/1600), no por
  next/image, que en Next 16 recorta la calidad a 75.

## Cómo se separa la luz

La escena declara tres *light groups*: `neon` (el cartel kufi), `entradas` (el rótulo de la taquilla) y `disco` (el
gobo de puntos y el foco de la bola). El render fijo se hace **con las luces de la bola apagadas** y guarda, por un
nodo File Output, un EXR multicapa con la imagen (ya denoiseada por Cycles), los pases de los dos neones y las guías
del denoiser. Cycles no denoisea los pases de grupo, así que `comp.py` los pasa por el nodo Denoise con esas guías,
resta cada uno de la imagen y saca, por la misma cadena de compositor que el render (glare + transformada Khronos),
la imagen base y la imagen con cada neón apagado. `overlays.py` recorta la luz propia de cada neón (base − apagado)
donde suma más del 2 % y la deja en WebP; en la web va encima con `mix-blend-mode: difference`, que la resta a la
opacidad del parpadeo.

La bola se renderiza aparte en modo `anim=1`: sólo sus luces (todo lo demás apagado y los emisores a negro), 144
fotogramas de un giro de 30° (el gobo `gobo12.png` y las filas de teselas tienen simetría 12, así que el bucle cierra),
a la mitad de resolución, cada uno sumado en el compositor a la base lineal a esa resolución antes del glare.
`frames_to_video.py` resta la base a cada fotograma y codifica VP9 + H.264; el fotograma 0 es el póster. En la web el
vídeo se suma a la imagen (`plus-lighter`): sin vídeo o con «reducir movimiento» se ve la imagen con los puntos
quietos del póster.

## Comandos

```
render5.cmd                     # todo, resumible, pensado para lanzarse desatendido (ver abajo)
python dj_place2.py measures_a5_desktop.json     # colocación de altavoces/bola/cajas
python rug_check.py measures_desktop.json        # solapes y recortes (debe salir 0 OVER)
python to_web.py                # codifica y copia a las dos copias del sitio y reescribe brand.ts
python web_patch5.py            # los cambios del componente, los tipos y el CSS (una vez)
```

Lanzamiento desatendido (sobrevive a la sesión de Claude y conserva la GPU):

```
Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{CommandLine='cmd.exe /c "<dir>\render5.cmd"'}
```

Progreso en `render5_status.txt`; logs `render5_*.log`.

## Tiempos y pesos (26-10-2026, Radeon iGPU por HIP)

| Paso | Tiempo |
|---|---|
| Fijo escritorio 3840×1600, 640 muestras | 57 min |
| Fijo móvil 1600×1600 | 20 min |
| Bucle escritorio, 144 fotogramas a 1920×800, 32 muestras | 90 min |
| Bucle móvil, 144 a 800×800 | 32 min |

Pesos servidos: AVIF 1920 243 KB / 2560 358 KB / 3840 589 KB (WebP 197/295/507, JPEG 354/551/995); móvil AVIF
800/1200/1600 = 116/199/286 KB. Bucle escritorio VP9 1,2 MB, H.264 1,5 MB, póster 42 KB; móvil 645 KB / 731 KB / 22 KB.
Luz del neón kufi 164 KB (escritorio), ENTRADAS 17 KB.

`frames_to_video.py` pasa cada diferencia por una mediana 3×3 fuera de la caja de la bola: los fotogramas van a 32
muestras sin denoise y sus píxeles sueltos (reflejos del gobo en el barniz del suelo y los azulejos) bailarían sobre
la imagen; los puntos son mucho mayores y no cambian, y los destellos de la bola se conservan tal cual.

## Arreglo de la alfombra (26-10-2026, tarde)

El velo gris que quedaba sobre la mitad de la alfombra no era de la web ni del vídeo: era el *sheen* (lóbulo de
terciopelo) del material a 0,6, que a este ángulo rasante pinta una capa blanquecina y además lava el contraste de la
textura. Baja a 0,15 (`rugsheen=0.15`). Para no repetir los renders fijos, `riad2.py` acepta `cropborder=0` (un render
con *border* que conserva el marco entero, en negro fuera) y `comp.py` acepta `patch=<exr> mask=<png>`: cada pase es el
del fijo fuera de la máscara y el del parche dentro (máscara de la caja de la alfombra con 120 px de aire y 70 px de
difuminado, `rugmask_<tag>.png`). Misma semilla, así que fuera de la alfombra no cambia nada. `rugfix.py` encadena los
dos empalmes, los recortes de parpadeo, las codificaciones y `to_web.py`; los bucles de la bola no cambian.
