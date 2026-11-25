import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import type { Media } from "../../src/db/index.ts";
import { ADMIN_PREFIX } from "../../src/lib/http.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";
import { authHeader } from "../helpers/auth.ts";
import { addPhoto, makeEvent, makeMedia } from "../helpers/factories.ts";
import {
  assertError,
  assertFieldError,
  fakeFetch,
  NOW,
  notifiedTags,
  REVALIDATE_ENV,
  solidImage,
  uploadImage,
  type UploadedBody,
} from "./helpers.ts";

const NIGHT = { startsAt: "2027-02-05T23:00", endsAt: "2027-02-06T06:00" };
const NOW_DATE = new Date(NOW);

type AlbumBody = { items: { id: number; src: string; width: number; height: number; alt: string; focus: { x: number; y: number } }[] };

describe("fotos de un álbum", () => {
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

  /** Las fotos del álbum en la base, en su orden: [mediaId, position]. */
  async function album(eventId: number): Promise<[number, number][]> {
    const photos = await t.db.photo.findMany({ where: { eventId }, orderBy: [{ position: "asc" }, { id: "asc" }] });
    return photos.map((photo) => [photo.mediaId, photo.position]);
  }

  async function eventUpdatedAt(eventId: number): Promise<Date> {
    return (await t.db.event.findUniqueOrThrow({ where: { id: eventId } })).updatedAt;
  }

  function putPhotos(eventId: number | string, payload: unknown) {
    return t.app.inject({ method: "PUT", url: `${ADMIN_PREFIX}/events/${eventId}/photos`, headers: editor, payload: payload as object });
  }

  /** Una noche con tres fotos en su álbum (a, b, c) y otra foto libre (d). */
  async function nightWithAlbum(): Promise<{ eventId: number; a: Media; b: Media; c: Media; d: Media }> {
    const [a, b, c, d] = [await makeMedia(t.db), await makeMedia(t.db), await makeMedia(t.db), await makeMedia(t.db)];
    const event = await makeEvent(t.db, NIGHT);
    await addPhoto(t.db, event.id, a.id, 0);
    await addPhoto(t.db, event.id, b.id, 1);
    await addPhoto(t.db, event.id, c.id, 2);
    return { eventId: event.id, a, b, c, d };
  }

  test("criterio 9: subir con eventId añade la foto al final del álbum, cambia el updatedAt de la noche y avisa de noches y álbumes", async () => {
    const { eventId, a, b, c } = await nightWithAlbum();
    assert.notEqual((await eventUpdatedAt(eventId)).getTime(), NOW_DATE.getTime());
    const before = fetch.mock.callCount();

    const first = await uploadImage(t, editor, await solidImage(160, 120, "jpeg"), { kind: "foto", eventId: String(eventId) });
    assert.equal(first.statusCode, 201, first.body);
    const second = await uploadImage(t, editor, await solidImage(120, 160, "jpeg"), { kind: "foto", eventId: String(eventId) });
    assert.equal(second.statusCode, 201, second.body);

    const firstId = first.json<UploadedBody>().media.id;
    const secondId = second.json<UploadedBody>().media.id;
    assert.deepEqual(await album(eventId), [
      [a.id, 0],
      [b.id, 1],
      [c.id, 2],
      [firstId, 3],
      [secondId, 4],
    ]);
    assert.equal((await eventUpdatedAt(eventId)).getTime(), NOW_DATE.getTime());
    assert.deepEqual(notifiedTags(fetch).slice(before), [
      ["events", "albums"],
      ["events", "albums"],
    ]);
  });

  test("subir con eventId a un álbum vacío deja la foto en la posición 0", async () => {
    const event = await makeEvent(t.db, NIGHT);
    const response = await uploadImage(t, editor, await solidImage(160, 120, "jpeg"), { kind: "foto", eventId: String(event.id) });
    assert.equal(response.statusCode, 201, response.body);
    assert.deepEqual(await album(event.id), [[response.json<UploadedBody>().media.id, 0]]);
  });

  test("criterio 9: PUT reordena, añade y quita en una sola operación, devuelve las fotos en su orden y cambia el updatedAt de la noche", async () => {
    const { eventId, a, b, c, d } = await nightWithAlbum();
    const before = fetch.mock.callCount();
    const response = await putPhotos(eventId, { mediaIds: [c.id, d.id, a.id] });
    assert.equal(response.statusCode, 200, response.body);
    assert.deepEqual(
      response.json<AlbumBody>().items.map((item) => item.id),
      [c.id, d.id, a.id],
    );
    assert.deepEqual(response.json<AlbumBody>().items[0], {
      id: c.id,
      src: `http://test.local/uploads/${c.storageKey}`,
      width: 1600,
      height: 1067,
      alt: "",
      focus: { x: 50, y: 50 },
    });
    assert.deepEqual(await album(eventId), [
      [c.id, 0],
      [d.id, 1],
      [a.id, 2],
    ]);
    assert.equal(await t.db.media.count({ where: { id: b.id } }), 1, "la foto que sale del álbum no se borra");
    assert.equal((await eventUpdatedAt(eventId)).getTime(), NOW_DATE.getTime());
    assert.deepEqual(notifiedTags(fetch).slice(before), [["events", "albums"]]);
  });

  test("PUT con la lista vacía vacía el álbum", async () => {
    const { eventId } = await nightWithAlbum();
    const response = await putPhotos(eventId, { mediaIds: [] });
    assert.equal(response.statusCode, 200, response.body);
    assert.deepEqual(response.json(), { items: [] });
    assert.deepEqual(await album(eventId), []);
  });

  test("PUT no toca la portada de la noche aunque su imagen salga del álbum", async () => {
    const { eventId, a, b } = await nightWithAlbum();
    await t.db.event.update({ where: { id: eventId }, data: { coverId: b.id } });
    const response = await putPhotos(eventId, { mediaIds: [a.id] });
    assert.equal(response.statusCode, 200, response.body);
    assert.equal((await t.db.event.findUniqueOrThrow({ where: { id: eventId } })).coverId, b.id);
  });

  test("criterio 9: con un identificador repetido, 400 en mediaIds.<n> y el álbum queda como estaba", async () => {
    const { eventId, a, b, c } = await nightWithAlbum();
    const updatedAt = await eventUpdatedAt(eventId);
    const response = await putPhotos(eventId, { mediaIds: [a.id, b.id, a.id] });
    assertFieldError(response, "mediaIds.2", "Esa foto ya está antes en la lista.");
    assert.deepEqual(await album(eventId), [
      [a.id, 0],
      [b.id, 1],
      [c.id, 2],
    ]);
    assert.equal((await eventUpdatedAt(eventId)).getTime(), updatedAt.getTime());
  });

  test("criterio 9: con un identificador que no existe, 400 en mediaIds.<n> y el álbum queda como estaba", async () => {
    const { eventId, a, b, c } = await nightWithAlbum();
    const updatedAt = await eventUpdatedAt(eventId);
    const response = await putPhotos(eventId, { mediaIds: [c.id, 999999, a.id] });
    assertFieldError(response, "mediaIds.1", "Esa imagen no existe.");
    assert.deepEqual(await album(eventId), [
      [a.id, 0],
      [b.id, 1],
      [c.id, 2],
    ]);
    assert.equal((await eventUpdatedAt(eventId)).getTime(), updatedAt.getTime());
  });

  test("criterio 9: con una imagen que es un cartel, 400 en mediaIds.<n> y el álbum queda como estaba", async () => {
    const { eventId, a, b, c } = await nightWithAlbum();
    const cartel = await makeMedia(t.db, { kind: "cartel" });
    const updatedAt = await eventUpdatedAt(eventId);
    const response = await putPhotos(eventId, { mediaIds: [a.id, cartel.id] });
    assertFieldError(response, "mediaIds.1", "Solo las fotos van a un álbum.");
    assert.deepEqual(await album(eventId), [
      [a.id, 0],
      [b.id, 1],
      [c.id, 2],
    ]);
    assert.equal((await eventUpdatedAt(eventId)).getTime(), updatedAt.getTime());
  });

  test("PUT a una noche que no existe da 404", async () => {
    const photo = await makeMedia(t.db);
    assertError(await putPhotos(999999, { mediaIds: [photo.id] }), 404, "not_found", "Esa noche no existe.");
  });

  test("PUT rechaza más de 500 fotos, lo que no es una lista de identificadores y los campos de más", async () => {
    const { eventId } = await nightWithAlbum();
    const tooMany = Array.from({ length: 501 }, (_, index) => index + 1);
    assertFieldError(await putPhotos(eventId, { mediaIds: tooMany }), "mediaIds", "Como mucho 500 fotos.");
    assertFieldError(await putPhotos(eventId, { mediaIds: "1,2" }), "mediaIds", "Tiene que ser una lista de identificadores de imagen.");
    assertFieldError(await putPhotos(eventId, { mediaIds: [1, 0] }), "mediaIds.1", "Tiene que ser un identificador: un número entero positivo.");
    assertFieldError(await putPhotos(eventId, { mediaIds: [], coverId: 1 }), "_", 'Llave desconocida: "coverId"');
    assertFieldError(await putPhotos("abc", { mediaIds: [] }), "id", "Tiene que ser un identificador: un número entero positivo.");
  });
});
