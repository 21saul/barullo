import "./lib/zod-locale.ts";
import fs from "node:fs/promises";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "fastify-type-provider-zod";
import packageJson from "../package.json" with { type: "json" };
import { authPlugin } from "./auth/index.ts";
import type { Config } from "./config.ts";
import { closeDatabase, openDatabase, type Db } from "./db/index.ts";
import { healthRoutes } from "./health.ts";
import { registerErrorHandling } from "./lib/error-handler.ts";
import { AppError, ERROR_CODES, errors } from "./lib/errors.ts";
import { ADMIN_PREFIX } from "./lib/http.ts";
import { createNotifier } from "./lib/revalidate.ts";
import { agendaModule } from "./modules/agenda/index.ts";
import { inboxModule } from "./modules/inbox/index.ts";
import { mediaModule } from "./modules/media/index.ts";
import { siteModule } from "./modules/site/index.ts";
import { panelPlugin } from "./panel/index.ts";

export type BuildOptions = {
  config: Config;
  db?: Db; // si no viene, la abre con config.databaseUrl y la cierra en onClose; si viene, no la cierra
  now?: () => Date; // reloj inyectable; por defecto () => new Date()
  fetch?: typeof fetch; // para el aviso de cambios
  logStream?: { write(msg: string): void }; // destino del registro (lo usan las pruebas)
};

/** Los módulos de negocio, en este orden. Cada uno pone sus propios prefijos: añadir una ruta no toca este fichero. */
const MODULES = [agendaModule, siteModule, mediaModule, inboxModule];

const BODY_LIMIT_BYTES = 1024 * 1024;

const NOT_UTF8 =
  "El cuerpo no está en UTF-8. Si lo escribes en la consola de Windows, mándalo desde un fichero guardado en UTF-8.";
/** `fatal`: una secuencia que no es UTF-8 lanza, en lugar de convertirse en «�». */
const UTF8 = new TextDecoder("utf-8", { fatal: true });

/**
 * El lector de `application/json`. Sustituye al de Fastify por dos cosas: un cuerpo vacío con esa cabecera cuenta
 * como sin cuerpo (cualquier cliente que la pone siempre lo manda así en un DELETE o un POST sin datos), y un cuerpo
 * que no es UTF-8 se rechaza. El análisis sigue siendo el de Fastify, con su protección contra `__proto__` y
 * `constructor`; el límite de tamaño lo aplica Fastify antes de llegar aquí.
 */
function registerJsonParser(app: FastifyInstance): void {
  const parseJson = app.getDefaultJsonParser("error", "error");
  app.addContentTypeParser<Buffer>("application/json", { parseAs: "buffer" }, (request, body, done) => {
    if (body.length === 0) {
      done(null, undefined);
      return;
    }
    let text: string;
    try {
      text = UTF8.decode(body);
    } catch {
      done(errors.validation(NOT_UTF8), undefined);
      return;
    }
    parseJson(request, text, done);
  });
}

function pathOf(url: string): string {
  const end = url.indexOf("?");
  return end === -1 ? url : url.slice(0, end);
}

function isAdminPath(url: string): boolean {
  const path = pathOf(url);
  return path === ADMIN_PREFIX || path.startsWith(`${ADMIN_PREFIX}/`);
}

/** En el registro, de cada petición solo el método, la ruta sin consulta y su identificador: ni IP ni agente. */
function serializeRequest(request: FastifyRequest): { method: string; url: string; id: string } {
  return { method: request.method, url: pathOf(request.url), id: request.id };
}

/** Lo que /docs tiene que contar además de los campos de cada ruta. Markdown. */
function apiDescription(siteTz: string): string {
  const errorRows = ERROR_CODES.map((code) => `| \`${code}\` | ${new AppError(code).status} |`);
  return [
    "API de Barullo: lectura pública, formularios y administración del contenido.",
    "",
    "## Sesión",
    "",
    "`POST /api/v1/admin/auth/login` con `{ email, password }` (o `{ username, password }`) devuelve un `token`. Va en la cabecera",
    "`Authorization: Bearer <token>` (en esta página, botón «Authorize»). Todo lo que cuelga de `/api/v1/admin`",
    "la exige: sin ella, 401. Hay dos roles, `editor` y `admin`; lo que solo puede hacer `admin` da 403 a `editor`.",
    "",
    "## Errores",
    "",
    "Siempre `{ error: { code, message, fields? } }`. `fields` lleva los mensajes de cada campo, con su ruta separada",
    "por puntos (`lineup.0.name`); lo que no es de un campo va bajo `_`.",
    "",
    "| Código | Estado |",
    "|---|---|",
    ...errorRows,
    "",
    "## Colecciones",
    "",
    "`{ items }`, y además `total`, `page` y `pageSize` cuando hay paginación (`?page=` y `?pageSize=`).",
    "",
    "## Fechas",
    "",
    `Una fecha y hora sin zona (\`2026-11-27T23:59\`) es hora de \`${siteTz}\`; con zona, se respeta. La respuesta`,
    "trae el instante en UTC y, al lado, la hora local ya calculada. Un día suelto es `AAAA-MM-DD` y una hora, `HH:MM`.",
    "",
    "## Modificar (`PATCH`)",
    "",
    "Solo lo que cambia: un campo que no se envía no se toca, y `null` lo vacía.",
    "",
    "## Sustituir una lista (`PUT`)",
    "",
    "La lista entera y en su orden. Cada elemento lleva solo sus campos editables: los de solo lectura que devuelve",
    "el `GET`, como `id` o `position`, se rechazan. Los elementos se vuelven a crear, así que sus `id` cambian.",
    "",
    "## Textos",
    "",
    "Texto plano en UTF-8, sin HTML ni Markdown. Los textos largos van como lista de párrafos.",
    "",
    "## Imágenes",
    "",
    "Siempre el mismo objeto: `{ id, src, width, height, alt, focus }`, con `src` absoluta y `focus` como",
    "`{ x, y }` de 0 a 100.",
  ].join("\n");
}

