# Lo común: firmas

Lo que ya existe y hay que usar en lugar de volver a escribirlo. Las firmas están copiadas del código; si alguna
no coincide, manda el código y hay que corregir esta página. Las importaciones llevan la extensión `.ts`.

## Rutas y entorno

```ts
// src/paths.ts
export const BACKEND_ROOT: string; // carpeta backend/, absoluta
export const REPO_ROOT: string;    // la raíz del repo (la web): solo para leer orígenes desde seed/ y pruebas
```

`src/env.ts` es un módulo de efecto que carga `backend/.env` (sin pisar lo que ya haya en el entorno). Solo lo
importan `src/server.ts`, `prisma7.config.ts` y los scripts.

## Configuración (`src/config.ts`)

```ts
export type Config = {
  env: "development" | "production" | "test";
  isProduction: boolean;
  host: string;
  port: number;
  dataDir: string;       // absolutas las cuatro
  uploadsDir: string;    // <dataDir>/uploads   (público: se sirve en /uploads/)
  originalsDir: string;  // <dataDir>/originals (privado: nunca se sirve)
  tmpDir: string;        // <dataDir>/tmp
  databaseUrl: string;   // file:<ruta absoluta>
  publicBaseUrl: string; // sin barra final
  siteTz: string;        // "Europe/Madrid"
  corsOrigins: string[];
  trustProxy: string[];
  sessionTtlDays: number;
  ipHashSecret: string;
  uploadMaxBytes: number;
  mediaMaxEdge: number;
  docsEnabled: boolean;
  revalidateUrl: string | null;
  revalidateSecret: string | null;
  logLevel: "fatal" | "error" | "warn" | "info" | "debug" | "trace" | "silent";
  seed: { adminEmail: string | null; adminPassword: string | null; demo: boolean };
};
export function loadConfig(env?: NodeJS.ProcessEnv): Config;
```

Es el único sitio que lee `process.env`. En una ruta la configuración es `app.config`; en la capa de datos,
`ctx.config`. Un script la obtiene con `loadConfig()` después de importar `src/env.ts`.

## Base de datos (`src/db/index.ts`)

```ts
export type Db;       // el cliente de Prisma
export type Tx;       // el cliente dentro de una transacción
export type DbOrTx = Db | Tx;
export { Prisma };    // espacio de nombres con los tipos: Prisma.EventInclude, Prisma.EventGetPayload<…>
export type { Artist, BookingRequest, ContactMessage, Event, EventGenre, Faq, Genre, LegalDoc, LegalSection,
  Media, NavLink, OpeningHours, Page, PageBlock, Performance, Photo, Session, SiteSettings, SocialLink,
  Subscriber, User, Venue };

export function openDatabase(databaseUrl: string, options?: { fileMustExist?: boolean }): Promise<Db>;
export function closeDatabase(db: Db): Promise<void>;        // definitivo: después, toda consulta falla
export function pingDatabase(db: Db): Promise<boolean>;
export function isUniqueViolation(error: unknown): boolean;      // P2002
export function isRecordNotFound(error: unknown): boolean;       // P2025
export function isForeignKeyViolation(error: unknown): boolean;  // P2003
export function deployMigrations(databaseUrl: string, options?: { silent?: boolean }): void;
export function resolveDataDir(env: NodeJS.ProcessEnv): string;
export function resolveDatabaseUrl(env: NodeJS.ProcessEnv): string;
export function sqliteFilePath(databaseUrl: string): string;
```

Es lo único de `src/db/` que importa el resto. Un módulo no abre ni cierra la base: usa `ctx.db`. Un script la
abre con `openDatabase(config.databaseUrl)` y la cierra con `closeDatabase` antes de salir.

## Aplicación (`src/app.ts`)

```ts
export type BuildOptions = {
  config: Config;
  db?: Db;                                   // si no viene, la abre y la cierra la aplicación
  now?: () => Date;                          // reloj inyectable
  fetch?: typeof fetch;                      // para el aviso de cambios
  logStream?: { write(msg: string): void };
};
export function buildApp(options: BuildOptions): Promise<FastifyInstance>; // sin ready() y sin escuchar
```

Lo que la instancia lleva decorado (tipos en `src/types/fastify.d.ts`):

