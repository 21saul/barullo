// Protecciones de los formularios: campo trampa (criterio 4), límite de envíos y tamaño del cuerpo (criterio 5), la IP
// nunca en claro (criterio 7) y nada personal en el registro.
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, describe, test } from "node:test";
import { sqliteFilePath } from "../../src/db/index.ts";
import { ipHash } from "../../src/modules/inbox/ip-hash.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";
import {
  bookingPayload,
  contactPayload,
  expectedIpHash,
  FORM_INVALID,
  payloadFor,
  postForm,
  SUCCESS,
  uniqueEmail,
  type FormName,
} from "./helpers.ts";

const FORMS: readonly FormName[] = ["subscribe", "contact", "booking"];
const RATE_LIMITED = { error: { code: "rate_limited", message: "Demasiados intentos. Prueba de nuevo en un rato." } };
const TOO_LARGE = { error: { code: "payload_too_large", message: "El envío es demasiado grande." } };
const BODY_LIMIT = 32 * 1024;

/** Cuántas filas tiene cada tabla del buzón. */
async function counts(t: TestApp): Promise<{ subscribers: number; messages: number; bookings: number }> {
  return {
    subscribers: await t.db.subscriber.count(),
    messages: await t.db.contactMessage.count(),
    bookings: await t.db.bookingRequest.count(),
  };
}

