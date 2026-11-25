// El lector propio de application/json (src/app.ts): cuerpo vacío, UTF-8, protección de __proto__ y límites.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { ADMIN_PREFIX } from "../../src/lib/http.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";

const JSON_TYPE = { "content-type": "application/json" };
const NOT_UTF8 =
  "El cuerpo no está en UTF-8. Si lo escribes en la consola de Windows, mándalo desde un fichero guardado en UTF-8.";

describe("el cuerpo JSON", () => {
  let t: TestApp;
  /** Cuántas veces ha llegado una petición al manejador de /prueba/eco. */
  let echoed = 0;

  before(async () => {
    t = await createTestApp();
    const app = t.app.withTypeProvider<ZodTypeProvider>();
    app.post("/prueba/sin-cuerpo", async (request) => ({ cuerpo: request.body === undefined ? "ninguno" : "alguno" }));
    app.delete("/prueba/sin-cuerpo", async () => ({ borrado: true }));
    app.post("/prueba/eco", { schema: { body: z.object({ texto: z.string() }) } }, async (request) => {
      echoed++;
      return { texto: request.body.texto };
    });
    app.post("/prueba/limite-propio", { bodyLimit: 64 }, async () => ({ ok: true }));
  });

  after(async () => {
    await t.close();
  });

  test("un cuerpo vacío con content-type: application/json en una ruta sin cuerpo se ejecuta, igual que sin la cabecera", async () => {
    for (const headers of [JSON_TYPE, {}]) {
      const post = await t.app.inject({ method: "POST", url: "/prueba/sin-cuerpo", headers });
      assert.equal(post.statusCode, 200);
      assert.deepEqual(post.json(), { cuerpo: "ninguno" });
      const remove = await t.app.inject({ method: "DELETE", url: "/prueba/sin-cuerpo", headers });
      assert.equal(remove.statusCode, 200);
    }
  });

  test("cerrar sesión sin sesión, con la cabecera y sin cuerpo, da 401 y no 400", async () => {
    const response = await t.app.inject({ method: "POST", url: `${ADMIN_PREFIX}/auth/logout`, headers: JSON_TYPE });
    assert.equal(response.statusCode, 401);
    assert.equal((response.json() as { error: { code: string } }).error.code, "unauthorized");
  });

  test("el byte B7 suelto dentro de una cadena da 400 con el mensaje de UTF-8, sin llegar al manejador", async () => {
    const before = echoed;
    const payload = Buffer.concat([Buffer.from('{"texto":"Barullo '), Buffer.from([0xb7]), Buffer.from(' Vigo"}')]);
    const response = await t.app.inject({ method: "POST", url: "/prueba/eco", headers: JSON_TYPE, payload });
    assert.equal(response.statusCode, 400);
    assert.deepEqual(response.json(), { error: { code: "validation_error", message: NOT_UTF8 } });
    assert.equal(echoed, before, "el manejador no se ejecuta");
  });

  test("UTF-8 válido con «·», «ë» y un emoji llega intacto (también con ; charset=utf-8)", async () => {
    const texto = "Barullo · Nëro 🎧";
    for (const contentType of ["application/json", "application/json; charset=utf-8"]) {
      const response = await t.app.inject({
        method: "POST",
        url: "/prueba/eco",
        headers: { "content-type": contentType },
        payload: Buffer.from(JSON.stringify({ texto }), "utf8"),
      });
      assert.equal(response.statusCode, 200, contentType);
      assert.deepEqual(response.json(), { texto });
    }
  });

  test("{\"__proto__\":{\"x\":1}} y {\"constructor\":{\"prototype\":…}} dan 400, sin llegar al manejador", async () => {
    const before = echoed;
    // Con `texto` válido, sin la protección pasarían la validación: el 400 solo puede venir del lector.
    for (const payload of [
      '{"__proto__":{"x":1}}',
      '{"texto":"a","__proto__":{"x":1}}',
      '{"texto":"a","constructor":{"prototype":{"x":1}}}',
    ]) {
      const response = await t.app.inject({ method: "POST", url: "/prueba/eco", headers: JSON_TYPE, payload });
      assert.equal(response.statusCode, 400, payload);
      assert.deepEqual(response.json(), { error: { code: "validation_error", message: "La petición no se entiende." } });
    }
    assert.equal(echoed, before);
  });

  test("un JSON mal formado da 400 «La petición no se entiende.»", async () => {
    const response = await t.app.inject({ method: "POST", url: "/prueba/eco", headers: JSON_TYPE, payload: '{"texto": ' });
    assert.equal(response.statusCode, 400);
    assert.deepEqual(response.json(), { error: { code: "validation_error", message: "La petición no se entiende." } });
  });

  test("un cuerpo por encima del límite general (1 MiB) o del de la ruta da 413", async () => {
    const big = await t.app.inject({
      method: "POST",
      url: "/prueba/eco",
      headers: JSON_TYPE,
      payload: JSON.stringify({ texto: "x".repeat(1024 * 1024) }),
    });
    assert.equal(big.statusCode, 413);
    assert.deepEqual(big.json(), { error: { code: "payload_too_large", message: "El envío es demasiado grande." } });

    const overRoute = await t.app.inject({
      method: "POST",
      url: "/prueba/limite-propio",
      headers: JSON_TYPE,
      payload: JSON.stringify({ texto: "x".repeat(100) }),
    });
    assert.equal(overRoute.statusCode, 413);
  });

  test("un cuerpo vacío en una ruta que sí exige cuerpo da 400 de validación con sus campos", async () => {
    const before = echoed;
    const response = await t.app.inject({ method: "POST", url: "/prueba/eco", headers: JSON_TYPE });
    assert.equal(response.statusCode, 400);
    const body = response.json() as { error: { code: string; message: string; fields: Record<string, string[]> } };
    assert.equal(body.error.code, "validation_error");
    assert.equal(body.error.message, "Revisa los campos marcados.");
    assert.ok(Object.keys(body.error.fields).length > 0, "dice qué falta");
    assert.equal(echoed, before);
  });
});
