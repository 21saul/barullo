# Herramientas de medida de la web

Scripts para medir la web como la ve un navegador de verdad (Chrome del sistema por Playwright), no a ojo. Todos
se lanzan con Node desde la copia que sirve el dev server (`C:/DEV/barullo`, puerto 3001) o contra una build de
producción (`next build` + `next start -p 3002`, que es donde la fluidez y las cargas son las reales: el servidor de
desarrollo compila a demanda y sirve JavaScript sin minificar).

En Git Bash, anteponer `MSYS_NO_PATHCONV=1` para que las rutas que empiezan por `/` no se conviertan.

| Script | Qué mide | Salida |
| --- | --- | --- |
| `fluidez.cjs <base> <salida> [--headed] [--mobile] rutas…` | Por página: LCP (y qué elemento es), CLS, tareas largas y TBT aproximado, bytes por tipo (JS, CSS, imagen, vídeo, fuente), cuadros por segundo con la página quieta (animaciones) y durante un scroll de arriba abajo (p95, máximo, % de cuadros de más de 20 ms, tareas largas). | `fluidez-<escritorio|movil>-<gpu|sin-gpu>.json` y `.md` (tabla). |
| `rec_travel.cjs <nombre> <W> <H> ida:/ruta\|vuelta:/ruta\|link:/ruta [s] [canal]` | Graba un viaje de cámara fotograma a fotograma (CDP screencast) con el estado de la página en cada cuadro: ruta, clases de `main`, scroll, rectángulos del héroe y del contenido, ventana de la capa y tiempo del vídeo. | `out/<nombre>/f_*.jpg`, `times.json`, `states.json`, `states.txt`, `console.txt`. |
| `sheet_travel.py <dir> full <out.jpg> t1 t2…` / `… band <out.jpg> y0 y1 t0 t1 paso` | Hojas de contacto de una grabación: cuadros enteros en esos instantes, o una banda horizontal de cada cuadro apilada (para ver costuras y saltos en el borde de abajo). | JPEG. |
| `produccion.cmd` | Un solo paso para medir en producción: sincroniza `src` y `public` desde `C:/DEV/barullo` a la copia `C:/DEV/barullo-prod`, construye (`next build`), reinicia el servidor del puerto 3002 (proceso aparte) y calienta todas las imágenes del sitemap. | Servidor en `http://localhost:3002`, log en `C:/Users/Veintiuno/barullo-render/web/prod3002.log`. |
| `calentar_imagenes.cjs <base> [--sitemap] rutas…` | Pide en AVIF y WebP todas las variantes de imagen que usan las páginas (y las del sitemap), para que ningún visitante pague la codificación en frío de `/_next/image` (0,6-1,4 s por imagen). Lanzarlo tras cada despliegue o `next start`. | Resumen y las variantes más lentas. |
| `review.cjs <salida> rutas…` | Repaso de todas las páginas a 1600×762 y 390×844: captura de pantalla y de página entera, errores de consola, peticiones fallidas, desbordamiento horizontal, caja del héroe, h1 y encabezados, imágenes sin alt, anclas rotas y estado HTTP de todos los enlaces internos. | `*_view.jpg`, `*_full.jpg`, `report.json`. |
| `movil.cjs <base> <agenda\|club\|galeria\|contacto> [effectiveType] [webkit]` | Un móvil emulado (toque; Pixel 7 en el Chrome del sistema o iPhone 14 en WebKit) contra cualquier URL, también la de un túnel: carga, hidratación, vídeos y animaciones de la home, cuánto tardan en armarse los clips y qué pasa al tocar un punto del riad (ruta, clases de `main`, capa del viaje). El tercer argumento simula `navigator.connection.effectiveType`. | Resumen por consola y una captura. |
| `diag-movil.html` | Página para abrir en el móvil de verdad (copiada a `public/` de la copia que sirve, `https://<túnel>/diag-movil.html`): navegador, formato, «reducir movimiento», `connection`, códecs, si deja reproducir vídeo en silencio y a cuánto baja un clip de viaje. | En pantalla. |

## Cuándo usar cada uno

- **«La transición se ve rara»**: `rec_travel.cjs` a 1600×762, 1600×900, 1280×720 y 390×844 (ida y vuelta) y mirar
  las bandas de arriba y abajo con `sheet_travel.py band`. Un fallo que sólo sale en un tamaño de ventana no se ve
  en capturas sueltas.
- **«Va a tirones» / «carga lento»**: `fluidez.cjs`. Sin ventana (`headless`) Chrome compone por software: los cuadros
  salen peores de lo que son, pero LCP, CLS, tareas largas y bytes valen. Con `--headed` (ventana visible, GPU de
  verdad) los cuadros son los reales; la ventana tiene que quedar delante, Chrome frena lo que está tapado.
- **«En el móvil no van los viajes / las animaciones»**: abrir `diag-movil.html` en ese móvil y `movil.cjs` contra la
  misma URL (con `3g` o `2g` si `connection` lo dice). Cómo montar el túnel y lo aprendido: `docs/fluidez.md` §5.
- **Antes de dar algo por terminado**: `review.cjs` y leer `report.json` y las capturas.

Los resultados se guardan fuera del repo, en `C:/Users/Veintiuno/barullo-render/web/` (y los viajes en
`…/riad/grabaciones/`). Los números del 05-11-2026 están en `docs/fluidez.md`.

## Comprobar que un cambio de cañerías no cambia lo que se ve

Cuando se toca de dónde salen los datos (la capa de `src/lib/`, la conexión con la API) y la web tiene que verse igual:

1. Antes del cambio: `next build`, `next start -p 3111` y `node tools/web/foto-rutas.mjs http://127.0.0.1:3111 <carpeta>/antes`.
   Guarda, de cada ruta del sitemap (más 404, redirecciones, `.ics`, `robots.txt`), el texto visible, los metadatos, el
   JSON-LD, las imágenes con su encuadre, los enlaces y los campos de formulario.
2. Después del cambio, lo mismo en `<carpeta>/despues`.
3. `node tools/web/comparar-fotos.mjs <carpeta>/antes <carpeta>/despues`: lista las diferencias ruta a ruta. Ignora lo
   que cambia en cada compilación (sellos de tiempo, identificadores de acciones de servidor) e iguala las imágenes de
   la API (`/uploads/…`) con las locales (`/media/…`).

Así se validó la conexión de la web con la API (`docs/web-api.md`): 49 de 49 rutas idénticas con el contenido local.
Para las dos fuentes: sin `BARULLO_API_URL` (o vacía en la orden) se compila con el contenido local; con ella, contra la API.
