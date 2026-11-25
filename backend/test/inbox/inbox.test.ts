// La bandeja de administración: resumen, listados con paginación y filtro por estado (criterio 8), lectura, cambio de
// estado, borrado y exportación según el rol (criterio 8), sin sesión (criterio 10), lo que nunca sale por la API
// (criterio 12) y la documentación.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { ADMIN_PREFIX, API_PREFIX } from "../../src/lib/http.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";
import { authHeader } from "../helpers/auth.ts";
import {
  bookingPayload,
  contactPayload,
  makeBooking,
  makeMessage,
  makeSubscriber,
  novemberDay,
  postForm,
  uniqueEmail,
} from "./helpers.ts";

const NOW = "2026-11-24T12:00:00.000Z";
const UNAUTHORIZED = { error: { code: "unauthorized", message: "Hace falta iniciar sesión." } };
const FORBIDDEN = { error: { code: "forbidden", message: "No tienes permiso para hacer esto." } };

type Headers = { authorization: string };
type Page = { items: { id: number; status: string; email: string }[]; total: number; page: number; pageSize: number };

function get(t: TestApp, url: string, headers: Headers) {
  return t.app.inject({ method: "GET", url: `${ADMIN_PREFIX}${url}`, headers });
}

function idsOf(response: { json(): unknown }): number[] {
  return (response.json() as Page).items.map((item) => item.id);
}

describe("resumen de la bandeja", () => {
  test("cuenta las entradas por estado, con un cero en cada estado vacío", async () => {
    const t = await createTestApp({ now: NOW });
    try {
      const editor = await authHeader(t, "editor");
      const empty = await get(t, "/inbox/summary", editor);
      assert.equal(empty.statusCode, 200);
      assert.equal(empty.headers["cache-control"], "no-store");
      assert.deepEqual(empty.json(), {
        messages: { nuevo: 0, leido: 0, respondido: 0, archivado: 0, spam: 0 },
        bookings: { nueva: 0, "en-curso": 0, aceptada: 0, descartada: 0, spam: 0 },
        subscribers: { activo: 0, baja: 0 },
      });

      await makeMessage(t.db);
      await makeMessage(t.db);
      await makeMessage(t.db, { status: "leido" });
      await makeMessage(t.db, { status: "spam" });
      await makeBooking(t.db);
      await makeBooking(t.db, { status: "en-curso" });
      await makeBooking(t.db, { status: "en-curso" });
      await makeSubscriber(t.db);
      await makeSubscriber(t.db, { status: "baja" });
      const response = await get(t, "/inbox/summary", editor);
      assert.equal(response.statusCode, 200);
      assert.deepEqual(response.json(), {
        messages: { nuevo: 2, leido: 1, respondido: 0, archivado: 0, spam: 1 },
        bookings: { nueva: 1, "en-curso": 2, aceptada: 0, descartada: 0, spam: 0 },
        subscribers: { activo: 1, baja: 1 },
      });
    } finally {
      await t.close();
    }
  });
});

