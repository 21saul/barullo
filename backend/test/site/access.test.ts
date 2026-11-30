// Lo transversal del módulo de sitio: sesión en toda la administración, caché de las lecturas públicas, aviso de
// cambios a la web tras cada escritura y documentación de las rutas.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { ADMIN_PREFIX, API_PREFIX } from "../../src/lib/http.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";
import { authHeader } from "../helpers/auth.ts";
import { HOURS_INPUT, NAV, seedSite, SITE_INPUT, SOCIALS_INPUT } from "./fixtures.ts";

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/** Todas las rutas de administración del módulo, con su URL tal como se registra. */
const ADMIN_ROUTES: { method: Method; url: string }[] = [
  { method: "GET", url: "/site" },
  { method: "PUT", url: "/site" },
  { method: "PATCH", url: "/site" },
  { method: "GET", url: "/site/socials" },
  { method: "PUT", url: "/site/socials" },
  { method: "GET", url: "/site/hours" },
  { method: "PUT", url: "/site/hours" },
  { method: "GET", url: "/nav" },
  { method: "PUT", url: "/nav/:menu" },
  { method: "GET", url: "/pages" },
  { method: "GET", url: "/pages/:key" },
  { method: "PATCH", url: "/pages/:key" },
  { method: "PUT", url: "/pages/:key/blocks/:group" },
  { method: "GET", url: "/faq" },
  { method: "PUT", url: "/faq/:group" },
  { method: "GET", url: "/legal" },
  { method: "POST", url: "/legal" },
  { method: "GET", url: "/legal/:id" },
  { method: "PUT", url: "/legal/:id" },
  { method: "DELETE", url: "/legal/:id" },
  { method: "GET", url: "/meta" },
];

const PUBLIC_ROUTES = ["/site", "/pages/:key", "/faq", "/legal", "/legal/:slug"];

/** Una URL que se pueda pedir: cada parámetro, con un valor que exista. */
function concrete(url: string): string {
  return url
    .replace(":menu", "header")
    .replace(":key", "club")
    .replace(":group", "valores")
    .replace(":id", "1")
    .replace(":slug", "aviso-legal");
}

const MODULE_PATH = /^\/api\/v1\/admin\/(site|nav|pages|faq|legal|meta)(\/|$)/;

