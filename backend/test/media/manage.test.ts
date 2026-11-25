import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, describe, test } from "node:test";
import type { Db } from "../../src/db/index.ts";
import { ADMIN_PREFIX, API_PREFIX } from "../../src/lib/http.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";
import { authHeader } from "../helpers/auth.ts";
import { addPhoto, makeArtist, makeEvent, makeMedia } from "../helpers/factories.ts";
import {
  assertError,
  assertFieldError,
  fakeFetch,
  keyPath,
  NOW,
  notifiedTags,
  REVALIDATE_ENV,
  solidImage,
  uploadImage,
  type UploadedBody,
} from "./helpers.ts";

const IN_USE = "No se puede borrar: la imagen está en uso.";
const MISSING = "Esa imagen no existe.";
const ADMIN_MEDIA_KEYS = [
  "id",
  "src",
  "width",
  "height",
  "alt",
  "focus",
  "kind",
  "mime",
  "bytes",
  "sha256",
  "hasWatermark",
  "hasOriginal",
  "storageKey",
  "creditTitle",
  "author",
  "license",
  "sourceUrl",
  "uploadedById",
  "createdAt",
  "updatedAt",
];

type AdminMedia = Record<string, unknown> & { id: number; alt: string; license: string | null };
type MediaPage = { items: AdminMedia[]; total: number; page: number; pageSize: number };
type Usage = {
  flyerOf: number[];
  coverOf: number[];
  albumOf: number[];
  pageBlocks: number;
  artists: number;
  site: boolean;
  pages: number;
};

const NIGHT = { startsAt: "2027-02-05T23:00", endsAt: "2027-02-06T06:00" };

// Los siete usos de una imagen (plan §5.3).
const USES: Record<string, (db: Db, mediaId: number) => Promise<unknown>> = {
  "cartel de una noche": (db, mediaId) => makeEvent(db, { ...NIGHT, flyerId: mediaId }),
  "portada de una noche": (db, mediaId) => makeEvent(db, { ...NIGHT, coverId: mediaId }),
  "foto de un álbum": async (db, mediaId) => addPhoto(db, (await makeEvent(db, NIGHT)).id, mediaId, 0),
  "bloque de página": async (db, mediaId) => {
    const page = await db.page.create({ data: { key: `bloques-${mediaId}` } });
    return db.pageBlock.create({ data: { pageId: page.id, group: "carrete", position: 0, mediaId } });
  },
  "foto de artista": (db, mediaId) => makeArtist(db, { photoId: mediaId }),
  "imagen del sitio": (db, mediaId) => makeSiteSettings(db, mediaId),
  "imagen de una página": (db, mediaId) => db.page.create({ data: { key: `redes-${mediaId}`, ogImageId: mediaId } }),
};

function makeSiteSettings(db: Db, orgImageId: number) {
  return db.siteSettings.create({
    data: {
      name: "Barullo",
      legalName: "Barullo Noches S.L.",
      city: "Vigo",
      region: "Pontevedra",
      country: "ES",
      locale: "es-ES",
      tagline: "Noches de club",
      url: "https://barullo.example",
      shortDescription: "Club de Vigo.",
      street: "Rúa de proba 1",
      postalCode: "36201",
      lat: 42.24,
      lng: -8.72,
      phone: "+34 600 000 000",
      email: "hola@barullo.example",
      bookingEmail: "reservas@barullo.example",
      privateEmail: "privados@barullo.example",
      openingHoursText: "Viernes y sábado",
      capacity: 500,
      minAge: 18,
      defaultTicketProvider: "fourvenues",
      priceRange: "€€",
      orgImageId,
    },
  });
}

