# La agenda: rediseño, héroe «La cabina» y viaje de cámara

Documento de referencia del rediseño de `/agenda` (27-10-2026): qué se cambió y por qué, de dónde sale el héroe, cómo
se renderiza y cómo llega a la web, y cómo se hace el viaje de cámara desde la home. Para el sistema de diseño que
lo sostiene, ver la skill `.claude/skills/barullo-diseno` (con las referencias en `reference/`).

- Páginas: `src/app/agenda/page.tsx`, `src/app/agenda/[mes]/page.tsx`
- Componentes: `src/components/events/EventRow.tsx` (fila y lista), `MonthRuler.tsx` (regla del mes),
  `src/components/ui/StillHero.tsx` (héroe de render fijo), `src/components/home/TravelLink.tsx` (viaje)
- Datos: `src/content/heroes.ts` (`AGENDA_CABINA`, bloque generado), `src/content/travel.ts` (`RIAD_TRAVEL`)
- Render y exportación: `bocetos/animaciones/agenda-cabina/` (`render_cabina.cmd`, `render_travel.cmd`, `to_web.py`)
- Tablero de diseño (Artifact): https://claude.ai/artifact/NtFcMUqYZb646uSSiT3aGe

## 1. Objetivo de la sección

Quien llega desde Instagram quiere saber **cuándo** hay noche, **quién** pincha y **comprar**. Todo lo demás es
secundario. De ahí los cambios:

| Qué | Antes | Ahora |
|---|---|---|
| Comprar desde la lista | Había que entrar en la ficha | Cada fila lleva su botón rojo «Entradas» (o «Apuntarme»), directo al proveedor, y «Al calendario» |
| Ver el ritmo del mes | Solo el nombre del mes y el número de noches | La **regla del mes** en la cabecera: un tick por día, jueves a sábado más largos, un punto rojo por noche que salta a su fila, hoy en rojo, pasados atenuados |
| Saber qué cae cerca | Nada | «Este finde» en las noches de jueves a domingo de la semana en curso; la de hoy, bloque rojo |
| Entender la página en un segundo | «13 noches por delante…» | El lead dice cuál es la próxima: «La próxima, el viernes 30: Barullo Sessions: Héctor Oaks» |
| El héroe | «Cartelera» (Remotion) | «La cabina»: la cabina del riad bajo el neón, render fijo con el neón parpadeando |

La fila sigue siendo un enlace a la ficha (enlace estirado en el título) y los botones van por encima como
hermanos; nunca un `<a>` dentro de otro. Los filtros no cambian: la lista entera viaja en el HTML y el cliente solo
esconde (`data-rama`, `data-free`, `data-month`).

## 2. El héroe «La cabina»

Es el objeto de la home que lleva a la agenda (la cabina del DJ) visto desde la pista, con la misma escena de Blender
del riad (`bocetos/animaciones/riad/riad2.py`) y una cámara nueva en perspectiva. La continuidad es literal: al pulsar
la cabina en la home, la cámara viaja hasta este plano y la agenda aterriza en él.

- `riad2.py` acepta `cam=persp lens= campos= camtgt= fit=h|v shiftx= shifty= dof=` (la ortográfica sigue siendo
  la de la home) y `backlight=` (el panel violeta tras el pavés; aquí 0,5 para que mande el neón).
- Encuadres: apaisado `lens=28 campos=4.4,0.5,1.2 camtgt=1.1,2.9,1.25 shifty=0.06` a 3200×1800; vertical
  `lens=26 fit=v campos=4.3,0.5,2.0 camtgt=1.05,3.35,0.95` a 1080×1920. Se eligieron con cinco pruebas a 32
  muestras (`scratchpad/cabina/test*.png`): neón entero, cabina entera con su frente de kilim, el aro de luz y, a la
  derecha, altavoz, zellige y cuadros; en vertical el neón arriba y la alfombra abajo para el título.
