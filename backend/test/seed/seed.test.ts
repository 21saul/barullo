// La siembra sin ficheros (copyFiles: false): lo que deja (criterio 1), que no pisa datos y es repetible
// (criterio 4), que no toca usuarios ni buzón (criterio 8), el primer usuario (criterio 9), los textos alternativos y
// focos que chocan (criterio 12), y la validación antes de escribir.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { SEED_EPOCH } from "../../seed/lib/build.ts";
import { eventsFileSchema, loadSeedData, parseSeedFile } from "../../seed/lib/data.ts";
import { exportData } from "../../seed/lib/dump.ts";
import { SeedError } from "../../seed/lib/errors.ts";
import { contentCounts, FIRST_ADMIN_NAME, runSeed, runSeedWithData } from "../../seed/lib/run.ts";
import { verifyPassword } from "../../src/auth/passwords.ts";
import type { Db } from "../../src/db/index.ts";
import { toLocalDateTime } from "../../src/lib/dates.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";
import { authHeader, createTestUser } from "../helpers/auth.ts";

const NOW = new Date("2026-11-24T12:00:00.000Z");

/** Los recuentos que deja la siembra sin demostración (plan §8.3; PageBlock y LegalSection, los de pages.json y legal.json). */
const EXPECTED_COUNTS = {
  Venue: 1,
  Genre: 2,
  SocialLink: 6,
  OpeningHours: 3,
  NavLink: 20,
  Faq: 11,
  LegalDoc: 5,
  LegalSection: 21,
  Media: 84,
  Event: 5,
  Artist: 0,
  Performance: 5,
  EventGenre: 10,
  Photo: 84,
  SiteSettings: 1,
  Page: 10,
  PageBlock: 63,
};

/** plan §8.3. */
const INSTANTS = {
  "barullo-18-07-2025": ["2025-07-18T21:59:00.000Z", "2025-07-19T03:30:00.000Z"],
  "barullo-25-07-2025": ["2025-07-25T21:59:00.000Z", "2025-07-26T03:30:00.000Z"],
  "barullo-05-09-2025": ["2025-09-05T21:59:00.000Z", "2025-09-06T03:30:00.000Z"],
  "barullo-10-10-2025": ["2025-10-10T21:59:00.000Z", "2025-10-11T03:30:00.000Z"],
  "barullo-07-11-2025": ["2025-11-07T22:59:00.000Z", "2025-11-08T04:30:00.000Z"],
};

async function galleryKeys(db: Db, slug: string): Promise<string[]> {
  const photos = await db.photo.findMany({
    where: { event: { slug } },
    include: { media: { select: { storageKey: true } } },
    orderBy: [{ position: "asc" }, { id: "asc" }],
  });
  return photos.map((photo) => photo.media.storageKey);
}

async function seed(t: TestApp, options: { force?: boolean; demo?: boolean; now?: Date } = {}): ReturnType<typeof runSeed> {
  return runSeed({ db: t.db, config: t.config, now: options.now ?? NOW, force: options.force ?? false, demo: options.demo ?? false, copyFiles: false });
}

