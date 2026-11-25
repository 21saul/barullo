# La web conectada a la API

Documento de referencia de cómo la web (`src/`, Next 16.4) lee su contenido del servicio de `backend/`
(24-11-2026). Es el paso descrito en `backend/plan.md` §15.2; el registro de cómo se hizo está en su §17.

- **Cómo se trabaja en esa capa** (mapa, reglas para páginas y componentes, caché, formularios, variables): la skill
  `.claude/skills/barullo-web-api`, con el contrato de tipos y firmas en `reference/contrato.md`.
- **La API en sí**: `docs/backend.md`, `backend/README.md` y la skill `barullo-backend`.
- **Las órdenes que recibió cada agente**: `backend/encargos/web-*.md`.

## De un vistazo

- Las páginas ya no importan `SITE`, `NAV`, `FAQ_*`, `LEGAL_DOCS` ni las noches de `src/content/`: piden todo a
  la **fachada** de `src/lib/` (`events`, `site`, `pages`, `faq`, `legal`), que devuelve siempre los mismos tipos
  (`src/lib/types.ts`).
- La fachada tiene **dos fuentes**. Con `BARULLO_API_URL`, la API. Sin ella, el contenido local de `src/content/`,
  y la web se ve como antes de conectarla: sirve para trabajar en diseño y animaciones sin arrancar el backend.
- Los textos de cada página (SEO, héroe, secciones, bloques) vienen de la API y **la página conserva el suyo de
  reserva**: un campo vacío en la API significa «la web usa su texto».
- Las imágenes de contenido salen de `/uploads/` de la API, con sus medidas y su encuadre. `photo-sizes.json` ya no
  viaja al navegador.
- **Todas las fechas se calculan en `Europe/Madrid`** (`src/lib/dates.ts`), corra el servidor donde corra y abra la
  web quien la abra.
- Los tres formularios se guardan en la bandeja del backend, con el límite de envíos contado por visitante, y los
  tres dicen si se guardó o no (el boletín antes no decía nada).
- El lugar de cada noche, en los datos para buscadores y en el `.ics`, es su sala si la tiene enlazada; si no, el
  club.
- El backend avisa de cada cambio a `POST /api/revalidate` y la web refresca las páginas afectadas.

## Arrancar las dos cosas en este PC

```powershell
# 1. La API (necesita el Node 26 de Herd; ver backend/README.md)
$env:Path = "C:\Users\DJ\.config\herd\bin\nvm\v26.13.1;" + $env:Path
cd backend; npm run dev          # http://127.0.0.1:4000 · documentación en /docs

# 2. La web, en otra consola, con el Node del sistema
npm run dev                      # http://localhost:3000
```

La conexión está en `.env.local` de la raíz (no se versiona; el modelo es `.env.example`):

| Variable | Dónde | Para qué |
|---|---|---|
| `BARULLO_API_URL` | web | Origen de la API, sin `/api/v1`. **Comentada, la web vuelve al contenido local** |
| `BARULLO_IMAGE_ORIGINS` | web | Orígenes extra de imágenes, si el `PUBLIC_BASE_URL` del backend no coincide con `BARULLO_API_URL` |
| `REVALIDATE_SECRET` | web y backend | El mismo valor en los dos |
| `REVALIDATE_URL` | backend | `http://<web>/api/revalidate` |
| `TRUST_PROXY` | backend | La dirección desde la que llama la web (`loopback` si están en la misma máquina) |

En este PC hay **dos bases**, y `DATA_DIR` de `backend/.env` dice cuál usa el servicio:

| Carpeta | Qué tiene | Para qué |
|---|---|---|
| `backend/data-pruebas/` (la activa) | Las cinco noches reales más la demostración: 13 noches próximas, residentes e imágenes de muestra | Ver la web conectada con la agenda llena |
| `backend/data/` | Solo lo real: las cinco noches pasadas y ninguna próxima | El contenido de verdad. Con ella la agenda sale vacía y la portada sin la tira «Este mes» |

Para cambiar de una a otra se comenta o se descomenta `DATA_DIR=./data-pruebas` en `backend/.env` y se reinicia
el servicio. Las fechas de la demostración se calculan el día que se siembra («el próximo viernes más N
semanas»): cuando se queden atrás, se refrescan con `npm run db:seed -- --force --demo` en `backend/`, con el
servicio parado y esa línea activa (vacía y vuelve a cargar **solo** la base de pruebas). Las dos carpetas quedan
fuera de git.

## Si la API no responde

| Situación | Qué ve el visitante |
|---|---|
| Página ya generada | Su última versión buena. Next lo reintenta en la siguiente visita |
| Aviso de cambios y, después, la API caída | Lo mismo: la versión anterior sigue en pie |
| Ruta que nunca se generó (una noche nueva) | La página de error de la marca (`src/app/error.tsx`), con estado 500. No se guarda en caché: al volver la API, la ruta responde bien |
| Formulario | «No hemos podido enviarlo…», con el correo de contacto. Nunca «enviado» si no se guardó |
| `next build` con la API configurada y caída | Falla. No se publica una web a medias |

Nunca se enseñan noches de demostración ni datos viejos haciéndolos pasar por buenos.

## Qué se comprobó

