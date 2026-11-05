# Fluidez y cargas de la web

Cómo se mide que la web va fluida y carga rápido, qué se arregló el 05-11-2026 y qué queda. Las herramientas están
en `tools/web/` (ver su README); los resultados en `C:/Users/Veintiuno/barullo-render/web/`.

## 1. Dónde se mide

El servidor de desarrollo (`C:/DEV/barullo`, puerto 3001) no sirve para juzgar la fluidez: compila cada ruta a
demanda (TTFB de 0,4-1,2 s), sirve JavaScript sin minificar (el hilo principal tarda 2-3 veces más en hidratar) y
no precarga rutas. Para medir de verdad hay una **copia de producción** en `C:/DEV/barullo-prod`:

- `robocopy C:\DEV\barullo C:\DEV\barullo-prod /E /XD node_modules .next .git remotion remotion-bg bocetos .claude`
  (y después, para actualizarla, sólo `src` y `public`).
- `node_modules` es un enlace (junction) a `C:\DEV\barullo\node_modules`; Turbopack sólo lo acepta si la raíz lo
  incluye: `turbopack.root: "C:/DEV"` en el `next.config.ts` de la copia (sólo ahí, no en el repo).
- `NODE_OPTIONS=--max-old-space-size=1536 npx next build` (41 s; 119 páginas estáticas en tres idiomas) y
  `npx next start -p 3002`, lanzado desacoplado por WMI (log en `web/prod3002.log`).
- La primera visita a cada imagen que pasa por `/_next/image` la codifica sharp en ese momento. Medido: AVIF
  0,6-1,4 s en frío (10-45 ms caliente) y, mientras codifica, el HTML de otras páginas espera (TTFB de 1,9 s en
  `/eventos-privados`). Tras cada `next start` o despliegue: `node tools/web/calentar_imagenes.cjs http://localhost:3002
  --sitemap / /agenda /club /galeria /contacto /entradas /eventos-privados /links`.
- Todo eso en un paso: `tools\web\produccion.cmd` (sincroniza, construye, reinicia el 3002 y calienta). Cuando la web
  se despliegue de verdad, el calentado debe ir en el paso de despliegue (o pre-codificar a mano los pósteres).

Dos cosas más sobre la medida: sin ventana (`headless`) Chrome compone por software y los cuadros son peores de lo que
son (pero LCP, CLS, tareas largas y bytes valen); y mientras Cycles renderiza en esta misma Radeon, nada va a 60 fps.

## 2. Números del 05-11-2026

`fluidez.cjs` a 1600×762. LCP = cuándo se pinta el elemento más grande; CLS = saltos de maquetación; TBT = suma de lo
que pasa de 50 ms en las tareas largas de los primeros 8 s; «quieta» = cuadros con la página en reposo (animaciones de
héroe) y «scroll» = cuadros durante un scroll de arriba abajo de 4 s desde el hilo principal.

Medida final (18:00, build con todo lo del día, imágenes calientes). Los números de la primera tanda del día están en
`C:/Users/Veintiuno/barullo-render/web/fluidez-prod/` y los finales en `…/fluidez-final/`.

### Producción (puerto 3002), Chrome con ventana y GPU, 1600×762

| ruta | LCP ms | CLS | TBT ms | JS kB | quieta fps / jank | scroll fps / p95 / jank |
|---|---:|---:|---:|---:|---|---|
| / | 988 | 0 | 211 | 264 | 56,5 / 2,7 % | 51,5 / 17 / 2,9 % (un cuadro de 200 ms al entrar el muro de fotos) |
| /agenda | 664 | 0 | 141 | 265 | 60 / 0 % | 58,5 / 17 / 1,7 % |
| /club (rediseño de hoy, otra sesión) | 852 | 0 | 464 | 259 | 60 / 0 % | **9,1 / 1017 / 9,3 %**: un cuadro de 1 s al empezar el scroll |
| /galeria (rediseño de hoy, otra sesión) | 2320 | 0 | 400 | 262 | 60 / 0 % | **45,5 / 34 / 25,3 %** |
| /contacto | 920 | 0 | 435 | 262 | 60 / 0 % | 60 / 17 / 0,4 % |
| /entradas | 744 | 0 | 139 | 259 | 60 / 0 % | 59,8 / 17 / 0,4 % |
| /eventos-privados | 316 | 0 | 125 | 261 | 60 / 0 % | 60 / 17 / 0 % |
| /eventos/barullo-07-11-2025 | 644 | 0 | 161 | 265 | 60 / 0 % | 60 / 17 / 0 % |

