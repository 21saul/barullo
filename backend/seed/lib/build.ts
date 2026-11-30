// Del contenido de seed/data a las filas de la base, sin tocarla: identificadores explícitos (1, 2, 3… en el orden
// de los JSON; la demostración desde 9001), referencias entre tablas, fechas en UTC y toda la validación cruzada
// (fotos que no existen, textos alternativos o focos que chocan, bloques que el registro no admite…). Si algo no
// vale, SeedError con el fichero y el elemento, antes de copiar ningún fichero y de abrir la transacción.
import type { Prisma } from "../../src/db/index.ts";
import { validateBlocks, BLOCK_REGISTRY, type BlockData } from "../../src/domain/blocks.ts";
import { MENUS } from "../../src/domain/lists.ts";
import { assertLegalMarkers } from "../../src/domain/markers.ts";
import { parseDateTime } from "../../src/lib/dates.ts";
import { AppError } from "../../src/lib/errors.ts";
import { slugify } from "../../src/lib/slug.ts";
import { fromParagraphs } from "../../src/lib/text.ts";
import { messageOf } from "./cli.ts";
import type { BlockJson, DateRule, SeedData, SeedEvent } from "./data.ts";
import { ruleToInstant } from "./demo-dates.ts";
import { SeedError } from "./errors.ts";
import type { ImageFacts } from "./images.ts";

/** createdAt y updatedAt de todas las filas sembradas: así sembrar dos veces deja la base idéntica. */
export const SEED_EPOCH = new Date("2026-11-24T00:00:00.000Z");
/** Primer id de cada tabla en los datos de demostración: los reales no se mueven. */
export const DEMO_FIRST_ID = 9001;
/** Las fotos de las galerías y los carteles de events.json. */
export const REAL_PHOTO_COUNT = 84;
/** La sala de las noches reales (venues.json). */
export const REAL_EVENTS_VENUE = "kingston-club";
const PUBLISHED_DAYS_BEFORE = 7;
const DAY_MS = 86_400_000;
const DEFAULT_FOCUS = 50;
const JPEG = "image/jpeg";

/** Las tablas que llena la siembra: el «contenido». User, Session y el buzón no se tocan nunca. */
export const CONTENT_TABLES = [
  "Event",
  "Performance",
  "Genre",
  "EventGenre",
  "Artist",
  "Venue",
  "Media",
  "Photo",
  "SiteSettings",
  "SocialLink",
  "OpeningHours",
  "NavLink",
  "Page",
  "PageBlock",
  "Faq",
  "LegalDoc",
  "LegalSection",
] as const;
export type ContentTable = (typeof CONTENT_TABLES)[number];

export type SeedRows = {
  Event: Prisma.EventCreateManyInput[];
  Performance: Prisma.PerformanceCreateManyInput[];
  Genre: Prisma.GenreCreateManyInput[];
  EventGenre: Prisma.EventGenreCreateManyInput[];
  Artist: Prisma.ArtistCreateManyInput[];
  Venue: Prisma.VenueCreateManyInput[];
  Media: Prisma.MediaCreateManyInput[];
  Photo: Prisma.PhotoCreateManyInput[];
  SiteSettings: Prisma.SiteSettingsCreateManyInput[];
  SocialLink: Prisma.SocialLinkCreateManyInput[];
  OpeningHours: Prisma.OpeningHoursCreateManyInput[];
  NavLink: Prisma.NavLinkCreateManyInput[];
  Page: Prisma.PageCreateManyInput[];
  PageBlock: Prisma.PageBlockCreateManyInput[];
  Faq: Prisma.FaqCreateManyInput[];
  LegalDoc: Prisma.LegalDocCreateManyInput[];
  LegalSection: Prisma.LegalSectionCreateManyInput[];
};

/** Una imagen que hay que medir y, después, guardar. */
export type PlannedMedia = {
  id: number;
  key: string;
  kind: "foto" | "imagen";
  /** Si se busca su original en media-originales/ (solo las fotos reales). */
  withOriginal: boolean;
  hasWatermark: boolean;
  alt: string | null;
  focusX: number;
  focusY: number;
  creditTitle: string | null;
  author: string | null;
  license: string | null;
  sourceUrl: string | null;
};