describe("siembra sobre una base vacía", () => {
  let t: TestApp;

  before(async () => {
    t = await createTestApp({ now: NOW });
  });
  after(async () => {
    await t.close();
  });

  test("criterio 1: deja exactamente los recuentos de plan §8.3 en cada tabla", async () => {
    const result = await seed(t);
    assert.deepEqual(result.counts, EXPECTED_COUNTS);
    assert.equal(result.createdAdmin, false);
    assert.deepEqual(await contentCounts(t.db), EXPECTED_COUNTS);
  });

  test("criterio 1: las fotos se reparten 22, 14, 20, 20 y 8, y los enlaces de menú 4 + 3 + 4 + 5 + 4", async () => {
    const events = await t.db.event.findMany({ include: { _count: { select: { photos: true } } }, orderBy: { id: "asc" } });
    assert.deepEqual(
      events.map((event) => [event.slug, event._count.photos]),
      [
        ["barullo-18-07-2025", 22],
        ["barullo-25-07-2025", 14],
        ["barullo-05-09-2025", 20],
        ["barullo-10-10-2025", 20],
        ["barullo-07-11-2025", 8],
      ],
    );
    const links = await t.db.navLink.findMany({ orderBy: { id: "asc" } });
    const perMenu: Record<string, number> = {};
    for (const link of links) perMenu[link.menu] = (perMenu[link.menu] ?? 0) + 1;
    assert.deepEqual(perMenu, { header: 4, "footer-noches": 3, "footer-club": 4, "footer-legal": 5, links: 4 });
  });

  test("criterio 1: los cinco pares de instantes de plan §8.3 (la del 7 de noviembre ya en horario de invierno)", async () => {
    const events = await t.db.event.findMany({ orderBy: { id: "asc" } });
    assert.deepEqual(
      Object.fromEntries(events.map((event) => [event.slug, [event.startsAt.toISOString(), event.endsAt.toISOString()]])),
      INSTANTS,
    );
    assert.equal(toLocalDateTime(events[4]?.startsAt ?? new Date(0), t.config.siteTz), "2025-11-07T23:59");
  });

  test("criterio 1: el orden de las galerías se conserva (10-10: 03, 07, 01; 05-09: 03, 07, 09; 07-11: 02, 01)", async () => {
    assert.deepEqual((await galleryKeys(t.db, "barullo-10-10-2025")).slice(0, 3), [
      "fotos/2025-10-10/03.jpg",
      "fotos/2025-10-10/07.jpg",
      "fotos/2025-10-10/01.jpg",
    ]);
    assert.deepEqual((await galleryKeys(t.db, "barullo-05-09-2025")).slice(0, 3), [
      "fotos/2025-09-05/03.jpg",
      "fotos/2025-09-05/07.jpg",
      "fotos/2025-09-05/09.jpg",
    ]);
    assert.deepEqual((await galleryKeys(t.db, "barullo-07-11-2025")).slice(0, 2), ["fotos/2025-11-07/02.jpg", "fotos/2025-11-07/01.jpg"]);
    const data = loadSeedData();
    for (const event of data.events) assert.deepEqual(await galleryKeys(t.db, event.slug), event.gallery);
  });

  test("criterio 1: noches publicadas una semana antes, con galería publicada, en Kingston Club, con su cartel y su portada", async () => {
    const events = await t.db.event.findMany({
      include: { venue: true, flyer: true, cover: true, performances: true, genres: { include: { genre: true }, orderBy: { position: "asc" } } },
      orderBy: { id: "asc" },
    });
    const covers = loadSeedData().photoMeta.covers;
    for (const event of events) {
      assert.equal(event.publishedAt?.getTime(), event.startsAt.getTime() - 7 * 86_400_000);
      assert.equal(event.galleryPublished, true);
      assert.equal(event.venue?.slug, "kingston-club");
      assert.equal(event.flyer?.storageKey.startsWith(`fotos/`), true);
      assert.equal(event.cover?.storageKey, covers[event.slug]);
      assert.deepEqual(
        event.performances.map((line) => ({ name: line.name, isHeadliner: line.isHeadliner, artistId: line.artistId })),
        [{ name: "Barullo Club", isHeadliner: true, artistId: null }],
      );
      assert.deepEqual(event.genres.map((link) => link.genre.name), ["Urbano", "Club"]);
    }
  });

  test("criterio 1: 84 imágenes de tipo foto, con marca de agua, original y la imagen del club en los ajustes", async () => {
    const media = await t.db.media.findMany({ orderBy: { id: "asc" } });
    assert.equal(media.length, 84);
    assert.ok(media.every((item) => item.kind === "foto" && item.hasWatermark && item.mime === "image/jpeg"));
    assert.ok(media.every((item) => item.originalKey === item.storageKey));
    assert.deepEqual(media.map((item) => item.storageKey), [...media.map((item) => item.storageKey)].sort());
    const site = await t.db.siteSettings.findUnique({ where: { id: 1 }, include: { orgImage: true } });
    assert.equal(site?.orgImage?.storageKey, "fotos/2025-09-05/01.jpg");
    const flyer = media.find((item) => item.storageKey === "fotos/2025-11-07/01.jpg");
    assert.equal(flyer?.alt, "DJ con capucha pinchando bajo el neón de Barullo");
    assert.deepEqual([flyer?.focusX, flyer?.focusY], [50, 40]);
    const reel = media.find((item) => item.storageKey === "fotos/2025-07-18/03.jpg");
    assert.equal(reel?.alt, "Un haz de luz cruza la cabina mientras pinchan bajo el neón");
    assert.deepEqual([reel?.focusX, reel?.focusY], [42, 50]);
  });

  test("todas las filas llevan id explícito y createdAt y updatedAt iguales a SEED_EPOCH", async () => {
    const dump = await exportData(t.db, NOW);
    for (const table of ["Event", "Media", "Page", "PageBlock", "LegalSection", "NavLink"]) {
      const rows = dump.data[table] ?? [];
      assert.deepEqual(
        rows.map((row) => row.id),
        rows.map((_, index) => index + 1),
        `${table}: los id no son 1, 2, 3…`,
      );
      assert.ok(rows.every((row) => row.createdAt === SEED_EPOCH.toISOString() && row.updatedAt === SEED_EPOCH.toISOString()));
    }
  });

  test("criterio 4: sobre una base con contenido la siembra se niega y no cambia nada", async () => {
    const before = await exportData(t.db, NOW);
    await assert.rejects(seed(t), (error: unknown) => {
      assert.ok(error instanceof SeedError);
      assert.match(error.message, /La base ya tiene contenido: Venue \(1\)/);
      assert.match(error.message, /no ha cambiado nada/);
      return true;
    });
    assert.deepEqual((await exportData(t.db, NOW)).data, before.data);
  });

  test("criterio 4: forzada dos veces, el volcado es idéntico las dos veces (y no depende del reloj)", async () => {
    await seed(t, { force: true });
    const first = await exportData(t.db, NOW);
    await seed(t, { force: true, now: new Date("2027-05-01T08:00:00.000Z") });
    const second = await exportData(t.db, NOW);
    assert.deepEqual(second.data, first.data);
  });

  test("con NODE_ENV=production la siembra forzada se niega", async () => {
    const production = { ...t.config, env: "production" as const, isProduction: true };
    await assert.rejects(
      runSeed({ db: t.db, config: production, now: NOW, force: true, copyFiles: false }),
      /NODE_ENV=production la siembra no se puede forzar/,
    );
  });
});

