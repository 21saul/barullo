# Ficha 2E: carga inicial (extracción, transcripción, siembra, demostración, volcado y paridad)

Eres un subagente del backend de Barullo. Esta ficha es tu encargo completo. Las decisiones de diseño ya están
tomadas: cúmplelas tal cual. Trabajas **a la vez que otros cuatro agentes** (agenda, sitio, imágenes y buzón),
cada uno en sus carpetas. Antes de escribir nada:

1. Carga la skill `barullo-backend-encargo` (protocolo e informe) y la skill `barullo-backend` (convenciones), con
   **todas** sus referencias (`prisma7.md`, `modulo.md`, `utilidades.md`, `pruebas.md`).
2. Lee de `backend/plan.md`: §5 entero, §7 (el reparto de carpetas), §8, §9 y §11.
3. Lee enteros, en la **web** (raíz del repo, solo lectura), los ficheros de origen: `src/content/events.ts`,
   `site.ts`, `faq.ts`, `legal.ts`, `residents.ts`, `ramas.ts`; `public/media/demo/commons/credits.json`;
   `src/lib/seo.tsx`; `src/components/layout/Header.tsx` y `Footer.tsx`; y todos los que cita plan §9 (cada
   `page.tsx` y los componentes de `home/` y `forms/`).
4. En `backend/`: `prisma/schema.prisma`, `src/domain/lists.ts`, `src/domain/blocks.ts`, `src/lib/text.ts`,
   `src/lib/dates.ts`, `src/auth/users.data.ts` y `test/helpers/`.
5. Para saber qué forma tendrán las respuestas de la API que tu comprobador de paridad va a consultar (las están
   escribiendo otros agentes ahora mismo), lee `backend/encargos/2a-agenda.md` §1-§3 y
   `backend/encargos/2b-sitio.md` §1-§4. Esas fichas son el contrato.

## 0. Qué te pertenece

| Carpeta o fichero | Contenido |
|---|---|
| `seed/data/*.json`, `seed/data/demo/*.json` | Los datos iniciales |
| `seed/extract/content-export.ts` | `npm run content:export`: extracción automática desde `src/content/` de la web |
| `seed/verify/content.ts` | `npm run verify:content`: demuestra que lo transcrito coincide con su origen |
| `seed/verify/parity.ts` | `npm run verify:parity -- --url <servidor>`: comprueba la API en marcha |
| `seed/seed.ts`, `seed/lib/` | `npm run db:seed` y su lógica |
| `scripts/data-export.ts`, `scripts/data-import.ts` | `npm run data:export` y `data:import` (la lógica, en `seed/lib/dump.ts`) |
| `test/seed/` | Tus pruebas |

Nada más. No tocas `src/` del backend (ni módulos, ni `lib`, ni `domain`), ni los demás ficheros de `scripts/`, ni
nada de la raíz del repo. `seed/` y `scripts/` pueden usar Prisma directamente (son herramientas de datos),
importándolo siempre de `src/db/index.ts`.

Todos los JSON se escriben en **UTF-8 sin BOM**, con sangría de dos espacios y salto de línea final. Tienen «Nëro»,
«Lúa» y texto en gallego.

## 1. Los datos (`seed/data/`)

### 1.1 Extracción automática: `content-export.ts`

Es **el único punto del backend que importa código de la web** y es de un solo uso (el día que la web lea de la
API, `src/content/` se borra y este script con él). Importa con rutas desde `REPO_ROOT` y escribe tres ficheros.
Volver a ejecutarlo sin que cambie el origen deja los ficheros idénticos byte a byte.

**Cómo se importa la web sin romper la comprobación de tipos.** Los ficheros de la web no cumplen el `tsconfig`
del backend (importan sin extensión, por ejemplo): si los importas con un `import` estático, `npm run typecheck`
los recorre y falla. Cárgalos siempre con `import()` dinámico desde una ruta calculada
(`await import(pathToFileURL(path.join(REPO_ROOT, "src/content/events.ts")).href)`), que `tsc` no sigue, y valida
con zod lo que llega antes de usarlo. Lo mismo en el comprobador, en la paridad y en las pruebas que comparan con
la web. La web necesita sus dependencias instaladas (`node_modules` de la raíz, que ya están): si faltan, el
script lo dice con claridad.

