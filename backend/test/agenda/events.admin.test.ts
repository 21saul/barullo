import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { ADMIN_PREFIX, API_PREFIX } from "../../src/lib/http.ts";
import {
  EVENT_CREATE_EXAMPLE,
  type AdminEventOut,
  type AdminEventSummaryOut,
  type EventSummaryOut,
} from "../../src/modules/agenda/events.schemas.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";
import { authHeader } from "../helpers/auth.ts";
import { addPhoto, makeArtist, makeEvent, makeMedia, makeVenue } from "../helpers/factories.ts";
import { assertError, assertFieldError, fakeFetch, NOW, notifiedTags, REVALIDATE_ENV, type ErrorBody } from "./helpers.ts";

const EVENTS = `${ADMIN_PREFIX}/events`;
const PRICE_MESSAGE = "Tiene que ser un precio en euros: de 0 a 100000, con dos decimales como mucho.";
const NEEDS_FLYER = "Hace falta un cartel para publicar.";
const NEEDS_ROOM = "Hace falta la sala para publicar.";
const ENDS_BEFORE_START = "El cierre tiene que ser posterior a la apertura.";
/** Una noche futura respecto a NOW, en hora de Madrid. */
const DATES = { startsAt: "2026-12-04T23:00", endsAt: "2026-12-05T06:00" };
const HOUR_MS = 3_600_000;

type Page = { items: AdminEventSummaryOut[]; total: number; page: number; pageSize: number };

