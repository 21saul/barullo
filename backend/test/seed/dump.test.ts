// Volcado y restauración (criterio 6): todas las tablas del esquema en orden de dependencias; volcar, importar en
// una base vacía y volver a volcar da lo mismo, también usuarios, sesiones y buzón; importar sobre una base con
// filas se niega; y un fichero que no es un volcado de este esquema se rechaza.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { DumpError, exportData, importData, parseDump, type Dump } from "../../seed/lib/dump.ts";
import { runSeed } from "../../seed/lib/run.ts";
import { parseSchemaModels, readSchemaModels } from "../../seed/lib/schema-models.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";
import { authHeader, createTestUser } from "../helpers/auth.ts";

const NOW = new Date("2026-11-24T12:00:00.000Z");

function totalRows(dump: Dump): number {
  return Object.values(dump.data).reduce((total, rows) => total + rows.length, 0);
}

describe("tablas del volcado", () => {
  test("son las 22 del esquema, cada una después de aquellas a las que apunta", () => {
    const models = readSchemaModels();
    assert.equal(models.length, 22);
    const seen = new Set<string>();
    for (const model of models) {
      for (const dependency of model.dependsOn) assert.ok(seen.has(dependency), `${model.name} va antes que ${dependency}`);
      seen.add(model.name);
    }
    assert.deepEqual(models.find((model) => model.name === "PageBlock")?.dependsOn, ["Page", "Media"]);
    assert.ok(models.findIndex((model) => model.name === "User") < models.findIndex((model) => model.name === "Media"));
  });

  test("una tabla nueva del esquema entra sola, con sus campos escalares y sin las relaciones", () => {
    const models = parseSchemaModels(`
      model Nota {
        id        Int      @id @default(autoincrement())
        texto     String // @texto largo
        eventoId  Int?
        evento    Evento?  @relation(fields: [eventoId], references: [id])
        creadaEn  DateTime @default(now())
        @@index([eventoId])
      }
      model Evento {
        id     Int     @id @default(autoincrement())
        precio Float?
        notas  Nota[]
      }
    `);
    assert.deepEqual(models.map((model) => model.name), ["Evento", "Nota"]);
    assert.deepEqual(
      models[1]?.fields.map((field) => [field.name, field.type, field.optional, field.hasDefault]),
      [
        ["id", "Int", false, true],
        ["texto", "String", false, false],
        ["eventoId", "Int", true, false],
        ["creadaEn", "DateTime", false, true],
      ],
    );
  });
});

