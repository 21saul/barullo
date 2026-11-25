// Prueba general de la administración: toda ruta registrada bajo ADMIN_PREFIX (menos el inicio de sesión) da 401
// sin sesión, sin que la ruta haga nada para ello. Recorre app.adminRoutes: cubre sola las rutas de los módulos que
// vayan llegando, sin tocar esta prueba.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { z } from "zod";
import { ADMIN_PREFIX } from "../../src/lib/http.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";
import { authHeader } from "../helpers/auth.ts";

const LOGIN = `${ADMIN_PREFIX}/auth/login`;
const UNGUARDED = `${ADMIN_PREFIX}/prueba/sin-guarda`;
const UNGUARDED_ROOT = `${ADMIN_PREFIX}/prueba-raiz`;
const UNAUTHORIZED = { error: { code: "unauthorized", message: "Hace falta iniciar sesión." } };

type OpenApiDocument = {
  paths: Record<string, Record<string, { security?: unknown; tags?: string[] }>>;
};

/** Una URL que se pueda pedir: cada parámetro (`:id`, `:slug(^…)`) pasa a "1" y cada comodín a "x". */
function concreteUrl(url: string): string {
  return url.replace(/:\w+(\([^)]*\))?/g, "1").replace(/\*/g, "x");
}

describe("toda la administración exige sesión", () => {
  let t: TestApp;
  let handlerCalls = 0;

  before(async () => {
    t = await createTestApp();
    // Rutas de prueba sin ninguna guarda propia: el complemento de acceso tiene que protegerlas solo.
    t.app.get(
      UNGUARDED,
      {
        schema: {
          tags: ["Admin · Pruebas"],
          summary: "Ruta de prueba sin guarda propia",
          response: { 200: z.object({ ok: z.boolean() }) },
        },
      },
      async () => {
        handlerCalls += 1;
        return { ok: true };
      },
    );
    t.app.post(`${UNGUARDED}/:id`, async () => {
      handlerCalls += 1;
      return { ok: true };
    });
    await t.app.register(
      async (child) => {
        child.get("/", async () => {
          handlerCalls += 1;
          return { ok: true };
        });
      },
      { prefix: UNGUARDED_ROOT },
    );
    t.app.get(`${ADMIN_PREFIX}istracion/no-es-admin`, async () => ({ ok: true }));
    await t.app.ready();
  });
  after(async () => {
    await t.close();
  });

  test("prueba general: cada ruta de app.adminRoutes (menos el login) da 401 sin cabecera", async () => {
    const routes = t.app.adminRoutes.filter((route) => !(route.method === "POST" && route.url === LOGIN));
    assert.ok(routes.length >= 6, `solo hay ${routes.length} rutas de administración apuntadas`);
    const unprotected: string[] = [];
    for (const route of routes) {
      const response = await t.app.inject({ method: route.method as "GET", url: concreteUrl(route.url) });
      if (response.statusCode !== 401) unprotected.push(`${route.method} ${route.url} → ${response.statusCode}`);
      else if (route.method !== "HEAD") assert.deepEqual(response.json(), UNAUTHORIZED, `${route.method} ${route.url}`);
    }
    assert.deepEqual(unprotected, []);
    assert.equal(handlerCalls, 0, "ningún manejador ha llegado a ejecutarse");
  });

  test("las rutas de acceso y las de prueba están apuntadas (también las HEAD que Fastify crea para cada GET); el login, no", () => {
    const listed = new Set(t.app.adminRoutes.map((route) => `${route.method} ${route.url}`));
    for (const route of [
      `POST ${ADMIN_PREFIX}/auth/logout`,
      `GET ${ADMIN_PREFIX}/auth/me`,
      `HEAD ${ADMIN_PREFIX}/auth/me`,
      `POST ${ADMIN_PREFIX}/auth/password`,
      `GET ${UNGUARDED}`,
      `HEAD ${UNGUARDED}`,
      `POST ${UNGUARDED}/:id`,
      `GET ${UNGUARDED_ROOT}`,
    ]) {
      assert.ok(listed.has(route), `falta ${route}`);
    }
    assert.ok(!listed.has(`POST ${LOGIN}`));
    assert.ok(![...listed].some((route) => route.includes("istracion")), "lo que no cuelga de ADMIN_PREFIX no se apunta");
  });

  test("una ruta de prueba bajo ADMIN_PREFIX sin guarda propia queda protegida: 401 sin sesión, también en HEAD, en POST y con la barra final", async () => {
    for (const [method, url] of [
      ["GET", UNGUARDED],
      ["HEAD", UNGUARDED],
      ["POST", `${UNGUARDED}/7`],
      ["GET", UNGUARDED_ROOT],
      ["GET", `${UNGUARDED_ROOT}/`],
    ] as const) {
      const response = await t.app.inject({ method, url, payload: method === "POST" ? { lo: "que sea" } : undefined });
      assert.equal(response.statusCode, 401, `${method} ${url}`);
    }
    assert.equal(handlerCalls, 0);

    const editor = await authHeader(t, "editor");
    const allowed = await t.app.inject({ method: "GET", url: UNGUARDED, headers: editor });
    assert.equal(allowed.statusCode, 200);
    assert.deepEqual(allowed.json(), { ok: true });
    assert.equal((await t.app.inject({ method: "GET", url: `${UNGUARDED_ROOT}/`, headers: editor })).statusCode, 200);
  });

  test("lo que no cuelga de ADMIN_PREFIX no exige sesión aunque empiece igual", async () => {
    const response = await t.app.inject({ method: "GET", url: `${ADMIN_PREFIX}istracion/no-es-admin` });
    assert.equal(response.statusCode, 200);
  });

  test("el inicio de sesión no exige sesión: sin cabecera llega a validar el cuerpo", async () => {
    const response = await t.app.inject({ method: "POST", url: LOGIN, payload: {} });
    assert.equal(response.statusCode, 400);
  });

  test("el documento OpenAPI marca con bearerAuth la ruta de prueba y las de acceso, y no el inicio de sesión", async () => {
    const response = await t.app.inject({ method: "GET", url: "/docs/json" });
    assert.equal(response.statusCode, 200);
    const document = response.json() as OpenApiDocument;
    const security = [{ bearerAuth: [] }];
    assert.deepEqual(document.paths[UNGUARDED]?.["get"]?.security, security);
    assert.deepEqual(document.paths[`${ADMIN_PREFIX}/auth/me`]?.["get"]?.security, security);
    assert.deepEqual(document.paths[`${ADMIN_PREFIX}/auth/logout`]?.["post"]?.security, security);
    assert.deepEqual(document.paths[`${ADMIN_PREFIX}/auth/password`]?.["post"]?.security, security);
    assert.equal(document.paths[LOGIN]?.["post"]?.security, undefined);
    assert.deepEqual(document.paths[LOGIN]?.["post"]?.tags, ["Admin · Acceso"]);
  });
});
