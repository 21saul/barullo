// POST /contact: qué se guarda, cómo se normaliza y los límites de longitud (criterio 11).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { createTestApp, type TestApp } from "../helpers/app.ts";
import { contactPayload, expectedIpHash, fieldsOf, FORM_INVALID, postForm, SUCCESS, uniqueEmail } from "./helpers.ts";

describe("formulario de contacto", () => {
  let t: TestApp;

  before(async () => {
    t = await createTestApp();
  });
  after(async () => {
    await t.close();
  });

  test("un mensaje válido se guarda con los nombres de la base, como nuevo, con la huella de la IP y el agente de usuario", async () => {
    const email = uniqueEmail();
    const ip = "192.0.2.20";
    const response = await postForm(
      t,
      "contact",
      { nombre: "Ana Martín", email, asunto: "Reservas", mensaje: "Hola, ¿se puede reservar mesa?" },
      { ip, userAgent: "Navegador/1.0" },
    );
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { ok: true, message: SUCCESS.contact });

    const row = await t.db.contactMessage.findFirstOrThrow({ where: { email } });
    assert.equal(row.name, "Ana Martín");
    assert.equal(row.subject, "Reservas");
    assert.equal(row.message, "Hola, ¿se puede reservar mesa?");
    assert.equal(row.status, "nuevo");
    assert.equal(row.ipHash, expectedIpHash("test-secret", ip));
    assert.equal(row.userAgent, "Navegador/1.0");
  });

  test("el agente de usuario se recorta a 191 caracteres; si no viene o está vacío, se guarda null", async () => {
    const cases: [string | undefined, string | null][] = [
      [`Navegador/2.0 ${"x".repeat(300)}`, `Navegador/2.0 ${"x".repeat(177)}`],
      [undefined, null],
      ["   ", null],
    ];
    for (const [userAgent, expected] of cases) {
      const email = uniqueEmail();
      const response = await postForm(t, "contact", contactPayload({ email }), { userAgent });
      assert.equal(response.statusCode, 200);
      const row = await t.db.contactMessage.findFirstOrThrow({ where: { email } });
      assert.equal(row.userAgent, expected);
    }
  });

  test("los textos se normalizan antes de guardar: extremos recortados, saltos \\r\\n como \\n y Unicode NFC", async () => {
    const email = uniqueEmail();
    const response = await postForm(t, "contact", {
      nombre: "  María  ",
      email: `  ${email.toUpperCase()} `,
      asunto: " Prensa ",
      mensaje: "  Primera línea.\r\nSegunda línea.\r\n\r\nOtro párrafo.  ",
    });
    assert.equal(response.statusCode, 200);
    const row = await t.db.contactMessage.findFirstOrThrow({ where: { email } });
    assert.equal(row.name, "María", "la í queda compuesta en un solo carácter (NFC)");
    assert.equal(row.name.length, 5);
    assert.equal(row.subject, "Prensa");
    assert.equal(row.message, "Primera línea.\nSegunda línea.\n\nOtro párrafo.");
  });

  test("criterio 11: un nombre de 121 caracteres se rechaza y uno de 120 entra", async () => {
    const tooLong = contactPayload({ nombre: "n".repeat(121) });
    const rejected = await postForm(t, "contact", tooLong);
    assert.equal(rejected.statusCode, 400);
    assert.deepEqual(rejected.json(), {
      error: { code: "validation_error", message: FORM_INVALID, fields: { nombre: ["Como mucho 120 caracteres."] } },
    });
    assert.equal(await t.db.contactMessage.count({ where: { email: String(tooLong["email"]) } }), 0);

    const exact = contactPayload({ nombre: "n".repeat(120) });
    assert.equal((await postForm(t, "contact", exact)).statusCode, 200);
    const row = await t.db.contactMessage.findFirstOrThrow({ where: { email: String(exact["email"]) } });
    assert.equal(row.name.length, 120);
  });

  test("criterio 11: un mensaje de 5001 caracteres se rechaza y uno de 5000 entra", async () => {
    const tooLong = contactPayload({ mensaje: "m".repeat(5001) });
    const rejected = await postForm(t, "contact", tooLong);
    assert.equal(rejected.statusCode, 400);
    assert.deepEqual(rejected.json(), {
      error: { code: "validation_error", message: FORM_INVALID, fields: { mensaje: ["Como mucho 5000 caracteres."] } },
    });
    assert.equal(await t.db.contactMessage.count({ where: { email: String(tooLong["email"]) } }), 0);

    const exact = contactPayload({ mensaje: "m".repeat(5000) });
    assert.equal((await postForm(t, "contact", exact)).statusCode, 200);
    const row = await t.db.contactMessage.findFirstOrThrow({ where: { email: String(exact["email"]) } });
    assert.equal(row.message.length, 5000);
  });

  test("el mensaje necesita 10 caracteres después de recortar; el nombre, 2", async () => {
    assert.deepEqual(fieldsOf(await postForm(t, "contact", contactPayload({ mensaje: "   corto   " }))), {
      mensaje: ["Cuéntanos un poco más (mínimo 10 caracteres)."],
    });
    assert.equal((await postForm(t, "contact", contactPayload({ mensaje: "0123456789" }))).statusCode, 200);
    assert.deepEqual(fieldsOf(await postForm(t, "contact", contactPayload({ nombre: " A " }))), {
      nombre: ["Dinos cómo te llamas."],
    });
    assert.equal((await postForm(t, "contact", contactPayload({ nombre: "Al" }))).statusCode, 200);
  });

  test("asunto vacío, de más de 191 caracteres o de varias líneas da «Elige un asunto.»", async () => {
    for (const asunto of ["", "   ", "a".repeat(192), "Reservas\nPrensa", 3]) {
      const response = await postForm(t, "contact", contactPayload({ asunto }));
      assert.equal(response.statusCode, 400, JSON.stringify(asunto));
      assert.deepEqual(fieldsOf(response), { asunto: ["Elige un asunto."] }, JSON.stringify(asunto));
    }
    assert.equal((await postForm(t, "contact", contactPayload({ asunto: "a".repeat(191) }))).statusCode, 200);
  });

  test("un campo obligatorio que falta o no es texto da el mismo mensaje que si llegara vacío", async () => {
    const response = await postForm(t, "contact", { nombre: 7, email: null });
    assert.equal(response.statusCode, 400);
    assert.deepEqual(fieldsOf(response), {
      nombre: ["Dinos cómo te llamas."],
      email: ["Revisa el correo: no parece válido."],
      asunto: ["Elige un asunto."],
      mensaje: ["Cuéntanos un poco más (mínimo 10 caracteres)."],
    });
  });

  test("un campo que el formulario no tiene se rechaza y no se guarda nada", async () => {
    const payload = contactPayload({ status: "leido" });
    const response = await postForm(t, "contact", payload);
    assert.equal(response.statusCode, 400);
    assert.match(fieldsOf(response)["_"]?.[0] ?? "", /status/);
    assert.equal(await t.db.contactMessage.count({ where: { email: String(payload["email"]) } }), 0);
  });
});
