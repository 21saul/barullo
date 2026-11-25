# Ficha 1a: andamiaje del backend

Eres un subagente del backend de Barullo. Esta ficha es tu encargo completo. Las decisiones de diseño ya están
tomadas: cúmplelas tal cual. Antes de escribir nada:

1. Carga la skill `barullo-backend-encargo` (protocolo e informe) y la skill `barullo-backend` (convenciones), con su
   referencia `reference/prisma7.md`. Las otras tres referencias que cita (`modulo.md`, `utilidades.md`,
   `pruebas.md`) todavía no existen: las escribirá la coordinadora con lo que tú entregues.
2. Lee de `backend/plan.md`: §2, §4, §5.1, §11 y §14.

## 0. Punto de partida

Ya existe, y **no lo modificas**:

| Fichero | Qué es |
|---|---|
| `backend/plan.md` | El plan |
| `backend/prisma/schema.prisma` | El esquema de datos definitivo (22 modelos), escrito y validado por la coordinadora. Ni siquiera `prisma format` |
| `backend/assets/wordmark-kufi.svg` | Copia del wordmark para la marca de agua |
| `backend/encargos/` | Las fichas |
| `tsconfig.json` y `eslint.config.mjs` de la raíz | Ya excluyen `backend` (plan §4.4). No toques nada fuera de `backend/` |

**Te pertenece** todo lo demás dentro de `backend/`. Al terminar esta fase el proyecto arranca, migra y pasa sus
pruebas, pero no tiene todavía ninguna ruta de negocio: solo salud, documentación y los huecos donde entrarán el
acceso y los cuatro módulos.

Entorno: Node 26.13.1 antepuesto al `PATH` en cada orden (está en la skill del encargo). Ya se comprobó que con él
instalan y cargan `better-sqlite3` 12.11.1, `sharp` 0.35.5 y Prisma 7.10.1.

## 1. Proyecto y dependencias

### 1.1 `backend/package.json`

- `"name": "barullo-backend"`, `"version": "0.1.0"`, `"private": true`, `"type": "module"`,
  `"description": "API de Barullo: contenido, formularios y administración"`.
- `"engines": { "node": "^22.12 || >=24" }`.
- Scripts, con estos nombres y órdenes exactos (algunos apuntan a ficheros que llegarán en fases posteriores; es
  intencionado):

  | Script | Orden |
  |---|---|
  | `dev` | `tsx watch src/server.ts` |
  | `start` | `tsx src/server.ts` |
  | `typecheck` | `tsc --noEmit` |
  | `test` | `tsx scripts/test.ts` |
  | `db:migrate` | `prisma migrate dev` |
  | `db:deploy` | `prisma migrate deploy` |
  | `db:generate` | `prisma generate` |
  | `db:seed` | `tsx seed/seed.ts` |
  | `db:reset` | `tsx scripts/db-reset.ts` |
  | `content:export` | `tsx seed/extract/content-export.ts` |
  | `data:export` | `tsx scripts/data-export.ts` |
  | `data:import` | `tsx scripts/data-import.ts` |
  | `user` | `tsx scripts/user.ts` |
  | `postinstall` | `prisma generate` |
  | `predev`, `prestart`, `pretest` | `node scripts/check-node.mjs` |

- Dependencias, **todas con versión exacta** (sin `^` ni `~`):

  | `dependencies` | Versión |
  |---|---|
  | `fastify` | 5.12.8 |
  | `fastify-plugin` | la última que declare compatibilidad con Fastify 5 (hoy `latest` es 6.0.1: compruébalo en su `package.json` o README; si exige Fastify 6, la última 5.x) |
  | `fastify-type-provider-zod` | 7.0.0 |
  | `zod` | 4.6.7 |
  | `@fastify/multipart` | 10.1.9 |
  | `@fastify/static` | 10.1.12 |
  | `@fastify/rate-limit` | 11.3.0 |
  | `@fastify/helmet` | 13.2.0 |
  | `@fastify/cors` | 11.4.3 |
  | `@fastify/swagger` | 9.9.5 |
  | `@fastify/swagger-ui` | 6.1.5 |
  | `@prisma/client` | 7.10.1 |
  | `@prisma/adapter-better-sqlite3` | 7.10.1 |
  | `prisma` | 7.10.1 |
  | `better-sqlite3` | 12.11.1 |
  | `sharp` | 0.35.5 |
  | `date-fns` | 4.4.0 |
  | `@date-fns/tz` | 1.5.0 |
  | `dotenv` | 18.0.10 |
  | `tsx` | 4.23.15 |

  | `devDependencies` | Versión |
  |---|---|
  | `typescript` | 5.9.3 |
  | `@types/node` | 24.19.2 |
  | `@types/better-sqlite3` | 9.6.0 (si `better-sqlite3` 12 ya trae sus tipos, no la instales y dilo) |
  | `openapi-types` | 12.1.3 |

  `prisma` y `tsx` van en `dependencies` a propósito: no hay paso de compilación y producción los necesita.
  Si alguna de estas versiones no instala o resulta incompatible con otra, no elijas otra por tu cuenta salvo un
  parche de la misma rama menor: para lo demás, repórtalo.
