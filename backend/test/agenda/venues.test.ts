import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { ADMIN_PREFIX, API_PREFIX } from "../../src/lib/http.ts";
import type { VenueOut } from "../../src/modules/agenda/venues.schemas.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";
import { authHeader } from "../helpers/auth.ts";
import { makeEvent, makeVenue } from "../helpers/factories.ts";
import { assertError, assertFieldError, fakeFetch, NOW, notifiedTags, REVALIDATE_ENV } from "./helpers.ts";

const ADMIN = `${ADMIN_PREFIX}/venues`;
const DATES = { startsAt: "2026-12-04T23:00", endsAt: "2026-12-05T06:00" };
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
/** El orden alfabético del castellano que promete la API, para comprobar listas enteras. */
const SPANISH = new Intl.Collator("es", { sensitivity: "base", numeric: true });

type Items<T> = { items: T[] };

describe("salas", () => {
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

  function post(payload: Record<string, unknown>) {
    return t.app.inject({ method: "POST", url: ADMIN, headers: editor, payload });
  }

  function patch(id: number, payload: Record<string, unknown>) {
    return t.app.inject({ method: "PATCH", url: `${ADMIN}/${id}`, headers: editor, payload });
  }

  test("crear una sala devuelve 201 con todos sus datos y el slug sacado del nombre (ejemplo de venue)", async () => {
    const response = await post({
      name: "Kingston Club",
      street: "Rúa de Lepanto 12",
      postalCode: "36201",
      city: "Vigo",
      region: "Pontevedra",
      country: "ES",
      lat: 42.2376,
      lng: -8.7247,
      capacity: 600,
      mapsUrl: "https://maps.example/kingston",
    });
    assert.equal(response.statusCode, 201, response.body);
    const { createdAt, updatedAt, ...venue } = response.json<VenueOut>();
    assert.match(createdAt, ISO);
    assert.match(updatedAt, ISO);
    const stored = await t.db.venue.findUniqueOrThrow({ where: { slug: "kingston-club" } });
    assert.deepEqual(venue, {
      id: stored.id,
      slug: "kingston-club",
      name: "Kingston Club",
      street: "Rúa de Lepanto 12",
      postalCode: "36201",
      city: "Vigo",
      region: "Pontevedra",
      country: "ES",
      lat: 42.2376,
      lng: -8.7247,
      capacity: 600,
      mapsUrl: "https://maps.example/kingston",
      eventCount: 0,
    });
    assert.equal(createdAt, stored.createdAt.toISOString());
  });

  test("dos salas con el mismo nombre reciben slugs distintos; un slug explícito que ya existe da 409; los vacíos se guardan como null", async () => {
    const first = (await post({ name: "Sala Riad" })).json<VenueOut>();
    const second = (await post({ name: "Sala Riad", city: "", street: "   " })).json<VenueOut>();
    assert.deepEqual([first.slug, second.slug], ["sala-riad", "sala-riad-2"]);
    assert.deepEqual([second.city, second.street, second.lat, second.capacity], [null, null, null, null]);
    assert.equal((await post({ name: "¡!" })).json<VenueOut>().slug, "sala");
    assertError(await post({ name: "Otra", slug: "sala-riad" }), 409, "conflict", "Ya hay una sala con ese slug.");
    assert.equal(await t.db.venue.count({ where: { name: "Otra" } }), 0);
  });

  test("los datos de una sala se validan: latitud y longitud fuera de rango, aforo negativo, enlace que no es URL, campo desconocido o sin nombre", async () => {
    const before = await t.db.venue.count();
    assertFieldError(await post({ name: "Polo", lat: 90.5 }), "lat", "Tiene que ser una latitud: un número de -90 a 90.");
    assertFieldError(await post({ name: "Antimeridiano", lng: -180.1 }), "lng", "Tiene que ser una longitud: un número de -180 a 180.");
    assertFieldError(await post({ name: "Negativa", capacity: -1 }), "capacity", "Tiene que ser un número entero de 0 a 2147483647.");
    assertFieldError(await post({ name: "Media", capacity: 10.5 }), "capacity", "Tiene que ser un número entero de 0 a 2147483647.");
    assertFieldError(await post({ name: "Sin mapa", mapsUrl: "javascript:alert(1)" }), "mapsUrl", "No es una dirección web válida.");
    assertFieldError(await post({ name: "Extra", eventCount: 3 }), "_", 'Llave desconocida: "eventCount"');
    assertFieldError(await post({ city: "Vigo" }), "name", "Tiene que ser texto.");
    assertFieldError(await post({ name: "Mal slug", slug: "Con Espacios" }), "slug", "Solo minúsculas, números y guiones.");
    assert.equal(await t.db.venue.count(), before);
  });

  test("el listado va por nombre y dice cuántas noches usan cada sala; leer una que no existe da 404 y un id que no vale, 400", async () => {
    const used = await makeVenue(t.db, { name: "Auditorio con noches" });
    await makeEvent(t.db, { ...DATES, venueId: used.id });
    await makeEvent(t.db, { ...DATES, venueId: used.id, publishedAt: null });

    const response = await t.app.inject({ method: "GET", url: ADMIN, headers: editor });
    assert.equal(response.statusCode, 200, response.body);
    const items = response.json<Items<VenueOut>>().items;
    const names = items.map((venue) => venue.name);
    assert.deepEqual(names, [...names].sort(SPANISH.compare));
    assert.equal(items.find((venue) => venue.id === used.id)?.eventCount, 2);

    const read = await t.app.inject({ method: "GET", url: `${ADMIN}/${used.id}`, headers: editor });
    assert.equal(read.json<VenueOut>().eventCount, 2);
    assertError(await t.app.inject({ method: "GET", url: `${ADMIN}/999999`, headers: editor }), 404, "not_found", "Esa sala no existe.");
    assertFieldError(
      await t.app.inject({ method: "GET", url: `${ADMIN}/sala`, headers: editor }),
      "id",
      "Tiene que ser un identificador: un número entero positivo.",
    );
  });

  test("modificar una sala: lo que no llega no se toca, null vacía, cambiar el nombre no cambia el slug y un slug ajeno da 409", async () => {
    const venue = await makeVenue(t.db, { slug: "la-fabrica", name: "La Fábrica", city: "Vigo", capacity: 900, lat: 42.2, lng: -8.7 });
    const other = await makeVenue(t.db);

    const changed = await patch(venue.id, { name: "La Fábrica de Luz", capacity: null, lat: 42.21 });
    assert.equal(changed.statusCode, 200, changed.body);
    const body = changed.json<VenueOut>();
    assert.deepEqual(
      [body.slug, body.name, body.city, body.capacity, body.lat, body.lng],
      ["la-fabrica", "La Fábrica de Luz", "Vigo", null, 42.21, -8.7],
    );
    assertError(await patch(venue.id, { slug: other.slug }), 409, "conflict", "Ya hay una sala con ese slug.");
    assert.equal((await t.db.venue.findUniqueOrThrow({ where: { id: venue.id } })).slug, "la-fabrica");
    assert.equal((await patch(venue.id, { slug: "fabrica-de-luz" })).json<VenueOut>().slug, "fabrica-de-luz");
    assertError(await patch(999_999, { name: "Nadie" }), 404, "not_found", "Esa sala no existe.");
  });

  test("criterio 11: borrar una sala en uso da 409 (dice cuántas noches la usan) y no la borra; sin uso, 204", async () => {
    const busy = await makeVenue(t.db);
    await makeEvent(t.db, { ...DATES, venueId: busy.id });
    await makeEvent(t.db, { ...DATES, venueId: busy.id, publishedAt: null });
    assertError(
      await t.app.inject({ method: "DELETE", url: `${ADMIN}/${busy.id}`, headers: editor }),
      409,
      "conflict",
      "No se puede borrar: la usan 2 noches.",
    );
    const once = await makeVenue(t.db);
    await makeEvent(t.db, { ...DATES, venueId: once.id });
    assertError(
      await t.app.inject({ method: "DELETE", url: `${ADMIN}/${once.id}`, headers: editor }),
      409,
      "conflict",
      "No se puede borrar: la usa 1 noche.",
    );
    assert.equal(await t.db.venue.count({ where: { id: { in: [busy.id, once.id] } } }), 2);

    const free = await makeVenue(t.db);
    const deleted = await t.app.inject({ method: "DELETE", url: `${ADMIN}/${free.id}`, headers: editor });
    assert.equal(deleted.statusCode, 204);
    assert.equal(await t.db.venue.count({ where: { id: free.id } }), 0);
    assertError(await t.app.inject({ method: "DELETE", url: `${ADMIN}/${free.id}`, headers: editor }), 404, "not_found");
  });

  test("las salas no tienen rutas públicas: en público salen dentro de cada noche", async () => {
    assertError(await t.app.inject({ method: "GET", url: `${API_PREFIX}/venues` }), 404, "not_found");
  });

  test("modificar una sala mueve el updatedAt de las noches que la usan, y no el de las demás", async () => {
    const venue = await makeVenue(t.db);
    const using = await makeEvent(t.db, { ...DATES, venueId: venue.id });
    const other = await makeEvent(t.db, DATES);
    const before = await t.db.event.findUniqueOrThrow({ where: { id: other.id } });
    const later = "2026-11-25T08:00:00.000Z";
    t.setNow(later);
    try {
      assert.equal((await patch(venue.id, { street: "Rúa Nova 1" })).statusCode, 200);
    } finally {
      t.setNow(NOW);
    }
    const slugs = (await t.app.inject({ method: "GET", url: `${API_PREFIX}/events/slugs` })).json<
      Items<{ slug: string; updatedAt: string }>
    >().items;
    assert.equal(slugs.find((item) => item.slug === using.slug)?.updatedAt, later);
    assert.equal(slugs.find((item) => item.slug === other.slug)?.updatedAt, before.updatedAt.toISOString());
  });

  test("tras cada escritura correcta de una sala se avisa a la web de que cambiaron las noches y los álbumes", async () => {
    const start = fetch.mock.callCount();
    const created = (await post({ name: "Aviso" })).json<VenueOut>();
    assert.equal((await patch(created.id, { city: "Ourense" })).statusCode, 200);
    assert.equal((await t.app.inject({ method: "DELETE", url: `${ADMIN}/${created.id}`, headers: editor })).statusCode, 204);
    assert.deepEqual(notifiedTags(fetch).slice(start), Array(3).fill(["events", "albums"]));
    assert.equal((await post({ name: "Mal", lat: 100 })).statusCode, 400);
    assert.equal(fetch.mock.callCount(), start + 3);
  });
});