describe("lista de imágenes (GET /admin/media)", () => {
  let t: TestApp;
  let editor: { authorization: string };
  const ids: Record<string, number> = {};
  let eventId: number;

  before(async () => {
    t = await createTestApp({ now: NOW });
    editor = await authHeader(t, "editor");
    ids.foto1 = (await makeMedia(t.db, { kind: "foto" })).id;
    ids.cartel = (await makeMedia(t.db, { kind: "cartel" })).id;
    ids.imagen = (await makeMedia(t.db, { kind: "imagen" })).id;
    ids.foto2 = (await makeMedia(t.db, { kind: "foto" })).id;
    ids.foto3 = (await makeMedia(t.db, { kind: "foto" })).id;
    const event = await makeEvent(t.db, { ...NIGHT, flyerId: ids.cartel });
    eventId = event.id;
    await addPhoto(t.db, event.id, ids.foto2, 0);
    await addPhoto(t.db, event.id, ids.foto1, 1);
  });
  after(async () => {
    await t.close();
  });

  async function list(query: string): Promise<MediaPage> {
    const response = await t.app.inject({ method: "GET", url: `${ADMIN_PREFIX}/media${query}`, headers: editor });
    assert.equal(response.statusCode, 200, response.body);
    return response.json<MediaPage>();
  }

  test("por id descendente, con total, page y pageSize; cada una con la forma de la imagen de administración y sin originalKey", async () => {
    const page = await list("");
    assert.deepEqual(page.items.map((item) => item.id), [ids.foto3, ids.foto2, ids.imagen, ids.cartel, ids.foto1]);
    assert.deepEqual([page.total, page.page, page.pageSize], [5, 1, 20]);
    assert.deepEqual(Object.keys(page.items[0] ?? {}), ADMIN_MEDIA_KEYS);
  });

  test("pagina", async () => {
    const page = await list("?page=2&pageSize=2");
    assert.deepEqual(page.items.map((item) => item.id), [ids.imagen, ids.cartel]);
    assert.deepEqual([page.total, page.page, page.pageSize], [5, 2, 2]);
  });

  test("filtra por tipo", async () => {
    const page = await list("?kind=foto");
    assert.deepEqual(page.items.map((item) => item.id), [ids.foto3, ids.foto2, ids.foto1]);
    assert.equal(page.total, 3);
  });

  test("unused=1 da solo las que no se usan en nada; unused=0 no filtra", async () => {
    const unused = await list("?unused=1");
    assert.deepEqual(unused.items.map((item) => item.id), [ids.foto3, ids.imagen]);
    assert.equal(unused.total, 2);
    assert.equal((await list("?unused=0")).total, 5);
  });

  test("con eventId, las fotos de ese álbum en su orden; con una noche sin fotos o que no existe, ninguna", async () => {
    const album = await list(`?eventId=${eventId}`);
    assert.deepEqual(album.items.map((item) => item.id), [ids.foto2, ids.foto1]);
    assert.equal(album.total, 2);
    assert.deepEqual((await list(`?eventId=${eventId}&pageSize=1&page=2`)).items.map((item) => item.id), [ids.foto1]);
    assert.equal((await list(`?eventId=${eventId}&kind=cartel`)).total, 0);
    assert.equal((await list("?eventId=999999")).total, 0);
  });

  test("una consulta que no vale da 400 en su campo", async () => {
    const get = (query: string) => t.app.inject({ method: "GET", url: `${ADMIN_PREFIX}/media${query}`, headers: editor });
    assertFieldError(await get("?kind=video"), "kind", "Tiene que ser uno de estos valores: foto, cartel, imagen.");
    assertFieldError(await get("?unused=2"), "unused", "Tiene que ser 1 o 0.");
    assertFieldError(await get("?eventId=cero"), "eventId", "Tiene que ser un identificador: un número entero positivo.");
    assertFieldError(await get("?pageSize=0"), "pageSize", "Tiene que ser un número entero de 1 a 100.");
  });
});

