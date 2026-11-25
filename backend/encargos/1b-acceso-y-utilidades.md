# Ficha 1b: acceso y utilidades

Eres un subagente del backend de Barullo. Esta ficha es tu encargo completo. Las decisiones de diseño ya están
tomadas: cúmplelas tal cual. Antes de escribir nada:

1. Carga la skill `barullo-backend-encargo` (protocolo e informe) y la skill `barullo-backend` (convenciones), con
   **todas** sus referencias (`prisma7.md`, `utilidades.md`, `modulo.md`, `pruebas.md`).
2. Lee de `backend/plan.md`: §4.3, §5.2, §5.3 (Acceso), §6.5, §9 y §11.
3. Abre y lee enteros los ficheros que vas a usar y que ya existen: `src/app.ts`, `src/config.ts`,
   `src/db/index.ts`, `src/lib/errors.ts`, `src/lib/http.ts`, `src/lib/context.ts`, `src/lib/error-handler.ts`,
   `src/auth/index.ts` (vacío: lo llenas tú), `test/helpers/app.ts` y `prisma/schema.prisma`.

## 0. Qué te pertenece

| Carpeta o fichero | Qué va |
|---|---|
| `src/lib/text.ts`, `slug.ts`, `pagination.ts`, `dates.ts`, `media.ts` | Utilidades comunes (ficheros nuevos) |
| `src/domain/` | Listas fijas y registro de bloques |
| `src/auth/` | Contraseñas, tokens, sesiones, guardas y rutas de acceso |
| `scripts/user.ts` | Gestión de usuarios por línea de órdenes |
| `test/helpers/auth.ts`, `test/helpers/factories.ts` | Ayudantes de prueba (ficheros nuevos) |
| `test/lib/`, `test/domain/`, `test/auth/` | Tus pruebas |

No modificas nada más. En concreto, **no tocas** `src/app.ts`, `src/config.ts`, `src/db/`, los demás ficheros de
`src/lib/`, `test/helpers/app.ts`, `test/helpers/template.ts`, `test/arch/`, `test/core/`, el esquema ni el
`package.json`. Si te hace falta un cambio ahí, va al informe.

Las firmas de esta ficha son contrato: las usarán los cinco agentes de la fase siguiente. No cambies nombres ni
formas.

## 1. Utilidades (`src/lib/`)

### 1.1 `text.ts`: clases de texto

```ts
export const TEXT_LIMITS = { short: 191, url: 2048, long: 20_000 } as const;

/** Recorta los extremos, convierte `\r\n` y `\r` en `\n` y normaliza a Unicode NFC. */
export function normalizeText(value: string): string;

// Validadores de ENTRADA. Todos normalizan antes de validar. La longitud se mide con `.length`.
/** Una línea (sin `\n`), de `min` (por defecto 1) a `max` (por defecto 191) caracteres. */
export function zShort(options?: { min?: number; max?: number }): z.ZodType<string>;
/** Varias líneas, de `min` (por defecto 1) a `max` (por defecto 20 000) caracteres. */
export function zLong(options?: { min?: number; max?: number }): z.ZodType<string>;
/** URL absoluta `http:` o `https:`, hasta 2048 caracteres. */
export function zUrl(): z.ZodType<string>;
/** Enlace de navegación: URL `http(s):`, `mailto:`, `tel:`, o ruta interna que empieza por `/` (admite `#ancla` y `?consulta`). Hasta 2048. */
export function zHref(): z.ZodType<string>;
/** Correo: recortado y en minúsculas, hasta 191. */
export function zEmail(message?: string): z.ZodType<string>;
/** Slug: `^[a-z0-9]+(-[a-z0-9]+)*$`, hasta 100 caracteres. */
export function zSlug(): z.ZodType<string>;

/**
 * Versión opcional de cualquiera de los anteriores. Admite que el campo falte (`undefined`: «no tocar»),
 * `null` o cadena vacía tras normalizar (los dos: «vaciar», y salen como `null`).
 */
export function zNullable<T extends z.ZodType<string>>(schema: T): z.ZodType<string | null | undefined>;