Y la home por ventanas (script aparte, GPU): 60 fps en los cuatro tramos (tras la carga, mientras llegan los clips,
después y en reposo), con el muro, la bola y los parpadeos encendidos.

### Producción, sin GPU, escritorio 1600×762 (todas las rutas)

| ruta | LCP ms | CLS | TBT ms | JS kB | img kB | vídeo kB | quieta fps / jank | scroll fps / p95 / jank |
|---|---:|---:|---:|---:|---:|---:|---|---|
| / | 2344 | 0 | 93 | 264 | 496 | 1887 | 59,5 / 0,8 % | 59,5 / 17 / 0,4 % |
| /agenda | 988 | 0 | 99 | 265 | 298 | 0 | 60 / 0 % | 59 / 17 / 1,3 % |
| /club | 1112 | 0 | 323 | 259 | 245 | 0 | 60 / 0 % | 60 / 17 / 0 % |
| /galeria | 668 | 0 | 134 | 262 | 173 | 0 | 60 / 0 % | 60 / 17 / 0 % |
| /contacto | 480 | 0 | 100 | 262 | 141 | 0 | 60 / 0 % | 56,5 / 17 / 0,9 % |
| /entradas | 448 | 0 | 165 | 259 | 0 | 2271 | 60 / 0 % | 60 / 17 / 0 % |
| /eventos-privados | 348 | 0 | 188 | 261 | 0 | 2265 | 60 / 0 % | 60 / 17 / 0 % |
| /links | 336 | 0 | 107 | 269 | 0 | 1724 | 60 / 0 % | 60 / 17 / 0 % |
| /eventos/barullo-07-11-2025 | 756 | 0 | 210 | 265 | 0 | 0 | 60 / 0 % | 59,5 / 17 / 0,4 % |
| /galeria/barullo-10-10-2025 | 556 | 0 | 152 | 268 | 0 | 0 | 60 / 0 % | 60 / 17 / 0 % |
| /legal/privacidad | 224 | 0 | 80 | 259 | 0 | 0 | 60 / 0 % | 60 / 17 / 0 % |

### Producción, sin GPU, móvil 390×844 (todas las rutas)

| ruta | LCP ms | CLS | TBT ms | JS kB | quieta fps / jank | scroll fps / p95 / jank |
|---|---:|---:|---:|---:|---|---|
| / | 1480 | 0 | 65 | 270 | 60 / 0 % | 55,8 / 17 / 3,1 % |
| /agenda | 1056 | 0 | 78 | 211 | 60 / 0 % | 59,8 / 17 / 0,4 % |
| /club | 516 | 0 | 174 | 251 | 60 / 0 % | 60 / 17 / 0 % |
| /galeria | 916 | 0 | 107 | 256 | 60 / 0 % | 58,8 / 17 / 0,4 % |
| /contacto | 576 | 0 | 200 | 208 | 60 / 0 % | 60 / 17 / 0 % |
| /entradas | 740 | 0 | 114 | 203 | 60 / 0 % | 60 / 17 / 0 % |
| /eventos-privados | 404 | 0 | 217 | 205 | 60 / 0 % | 60 / 17 / 0 % |
| /links | 244 | 0 | 63 | 266 | 60 / 0 % | 59 / 17 / 0,8 % |
| /eventos/barullo-07-11-2025 | 652 | 0 | 114 | 211 | 60 / 0 % | 59,8 / 17 / 0,4 % |
| /galeria/barullo-10-10-2025 | 356 | 0 | 72 | 261 | 59,5 / 0,8 % | 60 / 17 / 0 % |
| /legal/privacidad | 204 | 0 | 51 | 203 | 60 / 0 % | 60 / 17 / 0 % |

