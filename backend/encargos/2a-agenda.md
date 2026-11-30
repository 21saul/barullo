# Ficha 2A: agenda (noches, line-up, artistas, salas, álbumes)

Eres un subagente del backend de Barullo. Esta ficha es tu encargo completo. Las decisiones de diseño ya están
tomadas: cúmplelas tal cual. Trabajas **a la vez que otros cuatro agentes** (sitio, imágenes, buzón y carga
inicial), cada uno en sus carpetas. Antes de escribir nada:

1. Carga la skill `barullo-backend-encargo` (protocolo e informe) y la skill `barullo-backend` (convenciones), con
   **todas** sus referencias (`prisma7.md`, `modulo.md`, `utilidades.md`, `pruebas.md`).
2. Lee de `backend/plan.md`: §4.3, §5.3 (Agenda y Fotos), §6.1, §6.2, §6.4 y §11.
3. Lee enteros `src/lib/events.ts` y las líneas 1-42 de `src/content/events.ts` de la **web** (raíz del repo): son lo
   que esta API sustituye. Y, en `backend/`, `prisma/schema.prisma` y los ficheros de `src/lib/`, `src/domain/`,
   `src/auth/index.ts` y `test/helpers/` que vas a usar.

## 0. Qué te pertenece

`src/modules/agenda/` y `test/agenda/`. Nada más. `src/modules/agenda/index.ts` ya existe vacío: lo llenas tú.

| Fichero | Contenido |
|---|---|
| `index.ts` | `agendaModule`: registra las rutas públicas bajo `API_PREFIX` y las de administración bajo `ADMIN_PREFIX` |
| `events.schemas.ts` · `events.data.ts` | Noches y álbumes |
| `events.public.routes.ts` · `events.admin.routes.ts` · `albums.routes.ts` | Sus rutas |
| `artists.schemas.ts` · `artists.data.ts` · `artists.routes.ts` | Artistas (públicas y de administración) |
| `venues.schemas.ts` · `venues.data.ts` · `venues.routes.ts` | Salas (solo administración) |

Las fotos de un álbum las **lees** (tablas `Photo` y `Media`), pero quien las escribe es el agente de imágenes
(`PUT /admin/events/:id/photos` y la subida). No crees rutas que escriban en `Photo` ni en `Media`.

## 1. Reglas de la agenda

Son las de `src/lib/events.ts:14-70`, sin cambiar ni una. `ahora` es `ctx.now`.

| Concepto | Regla |
|---|---|
| Publicada | `publishedAt` no es nulo. Ninguna lectura pública devuelve borradores |
| Próxima | Publicada, `endsAt >= ahora` y `status` distinto de `cancelado`. **Una noche en curso sigue siendo próxima** |
| Pasada | Publicada y `endsAt < ahora`. Incluye las canceladas |
| De un mes | Publicada y `startsAt` dentro del mes **local** (`monthRange(clave, config.siteTz)`). Incluye pasadas y canceladas |
| `isPast` | `endsAt < ahora` |
| Álbum | Noche pasada, con `galleryPublished` y al menos una foto |
| Portada (`cover`) | La de `coverId`; si no hay, la primera foto del álbum (solo si `galleryPublished`); si no hay, el cartel |
| Fotos en público | Solo si `galleryPublished`. Si no, `gallery` y `photos` van vacías y `photoCount` es 0 |

Orden: próximas y de un mes, por `startsAt` ascendente; pasadas y álbumes, por `startsAt` descendente. Siempre con
`id` como desempate.

## 2. Forma de las respuestas

### 2.1 Noche en un listado (`eventSummarySchema`)