- npm 11.20 avisa de los paquetes con scripts de instalación que no están aprobados. Tras instalar, aprueba los que
  salgan (`npm install-scripts ls`, `npm install-scripts approve <paquetes>`): eso añade un bloque `allowScripts` al
  `package.json`. Tiene que quedar sin avisos de ese tipo.
- Comprueba con `npm ls better-sqlite3` que hay **una sola copia** (la del adaptador y la nuestra, deduplicadas).

### 1.2 Otros ficheros de la raíz de `backend/`

- **`.npmrc`**: `engine-strict=true` y `save-exact=true`.
- **`.gitignore`**: `node_modules/`, `data/`, `src/generated/`, `.env`, `.env.*`, `!.env.example`, `*.tsbuildinfo`.
  (El `.gitignore` de la raíz del repo ignora `.env*`; la excepción de `.env.example` tiene que estar aquí.)
  Compruébalo: `git check-ignore -v backend/.env.example` no debe devolver que está ignorado, y
  `git check-ignore -v backend/.env backend/data backend/src/generated` sí. (Es la única orden de git que puedes
  usar, y solo lee.)
- **`.env.example`**: todas las variables de plan §4.2, cada una con una línea de comentario en castellano que diga
  para qué sirve y su valor por defecto. Comentadas las que tienen valor por defecto.
- **`tsconfig.json`**:

  ```json
  {
    "compilerOptions": {
      "target": "ES2023",
      "lib": ["ES2023"],
      "module": "NodeNext",
      "moduleResolution": "NodeNext",
      "types": ["node"],
      "strict": true,
      "noUncheckedIndexedAccess": true,
      "noImplicitOverride": true,
      "noFallthroughCasesInSwitch": true,
      "verbatimModuleSyntax": true,
      "allowImportingTsExtensions": true,
      "resolveJsonModule": true,
      "skipLibCheck": true,
      "noEmit": true
    },
    "include": ["src", "test", "seed", "scripts", "prisma7.config.ts"]
  }
  ```

  Consecuencias que marcan el estilo de todo el proyecto: importaciones relativas con extensión `.ts`; tipos con
  `import type`; un acceso por índice puede ser `undefined` y hay que tratarlo.
- **Estilo**: dos espacios, comillas dobles, punto y coma, coma final en listas de varias líneas. Comentarios en
  castellano y solo donde expliquen un porqué.

### 1.3 Prisma

- **`prisma7.config.ts`** (ese nombre exacto):

  ```ts
  import "./src/env.ts";
  import { defineConfig } from "prisma/config";
  import { resolveDatabaseUrl } from "./src/db/database-url.ts";

  export default defineConfig({
    schema: "prisma/schema.prisma",
    migrations: {
      path: "prisma/migrations",
      seed: "tsx seed/seed.ts",
    },
    datasource: {
      url: resolveDatabaseUrl(process.env),
    },
  });
  ```
- Crea la migración inicial con `npm run db:migrate -- --name init` y genera el cliente con `npm run db:generate`.
  La migración (`prisma/migrations/<fecha>_init/migration.sql` y `migration_lock.toml`) se versiona; el cliente
  (`src/generated/`) y la base (`data/`), no.
- No uses `prisma init`, `prisma migrate reset` ni `prisma db push`.

## 2. Código base