**`events.json`**: las noches **reales**: las entradas de `EVENTS` cuyo cartel empieza por `/media/fotos/`
(tienen que salir 5; si no, el script falla). Ordenadas por fecha ascendente.

```jsonc
[
  {
    "slug": "barullo-18-07-2025",
    "title": "Barullo 18·07",
    "tagline": null,
    "kind": "club",
    "startsAtLocal": "2025-07-18T23:59",   // hora local SIN zona, leída con los métodos locales del Date
    "endsAtLocal": "2025-07-19T05:30",
    "room": "Kingston Club · Vigo",
    "rama": null,
    "status": "anunciado",
    "minAge": 18,
    "priceFrom": null, "ticketUrl": null, "ticketProvider": null,
    "featured": false,
    "description": ["Fotos de Irene. Cabina con alfombra, humo y el neón de Barullo al fondo."],
    "lineup": [{ "name": "Barullo Club", "role": null, "isHeadliner": true }],
    "genres": ["Urbano", "Club"],
    "flyer": { "file": "fotos/2025-07-18/01.jpg", "alt": "DJ en la cabina bajo el neón rojo de Barullo" },
    "gallery": ["fotos/2025-07-18/01.jpg", "fotos/2025-07-18/02.jpg"]   // en el orden EXACTO de `gallery`
  }
]
```

Las rutas de imagen pierden el `/media/` inicial: `fotos/<fecha>/<NN>.jpg` es ya la clave de almacenamiento.

**`site.json`**: `{ "settings": {…}, "socials": [...], "hours": [...], "nav": {…} }`.

- `settings`: los campos planos de la tabla `SiteSettings` sacados de `SITE` (`address.street` → `street`,
  `geo.lat` → `lat`…), más `taxId: null`, `registryInfo: null`, `priceRange` (de `src/lib/seo.tsx`) y `orgImage`
  (la clave de la imagen que usa `seo.tsx`: `fotos/2025-09-05/01.jpg`).
- `socials`: las 6 de `SITE.socials`, en su orden, con `network`, `url` y `label` (el nombre que muestran
  `Header.tsx` y `Footer.tsx`; para la que no salga en ninguno de los dos, su nombre propio).
- `hours`: una entrada por día (`weekday`, `opens`, `closes`), desplegando `SITE.openingHours`: 3.
- `nav`: los cinco menús. `header` de `NAV` (4); `footer-noches`, `footer-club` y `footer-legal` de `FOOTER_NAV`
  (3, 4 y 4 **más** «Créditos de fotos», que añade `Footer.tsx`: 5); `links` de `ENLACES` (4, con `desc` como
  `description`). En total, 20 enlaces.

Lo que no se puede importar (`ENLACES`, el enlace de créditos, las etiquetas de las redes, `priceRange`, la imagen
del club) se **transcribe** en un fichero de constantes dentro de `seed/extract/`, cada una con la ruta y la línea
de su origen, y el comprobador de §1.3 verifica que cada literal sigue estando en ese origen.

**`faq.json`**: `[{ "group": "entradas", "question": "…", "answer": "…" }]`: las 8 de `FAQ_ENTRADAS` y las 3 de
`FAQ_PRIVADOS` (grupo `propon`), en su orden.

### 1.2 Transcripción a mano

**`legal.json`**: los 5 documentos de `LEGAL_DOCS`, con cada `${SITE.x}` cambiado por su marcador.

```jsonc
[{ "slug": "aviso-legal", "title": "Aviso legal", "description": "… de {{site.legalName}}.",
   "updatedOn": "2026-10-20",
   "sections": [{ "heading": "Titular del sitio web", "body": ["párrafo", "párrafo"] }] }]
```

- Marcadores admitidos: los de `SITE_MARKERS` (`src/domain/lists.ts`). `SITE.address.street` es `{{site.street}}`,
  `SITE.address.city` y `SITE.city` son `{{site.city}}`, y así.
- La línea `CIF: [PENDIENTE].` se guarda como `CIF: {{site.taxId}}.`: un valor vacío se resuelve como
  `[PENDIENTE]`, así que el texto de hoy no cambia y mañana se rellena solo. Los demás `[PENDIENTE: …]` se dejan
  literales.