| Campo | Tipo | De dónde sale |
|---|---|---|
| `slug`, `title` | texto | |
| `tagline` | texto o `null` | |
| `kind`, `status` | texto de su lista | |
| `minAge` | entero | |
| `featured` | sí/no | |
| `rama` | `B/00`…`B/03` o `null` | Sin deducir: si es `null`, la web la deduce de los géneros |
| `date`, `endDate` | instante ISO en UTC | `startsAt`, `endsAt` (`toISOString()`) |
| `startsAtLocal`, `endsAtLocal` | `AAAA-MM-DDTHH:MM` | `toLocalDateTime(…, config.siteTz)` |
| `monthKey` | `AAAA-MM` | `monthKeyOf(startsAt, config.siteTz)` |
| `tz` | texto | `config.siteTz` |
| `room` | texto | |
| `venue` | objeto o `null` | `{ slug, name, street, postalCode, city, region, country, lat, lng, capacity, mapsUrl }` |
| `lineup` | lista ordenada por `position` | `{ name, role, isHeadliner, soundcloud, instagram, artistSlug }`. `name` es el de la línea y, si está vacío, el del artista. `soundcloud`, `instagram` y `artistSlug` salen del artista enlazado, o `null` |
| `genres` | lista ordenada de nombres | |
| `flyer`, `cover` | imagen o `null` | `serializeMediaOrNull` |
| `photoCount` | entero | Según la regla de fotos en público |
| `priceFrom` | número o `null` | `priceFromCents / 100`. `null`: sin precio. `0`: gratis |
| `ticketUrl`, `ticketProvider` | texto o `null` | |
| `description` | lista de párrafos | `toParagraphs(description)` |
| `isPast` | sí/no | |

### 2.2 Noche en detalle y álbum (`eventDetailSchema`)

Lo anterior más `gallery` (lista de URL absolutas, en el orden del álbum) y `photos` (lista de imágenes, mismo
orden).

### 2.3 Noche en administración (`adminEventSchema` y `adminEventSummarySchema`)

`adminEvent` es el detalle (calculado **sin** el filtro de publicación: en administración las fotos se ven
siempre) más: `id`, `publishedAt` (instante o `null`), `isPublished`, `galleryPublished`, `venueId`, `flyerId`,
`coverId`, `createdAt`, `updatedAt`, y cada línea de `lineup` con su `artistId` y, además de `name` (el que se
muestra), `rawName`: el nombre **tal como está guardado** en la línea, que puede ser `null`.

`adminEventSummary` es lo mismo sin `gallery` ni `photos` (con `photoCount`): es lo que devuelve el listado, para
no cargar todas las fotos de todas las noches.

### 2.4 Artista (`artistSchema`) y sala (`venueSchema`)

- Artista: `slug`, `name`, `sound`, `bio`, `photo` (imagen o `null`), `instagram`, `soundcloud`, `isResident`,
  `residentSince`, `position`. En administración, además `id`, `photoId`, `createdAt`, `updatedAt`.
- Sala (administración): `id`, `slug`, `name`, `street`, `postalCode`, `city`, `region`, `country`, `lat`, `lng`,
  `capacity`, `mapsUrl`, `eventCount`, `createdAt`, `updatedAt`.

## 3. Rutas públicas (bajo `API_PREFIX`)

`Cache-Control` con `publicCache(reply, 60)` en noches y álbumes, y `300` en artistas.

| Ruta | Etiqueta | Entrada | Respuesta |
|---|---|---|---|
| `GET /events` | `Público · Noches` | `scope` (`upcoming` \| `past`), `month` (`AAAA-MM`), `limit` (1 a 100) | `{ items: eventSummary[] }` |
| `GET /events/months` | `Público · Noches` | — | `{ items: [{ key, count }] }`: meses con noches próximas, por `key` ascendente |
| `GET /events/slugs` | `Público · Noches` | — | `{ items: [{ slug, updatedAt, isPast }] }`: todas las publicadas, por `startsAt` ascendente |
| `GET /events/:slug` | `Público · Noches` | | `eventDetail`, o 404 si no existe o es borrador |
| `GET /albums` | `Público · Álbumes` | — | `{ items: eventDetail[] }` |
| `GET /albums/:slug` | `Público · Álbumes` | | `eventDetail`, o 404 si esa noche no es un álbum |
| `GET /artists` | `Público · Artistas` | `resident` (`1` \| `0`) | `{ items: artist[] }`. Con `resident=1`, por `position` y nombre; si no, por nombre |
| `GET /artists/:slug` | `Público · Artistas` | | `artist` o 404 |

