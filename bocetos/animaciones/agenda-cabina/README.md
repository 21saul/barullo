# «La cabina»: héroe de /agenda y viaje de cámara desde la home (27-10-2026)

La misma escena del riad (`../riad/riad2.py`) con una cámara en perspectiva, desde la pista, mirando la cabina bajo
el neón cúfico. Dos fijos con sus pases de luz (el neón parpadea en la web como en la home) y dos clips de viaje de
cámara que empiezan en la vista de la home y acaban en este plano. Explicación completa en `docs/agenda.md`.

| Fichero | Qué hace |
|---|---|
| `render_cabina.cmd` | Fijos apaisado (3200×1800) y vertical (1080×1920), 512 muestras, + `comp.py` (base, neón apagado). Resumible |
| `render_travel_lite.cmd` | Segunda tanda, la que se usó: el fijo vertical definitivo en 4:5 (1080×1350, tag `cab_m`) con su `comp.py`, y los dos viajes de cámara (60 fotogramas por formato, `travel=1 far=120`, desenfoque de movimiento, 1344×560 y 768×960, 64 muestras): algo más de una hora por formato en esta GPU. Lanzar cuando acabe el primero |
| `render_cabina_n45.cmd` | La misma tanda con los viajes a más resolución y muestras (no se usó: demasiado lenta aquí) |
| `render_travel_hq.cmd` | Los viajes definitivos: 150 fotogramas (60 fps reales), sin desenfoque de movimiento, 1920×800 y 1080×1350, 96 muestras. Cinco horas por clip; `../render_hq_all.cmd` encadena cabina y salón |
| `to_web.py <dir> [cabina\|club]` | Codifica los fijos (AVIF/WebP/JPEG), recorta la luz del neón, codifica los viajes (VP9 + H.264), copia a las dos copias del sitio y reescribe `heroes.ts` / `travel.ts` |
| `renders/` | Los másteres: PNG de cada fijo con sus pases (`cab_*`), `blocks.json`, los dos viajes fotograma a fotograma (`travel_w/`, `travel_n/`, 60 PNG cada uno: con ellos se recodifica sin volver a renderizar tres horas) y los storyboards |

Los dos `.cmd` escriben en el scratchpad de la sesión en la que se crearon (`set R=`): cambia esa ruta y la de
`SRC` antes de relanzar. Lanzamiento desatendido, como el riad:

```
Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{CommandLine='cmd.exe /c "<ruta>\render_cabina.cmd"'}
```

Argumentos nuevos de `riad2.py`: `cam=persp lens= campos=x,y,z camtgt=x,y,z fit=h|v shiftx= shifty= dof=`,
`backlight=` (panel tras el pavés, 3,5 en la home, 0,5 aquí), `travel=1 frames= far= ortho= htgt= mblur= shutter= backlight0= blframes=` (el
viaje: `ortho` y `htgt` son el ancho y el punto de mira de la vista ortográfica de origen; `far`, la distancia de la
pose de salida, 120 m para que el primer fotograma coincida con la home al píxel; `backlight0`/`blframes`, el panel del
pavés baja del nivel de la home al de la cabina durante los primeros fotogramas, para que tampoco salte la luz). La trayectoria y por qué es así
están en `docs/agenda.md` §3; para probar un camino en pequeño, `frames=12 samples=12 thr=0.1 minspp=4 denoise=0
mblur=0 w=448 h=187` tarda siete minutos.

Encuadres elegidos (cinco pruebas a 32 muestras, `scratchpad/cabina/test*.png`):

- Apaisado: `lens=28 campos=4.4,0.5,1.2 camtgt=1.1,2.9,1.25 shifty=0.06`. Neón entero arriba a la derecha del
  centro, cabina entera con el kilim, aro de luz, altavoz, zellige y cuadros a la derecha; el título va abajo a la
  izquierda sobre el pavés oscurecido por el velo.
- Vertical, 4:5 (petición del usuario: en móvil el héroe no tan alto y sin ampliar la imagen, para que el viaje
  enlace con la caja cuadrada de la home): `lens=32 fit=v campos=4.8,0.35,1.55 camtgt=1.05,2.9,1.2 shifty=0.02` a 1080×1350 (tag `cab_m`).
  Neón entero arriba, reproductores en el centro, el frente de kilim abajo para el título. El 9:16 anterior
  (`lens=26 fit=v campos=4.3,0.5,2.0 camtgt=1.05,3.35,0.95`, `cabina_n.png`) queda como alternativa.

## Actualización (27-10/28-10)

- Los viajes a calidad máxima se renderizan con la cola `../render_cola.cmd` (sustituye a `render_hq_all.cmd`,
  `render_next_all.cmd`, `gpu_libre.cmd` y `publish_wide_hq.cmd`, borrados). Las salidas van a
  `C:/Users/Veintiuno/barullo-render/riad/cabina` (`travel_hw/`, `travel_hn/`), no al scratchpad de una sesión.
- `to_web.py` codifica los viajes en AV1 de 10 bits (crf 26) + H.264 (crf 17) con la matriz BT.709 etiquetada y
  nombres `-v2`; con un tercer argumento (`wide` o `narrow`) sólo codifica y copia el viaje de ese formato. Por qué, y
  las medidas, en `docs/agenda.md` §3. El apaisado de la agenda ya está publicado así (2,2 MB AV1, 3,7 MB H.264).
