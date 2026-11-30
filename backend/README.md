# Barullo: backend

Servicio aparte de la web que guarda el contenido de Barullo (noches, fotos, textos, ajustes), lo sirve por HTTP y
recibe los tres formularios. Fastify 5, zod 4 y Prisma 7 sobre SQLite. **La web lo usa** cuando tiene
`BARULLO_API_URL` (`docs/web-api.md`). El contenido se edita con el **panel de administración**, que este mismo
servicio sirve en `/admin/` (`docs/panel.md`); también con cualquier cliente HTTP, con la documentación interactiva de
`/docs` o con scripts.

- Por qué está hecho así: `plan.md`.
- Cómo se trabaja dentro (capas, convenciones, pruebas): la skill `barullo-backend` (`.claude/skills/`).

## Requisitos

- **Node `^22.12` o `>=24`**, que es lo que piden Prisma 7 y los módulos nativos (`better-sqlite3`, `sharp`). Con
  otra versión, `npm run dev`, `npm start` y `npm test` se paran y lo dicen.
- **En el PC principal**, el Node del sistema es el 23.6.0 y **no vale**. Hay un 26 LTS instalado con el nvm de Herd:
  hay que anteponerlo al `PATH` en cada consola (o en cada orden, si la consola no conserva el entorno).

  ```powershell
  $env:Path = "C:\Users\DJ\.config\herd\bin\nvm\v26.13.1;" + $env:Path   # PowerShell
  ```
  ```bash
  export PATH="/c/Users/DJ/.config/herd/bin/nvm/v26.13.1:$PATH"          # Bash
  ```

  Si algún día se instala un Node 24 o superior en el sistema, hay que repetir `npm install` con él: los módulos
  nativos se compilan para la versión con la que se instalan.
- Todas las órdenes se lanzan **desde `backend/`**: es un proyecto independiente, con su `package.json` y su
  `node_modules`.

## Arrancar desde cero

```bash
npm install                 # dependencias y cliente de Prisma (src/generated/)
npm run db:deploy           # crea data/barullo.db con las migraciones
npm run db:seed             # carga el contenido actual de la web: 5 noches, 84 fotos, páginas, FAQ, legales
npm run user -- create --email tu@correo.es --username tunombre --name "Tu nombre" --role admin   # muestra la contraseña una sola vez
npm run dev                 # http://127.0.0.1:4000 · panel en /admin/ · documentación en /docs
```

La siembra crea además el primer usuario si en `.env` hay `ADMIN_EMAIL` y `ADMIN_PASSWORD` y todavía no existe
ninguno. Con `ADMIN_USERNAME`, ese usuario puede entrar también con un nombre corto en lugar del correo.

## Cómo se usa

Todo cuelga de `/api/v1`. Lo público no pide nada; la administración (`/api/v1/admin/…`) pide sesión.

- **`/admin/`** es el panel: una aplicación de navegador (`backend/panel/`, sin compilación ni dependencias) que usa
  esta misma API con la sesión de quien entra. Lo que sigue es la API que hay debajo, para scripts y otros clientes.

- **`/docs`** enumera las 80 operaciones con sus campos y permite probarlas: arriba, «Authorize», y se pega el token.
- **Sesión.** `POST /api/v1/admin/auth/login` con correo y contraseña (`email`, `password`) devuelve un `token`. Va
  en cada petición de administración como `Authorization: Bearer <token>`. Dura 30 días (`SESSION_TTL_DAYS`). Quien
  tenga nombre de usuario puede entrar con él: `username` en lugar de `email`.
- **Roles.** Un `editor` gestiona todo el contenido y lee y clasifica el buzón. Solo un `admin` borra entradas del
  buzón y exporta suscriptores.
- **Errores.** Siempre `{ "error": { "code", "message", "fields"? } }`. `fields` dice qué campo falla y por qué.
- **Colecciones.** Siempre `{ "items": [...] }`, con `total`, `page` y `pageSize` cuando hay paginación.
- **Fechas.** Una fecha sin zona (`2026-11-27T23:59`) es hora de Madrid. La respuesta trae el instante en UTC
  (`date`) y la hora local ya calculada (`startsAtLocal`).