export type SeedPlan = {
  media: PlannedMedia[];
  /** Todas las filas menos las de Media, que necesitan las medidas de cada imagen. */
  rows: Omit<SeedRows, "Media">;
};

const stamps = { createdAt: SEED_EPOCH, updatedAt: SEED_EPOCH };

/** Un contador de ids que empieza en `first`. */
function counter(first: number): () => number {
  let next = first;
  return () => next++;
}

// ─── Textos alternativos y focos ──────────────────────────────────────────────────────────────────────────────

type Sourced<T> = { value: T; from: string };

/**
 * Reúne el texto alternativo y el foco de cada imagen desde todos sus orígenes. Una imagen tiene uno solo de cada
 * (plan §5.3): si dos orígenes le dan valores distintos, la siembra falla diciendo cuáles.
 */
export class PhotoFacts {
  private readonly alts = new Map<string, Sourced<string>>();
  private readonly foci = new Map<string, Sourced<{ x: number; y: number }>>();

  setAlt(key: string, alt: string, from: string): void {
    const previous = this.alts.get(key);
    if (previous !== undefined && previous.value !== alt) {
      throw new SeedError(
        `La imagen ${key} recibe dos textos alternativos distintos: «${previous.value}» (${previous.from}) y «${alt}» (${from}).`,
      );
    }
    if (previous === undefined) this.alts.set(key, { value: alt, from });
  }

  setFocus(key: string, focus: { x: number; y: number }, from: string): void {
    const previous = this.foci.get(key);
    if (previous !== undefined && (previous.value.x !== focus.x || previous.value.y !== focus.y)) {
      throw new SeedError(
        `La imagen ${key} recibe dos focos distintos: ${previous.value.x} ${previous.value.y} (${previous.from}) y ` +
          `${focus.x} ${focus.y} (${from}).`,
      );
    }
    if (previous === undefined) this.foci.set(key, { value: focus, from });
  }

  alt(key: string): string | null {
    return this.alts.get(key)?.value ?? null;
  }

  focus(key: string): { x: number; y: number } {
    return this.foci.get(key)?.value ?? { x: DEFAULT_FOCUS, y: DEFAULT_FOCUS };
  }
}

// ─── Piezas ───────────────────────────────────────────────────────────────────────────────────────────────────

function idOf(ids: ReadonlyMap<string, number>, key: string, where: string): number {
  const id = ids.get(key);
  if (id === undefined) throw new SeedError(`${where}: la imagen ${key} no es ninguna de las que se siembran.`);
  return id;
}

function instant(local: string, timeZone: string, where: string): Date {
  try {
    return parseDateTime(local, timeZone);
  } catch (error) {
    throw new SeedError(`${where}: ${messageOf(error)}`);
  }
}

function describeAppError(error: AppError): string {
  const fields = Object.entries(error.fields ?? {}).map(([field, messages]) => `${field}: ${messages.join(" ")}`);
  return fields.length > 0 ? fields.join("; ") : error.message;
}

type EventDates = { startsAt: Date; endsAt: Date };

type EventContext = {
  mediaIds: ReadonlyMap<string, number>;
  genres: Map<string, number>;
  nextGenreId: () => number;
  rows: Omit<SeedRows, "Media">;
  ids: { event: () => number; performance: () => number; eventGenre: () => number; photo: () => number };
};

