# Ficha 2B: sitio y páginas (ajustes, redes, horario, menús, páginas, bloques, FAQ, legales, referencia)

Eres un subagente del backend de Barullo. Esta ficha es tu encargo completo. Las decisiones de diseño ya están
tomadas: cúmplelas tal cual. Trabajas **a la vez que otros cuatro agentes** (agenda, imágenes, buzón y carga
inicial), cada uno en sus carpetas. Antes de escribir nada:

1. Carga la skill `barullo-backend-encargo` (protocolo e informe) y la skill `barullo-backend` (convenciones), con
   **todas** sus referencias (`prisma7.md`, `modulo.md`, `utilidades.md`, `pruebas.md`).
2. Lee de `backend/plan.md`: §4.3, §5.3 (Sitio; Páginas y textos), §6.1 a §6.4, §9 y §11.
3. Lee enteros, en la **web** (raíz del repo), `src/content/site.ts`, `src/content/faq.ts` y `src/content/legal.ts`:
   son lo que esta API sustituye. Y, en `backend/`, `prisma/schema.prisma`, `src/domain/lists.ts`,
   `src/domain/blocks.ts` y los ficheros de `src/lib/` y `test/helpers/` que vas a usar.

## 0. Qué te pertenece

`src/modules/site/` y `test/site/`. Nada más. `src/modules/site/index.ts` ya existe vacío: lo llenas tú.

| Fichero | Contenido |
|---|---|
| `index.ts` | `siteModule`: registra las rutas públicas bajo `API_PREFIX` y las de administración bajo `ADMIN_PREFIX` |
| `settings.schemas.ts` · `settings.data.ts` · `settings.routes.ts` | Ajustes, redes, horario y menús |
| `pages.schemas.ts` · `pages.data.ts` · `pages.routes.ts` | Páginas y bloques |
| `faq.schemas.ts` · `faq.data.ts` · `faq.routes.ts` | Preguntas frecuentes |
| `legal.schemas.ts` · `legal.data.ts` · `legal.routes.ts` · `markers.ts` | Textos legales y sus marcadores |
| `meta.routes.ts` | `GET /admin/meta` |

La tabla `Media` la **lees** (para desplegar imágenes y para los créditos), no la escribes.

Lecturas públicas con `publicCache(reply, 300)`. Tras cada escritura correcta, `app.notifyChange(...)` con `site`
(ajustes, redes, horario, menús), `pages`, `faq` o `legal`. Ninguna ruta de este módulo necesita rol `admin`.

## 1. Sitio

### 1.1 `GET /site` (etiqueta `Público · Sitio`)

Devuelve un objeto con **la misma forma que `SITE`** en `src/content/site.ts` (mismos nombres, `address` y `geo`
anidados, `openingHours` agrupado, `socials` por red), más lo nuevo:

```jsonc
{
  "name": "Barullo", "legalName": "Barullo Club", "url": "https://…", "city": "Vigo", "region": "Pontevedra",
  "country": "ES", "locale": "es-ES", "tagline": "…", "shortDescription": "…",
  "address": { "street": "…", "postalCode": "…", "city": "…", "region": "…", "country": "…" },
  "geo": { "lat": 42.2374, "lng": -8.7196 },
  "phone": "…", "email": "…", "bookingEmail": "…", "privateEmail": "…",
  "openingHours": [
    { "days": ["Thursday"], "opens": "23:59", "closes": "05:30" },
    { "days": ["Friday", "Saturday"], "opens": "23:59", "closes": "06:30" }
  ],
  "openingHoursText": "…", "capacity": 400, "minAge": 18,
  "socials": { "instagram": "https://…", "tiktok": "https://…" },
  "defaultTicketProvider": "fourvenues",
  // Lo que SITE no tenía:
  "taxId": null, "registryInfo": null, "priceRange": "€€", "orgImage": null,
  "socialLinks": [{ "network": "instagram", "label": "Instagram", "url": "https://…" }],
  "nav": {
    "header": [{ "label": "Agenda", "href": "/agenda", "description": null }],
    "footer-noches": [], "footer-club": [], "footer-legal": [], "links": []
  }
}
```