Lectura: CLS 0 en todas las páginas y tamaños (las fuentes propias con `display: swap` no mueven nada), 200-270 kB
de JavaScript por página (React 19 + Next; GSAP sólo entra en las rutas que lo usan), TBT de 50-220 ms en móvil y
80-460 ms en escritorio (hidratación), y 60 fps en reposo en todas las páginas. En scroll, 56-60 fps en todas menos
las dos que otra sesión está rediseñando hoy (`/club`, con un cuadro de 1 s al arrancar el scroll, y `/galeria`, a
45 fps): avisado a esa sesión con los números y el comando para reproducirlos. Con las imágenes calientes los LCP
quedan entre 0,2 y 1,5 s (la home, 1-2,3 s según la tanda: es el riad a 1920 px); en frío, el optimizador suma
0,6-1,4 s por imagen (apartado 1).

Evolución de la home con GPU a lo largo del día: en reposo tras la carga, de 52 fps con 6,9 % de tirones (27 fps
durante dos segundos mientras llegaban y decodificaban los cuatro clips) a 60 fps en todos los tramos; en scroll
queda un cuadro de 200 ms cuando el muro de fotos entra en pantalla (140 fotos que se componen a la vez).

### Desarrollo (puerto 3001), sin GPU

| ruta | LCP ms | TBT ms | quieta fps | scroll fps / jank |
|---|---:|---:|---|---|
| / | 2396 | 723 | 56,5 | 58,5 / 0,9 % |
| /agenda | 1788 | 330 | 60 | 59,2 / 0,8 % |
| /club | 748 | 185 | 60 | 59,8 / 0,4 % |
| /galeria | 948 | 210 | 60 | 60 / 0 % |
| /contacto | 752 | 145 | 60 | 58,8 / 0,4 % |
| /entradas | 1840 | 303 | 60 | 60 / 0 % |
| /eventos-privados | 1284 | 216 | 60 | 60 / 0 % |
| /links | 1592 | 134 | 59,5 | 59,3 / 0,8 % |

El JavaScript de desarrollo pesa 895 kB en la home (contra 265 en producción) y el TBT es el doble o el triple: lo
que se nota «lento» en el 3001 es en buena parte el modo desarrollo.

## 3. Qué se cambió el 05-11-2026

- **Viajes de cámara**: reescritos (ver `docs/agenda.md`, §3 «Toda la pantalla»): la página nueva se monta en mitad
  del viaje, sin franjas negras ni cuadro negro, velos y bordes dentro de la capa, scroll bloqueado mientras viaja.
- **Clips de viaje**: se bajan en fila (uno detrás de otro) y con `fetch(..., { priority: "low" })`, en vez de cuatro a
  la vez compitiendo con las imágenes; un clic salta la fila y baja el suyo en el acto. Los blobs se conservan al
  cambiar de página (volver a la home no los baja otra vez). El armado empieza a los 3,5 s (antes 2,5) y cada punto
  0,8 s después del anterior.
- **Clips «calientes»**: medido con GPU, decodificar los primeros fotogramas de los cuatro clips según llegaban
  (`<video preload="auto">`) dejaba la home a 27 fps durante dos segundos (p95 117 ms). Ahora un clip armado sólo lee
  su cabecera (`preload="metadata"`) y pasa a `auto` al pasar el ratón, enfocar o tocar su punto, y al pulsar; si al
  pulsar aún no había calentado, la capa espera (hasta 1 s) a que el vídeo esté entero, con un `load()` de empujón.
- **Puntos del riad en móvil**: fuera las etiquetas siempre visibles (tapaban detalles del render; el nombre queda
  para lectores de pantalla); el punto late (`--animate-beat`, 2,2 s). En escritorio la etiqueta sigue saliendo al
  pasar el ratón. Y el riad tiene cuatro puntos, uno por sección del menú («Propón tu noche» fuera).
- **Imágenes**: el fondo difuminado de la ficha de evento pedía 1920 px y era el LCP de la página (ahora 640 px y
  calidad 40: con `blur-3xl` no se nota); el póster del wordmark en `/links` pedía 1400 px para una columna de 28 rem
  (`sizes` propio en `BrandHero`); las medallas (LCP de las páginas de texto) ya no son perezosas; los flyers de la
  tira del mes ya no se precargan por delante del riad (`loading="eager"` en vez de `priority`).
- **Precarga de los héroes de destino** con un `<img>` en memoria en vez de `<link rel="preload">` (que avisaba de
  precargas sin usar).
- **Scroll al navegar**: `data-scroll-behavior="smooth"` en el `html` (Next 16 sólo desactiva el scroll suave durante
  el cambio de ruta si se lo dices), y `scroll-padding-top` igual a la cabecera real (73 px).
