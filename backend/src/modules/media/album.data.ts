// Las fotos del álbum de una noche. La lista se sustituye entera, en una transacción: reordena, añade y quita a la
// vez, y si algo no vale el álbum queda como estaba. La portada de la noche (coverId) no se toca; su updatedAt, sí.
import type { Ctx } from "../../lib/context.ts";
import { errors, type FieldErrors } from "../../lib/errors.ts";
import { mediaSelect, serializeMedia, type MediaOut } from "../../lib/media.ts";
import { eventExists, touchEvents } from "../../lib/shared.data.ts";
import { MISSING_EVENT, MISSING_MEDIA, ONLY_PHOTOS } from "./media.data.ts";

/**
 * Deja en el álbum de la noche `eventId` exactamente `mediaIds`, en ese orden (posiciones 0, 1, 2…), y devuelve las
 * fotos guardadas en su orden. 404 si la noche no existe; 400 en `mediaIds.<n>` si una imagen no existe o no es una
 * foto (que no se repitan lo comprueba el esquema de entrada).
 */
export async function replaceAlbumPhotos(ctx: Ctx, eventId: number, mediaIds: readonly number[]): Promise<MediaOut[]> {
  const photos = await ctx.db.$transaction(async (tx) => {
    if (!(await eventExists(tx, eventId))) throw errors.notFound(MISSING_EVENT);

    const found = await tx.media.findMany({
      where: { id: { in: [...mediaIds] } },
      select: { ...mediaSelect, kind: true },
      orderBy: { id: "asc" },
    });
    const byId = new Map(found.map((media) => [media.id, media]));
    const fields: FieldErrors = {};
    mediaIds.forEach((id, index) => {
      const kind = byId.get(id)?.kind;
      if (kind === undefined) fields[`mediaIds.${index}`] = [MISSING_MEDIA];
      else if (kind !== "foto") fields[`mediaIds.${index}`] = [ONLY_PHOTOS];
    });
    if (Object.keys(fields).length > 0) throw errors.validation(undefined, fields);

    await tx.photo.deleteMany({ where: { eventId } });
    await tx.photo.createMany({ data: mediaIds.map((mediaId, position) => ({ eventId, mediaId, position })) });
    // Prisma no mueve el updatedAt de la noche cuando cambian sus fotos, y la agenda lo da al sitemap.
    await touchEvents(tx, { id: eventId }, ctx.now);
    // Ya están validadas: todas existen y están en `byId`.
    return mediaIds.flatMap((id) => {
      const media = byId.get(id);
      return media === undefined ? [] : [media];
    });
  });
  return photos.map((media) => serializeMedia(media, ctx.config.publicBaseUrl));
}