describe("criterio 8: la bandeja pagina y filtra por estado", () => {
  let t: TestApp;
  let editor: Headers;

  before(async () => {
    t = await createTestApp({ now: NOW });
    editor = await authHeader(t, "editor");
  });
  after(async () => {
    await t.close();
  });

  test("criterio 8: los mensajes salen del más reciente al más antiguo, por páginas con total, y filtrados por estado", async () => {
    const statuses = ["nuevo", "leido", "nuevo", "archivado", "leido"];
    const rows = [];
    for (const [index, status] of statuses.entries()) {
      rows.push(await makeMessage(t.db, { status, createdAt: novemberDay(index + 1), userAgent: "Navegador/1.0" }));
    }
    const [day1, day2, day3, day4, day5] = rows.map((row) => row.id);

    const first = await get(t, "/messages?pageSize=2", editor);
    assert.equal(first.statusCode, 200);
    assert.deepEqual(idsOf(first), [day5, day4]);
    const second = await get(t, "/messages?page=2&pageSize=2", editor);
    assert.deepEqual(second.json(), {
      items: [rows[2], rows[1]].map((row) => ({
        id: row?.id,
        name: row?.name,
        email: row?.email,
        subject: row?.subject,
        message: row?.message,
        status: row?.status,
        userAgent: "Navegador/1.0",
        createdAt: row?.createdAt.toISOString(),
        updatedAt: row?.updatedAt.toISOString(),
      })),
      total: 5,
      page: 2,
      pageSize: 2,
    });
    const third = await get(t, "/messages?page=3&pageSize=2", editor);
    assert.deepEqual(idsOf(third), [day1]);
    assert.deepEqual(idsOf(await get(t, "/messages?page=9&pageSize=2", editor)), []);

    const read = await get(t, "/messages?status=leido", editor);
    assert.deepEqual(idsOf(read), [day5, day2]);
    assert.equal((read.json() as Page).total, 2);
    assert.deepEqual(idsOf(await get(t, "/messages?status=nuevo", editor)), [day3, day1]);
    const secondNew = await get(t, "/messages?status=nuevo&pageSize=1&page=2", editor);
    assert.deepEqual(idsOf(secondNew), [day1]);
    assert.equal((secondNew.json() as Page).total, 2, "el total cuenta solo los de ese estado");
    const spam = await get(t, "/messages?status=spam", editor);
    assert.deepEqual(spam.json(), { items: [], total: 0, page: 1, pageSize: 20 });
  });

  test("criterio 8: las propuestas salen de la más reciente a la más antigua, por páginas y filtradas por estado", async () => {
    const statuses = ["nueva", "en-curso", "aceptada", "en-curso"];
    const rows = [];
    for (const [index, status] of statuses.entries()) {
      rows.push(await makeBooking(t.db, { status, createdAt: novemberDay(index + 1), message: index === 0 ? "Hola" : null }));
    }
    const [day1, day2, day3, day4] = rows.map((row) => row.id);

    const all = await get(t, "/bookings?pageSize=3", editor);
    assert.equal(all.statusCode, 200);
    assert.deepEqual(idsOf(all), [day4, day3, day2]);
    assert.equal((all.json() as Page).total, 4);
    const last = await get(t, "/bookings?page=2&pageSize=3", editor);
    const oldest = rows[0];
    assert.deepEqual(last.json(), {
      items: [
        {
          id: day1,
          name: oldest?.name,
          email: oldest?.email,
          phone: "600 000 000",
          preferredDate: "2026-12-12",
          people: 8,
          kind: "Cumpleaños",
          message: "Hola",
          status: "nueva",
          createdAt: oldest?.createdAt.toISOString(),
          updatedAt: oldest?.updatedAt.toISOString(),
        },
      ],
      total: 4,
      page: 2,
      pageSize: 3,
    });
    assert.deepEqual(idsOf(await get(t, "/bookings?status=en-curso", editor)), [day4, day2]);
  });

  test("criterio 8: los suscriptores salen del más reciente al más antiguo, filtrados por estado, y q busca dentro del correo", async () => {
    const rows = [
      await makeSubscriber(t.db, { email: "ana@ejemplo.es", createdAt: novemberDay(1), source: "home" }),
      await makeSubscriber(t.db, { email: "bea@ejemplo.es", status: "baja", createdAt: novemberDay(2) }),
      await makeSubscriber(t.db, { email: "anabel@otro.es", createdAt: novemberDay(3) }),
      await makeSubscriber(t.db, { email: "carlos@ejemplo.es", createdAt: novemberDay(4) }),
    ];
    const [ana, bea, anabel, carlos] = rows.map((row) => row.id);

    const all = await get(t, "/subscribers?pageSize=2", editor);
    assert.equal(all.statusCode, 200);
    assert.deepEqual(idsOf(all), [carlos, anabel]);
    assert.equal((all.json() as Page).total, 4);
    assert.deepEqual(idsOf(await get(t, "/subscribers?page=2&pageSize=2", editor)), [bea, ana]);
    assert.deepEqual(idsOf(await get(t, "/subscribers?status=baja", editor)), [bea]);
    assert.deepEqual(idsOf(await get(t, "/subscribers?status=activo", editor)), [carlos, anabel, ana]);

    assert.deepEqual(idsOf(await get(t, "/subscribers?q=ana", editor)), [anabel, ana]);
    assert.deepEqual(idsOf(await get(t, `/subscribers?q=${encodeURIComponent("  ANA ")}`, editor)), [anabel, ana]);
    assert.deepEqual(idsOf(await get(t, "/subscribers?q=ejemplo.es&status=activo", editor)), [carlos, ana]);
    assert.deepEqual(idsOf(await get(t, "/subscribers?q=", editor)), [carlos, anabel, bea, ana]);
    const found = await get(t, "/subscribers?q=ana%40ejemplo", editor);
    assert.deepEqual(found.json(), {
      items: [
        {
          id: ana,
          email: "ana@ejemplo.es",
          status: "activo",
          source: "home",
          consentAt: "2026-11-01T10:00:00.000Z",
          createdAt: novemberDay(1).toISOString(),
          updatedAt: rows[0]?.updatedAt.toISOString(),
        },
      ],
      total: 1,
      page: 1,
      pageSize: 20,
    });
  });

  test("q busca en nombre, correo y asunto de los mensajes, y en nombre, correo y teléfono de las propuestas; se combina con estado y paginación", async () => {
    const m1 = await makeMessage(t.db, { name: "Zoe Busqueda", subject: "Prensa", createdAt: novemberDay(10) });
    const m2 = await makeMessage(t.db, { email: "zoebusqueda@ejemplo.es", status: "leido", createdAt: novemberDay(11) });
    const m3 = await makeMessage(t.db, { subject: "Sobre zoebusqueda", createdAt: novemberDay(12) });
    assert.deepEqual(idsOf(await get(t, "/messages?q=zoebusqueda", editor)), [m3.id, m2.id]);
    assert.deepEqual(idsOf(await get(t, "/messages?q=ZOEBUSQUEDA", editor)), [m3.id, m2.id], "el correo se busca en minúsculas");
    assert.deepEqual(idsOf(await get(t, "/messages?q=Zoe%20Busqueda", editor)), [m1.id]);
    const page = await get(t, "/messages?q=zoebusqueda&status=leido&pageSize=1", editor);
    assert.deepEqual(idsOf(page), [m2.id]);
    assert.equal((page.json() as Page).total, 1);

    const b1 = await makeBooking(t.db, { phone: "699 111 222", createdAt: novemberDay(10) });
    const b2 = await makeBooking(t.db, { name: "Hugo Busqueda", createdAt: novemberDay(11) });
    const b3 = await makeBooking(t.db, { email: "hugo.busqueda@ejemplo.es", status: "aceptada", createdAt: novemberDay(12) });
    assert.deepEqual(idsOf(await get(t, "/bookings?q=111%20222", editor)), [b1.id]);
    assert.deepEqual(idsOf(await get(t, "/bookings?q=busqueda", editor)), [b3.id, b2.id]);
    const filtered = await get(t, "/bookings?q=busqueda&status=aceptada", editor);
    assert.deepEqual(idsOf(filtered), [b3.id]);
    assert.equal((filtered.json() as Page).total, 1);
    const all = (await get(t, "/bookings?q=", editor)).json() as Page;
    assert.ok(all.total >= 3, "un q vacío no filtra");
  });

  test("un id de la URL que no son solo dígitos da 400 con el mensaje común", async () => {
    const admin = await authHeader(t, "admin");
    for (const url of ["/messages/abc", "/bookings/1.5", "/messages/-1", "/bookings/0"]) {
      const response = await get(t, url, admin);
      assert.equal(response.statusCode, 400, url);
      assert.deepEqual((response.json() as { error: { fields: object } }).error.fields, {
        id: ["Tiene que ser un identificador: un número entero positivo."],
      });
    }
  });

  test("un estado que no es de su lista, o una página que no vale, dan 400", async () => {
    const admin = await authHeader(t, "admin");
    for (const url of [
      "/messages?status=borrado",
      "/messages?status=nueva",
      "/bookings?status=nuevo",
      "/subscribers?status=spam",
      "/subscribers/export.csv?status=nadie",
      "/messages?pageSize=101",
      "/bookings?page=0",
    ]) {
      const response = await get(t, url, admin);
      assert.equal(response.statusCode, 400, url);
      assert.equal((response.json() as { error: { code: string } }).error.code, "validation_error", url);
    }
  });
});

