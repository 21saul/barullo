import assert from "node:assert/strict";
import { describe, test } from "node:test";
import sharp from "sharp";
import { AppError } from "../../src/lib/errors.ts";
import { MAX_INPUT_PIXELS, processImage } from "../../src/modules/media/processing.ts";
import {
  animatedPng,
  animatedWebp,
  BLUE,
  exifHasGps,
  meanColor,
  pngClaiming,
  RED,
  rgbPixels,
  rotatedPhotoWithGps,
  solidImage,
  SVG_IMAGE,
  TEXT_FILE,
  translucentPng,
  truncatedJpeg,
  WORDMARK_SVG,
} from "./helpers.ts";

const UNREADABLE = "No se puede leer la imagen.";

function asFoto(maxEdge = 1600) {
  return { kind: "foto" as const, maxEdge, wordmarkSvg: WORDMARK_SVG };
}

/** Rechaza con ese error de la API (estado, código y, si se da, mensaje). */
async function assertRejectsWith(promise: Promise<unknown>, status: number, code: string, message?: string): Promise<void> {
  await assert.rejects(promise, (error: unknown) => {
    assert.ok(error instanceof AppError, String(error));
    assert.equal(error.status, status);
    assert.equal(error.code, code);
    if (message !== undefined) assert.equal(error.message, message);
    return true;
  });
}

/** Lo bastante cerca de un color, tras la compresión JPEG. */
function assertColorNear(actual: { r: number; g: number; b: number }, expected: { r: number; g: number; b: number }) {
  for (const channel of ["r", "g", "b"] as const) {
    assert.ok(Math.abs(actual[channel] - expected[channel]) <= 6, `${channel}: ${actual[channel]} frente a ${expected[channel]}`);
  }
}

describe("tratamiento: de original a copia pública", () => {
  test("criterio 1: una foto con orientación EXIF girada, GPS y XMP sale derecha, reducida a maxEdge, en JPEG y sin ningún metadato", async () => {
    const input = await rotatedPhotoWithGps(600, 400);
    const before = await sharp(input).metadata();
    assert.equal(before.orientation, 6, "la foto de partida lleva orientación EXIF 6");
    assert.ok(before.exif && exifHasGps(before.exif), "la foto de partida lleva posición GPS");
    assert.ok(before.xmp, "la foto de partida lleva XMP");

    const result = await processImage(input, asFoto(300));

    // Guardada 600×400 y girada 90°: se ve 400×600; reducida a 300 de lado largo, 200×300.
    assert.deepEqual([result.width, result.height], [200, 300]);
    assert.equal(result.mime, "image/jpeg");
    assert.equal(result.ext, "jpg");
    assert.equal(result.hasWatermark, true);
    const after = await sharp(result.data).metadata();
    assert.equal(after.format, "jpeg");
    assert.deepEqual([after.width, after.height], [200, 300]);
    assert.equal(after.orientation, undefined, "sin orientación EXIF");
    assert.equal(after.exif, undefined, "sin EXIF (ni GPS)");
    assert.equal(after.xmp, undefined, "sin XMP");
    assert.equal(after.icc, undefined, "sin perfil de color");

    // Derecha: el rojo, que en el fichero estaba a la izquierda, queda arriba.
    const pixels = await rgbPixels(result.data);
    assertColorNear(meanColor(pixels, { x0: 20, y0: 20, x1: 180, y1: 120 }), RED);
    assertColorNear(meanColor(pixels, { x0: 20, y0: 160, x1: 180, y1: 220 }), BLUE);
  });

  test("criterio 6: la anchura y la altura son las del resultado, medidas sobre la copia pública", async () => {
    const input = await solidImage(500, 320, "png");
    const result = await processImage(input, { kind: "imagen", maxEdge: 200, wordmarkSvg: WORDMARK_SVG });
    const measured = await sharp(result.data).metadata();
    assert.deepEqual([result.width, result.height], [measured.width, measured.height]);
    assert.deepEqual([result.width, result.height], [200, 128]);
  });

  test("reduce sin ampliar: una imagen más pequeña que maxEdge se queda con su tamaño", async () => {
    const result = await processImage(await solidImage(150, 120, "jpeg"), asFoto(1600));
    assert.deepEqual([result.width, result.height], [150, 120]);
  });

  test("una foto sale siempre en JPEG, con marca, aunque llegue en PNG con transparencia, WebP o AVIF", async () => {
    for (const input of [await translucentPng(160, 120), await solidImage(160, 120, "webp"), await solidImage(160, 120, "avif")]) {
      const result = await processImage(input, asFoto());
      assert.equal(result.mime, "image/jpeg");
      assert.equal(result.hasWatermark, true);
      assert.equal((await sharp(result.data).metadata()).format, "jpeg");
    }
  });

  test("criterio 4: un cartel y una imagen no llevan marca y conservan la familia del original (JPEG, PNG con su transparencia, WebP, AVIF)", async () => {
    const inputs = [
      ["jpeg", "image/jpeg", "jpg", await solidImage(160, 120, "jpeg")],
      ["png", "image/png", "png", await translucentPng(160, 120)],
      ["webp", "image/webp", "webp", await solidImage(160, 120, "webp")],
      ["avif", "image/avif", "avif", await solidImage(160, 120, "avif")],
    ] as const;
    for (const kind of ["cartel", "imagen"] as const) {
      for (const [format, mime, ext, input] of inputs) {
        const result = await processImage(input, { kind, maxEdge: 1600, wordmarkSvg: WORDMARK_SVG });
        assert.equal(result.hasWatermark, false, `${kind} ${format}`);
        assert.equal(result.mime, mime, `${kind} ${format}`);
        assert.equal(result.ext, ext, `${kind} ${format}`);
        const metadata = await sharp(result.data).metadata();
        assert.equal(metadata.format, format === "avif" ? "heif" : format, `${kind} ${format}`);
        if (format === "png") assert.equal(metadata.hasAlpha, true, "la PNG conserva su transparencia");
      }
    }
  });

  test("siempre se recodifica: la copia de un cartel JPEG no es el mismo fichero que el original", async () => {
    const input = await solidImage(160, 120, "jpeg");
    const result = await processImage(input, { kind: "cartel", maxEdge: 1600, wordmarkSvg: WORDMARK_SVG });
    assert.notDeepEqual(result.data, input);
  });
});