- `address.city`, `address.region` y `address.country` repiten los del sitio (la tabla tiene una sola ciudad).
- **Horario agrupado**: los días con el mismo `opens` y `closes` forman un grupo; dentro de cada grupo los días van
  en el orden de `WEEKDAYS`, y los grupos se ordenan por su primer día.
- `socials` y `socialLinks` llevan **solo las redes activas**, por `position`. `nav` lleva siempre los cinco menús,
  aunque estén vacíos, cada uno por `position`.
- `orgImage` es el objeto de imagen (`serializeMediaOrNull`).
- Si todavía no existe la fila de ajustes: 404 `not_found` (`El sitio no está configurado todavía.`).

### 1.2 Administración (etiqueta `Admin · Sitio`)

| Ruta | Entrada | Respuesta |
|---|---|---|
| `GET /site` | — | Los ajustes tal como están guardados (campos planos de la tabla, más `orgImage` desplegada), o 404 |
| `PUT /site` | Todos los campos de la tabla | Lo mismo que `GET`. Crea la fila si no existe (siempre con `id` 1) |
| `PUT /site/socials` | `{ items: [{ network, label, url, isActive? }] }` | `{ items }` |
| `PUT /site/hours` | `{ items: [{ weekday, opens, closes }] }` | `{ items }`, en el orden de `WEEKDAYS` |
| `GET /nav` | — | `{ items: [{ menu, links: [{ id, label, href, description, position }] }] }`, los cinco menús en el orden de `MENUS` |
| `PUT /nav/:menu` | `{ items: [{ label, href, description? }] }` | `{ menu, links }`. Menú desconocido: 404 |

Validación de `PUT /site` (esquema estricto; los que admiten `null` valen `null` si faltan):

| Campo | Validación |
|---|---|
| `name`, `legalName`, `city`, `region`, `tagline`, `street`, `postalCode`, `phone`, `openingHoursText` | `zShort()` |
| `country` | dos letras mayúsculas |
| `locale` | `xx-XX` |
| `taxId` | `zNullable(zShort())` |
| `registryInfo` | `zNullable(zLong())` |
| `url` | `zUrl()` |
| `shortDescription` | `zLong()` |
| `lat`, `lng` | número: −90 a 90 y −180 a 180 |
| `email`, `bookingEmail`, `privateEmail` | `zEmail()` |
| `capacity` | entero ≥ 0 |
| `minAge` | entero de 0 a 99 |
| `defaultTicketProvider` | `zTicketProvider` |
| `priceRange` | `zShort({ max: 10 })` |
| `orgImageId` | entero positivo o `null`; si no existe, 400 en `orgImageId` |

Redes: `network` es `zSocialNetwork` y no se repite (400 en `items.<n>.network`); `label` `zShort()`; `url`
`zUrl()`; `isActive` por defecto `true`; hasta 6. Horario: `weekday` es `zWeekday` y no se repite; `opens` y
`closes` son `zTime()`; hasta 7. Menús: `label` `zShort()`; `href` `zHref()`; `description`
`zNullable(zShort())`; hasta 30 enlaces.

Las tres listas **se sustituyen enteras, en una transacción**, con `position` 0, 1, 2… en el orden recibido.

## 2. Páginas y bloques

El conjunto de páginas es fijo (`PAGE_KEYS`): se editan, no se crean ni se borran. No hay rutas para ninguna de
las dos cosas. Una clave conocida vale aunque su fila no exista todavía (se comporta como una página vacía, y la
primera escritura crea la fila); una clave desconocida da 404.

### 2.1 `GET /pages/:key` (etiqueta `Público · Páginas`)