La paridad se midió con `tools/web/foto-rutas.mjs` y `tools/web/comparar-fotos.mjs` (cómo, en `tools/web/README.md`):
una foto del HTML de cada ruta antes de empezar y otra después, comparadas texto a texto e imagen a imagen.

- **Paridad con el contenido local**: las 49 rutas de la web (páginas, `.ics`, `robots.txt`, `sitemap.xml`, 404 y
  redirecciones) dan, tras toda la refactorización, el mismo texto, las mismas imágenes, los mismos enlaces, los
  mismos metadatos y el mismo JSON-LD que antes de empezar. Única diferencia: el campo trampa de los formularios.
- **Paridad con la API** (base de pruebas con la demostración): 41 rutas idénticas. Las 8 restantes difieren por
  datos, no por código: enlaces de SoundCloud de los residentes de demostración, el cierre corregido de
  `ruido-blanco-live` y el encuadre por defecto (`50% 50%`) en las fotos del carrete.
- **Zona horaria**: compilada y servida con el proceso en `TZ=UTC`, las 49 rutas salen idénticas a las de Madrid.
  `src/lib/dates.ts` da lo mismo en UTC, Los Ángeles, Tokio y Madrid (752 comprobaciones por zona).
- **Navegador real** (Chrome): diez páginas cargan con sus imágenes de la API optimizadas por `next/image`, sin
  peticiones fallidas ni errores de consola.
- **Formularios**: contacto, propuesta y boletín se guardan en la bandeja, con acentos; los errores de campo se
  enseñan; el sexto envío de un mismo visitante se frena y otro visitante puede seguir enviando.
- **Aviso de cambios**: un cambio hecho por la API de administración se ve en la web a la segunda carga; con la API
  caída tras el aviso, la página sigue en pie.
- **Ruta de revalidación**: 401 sin secreto o con uno malo, 400 con un cuerpo que no vale, 200 con
  `{ revalidated }`, 405 con otro método.
- **Revisión de código** (`/code-review` a nivel `high` sobre `src` y `next.config.ts`): 10 hallazgos; 8
  corregidos y vueltos a probar, 2 dejados como están (abajo). Tras las correcciones: una dirección de noche mal
  formada o reservada (`/eventos/Foo`, `/eventos/slugs`) da 404 y no error; el boletín confirma el alta y, si la
  API la frena, lo dice sin borrar el correo; el `.ics` de una noche con sala lleva su sala.

## Lo que une la web y el backend en las pruebas

El backend comprueba su siembra contra el código de la web (`npm run verify:content`, y las pruebas de
`backend/test/seed/` y `backend/test/inbox/messages.test.ts`): cada texto sembrado tiene que estar, literal, en el
fichero de la web del que salió, y los mensajes de los formularios tienen que ser los de `src/app/actions.ts`. Por
eso:

- `src/content/events.ts` importa `../lib/dates` con ruta relativa: el backend lo importa y allí no existe `@/`.
- Si se cambia un texto de reserva de una página, un dato de `src/lib/local/` o un mensaje de un formulario, hay
  que cambiarlo también en la siembra (`backend/seed/data/`) o en la API, o `npm test` del backend lo dirá.
- Tras un cambio en la web, pasa también la batería del backend.

## Límites y pendientes

- **Tras guardar un cambio, la primera visita a cada página aún ve la versión anterior** (y dispara su
  regeneración); la siguiente ya ve la nueva. Es el precio de que la web no se caiga si la API falla. Si algún día
  el panel quiere enseñar el cambio a la primera, puede visitar él mismo la página recién guardada.
- **Una línea de cartel sin artista enlazado no puede llevar SoundCloud ni Instagram**: en la API esos enlaces son
  del artista. La noche de demostración de Héctor Oaks pierde el suyo.
- **El `alt` de la imagen OG de la portada es fijo**: Next solo admite ahí un texto constante.
- **Qué redes salen en cabecera, pie y `/links`** lo sigue decidiendo el diseño (tres listas en código), no el
  orden de los ajustes: es lo que fijó `backend/plan.md` §16.2. Activar YouTube en los ajustes no lo hace aparecer.
- **Cada página que usa álbumes descarga la lista entera** (`/albums`, 22 KB hoy). Next deja de guardar en caché
  una respuesta de más de 2 MB: con cientos de noches habrá que pedir solo lo necesario (`/albums/:slug`,
  `?limit=`, `photoCount`).
- **Sin la API, el alta del boletín no se guarda** (se dice «Apuntado» igualmente): es el modo de trabajo sin
  backend, no para publicar.
- **Una sola instancia de la web**: el aviso de cambios refresca la caché de la instancia que lo recibe. Con varias
  detrás de un balanceador haría falta un gestor de caché compartido (`node_modules/next/dist/docs/01-app/02-guides/how-revalidation-works.md`).
- **Despliegue**: la web necesita alcanzar la API al compilar y al regenerar, y el navegador necesita alcanzar las
  imágenes por HTTPS. `PUBLIC_BASE_URL` del backend tiene que ser esa dirección pública.
- **Next 16.4.2 tiene un aviso de seguridad publicado**: `next build` lo dice y corta la primera compilación de
  cada tanda. Conviene actualizar (`next upgrade`).
