// npm run verify:parity -- --url http://127.0.0.1:<puerto> [--demo]: pide por HTTP a un servidor ya sembrado lo que
// la web necesita y lo compara con los datos de origen (src/content/ de la web y seed/data). Una línea por
// comprobación, ✓ o ✗ con lo esperado y lo recibido. Sale con 1 si alguna falla.
// Contrato: fichas 2A (agenda) y 2B (sitio) de backend/encargos. Exporta su lógica para las pruebas.
import "../../src/lib/zod-locale.ts";
import { isDeepStrictEqual, parseArgs } from "node:util";
import { z } from "zod";
import { toParagraphs } from "../../src/lib/text.ts";
import { isMainModule, messageOf } from "../lib/cli.ts";
import { loadSeedData, type BlockJson, type DemoArtist, type DemoEvent, type LegalDocData, type PageData, type PhotoMeta, type RealEvent } from "../lib/data.ts";
import { loadWebFaq, loadWebLegal, loadWebSite, type WebFaqModule, type WebLegalDoc, type WebSite } from "../lib/web.ts";
import { isCreditsSection } from "./content.ts";

const API = "/api/v1";

/** Los instantes que tienen que salir (plan §8.3): la noche del 7 de noviembre ya es horario de invierno. */
export const PLAN_INSTANTS: Readonly<Record<string, { date: string; endDate: string }>> = {
  "barullo-18-07-2025": { date: "2025-07-18T21:59:00.000Z", endDate: "2025-07-19T03:30:00.000Z" },
  "barullo-25-07-2025": { date: "2025-07-25T21:59:00.000Z", endDate: "2025-07-26T03:30:00.000Z" },
  "barullo-05-09-2025": { date: "2025-09-05T21:59:00.000Z", endDate: "2025-09-06T03:30:00.000Z" },
  "barullo-10-10-2025": { date: "2025-10-10T21:59:00.000Z", endDate: "2025-10-11T03:30:00.000Z" },
  "barullo-07-11-2025": { date: "2025-11-07T22:59:00.000Z", endDate: "2025-11-08T04:30:00.000Z" },
};

/** Fotos de cada álbum (ficha 2E §4). */
export const GALLERY_COUNTS: Readonly<Record<string, number>> = {
  "barullo-18-07-2025": 22,
  "barullo-25-07-2025": 14,
  "barullo-05-09-2025": 20,
  "barullo-10-10-2025": 20,
  "barullo-07-11-2025": 8,
};

/** Enlaces de cada menú: 4 + 3 + 4 + 5 + 4. */
const NAV_COUNTS = { header: 4, "footer-noches": 3, "footer-club": 4, "footer-legal": 5, links: 4 } as const;
const DEMO_EVENT_COUNT = 13;
const CHECKED_ALBUM = "barullo-10-10-2025";

export type HttpResponse = { status: number; contentType: string | null; body: unknown };
/** Pide una ruta (empieza por `/`) al servidor que se comprueba. */
export type HttpGet = (path: string) => Promise<HttpResponse>;

export type ParityCheck = { ok: boolean; label: string; expected?: string; received?: string };

export type ParityExpectations = {
  site: WebSite;
  faq: WebFaqModule;
  legal: WebLegalDoc[];
  legalData: LegalDocData[];
  events: RealEvent[];
  photoMeta: PhotoMeta;
  pages: PageData[];
  demoEvents: DemoEvent[];
  demoArtists: DemoArtist[];
};

/** Lo que se espera: SITE, FAQ y LEGAL_DOCS de la web, y los datos de seed/data. */
export async function loadParityExpectations(): Promise<ParityExpectations> {
  const data = loadSeedData();
  return {
    site: (await loadWebSite()).SITE,
    faq: await loadWebFaq(),
    legal: await loadWebLegal(),
    legalData: data.legal,
    events: data.events,
    photoMeta: data.photoMeta,
    pages: data.pages,
    demoEvents: data.demo.events,
    demoArtists: data.demo.artists,
  };
}

// ─── Lo que se lee de las respuestas ──────────────────────────────────────────────────────────────────────────

const imageSchema = z.looseObject({ src: z.string(), width: z.number(), height: z.number() });
type ImageOut = z.infer<typeof imageSchema>;