// Párrafos
/** Parte un texto por líneas en blanco. Sin texto, lista vacía. Cada párrafo sale recortado. */
export function toParagraphs(text: string | null | undefined): string[];
/** Une con una línea en blanco. */
export function fromParagraphs(paragraphs: readonly string[]): string;
/** Lista de párrafos de ENTRADA: cada uno es texto sin líneas en blanco; el total unido no pasa de `max` (20 000). */
export function zParagraphs(options?: { maxItems?: number; max?: number }): z.ZodType<string[]>;
```

Mensajes de validación en castellano y concretos («Como mucho 191 caracteres.», «Tiene que ser una sola línea.»,
«No es una dirección web válida.», «Solo minúsculas, números y guiones.»).

### 1.2 `slug.ts`

```ts
/** Sin acentos, en minúsculas, lo que no sea letra o número pasa a guion, sin guiones repetidos ni en los extremos, recortado a `maxLength` (por defecto 80) sin dejar guion final. Puede devolver "". */
export function slugify(text: string, maxLength?: number): string;
/** Devuelve `base` si está libre; si no, `base-2`, `base-3`… */
export function uniqueSlug(base: string, isTaken: (slug: string) => Promise<boolean>): Promise<string>;
```

`slugify("Barullo Sessions: Héctor Oaks")` → `barullo-sessions-hector-oaks`; `slugify("Nëro")` → `nero`;
`slugify("DnB · Afro")` → `dnb-afro`; `slugify("¡¡¡")` → `""`.

### 1.3 `pagination.ts`

```ts
/** Para `querystring`: `page` (≥ 1, por defecto 1) y `pageSize` (1 a 100, por defecto 20). Llegan como texto. */
export const paginationQuery: z.ZodObject<…>;
export type Pagination = { page: number; pageSize: number };
export function skipTake(pagination: Pagination): { skip: number; take: number };
/** { items: T[] } */
export function listOf<T extends z.ZodType>(item: T): z.ZodObject<…>;
/** { items: T[], total, page, pageSize } */
export function pageOf<T extends z.ZodType>(item: T): z.ZodObject<…>;
```

### 1.4 `dates.ts`: todo cálculo local pasa por aquí

Con `date-fns` y `@date-fns/tz`. Ninguna función usa la zona del proceso.

```ts
/**
 * Convierte una fecha de entrada en un instante.
 *   · Con zona ("2026-11-27T22:59:00Z", "2026-11-27T23:59:00+01:00"): se respeta.
 *   · Sin zona ("2026-11-27T23:59", "2026-11-27T23:59:00", con o sin milisegundos): es hora local de `tz`.
 * Lanza RangeError si el texto no tiene uno de esos formatos o la fecha no existe (2026-02-30).
 */
