// Noches y álbumes: la forma de las respuestas (salida) y lo que admiten los cuerpos y las consultas (entrada).
// Las salidas no llevan transformaciones, valores por defecto ni z.date(): el proveedor las serializa con z.encode.
import { z } from "zod";
import {
  EVENT_KINDS,
  EVENT_STATUSES,
  RAMA_IDS,
  RESERVED_EVENT_SLUGS,
  TICKET_PROVIDERS,
  zEventKind,
  zEventStatus,
  zRamaId,
  zTicketProvider,
} from "../../domain/lists.ts";
import { zDateTime, zMonthKey, zTime } from "../../lib/dates.ts";
import { mediaSchema } from "../../lib/media.ts";
import { paginationQuery } from "../../lib/pagination.ts";
import { slugify } from "../../lib/slug.ts";
import { zNullable, zParagraphs, zShort, zSlug, zUrl } from "../../lib/text.ts";
import { isoInstant, zInteger, zSwitch } from "../../lib/schemas.ts";
import { zNumberBetween, zReference } from "./common.schemas.ts";

// ───────────────────────────────────────── Salida ─────────────────────────────────────────

/** La sala de una noche: lo que la web necesita para la dirección y el mapa. */
const eventVenueSchema = z.object({
  slug: z.string(),
  name: z.string(),
  street: z.string().nullable(),
  postalCode: z.string().nullable(),
  city: z.string().nullable(),
  region: z.string().nullable(),
  country: z.string().nullable(),
  lat: z.number().nullable(),
  lng: z.number().nullable(),
  capacity: z.number().int().nullable(),
  mapsUrl: z.string().nullable(),
});

const lineupItemSchema = z.object({
  name: z.string().describe("El de la línea; si está vacío, el del artista"),
  role: z.string().nullable().describe("«warm up», «b2b», «live»…"),
  isHeadliner: z.boolean(),
  startTime: z.string().nullable().describe("Hora HH:MM a la que empieza su turno; null si no se ha puesto"),
  endTime: z.string().nullable().describe("Hora HH:MM a la que acaba; null si no se ha puesto"),
  soundcloud: z.string().nullable().describe("Del artista enlazado"),
  instagram: z.string().nullable().describe("Del artista enlazado"),
  artistSlug: z.string().nullable().describe("Del artista enlazado"),
});

const adminLineupItemSchema = lineupItemSchema.extend({
  artistId: z.number().int().nullable(),
  rawName: z.string().nullable().describe("El nombre tal como está guardado en la línea; null si se usa el del artista"),
});

/** Una noche en un listado público. */
export const eventSummarySchema = z.object({
  slug: z.string(),
  title: z.string(),
  tagline: z.string().nullable(),
  kind: z.enum(EVENT_KINDS),
  status: z.enum(EVENT_STATUSES),
  minAge: z.number().int(),
  featured: z.boolean(),
  rama: z.enum(RAMA_IDS).nullable().describe("Sin deducir: si es null, la web la deduce de los géneros"),
  date: z.string().describe("Apertura: instante ISO en UTC"),
  endDate: z.string().describe("Cierre: instante ISO en UTC"),
  startsAtLocal: z.string().describe("Apertura en la hora local del sitio: AAAA-MM-DDTHH:MM"),
  endsAtLocal: z.string().describe("Cierre en la hora local del sitio: AAAA-MM-DDTHH:MM"),
  monthKey: z.string().describe("Mes local de la apertura: AAAA-MM"),
  tz: z.string().describe("Zona horaria del sitio (IANA)"),
  room: z.string().describe("El sitio tal como se muestra, p. ej. «Kingston Club · Vigo»"),
  venue: eventVenueSchema.nullable(),
  lineup: z.array(lineupItemSchema).describe("En el orden del cartel"),
  genres: z.array(z.string()).describe("Nombres, en orden"),
  flyer: mediaSchema.nullable(),
  cover: mediaSchema
    .nullable()
    .describe("La portada; si no hay, la primera foto del álbum (si la galería está publicada) y, si no, el cartel"),
  photoCount: z.number().int().describe("Fotos del álbum; 0 si la galería no está publicada"),
  priceFrom: z.number().nullable().describe("En euros. null: sin precio; 0: gratis"),
  ticketUrl: z.string().nullable(),
  ticketProvider: z.enum(TICKET_PROVIDERS).nullable(),
  description: z.array(z.string()).describe("Párrafos"),
  isPast: z.boolean().describe("El cierre ya pasó"),
});