- Calidad: Cycles, 512 muestras, umbral 0,006, filtro 1,25, baldosas de 1024, Khronos PBR Neutral, misma luz que
  la home. Lanzado como proceso independiente (`render_cabina.cmd` por WMI), resumible.
- Vida: el neón cúfico es un *light group*; `comp.py` separa el render sin él y `to_web.py` recorta su luz
  (`cabina-v1-*-neon-off.webp`), que en la web se resta un instante cada 3 s (`animate-blink`), exactamente como en
  la home. `StillHero` coloca la imagen como `object-fit: cover` con su foco pero con un marco en unidades de
  contenedor, para que el recorte del parpadeo (en fracciones de la imagen) caiga sobre el render recortado.
- Entrega: `to_web.py <dir>` codifica AVIF/WebP/JPEG a 1920/2560/3200 (apaisado) y 720/1080 (vertical) con
  `hero_encode.js`, copia a `public/media/heroes/` de las dos copias del sitio y reescribe el bloque generado de
  `AGENDA_CABINA` con `ready: true`. Hasta entonces la agenda sigue con la cartelera.

## 3. El viaje de cámara (home → agenda)

`riad2.py` en modo `travel=1` anima la cámara en 60 fotogramas (24 fps, 2,5 s) desde una pose que equivale a la
vista ortográfica de la home hasta la cámara exacta del fijo. La pose de salida es un objetivo largo (300 mm) a
120 m sobre la misma dirección de la home, encuadrando el mismo ancho en su punto de mira: a 40 m la perspectiva
aún desplazaba el neón un 2 % respecto al render de la home (se veía un salto al arrancar); a 120 m coincide al
píxel (`far=`; `clip_end` sube con él). En cada fotograma la cámara mira a un punto que se desliza del punto de
mira de la home al del fijo mientras su dirección gira, su distancia baja en progresión geométrica (así el objetivo
se abre de forma pareja, no todo al final) y el ancho encuadrado se estrecha, todo con suavizado. Una interpolación
recta entre las dos poses miraba fuera de la habitación a mitad de camino (fotogramas negros). Desenfoque de
movimiento (obturador 0,5): el viaje se lee como cámara, no como una sucesión de fijos. El panel que ilumina el pavés
por detrás va a 3,5 en la home y a 0,5 en la cabina (aquí lo enciende el neón): comparando el primer fotograma con el
render de la home, la pared y su rebote morado eran el único salto visible al arrancar, así que en el viaje baja de
`backlight0` a `backlight` con suavizado durante la primera mitad (`blframes`) y se lee como las luces asentándose
al entrar. Apaisado a 1344×560 (la
proporción del héroe de la home, 2,4:1) y vertical a 768×960 (4:5, el ancho de la caja cuadrada de la home con un
10 % más arriba y abajo); luces de la bola apagadas, como en los fijos. Para probar un camino en pequeño:
`frames=12 samples=12 thr=0.1 minspp=4 denoise=0 mblur=0 w=448 h=187` (siete minutos). Comprobación que vale la pena
antes de dar por bueno un viaje: fundir el primer fotograma con el render de la home y el último con el fijo
(`PIL.Image.blend`): si hay fantasmas, la cámara no coincide; si cambia el tono, es una luz que no es la misma.