/** La noche y sus líneas, géneros y fotos. */
function addEvent(
  ctx: EventContext,
  event: SeedEvent,
  where: string,
  extra: {
    dates: EventDates;
    venueId: number | null;
    coverId: number | null;
    publishedAt: Date;
    galleryPublished: boolean;
    artistOf: (name: string) => number | null;
  },
): void {
  const { startsAt, endsAt } = extra.dates;
  if (endsAt.getTime() <= startsAt.getTime()) throw new SeedError(`${where}: el cierre no es posterior a la apertura.`);
  const eventId = ctx.ids.event();
  ctx.rows.Event.push({
    id: eventId,
    slug: event.slug,
    title: event.title,
    tagline: event.tagline,
    kind: event.kind,
    startsAt,
    endsAt,
    room: event.room,
    venueId: extra.venueId,
    rama: event.rama,
    flyerId: idOf(ctx.mediaIds, event.flyer.file, `${where}, cartel`),
    coverId: extra.coverId,
    priceFromCents: event.priceFrom === null ? null : Math.round(event.priceFrom * 100),
    ticketUrl: event.ticketUrl,
    ticketProvider: event.ticketProvider,
    status: event.status,
    minAge: event.minAge,
    description: fromParagraphs(event.description),
    featured: event.featured,
    galleryPublished: extra.galleryPublished,
    publishedAt: extra.publishedAt,
    ...stamps,
  });
  event.lineup.forEach((line, position) => {
    ctx.rows.Performance.push({
      id: ctx.ids.performance(),
      eventId,
      artistId: extra.artistOf(line.name),
      name: line.name,
      role: line.role,
      isHeadliner: line.isHeadliner,
      position,
      ...stamps,
    });
  });
  const seenGenres = new Set<number>();
  let genrePosition = 0;
  for (const name of event.genres) {
    const slug = slugify(name);
    let genreId = ctx.genres.get(slug);
    if (genreId === undefined) {
      genreId = ctx.nextGenreId();
      ctx.genres.set(slug, genreId);
      ctx.rows.Genre.push({ id: genreId, slug, name, ...stamps });
    }
    // Dos nombres con el mismo slug en una noche cuentan como uno (como en la API).
    if (seenGenres.has(genreId)) continue;
    seenGenres.add(genreId);
    ctx.rows.EventGenre.push({ id: ctx.ids.eventGenre(), eventId, genreId, position: genrePosition++, ...stamps });
  }
  event.gallery.forEach((file, position) => {
    ctx.rows.Photo.push({
      id: ctx.ids.photo(),
      eventId,
      mediaId: idOf(ctx.mediaIds, file, `${where}, galería`),
      position,
      ...stamps,
    });
  });
}

function emptyRows(): Omit<SeedRows, "Media"> {
  return {
    Event: [],
    Performance: [],
    Genre: [],
    EventGenre: [],
    Artist: [],
    Venue: [],
    Photo: [],
    SiteSettings: [],
    SocialLink: [],
    OpeningHours: [],
    NavLink: [],
    Page: [],
    PageBlock: [],
    Faq: [],
    LegalDoc: [],
    LegalSection: [],
  };
}

/** El bloque de pages.json como lo espera validateBlocks: la imagen por su id. */
function toBlockInput(block: BlockJson, mediaIds: ReadonlyMap<string, number>, where: string): Record<string, unknown> {
  const { media, ...rest } = block;
  const input: Record<string, unknown> = { ...rest };
  if (media !== undefined && media !== null) input.mediaId = idOf(mediaIds, media, where);
  return input;
}

// ─── Plan ─────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Las filas de la siembra (salvo las medidas de las imágenes) a partir de los datos. `now` y `timeZone` deciden las
 * fechas de la demostración; las reales no dependen ni del reloj ni de la zona del equipo.
 */
