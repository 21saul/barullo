// Los ficheros de seed/data: codificación y formato (criterio 7), la extracción automática reproducible (criterio 13)
// y la transcripción de la demostración frente a la web.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";
import { buildContentExport, contentExportFiles } from "../../seed/extract/content-export.ts";
import { loadSeedData } from "../../seed/lib/data.ts";
import { DEMO_DATA_DIR, SEED_DATA_DIR, WEB_MEDIA_DIR } from "../../seed/lib/paths.ts";
import { loadWebCredits, loadWebEvents, loadWebResidents } from "../../seed/lib/web.ts";

function jsonFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return jsonFiles(full);
    return entry.name.endsWith(".json") ? [full] : [];
  });
}

const EXPECTED_FILES = [
  "events.json",
  "site.json",
  "faq.json",
  "legal.json",
  "pages.json",
  "photo-meta.json",
  "venues.json",
  "demo/events.json",
  "demo/artists.json",
  "demo/media.json",
];

describe("ficheros de seed/data", () => {
  test("están los diez ficheros de datos", () => {
    const found = jsonFiles(SEED_DATA_DIR).map((file) => path.relative(SEED_DATA_DIR, file).replaceAll("\\", "/"));
    assert.deepEqual([...found].sort(), [...EXPECTED_FILES].sort());
  });

  test("criterio 7: los JSON están en UTF-8 sin BOM (el primer byte no es EF), con sangría de dos espacios y salto de línea final", () => {
    for (const file of jsonFiles(SEED_DATA_DIR)) {
      const bytes = fs.readFileSync(file);
      assert.notEqual(bytes[0], 0xef, `${file} empieza por EF`);
      const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      assert.equal(text, `${JSON.stringify(JSON.parse(text), null, 2)}\n`, `${file} no tiene el formato de dos espacios`);
    }
  });

  test("criterio 7: «Nëro» y «Lúa» se leen bien (UTF-8 de verdad, no otra codificación)", () => {
    const bytes = fs.readFileSync(path.join(DEMO_DATA_DIR, "artists.json"));
    assert.ok(bytes.includes(Buffer.from("Nëro", "utf8")), "los bytes de «Nëro» en UTF-8 (C3 AB) no están");
    const data = loadSeedData();
    assert.equal(data.demo.artists[0]?.name, "Nëro");
    assert.equal(data.demo.artists[1]?.name, "Lúa Vidal");
    assert.ok(data.demo.events.some((event) => event.lineup.some((line) => line.name === "Nëro")));
  });

  test("todos los ficheros pasan la validación de la siembra", () => {
    const data = loadSeedData();
    assert.equal(data.events.length, 5);
    assert.equal(data.pages.length, 10);
    assert.equal(data.faq.length, 11);
    assert.equal(data.legal.length, 5);
    assert.equal(data.demo.events.length, 13);
    assert.equal(data.demo.artists.length, 4);
    assert.equal(data.demo.media.length, 28);
  });

  test("heroAlt va vacío en las páginas cuyo héroe es un render (lo pone la web) y con su literal en propon y entradas", () => {
    const heroAlts = Object.fromEntries(loadSeedData().pages.map((page) => [page.key, page.heroAlt]));
    for (const key of ["agenda", "galeria", "club", "contacto"]) assert.equal(heroAlts[key], null, key);
    assert.equal(heroAlts.propon, "Una alfombra persa larga desenrollándose sin fin por el suelo del club");
    assert.equal(heroAlts.entradas, "Tres pulseras de tela tejidas con el logo de Barullo flotando entre brasas");
  });

  test("criterio 13: content:export vuelve a generar events.json, site.json y faq.json idénticos byte a byte", async () => {
    const files = contentExportFiles(await buildContentExport());
    for (const [name, text] of Object.entries(files)) {
      const delivered = fs.readFileSync(path.join(SEED_DATA_DIR, name));
      assert.ok(Buffer.from(text, "utf8").equals(delivered), `${name} no sale idéntico`);
    }
  });

  test("la extracción saca las 5 noches reales por fecha, 6 redes, 3 días, 20 enlaces de menú y 11 preguntas", async () => {
    const content = await buildContentExport();
    assert.deepEqual(
      content.events.map((event) => event.slug),
      ["barullo-18-07-2025", "barullo-25-07-2025", "barullo-05-09-2025", "barullo-10-10-2025", "barullo-07-11-2025"],
    );
    assert.equal(content.site.socials.length, 6);
    assert.equal(content.site.hours.length, 3);
    assert.deepEqual(
      Object.fromEntries(Object.entries(content.site.nav).map(([menu, links]) => [menu, links.length])),
      { header: 4, "footer-noches": 3, "footer-club": 4, "footer-legal": 5, links: 4 },
    );
    assert.equal(content.faq.length, 11);
  });
});