describe("sitio: sesión, caché y documentación", () => {
  let t: TestApp;
  let editor: { authorization: string };

  before(async () => {
    t = await createTestApp({ now: "2026-11-24T12:00:00Z" });
    editor = await authHeader(t, "editor");
  });
  after(async () => {
    await t.close();
  });

  test("criterio 13: sin sesión, toda la administración de este módulo da 401", async () => {
    for (const { method, url } of ADMIN_ROUTES) {
      for (const headers of [{}, { authorization: "Bearer token-que-no-existe" }]) {
        const response = await t.app.inject({
          method,
          url: `${ADMIN_PREFIX}${concrete(url)}`,
          headers,
          ...(method === "GET" || method === "DELETE" ? {} : { payload: {} }),
        });
        assert.equal(response.statusCode, 401, `${method} ${url}`);
        assert.deepEqual(response.json(), { error: { code: "unauthorized", message: "Hace falta iniciar sesión." } });
      }
    }
  });

  test("todas las rutas de administración del módulo están bajo la guarda de sesión, y no hay ninguna más", async () => {
    await t.app.ready();
    const guarded = new Set(
      t.app.adminRoutes
        .filter((route) => route.method !== "HEAD" && MODULE_PATH.test(route.url))
        .map((route) => `${route.method} ${route.url}`),
    );
    assert.deepEqual(
      [...guarded].sort(),
      ADMIN_ROUTES.map(({ method, url }) => `${method} ${ADMIN_PREFIX}${url}`).sort(),
    );
  });

  test("GET /admin/site/socials y GET /admin/site/hours están en app.adminRoutes (también sus HEAD) y dan 401 sin sesión", async () => {
    await t.app.ready();
    const listed = new Set(t.app.adminRoutes.map((route) => `${route.method} ${route.url}`));
    for (const url of [`${ADMIN_PREFIX}/site/socials`, `${ADMIN_PREFIX}/site/hours`]) {
      assert.ok(listed.has(`GET ${url}`), `GET ${url}`);
      assert.ok(listed.has(`HEAD ${url}`), `HEAD ${url}`);
      const response = await t.app.inject({ method: "GET", url });
      assert.equal(response.statusCode, 401, url);
      assert.deepEqual(response.json(), { error: { code: "unauthorized", message: "Hace falta iniciar sesión." } });
    }
  });

  test("ninguna ruta del módulo exige rol admin: un editor llega a todas", async () => {
    for (const { method, url } of ADMIN_ROUTES) {
      const response = await t.app.inject({
        method,
        url: `${ADMIN_PREFIX}${concrete(url)}`,
        headers: editor,
        ...(method === "GET" || method === "DELETE" ? {} : { payload: {} }),
      });
      assert.ok(![401, 403].includes(response.statusCode), `${method} ${url} → ${response.statusCode}`);
    }
  });

  test("criterio 13: las lecturas públicas llevan Cache-Control: public, max-age=300", async () => {
    await seedSite(t.db);
    const created = await t.app.inject({
      method: "POST",
      url: `${ADMIN_PREFIX}/legal`,
      headers: editor,
      payload: {
        slug: "aviso-legal",
        title: "Aviso legal",
        description: "De {{site.legalName}}.",
        updatedOn: "2026-10-20",
        sections: [{ heading: "Titular", body: ["Correo: {{site.email}}."] }],
      },
    });
    assert.equal(created.statusCode, 201, created.body);
    for (const url of PUBLIC_ROUTES) {
      const response = await t.app.inject({ method: "GET", url: `${API_PREFIX}${concrete(url)}` });
      assert.equal(response.statusCode, 200, `${url}: ${response.body}`);
      assert.equal(response.headers["cache-control"], "public, max-age=300", url);
    }
  });

  test("un 404 público no se guarda en caché como si fuera contenido", async () => {
    for (const url of ["/pages/no-existe", "/legal/no-existe"]) {
      const response = await t.app.inject({ method: "GET", url: `${API_PREFIX}${url}` });
      assert.equal(response.statusCode, 404, url);
      assert.notEqual(response.headers["cache-control"], "public, max-age=300", url);
    }
  });

  test("la administración del módulo sale con Cache-Control: no-store", async () => {
    const urls = ["/site", "/site/socials", "/site/hours", "/nav", "/pages", "/pages/club", "/faq", "/legal", "/meta"];
    for (const url of urls) {
      const response = await t.app.inject({ method: "GET", url: `${ADMIN_PREFIX}${url}`, headers: editor });
      assert.equal(response.headers["cache-control"], "no-store", url);
    }
  });

  test("las rutas del módulo salen en /docs con su etiqueta y su resumen; las de administración, con bearerAuth", async () => {
    type Operation = { tags?: string[]; summary?: string; security?: unknown };
    const document = (await t.app.inject({ method: "GET", url: "/docs/json" })).json<{
      paths: Record<string, Record<string, Operation>>;
    }>();
    const openApiPath = (url: string): string => url.replace(/:(\w+)/g, "{$1}");
    const expectedTags: Record<string, string> = {
      site: "Sitio",
      nav: "Sitio",
      pages: "Páginas",
      faq: "FAQ",
      legal: "Legales",
      meta: "Referencia",
    };
    const tagOf = (url: string): string => expectedTags[url.split("/")[1] ?? ""] ?? "";

    for (const { method, url } of ADMIN_ROUTES) {
      const operation = document.paths[openApiPath(`${ADMIN_PREFIX}${url}`)]?.[method.toLowerCase()];
      assert.ok(operation, `${method} ${url}`);
      assert.deepEqual(operation.tags, [`Admin · ${tagOf(url)}`], `${method} ${url}`);
      assert.ok(operation.summary && !operation.summary.endsWith("."), `${method} ${url}: resumen sin punto final`);
      assert.deepEqual(operation.security, [{ bearerAuth: [] }], `${method} ${url}`);
    }
    for (const url of PUBLIC_ROUTES) {
      const operation = document.paths[openApiPath(`${API_PREFIX}${url}`)]?.["get"];
      assert.ok(operation, url);
      assert.deepEqual(operation.tags, [`Público · ${tagOf(url)}`], url);
      assert.ok(operation.summary && !operation.summary.endsWith("."), url);
      assert.equal(operation.security, undefined, url);
    }
  });
});

describe("sitio: lo que explica /docs", () => {
  let t: TestApp;
  before(async () => {
    t = await createTestApp();
  });
  after(async () => {
    await t.close();
  });

  test("las descripciones dicen qué se rechaza, que los id cambian al sustituir y qué valores valen en :menu, :group y :key", async () => {
    type Operation = { description?: string; parameters?: { name: string; description?: string }[] };
    const paths = (await t.app.inject({ method: "GET", url: "/docs/json" })).json<{
      paths: Record<string, Record<string, Operation>>;
    }>().paths;
    const op = (path: string, method: string): Operation => {
      const found = paths[`${ADMIN_PREFIX}${path}`]?.[method];
      assert.ok(found, `${method} ${path}`);
      return found;
    };
    const put = op("/site", "put").description ?? "";
    for (const text of ["Sustituye todos los ajustes", "orgImage y updatedAt", "solo lectura", "PATCH"]) assert.ok(put.includes(text), text);
    for (const [path, method] of [
      ["/site/socials", "put"],
      ["/site/hours", "put"],
      ["/nav/{menu}", "put"],
      ["/faq/{group}", "put"],
      ["/pages/{key}/blocks/{group}", "put"],
      ["/legal/{id}", "put"],
    ] as const) {
      const description = op(path, method).description ?? "";
      assert.ok(description.includes("sus id cambian"), `${path}: ${description}`);
      assert.ok(/entera|entero/.test(description), path);
    }
    const param = (path: string, name: string): string =>
      op(path, "put").parameters?.find((p) => p.name === name)?.description ?? "";
    assert.match(param("/nav/{menu}", "menu"), /header, footer-noches, footer-club, footer-legal, links/);
    assert.match(param("/faq/{group}", "group"), /entradas, propon/);
    assert.match(param("/pages/{key}/blocks/{group}", "key"), /home, agenda, galeria, club, contacto, entradas, propon, links, not-found, global/);
  });
});

