// Esquemas de las imágenes: la subida, la gestión, las fotos de un álbum y los créditos públicos.
// Los de salida no llevan transformaciones (el proveedor serializa con z.encode); los de entrada son estrictos.
import { z } from "zod";
import { MEDIA_KINDS, zMediaKind } from "../../domain/lists.ts";
import { mediaSchema } from "../../lib/media.ts";
import { pageOf, paginationQuery } from "../../lib/pagination.ts";
import { idParams, isoInstant, zId, zIdParam, zInteger, zSwitch } from "../../lib/schemas.ts";
import { zNullable, zShort, zUrl } from "../../lib/text.ts";

export { idParams };

/** Lo más que puede tener el álbum de una noche (al sustituirlo y al subir con eventId). */
export const MAX_ALBUM_PHOTOS = 500;

const REPEATED_PHOTO = "Esa foto ya está antes en la lista.";

// ───────────────────────────────────────── Salida ─────────────────────────────────────────

/** La imagen en la administración: el objeto de imagen y todo lo demás menos `originalKey`, que no sale nunca. */
export const adminMediaSchema = mediaSchema.extend({
  kind: z.enum(MEDIA_KINDS),
  mime: z.string(),
  bytes: z.number().int().describe("Tamaño de la copia pública, en bytes"),
  sha256: z.string().describe("Huella SHA-256 del original, en hexadecimal"),
  hasWatermark: z.boolean(),
  hasOriginal: z.boolean().describe("Si se guarda el original. El original nunca se sirve"),
  storageKey: z.string().describe("Ruta de la copia pública dentro de uploads/, siempre con /"),
  creditTitle: z.string().nullable(),
  author: z.string().nullable(),
  license: z.string().nullable(),
  sourceUrl: z.string().nullable(),
  uploadedById: z.number().int().nullable(),
  createdAt: isoInstant,
  updatedAt: isoInstant,
});
export type AdminMediaOut = z.infer<typeof adminMediaSchema>;

/** Dónde se usa una imagen. Los tres primeros son identificadores de noche. */
const mediaUsageSchema = z.object({
  flyerOf: z.array(z.number().int()).describe("Noches que la tienen de cartel"),
  coverOf: z.array(z.number().int()).describe("Noches que la tienen de portada del álbum"),
  albumOf: z.array(z.number().int()).describe("Noches en cuyo álbum está"),
  pageBlocks: z.number().int().describe("Bloques de página que la usan"),
  artists: z.number().int().describe("Artistas que la tienen de foto"),
  site: z.boolean().describe("Si es la imagen del sitio"),
  pages: z.number().int().describe("Páginas que la tienen de imagen para redes"),
});
export type MediaUsage = z.infer<typeof mediaUsageSchema>;

export const adminMediaDetailSchema = adminMediaSchema.extend({ usage: mediaUsageSchema });
export type AdminMediaDetailOut = z.infer<typeof adminMediaDetailSchema>;

export const mediaPageSchema = pageOf(adminMediaSchema);

export const uploadResultSchema = z.object({
  media: adminMediaSchema,
  duplicates: z
    .array(z.number().int())
    .describe("Imágenes que ya existían con el mismo original (mismo SHA-256). Es un aviso: la subida se hace igual"),
});
export type UploadResultOut = z.infer<typeof uploadResultSchema>;

/** Un crédito público: el de cada imagen que tenga licencia. */
export const creditSchema = z.object({
  title: z.string().nullable().describe("Título de la obra (creditTitle)"),
  author: z.string().nullable(),
  license: z.string(),
  sourceUrl: z.string().nullable(),
  media: mediaSchema,
});
export type CreditOut = z.infer<typeof creditSchema>;

// ───────────────────────────────────────── Entrada ────────────────────────────────────────

/**
 * La subida, tal como llega del formulario `multipart/form-data` (el manejador lee las partes y las pone aquí):
 * el fichero en `file` y los campos de texto `kind`, `alt` y `eventId`.
 */
export const uploadBodySchema = z.strictObject({
  file: z
    .instanceof(Buffer, {
      error: (issue) => (issue.input === undefined ? "Falta el fichero de la imagen." : "Tiene que ser un fichero."),
    })
    .meta({ type: "string", format: "binary", description: "La imagen: JPEG, PNG, WebP o AVIF. Un solo fichero" }),
  kind: zMediaKind.describe("`foto` lleva marca de agua y sale en JPEG; `cartel` e `imagen`, no"),
  alt: zNullable(zShort()).describe("Texto alternativo"),
  eventId: z
    .preprocess((value) => (value === "" ? undefined : value), zIdParam().optional())
    .describe("Noche a cuyo álbum se añade la foto, al final. Solo para `foto`"),
});

export const mediaListQuery = paginationQuery.extend({
  kind: zMediaKind.optional(),
  eventId: zIdParam().optional().describe("Solo las fotos del álbum de esa noche, en su orden"),
  unused: zSwitch().optional().describe("1: solo las que no se usan en nada"),
});
export type MediaListQuery = z.infer<typeof mediaListQuery>;

function zFocus() {
  return zInteger({ min: 0, max: 100 });
}

/** Lo que se puede cambiar de una imagen. El tipo y el fichero no: para eso se sube otra. */
export const mediaUpdateSchema = z.strictObject({
  alt: zNullable(zShort()),
  focusX: zFocus().optional(),
  focusY: zFocus().optional(),
  creditTitle: zNullable(zShort()),
  author: zNullable(zShort()),
  license: zNullable(zShort()),
  sourceUrl: zNullable(zUrl()),
});
export type MediaUpdate = z.infer<typeof mediaUpdateSchema>;

/** La lista ordenada y completa de las fotos de un álbum. Un identificador no puede repetirse. */
export const albumPhotosSchema = z.strictObject({
  mediaIds: z
    .array(zId(), { error: "Tiene que ser una lista de identificadores de imagen." })
    .max(MAX_ALBUM_PHOTOS, `Como mucho ${MAX_ALBUM_PHOTOS} fotos.`)
    .superRefine((ids, ctx) => {
      const seen = new Set<number>();
      ids.forEach((id, index) => {
        if (seen.has(id)) ctx.addIssue({ code: "custom", path: [index], message: REPEATED_PHOTO });
        seen.add(id);
      });
    }),
});
