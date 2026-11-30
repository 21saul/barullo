// Los ficheros de seed/data y su validación. Cada texto pasa por su clase (src/lib/text.ts) y cada valor cerrado por
// su lista (src/domain/lists.ts), con los mismos límites que la API: un dato que la API rechazaría hace fallar la
// siembra con un mensaje que dice qué fichero y qué elemento. Los bloques de página se validan después, con
// validateBlocks, cuando ya se sabe el id de cada imagen (build.ts).
import path from "node:path";
import { z } from "zod";
import {
  MENUS,
  PAGE_KEYS,
  RESERVED_EVENT_SLUGS,
  zEventKind,
  zEventStatus,
  zFaqGroup,
  zPageKey,
  zRamaId,
  zSocialNetwork,
  zTicketProvider,
  zWeekday,
  type Menu,
} from "../../src/domain/lists.ts";
import { zDay, zTime } from "../../src/lib/dates.ts";
import { slugify } from "../../src/lib/slug.ts";
import { zEmail, zHref, zLong, zNullable, zParagraphs, zShort, zSlug, zUrl } from "../../src/lib/text.ts";
import { messageOf } from "./cli.ts";
import { SeedError } from "./errors.ts";
import { readJsonFile } from "./json.ts";
import { DEMO_DATA_DIR, SEED_DATA_DIR } from "./paths.ts";

// ─── Piezas ───────────────────────────────────────────────────────────────────────────────────────────────────

/** Clave de una foto real: `fotos/<fecha>/<NN>.jpg`. Es a la vez la ruta en public/media, uploads/ y originals/. */
export const PHOTO_KEY = /^fotos\/\d{4}-\d{2}-\d{2}\/\d{2}\.jpg$/;
/** Clave de una imagen de demostración: `demo/<nombre>.jpg` o `demo/commons/<nombre>.jpg`. */
export const DEMO_KEY = /^demo\/(?:commons\/)?[a-z0-9]+(?:-[a-z0-9]+)*\.jpg$/;

const MAX_LINEUP = 50;
const MAX_GENRES = 20;
const MAX_GENRE_NAME = 60;
const MAX_PRICE = 100_000;
const MAX_SOCIALS = 6;
const MAX_DAYS = 7;
const MAX_NAV_LINKS = 30;
const MAX_FAQ_PER_GROUP = 50;
const MAX_LEGAL_SECTIONS = 50;
const INT_MAX = 2_147_483_647;

function nullable<T extends z.ZodType<string>>(schema: T) {
  return zNullable(schema).transform((value) => value ?? null);
}

function integer(min: number, max: number) {
  const message = `Tiene que ser un número entero de ${min} a ${max}.`;
  return z.number({ error: message }).int({ error: message }).min(min, { error: message }).max(max, { error: message });
}

function key(pattern: RegExp, what: string) {
  return z.string({ error: "Tiene que ser texto." }).regex(pattern, `No es una clave de ${what} válida.`);
}

const photoKey = key(PHOTO_KEY, "foto (fotos/<fecha>/<NN>.jpg)");
const demoKey = key(DEMO_KEY, "imagen de demostración (demo/…jpg)");

/** Precio en euros: de 0 a 100 000, con dos decimales como mucho; null es «sin precio». */
const price = z
  .number({ error: "Tiene que ser un precio en euros." })
  .min(0, "Tiene que ser un precio en euros: de 0 a 100 000.")
  .max(MAX_PRICE, "Tiene que ser un precio en euros: de 0 a 100 000.")
  .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6, "Como mucho dos decimales.")
  .nullable();

/** Hora local sin zona, `AAAA-MM-DDTHH:MM`: la siembra la convierte con SITE_TZ. */
const localDateTime = z
  .string({ error: "Tiene que ser una hora local AAAA-MM-DDTHH:MM." })
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Tiene que ser una hora local AAAA-MM-DDTHH:MM.");

/** `field` no se repite en la lista; el error va en el elemento repetido. */
function unique<T>(field: string, valueOf: (item: T) => unknown, message: string) {
  return (items: readonly T[], ctx: z.RefinementCtx): void => {
    const seen = new Set<unknown>();
    items.forEach((item, index) => {
      const value = valueOf(item);
      if (seen.has(value)) ctx.addIssue({ code: "custom", message, path: [index, field] });
      seen.add(value);
    });
  };
}

// ─── Noches ───────────────────────────────────────────────────────────────────────────────────────────────────

const lineupLineSchema = z.strictObject({
  name: zShort(),
  role: nullable(zShort()),
  isHeadliner: z.boolean({ error: "Tiene que ser true o false." }),
});

