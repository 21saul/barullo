// Salas: lo único de la agenda que lee y escribe la tabla Venue. Devuelve objetos con la forma de la API.
// La lista se ordena aquí, no en la base (ver order.ts): la base solo la da por id, para partir de un orden estable.
import { isForeignKeyViolation, type Prisma, type Tx } from "../../db/index.ts";
import type { Ctx } from "../../lib/context.ts";
import { orConflict } from "../../lib/db-errors.ts";
import { errors } from "../../lib/errors.ts";
import { touchEvents } from "../../lib/shared.data.ts";
import { slugify, uniqueSlug } from "../../lib/slug.ts";
import { byName } from "./order.ts";
import type { VenueCreate, VenueOut, VenueUpdate } from "./venues.schemas.ts";

const NOT_FOUND = "Esa sala no existe.";
const SLUG_TAKEN = "Ya hay una sala con ese slug.";
/** Base del slug cuando el nombre no deja ninguno (solo signos, por ejemplo). */
const FALLBACK_SLUG = "sala";

const venueInclude = { _count: { select: { events: true } } } satisfies Prisma.VenueInclude;
type VenueRow = Prisma.VenueGetPayload<{ include: typeof venueInclude }>;

function toVenueOut(row: VenueRow): VenueOut {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    street: row.street,
    postalCode: row.postalCode,
    city: row.city,
    region: row.region,
    country: row.country,
    lat: row.lat,
    lng: row.lng,
    capacity: row.capacity,
    mapsUrl: row.mapsUrl,
    eventCount: row._count.events,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function inUseMessage(nights: number): string {
  return nights === 1 ? "No se puede borrar: la usa 1 noche." : `No se puede borrar: la usan ${nights} noches.`;
}

async function isSlugTaken(tx: Tx, slug: string, exceptId: number | null): Promise<boolean> {
  const other = await tx.venue.findUnique({ where: { slug }, select: { id: true } });
  return other !== null && other.id !== exceptId;
}

/** Todas, por nombre. */
export async function listVenues(ctx: Ctx): Promise<VenueOut[]> {
  const rows = await ctx.db.venue.findMany({ include: venueInclude, orderBy: [{ id: "asc" }] });
  rows.sort(byName);
  return rows.map(toVenueOut);
}

export async function getVenue(ctx: Ctx, id: number): Promise<VenueOut> {
  const row = await ctx.db.venue.findUnique({ where: { id }, include: venueInclude });
  if (row === null) throw errors.notFound(NOT_FOUND);
  return toVenueOut(row);
}

/** Sin slug, sale del nombre (con sufijo si ya existe). Un slug que ya usa otra sala: conflict. */
export async function createVenue(ctx: Ctx, input: VenueCreate): Promise<VenueOut> {
  // Una clave única repetida que se escape a la comprobación previa solo puede ser el slug.
  return orConflict(SLUG_TAKEN, () =>
    ctx.db.$transaction(async (tx) => {
      if (input.slug !== undefined && (await isSlugTaken(tx, input.slug, null))) throw errors.conflict(SLUG_TAKEN);
      const slug =
        input.slug ??
        (await uniqueSlug(slugify(input.name) || FALLBACK_SLUG, (candidate) => isSlugTaken(tx, candidate, null)));
      const row = await tx.venue.create({
        data: {
          slug,
          name: input.name,
          street: input.street ?? null,
          postalCode: input.postalCode ?? null,
          city: input.city ?? null,
          region: input.region ?? null,
          country: input.country ?? null,
          lat: input.lat ?? null,
          lng: input.lng ?? null,
          capacity: input.capacity ?? null,
          mapsUrl: input.mapsUrl ?? null,
        },
        include: venueInclude,
      });
      return toVenueOut(row);
    }),
  );
}

/** Lo que no llega (`undefined`) no se toca; `null` vacía. El slug solo cambia si llega. */
export async function updateVenue(ctx: Ctx, id: number, input: VenueUpdate): Promise<VenueOut> {
  // Una clave única repetida que se escape a la comprobación previa solo puede ser el slug.
  return orConflict(SLUG_TAKEN, () =>
    ctx.db.$transaction(async (tx) => {
      const current = await tx.venue.findUnique({ where: { id }, select: { id: true } });
      if (current === null) throw errors.notFound(NOT_FOUND);
      if (input.slug !== undefined && (await isSlugTaken(tx, input.slug, id))) throw errors.conflict(SLUG_TAKEN);
      const row = await tx.venue.update({
        where: { id },
        data: {
          slug: input.slug,
          name: input.name,
          street: input.street,
          postalCode: input.postalCode,
          city: input.city,
          region: input.region,
          country: input.country,
          lat: input.lat,
          lng: input.lng,
          capacity: input.capacity,
          mapsUrl: input.mapsUrl,
        },
        include: venueInclude,
      });
      // Su dirección sale en la ficha pública de las noches que la usan.
      await touchEvents(tx, { venueId: id }, ctx.now);
      return toVenueOut(row);
    }),
  );
}

/** Una sala que usa alguna noche no se borra: conflict con cuántas la usan. */
export async function deleteVenue(ctx: Ctx, id: number): Promise<void> {
  try {
    await ctx.db.$transaction(async (tx) => {
      const venue = await tx.venue.findUnique({ where: { id }, include: venueInclude });
      if (venue === null) throw errors.notFound(NOT_FOUND);
      if (venue._count.events > 0) throw errors.conflict(inUseMessage(venue._count.events));
      await tx.venue.delete({ where: { id }, select: { id: true } });
    });
  } catch (error) {
    // Red por si una noche empezó a usarla entre la cuenta y el borrado.
    if (isForeignKeyViolation(error)) throw errors.conflict("No se puede borrar: la usa alguna noche.");
    throw error;
  }
}