describe("una imagen: detalle, modificación y borrado", () => {
  let t: TestApp;
  let editor: { authorization: string };
  let fetch: ReturnType<typeof fakeFetch>;

  before(async () => {
    fetch = fakeFetch();
    t = await createTestApp({ now: NOW, fetch, env: { MEDIA_MAX_EDGE: "200", ...REVALIDATE_ENV } });
    editor = await authHeader(t, "editor");
  });
  after(async () => {
    await t.close();
  });

  const url = (id: number | string) => `${ADMIN_PREFIX}/media/${id}`;
  const tagsSince = (count: number) => notifiedTags(fetch).slice(count);

  async function uploaded(kind = "foto"): Promise<UploadedBody["media"]> {
    const response = await uploadImage(t, editor, await solidImage(160, 120, "jpeg"), { kind });
    assert.equal(response.statusCode, 201, response.body);
    return response.json<UploadedBody>().media;
  }

  test("GET /media/:id da la imagen de administración y dónde se usa: los siete usos", async () => {
    const media = await makeMedia(t.db);
    for (const use of Object.values(USES)) await use(t.db, media.id);
    const flyerOf = await t.db.event.findMany({ where: { flyerId: media.id }, select: { id: true } });
    const coverOf = await t.db.event.findMany({ where: { coverId: media.id }, select: { id: true } });
    const albumOf = await t.db.photo.findMany({ where: { mediaId: media.id }, select: { eventId: true } });

    const response = await t.app.inject({ method: "GET", url: url(media.id), headers: editor });
    assert.equal(response.statusCode, 200, response.body);
    const body = response.json<AdminMedia & { usage: Usage }>();
    assert.deepEqual(Object.keys(body), [...ADMIN_MEDIA_KEYS, "usage"]);
    assert.deepEqual(body.usage, {
      flyerOf: flyerOf.map((event) => event.id),
      coverOf: coverOf.map((event) => event.id),
      albumOf: albumOf.map((photo) => photo.eventId),
      pageBlocks: 1,
      artists: 1,
      site: true,
      pages: 1,
    });
  });

  test("GET /media/:id de una imagen libre: ningún uso; de una que no existe, 404; con un id que no lo es, 400", async () => {
    const media = await makeMedia(t.db);
    const response = await t.app.inject({ method: "GET", url: url(media.id), headers: editor });
    assert.deepEqual(response.json<{ usage: Usage }>().usage, {
      flyerOf: [],
      coverOf: [],
      albumOf: [],
      pageBlocks: 0,
      artists: 0,
      site: false,
      pages: 0,
    });
    assertError(await t.app.inject({ method: "GET", url: url(999999), headers: editor }), 404, "not_found", MISSING);
    for (const id of ["abc", "0", "-3", "2147483648"]) {
      assertFieldError(await t.app.inject({ method: "GET", url: url(id), headers: editor }), "id", "Tiene que ser un identificador: un número entero positivo.");
    }
  });

  test("PATCH cambia el texto alternativo, el foco y los créditos, y avisa también a los legales (créditos)", async () => {
    const media = await makeMedia(t.db);
    const before = fetch.mock.callCount();
    const response = await t.app.inject({
      method: "PATCH",
      url: url(media.id),
      headers: editor,
      payload: {
        alt: "  Cabina de noche ",
        focusX: 30,
        focusY: 70,
        creditTitle: "Pista",
        author: "Ana Pérez",
        license: "CC BY 4.0",
        sourceUrl: "https://commons.example/pista",
      },
    });
    assert.equal(response.statusCode, 200, response.body);
    const body = response.json<AdminMedia>();
    assert.deepEqual(Object.keys(body), ADMIN_MEDIA_KEYS);
    assert.equal(body.alt, "Cabina de noche");
    assert.deepEqual(body.focus, { x: 30, y: 70 });
    const row = await t.db.media.findUniqueOrThrow({ where: { id: media.id } });
    assert.deepEqual(
      [row.alt, row.focusX, row.focusY, row.creditTitle, row.author, row.license, row.sourceUrl],
      ["Cabina de noche", 30, 70, "Pista", "Ana Pérez", "CC BY 4.0", "https://commons.example/pista"],
    );
    assert.deepEqual(tagsSince(before), [["events", "albums", "pages", "site", "legal"]]);
  });

  test("PATCH sin tocar los créditos avisa sin legales; lo que no llega no se toca", async () => {
    const media = await makeMedia(t.db, { license: "CC0", author: "Luis" });
    const before = fetch.mock.callCount();
    const response = await t.app.inject({ method: "PATCH", url: url(media.id), headers: editor, payload: { focusX: 10 } });
    assert.equal(response.statusCode, 200, response.body);
    const row = await t.db.media.findUniqueOrThrow({ where: { id: media.id } });
    assert.deepEqual([row.focusX, row.focusY, row.license, row.author], [10, 50, "CC0", "Luis"]);
    assert.deepEqual(tagsSince(before), [["events", "albums", "pages", "site"]]);
  });

  test("PATCH con null o vacío vacía el campo (y vaciar la licencia también avisa a los legales)", async () => {
    const media = await makeMedia(t.db, { alt: "Algo", license: "CC0", sourceUrl: "https://x.example/a" });
    const before = fetch.mock.callCount();
    const response = await t.app.inject({
      method: "PATCH",
      url: url(media.id),
      headers: editor,
      payload: { alt: null, license: "   ", sourceUrl: null },
    });
    assert.equal(response.statusCode, 200, response.body);
    assert.equal(response.json<AdminMedia>().alt, "");
    const row = await t.db.media.findUniqueOrThrow({ where: { id: media.id } });
    assert.deepEqual([row.alt, row.license, row.sourceUrl], [null, null, null]);
    assert.deepEqual(tagsSince(before), [["events", "albums", "pages", "site", "legal"]]);
  });

  test("PATCH rechaza lo que no vale: campo desconocido (el tipo y el fichero no se cambian), foco fuera de 0-100, URL mala", async () => {
    const media = await makeMedia(t.db);
    const patch = (payload: Record<string, unknown>) => t.app.inject({ method: "PATCH", url: url(media.id), headers: editor, payload });
    assertFieldError(await patch({ kind: "cartel" }), "_", 'Llave desconocida: "kind"');
    assertFieldError(await patch({ storageKey: "otra/clave.jpg" }), "_", 'Llave desconocida: "storageKey"');
    assertFieldError(await patch({ focusX: 101 }), "focusX", "Tiene que ser un número entero de 0 a 100.");
    assertFieldError(await patch({ focusY: 2.5 }), "focusY", "Tiene que ser un número entero de 0 a 100.");
    assertFieldError(await patch({ focusX: "50" }), "focusX", "Tiene que ser un número entero de 0 a 100.");
    assertFieldError(await patch({ sourceUrl: "ftp://servidor/foto.jpg" }), "sourceUrl", "No es una dirección web válida.");
    assertFieldError(await patch({ alt: "a".repeat(192) }), "alt", "Como mucho 191 caracteres.");
    const row = await t.db.media.findUniqueOrThrow({ where: { id: media.id } });
    assert.equal(row.kind, "foto");
    assert.equal(row.focusX, 50);
  });

  test("PATCH de una imagen que no existe da 404", async () => {
    assertError(await t.app.inject({ method: "PATCH", url: url(999999), headers: editor, payload: { alt: "x" } }), 404, "not_found", MISSING);
  });

  for (const [use, makeUse] of Object.entries(USES)) {
    test(`criterio 10: borrar una imagen en uso como ${use} da 409 y no la borra`, async () => {
      const media = await makeMedia(t.db);
      await makeUse(t.db, media.id);
      const response = await t.app.inject({ method: "DELETE", url: url(media.id), headers: editor });
      assertError(response, 409, "conflict", IN_USE);
      assert.equal(await t.db.media.count({ where: { id: media.id } }), 1);
    });
  }

  test("criterio 10: una imagen libre desaparece de la base y del disco (copia pública y original), sin aviso si no tenía licencia", async () => {
    const media = await uploaded();
    const row = await t.db.media.findUniqueOrThrow({ where: { id: media.id } });
    assert.ok(row.originalKey !== null);
    const publicFile = keyPath(t.config.uploadsDir, row.storageKey);
    const originalFile = keyPath(t.config.originalsDir, row.originalKey);
    assert.ok(fs.existsSync(publicFile) && fs.existsSync(originalFile));
    const before = fetch.mock.callCount();

    const response = await t.app.inject({ method: "DELETE", url: url(media.id), headers: editor });
    assert.equal(response.statusCode, 204, response.body);
    assert.equal(response.body, "");
    assert.equal(await t.db.media.count({ where: { id: media.id } }), 0);
    assert.equal(fs.existsSync(publicFile), false);
    assert.equal(fs.existsSync(originalFile), false);
    assert.deepEqual(tagsSince(before), []);
  });

  test("borrar una imagen libre que tenía licencia avisa a los legales (créditos)", async () => {
    const media = await uploaded("imagen");
    await t.db.media.update({ where: { id: media.id }, data: { license: "CC BY-SA 4.0" } });
    const before = fetch.mock.callCount();
    const response = await t.app.inject({ method: "DELETE", url: url(media.id), headers: editor });
    assert.equal(response.statusCode, 204, response.body);
    assert.deepEqual(tagsSince(before), [["legal"]]);
  });

  test("si los ficheros ya no estaban, borrar no es un error", async () => {
    const media = await makeMedia(t.db, { originalKey: "fotos/2027/03/no-esta.jpg" });
    const response = await t.app.inject({ method: "DELETE", url: url(media.id), headers: editor });
    assert.equal(response.statusCode, 204, response.body);
    assert.equal(await t.db.media.count({ where: { id: media.id } }), 0);
  });

  test("el original solo se borra cuando ya no lo usa ninguna otra imagen", async () => {
    const key = "fotos/2027/03/compartido.jpg";
    fs.mkdirSync(keyPath(t.config.originalsDir, "fotos/2027/03"), { recursive: true });
    fs.writeFileSync(keyPath(t.config.originalsDir, key), "original");
    const first = await makeMedia(t.db, { originalKey: key });
    const second = await makeMedia(t.db, { originalKey: key });
    assert.equal((await t.app.inject({ method: "DELETE", url: url(first.id), headers: editor })).statusCode, 204);
    assert.equal(fs.existsSync(keyPath(t.config.originalsDir, key)), true, "lo usa todavía la segunda");
    assert.equal((await t.app.inject({ method: "DELETE", url: url(second.id), headers: editor })).statusCode, 204);
    assert.equal(fs.existsSync(keyPath(t.config.originalsDir, key)), false);
  });

  test("borrar una imagen que no existe da 404", async () => {
    assertError(await t.app.inject({ method: "DELETE", url: url(999999), headers: editor }), 404, "not_found", MISSING);
  });
});

