import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { idParams, isoInstant, MAX_INT, noContent, zId, zIdParam, zInteger, zSwitch } from "../../src/lib/schemas.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";

const ID = "Tiene que ser un identificador: un número entero positivo.";

function messagesOf(schema: z.ZodType, value: unknown): string[] {
  const result = schema.safeParse(value);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
}

describe("piezas de esquema compartidas", () => {
  test("zId: entero de 1 a MAX_INT en un cuerpo, con un solo mensaje", () => {
    assert.equal(zId().parse(1), 1);
    assert.equal(zId().parse(MAX_INT), MAX_INT);
    for (const bad of [0, -1, 1.5, MAX_INT + 1, "5", null]) assert.deepEqual(messagesOf(zId(), bad), [ID], String(bad));
  });

  test("zIdParam: solo dígitos, de 1 a MAX_INT, y sale como número", () => {
    assert.equal(zIdParam().parse("12"), 12);
    assert.equal(zIdParam().parse("0042"), 42);
    assert.equal(zIdParam().parse(String(MAX_INT)), MAX_INT);
    for (const bad of ["0", "-1", "1.5", "1e3", " 7", "7 ", "abc", "", "2147483648", "0x10", "+5", "9".repeat(400)]) {
      assert.deepEqual(messagesOf(zIdParam(), bad), [ID], bad);
    }
    assert.deepEqual(idParams.parse({ id: "7" }), { id: 7 });
  });

  test("zInteger: de 0 a MAX_INT por defecto, o el rango pedido, con su mensaje", () => {
    assert.equal(zInteger().parse(0), 0);
    assert.deepEqual(messagesOf(zInteger(), -1), [`Tiene que ser un número entero de 0 a ${MAX_INT}.`]);
    assert.deepEqual(messagesOf(zInteger({ min: 1, max: 500 }), 501), ["Tiene que ser un número entero de 1 a 500."]);
    assert.deepEqual(messagesOf(zInteger({ min: 1, max: 500 }), 2.5), ["Tiene que ser un número entero de 1 a 500."]);
    assert.deepEqual(messagesOf(zInteger({ min: 1, max: 500 }), "3"), ["Tiene que ser un número entero de 1 a 500."]);
  });

  test("zSwitch: \"1\" o \"0\", y sale como boolean", () => {
    assert.equal(zSwitch().parse("1"), true);
    assert.equal(zSwitch().parse("0"), false);
    for (const bad of ["true", "si", 1]) assert.deepEqual(messagesOf(zSwitch(), bad), ["Tiene que ser 1 o 0."]);
  });

  test("noContent e isoInstant", () => {
    assert.equal(noContent.parse(null), null);
    assert.equal(isoInstant.parse("2026-11-24T10:00:00.000Z"), "2026-11-24T10:00:00.000Z");
  });
});

describe("las piezas compartidas en una ruta de verdad y en /docs", () => {
  let t: TestApp;

  before(async () => {
    t = await createTestApp();
    const app = t.app.withTypeProvider<ZodTypeProvider>();
    app.get(
      "/prueba/ids/:id",
      { schema: { params: idParams, querystring: z.object({ activo: zSwitch().optional(), desde: zIdParam().optional() }) } },
      async (request) => ({ id: request.params.id, activo: request.query.activo ?? null, desde: request.query.desde ?? null }),
    );
    app.post(
      "/prueba/ids",
      { schema: { body: z.object({ id: zId(), cantidad: zInteger({ min: 1, max: 10 }) }) } },
      async (request) => request.body,
    );
    app.delete("/prueba/ids/:id", { schema: { params: idParams, response: { 204: noContent } } }, async (_r, reply) =>
      reply.status(204).send(null),
    );
  });

  after(async () => {
    await t.close();
  });

  test("validan y convierten por HTTP con sus mensajes", async () => {
    const ok = await t.app.inject({ method: "GET", url: "/prueba/ids/12?activo=1&desde=3" });
    assert.deepEqual(ok.json(), { id: 12, activo: true, desde: 3 });
    const badId = await t.app.inject({ method: "GET", url: "/prueba/ids/abc" });
    assert.equal(badId.statusCode, 400);
    assert.deepEqual((badId.json() as { error: { fields: object } }).error.fields, { id: [ID] });
    const badSwitch = await t.app.inject({ method: "GET", url: "/prueba/ids/1?activo=si" });
    assert.deepEqual((badSwitch.json() as { error: { fields: object } }).error.fields, { activo: ["Tiene que ser 1 o 0."] });
    const deleted = await t.app.inject({ method: "DELETE", url: "/prueba/ids/1" });
    assert.equal(deleted.statusCode, 204);
  });

  test("se documentan bien en /docs/json, también los que llevan transform", async () => {
    const response = await t.app.inject({ method: "GET", url: "/docs/json" });
    assert.equal(response.statusCode, 200);
    const document = response.json() as {
      paths: Record<string, Record<string, { parameters?: { name: string; schema: Record<string, unknown> }[]; requestBody?: { content: Record<string, { schema: { properties: Record<string, Record<string, unknown>> } }> }; responses: Record<string, unknown> }>>;
    };
    const get = document.paths["/prueba/ids/{id}"]?.["get"];
    const param = (name: string) => get?.parameters?.find((p) => p.name === name)?.schema;
    assert.equal(param("id")?.["type"], "string");
    assert.equal(param("id")?.["pattern"], "^\\d+$");
    assert.deepEqual([...((param("activo")?.["enum"] as string[] | undefined) ?? [])].sort(), ["0", "1"]);
    const body = document.paths["/prueba/ids"]?.["post"]?.requestBody?.content["application/json"]?.schema.properties;
    assert.equal(body?.["id"]?.["maximum"], MAX_INT);
    assert.equal(body?.["cantidad"]?.["minimum"], 1);
    assert.ok(document.paths["/prueba/ids/{id}"]?.["delete"]?.responses["204"]);
  });
});
