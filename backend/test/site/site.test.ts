import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { MENUS } from "../../src/domain/lists.ts";
import { ADMIN_PREFIX, API_PREFIX } from "../../src/lib/http.ts";
import type {
  AdminSiteOut,
  OpeningHoursOut,
  PublicSiteOut,
  SocialLinkOut,
} from "../../src/modules/site/settings.schemas.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";
import { authHeader } from "../helpers/auth.ts";
import { makeMedia } from "../helpers/factories.ts";
import {
  assertError,
  assertFieldError,
  HOURS_INPUT,
  NAV,
  seedSite,
  SITE,
  SITE_INPUT,
  SOCIALS_INPUT,
} from "./fixtures.ts";

const PUBLIC_SITE = `${API_PREFIX}/site`;
const ADMIN_SITE = `${ADMIN_PREFIX}/site`;
const SITE_NOT_CONFIGURED = "El sitio no está configurado todavía.";

describe("sitio: lectura pública (GET /site)", () => {
  let t: TestApp;

  before(async () => {
    t = await createTestApp({ now: "2026-11-24T12:00:00Z" });
  });
  after(async () => {
    await t.close();
  });

  async function getSite(): Promise<PublicSiteOut> {
    const response = await t.app.inject({ method: "GET", url: PUBLIC_SITE });
    assert.equal(response.statusCode, 200, response.body);
    return response.json<PublicSiteOut>();
  }

  test("sin ajustes todavía, GET /site da 404 «El sitio no está configurado todavía.»", async () => {
    assertError(await t.app.inject({ method: "GET", url: PUBLIC_SITE }), 404, "not_found", SITE_NOT_CONFIGURED);
  });

  test("criterio 1: GET /site tiene la forma de SITE; cada clave de src/content/site.ts sale con el mismo valor", async () => {
    await seedSite(t.db);
    const site: Record<string, unknown> = await getSite();
    for (const [key, value] of Object.entries(SITE)) assert.deepEqual(site[key], value, `la clave ${key}`);
    // address y geo anidados, socials por red y en su orden.
    assert.deepEqual(site["address"], SITE.address);
    assert.deepEqual(site["geo"], SITE.geo);
    assert.deepEqual(Object.keys(site["socials"] as object), Object.keys(SITE.socials));
  });

  test("lo que SITE no tenía: taxId, registryInfo, priceRange, orgImage desplegada, socialLinks y los cinco menús", async () => {
    await seedSite(t.db);
    const media = await makeMedia(t.db, { kind: "imagen", alt: "La pista llena", focusX: 40, focusY: 60 });
    await t.db.siteSettings.update({ where: { id: 1 }, data: { orgImageId: media.id, taxId: "B00000000" } });
    await t.db.navLink.deleteMany();
    await t.db.navLink.createMany({
      data: [...NAV].reverse().map((link, index) => ({
        menu: "header",
        label: link.label,
        href: link.href,
        position: NAV.length - 1 - index,
      })),
    });

    const site = await getSite();

    assert.equal(site.taxId, "B00000000");
    assert.equal(site.registryInfo, null);
    assert.equal(site.priceRange, "€€");
    assert.deepEqual(site.orgImage, {
      id: media.id,
      src: `http://test.local/uploads/${media.storageKey}`,
      width: 1600,
      height: 1067,
      alt: "La pista llena",
      focus: { x: 40, y: 60 },
    });
    assert.deepEqual(
      site.socialLinks,
      SOCIALS_INPUT.map((social) => ({ network: social.network, label: social.label, url: social.url })),
    );
    assert.deepEqual(Object.keys(site.nav), [...MENUS], "los cinco menús, aunque estén vacíos");
    assert.deepEqual(
      site.nav.header,
      NAV.map((link) => ({ label: link.label, href: link.href, description: null })),
      "por posición",
    );
    for (const menu of MENUS.filter((name) => name !== "header")) assert.deepEqual(site.nav[menu], [], menu);
  });

  test("criterio 2: con jueves 23:59–05:30 y viernes y sábado 23:59–06:30, el horario agrupado da dos entradas, como SITE.openingHours", async () => {
    await seedSite(t.db);
    const site = await getSite();
    assert.equal(site.openingHours.length, 2);
    assert.deepEqual(site.openingHours, SITE.openingHours);
  });

  test("criterio 2: con los días guardados en otro orden, el horario agrupado sale igual", async () => {
    await seedSite(t.db);
    await t.db.openingHours.deleteMany();
    for (const weekday of ["Saturday", "Thursday", "Friday"]) {
      const day = HOURS_INPUT.find((item) => item.weekday === weekday);
      assert.ok(day);
      await t.db.openingHours.create({ data: day });
    }
    assert.deepEqual((await getSite()).openingHours, SITE.openingHours);
  });

  test("los días no seguidos con el mismo horario van juntos, y los grupos salen en el orden de su primer día", async () => {
    await seedSite(t.db);
    await t.db.openingHours.deleteMany();
    await t.db.openingHours.createMany({
      data: [
        { weekday: "Sunday", opens: "18:00", closes: "22:00" },
        { weekday: "Wednesday", opens: "20:00", closes: "23:00" },
        { weekday: "Tuesday", opens: "18:00", closes: "22:00" },
        { weekday: "Monday", opens: "20:00", closes: "23:00" },
      ],
    });
    assert.deepEqual((await getSite()).openingHours, [
      { days: ["Monday", "Wednesday"], opens: "20:00", closes: "23:00" },
      { days: ["Tuesday", "Sunday"], opens: "18:00", closes: "22:00" },
    ]);
  });

  test("sin horario guardado, openingHours es una lista vacía", async () => {
    await seedSite(t.db);
    await t.db.openingHours.deleteMany();
    assert.deepEqual((await getSite()).openingHours, []);
  });
});