| Decorador | Qué es |
|---|---|
| `app.config` | La configuración |
| `app.db` | El cliente de la base. Las rutas no lo usan: se lo pasan a la capa de datos con `ctxOf(app)` |
| `app.now()` | El instante actual. Lo único que se usa para saber qué hora es |
| `app.notifyChange(...tags)` | Aviso de cambios a la web. No espera ni lanza |

## Contexto de la capa de datos (`src/lib/context.ts`)

```ts
export type Ctx = { db: Db; config: Config; now: Date };
export function ctxOf(app: FastifyInstance): Ctx; // `now` se captura en el momento de llamar: una vez por petición
```

## Errores (`src/lib/errors.ts`, `src/lib/error-handler.ts`)

```ts
export type ErrorCode = "validation_error" | "unauthorized" | "forbidden" | "not_found" | "conflict"
  | "payload_too_large" | "unsupported_media_type" | "rate_limited" | "internal_error";
export type FieldErrors = Record<string, string[]>; // clave: ruta del campo con puntos ("lineup.0.name")
export class AppError extends Error { readonly status: number; readonly code: ErrorCode; readonly fields?: FieldErrors }

export const errors: {
  validation(message?: string, fields?: FieldErrors): AppError; // 400
  field(field: string, message: string): AppError;              // 400 con un solo campo
  unauthorized(message?: string): AppError;                     // 401
  forbidden(message?: string): AppError;                        // 403
  notFound(message?: string): AppError;                         // 404
  conflict(message: string): AppError;                          // 409
  payloadTooLarge(message?: string): AppError;                  // 413
  unsupportedMediaType(message?: string): AppError;             // 415
  rateLimited(message?: string): AppError;                      // 429
};

/** Mensajes por campo de un error de validación de esquema (p. ej. request.validationError). Si no lo es, {}. */
export function fieldErrorsOf(error: unknown): FieldErrors;
```

Se lanzan (`throw errors.notFound("Esa noche no existe.")`); el manejador común los convierte en
`{ error: { code, message, fields? } }`. Cualquier otro error que escape da un 500 genérico. Un error de un
complemento con estado 400, 401, 403, 404, 413, 415 o 429 sale con el código equivalente; **cualquier otro estado
(por ejemplo el 406 de `@fastify/multipart` cuando el cuerpo no es `multipart`) sale como 500**: hay que atraparlo
y lanzar el error de la API que toque.

## HTTP (`src/lib/http.ts`)

```ts
export const API_PREFIX = "/api/v1";
export const ADMIN_PREFIX = "/api/v1/admin";
export const errorSchema;                                   // zod de { error: { code, message, fields? } }
export function errorResponses(...statuses: number[]);      // { 400: errorSchema, 404: errorSchema }
export function publicCache(reply: FastifyReply, seconds: number): void; // Cache-Control: public, max-age=…
```

## Aviso de cambios (`src/lib/revalidate.ts`)

```ts
export type ChangeTag = "events" | "albums" | "site" | "pages" | "faq" | "legal";
export type Notifier = (...tags: ChangeTag[]) => void;
```

En una ruta: `app.notifyChange("events", "albums")`, después de que la escritura haya ido bien. Sin
`REVALIDATE_URL` no hace nada.

## Textos (`src/lib/text.ts`)

Validadores de **entrada**. Todos normalizan antes de validar (extremos, `\r\n` → `\n`, Unicode NFC) y dan un solo
mensaje por campo, en castellano.

```ts
export const TEXT_LIMITS = { short: 191, url: 2048, long: 20_000 } as const;
export function normalizeText(value: string): string;

export function zShort(options?: { min?: number; max?: number }): z.ZodType<string>; // una línea; 1 a 191 por defecto
export function zLong(options?: { min?: number; max?: number }): z.ZodType<string>;  // varias líneas; 1 a 20 000
export function zUrl(): z.ZodType<string>;                 // http(s):// absoluta, hasta 2048
export function zHref(): z.ZodType<string>;                // http(s), mailto:, tel: o ruta interna que empieza por /
export function zEmail(message?: string): z.ZodType<string>; // recortado y en minúsculas, hasta 191
export function zSlug(): z.ZodType<string>;                // ^[a-z0-9]+(-[a-z0-9]+)*$, hasta 100

/** Opcional: ausente es `undefined` («no tocar»); `null` o vacío salen como `null` («vaciar»). */
export function zNullable<T extends z.ZodType<string>>(schema: T): z.ZodType<string | null | undefined>;

export function toParagraphs(text: string | null | undefined): string[];  // parte por líneas en blanco
export function fromParagraphs(paragraphs: readonly string[]): string;    // une con una línea en blanco
export function zParagraphs(options?: { maxItems?: number; max?: number }): z.ZodType<string[]>; // total unido ≤ 20 000
```

