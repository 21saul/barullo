// Criterio 1: los mensajes de validación y de éxito de los formularios son, letra a letra, los de src/app/actions.ts
// de la web, y el mensaje general de un envío inválido es el de actions.ts:44.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { REPO_ROOT } from "../../src/paths.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";
import { bookingPayload, contactPayload, postForm, subscribePayload, type ErrorBody } from "./helpers.ts";

/** Copiados letra a letra de src/app/actions.ts: los de cada campo, el general y los tres de éxito. */
const FROM_ACTIONS = {
  email: "Revisa el correo: no parece válido.",
  nombre: "Dinos cómo te llamas.",
  mensaje: "Cuéntanos un poco más (mínimo 10 caracteres).",
  telefono: "Necesitamos un teléfono de contacto.",
  fecha: "Elige una fecha.",
  invalid: "Falta algún dato. Revisa lo marcado y vuelve a enviar.",
  contactOk: "Mensaje enviado. Te respondemos en 24-48 h.",
  bookingOk: "Solicitud recibida. Te confirmamos disponibilidad por teléfono o correo.",
  subscribeOk: "Apuntado. Un correo a la semana, y te das de baja con un clic.",
} as const;

const ACTIONS_FILE = path.join(REPO_ROOT, "src", "app", "actions.ts");

describe("criterio 1: los mensajes son los de actions.ts", () => {
  let t: TestApp;

  before(async () => {
    t = await createTestApp();
  });
  after(async () => {
    await t.close();
  });

  test("los textos copiados en esta prueba están, letra a letra, en src/app/actions.ts, y son todos los mensajes que ese fichero define", (context) => {
    if (!fs.existsSync(ACTIONS_FILE)) {
      context.skip(`No está ${ACTIONS_FILE}: sin la web al lado no se puede comparar con ella.`);
      return;
    }
    const source = fs.readFileSync(ACTIONS_FILE, "utf8");
    for (const text of Object.values(FROM_ACTIONS)) {
      assert.ok(source.includes(`"${text}"`), `no está en actions.ts: «${text}»`);
    }
    // Un texto entre comillas dobles que acaba en punto es un mensaje para quien envía; los demás («use server»,
    // los prefijos del registro) no lo son.
    const defined = new Set([...source.matchAll(/"([^"\n]+\.)"/g)].map((match) => match[1]));
    assert.deepEqual([...defined].sort(), Object.values(FROM_ACTIONS).sort());
  });

  test("contacto: un envío inválido da 400 con el mensaje general de actions.ts:44 y los mensajes de campo de actions.ts", async () => {
    const response = await postForm(t, "contact", contactPayload({ nombre: "A", email: "no-es-un-correo", mensaje: "Corto" }));
    assert.equal(response.statusCode, 400);
    assert.deepEqual(response.json(), {
      error: {
        code: "validation_error",
        message: FROM_ACTIONS.invalid,
        fields: { nombre: [FROM_ACTIONS.nombre], email: [FROM_ACTIONS.email], mensaje: [FROM_ACTIONS.mensaje] },
      },
    });
  });

  test("propuesta: nombre, correo, teléfono y fecha dan los mensajes de actions.ts, con el mensaje general", async () => {
    const response = await postForm(
      t,
      "booking",
      bookingPayload({ nombre: " ", email: "ana@", telefono: "600 12", fecha: "" }),
    );
    assert.equal(response.statusCode, 400);
    assert.deepEqual(response.json(), {
      error: {
        code: "validation_error",
        message: FROM_ACTIONS.invalid,
        fields: {
          nombre: [FROM_ACTIONS.nombre],
          email: [FROM_ACTIONS.email],
          telefono: [FROM_ACTIONS.telefono],
          fecha: [FROM_ACTIONS.fecha],
        },
      },
    });
  });

  test("boletín: un correo que no vale da el mensaje de actions.ts, con el mensaje general", async () => {
    const response = await postForm(t, "subscribe", subscribePayload({ email: "hola" }));
    assert.equal(response.statusCode, 400);
    assert.deepEqual(response.json(), {
      error: { code: "validation_error", message: FROM_ACTIONS.invalid, fields: { email: [FROM_ACTIONS.email] } },
    });
  });

  test("los mensajes de éxito de contacto, propuesta y boletín son los de actions.ts", async () => {
    const contact = await postForm(t, "contact", contactPayload());
    assert.equal(contact.statusCode, 200);
    assert.deepEqual(contact.json(), { ok: true, message: FROM_ACTIONS.contactOk });

    const booking = await postForm(t, "booking", bookingPayload());
    assert.equal(booking.statusCode, 200);
    assert.deepEqual(booking.json(), { ok: true, message: FROM_ACTIONS.bookingOk });

    const subscribe = await postForm(t, "subscribe", subscribePayload());
    assert.equal(subscribe.statusCode, 200);
    assert.deepEqual(subscribe.json(), { ok: true, message: FROM_ACTIONS.subscribeOk });
  });

  test("el mensaje general es el mismo en los tres formularios, también si el cuerpo no es un objeto", async () => {
    for (const form of ["subscribe", "contact", "booking"] as const) {
      for (const payload of [{}, [1, 2]]) {
        const response = await postForm(t, form, payload);
        assert.equal(response.statusCode, 400, form);
        const body = response.json() as ErrorBody;
        assert.equal(body.error.code, "validation_error", form);
        assert.equal(body.error.message, FROM_ACTIONS.invalid, form);
      }
    }
  });
});