En la web, `TravelLink` envuelve el punto de la cabina. Se arma (clip con `preload=auto`, ruta prefetcheada e imagen
AVIF del héroe de destino con `preload()` de react-dom) al pasar el ratón, enfocar o tocar, y solo a los tres
segundos si la conexión no pide ahorrar datos (`saveData`, o una red 2G de verdad; no «3g», que Chrome asigna a
cualquier servidor lento y dejaba el móvil sin viajes: `docs/fluidez.md` §5). Al pulsar, el clip se pinta sobre el
render del riad (el primer
fotograma coincide con él) y durante el viaje la ventana (`clip-path: inset()`) se desliza desde el marco del riad
hasta la caja del héroe de destino tal como quedará con la página nueva arriba del todo, mientras el clip
(`transform`) va de cubrir el marco a quedar exactamente donde StillHero pondrá el fijo: misma cobertura, mismo foco
(`cover()` en el componente reproduce object-fit: cover), y como el clip apaisado es la banda central del fijo 16:9,
cae sobre ella. Así el último fotograma y el héroe son el mismo plano a cualquier tamaño de ventana, y sólo se
animan `transform`, `clip-path` y `opacity`: todo en el compositor, sin relayout por fotograma. La caja de destino
se mide con una sonda invisible que lleva las clases de `PageHero` (`HERO_BOX`), así que no hay CSS duplicado. Al
acabar navega (`router.push`) y, como la imagen ya está en caché y `StillHero` la decodifica en síncrono, el héroe
se pinta en el mismo cuadro: sin salto ni negro. Sin vídeo, con «reducir movimiento», con teclas modificadoras o si
no arranca en 0,6 s, quita la capa y es un enlace normal. La capa va en un portal que sólo se monta tras hidratar
(React no hidrata portales: montarlo con `typeof document` daba aviso de hidratación en la home), y el paso a la
postura de llegada se aplica con `flushSync` (no con requestAnimationFrame, que Chrome retrasa más de un segundo
con la ventana tapada). `RIAD_TRAVEL` (travel.ts) asocia destino, clips, tamaño del clip, fijo de destino, caja e
imagen; `RIAD_TRAVEL_READY` lo enciende cuando `to_web.py` deja los vídeos (`riad-travel-agenda-wide|movil.webm|mp4`).

Los clips se renderizan a 60 fotogramas por segundo reales (150 por clip), sin desenfoque de movimiento, a 1920×800 el
apaisado y 1080×1350 el vertical (la resolución de los fijos), 96 muestras con umbral 0,02 y denoise: unos 2,5 min por
fotograma con la GPU para Blender solo, unas seis horas por clip. Es la petición del usuario («da igual lo que tarde,
quiero calidad»): la primera versión (60 fotogramas a 24 fps, 1344 px, desenfoque de movimiento, interpolada a 60 con
`minterpolate`) se veía blanda al lado del fijo.

**Codificación (v2, 28-10).** `to_web.py` saca cada clip, y el mismo al revés (`-back`, la vuelta), en AV1 de 10 bits
(SVT-AV1 crf 26, 2,2 MB el apaisado) y en H.264 (crf 17, 3,7 MB), con nombres `-v2`. Dos hallazgos medidos con los
PNG máster: (1) el VP9 crf 20 de la primera tanda pesaba 6,2 MB, y con ese peso el clip no estaba entero al pulsar; AV1
crf 26 da la misma nitidez (PSNR contra el máster casi igual que H.264 crf 16) a un tercio; (2) sin la matriz de color
etiquetada (ffmpeg convierte RGB→YUV con BT.601 y el navegador lo leía como BT.709) el vídeo salía más verde y rojo que
los fijos: +4 niveles en el primer fotograma y +8 al aterrizar, un salto de color justo cuando el vídeo se cambia por
la imagen. Ahora se codifica con `scale=out_color_matrix=bt709` y las etiquetas `bt709` / `iec61966-2-1` / `tv`, y el
sesgo queda por debajo de un nivel (`tools/color_check.cjs` compara en el navegador el fotograma decodificado con el
PNG). En `travel.ts` cada formato dice su versión (`travel("agenda", AGENDA_CABINA, { wide: "v2", narrow: "v1" })`
mientras el vertical a calidad máxima se renderiza; "v1" son los clips de antes, VP9 + H.264).

