// Respuestas de ejemplo para probar la lógica del comprobador de paridad sin depender de los módulos: cada ruta que
// pide parity.ts, con la forma de las fichas 2A y 2B, construida a partir de los datos de origen. Las pruebas
// estropean una respuesta concreta y miran que la comprobación que le toca falla.
import type { DemoEvent, RealEvent } from "../../seed/lib/data.ts";
import { loadSeedData } from "../../seed/lib/data.ts";
import { ruleToInstant } from "../../seed/lib/demo-dates.ts";
import type { HttpGet, HttpResponse, ParityExpectations } from "../../seed/verify/parity.ts";
import { monthKeyOf, parseDateTime, toLocalDateTime } from "../../src/lib/dates.ts";
import { toParagraphs } from "../../src/lib/text.ts";

const BASE = "http://api.test";
const TZ = "Europe/Madrid";

type Json = Record<string, unknown>;

function image(key: string): Json {
  return { id: 1, src: `${BASE}/uploads/${key}`, width: 1600, height: 1067, alt: "", focus: { x: 50, y: 50 } };
}

function eventJson(event: RealEvent | DemoEvent, dates: { start: Date; end: Date }, cover: string | null, venue: boolean): Json {
  const photos = event.gallery.map(image);
  return {
    slug: event.slug,
    title: event.title,
    room: event.room,
    venue: venue ? { slug: "kingston-club", name: "Kingston Club" } : null,
    lineup: event.lineup.map((line) => ({ ...line, soundcloud: null, instagram: null, artistSlug: null })),
    genres: event.genres,
    description: event.description,
    date: dates.start.toISOString(),
    endDate: dates.end.toISOString(),
    startsAtLocal: toLocalDateTime(dates.start, TZ),
    endsAtLocal: toLocalDateTime(dates.end, TZ),
    monthKey: monthKeyOf(dates.start, TZ),
    cover: cover === null ? null : image(cover),
    gallery: photos.map((photo) => photo.src),
    photos,
  };
}

/** Un servidor que responde bien a todo lo que pide parity.ts. `responses` se puede estropear ruta a ruta. */
export function fakeApi(expected: ParityExpectations, options: { demo: boolean; now: Date }): { get: HttpGet; responses: Map<string, HttpResponse> } {
  const data = loadSeedData();
  const responses = new Map<string, HttpResponse>();
  const ok = (path: string, body: unknown): void => {
    responses.set(path, { status: 200, contentType: "application/json; charset=utf-8", body });
  };

  const real = expected.events.map((event) =>
    eventJson(
      event,
      { start: parseDateTime(event.startsAtLocal, TZ), end: parseDateTime(event.endsAtLocal, TZ) },
      expected.photoMeta.covers[event.slug] ?? null,
      true,
    ),
  );
  const newestFirst = [...real].reverse();
  ok("/api/v1/events?scope=past", { items: newestFirst });
  for (const event of real) ok(`/api/v1/events/${String(event.slug)}`, event);
  ok("/api/v1/albums", { items: newestFirst });
  ok("/api/v1/albums/barullo-10-10-2025", real.find((event) => event.slug === "barullo-10-10-2025"));
  responses.set("/uploads/fotos/2025-10-10/03.jpg", { status: 200, contentType: "image/jpeg", body: null });

  const upcoming = options.demo
    ? expected.demoEvents.map((event) =>
        eventJson(event, { start: ruleToInstant(event.starts, options.now, TZ), end: ruleToInstant(event.ends, options.now, TZ) }, null, false),
      )
    : [];
  ok("/api/v1/events?scope=upcoming", { items: upcoming });
  const months = new Map<string, number>();
  for (const event of upcoming) months.set(String(event.monthKey), (months.get(String(event.monthKey)) ?? 0) + 1);
  ok("/api/v1/events/months", { items: [...months.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, count]) => ({ key, count })) });
  ok("/api/v1/artists?resident=1", { items: options.demo ? expected.demoArtists.map((artist) => ({ slug: artist.slug, name: artist.name })) : [] });

  ok("/api/v1/site", {
    ...expected.site,
    taxId: null,
    registryInfo: null,
    priceRange: "€€",
    orgImage: null,
    socialLinks: data.site.socials.map((social) => ({ network: social.network, label: social.label, url: social.url })),
    nav: data.site.nav,
  });
  ok("/api/v1/faq?group=entradas", { items: expected.faq.FAQ_ENTRADAS.map((item) => ({ group: "entradas", question: item.q, answer: item.a })) });
  ok("/api/v1/faq?group=propon", { items: expected.faq.FAQ_PRIVADOS.map((item) => ({ group: "propon", question: item.q, answer: item.a })) });
  for (const doc of expected.legal) {
    const sections = doc.slug === "creditos" && !options.demo ? doc.sections.filter((section) => section.heading !== "Wikimedia Commons") : doc.sections;
    ok(`/api/v1/legal/${doc.slug}`, { slug: doc.slug, title: doc.title, description: doc.description, updatedOn: doc.updated, sections });
  }
  for (const page of expected.pages) {
    ok(`/api/v1/pages/${page.key}`, {
      key: page.key,
      seo: { title: page.seoTitle, description: page.seoDescription, ogTitle: page.ogTitle, ogDescription: page.ogDescription, ogImage: null },
      hero: { eyebrow: page.heroEyebrow, title: page.heroTitle, lead: page.heroLead, leadLang: page.heroLeadLang, alt: page.heroAlt },
      blocks: Object.fromEntries(
        Object.entries(page.blocks).map(([group, blocks]) => [
          group,
          blocks.map((block) => ({
            key: block.key ?? null,
            eyebrow: block.eyebrow ?? null,
            title: block.title ?? null,
            text: block.text ?? null,
            paragraphs: toParagraphs(block.text ?? null),
            icon: block.icon ?? null,
            media: block.media ? image(block.media) : null,
            href: block.href ?? null,
            ctaLabel: block.ctaLabel ?? null,
            lang: block.lang ?? null,
          })),
        ]),
      ),
    });
  }

  const get: HttpGet = async (path) =>
    responses.get(path) ?? { status: 404, contentType: "application/json", body: { error: { code: "not_found", message: "No existe." } } };
  return { get, responses };
}

/** Cambia el cuerpo de una respuesta del servidor de mentira. */
export function tamper(responses: Map<string, HttpResponse>, path: string, change: (body: Json) => void): void {
  const response = responses.get(path);
  if (response === undefined || typeof response.body !== "object" || response.body === null) throw new Error(`No hay respuesta para ${path}.`);
  const body = structuredClone(response.body) as Json;
  change(body);
  responses.set(path, { ...response, body });
}
