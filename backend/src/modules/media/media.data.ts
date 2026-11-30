// Las imágenes en la base y en disco: la subida (ficheros y fila), la gestión y los créditos públicos. Devuelve
// objetos con la forma de la API. Las transacciones son cortas: los ficheros se escriben y se borran fuera de ellas.
import crypto from "node:crypto";
import { isForeignKeyViolation, type DbOrTx, type Media, type Prisma } from "../../db/index.ts";
import { MEDIA_KINDS, storedValue, type MediaKind } from "../../domain/lists.ts";
import type { Ctx } from "../../lib/context.ts";
import { orNotFound } from "../../lib/db-errors.ts";
import { errors } from "../../lib/errors.ts";
import { mediaSelect, serializeMedia } from "../../lib/media.ts";
import { pageResult, skipTake, type PageResult } from "../../lib/pagination.ts";
import { eventExists, touchEvents } from "../../lib/shared.data.ts";
import { MAX_ALBUM_PHOTOS } from "./media.schemas.ts";
import type {
  AdminMediaDetailOut,
  AdminMediaOut,
  CreditOut,
  MediaListQuery,
  MediaUpdate,
  MediaUsage,
  UploadResultOut,
} from "./media.schemas.ts";
import type { ProcessedImage } from "./processing.ts";
import { newStorageKey, originalKeyFor, removeIfExists, writeAtomic } from "./storage.ts";
import { removeThumb } from "./thumbs.ts";

export const MISSING_MEDIA = "Esa imagen no existe.";
export const MISSING_EVENT = "Esa noche no existe.";
export const ONLY_PHOTOS = "Solo las fotos van a un álbum.";
const ALBUM_FULL = `El álbum ya tiene ${MAX_ALBUM_PHOTOS} fotos: no caben más.`;
const IN_USE = "No se puede borrar: la imagen está en uso.";

/** Todo lo que hace falta para saber dónde se usa una imagen (plan §5.3: los siete usos). */
const usageInclude = {
  eventFlyers: { select: { id: true }, orderBy: { id: "asc" } },
  eventCovers: { select: { id: true }, orderBy: { id: "asc" } },
  photos: { select: { eventId: true }, orderBy: [{ eventId: "asc" }, { id: "asc" }] },
  _count: { select: { pageBlocks: true, artistPhotos: true, siteOrgImages: true, pageOgImages: true } },
} satisfies Prisma.MediaInclude;
type MediaWithUsage = Prisma.MediaGetPayload<{ include: typeof usageInclude }>;

/** Las que no se usan en nada: ni cartel, ni portada, ni álbum, ni bloque, ni artista, ni sitio, ni página. */
const unusedWhere = {
  eventFlyers: { none: {} },
  eventCovers: { none: {} },
  photos: { none: {} },
  pageBlocks: { none: {} },
  artistPhotos: { none: {} },
  siteOrgImages: { none: {} },
  pageOgImages: { none: {} },
} satisfies Prisma.MediaWhereInput;

