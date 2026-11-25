// Ajustes del sitio, redes, horario y menús: esquemas de entrada (estrictos, con los validadores comunes) y de
// salida (la forma exacta de cada respuesta, sin transformaciones).
import { z } from "zod";
import {
  MENUS,
  SOCIAL_NETWORKS,
  TICKET_PROVIDERS,
  WEEKDAYS,
  zSocialNetwork,
  zTicketProvider,
  zWeekday,
} from "../../domain/lists.ts";
import { zTime } from "../../lib/dates.ts";
import { mediaSchema } from "../../lib/media.ts";
import { isoInstant, zId, zInteger } from "../../lib/schemas.ts";
import { zEmail, zHref, zLong, zNullable, zShort, zUrl } from "../../lib/text.ts";

const MAX_SOCIAL_LINKS = SOCIAL_NETWORKS.length;
const MAX_OPENING_DAYS = WEEKDAYS.length;
const MAX_NAV_LINKS = 30;

const NOT_A_LIST = "Tiene que ser una lista.";
const BAD_COUNTRY = "Tiene que ser un código de país de dos letras mayúsculas, como ES.";
const BAD_LOCALE = "Tiene que ser un código de idioma y país, como es-ES.";
const BAD_LAT = "Tiene que ser una latitud: un número de -90 a 90.";
const BAD_LNG = "Tiene que ser una longitud: un número de -180 a 180.";
const BAD_BOOLEAN = "Tiene que ser true o false.";
const REPEATED_NETWORK = "Esa red ya está en la lista.";
const REPEATED_WEEKDAY = "Ese día ya está en la lista.";

// ─── Piezas de entrada ────────────────────────────────────────────────────────────────────────────────────────

function zCoordinate(limit: number, message: string) {
  return z.number({ error: message }).min(-limit, { error: message }).max(limit, { error: message });
}

/** Identificador de una imagen, o null para quitarla; si falta, «no tocar». Que exista lo comprueba la capa de datos. */
export function zMediaIdOrNull() {
  return zId().nullable().optional();
}

/** Refinamiento de una lista: `field` no se repite. El error va en el elemento repetido (`items.<n>.<field>`). */
function noRepeated(field: string, message: string) {
  return (items: readonly Record<string, unknown>[], ctx: z.RefinementCtx): void => {
    const seen = new Set<unknown>();
    items.forEach((item, index) => {
      const value = item[field];
      if (seen.has(value)) ctx.addIssue({ code: "custom", message, path: [index, field] });
      seen.add(value);
    });
  };
}

// ─── Entrada ──────────────────────────────────────────────────────────────────────────────────────────────────

/** PUT /admin/site: todos los campos de la tabla. taxId, registryInfo y orgImageId valen null si faltan. */
export const siteInputSchema = z.strictObject({
  name: zShort(),
  legalName: zShort(),
  url: zUrl(),
  city: zShort(),
  region: zShort(),
  country: zShort().refine((value) => /^[A-Z]{2}$/.test(value), BAD_COUNTRY),
  locale: zShort().refine((value) => /^[a-z]{2}-[A-Z]{2}$/.test(value), BAD_LOCALE),
  tagline: zShort(),
  shortDescription: zLong(),
  taxId: zNullable(zShort()),
  registryInfo: zNullable(zLong()),
  street: zShort(),
  postalCode: zShort(),
  lat: zCoordinate(90, BAD_LAT),
  lng: zCoordinate(180, BAD_LNG),
  phone: zShort(),
  email: zEmail(),
  bookingEmail: zEmail(),
  privateEmail: zEmail(),
  openingHoursText: zShort(),
  capacity: zInteger(),
  minAge: zInteger({ max: 99 }),
  defaultTicketProvider: zTicketProvider,
  priceRange: zShort({ max: 10 }),
  orgImageId: zMediaIdOrNull(),
});
export type SiteInput = z.infer<typeof siteInputSchema>;

/** PATCH /admin/site: los mismos campos, todos opcionales; null solo en taxId, registryInfo y orgImageId. */
export const sitePatchSchema = siteInputSchema.partial();
export type SitePatch = z.infer<typeof sitePatchSchema>;

const socialLinkInputSchema = z.strictObject({
  network: zSocialNetwork,
  label: zShort(),
  url: zUrl(),
  isActive: z.boolean({ error: BAD_BOOLEAN }).default(true),
});
export type SocialLinkInput = z.infer<typeof socialLinkInputSchema>;

export const socialsInputSchema = z.strictObject({
  items: z
    .array(socialLinkInputSchema, { error: NOT_A_LIST })
    .max(MAX_SOCIAL_LINKS, `Como mucho ${MAX_SOCIAL_LINKS} redes.`)
    .superRefine(noRepeated("network", REPEATED_NETWORK)),
});

const openingHoursInputSchema = z.strictObject({
  weekday: zWeekday,
  opens: zTime(),
  closes: zTime(),
});
export type OpeningHoursInput = z.infer<typeof openingHoursInputSchema>;

export const hoursInputSchema = z.strictObject({
  items: z
    .array(openingHoursInputSchema, { error: NOT_A_LIST })
    .max(MAX_OPENING_DAYS, `Como mucho ${MAX_OPENING_DAYS} días.`)
    .superRefine(noRepeated("weekday", REPEATED_WEEKDAY)),
});