Un texto largo se guarda con `fromParagraphs` y se devuelve con `toParagraphs`. `zParagraphs` rechaza un párrafo
vacío o con una línea en blanco dentro. Al guardar un campo que viene de `zNullable`: `undefined` no se pasa a
Prisma, `null` sí.

## Slugs (`src/lib/slug.ts`)

```ts
export function slugify(text: string, maxLength?: number): string; // "Héctor Oaks" → "hector-oaks"; puede dar ""
export function uniqueSlug(base: string, isTaken: (slug: string) => Promise<boolean>): Promise<string>; // base, base-2, base-3…
```

`uniqueSlug` lanza con una base vacía: `slugify(title) || "noche"`.

## Paginación y colecciones (`src/lib/pagination.ts`)

```ts
export const paginationQuery;  // z.object({ page ≥ 1 (por defecto 1), pageSize 1–100 (por defecto 20) }); se amplía con .extend()
export type Pagination = { page: number; pageSize: number };
export function skipTake(pagination: Pagination): { skip: number; take: number };
export function listOf(item);  // z.object({ items: z.array(item) })
export function pageOf(item);  // z.object({ items, total, page, pageSize })
```

## Fechas (`src/lib/dates.ts`)

Ninguna depende de la zona del proceso. La zona es siempre `config.siteTz`.

```ts
export function parseDateTime(value: string, timeZone: string): Date; // con zona se respeta; sin zona es hora local de timeZone
export function zDateTime(timeZone: string): z.ZodType<Date, string>; // para un cuerpo: texto → Date
export function toLocalDateTime(instant: Date, timeZone: string): string; // "2025-11-07T23:59"
export function toLocalDay(instant: Date, timeZone: string): string;      // "2025-11-07"
export function monthKeyOf(instant: Date, timeZone: string): string;      // "2025-11"
export function monthRange(monthKey: string, timeZone: string): { start: Date; end: Date }; // start incluido, end excluido
export function isValidDay(value: string): boolean;       // "AAAA-MM-DD" y fecha real
export function isValidTime(value: string): boolean;      // "HH:MM"
export function isValidMonthKey(value: string): boolean;  // "AAAA-MM"
export function zDay(message?: string): z.ZodType<string>;
export function zTime(): z.ZodType<string>;
export function zMonthKey(): z.ZodType<string>;
```

`zDateTime` necesita la zona, así que el esquema de un cuerpo con fechas se construye dentro del complemento
(`zDateTime(app.config.siteTz)`), no como constante del módulo. Una hora local que no existe (cambio de hora de
marzo) se adelanta lo que dura el salto; una repetida (octubre) es la primera.

## Imágenes en las respuestas (`src/lib/media.ts`)

```ts
export const mediaSchema;      // z.object({ id, src, width, height, alt, focus: { x, y } })
export type MediaOut = z.infer<typeof mediaSchema>;
export const mediaSelect;      // lo mínimo que hay que seleccionar de Media: { id, storageKey, width, height, alt, focusX, focusY }
export type MediaRow = { id: number; storageKey: string; width: number; height: number; alt: string | null; focusX: number; focusY: number };
export function mediaUrl(storageKey: string, publicBaseUrl: string): string; // <base>/uploads/<clave codificada>
export function serializeMedia(row: MediaRow, publicBaseUrl: string): MediaOut; // alt nulo sale ""
export function serializeMediaOrNull(row: MediaRow | null | undefined, publicBaseUrl: string): MediaOut | null;
```

En un `include`: `flyer: { select: mediaSelect }`. En el serializador:
`serializeMediaOrNull(row.flyer, ctx.config.publicBaseUrl)`.

## Dominio (`src/domain/`)

**`lists.ts`**: las listas fijas. Cada una es una tupla `as const`, su tipo y su validador `z.enum`:

