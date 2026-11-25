// Paridad con lo publicado: tratar como `foto` un original de media-originales/fotos/ tiene que dar la misma imagen que
// la publicada en public/media/fotos/ (que hizo scripts/marca-agua.cjs), salvo diferencias de compresión. Se compara
// píxel a píxel, decodificando las dos, en la imagen entera y en la franja de la marca. Los ficheros se leen de la raíz
// del repo y no se modifican; si no están, la prueba se omite.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";
import sharp from "sharp";
import { processImage } from "../../src/modules/media/processing.ts";
import { REPO_ROOT } from "../../src/paths.ts";
import { difference, rgbPixels, watermarkZone, wholeImage, WORDMARK_SVG } from "./helpers.ts";

const ORIGINALS = path.join(REPO_ROOT, "media-originales", "fotos");
const PUBLISHED = path.join(REPO_ROOT, "public", "media", "fotos");

/**
 * La de la ficha y otras dos elegidas por sus medidas, para cubrir los tres márgenes de la marca:
 * 2025-11-07/01 (1067×1600, vertical: 3 %), 2025-07-18/16 (1164×1600, casi 4:5: 6,5 %) y 2025-07-25/01 (1600×1200,
 * apaisada: 7,5 %).
 */
const PHOTOS = [
  ["2025-11-07/01.jpg", 1067, 1600],
  ["2025-07-18/16.jpg", 1164, 1600],
  ["2025-07-25/01.jpg", 1600, 1200],
] as const;

/**
 * Umbrales de «la misma imagen salvo compresión», en niveles de 0 a 255 por canal. Medido el 2026-11-24 con sharp
 * 0.35.5: diferencia media 0 y máxima 0 en las tres (salen idénticas, byte a byte). Los umbrales dejan sitio a otra
 * versión del codificador. El control (la publicada frente al original sin marca) da en la franja una media de 17,7 a
 * 22,5 (y de 1,0 a 1,3 en la imagen entera): una marca ausente o en otro sitio no pasaría la franja.
 */
const MAX_MEAN_WHOLE = 1.5;
const MAX_MEAN_BAND = 3;
const MIN_CONTROL_BAND = 10;

const missing = [ORIGINALS, PUBLISHED].filter((dir) => !fs.existsSync(dir));
const skip = missing.length > 0 ? `No están las fotos reales del repo (${missing.join(", ")}): no se puede comparar` : false;

describe("paridad con las fotos publicadas", () => {
  for (const [photo, width, height] of PHOTOS) {
    test(`criterio 2: ${photo} tratada como foto da el mismo tamaño y la misma imagen que la publicada`, { skip }, async () => {
      const original = fs.readFileSync(path.join(ORIGINALS, ...photo.split("/")));
      const published = fs.readFileSync(path.join(PUBLISHED, ...photo.split("/")));
      const publishedMeta = await sharp(published).metadata();
      assert.deepEqual([publishedMeta.width, publishedMeta.height], [width, height], "la publicada mide lo esperado");

      const result = await processImage(original, { kind: "foto", maxEdge: 1600, wordmarkSvg: WORDMARK_SVG });
      assert.deepEqual([result.width, result.height], [width, height], "mismo tamaño que la publicada");

      const mine = await rgbPixels(result.data);
      const theirs = await rgbPixels(published);
      const band = watermarkZone(width, height);
      const whole = difference(mine, theirs, wholeImage(theirs));
      const atBand = difference(mine, theirs, band);
      assert.ok(whole.mean <= MAX_MEAN_WHOLE, `imagen entera: media ${whole.mean.toFixed(3)}, máxima ${whole.max}`);
      assert.ok(atBand.mean <= MAX_MEAN_BAND, `franja de la marca: media ${atBand.mean.toFixed(3)}, máxima ${atBand.max}`);

      // Control: la franja de la publicada sí se distingue del original sin marca.
      const control = difference(theirs, await rgbPixels(original), band);
      assert.ok(control.mean >= MIN_CONTROL_BAND, `control: media ${control.mean.toFixed(3)} en la franja`);
    });
  }
});
