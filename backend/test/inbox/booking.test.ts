// POST /booking: qué se guarda, `personas` y `fecha` (criterio 6) y el mensaje opcional.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { createTestApp, type TestApp } from "../helpers/app.ts";
import { bookingPayload, expectedIpHash, fieldsOf, FORM_INVALID, postForm, SUCCESS, uniqueEmail } from "./helpers.ts";

const PEOPLE_INVALID = "Indica cuántas personas, entre 1 y 500.";

describe("formulario de propuestas", () => {
  let t: TestApp;

  before(async () => {
    t = await createTestApp();
  });
  after(async () => {
    await t.close();
  });

  test("una propuesta válida se guarda con los nombres de la base, como nueva y con la huella de la IP", async () => {
    const email = uniqueEmail();
    const ip = "192.0.2.30";
    const response = await postForm(
      t,
      "booking",
      {
        nombre: "Luis Pérez",
        email,
        telefono: "+34 600 123 456",
        fecha: "2026-12-12",
        personas: 12,
        tipo: "Cumpleaños",
        mensaje: "Somos doce.",
      },
      { ip },
    );
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { ok: true, message: SUCCESS.booking });

    const row = await t.db.bookingRequest.findFirstOrThrow({ where: { email } });
    assert.equal(row.name, "Luis Pérez");
    assert.equal(row.phone, "+34 600 123 456");
    assert.equal(row.preferredDate, "2026-12-12");
    assert.equal(row.people, 12);
    assert.equal(row.kind, "Cumpleaños");
    assert.equal(row.message, "Somos doce.");
    assert.equal(row.status, "nueva");
    assert.equal(row.ipHash, expectedIpHash("test-secret", ip));
  });

  test("criterio 6: personas fuera de 1-500 (0, 501, 2,5, abc) se rechaza con su mensaje y no guarda nada", async () => {
    for (const personas of [0, 501, 2.5, "2,5", "2.5", "abc", "", -3, "1e2", null, true, [8]]) {
      const payload = bookingPayload({ personas });
      const response = await postForm(t, "booking", payload);
      assert.equal(response.statusCode, 400, JSON.stringify(personas));
      assert.deepEqual(
        response.json(),
        { error: { code: "validation_error", message: FORM_INVALID, fields: { personas: [PEOPLE_INVALID] } } },
        JSON.stringify(personas),
      );
      assert.equal(await t.db.bookingRequest.count({ where: { email: String(payload["email"]) } }), 0);
    }
  });

  test("criterio 6: personas como texto «8» se acepta y se guarda como número; los extremos 1 y 500 también entran", async () => {
    for (const [personas, expected] of [["8", 8], [" 8 ", 8], [1, 1], [500, 500], ["500", 500]] as const) {
      const payload = bookingPayload({ personas });
      const response = await postForm(t, "booking", payload);
      assert.equal(response.statusCode, 200, JSON.stringify(personas));
      const row = await t.db.bookingRequest.findFirstOrThrow({ where: { email: String(payload["email"]) } });
      assert.equal(row.people, expected);
      assert.equal(typeof row.people, "number");
    }
  });

  test("criterio 6: una fecha que no es un día válido (2026-02-30, mañana, vacía) se rechaza con su mensaje", async () => {
    const cases: [unknown, string][] = [
      ["2026-02-30", "La fecha no es válida."],
      ["mañana", "La fecha no es válida."],
      ["2026-2-3", "La fecha no es válida."],
      ["2026-12-12T22:00", "La fecha no es válida."],
      ["", "Elige una fecha."],
      ["   ", "Elige una fecha."],
      [undefined, "Elige una fecha."],
    ];
    for (const [fecha, message] of cases) {
      const payload = bookingPayload({ fecha });
      const response = await postForm(t, "booking", payload);
      assert.equal(response.statusCode, 400, String(fecha));
      assert.deepEqual(fieldsOf(response), { fecha: [message] }, String(fecha));
      assert.equal(await t.db.bookingRequest.count({ where: { email: String(payload["email"]) } }), 0);
    }
    const leapDay = bookingPayload({ fecha: " 2028-02-29 " });
    assert.equal((await postForm(t, "booking", leapDay)).statusCode, 200, "un 29 de febrero bisiesto sí es un día");
    const row = await t.db.bookingRequest.findFirstOrThrow({ where: { email: String(leapDay["email"]) } });
    assert.equal(row.preferredDate, "2028-02-29");
  });

  test("teléfono de menos de 9 caracteres o de más de 191, y tipo vacío o de varias líneas, dan sus mensajes", async () => {
    assert.deepEqual(fieldsOf(await postForm(t, "booking", bookingPayload({ telefono: " 60012345 " }))), {
      telefono: ["Necesitamos un teléfono de contacto."],
    });
    assert.deepEqual(fieldsOf(await postForm(t, "booking", bookingPayload({ telefono: "6".repeat(192) }))), {
      telefono: ["Como mucho 191 caracteres."],
    });
    for (const tipo of ["", "Cumpleaños\nBoda", "t".repeat(192)]) {
      assert.deepEqual(fieldsOf(await postForm(t, "booking", bookingPayload({ tipo }))), {
        tipo: ["Elige un tipo de noche."],
      });
    }
  });

  test("el mensaje es opcional: si falta, llega vacío o null se guarda como null", async () => {
    // `undefined` no viaja en JSON: con él, el campo falta.
    const cases: Record<string, unknown>[] = [{ mensaje: undefined }, { mensaje: "" }, { mensaje: "   " }, { mensaje: null }];
    for (const extra of cases) {
      const payload = bookingPayload(extra);
      const response = await postForm(t, "booking", payload);
      assert.equal(response.statusCode, 200, JSON.stringify(extra));
      const row = await t.db.bookingRequest.findFirstOrThrow({ where: { email: String(payload["email"]) } });
      assert.equal(row.message, null, JSON.stringify(extra));
    }
  });

  test("criterio 11: el mensaje de la propuesta de 5001 caracteres se rechaza y de 5000 entra", async () => {
    const tooLong = bookingPayload({ mensaje: "m".repeat(5001) });
    const rejected = await postForm(t, "booking", tooLong);
    assert.equal(rejected.statusCode, 400);
    assert.deepEqual(fieldsOf(rejected), { mensaje: ["Como mucho 5000 caracteres."] });
    assert.equal(await t.db.bookingRequest.count({ where: { email: String(tooLong["email"]) } }), 0);

    const exact = bookingPayload({ mensaje: "m".repeat(5000) });
    assert.equal((await postForm(t, "booking", exact)).statusCode, 200);
    const row = await t.db.bookingRequest.findFirstOrThrow({ where: { email: String(exact["email"]) } });
    assert.equal(row.message?.length, 5000);
  });

  test("criterio 11: el nombre de la propuesta de 121 caracteres se rechaza y de 120 entra", async () => {
    assert.deepEqual(fieldsOf(await postForm(t, "booking", bookingPayload({ nombre: "n".repeat(121) }))), {
      nombre: ["Como mucho 120 caracteres."],
    });
    assert.equal((await postForm(t, "booking", bookingPayload({ nombre: "n".repeat(120) }))).statusCode, 200);
  });
});
