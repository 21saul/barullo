import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import type { Event, Media } from "../../src/db/index.ts";
import { ADMIN_PREFIX, API_PREFIX } from "../../src/lib/http.ts";
import type { AdminEventOut, EventDetailOut, EventSummaryOut } from "../../src/modules/agenda/events.schemas.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";
import { authHeader } from "../helpers/auth.ts";
import { addPhoto, makeEvent, makeMedia } from "../helpers/factories.ts";
import { assertError, NOW } from "./helpers.ts";

const ALBUMS = `${API_PREFIX}/albums`;
const EVENTS = `${API_PREFIX}/events`;
/** Fechas de una noche ya cerrada respecto a NOW. */
const PAST = { startsAt: "2026-10-16T23:00", endsAt: "2026-10-17T06:00" };

type Items<T> = { items: T[] };

describe("álbumes", () => {
  let t: TestApp;
  let editor: { authorization: string };

  before(async () => {
    t = await createTestApp({ now: NOW });
    editor = await authHeader(t, "editor");
  });
  after(async () => {
    await t.close();
  });

  /** Una noche con `count` fotos en su álbum, en ese orden. */
  async function eventWithPhotos(
    input: Parameters<typeof makeEvent>[1],
    count: number,
  ): Promise<{ event: Event; photos: Media[] }> {
    const event = await makeEvent(t.db, input);
    const photos: Media[] = [];
    for (let position = 0; position < count; position++) {
      const photo = await makeMedia(t.db);
      await addPhoto(t.db, event.id, photo.id, position);
      photos.push(photo);
    }
    return { event, photos };
  }

  async function albumSlugs(): Promise<string[]> {
    const response = await t.app.inject({ method: "GET", url: ALBUMS });
    assert.equal(response.statusCode, 200, response.body);
    return response.json<Items<EventDetailOut>>().items.map((item) => item.slug);
  }

  async function assertNotAnAlbum(slug: string): Promise<void> {
    assert.ok(!(await albumSlugs()).includes(slug), `${slug} no sale en /albums`);
    assertError(await t.app.inject({ method: "GET", url: `${ALBUMS}/${slug}` }), 404, "not_found", "Ese álbum no existe.");
  }

  test("criterio 6: una noche pasada, con fotos y con la galería publicada es un álbum, con sus fotos en orden", async () => {
    const { event, photos } = await eventWithPhotos({ ...PAST, galleryPublished: true }, 2);
    assert.ok((await albumSlugs()).includes(event.slug));

    const response = await t.app.inject({ method: "GET", url: `${ALBUMS}/${event.slug}` });
    assert.equal(response.statusCode, 200, response.body);
    const album = response.json<EventDetailOut>();
    assert.equal(album.isPast, true);
    assert.equal(album.photoCount, 2);
    assert.deepEqual(
      album.photos.map((photo) => photo.id),
      photos.map((photo) => photo.id),
    );
    assert.deepEqual(album.gallery, [
      `http://test.local/uploads/${photos[0]?.storageKey}`,
      `http://test.local/uploads/${photos[1]?.storageKey}`,
    ]);
    assert.equal(album.cover?.id, photos[0]?.id);
  });

  test("criterio 6: una noche que no ha pasado no es un álbum aunque tenga fotos y la galería publicada (tampoco si está en curso)", async () => {
    const future = await eventWithPhotos({ startsAt: "2026-12-04T23:00", endsAt: "2026-12-05T06:00", galleryPublished: true }, 1);
    const live = await eventWithPhotos({ startsAt: "2026-11-24T10:00:00Z", endsAt: "2026-11-24T14:00:00Z", galleryPublished: true }, 1);
    await assertNotAnAlbum(future.event.slug);
    await assertNotAnAlbum(live.event.slug);
  });

  test("criterio 6: una noche pasada sin fotos no es un álbum aunque tenga la galería publicada", async () => {
    const { event } = await eventWithPhotos({ ...PAST, galleryPublished: true }, 0);
    await assertNotAnAlbum(event.slug);
  });

  test("criterio 6: una noche pasada con fotos y la galería sin publicar no es un álbum", async () => {
    const { event } = await eventWithPhotos({ ...PAST, galleryPublished: false }, 2);
    await assertNotAnAlbum(event.slug);
  });

  test("los álbumes van del más reciente al más antiguo; la portada es la de la noche o, si no hay, la primera foto", async () => {
    const cover = await makeMedia(t.db, { kind: "imagen" });
    const oldest = await eventWithPhotos({ startsAt: "2026-06-05T23:00", endsAt: "2026-06-06T06:00", galleryPublished: true, coverId: cover.id }, 1);
    const newest = await eventWithPhotos({ startsAt: "2026-11-13T23:00", endsAt: "2026-11-14T06:00", galleryPublished: true, status: "cancelado" }, 2);
    const middle = await eventWithPhotos({ startsAt: "2026-08-07T23:00", endsAt: "2026-08-08T06:00", galleryPublished: true }, 1);
    const ours = new Set([oldest.event.slug, newest.event.slug, middle.event.slug]);

    const response = await t.app.inject({ method: "GET", url: ALBUMS });
    const items = response.json<Items<EventDetailOut>>().items.filter((item) => ours.has(item.slug));
    assert.deepEqual(
      items.map((item) => item.slug),
      [newest.event.slug, middle.event.slug, oldest.event.slug],
    );
    assert.deepEqual(
      items.map((item) => item.cover?.id),
      [newest.photos[0]?.id, middle.photos[0]?.id, cover.id],
    );
    assert.deepEqual(
      items.map((item) => item.photos.length),
      [2, 1, 1],
    );
    const dates = response.json<Items<EventDetailOut>>().items.map((item) => new Date(item.date).getTime());
    assert.deepEqual(dates, [...dates].sort((a, b) => b - a));
  });

  test("criterio 15: con galleryPublished en falso el público no ve fotos (gallery y photos vacías, photoCount 0) y la administración sí", async () => {
    const { event, photos } = await eventWithPhotos({ ...PAST, galleryPublished: false }, 3);
    const photoIds = photos.map((photo) => photo.id);

    const detail = await t.app.inject({ method: "GET", url: `${EVENTS}/${event.slug}` });
    assert.equal(detail.statusCode, 200, detail.body);
    assert.deepEqual(
      [detail.json<EventDetailOut>().gallery, detail.json<EventDetailOut>().photos, detail.json<EventDetailOut>().photoCount],
      [[], [], 0],
    );
    assert.equal(detail.json<EventDetailOut>().cover, null, "sin galería publicada, la primera foto no hace de portada");
    const listed = (await t.app.inject({ method: "GET", url: `${EVENTS}?scope=past` }))
      .json<Items<EventSummaryOut>>()
      .items.find((item) => item.slug === event.slug);
    assert.equal(listed?.photoCount, 0);

    const admin = await t.app.inject({ method: "GET", url: `${ADMIN_PREFIX}/events/${event.id}`, headers: editor });
    assert.equal(admin.statusCode, 200, admin.body);
    const adminEvent = admin.json<AdminEventOut>();
    assert.equal(adminEvent.galleryPublished, false);
    assert.equal(adminEvent.photoCount, 3);
    assert.deepEqual(
      adminEvent.photos.map((photo) => photo.id),
      photoIds,
    );
    assert.equal(adminEvent.gallery.length, 3);
    assert.equal(adminEvent.cover?.id, photoIds[0]);
    const adminList = await t.app.inject({ method: "GET", url: `${ADMIN_PREFIX}/events?q=${event.slug}`, headers: editor });
    const adminItem = adminList.json<Items<AdminEventOut>>().items.find((item) => item.slug === event.slug);
    assert.equal(adminItem?.photoCount, 3);

    // Al publicar la galería, el público ve las fotos y la noche pasa a ser un álbum.
    const published = await t.app.inject({
      method: "PATCH",
      url: `${ADMIN_PREFIX}/events/${event.id}`,
      headers: editor,
      payload: { galleryPublished: true },
    });
    assert.equal(published.statusCode, 200, published.body);
    const visible = (await t.app.inject({ method: "GET", url: `${EVENTS}/${event.slug}` })).json<EventDetailOut>();
    assert.deepEqual(
      visible.photos.map((photo) => photo.id),
      photoIds,
    );
    assert.equal(visible.photoCount, 3);
    assert.ok((await albumSlugs()).includes(event.slug));
  });

  test("GET /albums?limit=N da solo los N más recientes; sin limit, todos; un limit fuera de 1 a 100 da 400", async () => {
    const all = (await t.app.inject({ method: "GET", url: ALBUMS })).json<Items<EventDetailOut>>().items;
    assert.ok(all.length >= 3);
    const two = (await t.app.inject({ method: "GET", url: `${ALBUMS}?limit=2` })).json<Items<EventDetailOut>>().items;
    assert.deepEqual(
      two.map((item) => item.slug),
      all.slice(0, 2).map((item) => item.slug),
    );
    for (const limit of ["0", "101"]) {
      assertError(await t.app.inject({ method: "GET", url: `${ALBUMS}?limit=${limit}` }), 400, "validation_error");
    }
  });

  test("criterio 17: los álbumes llevan Cache-Control: public, max-age=60", async () => {
    const { event } = await eventWithPhotos({ ...PAST, galleryPublished: true }, 1);
    for (const url of [ALBUMS, `${ALBUMS}/${event.slug}`]) {
      const response = await t.app.inject({ method: "GET", url });
      assert.equal(response.statusCode, 200, url);
      assert.equal(response.headers["cache-control"], "public, max-age=60", url);
    }
  });
});