/**
 * La política de contenido de helmet, para las páginas de /docs, sin `upgrade-insecure-requests`: con esa directiva,
 * si /docs se abre por http desde una dirección que no es localhost, el navegador pide por https las hojas y los
 * scripts de Swagger UI, fallan y la página se queda en blanco (comprobado en Chrome). El resto de la política se
 * mantiene, y el resto del servicio conserva la de helmet entera.
 */
function docsContentSecurityPolicy(header: string): string {
  return header
    .split(";")
    .map((directive) => directive.trim())
    .filter((directive) => directive !== "" && directive !== "upgrade-insecure-requests")
    .join(";");
}

async function setUp(app: FastifyInstance, config: Config, db: Db, options: BuildOptions): Promise<void> {
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  // Antes de registrar nada: cada contexto hijo copia los lectores del padre al crearse.
  registerJsonParser(app);

  await Promise.all(
    [config.uploadsDir, config.originalsDir, config.thumbsDir, config.tmpDir].map((dir) =>
      fs.mkdir(dir, { recursive: true }),
    ),
  );

  app.decorate("config", config);
  app.decorate("db", db);
  app.decorate("now", options.now ?? (() => new Date()));
  app.decorate(
    "notifyChange",
    createNotifier({ config, log: app.log, ...(options.fetch === undefined ? {} : { fetch: options.fetch }) }),
  );

  await app.register(helmet);
  await app.register(cors, {
    // Siempre una lista: con un texto suelto, @fastify/cors lo devolvería a cualquier origen.
    origin: config.corsOrigins.length > 0 ? config.corsOrigins : false,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    allowedHeaders: ["content-type", "authorization"],
    credentials: false,
  });
  await app.register(rateLimit, {
    global: false,
    // Sin keyGenerator propio: el del complemento usa request.ip normalizada y agrupa las IPv6 por /64.
    errorResponseBuilder: () => errors.rateLimited(),
  });

  if (config.docsEnabled) {
    await app.register(swagger, {
      openapi: {
        info: { title: "Barullo API", version: packageJson.version, description: apiDescription(config.siteTz) },
        components: { securitySchemes: { bearerAuth: { type: "http", scheme: "bearer" } } },
      },
      transform: jsonSchemaTransform,
    });
    await app.register(swaggerUi, { routePrefix: "/docs", transformStaticCSP: docsContentSecurityPolicy });
  }

  registerErrorHandling(app);

  await app.register(healthRoutes);

  app.addHook("onSend", async (request, reply, payload) => {
    if (isAdminPath(request.url)) reply.header("cache-control", "no-store");
    return payload;
  });

  await app.register(authPlugin);
  for (const plugin of MODULES) await app.register(plugin);
  await app.register(panelPlugin);
}

/**
 * Construye la aplicación con todo registrado, pero sin `ready()` y sin escuchar: una prueba puede añadir rutas
 * propias antes de su primera petición (`inject()` y `listen()` ya llaman a `ready()`).
 */
export async function buildApp(options: BuildOptions): Promise<FastifyInstance> {
  const { config } = options;
  const ownsDb = options.db === undefined;
  const db = options.db ?? (await openDatabase(config.databaseUrl));

  const app = Fastify({
    trustProxy: config.trustProxy.length > 0 ? config.trustProxy : false,
    bodyLimit: BODY_LIMIT_BYTES,
    logger: {
      level: config.logLevel,
      redact: { paths: ["req.headers.authorization", "req.headers.cookie"], censor: "[oculto]" },
      serializers: { req: serializeRequest },
      ...(options.logStream === undefined ? {} : { stream: options.logStream }),
    },
  }).withTypeProvider<ZodTypeProvider>();
  if (ownsDb) app.addHook("onClose", () => closeDatabase(db));

  try {
    await setUp(app, config, db, options);
  } catch (error) {
    if (ownsDb) await closeDatabase(db);
    throw error;
  }
  return app;
}