describe("créditos públicos (GET /media/credits)", () => {
  let t: TestApp;

  before(async () => {
    t = await createTestApp({ now: NOW });
  });
  after(async () => {
    await t.close();
  });

  test("las imágenes con licencia, por id, con título, autoría, licencia, fuente y el objeto de imagen; caché de 300 s", async () => {
    const first = await makeMedia(t.db, {
      license: "CC BY 4.0",
      creditTitle: "Pista",
      author: "Ana",
      sourceUrl: "https://commons.example/pista",
      alt: "La pista",
    });
    await makeMedia(t.db, { author: "Sin licencia" });
    const second = await makeMedia(t.db, { license: "CC0", kind: "imagen" });

    const response = await t.app.inject({ method: "GET", url: `${API_PREFIX}/media/credits` });
    assert.equal(response.statusCode, 200, response.body);
    assert.equal(response.headers["cache-control"], "public, max-age=300");
    assert.deepEqual(response.json(), {
      items: [
        {
          title: "Pista",
          author: "Ana",
          license: "CC BY 4.0",
          sourceUrl: "https://commons.example/pista",
          media: {
            id: first.id,
            src: `http://test.local/uploads/${first.storageKey}`,
            width: 1600,
            height: 1067,
            alt: "La pista",
            focus: { x: 50, y: 50 },
          },
        },
        {
          title: null,
          author: null,
          license: "CC0",
          sourceUrl: null,
          media: {
            id: second.id,
            src: `http://test.local/uploads/${second.storageKey}`,
            width: 1600,
            height: 1067,
            alt: "",
            focus: { x: 50, y: 50 },
          },
        },
      ],
    });
  });
});