**Medir la fluidez.** (1) Con la ventana de Chrome tapada por otra, Chrome limita temporizadores y fotogramas
(hasta un temporizador por minuto en pestañas ocultas) y cualquier muestreo sale a saltos. (2) Un navegador sin
cabeza no tiene GPU: compone 1600×762 por software y a 1920 px se ahoga (paradas aunque el vídeo esté en memoria);
sirve para posiciones, fundidos y geometría (`tools/record_travel.cjs` graba los fotogramas del compositor a tiempo
real y `tools/strip.py` saca una tira por instantes), no para contar fotogramas. (3) Mientras Cycles renderiza en esta
misma Radeon, ningún vídeo a 60 fps va fluido en este PC (23 fps de página, 32 fotogramas perdidos): medir con el
render parado. Con la GPU libre, en el Chrome del usuario: ida 148/150 fotogramas presentados, 3 perdidos (el
arranque), ninguna espera; vuelta 148/150, 4 perdidos. Las herramientas están en
`C:/Users/Veintiuno/barullo-render/riad/tools` (`travel_measure.cjs` cuenta con `requestVideoFrameCallback`).

**Que el viaje no se pare nunca a cargar.** Armar un punto ya no deja el clip en `preload=auto` (Chrome deja de
cargar cuando cree que tiene bastante y el viaje se paraba a mitad): lo baja entero con `fetch` y el vídeo lo lee de
memoria (`blob:`). El viaje sólo arranca con el clip entero (un solo tramo cargado de principio a fin); si al pulsar
aún no ha llegado, espera hasta 0,6 s y, si no, navega sin viaje. Cada punto se arma a su turno (`armDelay`, 3 s más
1,2 s por punto, en el orden del riad) para que no se repartan la conexión. La versión del clip se elige por
dispositivo con `navigator.mediaCapabilities`: AV1 sólo si lo decodifica fluido y por hardware; si no, H.264. Al
arrancar el viaje se paran los demás vídeos de la página (el bucle de la bola, que la capa tapa desde el primer
fotograma): con ellos en marcha se colaban esperas de 20-120 ms del decodificador.

**La vuelta y los fundidos** (petición del usuario del 27-10). El logo de la cabecera es `HomeTravelLink`
(`travel.tsx`): en una sección con viaje, si su héroe sigue a la vista (más de la mitad bajo la cabecera), pulsar el
logo reproduce el mismo clip al revés desde el plano del fijo (la banda del clip colocada con la misma cobertura y
foco que `StillHero`) hasta el marco del riad tal como quedará en la home arriba del todo (una sonda con
`RIAD_STAGE_WIDTH`, el CSS del marco, lo mide), y la home aterriza con el riad en su sitio; como la capa vive en la
cabecera, que no se desmonta al navegar, se retira cuando la home tiene el riad pintado (`img.decode()` y dos
cuadros; su imagen decodifica en segundo plano y quitarla nada más cambiar de ruta dejaba ver un fotograma negro). Y
para que el contenido no corte la animación: al salir por un viaje `main` lleva `depart` (lo de debajo del héroe, su
texto y sus velos se apagan en 0,45 s; en la vuelta el clip entra a ese mismo ritmo) y al llegar por uno lleva
`arrive` durante 1,6 s: el fijo aparece limpio, igual que el último fotograma, los velos que sostienen el título se
funden encima (0,8 s), el texto sube escalonado detrás y lo de debajo aparece subiendo 0,75 rem; en la home, la luz
de la bola y los puntos se encienden en 1,2 s (cada capa por separado: una opacidad en su contenedor aislaría la
mezcla `plus-lighter` y el vídeo de la bola, casi negro, taparía la escena). `markTravelArrival()` lo marca antes de
navegar y `<Arrival/>` (en el layout, dentro de `main`) lo recoge en el mismo commit de la página nueva con
`useLayoutEffect`, así no hay un cuadro con el contenido entero. Las reglas están en globals.css (`main.depart`,
`main.arrive`, `.hero-veil` en PageHero).

`to_web.py <dir> cabina|club|galeria|propon|taquilla [wide|narrow]` tiene un perfil por héroe (tags de comp.py, nombres
web, foco, carpetas de los viajes, el interruptor de travel.ts que enciende y el texto alternativo, que cambia con la
imagen); con `wide` o `narrow` sólo codifica y copia el viaje de ese formato. Cada destino se enciende por separado;
`RIAD_TRAVEL` sólo tiene entrada para los que están listos.

