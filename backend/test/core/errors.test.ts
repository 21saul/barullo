import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { fieldErrorsOf } from "../../src/lib/error-handler.ts";
import { AppError, errors } from "../../src/lib/errors.ts";
import { errorResponses, errorSchema, publicCache } from "../../src/lib/http.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";

const THROWERS: Record<string, () => AppError> = {
  validation: () => errors.validation(),
  field: () => errors.field("email", "Escribe un correo válido."),
  unauthorized: () => errors.unauthorized(),
  forbidden: () => errors.forbidden(),
  notFound: () => errors.notFound(),
  conflict: () => errors.conflict("Ya hay una noche con ese slug."),
  payloadTooLarge: () => errors.payloadTooLarge(),
  unsupportedMediaType: () => errors.unsupportedMediaType(),
  rateLimited: () => errors.rateLimited(),
};

describe("respuestas de error", () => {
  let t: TestApp;

  before(async () => {
    t = await createTestApp();
    const app = t.app.withTypeProvider<ZodTypeProvider>();
    app.get("/prueba/errores/:tipo", async (request) => {
      const { tipo } = request.params as { tipo: string };
      const thrower = THROWERS[tipo];
      if (thrower === undefined) throw new Error(`tipo desconocido: ${tipo}`);
      throw thrower();
    });
    app.post(
      "/prueba/validacion",
      {
        schema: {
          body: z.object({
            name: z.string().min(2),
            email: z.email(),
            lineup: z.array(z.object({ name: z.string() })),
          }),
        },
      },
      async () => ({ ok: true }),
    );
    app.get(
      "/prueba/consulta",
      { schema: { querystring: z.object({ limit: z.coerce.number().int().min(1) }) } },
      async () => ({ ok: true }),
    );
    app.post(
      "/prueba/validacion-propia",
      {
        schema: { body: z.object({ email: z.email(), nombre: z.string().min(2) }) },
        attachValidation: true,
      },
      async (request) => {
        if (request.validationError) throw errors.validation("Mensaje propio.", fieldErrorsOf(request.validationError));
        return { ok: true };
      },
    );
    app.get("/prueba/secreto", async () => {
      throw new Error("secreto interno");
    });
    app.get("/prueba/estado/:estado", async (request) => {
      const { estado } = request.params as { estado: string };
      throw Object.assign(new Error("mensaje del complemento"), { statusCode: Number(estado) });
    });
    app.get(
      "/prueba/respuesta-mala",
      { schema: { response: { 200: z.object({ n: z.number() }) } } },
      // A propósito: la respuesta no cumple su esquema.
      async () => ({ n: "no es un número" }) as unknown as { n: number },
    );
    app.get(
      "/prueba/respuesta-con-transform",
      { schema: { response: { 200: z.object({ n: z.string().transform(Number) }) } } },
      async () => ({ n: 1 }),
    );
    app.get(
      "/prueba/limitada",
      { config: { rateLimit: { max: 2, timeWindow: "1 minute" } } },
      async () => ({ ok: true }),
    );
  });

  after(async () => {
    await t.close();
  });

  test("cada función de errors da su estado, su código y su mensaje", async () => {
    const expected: Record<string, { status: number; code: string; message: string; fields?: Record<string, string[]> }> = {
      validation: { status: 400, code: "validation_error", message: "Revisa los campos marcados." },
      field: {
        status: 400,
        code: "validation_error",
        message: "Revisa los campos marcados.",
        fields: { email: ["Escribe un correo válido."] },
      },
      unauthorized: { status: 401, code: "unauthorized", message: "Hace falta iniciar sesión." },
      forbidden: { status: 403, code: "forbidden", message: "No tienes permiso para hacer esto." },
      notFound: { status: 404, code: "not_found", message: "No existe." },
      conflict: { status: 409, code: "conflict", message: "Ya hay una noche con ese slug." },
      payloadTooLarge: { status: 413, code: "payload_too_large", message: "El envío es demasiado grande." },
      unsupportedMediaType: { status: 415, code: "unsupported_media_type", message: "Tipo de fichero no admitido." },
      rateLimited: { status: 429, code: "rate_limited", message: "Demasiados intentos. Prueba de nuevo en un rato." },
    };
    for (const [tipo, { status, ...error }] of Object.entries(expected)) {
      const response = await t.app.inject({ method: "GET", url: `/prueba/errores/${tipo}` });
      assert.equal(response.statusCode, status, tipo);
      assert.deepEqual(response.json(), { error }, tipo);
    }
  });

  test("una entrada que no valida da 400 con fields por campo (ruta con puntos) y mensajes en castellano", async () => {
    const response = await t.app.inject({
      method: "POST",
      url: "/prueba/validacion",
      payload: { name: "a", email: "no-es-correo", lineup: [{}] },
    });
    assert.equal(response.statusCode, 400);
    const body = response.json() as { error: { code: string; message: string; fields: Record<string, string[]> } };
    assert.equal(body.error.code, "validation_error");
    assert.equal(body.error.message, "Revisa los campos marcados.");
    assert.deepEqual(Object.keys(body.error.fields).sort(), ["email", "lineup.0.name", "name"]);
    assert.deepEqual(body.error.fields["name"], ["Demasiado pequeño: se esperaba que texto tuviera >=2 caracteres"]);
    for (const messages of Object.values(body.error.fields)) {
      for (const message of messages) {
        assert.match(message, /se esperaba|inválid/i, `mensaje en castellano: ${message}`);
        assert.doesNotMatch(message, /Invalid|expected|Too small/, `mensaje en inglés: ${message}`);
      }
    }
  });

  test("lo que no tiene campo va bajo _, y la consulta también se valida", async () => {
    const notAnObject = await t.app.inject({ method: "POST", url: "/prueba/validacion", payload: [1, 2] });
    assert.equal(notAnObject.statusCode, 400);
    assert.deepEqual(Object.keys((notAnObject.json() as { error: { fields: object } }).error.fields), ["_"]);

    const badQuery = await t.app.inject({ method: "GET", url: "/prueba/consulta?limit=0" });
    assert.equal(badQuery.statusCode, 400);
    assert.deepEqual(Object.keys((badQuery.json() as { error: { fields: object } }).error.fields), ["limit"]);
  });

  test("fieldErrorsOf da los mensajes por campo de request.validationError (attachValidation), y {} si no es un error de validación", async () => {
    const response = await t.app.inject({
      method: "POST",
      url: "/prueba/validacion-propia",
      payload: { email: "no-es-correo", nombre: "x" },
    });
    assert.equal(response.statusCode, 400);
    const body = response.json() as { error: { code: string; message: string; fields: Record<string, string[]> } };
    assert.equal(body.error.code, "validation_error");
    assert.equal(body.error.message, "Mensaje propio.");
    assert.deepEqual(Object.keys(body.error.fields).sort(), ["email", "nombre"]);
    assert.deepEqual(body.error.fields["nombre"], ["Demasiado pequeño: se esperaba que texto tuviera >=2 caracteres"]);
    assert.match(body.error.fields["email"]?.[0] ?? "", /correo/);

    const valid = await t.app.inject({
      method: "POST",
      url: "/prueba/validacion-propia",
      payload: { email: "a@b.es", nombre: "Ana" },
    });
    assert.deepEqual(valid.json(), { ok: true });

    assert.deepEqual(fieldErrorsOf(new Error("x")), {});
    assert.deepEqual(fieldErrorsOf(null), {});
  });

  test("JSON mal formado da 400 «La petición no se entiende.», sin fields", async () => {
    const response = await t.app.inject({
      method: "POST",
      url: "/prueba/validacion",
      headers: { "content-type": "application/json" },
      payload: '{"name": ',
    });
    assert.equal(response.statusCode, 400);
    assert.deepEqual(response.json(), { error: { code: "validation_error", message: "La petición no se entiende." } });
  });

  test("un cuerpo de más de 1 MiB da 413", async () => {
    const response = await t.app.inject({
      method: "POST",
      url: "/prueba/validacion",
      payload: { name: "x".repeat(1024 * 1024), email: "a@b.es", lineup: [] },
    });
    assert.equal(response.statusCode, 413);
    assert.deepEqual(response.json(), { error: { code: "payload_too_large", message: "El envío es demasiado grande." } });
  });

  test("un tipo de contenido que no se admite da 415", async () => {
    const response = await t.app.inject({
      method: "POST",
      url: "/prueba/validacion",
      headers: { "content-type": "text/xml" },
      payload: "<noche/>",
    });
    assert.equal(response.statusCode, 415);
    assert.deepEqual(response.json(), { error: { code: "unsupported_media_type", message: "Tipo de fichero no admitido." } });
  });

  test("una ruta que no existe da 404", async () => {
    const response = await t.app.inject({ method: "GET", url: "/no-existe" });
    assert.equal(response.statusCode, 404);
    assert.deepEqual(response.json(), { error: { code: "not_found", message: "No existe." } });
  });

  test("un throw new Error('secreto interno') da 500 sin que el mensaje ni la pila salgan en la respuesta", async () => {
    const response = await t.app.inject({ method: "GET", url: "/prueba/secreto" });
    assert.equal(response.statusCode, 500);
    assert.deepEqual(response.json(), { error: { code: "internal_error", message: "Algo ha fallado. Inténtalo de nuevo." } });
    assert.ok(!response.body.includes("secreto interno"));
    assert.ok(!/\bat\s|stack/i.test(response.body));
  });

  test("una respuesta que no cumple su esquema da 500 genérico (también con un .transform, que zod no sabe codificar)", async () => {
    for (const url of ["/prueba/respuesta-mala", "/prueba/respuesta-con-transform"]) {
      const response = await t.app.inject({ method: "GET", url });
      assert.equal(response.statusCode, 500, url);
      assert.deepEqual(response.json(), { error: { code: "internal_error", message: "Algo ha fallado. Inténtalo de nuevo." } });
    }
  });

  test("los errores de Fastify o de un complemento llevan nuestro código y nuestro mensaje, nunca el suyo", async () => {
    const expected: Record<string, [number, string, string]> = {
      "400": [400, "validation_error", "La petición no se entiende."],
      "401": [401, "unauthorized", "Hace falta iniciar sesión."],
      "403": [403, "forbidden", "No tienes permiso para hacer esto."],
      "404": [404, "not_found", "No existe."],
      "413": [413, "payload_too_large", "El envío es demasiado grande."],
      "415": [415, "unsupported_media_type", "Tipo de fichero no admitido."],
      "429": [429, "rate_limited", "Demasiados intentos. Prueba de nuevo en un rato."],
      "418": [500, "internal_error", "Algo ha fallado. Inténtalo de nuevo."],
      "503": [500, "internal_error", "Algo ha fallado. Inténtalo de nuevo."],
    };
    for (const [estado, [status, code, message]] of Object.entries(expected)) {
      const response = await t.app.inject({ method: "GET", url: `/prueba/estado/${estado}` });
      assert.equal(response.statusCode, status, estado);
      assert.deepEqual(response.json(), { error: { code, message } }, estado);
    }
  });

  test("una ruta con config.rateLimit de 2 da 429 rate_limited a la tercera", async () => {
    const statuses: number[] = [];
    let last = await t.app.inject({ method: "GET", url: "/prueba/limitada" });
    statuses.push(last.statusCode);
    for (let i = 0; i < 2; i++) {
      last = await t.app.inject({ method: "GET", url: "/prueba/limitada" });
      statuses.push(last.statusCode);
    }
    assert.deepEqual(statuses, [200, 200, 429]);
    assert.deepEqual(last.json(), {
      error: { code: "rate_limited", message: "Demasiados intentos. Prueba de nuevo en un rato." },
    });
    assert.ok(last.headers["retry-after"] !== undefined, "dice cuándo volver a intentarlo");
  });
});

describe("ayudantes de http.ts", () => {
  test("errorResponses(400, 404) da el esquema de error para cada estado", () => {
    assert.deepEqual(errorResponses(400, 404), { 400: errorSchema, 404: errorSchema });
    assert.equal(
      errorSchema.safeParse({ error: { code: "conflict", message: "x", fields: { a: ["b"] } } }).success,
      true,
    );
    assert.equal(errorSchema.safeParse({ error: { code: "otra_cosa", message: "x" } }).success, false);
  });

  test("publicCache pone Cache-Control: public, max-age=<segundos>", async () => {
    const t = await createTestApp();
    try {
      t.app.get("/prueba/cache", async (_request, reply) => {
        publicCache(reply, 60);
        return { ok: true };
      });
      const response = await t.app.inject({ method: "GET", url: "/prueba/cache" });
      assert.equal(response.headers["cache-control"], "public, max-age=60");
    } finally {
      await t.close();
    }
  });
});
