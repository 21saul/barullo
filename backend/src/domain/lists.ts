// Las listas fijas del dominio (plan §5.2). En la base son texto: estos validadores son lo único que decide qué
// valores valen. Una lista nueva o un valor nuevo se añade aquí, nunca escrito a mano en un módulo.
import { z } from "zod";
import type { SiteSettings } from "../db/index.ts";

function oneOf<const T extends readonly [string, ...string[]]>(values: T) {
  return z.enum(values, { error: `Tiene que ser uno de estos valores: ${values.join(", ")}.` });
}

export const EVENT_KINDS = ["club", "directo", "showcase"] as const;
export type EventKind = (typeof EVENT_KINDS)[number];
export const zEventKind = oneOf(EVENT_KINDS);

export const EVENT_STATUSES = ["anunciado", "ultimas", "agotado", "cancelado", "gratis"] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];
export const zEventStatus = oneOf(EVENT_STATUSES);

export const TICKET_PROVIDERS = ["fourvenues", "dice", "xceed", "entradium", "taquilla"] as const;
export type TicketProvider = (typeof TICKET_PROVIDERS)[number];
export const zTicketProvider = oneOf(TICKET_PROVIDERS);

export const RAMA_IDS = ["B/00", "B/01", "B/02", "B/03"] as const;
export type RamaId = (typeof RAMA_IDS)[number];
export const zRamaId = oneOf(RAMA_IDS);

/** Las ramas con su nombre (src/content/ramas.ts de la web). Los colores son del diseño y se quedan en la web. */
export const RAMAS: readonly { id: RamaId; name: string }[] = Object.freeze([
  Object.freeze({ id: "B/00", name: "Mix" }),
  Object.freeze({ id: "B/01", name: "Techno" }),
  Object.freeze({ id: "B/02", name: "Urbano" }),
  Object.freeze({ id: "B/03", name: "DnB · Afro" }),
]);

/** `foto` lleva marca de agua; `cartel` e `imagen`, no. */
export const MEDIA_KINDS = ["foto", "cartel", "imagen"] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];
export const zMediaKind = oneOf(MEDIA_KINDS);

export const MENUS = ["header", "footer-noches", "footer-club", "footer-legal", "links"] as const;
export type Menu = (typeof MENUS)[number];
export const zMenu = oneOf(MENUS);

export const FAQ_GROUPS = ["entradas", "propon"] as const;
export type FaqGroup = (typeof FAQ_GROUPS)[number];
export const zFaqGroup = oneOf(FAQ_GROUPS);

export const PAGE_KEYS = [
  "home",
  "agenda",
  "galeria",
  "club",
  "contacto",
  "entradas",
  "propon",
  "links",
  "not-found",
  "global",
] as const;
export type PageKey = (typeof PAGE_KEYS)[number];
export const zPageKey = oneOf(PAGE_KEYS);

/** Los días con el nombre de schema.org, de lunes a domingo. */
export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
export type Weekday = (typeof WEEKDAYS)[number];
export const zWeekday = oneOf(WEEKDAYS);

export const SOCIAL_NETWORKS = ["instagram", "tiktok", "soundcloud", "spotify", "youtube", "ra"] as const;
export type SocialNetwork = (typeof SOCIAL_NETWORKS)[number];
export const zSocialNetwork = oneOf(SOCIAL_NETWORKS);

export const SUBSCRIBER_STATUSES = ["activo", "baja"] as const;
export type SubscriberStatus = (typeof SUBSCRIBER_STATUSES)[number];
export const zSubscriberStatus = oneOf(SUBSCRIBER_STATUSES);

export const MESSAGE_STATUSES = ["nuevo", "leido", "respondido", "archivado", "spam"] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];
export const zMessageStatus = oneOf(MESSAGE_STATUSES);

export const BOOKING_STATUSES = ["nueva", "en-curso", "aceptada", "descartada", "spam"] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];
export const zBookingStatus = oneOf(BOOKING_STATUSES);

export const ROLES = ["admin", "editor"] as const;
export type Role = (typeof ROLES)[number];
export const zRole = oneOf(ROLES);

/** Si `value` es uno de `values`. */
export function isOneOf<T extends string>(values: readonly T[], value: string): value is T {
  return (values as readonly string[]).includes(value);
}

/** El valor guardado, si es de la lista. Si no, la fila está mal: lanza un Error (500) que dice dónde. */
export function storedValue<T extends string>(values: readonly T[], value: string, where: string): T {
  if (!isOneOf(values, value)) throw new Error(`${where} tiene un valor que no existe: «${value}».`);
  return value;
}

/** Slugs que una noche no puede tener: chocan con las rutas fijas `/events/months` y `/events/slugs`. */
export const RESERVED_EVENT_SLUGS = ["months", "slugs"] as const;

/**
 * Los marcadores de los textos legales (plan §6.2), `{{site.email}}` y compañía, con el campo de SiteSettings del
 * que sale el valor de cada uno.
 */
export const SITE_MARKERS = {
  "site.name": "name",
  "site.legalName": "legalName",
  "site.taxId": "taxId",
  "site.url": "url",
  "site.email": "email",
  "site.phone": "phone",
  "site.street": "street",
  "site.postalCode": "postalCode",
  "site.city": "city",
  "site.region": "region",
  "site.minAge": "minAge",
} as const satisfies Record<string, keyof SiteSettings>;
export type SiteMarker = keyof typeof SITE_MARKERS;

/** Marcador de la sección calculada de créditos de imágenes. */
export const MEDIA_CREDITS_MARKER = "media.credits";

/** Todas las listas, listas para devolverlas por la API (copias: modificar estas no cambia las de arriba). */
export const DOMAIN_LISTS = {
  eventKinds: [...EVENT_KINDS],
  eventStatuses: [...EVENT_STATUSES],
  ticketProviders: [...TICKET_PROVIDERS],
  ramas: RAMAS.map((rama) => ({ id: rama.id, name: rama.name })),
  mediaKinds: [...MEDIA_KINDS],
  menus: [...MENUS],
  faqGroups: [...FAQ_GROUPS],
  pageKeys: [...PAGE_KEYS],
  weekdays: [...WEEKDAYS],
  socialNetworks: [...SOCIAL_NETWORKS],
  subscriberStatuses: [...SUBSCRIBER_STATUSES],
  messageStatuses: [...MESSAGE_STATUSES],
  bookingStatuses: [...BOOKING_STATUSES],
  roles: [...ROLES],
};