```jsonc
{
  "key": "club",
  "seo": { "title": "…", "description": "…", "ogTitle": null, "ogDescription": null, "ogImage": null },
  "hero": { "eyebrow": "…", "title": "…", "lead": "…", "leadLang": "gl", "alt": "…" },
  "blocks": {
    "frase": [{ "key": null, "eyebrow": null, "title": null, "text": "Música feita para conectar coa *pista*.",
                "paragraphs": ["Música feita para conectar coa *pista*."], "icon": null, "media": null,
                "href": null, "ctaLabel": null, "lang": "gl" }],
    "valores": [], "carrete": [], "manifiesto": [], "puentes": [], "secciones": []
  }
}
```

- `blocks` lleva **todos los grupos que el registro define para esa página**, aunque estén vacíos, cada uno por
  `position`.
- Cada bloque trae `text` (tal cual, o `null`) y además `paragraphs` (`toParagraphs(text)`): así el manifiesto sale
  como lista de párrafos sin que el tipo de `text` cambie de un grupo a otro.
- Un bloque con imagen la devuelve **desplegada** en `media` (objeto de imagen), no su identificador.
- Un campo vacío es `null`: significa «la web usa su texto calculado».

### 2.2 Administración (etiqueta `Admin · Páginas`)

| Ruta | Entrada | Respuesta |
|---|---|---|
| `GET /pages` | — | `{ items }`: las diez, en el orden de `PAGE_KEYS`, cada una con sus campos y `groups: [{ group, count }]` |
| `GET /pages/:key` | | La página con sus campos planos (`seoTitle`, `seoDescription`, `ogTitle`, `ogDescription`, `ogImageId`, `ogImage`, `heroEyebrow`, `heroTitle`, `heroLead`, `heroLeadLang`, `heroAlt`, `updatedAt`) y `blocks` por grupo; cada bloque con `id`, `position`, sus nueve campos, y `media` desplegada |
| `PATCH /pages/:key` | Cualquiera de los diez campos editables | La página, como en `GET` |
| `PUT /pages/:key/blocks/:group` | `{ items: [...] }` | `{ items }`: los bloques guardados |

- `PATCH`: `seoTitle`, `ogTitle`, `heroEyebrow`, `heroTitle`, `heroAlt` son `zNullable(zShort())`;
  `seoDescription`, `ogDescription` y `heroLead`, `zNullable(zLong())`; `heroLeadLang`, dos letras minúsculas o
  `null`; `ogImageId`, entero o `null` (tiene que existir). Esquema estricto.
- `ogTitle` y `ogDescription` son el título y la descripción para redes cuando la página quiere unos distintos de
  los de buscadores. Vacíos, la web los deriva de `seoTitle` y `seoDescription`.
- `PUT …/blocks/:group`: valida con `validateBlocks(key, group, items)` de `src/domain/blocks.ts` (que ya lanza el
  404 si la página no tiene ese grupo y el 400 con la ruta de cada campo). Después, en una transacción, comprueba
  que cada `mediaId` existe (si no, 400 en `items.<n>.mediaId`) y sustituye el grupo entero. **Si algo falla, no
  cambia nada.**
  - `validateBlocks` es estricta: cada elemento solo puede traer los nueve campos de bloque. Quien reenvíe tal
    cual lo que devuelve el `GET` (`id`, `position`, `media`, `paragraphs`) recibirá un 400. Dilo en la
    `description` de la ruta, con la lista de campos que admite, y declara el cuerpo en el esquema de la ruta como
    `{ items: lista de objetos }` sin más detalle (la validación fina es la del registro).

## 3. FAQ

| Ruta | Etiqueta | Entrada | Respuesta |
|---|---|---|---|
| `GET /faq` | `Público · FAQ` | `group` (`zFaqGroup`), opcional | `{ items: [{ group, question, answer }] }`, por grupo (orden de `FAQ_GROUPS`) y `position` |
| `GET /faq` (admin) | `Admin · FAQ` | — | `{ items }` con `id` y `position` |
| `PUT /faq/:group` (admin) | | `{ items: [{ question, answer }] }` | `{ items }`. Grupo desconocido: 404 |