describe("sitio: aviso de cambios a la web", () => {
  let t: TestApp;
  let editor: { authorization: string };
  const sent: string[][] = [];

  before(async () => {
    const fakeFetch: typeof fetch = async (_input, init) => {
      sent.push((JSON.parse(String(init?.body)) as { tags: string[] }).tags);
      return new Response(null, { status: 204 });
    };
    t = await createTestApp({
      now: "2026-11-24T12:00:00Z",
      env: { REVALIDATE_URL: "http://web.test/api/revalidate" },
      fetch: fakeFetch,
    });
    editor = await authHeader(t, "editor");
    await seedSite(t.db);
  });
  after(async () => {
    await t.close();
  });

  /** Lo que se ha avisado durante `run`. */
  async function notified(run: () => Promise<{ statusCode: number; body: string }>, status: number): Promise<string[][]> {
    const from = sent.length;
    const response = await run();
    assert.equal(response.statusCode, status, response.body);
    return sent.slice(from);
  }

  function send(method: Method, url: string, payload?: object) {
    return t.app.inject({
      method,
      url: `${ADMIN_PREFIX}${url}`,
      headers: editor,
      ...(payload === undefined ? {} : { payload }),
    });
  }

  test("cada escritura correcta avisa con su etiqueta: site, pages, faq o legal; PUT /site, con site y legal", async () => {
    assert.deepEqual(
      await notified(() => send("PUT", "/site", SITE_INPUT), 200),
      [["site", "legal"]],
      "los legales públicos se resuelven con los ajustes",
    );
    assert.deepEqual(await notified(() => send("PUT", "/site/socials", { items: SOCIALS_INPUT }), 200), [["site"]]);
    assert.deepEqual(await notified(() => send("PUT", "/site/hours", { items: HOURS_INPUT }), 200), [["site"]]);
    assert.deepEqual(await notified(() => send("PUT", "/nav/header", { items: [...NAV] }), 200), [["site"]]);
    assert.deepEqual(await notified(() => send("PATCH", "/pages/club", { seoTitle: "El club" }), 200), [["pages"]]);
    assert.deepEqual(
      await notified(() => send("PUT", "/pages/club/blocks/valores", { items: [{ title: "Hecho a mano", text: "Artesanal." }] }), 200),
      [["pages"]],
    );
    assert.deepEqual(
      await notified(() => send("PUT", "/faq/entradas", { items: [{ question: "¿Hay guardarropa?", answer: "Sí." }] }), 200),
      [["faq"]],
    );
    const doc = {
      slug: "cookies",
      title: "Política de cookies",
      description: "Qué cookies utiliza este sitio.",
      updatedOn: "2026-10-20",
      sections: [{ heading: "Qué son", body: ["Pequeños archivos."] }],
    };
    const created = await send("POST", "/legal", doc);
    assert.equal(created.statusCode, 201, created.body);
    assert.deepEqual(sent.at(-1), ["legal"]);
    const id = created.json<{ id: number }>().id;
    assert.deepEqual(await notified(() => send("PUT", `/legal/${id}`, { ...doc, title: "Cookies" }), 200), [["legal"]]);
    assert.deepEqual(await notified(() => send("DELETE", `/legal/${id}`), 204), [["legal"]]);
  });

  test("PATCH /admin/site avisa con site y legal", async () => {
    assert.deepEqual(await notified(() => send("PATCH", "/site", { phone: "+34 600 00 00 01" }), 200), [["site", "legal"]]);
    assert.deepEqual(await notified(() => send("PATCH", "/site", { email: "malo" }), 400), []);
  });

  test("una escritura que falla y las lecturas no avisan", async () => {
    assert.deepEqual(await notified(() => send("PUT", "/site", { ...SITE_INPUT, email: "no-es-correo" }), 400), []);
    assert.deepEqual(await notified(() => send("PUT", "/nav/footer", { items: [] }), 404), []);
    assert.deepEqual(await notified(() => send("PUT", "/pages/club/blocks/valores", { items: [{ title: "Sin texto" }] }), 400), []);
    assert.deepEqual(await notified(() => send("PUT", "/faq/privados", { items: [] }), 404), []);
    assert.deepEqual(await notified(() => send("DELETE", "/legal/999999"), 404), []);
    assert.deepEqual(await notified(() => send("GET", "/site"), 200), []);
    assert.deepEqual(await notified(() => send("GET", "/site/socials"), 200), []);
    assert.deepEqual(await notified(() => send("GET", "/site/hours"), 200), []);
    assert.deepEqual(await notified(() => t.app.inject({ method: "GET", url: `${API_PREFIX}/site` }), 200), []);
  });
});