- **Pequeños**: `/links` con h1 y canonical; 404 con título propio y `noindex`.

## 4. Qué queda (por orden)

1. **La home mientras llegan los clips** (ya 50 fps, p95 50 ms, durante unos dos segundos a partir de los 3,5 s; antes
   27 fps): lo que queda es la llegada de cada blob y el `prefetch` de la ruta. Si molesta, armar sólo al pasar el
   ratón en escritorio (aceptando que un clic inmediato tras el hover espere hasta 1 s) o con `requestIdleCallback`.
2. **Calentar el optimizador tras cada despliegue** (`calentar_imagenes.cjs`): sin ello el primer visitante de cada
   imagen paga 0,6-1,4 s. Alternativa: codificar a mano los pósteres de los héroes de vídeo (como el riad) y dejar
   el optimizador para flyers y fotos.
3. **TBT de 250-450 ms** en la hidratación: es React 19 + Next en esta CPU; bajaría con menos componentes de cliente
   en el primer pantallazo (la agenda con sus filtros, la tira del mes). No es prioritario mientras el scroll vaya a 60.
4. `/entradas`: sigue viva y enlazada (cabecera, pie, héroe de la agenda) aunque el usuario dijo que la borraría.
5. Datos de contacto de relleno en `src/content/site.ts` (`Rúa do Areal, 00`, `+34 986 00 00 00`): van también al
   JSON-LD que lee Google.
6. El bloque «La agenda, antes que nadie» va dos veces en el DOM de cada página (versión móvil y de escritorio, una
   oculta con `display: none`): no lo ve ni Google ni un lector de pantalla, pero son dos formularios por página.

## 5. Verlo en un móvil de verdad (túnel)

Para abrir el dev server desde el móvil sin tocar el router: `cloudflared tunnel --url http://localhost:3001`
(instalado con winget en `C:\Program Files (x86)\cloudflared`; la URL `*.trycloudflare.com` cambia en cada arranque y
ya está autorizada en `next.config.ts` con `allowedDevOrigins`). Contra el servidor de producción (`produccion.cmd`,
puerto 3002) la experiencia es la real; contra el de desarrollo cada página tarda sus segundos la primera vez.

Lo aprendido el 05-11-2026, cuando «en el móvil no van ni los viajes ni las animaciones»:

- **`navigator.connection.effectiveType` no mide la red: mide la latencia HTTP.** Chrome pone «3g» a partir de 270 ms de
  ida y vuelta, y un dev server (TTFB de 0,4-1,2 s), un túnel o una VPN caen ahí con ancho de banda de sobra.
  `travel.tsx` trataba «3g» como ahorro de datos y no armaba ningún clip: al tocar, un fundido de un segundo y enlace
  normal (reproducido con `movil.cjs … club 2g`: cero clips en la capa, navegación a los 3,4 s). Ahora solo cuentan
  `saveData` y las redes 2G; con «3g» simulado los cuatro clips se arman en ~3 s por el túnel y el viaje aterriza
  a los 2,7 s sin errores.
- **Comprobarlo en el propio móvil** con `tools/web/diag-movil.html` (ver README). Con «reducir movimiento» en el
  sistema, ahorro de datos, o bajo consumo en iOS (bloquea la reproducción automática), la web no reproduce vídeos
  ni viajes a propósito.
- **Los clips se bajan en fila al cargar la home** (2,5 s + 0,5 s por punto): si se toca antes de que llegue el de ese
  punto no hay viaje (ese toque sí lo deja bajado para la siguiente vez). Por un túnel y con datos móviles conviene
  esperar unos segundos antes de tocar.
- **Safari en iOS ignora `preload="auto"`**: un vídeo no pasa de los metadatos (`readyState` 1) hasta que se reproduce,
  así que la condición «clip entero» (`readyState >= 3` y un solo tramo) no se cumpliría nunca en un iPhone. Desde el
  05-11 `whole()` en travel.tsx acepta un `blob:` con metadatos (está entero por construcción) y mantiene la condición
  estricta solo si el vídeo lee la URL normal. Sin iPhone a mano no está confirmado: `diag-movil.html` lo dice
  («clip en memoria, sin tocar»). El WebKit de Playwright en Windows no vale para esto: no decodifica H.264.
