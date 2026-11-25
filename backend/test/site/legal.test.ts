import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { ADMIN_PREFIX, API_PREFIX } from "../../src/lib/http.ts";
import type {
  AdminLegalDocOut,
  AdminLegalSummaryOut,
  PublicLegalDocOut,
  PublicLegalSummaryOut,
} from "../../src/modules/site/legal.schemas.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";
import { authHeader } from "../helpers/auth.ts";
import { makeMedia } from "../helpers/factories.ts";
import { assertError, assertFieldError, seedSite, SITE, SITE_INPUT } from "./fixtures.ts";

/** Como el primer documento de LEGAL_DOCS (src/content/legal.ts), con marcadores en lugar de los datos de SITE. */
const AVISO = {
  slug: "aviso-legal",
  title: "Aviso legal",
  description: "Información legal y condiciones de uso del sitio web de {{site.legalName}}.",
  updatedOn: "2026-10-20",
  sections: [
    {
      heading: "Titular del sitio web",
      body: [
        "Denominación social: {{site.legalName}} [PENDIENTE: razón social completa].",
        "CIF: {{ site.taxId }}.",
        "Domicilio: {{site.street}}, {{site.postalCode}} {{site.city}}, {{site.region}}.",
        "Correo electrónico: {{site.email}}. Teléfono: {{site.phone}}.",
      ],
    },
    {
      heading: "Objeto",
      body: [
        "Este aviso regula el acceso y uso del sitio {{site.url}}, propiedad del titular indicado. El acceso implica la aceptación de estas condiciones.",
        "El titular se reserva el derecho a modificar en cualquier momento la presentación, configuración y contenidos del sitio.",
      ],
    },
  ],
};

/** Lo que la web pinta hoy para AVISO, interpolando SITE como hace src/content/legal.ts. */
function avisoAsTheWebShowsIt(email: string = SITE.email): PublicLegalDocOut {
  return {
    slug: "aviso-legal",
    title: "Aviso legal",
    description: `Información legal y condiciones de uso del sitio web de ${SITE.legalName}.`,
    updatedOn: "2026-10-20",
    sections: [
      {
        heading: "Titular del sitio web",
        body: [
          `Denominación social: ${SITE.legalName} [PENDIENTE: razón social completa].`,
          "CIF: [PENDIENTE].",
          `Domicilio: ${SITE.address.street}, ${SITE.address.postalCode} ${SITE.address.city}, ${SITE.address.region}.`,
          `Correo electrónico: ${email}. Teléfono: ${SITE.phone}.`,
        ],
      },
      {
        heading: "Objeto",
        body: [
          `Este aviso regula el acceso y uso del sitio ${SITE.url}, propiedad del titular indicado. El acceso implica la aceptación de estas condiciones.`,
          "El titular se reserva el derecho a modificar en cualquier momento la presentación, configuración y contenidos del sitio.",
        ],
      },
    ],
  };
}

const PRIVACIDAD = {
  slug: "privacidad",
  title: "Política de privacidad",
  description: "Cómo trata {{site.legalName}} los datos personales recogidos a través de la web.",
  updatedOn: "2026-10-20",
  sections: [{ heading: "Tus derechos", body: ["Puedes ejercer tus derechos escribiendo a {{site.email}}."] }],
};

const CREDITOS = {
  slug: "creditos",
  title: "Créditos de fotos",
  description: "Autoría y licencia de las fotografías de demostración de la web.",
  updatedOn: "2026-10-21",
  sections: [
    {
      heading: "Fotos de demostración",
      body: [
        "Mientras el club no publique su propio material, parte de las fotos de la web son de Unsplash (licencia Unsplash) y de Wikimedia Commons, con las licencias que se indican abajo.",
      ],
    },
    { heading: "Wikimedia Commons", body: ["{{media.credits}}"] },
  ],
};

