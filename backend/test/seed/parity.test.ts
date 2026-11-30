// La lógica del comprobador de paridad (seed/verify/parity.ts) con respuestas de ejemplo construidas en la prueba:
// con las buenas pasa todo; con una estropeada, falla su comprobación con lo esperado y lo recibido, y las demás
// siguen. (Contra la aplicación sembrada de verdad se pasa en files.test.ts.)
import assert from "node:assert/strict";
import { before, describe, test } from "node:test";
import { formatParity, loadParityExpectations, PLAN_INSTANTS, runParity, storageKeyOf, type ParityCheck, type ParityExpectations } from "../../seed/verify/parity.ts";
import { fakeApi, tamper } from "./parity-fixture.ts";

const NOW = new Date("2026-11-24T12:00:00.000Z");

function failed(checks: readonly ParityCheck[]): ParityCheck[] {
  return checks.filter((check) => !check.ok);
}

describe("comprobador de paridad", () => {
  let expected: ParityExpectations;

  before(async () => {
    expected = await loadParityExpectations();
  });

  test("con las respuestas correctas pasan todas las comprobaciones, sin y con demostración", async () => {
    const plain = await runParity(fakeApi(expected, { demo: false, now: NOW }).get, expected, { demo: false });
    assert.deepEqual(failed(plain), [], formatParity(plain));
    const demo = await runParity(fakeApi(expected, { demo: true, now: NOW }).get, expected, { demo: true });
    assert.deepEqual(failed(demo), [], formatParity(demo));
    assert.ok(demo.length > plain.length);
  });

  test("los instantes esperados son los de plan §8.3, y la clave de una imagen sale de su URL", () => {
    assert.equal(PLAN_INSTANTS["barullo-07-11-2025"]?.date, "2025-11-07T22:59:00.000Z");
    assert.equal(PLAN_INSTANTS["barullo-18-07-2025"]?.endDate, "2025-07-19T03:30:00.000Z");
    assert.equal(storageKeyOf("http://localhost:4000/uploads/fotos/2025-10-10/03.jpg"), "fotos/2025-10-10/03.jpg");
    assert.equal(storageKeyOf("https://api.barullo.test/base/uploads/demo/commons/platos-03.jpg"), "demo/commons/platos-03.jpg");
  });

  test("una galería desordenada falla en «orden exacto de la galería», con lo esperado y lo recibido", async () => {
    const api = fakeApi(expected, { demo: false, now: NOW });
    tamper(api.responses, "/api/v1/events/barullo-07-11-2025", (body) => {
      const gallery = body.gallery as string[];
      body.gallery = [...gallery].reverse();
    });
    const checks = await runParity(api.get, expected, { demo: false });
    const bad = failed(checks);
    assert.deepEqual(bad.map((check) => check.label), [
      "GET /api/v1/events/barullo-07-11-2025: orden exacto de la galería",
      "GET /api/v1/events/barullo-07-11-2025: photos en el mismo orden que gallery",
    ]);
    assert.match(bad[0]?.expected ?? "", /^\["fotos\/2025-11-07\/02\.jpg","fotos\/2025-11-07\/01\.jpg"/);
    assert.match(bad[0]?.received ?? "", /^\["fotos\/2025-11-07\/08\.jpg"/);
  });

  test("un instante distinto del de plan §8.3 falla, y la hora local también", async () => {
    const api = fakeApi(expected, { demo: false, now: NOW });
    tamper(api.responses, "/api/v1/events/barullo-07-11-2025", (body) => {
      body.date = "2025-11-07T21:59:00.000Z";
      body.startsAtLocal = "2025-11-07T22:59";
    });
    const bad = failed(await runParity(api.get, expected, { demo: false }));
    assert.deepEqual(bad.map((check) => check.label), [
      "GET /api/v1/events/barullo-07-11-2025: date y endDate (plan §8.3)",
      "GET /api/v1/events/barullo-07-11-2025: hora local",
    ]);
  });

  test("una ruta que no responde 200 da ✗ con su estado y no corta las demás comprobaciones", async () => {
    const api = fakeApi(expected, { demo: false, now: NOW });
    api.responses.delete("/api/v1/site");
    const checks = await runParity(api.get, expected, { demo: false });
    const bad = failed(checks);
    assert.equal(bad.length, 1);
    assert.equal(bad[0]?.label, "GET /api/v1/site");
    assert.match(bad[0]?.received ?? "", /estado 404/);
    assert.ok(checks.some((check) => check.ok && check.label.startsWith("GET /api/v1/faq")));
  });

  test("un dato del sitio distinto de SITE falla en su clave", async () => {
    const api = fakeApi(expected, { demo: false, now: NOW });
    tamper(api.responses, "/api/v1/site", (body) => {
      body.phone = "+34 600 00 00 00";
    });
    const bad = failed(await runParity(api.get, expected, { demo: false }));
    assert.deepEqual(bad.map((check) => [check.label, check.expected, check.received]), [
      ["GET /api/v1/site: phone igual que SITE.phone", "+34 986 00 00 00", "+34 600 00 00 00"],
    ]);
  });

  test("un legal distinto de LEGAL_DOCS falla, y la sección de créditos se espera solo con demostración", async () => {
    const api = fakeApi(expected, { demo: false, now: NOW });
    tamper(api.responses, "/api/v1/legal/privacidad", (body) => {
      body.description = "Otra descripción.";
    });
    const bad = failed(await runParity(api.get, expected, { demo: false }));
    assert.deepEqual(bad.map((check) => check.label), ["GET /api/v1/legal/privacidad: idéntico a LEGAL_DOCS"]);
    const withoutCredits = fakeApi(expected, { demo: false, now: NOW });
    const demoChecks = await runParity(withoutCredits.get, expected, { demo: true });
    assert.ok(failed(demoChecks).some((check) => check.label.startsWith("GET /api/v1/legal/creditos")));
  });

  test("una foto de carrete sin su pie, o un bloque de más, fallan en /pages/club", async () => {
    const api = fakeApi(expected, { demo: false, now: NOW });
    tamper(api.responses, "/api/v1/pages/club", (body) => {
      const blocks = body.blocks as Record<string, Record<string, unknown>[]>;
      const carrete = blocks.carrete ?? [];
      if (carrete[0]) carrete[0].title = null;
    });
    const bad = failed(await runParity(api.get, expected, { demo: false }));
    assert.deepEqual(bad.map((check) => check.label), [
      "GET /api/v1/pages/club: 8 fotos de carrete con su pie y su imagen",
      "GET /api/v1/pages/club: los grupos de pages.json",
    ]);
  });

  test("una foto de /uploads/ que no es image/jpeg falla", async () => {
    const api = fakeApi(expected, { demo: false, now: NOW });
    api.responses.set("/uploads/fotos/2025-10-10/03.jpg", { status: 200, contentType: "text/html", body: null });
    const bad = failed(await runParity(api.get, expected, { demo: false }));
    assert.equal(bad.length, 1);
    assert.match(bad[0]?.label ?? "", /^Una foto de \/uploads\/ responde 200 con tipo image\/jpeg/);
    assert.equal(bad[0]?.received, "200 text/html");
  });

  test("con --demo, sin noches próximas fallan las 13 de demostración y los meses que suman 13", async () => {
    const api = fakeApi(expected, { demo: false, now: NOW });
    const bad = failed(await runParity(api.get, expected, { demo: true }));
    const labels = bad.map((check) => check.label);
    assert.ok(labels.includes("GET /api/v1/events?scope=upcoming: las 13 noches de demostración"));
    assert.ok(labels.includes("GET /api/v1/events/months: los recuentos suman 13"));
    assert.ok(labels.includes("GET /api/v1/artists?resident=1: los 4 residentes, en su orden"));
  });

  test("el informe tiene una línea por comprobación, ✓ o ✗ con lo esperado y lo recibido, y el resumen", async () => {
    const api = fakeApi(expected, { demo: false, now: NOW });
    tamper(api.responses, "/api/v1/albums/barullo-10-10-2025", (body) => {
      body.cover = null;
    });
    const checks = await runParity(api.get, expected, { demo: false });
    const text = formatParity(checks);
    assert.match(text, /^✓ GET \/api\/v1\/events\?scope=past/m);
    assert.match(text, /^✗ GET \/api\/v1\/albums\/barullo-10-10-2025: la 17 de portada\n {4}esperado: fotos\/2025-10-10\/17\.jpg\n {4}recibido: null$/m);
    assert.match(text, new RegExp(`1 de ${checks.length} comprobaciones fallan\\.`));
  });
});
