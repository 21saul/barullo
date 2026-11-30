// Noches y álbumes: lo único de la agenda que lee y escribe las noches, su line-up y sus géneros. Lee también las
// fotos de los álbumes (Photo y Media), que escribe el módulo de imágenes. Devuelve objetos con la forma de la API.
//
// Las reglas son las de la web (src/lib/events.ts), con `ahora` = ctx.now:
//   · publicada: publishedAt no es nulo. Ninguna lectura pública devuelve borradores;
//   · próxima: publicada, sin cerrar (endsAt >= ahora) y no cancelada. Una noche en curso sigue siendo próxima;
//   · pasada: publicada y ya cerrada (endsAt < ahora), canceladas incluidas;
//   · de un mes: publicada y con la apertura dentro del mes local (SITE_TZ), pasadas y canceladas incluidas;
//   · álbum: pasada, con la galería publicada y al menos una foto.
//
// Los instantes de las noches (createdAt, updatedAt, publishedAt) salen del reloj inyectable (ctx.now) y no del de
// Prisma: así un cambio solo del line-up o de los géneros también mueve updatedAt, que es lo que lee el sitemap.
import type { DbOrTx, Prisma, Tx } from "../../db/index.ts";
import {
  EVENT_KINDS,
  EVENT_STATUSES,
  RAMA_IDS,
  storedValue,
  TICKET_PROVIDERS,
  type EventStatus,
} from "../../domain/lists.ts";
import type { Ctx } from "../../lib/context.ts";
import { orConflict, orNotFound } from "../../lib/db-errors.ts";
import { monthKeyOf, monthRange, toLocalDateTime } from "../../lib/dates.ts";
import { errors, type FieldErrors } from "../../lib/errors.ts";
import { mediaSelect, serializeMedia, serializeMediaOrNull, type MediaOut } from "../../lib/media.ts";
import { skipTake, type Pagination } from "../../lib/pagination.ts";
import { missingMediaIds, touchEvents } from "../../lib/shared.data.ts";
import { slugify, uniqueSlug } from "../../lib/slug.ts";
import { fromParagraphs, toParagraphs } from "../../lib/text.ts";
import {
  isReservedEventSlug,
  type AdminEventOut,
  type AdminEventSummaryOut,
  type AdminLineupItemOut,
  type EventCreate,
  type EventDetailOut,
  type EventPeriod,
  type EventSlugOut,
  type EventSummaryOut,
  type EventUpdate,
  type LineupItemOut,
  type LineupLine,
  type MonthOut,
} from "./events.schemas.ts";

const EVENT_NOT_FOUND = "Esa noche no existe.";
const ALBUM_NOT_FOUND = "Ese álbum no existe.";
const SLUG_TAKEN = "Ya hay una noche con ese slug.";
const ENDS_BEFORE_START = "El cierre tiene que ser posterior a la apertura.";
const NEEDS_ROOM = "Hace falta la sala para publicar.";
const NEEDS_FLYER = "Hace falta un cartel para publicar.";
const NO_SUCH_VENUE = "Esa sala no existe.";
const NO_SUCH_MEDIA = "Esa imagen no existe.";
const NO_SUCH_ARTIST = "Ese artista no existe.";
/** Base del slug cuando el título no deja ninguno (solo signos, por ejemplo). */
const FALLBACK_SLUG = "noche";
const CANCELLED: EventStatus = "cancelado";

// ───────────────────────────────────────── Lectura ────────────────────────────────────────

const venueSelect = {
  slug: true,
  name: true,
  street: true,
  postalCode: true,
  city: true,
  region: true,
  country: true,
  lat: true,
  lng: true,
  capacity: true,
  mapsUrl: true,
} satisfies Prisma.VenueSelect;

const lineArtistSelect = { slug: true, name: true, soundcloud: true, instagram: true } satisfies Prisma.ArtistSelect;

