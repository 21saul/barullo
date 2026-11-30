// Ajustes del sitio (una sola fila, siempre con id 1), redes, horario y menús. Lo único de este grupo que habla con
// Prisma: devuelve objetos con la forma de la API.
import type { DbOrTx, NavLink, OpeningHours, Prisma, SocialLink } from "../../db/index.ts";
import {
  isOneOf,
  MENUS,
  SOCIAL_NETWORKS,
  storedValue,
  TICKET_PROVIDERS,
  WEEKDAYS,
  type SocialNetwork,
  type Weekday,
} from "../../domain/lists.ts";
import type { Ctx } from "../../lib/context.ts";
import { errors } from "../../lib/errors.ts";
import { mediaSelect, serializeMediaOrNull } from "../../lib/media.ts";
import { missingMediaIds } from "../../lib/shared.data.ts";
import type {
  AdminSiteOut,
  NavLinkInput,
  NavMenuOut,
  OpeningHoursGroupOut,
  OpeningHoursInput,
  OpeningHoursOut,
  PublicNavLinkOut,
  PublicSiteOut,
  SiteInput,
  SitePatch,
  SocialLinkInput,
  SocialLinkOut,
} from "./settings.schemas.ts";

/** La fila de ajustes es siempre esta. */
export const SITE_ID = 1;
/** El mensaje de un identificador de imagen que no existe. */
export const MEDIA_NOT_FOUND = "No existe esa imagen.";
const SITE_NOT_CONFIGURED = "El sitio no está configurado todavía.";
const MENU_NOT_FOUND = "Ese menú no existe.";

const siteInclude = { orgImage: { select: mediaSelect } } satisfies Prisma.SiteSettingsInclude;
type SiteRow = Prisma.SiteSettingsGetPayload<{ include: typeof siteInclude }>;

/** El orden de las listas que se guardan con `position`. */
const BY_POSITION = [{ position: "asc" }, { id: "asc" }] as const;

/** Un objeto con una entrada por cada clave de `keys`, en ese orden. */
export function byKey<K extends string, V>(keys: readonly K[], valueOf: (key: K) => V): Record<K, V> {
  return Object.fromEntries(keys.map((key) => [key, valueOf(key)])) as Record<K, V>;
}

/** 400 en `field` si la imagen no existe. Va dentro de la transacción que la enlaza. */
export async function assertMediaExists(db: DbOrTx, id: number, field: string): Promise<void> {
  if ((await missingMediaIds(db, [id])).size > 0) throw errors.field(field, MEDIA_NOT_FOUND);
}

function defaultTicketProvider(row: { defaultTicketProvider: string | null }) {
  if (row.defaultTicketProvider === null) return null;
  return storedValue(TICKET_PROVIDERS, row.defaultTicketProvider, "Los ajustes, en defaultTicketProvider,");
}

/** La fila de ajustes; sin ella, 404. */
async function readSite(ctx: Ctx): Promise<SiteRow> {
  const row = await ctx.db.siteSettings.findUnique({ where: { id: SITE_ID }, include: siteInclude });
  if (row === null) throw errors.notFound(SITE_NOT_CONFIGURED);
  return row;
}

/** Los campos de los ajustes que llegan en la entrada, uno a uno. Lo que no llega queda `undefined`. */
function siteFields<I extends SitePatch>(input: I): Pick<I, keyof SitePatch> {
  return {
    name: input.name,
    legalName: input.legalName,
    url: input.url,
    city: input.city,
    region: input.region,
    country: input.country,
    locale: input.locale,
    tagline: input.tagline,
    shortDescription: input.shortDescription,
    taxId: input.taxId,
    registryInfo: input.registryInfo,
    street: input.street,
    postalCode: input.postalCode,
    lat: input.lat,
    lng: input.lng,
    phone: input.phone,
    email: input.email,
    bookingEmail: input.bookingEmail,
    privateEmail: input.privateEmail,
    openingHoursText: input.openingHoursText,
    capacity: input.capacity,
    minAge: input.minAge,
    defaultTicketProvider: input.defaultTicketProvider,
    priceRange: input.priceRange,
    orgImageId: input.orgImageId,
  };
}

// ─── Ajustes ──────────────────────────────────────────────────────────────────────────────────────────────────

function toAdminSite(row: SiteRow, publicBaseUrl: string): AdminSiteOut {
  return {
    name: row.name,
    legalName: row.legalName,
    url: row.url,
    city: row.city,
    region: row.region,
    country: row.country,
    locale: row.locale,
    tagline: row.tagline,
    shortDescription: row.shortDescription,
    taxId: row.taxId,
    registryInfo: row.registryInfo,
    street: row.street,
    postalCode: row.postalCode,
    lat: row.lat,
    lng: row.lng,
    phone: row.phone,
    email: row.email,
    bookingEmail: row.bookingEmail,
    privateEmail: row.privateEmail,
    openingHoursText: row.openingHoursText,
    capacity: row.capacity,
    minAge: row.minAge,
    defaultTicketProvider: defaultTicketProvider(row),
    priceRange: row.priceRange,
    orgImageId: row.orgImageId,
    orgImage: serializeMediaOrNull(row.orgImage, publicBaseUrl),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getAdminSite(ctx: Ctx): Promise<AdminSiteOut> {
  return toAdminSite(await readSite(ctx), ctx.config.publicBaseUrl);
}

/** Un objeto con los mismos campos, y null donde no llegó nada. */
function missingAsNull<T extends object>(fields: T): { [K in keyof T]-?: Exclude<T[K], undefined> | null } {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, value ?? null])) as {
    [K in keyof T]-?: Exclude<T[K], undefined> | null;
  };
}