Las firmas de esta sección son contrato: las usarán siete agentes más. No cambies nombres ni formas.

### 2.1 `src/paths.ts`

```ts
export const BACKEND_ROOT: string; // carpeta backend/, absoluta, calculada desde import.meta.dirname
export const REPO_ROOT: string;    // su carpeta padre
```

### 2.2 `src/env.ts`

Módulo de efecto: carga `BACKEND_ROOT/.env` con `dotenv` (`quiet: true`, sin pisar variables que ya existan). Si el
fichero no existe, no pasa nada. Es el único sitio que llama a `dotenv`.

### 2.3 `src/db/`

**`database-url.ts`**: sin dependencias de `config.ts` (lo importa `prisma7.config.ts`).

```ts
/** Carpeta de datos, absoluta. DATA_DIR relativo se resuelve contra BACKEND_ROOT, nunca contra el directorio actual. */
export function resolveDataDir(env: NodeJS.ProcessEnv): string;
/** URL `file:` absoluta y con `/`. Usa DATABASE_URL si viene (resolviéndola contra BACKEND_ROOT si es relativa); si no, `<dataDir>/barullo.db`. */
export function resolveDatabaseUrl(env: NodeJS.ProcessEnv): string;
/** Ruta del fichero de una URL `file:`. Lanza si la URL no es `file:`. */
export function sqliteFilePath(databaseUrl: string): string;
```

**`client.ts`**

```ts
export type Db = PrismaClient;
export type Tx = Prisma.TransactionClient;
export type DbOrTx = Db | Tx;

/** Abre la base con el adaptador de better-sqlite3 (timeout 5000 ms) y aplica los PRAGMA: journal_mode = WAL, synchronous = NORMAL, foreign_keys = ON. Por defecto exige que el fichero exista. */
export function openDatabase(databaseUrl: string, options?: { fileMustExist?: boolean }): Promise<Db>;
export function closeDatabase(db: Db): Promise<void>;
/** true si la base responde a una consulta trivial. No lanza. */
export function pingDatabase(db: Db): Promise<boolean>;
```

Estos `PRAGMA` y la consulta de `pingDatabase` son el único SQL escrito a mano de todo el proyecto.

**`errors.ts`**: `isUniqueViolation(e: unknown): boolean` (P2002), `isRecordNotFound(e)` (P2025),
`isForeignKeyViolation(e)` (P2003). Comprueba con una prueba real qué código lanza Prisma 7 en cada caso.

**`migrate.ts`**: `deployMigrations(databaseUrl: string, options?: { silent?: boolean }): void`. Ejecuta
`prisma migrate deploy` de forma síncrona contra esa URL lanzando el binario del paquete `prisma` instalado con
`process.execPath` (mira el campo `bin` de `node_modules/prisma/package.json`; nada de `npx`), con
`cwd: BACKEND_ROOT` y `DATABASE_URL` en el entorno. Lanza un `Error` con la salida si falla. Es la única función
que crea una base desde las migraciones: la usan el arnés de pruebas y `db:reset`.

**`index.ts`**: reexporta todo lo anterior, el espacio de nombres `Prisma` y los tipos de los 22 modelos. Es lo
único de `src/db/` que importa el resto del proyecto. `PrismaClient` no se reexporta.

### 2.4 `src/config.ts`

```ts
export type Config = {
  env: "development" | "production" | "test";
  isProduction: boolean;
  host: string;
  port: number;
  dataDir: string;       // absolutas las cuatro
  uploadsDir: string;    // <dataDir>/uploads
  originalsDir: string;  // <dataDir>/originals
  tmpDir: string;        // <dataDir>/tmp
  databaseUrl: string;
  publicBaseUrl: string; // sin barra final
  siteTz: string;
  corsOrigins: string[];
  trustProxy: string[];  // vacío: no se confía en ningún proxy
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

export function loadConfig(env?: NodeJS.ProcessEnv): Config; // por defecto, process.env (tras importar ./env.ts)
```

- Valida con zod las variables de plan §4.2 y aplica sus valores por defecto. Listas (`CORS_ORIGINS`, `TRUST_PROXY`)
  separadas por comas. Booleanos: `1`, `true`, `0`, `false`. `PORT` admite `0` (puerto libre).
