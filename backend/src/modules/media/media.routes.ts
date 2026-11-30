// Imágenes en la administración: subida y gestión. Todo bajo ADMIN_PREFIX (con sesión; basta el rol editor).
//
// La subida llega en `multipart/form-data`. El gancho `preValidation` de la ruta lee las partes (después de la guarda
// de sesión, que va en `onRequest`: sin sesión, el cuerpo no se lee) y deja en `request.body` el fichero y los campos;
// después Fastify valida ese cuerpo con `uploadBodySchema`, el mismo esquema que se ve en /docs. Los errores del
// complemento multipart se traducen aquí al error de la API que les toca: ninguno puede acabar en 500.
import type { FastifyRequest } from "fastify";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { currentUser } from "../../auth/index.ts";
import { ctxOf } from "../../lib/context.ts";
import { AppError, errors } from "../../lib/errors.ts";
import { errorResponses } from "../../lib/http.ts";
import { noContent } from "../../lib/schemas.ts";
import { checkAlbumTarget, deleteMedia, getMedia, listMedia, saveUpload, updateMedia } from "./media.data.ts";
import {
  adminMediaDetailSchema,
  adminMediaSchema,
  idParams,
  mediaListQuery,
  mediaPageSchema,
  mediaUpdateSchema,
  uploadBodySchema,
  uploadResultSchema,
} from "./media.schemas.ts";
import { MAX_INPUT_PIXELS, MIN_PHOTO_SHORT_SIDE, processImage } from "./processing.ts";

const TAG = "Admin · Imágenes";

const ONE_FILE = "Solo se puede subir un fichero por petición.";
const TOO_MANY_FIELDS = "Sobran campos: solo se admiten file, kind, alt y eventId.";
const REPEATED_FIELD = "Este campo viene repetido.";
const FIELD_TOO_LONG = "Es demasiado largo.";
const NOT_UTF8 =
  "El texto no está en UTF-8. Si lo escribes en la consola de Windows, mándalo desde un fichero guardado en UTF-8.";
const MALFORMED = "La petición no se entiende: el formulario multipart está mal formado.";

const MEGABYTE = 1024 * 1024;
const megabytes = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2 });

/** Los campos de una imagen que salen en los créditos públicos (`/media/credits` y el legal `creditos`). */
const CREDIT_FIELDS = ["creditTitle", "author", "license", "sourceUrl"] as const;

function errorCodeOf(error: unknown): unknown {
  return typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
}

/**
 * Lo que lanza el complemento multipart (o el analizador que lleva dentro), traducido por su código:
 * cuerpo que no es multipart (406 en el complemento) → 415; fichero demasiado grande → 413; más de un fichero →
 * 400 en `file`; demasiados campos o partes → 400; cualquier otro fallo al leer el formulario → 400.
 */
function uploadError(error: unknown, maxBytes: number): AppError {
  if (error instanceof AppError) return error;
  switch (errorCodeOf(error)) {
    case "FST_INVALID_MULTIPART_CONTENT_TYPE":
      return errors.unsupportedMediaType();
    case "FST_REQ_FILE_TOO_LARGE":
      return errors.payloadTooLarge(`El fichero es demasiado grande: como mucho ${megabytes.format(maxBytes / MEGABYTE)} MB.`);
    case "FST_FILES_LIMIT":
      return errors.field("file", ONE_FILE);
    case "FST_FIELDS_LIMIT":
    case "FST_PARTS_LIMIT":
      return errors.validation(TOO_MANY_FIELDS);
    default:
      // Formulario mal formado o cortado, campo JSON que no lo es, nombre de campo prohibido…
      return errors.validation(MALFORMED);
  }
}

/**
 * Lee las partes del formulario a memoria (el fichero está acotado por UPLOAD_MAX_MB) y las deja en `request.body`:
 * cada fichero como Buffer y cada campo como texto. El nombre y el tipo que declara el fichero no se usan para nada.
 */
async function readUploadParts(request: FastifyRequest): Promise<void> {
  const body: Record<string, unknown> = {};
  try {
    for await (const part of request.parts()) {
      if (Object.hasOwn(body, part.fieldname)) throw errors.field(part.fieldname, REPEATED_FIELD);
      if (part.type === "file") {
        body[part.fieldname] = await part.toBuffer();
      } else {
        if (part.valueTruncated) throw errors.field(part.fieldname, FIELD_TOO_LONG);
        // Un byte que no es UTF-8 llega como el carácter de sustitución: el texto ya no es el que se escribió.
        if (typeof part.value === "string" && part.value.includes("�")) throw errors.field(part.fieldname, NOT_UTF8);
        body[part.fieldname] = part.value;
      }
    }
  } catch (error) {
    throw uploadError(error, request.server.config.uploadMaxBytes);
  }
  request.body = body;
}