- En `creditos`, la sección «Wikimedia Commons» (que hoy se calcula desde `credits.json`) se guarda con su
  encabezado y con el cuerpo `["{{media.credits}}"]`: la API la calcula con las imágenes que tengan licencia.
- El orden de los documentos es el de `LEGAL_DOCS` (`aviso-legal`, `privacidad`, `cookies`, `admision`,
  `creditos`): la API los lista por `id`.

**`pages.json`**: las 10 páginas y sus bloques según el registro (`src/domain/blocks.ts`) y plan §9.

```jsonc
[{ "key": "club",
   "seoTitle": "…", "seoDescription": "…", "ogTitle": "…", "ogDescription": null,
   "heroEyebrow": "…", "heroTitle": "…", "heroLead": "…",
   "heroLeadLang": "gl", "heroAlt": "…",              // lo que no exista o dependa de datos: null
   "blocks": {
     "frase": [{ "text": "Música feita para conectar coa *pista*.", "lang": "gl" }],
     "valores": [{ "title": "…", "text": "…" }],
     "carrete": [{ "media": "fotos/2025-09-05/07.jpg", "title": "La pista" }],
     "manifiesto": [{ "text": "párrafo 1\n\npárrafo 2\n\n…", "lang": "gl" }],
     "puentes": [{ "title": "Agenda", "href": "/agenda", "media": "fotos/2025-10-10/19.jpg" }],
     "secciones": [{ "key": "del-manifiesto", "eyebrow": "Del manifiesto", "title": null, "text": null }]
   } }]
```

- Un bloque con imagen la nombra por su clave (`"media": "fotos/…"`); la siembra la cambia por el `mediaId`.
- Sigue las notas de plan §9 una a una: lo que depende de datos se deja vacío; donde el código interpola `SITE` se
  guarda el texto ya resuelto; las `vias` de contacto `booking` y `general` llevan `key` y dejan `href` y
  `ctaLabel` vacíos, y la vía `propon` sí lleva su enlace y su texto; los títulos van en una línea; **el
  manifiesto no se traduce ni se reescribe**; la palabra destacada de la `frase` va entre asteriscos.
- `secciones`: los encabezados con peso editorial de cada página. Las claves de `/club` son las de plan §9. En el
  resto, la clave es `slugify` del título de la sección (o del antetítulo, si no tiene título).
- `ogTitle` y `ogDescription`: solo cuando el `openGraph` de la página define un título o una descripción propios
  con un literal (por ejemplo `entradas/page.tsx:19`, `club/page.tsx:25` y `agenda/page.tsx:26`). Si no los define,
  `null`.
- En `global`, además de `propon-cta` y `newsletter`, va en `secciones` con la clave `menu-movil` la frase del menú
  móvil (`src/components/layout/Header.tsx:154`), con `SITE.minAge` ya resuelto.
- La página `propon` es `src/app/eventos-privados/page.tsx`.

**`photo-meta.json`**: lo que hoy está repartido por la web sobre fotos concretas.

```jsonc
{
  "covers": { "barullo-07-11-2025": "fotos/2025-11-07/01.jpg" },          // de COVERS, galeria/page.tsx
  "photos": [
    { "file": "fotos/2025-11-07/01.jpg", "focus": { "x": 50, "y": 40 }, "from": "src/app/galeria/page.tsx COVERS" },
    { "file": "fotos/2025-09-05/07.jpg", "alt": "Chica bailando con el brazo en alto en la pista llena", "from": "src/app/club/page.tsx REEL" }
  ]
}
```

`pos: "52% 50%"` es `focus: { x: 52, y: 50 }`. Orígenes: `COVERS` (`galeria/page.tsx`), `REEL` y las dos tarjetas
de `puentes` (`club/page.tsx`). Los textos alternativos de los carteles ya vienen en `events.json`. **Ninguna foto
puede recibir dos textos alternativos distintos ni dos focos distintos**: la siembra lo comprueba y falla si pasa.