describe("noches: administración", () => {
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
    return t.app.inject({ method: "POST", url: EVENTS, headers: editor, payload });
  }

  function patch(id: number, payload: Record<string, unknown>) {
    return t.app.inject({ method: "PATCH", url: `${EVENTS}/${id}`, headers: editor, payload });
  }

  function action(id: number, name: "publish" | "unpublish") {
    return t.app.inject({ method: "POST", url: `${EVENTS}/${id}/${name}`, headers: editor });
  }

  async function created(payload: Record<string, unknown>): Promise<AdminEventOut> {
    const response = await post(payload);
    assert.equal(response.statusCode, 201, response.body);
    return response.json<AdminEventOut>();
  }

  async function list(query: string): Promise<Page> {
    const response = await t.app.inject({ method: "GET", url: `${EVENTS}?${query}`, headers: editor });
    assert.equal(response.statusCode, 200, response.body);
    return response.json<Page>();
  }

  test("criterio 8: crear una noche con line-up y géneros en una sola petición funciona (201, borrador, en el orden recibido)", async () => {
    const artist = await makeArtist(t.db, {
      name: "Nëro",
      soundcloud: "https://soundcloud.com/nero",
      instagram: "https://instagram.com/nero",
    });
    const event = await created({
      title: "Sótano: Nëro en directo",
      ...DATES,
      lineup: [
        { artistId: artist.id, isHeadliner: true, startTime: "02:00", endTime: "04:00" },
        { name: "Lúa Vidal", role: "b2b" },
        { artistId: artist.id, name: "Nëro (live)", role: "live" },
      ],
      genres: ["Minimal", "Hard Groove"],
    });

    assert.equal(event.publishedAt, null);
    assert.equal(event.isPublished, false);
    assert.deepEqual(event.lineup, [
      {
        name: "Nëro",
        role: null,
        isHeadliner: true,
        startTime: "02:00",
        endTime: "04:00",
        soundcloud: "https://soundcloud.com/nero",
        instagram: "https://instagram.com/nero",
        artistSlug: artist.slug,
        artistId: artist.id,
        rawName: null,
      },
      {
        name: "Lúa Vidal",
        role: "b2b",
        isHeadliner: false,
        startTime: null,
        endTime: null,
        soundcloud: null,
        instagram: null,
        artistSlug: null,
        artistId: null,
        rawName: "Lúa Vidal",
      },
      {
        name: "Nëro (live)",
        role: "live",
        isHeadliner: false,
        startTime: null,
        endTime: null,
        soundcloud: "https://soundcloud.com/nero",
        instagram: "https://instagram.com/nero",
        artistSlug: artist.slug,
        artistId: artist.id,
        rawName: "Nëro (live)",
      },
    ]);
    assert.deepEqual(event.genres, ["Minimal", "Hard Groove"]);

    const lines = await t.db.performance.findMany({ where: { eventId: event.id }, orderBy: [{ position: "asc" }] });
    assert.deepEqual(
      lines.map((line) => [line.position, line.artistId, line.name, line.role, line.isHeadliner]),
      [
        [0, artist.id, null, null, true],
        [1, null, "Lúa Vidal", "b2b", false],
        [2, artist.id, "Nëro (live)", "live", false],
      ],
    );
    const genres = await t.db.eventGenre.findMany({
      where: { eventId: event.id },
      include: { genre: true },
      orderBy: [{ position: "asc" }],
    });
    assert.deepEqual(
      genres.map((line) => [line.position, line.genre.slug, line.genre.name]),
      [
        [0, "minimal", "Minimal"],
        [1, "hard-groove", "Hard Groove"],
      ],
    );
  });

  test("criterio 8: modificar una noche enviando otra lista la sustituye entera; no enviarla no la toca", async () => {
    const event = await created({
      title: "Listas que cambian",
      ...DATES,
      lineup: [{ name: "Primero" }, { name: "Segundo" }],
      genres: ["Electro", "Disco"],
    });

    const replaced = await patch(event.id, { lineup: [{ name: "Tercero", role: "live" }], genres: ["Italo"] });
    assert.equal(replaced.statusCode, 200, replaced.body);
    assert.deepEqual(
      replaced.json<AdminEventOut>().lineup.map((line) => [line.name, line.role]),
      [["Tercero", "live"]],
    );
    assert.deepEqual(replaced.json<AdminEventOut>().genres, ["Italo"]);
    assert.equal(await t.db.performance.count({ where: { eventId: event.id } }), 1);
    assert.equal(await t.db.eventGenre.count({ where: { eventId: event.id } }), 1);

    const untouched = await patch(event.id, { title: "Listas que no cambian" });
    assert.equal(untouched.statusCode, 200, untouched.body);
    assert.equal(untouched.json<AdminEventOut>().title, "Listas que no cambian");
    assert.deepEqual(
      untouched.json<AdminEventOut>().lineup.map((line) => line.name),
      ["Tercero"],
    );
    assert.deepEqual(untouched.json<AdminEventOut>().genres, ["Italo"]);

    const emptied = await patch(event.id, { lineup: [], genres: [] });
    assert.equal(emptied.statusCode, 200, emptied.body);
    assert.deepEqual(emptied.json<AdminEventOut>().lineup, []);
    assert.deepEqual(emptied.json<AdminEventOut>().genres, []);
    assert.equal(await t.db.performance.count({ where: { eventId: event.id } }), 0);
    assert.equal(await t.db.eventGenre.count({ where: { eventId: event.id } }), 0);
  });

  test("criterio 9: no se puede publicar sin cartel: 400 en flyerId (y en room si falta la sala) y no se publica", async () => {
    const withoutFlyer = await created({ title: "Sin cartel", ...DATES, room: "Kingston Club · Vigo" });
    const refused = await action(withoutFlyer.id, "publish");
    assertFieldError(refused, "flyerId", NEEDS_FLYER);
    assert.equal(refused.json<ErrorBody>().error.fields?.["room"], undefined);
    const stored = await t.db.event.findUniqueOrThrow({ where: { id: withoutFlyer.id } });
    assert.equal(stored.publishedAt, null);

    const empty = await created({ title: "Sin nada", ...DATES });
    const both = await action(empty.id, "publish");
    assertFieldError(both, "flyerId", NEEDS_FLYER);
    assertFieldError(both, "room", NEEDS_ROOM);
    assert.equal((await t.db.event.findUniqueOrThrow({ where: { id: empty.id } })).publishedAt, null);

    const flyer = await makeMedia(t.db, { kind: "cartel" });
    assert.equal((await patch(empty.id, { room: "Sala Riad", flyerId: flyer.id })).statusCode, 200);
    const published = await action(empty.id, "publish");
    assert.equal(published.statusCode, 200, published.body);
    assert.equal(published.json<AdminEventOut>().isPublished, true);
    assert.equal(published.json<AdminEventOut>().publishedAt, NOW);
  });

  test("publicar una noche ya publicada no cambia publishedAt; retirarla la deja en borrador y el público deja de verla", async () => {
    const flyer = await makeMedia(t.db, { kind: "cartel" });
    const event = await created({ title: "Publicar dos veces", ...DATES, room: "Sala", flyerId: flyer.id });
    assert.equal((await action(event.id, "publish")).json<AdminEventOut>().publishedAt, NOW);

    t.setNow(new Date(new Date(NOW).getTime() + HOUR_MS));
    try {
      const again = await action(event.id, "publish");
      assert.equal(again.statusCode, 200, again.body);
      assert.equal(again.json<AdminEventOut>().publishedAt, NOW);
      assert.equal((await t.app.inject({ method: "GET", url: `${API_PREFIX}/events/${event.slug}` })).statusCode, 200);

      const unpublished = await action(event.id, "unpublish");
      assert.equal(unpublished.statusCode, 200, unpublished.body);
      assert.equal(unpublished.json<AdminEventOut>().publishedAt, null);
      assert.equal(unpublished.json<AdminEventOut>().isPublished, false);
      assert.equal((await t.db.event.findUniqueOrThrow({ where: { id: event.id } })).publishedAt, null);
      const hidden = await t.app.inject({ method: "GET", url: `${API_PREFIX}/events/${event.slug}` });
      assertError(hidden, 404, "not_found", "Esa noche no existe.");
    } finally {
      t.setNow(NOW);
    }
  });

  test("una noche publicada no puede quedarse sin cartel ni sin sala: el PATCH da 400 con el mismo mensaje y no guarda nada", async () => {
    const flyer = await makeMedia(t.db, { kind: "cartel" });
    const event = await makeEvent(t.db, { ...DATES, title: "Publicada", room: "Sala", flyerId: flyer.id });

    const noFlyer = await patch(event.id, { title: "Cambiada", flyerId: null });
    assertFieldError(noFlyer, "flyerId", NEEDS_FLYER);
    for (const room of [null, "", "   "]) {
      assertFieldError(await patch(event.id, { title: "Cambiada", room }), "room", NEEDS_ROOM);
    }
    const stored = await t.db.event.findUniqueOrThrow({ where: { id: event.id } });
    assert.deepEqual([stored.title, stored.flyerId, stored.room], ["Publicada", flyer.id, "Sala"]);

    // La regla mira lo que el PATCH quita: una publicada que ya no tenía cartel (datos antiguos) se puede seguir
    // editando, pero no se le puede «quitar» otra vez.
    const legacy = await makeEvent(t.db, { ...DATES, title: "Antigua", room: "Sala" });
    const edited = await patch(legacy.id, { title: "Antigua corregida" });
    assert.equal(edited.statusCode, 200, edited.body);
    assertFieldError(await patch(legacy.id, { flyerId: null }), "flyerId", NEEDS_FLYER);

    // Un borrador sí puede estar incompleto.
    const draft = await makeEvent(t.db, { ...DATES, publishedAt: null, room: "Sala", flyerId: flyer.id });
    const incomplete = await patch(draft.id, { flyerId: null, room: null });
    assert.equal(incomplete.statusCode, 200, incomplete.body);
    assert.deepEqual([incomplete.json<AdminEventOut>().flyerId, incomplete.json<AdminEventOut>().room], [null, ""]);
  });

  test("criterio 9: no se acepta un cierre anterior o igual a la apertura; en PATCH se compara el resultado final", async () => {
    const before = await t.db.event.count();
    assertFieldError(await post({ title: "Al revés", startsAt: "2026-12-05T06:00", endsAt: "2026-12-04T23:00" }), "endsAt", ENDS_BEFORE_START);
    assertFieldError(await post({ title: "Al revés", startsAt: "2026-12-04T23:00", endsAt: "2026-12-04T23:00" }), "endsAt", ENDS_BEFORE_START);
    assert.equal(await t.db.event.count(), before);

    const event = await created({ title: "Fechas", ...DATES });
    assertFieldError(await patch(event.id, { endsAt: "2026-12-04T22:00" }), "endsAt", ENDS_BEFORE_START);
    assertFieldError(await patch(event.id, { startsAt: "2026-12-05T07:00" }), "endsAt", ENDS_BEFORE_START);
    const stored = await t.db.event.findUniqueOrThrow({ where: { id: event.id } });
    assert.equal(stored.startsAt.toISOString(), "2026-12-04T22:00:00.000Z");
    assert.equal(stored.endsAt.toISOString(), "2026-12-05T05:00:00.000Z");

    const moved = await patch(event.id, { startsAt: "2026-12-04T21:30" });
    assert.equal(moved.statusCode, 200, moved.body);
    assert.equal(moved.json<AdminEventOut>().startsAtLocal, "2026-12-04T21:30");
  });

  test("criterio 9: no se aceptan estados ni tipos inventados, ni los slugs reservados", async () => {
    assertFieldError(
      await post({ title: "Estado raro", ...DATES, status: "aplazado" }),
      "status",
      "Tiene que ser uno de estos valores: anunciado, ultimas, agotado, cancelado, gratis.",
    );
    assertFieldError(
      await post({ title: "Tipo raro", ...DATES, kind: "rave" }),
      "kind",
      "Tiene que ser uno de estos valores: club, directo, showcase.",
    );
    for (const slug of ["months", "slugs"]) {
      assertFieldError(await post({ title: "Reservada", ...DATES, slug }), "slug", "Ese slug está reservado.");
    }
    const event = await created({ title: "Slug normal", ...DATES });
    assertFieldError(await patch(event.id, { slug: "slugs" }), "slug", "Ese slug está reservado.");
    assertFieldError(
      await patch(event.id, { status: "suspendido" }),
      "status",
      "Tiene que ser uno de estos valores: anunciado, ultimas, agotado, cancelado, gratis.",
    );
    assert.equal(await t.db.event.count({ where: { slug: { in: ["months", "slugs"] } } }), 0);
  });

  test("criterio 9: un campo desconocido en el cuerpo se rechaza, también dentro del line-up, y no se guarda nada", async () => {
    const before = await t.db.event.count();
    assertFieldError(await post({ title: "Con extra", ...DATES, publishedAt: NOW }), "_", 'Llave desconocida: "publishedAt"');
    assertFieldError(
      await post({ title: "Con extra", ...DATES, lineup: [{ name: "Alguien", extra: 1 }] }),
      "lineup.0",
      'Llave desconocida: "extra"',
    );
    assert.equal(await t.db.event.count(), before);

    const event = await created({ title: "Sin extra", ...DATES });
    assertFieldError(await patch(event.id, { id: 99 }), "_", 'Llave desconocida: "id"');
  });

  test("criterio 10: dos títulos iguales reciben slugs distintos (y uno reservado o vacío también recibe uno válido)", async () => {
    const first = await created({ title: "Noche Techno", ...DATES });
    const second = await created({ title: "Noche Techno", ...DATES });
    const third = await created({ title: "¡Noche techno!", ...DATES });
    assert.deepEqual([first.slug, second.slug, third.slug], ["noche-techno", "noche-techno-2", "noche-techno-3"]);
    assert.equal((await created({ title: "Months", ...DATES })).slug, "months-2");
    assert.equal((await created({ title: "¡¡¡!!!", ...DATES })).slug, "noche");
  });

  test("un slug explícito que ya usa otra noche da 409; cambiar el título no cambia el slug", async () => {
    const first = await created({ title: "La única", ...DATES, slug: "la-unica" });
    assertError(await post({ title: "Otra", ...DATES, slug: "la-unica" }), 409, "conflict", "Ya hay una noche con ese slug.");
    const second = await created({ title: "Otra", ...DATES });
    assertError(await patch(second.id, { slug: "la-unica" }), 409, "conflict", "Ya hay una noche con ese slug.");
    assert.equal((await t.db.event.findUniqueOrThrow({ where: { id: second.id } })).slug, second.slug);

    const renamed = await patch(first.id, { title: "Ya no es la única" });
    assert.equal(renamed.json<AdminEventOut>().slug, "la-unica");
    const sameSlug = await patch(first.id, { slug: "la-unica" });
    assert.equal(sameSlug.statusCode, 200, sameSlug.body);
  });

  test("criterio 7: el precio va y vuelve sin perder céntimos (15, 12,5, 0 y vacío) y 12.345 se rechaza", async () => {
    const cases: [number | null | undefined, number | null][] = [
      [15, 1500],
      [12.5, 1250],
      [0, 0],
      [null, null],
      [undefined, null],
      [19.99, 1999],
    ];
    for (const [priceFrom, cents] of cases) {
      const event = await created({ title: "Precio", ...DATES, ...(priceFrom === undefined ? {} : { priceFrom }) });
      assert.equal(event.priceFrom, priceFrom ?? null, `precio ${String(priceFrom)}`);
      assert.equal((await t.db.event.findUniqueOrThrow({ where: { id: event.id } })).priceFromCents, cents);
      const read = await t.app.inject({ method: "GET", url: `${EVENTS}/${event.id}`, headers: editor });
      assert.equal(read.json<AdminEventOut>().priceFrom, priceFrom ?? null);
    }

    for (const priceFrom of [12.345, -1, 100000.01, "15"]) {
      assertFieldError(await post({ title: "Precio malo", ...DATES, priceFrom }), "priceFrom", PRICE_MESSAGE);
    }

    const event = await created({ title: "Precio cambiante", ...DATES, priceFrom: 15 });
    assert.equal((await patch(event.id, { priceFrom: 12.5 })).json<AdminEventOut>().priceFrom, 12.5);
    assert.equal((await patch(event.id, { title: "Sin tocar el precio" })).json<AdminEventOut>().priceFrom, 12.5);
    assert.equal((await patch(event.id, { priceFrom: null })).json<AdminEventOut>().priceFrom, null);
    assert.equal((await t.db.event.findUniqueOrThrow({ where: { id: event.id } })).priceFromCents, null);

    // Y el público lo ve igual.
    const flyer = await makeMedia(t.db, { kind: "cartel" });
    const shown = await created({ title: "Precio público", ...DATES, priceFrom: 12.5, room: "Sala", flyerId: flyer.id });
    assert.equal((await action(shown.id, "publish")).statusCode, 200);
    const publicEvent = await t.app.inject({ method: "GET", url: `${API_PREFIX}/events/${shown.slug}` });
    assert.equal(publicEvent.json<EventSummaryOut>().priceFrom, 12.5);
  });

  test("criterio 13: las fechas: con startsAt 2025-11-07T23:59 (hora de Madrid) o 2025-11-07T22:59:00Z sale el mismo instante, la misma hora local y el mismo mes", async () => {
    for (const startsAt of ["2025-11-07T23:59", "2025-11-07T22:59:00Z"]) {
      const event = await created({ title: "Fechas de 2025", startsAt, endsAt: "2025-11-08T06:00" });
      assert.equal(event.date, "2025-11-07T22:59:00.000Z", startsAt);
      assert.equal(event.startsAtLocal, "2025-11-07T23:59", startsAt);
      assert.equal(event.monthKey, "2025-11", startsAt);
      assert.equal(event.endDate, "2025-11-08T05:00:00.000Z");
      assert.equal(event.endsAtLocal, "2025-11-08T06:00");
      assert.equal(event.tz, "Europe/Madrid");
    }
  });

  test("criterio 16: guardar es atómico: con un artista que no existe en el line-up no se guarda nada de la petición", async () => {
    const artist = await makeArtist(t.db);
    const before = {
      events: await t.db.event.count(),
      lines: await t.db.performance.count(),
      genres: await t.db.genre.count(),
    };
    const refused = await post({
      title: "Atómica",
      ...DATES,
      lineup: [{ artistId: artist.id }, { artistId: 999_999 }],
      genres: ["Género atómico"],
    });
    assertFieldError(refused, "lineup.1.artistId", "Ese artista no existe.");
    assert.deepEqual(
      {
        events: await t.db.event.count(),
        lines: await t.db.performance.count(),
        genres: await t.db.genre.count(),
      },
      before,
    );
    assert.equal(await t.db.event.count({ where: { title: "Atómica" } }), 0);

    const event = await created({ title: "Antes del fallo", ...DATES, lineup: [{ artistId: artist.id }], genres: ["Base atómica"] });
    const refusedPatch = await patch(event.id, {
      title: "Después del fallo",
      lineup: [{ name: "Nueva" }, { artistId: 999_999 }],
      genres: ["Otro género atómico"],
    });
    assertFieldError(refusedPatch, "lineup.1.artistId", "Ese artista no existe.");
    const stored = await t.app.inject({ method: "GET", url: `${EVENTS}/${event.id}`, headers: editor });
    assert.equal(stored.json<AdminEventOut>().title, "Antes del fallo");
    assert.deepEqual(
      stored.json<AdminEventOut>().lineup.map((line) => line.artistId),
      [artist.id],
    );
    assert.deepEqual(stored.json<AdminEventOut>().genres, ["Base atómica"]);
    assert.equal(await t.db.genre.count({ where: { slug: "otro-genero-atomico" } }), 0);
  });

  test("la sala, el cartel y la portada que no existen dan 400 en su campo, todos a la vez; una línea sin artista ni nombre, 400 en su nombre", async () => {
    const refused = await post({ title: "Referencias rotas", ...DATES, venueId: 999_999, flyerId: 999_998, coverId: 999_997 });
    assertFieldError(refused, "venueId", "Esa sala no existe.");
    assertFieldError(refused, "flyerId", "Esa imagen no existe.");
    assertFieldError(refused, "coverId", "Esa imagen no existe.");

    assertFieldError(
      await post({ title: "Línea vacía", ...DATES, lineup: [{ name: "Alguien" }, { role: "live" }] }),
      "lineup.1.name",
      "Hace falta un nombre o un artista.",
    );
    assertFieldError(
      await post({ title: "Línea en blanco", ...DATES, lineup: [{ name: "   ", artistId: null }] }),
      "lineup.0.name",
      "Hace falta un nombre o un artista.",
    );

    const venue = await makeVenue(t.db);
    const event = await created({ title: "Con sala", ...DATES, venueId: venue.id });
    assert.equal(event.venueId, venue.id);
    assert.equal(event.venue?.slug, venue.slug);
    assertFieldError(await patch(event.id, { venueId: 999_999 }), "venueId", "Esa sala no existe.");
    const cleared = await patch(event.id, { venueId: null });
    assert.equal(cleared.json<AdminEventOut>().venue, null);
  });

  test("géneros: se reutilizan por su slug (y conservan su nombre), dos con el mismo slug cuentan como uno, uno sin letras ni números da 400 y los que se quedan sin noches no se borran", async () => {
    await t.db.genre.create({ data: { slug: "afrohouse", name: "Afrohouse" } });
    const event = await created({ title: "Géneros", ...DATES, genres: ["AFROHOUSE", "Amapiano", "amapiano", "Ámapiano"] });
    assert.deepEqual(event.genres, ["Afrohouse", "Amapiano"]);
    assert.equal(await t.db.genre.count({ where: { slug: "afrohouse" } }), 1);
    assert.equal((await t.db.genre.findUniqueOrThrow({ where: { slug: "amapiano" } })).name, "Amapiano");

    assertFieldError(
      await post({ title: "Género vacío", ...DATES, genres: ["Techno", "¡¡!!"] }),
      "genres.1",
      "Tiene que tener alguna letra o algún número.",
    );

    assert.deepEqual((await patch(event.id, { genres: [] })).json<AdminEventOut>().genres, []);
    assert.equal(await t.db.genre.count({ where: { slug: { in: ["afrohouse", "amapiano"] } } }), 2);
  });

  test("criterio 11: borrar una noche borra sus líneas, sus géneros y sus fotos de álbum, y deja las imágenes", async () => {
    const artist = await makeArtist(t.db);
    const flyer = await makeMedia(t.db, { kind: "cartel" });
    const cover = await makeMedia(t.db, { kind: "imagen" });
    const photos = [await makeMedia(t.db), await makeMedia(t.db)];
    const event = await created({
      title: "Para borrar",
      ...DATES,
      flyerId: flyer.id,
      coverId: cover.id,
      lineup: [{ artistId: artist.id }, { name: "Invitada" }],
      genres: ["Borrable"],
    });
    for (const [position, photo] of photos.entries()) await addPhoto(t.db, event.id, photo.id, position);

    const response = await t.app.inject({ method: "DELETE", url: `${EVENTS}/${event.id}`, headers: editor });
    assert.equal(response.statusCode, 204);
    assert.equal(response.body, "");

    assert.equal(await t.db.event.count({ where: { id: event.id } }), 0);
    assert.equal(await t.db.performance.count({ where: { eventId: event.id } }), 0);
    assert.equal(await t.db.eventGenre.count({ where: { eventId: event.id } }), 0);
    assert.equal(await t.db.photo.count({ where: { eventId: event.id } }), 0);
    const mediaIds = [flyer.id, cover.id, ...photos.map((photo) => photo.id)];
    assert.equal(await t.db.media.count({ where: { id: { in: mediaIds } } }), 4);
    assert.equal(await t.db.artist.count({ where: { id: artist.id } }), 1);
    assert.equal(await t.db.genre.count({ where: { slug: "borrable" } }), 1);

    assertError(await t.app.inject({ method: "GET", url: `${EVENTS}/${event.id}`, headers: editor }), 404, "not_found");
    assertError(await t.app.inject({ method: "DELETE", url: `${EVENTS}/${event.id}`, headers: editor }), 404, "not_found");
  });

  test("criterio 12: sin sesión (o con un token que no vale), toda la administración de la agenda da 401", async () => {
    const agendaRoutes = t.app.adminRoutes.filter((route) => /^\/api\/v1\/admin\/(events|artists|venues)(\/|$)/.test(route.url));
    const listed = new Set(agendaRoutes.filter((route) => route.method !== "HEAD").map((route) => `${route.method} ${route.url}`));
    const expected = [
      "GET /api/v1/admin/events",
      "POST /api/v1/admin/events",
      "GET /api/v1/admin/events/:id",
      "PATCH /api/v1/admin/events/:id",
      "DELETE /api/v1/admin/events/:id",
      "POST /api/v1/admin/events/:id/publish",
      "POST /api/v1/admin/events/:id/unpublish",
      "GET /api/v1/admin/artists",
      "POST /api/v1/admin/artists",
      "GET /api/v1/admin/artists/:id",
      "PATCH /api/v1/admin/artists/:id",
      "DELETE /api/v1/admin/artists/:id",
      "GET /api/v1/admin/venues",
      "POST /api/v1/admin/venues",
      "GET /api/v1/admin/venues/:id",
      "PATCH /api/v1/admin/venues/:id",
      "DELETE /api/v1/admin/venues/:id",
    ];
    // Bajo /admin/events cuelga también el álbum (PUT /admin/events/:id/photos), que es del módulo de imágenes: aquí
    // se exige que estén todas las de la agenda, no que no haya ninguna más. El 401 de abajo las recorre todas.
    for (const route of expected) assert.ok(listed.has(route), `falta la ruta ${route}`);

    for (const route of agendaRoutes) {
      const url = route.url.replace(":id", "1");
      for (const headers of [{}, { authorization: "Bearer no-es-un-token" }]) {
        const payload = route.method === "POST" || route.method === "PATCH" ? { title: "x" } : undefined;
        const response = await t.app.inject({ method: route.method as "GET", url, headers, payload });
        assert.equal(response.statusCode, 401, `${route.method} ${route.url}`);
        if (route.method !== "HEAD") {
          assert.deepEqual(response.json<unknown>(), { error: { code: "unauthorized", message: "Hace falta iniciar sesión." } });
        }
      }
    }
  });

  test("un :id que no es un entero positivo da 400 y uno que no existe da 404", async () => {
    for (const id of ["abc", "0", "-3", "1.5"]) {
      const response = await t.app.inject({ method: "GET", url: `${EVENTS}/${id}`, headers: editor });
      assertFieldError(response, "id", "Tiene que ser un identificador: un número entero positivo.");
    }
    const missing = `${EVENTS}/999999`;
    for (const [method, url] of [
      ["GET", missing],
      ["PATCH", missing],
      ["DELETE", missing],
      ["POST", `${missing}/publish`],
      ["POST", `${missing}/unpublish`],
    ] as const) {
      const response = await t.app.inject({ method, url, headers: editor, ...(method === "PATCH" ? { payload: { title: "x" } } : {}) });
      assertError(response, 404, "not_found", "Esa noche no existe.");
    }
  });

  test("el listado de la administración trae borradores, filtra por publicación, periodo y texto, pagina y va de la más reciente a la más antigua", async () => {
    const past = await makeEvent(t.db, { title: "Fiesta kosmos pasada", startsAt: "2026-10-10T23:00", endsAt: "2026-10-11T06:00" });
    const draft = await makeEvent(t.db, { title: "Fiesta kosmos borrador", startsAt: "2026-12-12T23:00", endsAt: "2026-12-13T06:00", publishedAt: null });
    const cancelled = await makeEvent(t.db, { title: "Fiesta kosmos cancelada", startsAt: "2027-01-09T23:00", endsAt: "2027-01-10T06:00", status: "cancelado" });
    const pastCancelled = await makeEvent(t.db, { title: "Fiesta vieja cancelada", slug: "kosmos-en-el-slug", startsAt: "2026-09-05T23:00", endsAt: "2026-09-06T06:00", status: "cancelado" });
    const live = await makeEvent(t.db, { title: "Fiesta kosmos en curso", startsAt: "2026-11-24T10:00:00Z", endsAt: "2026-11-24T14:00:00Z" });
    const photo = await makeMedia(t.db);
    await addPhoto(t.db, past.id, photo.id, 0);
    const slugs = (page: Page) => page.items.map((item) => item.slug);

    const all = await list("q=kosmos");
    assert.deepEqual(slugs(all), [cancelled.slug, draft.slug, live.slug, past.slug, pastCancelled.slug]);
    assert.deepEqual([all.total, all.page, all.pageSize], [5, 1, 20]);
    const pastItem = all.items.find((item) => item.slug === past.slug);
    assert.equal(pastItem?.photoCount, 1);
    assert.ok(pastItem !== undefined && !("photos" in pastItem) && !("gallery" in pastItem), "el listado no carga las fotos");

    assert.deepEqual(slugs(await list("q=kosmos&published=1")), [cancelled.slug, live.slug, past.slug, pastCancelled.slug]);
    assert.deepEqual(slugs(await list("q=kosmos&published=0")), [draft.slug]);
    assert.deepEqual(slugs(await list("q=kosmos&period=upcoming")), [cancelled.slug, draft.slug, live.slug]);
    assert.deepEqual(slugs(await list("q=kosmos&period=past")), [past.slug, pastCancelled.slug]);
    assert.deepEqual(slugs(await list("q=kosmos&period=past&published=1")), [past.slug, pastCancelled.slug]);

    const second = await list("q=kosmos&page=2&pageSize=2");
    assert.deepEqual(slugs(second), [live.slug, past.slug]);
    assert.deepEqual([second.total, second.page, second.pageSize], [5, 2, 2]);

    const everything = await list("pageSize=100");
    assert.ok(everything.total >= 5);
    assert.ok(everything.items.some((item) => !item.isPublished), "trae borradores");
    for (const query of ["published=2", "period=hoy", "page=0", "pageSize=101"]) {
      const response = await t.app.inject({ method: "GET", url: `${EVENTS}?${query}`, headers: editor });
      assertError(response, 400, "validation_error");
    }
  });

  test("/docs/json enseña un ejemplo de cuerpo en POST /admin/events y explica room, venueId, coverId, flyerId y el 409", async () => {
    const response = await t.app.inject({ method: "GET", url: "/docs/json" });
    assert.equal(response.statusCode, 200);
    // OpenAPI 3.0: el ejemplo de un esquema va en `example`.
    type Schema = { example?: unknown; properties?: Record<string, { description?: string }> };
    type Operation = { description?: string; requestBody?: { content: Record<string, { schema: Schema }> } };
    const paths = response.json<{ paths: Record<string, Record<string, Operation>> }>().paths;
    const create = paths[EVENTS]?.["post"];
    const schema = create?.requestBody?.content["application/json"]?.schema;
    assert.deepEqual(schema?.example, EVENT_CREATE_EXAMPLE);
    for (const field of ["room", "venueId", "coverId", "flyerId", "startsAt", "endsAt", "lineup", "genres"]) {
      assert.ok(schema?.properties?.[field]?.description, `falta la descripción de ${field}`);
    }
    assert.match(schema?.properties?.["flyerId"]?.description ?? "", /POST \/admin\/media/);
    assert.match(create?.description ?? "", /409/);
    assert.match(paths[`${EVENTS}/{id}`]?.["patch"]?.description ?? "", /409/);
  });

  test("tras cada escritura correcta se avisa a la web de que cambiaron las noches y los álbumes; una escritura rechazada no avisa", async () => {
    const flyer = await makeMedia(t.db, { kind: "cartel" });
    const start = fetch.mock.callCount();
    const event = await created({ title: "Avisos", ...DATES, room: "Sala", flyerId: flyer.id });
    assert.equal((await patch(event.id, { title: "Avisos 2" })).statusCode, 200);
    assert.equal((await action(event.id, "publish")).statusCode, 200);
    assert.equal((await action(event.id, "unpublish")).statusCode, 200);
    assert.equal((await t.app.inject({ method: "DELETE", url: `${EVENTS}/${event.id}`, headers: editor })).statusCode, 204);
    assert.deepEqual(notifiedTags(fetch).slice(start), Array(5).fill(["events", "albums"]));

    assert.equal((await post({ title: "Rechazada", ...DATES, status: "inventado" })).statusCode, 400);
    assert.equal(fetch.mock.callCount(), start + 5);
  });

  test("devuelve la noche entera de la administración: con id, publicación, referencias y todas las fotos (ejemplo de adminEvent)", async () => {
    const venue = await makeVenue(t.db, {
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
    });
    const flyer = await makeMedia(t.db, { kind: "cartel", storageKey: "carteles/nero.jpg", width: 1080, height: 1350, alt: "Cartel de Nëro" });
    const photos = [
      await makeMedia(t.db, { storageKey: "fotos/nero-1.jpg", alt: "Cabina" }),
      await makeMedia(t.db, { storageKey: "fotos/nero-2.jpg", alt: "Pista", focusX: 40, focusY: 60 }),
    ];
    const artist = await makeArtist(t.db, {
      slug: "nero",
      name: "Nëro",
      soundcloud: "https://soundcloud.com/nero",
      instagram: "https://instagram.com/nero",
    });
    const event = await created({
      title: "Sótano: Nëro toda la noche",
      slug: "sotano-nero",
      tagline: "Seis horas de vinilo",
      startsAt: "2025-11-07T23:59",
      endsAt: "2025-11-08T06:00",
      room: "Kingston Club · Vigo",
      venueId: venue.id,
      rama: "B/01",
      flyerId: flyer.id,
      priceFrom: 12.5,
      ticketUrl: "https://entradas.example/nero",
      ticketProvider: "fourvenues",
      status: "ultimas",
      description: ["Nëro abre y cierra.", "Solo vinilo."],
      featured: true,
      lineup: [{ artistId: artist.id, isHeadliner: true }, { name: "Lúa Vidal", role: "warm up" }],
      genres: ["Techno", "Hard Groove"],
    });
    await addPhoto(t.db, event.id, photos[1]?.id ?? 0, 0);
    await addPhoto(t.db, event.id, photos[0]?.id ?? 0, 1);

    const response = await t.app.inject({ method: "GET", url: `${EVENTS}/${event.id}`, headers: editor });
    assert.equal(response.statusCode, 200, response.body);
    assert.equal(response.headers["cache-control"], "no-store");
    const flyerOut = { id: flyer.id, src: "http://test.local/uploads/carteles/nero.jpg", width: 1080, height: 1350, alt: "Cartel de Nëro", focus: { x: 50, y: 50 } };
    const photoOut = [
      { id: photos[1]?.id, src: "http://test.local/uploads/fotos/nero-2.jpg", width: 1600, height: 1067, alt: "Pista", focus: { x: 40, y: 60 } },
      { id: photos[0]?.id, src: "http://test.local/uploads/fotos/nero-1.jpg", width: 1600, height: 1067, alt: "Cabina", focus: { x: 50, y: 50 } },
    ];
    assert.deepEqual(response.json<unknown>(), {
      id: event.id,
      slug: "sotano-nero",
      title: "Sótano: Nëro toda la noche",
      tagline: "Seis horas de vinilo",
      kind: "club",
      status: "ultimas",
      minAge: 18,
      featured: true,
      rama: "B/01",
      date: "2025-11-07T22:59:00.000Z",
      endDate: "2025-11-08T05:00:00.000Z",
      startsAtLocal: "2025-11-07T23:59",
      endsAtLocal: "2025-11-08T06:00",
      monthKey: "2025-11",
      tz: "Europe/Madrid",
      room: "Kingston Club · Vigo",
      venue: {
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
      },
      lineup: [
        {
          name: "Nëro",
          role: null,
          isHeadliner: true,
          startTime: null,
          endTime: null,
          soundcloud: "https://soundcloud.com/nero",
          instagram: "https://instagram.com/nero",
          artistSlug: "nero",
          artistId: artist.id,
          rawName: null,
        },
        {
          name: "Lúa Vidal",
          role: "warm up",
          isHeadliner: false,
          startTime: null,
          endTime: null,
          soundcloud: null,
          instagram: null,
          artistSlug: null,
          artistId: null,
          rawName: "Lúa Vidal",
        },
      ],
      genres: ["Techno", "Hard Groove"],
      flyer: flyerOut,
      cover: photoOut[0],
      photoCount: 2,
      priceFrom: 12.5,
      ticketUrl: "https://entradas.example/nero",
      ticketProvider: "fourvenues",
      description: ["Nëro abre y cierra.", "Solo vinilo."],
      isPast: true,
      publishedAt: null,
      isPublished: false,
      galleryPublished: false,
      venueId: venue.id,
      flyerId: flyer.id,
      coverId: null,
      createdAt: NOW,
      updatedAt: NOW,
      gallery: photoOut.map((photo) => photo.src),
      photos: photoOut,
    });
  });
});
