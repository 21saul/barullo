// Artistas: lo único de la agenda que lee y escribe la tabla Artist. Devuelve objetos con la forma de la API.
// Las listas se ordenan aquí, no en la base (ver order.ts): la base solo las da por id, para partir de un orden estable.
import { isForeignKeyViolation, type Prisma, type Tx } from "../../db/index.ts";
import type { Ctx } from "../../lib/context.ts";
import { orConflict } from "../../lib/db-errors.ts";
import { errors } from "../../lib/errors.ts";
import { mediaSelect, serializeMediaOrNull } from "../../lib/media.ts";
import { missingMediaIds, touchEvents } from "../../lib/shared.data.ts";
import { slugify, uniqueSlug } from "../../lib/slug.ts";
import type { AdminArtistOut, ArtistCreate, ArtistOut, ArtistUpdate } from "./artists.schemas.ts";
import { byName } from "./order.ts";

const NOT_FOUND = "Ese artista no existe.";
const SLUG_TAKEN = "Ya hay un artista con ese slug.";
const NO_SUCH_MEDIA = "Esa imagen no existe.";
/** Base del slug cuando el nombre no deja ninguno (solo signos, por ejemplo). */
const FALLBACK_SLUG = "artista";

const artistInclude = { photo: { select: mediaSelect } } satisfies Prisma.ArtistInclude;
type ArtistRow = Prisma.ArtistGetPayload<{ include: typeof artistInclude }>;

/** Residentes: primero los que tienen `position`, de menor a mayor; después los que no; en cada grupo, por nombre. */
function byResidentOrder(a: ArtistRow, b: ArtistRow): number {
  if (a.position !== b.position) {
    if (a.position === null) return 1;
    if (b.position === null) return -1;
    return a.position - b.position;
  }
  return byName(a, b);
}

function toArtistOut(row: ArtistRow, publicBaseUrl: string): ArtistOut {
  return {
    slug: row.slug,
    name: row.name,
    sound: row.sound,
    bio: row.bio,
    photo: serializeMediaOrNull(row.photo, publicBaseUrl),
    instagram: row.instagram,
    soundcloud: row.soundcloud,
    isResident: row.isResident,
    residentSince: row.residentSince,
    position: row.position,
  };
}

