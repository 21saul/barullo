import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { zEventKind, zEventStatus, zMediaKind } from "../../src/domain/lists.ts";
import { zSlug } from "../../src/lib/text.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";
import { addPhoto, makeArtist, makeEvent, makeMedia, makeVenue } from "../helpers/factories.ts";

describe("fábricas de datos de prueba", () => {
  let t: TestApp;

  before(async () => {
    t = await createTestApp();
  });
  after(async () => {
    await t.close();
  });

  test("makeMedia crea una foto válida (1600×1067, image/jpeg, test/<n>.jpg) sin ningún fichero, y dos no chocan", async () => {
    const first = await makeMedia(t.db);
    const second = await makeMedia(t.db);
    assert.equal(zMediaKind.parse(first.kind), "foto");
    assert.equal(first.width, 1600);
    assert.equal(first.height, 1067);
    assert.equal(first.mime, "image/jpeg");
    assert.match(first.storageKey, /^test\/\d+\.jpg$/);
    assert.match(first.sha256, /^[0-9a-f]{64}$/);
    assert.notEqual(first.storageKey, second.storageKey);
    assert.notEqual(first.sha256, second.sha256);
    const custom = await makeMedia(t.db, { kind: "cartel", alt: "Cartel", width: 800, height: 1000 });
    assert.deepEqual([custom.kind, custom.alt, custom.width, custom.height], ["cartel", "Cartel", 800, 1000]);
  });

  test("makeVenue y makeArtist crean filas con slug válido, y dos llamadas no chocan", async () => {
    const venues = [await makeVenue(t.db), await makeVenue(t.db), await makeVenue(t.db, { city: "Vigo" })];
    const artists = [await makeArtist(t.db), await makeArtist(t.db), await makeArtist(t.db, { isResident: true })];
    for (const row of [...venues, ...artists]) assert.equal(zSlug().parse(row.slug), row.slug);
    assert.equal(new Set(venues.map((venue) => venue.slug)).size, 3);
    assert.equal(new Set(artists.map((artist) => artist.slug)).size, 3);
    assert.equal(venues[2]?.city, "Vigo");
    assert.equal(artists[2]?.isResident, true);
  });

  test("makeEvent crea una noche publicada (publishedAt = startsAt − 7 días), club, anunciada, en «Sala de pruebas», sin cartel", async () => {
    const event = await makeEvent(t.db, { startsAt: "2026-12-04T22:59:00Z", endsAt: "2026-12-05T05:00:00Z" });
    assert.equal(event.startsAt.toISOString(), "2026-12-04T22:59:00.000Z");
    assert.equal(event.endsAt.toISOString(), "2026-12-05T05:00:00.000Z");
    assert.equal(event.publishedAt?.toISOString(), "2026-11-27T22:59:00.000Z");
    assert.equal(zEventKind.parse(event.kind), "club");
    assert.equal(zEventStatus.parse(event.status), "anunciado");
    assert.equal(event.room, "Sala de pruebas");
    assert.equal(event.description, "");
    assert.equal(event.flyerId, null);
    assert.equal(event.galleryPublished, false);
    assert.equal(zSlug().parse(event.slug), event.slug);
  });

  test("makeEvent: fechas como Date o sin zona (hora de Madrid), borrador con publishedAt null, y dos noches no chocan", async () => {
    const fromDate = await makeEvent(t.db, { startsAt: new Date("2026-12-11T22:59:00Z"), endsAt: new Date("2026-12-12T05:00:00Z") });
    const local = await makeEvent(t.db, { startsAt: "2025-11-07T23:59", endsAt: "2025-11-08T05:30" });
    assert.equal(local.startsAt.toISOString(), "2025-11-07T22:59:00.000Z");
    assert.equal(local.endsAt.toISOString(), "2025-11-08T04:30:00.000Z");
    const draft = await makeEvent(t.db, {
      startsAt: "2026-12-18T22:59:00Z",
      endsAt: "2026-12-19T05:00:00Z",
      publishedAt: null,
      title: "Borrador",
      status: "cancelado",
    });
    assert.equal(draft.publishedAt, null);
    assert.equal(draft.title, "Borrador");
    assert.equal(draft.status, "cancelado");
    assert.equal(new Set([fromDate.slug, local.slug, draft.slug]).size, 3);
  });

  test("addPhoto añade una imagen al álbum en su posición, y las fábricas se combinan (cartel, sala)", async () => {
    const venue = await makeVenue(t.db);
    const flyer = await makeMedia(t.db, { kind: "cartel" });
    const event = await makeEvent(t.db, {
      startsAt: "2025-10-10T21:59:00Z",
      endsAt: "2025-10-11T03:30:00Z",
      venueId: venue.id,
      flyerId: flyer.id,
      galleryPublished: true,
    });
    const photos = [await makeMedia(t.db), await makeMedia(t.db)];
    await addPhoto(t.db, event.id, photos[1]?.id ?? 0, 0);
    await addPhoto(t.db, event.id, photos[0]?.id ?? 0, 1);
    const album = await t.db.photo.findMany({ where: { eventId: event.id }, orderBy: [{ position: "asc" }, { id: "asc" }] });
    assert.deepEqual(
      album.map((photo) => photo.mediaId),
      [photos[1]?.id, photos[0]?.id],
    );
    const stored = await t.db.event.findUniqueOrThrow({ where: { id: event.id } });
    assert.equal(stored.venueId, venue.id);
    assert.equal(stored.flyerId, flyer.id);
  });
});