- `SITE_TZ` tiene que ser una zona IANA real (compruébalo con `Intl.DateTimeFormat`).
- `PUBLIC_BASE_URL` y `REVALIDATE_URL` tienen que ser URL `http:` o `https:`.
- `DOCS_ENABLED`: por defecto activo salvo en producción.
- En `production` son obligatorias `IP_HASH_SECRET` (mínimo 32 caracteres) y `PUBLIC_BASE_URL`. Fuera de producción,
  `IP_HASH_SECRET` tiene un valor fijo de desarrollo.
- Si algo no valida, lanza un `Error` cuyo mensaje nombra cada variable y su problema, en castellano, **sin incluir
  los valores** (pueden ser secretos).
- `config.ts` es el único fichero del proyecto que lee `process.env` (aparte de `env.ts`, `prisma7.config.ts` y los
  scripts de `scripts/`).

### 2.5 `src/lib/`

**`errors.ts`**

```ts
export type ErrorCode =
  | "validation_error" | "unauthorized" | "forbidden" | "not_found" | "conflict"
  | "payload_too_large" | "unsupported_media_type" | "rate_limited" | "internal_error";
export type FieldErrors = Record<string, string[]>;

export class AppError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly fields?: FieldErrors;
}

export const errors: {
  validation(message?: string, fields?: FieldErrors): AppError; // 400
  field(field: string, message: string): AppError;              // 400 con un solo campo y el mensaje general por defecto
  unauthorized(message?: string): AppError;                     // 401
  forbidden(message?: string): AppError;                        // 403
  notFound(message?: string): AppError;                         // 404
  conflict(message: string): AppError;                          // 409
  payloadTooLarge(message?: string): AppError;                  // 413
  unsupportedMediaType(message?: string): AppError;             // 415
  rateLimited(message?: string): AppError;                      // 429
};
```

Mensajes por defecto, literales:

| Código | Mensaje |
|---|---|
| `validation_error` | `Revisa los campos marcados.` |
| `unauthorized` | `Hace falta iniciar sesión.` |
| `forbidden` | `No tienes permiso para hacer esto.` |
| `not_found` | `No existe.` |
| `payload_too_large` | `El envío es demasiado grande.` |
| `unsupported_media_type` | `Tipo de fichero no admitido.` |
| `rate_limited` | `Demasiados intentos. Prueba de nuevo en un rato.` |
| `internal_error` | `Algo ha fallado. Inténtalo de nuevo.` |

**`http.ts`**

```ts
export const API_PREFIX = "/api/v1";
export const ADMIN_PREFIX = "/api/v1/admin";
/** { error: { code, message, fields? } } */
export const errorSchema: z.ZodType;
/** Para el campo `response` de una ruta: errorResponses(400, 404) → { 400: errorSchema, 404: errorSchema }. */
export function errorResponses<const S extends readonly number[]>(...statuses: S): Record<S[number], typeof errorSchema>;
/** Cache-Control: public, max-age=<segundos>. */
export function publicCache(reply: FastifyReply, seconds: number): void;
```

**`context.ts`**

```ts
/** Lo que recibe la capa de datos. `now` se captura una vez por petición. */
export type Ctx = { db: Db; config: Config; now: Date };
export function ctxOf(app: FastifyInstance): Ctx;
```

**`revalidate.ts`**: el aviso de cambios a la web.

```ts
export type ChangeTag = "events" | "albums" | "site" | "pages" | "faq" | "legal";
export type Notifier = (...tags: ChangeTag[]) => void;
export function createNotifier(deps: {
  config: Config;
  log: { warn(obj: unknown, msg?: string): void };
  fetch?: typeof fetch;
}): Notifier;
```

Sin `config.revalidateUrl` no hace nada. Con ella: `POST` con cuerpo JSON `{ "tags": [...] }` (sin repetidos),
cabecera `x-revalidate-secret` si hay secreto, límite de 3 s (`AbortSignal.timeout`). **No espera la respuesta ni
lanza nunca**: un fallo o un estado que no sea 2xx solo deja un aviso en el registro, sin la URL completa ni el
secreto.

**`zod-locale.ts`**: módulo de efecto con `z.config(z.locales.es())`, para que los mensajes de validación por
defecto salgan en castellano. Se importa una vez, arriba de `app.ts`.

