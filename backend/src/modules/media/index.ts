// Subida, tratamiento, marca de agua, ficheros, miniaturas y fotos de álbum. Pone sus propios prefijos. Los complementos que solo
// necesita este módulo (@fastify/multipart y @fastify/static) se registran aquí dentro, no en app.ts.
import fs from "node:fs/promises";
import path from "node:path";
import multipart from "@fastify/multipart";
import fastifyStatic from "@fastify/static";
import type { FastifyPluginAsync, FastifyReply } from "fastify";
import type { Config } from "../../config.ts";
import { errors } from "../../lib/errors.ts";
import { ADMIN_PREFIX, API_PREFIX } from "../../lib/http.ts";
import { BACKEND_ROOT } from "../../paths.ts";
import { albumAdminRoutes } from "./album.routes.ts";
import { creditsPublicRoutes } from "./credits.routes.ts";
import { mediaAdminRoutes } from "./media.routes.ts";
import { ensureThumb, THUMB_MIME } from "./thumbs.ts";
import { assertWordmark } from "./watermark.ts";

const WORDMARK_FILE = path.join(BACKEND_ROOT, "assets", "wordmark-kufi.svg");

/** Una clave de fichero nunca se reutiliza: la copia pública se puede guardar en caché un año sin volver a pedirla. */
const IMMUTABLE_FOR_A_YEAR = "public, max-age=31536000, immutable";

/**
 * Límites del formulario de subida: un fichero de hasta UPLOAD_MAX_MB y pocos campos cortos (los de verdad son tres:
 * kind, alt y eventId; un texto `corto` de 191 caracteres cabe de sobra en 4 KB).
 */
function uploadLimits(config: Config) {
  return { fileSize: config.uploadMaxBytes, files: 1, fields: 10, parts: 11, fieldSize: 4096, fieldNameSize: 100 };
}

/**
 * Cabeceras de cada imagen servida desde /uploads/, además del tipo que pone el servidor de ficheros. Con las de
 * seguridad por defecto (Cross-Origin-Resource-Policy: same-origin), la web, que está en otro dominio, no podría
 * mostrar las fotos: el permiso para incrustarlas desde otro origen es explícito.
 */
function setPublicImageHeaders(reply: FastifyReply): void {
  reply.header("x-content-type-options", "nosniff");
  reply.header("cache-control", IMMUTABLE_FOR_A_YEAR);
  reply.header("cross-origin-resource-policy", "cross-origin");
  reply.header("access-control-allow-origin", "*");
}

export const mediaModule: FastifyPluginAsync = async (app) => {
  const wordmarkSvg = await fs.readFile(WORDMARK_FILE, "utf8");
  assertWordmark(wordmarkSvg);

  await app.register(multipart, { limits: uploadLimits(app.config) });

  // Solo uploads/: los originales no tienen ninguna ruta. Sin listado de carpetas, sin fichero índice y sin ficheros
  // que empiecen por punto. Lo que no existe da el 404 común; un recorrido de directorios, el 403 común.
  await app.register(fastifyStatic, {
    root: app.config.uploadsDir,
    prefix: "/uploads/",
    decorateReply: false,
    list: false,
    index: false,
    redirect: false,
    dotfiles: "ignore",
    cacheControl: false,
    setHeaders: setPublicImageHeaders,
  });

  // La misma imagen que /uploads/<clave>, reducida y en WebP. Se hace la primera vez que se pide (thumbs.ts).
  app.get<{ Params: { "*": string } }>("/thumbs/*", { schema: { hide: true } }, async (request, reply) => {
    const file = await ensureThumb(app.config, request.params["*"]);
    if (file === null) throw errors.notFound();
    setPublicImageHeaders(reply);
    return reply.type(THUMB_MIME).send(await fs.readFile(file));
  });

  await app.register(creditsPublicRoutes, { prefix: API_PREFIX });
  await app.register(mediaAdminRoutes, { prefix: ADMIN_PREFIX, wordmarkSvg });
  await app.register(albumAdminRoutes, { prefix: ADMIN_PREFIX });
};