- **Textos.** Texto plano, sin HTML. Un texto largo es una lista de párrafos.
- **Modificar** (`PATCH`): se manda solo lo que cambia; `null` vacía un campo.
- **Sustituir una lista** (`PUT` de FAQ, menús, redes, horario, bloques, fotos de un álbum, line-up, géneros): se
  manda **la lista entera y en su orden**; lo que no esté, desaparece, y los elementos se vuelven a crear (sus `id` cambian). Cada elemento lleva **solo sus campos
  editables**: los de solo lectura que devuelve el `GET` (`id`, `position`, `group`, `media`…) se rechazan con un
  400 que dice cuáles sobran.

### Recetas

Con `curl` en Bash. En PowerShell, `curl.exe` y las comillas del cuerpo cambian: suele ser más cómodo `/docs`.

> **Acentos en Windows.** El `curl` de Git Bash manda en otra codificación lo que no es ASCII («·», «ë», «ñ») cuando
> va escrito en la propia orden. La API lo rechaza con un 400 («El cuerpo no está en UTF-8…») en lugar de guardarlo
> estropeado. Para mandar textos con acentos, guarda el cuerpo en un fichero UTF-8 y envíalo con
> `--data-binary @cuerpo.json` (o, en una subida, `-F "alt=<alt.txt"`), o usa `/docs`.

Las recetas usan el puerto 4000, el de por defecto; se cambia con `PORT` en `.env`.

```bash
API=http://127.0.0.1:4000/api/v1
```

**Iniciar sesión**

```bash
curl -s -X POST $API/admin/auth/login -H 'content-type: application/json' \
  -d '{"email":"tu@correo.es","password":"…"}'
# → { "token": "…", "expiresAt": "…", "user": { … } }
TOKEN=…   # el token de la respuesta
AUTH="authorization: Bearer $TOKEN"
```

**Crear una noche** (nace como borrador; obligatorios `title`, `startsAt` y `endsAt`)

```bash
curl -s -X POST $API/admin/events -H "$AUTH" -H 'content-type: application/json' -d '{
  "title": "Barullo 27·11",
  "startsAt": "2026-11-27T23:59",
  "endsAt": "2026-11-28T05:30",
  "room": "Kingston Club · Vigo",
  "priceFrom": 12,
  "lineup": [ { "name": "Nëro", "isHeadliner": true }, { "name": "Lúa", "role": "warm up" } ],
  "genres": ["Urbano", "Club"],
  "description": ["Primer párrafo.", "Segundo párrafo."]
}'
# → la noche, con su "id" y su "slug" (sale del título)
```

**Subir su cartel y publicarla** (no se publica sin cartel ni sin sala)

```bash
curl -s -X POST $API/admin/media -H "$AUTH" -F kind=cartel -F alt='Cartel del 27·11' -F file=@cartel.jpg
# → { "media": { "id": 90, … }, "duplicates": [] }
curl -s -X PATCH $API/admin/events/6 -H "$AUTH" -H 'content-type: application/json' -d '{"flyerId": 90}'
curl -s -X POST  $API/admin/events/6/publish -H "$AUTH"
curl -s $API/events/barullo-27-11          # ya es pública
```

**Fotos de una noche pasada** (una subida por foto; con `eventId` va al final del álbum, ya con marca de agua)

```bash
curl -s -X POST $API/admin/media -H "$AUTH" -F kind=foto -F eventId=5 -F file=@foto1.jpg
curl -s "$API/admin/events?period=past" -H "$AUTH"   # las noches pasadas, con su "id"
curl -s $API/admin/events/5 -H "$AUTH"     # "photos": las fotos del álbum, en orden, cada una con su "id"

# Reordenar, añadir o quitar: la lista completa de identificadores, en el orden que se quiera
curl -s -X PUT $API/admin/events/5/photos -H "$AUTH" -H 'content-type: application/json' \
  -d '{"mediaIds": [12, 10, 11]}'

# Portada del álbum y publicar la galería
curl -s -X PATCH $API/admin/events/5 -H "$AUTH" -H 'content-type: application/json' \
  -d '{"coverId": 11, "galleryPublished": true}'
```

Entran JPEG, PNG, WebP y AVIF, hasta 25 MB. Una foto de iPhone en HEIC hay que exportarla antes a JPEG. Una foto
necesita al menos 100 px de lado corto, y un álbum admite hasta 500.

