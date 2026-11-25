import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { BLOCK_REGISTRY } from "../../src/domain/blocks.ts";
import { PAGE_KEYS } from "../../src/domain/lists.ts";
import { ADMIN_PREFIX, API_PREFIX } from "../../src/lib/http.ts";
import type {
  AdminBlockOut,
  AdminPageOut,
  AdminPageSummaryOut,
  PublicPageOut,
} from "../../src/modules/site/pages.schemas.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";
import { authHeader } from "../helpers/auth.ts";
import { makeMedia } from "../helpers/factories.ts";
import { assertError, assertFieldError, MANIFESTO } from "./fixtures.ts";

const PAGE_NOT_FOUND = "Esa página no existe.";
const FRASE = "Música feita para conectar coa *pista*.";

describe("páginas y bloques", () => {
  let t: TestApp;
  let editor: { authorization: string };

  before(async () => {
    t = await createTestApp({ now: "2026-11-24T12:00:00Z" });
    editor = await authHeader(t, "editor");
  });
  after(async () => {
    await t.close();
  });

  function getPublic(key: string) {
    return t.app.inject({ method: "GET", url: `${API_PREFIX}/pages/${key}` });
  }
  function getAdmin(key: string) {
    return t.app.inject({ method: "GET", url: `${ADMIN_PREFIX}/pages/${key}`, headers: editor });
  }
  function patch(key: string, payload: object) {
    return t.app.inject({ method: "PATCH", url: `${ADMIN_PREFIX}/pages/${key}`, headers: editor, payload });
  }
  function putBlocks(key: string, group: string, items: unknown) {
    return t.app.inject({
      method: "PUT",
      url: `${ADMIN_PREFIX}/pages/${key}/blocks/${group}`,
      headers: editor,
      payload: { items } as object,
    });
  }
  async function blockRows(key: string, group: string) {
    return t.db.pageBlock.findMany({ where: { page: { key }, group }, orderBy: [{ position: "asc" }, { id: "asc" }] });
  }

  test("criterio 4: una clave de página desconocida da 404, en público y en administración", async () => {
    assertError(await getPublic("faq"), 404, "not_found", PAGE_NOT_FOUND);
    assertError(await getAdmin("faq"), 404, "not_found", PAGE_NOT_FOUND);
    assertError(await patch("faq", { seoTitle: "FAQ" }), 404, "not_found", PAGE_NOT_FOUND);
    assertError(await putBlocks("faq", "secciones", []), 404, "not_found", PAGE_NOT_FOUND);
    assertError(await getPublic("Club"), 404, "not_found", PAGE_NOT_FOUND);
    assert.equal(await t.db.page.count({ where: { key: "faq" } }), 0);
  });

  test("criterio 4: no hay forma de crear ni de borrar páginas (POST /admin/pages y DELETE /admin/pages/club dan 404)", async () => {
    await patch("club", { seoTitle: "El club" });
    const pagesBefore = await t.db.page.count();
    const create = await t.app.inject({
      method: "POST",
      url: `${ADMIN_PREFIX}/pages`,
      headers: editor,
      payload: { key: "nueva", seoTitle: "Nueva" },
    });
    assertError(create, 404, "not_found");
    assertError(await t.app.inject({ method: "DELETE", url: `${ADMIN_PREFIX}/pages/club`, headers: editor }), 404, "not_found");
    assertError(await t.app.inject({ method: "PUT", url: `${ADMIN_PREFIX}/pages/club`, headers: editor, payload: {} }), 404, "not_found");
    assert.equal(await t.db.page.count(), pagesBefore);
    assert.equal(await t.db.page.count({ where: { key: "club" } }), 1);
  });

  test("una página conocida que aún no tiene fila sale vacía, con todos los grupos del registro y sin crear la fila", async () => {
    const response = await getPublic("entradas");
    assert.equal(response.statusCode, 200, response.body);
    assert.deepEqual(response.json(), {
      key: "entradas",
      seo: { title: null, description: null, ogTitle: null, ogDescription: null, ogImage: null },
      hero: { eyebrow: null, title: null, lead: null, leadLang: null, alt: null },
      blocks: { pasos: [], secciones: [] },
    });
    const admin = (await getAdmin("entradas")).json<AdminPageOut>();
    assert.equal(admin.updatedAt, null);
    assert.deepEqual(admin.blocks, { pasos: [], secciones: [] });
    assert.equal(await t.db.page.count({ where: { key: "entradas" } }), 0);
  });

  test("PATCH crea la página en la primera escritura, solo cambia lo que llega y null (o vacío) vacía", async () => {
    const first = await patch("agenda", { seoTitle: "Agenda de Barullo", heroLead: "Primer párrafo.\n\nSegundo." });
    assert.equal(first.statusCode, 200, first.body);
    const created = first.json<AdminPageOut>();
    assert.equal(created.key, "agenda");
    assert.equal(created.seoTitle, "Agenda de Barullo");
    assert.equal(created.heroLead, "Primer párrafo.\n\nSegundo.");
    assert.ok(created.updatedAt !== null);
    assert.equal(await t.db.page.count({ where: { key: "agenda" } }), 1);

    const second = await patch("agenda", { heroTitle: "Lo que viene", seoTitle: null, heroLead: "  " });
    const updated = second.json<AdminPageOut>();
    assert.equal(updated.heroTitle, "Lo que viene");
    assert.equal(updated.seoTitle, null);
    assert.equal(updated.heroLead, null);

    const untouched = await patch("agenda", {});
    assert.equal(untouched.statusCode, 200);
    assert.equal(untouched.json<AdminPageOut>().heroTitle, "Lo que viene", "sin campos, no cambia nada");

    const row = await t.db.page.findUnique({ where: { key: "agenda" } });
    assert.equal(row?.heroTitle, "Lo que viene");
    assert.equal(row?.seoTitle, null);
  });

  test("PATCH valida: heroLeadLang de dos letras minúsculas, textos de una línea y ningún campo desconocido", async () => {
    await patch("club", { heroLeadLang: "gl" });
    assertFieldError(
      await patch("club", { heroLeadLang: "GL" }),
      "heroLeadLang",
      "Tiene que ser un código de idioma de dos letras minúsculas, como gl o es.",
    );
    assertFieldError(await patch("club", { heroLeadLang: "gal" }), "heroLeadLang");
    assertFieldError(await patch("club", { seoTitle: "Dos\nlíneas" }), "seoTitle", "Tiene que ser una sola línea.");
    assertFieldError(await patch("club", { key: "otra" }), "_");
    assertFieldError(await patch("club", { ogImageId: "3" }), "ogImageId");
    assert.equal((await t.db.page.findUnique({ where: { key: "club" } }))?.heroLeadLang, "gl");
  });

  test("PATCH con ogImageId de una imagen que no existe da 400 en ogImageId; con una que existe sale desplegada en seo.ogImage", async () => {
    assertFieldError(await patch("home", { ogImageId: 999_999, seoTitle: "Inicio" }), "ogImageId", "No existe esa imagen.");
    assert.equal(await t.db.page.count({ where: { key: "home" } }), 0, "no se crea la página");

    const media = await makeMedia(t.db, { kind: "imagen", alt: "Neón de Barullo" });
    const response = await patch("home", { ogImageId: media.id, ogTitle: "Barullo · Club de música en Vigo" });
    assert.equal(response.statusCode, 200, response.body);
    assert.equal(response.json<AdminPageOut>().ogImage?.id, media.id);

    const page = (await getPublic("home")).json<PublicPageOut>();
    assert.deepEqual(page.seo.ogImage, {
      id: media.id,
      src: `http://test.local/uploads/${media.storageKey}`,
      width: 1600,
      height: 1067,
      alt: "Neón de Barullo",
      focus: { x: 50, y: 50 },
    });
    assert.equal(page.seo.ogTitle, "Barullo · Club de música en Vigo");
    assert.equal(page.seo.title, null);
  });

  test("criterio 5: un bloque con imagen la devuelve desplegada", async () => {
    const pista = await makeMedia(t.db, { alt: "Chica bailando en la pista", focusX: 45, focusY: 50 });
    const cabina = await makeMedia(t.db, { alt: "DJ en la cabina" });
    const response = await putBlocks("club", "carrete", [
      { mediaId: pista.id, title: "La pista" },
      { mediaId: cabina.id, title: "La cabina" },
    ]);
    assert.equal(response.statusCode, 200, response.body);
    const saved = response.json<{ items: AdminBlockOut[] }>().items;
    assert.deepEqual(
      saved.map((block) => ({ position: block.position, mediaId: block.mediaId, mediaSrc: block.media?.src })),
      [
        { position: 0, mediaId: pista.id, mediaSrc: `http://test.local/uploads/${pista.storageKey}` },
        { position: 1, mediaId: cabina.id, mediaSrc: `http://test.local/uploads/${cabina.storageKey}` },
      ],
    );

    const page = (await getPublic("club")).json<PublicPageOut>();
    const [first] = page.blocks["carrete"] ?? [];
    assert.deepEqual(first, {
      key: null,
      eyebrow: null,
      title: "La pista",
      text: null,
      paragraphs: [],
      icon: null,
      media: {
        id: pista.id,
        src: `http://test.local/uploads/${pista.storageKey}`,
        width: 1600,
        height: 1067,
        alt: "Chica bailando en la pista",
        focus: { x: 45, y: 50 },
      },
      href: null,
      ctaLabel: null,
      lang: null,
    });
    assert.ok(!("mediaId" in (first ?? {})), "en público, la imagen va desplegada y no su identificador");
  });

  test("criterio 5: el manifiesto (un bloque con cinco párrafos separados por líneas en blanco) sale con paragraphs de cinco elementos y conserva su lang", async () => {
    const text = MANIFESTO.join("\n\n");
    const response = await putBlocks("club", "manifiesto", [{ text, lang: "gl" }]);
    assert.equal(response.statusCode, 200, response.body);
    await putBlocks("club", "frase", [{ text: FRASE, lang: "gl" }]);

    const page = (await getPublic("club")).json<PublicPageOut>();
    const [manifiesto] = page.blocks["manifiesto"] ?? [];
    assert.ok(manifiesto);
    assert.equal(manifiesto.paragraphs.length, 5);
    assert.deepEqual(manifiesto.paragraphs, [...MANIFESTO]);
    assert.equal(manifiesto.text, text, "text sale tal cual");
    assert.equal(manifiesto.lang, "gl");
    assert.deepEqual(page.blocks["frase"], [
      {
        key: null,
        eyebrow: null,
        title: null,
        text: FRASE,
        paragraphs: [FRASE],
        icon: null,
        media: null,
        href: null,
        ctaLabel: null,
        lang: "gl",
      },
    ]);
    assert.deepEqual(Object.keys(page.blocks), Object.keys(BLOCK_REGISTRY.club), "todos los grupos de la página, en su orden");
  });

  test("criterio 3: sustituir un grupo de bloques es atómico; un elemento sin un campo obligatorio no cambia nada", async () => {
    const valores = [
      { title: "Raíces urbanas", text: "Nacimos de la música urbana española y vamos más allá." },
      { title: "Hecho a mano", text: "Un proyecto independiente y artesanal." },
    ];
    assert.equal((await putBlocks("club", "valores", valores)).statusCode, 200);
    const before = await blockRows("club", "valores");
    assert.equal(before.length, 2);

    const response = await putBlocks("club", "valores", [
      { title: "Talento emergente", text: "Damos sitio a lo nuevo." },
      { title: "Pista segura" },
    ]);
    assertFieldError(response, "items.1.text", "Hace falta este campo.");
    assert.deepEqual(await blockRows("club", "valores"), before, "el grupo sigue intacto");
  });

  test("criterio 3: sustituir un grupo de bloques es atómico; un mediaId que no existe da 400 en items.<n>.mediaId y no cambia nada", async () => {
    const existing = await makeMedia(t.db);
    assert.equal((await putBlocks("club", "carrete", [{ mediaId: existing.id, title: "Focos" }])).statusCode, 200);
    const before = await blockRows("club", "carrete");

    const response = await putBlocks("club", "carrete", [
      { mediaId: existing.id, title: "Focos" },
      { mediaId: 999_998, title: "No existe" },
      { mediaId: existing.id, title: "Otra vez" },
      { mediaId: 999_999, title: "Tampoco" },
    ]);
    assert.equal(response.statusCode, 400);
    assert.deepEqual(response.json(), {
      error: {
        code: "validation_error",
        message: "Revisa los campos marcados.",
        fields: { "items.1.mediaId": ["No existe esa imagen."], "items.3.mediaId": ["No existe esa imagen."] },
      },
    });
    assert.deepEqual(await blockRows("club", "carrete"), before, "el grupo sigue intacto");
  });

  test("criterio 3: una página sin fila no se crea si sus bloques no valen", async () => {
    const response = await putBlocks("propon", "tipos", [{ title: "Concierto" }, { mediaId: 999_999 }]);
    assert.equal(response.statusCode, 400);
    assert.equal(await t.db.page.count({ where: { key: "propon" } }), 0);
  });

  test("los bloques guardados de un grupo que el registro no define para la página no salen ni se cuentan", async () => {
    await patch("links", { seoTitle: "Enlaces" });
    const page = await t.db.page.findUnique({ where: { key: "links" } });
    assert.ok(page);
    await t.db.pageBlock.create({ data: { pageId: page.id, group: "viejo", position: 0, title: "De otra versión" } });

    const pub = (await getPublic("links")).json<PublicPageOut>();
    assert.deepEqual(pub.blocks, { secciones: [] });
    const admin = (await getAdmin("links")).json<AdminPageOut>();
    assert.deepEqual(admin.blocks, { secciones: [] });
    const list = (await t.app.inject({ method: "GET", url: `${ADMIN_PREFIX}/pages`, headers: editor })).json<{
      items: AdminPageSummaryOut[];
    }>();
    assert.deepEqual(list.items.find((item) => item.key === "links")?.groups, [{ group: "secciones", count: 0 }]);
  });

  test("criterio 11: un grupo que la página no tiene da 404", async () => {
    assertError(await putBlocks("club", "pasos", [{ title: "Uno", text: "Dos" }]), 404, "not_found", "Esta página no tiene ese grupo de bloques.");
    assertError(await putBlocks("home", "valores", []), 404, "not_found");
    assert.equal(await t.db.pageBlock.count({ where: { group: "pasos" } }), 0);
  });

  test("criterio 11: un campo obligatorio ausente o demasiados elementos dan 400 con la ruta del campo", async () => {
    assertFieldError(await putBlocks("entradas", "pasos", [{ icon: "ticket", title: "Compra" }]), "items.0.text", "Hace falta este campo.");
    assertFieldError(await putBlocks("club", "frase", []), "items", "Tiene que tener 1 elemento.");
    const tooMany = Array.from({ length: 7 }, (_value, index) => ({ title: `Paso ${index}`, text: "Texto" }));
    assertFieldError(await putBlocks("entradas", "pasos", tooMany), "items", "Como mucho 6 elementos.");
    assertFieldError(
      await putBlocks("club", "puentes", [{ title: "Agenda", href: "/agenda" }]),
      "items",
      "Tiene que tener 2 elementos.",
    );
    assert.equal(await t.db.pageBlock.count({ where: { group: "pasos" } }), 0);
  });

  test("reenviar tal cual lo que devuelve GET (id, position, media, paragraphs) da 400; un elemento que no es un objeto, también", async () => {
    await putBlocks("club", "frase", [{ text: FRASE, lang: "gl" }]);
    const admin = (await getAdmin("club")).json<AdminPageOut>();
    const response = await putBlocks("club", "frase", admin.blocks["frase"]);
    assert.equal(response.statusCode, 400);
    const fields = Object.keys(response.json<{ error: { fields: Record<string, string[]> } }>().error.fields);
    for (const field of ["id", "position", "media"]) assert.ok(fields.includes(`items.0.${field}`), field);

    const pub = (await getPublic("club")).json<PublicPageOut>();
    assertFieldError(await putBlocks("club", "frase", pub.blocks["frase"]), "items.0.paragraphs", "No es un campo de bloque.");
    assertFieldError(await putBlocks("club", "frase", ["texto suelto"]), "items.0", "Cada elemento tiene que ser un objeto.");
    assertFieldError(await putBlocks("club", "frase", "texto suelto"), "items", "Tiene que ser una lista.");
  });

  test("GET /admin/pages/:key devuelve los campos planos y los bloques con id, position, sus nueve campos y media desplegada", async () => {
    const media = await makeMedia(t.db);
    await putBlocks("club", "puentes", [
      { title: "La agenda", href: "/agenda", mediaId: media.id },
      { title: "La galería", href: "/galeria", mediaId: media.id },
    ]);
    const response = await getAdmin("club");
    assert.equal(response.statusCode, 200, response.body);
    const page = response.json<AdminPageOut>();
    assert.deepEqual(Object.keys(page.blocks), Object.keys(BLOCK_REGISTRY.club));
    const [agenda] = page.blocks["puentes"] ?? [];
    assert.ok(agenda);
    assert.deepEqual(Object.keys(agenda).sort(), [
      "ctaLabel",
      "eyebrow",
      "href",
      "icon",
      "id",
      "key",
      "lang",
      "media",
      "mediaId",
      "position",
      "text",
      "title",
    ]);
    assert.equal(agenda.position, 0);
    assert.equal(agenda.mediaId, media.id);
    assert.equal(agenda.media?.id, media.id);
    for (const field of [
      "seoTitle",
      "seoDescription",
      "ogTitle",
      "ogDescription",
      "ogImageId",
      "ogImage",
      "heroEyebrow",
      "heroTitle",
      "heroLead",
      "heroLeadLang",
      "heroAlt",
      "updatedAt",
    ]) {
      assert.ok(field in page, field);
    }
  });

  test("GET /admin/pages lista las diez páginas en el orden de PAGE_KEYS, con el número de bloques de cada grupo del registro", async () => {
    await putBlocks("contacto", "asuntos", [{ title: "Booking" }, { title: "Prensa" }, { title: "Otro" }]);
    const response = await t.app.inject({ method: "GET", url: `${ADMIN_PREFIX}/pages`, headers: editor });
    assert.equal(response.statusCode, 200, response.body);
    const pages = response.json<{ items: AdminPageSummaryOut[] }>().items;
    assert.deepEqual(
      pages.map((page) => page.key),
      [...PAGE_KEYS],
    );
    for (const page of pages) {
      assert.deepEqual(
        page.groups.map((group) => group.group),
        Object.keys(BLOCK_REGISTRY[page.key]),
        page.key,
      );
    }
    const contacto = pages.find((page) => page.key === "contacto");
    assert.deepEqual(contacto?.groups, [
      { group: "vias", count: 0 },
      { group: "asuntos", count: 3 },
      { group: "secciones", count: 0 },
    ]);
    const galeria = pages.find((page) => page.key === "galeria");
    assert.equal(galeria?.updatedAt, null, "una página sin fila sale vacía");
  });
});