/** Una noche en detalle, y un álbum: lo del listado más sus fotos. */
export const eventDetailSchema = eventSummarySchema.extend({
  gallery: z
    .array(z.string())
    .describe("URL absolutas de las fotos, en el orden del álbum; vacía si la galería no está publicada"),
  photos: z.array(mediaSchema).describe("Las mismas fotos, como imágenes"),
});

/** Una noche en el listado de la administración: sin filtro de publicación y sin cargar las fotos. */
export const adminEventSummarySchema = z.object({
  id: z.number().int(),
  ...eventSummarySchema.shape,
  lineup: z.array(adminLineupItemSchema).describe("En el orden del cartel"),
  cover: mediaSchema
    .nullable()
    .describe("La portada; si no hay, la primera foto del álbum (publicado o no) y, si no, el cartel"),
  photoCount: z.number().int().describe("Fotos del álbum, publicado o no"),
  publishedAt: isoInstant.nullable().describe("Instante ISO en UTC; null: borrador"),
  isPublished: z.boolean(),
  galleryPublished: z.boolean(),
  venueId: z.number().int().nullable(),
  flyerId: z.number().int().nullable(),
  coverId: z.number().int().nullable(),
  createdAt: isoInstant,
  updatedAt: isoInstant,
});

/** Una noche en la administración, con todas sus fotos (en la administración se ven siempre). */
export const adminEventSchema = adminEventSummarySchema.extend({
  gallery: z.array(z.string()).describe("URL absolutas de las fotos, en el orden del álbum"),
  photos: z.array(mediaSchema).describe("Las mismas fotos, como imágenes"),
});

export const monthSchema = z.object({
  key: z.string().describe("Mes local: AAAA-MM"),
  count: z.number().int().describe("Noches próximas que empiezan ese mes"),
});

export const eventSlugSchema = z.object({
  slug: z.string(),
  updatedAt: isoInstant.describe("Último cambio: instante ISO en UTC"),
  isPast: z.boolean(),
});

export type LineupItemOut = z.infer<typeof lineupItemSchema>;
export type AdminLineupItemOut = z.infer<typeof adminLineupItemSchema>;
export type EventSummaryOut = z.infer<typeof eventSummarySchema>;
export type EventDetailOut = z.infer<typeof eventDetailSchema>;
export type AdminEventSummaryOut = z.infer<typeof adminEventSummarySchema>;
export type AdminEventOut = z.infer<typeof adminEventSchema>;
export type MonthOut = z.infer<typeof monthSchema>;
export type EventSlugOut = z.infer<typeof eventSlugSchema>;

// ───────────────────────────────────────── Entrada ────────────────────────────────────────

const EVENT_PERIODS = ["upcoming", "past"] as const;
export type EventPeriod = (typeof EVENT_PERIODS)[number];
const zPeriod = z.enum(EVENT_PERIODS, { error: "Tiene que ser upcoming o past." });

const MAX_LIMIT = 100;
const LIMIT_MESSAGE = `Tiene que ser un número entero de 1 a ${MAX_LIMIT}.`;

function zLimit() {
  return z.coerce
    .number({ error: LIMIT_MESSAGE })
    .int({ error: LIMIT_MESSAGE, abort: true })
    .min(1, { error: LIMIT_MESSAGE, abort: true })
    .max(MAX_LIMIT, LIMIT_MESSAGE)
    .optional();
}

