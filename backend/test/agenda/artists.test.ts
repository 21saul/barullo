import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { ADMIN_PREFIX, API_PREFIX } from "../../src/lib/http.ts";
import type { AdminArtistOut, ArtistOut } from "../../src/modules/agenda/artists.schemas.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";
import { authHeader } from "../helpers/auth.ts";
import { makeArtist, makeEvent, makeMedia } from "../helpers/factories.ts";
import { assertError, assertFieldError, fakeFetch, NOW, notifiedTags, REVALIDATE_ENV } from "./helpers.ts";

const PUBLIC = `${API_PREFIX}/artists`;
const ADMIN = `${ADMIN_PREFIX}/artists`;
const DATES = { startsAt: "2026-12-04T23:00", endsAt: "2026-12-05T06:00" };
/** El orden alfabético del castellano que promete la API, para comprobar listas enteras. */
const SPANISH = new Intl.Collator("es", { sensitivity: "base", numeric: true });

type Items<T> = { items: T[] };

describe("artistas", () => {
  let t: TestApp;
  let editor: { authorization: string };
  const fetch = fakeFetch();

  before(async () => {
    t = await createTestApp({ now: NOW, env: REVALIDATE_ENV, fetch });
    editor = await authHeader(t, "editor");
  });
  after(async () => {
    await t.close();
  });

  async function names(url: string): Promise<string[]> {
    const response = await t.app.inject({ method: "GET", url, headers: url.startsWith(ADMIN) ? editor : {} });
    assert.equal(response.statusCode, 200, response.body);
    return response.json<Items<ArtistOut>>().items.map((artist) => artist.name);
  }

  function post(payload: Record<string, unknown>) {
    return t.app.inject({ method: "POST", url: ADMIN, headers: editor, payload });
  }

  function patch(id: number, payload: Record<string, unknown>) {
    return t.app.inject({ method: "PATCH", url: `${ADMIN}/${id}`, headers: editor, payload });
  }

  test("la lista pública trae a todos por nombre; resident=1, solo los residentes por su orden y su nombre; resident=0, los demás", async () => {
    await makeArtist(t.db, { name: "Selecta Moa", isResident: true, position: 2 });
    await makeArtist(t.db, { name: "Nëro", isResident: true, position: 1 });
    await makeArtist(t.db, { name: "Zeta Invitada" });
    await makeArtist(t.db, { name: "Dama Kosi", isResident: true, position: 1 });
    await makeArtist(t.db, { name: "Lúa Vidal", isResident: true, position: 0 });
    await makeArtist(t.db, { name: "Alba Invitada" });

    assert.deepEqual(await names(PUBLIC), ["Alba Invitada", "Dama Kosi", "Lúa Vidal", "Nëro", "Selecta Moa", "Zeta Invitada"]);
    assert.deepEqual(await names(`${PUBLIC}?resident=1`), ["Lúa Vidal", "Dama Kosi", "Nëro", "Selecta Moa"]);
    assert.deepEqual(await names(`${PUBLIC}?resident=0`), ["Alba Invitada", "Zeta Invitada"]);
    assertFieldError(await t.app.inject({ method: "GET", url: `${PUBLIC}?resident=2` }), "resident", "Tiene que ser 1 o 0.");
  });

  test("un artista público trae su foto como imagen y sus enlaces; uno que no existe da 404 (ejemplo de artist)", async () => {
    const photo = await makeMedia(t.db, { kind: "imagen", storageKey: "artistas/nero.jpg", alt: "Manos sobre un vinilo", focusX: 52 });
    await makeArtist(t.db, {
      slug: "nero",
      name: "Nëro",
      sound: "Techno y hard groove",
      bio: "Abre casi todas las noches grandes. Pincha solo vinilo.",
      photoId: photo.id,
      instagram: "https://instagram.com/nero",
      soundcloud: "https://soundcloud.com/nero",
      isResident: true,
      residentSince: 2019,
      position: 1,
    });

    const response = await t.app.inject({ method: "GET", url: `${PUBLIC}/nero` });
    assert.equal(response.statusCode, 200, response.body);
    assert.deepEqual(response.json<unknown>(), {
      slug: "nero",
      name: "Nëro",
      sound: "Techno y hard groove",
      bio: "Abre casi todas las noches grandes. Pincha solo vinilo.",
      photo: {
        id: photo.id,
        src: "http://test.local/uploads/artistas/nero.jpg",
        width: 1600,
        height: 1067,
        alt: "Manos sobre un vinilo",
        focus: { x: 52, y: 50 },
      },
      instagram: "https://instagram.com/nero",
      soundcloud: "https://soundcloud.com/nero",
      isResident: true,
      residentSince: 2019,
      position: 1,
    });
    assertError(await t.app.inject({ method: "GET", url: `${PUBLIC}/no-existe` }), 404, "not_found", "Ese artista no existe.");
  });

  test("criterio 17: las lecturas públicas de artistas llevan Cache-Control: public, max-age=300", async () => {
    const artist = await makeArtist(t.db);
    for (const url of [PUBLIC, `${PUBLIC}?resident=1`, `${PUBLIC}/${artist.slug}`]) {
      const response = await t.app.inject({ method: "GET", url });
      assert.equal(response.statusCode, 200, url);
      assert.equal(response.headers["cache-control"], "public, max-age=300", url);
    }
  });

  test("crear un artista: el slug sale del nombre (sin acentos) y, si se repite, con sufijo; uno explícito que ya existe da 409", async () => {
    const first = await post({ name: "Lúa Vidal", sound: "House, electro y disco", isResident: true, residentSince: 2020, position: 0 });
    assert.equal(first.statusCode, 201, first.body);
    const created = first.json<AdminArtistOut>();
    assert.equal(created.slug, "lua-vidal");
    assert.equal(created.photoId, null);
    assert.equal(created.photo, null);
    assert.deepEqual([created.isResident, created.residentSince, created.position], [true, 2020, 0]);
    assert.match(created.createdAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    const stored = await t.db.artist.findUniqueOrThrow({ where: { id: created.id } });
    assert.deepEqual([stored.name, stored.sound, stored.bio], ["Lúa Vidal", "House, electro y disco", null]);

    const second = await post({ name: "Lúa Vidal" });
    assert.equal(second.json<AdminArtistOut>().slug, "lua-vidal-2");
    assert.equal(second.json<AdminArtistOut>().isResident, false);
    assert.equal((await post({ name: "¿?" })).json<AdminArtistOut>().slug, "artista");
    assertError(await post({ name: "Otra", slug: "lua-vidal" }), 409, "conflict", "Ya hay un artista con ese slug.");
    assert.equal(await t.db.artist.count({ where: { name: "Otra" } }), 0);
  });

  test("los datos de un artista se validan: foto que no existe, año o posición fuera de rango, enlace que no es URL, campo desconocido o sin nombre", async () => {
    const before = await t.db.artist.count();
    assertFieldError(await post({ name: "Sin foto", photoId: 999_999 }), "photoId", "Esa imagen no existe.");
    assertFieldError(await post({ name: "Viejo", residentSince: 1989 }), "residentSince", "Tiene que ser un número entero de 1990 a 2100.");
    assertFieldError(await post({ name: "Negativo", position: -1 }), "position", "Tiene que ser un número entero de 0 a 2147483647.");
    assertFieldError(await post({ name: "Enlace", instagram: "instagram.com/x" }), "instagram", "No es una dirección web válida.");
    assertFieldError(await post({ name: "Extra", photo: null }), "_", 'Llave desconocida: "photo"');
    assertFieldError(await post({ sound: "Sin nombre" }), "name", "Tiene que ser texto.");
    assert.equal(await t.db.artist.count(), before);
  });

  test("modificar un artista: lo que no llega no se toca, null vacía, cambiar el nombre no cambia el slug y un slug ajeno da 409", async () => {
    const photo = await makeMedia(t.db, { kind: "imagen" });
    const artist = await makeArtist(t.db, {
      slug: "selecta-moa",
      name: "Selecta Moa",
      sound: "Dub y jungle",
      soundcloud: "https://soundcloud.com/moa",
      photoId: photo.id,
    });
    const other = await makeArtist(t.db);

    const renamed = await patch(artist.id, { name: "Selecta Moa Sound", soundcloud: null, isResident: true });
    assert.equal(renamed.statusCode, 200, renamed.body);
    const body = renamed.json<AdminArtistOut>();
    assert.deepEqual(
      [body.slug, body.name, body.sound, body.soundcloud, body.isResident, body.photoId],
      ["selecta-moa", "Selecta Moa Sound", "Dub y jungle", null, true, photo.id],
    );
    assertError(await patch(artist.id, { slug: other.slug }), 409, "conflict", "Ya hay un artista con ese slug.");
    assertFieldError(await patch(artist.id, { photoId: 999_999 }), "photoId", "Esa imagen no existe.");
    assert.equal((await t.db.artist.findUniqueOrThrow({ where: { id: artist.id } })).photoId, photo.id);
    const cleared = await patch(artist.id, { photoId: null, slug: "moa" });
    assert.deepEqual([cleared.json<AdminArtistOut>().photo, cleared.json<AdminArtistOut>().slug], [null, "moa"]);
    assertError(await patch(999_999, { name: "Nadie" }), 404, "not_found", "Ese artista no existe.");
  });

  test("el listado de la administración va por nombre y busca con q en el nombre y en el slug; leer uno que no existe da 404", async () => {
    const one = await makeArtist(t.db, { name: "Fiesta busqueda", slug: "zz-uno" });
    const two = await makeArtist(t.db, { name: "Otro nombre", slug: "zz-busqueda-dos" });
    const response = await t.app.inject({ method: "GET", url: `${ADMIN}?q=busqueda`, headers: editor });
    assert.equal(response.statusCode, 200, response.body);
    // El primero lo lleva solo en el nombre; el segundo, solo en el slug. Van por nombre.
    assert.deepEqual(
      response.json<Items<AdminArtistOut>>().items.map((artist) => artist.id),
      [one.id, two.id],
    );
    const all = await names(ADMIN);
    assert.deepEqual(all, [...all].sort(SPANISH.compare));

    const read = await t.app.inject({ method: "GET", url: `${ADMIN}/${one.id}`, headers: editor });
    assert.equal(read.json<AdminArtistOut>().slug, "zz-uno");
    assertError(await t.app.inject({ method: "GET", url: `${ADMIN}/999999`, headers: editor }), 404, "not_found", "Ese artista no existe.");
  });

  test("criterio 11: borrar un artista con actuaciones da 409 (dice en cuántas noches) y no lo borra; sin actuaciones, 204", async () => {
    const busy = await makeArtist(t.db);
    const first = await makeEvent(t.db, DATES);
    const second = await makeEvent(t.db, DATES);
    await t.db.performance.createMany({
      data: [
        { eventId: first.id, artistId: busy.id, position: 0 },
        { eventId: first.id, artistId: busy.id, role: "b2b", position: 1 },
        { eventId: second.id, artistId: busy.id, position: 0 },
      ],
    });
    assertError(
      await t.app.inject({ method: "DELETE", url: `${ADMIN}/${busy.id}`, headers: editor }),
      409,
      "conflict",
      "No se puede borrar: tiene actuaciones en 2 noches.",
    );
    const once = await makeArtist(t.db);
    await t.db.performance.create({ data: { eventId: first.id, artistId: once.id, position: 2 } });
    assertError(
      await t.app.inject({ method: "DELETE", url: `${ADMIN}/${once.id}`, headers: editor }),
      409,
      "conflict",
      "No se puede borrar: tiene actuaciones en 1 noche.",
    );
    assert.equal(await t.db.artist.count({ where: { id: { in: [busy.id, once.id] } } }), 2);

    const free = await makeArtist(t.db);
    const deleted = await t.app.inject({ method: "DELETE", url: `${ADMIN}/${free.id}`, headers: editor });
    assert.equal(deleted.statusCode, 204);
    assert.equal(await t.db.artist.count({ where: { id: free.id } }), 0);
    assertError(await t.app.inject({ method: "DELETE", url: `${ADMIN}/${free.id}`, headers: editor }), 404, "not_found");
  });

  test("modificar un artista mueve el updatedAt de las noches en cuyo line-up está, y no el de las demás", async () => {
    const artist = await makeArtist(t.db);
    const withArtist = await makeEvent(t.db, DATES);
    const other = await makeEvent(t.db, DATES);
    await t.db.performance.create({ data: { eventId: withArtist.id, artistId: artist.id, position: 0 } });
    const before = await t.db.event.findUniqueOrThrow({ where: { id: other.id } });
    const later = "2026-11-25T08:00:00.000Z";
    t.setNow(later);
    try {
      assert.equal((await patch(artist.id, { instagram: "https://instagram.com/otro" })).statusCode, 200);
    } finally {
      t.setNow(NOW);
    }
    const slugs = (await t.app.inject({ method: "GET", url: `${API_PREFIX}/events/slugs` })).json<
      Items<{ slug: string; updatedAt: string }>
    >().items;
    assert.equal(slugs.find((item) => item.slug === withArtist.slug)?.updatedAt, later);
    assert.equal(slugs.find((item) => item.slug === other.slug)?.updatedAt, before.updatedAt.toISOString());
  });

  test("tras cada escritura correcta de un artista se avisa a la web de que cambiaron las noches y los álbumes", async () => {
    const start = fetch.mock.callCount();
    const created = (await post({ name: "Aviso" })).json<AdminArtistOut>();
    assert.equal((await patch(created.id, { sound: "Ruido" })).statusCode, 200);
    assert.equal((await t.app.inject({ method: "DELETE", url: `${ADMIN}/${created.id}`, headers: editor })).statusCode, 204);
    assert.deepEqual(notifiedTags(fetch).slice(start), Array(3).fill(["events", "albums"]));
    assert.equal((await post({ name: "Mal", position: -2 })).statusCode, 400);
    assert.equal(fetch.mock.callCount(), start + 3);
  });
});

describe("artistas: el orden por nombre es el alfabético del castellano, en cualquier motor (base limpia)", () => {
  let t: TestApp;
  let editor: { authorization: string };

  before(async () => {
    t = await createTestApp({ now: NOW });
    editor = await authHeader(t, "editor");
    // Creados en otro orden. En SQLite, comparando bytes, «Ángel» y «alba» irían después de «Zeta» y «Óscar 10»
    // antes que «Óscar 2»; y un residente sin position iría el primero.
    await makeArtist(t.db, { name: "Zeta", isResident: true, position: 0 });
    await makeArtist(t.db, { name: "Óscar 10", isResident: true, position: 1 });
    await makeArtist(t.db, { name: "alba", isResident: true });
    await makeArtist(t.db, { name: "Óscar 2", isResident: true, position: 1 });
    await makeArtist(t.db, { name: "Ángel", isResident: true });
  });
  after(async () => {
    await t.close();
  });

  async function names(url: string): Promise<string[]> {
    const response = await t.app.inject({ method: "GET", url, headers: url.startsWith(ADMIN) ? editor : {} });
    assert.equal(response.statusCode, 200, response.body);
    return response.json<Items<ArtistOut>>().items.map((artist) => artist.name);
  }

  test("con «Zeta», «alba», «Ángel», «Óscar 2» y «Óscar 10», el orden es alba, Ángel, Óscar 2, Óscar 10, Zeta (público y administración)", async () => {
    const expected = ["alba", "Ángel", "Óscar 2", "Óscar 10", "Zeta"];
    assert.deepEqual(await names(PUBLIC), expected);
    assert.deepEqual(await names(ADMIN), expected);
    assert.deepEqual(await names(`${ADMIN}?q=car`), ["Óscar 2", "Óscar 10"]);
  });

  test("resident=1: primero los que tienen position, de menor a mayor; después los que no; dentro de cada grupo, por nombre", async () => {
    assert.deepEqual(await names(`${PUBLIC}?resident=1`), ["Zeta", "Óscar 2", "Óscar 10", "alba", "Ángel"]);
  });

  test("dos nombres iguales sin contar mayúsculas ni acentos van por orden de creación (el id)", async () => {
    await makeArtist(t.db, { name: "ÁNGEL" });
    const expected = ["alba", "Ángel", "ÁNGEL", "Óscar 2", "Óscar 10", "Zeta"];
    assert.deepEqual(await names(PUBLIC), expected);
    assert.deepEqual(await names(ADMIN), expected);
    assert.deepEqual(await names(`${PUBLIC}?resident=0`), ["ÁNGEL"]);
  });
});