describe("tratamiento: lo que no se admite", () => {
  test("lo que no es JPEG, PNG, WebP ni AVIF por su contenido da 415 (texto, SVG, GIF)", async () => {
    await assertRejectsWith(processImage(TEXT_FILE, asFoto()), 415, "unsupported_media_type", "Tipo de fichero no admitido.");
    await assertRejectsWith(processImage(SVG_IMAGE, asFoto()), 415, "unsupported_media_type");
    await assertRejectsWith(processImage(await solidImage(16, 16, "gif"), asFoto()), 415, "unsupported_media_type");
  });

  test("una imagen corrupta (firma buena y el resto truncado) da 415: no se puede leer", async () => {
    await assertRejectsWith(processImage(await truncatedJpeg(), asFoto()), 415, "unsupported_media_type", UNREADABLE);
  });

  test("una firma buena con un contenido de otro formato o basura da 415", async () => {
    const fakeJpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), await solidImage(16, 16, "png")]);
    await assertRejectsWith(processImage(fakeJpeg, asFoto()), 415, "unsupported_media_type", UNREADABLE);
    const fakeWebp = Buffer.concat([Buffer.from("RIFF\0\0\0\0WEBPVP8 ", "latin1"), Buffer.alloc(64, 7)]);
    await assertRejectsWith(processImage(fakeWebp, asFoto()), 415, "unsupported_media_type", UNREADABLE);
  });

  test("una animación da 415: WebP de varios fotogramas y PNG animada (APNG)", async () => {
    await assertRejectsWith(processImage(await animatedWebp(), asFoto()), 415, "unsupported_media_type", UNREADABLE);
    await assertRejectsWith(processImage(await animatedPng(), asFoto()), 415, "unsupported_media_type", UNREADABLE);
  });

  test("más de 50 megapíxeles da 413; justo 50 no se rechaza por tamaño", async () => {
    assert.equal(MAX_INPUT_PIXELS, 50_000_000);
    await assertRejectsWith(
      processImage(await pngClaiming(10_000, 5_001), asFoto()),
      413,
      "payload_too_large",
      "La imagen tiene demasiados píxeles.",
    );
    await assertRejectsWith(
      processImage(await pngClaiming(8_000, 7_000), asFoto()),
      413,
      "payload_too_large",
      "La imagen tiene demasiados píxeles.",
    );
    // 10 000 × 5 000 son 50 megapíxeles justos: pasa el límite y falla después porque sus datos no son de ese tamaño.
    await assertRejectsWith(processImage(await pngClaiming(10_000, 5_000), asFoto()), 415, "unsupported_media_type", UNREADABLE);
  });
});