**Los rincones con viaje (27-10 noche; plan cerrado por el usuario el 28-10).** Cuatro viajes: agenda (la cabina con
el neón), el club (el salón visto desde arriba: la v1, desde un pufe con el neón al fondo, se parecía a la cabina),
la galería (la pared de fotos en escorzo, sin el arco) y contacto (la taquilla: el punto «Entradas» de la home pasa a
«Contacto» → /contacto, porque /entradas repetía la agenda). «Propón tu noche» sigue siendo un enlace sin viaje. Ningún
héroe se parece a otro (petición del usuario); las pruebas de punto de vista y por qué se eligió cada una están en
`bocetos/animaciones/contacto-taquilla/README.md`. Todo se renderiza con una sola cola resumible,
`bocetos/animaciones/render_cola.cmd`: los fijos primero (para tener los héroes cuanto antes y revisarlos antes de
gastar un día en cada viaje), las vistas previas de los caminos, y luego los viajes en tramos de 25 fotogramas (cada
tramo, un Blender nuevo); cada paso se publica solo con `publicar.cmd`. Las salidas van a
`C:/Users/Veintiuno/barullo-render/riad/<héroe>` (local y permanente: la carpeta temporal de una sesión de Claude
puede desaparecer).

**Resultado final (30-10-2026, 16:00).** Los cuatro viajes están publicados en las dos copias (`AGENDA`, `CLUB`,
`GALERIA` y `CONTACTO_TRAVEL_READY`), con sus vueltas, en escritorio (1920×800) y móvil (1080×1350), clips v2. Medido
con el render parado: cada clip empalma con la home (primer fotograma idéntico al de la agenda) y aterriza sobre su
fijo con una diferencia media de 0,7–1,8 niveles (`tools/seams.py`); las 16 grabaciones (`tools/verify_all.sh`:
4 secciones × ida/vuelta × 1600×762 y 390×844) aterrizan en su ruta sin ningún fotograma negro; y en un navegador
visible con GPU (`tools/fluency.cjs`, Edge con ventana) los 16 viajes presentan 148–149 de 150 fotogramas, pierden
2–4 en el arranque y la página se mantiene a 60 fps (peor cuadro 17–50 ms). Resultados en
`C:/Users/Veintiuno/barullo-render/riad/grabaciones/` (`verify_summary.txt`, `fluency_escritorio.txt`,
`fluency_movil.txt`, tiras `*_strip.jpg`). Coste: unas 55 h de GPU en esta Radeon integrada (2–3,5 min por
fotograma) repartidas en tres días, con dos caídas por memoria agotada (ver `long-renders` en la memoria) que el vigía
`vigia_cola.cmd` relanza solo.

### Trampa encontrada al aterrizar: el scroll-padding global

Al navegar con `<Link>` (menú o viaje), Next 16 deja el scroll quieto sólo si el primer elemento de la página
nueva empieza por debajo de `scroll-padding-top` del `html`; si no, lo lleva a la vista (`layout-router.js`,
`getScrollTargetState`). Con 7,5 rem (120 px) el héroe, que empieza a 93 px bajo cabecera y cinta, no lo cumplía y
la agenda aterrizaba con el héroe fuera de pantalla (también desde el menú). Ahora el relleno global es la
cabecera fija (`calc(4.5rem + env(safe-area-inset-top))`) y lo que necesite más aire lo pone con `scroll-mt`
(las filas ya llevan `scroll-mt-28` por la cabecera pegajosa del mes).

### Toda la pantalla, no sólo la ventana del vídeo (05-11-2026)