const eventSchema = z.looseObject({
  slug: z.string(),
  title: z.string(),
  room: z.string(),
  venue: z.looseObject({ slug: z.string(), name: z.string() }).nullable(),
  lineup: z.array(z.looseObject({ name: z.string(), role: z.string().nullable(), isHeadliner: z.boolean() })),
  genres: z.array(z.string()),
  description: z.array(z.string()),
  date: z.string(),
  endDate: z.string(),
  startsAtLocal: z.string(),
  endsAtLocal: z.string(),
  monthKey: z.string(),
  cover: imageSchema.nullable(),
});
const eventDetailSchema = eventSchema.extend({ gallery: z.array(z.string()), photos: z.array(imageSchema) });
const listSchema = <T extends z.ZodType>(item: T) => z.looseObject({ items: z.array(item) });

const blockOutSchema = z.looseObject({
  key: z.string().nullable(),
  eyebrow: z.string().nullable(),
  title: z.string().nullable(),
  text: z.string().nullable(),
  paragraphs: z.array(z.string()),
  icon: z.string().nullable(),
  media: imageSchema.nullable(),
  href: z.string().nullable(),
  ctaLabel: z.string().nullable(),
  lang: z.string().nullable(),
});
const pageSchema = z.looseObject({
  key: z.string(),
  seo: z.looseObject({ title: z.string().nullable(), description: z.string().nullable(), ogTitle: z.string().nullable(), ogDescription: z.string().nullable() }),
  hero: z.looseObject({
    eyebrow: z.string().nullable(),
    title: z.string().nullable(),
    lead: z.string().nullable(),
    leadLang: z.string().nullable(),
    alt: z.string().nullable(),
  }),
  blocks: z.record(z.string(), z.array(blockOutSchema)),
});
type PageOut = z.infer<typeof pageSchema>;

const legalOutSchema = z.looseObject({
  slug: z.string(),
  title: z.string(),
  description: z.string(),
  updatedOn: z.string(),
  sections: z.array(z.looseObject({ heading: z.string(), body: z.array(z.string()) })),
});

const siteOutSchema = z.looseObject({
  socialLinks: z.array(z.looseObject({ network: z.string(), label: z.string(), url: z.string() })),
  openingHours: z.array(z.unknown()),
  nav: z.record(z.string(), z.array(z.unknown())),
});

/** Un fallo de lectura de una respuesta: corta las comprobaciones que dependen de ella. */
class ResponseProblem extends Error {}

const MAX_SHOWN = 300;

function show(value: unknown): string {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return text.length > MAX_SHOWN ? `${text.slice(0, MAX_SHOWN)}…` : text;
}

function same(label: string, expected: unknown, received: unknown): ParityCheck {
  return isDeepStrictEqual(expected, received)
    ? { ok: true, label }
    : { ok: false, label, expected: show(expected), received: show(received) };
}

function holds(label: string, ok: boolean, expected: string, received: unknown): ParityCheck {
  return ok ? { ok, label } : { ok, label, expected, received: show(received) };
}

/** La clave de almacenamiento de una URL de imagen: lo que va detrás de /uploads/. */
export function storageKeyOf(src: string): string {
  const pathname = new URL(src, "http://servidor.local").pathname;
  const at = pathname.indexOf("/uploads/");
  if (at === -1) return src;
  return pathname
    .slice(at + "/uploads/".length)
    .split("/")
    .map((segment) => decodeURIComponent(segment))
    .join("/");
}

async function getJson<T>(get: HttpGet, path: string, schema: z.ZodType<T>): Promise<T> {
  let response: HttpResponse;
  try {
    response = await get(path);
  } catch (error) {
    throw new ResponseProblem(`GET ${path}: no responde (${messageOf(error)})`);
  }
  if (response.status !== 200) throw new ResponseProblem(`GET ${path}: estado ${response.status}, no 200 (${show(response.body)})`);
  const parsed = schema.safeParse(response.body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new ResponseProblem(`GET ${path}: la respuesta no tiene la forma esperada (${issue?.path.join(".") ?? ""}: ${issue?.message ?? ""})`);
  }
  return parsed.data;
}

/** Ejecuta un grupo de comprobaciones; si falla la lectura de una respuesta, ✗ con el motivo y sigue con el resto. */
async function group(label: string, run: () => Promise<ParityCheck[]>): Promise<ParityCheck[]> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof ResponseProblem) return [{ ok: false, label, received: error.message }];
    return [{ ok: false, label, received: `error inesperado: ${messageOf(error)}` }];
  }
}