export const publicEventsQuery = z.object({
  scope: zPeriod.optional().describe("upcoming (si no llega ni esto ni month): próximas; past: pasadas"),
  month: zMonthKey().optional().describe("Mes local AAAA-MM: todas las de ese mes, también pasadas y canceladas"),
  limit: zLimit().describe("Cuántas como mucho; vale también para un mes"),
});

export const albumsQuery = z.object({
  limit: zLimit().describe("Cuántos álbumes como mucho, los más recientes. Sin él, todos"),
});

export const adminEventsQuery = paginationQuery.extend({
  published: zSwitch().optional().describe("1: solo publicadas; 0: solo borradores"),
  period: zPeriod.optional().describe("upcoming: sin cerrar todavía; past: ya cerradas (canceladas incluidas)"),
  q: zNullable(zShort()).describe("Busca en el título y en el slug"),
});

const MAX_LINEUP = 50;
const MAX_GENRES = 20;
const MAX_GENRE_NAME = 60;
const MAX_PRICE = 100_000;
const PRICE_MESSAGE = `Tiene que ser un precio en euros: de 0 a ${MAX_PRICE}, con dos decimales como mucho.`;

/** Los slugs que chocan con las rutas fijas (`/events/months`, `/events/slugs`). */
export function isReservedEventSlug(slug: string): boolean {
  return RESERVED_EVENT_SLUGS.some((reserved) => reserved === slug);
}

/** Como mucho dos decimales: el valor por cien es entero, salvo el error de redondeo de la coma flotante. */
function hasAtMostTwoDecimals(value: number): boolean {
  const cents = value * 100;
  return Math.abs(cents - Math.round(cents)) < 1e-6;
}

const lineupLineSchema = z
  .strictObject({
    artistId: zReference().describe("El artista enlazado; tiene que existir"),
    name: zNullable(zShort()).describe("Obligatorio si no hay artista; si hay los dos, manda este"),
    role: zNullable(zShort()).describe("«warm up», «b2b», «live»…"),
    isHeadliner: z.boolean().default(false),
    startTime: zTime().nullable().optional().describe("Hora HH:MM a la que empieza su turno. Opcional"),
    endTime: zTime().nullable().optional().describe("Hora HH:MM a la que acaba. Opcional"),
  })
  .superRefine((line, ctx) => {
    if ((line.artistId ?? null) === null && (line.name ?? null) === null) {
      ctx.addIssue({ code: "custom", path: ["name"], message: "Hace falta un nombre o un artista." });
    }
  });

const genreNameSchema = zShort({ max: MAX_GENRE_NAME }).refine(
  (name) => slugify(name) !== "",
  "Tiene que tener alguna letra o algún número.",
);

const lineupSchema = z
  .array(lineupLineSchema, { error: "Tiene que ser una lista de líneas." })
  .max(MAX_LINEUP, `Como mucho ${MAX_LINEUP} líneas.`);

const genresSchema = z
  .array(genreNameSchema, { error: "Tiene que ser una lista de nombres." })
  .max(MAX_GENRES, `Como mucho ${MAX_GENRES} géneros.`);

function zEventSlug() {
  return zSlug().refine((slug) => !isReservedEventSlug(slug), "Ese slug está reservado.");
}

function zMinAge() {
  return zInteger({ min: 0, max: 99 });
}

function zPrice() {
  return zNumberBetween(0, MAX_PRICE, PRICE_MESSAGE).refine(hasAtMostTwoDecimals, PRICE_MESSAGE);
}