export function parseDateTime(value: string, tz: string): Date;
/** zod: texto de entrada → Date, con parseDateTime. */
export function zDateTime(tz: string): z.ZodType<Date, string>;
/** Hora local sin zona: "2025-11-07T23:59". */
export function toLocalDateTime(instant: Date, tz: string): string;
/** Día local: "2025-11-07". */
export function toLocalDay(instant: Date, tz: string): string;
/** Clave de mes local: "2025-11". */
export function monthKeyOf(instant: Date, tz: string): string;
/** Límites del mes local como instantes: desde `start` (incluido) hasta `end` (excluido). Lanza RangeError si la clave no vale. */
export function monthRange(monthKey: string, tz: string): { start: Date; end: Date };
export function isValidDay(value: string): boolean;      // "AAAA-MM-DD" y fecha real
export function isValidTime(value: string): boolean;     // "HH:MM", de 00:00 a 23:59
export function isValidMonthKey(value: string): boolean; // "AAAA-MM", mes 01–12
export function zDay(message?: string): z.ZodType<string>;
export function zTime(): z.ZodType<string>;
export function zMonthKey(): z.ZodType<string>;
```

Horas locales conflictivas, con la regla habitual («compatible»):

- **Hora que no existe** (29 de marzo de 2026, `02:30` en Madrid): se adelanta lo que dura el salto. `2026-03-29T02:30`
  → `2026-03-29T01:30:00.000Z` (las 03:30 de verano).
- **Hora repetida** (25 de octubre de 2026, `02:30` en Madrid): la primera, la de verano. `2026-10-25T02:30` →
  `2026-10-25T00:30:00.000Z`.

Si la librería no hace eso por sí sola, impleméntalo tú. Las pruebas lo fijan.

### 1.5 `media.ts`: el objeto de imagen de las respuestas

```ts
export const mediaSchema: z.ZodObject<…>; // { id, src, width, height, alt, focus: { x, y } }
export type MediaOut = z.infer<typeof mediaSchema>;
/** Lo mínimo que hay que seleccionar de la tabla Media para serializarla. */
export const mediaSelect: { id: true; storageKey: true; width: true; height: true; alt: true; focusX: true; focusY: true };
export type MediaRow = { id: number; storageKey: string; width: number; height: number; alt: string | null; focusX: number; focusY: number };
/** `<publicBaseUrl>/uploads/<clave>`, con cada segmento de la clave codificado. */
export function mediaUrl(storageKey: string, publicBaseUrl: string): string;
/** `alt` vacío sale como "". */
export function serializeMedia(row: MediaRow, publicBaseUrl: string): MediaOut;
export function serializeMediaOrNull(row: MediaRow | null | undefined, publicBaseUrl: string): MediaOut | null;
```

## 2. Dominio (`src/domain/`)

### 2.1 `lists.ts`: las listas fijas de plan §5.2

Para cada lista: la tupla `as const`, su tipo y su validador zod. Nombres exactos:

| Constante | Tipo | Validador | Valores |
|---|---|---|---|
| `EVENT_KINDS` | `EventKind` | `zEventKind` | `club`, `directo`, `showcase` |
| `EVENT_STATUSES` | `EventStatus` | `zEventStatus` | `anunciado`, `ultimas`, `agotado`, `cancelado`, `gratis` |
| `TICKET_PROVIDERS` | `TicketProvider` | `zTicketProvider` | `fourvenues`, `dice`, `xceed`, `entradium`, `taquilla` |
| `RAMA_IDS` | `RamaId` | `zRamaId` | `B/00`, `B/01`, `B/02`, `B/03` |
| `MEDIA_KINDS` | `MediaKind` | `zMediaKind` | `foto`, `cartel`, `imagen` |
| `MENUS` | `Menu` | `zMenu` | `header`, `footer-noches`, `footer-club`, `footer-legal`, `links` |
| `FAQ_GROUPS` | `FaqGroup` | `zFaqGroup` | `entradas`, `propon` |
| `PAGE_KEYS` | `PageKey` | `zPageKey` | `home`, `agenda`, `galeria`, `club`, `contacto`, `entradas`, `propon`, `links`, `not-found`, `global` |
| `WEEKDAYS` | `Weekday` | `zWeekday` | `Monday` … `Sunday`, en ese orden |
| `SOCIAL_NETWORKS` | `SocialNetwork` | `zSocialNetwork` | `instagram`, `tiktok`, `soundcloud`, `spotify`, `youtube`, `ra` |
| `SUBSCRIBER_STATUSES` | `SubscriberStatus` | `zSubscriberStatus` | `activo`, `baja` |
| `MESSAGE_STATUSES` | `MessageStatus` | `zMessageStatus` | `nuevo`, `leido`, `respondido`, `archivado`, `spam` |
| `BOOKING_STATUSES` | `BookingStatus` | `zBookingStatus` | `nueva`, `en-curso`, `aceptada`, `descartada`, `spam` |
| `ROLES` | `Role` | `zRole` | `admin`, `editor` |

Además:

- `RAMAS: readonly { id: RamaId; name: string }[]` con `Mix`, `Techno`, `Urbano`, `DnB · Afro`.
- `RESERVED_EVENT_SLUGS = ["months", "slugs"] as const`.
- `SITE_MARKERS`: los marcadores de los textos legales (plan §6.2), cada uno con el campo de `SiteSettings` del que
  sale: `site.name`, `site.legalName`, `site.taxId`, `site.url`, `site.email`, `site.phone`, `site.street`,
  `site.postalCode`, `site.city`, `site.region`, `site.minAge`. Y `MEDIA_CREDITS_MARKER = "media.credits"`.
- `DOMAIN_LISTS`: un objeto listo para devolver por la API con todas las listas anteriores (clave en `camelCase`:
  `eventKinds`, `eventStatuses`, `ticketProviders`, `ramas`, `mediaKinds`, `menus`, `faqGroups`, `pageKeys`,
  `weekdays`, `socialNetworks`, `subscriberStatuses`, `messageStatuses`, `bookingStatuses`, `roles`).

### 2.2 `blocks.ts`: el registro de bloques de página (plan §9)

```ts
export type BlockField = "key" | "eyebrow" | "title" | "text" | "icon" | "mediaId" | "href" | "ctaLabel" | "lang";
export type BlockGroupSpec = {
  description: string;                 // una frase en castellano: qué es y dónde sale
  fields: readonly BlockField[];       // los campos que admite; cualquier otro tiene que venir vacío
  required: readonly BlockField[];     // subconjunto de fields
  min: number;
  max: number;
  uniqueKey?: boolean;                 // `key` no se repite dentro del grupo
};
export const BLOCK_REGISTRY: Readonly<Record<PageKey, Readonly<Record<string, BlockGroupSpec>>>>;
export function blockGroupSpec(pageKey: PageKey, group: string): BlockGroupSpec | null;