export function planSeed(data: SeedData, options: { timeZone: string; now: Date; demo: boolean }): SeedPlan {
  const { timeZone, now, demo } = options;
  const rows = emptyRows();
  const media: PlannedMedia[] = [];

  // Fotos reales: las de las galerías y los carteles, por fecha de carpeta y número.
  const realKeys = [...new Set(data.events.flatMap((event) => [event.flyer.file, ...event.gallery]))].sort();
  if (realKeys.length !== REAL_PHOTO_COUNT) {
    throw new SeedError(
      `seed/data/events.json: las galerías y los carteles suman ${realKeys.length} fotos distintas y tienen que ser ${REAL_PHOTO_COUNT}.`,
    );
  }
  const mediaIds = new Map<string, number>(realKeys.map((key, index) => [key, index + 1]));
  const facts = new PhotoFacts();
  for (const event of data.events) {
    facts.setAlt(event.flyer.file, event.flyer.alt, `seed/data/events.json, cartel de ${event.slug}`);
  }
  for (const photo of data.photoMeta.photos) {
    const where = `seed/data/photo-meta.json (${photo.from})`;
    idOf(mediaIds, photo.file, where);
    if (photo.alt !== undefined) facts.setAlt(photo.file, photo.alt, where);
    if (photo.focus !== undefined) facts.setFocus(photo.file, photo.focus, where);
  }

  // Salas.
  const venueIds = new Map<string, number>();
  data.venues.forEach((venue, index) => {
    venueIds.set(venue.slug, index + 1);
    rows.Venue.push({
      id: index + 1,
      slug: venue.slug,
      name: venue.name,
      city: venue.city,
      region: venue.region,
      country: venue.country,
      ...stamps,
    });
  });
  const realVenueId = venueIds.get(REAL_EVENTS_VENUE);
  if (realVenueId === undefined) throw new SeedError(`seed/data/venues.json: falta la sala ${REAL_EVENTS_VENUE}.`);

  // Noches reales.
  const realSlugs = new Set(data.events.map((event) => event.slug));
  for (const slug of Object.keys(data.photoMeta.covers)) {
    if (!realSlugs.has(slug)) throw new SeedError(`seed/data/photo-meta.json: la portada de ${slug} es de una noche que no existe.`);
  }
  const genres = new Map<string, number>();
  const ctx: EventContext = {
    mediaIds,
    genres,
    nextGenreId: counter(1),
    rows,
    ids: { event: counter(1), performance: counter(1), eventGenre: counter(1), photo: counter(1) },
  };
  data.events.forEach((event, index) => {
    const where = `seed/data/events.json, noche ${index + 1} (${event.slug})`;
    const startsAt = instant(event.startsAtLocal, timeZone, `${where}, startsAtLocal`);
    const cover = data.photoMeta.covers[event.slug];
    addEvent(ctx, event, where, {
      dates: { startsAt, endsAt: instant(event.endsAtLocal, timeZone, `${where}, endsAtLocal`) },
      venueId: realVenueId,
      coverId: cover === undefined ? null : idOf(mediaIds, cover, `seed/data/photo-meta.json, portada de ${event.slug}`),
      publishedAt: new Date(startsAt.getTime() - PUBLISHED_DAYS_BEFORE * DAY_MS),
      galleryPublished: true,
      artistOf: () => null,
    });
  });

  // Sitio.
  const { settings } = data.site;
  rows.SiteSettings.push({
    id: 1,
    name: settings.name,
    legalName: settings.legalName,
    city: settings.city,
    region: settings.region,
    country: settings.country,
    locale: settings.locale,
    tagline: settings.tagline,
    taxId: settings.taxId,
    registryInfo: settings.registryInfo,
    url: settings.url,
    shortDescription: settings.shortDescription,
    street: settings.street,
    postalCode: settings.postalCode,
    lat: settings.lat,
    lng: settings.lng,
    phone: settings.phone,
    email: settings.email,
    bookingEmail: settings.bookingEmail,
    privateEmail: settings.privateEmail,
    openingHoursText: settings.openingHoursText,
    capacity: settings.capacity,
    minAge: settings.minAge,
    defaultTicketProvider: settings.defaultTicketProvider,
    priceRange: settings.priceRange,
    orgImageId: settings.orgImage === null ? null : idOf(mediaIds, settings.orgImage, "seed/data/site.json, orgImage"),
    ...stamps,
  });
  data.site.socials.forEach((social, position) => {
    rows.SocialLink.push({ id: position + 1, network: social.network, label: social.label, url: social.url, position, isActive: true, ...stamps });
  });
  data.site.hours.forEach((day, index) => {
    rows.OpeningHours.push({ id: index + 1, weekday: day.weekday, opens: day.opens, closes: day.closes, ...stamps });
  });
  const navId = counter(1);
  for (const menu of MENUS) {
    data.site.nav[menu].forEach((link, position) => {
      rows.NavLink.push({ id: navId(), menu, label: link.label, href: link.href, description: link.description, position, ...stamps });
    });
  }

  // Páginas y bloques.
  const blockId = counter(1);
  data.pages.forEach((page, index) => {
    const pageId = index + 1;
    rows.Page.push({
      id: pageId,
      key: page.key,
      seoTitle: page.seoTitle,
      seoDescription: page.seoDescription,
      ogTitle: page.ogTitle,
      ogDescription: page.ogDescription,
      heroEyebrow: page.heroEyebrow,
      heroTitle: page.heroTitle,
      heroLead: page.heroLead,
      heroLeadLang: page.heroLeadLang,
      heroAlt: page.heroAlt,
      ...stamps,
    });
    const registryGroups = Object.keys(BLOCK_REGISTRY[page.key]);
    const missing = registryGroups.filter((group) => !Object.hasOwn(page.blocks, group));
    if (missing.length > 0) {
      throw new SeedError(`seed/data/pages.json, página «${page.key}»: faltan los grupos ${missing.join(", ")}.`);
    }
    for (const [group, blocks] of Object.entries(page.blocks)) {
      const where = `seed/data/pages.json, página «${page.key}», grupo «${group}»`;
      if (!registryGroups.includes(group)) throw new SeedError(`${where}: la página no tiene ese grupo de bloques.`);
      let valid: BlockData[];
      try {
        valid = validateBlocks(
          page.key,
          group,
          blocks.map((block, position) => toBlockInput(block, mediaIds, `${where}, elemento ${position + 1}`)),
        );
      } catch (error) {
        if (error instanceof AppError) throw new SeedError(`${where}: ${describeAppError(error)}`);
        throw error;
      }
      valid.forEach((block, position) => {
        rows.PageBlock.push({ id: blockId(), pageId, group, position, ...block, ...stamps });
      });
    }
  });

  // FAQ.
  const positions = new Map<string, number>();
  data.faq.forEach((item, index) => {
    const position = positions.get(item.group) ?? 0;
    positions.set(item.group, position + 1);
    rows.Faq.push({ id: index + 1, group: item.group, question: item.question, answer: item.answer, position, ...stamps });
  });

  // Legales, en el orden de legal.json (la API los lista por id).
  const sectionId = counter(1);
  data.legal.forEach((doc, index) => {
    try {
      assertLegalMarkers(doc);
    } catch (error) {
      if (error instanceof AppError) throw new SeedError(`seed/data/legal.json, documento «${doc.slug}»: ${describeAppError(error)}`);
      throw error;
    }
    const docId = index + 1;
    rows.LegalDoc.push({ id: docId, slug: doc.slug, title: doc.title, description: doc.description, updatedOn: doc.updatedOn, ...stamps });
    doc.sections.forEach((section, position) => {
      rows.LegalSection.push({ id: sectionId(), docId, heading: section.heading, body: fromParagraphs(section.body), position, ...stamps });
    });
  });

  realKeys.forEach((key, index) => {
    const focus = facts.focus(key);
    media.push({
      id: index + 1,
      key,
      kind: "foto",
      withOriginal: true,
      hasWatermark: true,
      alt: facts.alt(key),
      focusX: focus.x,
      focusY: focus.y,
      creditTitle: null,
      author: null,
      license: null,
      sourceUrl: null,
    });
  });

  if (demo) planDemo(data, { ctx, media, now, timeZone, realSlugs });
  return { media, rows };
}