function toAdminArtistOut(row: ArtistRow, publicBaseUrl: string): AdminArtistOut {
  return {
    id: row.id,
    ...toArtistOut(row, publicBaseUrl),
    photoId: row.photoId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function withPerformancesMessage(nights: number): string {
  return nights === 1
    ? "No se puede borrar: tiene actuaciones en 1 noche."
    : `No se puede borrar: tiene actuaciones en ${nights} noches.`;
}

async function isSlugTaken(tx: Tx, slug: string, exceptId: number | null): Promise<boolean> {
  const other = await tx.artist.findUnique({ where: { slug }, select: { id: true } });
  return other !== null && other.id !== exceptId;
}

/** La foto, si llega una, tiene que existir: si no, 400 en `photoId`. */
async function checkPhoto(tx: Tx, photoId: number | null | undefined): Promise<void> {
  if (typeof photoId === "number" && (await missingMediaIds(tx, [photoId])).size > 0) {
    throw errors.field("photoId", NO_SUCH_MEDIA);
  }
}

/**
 * Público. `resident`: true, solo residentes, por su orden (los que no tienen, al final) y su nombre; false, solo los
 * demás, por nombre; null, todos por nombre.
 */
export async function listArtists(ctx: Ctx, resident: boolean | null): Promise<ArtistOut[]> {
  const rows = await ctx.db.artist.findMany({
    where: resident === null ? {} : { isResident: resident },
    include: artistInclude,
    orderBy: [{ id: "asc" }],
  });
  rows.sort(resident === true ? byResidentOrder : byName);
  return rows.map((row) => toArtistOut(row, ctx.config.publicBaseUrl));
}

export async function getArtistBySlug(ctx: Ctx, slug: string): Promise<ArtistOut> {
  const row = await ctx.db.artist.findUnique({ where: { slug }, include: artistInclude });
  if (row === null) throw errors.notFound(NOT_FOUND);
  return toArtistOut(row, ctx.config.publicBaseUrl);
}

/** Administración: por nombre; con `q`, solo los que lo llevan en el nombre o en el slug. */
export async function listAdminArtists(ctx: Ctx, q: string | null | undefined): Promise<AdminArtistOut[]> {
  const rows = await ctx.db.artist.findMany({
    where: q ? { OR: [{ name: { contains: q } }, { slug: { contains: q } }] } : {},
    include: artistInclude,
    orderBy: [{ id: "asc" }],
  });
  rows.sort(byName);
  return rows.map((row) => toAdminArtistOut(row, ctx.config.publicBaseUrl));
}

export async function getAdminArtist(ctx: Ctx, id: number): Promise<AdminArtistOut> {
  const row = await ctx.db.artist.findUnique({ where: { id }, include: artistInclude });
  if (row === null) throw errors.notFound(NOT_FOUND);
  return toAdminArtistOut(row, ctx.config.publicBaseUrl);
}

/** Sin slug, sale del nombre (con sufijo si ya existe). Un slug que ya usa otro artista: conflict. */
export async function createArtist(ctx: Ctx, input: ArtistCreate): Promise<AdminArtistOut> {
  // Una clave única repetida que se escape a la comprobación previa solo puede ser el slug.
  return orConflict(SLUG_TAKEN, () =>
    ctx.db.$transaction(async (tx) => {
      await checkPhoto(tx, input.photoId);
      if (input.slug !== undefined && (await isSlugTaken(tx, input.slug, null))) throw errors.conflict(SLUG_TAKEN);
      const slug =
        input.slug ??
        (await uniqueSlug(slugify(input.name) || FALLBACK_SLUG, (candidate) => isSlugTaken(tx, candidate, null)));
      const row = await tx.artist.create({
        data: {
          slug,
          name: input.name,
          sound: input.sound ?? null,
          bio: input.bio ?? null,
          photoId: input.photoId ?? null,
          instagram: input.instagram ?? null,
          soundcloud: input.soundcloud ?? null,
          isResident: input.isResident,
          residentSince: input.residentSince ?? null,
          position: input.position ?? null,
        },
        include: artistInclude,
      });
      return toAdminArtistOut(row, ctx.config.publicBaseUrl);
    }),
  );
}

/** Lo que no llega (`undefined`) no se toca; `null` vacía. El slug solo cambia si llega. */
export async function updateArtist(ctx: Ctx, id: number, input: ArtistUpdate): Promise<AdminArtistOut> {
  // Una clave única repetida que se escape a la comprobación previa solo puede ser el slug.
  return orConflict(SLUG_TAKEN, () =>
    ctx.db.$transaction(async (tx) => {
      const current = await tx.artist.findUnique({ where: { id }, select: { id: true } });
      if (current === null) throw errors.notFound(NOT_FOUND);
      await checkPhoto(tx, input.photoId);
      if (input.slug !== undefined && (await isSlugTaken(tx, input.slug, id))) throw errors.conflict(SLUG_TAKEN);
      const row = await tx.artist.update({
        where: { id },
        data: {
          slug: input.slug,
          name: input.name,
          sound: input.sound,
          bio: input.bio,
          photoId: input.photoId,
          instagram: input.instagram,
          soundcloud: input.soundcloud,
          isResident: input.isResident,
          residentSince: input.residentSince,
          position: input.position,
        },
        include: artistInclude,
      });
      // Su nombre y sus enlaces salen en el line-up público de sus noches.
      await touchEvents(tx, { performances: { some: { artistId: id } } }, ctx.now);
      return toAdminArtistOut(row, ctx.config.publicBaseUrl);
    }),
  );
}

/** Un artista con actuaciones no se borra: conflict con en cuántas noches actúa. */
export async function deleteArtist(ctx: Ctx, id: number): Promise<void> {
  try {
    await ctx.db.$transaction(async (tx) => {
      const artist = await tx.artist.findUnique({ where: { id }, select: { id: true } });
      if (artist === null) throw errors.notFound(NOT_FOUND);
      const nights = await tx.event.count({ where: { performances: { some: { artistId: id } } } });
      if (nights > 0) throw errors.conflict(withPerformancesMessage(nights));
      await tx.artist.delete({ where: { id }, select: { id: true } });
    });
  } catch (error) {
    // Red por si alguna noche lo añadió a su line-up entre la cuenta y el borrado.
    if (isForeignKeyViolation(error)) throw errors.conflict("No se puede borrar: tiene actuaciones.");
    throw error;
  }
}