/** Sustituye todos los ajustes (lo que no llega queda vacío); crea la fila (id 1) si no existe. La imagen, si viene, tiene que existir. */
export async function putSite(ctx: Ctx, input: SiteInput): Promise<AdminSiteOut> {
  const fields = missingAsNull(siteFields(input));
  const row = await ctx.db.$transaction(async (tx) => {
    if (fields.orgImageId !== null) await assertMediaExists(tx, fields.orgImageId, "orgImageId");
    return tx.siteSettings.upsert({
      where: { id: SITE_ID },
      create: { id: SITE_ID, ...fields },
      update: fields,
      include: siteInclude,
    });
  });
  return toAdminSite(row, ctx.config.publicBaseUrl);
}

/** Cambia solo los campos que llegan. Sin ajustes todavía: 404. La imagen, si viene, tiene que existir. */
export async function patchSite(ctx: Ctx, input: SitePatch): Promise<AdminSiteOut> {
  const fields = siteFields(input);
  const row = await ctx.db.$transaction(async (tx) => {
    if ((await tx.siteSettings.count({ where: { id: SITE_ID } })) === 0) {
      throw errors.notFound("El sitio no está configurado todavía: créalo con PUT.");
    }
    if (typeof fields.orgImageId === "number") await assertMediaExists(tx, fields.orgImageId, "orgImageId");
    return tx.siteSettings.update({ where: { id: SITE_ID }, data: fields, include: siteInclude });
  });
  return toAdminSite(row, ctx.config.publicBaseUrl);
}

// ─── Horario ──────────────────────────────────────────────────────────────────────────────────────────────────

/** Una fila por día de la semana conocido, de lunes a domingo. */
function inWeekOrder<T extends { weekday: string }>(rows: readonly T[]): { day: Weekday; row: T }[] {
  return WEEKDAYS.flatMap((day) => {
    const row = rows.find((candidate) => candidate.weekday === day);
    return row === undefined ? [] : [{ day, row }];
  });
}

/**
 * Agrupa los días con el mismo horario (la forma de SITE.openingHours): dentro de cada grupo, los días van de lunes
 * a domingo, y los grupos salen en el orden de su primer día.
 */
function groupOpeningHours(rows: readonly Pick<OpeningHours, "weekday" | "opens" | "closes">[]): OpeningHoursGroupOut[] {
  const groups = new Map<string, OpeningHoursGroupOut>();
  for (const { day, row } of inWeekOrder(rows)) {
    const key = `${row.opens}-${row.closes}`;
    const group = groups.get(key);
    if (group === undefined) groups.set(key, { days: [day], opens: row.opens, closes: row.closes });
    else group.days.push(day);
  }
  return [...groups.values()];
}

function toOpeningHoursOut(rows: readonly OpeningHours[]): OpeningHoursOut[] {
  return inWeekOrder(rows).map(({ day, row }) => ({ id: row.id, weekday: day, opens: row.opens, closes: row.closes }));
}

/** El horario guardado, sin agrupar, de lunes a domingo: lo mismo que devuelve replaceHours. */
export async function listHours(ctx: Ctx): Promise<OpeningHoursOut[]> {
  const rows = await ctx.db.openingHours.findMany({ orderBy: [{ weekday: "asc" }, { id: "asc" }] });
  return toOpeningHoursOut(rows);
}

/** Sustituye el horario entero, en una transacción. Devuelve los días de lunes a domingo. */
export async function replaceHours(ctx: Ctx, items: readonly OpeningHoursInput[]): Promise<OpeningHoursOut[]> {
  const rows = await ctx.db.$transaction(async (tx) => {
    await tx.openingHours.deleteMany();
    if (items.length > 0) {
      await tx.openingHours.createMany({
        data: items.map((item) => ({ weekday: item.weekday, opens: item.opens, closes: item.closes })),
      });
    }
    return tx.openingHours.findMany({ orderBy: [{ weekday: "asc" }, { id: "asc" }] });
  });
  return toOpeningHoursOut(rows);
}

// ─── Redes ────────────────────────────────────────────────────────────────────────────────────────────────────

/** Las filas cuya red es una de las conocidas, con la red ya con su tipo. */
function withNetwork(rows: readonly SocialLink[]): { network: SocialNetwork; row: SocialLink }[] {
  return rows.flatMap((row) => {
    const network = row.network;
    return isOneOf(SOCIAL_NETWORKS, network) ? [{ network, row }] : [];
  });
}

function toSocialLinksOut(rows: readonly SocialLink[]): SocialLinkOut[] {
  return withNetwork(rows).map(({ network, row }) => ({
    id: row.id,
    network,
    label: row.label,
    url: row.url,
    isActive: row.isActive,
    position: row.position,
  }));
}