`room` es el texto de la sala que se muestra tal cual y lo que exige la publicación; `venueId` es opcional y enlaza
los datos del sitio (dirección, coordenadas). `endsAt` es la hora de cierre y es obligatoria.

**Cambiar un ajuste del sitio** (`PATCH`: solo lo que cambia)

```bash
curl -s -X PATCH $API/admin/site -H "$AUTH" -H 'content-type: application/json' -d '{"phone": "+34 986 12 34 56"}'
```

`PUT /admin/site` los sustituye todos de una vez (sin `orgImage` ni `updatedAt`, que son de solo lectura).
Ningún dato del sitio es obligatorio: uno que falta, o que llega `null` o vacío, se guarda como `null`; la lectura
pública lo devuelve `null` y la web no lo enseña (`geo` es `null` si falta la latitud o la longitud).

**Añadir una pregunta a la FAQ de entradas** (la lista del grupo, entera; cada elemento, solo `question` y
`answer`)

```bash
curl -s "$API/faq?group=entradas"          # las que hay ahora
curl -s -X PUT $API/admin/faq/entradas -H "$AUTH" -H 'content-type: application/json' -d '{
  "items": [
    { "question": "¿Dónde se compran las entradas de Barullo?", "answer": "…" },
    { "question": "La pregunta nueva", "answer": "Su respuesta." }
  ]
}'
```

Igual funcionan los menús (`PUT /admin/nav/header`), las redes (`PUT /admin/site/socials`), el horario
(`PUT /admin/site/hours`) y los bloques de una página (`PUT /admin/pages/club/blocks/valores`). Qué grupos tiene
cada página y qué campos admite cada grupo lo dice `GET /admin/meta`.

**Enviar el formulario de contacto** (público; los campos se llaman como en la web)

```bash
curl -s -X POST $API/contact -H 'content-type: application/json'   -d '{"nombre":"Ana","email":"ana@correo.es","asunto":"General","mensaje":"Hola, una pregunta sobre el viernes."}'
# → { "ok": true, "message": "Mensaje enviado. Te respondemos en 24-48 h." }   (no devuelve identificador)
```

`POST /booking` lleva `nombre`, `email`, `telefono`, `fecha` (`AAAA-MM-DD`), `personas`, `tipo` y `mensaje`
(opcional); `POST /subscribe`, `email`. En la bandeja salen con nombres en inglés (`name`, `subject`, `message`,
`phone`, `preferredDate`, `people`, `kind`).

**Leer el buzón**

```bash
curl -s $API/admin/inbox/summary -H "$AUTH"                # cuántos hay de cada estado
curl -s "$API/admin/messages?status=nuevo&q=ana" -H "$AUTH"   # mensajes de contacto; q busca en nombre, correo y asunto
curl -s "$API/admin/bookings?status=nueva" -H "$AUTH"      # propuestas de noche
curl -s -X PATCH $API/admin/messages/3 -H "$AUTH" -H 'content-type: application/json' -d '{"status":"leido"}'
curl -s "$API/admin/subscribers/export.csv?separator=semicolon" -H "$AUTH" -o suscriptores.csv   # solo admin
```

`separator=semicolon` es para abrirlo con doble clic en un Excel en español; con comas (por defecto), para
importarlo en una herramienta de correo.

**Usuarios** (no hay registro ni gestión por la API)

```bash
npm run user -- list
npm run user -- create --email ana@correo.es --name "Ana" --role editor
npm run user -- create --email club@correo.es --username barullo --name "Barullo" --role admin   # entra con «barullo»
npm run user -- username --email ana@correo.es --username ana   # pone o cambia el nombre de usuario; sin --username, lo quita
npm run user -- password --email ana@correo.es       # contraseña nueva; cierra todas sus sesiones
npm run user -- deactivate --email ana@correo.es     # y `activate` para volver a activarlo
```

Sin `--password` (ni la variable `USER_PASSWORD`), la contraseña se genera y se muestra una sola vez. Mínimo, 12
caracteres. Cada cual cambia la suya con `POST /admin/auth/password`. El nombre de usuario es opcional: de 3 a 32
caracteres (letras sin acento, números, punto, guion o guion bajo), sin «@», y no distingue mayúsculas.

## La API de un vistazo