`GET /events`: sin `scope` ni `month`, vale `scope=upcoming`. Con los dos a la vez, 400 en el campo `month`
(`No se puede pedir un mes y un periodo a la vez.`). `limit` vale también para un mes. Declara las rutas fijas
(`/events/months`, `/events/slugs`) de modo que no las capture `/events/:slug`.

## 4. Rutas de administración (bajo `ADMIN_PREFIX`)

Todas exigen sesión sin que hagas nada (lo impone el complemento de acceso). Ninguna necesita rol `admin`: un
`editor` gestiona toda la agenda. Tras cada escritura correcta: `app.notifyChange("events", "albums")`.

| Ruta | Etiqueta | Entrada | Respuesta |
|---|---|---|---|
| `GET /events` | `Admin · Noches` | `published` (`1` \| `0`), `period` (`upcoming` \| `past`), `q`, `page`, `pageSize` | `pageOf(adminEventSummary)`, por `startsAt` descendente |
| `POST /events` | | cuerpo de noche | 201 `adminEvent` (borrador) |
| `GET /events/:id` | | | `adminEvent` o 404 |
| `PATCH /events/:id` | | cuerpo de noche, todo opcional | `adminEvent` |
| `DELETE /events/:id` | | | 204 |
| `POST /events/:id/publish` | | — | `adminEvent` |
| `POST /events/:id/unpublish` | | — | `adminEvent` |
| `GET /artists` | `Admin · Artistas` | `q` | `{ items }`, por nombre |
| `POST /artists` · `GET /artists/:id` · `PATCH /artists/:id` · `DELETE /artists/:id` | | | 201 · 200 · 200 · 204 |
| `GET /venues` | `Admin · Salas` | — | `{ items }`, por nombre |
| `POST /venues` · `GET /venues/:id` · `PATCH /venues/:id` · `DELETE /venues/:id` | | | 201 · 200 · 200 · 204 |

`period` en administración usa la misma frontera (`endsAt` frente a `ahora`), sin excluir canceladas. `q` busca
con `contains` en `title` y `slug`. Un `:id` que no es un entero positivo da 400; uno que no existe, 404.

### 4.1 Cuerpo de una noche

En `POST` son obligatorios `title`, `startsAt` y `endsAt`. En `PATCH` todo es opcional: un campo ausente no se toca;
los que admiten `null` se vacían con `null`.

| Campo | Validación | Notas |
|---|---|---|
| `title` | `zShort()` | |
| `slug` | `zSlug()` | Opcional. Ver §4.2 |
| `tagline` | `zNullable(zShort())` | |
| `kind` | `zEventKind` | Por defecto `club` |
| `startsAt`, `endsAt` | `zDateTime(config.siteTz)` | `endsAt` posterior a `startsAt`; si no, 400 en `endsAt`: `El cierre tiene que ser posterior a la apertura.` En `PATCH` se compara el resultado final, aunque solo llegue uno de los dos |
| `room` | `zNullable(zShort())` | Vacío se guarda como `""` |
| `venueId` | entero positivo o `null` | Si no existe: 400 en `venueId` |
| `rama` | `zRamaId` o `null` | |
| `flyerId`, `coverId` | entero positivo o `null` | Si no existe: 400 en su campo |
| `priceFrom` | número o `null` | En euros: ≥ 0, ≤ 100 000 y con dos decimales como mucho. Se guarda `Math.round(valor × 100)` |
| `ticketUrl` | `zNullable(zUrl())` | |
| `ticketProvider` | `zTicketProvider` o `null` | |
| `status` | `zEventStatus` | Por defecto `anunciado` |
| `minAge` | entero de 0 a 99 | Por defecto 18 |
| `description` | `zParagraphs()` | Lista de párrafos. Se guarda con `fromParagraphs`. Por defecto `[]` |
| `featured`, `galleryPublished` | sí/no | Por defecto `false` |
| `lineup` | lista de hasta 50 | Cada línea: `artistId` (entero o `null`), `name` (`zNullable(zShort())`), `role` (`zNullable(zShort())`), `isHeadliner` (sí/no, por defecto `false`). Hace falta `artistId` o `name`: si faltan los dos, 400 en `lineup.<n>.name`. Un `artistId` que no existe: 400 en `lineup.<n>.artistId` |
| `genres` | lista de hasta 20 nombres | Cada uno `zShort({ max: 60 })`. Ver §4.3 |