**`venues.json`**: `[{ "slug": "kingston-club", "name": "Kingston Club", "city": "Vigo", "region": "Pontevedra", "country": "ES" }]`.
Sin dirección (el usuario no la ha confirmado). Las 5 noches reales apuntan a esta sala.

### 1.3 Comprobador de lo transcrito: `seed/verify/content.ts`

`npm run verify:content` sale con código 0 si todo coincide y 1 si no, con un informe legible. También exporta su
lógica como funciones, para las pruebas.

- **Páginas**: cada texto de `pages.json` aparece **literalmente** en su fichero de origen (la lista de ficheros de
  origen de cada página está escrita en el comprobador). Al comparar se compactan los espacios y saltos de línea de
  los dos lados (JSX parte las líneas). Las **excepciones** (plan §9: títulos unidos en una línea, textos con
  `SITE` ya resuelto, los asteriscos de la `frase`, comillas o entidades de JSX) se declaran una a una en una lista
  dentro del comprobador, cada una con su motivo, y el informe las enumera. Una excepción no declarada es un fallo.
- **Legales**: `legal.json`, con los marcadores sustituidos por los valores de `site.json` (vacío →
  `[PENDIENTE]`), es **idéntico, letra a letra**, a `LEGAL_DOCS` importado de la web: `slug`, `title`,
  `description`, fecha y cada párrafo de cada sección. La sección `{{media.credits}}` se compara solo por su
  encabezado.
- **Constantes transcritas** de §1.1 y `photo-meta.json`: cada literal está en el fichero que cita.

### 1.4 Datos de demostración (`seed/data/demo/`)

- **`events.json`**: las 13 noches de `EVENTS` que no son reales (`events.ts:149-450`), con la misma forma que
  §1.1 pero con **la regla de la fecha en vez de la fecha**, porque son relativas a hoy:

  ```jsonc
  "starts": { "anchor": "friday", "weeks": 0, "days": 0, "time": "23:59" },
  "ends":   { "anchor": "friday", "weeks": 0, "days": 1, "time": "06:30" }
  ```

  El día es «el próximo viernes después de hoy» (`nextFriday` de `date-fns`: si hoy es viernes, el de la semana que
  viene) más `weeks` semanas y `days` días; el jueves es `days: -1` y el sábado `days: 1`. `"anchor": "nye"` es el
  31 de diciembre del año en curso. «Hoy» es el día local en `config.siteTz`.
- **Error conocido del origen**: `ruido-blanco-live` cierra antes de abrir (`events.ts:180-181`). En el JSON el
  cierre pasa a las 03:00 del día siguiente. Es la única fecha que no coincide con `events.ts`.
- **`artists.json`**: los 4 residentes de `residents.ts` (`since` → `residentSince`, `photo` como clave y `alt`).
- **`media.json`**: las 28 imágenes de `public/media/demo/` (15) y `public/media/demo/commons/` (13), con su clave
  (`demo/<nombre>.jpg`, `demo/commons/<nombre>.jpg`), su texto alternativo si algún origen lo da, y sus créditos:
  las 13 de Commons llevan `creditTitle`, `author`, `license` y `sourceUrl` de `credits.json` (en el orden de ese
  fichero); las 15 restantes, **sin licencia** (no hay datos por imagen).

## 2. La siembra (`seed/seed.ts` y `seed/lib/`)

```ts
// seed/lib/run.ts
export type SeedOptions = {
  db: Db; config: Config; now: Date;
  force?: boolean;       // vaciar el contenido y volver a cargarlo
  demo?: boolean;        // cargar además la demostración
  copyFiles?: boolean;   // por defecto true; las pruebas que no miran ficheros lo ponen a false
  log?: (line: string) => void;
};
export type SeedResult = { counts: Record<string, number>; createdAdmin: boolean };
export function runSeed(options: SeedOptions): Promise<SeedResult>;
export function removeDemo(options: { db: Db; config: Config; log?: (line: string) => void }): Promise<void>;
```

`npm run db:seed -- [--force] [--demo] [--remove-demo]`. `SEED_DEMO=1` equivale a `--demo`. Carga la
configuración, abre la base, llama a `runSeed` (o a `removeDemo`), muestra los recuentos por tabla y cierra.