| Qué | Lectura pública | Administración |
|---|---|---|
| Noches | `GET /events?scope=upcoming\|past&limit=`, `?month=AAAA-MM`, `/events/months`, `/events/slugs`, `/events/:slug` | `/admin/events` (listar, crear, leer, modificar, borrar), `…/:id/publish`, `…/:id/unpublish` |
| Álbumes | `GET /albums?limit=`, `/albums/:slug` | `PUT /admin/events/:id/photos` |
| Artistas y salas | `GET /artists?resident=1`, `/artists/:slug` | `/admin/artists`, `/admin/venues` |
| Imágenes | `/uploads/…` (los ficheros), `/thumbs/…` (sus miniaturas), `GET /media/credits` | `/admin/media` (subir, listar, leer con sus usos, modificar texto alternativo, foco y créditos, borrar) |
| Sitio | `GET /site` (con la forma de `SITE`, redes, horario agrupado y menús) | `/admin/site` (`GET`, `PUT`, `PATCH`), `/admin/site/socials`, `/admin/site/hours`, `/admin/nav` |
| Páginas | `GET /pages/:key` | `/admin/pages`, `…/:key`, `…/:key/blocks/:group` |
| FAQ | `GET /faq?group=` | `/admin/faq`, `/admin/faq/:group` |
| Legales | `GET /legal`, `/legal/:slug` | `/admin/legal` |
| Formularios | `POST /subscribe`, `/contact`, `/booking` | `/admin/subscribers`, `/admin/messages`, `/admin/bookings`, `/admin/inbox/summary` |
| Referencia | | `GET /admin/meta`: listas fijas, registro de bloques, marcadores y límites de texto |
| Salud | `GET /health`, `/health/ready` (fuera de `/api/v1`) | |

Reglas que conviene saber:

- **Próxima** es una noche publicada que aún no ha cerrado y no está cancelada. **Pasada**, una publicada que ya
  cerró. El listado por mes las trae todas. Un borrador no existe para el público.
- **Álbum** es una noche pasada, con la galería publicada (`galleryPublished`) y al menos una foto.
- **Portada**: la de `coverId`; si no hay, la primera foto del álbum; si no, el cartel.
- **Borrar** una noche borra su line-up, sus géneros y sus fotos de álbum, pero no las imágenes. No se puede borrar
  una imagen en uso, un artista con actuaciones ni una sala con noches (409).
- **Textos legales**: guardan marcadores (`{{site.email}}`, `{{site.legalName}}`…) que la lectura pública cambia
  por los ajustes vigentes. Una sección cuyo único párrafo es `{{media.credits}}` se convierte en los créditos de
  las imágenes con licencia.
- **Páginas**: el conjunto es fijo (`home`, `agenda`, `galeria`, `club`, `contacto`, `entradas`, `propon`, `links`,
  `not-found`, `global`). Un campo vacío significa «la web usa su texto».
- **Sesión**: 10 intentos de entrada por minuto desde una IP, y 8 fallos en 15 minutos para un mismo correo (o
  nombre de usuario) desde una misma IP. No se bloquea la cuenta entera.
- **Formularios**: 5 envíos cada 10 minutos por IP y 32 KiB de cuerpo. Tienen un campo trampa, `website`, que una
  persona nunca rellena: si llega con contenido, se responde como si todo fuera bien y se marca como `spam`.

## Scripts

| Script | Qué hace |
|---|---|
| `npm run dev` · `npm start` | Arranca el servicio, con recarga al guardar o sin ella |
| `npm run typecheck` | Comprueba los tipos (`tsc --noEmit`). No hay compilación: el código se ejecuta con `tsx` |
| `npm test` | Todas las pruebas (748). `npm test -- test/agenda test/core/health.test.ts` pasa solo esas carpetas o ficheros. `TEST_CONCURRENCY=2 npm test` en un equipo cargado |
| `npm run db:deploy` | Aplica las migraciones pendientes (instalación, producción) |
| `npm run db:migrate -- --name <nombre>` | Crea y aplica una migración a partir del esquema (desarrollo). No genera el cliente |
| `npm run db:generate` | Genera el cliente de Prisma en `src/generated/prisma` |
| `npm run db:seed` | Carga inicial. Se niega si ya hay contenido. `-- --force` lo vacía y lo vuelve a cargar; `-- --demo` añade 13 noches próximas de demostración; `-- --remove-demo` las quita |
| `npm run db:reset -- --yes` | Borra la base y la crea vacía. `--files` vacía también `uploads/`, `originals/` y `thumbs/`; `--seed` siembra después. No funciona con `NODE_ENV=production` |
| `npm run data:export` · `npm run data:import -- --file <fichero>` | Volcado y restauración de todas las tablas en JSON |
| `npm run user -- <orden>` | Usuarios: `create`, `list`, `deactivate`, `activate`, `password` |
| `npm run verify:content` | Comprueba que el contenido transcrito de la web coincide con su origen |
| `npm run verify:parity -- --url http://127.0.0.1:4000` | Comprueba la API en marcha contra los datos de origen (`--demo` si está cargada la demostración) |
| `npm run content:export` | Vuelve a extraer `src/content/` de la web a `seed/data/`. Es de un solo uso |