/** Todo lo que hace falta para serializar una noche en una sola consulta, con todas las fotos de su álbum. */
const eventInclude = {
  venue: { select: venueSelect },
  flyer: { select: mediaSelect },
  cover: { select: mediaSelect },
  performances: {
    include: { artist: { select: lineArtistSelect } },
    orderBy: [{ position: "asc" }, { id: "asc" }],
  },
  genres: {
    include: { genre: { select: { name: true } } },
    orderBy: [{ position: "asc" }, { id: "asc" }],
  },
  photos: {
    include: { media: { select: mediaSelect } },
    orderBy: [{ position: "asc" }, { id: "asc" }],
  },
  _count: { select: { photos: true } },
} satisfies Prisma.EventInclude;

/** Lo mismo para un listado: de las fotos, solo el recuento y la primera (la portada de reserva). */
const eventListInclude = {
  ...eventInclude,
  photos: { ...eventInclude.photos, take: 1 },
} satisfies Prisma.EventInclude;

type EventRow = Prisma.EventGetPayload<{ include: typeof eventInclude }>;
type PerformanceRow = EventRow["performances"][number];

const BY_START_ASC: Prisma.EventOrderByWithRelationInput[] = [{ startsAt: "asc" }, { id: "asc" }];
const BY_START_DESC: Prisma.EventOrderByWithRelationInput[] = [{ startsAt: "desc" }, { id: "desc" }];

const PUBLISHED: Prisma.EventWhereInput = { publishedAt: { not: null } };

function upcomingWhere(now: Date): Prisma.EventWhereInput {
  return { ...PUBLISHED, endsAt: { gte: now }, status: { not: CANCELLED } };
}

function pastWhere(now: Date): Prisma.EventWhereInput {
  return { ...PUBLISHED, endsAt: { lt: now } };
}

function albumWhere(now: Date): Prisma.EventWhereInput {
  return { ...pastWhere(now), galleryPublished: true, photos: { some: {} } };
}

function isPast(endsAt: Date, now: Date): boolean {
  return endsAt.getTime() < now.getTime();
}

/** El nombre que se muestra: el de la línea y, si está vacío, el del artista. */
function displayName(row: PerformanceRow): string {
  if (row.name !== null && row.name !== "") return row.name;
  return row.artist?.name ?? "";
}

function toLineupItem(row: PerformanceRow): LineupItemOut {
  return {
    name: displayName(row),
    role: row.role,
    isHeadliner: row.isHeadliner,
    startTime: row.startTime,
    endTime: row.endTime,
    soundcloud: row.artist?.soundcloud ?? null,
    instagram: row.artist?.instagram ?? null,
    artistSlug: row.artist?.slug ?? null,
  };
}

function toAdminLineupItem(row: PerformanceRow): AdminLineupItemOut {
  return { ...toLineupItem(row), artistId: row.artistId, rawName: row.name };
}

/**
 * Lo común a todas las formas de una noche, salvo el line-up. `showPhotos`: si cuentan las fotos del álbum (en
 * público, solo con la galería publicada; en la administración, siempre). En `row.photos` pueden venir todas las
 * fotos o solo la primera.
 */
function eventFields(ctx: Ctx, row: EventRow, showPhotos: boolean): Omit<EventSummaryOut, "lineup"> {
  const timeZone = ctx.config.siteTz;
  const where = (field: string) => `La noche ${row.id}, en ${field},`;
  const firstPhoto = showPhotos ? row.photos[0]?.media : undefined;
  return {
    slug: row.slug,
    title: row.title,
    tagline: row.tagline,
    kind: storedValue(EVENT_KINDS, row.kind, where("kind")),
    status: storedValue(EVENT_STATUSES, row.status, where("status")),
    minAge: row.minAge,
    featured: row.featured,
    rama: row.rama === null ? null : storedValue(RAMA_IDS, row.rama, where("rama")),
    date: row.startsAt.toISOString(),
    endDate: row.endsAt.toISOString(),
    startsAtLocal: toLocalDateTime(row.startsAt, timeZone),
    endsAtLocal: toLocalDateTime(row.endsAt, timeZone),
    monthKey: monthKeyOf(row.startsAt, timeZone),
    tz: timeZone,
    room: row.room,
    venue: row.venue,
    genres: row.genres.map((line) => line.genre.name),
    flyer: serializeMediaOrNull(row.flyer, ctx.config.publicBaseUrl),
    cover: serializeMediaOrNull(row.cover ?? firstPhoto ?? row.flyer, ctx.config.publicBaseUrl),
    photoCount: showPhotos ? row._count.photos : 0,
    priceFrom: row.priceFromCents === null ? null : row.priceFromCents / 100,
    ticketUrl: row.ticketUrl,
    ticketProvider:
      row.ticketProvider === null ? null : storedValue(TICKET_PROVIDERS, row.ticketProvider, where("ticketProvider")),
    description: toParagraphs(row.description),
    isPast: isPast(row.endsAt, ctx.now),
  };
}

