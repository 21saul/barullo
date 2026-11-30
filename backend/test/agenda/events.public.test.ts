import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { API_PREFIX } from "../../src/lib/http.ts";
import type { EventDetailOut, EventSlugOut, EventSummaryOut, MonthOut } from "../../src/modules/agenda/events.schemas.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";
import { addPhoto, makeArtist, makeEvent, makeMedia, makeVenue } from "../helpers/factories.ts";
import { assertError, assertFieldError, NOW } from "./helpers.ts";

const EVENTS = `${API_PREFIX}/events`;
const ALBUMS = `${API_PREFIX}/albums`;

type Items<T> = { items: T[] };

describe("noches: lectura pública", () => {
  let t: TestApp;

  before(async () => {
    t = await createTestApp({ now: NOW });
  });
  after(async () => {
    await t.close();
  });

  async function get<T>(url: string): Promise<T> {
    const response = await t.app.inject({ method: "GET", url });
    assert.equal(response.statusCode, 200, `${url}: ${response.body}`);
    return response.json<T>();
  }

  async function slugsOf(url: string): Promise<string[]> {
    return (await get<Items<EventSummaryOut>>(url)).items.map((item) => item.slug);
  }

  test("criterio 1: una noche en curso (ya abierta, aún no cerrada) sale en «próximas» y no en «pasadas»; al cerrar, al revés", async () => {
    const live = await makeEvent(t.db, { startsAt: "2026-11-24T10:00:00Z", endsAt: "2026-11-24T14:00:00Z" });
    const closingNow = await makeEvent(t.db, { startsAt: "2026-11-24T06:00:00Z", endsAt: NOW });

    const upcoming = await slugsOf(EVENTS);
    const past = await slugsOf(`${EVENTS}?scope=past`);
    for (const event of [live, closingNow]) {
      assert.ok(upcoming.includes(event.slug), `${event.slug} sale en próximas`);
      assert.ok(!past.includes(event.slug), `${event.slug} no sale en pasadas`);
    }
    assert.equal((await get<EventDetailOut>(`${EVENTS}/${live.slug}`)).isPast, false);

    t.setNow("2026-11-24T14:00:01Z");
    try {
      assert.ok(!(await slugsOf(EVENTS)).includes(live.slug));
      assert.ok((await slugsOf(`${EVENTS}?scope=past`)).includes(live.slug));
      assert.equal((await get<EventDetailOut>(`${EVENTS}/${live.slug}`)).isPast, true);
    } finally {
      t.setNow(NOW);
    }
  });

  test("criterio 2: «próximas» excluye las canceladas; «pasadas» y el listado por mes las incluyen", async () => {
    const futureCancelled = await makeEvent(t.db, { startsAt: "2027-03-05T23:00", endsAt: "2027-03-06T06:00", status: "cancelado" });
    const future = await makeEvent(t.db, { startsAt: "2027-03-12T23:00", endsAt: "2027-03-13T06:00" });
    const pastCancelled = await makeEvent(t.db, { startsAt: "2026-03-06T23:00", endsAt: "2026-03-07T06:00", status: "cancelado" });

    const upcoming = await slugsOf(EVENTS);
    assert.ok(upcoming.includes(future.slug));
    assert.ok(!upcoming.includes(futureCancelled.slug));
    assert.ok((await slugsOf(`${EVENTS}?scope=past`)).includes(pastCancelled.slug));
    assert.deepEqual(await slugsOf(`${EVENTS}?month=2027-03`), [futureCancelled.slug, future.slug]);
    assert.deepEqual(await slugsOf(`${EVENTS}?month=2026-03`), [pastCancelled.slug]);
    const months = (await get<Items<MonthOut>>(`${EVENTS}/months`)).items;
    assert.deepEqual(months.find((month) => month.key === "2027-03"), { key: "2027-03", count: 1 });
  });

  test("criterio 2: ninguna lectura pública devuelve borradores: listados, mes, meses, slugs, detalle ni álbumes", async () => {
    const draft = await makeEvent(t.db, { startsAt: "2027-04-09T23:00", endsAt: "2027-04-10T06:00", publishedAt: null });
    const draftAlbum = await makeEvent(t.db, {
      startsAt: "2026-04-10T23:00",
      endsAt: "2026-04-11T06:00",
      publishedAt: null,
      galleryPublished: true,
    });
    await addPhoto(t.db, draftAlbum.id, (await makeMedia(t.db)).id, 0);

    for (const url of [EVENTS, `${EVENTS}?scope=past`, `${EVENTS}?month=2027-04`, `${EVENTS}?month=2026-04`]) {
      const slugs = await slugsOf(url);
      assert.ok(!slugs.includes(draft.slug) && !slugs.includes(draftAlbum.slug), url);
    }
    assert.deepEqual(await slugsOf(`${EVENTS}?month=2027-04`), []);
    const months = (await get<Items<MonthOut>>(`${EVENTS}/months`)).items;
    assert.equal(months.find((month) => month.key === "2027-04"), undefined);
    const slugs = (await get<Items<EventSlugOut>>(`${EVENTS}/slugs`)).items.map((item) => item.slug);
    assert.ok(!slugs.includes(draft.slug) && !slugs.includes(draftAlbum.slug));
    for (const event of [draft, draftAlbum]) {
      assertError(await t.app.inject({ method: "GET", url: `${EVENTS}/${event.slug}` }), 404, "not_found", "Esa noche no existe.");
    }
    const albums = (await get<Items<EventDetailOut>>(ALBUMS)).items.map((item) => item.slug);
    assert.ok(!albums.includes(draftAlbum.slug));
    assertError(await t.app.inject({ method: "GET", url: `${ALBUMS}/${draftAlbum.slug}` }), 404, "not_found", "Ese álbum no existe.");
  });

  test("criterio 3: una noche que empieza a las 00:30 del día 1 (hora de Madrid) es de ese mes aunque en UTC sea del anterior", async () => {
    const event = await makeEvent(t.db, { startsAt: "2027-02-01T00:30", endsAt: "2027-02-01T06:00" });
    assert.equal(event.startsAt.toISOString(), "2027-01-31T23:30:00.000Z");

    const february = (await get<Items<EventSummaryOut>>(`${EVENTS}?month=2027-02`)).items;
    assert.deepEqual(
      february.map((item) => item.slug),
      [event.slug],
    );
    assert.equal(february[0]?.monthKey, "2027-02");
    assert.equal(february[0]?.startsAtLocal, "2027-02-01T00:30");
    assert.equal(february[0]?.date, "2027-01-31T23:30:00.000Z");
    assert.deepEqual(await slugsOf(`${EVENTS}?month=2027-01`), []);
    const months = (await get<Items<MonthOut>>(`${EVENTS}/months`)).items;
    assert.deepEqual(months.find((month) => month.key === "2027-02"), { key: "2027-02", count: 1 });
    assert.equal(months.find((month) => month.key === "2027-01"), undefined);
  });

  test("criterio 4: el detalle respeta el orden del line-up, de los géneros y de las fotos (por su posición, no por cómo se crearon)", async () => {
    const event = await makeEvent(t.db, { startsAt: "2026-12-18T23:00", endsAt: "2026-12-19T06:00", galleryPublished: true });
    const artist = await makeArtist(t.db, { name: "Zeta" });
    await t.db.performance.create({ data: { eventId: event.id, name: "Tercero", position: 2 } });
    await t.db.performance.create({ data: { eventId: event.id, artistId: artist.id, position: 0 } });
    await t.db.performance.create({ data: { eventId: event.id, name: "Segundo", position: 1 } });
    const mambo = await t.db.genre.create({ data: { slug: "mambo", name: "Mambo" } });
    const zouk = await t.db.genre.create({ data: { slug: "zouk", name: "Zouk" } });
    const acid = await t.db.genre.create({ data: { slug: "acid", name: "Acid" } });
    await t.db.eventGenre.create({ data: { eventId: event.id, genreId: mambo.id, position: 2 } });
    await t.db.eventGenre.create({ data: { eventId: event.id, genreId: zouk.id, position: 0 } });
    await t.db.eventGenre.create({ data: { eventId: event.id, genreId: acid.id, position: 1 } });
    const photos = [await makeMedia(t.db), await makeMedia(t.db), await makeMedia(t.db)];
    await addPhoto(t.db, event.id, photos[0]?.id ?? 0, 2);
    await addPhoto(t.db, event.id, photos[1]?.id ?? 0, 0);
    await addPhoto(t.db, event.id, photos[2]?.id ?? 0, 1);
    const expectedPhotos = [photos[1]?.id, photos[2]?.id, photos[0]?.id];

    const detail = await get<EventDetailOut>(`${EVENTS}/${event.slug}`);
    assert.deepEqual(
      detail.lineup.map((line) => line.name),
      ["Zeta", "Segundo", "Tercero"],
    );
    assert.deepEqual(detail.genres, ["Zouk", "Acid", "Mambo"]);
    assert.deepEqual(
      detail.photos.map((photo) => photo.id),
      expectedPhotos,
    );
    assert.deepEqual(
      detail.gallery,
      detail.photos.map((photo) => photo.src),
    );

    const listed = (await get<Items<EventSummaryOut>>(`${EVENTS}?month=2026-12`)).items.find((item) => item.slug === event.slug);
    assert.deepEqual(
      listed?.lineup.map((line) => line.name),
      ["Zeta", "Segundo", "Tercero"],
    );
    assert.deepEqual(listed?.genres, ["Zouk", "Acid", "Mambo"]);
    assert.equal(listed?.photoCount, 3);
  });

  test("criterio 5: la portada es la de la noche; si no hay, la primera foto del álbum; si no, el cartel", async () => {
    const flyer = await makeMedia(t.db, { kind: "cartel" });
    const cover = await makeMedia(t.db, { kind: "imagen" });
    const [first, second] = [await makeMedia(t.db), await makeMedia(t.db)];
    const dates = { startsAt: "2026-12-26T23:00", endsAt: "2026-12-27T06:00" };
    const withCover = await makeEvent(t.db, { ...dates, flyerId: flyer.id, coverId: cover.id, galleryPublished: true });
    await addPhoto(t.db, withCover.id, first?.id ?? 0, 0);
    const withPhotos = await makeEvent(t.db, { ...dates, flyerId: flyer.id, galleryPublished: true });
    await addPhoto(t.db, withPhotos.id, second?.id ?? 0, 1);
    await addPhoto(t.db, withPhotos.id, first?.id ?? 0, 0);
    const onlyFlyer = await makeEvent(t.db, { ...dates, flyerId: flyer.id });
    const hiddenPhotos = await makeEvent(t.db, { ...dates, flyerId: flyer.id, galleryPublished: false });
    await addPhoto(t.db, hiddenPhotos.id, second?.id ?? 0, 0);
    const nothing = await makeEvent(t.db, dates);

    const expected: [string, number | null][] = [
      [withCover.slug, cover.id],
      [withPhotos.slug, first?.id ?? 0],
      [onlyFlyer.slug, flyer.id],
      [hiddenPhotos.slug, flyer.id],
      [nothing.slug, null],
    ];
    const listed = (await get<Items<EventSummaryOut>>(`${EVENTS}?month=2026-12`)).items;
    for (const [slug, coverId] of expected) {
      const detail = await get<EventDetailOut>(`${EVENTS}/${slug}`);
      assert.equal(detail.cover?.id ?? null, coverId, `detalle de ${slug}`);
      assert.equal(listed.find((item) => item.slug === slug)?.cover?.id ?? null, coverId, `listado de ${slug}`);
    }
  });

  test("sin filtros salen las próximas de la más cercana a la más lejana; scope=past, de la más reciente a la más antigua; limit recorta, también un mes", async () => {
    await makeEvent(t.db, { startsAt: "2026-10-02T23:00", endsAt: "2026-10-03T06:00" });
    await makeEvent(t.db, { startsAt: "2026-12-11T23:00", endsAt: "2026-12-12T06:00" });
    const times = (items: EventSummaryOut[]) => items.map((item) => new Date(item.date).getTime());

    const upcoming = (await get<Items<EventSummaryOut>>(EVENTS)).items;
    assert.ok(upcoming.length >= 3);
    assert.deepEqual(times(upcoming), [...times(upcoming)].sort((a, b) => a - b));
    assert.ok(upcoming.every((item) => !item.isPast && item.status !== "cancelado"));
    const past = (await get<Items<EventSummaryOut>>(`${EVENTS}?scope=past`)).items;
    assert.ok(past.length >= 2);
    assert.deepEqual(times(past), [...times(past)].sort((a, b) => b - a));
    assert.ok(past.every((item) => item.isPast));

    assert.deepEqual(await slugsOf(`${EVENTS}?scope=upcoming`), upcoming.map((item) => item.slug));
    assert.deepEqual(await slugsOf(`${EVENTS}?limit=1`), [upcoming[0]?.slug]);
    assert.deepEqual(await slugsOf(`${EVENTS}?scope=past&limit=2`), past.slice(0, 2).map((item) => item.slug));
    const december = await slugsOf(`${EVENTS}?month=2026-12`);
    assert.ok(december.length >= 3);
    assert.deepEqual(await slugsOf(`${EVENTS}?month=2026-12&limit=2`), december.slice(0, 2));
  });

  test("pedir un mes y un periodo a la vez da 400 en month; un mes, un periodo o un límite que no valen, 400 en su campo", async () => {
    for (const scope of ["upcoming", "past"]) {
      const response = await t.app.inject({ method: "GET", url: `${EVENTS}?scope=${scope}&month=2026-12` });
      assertFieldError(response, "month", "No se puede pedir un mes y un periodo a la vez.");
    }
    assertFieldError(await t.app.inject({ method: "GET", url: `${EVENTS}?month=2026-13` }), "month", "No es un mes válido: AAAA-MM.");
    assertFieldError(await t.app.inject({ method: "GET", url: `${EVENTS}?scope=hoy` }), "scope", "Tiene que ser upcoming o past.");
    for (const limit of ["0", "101", "abc", "1.5"]) {
      const response = await t.app.inject({ method: "GET", url: `${EVENTS}?limit=${limit}` });
      assertFieldError(response, "limit", "Tiene que ser un número entero de 1 a 100.");
    }
  });

  test("una noche que no existe da 404 y un slug mal formado, 400", async () => {
    assertError(await t.app.inject({ method: "GET", url: `${EVENTS}/no-existe` }), 404, "not_found", "Esa noche no existe.");
    assertFieldError(await t.app.inject({ method: "GET", url: `${EVENTS}/No_Vale` }), "slug", "Solo minúsculas, números y guiones.");
  });

  test("criterio 17: las lecturas públicas de noches llevan Cache-Control: public, max-age=60 (los errores, no)", async () => {
    const event = await makeEvent(t.db, { startsAt: "2026-12-30T23:00", endsAt: "2026-12-31T06:00" });
    for (const url of [
      EVENTS,
      `${EVENTS}?scope=past`,
      `${EVENTS}?month=2026-12`,
      `${EVENTS}/months`,
      `${EVENTS}/slugs`,
      `${EVENTS}/${event.slug}`,
    ]) {
      const response = await t.app.inject({ method: "GET", url });
      assert.equal(response.statusCode, 200, url);
      assert.equal(response.headers["cache-control"], "public, max-age=60", url);
    }
    const missing = await t.app.inject({ method: "GET", url: `${EVENTS}/no-existe` });
    assert.equal(missing.statusCode, 404);
    assert.notEqual(missing.headers["cache-control"], "public, max-age=60");
  });

  test("la noche pública trae la forma completa: sala, line-up con los datos del artista, géneros, cartel, portada, precio y párrafos (ejemplo de eventSummary y eventDetail)", async () => {
    const venue = await makeVenue(t.db, {
      slug: "sala-riad",
      name: "Sala Riad",
      street: "Rúa do Príncipe 3",
      postalCode: "36202",
      city: "Vigo",
      region: "Pontevedra",
      country: "ES",
      lat: 42.2363,
      lng: -8.7226,
      capacity: 350,
      mapsUrl: "https://maps.example/riad",
    });
    const flyer = await makeMedia(t.db, { kind: "cartel", storageKey: "carteles/dama-kosi.jpg", width: 1080, height: 1350, alt: "Cartel" });
    const photos = [
      await makeMedia(t.db, { storageKey: "fotos/kosi-1.jpg", alt: "Percusión" }),
      await makeMedia(t.db, { storageKey: "fotos/kosi-2.jpg", alt: "Pista llena", focusX: 50, focusY: 35 }),
    ];
    const artist = await makeArtist(t.db, {
      slug: "dama-kosi",
      name: "Dama Kosi",
      instagram: "https://instagram.com/damakosi",
      isResident: true,
    });
    const event = await makeEvent(t.db, {
      slug: "jueves-del-sotano",
      title: "Jueves del Sótano",
      tagline: "Afrohouse con percusión en directo",
      kind: "directo",
      startsAt: "2027-05-06T23:30",
      endsAt: "2027-05-07T05:30",
      room: "Sala Riad · Vigo",
      venueId: venue.id,
      rama: "B/03",
      flyerId: flyer.id,
      priceFromCents: 0,
      ticketUrl: "https://entradas.example/jueves",
      ticketProvider: "dice",
      status: "gratis",
      minAge: 18,
      description: "Dama Kosi trae percusionistas a la cabina.\n\nEntrada libre hasta completar aforo.",
      galleryPublished: true,
    });
    await t.db.performance.create({ data: { eventId: event.id, artistId: artist.id, isHeadliner: true, position: 0 } });
    await t.db.performance.create({ data: { eventId: event.id, name: "Percusión en directo", role: "live", position: 1 } });
    const genre = await t.db.genre.create({ data: { slug: "afro-house", name: "Afro house" } });
    await t.db.eventGenre.create({ data: { eventId: event.id, genreId: genre.id, position: 0 } });
    await addPhoto(t.db, event.id, photos[0]?.id ?? 0, 0);
    await addPhoto(t.db, event.id, photos[1]?.id ?? 0, 1);

    const photoOut = [
      { id: photos[0]?.id, src: "http://test.local/uploads/fotos/kosi-1.jpg", width: 1600, height: 1067, alt: "Percusión", focus: { x: 50, y: 50 } },
      { id: photos[1]?.id, src: "http://test.local/uploads/fotos/kosi-2.jpg", width: 1600, height: 1067, alt: "Pista llena", focus: { x: 50, y: 35 } },
    ];
    const summary = {
      slug: "jueves-del-sotano",
      title: "Jueves del Sótano",
      tagline: "Afrohouse con percusión en directo",
      kind: "directo",
      status: "gratis",
      minAge: 18,
      featured: false,
      rama: "B/03",
      date: "2027-05-06T21:30:00.000Z",
      endDate: "2027-05-07T03:30:00.000Z",
      startsAtLocal: "2027-05-06T23:30",
      endsAtLocal: "2027-05-07T05:30",
      monthKey: "2027-05",
      tz: "Europe/Madrid",
      room: "Sala Riad · Vigo",
      venue: {
        slug: "sala-riad",
        name: "Sala Riad",
        street: "Rúa do Príncipe 3",
        postalCode: "36202",
        city: "Vigo",
        region: "Pontevedra",
        country: "ES",
        lat: 42.2363,
        lng: -8.7226,
        capacity: 350,
        mapsUrl: "https://maps.example/riad",
      },
      lineup: [
        {
          name: "Dama Kosi",
          role: null,
          isHeadliner: true,
          startTime: null,
          endTime: null,
          soundcloud: null,
          instagram: "https://instagram.com/damakosi",
          artistSlug: "dama-kosi",
        },
        {
          name: "Percusión en directo",
          role: "live",
          isHeadliner: false,
          startTime: null,
          endTime: null,
          soundcloud: null,
          instagram: null,
          artistSlug: null,
        },
      ],
      genres: ["Afro house"],
      flyer: { id: flyer.id, src: "http://test.local/uploads/carteles/dama-kosi.jpg", width: 1080, height: 1350, alt: "Cartel", focus: { x: 50, y: 50 } },
      cover: photoOut[0],
      photoCount: 2,
      priceFrom: 0,
      ticketUrl: "https://entradas.example/jueves",
      ticketProvider: "dice",
      description: ["Dama Kosi trae percusionistas a la cabina.", "Entrada libre hasta completar aforo."],
      isPast: false,
    };

    assert.deepEqual(await get<unknown>(`${EVENTS}?month=2027-05`), { items: [summary] });
    assert.deepEqual(await get<unknown>(`${EVENTS}/${event.slug}`), {
      ...summary,
      gallery: photoOut.map((photo) => photo.src),
      photos: photoOut,
    });
  });
});