- **Con el servidor parado**: `db:seed`, `db:reset` y `data:import`. El servicio es un solo proceso que escribe;
  `npm run user` sí puede lanzarse con él en marcha.
- **Prisma, solo con estos scripts**: `npx prisma` a secas, o desde la raíz del repo, descarga la versión 8, que no
  sirve aquí. Por lo mismo, cuando la CLI avise de que hay una versión nueva, no hay que actualizar.

## Variables

Están todas en `.env.example`, con para qué sirve cada una y su valor por defecto. Para cambiar alguna, se copia
como `.env` en esta carpeta (no se versiona). Lo que ya esté definido en el entorno manda sobre `.env`.

Las que hay que poner en producción: `NODE_ENV=production`, `PUBLIC_BASE_URL` (con ella se construyen las URL de
las imágenes), `IP_HASH_SECRET` (32 caracteres o más), `CORS_ORIGINS` si un navegador va a llamar a la API desde
otro dominio, y `TRUST_PROXY` con la dirección del proxy que tenga delante (o `none` si no hay ninguno). Sin las
tres primeras y `TRUST_PROXY`, en producción el servicio no arranca y dice cuál falta. En producción `/docs` queda apagado
salvo `DOCS_ENABLED=1`.

## Los datos

Todo vive en `data/` (no se versiona):

| Ruta | Qué es |
|---|---|
| `data/barullo.db` | La base SQLite |
| `data/uploads/` | Las copias públicas de las imágenes: es lo único que se sirve, en `/uploads/` |
| `data/originals/` | Los originales tal como se subieron. No se sirven por ninguna URL |
| `data/thumbs/` | Miniaturas de `uploads/` (480 px, WebP), que se sirven en `/thumbs/`. Se hacen solas la primera vez que se piden: se puede borrar la carpeta entera |
| `data/tmp/` | Temporales de las subidas |

- **Copia de seguridad**: la carpeta `data/` entera, con el servicio parado (o, en caliente, `npm run data:export`
  más una copia de `uploads/` y `originals/`).
- **`data:export`** escribe todas las tablas en un JSON (por defecto en `data/dumps/`) y **`data:import`** lo carga
  en una base vacía conservando los identificadores. No incluyen los ficheros de imagen.
- **Una base de pruebas aparte**: con `DATA_DIR=./data-pruebas` en `.env`, el servicio y todos los scripts usan esa
  carpeta en lugar de `data/` (cualquier `data-*/` queda fuera de git). Se crea con `npm run db:deploy` y
  `npm run db:seed -- --demo`, que carga además 13 noches próximas de demostración; sus fechas se calculan el día
  de la siembra y se refrescan con `npm run db:seed -- --force --demo`. Comentando la variable se vuelve a `data/`.
- **Syncthing u otra sincronización en vivo**: hay que excluir `backend/data/` y las carpetas `backend/data-*/`. Una base SQLite abierta no se puede
  sincronizar: se corrompe.

## Pruebas

`npm test` pasa 748 pruebas con `node:test`, sin abrir ningún puerto: cada fichero construye su propia aplicación
con una base temporal. Las de `test/arch/` vigilan las reglas del proyecto (el esquema se puede llevar a MySQL,
Prisma solo en la capa de datos, el reloj siempre inyectado). `test/auth/admin-guard.test.ts` comprueba que toda
ruta de administración, también las que se añadan, da 401 sin sesión. Las de `test/panel/` comprueban cómo se sirve el
panel y las reglas de su código (nada en línea, nada de `innerHTML`, cada pantalla de la tabla de rutas existe); el
panel en un navegador de verdad se prueba con `tools/panel/` (raíz del repo).