Cualquier otro campo del cuerpo se rechaza (esquema estricto): no se acepta nada «en bloque».

`zDateTime` necesita la zona del sitio, así que el esquema del cuerpo no puede ser una constante del módulo:
expórtalo de `events.schemas.ts` como una función (`eventBodySchemas(timeZone)`) y constrúyelo una vez dentro del
complemento de rutas con `app.config.siteTz`.

**Las listas se sustituyen enteras.** Si `lineup` llega, se borran las líneas de esa noche y se crean las nuevas con
`position` 0, 1, 2… en el orden recibido. Lo mismo con `genres`. Si no llegan, no se tocan. Todo el guardado de una
noche (fila, líneas y géneros) va en **una transacción**.

### 4.2 Slug

- Si llega `slug`: no puede ser uno de `RESERVED_EVENT_SLUGS` (400 en `slug`: `Ese slug está reservado.`) y, si ya
  lo usa otra noche, 409 `conflict` (`Ya hay una noche con ese slug.`).
- Si no llega (solo al crear): `slugify(title)`, o `noche` si sale vacío, pasado por `uniqueSlug`, que considera
  ocupados los reservados y los que ya existen. **Dos títulos iguales reciben slugs distintos.**
- Al modificar el título, el slug no cambia solo.

### 4.3 Géneros

Para cada nombre: `slugify(nombre)` es su clave. Si ya hay un `Genre` con ese slug se reutiliza (y conserva su
nombre); si no, se crea con el nombre recibido. Dos nombres del mismo cuerpo con el mismo slug cuentan como uno (el
primero). Un nombre cuyo slug sale vacío: 400 en `genres.<n>`. Los géneros que se quedan sin noches no se borran.

### 4.4 Publicar

- `POST /events/:id/publish` exige: `room` no vacío (`Hace falta la sala para publicar.`) y `flyerId`
  (`Hace falta un cartel para publicar.`). Si falta algo, 400 con cada mensaje en su campo, y no se publica.
  Título, slug, fechas coherentes y estado ya están garantizados por el guardado. Si ya estaba publicada, no cambia
  `publishedAt`.
- `publishedAt` se pone a `ctx.now`. `unpublish` lo pone a `null`.
- **Una noche publicada no puede dejar de cumplir los requisitos**: un `PATCH` que la dejaría sin cartel o sin sala
  da 400 con el mismo mensaje y no guarda nada.

### 4.5 Borrar

- Una noche: se borran con ella sus líneas, sus géneros y sus fotos de álbum (la base lo hace en cascada). **Las
  imágenes se quedan.**
- Un artista con actuaciones: 409 `conflict` (`No se puede borrar: tiene actuaciones en N noches.`).
- Una sala en uso: 409 `conflict` (`No se puede borrar: la usan N noches.`).

### 4.6 Artistas y salas: cuerpos

- Artista: `name` (`zShort()`, obligatorio al crear), `slug` (opcional; como en §4.2 pero sin reservados; repetido
  → 409), `sound` (`zNullable(zShort())`), `bio` (`zNullable(zLong())`), `photoId` (entero o `null`; tiene que
  existir), `instagram`, `soundcloud` (`zNullable(zUrl())`), `isResident` (sí/no), `residentSince` (entero de 1990
  a 2100, o `null`), `position` (entero ≥ 0 o `null`).
- Sala: `name` (obligatorio al crear), `slug` (igual que el artista), `street`, `postalCode`, `city`, `region`,
  `country` (`zNullable(zShort())`), `lat` (−90 a 90 o `null`), `lng` (−180 a 180 o `null`), `capacity` (entero ≥ 0
  o `null`), `mapsUrl` (`zNullable(zUrl())`).

