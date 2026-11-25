import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { ADMIN_PREFIX, API_PREFIX } from "../../src/lib/http.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";

const WEB = "https://barullo.es";
const OTHER = "https://otro-sitio.example";

describe("cabeceras", () => {
  let t: TestApp;

  before(async () => {
    t = await createTestApp();
  });

  after(async () => {
    await t.close();
  });

  test("las cabeceras de seguridad (helmet) están en una respuesta normal", async () => {
    const { headers } = await t.app.inject({ method: "GET", url: "/health" });
    assert.match(String(headers["content-security-policy"]), /default-src 'self'/);
    assert.equal(headers["x-content-type-options"], "nosniff");
    assert.equal(headers["x-frame-options"], "SAMEORIGIN");
    assert.equal(headers["referrer-policy"], "no-referrer");
    assert.equal(headers["cross-origin-opener-policy"], "same-origin");
    assert.match(String(headers["strict-transport-security"]), /max-age=/);
    assert.equal(headers["x-powered-by"], undefined);
  });

  test("sin CORS_ORIGINS, ningún origen recibe access-control-allow-origin, ni en una petición ni en una previa", async () => {
    const simple = await t.app.inject({ method: "GET", url: "/health", headers: { origin: WEB } });
    assert.equal(simple.headers["access-control-allow-origin"], undefined);
    const preflight = await t.app.inject({
      method: "OPTIONS",
      url: "/health",
      headers: { origin: WEB, "access-control-request-method": "GET" },
    });
    assert.equal(preflight.headers["access-control-allow-origin"], undefined);
    assert.equal(preflight.statusCode, 404);
  });

  test("una ruta bajo ADMIN_PREFIX lleva cache-control: no-store aunque dé 404; fuera de ella, no", async () => {
    // Rutas que ningún módulo va a registrar: una que exista daría 401 (la guarda de sesión va antes), no 404.
    for (const url of [ADMIN_PREFIX, `${ADMIN_PREFIX}/no-existe`, `${ADMIN_PREFIX}/no-existe-nunca?page=2`]) {
      const response = await t.app.inject({ method: "GET", url });
      assert.equal(response.statusCode, 404, url);
      assert.equal(response.headers["cache-control"], "no-store", url);
    }
    for (const url of ["/health", `${API_PREFIX}/no-existe`, `${ADMIN_PREFIX}istracion`]) {
      const response = await t.app.inject({ method: "GET", url });
      assert.notEqual(response.headers["cache-control"], "no-store", url);
    }
  });
});

describe("CORS con un origen configurado", () => {
  let t: TestApp;

  before(async () => {
    t = await createTestApp({ env: { CORS_ORIGINS: WEB } });
  });

  after(async () => {
    await t.close();
  });

  test("ese origen recibe access-control-allow-origin y otro no", async () => {
    const allowed = await t.app.inject({ method: "GET", url: "/health", headers: { origin: WEB } });
    assert.equal(allowed.headers["access-control-allow-origin"], WEB);
    assert.equal(allowed.headers["access-control-allow-credentials"], undefined);
    const other = await t.app.inject({ method: "GET", url: "/health", headers: { origin: OTHER } });
    assert.equal(other.headers["access-control-allow-origin"], undefined);
  });

  test("la petición previa de ese origen recibe los métodos y las cabeceras permitidos, sin credenciales", async () => {
    const preflight = await t.app.inject({
      method: "OPTIONS",
      url: `${API_PREFIX}/contact`,
      headers: {
        origin: WEB,
        "access-control-request-method": "POST",
        "access-control-request-headers": "content-type",
      },
    });
    assert.equal(preflight.statusCode, 204);
    assert.equal(preflight.headers["access-control-allow-origin"], WEB);
    assert.equal(preflight.headers["access-control-allow-methods"], "GET, POST, PUT, PATCH, DELETE");
    assert.equal(preflight.headers["access-control-allow-headers"], "content-type, authorization");
    assert.equal(preflight.headers["access-control-allow-credentials"], undefined);
  });
});
