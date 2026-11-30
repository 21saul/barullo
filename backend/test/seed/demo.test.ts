// La demostración (criterio 5): sus 13 noches salen en el futuro con las mismas horas locales que da
// src/content/events.ts evaluado en el mismo instante (salvo el cierre corregido de ruido-blanco-live), y removeDemo
// las quita dejando los datos reales como estaban.
//
// events.ts calcula las fechas con el reloj y la zona del proceso al cargarse. Para compararlo en un instante fijo,
// se fija aquí la zona del proceso en la del sitio y se carga events.ts con Date simulado (mock.timers) en ese
// instante; cada carga usa una URL distinta para que se evalúe de nuevo.
process.env.TZ = "Europe/Madrid";

import assert from "node:assert/strict";
import { after, before, describe, mock, test } from "node:test";
import { loadSeedData } from "../../seed/lib/data.ts";
import { exportData } from "../../seed/lib/dump.ts";
import { SeedError } from "../../seed/lib/errors.ts";
import { removeDemo, runSeed } from "../../seed/lib/run.ts";
import { loadWebEvents, type WebEvent } from "../../seed/lib/web.ts";
import { toLocalDateTime } from "../../src/lib/dates.ts";
import { API_PREFIX } from "../../src/lib/http.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";

/** El cierre de ruido-blanco-live en events.ts es anterior a su apertura (events.ts:180-181): en el JSON pasa al día siguiente. */
const FIXED_END = "ruido-blanco-live";

/**
 * Instantes de prueba: un martes; un viernes por la mañana (el «próximo viernes» es el de la semana siguiente); la
 * tarde de Nochevieja; la madrugada de Año Nuevo (en UTC aún es 31 de diciembre); y un martes cuya segunda semana de
 * noches acaba el domingo del cambio de hora de marzo (madrugada-dub cierra ese domingo a las 06:30, ya en verano).
 */
const INSTANTS = [
  "2026-11-24T12:00:00.000Z",
  "2026-11-27T09:00:00.000Z",
  "2026-12-31T20:00:00.000Z",
  "2026-12-31T23:30:00.000Z",
  "2027-03-16T12:00:00.000Z",
];