/** El JSON con todo lo que no es ASCII escapado como `\uXXXX`, como lo mandan algunos clientes. */
function escapeNonAscii(json: string): string {
  return json.replace(/[\u0080-￿]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`);
}

/** Un cuerpo de exactamente `bytes` bytes: un envío válido más un campo `relleno` que el formulario no admite. */
function paddedPayload(form: FormName, bytes: number): Record<string, unknown> {
  const base = { ...payloadFor(form), relleno: "" };
  const missing = bytes - Buffer.byteLength(JSON.stringify(base));
  const payload = { ...base, relleno: "x".repeat(missing) };
  assert.equal(Buffer.byteLength(JSON.stringify(payload)), bytes);
  return payload;
}

describe("criterio 4: campo trampa", () => {
  let t: TestApp;

  before(async () => {
    t = await createTestApp();
  });
  after(async () => {
    await t.close();
  });

  test("criterio 4: con el campo trampa relleno, contacto y propuesta responden con el mismo éxito y se guardan como spam", async () => {
    const contact = contactPayload({ website: "https://spam.example" });
    const contactResponse = await postForm(t, "contact", contact);
    assert.equal(contactResponse.statusCode, 200);
    assert.deepEqual(contactResponse.json(), { ok: true, message: SUCCESS.contact });
    const message = await t.db.contactMessage.findFirstOrThrow({ where: { email: String(contact["email"]) } });
    assert.equal(message.status, "spam");

    const booking = bookingPayload({ website: "https://spam.example" });
    const bookingResponse = await postForm(t, "booking", booking);
    assert.equal(bookingResponse.statusCode, 200);
    assert.deepEqual(bookingResponse.json(), { ok: true, message: SUCCESS.booking });
    const request = await t.db.bookingRequest.findFirstOrThrow({ where: { email: String(booking["email"]) } });
    assert.equal(request.status, "spam");
  });

  test("criterio 4: con el campo trampa relleno, el boletín responde con el mismo éxito y no guarda nada, ni reactiva una baja", async () => {
    const email = uniqueEmail();
    const response = await postForm(t, "subscribe", { email, website: "algo" });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { ok: true, message: SUCCESS.subscribe });
    assert.equal(await t.db.subscriber.count({ where: { email } }), 0);

    const gone = uniqueEmail();
    assert.equal((await postForm(t, "subscribe", { email: gone })).statusCode, 200);
    const before = await t.db.subscriber.update({ where: { email: gone }, data: { status: "baja" } });
    const again = await postForm(t, "subscribe", { email: gone, website: "algo" });
    assert.equal(again.statusCode, 200);
    assert.deepEqual(await t.db.subscriber.findUniqueOrThrow({ where: { email: gone } }), before);
  });

  test("el campo trampa vacío, con espacios o null no es spam; con 200 caracteres es spam y con 201 se rechaza como cualquier validación", async () => {
    for (const website of ["", "   ", null]) {
      const contact = contactPayload({ website });
      assert.equal((await postForm(t, "contact", contact)).statusCode, 200);
      const row = await t.db.contactMessage.findFirstOrThrow({ where: { email: String(contact["email"]) } });
      assert.equal(row.status, "nuevo", JSON.stringify(website));
    }

    const longest = bookingPayload({ website: "w".repeat(200) });
    assert.equal((await postForm(t, "booking", longest)).statusCode, 200);
    const spam = await t.db.bookingRequest.findFirstOrThrow({ where: { email: String(longest["email"]) } });
    assert.equal(spam.status, "spam");

    for (const form of FORMS) {
      const before = await counts(t);
      const response = await postForm(t, form, payloadFor(form, { website: "w".repeat(201) }));
      assert.equal(response.statusCode, 400, form);
      assert.deepEqual(response.json(), {
        error: { code: "validation_error", message: FORM_INVALID, fields: { website: ["Como mucho 200 caracteres."] } },
      });
      assert.deepEqual(await counts(t), before, `${form}: no se guarda nada`);
    }
  });
});

describe("criterio 5: límite de envíos y tamaño del cuerpo", () => {
  let t: TestApp;

  before(async () => {
    t = await createTestApp();
  });
  after(async () => {
    await t.close();
  });

  test("criterio 5: el sexto envío en 10 minutos desde una misma IP da 429 y no se guarda; desde otra IP, sí entra", async () => {
    for (const [index, form] of FORMS.entries()) {
      const ip = `203.0.113.${index + 1}`;
      for (let i = 0; i < 5; i++) {
        const response = await postForm(t, form, payloadFor(form), { ip });
        assert.equal(response.statusCode, 200, `${form}: envío ${i + 1}`);
      }
      const before = await counts(t);
      const sixth = await postForm(t, form, payloadFor(form), { ip });
      assert.equal(sixth.statusCode, 429, form);
      assert.deepEqual(sixth.json(), RATE_LIMITED);
      assert.ok(sixth.headers["retry-after"] !== undefined, "dice cuándo volver a intentarlo");
      assert.deepEqual(await counts(t), before, `${form}: el sexto no se guarda`);

      const otherIp = await postForm(t, form, payloadFor(form), { ip: `203.0.113.${index + 101}` });
      assert.equal(otherIp.statusCode, 200, `${form}: otra IP no está limitada`);
    }
  });

  test("criterio 5: un cuerpo de 32 KiB más un byte da 413 y no se guarda; uno de 32 KiB justos pasa el límite y llega a validarse", async () => {
    for (const form of FORMS) {
      const before = await counts(t);
      const exact = await postForm(t, form, paddedPayload(form, BODY_LIMIT));
      assert.equal(exact.statusCode, 400, `${form}: 32 768 bytes pasan el límite (y el campo de más no valida)`);

      const over = await postForm(t, form, paddedPayload(form, BODY_LIMIT + 1));
      assert.equal(over.statusCode, 413, `${form}: 32 769 bytes`);
      assert.deepEqual(over.json(), TOO_LARGE);

      const huge = await postForm(t, form, payloadFor(form, { mensaje: "m".repeat(33 * 1024) }));
      assert.equal(huge.statusCode, 413, `${form}: 33 KiB, muy por debajo del límite general de 1 MiB`);
      assert.deepEqual(await counts(t), before, `${form}: no se guarda nada`);
    }
  });

  test("un mensaje válido de 5000 caracteres de 3 bytes (日) entra, y también con todo lo que no es ASCII escapado como \\uXXXX", async () => {
    const mensaje = "日".repeat(5000);
    for (const form of ["contact", "booking"] as const) {
      const raw = payloadFor(form, { mensaje });
      assert.ok(Buffer.byteLength(JSON.stringify(raw)) > 15_000, "en UTF-8, 3 bytes por carácter");
      assert.equal((await postForm(t, form, raw)).statusCode, 200, `${form}: en UTF-8`);

      const escapedPayload = payloadFor(form, { mensaje });
      const escaped = escapeNonAscii(JSON.stringify(escapedPayload));
      assert.ok(!/[^\x00-\x7f]/.test(escaped), "no queda nada sin escapar");
      assert.ok(Buffer.byteLength(escaped) > 30_000, "6 bytes por carácter: con el límite de 16 KiB daba 413");
      const response = await postForm(t, form, escaped, { contentType: "application/json" });
      assert.equal(response.statusCode, 200, `${form}: escapado como \\uXXXX`);

      for (const payload of [raw, escapedPayload]) {
        const where = { email: String(payload["email"]) };
        const row =
          form === "contact"
            ? await t.db.contactMessage.findFirstOrThrow({ where })
            : await t.db.bookingRequest.findFirstOrThrow({ where });
        assert.equal(row.message, mensaje, `${form}: el mensaje se guarda entero`);
      }
    }
  });

  test("los formularios reciben JSON: un cuerpo de formulario HTML da 415", async () => {
    const response = await postForm(t, "contact", "nombre=Ana&email=ana%40ejemplo.es", {
      contentType: "application/x-www-form-urlencoded",
    });
    assert.equal(response.statusCode, 415);
    assert.deepEqual(response.json(), {
      error: { code: "unsupported_media_type", message: "Tipo de fichero no admitido." },
    });
  });
});

describe("criterio 7: la IP no se guarda en claro", () => {
  const ip = "198.51.100.77";

  test("criterio 7: la IP de la petición no aparece en ninguna columna de las tres tablas ni en el fichero de la base", async () => {
    const t = await createTestApp();
    try {
      for (const form of FORMS) assert.equal((await postForm(t, form, payloadFor(form), { ip })).statusCode, 200);
      assert.equal((await postForm(t, "contact", contactPayload({ website: "x" }), { ip })).statusCode, 200);
      assert.equal((await postForm(t, "booking", bookingPayload({ website: "x" }), { ip })).statusCode, 200);

      const rows: Record<string, unknown>[] = [
        ...(await t.db.subscriber.findMany()),
        ...(await t.db.contactMessage.findMany()),
        ...(await t.db.bookingRequest.findMany()),
      ];
      assert.equal(rows.length, 5);
      for (const row of rows) {
        for (const [column, value] of Object.entries(row)) {
          const text = value instanceof Date ? value.toISOString() : String(value);
          assert.ok(!text.includes(ip), `${column} contiene la IP en claro`);
        }
        assert.equal(row["ipHash"], expectedIpHash("test-secret", ip), "lo que se guarda es su huella");
      }

      // Ni en los ficheros de la base (ni en el diario WAL, que tiene lo último escrito).
      const file = sqliteFilePath(t.config.databaseUrl);
      for (const path of [file, `${file}-wal`]) {
        if (!fs.existsSync(path)) continue;
        assert.equal(fs.readFileSync(path).includes(Buffer.from(ip, "utf8")), false, `${path} contiene la IP`);
      }
    } finally {
      await t.close();
    }
  });

  test("criterio 7: ipHash es el HMAC-SHA-256 de la IP en hexadecimal (64 caracteres) y cambia con el secreto", async () => {
    const hash = ipHash("secreto-a", ip);
    assert.match(hash, /^[0-9a-f]{64}$/);
    assert.equal(hash, expectedIpHash("secreto-a", ip));
    assert.equal(ipHash("secreto-a", ip), hash, "la misma IP con el mismo secreto da la misma huella");
    assert.notEqual(ipHash("secreto-b", ip), hash, "con otro secreto, otra huella");
    assert.notEqual(ipHash("secreto-a", "198.51.100.78"), hash, "con otra IP, otra huella");

    const other = await createTestApp({ env: { IP_HASH_SECRET: "otro-secreto-de-prueba" } });
    try {
      const contact = contactPayload();
      assert.equal((await postForm(other, "contact", contact, { ip })).statusCode, 200);
      const row = await other.db.contactMessage.findFirstOrThrow({ where: { email: String(contact["email"]) } });
      assert.match(row.ipHash ?? "", /^[0-9a-f]{64}$/);
      assert.equal(row.ipHash, expectedIpHash("otro-secreto-de-prueba", ip));
      assert.notEqual(row.ipHash, expectedIpHash("test-secret", ip), "el secreto de IP_HASH_SECRET cambia la huella guardada");
    } finally {
      await other.close();
    }
  });
});

describe("registro de los formularios", () => {
  test("ni los envíos válidos, ni los que no validan, ni los de spam escriben en el registro correos, nombres, mensajes, teléfonos ni la IP", async () => {
    const lines: string[] = [];
    const t = await createTestApp({ env: { LOG_LEVEL: "trace" }, logStream: { write: (line) => lines.push(line) } });
    const ip = "198.51.100.99";
    const email = "registro-secreto@ejemplo.es";
    const secrets = [email, "Nombre Secreto", "Mensaje secreto del registro", "699 888 777", "fuente-secreta", "trampa-secreta", ip];
    try {
      const person = { nombre: "Nombre Secreto", email, mensaje: "Mensaje secreto del registro" };
      const contact = { ...person, asunto: "Prensa" };
      const booking = { ...person, telefono: "699 888 777", fecha: "2026-12-12", personas: 4, tipo: "Cena" };
      const responses = [
        await postForm(t, "subscribe", { email, source: "fuente-secreta" }, { ip }),
        await postForm(t, "contact", contact, { ip }),
        await postForm(t, "booking", booking, { ip }),
        await postForm(t, "contact", { ...contact, email: "registro-secreto@", nombre: "N" }, { ip }),
        await postForm(t, "booking", { ...booking, website: "trampa-secreta" }, { ip }),
      ];
      assert.deepEqual(
        responses.map((response) => response.statusCode),
        [200, 200, 200, 400, 200],
      );
    } finally {
      await t.close();
    }
    const log = lines.join("");
    assert.match(log, /\/api\/v1\/contact/, "las peticiones sí se registran");
    for (const secret of secrets) assert.ok(!log.includes(secret), `el registro contiene ${secret}`);
  });
});