// ─── Comprobaciones ───────────────────────────────────────────────────────────────────────────────────────────

function photoChecks(prefix: string, photos: readonly ImageOut[]): ParityCheck {
  const bad = photos.filter((photo) => !(Number.isInteger(photo.width) && photo.width > 0 && Number.isInteger(photo.height) && photo.height > 0));
  return holds(`${prefix}: cada foto con anchura y altura`, bad.length === 0, "anchura y altura enteras y positivas", bad.map((photo) => photo.src));
}

async function eventChecks(get: HttpGet, expected: ParityExpectations, demo: boolean): Promise<ParityCheck[]> {
  const checks: ParityCheck[] = [];
  const pastSlugs = [...expected.events].reverse().map((event) => event.slug);
  checks.push(
    ...(await group(`GET ${API}/events?scope=past`, async () => {
      const past = await getJson(get, `${API}/events?scope=past`, listSchema(eventSchema));
      return [same(`GET ${API}/events?scope=past: las 5 noches reales, de la más reciente a la más antigua`, pastSlugs, past.items.map((item) => item.slug))];
    })),
  );
  checks.push(
    ...(await group(`GET ${API}/events?scope=upcoming`, async () => {
      const upcoming = await getJson(get, `${API}/events?scope=upcoming`, listSchema(eventSchema));
      const slugs = upcoming.items.map((item) => item.slug);
      if (!demo) return [same(`GET ${API}/events?scope=upcoming: vacío sin demostración`, [], slugs)];
      return [
        same(
          `GET ${API}/events?scope=upcoming: las ${DEMO_EVENT_COUNT} noches de demostración`,
          [...expected.demoEvents.map((event) => event.slug)].sort(),
          [...slugs].sort(),
        ),
      ];
    })),
  );
  for (const event of expected.events) {
    const path = `${API}/events/${event.slug}`;
    checks.push(
      ...(await group(`GET ${path}`, async () => {
        const got = await getJson(get, path, eventDetailSchema);
        const label = (what: string): string => `GET ${path}: ${what}`;
        const galleryKeys = got.gallery.map(storageKeyOf);
        const cover = expected.photoMeta.covers[event.slug];
        return [
          same(label("título"), event.title, got.title),
          same(label("sala"), { room: event.room, venue: "kingston-club" }, { room: got.room, venue: got.venue?.slug ?? null }),
          same(label("géneros"), event.genres, got.genres),
          same(
            label("line-up"),
            event.lineup,
            got.lineup.map((line) => ({ name: line.name, role: line.role, isHeadliner: line.isHeadliner })),
          ),
          same(label("descripción"), event.description, got.description),
          same(label("date y endDate (plan §8.3)"), PLAN_INSTANTS[event.slug] ?? null, { date: got.date, endDate: got.endDate }),
          same(
            label("hora local"),
            { startsAtLocal: event.startsAtLocal, endsAtLocal: event.endsAtLocal },
            { startsAtLocal: got.startsAtLocal, endsAtLocal: got.endsAtLocal },
          ),
          same(label("número de fotos"), GALLERY_COUNTS[event.slug] ?? null, got.gallery.length),
          same(label("orden exacto de la galería"), event.gallery, galleryKeys),
          same(label("photos en el mismo orden que gallery"), galleryKeys, got.photos.map((photo) => storageKeyOf(photo.src))),
          photoChecks(label("galería"), got.photos),
          same(label("portada"), cover ?? null, got.cover === null ? null : storageKeyOf(got.cover.src)),
        ];
      })),
    );
  }
  return checks;
}

async function albumChecks(get: HttpGet, expected: ParityExpectations): Promise<{ checks: ParityCheck[]; samplePhoto: string | null }> {
  const checks: ParityCheck[] = [];
  let samplePhoto: string | null = null;
  checks.push(
    ...(await group(`GET ${API}/albums`, async () => {
      const albums = await getJson(get, `${API}/albums`, listSchema(eventDetailSchema));
      return [
        same(
          `GET ${API}/albums: los 5 álbumes, del más reciente al más antiguo`,
          [...expected.events].reverse().map((event) => event.slug),
          albums.items.map((item) => item.slug),
        ),
      ];
    })),
  );
  const path = `${API}/albums/${CHECKED_ALBUM}`;
  checks.push(
    ...(await group(`GET ${path}`, async () => {
      const album = await getJson(get, path, eventDetailSchema);
      const keys = album.photos.map((photo) => storageKeyOf(photo.src));
      samplePhoto = album.photos[0]?.src ?? null;
      return [
        same(`GET ${path}: 20 fotos`, 20, album.photos.length),
        same(
          `GET ${path}: empieza por la 03, la 07 y la 01`,
          ["fotos/2025-10-10/03.jpg", "fotos/2025-10-10/07.jpg", "fotos/2025-10-10/01.jpg"],
          keys.slice(0, 3),
        ),
        same(`GET ${path}: la 17 de portada`, "fotos/2025-10-10/17.jpg", album.cover === null ? null : storageKeyOf(album.cover.src)),
        photoChecks(`GET ${path}`, album.photos),
      ];
    })),
  );
  return { checks, samplePhoto };
}

