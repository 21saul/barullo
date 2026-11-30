import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";
import { buildApp } from "../../src/app.ts";
import { closeDatabase, openDatabase } from "../../src/db/index.ts";
import { ctxOf } from "../../src/lib/context.ts";
import { createTestApp } from "../helpers/app.ts";
import { ensureTemplateDb } from "../helpers/template.ts";

describe("arnés de pruebas", () => {
  test("la plantilla existe, está migrada y se reutiliza", () => {
    const first = ensureTemplateDb();
    assert.equal(ensureTemplateDb(), first);
    assert.match(path.basename(first), /^template-[0-9a-f]{16}\.db$/);
    assert.ok(fs.statSync(first).size > 0);
  });

  test("dos aplicaciones de prueba a la vez tienen bases y carpetas distintas", async () => {
    const [a, b] = await Promise.all([createTestApp(), createTestApp()]);
    try {
      assert.notEqual(a.dataDir, b.dataDir);
      assert.notEqual(a.config.databaseUrl, b.config.databaseUrl);
      await a.db.genre.create({ data: { slug: "solo-en-a", name: "Solo en A" } });
      assert.equal(await a.db.genre.count(), 1);
      assert.equal(await b.db.genre.count(), 0);
    } finally {
      await Promise.all([a.close(), b.close()]);
    }
  });

  test("close() cierra la aplicación y la base y deja borrada su carpeta", async () => {
    const t = await createTestApp();
    fs.writeFileSync(path.join(t.config.uploadsDir, "foto.jpg"), "x");
    await t.db.genre.count();
    await t.close();
    assert.equal(fs.existsSync(t.dataDir), false);
    await t.close();
  });

  test("setNow cambia app.now(), y lo que devuelve app.now() es una copia", async () => {
    const t = await createTestApp({ now: "2026-03-29T00:30:00Z" });
    try {
      assert.equal(t.app.now().toISOString(), "2026-03-29T00:30:00.000Z");
      t.setNow("2026-10-25T01:30:00+02:00");
      assert.equal(t.app.now().toISOString(), "2026-10-24T23:30:00.000Z");
      t.setNow(new Date("2027-01-01T00:00:00Z"));
      const now = t.app.now();
      now.setUTCFullYear(1999);
      assert.equal(t.app.now().toISOString(), "2027-01-01T00:00:00.000Z");
      assert.equal(ctxOf(t.app).now.toISOString(), "2027-01-01T00:00:00.000Z");
      assert.equal(ctxOf(t.app).db, t.db);
      assert.throws(() => t.setNow("no es una fecha"), /no válida/);
    } finally {
      await t.close();
    }
  });

  test("sin reloj fijo, app.now() es la hora real", async () => {
    const t = await createTestApp();
    try {
      assert.ok(Math.abs(t.app.now().getTime() - Date.now()) < 5000);
    } finally {
      await t.close();
    }
  });

  test("la aplicación llega sin ready(): la prueba puede añadir rutas antes de la primera petición", async () => {
    const t = await createTestApp();
    try {
      t.app.get("/prueba/propia", async () => ({ propia: true }));
      const response = await t.app.inject({ method: "GET", url: "/prueba/propia" });
      assert.deepEqual(response.json(), { propia: true });
    } finally {
      await t.close();
    }
  });

  test("buildApp con una base propia no la cierra al cerrarse", async () => {
    const t = await createTestApp();
    const db = await openDatabase(t.config.databaseUrl);
    try {
      const app = await buildApp({ config: t.config, db });
      await app.ready();
      assert.equal(app.db, db);
      await app.close();
      assert.equal(await db.genre.count(), 0, "la base sigue abierta");
    } finally {
      await closeDatabase(db);
      await t.close();
    }
  });
});
