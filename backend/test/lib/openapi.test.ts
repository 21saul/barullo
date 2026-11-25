// Los validadores comunes van en los esquemas de las rutas de todos los módulos: tienen que validar por HTTP y
// dejarse documentar en /docs/json (si uno rompiera la conversión a JSON Schema, la documentación entera caería).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { zPassword } from "../../src/auth/passwords.ts";
import { zEventStatus } from "../../src/domain/lists.ts";
import { zDateTime, zDay, zMonthKey, zTime } from "../../src/lib/dates.ts";
import { mediaSchema } from "../../src/lib/media.ts";
import { listOf, pageOf, paginationQuery } from "../../src/lib/pagination.ts";
import { zEmail, zHref, zLong, zNullable, zParagraphs, zShort, zSlug, zUrl } from "../../src/lib/text.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";

type JsonSchema = { type?: string | string[]; properties?: Record<string, JsonSchema>; required?: string[]; [key: string]: unknown };
type OpenApiDocument = {
  paths: Record<string, Record<string, { requestBody?: { content: Record<string, { schema: JsonSchema }> }; parameters?: { name: string }[]; responses: Record<string, unknown> }>>;
};

const body = z.strictObject({
  title: zShort(),
  slug: zSlug(),
  tagline: zNullable(zShort()),
  description: zParagraphs(),
  bio: zLong(),
  ticketUrl: zNullable(zUrl()),
  href: zHref(),
  email: zEmail(),
  password: zPassword(),
  startsAt: zDateTime("Europe/Madrid"),
  day: zDay(),
  opens: zTime(),
  month: zMonthKey(),
  status: zEventStatus,
});

describe("los validadores comunes en una ruta de verdad", () => {
  let t: TestApp;

  before(async () => {
    t = await createTestApp();
    const app = t.app.withTypeProvider<ZodTypeProvider>();
    app.post(
      "/prueba/validadores",
      {
        schema: {
          tags: ["Pruebas"],
          summary: "Ruta de prueba con todos los validadores",
          body,
          querystring: paginationQuery,
          response: { 200: pageOf(z.object({ startsAt: z.string(), tagline: z.string().nullable() })) },
        },
      },
      async (request) => ({
        items: [{ startsAt: request.body.startsAt.toISOString(), tagline: request.body.tagline ?? null }],
        total: 1,
        page: request.query.page,
        pageSize: request.query.pageSize,
      }),
    );
    app.get("/prueba/imagenes", { schema: { response: { 200: listOf(mediaSchema) } } }, async () => ({ items: [] }));
  });
  after(async () => {
    await t.close();
  });

  test("validan y transforman por HTTP: la fecha sin zona sale en UTC, el texto vacío opcional como null, la página como número", async () => {
    const payload = {
      title: " Noche ",
      slug: "noche",
      tagline: "  ",
      description: ["Uno.", "Dos."],
      bio: "Bio",
      ticketUrl: null,
      href: "/agenda",
      email: "A@B.ES",
      password: "contraseña-larga",
      startsAt: "2025-11-07T23:59",
      day: "2026-11-27",
      opens: "23:59",
      month: "2026-11",
      status: "anunciado",
    };
    const response = await t.app.inject({ method: "POST", url: "/prueba/validadores?page=2", payload });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), {
      items: [{ startsAt: "2025-11-07T22:59:00.000Z", tagline: null }],
      total: 1,
      page: 2,
      pageSize: 20,
    });

    const bad = await t.app.inject({
      method: "POST",
      url: "/prueba/validadores",
      payload: { ...payload, title: "a\nb", startsAt: "2026-02-30T22:00", extra: 1 },
    });
    assert.equal(bad.statusCode, 400);
    const fields = (bad.json() as { error: { fields: Record<string, string[]> } }).error.fields;
    assert.deepEqual(fields["title"], ["Tiene que ser una sola línea."]);
    assert.ok(fields["startsAt"]?.[0]?.startsWith("No es una fecha y hora válida"));
    assert.ok(Object.keys(fields).some((key) => key === "_" || key === "extra"), "el campo de más se rechaza");
  });

  test("se documentan en /docs/json: tipos, límites, opcionales y los parámetros de paginación", async () => {
    const response = await t.app.inject({ method: "GET", url: "/docs/json" });
    assert.equal(response.statusCode, 200);
    const document = response.json() as OpenApiDocument;
    const operation = document.paths["/prueba/validadores"]?.["post"];
    const schema = operation?.requestBody?.content["application/json"]?.schema;
    assert.ok(schema?.properties, "el cuerpo está documentado");
    const properties = schema.properties;
    assert.equal(properties["title"]?.["maxLength"], 191);
    assert.equal(properties["slug"]?.["maxLength"], 100);
    assert.equal(properties["bio"]?.["maxLength"], 20000);
    assert.equal(properties["startsAt"]?.type, "string");
    assert.equal(properties["description"]?.type, "array");
    assert.deepEqual(properties["status"]?.["enum"], ["anunciado", "ultimas", "agotado", "cancelado", "gratis"]);
    assert.ok(!schema.required?.includes("tagline"), "lo que admite faltar no es obligatorio");
    assert.ok(!schema.required?.includes("ticketUrl"));
    assert.ok(schema.required?.includes("title"));
    assert.deepEqual(operation?.parameters?.map((parameter) => parameter.name).sort(), ["page", "pageSize"]);
    assert.ok(document.paths["/prueba/imagenes"]?.["get"]?.responses["200"]);
  });
});