/** La descripción de la subida en /docs, con los valores de la configuración en marcha. */
export function uploadDescription(config: { uploadMaxBytes: number; mediaMaxEdge: number }): string {
  const maxMb = megabytes.format(config.uploadMaxBytes / MEGABYTE);
  const maxMegapixels = MAX_INPUT_PIXELS / 1_000_000;
  return [
    "Formulario `multipart/form-data` con un solo fichero en `file` y los campos de texto `kind`, `alt` y `eventId`, " +
      "en UTF-8.",
    `Entran JPEG, PNG, WebP y AVIF, reconocidos por su contenido; no entran HEIC, GIF, SVG ni animaciones (415). ` +
      `Como mucho ${maxMb} MB y ${maxMegapixels} megapíxeles (413).`,
    `Se guarda el original intacto (nunca se sirve) y una copia pública reducida a un lado largo de ` +
      `${config.mediaMaxEdge} px, orientada y sin metadatos. Una \`foto\` sale en JPEG con marca de agua y su lado ` +
      `corto tiene que medir al menos ${MIN_PHOTO_SHORT_SIDE} px; un \`cartel\` y una \`imagen\` conservan su formato.`,
    "`eventId` solo vale con `kind=foto`: la añade al final del álbum de esa noche.",
    "Un `cartel` no se enlaza aquí a ninguna noche: se enlaza después con `PATCH /admin/events/:id` (`flyerId`); la " +
      "portada de un álbum, con `coverId`.",
    "`duplicates` avisa de las imágenes que ya tenían el mismo original: la subida se hace igual.",
  ].join("\n\n");
}

export const mediaAdminRoutes: FastifyPluginAsyncZod<{ wordmarkSvg: string }> = async (app, options) => {
  const { wordmarkSvg } = options;

  app.post(
    "/media",
    {
      schema: {
        tags: [TAG],
        summary: "Sube una imagen",
        description: uploadDescription(app.config),
        consumes: ["multipart/form-data"],
        body: uploadBodySchema,
        response: { 201: uploadResultSchema, ...errorResponses(400, 401, 413, 415) },
      },
      preValidation: readUploadParts,
    },
    async (request, reply) => {
      const user = currentUser(request);
      const ctx = ctxOf(app);
      const { file, kind, alt, eventId } = request.body;
      if (eventId !== undefined) await checkAlbumTarget(ctx, eventId, kind);
      const processed = await processImage(file, { kind, maxEdge: ctx.config.mediaMaxEdge, wordmarkSvg });
      const result = await saveUpload(ctx, {
        original: file,
        processed,
        kind,
        alt: alt ?? null,
        eventId: eventId ?? null,
        uploadedById: user.id,
      });
      if (eventId !== undefined) app.notifyChange("events", "albums");
      return reply.status(201).send(result);
    },
  );

  app.get(
    "/media",
    {
      schema: {
        tags: [TAG],
        summary: "Lista las imágenes",
        description:
          "Por `id` descendente, con filtros por tipo (`kind`) y por uso (`unused=1`: las que no se usan en nada). Con " +
          "`eventId`, las fotos del álbum de esa noche en su orden.",
        querystring: mediaListQuery,
        response: { 200: mediaPageSchema, ...errorResponses(400, 401) },
      },
    },
    async (request) => listMedia(ctxOf(app), request.query),
  );

  app.get(
    "/media/:id",
    {
      schema: {
        tags: [TAG],
        summary: "Devuelve una imagen y dónde se usa",
        params: idParams,
        response: { 200: adminMediaDetailSchema, ...errorResponses(400, 401, 404) },
      },
    },
    async (request) => getMedia(ctxOf(app), request.params.id),
  );

  app.patch(
    "/media/:id",
    {
      schema: {
        tags: [TAG],
        summary: "Modifica el texto alternativo, el foco o los créditos de una imagen",
        description:
          "Todo es opcional: lo que no llega no se toca y `null` vacía. El tipo y el fichero no se cambian: para eso " +
          "se sube otra imagen.",
        params: idParams,
        body: mediaUpdateSchema,
        response: { 200: adminMediaSchema, ...errorResponses(400, 401, 404) },
      },
    },
    async (request) => {
      const media = await updateMedia(ctxOf(app), request.params.id, request.body);
      const touchesCredits = CREDIT_FIELDS.some((field) => request.body[field] !== undefined);
      if (touchesCredits) app.notifyChange("events", "albums", "pages", "site", "legal");
      else app.notifyChange("events", "albums", "pages", "site");
      return media;
    },
  );

  app.delete(
    "/media/:id",
    {
      schema: {
        tags: [TAG],
        summary: "Borra una imagen",
        description:
          "No se puede borrar una imagen en uso (409): cartel o portada de una noche, foto de un álbum, bloque de " +
          "página, foto de artista, imagen del sitio o de una página. Se borran la fila y sus dos ficheros.",
        params: idParams,
        response: { 204: noContent, ...errorResponses(400, 401, 404, 409) },
      },
    },
    async (request, reply) => {
      const { hadLicense } = await deleteMedia(ctxOf(app), request.params.id);
      // Una imagen libre no sale en ninguna página; si tenía licencia, salía en los créditos públicos.
      if (hadLicense) app.notifyChange("legal");
      return reply.status(204).send(null);
    },
  );
};
