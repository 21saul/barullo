import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import { after, before, describe, test } from "node:test";
import sharp from "sharp";
import { closeDatabase, openDatabase } from "../../src/db/index.ts";
import { uploadDescription } from "../../src/modules/media/media.routes.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";
import { authHeader } from "../helpers/auth.ts";
import { makeEvent } from "../helpers/factories.ts";
import {
  assertError,
  assertFieldError,
  dataFiles,
  difference,
  entriesIn,
  fakeFetch,
  filesIn,
  keyPath,
  multipartBody,
  NOW,
  notifiedTags,
  pngClaiming,
  postUpload,
  REVALIDATE_ENV,
  rgbPixels,
  rotatedPhotoWithGps,
  sha256,
  solidImage,
  SVG_IMAGE,
  TEXT_FILE,
  translucentPng,
  truncatedJpeg,
  UPLOAD_URL,
  uploadImage,
  watermarkZone,
  type UploadedBody,
} from "./helpers.ts";

const KEY_FORMAT = /^(fotos|carteles|imagenes)\/2027\/03\/[0-9a-f]{32}\.(jpg|png|webp|avif)$/;
const UNREADABLE = "No se puede leer la imagen.";

/** La imagen de partida orientada y reducida como la copia pública, sin marca ni recompresión: la referencia. */
async function orientedReference(input: Buffer, maxEdge: number): Promise<Buffer> {
  return sharp(input).rotate().resize({ width: maxEdge, height: maxEdge, fit: "inside" }).png().toBuffer();
}