/** Las fotos del álbum, en orden: como URL (`gallery`) y como imágenes (`photos`). Vacías si no se muestran. */
function albumPhotos(ctx: Ctx, row: EventRow, showPhotos: boolean): { gallery: string[]; photos: MediaOut[] } {
  const photos = showPhotos ? row.photos.map((photo) => serializeMedia(photo.media, ctx.config.publicBaseUrl)) : [];
  return { gallery: photos.map((photo) => photo.src), photos };
}

function toEventSummary(ctx: Ctx, row: EventRow): EventSummaryOut {
  return { ...eventFields(ctx, row, row.galleryPublished), lineup: row.performances.map(toLineupItem) };
}

function toEventDetail(ctx: Ctx, row: EventRow): EventDetailOut {
  return { ...toEventSummary(ctx, row), ...albumPhotos(ctx, row, row.galleryPublished) };
}

function toAdminEventSummary(ctx: Ctx, row: EventRow): AdminEventSummaryOut {
  return {
    id: row.id,
    ...eventFields(ctx, row, true),
    lineup: row.performances.map(toAdminLineupItem),
    publishedAt: row.publishedAt === null ? null : row.publishedAt.toISOString(),
    isPublished: row.publishedAt !== null,
    galleryPublished: row.galleryPublished,
    venueId: row.venueId,
    flyerId: row.flyerId,
    coverId: row.coverId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toAdminEvent(ctx: Ctx, row: EventRow): AdminEventOut {
  return { ...toAdminEventSummary(ctx, row), ...albumPhotos(ctx, row, true) };
}

async function readEvent(db: DbOrTx, id: number): Promise<EventRow> {
  const row = await db.event.findUnique({ where: { id }, include: eventInclude });
  if (row === null) throw errors.notFound(EVENT_NOT_FOUND);
  return row;
}

/** Un listado público, sin todas las fotos de cada álbum. */
async function listSummaries(
  ctx: Ctx,
  where: Prisma.EventWhereInput,
  orderBy: Prisma.EventOrderByWithRelationInput[],
  limit: number | undefined,
): Promise<EventSummaryOut[]> {
  const rows = await ctx.db.event.findMany({ where, include: eventListInclude, orderBy, take: limit });
  return rows.map((row) => toEventSummary(ctx, row));
}

/** Próximas, de la más cercana a la más lejana. */
export async function listUpcomingEvents(ctx: Ctx, limit: number | undefined): Promise<EventSummaryOut[]> {
  return listSummaries(ctx, upcomingWhere(ctx.now), BY_START_ASC, limit);
}

/** Pasadas, de la más reciente a la más antigua. */
export async function listPastEvents(ctx: Ctx, limit: number | undefined): Promise<EventSummaryOut[]> {
  return listSummaries(ctx, pastWhere(ctx.now), BY_START_DESC, limit);
}

/** Las que empiezan en ese mes local (`AAAA-MM`), en orden. */
export async function listEventsOfMonth(ctx: Ctx, monthKey: string, limit: number | undefined): Promise<EventSummaryOut[]> {
  const { start, end } = monthRange(monthKey, ctx.config.siteTz);
  return listSummaries(ctx, { ...PUBLISHED, startsAt: { gte: start, lt: end } }, BY_START_ASC, limit);
}

/**
 * Meses locales con noches próximas y cuántas hay en cada uno. Son pocas: se agrupan aquí y no en la base. Las filas
 * llegan por fecha, así que los meses salen ya en orden.
 */
export async function listUpcomingMonths(ctx: Ctx): Promise<MonthOut[]> {
  const rows = await ctx.db.event.findMany({
    where: upcomingWhere(ctx.now),
    select: { startsAt: true },
    orderBy: BY_START_ASC,
  });
  const counts = new Map<string, number>();
  for (const row of rows) {
    const key = monthKeyOf(row.startsAt, ctx.config.siteTz);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].map(([key, count]) => ({ key, count }));
}

/** Todas las publicadas, por apertura: slug, último cambio y si ya pasó. */
export async function listEventSlugs(ctx: Ctx): Promise<EventSlugOut[]> {
  const rows = await ctx.db.event.findMany({
    where: PUBLISHED,
    select: { slug: true, updatedAt: true, endsAt: true },
    orderBy: BY_START_ASC,
  });
  return rows.map((row) => ({ slug: row.slug, updatedAt: row.updatedAt.toISOString(), isPast: isPast(row.endsAt, ctx.now) }));
}

/** Una noche publicada, con sus fotos. Un borrador no existe para el público. */
export async function getPublishedEvent(ctx: Ctx, slug: string): Promise<EventDetailOut> {
  const row = await ctx.db.event.findUnique({ where: { slug, AND: PUBLISHED }, include: eventInclude });
  if (row === null) throw errors.notFound(EVENT_NOT_FOUND);
  return toEventDetail(ctx, row);
}

/** Los álbumes, del más reciente al más antiguo, con todas sus fotos. */
export async function listAlbums(ctx: Ctx, limit: number | undefined): Promise<EventDetailOut[]> {
  const rows = await ctx.db.event.findMany({
    where: albumWhere(ctx.now),
    include: eventInclude,
    orderBy: BY_START_DESC,
    take: limit,
  });
  return rows.map((row) => toEventDetail(ctx, row));
}

/** Un álbum. Si la noche no lo es (no ha pasado, no tiene fotos o la galería no está publicada), not found. */
export async function getAlbum(ctx: Ctx, slug: string): Promise<EventDetailOut> {
  const row = await ctx.db.event.findUnique({ where: { slug, AND: albumWhere(ctx.now) }, include: eventInclude });
  if (row === null) throw errors.notFound(ALBUM_NOT_FOUND);
  return toEventDetail(ctx, row);
}

type AdminEventFilters = {
  published: boolean | undefined;
  period: EventPeriod | undefined;
  q: string | null | undefined;
};

/** Administración, borradores incluidos, de la más reciente a la más antigua. Sin las fotos: solo su recuento. */
export async function listAdminEvents(
  ctx: Ctx,
  filters: AdminEventFilters,
  pagination: Pagination,
): Promise<{ items: AdminEventSummaryOut[]; total: number }> {
  const conditions: Prisma.EventWhereInput[] = [];
  if (filters.published !== undefined) conditions.push({ publishedAt: filters.published ? { not: null } : null });
  if (filters.period === "upcoming") conditions.push({ endsAt: { gte: ctx.now } });
  if (filters.period === "past") conditions.push({ endsAt: { lt: ctx.now } });
  if (filters.q) conditions.push({ OR: [{ title: { contains: filters.q } }, { slug: { contains: filters.q } }] });
  const where: Prisma.EventWhereInput = { AND: conditions };

  const total = await ctx.db.event.count({ where });
  const rows = await ctx.db.event.findMany({
    where,
    include: eventListInclude,
    orderBy: BY_START_DESC,
    ...skipTake(pagination),
  });
  return { items: rows.map((row) => toAdminEventSummary(ctx, row)), total };
}

/** Una noche, publicada o no, con todas sus fotos. */
export async function getAdminEvent(ctx: Ctx, id: number): Promise<AdminEventOut> {
  return toAdminEvent(ctx, await readEvent(ctx.db, id));
}

// ──────────────────────────────────────── Escritura ───────────────────────────────────────

type References = Pick<EventUpdate, "venueId" | "flyerId" | "coverId" | "lineup">;

function addProblem(problems: FieldErrors, field: string, message: string): void {
  (problems[field] ??= []).push(message);
}

function throwIfProblems(problems: FieldErrors): void {
  if (Object.keys(problems).length > 0) throw errors.validation(undefined, problems);
}

function checkDates(problems: FieldErrors, startsAt: Date, endsAt: Date): void {
  if (endsAt.getTime() <= startsAt.getTime()) addProblem(problems, "endsAt", ENDS_BEFORE_START);
}

/**
 * Lo que exige una noche publicada: sala (el texto `room`) y cartel. Lo que llega `undefined` no se comprueba: en un
 * PATCH, un campo que no llega no cambia, y la regla es que una noche publicada no se quede sin ellos.
 */
function checkPublishable(problems: FieldErrors, room: string | undefined, flyerId: number | null | undefined): void {
  if (room !== undefined && room.trim() === "") addProblem(problems, "room", NEEDS_ROOM);
  if (flyerId === null) addProblem(problems, "flyerId", NEEDS_FLYER);
}

/** La sala, el cartel, la portada y los artistas del line-up que lleguen tienen que existir. */
async function checkReferences(tx: Tx, problems: FieldErrors, references: References): Promise<void> {
  const { venueId, flyerId, coverId, lineup } = references;
  if (typeof venueId === "number" && (await tx.venue.count({ where: { id: venueId } })) === 0) {
    addProblem(problems, "venueId", NO_SUCH_VENUE);
  }
  const images = [
    ["flyerId", flyerId],
    ["coverId", coverId],
  ] as const;
  const missing = await missingMediaIds(tx, images.flatMap(([, id]) => (typeof id === "number" ? [id] : [])));
  for (const [field, id] of images) {
    if (typeof id === "number" && missing.has(id)) addProblem(problems, field, NO_SUCH_MEDIA);
  }
  if (lineup === undefined) return;
  const artistIds = [...new Set(lineup.flatMap((line) => (typeof line.artistId === "number" ? [line.artistId] : [])))];
  if (artistIds.length === 0) return;
  const found = await tx.artist.findMany({
    where: { id: { in: artistIds } },
    select: { id: true },
    orderBy: [{ id: "asc" }],
  });
  const existing = new Set(found.map((artist) => artist.id));
  lineup.forEach((line, index) => {
    if (typeof line.artistId === "number" && !existing.has(line.artistId)) {
      addProblem(problems, `lineup.${index}.artistId`, NO_SUCH_ARTIST);
    }
  });
}

/** Euros con dos decimales como mucho → céntimos enteros. */
function toCents(euros: number | null | undefined): number | null {
  return euros === null || euros === undefined ? null : Math.round(euros * 100);
}

async function isSlugTaken(tx: Tx, slug: string, exceptId: number | null): Promise<boolean> {
  const other = await tx.event.findUnique({ where: { slug }, select: { id: true } });
  return other !== null && other.id !== exceptId;
}

/** Del título, sin acentos y en minúsculas; si ya existe o está reservado, con sufijo (-2, -3…). */
async function slugFromTitle(tx: Tx, title: string): Promise<string> {
  return uniqueSlug(
    slugify(title) || FALLBACK_SLUG,
    async (candidate) => isReservedEventSlug(candidate) || (await isSlugTaken(tx, candidate, null)),
  );
}

/** Sustituye el line-up entero: borra las líneas y crea las nuevas con position 0, 1, 2… en el orden recibido. */
async function replaceLineup(tx: Tx, eventId: number, lineup: LineupLine[]): Promise<void> {
  await tx.performance.deleteMany({ where: { eventId } });
  if (lineup.length === 0) return;
  await tx.performance.createMany({
    data: lineup.map((line, position) => ({
      eventId,
      position,
      artistId: line.artistId ?? null,
      name: line.name ?? null,
      role: line.role ?? null,
      isHeadliner: line.isHeadliner,
      startTime: line.startTime ?? null,
      endTime: line.endTime ?? null,
    })),
  });
}

/**
 * Sustituye la lista de géneros entera. La clave de un género es slugify(nombre): si ya existe uno con esa clave se
 * reutiliza (con su nombre); si no, se crea con el nombre recibido. Dos nombres con la misma clave cuentan como uno,
 * el primero. Los géneros que se quedan sin noches no se borran.
 */
async function replaceGenres(tx: Tx, eventId: number, names: string[]): Promise<void> {
  const nameBySlug = new Map<string, string>();
  for (const name of names) {
    const slug = slugify(name);
    if (!nameBySlug.has(slug)) nameBySlug.set(slug, name);
  }
  const existing = await tx.genre.findMany({
    where: { slug: { in: [...nameBySlug.keys()] } },
    select: { id: true, slug: true },
    orderBy: [{ id: "asc" }],
  });
  const idBySlug = new Map(existing.map((genre) => [genre.slug, genre.id]));
  const genreIds: number[] = [];
  for (const [slug, name] of nameBySlug) {
    const id = idBySlug.get(slug) ?? (await tx.genre.create({ data: { slug, name }, select: { id: true } })).id;
    genreIds.push(id);
  }
  await tx.eventGenre.deleteMany({ where: { eventId } });
  if (genreIds.length === 0) return;
  await tx.eventGenre.createMany({ data: genreIds.map((genreId, position) => ({ eventId, genreId, position })) });
}

/**
 * Crea una noche como borrador, con su line-up y sus géneros, en una sola transacción: si algo no vale (fechas, una
 * referencia que no existe, un slug ocupado), no se guarda nada.
 */
export async function createEvent(ctx: Ctx, input: EventCreate): Promise<AdminEventOut> {
  // Una clave única repetida que se escape a la comprobación previa solo puede ser el slug.
  return orConflict(SLUG_TAKEN, () =>
    ctx.db.$transaction(async (tx) => {
      const problems: FieldErrors = {};
      checkDates(problems, input.startsAt, input.endsAt);
      await checkReferences(tx, problems, input);
      throwIfProblems(problems);
      if (input.slug !== undefined && (await isSlugTaken(tx, input.slug, null))) throw errors.conflict(SLUG_TAKEN);
      const slug = input.slug ?? (await slugFromTitle(tx, input.title));

      const { id } = await tx.event.create({
        data: {
          slug,
          title: input.title,
          tagline: input.tagline ?? null,
          kind: input.kind,
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          room: input.room ?? "",
          venueId: input.venueId ?? null,
          rama: input.rama ?? null,
          flyerId: input.flyerId ?? null,
          coverId: input.coverId ?? null,
          priceFromCents: toCents(input.priceFrom),
          ticketUrl: input.ticketUrl ?? null,
          ticketProvider: input.ticketProvider ?? null,
          status: input.status,
          minAge: input.minAge,
          description: fromParagraphs(input.description),
          featured: input.featured,
          galleryPublished: input.galleryPublished,
          publishedAt: null,
          createdAt: ctx.now,
          updatedAt: ctx.now,
        },
        select: { id: true },
      });
      if (input.lineup !== undefined) await replaceLineup(tx, id, input.lineup);
      if (input.genres !== undefined) await replaceGenres(tx, id, input.genres);
      return toAdminEvent(ctx, await readEvent(tx, id));
    }),
  );
}

/**
 * Modifica una noche en una sola transacción. Lo que no llega no se toca y `null` vacía; `lineup` y `genres`, si
 * llegan, sustituyen la lista entera. Las fechas se comparan con el resultado final, y a una noche publicada no se le
 * puede quitar la sala ni el cartel. Si algo no vale, no se guarda nada.
 */
export async function updateEvent(ctx: Ctx, id: number, input: EventUpdate): Promise<AdminEventOut> {
  // Una clave única repetida que se escape a la comprobación previa solo puede ser el slug.
  return orConflict(SLUG_TAKEN, () =>
    ctx.db.$transaction(async (tx) => {
      const current = await tx.event.findUnique({
        where: { id },
        select: { startsAt: true, endsAt: true, publishedAt: true },
      });
      if (current === null) throw errors.notFound(EVENT_NOT_FOUND);
      // `room` vacía se guarda como texto vacío; `undefined`, no se toca.
      const room = input.room === undefined ? undefined : (input.room ?? "");

      const problems: FieldErrors = {};
      checkDates(problems, input.startsAt ?? current.startsAt, input.endsAt ?? current.endsAt);
      await checkReferences(tx, problems, input);
      if (current.publishedAt !== null) checkPublishable(problems, room, input.flyerId);
      throwIfProblems(problems);
      if (input.slug !== undefined && (await isSlugTaken(tx, input.slug, id))) throw errors.conflict(SLUG_TAKEN);

      await tx.event.update({
        where: { id },
        data: {
          slug: input.slug,
          title: input.title,
          tagline: input.tagline,
          kind: input.kind,
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          room,
          venueId: input.venueId,
          rama: input.rama,
          flyerId: input.flyerId,
          coverId: input.coverId,
          priceFromCents: input.priceFrom === undefined ? undefined : toCents(input.priceFrom),
          ticketUrl: input.ticketUrl,
          ticketProvider: input.ticketProvider,
          status: input.status,
          minAge: input.minAge,
          description: input.description === undefined ? undefined : fromParagraphs(input.description),
          featured: input.featured,
          galleryPublished: input.galleryPublished,
        },
        select: { id: true },
      });
      if (input.lineup !== undefined) await replaceLineup(tx, id, input.lineup);
      if (input.genres !== undefined) await replaceGenres(tx, id, input.genres);
      await touchEvents(tx, { id }, ctx.now);
      return toAdminEvent(ctx, await readEvent(tx, id));
    }),
  );
}

/** Borra la noche; la base borra con ella sus líneas, sus géneros y sus fotos de álbum. Las imágenes se quedan. */
export async function deleteEvent(ctx: Ctx, id: number): Promise<void> {
  await orNotFound(EVENT_NOT_FOUND, () => ctx.db.event.delete({ where: { id }, select: { id: true } }));
}

/** Publica si tiene sala y cartel; si no, 400 con cada falta en su campo. Si ya estaba publicada, no cambia publishedAt. */
export async function publishEvent(ctx: Ctx, id: number): Promise<AdminEventOut> {
  return ctx.db.$transaction(async (tx) => {
    const current = await tx.event.findUnique({
      where: { id },
      select: { room: true, flyerId: true, publishedAt: true },
    });
    if (current === null) throw errors.notFound(EVENT_NOT_FOUND);
    const problems: FieldErrors = {};
    checkPublishable(problems, current.room, current.flyerId);
    throwIfProblems(problems);
    if (current.publishedAt === null) {
      await tx.event.update({ where: { id }, data: { publishedAt: ctx.now, updatedAt: ctx.now }, select: { id: true } });
    }
    return toAdminEvent(ctx, await readEvent(tx, id));
  });
}

/** Vuelve a borrador. */
export async function unpublishEvent(ctx: Ctx, id: number): Promise<AdminEventOut> {
  return ctx.db.$transaction(async (tx) => {
    const current = await tx.event.findUnique({ where: { id }, select: { publishedAt: true } });
    if (current === null) throw errors.notFound(EVENT_NOT_FOUND);
    if (current.publishedAt !== null) {
      await tx.event.update({ where: { id }, data: { publishedAt: null, updatedAt: ctx.now }, select: { id: true } });
    }
    return toAdminEvent(ctx, await readEvent(tx, id));
  });
}