describe("leer, clasificar, borrar y exportar", () => {
  let t: TestApp;
  let editor: Headers;
  let admin: Headers;

  before(async () => {
    t = await createTestApp({ now: NOW });
    editor = await authHeader(t, "editor");
    admin = await authHeader(t, "admin");
  });
  after(async () => {
    await t.close();
  });

  test("un editor lee un mensaje y una propuesta por su id; uno que no existe da 404", async () => {
    const message = await makeMessage(t.db, { subject: "Reservas" });
    const booking = await makeBooking(t.db, { people: 30 });

    const readMessage = await get(t, `/messages/${message.id}`, editor);
    assert.equal(readMessage.statusCode, 200);
    assert.equal((readMessage.json() as { subject: string }).subject, "Reservas");
    const readBooking = await get(t, `/bookings/${booking.id}`, editor);
    assert.equal(readBooking.statusCode, 200);
    assert.equal((readBooking.json() as { people: number }).people, 30);

    const missingMessage = await get(t, "/messages/999999", editor);
    assert.equal(missingMessage.statusCode, 404);
    assert.deepEqual(missingMessage.json(), { error: { code: "not_found", message: "Ese mensaje no existe." } });
    const missingBooking = await get(t, "/bookings/999999", editor);
    assert.deepEqual(missingBooking.json(), { error: { code: "not_found", message: "Esa propuesta no existe." } });
    assert.equal((await get(t, "/messages/abc", editor)).statusCode, 400);
  });

  test("un editor cambia el estado de un mensaje, una propuesta y un suscriptor; un estado de otra lista da 400 y un id que no existe, 404", async () => {
    const message = await makeMessage(t.db);
    const booking = await makeBooking(t.db);
    const subscriber = await makeSubscriber(t.db);
    const cases = [
      { url: `/messages/${message.id}`, status: "respondido", wrong: "aceptada", missing: "/messages/999999", notFound: "Ese mensaje no existe." },
      { url: `/bookings/${booking.id}`, status: "aceptada", wrong: "leido", missing: "/bookings/999999", notFound: "Esa propuesta no existe." },
      { url: `/subscribers/${subscriber.id}`, status: "baja", wrong: "spam", missing: "/subscribers/999999", notFound: "Ese suscriptor no existe." },
    ];
    for (const { url, status, wrong, missing, notFound } of cases) {
      const patch = (target: string, payload: object) =>
        t.app.inject({ method: "PATCH", url: `${ADMIN_PREFIX}${target}`, headers: editor, payload });

      const changed = await patch(url, { status });
      assert.equal(changed.statusCode, 200, url);
      assert.equal((changed.json() as { status: string }).status, status, url);

      const rejected = await patch(url, { status: wrong });
      assert.equal(rejected.statusCode, 400, url);
      assert.deepEqual(Object.keys((rejected.json() as { error: { fields: object } }).error.fields), ["status"]);
      assert.equal((await patch(url, { status, email: "otro@ejemplo.es" })).statusCode, 400, `${url}: campo de más`);

      const absent = await patch(missing, { status });
      assert.equal(absent.statusCode, 404, missing);
      assert.deepEqual(absent.json(), { error: { code: "not_found", message: notFound } });
    }
    assert.equal((await t.db.contactMessage.findUniqueOrThrow({ where: { id: message.id } })).status, "respondido");
    assert.equal((await t.db.bookingRequest.findUniqueOrThrow({ where: { id: booking.id } })).status, "aceptada");
    assert.equal((await t.db.subscriber.findUniqueOrThrow({ where: { id: subscriber.id } })).status, "baja");
  });

  test("criterio 8: un editor no puede borrar entradas (403) y un admin sí (204); borrar lo que ya no existe da 404", async () => {
    const message = await makeMessage(t.db);
    const booking = await makeBooking(t.db);
    const subscriber = await makeSubscriber(t.db);
    const cases = [
      { url: `/messages/${message.id}`, exists: async () => (await t.db.contactMessage.count({ where: { id: message.id } })) > 0 },
      { url: `/bookings/${booking.id}`, exists: async () => (await t.db.bookingRequest.count({ where: { id: booking.id } })) > 0 },
      { url: `/subscribers/${subscriber.id}`, exists: async () => (await t.db.subscriber.count({ where: { id: subscriber.id } })) > 0 },
    ];
    for (const { url, exists } of cases) {
      const remove = (headers: Headers) => t.app.inject({ method: "DELETE", url: `${ADMIN_PREFIX}${url}`, headers });

      const forbidden = await remove(editor);
      assert.equal(forbidden.statusCode, 403, url);
      assert.deepEqual(forbidden.json(), FORBIDDEN);
      assert.equal(await exists(), true, `${url}: sigue ahí`);

      const removed = await remove(admin);
      assert.equal(removed.statusCode, 204, url);
      assert.equal(removed.body, "");
      assert.equal(await exists(), false, `${url}: ya no está`);

      const again = await remove(admin);
      assert.equal(again.statusCode, 404, url);
      assert.equal((again.json() as { error: { code: string } }).error.code, "not_found");
    }
  });

  test("criterio 8: un editor no puede exportar los suscriptores (403) y un admin sí (200, en CSV)", async () => {
    await makeSubscriber(t.db);
    const forbidden = await get(t, "/subscribers/export.csv", editor);
    assert.equal(forbidden.statusCode, 403);
    assert.deepEqual(forbidden.json(), FORBIDDEN);

    const allowed = await get(t, "/subscribers/export.csv", admin);
    assert.equal(allowed.statusCode, 200);
    assert.equal(allowed.headers["content-type"], "text/csv; charset=utf-8");
    assert.equal(allowed.headers["cache-control"], "no-store");
  });

  test("en las rutas solo para admin el rol se comprueba antes que la entrada: un editor recibe 403 (no 400) y un admin, 400", async () => {
    const cases: ["DELETE" | "GET", string][] = [
      ["DELETE", "/messages/abc"],
      ["GET", "/subscribers/export.csv?status=nada"],
      ["GET", "/subscribers/export.csv?separator=tab"],
      ["DELETE", "/bookings/abc"],
      ["DELETE", "/subscribers/0"],
    ];
    for (const [method, url] of cases) {
      const asEditor = await t.app.inject({ method, url: `${ADMIN_PREFIX}${url}`, headers: editor });
      assert.equal(asEditor.statusCode, 403, `${method} ${url} como editor`);
      assert.deepEqual(asEditor.json(), FORBIDDEN);

      const asAdmin = await t.app.inject({ method, url: `${ADMIN_PREFIX}${url}`, headers: admin });
      assert.equal(asAdmin.statusCode, 400, `${method} ${url} como admin`);
      assert.equal((asAdmin.json() as { error: { code: string } }).error.code, "validation_error");
    }
    const head = await t.app.inject({ method: "HEAD", url: `${ADMIN_PREFIX}/subscribers/export.csv`, headers: editor });
    assert.equal(head.statusCode, 403, "también la HEAD que Fastify crea para la exportación");
  });

  test("/subscribers/export.csv no la captura /subscribers/:id, que sigue existiendo para los demás métodos", async () => {
    const exported = await get(t, "/subscribers/export.csv", admin);
    assert.equal(exported.statusCode, 200);
    assert.match(exported.body, /^﻿email,status,source,consentAt,createdAt\r\n/);

    const asId = await t.app.inject({
      method: "PATCH",
      url: `${ADMIN_PREFIX}/subscribers/export.csv`,
      headers: admin,
      payload: { status: "baja" },
    });
    assert.equal(asId.statusCode, 400, "con PATCH, «export.csv» llega a /subscribers/:id y no es un id");
    assert.deepEqual(Object.keys((asId.json() as { error: { fields: object } }).error.fields), ["id"]);
  });
});