describe("documentación de las rutas de imágenes (/docs/json)", () => {
  type Operation = {
    tags?: string[];
    summary?: string;
    requestBody?: { content: Record<string, { schema: { properties?: Record<string, Record<string, unknown>>; required?: string[] } }> };
  };
  let t: TestApp;

  before(async () => {
    t = await createTestApp({ now: NOW });
  });
  after(async () => {
    await t.close();
  });

  test("cada ruta sale con su etiqueta y su resumen; la subida, como formulario multipart con el fichero en binario; /uploads/ no se documenta", async () => {
    const response = await t.app.inject({ method: "GET", url: "/docs/json" });
    assert.equal(response.statusCode, 200);
    const paths = response.json<{ paths: Record<string, Record<string, Operation>> }>().paths;
    const expected = [
      [`${ADMIN_PREFIX}/media`, "post", "Admin · Imágenes"],
      [`${ADMIN_PREFIX}/media`, "get", "Admin · Imágenes"],
      [`${ADMIN_PREFIX}/media/{id}`, "get", "Admin · Imágenes"],
      [`${ADMIN_PREFIX}/media/{id}`, "patch", "Admin · Imágenes"],
      [`${ADMIN_PREFIX}/media/{id}`, "delete", "Admin · Imágenes"],
      [`${ADMIN_PREFIX}/events/{id}/photos`, "put", "Admin · Álbumes"],
      [`${API_PREFIX}/media/credits`, "get", "Público · Imágenes"],
    ] as const;
    for (const [path, method, tag] of expected) {
      const operation = paths[path]?.[method];
      assert.ok(operation, `${method} ${path}`);
      assert.deepEqual(operation.tags, [tag], `${method} ${path}`);
      assert.ok(operation.summary, `${method} ${path} tiene resumen`);
    }
    const form = paths[`${ADMIN_PREFIX}/media`]?.["post"]?.requestBody?.content["multipart/form-data"]?.schema;
    assert.ok(form, "la subida se documenta como multipart/form-data");
    assert.equal(form.properties?.["file"]?.["type"], "string");
    assert.equal(form.properties?.["file"]?.["format"], "binary");
    assert.deepEqual(form.properties?.["kind"]?.["enum"], ["foto", "cartel", "imagen"]);
    assert.deepEqual([...(form.required ?? [])].sort(), ["file", "kind"]);
    assert.ok(!Object.keys(paths).some((path) => path.startsWith("/uploads")), "los ficheros no se documentan");
  });
});