describe("subida de una imagen (POST /admin/media)", () => {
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

  test("criterio 1: una foto subida deja su original intacto (mismo SHA-256 que lo enviado) y una copia pública orientada, reducida a MEDIA_MAX_EDGE, sin metadatos y con marca de agua", async () => {
    const input = await rotatedPhotoWithGps(600, 400);
    const response = await uploadImage(t, editor, input, { kind: "foto", alt: "La pista llena" });
    assert.equal(response.statusCode, 201, response.body);
    const { media, duplicates } = response.json<UploadedBody>();
    assert.deepEqual(duplicates, []);
    const row = await t.db.media.findUniqueOrThrow({ where: { id: media.id } });

    // El original, intacto: los mismos bytes.
    assert.ok(row.originalKey !== null);
    const original = fs.readFileSync(keyPath(t.config.originalsDir, row.originalKey));
    assert.equal(sha256(original), sha256(input));
    assert.equal(row.sha256, sha256(input));
    assert.equal(media.sha256, sha256(input));
    assert.equal(media.hasOriginal, true);

    // La copia pública: girada (400×600 a la vista), reducida a 200 de lado largo, JPEG y sin metadatos.
    const copy = fs.readFileSync(keyPath(t.config.uploadsDir, row.storageKey));
    const metadata = await sharp(copy).metadata();
    assert.equal(metadata.format, "jpeg");
    assert.deepEqual([metadata.width, metadata.height], [133, 200]);
    assert.equal(metadata.orientation, undefined);
    assert.equal(metadata.exif, undefined, "sin EXIF ni GPS");
    assert.equal(metadata.xmp, undefined);
    assert.equal(metadata.icc, undefined);

    // Con marca: la zona de abajo en el centro cambia respecto a la imagen de partida; la de arriba, no.
    const reference = await rgbPixels(await orientedReference(input, 200));
    const zone = watermarkZone(133, 200);
    assert.ok(difference(await rgbPixels(copy), reference, zone).mean > 15, "la marca está abajo y centrada");
    assert.equal(media.hasWatermark, true);
    assert.equal(row.hasWatermark, true);

    // La respuesta: imagen de administración, sin originalKey.
    assert.equal(media.kind, "foto");
    assert.equal(media.mime, "image/jpeg");
    assert.equal(media.alt, "La pista llena");
    assert.deepEqual(media.focus, { x: 50, y: 50 });
    assert.equal(media.bytes, copy.length);
    assert.equal(media.src, `http://test.local/uploads/${row.storageKey}`);
    assert.equal(media.createdAt, row.createdAt.toISOString());
    assert.ok(!("originalKey" in media), "originalKey no sale nunca");
    const [user] = await t.db.user.findMany({ select: { id: true } });
    assert.equal(media.uploadedById, user?.id);
  });

  test("criterio 6: la anchura y la altura guardadas son las de la copia pública, no las del original", async () => {
    const input = await solidImage(500, 300, "png");
    const response = await uploadImage(t, editor, input, { kind: "imagen" });
    assert.equal(response.statusCode, 201, response.body);
    const { media } = response.json<UploadedBody>();
    const row = await t.db.media.findUniqueOrThrow({ where: { id: media.id } });
    const copy = await sharp(fs.readFileSync(keyPath(t.config.uploadsDir, row.storageKey))).metadata();
    assert.deepEqual([row.width, row.height], [copy.width, copy.height]);
    assert.deepEqual([row.width, row.height], [200, 120]);
    assert.deepEqual([media.width, media.height], [200, 120]);
    assert.equal(row.bytes, fs.statSync(keyPath(t.config.uploadsDir, row.storageKey)).size);
  });

  test("criterio 4: un cartel no lleva marca: hasWatermark falso y la imagen no cambia en la zona de la marca", async () => {
    const input = await rotatedPhotoWithGps(600, 400);
    const response = await uploadImage(t, editor, input, { kind: "cartel" });
    assert.equal(response.statusCode, 201, response.body);
    const { media } = response.json<UploadedBody>();
    assert.equal(media.hasWatermark, false);
    const row = await t.db.media.findUniqueOrThrow({ where: { id: media.id } });
    assert.equal(row.hasWatermark, false);
    const copy = await rgbPixels(fs.readFileSync(keyPath(t.config.uploadsDir, row.storageKey)));
    const reference = await rgbPixels(await orientedReference(input, 200));
    const atZone = difference(copy, reference, watermarkZone(133, 200));
    assert.ok(atZone.mean < 3, `sin marca: diferencia media ${atZone.mean.toFixed(2)} (solo la compresión)`);
  });

  test("criterio 11: las claves usan / también en Windows: storageKey y originalKey en la base no contienen \\ y nombran los ficheros", async () => {
    const response = await uploadImage(t, editor, await translucentPng(160, 120), { kind: "foto" });
    assert.equal(response.statusCode, 201, response.body);
    const row = await t.db.media.findUniqueOrThrow({ where: { id: response.json<UploadedBody>().media.id } });
    assert.match(row.storageKey, KEY_FORMAT);
    assert.ok(!row.storageKey.includes("\\"));
    assert.ok(row.originalKey !== null && !row.originalKey.includes("\\"));
    // Una foto sale en JPEG; el original conserva su extensión: la misma clave con .png.
    assert.match(row.storageKey, /^fotos\/2027\/03\/[0-9a-f]{32}\.jpg$/);
    assert.equal(row.originalKey, row.storageKey.replace(/\.jpg$/, ".png"));
    assert.ok(filesIn(t.config.uploadsDir).includes(row.storageKey));
    assert.ok(filesIn(t.config.originalsDir).includes(row.originalKey));
  });

  test("un cartel o una imagen conservan la familia del original: PNG, WebP y AVIF, con su extensión y su tipo", async () => {
    const cases = [
      ["cartel", await translucentPng(80, 60), "image/png", "png"],
      ["imagen", await solidImage(80, 60, "webp"), "image/webp", "webp"],
      ["cartel", await solidImage(80, 60, "avif"), "image/avif", "avif"],
    ] as const;
    for (const [kind, input, mime, ext] of cases) {
      const response = await uploadImage(t, editor, input, { kind });
      assert.equal(response.statusCode, 201, response.body);
      const { media } = response.json<UploadedBody>();
      assert.equal(media.mime, mime);
      assert.match(media.storageKey, new RegExp(`^${kind === "cartel" ? "carteles" : "imagenes"}/2027/03/[0-9a-f]{32}\\.${ext}$`));
      assert.equal(media.hasWatermark, false);
    }
  });

  test("criterio 12: dos subidas del mismo fichero crean dos imágenes distintas, y la segunda avisa de la primera en duplicates", async () => {
    const input = await solidImage(150, 100, "jpeg", { r: 10, g: 120, b: 200 });
    const first = await uploadImage(t, editor, input, { kind: "foto" });
    const second = await uploadImage(t, editor, input, { kind: "foto" });
    assert.equal(first.statusCode, 201, first.body);
    assert.equal(second.statusCode, 201, second.body);
    const a = first.json<UploadedBody>();
    const b = second.json<UploadedBody>();
    assert.deepEqual(a.duplicates, []);
    assert.deepEqual(b.duplicates, [a.media.id]);
    assert.notEqual(a.media.id, b.media.id);
    assert.notEqual(a.media.storageKey, b.media.storageKey);
    assert.equal(a.media.sha256, b.media.sha256);
    assert.equal(await t.db.media.count({ where: { sha256: sha256(input) } }), 2);
  });

  test("el texto alternativo se guarda normalizado; vacío, sin texto; y un eventId vacío es como si no llegara", async () => {
    const withAlt = await uploadImage(t, editor, await solidImage(160, 120, "jpeg"), { kind: "foto", alt: "  Cabina  " });
    assert.equal(withAlt.json<UploadedBody>().media.alt, "Cabina");
    const blank = await uploadImage(t, editor, await solidImage(160, 120, "jpeg"), { kind: "foto", alt: "   ", eventId: "" });
    assert.equal(blank.statusCode, 201, blank.body);
    const row = await t.db.media.findUniqueOrThrow({ where: { id: blank.json<UploadedBody>().media.id } });
    assert.equal(row.alt, null);
    assert.equal(await t.db.photo.count({ where: { mediaId: row.id } }), 0);
  });

  test("una subida sin álbum no avisa a la web: ninguna página muestra todavía la imagen", async () => {
    const before = fetch.mock.callCount();
    const response = await uploadImage(t, editor, await solidImage(40, 30, "jpeg"), { kind: "imagen" });
    assert.equal(response.statusCode, 201, response.body);
    assert.equal(fetch.mock.callCount(), before);
    assert.deepEqual(notifiedTags(fetch).slice(before), []);
  });
});