describe("criterio 10: sin sesión, toda la bandeja da 401", () => {
  test("cada ruta de la bandeja da 401 sin cabecera y con un token que no vale, sin tocar nada; todas están apuntadas para la prueba general", async () => {
    const t = await createTestApp({ now: NOW });
    try {
      const message = await makeMessage(t.db);
      const routes: ["GET" | "PATCH" | "DELETE", string][] = [
        ["GET", "/inbox/summary"],
        ["GET", "/subscribers"],
        ["GET", "/subscribers/export.csv"],
        ["PATCH", "/subscribers/:id"],
        ["DELETE", "/subscribers/:id"],
        ["GET", "/messages"],
        ["GET", "/messages/:id"],
        ["PATCH", "/messages/:id"],
        ["DELETE", "/messages/:id"],
        ["GET", "/bookings"],
        ["GET", "/bookings/:id"],
        ["PATCH", "/bookings/:id"],
        ["DELETE", "/bookings/:id"],
      ];
      const listed = new Set(t.app.adminRoutes.map((route) => `${route.method} ${route.url}`));
      for (const [method, path] of routes) {
        const url = `${ADMIN_PREFIX}${path.replace(":id", String(message.id))}`;
        assert.ok(listed.has(`${method} ${ADMIN_PREFIX}${path}`), `${method} ${path} no está en app.adminRoutes`);
        const payload = method === "PATCH" ? { status: "leido" } : undefined;
        for (const headers of [{}, { authorization: `Bearer ${"x".repeat(43)}` }, { authorization: "Basic YWRtaW46YWRtaW4=" }]) {
          const response = await t.app.inject({ method, url, headers, payload });
          assert.equal(response.statusCode, 401, `${method} ${path}`);
          assert.deepEqual(response.json(), UNAUTHORIZED, `${method} ${path}`);
        }
      }
      const head = await t.app.inject({ method: "HEAD", url: `${ADMIN_PREFIX}/subscribers/export.csv` });
      assert.equal(head.statusCode, 401, "también HEAD");
      const untouched = await t.db.contactMessage.findUniqueOrThrow({ where: { id: message.id } });
      assert.equal(untouched.status, "nuevo", "nada cambió ni se borró");
    } finally {
      await t.close();
    }
  });
});