async function siteChecks(get: HttpGet, expected: ParityExpectations): Promise<ParityCheck[]> {
  return group(`GET ${API}/site`, async () => {
    const site = await getJson(get, `${API}/site`, siteOutSchema);
    const checks = Object.entries(expected.site).map(([key, value]) =>
      same(`GET ${API}/site: ${key} igual que SITE.${key}`, value, Reflect.get(site, key)),
    );
    const menus = Object.fromEntries(Object.keys(NAV_COUNTS).map((menu) => [menu, site.nav[menu]?.length ?? null]));
    checks.push(
      same(`GET ${API}/site: 6 redes`, 6, site.socialLinks.length),
      same(`GET ${API}/site: horario en dos grupos`, 2, site.openingHours.length),
      same(`GET ${API}/site: 20 enlaces de menú, 4 + 3 + 4 + 5 + 4`, NAV_COUNTS, menus),
    );
    return checks;
  });
}

async function faqChecks(get: HttpGet, expected: ParityExpectations): Promise<ParityCheck[]> {
  const groups = [
    { group: "entradas", items: expected.faq.FAQ_ENTRADAS },
    { group: "propon", items: expected.faq.FAQ_PRIVADOS },
  ] as const;
  const checks: ParityCheck[] = [];
  for (const { group: name, items } of groups) {
    const path = `${API}/faq?group=${name}`;
    checks.push(
      ...(await group(`GET ${path}`, async () => {
        const faq = await getJson(
          get,
          path,
          listSchema(z.looseObject({ group: z.string(), question: z.string(), answer: z.string() })),
        );
        return [
          same(
            `GET ${path}: las ${items.length} preguntas de faq.ts, en su orden`,
            items.map((item) => ({ group: name, question: item.q, answer: item.a })),
            faq.items.map((item) => ({ group: item.group, question: item.question, answer: item.answer })),
          ),
        ];
      })),
    );
  }
  return checks;
}

/** Los encabezados de las secciones que legal.json guarda como {{media.credits}}. */
function creditsHeadings(legalData: readonly LegalDocData[], slug: string): Set<string> {
  const doc = legalData.find((candidate) => candidate.slug === slug);
  return new Set(
    (doc?.sections ?? []).filter((section) => isCreditsSection(section.body)).map((section) => section.heading),
  );
}

async function legalChecks(get: HttpGet, expected: ParityExpectations, demo: boolean): Promise<ParityCheck[]> {
  const checks: ParityCheck[] = [];
  for (const doc of expected.legal) {
    const path = `${API}/legal/${doc.slug}`;
    checks.push(
      ...(await group(`GET ${path}`, async () => {
        const got = await getJson(get, path, legalOutSchema);
        const credits = creditsHeadings(expected.legalData, doc.slug);
        const sections = doc.sections.filter((section) => demo || !credits.has(section.heading));
        const note = credits.size === 0 ? "" : demo ? " (con la sección de créditos)" : " (sin la sección de créditos, que sin demostración no sale)";
        return [
          same(
            `GET ${path}: idéntico a LEGAL_DOCS${note}`,
            { slug: doc.slug, title: doc.title, description: doc.description, updatedOn: doc.updated, sections },
            {
              slug: got.slug,
              title: got.title,
              description: got.description,
              updatedOn: got.updatedOn,
              sections: got.sections.map((section) => ({ heading: section.heading, body: section.body })),
            },
          ),
        ];
      })),
    );
  }
  return checks;
}