`question` es `zShort()` y `answer`, `zLong()`; hasta 50 por grupo. El grupo se sustituye entero, en una
transacción.

## 4. Legales

### 4.1 Marcadores (`markers.ts`)

Los textos legales guardan marcadores en lugar de datos del sitio; la lectura pública los sustituye por los
ajustes vigentes y la de administración los devuelve sin tocar. **Cambiar el correo del sitio cambia el texto
público de los legales sin editarlos.**

- Forma: `{{site.email}}` (se admiten espacios dentro de las llaves). Los admitidos son los de `SITE_MARKERS`
  (`src/domain/lists.ts`). Un valor vacío en los ajustes se sustituye por `[PENDIENTE]`.
- Se admiten en `description` y en los párrafos de `body`.
- **Guardar un marcador desconocido es un error de validación**: 400 en la ruta del campo, con el mensaje
  `Marcador desconocido: {{…}}.`
- Marcador especial `{{media.credits}}` (`MEDIA_CREDITS_MARKER`): solo vale como **único párrafo** de una sección
  (si aparece mezclado con texto, 400: `{{media.credits}} tiene que ir solo en su sección.`). En la lectura pública
  esa sección se convierte en un párrafo por cada imagen que tenga `license`, por `id` ascendente, con el formato
  de `src/content/legal.ts:204-206`:

  `<título sin el prefijo "File:">. Autoría: <autor o "desconocida">. Licencia: <licencia>. Fuente: <sourceUrl>`

  Si la imagen no tiene `sourceUrl`, se omite `Fuente: …` (la línea acaba en el punto de la licencia). Si no tiene
  `creditTitle`, se usa `Imagen <id>`. **Si no hay ninguna imagen con licencia, la sección entera se omite.**

```ts
export function findMarkers(text: string): string[];                               // nombres sin llaves
export function assertKnownMarkers(text: string, field: string): void;             // lanza errors.field(...)
export function resolveMarkers(text: string, site: SiteMarkerValues): string;
export function formatCreditLine(media: { id: number; creditTitle: string | null; author: string | null; license: string; sourceUrl: string | null }): string;
```

### 4.2 Rutas

| Ruta | Etiqueta | Entrada | Respuesta |
|---|---|---|---|
| `GET /legal` | `Público · Legales` | — | `{ items: [{ slug, title, description, updatedOn }] }`, por `id` ascendente (el orden en que se crearon, que es el que tiene hoy `LEGAL_DOCS`), con los marcadores de `description` resueltos |
| `GET /legal/:slug` | `Público · Legales` | | `{ slug, title, description, updatedOn, sections: [{ heading, body: string[] }] }`, resuelto. 404 si no existe |
| `GET /legal` (admin) | `Admin · Legales` | — | `{ items }` con `id`, sin resolver |
| `POST /legal` (admin) | | documento | 201, el documento sin resolver |
| `GET /legal/:id` (admin) | | | El documento sin resolver, con `id` |
| `PUT /legal/:id` (admin) | | documento | Sustituye el documento y **todas** sus secciones, en una transacción |
| `DELETE /legal/:id` (admin) | | | 204 |

Documento: `slug` (`zSlug()`; repetido → 409 `Ya hay un documento con ese slug.`), `title` (`zShort()`),
`description` (`zShort()`), `updatedOn` (`zDay()`), `sections` (de 1 a 50): `heading` (`zShort()`) y `body`
(`zParagraphs()`, al menos un párrafo). El cuerpo se guarda con `fromParagraphs` y se devuelve con `toParagraphs`.

Si no hay fila de ajustes al resolver, todos los marcadores `site.*` valen `[PENDIENTE]`.

## 5. Referencia: `GET /admin/meta` (etiqueta `Admin · Referencia`)

```jsonc
{
  "lists": { /* DOMAIN_LISTS */ },
  "blocks": { /* BLOCK_REGISTRY: por página y grupo, con description, fields, required, min, max, uniqueKey */ },
  "markers": { "site": ["site.name", "…"], "media": ["media.credits"] },
  "textLimits": { "short": 191, "url": 2048, "long": 20000 },
  "tz": "Europe/Madrid"
}
```