describe("siembra con una sola fila de contenido", () => {
  let t: TestApp;

  before(async () => {
    t = await createTestApp({ now: NOW });
  });
  after(async () => {
    await t.close();
  });

  test("criterio 4: basta una fila en una tabla de contenido para que se niegue sin escribir nada", async () => {
    await t.db.genre.create({ data: { slug: "techno", name: "Techno" } });
    await assert.rejects(seed(t), /La base ya tiene contenido: Genre \(1\)/);
    const counts = await contentCounts(t.db);
    assert.equal(counts.Genre, 1);
    assert.equal(Object.values(counts).reduce((total, rows) => total + rows, 0), 1);
  });
});

describe("siembra forzada y lo que no es contenido", () => {
  let t: TestApp;

  before(async () => {
    t = await createTestApp({ now: NOW });
  });
  after(async () => {
    await t.close();
  });

  test("criterio 8: la siembra forzada no borra usuarios, sesiones ni buzón", async () => {
    await seed(t);
    await createTestUser(t.db, { role: "admin" });
    await authHeader(t, "editor");
    await t.db.subscriber.create({
      data: { email: "lectora@barullo.test", consentAt: NOW, unsubscribeToken: "baja-1", source: "pie" },
    });
    await t.db.contactMessage.create({
      data: { name: "Ana", email: "ana@barullo.test", subject: "Entradas", message: "¿Hay lista?" },
    });
    await t.db.bookingRequest.create({
      data: { name: "Colectivo", email: "c@barullo.test", phone: "600000000", preferredDate: "2027-01-15", people: 80, kind: "Otro" },
    });
    const keep = async () => ({
      users: await t.db.user.findMany({ orderBy: { id: "asc" } }),
      sessions: await t.db.session.findMany({ orderBy: { id: "asc" } }),
      subscribers: await t.db.subscriber.findMany({ orderBy: { id: "asc" } }),
      messages: await t.db.contactMessage.findMany({ orderBy: { id: "asc" } }),
      bookings: await t.db.bookingRequest.findMany({ orderBy: { id: "asc" } }),
    });
    const before = await keep();
    assert.equal(before.users.length, 2);
    assert.equal(before.sessions.length, 1);
    await seed(t, { force: true, demo: true });
    assert.deepEqual(await keep(), before);
    assert.equal((await contentCounts(t.db)).Event, 18);
  });
});