/** Un elemento ya validado: todos los campos presentes; los que no usa el grupo, a null. */
export type BlockData = {
  key: string | null; eyebrow: string | null; title: string | null; text: string | null; icon: string | null;
  mediaId: number | null; href: string | null; ctaLabel: string | null; lang: string | null;
};
/**
 * Valida y normaliza la lista entera de un grupo. Lanza AppError `validation_error` con `fields`
 * (`"items"` para el número de elementos; `"items.2.title"` para un campo de un elemento).
 * Lanza `errors.notFound(...)` si la página no tiene ese grupo.
 */
export function validateBlocks(pageKey: PageKey, group: string, items: unknown): BlockData[];
```

Reglas por campo: `key` es un slug; `eyebrow`, `title`, `icon`, `ctaLabel` son texto `corto`; `text` es `largo`;
`href` es un `zHref`; `mediaId` es un entero positivo (que exista lo comprueba quien guarda); `lang` es un código
de dos letras minúsculas (`gl`, `es`).

El registro, exacto:

| Página | Grupo | Campos | Obligatorios | Mín. | Máx. |
|---|---|---|---|---|---|
| `global` | `propon-cta` | `title`, `text` | los dos | 1 | 1 |
| `global` | `newsletter` | `title`, `text` | los dos | 1 | 1 |
| `club` | `frase` | `text`, `lang` | `text` | 1 | 1 |
| `club` | `valores` | `title`, `text` | los dos | 1 | 6 |
| `club` | `carrete` | `mediaId`, `title` | los dos | 1 | 12 |
| `club` | `manifiesto` | `text`, `lang` | `text` | 1 | 1 |
| `club` | `puentes` | `title`, `href`, `mediaId` | los tres | 2 | 2 |
| `entradas` | `pasos` | `icon`, `title`, `text` | `title`, `text` | 1 | 6 |
| `propon` | `formatos` | `icon`, `title`, `text` | `title`, `text` | 1 | 6 |
| `propon` | `pasos` | `title`, `text` | los dos | 1 | 6 |
| `propon` | `tipos` | `title` | `title` | 1 | 10 |
| `contacto` | `vias` | `key`, `icon`, `title`, `text`, `href`, `ctaLabel` | `key`, `title`, `text` | 1 | 4 |
| `contacto` | `asuntos` | `title` | `title` | 1 | 10 |
| **las diez** | `secciones` | `key`, `eyebrow`, `title`, `text` | `key` | 0 | 20 |

`uniqueKey` en `contacto/vias` y en `secciones`. Las páginas `home`, `agenda`, `galeria`, `links` y `not-found`
solo tienen `secciones`. Una lista vacía solo vale donde el mínimo es 0.

## 3. Acceso (`src/auth/`)

### 3.1 `passwords.ts`

```ts
export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 200;
export type ScryptParams = { N: number; r: number; p: number };
export const DEFAULT_SCRYPT_PARAMS: ScryptParams; // { N: 32768, r: 8, p: 3 }
export function zPassword(): z.ZodType<string>;   // entre 12 y 200 caracteres; NO se recorta ni se normaliza
export function hashPassword(password: string, params?: ScryptParams): Promise<string>;
/** Nunca lanza: una huella mal formada da false. */
export function verifyPassword(password: string, hash: string): Promise<boolean>;
/** true si la huella usa parámetros más débiles que los de por defecto. */
export function needsRehash(hash: string): boolean;
```

- `scrypt` de `node:crypto` (versión asíncrona), sal aleatoria de 16 bytes por usuario, clave de 32 bytes,
  `maxmem` suficiente para los parámetros.
- Formato de la huella, todo en una cadena de menos de 191 caracteres: `scrypt$<N>$<r>$<p>$<sal>$<clave>`, con sal y
  clave en `base64url`.
- La comparación es de tiempo constante (`timingSafeEqual`).
- Al verificar se usan los parámetros que lleva la huella, no los de por defecto: así se pueden endurecer después.
  Los parámetros leídos se acotan (N potencia de dos y ≤ 2^20, r ≤ 16, p ≤ 16) antes de usarlos.

### 3.2 `tokens.ts`

```ts
/** 32 bytes aleatorios en base64url (43 caracteres). */
export function generateToken(): string;
/** SHA-256 en hexadecimal (64 caracteres). Es lo único que se guarda. */
export function hashToken(token: string): string;
```

### 3.3 `users.data.ts` y `sessions.data.ts`: lo único de `src/auth/` que habla con Prisma

```ts
export type SessionUser = { id: number; email: string; name: string; role: Role };