| Constante | Tipo | Validador |
|---|---|---|
| `EVENT_KINDS` | `EventKind` | `zEventKind` |
| `EVENT_STATUSES` | `EventStatus` | `zEventStatus` |
| `TICKET_PROVIDERS` | `TicketProvider` | `zTicketProvider` |
| `RAMA_IDS` | `RamaId` | `zRamaId` |
| `MEDIA_KINDS` | `MediaKind` | `zMediaKind` |
| `MENUS` | `Menu` | `zMenu` |
| `FAQ_GROUPS` | `FaqGroup` | `zFaqGroup` |
| `PAGE_KEYS` | `PageKey` | `zPageKey` |
| `WEEKDAYS` | `Weekday` | `zWeekday` |
| `SOCIAL_NETWORKS` | `SocialNetwork` | `zSocialNetwork` |
| `SUBSCRIBER_STATUSES` | `SubscriberStatus` | `zSubscriberStatus` |
| `MESSAGE_STATUSES` | `MessageStatus` | `zMessageStatus` |
| `BOOKING_STATUSES` | `BookingStatus` | `zBookingStatus` |
| `ROLES` | `Role` | `zRole` |

```ts
export const RAMAS: readonly { id: RamaId; name: string }[];        // Mix, Techno, Urbano, DnB · Afro
export const RESERVED_EVENT_SLUGS = ["months", "slugs"] as const;
export const SITE_MARKERS;   // objeto «marcador sin llaves → campo de SiteSettings»: { "site.name": "name", "site.email": "email", … }
export type SiteMarker = keyof typeof SITE_MARKERS;
export const MEDIA_CREDITS_MARKER = "media.credits";
export const DOMAIN_LISTS;   // las 14 listas con clave camelCase (eventKinds, ramas…), en arrays normales, listas para una respuesta
```

**`blocks.ts`**: el registro de bloques de página.

```ts
export type BlockField = "key" | "eyebrow" | "title" | "text" | "icon" | "mediaId" | "href" | "ctaLabel" | "lang";
export type BlockGroupSpec = { description: string; fields: readonly BlockField[]; required: readonly BlockField[]; min: number; max: number; uniqueKey?: boolean };
export type BlockData = { key: string | null; eyebrow: string | null; title: string | null; text: string | null; icon: string | null;
  mediaId: number | null; href: string | null; ctaLabel: string | null; lang: string | null };
export const BLOCK_REGISTRY: Readonly<Record<PageKey, Readonly<Record<string, BlockGroupSpec>>>>;
export function blockGroupSpec(pageKey: PageKey, group: string): BlockGroupSpec | null;
/** Valida y normaliza la lista entera de un grupo. Lanza 404 si la página no tiene ese grupo y 400 con `fields` ("items", "items.2.title") si algo no vale. */
export function validateBlocks(pageKey: PageKey, group: string, items: unknown): BlockData[];
```

`validateBlocks` es estricta: cada elemento solo puede traer los nueve campos de bloque (`id`, `position`, `media`
o `paragraphs` se rechazan), y los que el grupo no usa tienen que venir vacíos. Que `mediaId` exista lo comprueba
quien guarda. `fields` y `required` son `readonly` y `uniqueKey` solo está cuando es `true`: para devolverlos por
la API hay que copiarlos a un objeto normal.

## Acceso (`src/auth/index.ts`)

```ts
export const authPlugin;                                         // lo registra app.ts
export function currentUser(request: FastifyRequest): SessionUser; // el usuario de la sesión, o lanza 401
export type SessionUser = { id: number; email: string; name: string; role: Role };

// Decorado por el complemento:
request.user: SessionUser | null;
request.sessionId: number | null;
app.requireUser(request, reply): Promise<void>;   // ya va puesto en toda ruta bajo ADMIN_PREFIX
app.requireAdmin(request, reply): Promise<void>;  // onRequest: app.requireAdmin → 403 si el rol no es admin
app.adminRoutes: { method: string; url: string }[];
```

- **Toda ruta bajo `ADMIN_PREFIX` exige sesión sin que el módulo haga nada** (salvo `POST /auth/login`): el
  complemento le pone `requireUser` en `onRequest`, antes de leer el cuerpo, y la marca con `bearerAuth` en la
  documentación. Sin sesión válida, 401.
- Un módulo solo añade `onRequest: app.requireAdmin` donde haga falta rol `admin` (la guarda de sesión se pone
  delante sola, así que `request.user` ya está cuando se ejecuta).