describe("criterio 12: ni ipHash ni unsubscribeToken salen por la API", () => {
  test("ni las claves ni sus valores aparecen en las respuestas de los formularios ni en las de la bandeja (también el CSV)", async () => {
    const t = await createTestApp({ now: NOW });
    try {
      const admin = await authHeader(t, "admin");
      const email = uniqueEmail();
      const responses = [
        await postForm(t, "subscribe", { email, source: "home" }),
        await postForm(t, "contact", contactPayload()),
        await postForm(t, "booking", bookingPayload()),
        await postForm(t, "contact", contactPayload({ website: "x" })),
      ];
      const subscriber = await t.db.subscriber.findUniqueOrThrow({ where: { email } });
      const message = await t.db.contactMessage.findFirstOrThrow({ where: { status: "nuevo" } });
      const booking = await t.db.bookingRequest.findFirstOrThrow();
      const secrets = [subscriber.unsubscribeToken, subscriber.ipHash, message.ipHash, booking.ipHash];
      assert.ok(secrets.every((secret) => typeof secret === "string" && secret.length > 0), "hay algo que buscar");

      const patch = (url: string, status: string) =>
        t.app.inject({ method: "PATCH", url: `${ADMIN_PREFIX}${url}`, headers: admin, payload: { status } });
      responses.push(
        await get(t, "/inbox/summary", admin),
        await get(t, "/subscribers", admin),
        await get(t, "/subscribers/export.csv", admin),
        await get(t, "/messages", admin),
        await get(t, `/messages/${message.id}`, admin),
        await get(t, "/bookings", admin),
        await get(t, `/bookings/${booking.id}`, admin),
        await patch(`/subscribers/${subscriber.id}`, "baja"),
        await patch(`/messages/${message.id}`, "leido"),
        await patch(`/bookings/${booking.id}`, "en-curso"),
      );
      for (const response of responses) {
        assert.ok(response.statusCode === 200, `${response.statusCode} ${response.body}`);
        assert.doesNotMatch(response.body, /ipHash|unsubscribeToken/);
        for (const secret of secrets) assert.ok(!response.body.includes(String(secret)), "un valor secreto sale en la respuesta");
      }
    } finally {
      await t.close();
    }
  });
});

