import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, describe, test } from "node:test";
import { createTestApp, type TestApp } from "../helpers/app.ts";
import { authHeader } from "../helpers/auth.ts";
import {
  keyPath,
  NOW,
  solidImage,
  translucentPng,
  uploadImage,
  type ErrorBody,
  type UploadedBody,
} from "./helpers.ts";

describe("imágenes públicas en /uploads/", () => {
  let t: TestApp;
  let editor: { authorization: string };
  let photo: { src: string; storageKey: string; originalKey: string; bytes: Buffer; original: Buffer };

  before(async () => {
    t = await createTestApp({ now: NOW, env: { MEDIA_MAX_EDGE: "200" } });
    editor = await authHeader(t, "editor");
    const response = await uploadImage(t, editor, await translucentPng(160, 120), { kind: "foto" });
    assert.equal(response.statusCode, 201, response.body);
    const { media } = response.json<UploadedBody>();
    const row = await t.db.media.findUniqueOrThrow({ where: { id: media.id } });
    assert.ok(row.originalKey !== null);
    photo = {
      src: media.src,
      storageKey: row.storageKey,
      originalKey: row.originalKey,
      bytes: fs.readFileSync(keyPath(t.config.uploadsDir, row.storageKey)),
      original: fs.readFileSync(keyPath(t.config.originalsDir, row.originalKey)),
    };
  });
  after(async () => {
    await t.close();
  });

  /** El camino de una URL absoluta de `src`. */
  const pathOf = (src: string) => new URL(src).pathname;

  test("criterio 7: la URL de src devuelve la imagen con su tipo, nosniff, caché de un año e immutable, y permiso de incrustación desde otro origen", async () => {
    const response = await t.app.inject({ method: "GET", url: pathOf(photo.src), headers: { origin: "https://barullo.es" } });
    assert.equal(response.statusCode, 200);
    assert.equal(response.headers["content-type"], "image/jpeg");
    assert.equal(response.headers["x-content-type-options"], "nosniff");
    assert.equal(response.headers["cache-control"], "public, max-age=31536000, immutable");
    assert.equal(response.headers["cross-origin-resource-policy"], "cross-origin");
    assert.equal(response.headers["access-control-allow-origin"], "*");
    assert.deepEqual(response.rawPayload, photo.bytes);
  });

  test("criterio 7: cada familia sale con su tipo (PNG, WebP, AVIF) y las mismas cabeceras; HEAD también", async () => {
    const cases = [
      [await translucentPng(40, 30), "image/png"],
      [await solidImage(40, 30, "webp"), "image/webp"],
      [await solidImage(40, 30, "avif"), "image/avif"],
    ] as const;
    for (const [input, type] of cases) {
      const upload = await uploadImage(t, editor, input, { kind: "cartel" });
      assert.equal(upload.statusCode, 201, upload.body);
      const url = pathOf(upload.json<UploadedBody>().media.src);
      for (const method of ["GET", "HEAD"] as const) {
        const response = await t.app.inject({ method, url });
        assert.equal(response.statusCode, 200, `${method} ${url}`);
        assert.equal(response.headers["content-type"], type);
        assert.equal(response.headers["cache-control"], "public, max-age=31536000, immutable");
        assert.equal(response.headers["cross-origin-resource-policy"], "cross-origin");
        assert.equal(response.headers["access-control-allow-origin"], "*");
        assert.equal(response.headers["x-content-type-options"], "nosniff");
      }
    }
  });

  test("criterio 7: un fichero que no existe da el 404 común en JSON, sin la caché de un año", async () => {
    const response = await t.app.inject({ method: "GET", url: "/uploads/fotos/2027/03/no-existe.jpg" });
    assert.equal(response.statusCode, 404);
    assert.deepEqual(response.json(), { error: { code: "not_found", message: "No existe." } });
    assert.notEqual(response.headers["cache-control"], "public, max-age=31536000, immutable");
  });

  test("criterio 7: los originales no son alcanzables: /originals/<clave>, /uploads/../originals/<clave> y sus variantes codificadas", async () => {
    const key = photo.originalKey;
    const encoded = key.replaceAll("/", "%2f");
    const backslashed = key.replaceAll("/", "%5c");
    const urls = [
      `/originals/${key}`,
      `/uploads/../originals/${key}`,
      `/uploads/%2e%2e/originals/${key}`,
      `/uploads/%2E%2E/originals/${key}`,
      `/uploads/..%2foriginals%2f${encoded}`,
      `/uploads/%2e%2e%2foriginals%2f${encoded}`,
      `/uploads/..%5coriginals%5c${backslashed}`,
      `/uploads/%2e%2e%5coriginals%5c${backslashed}`,
      `/uploads/fotos/..%2f..%2foriginals%2f${encoded}`,
      `/uploads/%252e%252e/originals/${key}`,
      `/uploads//../originals/${key}`,
      `/uploads/./../originals/${key}`,
      `/uploads/${photo.storageKey}/../../../../originals/${key}`,
    ];
    for (const url of urls) {
      const response = await t.app.inject({ method: "GET", url });
      assert.notEqual(response.statusCode, 200, url);
      assert.ok([400, 403, 404].includes(response.statusCode), `${url} → ${response.statusCode}`);
      assert.ok(!response.rawPayload.equals(photo.original), `${url} no devuelve el original`);
      assert.ok(response.json<ErrorBody>().error.code, `${url} responde con el error común`);
    }
  });

  test("criterio 7: ningún parámetro saca de uploads/: la consulta se ignora y se sirve la imagen pedida", async () => {
    const response = await t.app.inject({ method: "GET", url: `${pathOf(photo.src)}?path=../../originals/${photo.originalKey}` });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.rawPayload, photo.bytes);
  });

  test("sin listado de carpetas ni fichero índice, y sin servir ficheros que empiezan por punto", async () => {
    fs.writeFileSync(keyPath(t.config.uploadsDir, ".oculto.jpg"), photo.bytes);
    fs.writeFileSync(keyPath(t.config.uploadsDir, "fotos/index.html"), "<p>índice</p>");
    for (const url of ["/uploads/", "/uploads", "/uploads/fotos", "/uploads/fotos/", "/uploads/fotos/2027/03/", "/uploads/.oculto.jpg"]) {
      const response = await t.app.inject({ method: "GET", url });
      assert.ok([403, 404].includes(response.statusCode), `${url} → ${response.statusCode}`);
      assert.ok(response.json<ErrorBody>().error.code, `${url} responde con el error común`);
    }
  });
});