describe("sitio: administración de ajustes, redes y horario", () => {
  let t: TestApp;
  let editor: { authorization: string };

  before(async () => {
    t = await createTestApp({ now: "2026-11-24T12:00:00Z" });
    editor = await authHeader(t, "editor");
  });
  after(async () => {
    await t.close();
  });

  function putSite(payload: unknown) {
    return t.app.inject({ method: "PUT", url: ADMIN_SITE, headers: editor, payload: payload as object });
  }

  test("sin ajustes todavía, GET /admin/site da 404", async () => {
    assertError(await t.app.inject({ method: "GET", url: ADMIN_SITE, headers: editor }), 404, "not_found", SITE_NOT_CONFIGURED);
  });

  test("PUT /admin/site crea los ajustes con id 1; taxId, registryInfo y orgImageId valen null si faltan", async () => {
    const response = await putSite(SITE_INPUT);
    assert.equal(response.statusCode, 200, response.body);
    const saved = response.json<AdminSiteOut>();
    assert.deepEqual({ ...saved, updatedAt: "…" }, {
      ...SITE_INPUT,
      taxId: null,
      registryInfo: null,
      orgImageId: null,
      orgImage: null,
      updatedAt: "…",
    });
    assert.match(saved.updatedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);

    const rows = await t.db.siteSettings.findMany();
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.id, 1);
    assert.equal(rows[0]?.email, SITE.email);

    const read = await t.app.inject({ method: "GET", url: ADMIN_SITE, headers: editor });
    assert.equal(read.statusCode, 200);
    assert.deepEqual(read.json(), saved, "GET devuelve lo mismo que el PUT");
  });

  test("un segundo PUT /admin/site sustituye los ajustes (texto normalizado, correo en minúsculas) y sigue habiendo una sola fila", async () => {
    const response = await putSite({
      ...SITE_INPUT,
      name: "  Barullo Club  ",
      email: "  CONTACTO@Barulloclub.com ",
      taxId: "B12345678",
      registryInfo: "Registro Mercantil de Pontevedra.\n\nTomo 1, folio 2, hoja 3.",
    });
    assert.equal(response.statusCode, 200, response.body);
    const saved = response.json<AdminSiteOut>();
    assert.equal(saved.name, "Barullo Club");
    assert.equal(saved.email, "contacto@barulloclub.com");
    assert.equal(saved.taxId, "B12345678");
    assert.equal(saved.registryInfo, "Registro Mercantil de Pontevedra.\n\nTomo 1, folio 2, hoja 3.");
    assert.equal(await t.db.siteSettings.count(), 1);

    // Lo que falta vuelve a null: es una sustitución entera.
    const again = await putSite(SITE_INPUT);
    assert.equal(again.json<AdminSiteOut>().taxId, null);
    assert.equal((await t.db.siteSettings.findUnique({ where: { id: 1 } }))?.registryInfo, null);
  });

  test("PUT /admin/site con orgImageId de una imagen que existe la devuelve desplegada", async () => {
    const media = await makeMedia(t.db, { kind: "imagen" });
    const response = await putSite({ ...SITE_INPUT, orgImageId: media.id });
    assert.equal(response.statusCode, 200, response.body);
    const saved = response.json<AdminSiteOut>();
    assert.equal(saved.orgImageId, media.id);
    assert.equal(saved.orgImage?.id, media.id);
    assert.equal(saved.orgImage?.src, `http://test.local/uploads/${media.storageKey}`);
  });

  test("PUT /admin/site con orgImageId de una imagen que no existe da 400 en orgImageId y no cambia nada", async () => {
    await putSite(SITE_INPUT);
    const before = await t.db.siteSettings.findUnique({ where: { id: 1 } });
    assertFieldError(await putSite({ ...SITE_INPUT, name: "Otro nombre", orgImageId: 999_999 }), "orgImageId", "No existe esa imagen.");
    assert.deepEqual(await t.db.siteSettings.findUnique({ where: { id: 1 } }), before);
  });

  test("PUT /admin/site/hours sustituye el horario entero y lo devuelve de lunes a domingo", async () => {
    const response = await t.app.inject({
      method: "PUT",
      url: `${ADMIN_SITE}/hours`,
      headers: editor,
      payload: { items: [HOURS_INPUT[2], HOURS_INPUT[0], HOURS_INPUT[1]] },
    });
    assert.equal(response.statusCode, 200, response.body);
    const items = response.json<{ items: OpeningHoursOut[] }>().items;
    assert.deepEqual(
      items.map(({ weekday, opens, closes }) => ({ weekday, opens, closes })),
      HOURS_INPUT,
    );
    assert.equal(await t.db.openingHours.count(), 3);

    const site = (await t.app.inject({ method: "GET", url: PUBLIC_SITE })).json<PublicSiteOut>();
    assert.deepEqual(site.openingHours, SITE.openingHours, "guardados en otro orden, el horario agrupado sale igual");

    const cleared = await t.app.inject({ method: "PUT", url: `${ADMIN_SITE}/hours`, headers: editor, payload: { items: [] } });
    assert.deepEqual(cleared.json(), { items: [] });
    assert.equal(await t.db.openingHours.count(), 0);
  });

  test("criterio 9: una red inactiva no sale ni en socials ni en socialLinks públicos, y sí en administración", async () => {
    await putSite(SITE_INPUT);
    const payload = {
      items: SOCIALS_INPUT.map((social) => (social.network === "tiktok" ? { ...social, isActive: false } : social)),
    };
    const response = await t.app.inject({ method: "PUT", url: `${ADMIN_SITE}/socials`, headers: editor, payload });
    assert.equal(response.statusCode, 200, response.body);
    const items = response.json<{ items: SocialLinkOut[] }>().items;
    assert.deepEqual(
      items.map(({ network, isActive, position }) => ({ network, isActive, position })),
      SOCIALS_INPUT.map((social, position) => ({ network: social.network, isActive: social.network !== "tiktok", position })),
      "en administración salen todas, en el orden recibido; isActive vale true si falta",
    );
    const read = await t.app.inject({ method: "GET", url: `${ADMIN_SITE}/socials`, headers: editor });
    assert.deepEqual(read.json(), { items }, "GET /admin/site/socials también la devuelve");

    const site = (await t.app.inject({ method: "GET", url: PUBLIC_SITE })).json<PublicSiteOut>();
    assert.equal(site.socials.tiktok, undefined);
    assert.deepEqual(Object.keys(site.socials), ["instagram", "soundcloud", "spotify", "youtube", "ra"]);
    assert.ok(!site.socialLinks.some((link) => link.network === "tiktok"));
    assert.equal(site.socialLinks.length, 5);
  });

  test("PUT /admin/site/socials guarda las redes en el orden recibido, y en público salen por ese orden", async () => {
    await putSite(SITE_INPUT);
    const reversed = [...SOCIALS_INPUT].reverse();
    const response = await t.app.inject({
      method: "PUT",
      url: `${ADMIN_SITE}/socials`,
      headers: editor,
      payload: { items: reversed },
    });
    assert.equal(response.statusCode, 200, response.body);
    const rows = await t.db.socialLink.findMany({ orderBy: { position: "asc" } });
    assert.deepEqual(
      rows.map(({ network, position }) => ({ network, position })),
      reversed.map((social, position) => ({ network: social.network, position })),
    );

    // En público salen por position, no por el orden en que se insertaron las filas.
    await t.db.socialLink.update({ where: { network: "ra" }, data: { position: 10 } });
    const site = (await t.app.inject({ method: "GET", url: PUBLIC_SITE })).json<PublicSiteOut>();
    const expected = reversed.map((social) => social.network).filter((network) => network !== "ra");
    assert.deepEqual(Object.keys(site.socials), [...expected, "ra"]);
    assert.deepEqual(
      site.socialLinks.map((link) => link.network),
      [...expected, "ra"],
    );
  });

  test("GET /admin/site/socials devuelve lo que guardó PUT /admin/site/socials: todas las redes, también las inactivas, por position", async () => {
    const items = [...SOCIALS_INPUT]
      .reverse()
      .map((social) => (social.network === "youtube" || social.network === "ra" ? { ...social, isActive: false } : social));
    const put = await t.app.inject({ method: "PUT", url: `${ADMIN_SITE}/socials`, headers: editor, payload: { items } });
    assert.equal(put.statusCode, 200, put.body);

    const response = await t.app.inject({ method: "GET", url: `${ADMIN_SITE}/socials`, headers: editor });
    assert.equal(response.statusCode, 200, response.body);
    assert.deepEqual(response.json(), put.json(), "la misma forma y el mismo contenido que la respuesta del PUT");
    const saved = response.json<{ items: SocialLinkOut[] }>().items;
    assert.equal(saved.length, 6);
    assert.deepEqual(
      saved.filter((social) => !social.isActive).map((social) => social.network),
      ["ra", "youtube"],
    );

    // Por position, no por el orden en que se insertaron las filas.
    await t.db.socialLink.update({ where: { network: "ra" }, data: { position: 10 } });
    const reordered = (await t.app.inject({ method: "GET", url: `${ADMIN_SITE}/socials`, headers: editor })).json<{
      items: SocialLinkOut[];
    }>();
    assert.deepEqual(
      reordered.items.map((social) => social.network),
      [...items.map((social) => social.network).filter((network) => network !== "ra"), "ra"],
    );
  });

  test("GET /admin/site/hours devuelve lo que guardó PUT /admin/site/hours: sin agrupar y de lunes a domingo", async () => {
    const put = await t.app.inject({
      method: "PUT",
      url: `${ADMIN_SITE}/hours`,
      headers: editor,
      payload: { items: [HOURS_INPUT[2], HOURS_INPUT[0], HOURS_INPUT[1]] },
    });
    assert.equal(put.statusCode, 200, put.body);

    const response = await t.app.inject({ method: "GET", url: `${ADMIN_SITE}/hours`, headers: editor });
    assert.equal(response.statusCode, 200, response.body);
    assert.deepEqual(response.json(), put.json(), "la misma forma y el mismo contenido que la respuesta del PUT");
    assert.deepEqual(
      response.json<{ items: OpeningHoursOut[] }>().items.map(({ weekday, opens, closes }) => ({ weekday, opens, closes })),
      HOURS_INPUT,
      "un elemento por día (viernes y sábado no se agrupan), de lunes a domingo",
    );
  });

  test("sin redes ni horario guardados, GET /admin/site/socials y GET /admin/site/hours devuelven { items: [] }, no 404", async () => {
    await t.db.socialLink.deleteMany();
    await t.db.openingHours.deleteMany();
    for (const url of [`${ADMIN_SITE}/socials`, `${ADMIN_SITE}/hours`]) {
      const response = await t.app.inject({ method: "GET", url, headers: editor });
      assert.equal(response.statusCode, 200, `${url}: ${response.body}`);
      assert.deepEqual(response.json(), { items: [] }, url);
    }
  });
});

