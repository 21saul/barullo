// npm run content:export: extracción automática de src/content/ de la web a seed/data/events.json, site.json y
// faq.json. Es de un solo uso: el día que la web lea de la API, src/content/ se borra y este script con él. Volver a
// ejecutarlo sin que cambie el origen deja los tres ficheros idénticos byte a byte.
import "../../src/lib/zod-locale.ts";
import fs from "node:fs";
import path from "node:path";
import { SOCIAL_NETWORKS, WEEKDAYS, type Menu, type SocialNetwork } from "../../src/domain/lists.ts";
import { isMainModule, messageOf } from "../lib/cli.ts";
import { toJsonText } from "../lib/json.ts";
import { SEED_DATA_DIR } from "../lib/paths.ts";
import { loadWebEvents, loadWebFaq, loadWebSite, type WebEvent, type WebNavLink } from "../lib/web.ts";
import { CREDITS_LINK, ENLACES, ORG_IMAGE, PRICE_RANGE, SOCIAL_LABELS } from "./transcribed.ts";

/** Cuántas noches reales tiene que haber: las de EVENTS cuyo cartel es una foto de /media/fotos/. */
export const REAL_EVENT_COUNT = 5;
const REAL_FLYER_PREFIX = "/media/fotos/";
const MEDIA_PREFIX = "/media/";

export type ExtractedEvent = {
  slug: string;
  title: string;
  tagline: string | null;
  kind: string;
  startsAtLocal: string;
  endsAtLocal: string;
  room: string;
  rama: string | null;
  status: string;
  minAge: number;
  priceFrom: number | null;
  ticketUrl: string | null;
  ticketProvider: string | null;
  featured: boolean;
  description: string[];
  lineup: { name: string; role: string | null; isHeadliner: boolean }[];
  genres: string[];
  flyer: { file: string; alt: string };
  gallery: string[];
};

type NavLinkOut = { label: string; href: string; description: string | null };

export type ExtractedSite = {
  settings: Record<string, string | number | null>;
  socials: { network: SocialNetwork; url: string; label: string }[];
  hours: { weekday: string; opens: string; closes: string }[];
  nav: Record<Menu, NavLinkOut[]>;
};

export type ExtractedFaq = { group: "entradas" | "propon"; question: string; answer: string }[];

export type ContentExport = { events: ExtractedEvent[]; site: ExtractedSite; faq: ExtractedFaq };

/** La ruta de una imagen de la web sin el `/media/` inicial: es ya su clave de almacenamiento. */
function mediaKey(src: string, where: string): string {
  if (!src.startsWith(MEDIA_PREFIX)) throw new Error(`${where}: la imagen ${src} no está en /media/.`);
  return src.slice(MEDIA_PREFIX.length);
}