1. **No pisa datos.** «Contenido» son las tablas que la siembra llena: `Event`, `Performance`, `Genre`,
   `EventGenre`, `Artist`, `Venue`, `Media`, `Photo`, `SiteSettings`, `SocialLink`, `OpeningHours`, `NavLink`,
   `Page`, `PageBlock`, `Faq`, `LegalDoc`, `LegalSection`. Si alguna tiene filas y no se pasa `force`, la siembra
   **se niega** (error claro, código 1) y no cambia nada.
2. **Forzada**, vacía esas tablas (en orden inverso de dependencias) y vuelve a cargar. **Nunca toca** `User`,
   `Session`, `Subscriber`, `ContactMessage` ni `BookingRequest`. Con `NODE_ENV=production`, `force` se niega.
3. **Repetible y determinista.** Todas las filas se insertan con **`id` explícito** (1, 2, 3… en el orden de los
   JSON: las imágenes por fecha de carpeta y número; las noches por fecha ascendente) y con `createdAt` y
   `updatedAt` iguales a una constante `SEED_EPOCH` (`2026-11-24T00:00:00.000Z`). Sembrar dos veces, forzando, deja
   la base **idéntica fila a fila**.
4. **Todo o nada**: las escrituras en la base van en una transacción. La copia de ficheros, la medición de las
   imágenes y toda la validación se hacen **antes** de abrirla: dentro solo hay escrituras. Por defecto una
   transacción de Prisma caduca a los 5 s: dale margen (`{ timeout: 60_000, maxWait: 10_000 }` a la siembra y diez
   minutos a `importData`). Dentro de la transacción, todo por `tx` (léelo en `reference/prisma7.md`). La siembra,
   `data:import` y `db:reset` se lanzan **con el servidor parado**: dilo en el mensaje de ayuda de cada orden.
5. **Validación antes de escribir**: cada texto pasa por su clase (`src/lib/text.ts`), cada valor cerrado por su
   lista (`src/domain/lists.ts`) y cada grupo de bloques por `validateBlocks`. Un dato que la API rechazaría hace
   fallar la siembra con un mensaje que dice qué fichero y qué elemento.
6. **Imágenes** (plan §7 y §8.2). Para cada foto de las galerías y carteles de `events.json`:
   - copia `public/media/fotos/<fecha>/<NN>.jpg` a `config.uploadsDir/fotos/<fecha>/<NN>.jpg` (ya lleva marca de
     agua) y `media-originales/fotos/<fecha>/<NN>.jpg` a `config.originalsDir/fotos/<fecha>/<NN>.jpg`. Si el
     destino ya existe con el mismo tamaño, no se vuelve a copiar;
   - crea su fila `Media`: `kind` `foto`, `hasWatermark` verdadero, `storageKey` y `originalKey`
     `fotos/<fecha>/<NN>.jpg`, `mime` `image/jpeg`, anchura y altura **medidas con `sharp`** del fichero público
     (no de `photo-sizes.json`), `bytes` del fichero público, `sha256` del original (del público si no hay
     original, y entonces `originalKey` es `null`), y `alt` y foco de `events.json` y `photo-meta.json`.
   - Tienen que salir 84. Con `copyFiles: false` se mide y se calcula igual, leyendo del origen, pero no se copia.
7. **Noches**: `startsAt` y `endsAt` con `parseDateTime(…, config.siteTz)` (no dependen del reloj ni de la zona
   del equipo); `venueId` de Kingston Club; `flyerId` de su cartel; `coverId` de `photo-meta.json`;
   `galleryPublished` verdadero; `publishedAt` = `startsAt` menos 7 días; una `Performance` por línea, sin artista;
   géneros con su `slug` (`slugify`) y `EventGenre` en orden; una `Photo` por foto de la galería, en su orden.
8. **Sitio**: `SiteSettings` con `id` 1 y `orgImageId` de su imagen; redes, horario y menús con `position` en el
   orden del JSON. **Páginas**: las 10, y sus bloques con `position` por grupo. **FAQ** y **legales**, igual.
9. **Primer usuario**: si no hay ningún usuario y la configuración trae `seed.adminEmail` y `seed.adminPassword`,
   crea ese usuario con rol `admin` (`createUser` de `src/auth/users.data.ts`). Si la contraseña no cumple el
   mínimo, la siembra falla diciéndolo. Nunca muestra la contraseña.