const genreSchema = zShort({ max: MAX_GENRE_NAME }).refine(
  (name) => slugify(name) !== "",
  "Tiene que tener alguna letra o algún número.",
);

function eventFields(mediaKey: z.ZodType<string>) {
  return {
    slug: zSlug().refine(
      (slug) => !(RESERVED_EVENT_SLUGS as readonly string[]).includes(slug),
      "Ese slug está reservado.",
    ),
    title: zShort(),
    tagline: nullable(zShort()),
    kind: zEventKind,
    room: zShort(),
    rama: zRamaId.nullable(),
    status: zEventStatus,
    minAge: integer(0, 99),
    priceFrom: price,
    ticketUrl: nullable(zUrl()),
    ticketProvider: zTicketProvider.nullable(),
    featured: z.boolean({ error: "Tiene que ser true o false." }),
    description: zParagraphs(),
    lineup: z.array(lineupLineSchema).max(MAX_LINEUP, `Como mucho ${MAX_LINEUP} líneas.`),
    genres: z.array(genreSchema).max(MAX_GENRES, `Como mucho ${MAX_GENRES} géneros.`),
    flyer: z.strictObject({ file: mediaKey, alt: zShort() }),
    gallery: z.array(mediaKey).superRefine(unique("file", (file: string) => file, "Esa foto ya está en la galería.")),
  };
}

const realEventSchema = z.strictObject({
  ...eventFields(photoKey),
  startsAtLocal: localDateTime,
  endsAtLocal: localDateTime,
});
export type RealEvent = z.output<typeof realEventSchema>;

/** Una fecha relativa a hoy: el próximo viernes (o el 31 de diciembre) más `weeks` semanas y `days` días, a `time`. */
const dateRuleSchema = z.strictObject({
  anchor: z.enum(["friday", "nye"], { error: "Tiene que ser friday o nye." }),
  weeks: integer(0, 52),
  days: integer(-7, 7),
  time: zTime(),
});
export type DateRule = z.output<typeof dateRuleSchema>;

const demoEventSchema = z.strictObject({
  ...eventFields(demoKey),
  starts: dateRuleSchema,
  ends: dateRuleSchema,
});
export type DemoEvent = z.output<typeof demoEventSchema>;

export type SeedEvent = RealEvent | DemoEvent;
export type LineupLine = RealEvent["lineup"][number];

export const eventsFileSchema = z
  .array(realEventSchema)
  .superRefine(unique("slug", (event: RealEvent) => event.slug, "Ese slug ya lo tiene otra noche."));
const demoEventsFileSchema = z
  .array(demoEventSchema)
  .superRefine(unique("slug", (event: DemoEvent) => event.slug, "Ese slug ya lo tiene otra noche."));

// ─── Sitio ────────────────────────────────────────────────────────────────────────────────────────────────────

const coordinate = (limit: number, message: string) => z.number({ error: message }).min(-limit, message).max(limit, message);

const settingsSchema = z.strictObject({
  name: zShort(),
  legalName: zShort(),
  url: zUrl(),
  city: zShort(),
  region: zShort(),
  country: zShort().refine((value) => /^[A-Z]{2}$/.test(value), "Tiene que ser un código de país de dos letras mayúsculas."),
  locale: zShort().refine((value) => /^[a-z]{2}-[A-Z]{2}$/.test(value), "Tiene que ser un código de idioma y país, como es-ES."),
  tagline: zShort(),
  shortDescription: zLong(),
  street: zShort(),
  postalCode: zShort(),
  lat: coordinate(90, "Tiene que ser una latitud: un número de -90 a 90."),
  lng: coordinate(180, "Tiene que ser una longitud: un número de -180 a 180."),
  phone: zShort(),
  email: zEmail(),
  bookingEmail: zEmail(),
  privateEmail: zEmail(),
  openingHoursText: zShort(),
  capacity: integer(0, INT_MAX),
  minAge: integer(0, 99),
  defaultTicketProvider: zTicketProvider,
  taxId: nullable(zShort()),
  registryInfo: nullable(zLong()),
  priceRange: zShort({ max: 10 }),
  orgImage: photoKey.nullable(),
});

const navLinkSchema = z.strictObject({ label: zShort(), href: zHref(), description: nullable(zShort()) });
const navListSchema = z.array(navLinkSchema).max(MAX_NAV_LINKS, `Como mucho ${MAX_NAV_LINKS} enlaces.`);
const navShape = Object.fromEntries(MENUS.map((menu) => [menu, navListSchema])) as Record<Menu, typeof navListSchema>;