**`error-handler.ts`**: `registerErrorHandling(app: FastifyInstance): void`. Instala `setErrorHandler` y
`setNotFoundHandler`. Toda respuesta de error del servicio sale de aquí, con la forma `{ error: { code, message,
fields? } }`:

| Entrada | Salida |
|---|---|
| `AppError` | Su `status`, `code`, `message` y `fields` |
| Error de validación de la petición (`hasZodFastifySchemaValidationErrors`) | 400 `validation_error`, mensaje por defecto, y `fields` con cada mensaje bajo la ruta de su campo separada por puntos (`lineup.0.name`); lo que no tenga campo va bajo `_` |
| Error de serialización de la respuesta (`isResponseSerializationError`) | 500 `internal_error`. Se registra con detalle; al cliente, solo el mensaje genérico |
| Error de Fastify o de un complemento con `statusCode` 400, 401, 403, 404, 413, 415 o 429 | El código equivalente con **nuestro** mensaje por defecto (para 400 que no sea de validación: `La petición no se entiende.`). Cubre JSON mal formado, cuerpo demasiado grande, tipo de contenido no admitido, fichero demasiado grande y límite de intentos |
| Ruta que no existe | 404 `not_found` |
| Cualquier otra cosa | 500 `internal_error`, mensaje genérico. Se registra el error. Nunca sale el mensaje original, ni la pila |

### 2.6 `src/app.ts`

```ts
export type BuildOptions = {
  config: Config;
  db?: Db;                                   // si no viene, la abre con config.databaseUrl y la cierra en onClose; si viene, no la cierra
  now?: () => Date;                          // reloj inyectable; por defecto () => new Date()
  fetch?: typeof fetch;                      // para el aviso de cambios
  logStream?: { write(msg: string): void };  // destino del registro (lo usan las pruebas)
};
export async function buildApp(options: BuildOptions): Promise<FastifyInstance>;
```

Devuelve la aplicación con todo registrado, pero **sin llamar a `ready()` y sin escuchar**: así una prueba puede
añadir rutas propias antes de su primera petición (`inject()` y `listen()` ya llaman a `ready()`). En este orden:

1. Importa `./lib/zod-locale.ts`.
2. Crea Fastify con: proveedor de tipos de zod y sus compiladores de validación y serialización;
   `trustProxy` (la lista de `config.trustProxy`, o `false` si está vacía); `bodyLimit` de 1 MiB; registro con el
   nivel de `config.logLevel`, **ocultando** `req.headers.authorization` y `req.headers.cookie`, y con un
   serializador de petición que solo deja método, ruta **sin la cadena de consulta** e identificador. Ni la IP ni el
   agente de usuario van al registro.
3. Crea las carpetas `uploads/`, `originals/` y `tmp/` si faltan.
4. Decora la instancia: `config`, `db`, `now()` y `notifyChange` (de `createNotifier`). Declara los tipos en
   `src/types/fastify.d.ts`.
5. Registra `@fastify/helmet`, `@fastify/cors` (solo los orígenes de `config.corsOrigins`, o ninguno; métodos
   `GET, POST, PUT, PATCH, DELETE`; cabeceras `content-type` y `authorization`; sin credenciales) y
   `@fastify/rate-limit` con `global: false` (cada ruta que quiera límite lo pide en su `config.rateLimit`), clave
   por `request.ip` y de modo que al superarlo la respuesta sea nuestro 429 `rate_limited`.
6. Si `config.docsEnabled`: `@fastify/swagger` (OpenAPI 3; título `Barullo API`; versión del `package.json`; esquema
   de seguridad `bearerAuth` de tipo `http`/`bearer`; `transform` del proveedor de zod) y `@fastify/swagger-ui` en
   `/docs`. Helmet y la interfaz de Swagger chocan por la política de contenido: resuélvelo como documenta el README
   de `@fastify/swagger-ui` para convivir con helmet, de modo que la página funcione en un navegador **sin
   desactivar la política de contenido para el resto del servicio**.
7. `registerErrorHandling(app)`.
8. Las rutas de salud (`src/health.ts`, etiqueta `Salud`):
   - `GET /health` → 200 `{ "status": "ok" }`. No toca la base.
   - `GET /health/ready` → 200 `{ "status": "ok", "checks": { "database": "ok", "uploads": "ok" } }`, o 503 con
     `"status": "error"` y `"error"` en la comprobación que falle (la base no responde; `uploads/` no es escribible).