describe("subida: errores del formulario (nunca un 500)", () => {
  let t: TestApp;
  let editor: { authorization: string };
  let jpeg: Buffer;

  before(async () => {
    t = await createTestApp({ now: NOW });
    editor = await authHeader(t, "editor");
    jpeg = await solidImage(40, 30, "jpeg");
  });
  after(async () => {
    await t.close();
  });

  test("un cuerpo que no es multipart da 415: JSON, texto, sin cuerpo o la imagen a pelo", async () => {
    const json = await t.app.inject({ method: "POST", url: UPLOAD_URL, headers: editor, payload: { kind: "foto" } });
    assertError(json, 415, "unsupported_media_type", "Tipo de fichero no admitido.");
    const text = await t.app.inject({
      method: "POST",
      url: UPLOAD_URL,
      headers: { ...editor, "content-type": "text/plain" },
      payload: "kind=foto",
    });
    assertError(text, 415, "unsupported_media_type");
    const empty = await t.app.inject({ method: "POST", url: UPLOAD_URL, headers: editor });
    assertError(empty, 415, "unsupported_media_type");
    const raw = await t.app.inject({
      method: "POST",
      url: UPLOAD_URL,
      headers: { ...editor, "content-type": "image/jpeg" },
      payload: jpeg,
    });
    assertError(raw, 415, "unsupported_media_type");
  });

  test("sin fichero, 400 en file; con el campo file como texto, también", async () => {
    assertFieldError(await postUpload(t, [{ name: "kind", value: "foto" }], editor), "file", "Falta el fichero de la imagen.");
    const asText = await postUpload(t, [{ name: "kind", value: "foto" }, { name: "file", value: "hola" }], editor);
    assertFieldError(asText, "file", "Tiene que ser un fichero.");
  });

  test("con más de un fichero, 400 en file", async () => {
    const response = await postUpload(
      t,
      [
        { name: "kind", value: "foto" },
        { name: "file", data: jpeg },
        { name: "file", data: jpeg },
      ],
      editor,
    );
    assertFieldError(response, "file", "Solo se puede subir un fichero por petición.");
  });

  test("sin kind o con un kind que no existe, 400 en kind", async () => {
    const message = "Tiene que ser uno de estos valores: foto, cartel, imagen.";
    assertFieldError(await postUpload(t, [{ name: "file", data: jpeg }], editor), "kind", message);
    assertFieldError(await postUpload(t, [{ name: "kind", value: "video" }, { name: "file", data: jpeg }], editor), "kind", message);
  });

  test("alt de más de 191 caracteres o de varias líneas, 400 en alt", async () => {
    const long = await postUpload(t, [{ name: "kind", value: "foto" }, { name: "alt", value: "a".repeat(192) }, { name: "file", data: jpeg }], editor);
    assertFieldError(long, "alt", "Como mucho 191 caracteres.");
    const lines = await postUpload(t, [{ name: "kind", value: "foto" }, { name: "alt", value: "uno\ndos" }, { name: "file", data: jpeg }], editor);
    assertFieldError(lines, "alt", "Tiene que ser una sola línea.");
  });

  test("un eventId que no es un identificador, 400 en eventId", async () => {
    const response = await postUpload(t, [{ name: "kind", value: "foto" }, { name: "eventId", value: "doce" }, { name: "file", data: jpeg }], editor);
    assertFieldError(response, "eventId", "Tiene que ser un identificador: un número entero positivo.");
  });

  test("un campo desconocido, 400; un campo repetido, 400 en ese campo; uno larguísimo, 400 en ese campo", async () => {
    const unknown = await postUpload(t, [{ name: "kind", value: "foto" }, { name: "extra", value: "x" }, { name: "file", data: jpeg }], editor);
    assertFieldError(unknown, "_", 'Llave desconocida: "extra"');
    const repeated = await postUpload(t, [{ name: "kind", value: "foto" }, { name: "kind", value: "cartel" }, { name: "file", data: jpeg }], editor);
    assertFieldError(repeated, "kind", "Este campo viene repetido.");
    const huge = await postUpload(t, [{ name: "kind", value: "foto" }, { name: "alt", value: "a".repeat(5000) }, { name: "file", data: jpeg }], editor);
    assertFieldError(huge, "alt", "Es demasiado largo.");
  });

  test("demasiados campos, 400 con un mensaje general", async () => {
    const parts = [
      { name: "kind", value: "foto" },
      ...Array.from({ length: 10 }, (_, i) => ({ name: `campo${i}`, value: "x" })),
      { name: "file", data: jpeg },
    ];
    assertError(await postUpload(t, parts, editor), 400, "validation_error", "Sobran campos: solo se admiten file, kind, alt y eventId.");
  });

  test("un formulario multipart mal formado, sin boundary, con un campo JSON roto o con un nombre prohibido da 400", async () => {
    const malformed = "La petición no se entiende: el formulario multipart está mal formado.";
    const garbage = await t.app.inject({
      method: "POST",
      url: UPLOAD_URL,
      headers: { ...editor, "content-type": "multipart/form-data; boundary=----frontera" },
      payload: "esto no es un formulario multipart",
    });
    assertError(garbage, 400, "validation_error", malformed);
    const noBoundary = await t.app.inject({
      method: "POST",
      url: UPLOAD_URL,
      headers: { ...editor, "content-type": "multipart/form-data" },
      payload: "--x\r\nContent-Disposition: form-data; name=\"kind\"\r\n\r\nfoto\r\n--x--\r\n",
    });
    assertError(noBoundary, 400, "validation_error", malformed);
    const brokenJson = await postUpload(t, [{ name: "kind", value: "{roto", contentType: "application/json" }, { name: "file", data: jpeg }], editor);
    assertError(brokenJson, 400, "validation_error", malformed);
    const proto = await postUpload(t, [{ name: "__proto__", value: "x" }, { name: "kind", value: "foto" }, { name: "file", data: jpeg }], editor);
    assertError(proto, 400, "validation_error", malformed);
  });

  test("con eventId, un cartel da 400 en eventId y una noche que no existe también, sin tratar ni guardar nada", async () => {
    const event = await makeEvent(t.db, { startsAt: "2027-02-05T23:00", endsAt: "2027-02-06T06:00" });
    const cartel = await postUpload(t, [{ name: "kind", value: "cartel" }, { name: "eventId", value: String(event.id) }, { name: "file", data: jpeg }], editor);
    assertFieldError(cartel, "eventId", "Solo las fotos van a un álbum.");
    const missing = await postUpload(t, [{ name: "kind", value: "foto" }, { name: "eventId", value: "999999" }, { name: "file", data: jpeg }], editor);
    assertFieldError(missing, "eventId", "Esa noche no existe.");
    // Se comprueba antes de tratar la imagen: ni siquiera una que no se puede leer llega a dar 415.
    const unreadable = await postUpload(t, [{ name: "kind", value: "foto" }, { name: "eventId", value: "999999" }, { name: "file", data: TEXT_FILE }], editor);
    assertFieldError(unreadable, "eventId", "Esa noche no existe.");
    assert.deepEqual(dataFiles(t), { uploads: [], originals: [], tmp: [] });
    assert.equal(await t.db.media.count(), 0);
  });
});