describe("primer usuario", () => {
  const ADMIN = { ADMIN_EMAIL: "admin@barullo.test", ADMIN_PASSWORD: "una-contraseña-larga-de-prueba" };

  test("criterio 9: con seed.adminEmail y seed.adminPassword crea el primer usuario admin; la siguiente vez, no", async () => {
    const t = await createTestApp({ now: NOW, env: ADMIN });
    try {
      const first = await seed(t);
      assert.equal(first.createdAdmin, true);
      const users = await t.db.user.findMany();
      assert.equal(users.length, 1);
      assert.equal(users[0]?.email, "admin@barullo.test");
      assert.equal(users[0]?.role, "admin");
      assert.equal(users[0]?.name, FIRST_ADMIN_NAME);
      assert.equal(await verifyPassword(ADMIN.ADMIN_PASSWORD, users[0]?.passwordHash ?? ""), true);
      const again = await seed(t, { force: true });
      assert.equal(again.createdAdmin, false);
      assert.equal(await t.db.user.count(), 1);
    } finally {
      await t.close();
    }
  });

  test("con ADMIN_USERNAME el primer usuario tiene además ese nombre de usuario, en minúsculas; sin ella, ninguno", async () => {
    const t = await createTestApp({ now: NOW, env: { ...ADMIN, ADMIN_USERNAME: "Barullo" } });
    try {
      assert.equal((await seed(t)).createdAdmin, true);
      const user = await t.db.user.findUniqueOrThrow({ where: { email: "admin@barullo.test" } });
      assert.equal(user.username, "barullo");
      assert.equal(user.role, "admin");
    } finally {
      await t.close();
    }
    const plain = await createTestApp({ now: NOW, env: ADMIN });
    try {
      await seed(plain);
      assert.equal((await plain.db.user.findUniqueOrThrow({ where: { email: "admin@barullo.test" } })).username, null);
    } finally {
      await plain.close();
    }
  });

  test("criterio 9: si ya hay algún usuario, no se crea el primero", async () => {
    const t = await createTestApp({ now: NOW, env: ADMIN });
    try {
      await createTestUser(t.db, { role: "editor", email: "editora@barullo.test" });
      const result = await seed(t);
      assert.equal(result.createdAdmin, false);
      assert.deepEqual((await t.db.user.findMany()).map((user) => user.email), ["editora@barullo.test"]);
    } finally {
      await t.close();
    }
  });

  test("criterio 9: con una contraseña que no llega al mínimo la siembra falla diciéndolo, sin mostrarla y sin escribir nada", async () => {
    const t = await createTestApp({ now: NOW, env: { ADMIN_EMAIL: "admin@barullo.test", ADMIN_PASSWORD: "corta-123" } });
    try {
      await assert.rejects(seed(t), (error: unknown) => {
        assert.ok(error instanceof SeedError);
        assert.match(error.message, /ADMIN_PASSWORD no vale/);
        assert.match(error.message, /Como mínimo 12 caracteres/);
        assert.ok(!error.message.includes("corta-123"));
        return true;
      });
      assert.equal(await t.db.user.count(), 0);
      assert.equal((await contentCounts(t.db)).Event, 0);
    } finally {
      await t.close();
    }
  });
});

