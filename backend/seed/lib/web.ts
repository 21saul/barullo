// Lo que se lee de la web (src/content/ y los ficheros de origen de los textos). Es lo único del backend que importa
// código de la web, y solo lo usan la extracción, los comprobadores y las pruebas que comparan con ella.
//
// Los ficheros de la web no cumplen el tsconfig del backend (importan sin extensión, con alias…): se cargan con
// import() dinámico desde una ruta calculada, que tsc no sigue, y lo que llega se valida con zod antes de usarlo.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { REPO_ROOT } from "../../src/paths.ts";
import { messageOf } from "./cli.ts";

const text = z.string();

const siteSchema = z.strictObject({
  name: text,
  legalName: text,
  url: text,
  city: text,
  region: text,
  country: text,
  locale: text,
  tagline: text,
  shortDescription: text,
  address: z.strictObject({ street: text, postalCode: text, city: text, region: text, country: text }),
  geo: z.strictObject({ lat: z.number(), lng: z.number() }),
  phone: text,
  email: text,
  bookingEmail: text,
  privateEmail: text,
  openingHours: z.array(z.strictObject({ days: z.array(text), opens: text, closes: text })),
  openingHoursText: text,
  capacity: z.number(),
  minAge: z.number(),
  socials: z.record(text, text),
  defaultTicketProvider: text,
});
export type WebSite = z.infer<typeof siteSchema>;

const navLinkSchema = z.strictObject({ href: text, label: text });
export type WebNavLink = z.infer<typeof navLinkSchema>;

const siteModuleSchema = z.object({
  SITE: siteSchema,
  NAV: z.array(navLinkSchema),
  FOOTER_NAV: z.strictObject({ Noches: z.array(navLinkSchema), Club: z.array(navLinkSchema), Legal: z.array(navLinkSchema) }),
});
export type WebSiteModule = z.infer<typeof siteModuleSchema>;

const eventSchema = z.strictObject({
  slug: text,
  title: text,
  tagline: text.optional(),
  kind: text,
  date: z.date(),
  endDate: z.date(),
  room: text,
  lineup: z.array(
    z.strictObject({
      name: text,
      role: text.optional(),
      isHeadliner: z.boolean().optional(),
      soundcloud: text.optional(),
      instagram: text.optional(),
    }),
  ),
  genres: z.array(text),
  flyer: z.strictObject({ src: text, alt: text }),
  gallery: z.array(text).optional(),
  priceFrom: z.number().optional(),
  ticketUrl: text.optional(),
  ticketProvider: text.optional(),
  status: text,
  minAge: z.number(),
  description: z.array(text),
  featured: z.boolean().optional(),
  rama: text.optional(),
});
export type WebEvent = z.infer<typeof eventSchema>;

const faqItemSchema = z.strictObject({ q: text, a: text });
const faqModuleSchema = z.object({ FAQ_ENTRADAS: z.array(faqItemSchema), FAQ_PRIVADOS: z.array(faqItemSchema) });
export type WebFaqModule = z.infer<typeof faqModuleSchema>;

const legalDocSchema = z.strictObject({
  slug: text,
  title: text,
  description: text,
  updated: text,
  sections: z.array(z.strictObject({ heading: text, body: z.array(text) })),
});
export type WebLegalDoc = z.infer<typeof legalDocSchema>;

const residentSchema = z.strictObject({
  slug: text,
  name: text,
  sound: text,
  since: z.number(),
  photo: z.strictObject({ src: text, alt: text }),
  bio: text,
  instagram: text.optional(),
  soundcloud: text.optional(),
});
export type WebResident = z.infer<typeof residentSchema>;

const creditSchema = z.strictObject({
  file: text,
  title: text,
  author: text,
  license: text,
  source: text,
  w: z.number(),
  h: z.number(),
});
export type WebCredit = z.infer<typeof creditSchema>;

/** La ruta absoluta de un fichero de la web a partir de su ruta relativa a la raíz del repo (`src/content/site.ts`). */
export function webFilePath(relativePath: string): string {
  return path.join(REPO_ROOT, ...relativePath.split("/"));
}

/** El texto de un fichero de origen de la web, en UTF-8. */
export function readWebFile(relativePath: string): string {
  return fs.readFileSync(webFilePath(relativePath), "utf8");
}

/**
 * Importa un módulo de la web. `query` hace que se evalúe de nuevo (otra URL es otro módulo): lo usan las pruebas que
 * evalúan src/content/events.ts con el reloj fijado.
 */
async function importWebModule(relativePath: string, query?: string): Promise<unknown> {
  const url = pathToFileURL(webFilePath(relativePath)).href + (query === undefined ? "" : `?${query}`);
  try {
    const loaded: unknown = await import(url);
    return loaded;
  } catch (error) {
    const reason = messageOf(error);
    throw new Error(
      `No se pudo cargar ${relativePath} de la web (${reason}). La web necesita sus dependencias instaladas: ` +
        "«npm install» en la raíz del repo.",
    );
  }
}

function parseWeb<T>(schema: z.ZodType<T>, value: unknown, relativePath: string): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const problems = result.error.issues.map((issue) => `  - ${issue.path.join(".") || "(raíz)"}: ${issue.message}`);
  throw new Error(`${relativePath} de la web no tiene la forma esperada:\n${problems.join("\n")}`);
}

export async function loadWebSite(): Promise<WebSiteModule> {
  const file = "src/content/site.ts";
  return parseWeb(siteModuleSchema, await importWebModule(file), file);
}

/** EVENTS de src/content/events.ts. Las noches de demostración se calculan con el reloj del momento de la carga. */
export async function loadWebEvents(query?: string): Promise<WebEvent[]> {
  const file = "src/content/events.ts";
  return parseWeb(z.object({ EVENTS: z.array(eventSchema) }), await importWebModule(file, query), file).EVENTS;
}

export async function loadWebFaq(): Promise<WebFaqModule> {
  const file = "src/content/faq.ts";
  return parseWeb(faqModuleSchema, await importWebModule(file), file);
}

export async function loadWebLegal(): Promise<WebLegalDoc[]> {
  const file = "src/content/legal.ts";
  return parseWeb(z.object({ LEGAL_DOCS: z.array(legalDocSchema) }), await importWebModule(file), file).LEGAL_DOCS;
}

export async function loadWebResidents(): Promise<WebResident[]> {
  const file = "src/content/residents.ts";
  return parseWeb(z.object({ RESIDENTS: z.array(residentSchema) }), await importWebModule(file), file).RESIDENTS;
}

/** public/media/demo/commons/credits.json, en su orden. */
export function loadWebCredits(): WebCredit[] {
  const file = "public/media/demo/commons/credits.json";
  return parseWeb(z.array(creditSchema), JSON.parse(readWebFile(file)), file);
}