9. Un `onSend` que pone `Cache-Control: no-store` en toda respuesta cuya ruta empiece por `ADMIN_PREFIX`.
10. `await app.register(authPlugin)` y después, en este orden y **sin prefijo**, los cuatro módulos desde una lista
    fija: `agendaModule`, `siteModule`, `mediaModule`, `inboxModule`. Cada módulo pondrá sus propios prefijos.

Los cinco complementos existen ya en esta fase, vacíos y con estos nombres exactos:

| Fichero | Exporta |
|---|---|
| `src/auth/index.ts` | `authPlugin`, envuelto en `fastify-plugin` (nombre `barullo-auth`) para que lo que decore sea visible en los módulos |
| `src/modules/agenda/index.ts` | `agendaModule` |
| `src/modules/site/index.ts` | `siteModule` |
| `src/modules/media/index.ts` | `mediaModule` |
| `src/modules/inbox/index.ts` | `inboxModule` |

Los módulos son `FastifyPluginAsync` normales (sin `fastify-plugin`): quedan encapsulados.

### 2.7 `src/server.ts`

Importa `./env.ts`, carga la configuración, construye la aplicación y escucha en `config.host:config.port`. Si la
configuración no valida o el fichero de la base no existe, escribe un mensaje claro en castellano (para la base:
que hay que ejecutar `npm run db:deploy`) y sale con código 1, sin pila. Con `SIGINT` o `SIGTERM` cierra la
aplicación (y con ella la base) y sale con 0. Es el único fichero que llama a `listen`.

### 2.8 `scripts/`

- **`check-node.mjs`**: JavaScript sin dependencias. Si `process.versions.node` no cumple `^22.12 || >=24`, escribe
  en castellano qué versión hay, cuál hace falta y que el README explica cómo cambiarla, y sale con código 1.
- **`test.ts`**: el ejecutor de pruebas. `npm test` pasa todas; `npm test -- test/agenda test/core/health.test.ts`
  acepta carpetas y ficheros. Reúne los `**/*.test.ts` de lo pedido, se asegura de que la plantilla de base existe
  (§3) y lanza `process.execPath --import tsx --test --test-reporter=spec --test-timeout=60000 <ficheros>` con
  `NODE_ENV=test`, heredando la salida y devolviendo su código. Si no hay ningún fichero, lo dice y sale con 1.
- **`db-reset.ts`**: se niega con `NODE_ENV=production` y sin `--yes` (mensaje y código 1 en los dos casos). Borra
  el fichero de la base y sus compañeros (`-wal`, `-shm`, `-journal`) y vuelve a crearla con `deployMigrations`. Con
  `--files` vacía además `uploads/` y `originals/`. Con `--seed` ejecuta después la siembra (`seed/seed.ts`; si
  todavía no existe, lo dice y termina bien).

## 3. Arnés de pruebas (`test/helpers/`)

**`template.ts`**: `ensureTemplateDb(): string`. Devuelve la ruta de una base SQLite ya migrada y vacía, creada
una sola vez:

- Vive en la carpeta temporal del sistema: `<os.tmpdir()>/barullo-backend-test/template-<huella>.db`, donde la
  huella es un SHA-256 corto del contenido de `prisma/schema.prisma` y de todos los `migration.sql`. Un cambio de
  esquema da otra plantilla.
- Si ya existe, la devuelve. Si no, la crea con `deployMigrations` en un fichero de nombre único dentro de la misma
  carpeta y la pone en su sitio con un renombrado. Si el renombrado falla porque otro proceso llegó antes, borra la
  suya y usa la que hay. Tiene que aguantar a varios procesos haciéndolo a la vez.

**`app.ts`**

```ts
export type TestApp = {
  app: FastifyInstance;
  db: Db;
  config: Config;
  dataDir: string;                    // carpeta temporal propia de esta aplicación
  setNow(now: Date | string): void;   // cambia el reloj de app.now()
  close(): Promise<void>;             // cierra la aplicación y la base, y borra dataDir
};
export async function createTestApp(options?: {
  env?: Record<string, string>;       // variables que se añaden o pisan las de prueba
  now?: Date | string;                // reloj inicial; si falta, el reloj real
  fetch?: typeof fetch;
  logStream?: { write(msg: string): void };
}): Promise<TestApp>;
```

