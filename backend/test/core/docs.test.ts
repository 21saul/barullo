import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import packageJson from "../../package.json" with { type: "json" };
import { createTestApp, type TestApp } from "../helpers/app.ts";

type OpenApiDocument = {
  openapi: string;
  info: { title: string; version: string; description?: string };
  paths: Record<string, Record<string, { tags?: string[]; summary?: string }>>;
  components: { securitySchemes: Record<string, unknown> };
};

describe("documentación (/docs)", () => {
  let t: TestApp;

  before(async () => {
    t = await createTestApp();
  });

  after(async () => {
    await t.close();
  });

  test("/docs responde con la página HTML de Swagger UI y sus ficheros", async () => {
    const page = await t.app.inject({ method: "GET", url: "/docs" });
    assert.equal(page.statusCode, 200);
    assert.match(String(page.headers["content-type"]), /^text\/html/);
    assert.match(page.body, /swagger-ui/);

    const bundle = await t.app.inject({ method: "GET", url: "/docs/static/swagger-ui-bundle.js" });
    assert.equal(bundle.statusCode, 200);
    assert.match(String(bundle.headers["content-type"]), /javascript/);
  });

  test("el documento OpenAPI (/docs/json) incluye /health, sus etiquetas y el esquema bearerAuth", async () => {
    const response = await t.app.inject({ method: "GET", url: "/docs/json" });
    assert.equal(response.statusCode, 200);
    const document = response.json() as OpenApiDocument;
    assert.match(document.openapi, /^3\./);
    assert.equal(document.info.title, "Barullo API");
    assert.equal(document.info.version, packageJson.version);
    assert.deepEqual(document.paths["/health"]?.["get"]?.tags, ["Salud"]);
    assert.ok(document.paths["/health/ready"]?.["get"]?.summary);
    assert.deepEqual(document.components.securitySchemes["bearerAuth"], { type: "http", scheme: "bearer" });
    assert.ok(!Object.keys(document.paths).some((url) => url.startsWith("/docs")), "las rutas de /docs no se documentan");
  });

  test("el documento trae en info.description lo que no es un campo: sesión con Authorization: Bearer, errores, colecciones, fechas, PATCH, PUT de listas, textos e imágenes", async () => {
    const document = (await t.app.inject({ method: "GET", url: "/docs/json" })).json() as OpenApiDocument;
    const description = document.info.description ?? "";
    assert.match(description, /POST \/api\/v1\/admin\/auth\/login/);
    assert.match(description, /Authorization: Bearer <token>/);
    assert.match(description, /`editor` y `admin`/);
    assert.match(description, /\{ error: \{ code, message, fields\? \} \}/);
    for (const [code, status] of [
      ["validation_error", 400],
      ["unauthorized", 401],
      ["not_found", 404],
      ["rate_limited", 429],
      ["internal_error", 500],
    ] as const) {
      assert.ok(description.includes(`| \`${code}\` | ${status} |`), `falta ${code} en la tabla de errores`);
    }
    assert.match(description, /`total`, `page` y `pageSize`/);
    assert.match(description, /hora de `Europe\/Madrid`/, "la zona es la de config.siteTz");
    assert.match(description, /`null` lo vacía/);
    assert.match(description, /sus `id` cambian/);
    assert.match(description, /UTF-8/);
    assert.match(description, /\{ id, src, width, height, alt, focus \}/);
    const order = ["## Sesión", "## Errores", "## Colecciones", "## Fechas", "## Modificar", "## Sustituir una lista", "## Textos", "## Imágenes"];
    const positions = order.map((heading) => description.indexOf(heading));
    assert.ok(positions.every((position) => position >= 0), "están todos los apartados");
    assert.deepEqual([...positions].sort((a, b) => a - b), positions, "en este orden");
  });

  test("la zona de las fechas en la descripción es la de SITE_TZ", async () => {
    const other = await createTestApp({ env: { SITE_TZ: "Atlantic/Canary" } });
    try {
      const document = (await other.app.inject({ method: "GET", url: "/docs/json" })).json() as OpenApiDocument;
      assert.match(document.info.description ?? "", /hora de `Atlantic\/Canary`/);
    } finally {
      await other.close();
    }
  });

  test("Swagger UI convive con helmet: /docs lleva la política de helmet sin upgrade-insecure-requests y el resto, la de helmet entera", async () => {
    const docs = String((await t.app.inject({ method: "GET", url: "/docs" })).headers["content-security-policy"]);
    const health = String((await t.app.inject({ method: "GET", url: "/health" })).headers["content-security-policy"]);
    assert.match(health, /upgrade-insecure-requests/);
    assert.match(health, /script-src 'self'/);
    assert.doesNotMatch(docs, /upgrade-insecure-requests/);
    assert.equal(docs, health.replace(/;?upgrade-insecure-requests/, ""));
  });
});

describe("documentación desactivada", () => {
  test("con DOCS_ENABLED=0, /docs y /docs/json dan 404", async () => {
    const t = await createTestApp({ env: { DOCS_ENABLED: "0" } });
    try {
      for (const url of ["/docs", "/docs/json"]) {
        const response = await t.app.inject({ method: "GET", url });
        assert.equal(response.statusCode, 404, url);
        assert.deepEqual(response.json(), { error: { code: "not_found", message: "No existe." } });
      }
    } finally {
      await t.close();
    }
  });
});