10. **Demostración** (`demo`): además, las 28 imágenes (copiadas a `uploads/demo/…`, `kind` `imagen`, sin marca y
    sin original), los 4 residentes y las 13 noches, publicadas (`publishedAt` = `now`), con sus fechas calculadas
    desde `now`. Sus `id` empiezan en **9001** en cada tabla, para no mover los de los datos reales. Una línea de
    line-up cuyo nombre coincide con un residente se enlaza con él.
11. **`removeDemo`**: borra las noches, los artistas y las imágenes de demostración **por sus claves** (slugs y
    `storageKey`), los géneros que solo usaban ellas y los ficheros de `uploads/demo/`. No toca nada real.

## 3. Volcado y restauración (`seed/lib/dump.ts`)

```ts
export type Dump = { format: "barullo-dump"; version: 1; exportedAt: string; tables: string[]; data: Record<string, Record<string, unknown>[]> };
export function exportData(db: Db, now: Date): Promise<Dump>;
export function importData(db: Db, dump: Dump): Promise<void>;
```

- **Todas** las tablas del esquema (las 22, también usuarios, sesiones y buzón), en **orden de dependencias**
  (una tabla después de aquellas a las que apunta). El orden y los campos de cada tabla se sacan leyendo
  `prisma/schema.prisma`, no de una lista escrita a mano: una tabla nueva entra sola.
- Cada fila con todos sus campos escalares; las fechas, como texto ISO en UTC; filas por `id` ascendente.
- `importData` exige una base **vacía** (si alguna tabla tiene filas, se niega y no escribe nada), conserva los
  identificadores, convierte las fechas de vuelta y lo hace todo en una transacción, por lotes.
- Rechaza un fichero que no tenga ese `format` y esa `version`, o que traiga una tabla que el esquema no tiene.
- No incluyen los ficheros de `uploads/` ni de `originals/` (se copian aparte).
- `npm run data:export -- [--out <fichero>]` (por defecto `<dataDir>/dumps/barullo-<AAAAMMDD-HHMMSS>.json`) y
  `npm run data:import -- --file <fichero>`. Sin SQL a mano y sin nada exclusivo de SQLite: es el puente a MySQL.

## 4. Comprobador de paridad (`seed/verify/parity.ts`)

`npm run verify:parity -- --url http://127.0.0.1:<puerto> [--demo]`. Hace peticiones HTTP a un servidor ya sembrado
y compara con los datos de origen. Muestra una línea por comprobación (✓ o ✗ con lo esperado y lo recibido) y sale
con 1 si alguna falla. Como mínimo:

- `GET /api/v1/events?scope=past`: las 5 noches reales, con sus slugs, de la más reciente a la más antigua.
- `GET /api/v1/events?scope=upcoming`: vacío sin `--demo`; 13 con `--demo`.
- Por cada noche real, `GET /api/v1/events/<slug>`: título, sala, géneros, line-up, descripción; `date` y
  `endDate` iguales a los instantes de plan §8.3; `startsAtLocal` igual al de `events.json`; `gallery` con el
  número de fotos (22, 14, 20, 20, 8) y el **orden exacto** del JSON; cada foto con anchura y altura; la portada de
  `photo-meta.json`.
- `GET /api/v1/albums` (5) y `GET /api/v1/albums/barullo-10-10-2025`: 20 fotos que empiezan por la 03, la 07 y la
  01, con la 17 de portada.
- `GET /api/v1/site`: igual, clave a clave, que `SITE` importado de la web (las claves que `SITE` tiene), 6 redes,
  horario en dos grupos, 20 enlaces de menú repartidos 4, 3, 4, 5 y 4.
- `GET /api/v1/faq?group=entradas` (8) y `?group=propon` (3), con los textos de `faq.ts`.
- `GET /api/v1/legal/<slug>` de los 5: idéntico a `LEGAL_DOCS` (con `--demo`, también la sección de créditos; sin
  `--demo`, esa sección no sale).
- `GET /api/v1/pages/club`: 5 párrafos de manifiesto iguales a los del origen, 4 valores, 8 fotos de carrete con su
  pie y su imagen; y las otras 9 páginas responden con los grupos de `pages.json`.