- Cada llamada crea `<os.tmpdir()>/barullo-backend-test/run-<pid>-<aleatorio>/`, copia allí la plantilla como
  `barullo.db` y construye la aplicación con `loadConfig` sobre un entorno propio (no el del proceso):
  `NODE_ENV=test`, `DATA_DIR` y `DATABASE_URL` apuntando ahí, `LOG_LEVEL=silent`,
  `PUBLIC_BASE_URL=http://test.local`, `IP_HASH_SECRET=test-secret`, más lo que venga en `options.env`.
- La aplicación se devuelve sin `ready()`: la prueba puede registrar rutas propias (`t.app.get(...)`) antes de su
  primera petición.
- `close()` cierra antes de borrar (Windows no deja borrar un fichero abierto) y borra con reintentos.
- Uso previsto en cada fichero de prueba: `const t = await createTestApp()` en `before` y `await t.close()` en
  `after`.

## 4. Pruebas de esta fase

Con `node:test` y `node:assert/strict`. Nombres de prueba en castellano, que digan qué demuestran.

| Fichero | Qué demuestra |
|---|---|
| `test/arch/schema.test.ts` | Lee `prisma/schema.prisma` y falla si aparece: un bloque `enum`; un campo `Json`, `Decimal`, `BigInt`, `Bytes` o `Unsupported`; un atributo `@db.`; un modelo sin `id Int @id @default(autoincrement())`; un campo marcado `// @texto largo` con `@default`; un proveedor que no sea `sqlite`. Y que hay 22 modelos |
| `test/arch/layers.test.ts` | Recorre `src/` (sin `generated/`) y falla si: un fichero fuera de `src/db/` importa `generated/prisma` o `@prisma/`; un fichero que no sea `*.data.ts` ni esté en `src/db/` usa el cliente (`.db.<modelo>.`, `tx.<modelo>.`, `$transaction`); aparece `$queryRaw` o `$executeRaw` fuera de `src/db/`; aparece `skipDuplicates`, `insensitive`, `createManyAndReturn` o `updateManyAndReturn`; aparece `process.env` fuera de `src/config.ts` y `src/env.ts`. Los mensajes de fallo dicen fichero y línea |
| `test/core/config.test.ts` | Valores por defecto; `DATA_DIR` relativo resuelto contra `backend/`; listas y booleanos; producción sin `IP_HASH_SECRET` o sin `PUBLIC_BASE_URL` lanza; `SITE_TZ` inventada lanza; el mensaje de error no contiene el valor |
| `test/core/db.test.ts` | (a) **La CLI y el servidor abren el mismo fichero**: sobre la base de una aplicación de prueba (creada por la CLI con las migraciones), insertar una fila con `better-sqlite3` directamente y leerla por `app.db`. (b) Modo WAL y claves foráneas activos. (c) Veinte escrituras simultáneas por el mismo cliente, incluidas transacciones, terminan todas bien. (d) **Dos procesos escribiendo a la vez** en el mismo fichero (un proceso hijo lanzado desde la prueba con un pequeño script auxiliar de `test/helpers/`) no dan error de base bloqueada. (e) Los tres ayudantes de `errors.ts` reconocen su caso real. (f) `sqliteFilePath` y `resolveDatabaseUrl` con rutas relativas, absolutas y con `\` |
| `test/core/health.test.ts` | `/health` y `/health/ready` responden 200 con su forma; con `uploads/` borrada o la base cerrada, `/health/ready` da 503 |
| `test/core/errors.test.ts` | Con rutas de prueba registradas en la propia prueba: cada función de `errors` da su estado, código y mensaje; una entrada que no valida da 400 con `fields` por campo y mensajes en castellano; JSON mal formado da 400; un cuerpo de más de 1 MiB da 413; una ruta inexistente da 404; un `throw new Error("secreto interno")` da 500 sin que `secreto interno` aparezca en la respuesta; una respuesta que no cumple su esquema da 500 genérico; una ruta con `config.rateLimit` de 2 da 429 `rate_limited` a la tercera |
| `test/core/docs.test.ts` | `/docs` responde HTML; el documento OpenAPI (`/docs/json`) incluye `/health` y el esquema `bearerAuth`; con `DOCS_ENABLED=0`, `/docs` da 404 |
| `test/core/headers.test.ts` | Las cabeceras de seguridad están en una respuesta normal; sin `CORS_ORIGINS` ningún origen recibe `access-control-allow-origin`; con uno configurado, ese sí y otro no; una ruta bajo `ADMIN_PREFIX` (aunque dé 404) lleva `cache-control: no-store` |
| `test/core/logging.test.ts` | Con `logStream` y nivel `info`: tras una petición con `Authorization: Bearer abc123` a `/health?email=a@b.es`, en lo registrado no aparecen ni `abc123` ni `a@b.es` |
| `test/core/revalidate.test.ts` | Sin URL no llama a `fetch`; con URL llama una vez, con el método, el cuerpo y la cabecera esperados; un `fetch` que rechaza o devuelve 500 no lanza y deja un aviso |
| `test/core/harness.test.ts` | Dos aplicaciones de prueba a la vez tienen bases distintas; `close()` deja borrada su carpeta; `setNow` cambia `app.now()` |

## 5. Documentación

Empieza `backend/README.md`, en castellano y sin relleno: qué es (dos líneas); requisitos (Node `^22.12` o `>=24`;
en este PC el del sistema es el 23.6.0 y hay un 26 en la ruta de la skill); las tres órdenes para arrancar desde
cero (`npm install`, `npm run db:deploy`, `npm run dev`); la tabla de scripts; dónde están las variables
(`.env.example`); las versiones instaladas (tabla con la salida real de `npm ls --depth=0`). Deja al final un
apartado `## Pendiente de las fases siguientes` vacío: lo completará la coordinadora.