/** Un bloque tal como debería salir: los campos de pages.json, la imagen por su clave y vacío lo que no está. */
function expectedBlock(block: BlockJson): Record<string, string | null> {
  return {
    key: block.key ?? null,
    eyebrow: block.eyebrow ?? null,
    title: block.title ?? null,
    text: block.text ?? null,
    icon: block.icon ?? null,
    media: block.media ?? null,
    href: block.href ?? null,
    ctaLabel: block.ctaLabel ?? null,
    lang: block.lang ?? null,
  };
}

function receivedBlock(block: PageOut["blocks"][string][number]): Record<string, string | null> {
  return {
    key: block.key,
    eyebrow: block.eyebrow,
    title: block.title,
    text: block.text,
    icon: block.icon,
    media: block.media === null ? null : storageKeyOf(block.media.src),
    href: block.href,
    ctaLabel: block.ctaLabel,
    lang: block.lang,
  };
}

async function pageChecks(get: HttpGet, expected: ParityExpectations): Promise<ParityCheck[]> {
  const checks: ParityCheck[] = [];
  for (const page of expected.pages) {
    const path = `${API}/pages/${page.key}`;
    checks.push(
      ...(await group(`GET ${path}`, async () => {
        const got = await getJson(get, path, pageSchema);
        const result: ParityCheck[] = [];
        if (page.key === "club") {
          const manifesto = page.blocks.manifiesto?.[0]?.text ?? null;
          const valores = page.blocks.valores ?? [];
          const carrete = page.blocks.carrete ?? [];
          result.push(
            same(`GET ${path}: 5 párrafos de manifiesto iguales a los del origen`, toParagraphs(manifesto), got.blocks.manifiesto?.[0]?.paragraphs ?? null),
            same(
              `GET ${path}: 4 valores`,
              valores.map((block) => ({ title: block.title, text: block.text })),
              (got.blocks.valores ?? []).map((block) => ({ title: block.title, text: block.text })),
            ),
            same(
              `GET ${path}: 8 fotos de carrete con su pie y su imagen`,
              carrete.map((block) => ({ title: block.title, media: block.media })),
              (got.blocks.carrete ?? []).map((block) => ({ title: block.title, media: block.media === null ? null : storageKeyOf(block.media.src) })),
            ),
          );
        }
        result.push(
          same(
            `GET ${path}: SEO y héroe de pages.json`,
            {
              seo: { title: page.seoTitle, description: page.seoDescription, ogTitle: page.ogTitle, ogDescription: page.ogDescription },
              hero: { eyebrow: page.heroEyebrow, title: page.heroTitle, lead: page.heroLead, leadLang: page.heroLeadLang, alt: page.heroAlt },
            },
            {
              seo: { title: got.seo.title, description: got.seo.description, ogTitle: got.seo.ogTitle, ogDescription: got.seo.ogDescription },
              hero: { eyebrow: got.hero.eyebrow, title: got.hero.title, lead: got.hero.lead, leadLang: got.hero.leadLang, alt: got.hero.alt },
            },
          ),
          same(
            `GET ${path}: los grupos de pages.json`,
            Object.fromEntries(Object.entries(page.blocks).map(([name, blocks]) => [name, blocks.map(expectedBlock)])),
            Object.fromEntries(Object.keys(page.blocks).map((name) => [name, got.blocks[name]?.map(receivedBlock) ?? null])),
          ),
        );
        return result;
      })),
    );
  }
  return checks;
}

async function uploadCheck(get: HttpGet, src: string | null): Promise<ParityCheck[]> {
  const label = "Una foto de /uploads/ responde 200 con tipo image/jpeg";
  if (src === null) return [{ ok: false, label, received: "no hay ninguna foto que pedir (falló el álbum)" }];
  const path = new URL(src, "http://servidor.local").pathname;
  try {
    const response = await get(path);
    const ok = response.status === 200 && (response.contentType ?? "").startsWith("image/jpeg");
    return [holds(`${label} (GET ${path})`, ok, "200 image/jpeg", `${response.status} ${response.contentType ?? "sin tipo"}`)];
  } catch (error) {
    return [{ ok: false, label, received: `GET ${path}: no responde (${messageOf(error)})` }];
  }
}