describe("criterio 13: la gestión exige sesión", () => {
  let t: TestApp;

  before(async () => {
    t = await createTestApp({ now: NOW });
  });
  after(async () => {
    await t.close();
  });

  test("criterio 13: sin sesión, listar, leer, modificar, borrar imágenes y sustituir las fotos de un álbum dan 401", async () => {
    const media = await makeMedia(t.db);
    const event = await makeEvent(t.db, NIGHT);
    const requests = [
      { method: "GET", url: `${ADMIN_PREFIX}/media` },
      { method: "GET", url: `${ADMIN_PREFIX}/media/${media.id}` },
      { method: "PATCH", url: `${ADMIN_PREFIX}/media/${media.id}`, payload: { alt: "x" } },
      { method: "DELETE", url: `${ADMIN_PREFIX}/media/${media.id}` },
      { method: "PUT", url: `${ADMIN_PREFIX}/events/${event.id}/photos`, payload: { mediaIds: [media.id] } },
    ] as const;
    for (const request of requests) {
      assertError(await t.app.inject(request), 401, "unauthorized", "Hace falta iniciar sesión.");
    }
    const row = await t.db.media.findUniqueOrThrow({ where: { id: media.id } });
    assert.equal(row.alt, null, "no se modificó");
    assert.equal(await t.db.photo.count(), 0, "no se tocó el álbum");
  });
});