Es lo que un panel necesitará para pintar formularios sin duplicar reglas. Su esquema de salida tiene que
describir la forma de verdad (nada de `z.any()` para todo el objeto).

Dos detalles de lo que ya existe en `src/domain/`: `SITE_MARKERS` es un objeto «marcador sin llaves → campo de
`SiteSettings`» (los nombres de marcador son sus claves); y en `BLOCK_REGISTRY` las listas `fields` y `required`
son `readonly` y `uniqueKey` solo está cuando es `true`: para la respuesta hay que copiarlas a objetos normales
(`[...spec.fields]`) y devolver siempre `uniqueKey` como sí/no.

## 6. Pruebas (`test/site/`)

Usa `createTestApp`, `authHeader` y `makeMedia`. Los datos de sitio de las pruebas son los reales de
`src/content/site.ts` (cópialos a un fichero de datos de prueba tuyo). Reparto sugerido: `site.test.ts`,
`nav.test.ts`, `pages.test.ts`, `faq.test.ts`, `legal.test.ts`, `markers.test.ts`, `meta.test.ts`.

## 7. Criterios de aceptación

1. `GET /site` tiene la forma de `SITE`: mismos nombres, `address` y `geo` anidados, `socials` por red. Una prueba
   compara, clave a clave, con el objeto real de `src/content/site.ts` copiado en la prueba.
2. Con jueves 23:59–05:30 y viernes y sábado 23:59–06:30, el horario agrupado da dos entradas, como
   `SITE.openingHours`. Con los días guardados en otro orden, sale igual.
3. Sustituir un menú, un grupo de bloques o un grupo de FAQ es atómico: si un elemento no valida (incluido un
   `mediaId` que no existe), no cambia nada. Una prueba por cada uno, comprobando que lo anterior sigue intacto.
4. Una clave de página desconocida da 404, en público y en administración. No hay forma de crear ni de borrar
   páginas (`POST /admin/pages` y `DELETE /admin/pages/club` dan 404).
5. Un bloque con imagen la devuelve desplegada. El manifiesto (un bloque con cinco párrafos separados por líneas en
   blanco) sale con `paragraphs` de cinco elementos y conserva su `lang`.
6. Un legal con marcadores sale resuelto en público y sin tocar en administración. Un marcador desconocido no se
   puede guardar.
7. Cambiar el correo del sitio (`PUT /admin/site`) cambia el texto público de los legales sin editarlos.
8. Validaciones: correos, URL, coordenadas fuera de rango, horas que no son `HH:MM`, red o día repetidos, país y
   `locale` mal formados, campo desconocido en el cuerpo.
9. Una red inactiva no sale ni en `socials` ni en `socialLinks` públicos, y sí en administración.
10. `{{media.credits}}`: con dos imágenes con licencia, la sección sale con dos párrafos en el formato exacto; sin
    ninguna, la sección no sale; mezclado con texto, no se puede guardar.
11. Un grupo de bloques que la página no tiene da 404; uno con un campo obligatorio ausente o con demasiados
    elementos, 400 con la ruta del campo.
12. `GET /admin/meta` devuelve las catorce listas, el registro de bloques de las diez páginas y los marcadores.
13. Sin sesión, toda la administración de este módulo da 401. Las lecturas públicas llevan
    `Cache-Control: public, max-age=300`.
14. `npm test -- test/site` sin fallos, `npm test -- test/arch test/auth/admin-guard.test.ts` sin fallos, y ningún
    error de tipos en tus ficheros.

## 8. Qué debe traer el informe

Además de lo que pide la skill del encargo: la tabla de rutas creadas (método, ruta, etiqueta); un ejemplo real
(JSON copiado de una prueba) de `GET /site`, de `GET /pages/club` y de `GET /legal/:slug`; y las dudas.