async function demoChecks(get: HttpGet, expected: ParityExpectations): Promise<ParityCheck[]> {
  const checks = await group(`GET ${API}/events/months`, async () => {
    const months = await getJson(get, `${API}/events/months`, listSchema(z.looseObject({ key: z.string(), count: z.number() })));
    const upcoming = await getJson(get, `${API}/events?scope=upcoming`, listSchema(eventSchema));
    const grouped = new Map<string, number>();
    for (const event of upcoming.items) grouped.set(event.monthKey, (grouped.get(event.monthKey) ?? 0) + 1);
    const expectedMonths = [...grouped.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, count]) => ({ key, count }));
    return [
      same(`GET ${API}/events/months: los recuentos suman ${DEMO_EVENT_COUNT}`, DEMO_EVENT_COUNT, months.items.reduce((sum, month) => sum + month.count, 0)),
      same(
        `GET ${API}/events/months: los meses de las noches próximas, con sus recuentos`,
        expectedMonths,
        months.items.map((month) => ({ key: month.key, count: month.count })),
      ),
    ];
  });
  checks.push(
    ...(await group(`GET ${API}/artists?resident=1`, async () => {
      const artists = await getJson(get, `${API}/artists?resident=1`, listSchema(z.looseObject({ slug: z.string() })));
      return [
        same(
          `GET ${API}/artists?resident=1: los 4 residentes, en su orden`,
          expected.demoArtists.map((artist) => artist.slug),
          artists.items.map((artist) => artist.slug),
        ),
      ];
    })),
  );
  return checks;
}

/** Todas las comprobaciones, en orden. */
export async function runParity(get: HttpGet, expected: ParityExpectations, options: { demo: boolean }): Promise<ParityCheck[]> {
  const albums = await albumChecks(get, expected);
  return [
    ...(await eventChecks(get, expected, options.demo)),
    ...albums.checks,
    ...(await siteChecks(get, expected)),
    ...(await faqChecks(get, expected)),
    ...(await legalChecks(get, expected, options.demo)),
    ...(await pageChecks(get, expected)),
    ...(await uploadCheck(get, albums.samplePhoto)),
    ...(options.demo ? await demoChecks(get, expected) : []),
  ];
}

export function formatParity(checks: readonly ParityCheck[]): string {
  const lines = checks.map((check) => {
    if (check.ok) return `✓ ${check.label}`;
    const detail = [check.expected === undefined ? null : `    esperado: ${check.expected}`, check.received === undefined ? null : `    recibido: ${check.received}`]
      .filter((line) => line !== null)
      .join("\n");
    return `✗ ${check.label}${detail === "" ? "" : `\n${detail}`}`;
  });
  const failed = checks.filter((check) => !check.ok).length;
  lines.push("", failed === 0 ? `Paridad completa: ${checks.length} comprobaciones.` : `${failed} de ${checks.length} comprobaciones fallan.`);
  return `${lines.join("\n")}\n`;
}

/** Pide por HTTP con fetch a `base` (http://127.0.0.1:4000). */
export function httpGetter(base: string): HttpGet {
  return async (path) => {
    const response = await fetch(new URL(path, base));
    const contentType = response.headers.get("content-type");
    if (contentType?.includes("json")) return { status: response.status, contentType, body: await response.json() };
    await response.arrayBuffer();
    return { status: response.status, contentType, body: null };
  };
}

const USAGE = `Uso: npm run verify:parity -- --url http://127.0.0.1:<puerto> [--demo]

Compara la API de un servidor ya sembrado (npm run db:seed) con los datos de origen. Con --demo, espera
además los datos de demostración (npm run db:seed -- --demo).
`;

async function main(argv: string[]): Promise<number> {
  let values: { url?: string; demo?: boolean; help?: boolean };
  try {
    values = parseArgs({
      args: argv,
      strict: true,
      options: { url: { type: "string" }, demo: { type: "boolean" }, help: { type: "boolean", short: "h" } },
    }).values;
  } catch (error) {
    process.stderr.write(`${messageOf(error)}\n\n${USAGE}`);
    return 1;
  }
  if (values.help) {
    process.stdout.write(USAGE);
    return 0;
  }
  if (values.url === undefined) {
    process.stderr.write(`Falta --url.\n\n${USAGE}`);
    return 1;
  }
  try {
    const checks = await runParity(httpGetter(values.url), await loadParityExpectations(), { demo: values.demo ?? false });
    process.stdout.write(formatParity(checks));
    return checks.every((check) => check.ok) ? 0 : 1;
  } catch (error) {
    process.stderr.write(`${messageOf(error)}\n`);
    return 1;
  }
}

if (isMainModule(import.meta.filename)) process.exitCode = await main(process.argv.slice(2));