describe("transcripción de la demostración", () => {
  test("demo/events.json tiene los datos de las 13 noches de demostración de events.ts (salvo las fechas, que son reglas)", async () => {
    const web = (await loadWebEvents()).filter((event) => !event.flyer.src.startsWith("/media/fotos/"));
    const demo = loadSeedData().demo.events;
    assert.equal(demo.length, 13);
    assert.deepEqual(
      demo.map((event) => ({
        slug: event.slug,
        title: event.title,
        tagline: event.tagline,
        kind: event.kind,
        room: event.room,
        status: event.status,
        minAge: event.minAge,
        priceFrom: event.priceFrom,
        ticketUrl: event.ticketUrl,
        ticketProvider: event.ticketProvider,
        featured: event.featured,
        description: event.description,
        lineup: event.lineup,
        genres: event.genres,
        flyer: event.flyer,
      })),
      web.map((event) => ({
        slug: event.slug,
        title: event.title,
        tagline: event.tagline ?? null,
        kind: event.kind,
        room: event.room,
        status: event.status,
        minAge: event.minAge,
        priceFrom: event.priceFrom ?? null,
        ticketUrl: event.ticketUrl ?? null,
        ticketProvider: event.ticketProvider ?? null,
        featured: event.featured ?? false,
        description: event.description,
        lineup: event.lineup.map((line) => ({ name: line.name, role: line.role ?? null, isHeadliner: line.isHeadliner ?? false })),
        genres: event.genres,
        flyer: { file: event.flyer.src.replace(/^\/media\//, ""), alt: event.flyer.alt },
      })),
    );
  });

  test("demo/artists.json son los 4 residentes de residents.ts", async () => {
    const residents = await loadWebResidents();
    assert.deepEqual(
      loadSeedData().demo.artists,
      residents.map((resident) => ({
        slug: resident.slug,
        name: resident.name,
        sound: resident.sound,
        residentSince: resident.since,
        photo: { file: resident.photo.src.replace(/^\/media\//, ""), alt: resident.photo.alt },
        bio: resident.bio,
        instagram: resident.instagram ?? null,
        soundcloud: resident.soundcloud ?? null,
      })),
    );
  });

  test("demo/media.json son las 28 imágenes: las 15 de demo/ sin licencia y las 13 de Commons con los créditos de credits.json, en su orden", () => {
    const media = loadSeedData().demo.media;
    const plain = fs
      .readdirSync(path.join(WEB_MEDIA_DIR, "demo"))
      .filter((name) => name.endsWith(".jpg"))
      .sort()
      .map((name) => `demo/${name}`);
    assert.deepEqual(media.slice(0, 15).map((item) => item.file), plain);
    assert.ok(media.slice(0, 15).every((item) => item.license === null && item.creditTitle === null && item.sourceUrl === null));
    assert.deepEqual(
      media.slice(15).map((item) => ({ file: item.file, creditTitle: item.creditTitle, author: item.author, license: item.license, sourceUrl: item.sourceUrl })),
      loadWebCredits().map((credit) => ({
        file: `demo/commons/${credit.file}`,
        creditTitle: credit.title,
        author: credit.author,
        license: credit.license,
        sourceUrl: credit.source,
      })),
    );
  });
});
