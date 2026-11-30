// POST /subscribe: altas, repeticiones, bajas que vuelven y normalización del correo (criterios 2 y 3).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { createTestApp, type TestApp } from "../helpers/app.ts";
import { expectedIpHash, FORM_INVALID, postForm, SUCCESS, subscribePayload, uniqueEmail } from "./helpers.ts";

const NOW = "2026-11-24T12:00:00.000Z";
const LATER = "2026-12-01T09:30:00.000Z";
const OK = { ok: true, message: SUCCESS.subscribe };

describe("boletín", () => {
  let t: TestApp;

  before(async () => {
    t = await createTestApp({ now: NOW });
  });
  after(async () => {
    await t.close();
  });

  test("apuntarse crea un suscriptor activo con el consentimiento de ahora, un token de baja, el origen y la huella de la IP", async () => {
    t.setNow(NOW);
    const email = uniqueEmail();
    const ip = "192.0.2.10";
    const response = await postForm(t, "subscribe", { email, source: "home" }, { ip });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), OK);

    const row = await t.db.subscriber.findUniqueOrThrow({ where: { email } });
    assert.equal(row.status, "activo");
    assert.equal(row.consentAt.toISOString(), NOW);
    assert.match(row.unsubscribeToken, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(row.source, "home");
    assert.equal(row.ipHash, expectedIpHash("test-secret", ip));
  });

  test("criterio 2: apuntarse dos veces no falla ni duplica, y a quien ya estaba activo no se le cambia nada", async () => {
    t.setNow(NOW);
    const email = uniqueEmail();
    assert.equal((await postForm(t, "subscribe", { email, source: "home" })).statusCode, 200);
    const first = await t.db.subscriber.findUniqueOrThrow({ where: { email } });

    t.setNow(LATER);
    const again = await postForm(t, "subscribe", { email, source: "footer" });
    assert.equal(again.statusCode, 200);
    assert.deepEqual(again.json(), OK);
    assert.equal(await t.db.subscriber.count({ where: { email } }), 1);
    const second = await t.db.subscriber.findUniqueOrThrow({ where: { email } });
    assert.deepEqual(second, first, "la fila no cambia: ni el consentimiento, ni el origen, ni el token");
  });

  test("criterio 2: quien estaba de baja vuelve a estar activo, con el consentimiento renovado y sin duplicarse", async () => {
    t.setNow(NOW);
    const email = uniqueEmail();
    assert.equal((await postForm(t, "subscribe", { email })).statusCode, 200);
    const before = await t.db.subscriber.update({ where: { email }, data: { status: "baja" } });

    t.setNow(LATER);
    const response = await postForm(t, "subscribe", { email });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), OK);
    assert.equal(await t.db.subscriber.count({ where: { email } }), 1);
    const after = await t.db.subscriber.findUniqueOrThrow({ where: { email } });
    assert.equal(after.status, "activo");
    assert.equal(after.consentAt.toISOString(), LATER);
    assert.equal(after.id, before.id);
    assert.equal(after.unsubscribeToken, before.unsubscribeToken, "el token de baja sigue siendo el mismo");
  });

  test("criterio 2: la respuesta no revela si el correo existía: mismo estado y mismo cuerpo si es nuevo, si estaba activo y si estaba de baja", async () => {
    t.setNow(NOW);
    const active = uniqueEmail();
    const unsubscribed = uniqueEmail();
    await postForm(t, "subscribe", { email: active });
    await postForm(t, "subscribe", { email: unsubscribed });
    await t.db.subscriber.update({ where: { email: unsubscribed }, data: { status: "baja" } });

    const responses = [
      await postForm(t, "subscribe", { email: uniqueEmail() }),
      await postForm(t, "subscribe", { email: active }),
      await postForm(t, "subscribe", { email: unsubscribed }),
    ];
    for (const response of responses) {
      assert.equal(response.statusCode, 200);
      assert.equal(response.body, responses[0]?.body);
      assert.equal(response.headers["content-type"], responses[0]?.headers["content-type"]);
      assert.equal(response.headers["content-length"], responses[0]?.headers["content-length"]);
    }
    assert.deepEqual(responses[0]?.json(), OK);
  });

  test("criterio 2: varias altas a la vez con el mismo correo nuevo no fallan ni duplican", async () => {
    t.setNow(NOW);
    const email = uniqueEmail();
    const responses = await Promise.all(Array.from({ length: 4 }, () => postForm(t, "subscribe", { email })));
    assert.deepEqual(
      responses.map((response) => response.statusCode),
      [200, 200, 200, 200],
    );
    for (const response of responses) assert.deepEqual(response.json(), OK);
    assert.equal(await t.db.subscriber.count({ where: { email } }), 1);
  });

  test("criterio 3: el correo se guarda en minúsculas y sin espacios (  Ana@Ejemplo.ES  → ana@ejemplo.es), y así se detecta como repetido", async () => {
    t.setNow(NOW);
    const response = await postForm(t, "subscribe", { email: "  Ana@Ejemplo.ES " });
    assert.equal(response.statusCode, 200);
    const row = await t.db.subscriber.findUnique({ where: { email: "ana@ejemplo.es" } });
    assert.ok(row, "se guarda como ana@ejemplo.es");

    for (const variant of ["ana@ejemplo.es", "ANA@EJEMPLO.ES", "\tAna@ejemplo.es\n"]) {
      const repeated = await postForm(t, "subscribe", { email: variant });
      assert.equal(repeated.statusCode, 200, variant);
      assert.deepEqual(repeated.json(), OK, variant);
    }
    // Ninguna variante (mayúsculas, espacios) ha entrado como otra fila.
    const rows = await t.db.subscriber.findMany({ orderBy: { id: "asc" } });
    assert.deepEqual(
      rows.filter((candidate) => candidate.email.trim().toLowerCase() === "ana@ejemplo.es").map((candidate) => candidate.email),
      ["ana@ejemplo.es"],
    );
  });

  test("source es opcional: si falta, llega vacío o null se guarda como null; recortado si trae espacios", async () => {
    t.setNow(NOW);
    const cases: [Record<string, unknown>, string | null][] = [
      [{}, null],
      [{ source: "" }, null],
      [{ source: "   " }, null],
      [{ source: null }, null],
      [{ source: "  agenda  " }, "agenda"],
      [{ source: "x".repeat(60) }, "x".repeat(60)],
    ];
    for (const [extra, expected] of cases) {
      const email = uniqueEmail();
      const response = await postForm(t, "subscribe", { email, ...extra });
      assert.equal(response.statusCode, 200, JSON.stringify(extra));
      const row = await t.db.subscriber.findUniqueOrThrow({ where: { email } });
      assert.equal(row.source, expected, JSON.stringify(extra));
    }
  });

  test("source de más de 60 caracteres o de varias líneas se rechaza con «Como mucho 60 caracteres.» y no guarda nada", async () => {
    for (const source of ["x".repeat(61), "home\nfooter"]) {
      const payload = subscribePayload({ source });
      const response = await postForm(t, "subscribe", payload);
      assert.equal(response.statusCode, 400, source);
      assert.deepEqual(response.json(), {
        error: { code: "validation_error", message: FORM_INVALID, fields: { source: ["Como mucho 60 caracteres."] } },
      });
      assert.equal(await t.db.subscriber.count({ where: { email: String(payload["email"]) } }), 0);
    }
  });

  test("un correo que falta o de más de 191 caracteres, o un campo desconocido, dan 400 y no guardan nada", async () => {
    const before = await t.db.subscriber.count();
    const missing = await postForm(t, "subscribe", {});
    assert.equal(missing.statusCode, 400);
    assert.deepEqual(missing.json(), {
      error: { code: "validation_error", message: FORM_INVALID, fields: { email: ["Revisa el correo: no parece válido."] } },
    });

    const tooLong = await postForm(t, "subscribe", { email: `${"a".repeat(181)}@ejemplo.es` }); // 192 caracteres
    assert.equal(tooLong.statusCode, 400);
    assert.deepEqual(tooLong.json(), {
      error: { code: "validation_error", message: FORM_INVALID, fields: { email: ["Como mucho 191 caracteres."] } },
    });

    const unknown = await postForm(t, "subscribe", subscribePayload({ status: "baja" }));
    assert.equal(unknown.statusCode, 400);
    const body = unknown.json() as { error: { message: string; fields: Record<string, string[]> } };
    assert.equal(body.error.message, FORM_INVALID);
    assert.match(body.error.fields["_"]?.[0] ?? "", /status/);
    assert.equal(await t.db.subscriber.count(), before);
  });
});