const navLinkInputSchema = z.strictObject({
  label: zShort(),
  href: zHref(),
  description: zNullable(zShort()),
});
export type NavLinkInput = z.infer<typeof navLinkInputSchema>;

export const navInputSchema = z.strictObject({
  items: z.array(navLinkInputSchema, { error: NOT_A_LIST }).max(MAX_NAV_LINKS, `Como mucho ${MAX_NAV_LINKS} enlaces.`),
});

export const menuParams = z.object({
  menu: z.string().describe(`El menú. Valores que valen: ${MENUS.join(", ")}; otro da 404`),
});

// ─── Salida ───────────────────────────────────────────────────────────────────────────────────────────────────

const publicNavLinkSchema = z.object({
  label: z.string(),
  href: z.string(),
  description: z.string().nullable(),
});
export type PublicNavLinkOut = z.infer<typeof publicNavLinkSchema>;

const openingHoursGroupSchema = z.object({
  days: z.array(z.enum(WEEKDAYS)).describe("Días con este horario, de lunes a domingo"),
  opens: z.string().describe("Hora HH:MM"),
  closes: z.string().describe("Hora HH:MM"),
});
export type OpeningHoursGroupOut = z.infer<typeof openingHoursGroupSchema>;

/** GET /site: la forma de SITE (src/content/site.ts de la web) más lo que SITE no tenía. */
export const publicSiteSchema = z.object({
  name: z.string(),
  legalName: z.string(),
  url: z.string(),
  city: z.string(),
  region: z.string(),
  country: z.string(),
  locale: z.string(),
  tagline: z.string(),
  shortDescription: z.string(),
  address: z
    .object({
      street: z.string(),
      postalCode: z.string(),
      city: z.string(),
      region: z.string(),
      country: z.string(),
    })
    .describe("Ciudad, región y país repiten los del sitio"),
  geo: z.object({ lat: z.number(), lng: z.number() }),
  phone: z.string(),
  email: z.string(),
  bookingEmail: z.string(),
  privateEmail: z.string(),
  openingHours: z
    .array(openingHoursGroupSchema)
    .describe("Los días con el mismo horario, agrupados; los grupos, por su primer día"),
  openingHoursText: z.string(),
  capacity: z.number().int(),
  minAge: z.number().int(),
  socials: z
    .partialRecord(z.enum(SOCIAL_NETWORKS), z.string())
    .describe("La URL de cada red activa, por red y en su orden; las inactivas no salen"),
  defaultTicketProvider: z.enum(TICKET_PROVIDERS),
  taxId: z.string().nullable(),
  registryInfo: z.string().nullable(),
  priceRange: z.string(),
  orgImage: mediaSchema.nullable().describe("Imagen del club para buscadores"),
  socialLinks: z
    .array(z.object({ network: z.enum(SOCIAL_NETWORKS), label: z.string(), url: z.string() }))
    .describe("Las redes activas, en su orden"),
  nav: z
    .record(z.enum(MENUS), z.array(publicNavLinkSchema))
    .describe("Los cinco menús, siempre presentes aunque estén vacíos, cada uno en su orden"),
});
export type PublicSiteOut = z.infer<typeof publicSiteSchema>;

/** GET y PUT /admin/site: los campos de la tabla tal como están guardados, con la imagen desplegada. */
export const adminSiteSchema = z.object({
  name: z.string(),
  legalName: z.string(),
  url: z.string(),
  city: z.string(),
  region: z.string(),
  country: z.string(),
  locale: z.string(),
  tagline: z.string(),
  shortDescription: z.string(),
  taxId: z.string().nullable(),
  registryInfo: z.string().nullable(),
  street: z.string(),
  postalCode: z.string(),
  lat: z.number(),
  lng: z.number(),
  phone: z.string(),
  email: z.string(),
  bookingEmail: z.string(),
  privateEmail: z.string(),
  openingHoursText: z.string(),
  capacity: z.number().int(),
  minAge: z.number().int(),
  defaultTicketProvider: z.enum(TICKET_PROVIDERS),
  priceRange: z.string(),
  orgImageId: z.number().int().nullable(),
  orgImage: mediaSchema.nullable(),
  updatedAt: isoInstant,
});
export type AdminSiteOut = z.infer<typeof adminSiteSchema>;

export const socialLinkSchema = z.object({
  id: z.number().int(),
  network: z.enum(SOCIAL_NETWORKS),
  label: z.string(),
  url: z.string(),
  isActive: z.boolean(),
  position: z.number().int(),
});
export type SocialLinkOut = z.infer<typeof socialLinkSchema>;

export const openingHoursSchema = z.object({
  id: z.number().int(),
  weekday: z.enum(WEEKDAYS),
  opens: z.string().describe("Hora HH:MM"),
  closes: z.string().describe("Hora HH:MM"),
});
export type OpeningHoursOut = z.infer<typeof openingHoursSchema>;

export const navLinkSchema = z.object({
  id: z.number().int(),
  label: z.string(),
  href: z.string(),
  description: z.string().nullable(),
  position: z.number().int(),
});

export const navMenuSchema = z.object({
  menu: z.enum(MENUS),
  links: z.array(navLinkSchema).describe("En su orden"),
});
export type NavMenuOut = z.infer<typeof navMenuSchema>;