- Una foto de `/uploads/` responde 200 con tipo `image/jpeg`.
- Con `--demo`: `GET /api/v1/events/months` da los meses con sus recuentos, y suman 13.

Las rutas de la API todavía no existen mientras trabajas: escribe el comprobador contra las fichas 2A y 2B y
pruébalo en lo que puedas (su lógica de comparación, con respuestas de ejemplo construidas en la prueba). En el
informe, di qué comprobaciones quedan pendientes de pasarse contra el servidor de verdad.

## 5. Pruebas (`test/seed/`)

Usa `createTestApp` para tener una base vacía y llama a `runSeed`, `exportData` e `importData` directamente (no
como procesos). Solo una prueba copia ficheros de verdad; las demás, `copyFiles: false`.

## 6. Criterios de aceptación

1. Sobre una base vacía, la siembra deja exactamente lo de plan §8.3: los recuentos de cada tabla (5 noches, 5
   actuaciones, 2 géneros y 10 enlaces de género, 1 sala, 84 imágenes, 84 fotos repartidas 22, 14, 20, 20 y 8,
   1 fila de ajustes, 6 redes, 3 días, 20 enlaces de menú repartidos 4 + 3 + 4 + 5 + 4, 10 páginas, 11 preguntas,
   5 legales), los cinco pares de instantes de §8.3 y el orden de las galerías (`barullo-10-10-2025` empieza por
   03, 07, 01; `barullo-05-09-2025` por 03, 07, 09; `barullo-07-11-2025` por 02, 01).
2. Cada texto de `pages.json` aparece literalmente en su fichero de origen. El comprobador lo demuestra y lista
   las excepciones declaradas.
3. Los legales, con los marcadores sustituidos por los valores de `SITE`, son idénticos a `LEGAL_DOCS`.
4. Sobre una base con contenido, la siembra se niega y no cambia nada. Forzada dos veces, el volcado de la base es
   idéntico las dos veces (comparación profunda de `exportData(...).data`).
5. Con `demo` aparecen 13 noches futuras cuyas fechas coinciden con las de `events.ts` evaluado en ese momento
   (salvo `ruido-blanco-live`): la prueba importa `src/content/events.ts` de la web y compara la hora local de cada
   una. `removeDemo` las quita y deja los datos reales idénticos a como estaban antes de cargar la demostración.
6. Volcar, importar en una base vacía y volver a volcar da los mismos datos, fila a fila, con usuarios, una sesión
   y entradas de buzón incluidas. Importar sobre una base con filas se niega.
7. Los ficheros JSON están en UTF-8 sin BOM (el primer byte no es `EF`) y «Nëro» se lee bien.
8. La siembra forzada no borra usuarios, sesiones ni buzón.
9. Con `seed.adminEmail` y `seed.adminPassword` se crea el primer usuario `admin`; si ya hay alguno, no.
10. Con ficheros: tras sembrar, `uploads/fotos/2025-11-07/01.jpg` y `originals/fotos/2025-11-07/01.jpg` existen y
    son iguales, byte a byte, a sus orígenes; sembrar otra vez no los vuelve a copiar.
11. Las anchuras y alturas guardadas son las reales de cada fichero (compara una muestra con `sharp`), y el lado
    largo de las 84 es 1600.
12. Una foto con dos focos o dos textos alternativos distintos en los datos hace fallar la siembra (pruébalo con
    datos alterados en memoria, no editando los JSON).
13. `npm run content:export` vuelve a generar `events.json`, `site.json` y `faq.json` idénticos a los entregados.
14. `npm test -- test/seed` sin fallos, `npm test -- test/arch` sin fallos, y ningún error de tipos en tus
    ficheros.

## 7. Qué debe traer el informe

Además de lo que pide la skill del encargo: los recuentos reales por tabla tras sembrar (con y sin demostración),
incluido el desglose de `PageBlock` por página y grupo; la lista de excepciones de la verificación literal, con su
motivo; la lista de comprobaciones de paridad que quedan pendientes de que existan las rutas de A y B; cuánto
tarda la siembra con y sin copia de ficheros; y las dudas.