/** Ejemplo de cuerpo para crear una noche, que se ve en /docs. */
export const EVENT_CREATE_EXAMPLE = {
  title: "Sótano: Nëro toda la noche",
  startsAt: "2026-12-04T23:59",
  endsAt: "2026-12-05T06:00",
  room: "Kingston Club · Vigo",
  venueId: 1,
  flyerId: 12,
  priceFrom: 12.5,
  ticketUrl: "https://entradas.example/nero",
  ticketProvider: "fourvenues",
  description: ["Nëro abre y cierra.", "Solo vinilo."],
  lineup: [{ artistId: 3, isHeadliner: true }, { name: "Lúa Vidal", role: "warm up" }],
  genres: ["Techno", "Hard Groove"],
};

/**
 * Los cuerpos de crear (`create`) y modificar (`update`) una noche. Es una función porque las fechas sin zona se leen
 * en la zona del sitio: se construye una vez, dentro del complemento de rutas, con `app.config.siteTz`.
 * En `update` todo es opcional: lo que no llega no se toca, y lo que admite `null` se vacía con `null`.
 */
export function eventBodySchemas(timeZone: string) {
  const startsAt = zDateTime(timeZone).describe(
    `Apertura. Sin zona (AAAA-MM-DDTHH:MM) es hora de ${timeZone}; con zona (Z, +01:00) se respeta.`,
  );
  const endsAt = zDateTime(timeZone).describe(
    `Cierre: obligatorio y posterior a la apertura. Sin zona (AAAA-MM-DDTHH:MM) es hora de ${timeZone}; con zona se ` +
      "respeta.",
  );
  const shared = {
    slug: zEventSlug().optional().describe("Si no llega al crear, sale del título. No cambia solo al cambiar el título"),
    tagline: zNullable(zShort()),
    room: zNullable(zShort()).describe(
      "El sitio tal como se muestra («Kingston Club · Vigo»); es lo que exige la publicación. `null` o una cadena " +
        "vacía lo vacían. No se deduce de venueId",
    ),
    venueId: zReference().describe(
      "Opcional: enlaza los datos estructurados del sitio (dirección, coordenadas) para buscadores y mapas. Tiene " +
        "que existir. No se deduce de room",
    ),
    rama: zRamaId.nullable().optional(),
    flyerId: zReference().describe(
      "El cartel: se sube antes con POST /admin/media (kind=cartel) y se enlaza aquí con su id. Hace falta para publicar",
    ),
    coverId: zReference().describe(
      "La portada del álbum: cualquier imagen que exista, no tiene por qué ser una foto del álbum",
    ),
    priceFrom: zPrice().nullable().optional().describe("En euros, con dos decimales como mucho. null: sin precio; 0: gratis"),
    ticketUrl: zNullable(zUrl()),
    ticketProvider: zTicketProvider.nullable().optional(),
    lineup: lineupSchema.optional().describe("Enviar la lista la sustituye entera, en este orden; no enviarla no la toca"),
    genres: genresSchema.optional().describe("Enviar la lista la sustituye entera, en este orden; no enviarla no la toca"),
  };
  const create = z.strictObject({
    title: zShort(),
    startsAt,
    endsAt,
    ...shared,
    kind: zEventKind.default("club"),
    status: zEventStatus.default("anunciado"),
    minAge: zMinAge().default(18),
    description: zParagraphs().default([]).describe("Párrafos"),
    featured: z.boolean().default(false),
    galleryPublished: z.boolean().default(false),
  }).meta({ example: EVENT_CREATE_EXAMPLE });
  const update = z.strictObject({
    title: zShort().optional(),
    startsAt: startsAt.optional(),
    endsAt: endsAt.optional(),
    ...shared,
    kind: zEventKind.optional(),
    status: zEventStatus.optional(),
    minAge: zMinAge().optional(),
    description: zParagraphs().optional().describe("Párrafos"),
    featured: z.boolean().optional(),
    galleryPublished: z.boolean().optional(),
  });
  return { create, update };
}

type EventBodySchemas = ReturnType<typeof eventBodySchemas>;
export type EventCreate = z.output<EventBodySchemas["create"]>;
export type EventUpdate = z.output<EventBodySchemas["update"]>;
export type LineupLine = z.output<typeof lineupLineSchema>;