/** Hora local de un Date de events.ts, leída como se construyó: con los métodos locales (zona del proceso: la del sitio). */
function wallClock(date: Date): string {
  const pad = (value: number): string => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** EVENTS de la web evaluado con el reloj en `instant`. */
async function webEventsAt(instant: string): Promise<WebEvent[]> {
  mock.timers.enable({ apis: ["Date"], now: new Date(instant) });
  try {
    return await loadWebEvents(`reloj=${encodeURIComponent(instant)}`);
  } finally {
    mock.timers.reset();
  }
}

describe("demostración", () => {
  let t: TestApp;

  before(async () => {
    t = await createTestApp({ now: INSTANTS[0] });
  });
  after(async () => {
    await t.close();
  });

  test("la zona del proceso es la del sitio, para leer events.ts como lo lee la web", () => {
    assert.equal(Intl.DateTimeFormat().resolvedOptions().timeZone, t.config.siteTz);
  });

  for (const instant of INSTANTS) {
    test(`criterio 5: con demo, 13 noches futuras con las horas locales de events.ts evaluado en ${instant}`, async () => {
      const now = new Date(instant);
      t.setNow(now);
      await runSeed({ db: t.db, config: t.config, now, force: true, demo: true, copyFiles: false });
      const web = (await webEventsAt(instant)).filter((event) => !event.flyer.src.startsWith("/media/fotos/"));
      const demoSlugs = loadSeedData().demo.events.map((event) => event.slug);
      const rows = await t.db.event.findMany({ where: { slug: { in: demoSlugs } }, orderBy: { id: "asc" } });
      assert.equal(rows.length, 13);
      for (const row of rows) {
        assert.ok(row.startsAt.getTime() > now.getTime(), `${row.slug} no es futura`);
        assert.equal(row.publishedAt?.getTime(), now.getTime(), `${row.slug} no se publica en «ahora»`);
        const source = web.find((event) => event.slug === row.slug);
        assert.ok(source, `${row.slug} no está en events.ts`);
        assert.equal(toLocalDateTime(row.startsAt, t.config.siteTz), wallClock(source.date), `${row.slug}: apertura`);
        if (row.slug === FIXED_END) {
          assert.ok(row.endsAt.getTime() > row.startsAt.getTime());
          const opening = toLocalDateTime(row.startsAt, t.config.siteTz);
          assert.equal(toLocalDateTime(row.endsAt, t.config.siteTz).slice(11), "03:00");
          assert.equal(wallClock(source.endDate).slice(0, 10), opening.slice(0, 10), "en events.ts cierra el mismo día que abre");
        } else {
          assert.equal(toLocalDateTime(row.endsAt, t.config.siteTz), wallClock(source.endDate), `${row.slug}: cierre`);
        }
      }
      const upcoming = await t.app.inject({ method: "GET", url: `${API_PREFIX}/events?scope=upcoming` });
      assert.equal(upcoming.statusCode, 200);
      assert.equal(upcoming.json().items.length, 13);
    });
  }

  test("criterio 5: ruido-blanco-live cierra a las 03:00 del día siguiente a su apertura", async () => {
    const now = new Date(INSTANTS[0] ?? "");
    await runSeed({ db: t.db, config: t.config, now, force: true, demo: true, copyFiles: false });
    const row = await t.db.event.findUnique({ where: { slug: FIXED_END } });
    assert.ok(row);
    assert.equal(toLocalDateTime(row.startsAt, t.config.siteTz), "2026-11-28T21:30");
    assert.equal(toLocalDateTime(row.endsAt, t.config.siteTz), "2026-11-29T03:00");
  });

  test("criterio 5: una línea del line-up con el nombre de un residente se enlaza con él", async () => {
    const lines = await t.db.performance.findMany({
      where: { event: { slug: "residentes-b2b" } },
      include: { artist: true },
      orderBy: { position: "asc" },
    });
    assert.deepEqual(
      lines.map((line) => [line.name, line.artist?.slug ?? null]),
      [
        ["Nëro", "nero"],
        ["Lúa Vidal", "lua-vidal"],
        ["Dama Kosi", "dama-kosi"],
        ["Selecta Moa", "selecta-moa"],
      ],
    );
    const ids = await t.db.event.findMany({ where: { slug: { in: loadSeedData().demo.events.map((event) => event.slug) } }, orderBy: { id: "asc" } });
    assert.equal(ids[0]?.id, 9001);
    assert.equal((await t.db.artist.findMany({ orderBy: { id: "asc" } }))[0]?.id, 9001);
  });

  test("criterio 5: removeDemo quita la demostración y deja los datos reales idénticos a como estaban antes de cargarla", async () => {
    const now = new Date(INSTANTS[0] ?? "");
    await runSeed({ db: t.db, config: t.config, now, force: true, copyFiles: false });
    const real = await exportData(t.db, now);
    await runSeed({ db: t.db, config: t.config, now, force: true, demo: true, copyFiles: false });
    assert.equal(await t.db.event.count(), 18);
    await removeDemo({ db: t.db, config: t.config });
    assert.deepEqual((await exportData(t.db, now)).data, real.data);
    const upcoming = await t.app.inject({ method: "GET", url: `${API_PREFIX}/events?scope=upcoming` });
    assert.deepEqual(upcoming.json().items, []);
  });

  test("removeDemo se niega sin cambiar nada si algo real usa una imagen de la demostración", async () => {
    const now = new Date(INSTANTS[0] ?? "");
    await runSeed({ db: t.db, config: t.config, now, force: true, demo: true, copyFiles: false });
    const demoImage = await t.db.media.findUniqueOrThrow({ where: { storageKey: "demo/laseres.jpg" } });
    await t.db.event.update({ where: { slug: "barullo-07-11-2025" }, data: { coverId: demoImage.id } });
    const before = await exportData(t.db, now);
    await assert.rejects(removeDemo({ db: t.db, config: t.config }), (error: unknown) => {
      assert.ok(error instanceof SeedError);
      assert.match(error.message, /carteles o portadas de noches que no son de demostración \(1\)/);
      return true;
    });
    assert.deepEqual((await exportData(t.db, now)).data, before.data);
  });
});