- Para crear usuarios desde un script o desde la siembra: `createUser(db, { email, name, role, password })` de
  `src/auth/users.data.ts` (lanza `conflict` si el correo existe). La contraseña tiene que cumplir `zPassword()`
  de `src/auth/passwords.ts` (de 12 a 200 caracteres).

## Ayudantes de prueba (`test/helpers/`)

```ts
// auth.ts
export function createTestUser(db: Db, options?: { role?: Role; email?: string; name?: string; password?: string; isActive?: boolean }): Promise<{ user: SessionUser; password: string }>;
/** Crea usuario y sesión directamente en la base y devuelve la cabecera lista. Rol por defecto: editor. */
export function authHeader(t: TestApp, role?: Role): Promise<{ authorization: string }>;

// factories.ts: filas mínimas y válidas, con valores únicos. `overrides` manda sobre todo.
export function makeMedia(db: Db, overrides?: Partial<Prisma.MediaUncheckedCreateInput>): Promise<Media>;   // foto 1600×1067, clave test/<n>.jpg; NO crea fichero
export function makeVenue(db: Db, overrides?: Partial<Prisma.VenueUncheckedCreateInput>): Promise<Venue>;
export function makeArtist(db: Db, overrides?: Partial<Prisma.ArtistUncheckedCreateInput>): Promise<Artist>;
/** Publicada (publishedAt = startsAt − 7 días), club, anunciado, «Sala de pruebas», sin cartel. Un texto sin zona es hora de Madrid. Borrador: publishedAt: null. */
export function makeEvent(db: Db, input: { startsAt: Date | string; endsAt: Date | string } & Partial<Prisma.EventUncheckedCreateInput>): Promise<Event>;
export function addPhoto(db: Db, eventId: number, mediaId: number, position: number): Promise<Photo>;
```

Estos ficheros son compartidos: si a un módulo le falta una fábrica, la escribe en su propia carpeta de pruebas.

## Lo que un módulo necesita de otro (`src/lib/shared.data.ts`, `src/lib/db-errors.ts`)

Un módulo no importa de otro módulo. Lo que se cruza vive aquí:

```ts
// src/lib/shared.data.ts (capa de datos: puede usar Prisma)
export function touchEvents(tx: DbOrTx, where: Prisma.EventWhereInput, now: Date): Promise<void>; // mueve updatedAt de las noches (sitemap)
export function eventExists(db: DbOrTx, id: number): Promise<boolean>;
export function missingMediaIds(db: DbOrTx, ids: readonly number[]): Promise<Set<number>>;       // de ids, los que no son de ninguna imagen

// src/lib/db-errors.ts
export function orNotFound<T>(message: string, work: () => Promise<T>): Promise<T>; // P2025 → 404 con message
export function orConflict<T>(message: string, work: () => Promise<T>): Promise<T>; // P2002 → 409 con message

// src/lib/pagination.ts
export type PageResult<T> = { items: T[]; total: number; page: number; pageSize: number };
export function pageResult<T>(items: T[], total: number, pagination: Pagination): PageResult<T>;

// src/domain/lists.ts
export function isOneOf<T extends string>(values: readonly T[], value: string): value is T;
export function storedValue<T extends string>(values: readonly T[], value: string, where: string): T; // valor guardado fuera de su lista → Error (500)

// src/lib/schemas.ts
export const MAX_INT = 2_147_483_647;
export function zId(): z.ZodType<number>;        // identificador en un cuerpo
export function zIdParam(): z.ZodType<number>;   // en la URL o en la consulta: solo dígitos
export const idParams;                           // z.object({ id: zIdParam() })
export function zInteger(options?: { min?: number; max?: number }): z.ZodType<number>;
export function zSwitch(): z.ZodType<boolean>;   // "1" | "0" en una consulta
export const noContent;                          // respuesta 204
export const isoInstant;                         // instante ISO, para salidas

// src/lib/text.ts
export function truncateText(value: string | null | undefined, max?: number): string | null;
```

Toda escritura que cambie la ficha pública de una noche (su álbum, un artista de su line-up, su sala) llama a
`touchEvents` dentro de su transacción. Los marcadores de los textos legales (`findMarkers`, `resolveMarkers`,
`assertLegalMarkers`, `formatCreditLine`) están en `src/domain/markers.ts`. En `seed/` y `scripts/`, `messageOf` y
`fail` salen de `seed/lib/cli.ts`.