## 6. Criterios de aceptación

1. **Desde una copia limpia, tres órdenes.** Copia `backend/` a una carpeta de la carpeta temporal del sistema sin
   `node_modules`, `data` ni `src/generated`, y allí `npm install`, `npm run db:deploy` y `npm test` terminan sin
   errores. Borra la copia al acabar.
2. `npm run typecheck` termina sin errores.
3. `npm test` termina sin fallos, y también pasándolo dos veces seguidas y con dos ejecuciones a la vez (dos
   terminales): la plantilla no se corrompe.
4. Con el servidor de verdad en un puerto libre (`PORT=0`, mira el puerto en su salida): `GET /health` y
   `GET /health/ready` dan 200, y `/docs` devuelve la página. Páralo al terminar.
5. La CLI de Prisma y el servidor abren el mismo fichero (prueba (a) de `db.test.ts`).
6. Dos escrituras simultáneas no devuelven error de base bloqueada (pruebas (c) y (d)).
7. La prueba de portabilidad del esquema pasa, y falla si se le da un esquema con un `enum` (compruébalo con una
   copia en memoria o temporal, no editando el esquema real).
8. Con el Node del sistema (23.6.0, es decir, sin anteponer el 26 al `PATH`), `npm test` se detiene con el mensaje
   de `check-node.mjs` y código 1.
9. `git status --short` (solo lectura) no muestra `backend/.env`, `backend/data`, `backend/node_modules` ni
   `backend/src/generated`, y sí `backend/.env.example`.
10. No has modificado `prisma/schema.prisma`, `plan.md`, `assets/`, `encargos/` ni nada fuera de `backend/`.

## 7. Qué debe traer el informe

Además de lo que pide la skill del encargo:

- La salida de `npm ls --depth=0` y la versión elegida de `fastify-plugin`, con su motivo.
- El árbol de ficheros creado.
- **Las firmas exportadas reales** de `src/paths.ts`, `src/db/index.ts`, `src/config.ts`, `src/lib/*.ts`,
  `src/app.ts` y `test/helpers/*.ts`, copiadas del código. Si alguna difiere de esta ficha, dilo junto a ella.
- Cómo quedó resuelta la convivencia de helmet y Swagger UI.
- El nombre exacto de la carpeta de la migración inicial.
- Cualquier comportamiento de Prisma 7.10, Fastify 5.12 o zod 4.6 que te haya sorprendido y que deban saber los
  agentes siguientes.