describe("sitio: PATCH /admin/site", () => {
  let t: TestApp;
  let editor: { authorization: string };

  before(async () => {
    t = await createTestApp({ now: "2026-11-24T12:00:00Z" });
    editor = await authHeader(t, "editor");
  });
  after(async () => {
    await t.close();
  });

  function patchSite(payload: object) {
    return t.app.inject({ method: "PATCH", url: ADMIN_SITE, headers: editor, payload });
  }

  test("sin ajustes todavía, PATCH /admin/site da 404 y no crea nada", async () => {
    assertError(await patchSite({ phone: "+34 600 00 00 00" }), 404, "not_found", "El sitio no está configurado todavía: créalo con PUT.");
    assert.equal(await t.db.siteSettings.count(), 0);
  });

  test("cambiar solo phone deja lo demás intacto y sale en GET /site", async () => {
    await seedSite(t.db);
    const before = await t.db.siteSettings.findUnique({ where: { id: 1 } });
    const response = await patchSite({ phone: "+34 600 11 22 33" });
    assert.equal(response.statusCode, 200, response.body);
    const saved = response.json<AdminSiteOut>();
    assert.equal(saved.phone, "+34 600 11 22 33");
    const after = await t.db.siteSettings.findUnique({ where: { id: 1 } });
    assert.deepEqual({ ...after, phone: "", updatedAt: null }, { ...before, phone: "", updatedAt: null });
    const site = (await t.app.inject({ method: "GET", url: PUBLIC_SITE })).json<PublicSiteOut>();
    assert.equal(site.phone, "+34 600 11 22 33");
    assert.equal(site.email, SITE.email);
  });

  test("taxId, registryInfo y orgImageId admiten null; orgImageId tiene que existir", async () => {
    await seedSite(t.db);
    const media = await makeMedia(t.db, { kind: "imagen" });
    assert.equal((await patchSite({ taxId: "B1", orgImageId: media.id })).json<AdminSiteOut>().orgImage?.id, media.id);
    const cleared = (await patchSite({ taxId: null, orgImageId: null })).json<AdminSiteOut>();
    assert.equal(cleared.taxId, null);
    assert.equal(cleared.orgImageId, null);
    assertFieldError(await patchSite({ orgImageId: 999_999 }), "orgImageId", "No existe esa imagen.");
  });

  test("cualquier dato se vacía con null o con un texto vacío, y la lectura pública lo da como null", async () => {
    await seedSite(t.db);
    const cleared = (
      await patchSite({ name: null, phone: "", street: "  ", email: null, lat: null, capacity: null, minAge: null, defaultTicketProvider: null })
    ).json<AdminSiteOut>();
    assert.equal(cleared.name, null);
    assert.equal(cleared.phone, null);
    assert.equal(cleared.street, null);
    assert.equal(cleared.email, null);
    assert.equal(cleared.lat, null);
    assert.equal(cleared.capacity, null);
    assert.equal(cleared.minAge, null);
    assert.equal(cleared.defaultTicketProvider, null);
    assert.equal(cleared.city, SITE.city, "lo que no llega no se toca");
    const site = (await t.app.inject({ method: "GET", url: PUBLIC_SITE })).json<PublicSiteOut>();
    assert.equal(site.name, null);
    assert.equal(site.phone, null);
    assert.equal(site.address.street, null);
    assert.equal(site.geo, null, "sin latitud no hay punto en el mapa");
    assert.equal(site.defaultTicketProvider, null);
  });

  test("un campo desconocido o un correo malo dan 400 y no cambian nada", async () => {
    await seedSite(t.db);
    const before = await t.db.siteSettings.findUnique({ where: { id: 1 } });
    assertFieldError(await patchSite({ phone: "1", web: "x" }), "_");
    assertFieldError(await patchSite({ phone: "1", email: "no-es-correo" }), "email", "No es un correo válido.");
    assertFieldError(await patchSite({ updatedAt: "2026-01-01T00:00:00Z" }), "_");
    assert.deepEqual(await t.db.siteSettings.findUnique({ where: { id: 1 } }), before);
  });
});