/** Hora local sin zona, leída con los métodos locales del Date (así se construyeron en events.ts). */
function localDateTime(date: Date): string {
  const pad = (value: number): string => String(value).padStart(2, "0");
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

function toExtractedEvent(event: WebEvent): ExtractedEvent {
  const where = `La noche ${event.slug}`;
  return {
    slug: event.slug,
    title: event.title,
    tagline: event.tagline ?? null,
    kind: event.kind,
    startsAtLocal: localDateTime(event.date),
    endsAtLocal: localDateTime(event.endDate),
    room: event.room,
    rama: event.rama ?? null,
    status: event.status,
    minAge: event.minAge,
    priceFrom: event.priceFrom ?? null,
    ticketUrl: event.ticketUrl ?? null,
    ticketProvider: event.ticketProvider ?? null,
    featured: event.featured ?? false,
    description: event.description,
    lineup: event.lineup.map((line) => {
      if (line.soundcloud !== undefined || line.instagram !== undefined) {
        throw new Error(`${where}: una línea del line-up trae soundcloud o instagram, que events.json no puede guardar.`);
      }
      return { name: line.name, role: line.role ?? null, isHeadliner: line.isHeadliner ?? false };
    }),
    genres: event.genres,
    flyer: { file: mediaKey(event.flyer.src, where), alt: event.flyer.alt },
    gallery: (event.gallery ?? []).map((src) => mediaKey(src, where)),
  };
}

/** Las noches reales de EVENTS (cartel en /media/fotos/), por fecha ascendente. Tienen que ser 5. */
export function extractRealEvents(events: readonly WebEvent[]): ExtractedEvent[] {
  const real = events.filter((event) => event.flyer.src.startsWith(REAL_FLYER_PREFIX));
  if (real.length !== REAL_EVENT_COUNT) {
    throw new Error(`EVENTS tiene ${real.length} noches con cartel en ${REAL_FLYER_PREFIX}; tienen que ser ${REAL_EVENT_COUNT}.`);
  }
  return [...real].sort((a, b) => a.date.getTime() - b.date.getTime()).map(toExtractedEvent);
}

function navOf(links: readonly WebNavLink[]): NavLinkOut[] {
  return links.map((link) => ({ label: link.label, href: link.href, description: null }));
}

function isNetwork(value: string): value is SocialNetwork {
  return (SOCIAL_NETWORKS as readonly string[]).includes(value);
}

export async function extractSite(): Promise<ExtractedSite> {
  const { SITE, NAV, FOOTER_NAV } = await loadWebSite();
  for (const field of ["city", "region", "country"] as const) {
    if (SITE.address[field] !== SITE[field]) {
      throw new Error(`SITE.address.${field} («${SITE.address[field]}») no es SITE.${field} («${SITE[field]}»): la tabla tiene uno solo.`);
    }
  }
  const socials = Object.entries(SITE.socials).map(([network, url]) => {
    if (!isNetwork(network)) throw new Error(`SITE.socials tiene una red que el backend no conoce: ${network}.`);
    const label = SOCIAL_LABELS.find((entry) => entry.network === network)?.label;
    if (label === undefined) throw new Error(`Falta el nombre de la red ${network} en seed/extract/transcribed.ts.`);
    return { network, url, label };
  });
  const hours = SITE.openingHours.flatMap((group) =>
    group.days.map((weekday) => {
      if (!(WEEKDAYS as readonly string[]).includes(weekday)) throw new Error(`SITE.openingHours tiene un día que no existe: ${weekday}.`);
      return { weekday, opens: group.opens, closes: group.closes };
    }),
  );
  return {
    settings: {
      name: SITE.name,
      legalName: SITE.legalName,
      url: SITE.url,
      city: SITE.city,
      region: SITE.region,
      country: SITE.country,
      locale: SITE.locale,
      tagline: SITE.tagline,
      shortDescription: SITE.shortDescription,
      street: SITE.address.street,
      postalCode: SITE.address.postalCode,
      lat: SITE.geo.lat,
      lng: SITE.geo.lng,
      phone: SITE.phone,
      email: SITE.email,
      bookingEmail: SITE.bookingEmail,
      privateEmail: SITE.privateEmail,
      openingHoursText: SITE.openingHoursText,
      capacity: SITE.capacity,
      minAge: SITE.minAge,
      defaultTicketProvider: SITE.defaultTicketProvider,
      taxId: null,
      registryInfo: null,
      priceRange: PRICE_RANGE.value,
      orgImage: ORG_IMAGE.file,
    },
    socials,
    hours,
    nav: {
      header: navOf(NAV),
      "footer-noches": navOf(FOOTER_NAV.Noches),
      "footer-club": navOf(FOOTER_NAV.Club),
      "footer-legal": [...navOf(FOOTER_NAV.Legal), { label: CREDITS_LINK.label, href: CREDITS_LINK.href, description: null }],
      links: ENLACES.map((link) => ({ label: link.label, href: link.href, description: link.description })),
    },
  };
}

export async function extractFaq(): Promise<ExtractedFaq> {
  const { FAQ_ENTRADAS, FAQ_PRIVADOS } = await loadWebFaq();
  return [
    ...FAQ_ENTRADAS.map((item) => ({ group: "entradas" as const, question: item.q, answer: item.a })),
    ...FAQ_PRIVADOS.map((item) => ({ group: "propon" as const, question: item.q, answer: item.a })),
  ];
}

export async function buildContentExport(): Promise<ContentExport> {
  return { events: extractRealEvents(await loadWebEvents()), site: await extractSite(), faq: await extractFaq() };
}

/** El texto de cada fichero, tal como se escribe en seed/data. */
export function contentExportFiles(content: ContentExport): Record<"events.json" | "site.json" | "faq.json", string> {
  return {
    "events.json": toJsonText(content.events),
    "site.json": toJsonText(content.site),
    "faq.json": toJsonText(content.faq),
  };
}

async function main(): Promise<number> {
  try {
    const content = await buildContentExport();
    fs.mkdirSync(SEED_DATA_DIR, { recursive: true });
    for (const [name, text] of Object.entries(contentExportFiles(content))) {
      const file = path.join(SEED_DATA_DIR, name);
      const before = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
      fs.writeFileSync(file, text, "utf8");
      process.stdout.write(`${name}: ${before === text ? "sin cambios" : before === null ? "creado" : "actualizado"}\n`);
    }
    const links = Object.values(content.site.nav).reduce((total, menu) => total + menu.length, 0);
    process.stdout.write(
      `${content.events.length} noches, ${content.site.socials.length} redes, ${content.site.hours.length} días, ` +
        `${links} enlaces de menú y ${content.faq.length} preguntas en ${SEED_DATA_DIR}.\n`,
    );
    return 0;
  } catch (error) {
    process.stderr.write(`${messageOf(error)}\n`);
    return 1;
  }
}

if (isMainModule(import.meta.filename)) process.exitCode = await main();