describe("subida: rechazos sin restos (UPLOAD_MAX_MB=0.05)", () => {
  let t: TestApp;
  let editor: { authorization: string };

  before(async () => {
    t = await createTestApp({ now: NOW, env: { UPLOAD_MAX_MB: "0.05" } });
    editor = await authHeader(t, "editor");
  });
  after(async () => {
    await t.close();
  });

  /** Tras un rechazo, uploads/, originals/ y tmp/ están vacías y no hay ninguna fila. */
  async function assertNothingLeft(label: string): Promise<void> {
    assert.deepEqual(
      { uploads: entriesIn(t.config.uploadsDir), originals: entriesIn(t.config.originalsDir), tmp: entriesIn(t.config.tmpDir) },
      { uploads: [], originals: [], tmp: [] },
      label,
    );
    assert.equal(await t.db.media.count(), 0, label);
  }

  test("criterio 5: un fichero que no es imagen (texto con extensión .jpg y Content-Type image/jpeg) da 415 sin dejar restos", async () => {
    const response = await postUpload(t, [{ name: "kind", value: "foto" }, { name: "file", data: TEXT_FILE, filename: "foto.jpg", contentType: "image/jpeg" }], editor);
    assertError(response, 415, "unsupported_media_type", "Tipo de fichero no admitido.");
    await assertNothingLeft("texto");
  });

  test("criterio 5: un SVG da 415 sin dejar restos", async () => {
    const response = await postUpload(t, [{ name: "kind", value: "imagen" }, { name: "file", data: SVG_IMAGE, filename: "logo.svg", contentType: "image/svg+xml" }], editor);
    assertError(response, 415, "unsupported_media_type");
    await assertNothingLeft("svg");
  });

  test("criterio 5: un GIF da 415 sin dejar restos", async () => {
    const response = await postUpload(t, [{ name: "kind", value: "imagen" }, { name: "file", data: await solidImage(20, 20, "gif"), filename: "a.gif", contentType: "image/gif" }], editor);
    assertError(response, 415, "unsupported_media_type");
    await assertNothingLeft("gif");
  });

  test("criterio 5: una imagen corrupta (firma válida y resto truncado) da 415 sin dejar restos", async () => {
    const response = await postUpload(t, [{ name: "kind", value: "foto" }, { name: "file", data: await truncatedJpeg() }], editor);
    assertError(response, 415, "unsupported_media_type", UNREADABLE);
    await assertNothingLeft("corrupta");
  });

  test("criterio 5: un fichero demasiado grande da 413 sin dejar restos", async () => {
    const big = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), crypto.randomBytes(60_000)]);
    const response = await postUpload(t, [{ name: "kind", value: "foto" }, { name: "file", data: big }], editor);
    assertError(response, 413, "payload_too_large", "El fichero es demasiado grande: como mucho 0,05 MB.");
    await assertNothingLeft("demasiado grande");
  });

  test("criterio 5: una imagen de más de 50 megapíxeles da 413 sin dejar restos", async () => {
    const response = await postUpload(t, [{ name: "kind", value: "foto" }, { name: "file", data: await pngClaiming(8_000, 7_000) }], editor);
    assertError(response, 413, "payload_too_large", "La imagen tiene demasiados píxeles.");
    await assertNothingLeft("demasiados píxeles");
  });

  test("criterio 13: sin sesión, la subida da 401 antes de leer el cuerpo (ni un fichero enorme, ni uno mal formado, ni uno que no es multipart llegan a leerse)", async () => {
    const valid = await postUpload(t, [{ name: "kind", value: "foto" }, { name: "file", data: await solidImage(20, 20, "jpeg") }]);
    const oversized = await postUpload(t, [{ name: "kind", value: "foto" }, { name: "file", data: crypto.randomBytes(80_000) }]);
    const malformed = await t.app.inject({
      method: "POST",
      url: UPLOAD_URL,
      headers: { "content-type": "multipart/form-data; boundary=x" },
      payload: "basura",
    });
    const json = await t.app.inject({ method: "POST", url: UPLOAD_URL, payload: { kind: "foto" } });
    for (const response of [valid, oversized, malformed, json]) {
      assertError(response, 401, "unauthorized", "Hace falta iniciar sesión.");
    }
    await assertNothingLeft("sin sesión");
  });
});