const siteFileSchema = z.strictObject({
  settings: settingsSchema,
  socials: z
    .array(z.strictObject({ network: zSocialNetwork, url: zUrl(), label: zShort() }))
    .max(MAX_SOCIALS, `Como mucho ${MAX_SOCIALS} redes.`)
    .superRefine(unique("network", (item: { network: string }) => item.network, "Esa red ya está en la lista.")),
  hours: z
    .array(z.strictObject({ weekday: zWeekday, opens: zTime(), closes: zTime() }))
    .max(MAX_DAYS, `Como mucho ${MAX_DAYS} días.`)
    .superRefine(unique("weekday", (item: { weekday: string }) => item.weekday, "Ese día ya está en la lista.")),
  nav: z.strictObject(navShape),
});
export type SiteData = z.output<typeof siteFileSchema>;
export type SiteSettingsData = SiteData["settings"];

// ─── FAQ y legales ────────────────────────────────────────────────────────────────────────────────────────────

const faqFileSchema = z
  .array(z.strictObject({ group: zFaqGroup, question: zShort(), answer: zLong() }))
  .superRefine((items, ctx) => {
    const perGroup = new Map<string, number>();
    items.forEach((item, index) => {
      const count = (perGroup.get(item.group) ?? 0) + 1;
      perGroup.set(item.group, count);
      if (count === MAX_FAQ_PER_GROUP + 1) {
        ctx.addIssue({ code: "custom", message: `Como mucho ${MAX_FAQ_PER_GROUP} preguntas por grupo.`, path: [index] });
      }
    });
  });
export type FaqItem = z.output<typeof faqFileSchema>[number];

const legalFileSchema = z
  .array(
    z.strictObject({
      slug: zSlug(),
      title: zShort(),
      description: zShort(),
      updatedOn: zDay(),
      sections: z
        .array(
          z.strictObject({
            heading: zShort(),
            body: zParagraphs().refine((body) => body.length > 0, "Hace falta al menos un párrafo."),
          }),
        )
        .min(1, "Hace falta al menos una sección.")
        .max(MAX_LEGAL_SECTIONS, `Como mucho ${MAX_LEGAL_SECTIONS} secciones.`),
    }),
  )
  .superRefine(unique("slug", (doc: { slug: string }) => doc.slug, "Ese slug ya lo tiene otro documento."));
export type LegalDocData = z.output<typeof legalFileSchema>[number];

// ─── Páginas ──────────────────────────────────────────────────────────────────────────────────────────────────

/** Un bloque tal como está en pages.json: los campos de bloque, con la imagen nombrada por su clave (`media`). */
const blockSchema = z.strictObject({
  key: z.string().nullable().optional(),
  eyebrow: z.string().nullable().optional(),
  title: z.string().nullable().optional(),
  text: z.string().nullable().optional(),
  icon: z.string().nullable().optional(),
  media: photoKey.nullable().optional(),
  href: z.string().nullable().optional(),
  ctaLabel: z.string().nullable().optional(),
  lang: z.string().nullable().optional(),
});
export type BlockJson = z.output<typeof blockSchema>;

const pagesFileSchema = z
  .array(
    z.strictObject({
      key: zPageKey,
      seoTitle: nullable(zShort()),
      seoDescription: nullable(zLong()),
      ogTitle: nullable(zShort()),
      ogDescription: nullable(zLong()),
      heroEyebrow: nullable(zShort()),
      heroTitle: nullable(zShort()),
      heroLead: nullable(zLong()),
      heroLeadLang: z
        .string()
        .regex(/^[a-z]{2}$/, "Tiene que ser un código de idioma de dos letras minúsculas, como gl.")
        .nullable(),
      heroAlt: nullable(zShort()),
      blocks: z.record(z.string(), z.array(blockSchema)),
    }),
  )
  .superRefine(unique("key", (page: { key: string }) => page.key, "Esa página ya está en la lista."))
  .superRefine((pages, ctx) => {
    const missing = PAGE_KEYS.filter((pageKey) => !pages.some((page) => page.key === pageKey));
    if (missing.length > 0) ctx.addIssue({ code: "custom", message: `Faltan páginas: ${missing.join(", ")}.`, path: [] });
  });
export type PageData = z.output<typeof pagesFileSchema>[number];

// ─── Fotos, salas y demostración ──────────────────────────────────────────────────────────────────────────────

const percent = integer(0, 100);

const photoMetaFileSchema = z.strictObject({
  covers: z.record(zSlug(), photoKey),
  photos: z.array(
    z
      .strictObject({
        file: photoKey,
        alt: zShort().optional(),
        focus: z.strictObject({ x: percent, y: percent }).optional(),
        from: zShort(),
      })
      .refine((photo) => photo.alt !== undefined || photo.focus !== undefined, "Hace falta un texto alternativo o un foco."),
  ),
});
export type PhotoMeta = z.output<typeof photoMetaFileSchema>;