describe("textos legales", () => {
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

  function create(doc: object) {
    return t.app.inject({ method: "POST", url: `${ADMIN_PREFIX}/legal`, headers: editor, payload: doc });
  }
  function replace(id: number, doc: object) {
    return t.app.inject({ method: "PUT", url: `${ADMIN_PREFIX}/legal/${id}`, headers: editor, payload: doc });
  }
  function getAdmin(id: number | string) {
    return t.app.inject({ method: "GET", url: `${ADMIN_PREFIX}/legal/${id}`, headers: editor });
  }
  function getPublic(slug: string) {
    return t.app.inject({ method: "GET", url: `${API_PREFIX}/legal/${slug}` });
  }
  /** El id del documento con ese slug, creándolo si aún no existe. */
  async function idOf(doc: { slug: string }): Promise<number> {
    const existing = await t.db.legalDoc.findUnique({ where: { slug: doc.slug } });
    if (existing) return existing.id;
    const response = await create(doc);
    assert.equal(response.statusCode, 201, response.body);
    return response.json<AdminLegalDocOut>().id;
  }

  test("criterio 6: un legal con marcadores sale resuelto en público y sin tocar en administración", async () => {
    const created = await create(AVISO);
    assert.equal(created.statusCode, 201, created.body);
    const saved = created.json<AdminLegalDocOut>();
    assert.deepEqual(saved, { id: saved.id, ...AVISO }, "POST devuelve el documento sin resolver");

    const pub = await getPublic("aviso-legal");
    assert.equal(pub.statusCode, 200, pub.body);
    assert.deepEqual(pub.json(), avisoAsTheWebShowsIt(), "como lo pinta hoy la web");

    const admin = await getAdmin(saved.id);
    assert.equal(admin.statusCode, 200);
    assert.deepEqual(admin.json(), { id: saved.id, ...AVISO });

    const row = await t.db.legalSection.findFirst({ where: { docId: saved.id }, orderBy: { position: "asc" } });
    assert.equal(row?.body, AVISO.sections[0]?.body.join("\n\n"), "en la base, los marcadores tal cual y los párrafos unidos");
  });

  test("criterio 6: un marcador desconocido no se puede guardar; 400 en la ruta del campo y no se guarda nada", async () => {
    const before = await t.db.legalDoc.count();
    const body = ["Correo: {{site.email}}.", "Fax: {{site.fax}}."];
    const response = await create({ ...PRIVACIDAD, slug: "con-fax", sections: [{ heading: "Contacto", body }] });
    assertFieldError(response, "sections.0.body.1", "Marcador desconocido: {{site.fax}}.");
    assert.equal(await t.db.legalDoc.count(), before);

    const id = await idOf(AVISO);
    const changed = await replace(id, { ...AVISO, description: "Aviso de {{ site.razonSocial }}." });
    assertFieldError(changed, "description", "Marcador desconocido: {{site.razonSocial}}.");
    assert.equal((await t.db.legalDoc.findUnique({ where: { id } }))?.description, AVISO.description, "no cambia nada");
  });

  test("criterio 7: cambiar el correo del sitio (PUT /admin/site) cambia el texto público de los legales sin editarlos", async () => {
    const id = await idOf(AVISO);
    const withSections = { sections: { orderBy: { id: "asc" } } } as const;
    const docBefore = await t.db.legalDoc.findUnique({ where: { id }, include: withSections });
    assert.deepEqual((await getPublic("aviso-legal")).json(), avisoAsTheWebShowsIt());

    const put = await t.app.inject({
      method: "PUT",
      url: `${ADMIN_PREFIX}/site`,
      headers: editor,
      payload: { ...SITE_INPUT, email: "legal@barulloclub.com" },
    });
    assert.equal(put.statusCode, 200, put.body);

    assert.deepEqual((await getPublic("aviso-legal")).json(), avisoAsTheWebShowsIt("legal@barulloclub.com"));
    assert.deepEqual((await getAdmin(id)).json(), { id, ...AVISO }, "en administración, el marcador sigue tal cual");
    assert.deepEqual(
      await t.db.legalDoc.findUnique({ where: { id }, include: withSections }),
      docBefore,
      "el documento no se ha editado",
    );

    await t.app.inject({ method: "PUT", url: `${ADMIN_PREFIX}/site`, headers: editor, payload: SITE_INPUT });
  });

  test("GET /legal lista por id (el orden de creación) con la descripción resuelta; GET /admin/legal, sin resolver y con id", async () => {
    const avisoId = await idOf(AVISO);
    const privacidadId = await idOf(PRIVACIDAD);

    const pub = await t.app.inject({ method: "GET", url: `${API_PREFIX}/legal` });
    assert.equal(pub.statusCode, 200, pub.body);
    const items = pub.json<{ items: PublicLegalSummaryOut[] }>().items;
    assert.deepEqual(
      items.filter((item) => item.slug === "aviso-legal" || item.slug === "privacidad"),
      [
        {
          slug: "aviso-legal",
          title: "Aviso legal",
          description: "Información legal y condiciones de uso del sitio web de Barullo Club.",
          updatedOn: "2026-10-20",
        },
        {
          slug: "privacidad",
          title: "Política de privacidad",
          description: "Cómo trata Barullo Club los datos personales recogidos a través de la web.",
          updatedOn: "2026-10-20",
        },
      ],
    );

    const admin = await t.app.inject({ method: "GET", url: `${ADMIN_PREFIX}/legal`, headers: editor });
    const adminItems = admin.json<{ items: AdminLegalSummaryOut[] }>().items;
    assert.deepEqual(
      adminItems.map((item) => item.id),
      [...adminItems.map((item) => item.id)].sort((a, b) => a - b),
      "por id",
    );
    assert.deepEqual(
      adminItems.find((item) => item.id === privacidadId),
      {
        id: privacidadId,
        slug: PRIVACIDAD.slug,
        title: PRIVACIDAD.title,
        description: PRIVACIDAD.description,
        updatedOn: PRIVACIDAD.updatedOn,
      },
    );
    assert.ok(adminItems.some((item) => item.id === avisoId));
  });

  test("un slug repetido da 409 «Ya hay un documento con ese slug.», al crear y al sustituir, sin cambiar nada", async () => {
    await idOf(AVISO);
    const privacidadId = await idOf(PRIVACIDAD);
    const count = await t.db.legalDoc.count();
    assertError(await create({ ...PRIVACIDAD, title: "Otra" }), 409, "conflict", "Ya hay un documento con ese slug.");
    assert.equal(await t.db.legalDoc.count(), count);

    assertError(
      await replace(privacidadId, { ...PRIVACIDAD, slug: "aviso-legal" }),
      409,
      "conflict",
      "Ya hay un documento con ese slug.",
    );
    assert.equal((await t.db.legalDoc.findUnique({ where: { id: privacidadId } }))?.slug, "privacidad");
  });

  test("PUT /admin/legal/:id sustituye el documento y todas sus secciones", async () => {
    const id = await idOf({ ...PRIVACIDAD, slug: "para-sustituir" });
    const next = {
      slug: "sustituido",
      title: "Política nueva",
      description: "Otra descripción de {{site.name}}.",
      updatedOn: "2026-11-24",
      sections: [
        { heading: "Primera", body: ["Uno."] },
        { heading: "Segunda", body: ["Dos.", "Tres."] },
        { heading: "Tercera", body: ["Cuatro."] },
      ],
    };
    const response = await replace(id, next);
    assert.equal(response.statusCode, 200, response.body);
    assert.deepEqual(response.json(), { id, ...next });
    assert.deepEqual((await getAdmin(id)).json(), { id, ...next });
    const sections = await t.db.legalSection.findMany({ where: { docId: id }, orderBy: { position: "asc" } });
    assert.deepEqual(
      sections.map(({ heading, position }) => ({ heading, position })),
      [
        { heading: "Primera", position: 0 },
        { heading: "Segunda", position: 1 },
        { heading: "Tercera", position: 2 },
      ],
    );
    assert.equal((await getPublic("sustituido")).json<PublicLegalDocOut>().description, "Otra descripción de Barullo.");
    assertError(await getPublic("para-sustituir"), 404, "not_found");
  });

  test("DELETE /admin/legal/:id da 204, borra el documento con sus secciones y después da 404", async () => {
    const id = await idOf({ ...PRIVACIDAD, slug: "para-borrar" });
    const response = await t.app.inject({ method: "DELETE", url: `${ADMIN_PREFIX}/legal/${id}`, headers: editor });
    assert.equal(response.statusCode, 204);
    assert.equal(response.body, "");
    assert.equal(await t.db.legalDoc.count({ where: { id } }), 0);
    assert.equal(await t.db.legalSection.count({ where: { docId: id } }), 0);
    assertError(
      await t.app.inject({ method: "DELETE", url: `${ADMIN_PREFIX}/legal/${id}`, headers: editor }),
      404,
      "not_found",
      "Ese documento no existe.",
    );
    assertError(await getAdmin(id), 404, "not_found", "Ese documento no existe.");
  });

  test("lo que no existe da 404 (público por slug, administración por id) y un id que no es un número, 400", async () => {
    assertError(await getPublic("no-existe"), 404, "not_found", "Ese documento no existe.");
    assertError(await getAdmin(999_999), 404, "not_found", "Ese documento no existe.");
    assertError(await replace(999_999, PRIVACIDAD), 404, "not_found", "Ese documento no existe.");
    assertFieldError(await getAdmin("aviso-legal"), "id", "Tiene que ser un identificador: un número entero positivo.");
  });

  test("validación del documento: secciones, párrafos, día, slug y campos desconocidos", async () => {
    const before = await t.db.legalDoc.count();
    const valid = { ...PRIVACIDAD, slug: "validacion" };
    assertFieldError(await create({ ...valid, sections: [] }), "sections", "Hace falta al menos una sección.");
    assertFieldError(
      await create({ ...valid, sections: [{ heading: "Vacía", body: [] }] }),
      "sections.0.body",
      "Hace falta al menos un párrafo.",
    );
    assertFieldError(
      await create({ ...valid, sections: [{ heading: "Rara", body: ["Uno.\n\nDos."] }] }),
      "sections.0.body.0",
      "Un párrafo no puede tener líneas en blanco: sepáralo en dos.",
    );
    assertFieldError(await create({ ...valid, sections: [{ heading: "Texto", body: "Uno." }] }), "sections.0.body");
    assertFieldError(await create({ ...valid, updatedOn: "2026-02-30" }), "updatedOn", "No es un día válido: AAAA-MM-DD.");
    assertFieldError(await create({ ...valid, slug: "Con Mayusculas" }), "slug", "Solo minúsculas, números y guiones.");
    assertFieldError(await create({ ...valid, id: 3 }), "_");
    assertFieldError(
      await create({ ...valid, sections: [{ heading: "Una", body: ["Uno."], position: 0 }] }),
      "sections.0",
    );
    const tooMany = Array.from({ length: 51 }, (_value, index) => ({ heading: `Sección ${index}`, body: ["Texto."] }));
    assertFieldError(await create({ ...valid, sections: tooMany }), "sections", "Como mucho 50 secciones.");
    assert.equal(await t.db.legalDoc.count(), before);
  });
});