/** La demostración: imágenes, residentes y noches, con ids desde 9001 y fechas calculadas desde `now`. */
function planDemo(
  data: SeedData,
  options: { ctx: EventContext; media: PlannedMedia[]; now: Date; timeZone: string; realSlugs: ReadonlySet<string> },
): void {
  const { ctx, media, now, timeZone, realSlugs } = options;
  const demoIds = new Map<string, number>();
  const facts = new PhotoFacts();
  data.demo.media.forEach((image, index) => {
    demoIds.set(image.file, DEMO_FIRST_ID + index);
    if (image.alt !== null) facts.setAlt(image.file, image.alt, "seed/data/demo/media.json");
  });
  for (const artist of data.demo.artists) {
    idOf(demoIds, artist.photo.file, `seed/data/demo/artists.json (${artist.slug})`);
    facts.setAlt(artist.photo.file, artist.photo.alt, `seed/data/demo/artists.json (${artist.slug})`);
  }
  for (const event of data.demo.events) {
    facts.setAlt(event.flyer.file, event.flyer.alt, `seed/data/demo/events.json, cartel de ${event.slug}`);
  }
  data.demo.media.forEach((image, index) => {
    media.push({
      id: DEMO_FIRST_ID + index,
      key: image.file,
      kind: "imagen",
      withOriginal: false,
      hasWatermark: false,
      alt: facts.alt(image.file),
      focusX: DEFAULT_FOCUS,
      focusY: DEFAULT_FOCUS,
      creditTitle: image.creditTitle,
      author: image.author,
      license: image.license,
      sourceUrl: image.sourceUrl,
    });
  });

  const artistIds = new Map<string, number>();
  data.demo.artists.forEach((artist, position) => {
    const id = DEMO_FIRST_ID + position;
    artistIds.set(artist.name, id);
    ctx.rows.Artist.push({
      id,
      slug: artist.slug,
      name: artist.name,
      sound: artist.sound,
      bio: artist.bio,
      photoId: idOf(demoIds, artist.photo.file, `seed/data/demo/artists.json (${artist.slug})`),
      instagram: artist.instagram,
      soundcloud: artist.soundcloud,
      isResident: true,
      residentSince: artist.residentSince,
      position,
      ...stamps,
    });
  });

  const demoCtx: EventContext = {
    ...ctx,
    mediaIds: demoIds,
    nextGenreId: counter(DEMO_FIRST_ID),
    ids: {
      event: counter(DEMO_FIRST_ID),
      performance: counter(DEMO_FIRST_ID),
      eventGenre: counter(DEMO_FIRST_ID),
      photo: counter(DEMO_FIRST_ID),
    },
  };
  const at = (rule: DateRule): Date => ruleToInstant(rule, now, timeZone);
  data.demo.events.forEach((event, index) => {
    const where = `seed/data/demo/events.json, noche ${index + 1} (${event.slug})`;
    if (realSlugs.has(event.slug)) throw new SeedError(`${where}: ese slug ya lo tiene una noche real.`);
    addEvent(demoCtx, event, where, {
      dates: { startsAt: at(event.starts), endsAt: at(event.ends) },
      venueId: null,
      coverId: null,
      publishedAt: now,
      galleryPublished: false,
      artistOf: (name) => artistIds.get(name) ?? null,
    });
  });
}

/** Las filas de Media de un plan, con las medidas de cada imagen. */
export function mediaRows(plan: SeedPlan, factsOf: ReadonlyMap<string, ImageFacts>): Prisma.MediaCreateManyInput[] {
  return plan.media.map((item) => {
    const measured = factsOf.get(item.key);
    if (measured === undefined) throw new Error(`Falta medir la imagen ${item.key}.`);
    return {
      id: item.id,
      kind: item.kind,
      storageKey: item.key,
      originalKey: measured.originalKey,
      mime: JPEG,
      width: measured.width,
      height: measured.height,
      bytes: measured.bytes,
      sha256: measured.sha256,
      alt: item.alt,
      focusX: item.focusX,
      focusY: item.focusY,
      hasWatermark: item.hasWatermark,
      creditTitle: item.creditTitle,
      author: item.author,
      license: item.license,
      sourceUrl: item.sourceUrl,
      uploadedById: null,
      ...stamps,
    };
  });
}