describe("volcado y restauración", () => {
  let source: TestApp;
  let target: TestApp;
  let dump: Dump;

  before(async () => {
    source = await createTestApp({ now: NOW });
    target = await createTestApp({ now: NOW });
    await runSeed({ db: source.db, config: source.config, now: NOW, demo: true, copyFiles: false });
    await createTestUser(source.db, { role: "admin", email: "admin@barullo.test" });
    await authHeader(source, "editor");
    await source.db.subscriber.create({
      data: { email: "lectora@barullo.test", consentAt: NOW, unsubscribeToken: "baja-1", source: "pie", ipHash: "huella" },
    });
    await source.db.contactMessage.create({
      data: { name: "Ana", email: "ana@barullo.test", subject: "Entradas", message: "¿Hay lista?\n\nGracias.", status: "leido" },
    });
    await source.db.bookingRequest.create({
      data: { name: "Colectivo", email: "c@barullo.test", phone: "600000000", preferredDate: "2027-01-15", people: 80, kind: "Otro", message: null },
    });
    dump = await exportData(source.db, NOW);
  });
  after(async () => {
    await source.close();
    await target.close();
  });

  test("el volcado lleva todas las tablas, también usuarios, sesiones y buzón, con las fechas en ISO y las filas por id", () => {
    assert.equal(dump.format, "barullo-dump");
    assert.equal(dump.version, 1);
    assert.equal(dump.exportedAt, NOW.toISOString());
    assert.deepEqual(dump.tables, readSchemaModels().map((model) => model.name));
    assert.equal(dump.data.User?.length, 2);
    assert.equal(dump.data.Session?.length, 1);
    assert.equal(dump.data.Subscriber?.length, 1);
    assert.equal(dump.data.ContactMessage?.length, 1);
    assert.equal(dump.data.BookingRequest?.length, 1);
    assert.equal(dump.data.Event?.[0]?.startsAt, "2025-07-18T21:59:00.000Z");
    for (const rows of Object.values(dump.data)) {
      const ids = rows.map((row) => Number(row.id));
      assert.deepEqual(ids, [...ids].sort((a, b) => a - b));
    }
    assert.ok(dump.data.Event?.some((row) => row.id === 9001), "conserva los id de la demostración");
  });

  test("criterio 6: volcar, importar en una base vacía y volver a volcar da los mismos datos, fila a fila", async () => {
    const throughFile = parseDump(JSON.parse(JSON.stringify(dump)));
    await importData(target.db, throughFile);
    const again = await exportData(target.db, NOW);
    assert.deepEqual(again.tables, dump.tables);
    assert.deepEqual(again.data, dump.data);
    assert.equal(totalRows(again), totalRows(dump));
  });

  test("la restauración deja la base usable: el siguiente id sigue al último importado", async () => {
    const genre = await target.db.genre.create({ data: { slug: "nuevo-genero", name: "Nuevo género" } });
    assert.ok(genre.id > 9001);
    await target.db.genre.delete({ where: { id: genre.id } });
  });

  test("criterio 6: importar sobre una base con filas se niega y no escribe nada", async () => {
    const before = await exportData(target.db, NOW);
    await assert.rejects(importData(target.db, dump), (error: unknown) => {
      assert.ok(error instanceof DumpError);
      assert.match(error.message, /La base no está vacía: .*Event \(18\)/);
      return true;
    });
    assert.deepEqual((await exportData(target.db, NOW)).data, before.data);
  });

  test("criterio 6: basta una fila (un suscriptor) para que se niegue", async () => {
    const lonely = await createTestApp({ now: NOW });
    try {
      await lonely.db.subscriber.create({ data: { email: "solo@barullo.test", consentAt: NOW, unsubscribeToken: "baja-solo" } });
      await assert.rejects(importData(lonely.db, dump), /La base no está vacía: Subscriber \(1\)/);
      assert.equal(await lonely.db.event.count(), 0);
      assert.equal(await lonely.db.subscriber.count(), 1);
    } finally {
      await lonely.close();
    }
  });

  test("rechaza un fichero con otro format o con otra version", () => {
    assert.throws(() => parseDump({ ...dump, format: "otro" }), (error: unknown) => {
      assert.ok(error instanceof DumpError);
      assert.match(error.message, /format tiene que ser «barullo-dump»/);
      return true;
    });
    assert.throws(() => parseDump({ ...dump, version: 2 }), /Versión de volcado no admitida/);
    assert.throws(() => parseDump("no es un volcado"), DumpError);
  });

  test("rechaza un volcado con una tabla que el esquema no tiene, sin escribir nada", async () => {
    const empty = await createTestApp({ now: NOW });
    try {
      const withExtra: Dump = { ...dump, tables: [...dump.tables, "Entrada"], data: { ...dump.data, Entrada: [{ id: 1 }] } };
      await assert.rejects(importData(empty.db, withExtra), /El volcado trae tablas que el esquema no tiene: Entrada/);
      const withField: Dump = { ...dump, data: { ...dump.data, Venue: [{ ...dump.data.Venue?.[0], aforo: 400 }] } };
      await assert.rejects(importData(empty.db, withField), /Venue, fila 1: campos que la tabla no tiene: aforo/);
      const badDate: Dump = { ...dump, data: { ...dump.data, Event: [{ ...dump.data.Event?.[0], startsAt: "18/07/2025" }] } };
      await assert.rejects(importData(empty.db, badDate), /Event, fila 1: startsAt tiene que ser un instante ISO en UTC/);
      assert.equal(await empty.db.event.count(), 0);
      assert.equal(await empty.db.venue.count(), 0);
    } finally {
      await empty.close();
    }
  });
});