describe("textos legales sin ajustes del sitio", () => {
  let t: TestApp;
  let editor: { authorization: string };

  before(async () => {
    t = await createTestApp({ now: "2026-11-24T12:00:00Z" });
    editor = await authHeader(t, "editor");
  });
  after(async () => {
    await t.close();
  });

  test("sin ajustes del sitio, todos los marcadores site.* salen como [PENDIENTE]", async () => {
    const created = await t.app.inject({ method: "POST", url: `${ADMIN_PREFIX}/legal`, headers: editor, payload: AVISO });
    assert.equal(created.statusCode, 201, created.body);
    const doc = (await t.app.inject({ method: "GET", url: `${API_PREFIX}/legal/aviso-legal` })).json<PublicLegalDocOut>();
    assert.equal(doc.description, "Información legal y condiciones de uso del sitio web de [PENDIENTE].");
    assert.deepEqual(doc.sections[0]?.body, [
      "Denominación social: [PENDIENTE] [PENDIENTE: razón social completa].",
      "CIF: [PENDIENTE].",
      "Domicilio: [PENDIENTE], [PENDIENTE] [PENDIENTE], [PENDIENTE].",
      "Correo electrónico: [PENDIENTE]. Teléfono: [PENDIENTE].",
    ]);
    const list = (await t.app.inject({ method: "GET", url: `${API_PREFIX}/legal` })).json<{ items: PublicLegalSummaryOut[] }>();
    assert.equal(list.items[0]?.description, "Información legal y condiciones de uso del sitio web de [PENDIENTE].");
  });
});

