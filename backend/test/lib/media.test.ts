import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { mediaSchema, mediaSelect, mediaUrl, serializeMedia, serializeMediaOrNull } from "../../src/lib/media.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";
import { makeMedia } from "../helpers/factories.ts";

const BASE = "http://test.local";

describe("objeto de imagen", () => {
  let t: TestApp;

  before(async () => {
    t = await createTestApp();
  });
  after(async () => {
    await t.close();
  });

  test("la URL es absoluta, bajo /uploads/, con cada segmento de la clave codificado y las barras intactas", () => {
    assert.equal(mediaUrl("fotos/2025-11-07/01.jpg", BASE), "http://test.local/uploads/fotos/2025-11-07/01.jpg");
    assert.equal(
      mediaUrl("fotos/año nuevo/foto #1?.jpg", BASE),
      "http://test.local/uploads/fotos/a%C3%B1o%20nuevo/foto%20%231%3F.jpg",
    );
    assert.equal(mediaUrl("demo/a.jpg", "https://api.barullo.es/"), "https://api.barullo.es/uploads/demo/a.jpg");
  });

  test("serializa una fila: alt nulo sale como \"\" y el foco como { x, y }", () => {
    const row = { id: 7, storageKey: "fotos/x.jpg", width: 1600, height: 1067, alt: null, focusX: 52, focusY: 40 };
    const media = serializeMedia(row, BASE);
    assert.deepEqual(media, {
      id: 7,
      src: "http://test.local/uploads/fotos/x.jpg",
      width: 1600,
      height: 1067,
      alt: "",
      focus: { x: 52, y: 40 },
    });
    assert.deepEqual(mediaSchema.parse(media), media);
    assert.equal(serializeMedia({ ...row, alt: "DJ en la cabina" }, BASE).alt, "DJ en la cabina");
  });

  test("serializeMediaOrNull: sin fila, null", () => {
    assert.equal(serializeMediaOrNull(null, BASE), null);
    assert.equal(serializeMediaOrNull(undefined, BASE), null);
  });

  test("con mediaSelect, una fila de la base se serializa tal cual sale de Prisma", async () => {
    const created = await makeMedia(t.db, { alt: "Pista llena", focusX: 30, focusY: 70 });
    const row = await t.db.media.findUniqueOrThrow({ where: { id: created.id }, select: mediaSelect });
    assert.deepEqual(serializeMedia(row, t.config.publicBaseUrl), {
      id: created.id,
      src: `http://test.local/uploads/${created.storageKey}`,
      width: 1600,
      height: 1067,
      alt: "Pista llena",
      focus: { x: 30, y: 70 },
    });
  });
});