/**
 * Hace `action` con `hook` puesto justo antes de cada `$transaction` de la base de la aplicación, y lo quita después.
 * En una subida, la única transacción es la que escribe en la base, cuando los ficheros ya están en disco.
 */
async function withHookBeforeTransaction<T>(
  t: TestApp,
  hook: () => Promise<void>,
  action: () => Promise<T>,
): Promise<{ result: T; transactions: number }> {
  const original = t.db.$transaction;
  let transactions = 0;
  const intercepted = (async (...args: unknown[]) => {
    transactions += 1;
    await hook();
    return (original as (...a: unknown[]) => Promise<unknown>).apply(t.db, args);
  }) as typeof original;
  // El cliente de Prisma sirve $transaction a través de un proxy que mock.method no reconoce como método: se
  // sustituye a mano en el mismo objeto que usa la aplicación (app.db) y se devuelve el original al terminar.
  t.db.$transaction = intercepted;
  try {
    return { result: await action(), transactions };
  } finally {
    t.db.$transaction = original;
  }
}

describe("criterio 14: si la escritura en la base falla después de escribir los ficheros, no queda ningún fichero", () => {
  test("criterio 14: con un eventId que deja de existir justo antes de la escritura en la base, 400 en eventId, sin ficheros y sin fila", async () => {
    const t = await createTestApp({ now: NOW });
    try {
      const editor = await authHeader(t, "editor");
      const event = await makeEvent(t.db, { startsAt: "2027-02-05T23:00", endsAt: "2027-02-06T06:00" });
      const image = await solidImage(160, 120, "jpeg");
      let filesWhenWriting: string[] = [];
      const { result: response, transactions } = await withHookBeforeTransaction(
        t,
        async () => {
          filesWhenWriting = [...filesIn(t.config.uploadsDir), ...filesIn(t.config.originalsDir)];
          await t.db.event.delete({ where: { id: event.id } });
        },
        () => postUpload(t, [{ name: "kind", value: "foto" }, { name: "eventId", value: String(event.id) }, { name: "file", data: image }], editor),
      );
      assertFieldError(response, "eventId", "Esa noche no existe.");
      assert.equal(transactions, 1);
      assert.equal(filesWhenWriting.length, 2, "la copia pública y el original estaban escritos cuando falló la base");
      assert.deepEqual(dataFiles(t), { uploads: [], originals: [], tmp: [] });
      assert.equal(await t.db.media.count(), 0);
      assert.equal(await t.db.photo.count(), 0);
    } finally {
      await t.close();
    }
  });

  test("criterio 14: cerrando la base justo antes de la escritura, 500 sin detalles, sin ficheros y sin fila", async () => {
    const t = await createTestApp({ now: NOW });
    try {
      const editor = await authHeader(t, "editor");
      const image = await solidImage(160, 120, "jpeg");
      let filesWhenWriting: string[] = [];
      const { result: response } = await withHookBeforeTransaction(
        t,
        async () => {
          filesWhenWriting = [...filesIn(t.config.uploadsDir), ...filesIn(t.config.originalsDir)];
          await closeDatabase(t.db);
        },
        () => postUpload(t, [{ name: "kind", value: "foto" }, { name: "file", data: image }], editor),
      );
      assertError(response, 500, "internal_error", "Algo ha fallado. Inténtalo de nuevo.");
      assert.equal(filesWhenWriting.length, 2, "la copia pública y el original estaban escritos cuando falló la base");
      assert.deepEqual(dataFiles(t), { uploads: [], originals: [], tmp: [] });
      // La base de la aplicación está cerrada: la fila se busca con otra conexión al mismo fichero.
      const check = await openDatabase(t.config.databaseUrl);
      try {
        assert.equal(await check.media.count(), 0);
      } finally {
        await closeDatabase(check);
      }
    } finally {
      await t.close();
    }
  });
});