## 5. Capa de datos

- Las funciones de `*.data.ts` reciben `ctx: Ctx` y devuelven objetos con la forma de §2, ya serializados.
- Evita las consultas en cascada: una noche se lee con un solo `findMany`/`findUnique` y su `include` (line-up con
  artista, géneros, cartel, portada, sala y, según el caso, fotos con su imagen o solo el recuento más la primera
  foto). En los listados no se cargan todas las fotos.
- Los meses próximos se agrupan en memoria con `monthKeyOf` sobre las noches próximas (son pocas): no hay
  agrupación por fecha portable entre SQLite y MySQL.

## 6. Pruebas (`test/agenda/`)

Usa `createTestApp`, `authHeader`, las fábricas de `test/helpers/factories.ts` y el reloj fijo (`now` /
`setNow`). Cada criterio de §7 tiene al menos una prueba cuyo nombre lo dice. Reparto sugerido:
`events.public.test.ts`, `events.admin.test.ts`, `albums.test.ts`, `artists.test.ts`, `venues.test.ts`.

## 7. Criterios de aceptación

1. Una noche en curso (ya abierta, aún no cerrada) sale en «próximas» y no en «pasadas».
2. «Próximas» excluye canceladas; «pasadas» y el listado por mes las incluyen. Ninguna lectura pública (listados,
   detalle, meses, slugs, álbumes) devuelve borradores.
3. Una noche que empieza a las 00:30 del día 1, hora de Madrid, pertenece a ese mes aunque en UTC sea el anterior:
   sale en `?month=` de ese mes y no en el del anterior, y su `monthKey` es el de ese mes.
4. El detalle respeta el orden del line-up, de los géneros y de las fotos.
5. La portada sigue la regla: portada, primera foto, cartel.
6. Un álbum solo aparece si la noche es pasada, tiene fotos y su galería está publicada (una prueba por cada
   condición que falta).
7. El precio va y vuelve sin perder céntimos: 15, 12,5, 0 y vacío. `12.345` se rechaza.
8. Crear una noche con line-up y géneros en una sola petición funciona; modificarla enviando otra lista la
   sustituye entera; no enviarla no la toca.
9. No se puede publicar sin cartel. No se aceptan cierre anterior a la apertura, estados inventados ni los slugs
   reservados. Un campo desconocido en el cuerpo se rechaza.
10. Dos títulos iguales reciben slugs distintos.
11. Borrar una noche borra sus líneas, sus géneros y sus fotos de álbum, y deja las imágenes. Borrar un artista
    con actuaciones o una sala en uso da 409.
12. Sin sesión, toda la administración de la agenda da 401.
13. Las fechas: una noche creada con `startsAt: "2025-11-07T23:59"` devuelve `date`
    `2025-11-07T22:59:00.000Z`, `startsAtLocal` `2025-11-07T23:59` y `monthKey` `2025-11`; creada con
    `"2025-11-07T22:59:00Z"` devuelve lo mismo.
14. `GET /events/months` cuenta solo las próximas y las agrupa por mes local. `GET /events/slugs` trae todas las
    publicadas con `isPast` correcto. `/events/months` y `/events/slugs` no se confunden con un slug.
15. Con `galleryPublished` en falso, el público no ve fotos (`gallery` y `photos` vacías, `photoCount` 0) y la
    administración sí.
16. Guardar es atómico: si una línea del line-up apunta a un artista que no existe, no se guarda nada de esa
    petición (ni la noche, ni las otras líneas).
17. Las respuestas públicas llevan `Cache-Control: public, max-age=60` (noches, álbumes) o `300` (artistas).
18. `npm test -- test/agenda` sin fallos, `npm test -- test/arch test/auth/admin-guard.test.ts` sin fallos, y
    ningún error de tipos en tus ficheros.

## 8. Qué debe traer el informe

Además de lo que pide la skill del encargo: la tabla de rutas creadas (método, ruta, etiqueta); un ejemplo real
(JSON copiado de una prueba) de `eventSummary`, `eventDetail` y `adminEvent`; y las dudas.
