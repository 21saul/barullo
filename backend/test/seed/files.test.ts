// La única prueba que copia ficheros de verdad: copia y medición de las fotos (criterios 10 y 11), quitar la
// demostración con sus ficheros, y la paridad (seed/verify/parity.ts) contra la aplicación sembrada, por inject.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import sharp from "sharp";
import { keyPath, WEB_MEDIA_DIR, WEB_ORIGINALS_DIR } from "../../seed/lib/paths.ts";
import { removeDemo, runSeed } from "../../seed/lib/run.ts";
import { formatParity, loadParityExpectations, runParity, type HttpGet, type ParityExpectations } from "../../seed/verify/parity.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";

const NOW = new Date("2026-11-24T12:00:00.000Z");
const SAMPLE = "fotos/2025-11-07/01.jpg";
/** Una fecha que ningún fichero copiado tiene: si sigue ahí, no se ha vuelto a copiar. */
const UNTOUCHED = new Date("2001-01-01T00:00:00.000Z");

function injectGetter(t: TestApp): HttpGet {
  return async (url) => {
    const response = await t.app.inject({ method: "GET", url });
    const header = response.headers["content-type"];
    const contentType = typeof header === "string" ? header : null;
    return { status: response.statusCode, contentType, body: contentType?.includes("json") ? response.json() : null };
  };
}

describe("siembra con ficheros", () => {
  let t: TestApp;
  const lines: string[] = [];
  let expectations: ParityExpectations;

  before(async () => {
    t = await createTestApp({ now: NOW });
    expectations = await loadParityExpectations();
  });
  after(async () => {
    await t.close();
  });

  test("criterio 10: tras sembrar, uploads/ y originals/ tienen la foto y su original, iguales byte a byte a sus orígenes", async () => {
    await runSeed({ db: t.db, config: t.config, now: NOW, log: (line) => lines.push(line) });
    const uploaded = keyPath(t.config.uploadsDir, SAMPLE);
    const original = keyPath(t.config.originalsDir, SAMPLE);
    assert.ok(fs.readFileSync(uploaded).equals(fs.readFileSync(keyPath(WEB_MEDIA_DIR, SAMPLE))));
    assert.ok(fs.readFileSync(original).equals(fs.readFileSync(keyPath(WEB_ORIGINALS_DIR, SAMPLE))));
    assert.ok(lines.some((line) => line.includes("Ficheros copiados: 168")));
    const media = await t.db.media.findMany({ select: { storageKey: true, originalKey: true }, orderBy: { id: "asc" } });
    for (const item of media) {
      assert.ok(fs.existsSync(keyPath(t.config.uploadsDir, item.storageKey)), `falta uploads/${item.storageKey}`);
      assert.ok(item.originalKey !== null && fs.existsSync(keyPath(t.config.originalsDir, item.originalKey)), `falta el original de ${item.storageKey}`);
    }
  });

  test("criterio 10: sembrar otra vez no vuelve a copiar los ficheros que ya están", async () => {
    const uploaded = keyPath(t.config.uploadsDir, SAMPLE);
    const original = keyPath(t.config.originalsDir, SAMPLE);
    fs.utimesSync(uploaded, UNTOUCHED, UNTOUCHED);
    fs.utimesSync(original, UNTOUCHED, UNTOUCHED);
    lines.length = 0;
    await runSeed({ db: t.db, config: t.config, now: NOW, force: true, log: (line) => lines.push(line) });
    assert.equal(fs.statSync(uploaded).mtime.getTime(), UNTOUCHED.getTime());
    assert.equal(fs.statSync(original).mtime.getTime(), UNTOUCHED.getTime());
    assert.ok(lines.some((line) => line.includes("Ficheros copiados: 0")));
  });

  test("criterio 11: las anchuras y alturas guardadas son las reales de cada fichero (muestra con sharp) y el lado largo de las 84 es 1600", async () => {
    const media = await t.db.media.findMany({ orderBy: { id: "asc" } });
    assert.equal(media.length, 84);
    for (const item of media) assert.equal(Math.max(item.width, item.height), 1600, `${item.storageKey}: ${item.width}×${item.height}`);
    const sample = media.filter((_, index) => index % 7 === 0);
    assert.ok(sample.length >= 12);
    for (const item of sample) {
      const metadata = await sharp(keyPath(t.config.uploadsDir, item.storageKey)).metadata();
      assert.deepEqual([item.width, item.height], [metadata.autoOrient.width, metadata.autoOrient.height], item.storageKey);
      assert.equal(item.bytes, fs.statSync(keyPath(t.config.uploadsDir, item.storageKey)).size);
    }
    assert.ok(media.some((item) => item.height > item.width), "hay fotos verticales y se miden en vertical");
  });

  test("la paridad pasa contra la aplicación sembrada (sin demostración), también la foto de /uploads/", async () => {
    const checks = await runParity(injectGetter(t), expectations, { demo: false });
    assert.deepEqual(checks.filter((check) => !check.ok), [], formatParity(checks));
    assert.ok(checks.length > 100);
  });

  test("con la demostración se copian sus 28 imágenes a uploads/demo/ y la paridad con --demo pasa", async () => {
    lines.length = 0;
    await runSeed({ db: t.db, config: t.config, now: NOW, force: true, demo: true, log: (line) => lines.push(line) });
    assert.ok(lines.some((line) => line.includes("Ficheros copiados: 28")));
    assert.ok(fs.existsSync(path.join(t.config.uploadsDir, "demo", "commons", "platos-03.jpg")));
    assert.equal(fs.existsSync(path.join(t.config.originalsDir, "demo")), false, "la demostración no tiene originales");
    const checks = await runParity(injectGetter(t), expectations, { demo: true });
    assert.deepEqual(checks.filter((check) => !check.ok), [], formatParity(checks));
  });

  test("removeDemo borra los ficheros de uploads/demo/ y deja las fotos reales", async () => {
    await removeDemo({ db: t.db, config: t.config });
    assert.equal(fs.existsSync(path.join(t.config.uploadsDir, "demo")), false);
    assert.ok(fs.existsSync(keyPath(t.config.uploadsDir, SAMPLE)));
    assert.equal(await t.db.media.count(), 84);
  });
});