/** Todas las redes, también las inactivas, por posición: lo mismo que devuelve replaceSocials. */
export async function listSocials(ctx: Ctx): Promise<SocialLinkOut[]> {
  const rows = await ctx.db.socialLink.findMany({ orderBy: [...BY_POSITION] });
  return toSocialLinksOut(rows);
}

/** Sustituye la lista entera de redes, en una transacción, con `position` en el orden recibido. */
export async function replaceSocials(ctx: Ctx, items: readonly SocialLinkInput[]): Promise<SocialLinkOut[]> {
  const rows = await ctx.db.$transaction(async (tx) => {
    await tx.socialLink.deleteMany();
    if (items.length > 0) {
      await tx.socialLink.createMany({
        data: items.map((item, position) => ({
          network: item.network,
          label: item.label,
          url: item.url,
          isActive: item.isActive,
          position,
        })),
      });
    }
    return tx.socialLink.findMany({ orderBy: [...BY_POSITION] });
  });
  return toSocialLinksOut(rows);
}

// ─── Menús ────────────────────────────────────────────────────────────────────────────────────────────────────

function toNavMenu(menu: NavMenuOut["menu"], rows: readonly NavLink[]): NavMenuOut {
  return {
    menu,
    links: rows
      .filter((row) => row.menu === menu)
      .map((row) => ({
        id: row.id,
        label: row.label,
        href: row.href,
        description: row.description,
        position: row.position,
      })),
  };
}

/** Los cinco menús, en el orden de MENUS, cada uno con sus enlaces en orden. */
export async function listMenus(ctx: Ctx): Promise<NavMenuOut[]> {
  const rows = await ctx.db.navLink.findMany({ orderBy: [...BY_POSITION] });
  return MENUS.map((menu) => toNavMenu(menu, rows));
}

/** Sustituye los enlaces de un menú, en una transacción. Un menú que no es de MENUS da 404. */
export async function replaceMenu(ctx: Ctx, menuName: string, items: readonly NavLinkInput[]): Promise<NavMenuOut> {
  if (!isOneOf(MENUS, menuName)) throw errors.notFound(MENU_NOT_FOUND);
  const menu = menuName;
  const rows = await ctx.db.$transaction(async (tx) => {
    await tx.navLink.deleteMany({ where: { menu } });
    if (items.length > 0) {
      await tx.navLink.createMany({
        data: items.map((item, position) => ({
          menu,
          position,
          label: item.label,
          href: item.href,
          description: item.description ?? null,
        })),
      });
    }
    return tx.navLink.findMany({ where: { menu }, orderBy: [...BY_POSITION] });
  });
  return toNavMenu(menu, rows);
}

// ─── Lectura pública ──────────────────────────────────────────────────────────────────────────────────────────

function toPublicNavLink(row: NavLink): PublicNavLinkOut {
  return { label: row.label, href: row.href, description: row.description };
}

/** GET /site: la forma de SITE, con las redes activas, el horario agrupado y los cinco menús. 404 sin ajustes. */
export async function getPublicSite(ctx: Ctx): Promise<PublicSiteOut> {
  const row = await readSite(ctx);
  const [socialRows, hourRows, linkRows] = await Promise.all([
    ctx.db.socialLink.findMany({ where: { isActive: true }, orderBy: [...BY_POSITION] }),
    ctx.db.openingHours.findMany({ orderBy: [{ weekday: "asc" }, { id: "asc" }] }),
    ctx.db.navLink.findMany({ orderBy: [...BY_POSITION] }),
  ]);
  const activeSocials = withNetwork(socialRows);
  const socials: Partial<Record<SocialNetwork, string>> = {};
  for (const { network, row: social } of activeSocials) socials[network] = social.url;

  return {
    name: row.name,
    legalName: row.legalName,
    url: row.url,
    city: row.city,
    region: row.region,
    country: row.country,
    locale: row.locale,
    tagline: row.tagline,
    shortDescription: row.shortDescription,
    address: {
      street: row.street,
      postalCode: row.postalCode,
      city: row.city,
      region: row.region,
      country: row.country,
    },
    geo: row.lat === null || row.lng === null ? null : { lat: row.lat, lng: row.lng },
    phone: row.phone,
    email: row.email,
    bookingEmail: row.bookingEmail,
    privateEmail: row.privateEmail,
    openingHours: groupOpeningHours(hourRows),
    openingHoursText: row.openingHoursText,
    capacity: row.capacity,
    minAge: row.minAge,
    socials,
    defaultTicketProvider: defaultTicketProvider(row),
    taxId: row.taxId,
    registryInfo: row.registryInfo,
    priceRange: row.priceRange,
    orgImage: serializeMediaOrNull(row.orgImage, ctx.config.publicBaseUrl),
    socialLinks: activeSocials.map(({ network, row: social }) => ({ network, label: social.label, url: social.url })),
    nav: byKey(MENUS, (menu) => linkRows.filter((link) => link.menu === menu).map(toPublicNavLink)),
  };
}