// users.data.ts
export function findUserByEmail(db: DbOrTx, email: string): Promise<User | null>;
export function createUser(db: DbOrTx, input: { email: string; name: string; role: Role; password: string; params?: ScryptParams }): Promise<SessionUser>; // conflict si el correo existe
export function listUsers(db: DbOrTx): Promise<(SessionUser & { isActive: boolean; lastLoginAt: Date | null; createdAt: Date })[]>;
export function setUserActive(db: Db, email: string, isActive: boolean): Promise<void>;   // al desactivar borra sus sesiones; notFound si no existe
export function setUserPassword(db: Db, userId: number, password: string, options?: { keepSessionId?: number }): Promise<void>; // cambia la huella y borra las demás sesiones, en una transacción

// sessions.data.ts
export function createSession(db: DbOrTx, input: { userId: number; ttlDays: number; userAgent: string | null; now: Date }): Promise<{ token: string; expiresAt: Date }>;
/** La sesión y su usuario si el token es de una sesión viva (no caducada) de un usuario activo. Si no, null. */
export function findSession(db: DbOrTx, token: string, now: Date): Promise<{ sessionId: number; expiresAt: Date; lastUsedAt: Date | null; user: SessionUser } | null>;
export function touchSession(db: DbOrTx, sessionId: number, now: Date): Promise<void>;
export function deleteSession(db: DbOrTx, sessionId: number): Promise<void>;
export function deleteExpiredSessions(db: DbOrTx, now: Date): Promise<number>;
```

Los correos se guardan y se buscan en minúsculas y recortados. El agente de usuario se recorta a 191 caracteres.

Dos condiciones que vienen de cómo funciona la base (léelas en `reference/prisma7.md`, «Transacciones» y «Varios
procesos a la vez»):

- Dentro de `$transaction`, todo va por `tx`.
- `npm run user` se puede lanzar con el servidor en marcha, así que las transacciones de `setUserActive` y
  `setUserPassword` **empiezan escribiendo** (primero el `update` del usuario, después el `deleteMany` de sus
  sesiones) y no leen antes dentro de la transacción. Lo que haya que leer (¿existe el usuario?) se deduce del
  propio `update` (`isRecordNotFound`) o se lee fuera.

Y una de las pruebas de capas (`test/arch/layers.test.ts`): en `src/auth/` no puede aparecer `new Date()` sin
argumentos ni `Date.now(`. El instante actual llega siempre como parámetro `now`, y en las rutas es `app.now()`.

### 3.4 `index.ts`: el complemento `authPlugin`

Sigue envuelto en `fastify-plugin` con el nombre `barullo-auth`. Hace cuatro cosas:

1. **Decora la petición**: `request.user: SessionUser | null` y `request.sessionId: number | null`, a `null` por
   defecto. Declara los tipos en `src/auth/types.d.ts`.
2. **Decora la instancia**:
   - `app.requireUser(request, reply)`: lee `Authorization: Bearer <token>`. Si la cabecera falta, tiene otra forma
     o el token no es de una sesión viva de un usuario activo, lanza `errors.unauthorized()`. Si vale, rellena
     `request.user` y `request.sessionId`, y actualiza `lastUsedAt` solo si hace más de cinco minutos del último
     uso.
   - `app.requireAdmin(request, reply)`: lanza `errors.unauthorized()` si no hay `request.user` y
     `errors.forbidden()` si su rol no es `admin`.
   - `app.adminRoutes: { method: string; url: string }[]`: las rutas de administración registradas (lo usa la
     prueba general de guardas).
3. **Protege la administración de oficio.** Un gancho `onRoute`: a toda ruta cuya URL sea `ADMIN_PREFIX` o empiece
   por `ADMIN_PREFIX + "/"`, salvo `POST ADMIN_PREFIX/auth/login`, le antepone `app.requireUser` en `onRequest`
   (antes de leer el cuerpo), le añade `security: [{ bearerAuth: [] }]` al esquema si tiene esquema, y la apunta en
   `app.adminRoutes`. Los módulos no ponen la guarda de sesión: les llega sola. Las rutas `HEAD` que Fastify crea
   solas para cada `GET` quedan protegidas igual.
4. **Registra las rutas de acceso** (`routes.ts`).

Una función de ayuda para los manejadores: `currentUser(request): SessionUser`, que devuelve `request.user` o lanza
`errors.unauthorized()` (sirve para que TypeScript sepa que no es `null`).

### 3.5 `routes.ts`: las cuatro rutas, bajo `ADMIN_PREFIX`, etiqueta `Admin · Acceso`

| Ruta | Entrada | Respuesta |
|---|---|---|
| `POST /auth/login` | `{ email, password }` | 200 `{ token, expiresAt, user: { id, email, name, role } }` |
| `POST /auth/logout` | — | 204. Borra la sesión con la que se llama |
| `GET /auth/me` | — | 200 `{ user: { id, email, name, role }, expiresAt }` |
| `POST /auth/password` | `{ currentPassword, newPassword }` | 204. Cambia la contraseña y cierra las **demás** sesiones del usuario; la actual sigue valiendo |

`expiresAt` es un instante ISO en UTC.

Inicio de sesión:

- Falla **igual** (401 `unauthorized`, mensaje `Correo o contraseña incorrectos.`) si el correo no existe, si la
  contraseña no coincide o si el usuario está desactivado.
- **Tiempo parecido**: cuando el correo no existe, se verifica igualmente la contraseña contra una huella de
  relleno calculada una sola vez con los parámetros por defecto.
- En `login`, `password` no pasa por `zPassword` (bastan 1 a 200 caracteres): la longitud mínima es una regla para
  contraseñas nuevas, no para probar las viejas.
- Al entrar bien: borra las sesiones caducadas, crea la sesión (`config.sessionTtlDays`), guarda `lastLoginAt` y,
  si `needsRehash`, vuelve a calcular la huella con los parámetros actuales.
- **Límite de intentos por IP**: `config: { rateLimit: { max: 10, timeWindow: "1 minute" } }` en la ruta.
- **Límite de intentos por correo** (`attempts.ts`): un contador en memoria de fallos por correo normalizado. Con 8
  fallos en 15 minutos, los intentos siguientes para ese correo dan 429 `rate_limited` **sin comprobar la
  contraseña** hasta que pase la ventana. Un acierto pone el contador a cero. El contador se poda solo (entradas
  caducadas) y no guarda más de 10 000 correos. Usa `app.now()` como reloj.

  ```ts
  export function createAttemptLimiter(options: { max: number; windowMs: number; maxKeys?: number }): {
    isBlocked(key: string, now: Date): boolean;
    fail(key: string, now: Date): void;
    reset(key: string): void;
  };
  ```

Cambio de contraseña: si `currentPassword` no coincide, 400 `validation_error` con el campo `currentPassword` y el
mensaje `La contraseña actual no es correcta.`. `newPassword` pasa por `zPassword` y no puede ser igual a la
actual (`newPassword`: `Tiene que ser distinta de la actual.`).

Nada de esto escribe en el registro correos, contraseñas ni tokens.

## 4. `scripts/user.ts`: `npm run user -- <orden>`

No interactivo (lo van a usar agentes y scripts). Carga la configuración, abre la base, hace lo suyo y la cierra.
Sale con código 0 si va bien y 1 con un mensaje claro si no.

| Orden | Hace |
|---|---|
| `create --email <correo> --name "<nombre>" [--role admin\|editor] [--password <contraseña>]` | Crea el usuario (rol `editor` por defecto) |
| `list` | Tabla con correo, nombre, rol, activo y último acceso |
| `deactivate --email <correo>` · `activate --email <correo>` | Desactivar cierra sus sesiones |
| `password --email <correo> [--password <contraseña>]` | Cambia la contraseña y cierra todas sus sesiones |

Si no se pasa `--password`, se toma de la variable `USER_PASSWORD`; si tampoco está, se genera una de 20
caracteres y se muestra **una sola vez**. Una contraseña pasada a mano tiene que cumplir `zPassword`. Sin orden, o
con `--help`, muestra el uso.

## 5. Ayudantes de prueba (`test/helpers/`)

**`auth.ts`**

```ts
/** Crea un usuario con una huella barata (N = 1024) para que las pruebas no tarden. */
export function createTestUser(db: Db, options?: { role?: Role; email?: string; name?: string; password?: string; isActive?: boolean }): Promise<{ user: SessionUser; password: string }>;
/** Crea usuario y sesión directamente en la base (sin pasar por login) y devuelve la cabecera lista. */
export function authHeader(t: TestApp, role?: Role): Promise<{ authorization: string }>;
```

**`factories.ts`**: datos de prueba mínimos y válidos, con valores únicos generados por un contador. Las usarán los
cinco agentes siguientes, que no pueden editarlas: hazlas completas.

```ts
export function makeMedia(db: Db, overrides?: Partial<Prisma.MediaUncheckedCreateInput>): Promise<Media>;     // por defecto: kind "foto", 1600×1067, image/jpeg, clave única `test/<n>.jpg`. No crea ningún fichero
export function makeVenue(db: Db, overrides?: Partial<Prisma.VenueUncheckedCreateInput>): Promise<Venue>;
export function makeArtist(db: Db, overrides?: Partial<Prisma.ArtistUncheckedCreateInput>): Promise<Artist>;
/** Por defecto: publicada (publishedAt = startsAt − 7 días), kind "club", status "anunciado", sala "Sala de pruebas", description "", sin cartel. `startsAt` y `endsAt` son obligatorios para quien llama. */
export function makeEvent(db: Db, input: { startsAt: Date | string; endsAt: Date | string } & Partial<Prisma.EventUncheckedCreateInput>): Promise<Event>;
export function addPhoto(db: Db, eventId: number, mediaId: number, position: number): Promise<Photo>;
```

## 6. Pruebas

| Fichero | Qué demuestra |
|---|---|
| `test/lib/text.test.ts` | Normalización (extremos, `\r\n`, NFC: «é» compuesta y descompuesta dan lo mismo); límites exactos de las tres clases (191 entra, 192 no; 2048; 20 000); `zShort` rechaza saltos de línea; `zUrl` rechaza `javascript:` y rutas relativas; `zHref` acepta `/agenda`, `/club#manifesto`, `mailto:`, `tel:` y `https:`, y rechaza `javascript:` y `//otro.sitio`; `zEmail` pasa a minúsculas; `zNullable` distingue ausente, `null` y vacío; párrafos de ida y vuelta |
| `test/lib/slug.test.ts` | Los ejemplos de §1.2; recorte sin guion final; `uniqueSlug` da `-2`, `-3` |
| `test/lib/pagination.test.ts` | Valores por defecto, límites, `skipTake` |
| `test/lib/dates.test.ts` | Con zona se respeta, sin zona es Madrid; **cambios de hora de 2026** (29 de marzo y 25 de octubre) con los valores exactos de §1.4; una noche a las `2025-11-07T23:59` es `2025-11-07T22:59:00.000Z` y una a las `2025-07-18T23:59` es `2025-07-18T21:59:00.000Z`; `monthKeyOf` de `2026-10-31T23:30:00Z` es `2026-11` (ya es día 1 en Madrid); `monthRange("2026-03")` y `monthRange("2026-10")` dan los instantes correctos con el cambio de hora dentro; `monthRange("2026-13")` lanza; `isValidDay("2026-02-30")` es falso. **Todo esto pasa igual con `TZ=UTC` y con `TZ=America/New_York`**: lanza desde la prueba un proceso hijo con otra zona o repite las comprobaciones cambiando `process.env.TZ` antes de crear ninguna fecha |
| `test/lib/media.test.ts` | URL absoluta con la clave codificada; `alt` nulo sale `""`; foco |
| `test/domain/lists.test.ts` | Cada validador acepta sus valores y rechaza otro; `DOMAIN_LISTS` tiene las catorce listas |
| `test/domain/blocks.test.ts` | **El registro rechaza un grupo desconocido, un campo obligatorio ausente y un exceso de elementos**; rechaza un campo que el grupo no admite; rechaza `key` repetida donde es única; acepta los datos reales de `club/valores` (4), `club/puentes` (2) y `contacto/vias` (3); `secciones` existe en las diez páginas; la ruta de cada error en `fields` es la esperada |
| `test/auth/passwords.test.ts` | Ida y vuelta; dos huellas de la misma contraseña son distintas; una huella mal formada da `false` sin lanzar; `needsRehash`; la huella mide menos de 191; parámetros desorbitados en la huella se rechazan |
| `test/auth/login.test.ts` | Entrar devuelve token y caducidad; **correo inexistente, contraseña incorrecta y usuario desactivado devuelven exactamente el mismo estado y cuerpo**; el correo no distingue mayúsculas; a los 8 fallos el correo queda bloqueado con 429 y, pasada la ventana (`setNow`), vuelve a funcionar; el límite por IP da 429; **en la base no hay ningún token ni contraseña en claro** (se busca el token y la contraseña en todas las columnas de `User` y `Session`) |
| `test/auth/sessions.test.ts` | **Token caducado (con `setNow`), revocado (tras `logout`) o mal formado (`Bearer`, `Basic xxx`, sin cabecera, token inventado): 401. Usuario desactivado: 401. Rol insuficiente: 403** (ruta de prueba bajo `ADMIN_PREFIX` con `preHandler: app.requireAdmin`); `me` devuelve el usuario; `lastUsedAt` no se reescribe en cada petición |
| `test/auth/password-change.test.ts` | **Tras cambiar la contraseña, las demás sesiones dejan de valer** y la actual sigue; la contraseña actual incorrecta da 400 en su campo; una nueva de 11 caracteres se rechaza; después se entra con la nueva y no con la vieja |
| `test/auth/admin-guard.test.ts` | **Prueba general**: para cada ruta de `app.adminRoutes` (menos el login), una petición sin cabecera da 401. Además, una ruta de prueba registrada bajo `ADMIN_PREFIX` sin ninguna guarda propia queda protegida, y el documento OpenAPI la marca con `bearerAuth`. Esta prueba cubrirá sola las rutas de los módulos que lleguen después: no la limites a las de hoy |
| `test/auth/user-cli.test.ts` | Lanza `scripts/user.ts` como proceso hijo contra la base de una aplicación de prueba (`DATABASE_URL` en su entorno): crear, listar, desactivar (y sus sesiones dejan de valer), cambiar contraseña; correo repetido sale con código 1 |
| `test/lib/factories.test.ts` | Cada fábrica crea una fila válida y dos llamadas no chocan |

## 7. Criterios de aceptación

1. Token caducado, revocado o mal formado: 401. Usuario desactivado: 401. Rol insuficiente: 403.
2. Tras cambiar la contraseña, las demás sesiones dejan de valer.
3. Correo inexistente y contraseña incorrecta devuelven lo mismo.
4. En la base no aparece ningún token ni contraseña en claro.
5. Las conversiones de fecha son correctas en los límites de mes y en las noches de cambio de hora (29 de marzo y
   25 de octubre de 2026), sea cual sea la zona del proceso.
6. Una fecha sin zona se interpreta en `SITE_TZ`; una con zona se respeta.
7. El registro rechaza un grupo desconocido, un campo obligatorio ausente y un exceso de elementos.
8. Toda ruta bajo `ADMIN_PREFIX` (menos el login) da 401 sin sesión, sin que la ruta haga nada para ello.
9. `npm run typecheck` sin errores y `npm test` (todo, no solo lo tuyo: en esta fase no hay nadie más trabajando)
   sin fallos, incluidas `test/arch/` y `test/core/`.
10. `test/arch/layers.test.ts` sigue pasando: Prisma solo en `*.data.ts`.

## 8. Qué debe traer el informe

Además de lo que pide la skill del encargo:

- **Las firmas exportadas reales** de cada fichero de `src/lib/` que has creado, de `src/domain/`, de `src/auth/`
  (lo que usarán los módulos: decoradores, `currentUser`, tipos) y de `test/helpers/auth.ts` y `factories.ts`,
  copiadas del código. Si alguna difiere de esta ficha, dilo junto a ella.
- Qué hace `@date-fns/tz` por sí sola con las horas que no existen y con las repetidas, y si tuviste que corregirlo.
- Cuánto tarda una huella con los parámetros por defecto en este PC.
- Cualquier cambio que necesites en ficheros que no son tuyos.