describe("noches: meses y slugs (base limpia)", () => {
  let t: TestApp;

  before(async () => {
    t = await createTestApp({ now: NOW });
  });
  after(async () => {
    await t.close();
  });

  async function get<T>(url: string): Promise<T> {
    const response = await t.app.inject({ method: "GET", url });
    assert.equal(response.statusCode, 200, `${url}: ${response.body}`);
    return response.json<T>();
  }

  test("criterio 14: GET /events/months cuenta solo las próximas (en curso incluida, sin canceladas, pasadas ni borradores) y las agrupa por mes local", async () => {
    await makeEvent(t.db, { startsAt: "2026-11-24T10:00:00Z", endsAt: "2026-11-24T14:00:00Z" });
    await makeEvent(t.db, { startsAt: "2026-12-01T00:30", endsAt: "2026-12-01T06:00" });
    await makeEvent(t.db, { startsAt: "2026-12-12T23:00", endsAt: "2026-12-13T06:00" });
    await makeEvent(t.db, { startsAt: "2027-01-09T23:00", endsAt: "2027-01-10T06:00" });
    await makeEvent(t.db, { startsAt: "2026-11-07T23:00", endsAt: "2026-11-08T06:00" });
    await makeEvent(t.db, { startsAt: "2026-12-19T23:00", endsAt: "2026-12-20T06:00", status: "cancelado" });
    await makeEvent(t.db, { startsAt: "2027-01-16T23:00", endsAt: "2027-01-17T06:00", publishedAt: null });

    assert.deepEqual(await get<Items<MonthOut>>(`${EVENTS}/months`), {
      items: [
        { key: "2026-11", count: 1 },
        { key: "2026-12", count: 2 },
        { key: "2027-01", count: 1 },
      ],
    });
  });

  test("criterio 14: GET /events/slugs trae todas las publicadas (pasadas y canceladas incluidas), por apertura, con isPast correcto", async () => {
    const rows = await t.db.event.findMany({ where: { publishedAt: { not: null } }, orderBy: [{ startsAt: "asc" }, { id: "asc" }] });
    assert.equal(rows.length, 6);
    const expected = rows.map((row) => ({
      slug: row.slug,
      updatedAt: row.updatedAt.toISOString(),
      isPast: row.endsAt.getTime() < new Date(NOW).getTime(),
    }));
    assert.deepEqual(
      expected.map((item) => item.isPast),
      [true, false, false, false, false, false],
    );
    assert.deepEqual(await get<Items<EventSlugOut>>(`${EVENTS}/slugs`), { items: expected });
  });

  test("criterio 14: /events/months y /events/slugs no se confunden con el slug de una noche", async () => {
    // Noches con esos slugs, metidas a mano en la base (la API no deja crearlas): las rutas fijas siguen ganando.
    await makeEvent(t.db, { slug: "months", startsAt: "2027-02-05T23:00", endsAt: "2027-02-06T06:00" });
    await makeEvent(t.db, { slug: "slugs", startsAt: "2027-02-12T23:00", endsAt: "2027-02-13T06:00" });
    const other = await makeEvent(t.db, { startsAt: "2027-02-19T23:00", endsAt: "2027-02-20T06:00" });

    const months = await get<Items<MonthOut>>(`${EVENTS}/months`);
    assert.deepEqual(months.items.at(-1), { key: "2027-02", count: 3 });
    assert.ok(!("title" in months), "no es una noche");
    const slugs = await get<Items<EventSlugOut>>(`${EVENTS}/slugs`);
    assert.deepEqual(
      slugs.items.slice(-3).map((item) => item.slug),
      ["months", "slugs", other.slug],
    );
    assert.equal((await get<EventDetailOut>(`${EVENTS}/${other.slug}`)).slug, other.slug);
  });
});
