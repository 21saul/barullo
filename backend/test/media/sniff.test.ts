import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { isAnimatedPng, sniffImage } from "../../src/modules/media/sniff.ts";
import { animatedPng, SVG_IMAGE, solidImage, TEXT_FILE, truncatedJpeg } from "./helpers.ts";

describe("tipo de imagen por el contenido (sniffImage)", () => {
  test("reconoce JPEG, PNG, WebP y AVIF por sus primeros bytes, con su tipo MIME y su extensión", async () => {
    const cases = [
      ["jpeg", "image/jpeg", "jpg"],
      ["png", "image/png", "png"],
      ["webp", "image/webp", "webp"],
      ["avif", "image/avif", "avif"],
    ] as const;
    for (const [format, mime, ext] of cases) {
      const image = await solidImage(16, 12, format);
      assert.deepEqual(sniffImage(image), { format, mime, ext }, format);
    }
  });

  test("mira el contenido, no el nombre ni la cabecera: un texto que se llama .jpg no es una imagen", () => {
    assert.equal(sniffImage(TEXT_FILE), null);
  });

  test("SVG, GIF, PDF, HEIC y AVIF animado (marca avis) no entran", async () => {
    const gif = await solidImage(8, 8, "gif");
    const pdf = Buffer.from("%PDF-1.7\n%âãÏÓ\n1 0 obj\n<<>>\nendobj\n", "latin1");
    const heic = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypheic", "latin1"), Buffer.alloc(16)]);
    const avis = Buffer.concat([Buffer.from([0, 0, 0, 0x1c]), Buffer.from("ftypavis", "latin1"), Buffer.alloc(16)]);
    for (const [label, data] of [
      ["svg", SVG_IMAGE],
      ["gif", gif],
      ["pdf", pdf],
      ["heic", heic],
      ["avis", avis],
    ] as const) {
      assert.equal(sniffImage(data), null, label);
    }
  });

  test("con una marca avif en una posición que no es la principal, tampoco es AVIF", () => {
    // ftyp con marca principal mif1 y avif solo entre las compatibles.
    const data = Buffer.concat([Buffer.from([0, 0, 0, 0x1c]), Buffer.from("ftypmif1\0\0\0\0avifmiaf", "latin1")]);
    assert.equal(sniffImage(data), null);
  });

  test("RIFF que no es WebP (un WAV) y ficheros demasiado cortos no se reconocen", () => {
    const wav = Buffer.concat([Buffer.from("RIFF", "latin1"), Buffer.alloc(4), Buffer.from("WAVEfmt ", "latin1")]);
    assert.equal(sniffImage(wav), null);
    assert.equal(sniffImage(Buffer.alloc(0)), null);
    assert.equal(sniffImage(Buffer.from([0xff, 0xd8])), null, "dos bytes de la firma JPEG no bastan");
    assert.equal(sniffImage(Buffer.from([0x89, 0x50, 0x4e, 0x47])), null, "media firma PNG no basta");
  });

  test("una imagen corrupta con la firma buena se reconoce por la firma (se rechaza después, al leerla)", async () => {
    assert.equal(sniffImage(await truncatedJpeg())?.format, "jpeg");
  });
});

describe("PNG animada (isAnimatedPng)", () => {
  test("una PNG normal no es animada; con un fragmento acTL antes de los datos, sí", async () => {
    assert.equal(isAnimatedPng(await solidImage(16, 16, "png")), false);
    assert.equal(isAnimatedPng(await animatedPng()), true);
  });

  test("lo que no es PNG no es una PNG animada, y una PNG cortada no hace fallar el recorrido", async () => {
    assert.equal(isAnimatedPng(await solidImage(16, 16, "jpeg")), false);
    const png = await solidImage(16, 16, "png");
    assert.equal(isAnimatedPng(png.subarray(0, 20)), false);
  });
});