describe("documentación del buzón", () => {
  test("las rutas salen en /docs/json con su etiqueta y su resumen; los cuerpos, con los nombres de la web; la exportación, como text/csv", async () => {
    const t = await createTestApp();
    try {
      const response = await t.app.inject({ method: "GET", url: "/docs/json" });
      assert.equal(response.statusCode, 200);
      type Operation = {
        tags?: string[];
        summary?: string;
        requestBody?: { content: Record<string, { schema: { properties?: Record<string, unknown>; required?: string[] } }> };
        responses: Record<string, { content?: Record<string, unknown> }>;
      };
      const paths = (response.json() as { paths: Record<string, Record<string, Operation>> }).paths;

      const expected: [string, string, string][] = [
        [`${API_PREFIX}/subscribe`, "post", "Público · Formularios"],
        [`${API_PREFIX}/contact`, "post", "Público · Formularios"],
        [`${API_PREFIX}/booking`, "post", "Público · Formularios"],
        [`${ADMIN_PREFIX}/inbox/summary`, "get", "Admin · Buzón"],
        [`${ADMIN_PREFIX}/subscribers`, "get", "Admin · Buzón"],
        [`${ADMIN_PREFIX}/subscribers/export.csv`, "get", "Admin · Buzón"],
        [`${ADMIN_PREFIX}/subscribers/{id}`, "patch", "Admin · Buzón"],
        [`${ADMIN_PREFIX}/subscribers/{id}`, "delete", "Admin · Buzón"],
        [`${ADMIN_PREFIX}/messages`, "get", "Admin · Buzón"],
        [`${ADMIN_PREFIX}/messages/{id}`, "get", "Admin · Buzón"],
        [`${ADMIN_PREFIX}/messages/{id}`, "patch", "Admin · Buzón"],
        [`${ADMIN_PREFIX}/messages/{id}`, "delete", "Admin · Buzón"],
        [`${ADMIN_PREFIX}/bookings`, "get", "Admin · Buzón"],
        [`${ADMIN_PREFIX}/bookings/{id}`, "get", "Admin · Buzón"],
        [`${ADMIN_PREFIX}/bookings/{id}`, "patch", "Admin · Buzón"],
        [`${ADMIN_PREFIX}/bookings/{id}`, "delete", "Admin · Buzón"],
      ];
      for (const [path, method, tag] of expected) {
        const operation = paths[path]?.[method];
        assert.ok(operation, `${method.toUpperCase()} ${path} no está documentada`);
        assert.deepEqual(operation.tags, [tag], path);
        assert.ok(operation.summary && !operation.summary.endsWith("."), `${path}: resumen sin punto final`);
      }

      const booking = paths[`${API_PREFIX}/booking`]?.["post"]?.requestBody?.content["application/json"]?.schema;
      assert.deepEqual(Object.keys(booking?.properties ?? {}), [
        "nombre",
        "email",
        "telefono",
        "fecha",
        "personas",
        "tipo",
        "mensaje",
        "website",
      ]);
      assert.deepEqual(booking?.required, ["nombre", "email", "telefono", "fecha", "personas", "tipo"]);
      const exportResponse = paths[`${ADMIN_PREFIX}/subscribers/export.csv`]?.["get"]?.responses["200"];
      assert.ok(exportResponse?.content?.["text/csv"], "la exportación se documenta como text/csv");
    } finally {
      await t.close();
    }
  });
});