describe("sitio: validaciones (criterio 8)", () => {
  let t: TestApp;
  let editor: { authorization: string };

  before(async () => {
    t = await createTestApp({ now: "2026-11-24T12:00:00Z" });
    editor = await authHeader(t, "editor");
    await seedSite(t.db);
  });
  after(async () => {
    await t.close();
  });

  async function assertSiteUnchanged(run: () => Promise<void>): Promise<void> {
    const before = await t.db.siteSettings.findUnique({ where: { id: 1 } });
    await run();
    assert.deepEqual(await t.db.siteSettings.findUnique({ where: { id: 1 } }), before, "los ajustes no cambian");
  }

  function putSite(payload: object) {
    return t.app.inject({ method: "PUT", url: ADMIN_SITE, headers: editor, payload });
  }

  const BAD_FIELDS: { field: string; value: unknown; message: string }[] = [
    { field: "email", value: "hola-arroba-barulloclub.com", message: "No es un correo válido." },
    { field: "bookingEmail", value: "booking@", message: "No es un correo válido." },
    { field: "privateEmail", value: "eventos barulloclub.com", message: "No es un correo válido." },
    { field: "url", value: "barulloclub.com", message: "No es una dirección web válida." },
    { field: "url", value: "ftp://barulloclub.com", message: "No es una dirección web válida." },
    { field: "lat", value: 90.5, message: "Tiene que ser una latitud: un número de -90 a 90." },
    { field: "lat", value: -91, message: "Tiene que ser una latitud: un número de -90 a 90." },
    { field: "lng", value: 180.01, message: "Tiene que ser una longitud: un número de -180 a 180." },
    { field: "lng", value: -200, message: "Tiene que ser una longitud: un número de -180 a 180." },
    { field: "lng", value: "-8.7196", message: "Tiene que ser una longitud: un número de -180 a 180." },
    { field: "country", value: "es", message: "Tiene que ser un código de país de dos letras mayúsculas, como ES." },
    { field: "country", value: "ESP", message: "Tiene que ser un código de país de dos letras mayúsculas, como ES." },
    { field: "locale", value: "es_ES", message: "Tiene que ser un código de idioma y país, como es-ES." },
    { field: "locale", value: "es-es", message: "Tiene que ser un código de idioma y país, como es-ES." },
    { field: "locale", value: "es", message: "Tiene que ser un código de idioma y país, como es-ES." },
    { field: "capacity", value: -1, message: "Tiene que ser un número entero de 0 a 2147483647." },
    { field: "capacity", value: 2_147_483_648, message: "Tiene que ser un número entero de 0 a 2147483647." },
    { field: "capacity", value: 400.5, message: "Tiene que ser un número entero de 0 a 2147483647." },
    { field: "minAge", value: 100, message: "Tiene que ser un número entero de 0 a 99." },
    { field: "priceRange", value: "€€€€€€€€€€€", message: "Como mucho 10 caracteres." },
    { field: "tagline", value: "Dos\nlíneas", message: "Tiene que ser una sola línea." },
    { field: "orgImageId", value: 0, message: "Tiene que ser un identificador: un número entero positivo." },
  ];

  for (const { field, value, message } of BAD_FIELDS) {
    test(`PUT /admin/site rechaza ${field} = ${JSON.stringify(value)} con 400 en ${field}, sin cambiar nada`, async () => {
      await assertSiteUnchanged(async () => {
        assertFieldError(await putSite({ ...SITE_INPUT, [field]: value }), field, message);
      });
    });
  }

  test("PUT /admin/site rechaza un proveedor de entradas que no existe", async () => {
    await assertSiteUnchanged(async () => {
      assertFieldError(await putSite({ ...SITE_INPUT, defaultTicketProvider: "ticketmaster" }), "defaultTicketProvider");
    });
  });

  test("PUT /admin/site rechaza un campo desconocido en el cuerpo", async () => {
    await assertSiteUnchanged(async () => {
      const response = await putSite({ ...SITE_INPUT, web: "https://barulloclub.com" });
      assertFieldError(response, "_");
      assert.match(response.json<{ error: { fields: Record<string, string[]> } }>().error.fields["_"]?.[0] ?? "", /web/);
    });
  });

  test("PUT /admin/site admite un cuerpo vacío: todos los datos quedan sin rellenar", async () => {
    const empty = await createTestApp({ now: "2026-11-24T12:00:00Z" });
    try {
      const headers = await authHeader(empty, "editor");
      const response = await empty.app.inject({ method: "PUT", url: ADMIN_SITE, headers, payload: {} });
      assert.equal(response.statusCode, 200, response.body);
      const { updatedAt: _updatedAt, ...fields } = response.json<AdminSiteOut>();
      for (const [field, value] of Object.entries(fields)) assert.equal(value, null, field);
      const site = await empty.app.inject({ method: "GET", url: PUBLIC_SITE });
      assert.equal(site.statusCode, 200, site.body);
      assert.equal(site.json<PublicSiteOut>().phone, null);
    } finally {
      await empty.close();
    }
  });

  test("PUT /admin/site/hours rechaza horas que no son HH:MM, sin cambiar el horario", async () => {
    for (const opens of ["25:00", "9:30", "23:59:00", "23h59"]) {
      const response = await t.app.inject({
        method: "PUT",
        url: `${ADMIN_SITE}/hours`,
        headers: editor,
        payload: { items: [{ weekday: "Thursday", opens, closes: "05:30" }] },
      });
      assertFieldError(response, "items.0.opens", "No es una hora válida: HH:MM, de 00:00 a 23:59.");
    }
    assert.deepEqual(
      (await t.db.openingHours.findMany({ orderBy: { id: "asc" } })).map(({ weekday, opens, closes }) => ({ weekday, opens, closes })),
      HOURS_INPUT,
    );
  });

  test("PUT /admin/site/hours rechaza un día repetido (400 en el repetido) o desconocido, sin cambiar el horario", async () => {
    const repeated = await t.app.inject({
      method: "PUT",
      url: `${ADMIN_SITE}/hours`,
      headers: editor,
      payload: { items: [...HOURS_INPUT, { weekday: "Friday", opens: "22:00", closes: "03:00" }] },
    });
    assertFieldError(repeated, "items.3.weekday", "Ese día ya está en la lista.");

    const unknown = await t.app.inject({
      method: "PUT",
      url: `${ADMIN_SITE}/hours`,
      headers: editor,
      payload: { items: [{ weekday: "Jueves", opens: "23:59", closes: "05:30" }] },
    });
    assertFieldError(unknown, "items.0.weekday");
    assert.equal(await t.db.openingHours.count(), HOURS_INPUT.length);
  });

  test("PUT /admin/site/socials rechaza una red repetida (400 en la repetida), una red que no existe o una URL que no vale, sin cambiar nada", async () => {
    const before = await t.db.socialLink.findMany({ orderBy: { id: "asc" } });
    const cases: { items: object[]; field: string; message?: string }[] = [
      {
        items: [SOCIALS_INPUT[0] ?? {}, SOCIALS_INPUT[1] ?? {}, { ...SOCIALS_INPUT[0], label: "Otra cuenta" }],
        field: "items.2.network",
        message: "Esa red ya está en la lista.",
      },
      { items: [{ network: "facebook", label: "Facebook", url: "https://facebook.com/barullo" }], field: "items.0.network" },
      { items: [{ network: "instagram", label: "Instagram", url: "instagram.com/barulloclub" }], field: "items.0.url" },
      { items: [{ network: "instagram", label: "Instagram", url: "https://instagram.com/b", isActive: "sí" }], field: "items.0.isActive" },
    ];
    for (const { items, field, message } of cases) {
      const response = await t.app.inject({ method: "PUT", url: `${ADMIN_SITE}/socials`, headers: editor, payload: { items } });
      assertFieldError(response, field, message);
    }
    assert.deepEqual(await t.db.socialLink.findMany({ orderBy: { id: "asc" } }), before);
  });
});
