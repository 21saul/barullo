import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { MENUS } from "../../src/domain/lists.ts";
import { ADMIN_PREFIX, API_PREFIX } from "../../src/lib/http.ts";
import type { NavMenuOut, PublicSiteOut } from "../../src/modules/site/settings.schemas.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";
import { authHeader } from "../helpers/auth.ts";
import { assertError, assertFieldError, FOOTER_NAV, NAV, seedSite } from "./fixtures.ts";

const ADMIN_NAV = `${ADMIN_PREFIX}/nav`;

describe("menús", () => {
  let t: TestApp;
  let editor: { authorization: string };

  before(async () => {
    t = await createTestApp({ now: "2026-11-24T12:00:00Z" });
    editor = await authHeader(t, "editor");
  });
  after(async () => {
    await t.close();
  });

  function putMenu(menu: string, items: unknown[]) {
    return t.app.inject({ method: "PUT", url: `${ADMIN_NAV}/${menu}`, headers: editor, payload: { items } });
  }

  async function linksOf(menu: string): Promise<{ label: string; href: string; description: string | null; position: number }[]> {
    const rows = await t.db.navLink.findMany({ where: { menu }, orderBy: [{ position: "asc" }, { id: "asc" }] });
    return rows.map(({ label, href, description, position }) => ({ label, href, description, position }));
  }

  test("GET /admin/nav devuelve los cinco menús en el orden de MENUS, aunque estén vacíos", async () => {
    const response = await t.app.inject({ method: "GET", url: ADMIN_NAV, headers: editor });
    assert.equal(response.statusCode, 200, response.body);
    assert.deepEqual(response.json(), { items: MENUS.map((menu) => ({ menu, links: [] })) });
  });

  test("PUT /admin/nav/:menu sustituye el menú: guarda los enlaces en el orden recibido, con position 0, 1, 2…", async () => {
    const response = await putMenu("header", [...NAV]);
    assert.equal(response.statusCode, 200, response.body);
    const menu = response.json<NavMenuOut>();
    assert.equal(menu.menu, "header");
    assert.deepEqual(
      menu.links.map(({ label, href, description, position }) => ({ label, href, description, position })),
      NAV.map((link, position) => ({ label: link.label, href: link.href, description: null, position })),
    );
    assert.ok(menu.links.every((link) => Number.isInteger(link.id)));
    assert.deepEqual(await linksOf("header"), NAV.map((link, position) => ({ ...link, description: null, position })));

    // Otra vez, en otro orden y con menos enlaces: la lista entera se sustituye.
    const again = await putMenu("header", [NAV[3], NAV[0]]);
    assert.equal(again.statusCode, 200, again.body);
    assert.deepEqual(
      (await linksOf("header")).map(({ label, position }) => ({ label, position })),
      [
        { label: "Contacto", position: 0 },
        { label: "Agenda", position: 1 },
      ],
    );
  });

  test("los enlaces admiten rutas internas con ancla, URL, mailto: y tel:; una descripción vacía se guarda como null", async () => {
    const items = [
      { label: "Manifesto", href: "/club#manifesto", description: "El texto del colectivo" },
      { label: "Instagram", href: "https://instagram.com/barulloclub", description: "" },
      { label: "Correo", href: "mailto:hola@barulloclub.com" },
      { label: "Teléfono", href: "tel:+34986000000", description: null },
    ];
    const response = await putMenu("links", items);
    assert.equal(response.statusCode, 200, response.body);
    assert.deepEqual(
      (await linksOf("links")).map(({ href, description }) => ({ href, description })),
      [
        { href: "/club#manifesto", description: "El texto del colectivo" },
        { href: "https://instagram.com/barulloclub", description: null },
        { href: "mailto:hola@barulloclub.com", description: null },
        { href: "tel:+34986000000", description: null },
      ],
    );
  });

  test("sustituir un menú no toca los demás, y GET /admin/nav devuelve cada uno con sus enlaces en orden", async () => {
    await putMenu("header", [...NAV]);
    await putMenu("footer-noches", [...FOOTER_NAV.Noches]);
    await putMenu("footer-club", [...FOOTER_NAV.Club]);
    await putMenu("footer-legal", [...FOOTER_NAV.Legal]);
    const replaced = await putMenu("footer-noches", [FOOTER_NAV.Noches[0]]);
    assert.equal(replaced.statusCode, 200, replaced.body);

    const response = await t.app.inject({ method: "GET", url: ADMIN_NAV, headers: editor });
    const menus = response.json<{ items: NavMenuOut[] }>().items;
    assert.deepEqual(
      menus.map((menu) => menu.menu),
      [...MENUS],
    );
    const labels = Object.fromEntries(menus.map((menu) => [menu.menu, menu.links.map((link) => link.label)]));
    assert.deepEqual(labels["header"], NAV.map((link) => link.label));
    assert.deepEqual(labels["footer-noches"], ["Agenda"]);
    assert.deepEqual(labels["footer-club"], FOOTER_NAV.Club.map((link) => link.label));
    assert.deepEqual(labels["footer-legal"], FOOTER_NAV.Legal.map((link) => link.label));
    for (const menu of menus) {
      assert.deepEqual(
        menu.links.map((link) => link.position),
        menu.links.map((_link, index) => index),
        `${menu.menu} va en orden`,
      );
    }
  });

  test("criterio 3: sustituir un menú es atómico; si un enlace no valida, no cambia nada", async () => {
    await putMenu("header", [...NAV]);
    const before = await t.db.navLink.findMany({ orderBy: { id: "asc" } });

    const response = await putMenu("header", [
      { label: "Agenda", href: "/agenda" },
      { label: "Entradas", href: "/entradas" },
      { label: "Roto", href: "javascript:alert(1)" },
    ]);
    assertFieldError(
      response,
      "items.2.href",
      "No es un enlace válido: tiene que ser una dirección http(s), mailto:, tel: o una ruta que empiece por /.",
    );
    assert.deepEqual(await t.db.navLink.findMany({ orderBy: { id: "asc" } }), before, "los enlaces siguen intactos");

    const withoutLabel = await putMenu("header", [{ label: "Agenda", href: "/agenda" }, { href: "/club" }]);
    assertFieldError(withoutLabel, "items.1.label");
    const unknownField = await putMenu("header", [{ label: "Agenda", href: "/agenda", target: "_blank" }]);
    assertFieldError(unknownField, "items.0");
    assert.deepEqual(await t.db.navLink.findMany({ orderBy: { id: "asc" } }), before, "los enlaces siguen intactos");
  });

  test("un menú con más de 30 enlaces da 400 en items y no cambia nada", async () => {
    await putMenu("header", [...NAV]);
    const before = await t.db.navLink.count({ where: { menu: "header" } });
    const items = Array.from({ length: 31 }, (_value, index) => ({ label: `Enlace ${index}`, href: `/enlace-${index}` }));
    assertFieldError(await putMenu("header", items), "items", "Como mucho 30 enlaces.");
    assert.equal(await t.db.navLink.count({ where: { menu: "header" } }), before);
  });

  test("un menú desconocido da 404 y no se guarda nada", async () => {
    const before = await t.db.navLink.count();
    assertError(await putMenu("footer", [{ label: "Agenda", href: "/agenda" }]), 404, "not_found", "Ese menú no existe.");
    assert.equal(await t.db.navLink.count(), before);
  });

  test("GET /site lleva los menús con label, href y description, cada uno en su orden", async () => {
    await seedSite(t.db);
    await putMenu("header", [...NAV]);
    await putMenu("links", [{ label: "Entradas", href: "/entradas", description: "Compra tu entrada" }]);
    const site = (await t.app.inject({ method: "GET", url: `${API_PREFIX}/site` })).json<PublicSiteOut>();
    assert.deepEqual(
      site.nav.header,
      NAV.map((link) => ({ label: link.label, href: link.href, description: null })),
    );
    assert.deepEqual(site.nav.links, [{ label: "Entradas", href: "/entradas", description: "Compra tu entrada" }]);
    assert.deepEqual(Object.keys(site.nav), [...MENUS]);
  });
});
