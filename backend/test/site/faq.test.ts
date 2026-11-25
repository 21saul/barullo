import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { ADMIN_PREFIX, API_PREFIX } from "../../src/lib/http.ts";
import type { AdminFaqOut, PublicFaqOut } from "../../src/modules/site/faq.schemas.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";
import { authHeader } from "../helpers/auth.ts";
import { assertError, assertFieldError, FAQ_ENTRADAS, FAQ_PRIVADOS } from "./fixtures.ts";

const ENTRADAS = FAQ_ENTRADAS.map((entry) => ({ question: entry.q, answer: entry.a }));
const PRIVADOS = FAQ_PRIVADOS.map((entry) => ({ question: entry.q, answer: entry.a }));

describe("preguntas frecuentes", () => {
  let t: TestApp;
  let editor: { authorization: string };

  before(async () => {
    t = await createTestApp({ now: "2026-11-24T12:00:00Z" });
    editor = await authHeader(t, "editor");
  });
  after(async () => {
    await t.close();
  });

  function putGroup(group: string, items: unknown[]) {
    return t.app.inject({ method: "PUT", url: `${ADMIN_PREFIX}/faq/${group}`, headers: editor, payload: { items } });
  }
  function getPublic(query = "") {
    return t.app.inject({ method: "GET", url: `${API_PREFIX}/faq${query}` });
  }
  async function rowsOf(group: string) {
    return t.db.faq.findMany({ where: { group }, orderBy: [{ position: "asc" }, { id: "asc" }] });
  }

  test("sin preguntas, GET /faq devuelve una lista vacía", async () => {
    const response = await getPublic();
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { items: [] });
  });

  test("PUT /admin/faq/:group guarda el grupo en el orden recibido, con position 0, 1, 2…", async () => {
    const response = await putGroup("entradas", ENTRADAS);
    assert.equal(response.statusCode, 200, response.body);
    const items = response.json<{ items: AdminFaqOut[] }>().items;
    assert.deepEqual(
      items.map(({ group, question, answer, position }) => ({ group, question, answer, position })),
      ENTRADAS.map((entry, position) => ({ group: "entradas", ...entry, position })),
    );
    assert.ok(items.every((item) => Number.isInteger(item.id)));
    assert.deepEqual(
      (await rowsOf("entradas")).map(({ question, position }) => ({ question, position })),
      ENTRADAS.map((entry, position) => ({ question: entry.question, position })),
    );
  });

  test("GET /faq devuelve las preguntas por grupo (en el orden de FAQ_GROUPS) y, dentro de cada uno, por posición", async () => {
    // Se guarda primero propon y después entradas: el orden de salida no depende del de escritura.
    await putGroup("propon", PRIVADOS);
    await putGroup("entradas", [...ENTRADAS].reverse());
    const response = await getPublic();
    assert.equal(response.statusCode, 200, response.body);
    assert.deepEqual(response.json<{ items: PublicFaqOut[] }>().items, [
      ...[...ENTRADAS].reverse().map((entry) => ({ group: "entradas", ...entry })),
      ...PRIVADOS.map((entry) => ({ group: "propon", ...entry })),
    ]);
  });

  test("GET /faq?group= devuelve solo ese grupo; un grupo que no existe da 400", async () => {
    await putGroup("entradas", ENTRADAS);
    await putGroup("propon", PRIVADOS);
    const propon = await getPublic("?group=propon");
    assert.deepEqual(propon.json(), { items: PRIVADOS.map((entry) => ({ group: "propon", ...entry })) });
    const entradas = await getPublic("?group=entradas");
    assert.equal(entradas.json<{ items: PublicFaqOut[] }>().items.length, ENTRADAS.length);
    assertFieldError(await getPublic("?group=privados"), "group");
  });

  test("GET /admin/faq devuelve todas las preguntas con su id y su posición", async () => {
    await putGroup("entradas", ENTRADAS);
    await putGroup("propon", PRIVADOS);
    const response = await t.app.inject({ method: "GET", url: `${ADMIN_PREFIX}/faq`, headers: editor });
    assert.equal(response.statusCode, 200, response.body);
    const items = response.json<{ items: AdminFaqOut[] }>().items;
    assert.deepEqual(
      items.map(({ group, position }) => ({ group, position })),
      [
        ...ENTRADAS.map((_entry, position) => ({ group: "entradas", position })),
        ...PRIVADOS.map((_entry, position) => ({ group: "propon", position })),
      ],
    );
    const ids = await t.db.faq.findMany({ select: { id: true }, orderBy: { id: "asc" } });
    assert.deepEqual(
      items.map((item) => item.id).sort((a, b) => a - b),
      ids.map((row) => row.id),
    );
  });

  test("criterio 3: sustituir un grupo de FAQ es atómico; si una pregunta no valida, no cambia nada", async () => {
    await putGroup("entradas", ENTRADAS);
    const before = await rowsOf("entradas");

    const response = await putGroup("entradas", [
      { question: "¿Hay guardarropa?", answer: "Sí, por 2 € por prenda." },
      { question: "   ", answer: "Sin pregunta." },
    ]);
    assertFieldError(response, "items.1.question", "No puede estar vacío.");
    assert.deepEqual(await rowsOf("entradas"), before, "el grupo sigue intacto");

    const noAnswer = await putGroup("entradas", [{ question: "¿Se puede pagar con tarjeta?" }]);
    assertFieldError(noAnswer, "items.0.answer");
    const tooMany = Array.from({ length: 51 }, (_value, index) => ({ question: `Pregunta ${index}`, answer: "Respuesta." }));
    assertFieldError(await putGroup("entradas", tooMany), "items", "Como mucho 50 preguntas.");
    assert.deepEqual(await rowsOf("entradas"), before, "el grupo sigue intacto");
  });

  test("sustituir un grupo no toca el otro, y con una lista vacía el grupo queda vacío", async () => {
    await putGroup("entradas", ENTRADAS);
    await putGroup("propon", PRIVADOS);
    const cleared = await putGroup("propon", []);
    assert.equal(cleared.statusCode, 200);
    assert.deepEqual(cleared.json(), { items: [] });
    assert.equal((await rowsOf("propon")).length, 0);
    assert.equal((await rowsOf("entradas")).length, ENTRADAS.length);
  });

  test("un grupo desconocido da 404 al sustituirlo y no se guarda nada", async () => {
    const before = await t.db.faq.count();
    assertError(await putGroup("privados", PRIVADOS), 404, "not_found", "Ese grupo de preguntas no existe.");
    assert.equal(await t.db.faq.count(), before);
  });
});