## Paso a MySQL o MariaDB

El esquema y el código de consultas están escritos para que el cambio sea mecánico (`plan.md` §5.1 y §15.1):

1. Preparar la base con juego de caracteres `utf8mb4`.
2. Con el servidor parado, `npm run data:export`.
3. En `prisma/schema.prisma`, cambiar el proveedor y anotar los campos marcados `// @texto url`
   (`@db.VarChar(2048)`) y `// @texto largo` (`@db.MediumText`).
4. En `src/db/client.ts`, cambiar el adaptador por el de MariaDB e instalar su dependencia.
5. Guardar aparte `prisma/migrations/` (son de SQLite) y crear la migración inicial de MySQL.
6. `npm run data:import -- --file <volcado>`.
7. Adaptar `test/helpers/template.ts`, que es lo único que crea la base de pruebas, y pasar `npm test`.
8. Repetir la verificación de `plan.md` §12.

El código de las rutas y de la capa de datos no cambia.

## Límites conocidos

- **Un solo proceso.** La base es SQLite con una conexión en fila, y los límites de envíos y de intentos de sesión
  se cuentan en memoria: vuelven a cero al reiniciar y no se comparten entre procesos.
- **Sin correo.** Los formularios se guardan, pero no avisan a nadie: hay que mirar la bandeja.
- **Búsquedas de la administración** (`q`): los caracteres `%` y `_` actúan como comodines. Nunca ocultan un
  resultado, pero pueden añadir alguno.
- **Imágenes.** Las fotos salen siempre en JPEG con marca de agua (una con transparencia queda con fondo negro);
  HEIC, GIF, SVG y animaciones se rechazan.
- **Miniaturas.** `/thumbs/<clave>` es la misma imagen que `/uploads/<clave>` reducida a 480 px de lado largo y en
  WebP. Hay un solo tamaño y la respuesta de la API no trae su dirección: se compone cambiando `/uploads/` por
  `/thumbs/` en `src`. Las usa el panel en sus rejillas.
- **`npm audit`** da 3 avisos altos del paquete `effect`, que entra con la CLI de Prisma 7. No interviene en las
  peticiones del servicio y solo se quita cambiando de versión de Prisma.
- **Datos de relleno.** La dirección, el teléfono y las redes que vienen de `SITE` son de relleno, y el CIF y los
  datos registrales salen como `[PENDIENTE]`. Se corrigen por la API en cuanto existan.

## Versiones instaladas

Salida de `npm ls --depth=0` (Node 26.13.1, npm 11.20.0):

| Paquete | Versión |
|---|---|
| `@date-fns/tz` | 1.5.0 |
| `@fastify/cors` | 11.4.3 |
| `@fastify/helmet` | 13.2.0 |
| `@fastify/multipart` | 10.1.9 |
| `@fastify/rate-limit` | 11.3.0 |
| `@fastify/static` | 10.1.12 |
| `@fastify/swagger-ui` | 6.1.5 |
| `@fastify/swagger` | 9.9.5 |
| `@prisma/adapter-better-sqlite3` | 7.10.1 |
| `@prisma/client` | 7.10.1 |
| `@types/better-sqlite3` | 9.6.0 |
| `@types/node` | 24.19.2 |
| `better-sqlite3` | 12.11.1 |
| `date-fns` | 4.4.0 |
| `dotenv` | 18.0.10 |
| `fastify-plugin` | 6.0.1 |
| `fastify-type-provider-zod` | 7.0.0 |
| `fastify` | 5.12.8 |
| `openapi-types` | 12.1.3 |
| `prisma` | 7.10.1 |
| `sharp` | 0.35.5 |
| `tsx` | 4.23.15 |
| `typescript` | 5.9.3 |
| `zod` | 4.6.7 |

Todas van con versión exacta (`.npmrc` tiene `save-exact=true` y `engine-strict=true`). Los paquetes que ejecutan
algo al instalarse están aprobados en el bloque `allowScripts` de `package.json`.