const venuesFileSchema = z
  .array(
    z.strictObject({
      slug: zSlug(),
      name: zShort(),
      city: nullable(zShort()),
      region: nullable(zShort()),
      country: nullable(zShort()),
    }),
  )
  .superRefine(unique("slug", (venue: { slug: string }) => venue.slug, "Ese slug ya lo tiene otra sala."));
export type VenueData = z.output<typeof venuesFileSchema>[number];

const demoArtistsFileSchema = z
  .array(
    z.strictObject({
      slug: zSlug(),
      name: zShort(),
      sound: nullable(zShort()),
      residentSince: integer(1990, 2100),
      photo: z.strictObject({ file: demoKey, alt: zShort() }),
      bio: nullable(zLong()),
      instagram: nullable(zUrl()),
      soundcloud: nullable(zUrl()),
    }),
  )
  .superRefine(unique("slug", (artist: { slug: string }) => artist.slug, "Ese slug ya lo tiene otro artista."));
export type DemoArtist = z.output<typeof demoArtistsFileSchema>[number];

const demoMediaFileSchema = z
  .array(
    z.strictObject({
      file: demoKey,
      alt: nullable(zShort()),
      creditTitle: nullable(zShort()),
      author: nullable(zShort()),
      license: nullable(zShort()),
      sourceUrl: nullable(zUrl()),
    }),
  )
  .superRefine(unique("file", (media: { file: string }) => media.file, "Esa imagen ya está en la lista."));
export type DemoMedia = z.output<typeof demoMediaFileSchema>[number];

// ─── Carga ────────────────────────────────────────────────────────────────────────────────────────────────────

export type SeedData = {
  events: RealEvent[];
  site: SiteData;
  faq: FaqItem[];
  legal: LegalDocData[];
  pages: PageData[];
  photoMeta: PhotoMeta;
  venues: VenueData[];
  demo: { events: DemoEvent[]; artists: DemoArtist[]; media: DemoMedia[] };
};

/** Un nombre legible para el elemento `index` de una lista: su slug, su clave o su fichero, si los tiene. */
function itemLabel(value: unknown, index: number): string {
  const item: unknown = Array.isArray(value) ? value[index] : undefined;
  if (typeof item === "object" && item !== null) {
    for (const field of ["slug", "key", "file", "network", "weekday", "question"]) {
      const label: unknown = Reflect.get(item, field);
      if (typeof label === "string") return `elemento ${index + 1} («${label}»)`;
    }
  }
  return `elemento ${index + 1}`;
}

function describeIssue(value: unknown, issue: z.core.$ZodIssue): string {
  const [first, ...rest] = issue.path;
  const parts: string[] = [];
  if (typeof first === "number") parts.push(itemLabel(value, first));
  else if (first !== undefined) parts.push(String(first));
  if (rest.length > 0) parts.push(rest.map(String).join("."));
  return parts.length === 0 ? issue.message : `${parts.join(", campo ")}: ${issue.message}`;
}

/** Lee y valida un fichero de seed/data. Si no vale, SeedError con el fichero y cada elemento que falla. */
export function parseSeedFile<T>(schema: z.ZodType<T>, file: string): T {
  const label = path.relative(path.dirname(path.dirname(SEED_DATA_DIR)), file).replaceAll("\\", "/");
  let value: unknown;
  try {
    value = readJsonFile(file);
  } catch (error) {
    throw new SeedError(messageOf(error));
  }
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const problems = result.error.issues.map((issue) => `  - ${describeIssue(value, issue)}`);
  throw new SeedError(`${label} no vale:\n${problems.join("\n")}`);
}

/** Todos los ficheros de seed/data (también los de demostración), leídos y validados uno a uno. */
export function loadSeedData(): SeedData {
  const file = (name: string): string => path.join(SEED_DATA_DIR, name);
  const demoFile = (name: string): string => path.join(DEMO_DATA_DIR, name);
  return {
    events: parseSeedFile(eventsFileSchema, file("events.json")),
    site: parseSeedFile(siteFileSchema, file("site.json")),
    faq: parseSeedFile(faqFileSchema, file("faq.json")),
    legal: parseSeedFile(legalFileSchema, file("legal.json")),
    pages: parseSeedFile(pagesFileSchema, file("pages.json")),
    photoMeta: parseSeedFile(photoMetaFileSchema, file("photo-meta.json")),
    venues: parseSeedFile(venuesFileSchema, file("venues.json")),
    demo: {
      events: parseSeedFile(demoEventsFileSchema, demoFile("events.json")),
      artists: parseSeedFile(demoArtistsFileSchema, demoFile("artists.json")),
      media: parseSeedFile(demoMediaFileSchema, demoFile("media.json")),
    },
  };
}