describe("salas: el orden por nombre es el alfabético del castellano, en cualquier motor (base limpia)", () => {
  let t: TestApp;
  let editor: { authorization: string };

  before(async () => {
    t = await createTestApp({ now: NOW });
    editor = await authHeader(t, "editor");
    // Creadas en otro orden. En SQLite, comparando bytes, «Ángel» y «alba» irían después de «Zeta» y «Óscar 10»
    // antes que «Óscar 2».
    for (const name of ["Zeta", "Óscar 10", "alba", "Óscar 2", "Ángel"]) await makeVenue(t.db, { name });
  });
  after(async () => {
    await t.close();
  });

  async function names(): Promise<string[]> {
    const response = await t.app.inject({ method: "GET", url: ADMIN, headers: editor });
    assert.equal(response.statusCode, 200, response.body);
    return response.json<Items<VenueOut>>().items.map((venue) => venue.name);
  }

  test("con «Zeta», «alba», «Ángel», «Óscar 2» y «Óscar 10», el orden es alba, Ángel, Óscar 2, Óscar 10, Zeta", async () => {
    assert.deepEqual(await names(), ["alba", "Ángel", "Óscar 2", "Óscar 10", "Zeta"]);
  });

  test("dos nombres iguales sin contar mayúsculas ni acentos van por orden de creación (el id)", async () => {
    await makeVenue(t.db, { name: "ALBA" });
    assert.deepEqual(await names(), ["alba", "ALBA", "Ángel", "Óscar 2", "Óscar 10", "Zeta"]);
  });
});