describe("validación antes de escribir", () => {
  let t: TestApp;

  before(async () => {
    t = await createTestApp({ now: NOW });
  });
  after(async () => {
    await t.close();
  });

  test("criterio 12: una foto con dos textos alternativos distintos hace fallar la siembra, que no escribe nada", async () => {
    const data = structuredClone(loadSeedData());
    data.photoMeta.photos.push({ file: "fotos/2025-11-07/01.jpg", alt: "Otro texto para la misma foto", from: "prueba" });
    await assert.rejects(
      runSeedWithData(data, { db: t.db, config: t.config, now: NOW, copyFiles: false }),
      /La imagen fotos\/2025-11-07\/01\.jpg recibe dos textos alternativos distintos: «DJ con capucha pinchando bajo el neón de Barullo» \(seed\/data\/events\.json, cartel de barullo-07-11-2025\) y «Otro texto para la misma foto»/,
    );
    assert.equal((await contentCounts(t.db)).Media, 0);
  });

  test("criterio 12: una foto con dos focos distintos hace fallar la siembra, que no escribe nada", async () => {
    const data = structuredClone(loadSeedData());
    data.photoMeta.photos.push({ file: "fotos/2025-10-10/17.jpg", focus: { x: 10, y: 90 }, from: "prueba" });
    await assert.rejects(
      runSeedWithData(data, { db: t.db, config: t.config, now: NOW, copyFiles: false }),
      /La imagen fotos\/2025-10-10\/17\.jpg recibe dos focos distintos: 52 50 \(seed\/data\/photo-meta\.json \(src\/lib\/local\/events\.ts COVERS\)\) y 10 90/,
    );
    assert.equal((await contentCounts(t.db)).Media, 0);
  });

  test("un grupo de bloques que el registro no admite hace fallar la siembra con la página, el grupo y el campo", async () => {
    const data = structuredClone(loadSeedData());
    const club = data.pages.find((page) => page.key === "club");
    const valores = club?.blocks.valores;
    assert.ok(valores);
    valores.push(...valores.slice(0, 3));
    await assert.rejects(
      runSeedWithData(data, { db: t.db, config: t.config, now: NOW, copyFiles: false }),
      /seed\/data\/pages\.json, página «club», grupo «valores»: items: Como mucho 6 elementos\./,
    );
    assert.equal((await contentCounts(t.db)).Page, 0);
  });

  test("una imagen de un bloque que no se siembra hace fallar la siembra", async () => {
    const data = structuredClone(loadSeedData());
    const carrete = data.pages.find((page) => page.key === "club")?.blocks.carrete?.[0];
    assert.ok(carrete);
    carrete.media = "fotos/2025-12-31/01.jpg";
    await assert.rejects(
      runSeedWithData(data, { db: t.db, config: t.config, now: NOW, copyFiles: false }),
      /grupo «carrete», elemento 1: la imagen fotos\/2025-12-31\/01\.jpg no es ninguna de las que se siembran/,
    );
  });

  test("un texto que la API rechazaría hace fallar la lectura con el fichero, el elemento y el campo", () => {
    const events = structuredClone(loadSeedData().events) as unknown[];
    const first = events[0];
    assert.ok(typeof first === "object" && first !== null);
    Reflect.set(first, "title", "x".repeat(192));
    Reflect.set(first, "kind", "rave");
    const file = path.join(t.dataDir, "events.json");
    fs.writeFileSync(file, JSON.stringify(events), "utf8");
    assert.throws(
      () => parseSeedFile(eventsFileSchema, file),
      (error: unknown) => {
        assert.ok(error instanceof SeedError);
        assert.match(error.message, /elemento 1 \(«barullo-18-07-2025»\), campo title: Como mucho 191 caracteres\./);
        assert.match(error.message, /elemento 1 \(«barullo-18-07-2025»\), campo kind: Tiene que ser uno de estos valores: club, directo, showcase\./);
        return true;
      },
    );
  });

  test("una noche que cierra antes de abrir hace fallar la siembra", async () => {
    const data = structuredClone(loadSeedData());
    const first = data.events[0];
    assert.ok(first);
    first.endsAtLocal = "2025-07-18T20:00";
    await assert.rejects(
      runSeedWithData(data, { db: t.db, config: t.config, now: NOW, copyFiles: false }),
      /seed\/data\/events\.json, noche 1 \(barullo-18-07-2025\): el cierre no es posterior a la apertura\./,
    );
  });
});
