// Miniaturas públicas en /thumbs/<clave>: se hacen la primera vez que se piden a partir de la copia pública, se
// guardan en thumbs/ y se borran con su imagen.
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, describe, test } from "node:test";
import sharp from "sharp";
import { THUMB_EDGE, thumbKeyFor } from "../../src/modules/media/thumbs.ts";
import { ADMIN_PREFIX } from "../../src/lib/http.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";
import { authHeader } from "../helpers/auth.ts";
import { filesIn, keyPath, NOW, solidImage, uploadImage, type ErrorBody, type UploadedBody } from "./helpers.ts";

describe("miniaturas públicas en /thumbs/", () => {
  let t: TestApp;
  let editor: { authorization: string };

  before(async () => {
    t = await createTestApp({ now: NOW });
    editor = await authHeader(t, "editor");
  });
  after(async () => {
    await t.close();
  });

  async function upload(width: number, height: number, kind: string): Promise<{ id: number; storageKey: string; originalKey: string | null }> {
    const response = await uploadImage(t, editor, await solidImage(width, height, "jpeg"), { kind });
    assert.equal(response.statusCode, 201, response.body);
    const { media } = response.json<UploadedBody>();
    const row = await t.db.media.findUniqueOrThrow({ where: { id: media.id } });
    return { id: media.id, storageKey: row.storageKey, originalKey: row.originalKey };
  }

  test("la primera petición hace la miniatura (WebP, lado largo de 480 px, misma proporción) y la guarda en thumbs/", async () => {
    const image = await upload(1200, 800, "cartel");
    assert.deepEqual(filesIn(t.config.thumbsDir), [], "al subir no se hace ninguna miniatura");

    const response = await t.app.inject({ method: "GET", url: `/thumbs/${image.storageKey}`, headers: { origin: "https://barullo.es" } });
    assert.equal(response.statusCode, 200);
    assert.equal(response.headers["content-type"], "image/webp");
    assert.equal(response.headers["x-content-type-options"], "nosniff");
    assert.equal(response.headers["cache-control"], "public, max-age=31536000, immutable");
    assert.equal(response.headers["cross-origin-resource-policy"], "cross-origin");
    assert.equal(response.headers["access-control-allow-origin"], "*");

    const metadata = await sharp(response.rawPayload).metadata();
    assert.equal(metadata.format, "webp");
    assert.equal(metadata.width, THUMB_EDGE);
    assert.equal(metadata.height, 320);
    assert.ok(response.rawPayload.length < fs.statSync(keyPath(t.config.uploadsDir, image.storageKey)).size);
    assert.deepEqual(filesIn(t.config.thumbsDir), [thumbKeyFor(image.storageKey)]);
    assert.deepEqual(filesIn(t.config.tmpDir), [], "no deja temporales");
  });

  test("la segunda petición sirve el fichero guardado: los mismos bytes, sin rehacerlo", async () => {
    const image = await upload(900, 900, "imagen");
    const url = `/thumbs/${image.storageKey}`;
    const first = await t.app.inject({ method: "GET", url });
    const file = keyPath(t.config.thumbsDir, thumbKeyFor(image.storageKey));
    const written = fs.statSync(file).mtimeMs;
    const second = await t.app.inject({ method: "GET", url });
    assert.equal(second.statusCode, 200);
    assert.deepEqual(second.rawPayload, first.rawPayload);
    assert.equal(fs.statSync(file).mtimeMs, written);
  });

  test("varias peticiones a la vez de la misma miniatura dan todas la imagen y dejan un solo fichero", async () => {
    const image = await upload(1000, 600, "cartel");
    const url = `/thumbs/${image.storageKey}`;
    const responses = await Promise.all(Array.from({ length: 6 }, () => t.app.inject({ method: "GET", url })));
    for (const response of responses) {
      assert.equal(response.statusCode, 200);
      assert.deepEqual(response.rawPayload, responses[0]?.rawPayload);
    }
    assert.equal(filesIn(t.config.thumbsDir).filter((key) => key === thumbKeyFor(image.storageKey)).length, 1);
    assert.deepEqual(filesIn(t.config.tmpDir), []);
  });

  test("una imagen más pequeña que la miniatura no se agranda", async () => {
    const image = await upload(240, 180, "imagen");
    const response = await t.app.inject({ method: "GET", url: `/thumbs/${image.storageKey}` });
    const metadata = await sharp(response.rawPayload).metadata();
    assert.deepEqual([metadata.width, metadata.height], [240, 180]);
  });

  test("sale de la copia pública, nunca del original: la clave del original no da nada", async () => {
    const image = await upload(800, 800, "foto");
    assert.ok(image.originalKey !== null);
    // La foto pública es un JPEG; su original se guarda aparte, con otra carpeta raíz.
    const response = await t.app.inject({ method: "GET", url: `/thumbs/${image.storageKey}` });
    assert.equal(response.statusCode, 200);
    const outside = await t.app.inject({ method: "GET", url: `/thumbs/../originals/${image.originalKey}` });
    assert.ok([400, 404].includes(outside.statusCode), String(outside.statusCode));
  });

  test("una clave que no existe, que se sale de la carpeta o con caracteres raros da 404 y no escribe nada", async () => {
    const before = filesIn(t.config.thumbsDir);
    const urls = [
      "/thumbs/carteles/2027/03/no-existe.jpg",
      "/thumbs/",
      "/thumbs/..%2F..%2Fbarullo.db",
      "/thumbs/%2e%2e/%2e%2e/barullo.db",
      "/thumbs/carteles/../../barullo.db",
      "/thumbs/C:%5Cwindows%5Cwin.ini",
      "/thumbs/carteles/2027/03/con%20espacio.jpg",
    ];
    for (const url of urls) {
      const response = await t.app.inject({ method: "GET", url });
      assert.ok([400, 404].includes(response.statusCode), `${url} → ${response.statusCode}`);
      if (response.statusCode === 404) assert.equal(response.json<ErrorBody>().error.code, "not_found", url);
    }
    assert.deepEqual(filesIn(t.config.thumbsDir), before);
  });

  test("al borrar una imagen se borra también su miniatura; borrar una que no la tenía no falla", async () => {
    const withThumb = await upload(700, 500, "imagen");
    const without = await upload(700, 500, "imagen");
    await t.app.inject({ method: "GET", url: `/thumbs/${withThumb.storageKey}` });
    assert.ok(fs.existsSync(keyPath(t.config.thumbsDir, thumbKeyFor(withThumb.storageKey))));

    for (const image of [withThumb, without]) {
      const response = await t.app.inject({ method: "DELETE", url: `${ADMIN_PREFIX}/media/${image.id}`, headers: editor });
      assert.equal(response.statusCode, 204, response.body);
    }
    assert.ok(!fs.existsSync(keyPath(t.config.thumbsDir, thumbKeyFor(withThumb.storageKey))));
    const gone = await t.app.inject({ method: "GET", url: `/thumbs/${withThumb.storageKey}` });
    assert.equal(gone.statusCode, 404);
  });

  test("/thumbs/ no sale en el documento OpenAPI ni pide sesión", async () => {
    const document = (await t.app.inject({ method: "GET", url: "/docs/json" })).json<{ paths: Record<string, unknown> }>();
    assert.deepEqual(Object.keys(document.paths).filter((url) => url.startsWith("/thumbs")), []);
    assert.ok(!t.app.adminRoutes.some((route) => route.url.startsWith("/thumbs")));
  });
});