function toAdminMedia(row: Media, publicBaseUrl: string): AdminMediaOut {
  return {
    ...serializeMedia(row, publicBaseUrl),
    kind: storedValue(MEDIA_KINDS, row.kind, `La imagen ${row.id}, en kind,`),
    mime: row.mime,
    bytes: row.bytes,
    sha256: row.sha256,
    hasWatermark: row.hasWatermark,
    hasOriginal: row.originalKey !== null,
    storageKey: row.storageKey,
    creditTitle: row.creditTitle,
    author: row.author,
    license: row.license,
    sourceUrl: row.sourceUrl,
    uploadedById: row.uploadedById,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function usageOf(row: MediaWithUsage): MediaUsage {
  return {
    flyerOf: row.eventFlyers.map((event) => event.id),
    coverOf: row.eventCovers.map((event) => event.id),
    albumOf: row.photos.map((photo) => photo.eventId),
    pageBlocks: row._count.pageBlocks,
    artists: row._count.artistPhotos,
    site: row._count.siteOrgImages > 0,
    pages: row._count.pageOgImages,
  };
}

function isInUse(usage: MediaUsage): boolean {
  return (
    usage.flyerOf.length > 0 ||
    usage.coverOf.length > 0 ||
    usage.albumOf.length > 0 ||
    usage.pageBlocks > 0 ||
    usage.artists > 0 ||
    usage.site ||
    usage.pages > 0
  );
}

// ───────────────────────────────────────── Subida ─────────────────────────────────────────

/**
 * La noche existe y su álbum no está lleno; si no, 400 en eventId. Devuelve la posición de una foto nueva al final
 * del álbum.
 */
async function checkAlbumRoom(db: DbOrTx, eventId: number): Promise<number> {
  if (!(await eventExists(db, eventId))) throw errors.field("eventId", MISSING_EVENT);
  const album = await db.photo.aggregate({ where: { eventId }, _count: { _all: true }, _max: { position: true } });
  if (album._count._all >= MAX_ALBUM_PHOTOS) throw errors.field("eventId", ALBUM_FULL);
  return (album._max.position ?? -1) + 1;
}

/** Antes de tratar la imagen: si va a un álbum, tiene que ser una foto y la noche tiene que existir (400 en eventId). */
export async function checkAlbumTarget(ctx: Ctx, eventId: number, kind: MediaKind): Promise<void> {
  if (kind !== "foto") throw errors.field("eventId", ONLY_PHOTOS);
  await checkAlbumRoom(ctx.db, eventId);
}

type NewUpload = {
  original: Buffer;
  processed: ProcessedImage;
  kind: MediaKind;
  alt: string | null;
  eventId: number | null;
  uploadedById: number;
};

type UploadKeys = { sha256: string; storageKey: string; originalKey: string };

/**
 * Escribe el original intacto en `originals/` y la copia pública en `uploads/` y, en una transacción, la fila `Media`
 * y, si hay `eventId`, la foto al final del álbum (y el updatedAt de la noche). Si algo falla en cualquier paso, borra
 * los ficheros que haya escrito y no queda fila.
 */
async function storeUpload(ctx: Ctx, upload: NewUpload, keys: UploadKeys): Promise<{ row: Media; duplicates: number[] }> {
  const { config } = ctx;
  const { sha256, storageKey, originalKey } = keys;
  const written: { baseDir: string; key: string }[] = [];
  try {
    await writeAtomic(config, config.originalsDir, originalKey, upload.original);
    written.push({ baseDir: config.originalsDir, key: originalKey });
    await writeAtomic(config, config.uploadsDir, storageKey, upload.processed.data);
    written.push({ baseDir: config.uploadsDir, key: storageKey });

    return await ctx.db.$transaction(async (tx) => {
      const { eventId } = upload;
      // La noche se comprobó antes de tratar la imagen, pero puede haberse borrado (o llenado) mientras tanto.
      const position = eventId === null ? null : await checkAlbumRoom(tx, eventId);
      const previous = await tx.media.findMany({ where: { sha256 }, select: { id: true }, orderBy: { id: "asc" } });
      const created = await tx.media.create({
        data: {
          kind: upload.kind,
          storageKey,
          originalKey,
          mime: upload.processed.mime,
          width: upload.processed.width,
          height: upload.processed.height,
          bytes: upload.processed.data.length,
          sha256,
          alt: upload.alt,
          hasWatermark: upload.processed.hasWatermark,
          uploadedById: upload.uploadedById,
        },
      });
      if (eventId !== null && position !== null) {
        await tx.photo.create({ data: { eventId, mediaId: created.id, position } });
        // Prisma no mueve el updatedAt de la noche cuando cambian sus fotos, y la agenda lo da al sitemap.
        await touchEvents(tx, { id: eventId }, ctx.now);
      }
      return { row: created, duplicates: previous.map((media) => media.id) };
    });
  } catch (error) {
    // El error que cuenta es el de la subida: se lanza ese aunque no se pudiera borrar algún fichero.
    await Promise.allSettled(written.map(({ baseDir, key }) => removeIfExists(baseDir, key)));
    throw error;
  }
}

/**
 * Guarda una subida ya tratada (ficheros y fila, o nada). `duplicates` son las imágenes que ya tenían el mismo SHA-256
 * del original: es un aviso, la subida se hace igual.
 */
export async function saveUpload(ctx: Ctx, upload: NewUpload): Promise<UploadResultOut> {
  const storageKey = newStorageKey(upload.kind, upload.processed.ext, ctx.now);
  const keys = {
    sha256: crypto.createHash("sha256").update(upload.original).digest("hex"),
    storageKey,
    originalKey: originalKeyFor(storageKey, upload.processed.originalExt),
  };
  const { row, duplicates } = await storeUpload(ctx, upload, keys);
  return { media: toAdminMedia(row, ctx.config.publicBaseUrl), duplicates };
}

// ──────────────────────────────────────── Gestión ─────────────────────────────────────────

/** Por `id` descendente. Con `eventId`, las fotos de ese álbum en su orden. `unused=1`: las que no se usan en nada. */
export async function listMedia(
  ctx: Ctx,
  query: MediaListQuery,
): Promise<PageResult<AdminMediaOut>> {
  const where: Prisma.MediaWhereInput = {
    ...(query.kind === undefined ? {} : { kind: query.kind }),
    ...(query.unused === true ? unusedWhere : {}),
  };
  const { skip, take } = skipTake(query);
  const base = ctx.config.publicBaseUrl;

  if (query.eventId !== undefined) {
    const photoWhere = { eventId: query.eventId, media: where } satisfies Prisma.PhotoWhereInput;
    const total = await ctx.db.photo.count({ where: photoWhere });
    const photos = await ctx.db.photo.findMany({
      where: photoWhere,
      include: { media: true },
      orderBy: [{ position: "asc" }, { id: "asc" }],
      skip,
      take,
    });
    return pageResult(photos.map((photo) => toAdminMedia(photo.media, base)), total, query);
  }

  const total = await ctx.db.media.count({ where });
  const rows = await ctx.db.media.findMany({ where, orderBy: { id: "desc" }, skip, take });
  return pageResult(rows.map((row) => toAdminMedia(row, base)), total, query);
}

export async function getMedia(ctx: Ctx, id: number): Promise<AdminMediaDetailOut> {
  const row = await ctx.db.media.findUnique({ where: { id }, include: usageInclude });
  if (!row) throw errors.notFound(MISSING_MEDIA);
  return { ...toAdminMedia(row, ctx.config.publicBaseUrl), usage: usageOf(row) };
}

/** Lo que no llega no se toca; `null` vacía. El tipo y el fichero no se cambian. */
export async function updateMedia(ctx: Ctx, id: number, input: MediaUpdate): Promise<AdminMediaOut> {
  const row = await orNotFound(MISSING_MEDIA, () =>
    ctx.db.media.update({
      where: { id },
      data: {
        alt: input.alt,
        focusX: input.focusX,
        focusY: input.focusY,
        creditTitle: input.creditTitle,
        author: input.author,
        license: input.license,
        sourceUrl: input.sourceUrl,
      },
    }),
  );
  return toAdminMedia(row, ctx.config.publicBaseUrl);
}

type DeletedMedia = { storageKey: string; originalKey: string | null; hadLicense: boolean };

/**
 * Borra la fila si la imagen no se usa en nada (409 si se usa) y devuelve las claves de los ficheros que hay que
 * borrar después. El original solo se devuelve si ninguna otra imagen apunta al mismo.
 */
async function deleteMediaRow(ctx: Ctx, id: number): Promise<DeletedMedia> {
  try {
    return await ctx.db.$transaction(async (tx) => {
      const row = await tx.media.findUnique({ where: { id }, include: usageInclude });
      if (!row) throw errors.notFound(MISSING_MEDIA);
      if (isInUse(usageOf(row))) throw errors.conflict(IN_USE);
      await tx.media.delete({ where: { id } });
      const originalShared =
        row.originalKey !== null && (await tx.media.count({ where: { originalKey: row.originalKey } })) > 0;
      return {
        storageKey: row.storageKey,
        originalKey: originalShared ? null : row.originalKey,
        hadLicense: row.license !== null,
      };
    });
  } catch (error) {
    // Red por si un uso nuevo del esquema no estuviera en la comprobación: la base no deja borrar una imagen en uso.
    if (isForeignKeyViolation(error)) throw errors.conflict(IN_USE);
    throw error;
  }
}

/**
 * Borra una imagen libre: la fila y **después** sus ficheros (la copia pública, su miniatura si se llegó a hacer y el
 * original). Un fichero que ya no estaba no es un error. Devuelve si tenía licencia: entonces cambian los créditos
 * públicos.
 */
export async function deleteMedia(ctx: Ctx, id: number): Promise<{ hadLicense: boolean }> {
  const removed = await deleteMediaRow(ctx, id);
  await removeIfExists(ctx.config.uploadsDir, removed.storageKey);
  await removeThumb(ctx.config, removed.storageKey);
  if (removed.originalKey !== null) await removeIfExists(ctx.config.originalsDir, removed.originalKey);
  return { hadLicense: removed.hadLicense };
}

// ──────────────────────────────────────── Créditos ────────────────────────────────────────

/** Las imágenes con licencia, por `id`, con su autoría. */
export async function listCredits(ctx: Ctx): Promise<CreditOut[]> {
  const rows = await ctx.db.media.findMany({
    where: { license: { not: null } },
    select: { ...mediaSelect, creditTitle: true, author: true, license: true, sourceUrl: true },
    orderBy: { id: "asc" },
  });
  return rows.map((row) => ({
    title: row.creditTitle,
    author: row.author,
    // El `where` ya deja fuera las que no tienen: el tipo de Prisma no lo sabe.
    license: row.license ?? "",
    sourceUrl: row.sourceUrl,
    media: serializeMedia(row, ctx.config.publicBaseUrl),
  }));
}