describe("correcciones de la revisión: tope del álbum, foto diminuta, texto que no es UTF-8, documentación", () => {
  let t: TestApp;
  let editor: { authorization: string };

  before(async () => {
    t = await createTestApp({ now: NOW });
    editor = await authHeader(t, "editor");
  });
  after(async () => {
    await t.close();
  });

  test("con el álbum en 500 fotos, subir con eventId da 400 en eventId, sin ficheros ni fila nueva", async () => {
    const event = await makeEvent(t.db, { startsAt: "2027-02-05T23:00", endsAt: "2027-02-06T06:00" });
    await t.db.media.createMany({
      data: Array.from({ length: 500 }, (_, i) => ({
        kind: "foto",
        storageKey: `tope/${i}.jpg`,
        mime: "image/jpeg",
        width: 100,
        height: 100,
        bytes: 1,
        sha256: `tope-${i}`,
      })),
    });
    const ids = await t.db.media.findMany({ where: { storageKey: { startsWith: "tope/" } }, select: { id: true }, orderBy: { id: "asc" } });
    await t.db.photo.createMany({ data: ids.map((media, position) => ({ eventId: event.id, mediaId: media.id, position })) });
    const response = await postUpload(t, [{ name: "kind", value: "foto" }, { name: "eventId", value: String(event.id) }, { name: "file", data: await solidImage(160, 120, "jpeg") }], editor);
    assertFieldError(response, "eventId", "El álbum ya tiene 500 fotos: no caben más.");
    assert.equal(await t.db.photo.count({ where: { eventId: event.id } }), 500);
    assert.equal(await t.db.media.count(), 500);
    assert.deepEqual(dataFiles(t), { uploads: [], originals: [], tmp: [] });
  });

  test("una foto de menos de 100 px de lado corto da 400 en file sin restos; un cartel igual de pequeño se admite", async () => {
    for (const [width, height] of [[2, 2], [99, 300]] as const) {
      const response = await postUpload(t, [{ name: "kind", value: "foto" }, { name: "file", data: await solidImage(width, height, "jpeg") }], editor);
      assertFieldError(response, "file", "La foto es demasiado pequeña: su lado corto tiene que medir al menos 100 px.");
    }
    assert.deepEqual(dataFiles(t), { uploads: [], originals: [], tmp: [] });
    const cartel = await postUpload(t, [{ name: "kind", value: "cartel" }, { name: "file", data: await solidImage(2, 2, "png") }], editor);
    assert.equal(cartel.statusCode, 201, cartel.body);
  });

  test("un campo de texto con el carácter de sustitución (texto que no era UTF-8) da 400 en ese campo, sin restos", async () => {
    const message = "El texto no está en UTF-8. Si lo escribes en la consola de Windows, mándalo desde un fichero guardado en UTF-8.";
    const before = await t.db.media.count();
    const body = multipartBody([{ name: "kind", value: "foto" }, { name: "alt", value: "27·11" }, { name: "file", data: await solidImage(160, 120, "jpeg") }]);
    // Como lo manda el curl de Git Bash: «·» como el byte B7, que no es UTF-8.
    const latin1 = Buffer.from(body.payload.toString("utf8").replace("27·11", "27@@11"), "utf8");
    const at = latin1.indexOf("27@@11");
    const payload = Buffer.concat([latin1.subarray(0, at + 2), Buffer.from([0xb7]), latin1.subarray(at + 4)]);
    const response = await t.app.inject({ method: "POST", url: UPLOAD_URL, headers: { ...editor, "content-type": body.contentType }, payload });
    assertFieldError(response, "alt", message);
    const kind = await postUpload(t, [{ name: "kind", value: "fo�to" }, { name: "file", data: await solidImage(160, 120, "jpeg") }], editor);
    assertFieldError(kind, "kind", message);
    assert.equal(await t.db.media.count(), before);
  });

  test("la descripción de la subida lleva los valores de la configuración en marcha", async () => {
    const response = await t.app.inject({ method: "GET", url: "/docs/json" });
    const description = response.json<{ paths: Record<string, Record<string, { description?: string }>> }>().paths[UPLOAD_URL]?.["post"]?.description ?? "";
    assert.equal(description, uploadDescription(t.config));
    for (const text of ["25 MB", "50 megapíxeles", "1600 px", "100 px", "HEIC", "flyerId", "coverId", "duplicates", "kind=foto"]) {
      assert.ok(description.includes(text), text);
    }
    assert.ok(!description.includes("UPLOAD_MAX_MB") && !description.includes("MEDIA_MAX_EDGE"));
    const other = uploadDescription({ uploadMaxBytes: 0.5 * 1024 * 1024, mediaMaxEdge: 800 });
    assert.ok(other.includes("0,5 MB") && other.includes("800 px"));
  });
});