El usuario vio que al cambiar de página «el contenido de debajo salía bugueado» y «se cortaba la parte inferior».
Grabado fotograma a fotograma (`riad/tools/rec_travel.cjs` + `sheet_travel.py`, Chrome del sistema por Playwright
y CDP screencast, con el estado de la página en cada cuadro) la causa estaba en la geometría: el clip apaisado es la
banda 2,4:1 del fijo 16:9, pero la caja del héroe de destino mide `min(84dvh, 56rem)` de alto, así que en casi
cualquier pantalla que no sea 1600×762 (1600×900, 1280×720, 1920×1080…) la caja asoma por encima y por debajo de la
banda. Esas franjas eran negro durante el viaje y aparecían de golpe al cambiar de página; además el borde inferior
del vídeo era un corte duro sobre el negro y la página nueva tardaba en llegar tras el último fotograma.

Lo que hay ahora (`travel.tsx` reescrito; las dos copias):

- **Una sola capa** (`TravelLayer`, en el layout) con todos los clips armados; los enlaces (`TravelLink` en los
  puntos del riad, `HomeTravelLink` en el logo) sólo calculan la geometría y se la piden. Los clips bajados quedan
  en memoria mientras dure la página (volver a la home no los baja otra vez).
- **Se navega nada más arrancar el vídeo.** La página nueva se monta bajo la capa (`main.landing`: todo a opacidad 0,
  el texto del héroe sin su animación) y, cuando el vídeo acaba, en el mismo cuadro la capa se retira y entra
  `main.arrive`. La espera de la página nueva (en dev, 1-2 s) queda escondida dentro del viaje. `<Arrival/>` va
  detrás de `{children}` para medir el héroe después de que Next haya colocado el scroll; si la ruta que llega no es
  la del viaje (el menú en mitad del viaje), la capa se retira. Mientras viaja, rueda, teclas y dedo no mueven la
  página; al montarse la nueva, la capa alinea la página con la ventana (`scrollTo` instantáneo) si Next dejó el
  scroll donde no toca.
- **La ventana es la banda dentro de la caja**, no la caja: al aterrizar, el fondo del héroe (`.hero-backdrop`,
  con `clip-path` base `inset(0)`) se abre desde la banda hasta la caja entera en 0,5 s (`--strip-top` /
  `--strip-bottom` en `main`, animación `open-strips`), y en la vuelta se cierra en 0,45 s con `main.depart`.
- **La capa lleva los velos del héroe** (`HeroVeils`, exportado de PageHero) sobre su caja de destino, fundidos en el
  último segundo del viaje (y apagados en el primero de la vuelta), y los bordes fundidos del riad: el degradado de
  abajo pegado al borde inferior de la ventana durante todo el viaje y los laterales en el marco. Así el borde del
  vídeo nunca es un corte sobre el negro y el fijo con velos de la página es idéntico al último fotograma: ya no hay
  `veil-in` al aterrizar.
- Los vídeos de la página nueva (bucles de héroes) se paran al montarse y siguen al acabar; las imágenes del héroe
  nuevo se decodifican (`img.decode()`, sólo las visibles y no perezosas: una `loading="lazy"` escondida no vuelve)
  antes de retirar la capa.

Comprobado con las grabaciones (`riad/grabaciones/v3_*`): a 1600×900 la página se monta a 1,6 s del clic, el
vídeo acaba a 2,57 s y `arrive` entra a 2,59 s con las franjas de 44/45 px abriéndose; sin ningún cuadro negro ni
salto en el borde inferior.

## 4. Las dos copias

Todo se aplicó en `Z:` (repo) y en `C:/DEV` (la copia con i18n, que es la que sirve el dev server en el 3001). En
`C:/DEV` las filas, la regla y las páginas usan `getI18n()`; se añadieron nueve claves en `agenda` de los tres
diccionarios (`cabinaAlt`, `leadShort`, `nextIs`, `nextToday`, `thisWeekend`, `addToCalendar`, `priceTba`, `join`,
`daysOf`), `isThisWeekend` en `lib/agenda.ts` y `weekdayDay` en `lib/dates.ts`. `TravelLink` localiza la ruta con
`useI18n().href`.