describe("sección de créditos {{media.credits}} (criterio 10)", () => {
  let t: TestApp;
  let editor: { authorization: string };
  let creditosId: number;

  before(async () => {
    t = await createTestApp({ now: "2026-11-24T12:00:00Z" });
    editor = await authHeader(t, "editor");
    await seedSite(t.db);
    const created = await t.app.inject({ method: "POST", url: `${ADMIN_PREFIX}/legal`, headers: editor, payload: CREDITOS });
    assert.equal(created.statusCode, 201, created.body);
    creditosId = created.json<AdminLegalDocOut>().id;
  });
  after(async () => {
    await t.close();
  });

  async function publicCreditos(): Promise<PublicLegalDocOut> {
    const response = await t.app.inject({ method: "GET", url: `${API_PREFIX}/legal/creditos` });
    assert.equal(response.statusCode, 200, response.body);
    return response.json<PublicLegalDocOut>();
  }

  test("criterio 10: sin ninguna imagen con licencia, la sección no sale", async () => {
    await makeMedia(t.db);
    await t.db.media.updateMany({ data: { license: null } });
    const doc = await publicCreditos();
    assert.deepEqual(
      doc.sections.map((section) => section.heading),
      ["Fotos de demostración"],
    );
  });

  test("criterio 10: con dos imágenes con licencia, la sección sale con dos párrafos en el formato exacto, por id", async () => {
    const commons = await makeMedia(t.db, {
      creditTitle: "File:Bob Beaman Nightclub Munich 4.jpg",
      author: "Arnold Jaeger Werner",
      license: "CC BY 2.0",
      sourceUrl: "https://commons.wikimedia.org/wiki/File:Bob_Beaman_Nightclub_Munich_4.jpg",
    });
    await makeMedia(t.db, { creditTitle: "Sin licencia", author: "Nadie" });
    const own = await makeMedia(t.db, { license: "CC0" });

    const doc = await publicCreditos();
    assert.deepEqual(doc.sections, [
      { heading: "Fotos de demostración", body: CREDITOS.sections[0]?.body },
      {
        heading: "Wikimedia Commons",
        body: [
          "Bob Beaman Nightclub Munich 4.jpg. Autoría: Arnold Jaeger Werner. Licencia: CC BY 2.0. Fuente: https://commons.wikimedia.org/wiki/File:Bob_Beaman_Nightclub_Munich_4.jpg",
          `Imagen ${own.id}. Autoría: desconocida. Licencia: CC0.`,
        ],
      },
    ]);
    assert.ok(commons.id < own.id);

    const admin = await t.app.inject({ method: "GET", url: `${ADMIN_PREFIX}/legal/${creditosId}`, headers: editor });
    assert.deepEqual(admin.json<AdminLegalDocOut>().sections[1], { heading: "Wikimedia Commons", body: ["{{media.credits}}"] });
  });

  test("criterio 10: {{media.credits}} mezclado con texto no se puede guardar", async () => {
    const message = "{{media.credits}} tiene que ir solo en su sección.";
    const base = { ...CREDITOS, slug: "creditos-mezclados" };
    const mixedInParagraph = await t.app.inject({
      method: "POST",
      url: `${ADMIN_PREFIX}/legal`,
      headers: editor,
      payload: { ...base, sections: [{ heading: "Fotos", body: ["Estas son: {{media.credits}}"] }] },
    });
    assertFieldError(mixedInParagraph, "sections.0.body.0", message);

    const withOtherParagraph = await t.app.inject({
      method: "PUT",
      url: `${ADMIN_PREFIX}/legal/${creditosId}`,
      headers: editor,
      payload: { ...CREDITOS, sections: [{ heading: "Fotos", body: ["{{media.credits}}", "Gracias a todos."] }] },
    });
    assertFieldError(withOtherParagraph, "sections.0.body.0", message);
    assert.equal(await t.db.legalDoc.count({ where: { slug: "creditos-mezclados" } }), 0);
    assert.equal(await t.db.legalSection.count({ where: { docId: creditosId } }), CREDITOS.sections.length, "no cambia nada");
  });
});
