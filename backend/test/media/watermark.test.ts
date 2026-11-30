import assert from "node:assert/strict";
import { describe, test } from "node:test";
import sharp from "sharp";
import { processImage } from "../../src/modules/media/processing.ts";
import { applyWatermark, assertWordmark } from "../../src/modules/media/watermark.ts";
import {
  BLUE,
  difference,
  inkBox,
  mirroredAtTop,
  rgbPixels,
  rotatedPhotoWithGps,
  watermarkZone,
  WORDMARK_SVG,
  type Box,
} from "./helpers.ts";

/** Marca un lienzo azul de esas medidas y devuelve la caja de la tinta del logo. */
async function inkOnBlueCanvas(width: number, height: number): Promise<Box> {
  const canvas = sharp({ create: { width, height, channels: 3, background: BLUE } });
  const marked = await (await applyWatermark(canvas, { width, height }, WORDMARK_SVG)).png().toBuffer();
  const ink = inkBox(await rgbPixels(marked));
  assert.ok(ink, "hay tinta del logo");
  return ink;
}

describe("marca de agua: posición y tamaño", () => {
  const shapes = [
    ["vertical (ancho/alto ≤ 0,7): margen del 3 %", 400, 600, 0.03],
    ["vertical casi 4:5 (ancho/alto > 0,7): margen del 6,5 %", 480, 600, 0.065],
    ["apaisada: margen del 7,5 %", 600, 400, 0.075],
    ["cuadrada: margen del 7,5 % (como en el script, vertical es alto > ancho)", 500, 500, 0.075],
  ] as const;

  for (const [label, width, height, marginShare] of shapes) {
    test(`${label}: el logo mide el 20 % del lado corto, va centrado y abajo con su margen`, async () => {
      const ink = await inkOnBlueCanvas(width, height);
      const shortSide = Math.min(width, height);
      const logoWidth = Math.round(shortSide * 0.2);
      const margin = Math.round(shortSide * marginShare);
      // El dibujo del wordmark ocupa casi todo su ancho (de 15,5 a 2886,5 sobre 2906) y llega al 98 % de su alto.
      assert.ok(Math.abs(ink.x1 - ink.x0 - logoWidth) <= 2, `ancho ${ink.x1 - ink.x0}, esperado ${logoWidth}`);
      assert.ok(Math.abs((ink.x0 + ink.x1) / 2 - width / 2) <= 1.5, `centro ${(ink.x0 + ink.x1) / 2} de ${width}`);
      assert.ok(Math.abs(height - margin - ink.y1) <= 2, `fondo de la tinta ${ink.y1}, esperado ${height - margin}`);
      assert.ok(ink.y0 > height / 2, "toda la tinta está en la mitad de abajo");
    });
  }

  test("con una imagen diminuta, el logo nunca se calcula con 0 de ancho (el fallo que daba el 500)", async () => {
    const canvas = sharp({ create: { width: 2, height: 2, channels: 3, background: BLUE } });
    try {
      await (await applyWatermark(canvas, { width: 2, height: 2 }, WORDMARK_SVG)).png().toBuffer();
    } catch (error) {
      // En 2 px no cabe la sombra; lo que no puede pasar es pedir a sharp un logo de 0 de ancho.
      assert.doesNotMatch(String(error), /positive integer for width|width.*0/i);
    }
  });

  test("el SVG del wordmark tiene que traer el relleno que se tiñe", () => {
    assert.doesNotThrow(() => assertWordmark(WORDMARK_SVG));
    assert.throws(() => assertWordmark(WORDMARK_SVG.replaceAll('fill="#000"', 'fill="#111"')));
  });
});

describe("marca de agua sobre una foto con orientación EXIF", () => {
  test("criterio 3: una foto con orientación EXIF girada sale derecha y con la marca abajo y centrada (cambia la zona de la marca y no la de arriba)", async () => {
    // Guardada 600×400 con orientación 6: se ve 400×600, rojo arriba y azul abajo.
    const input = await rotatedPhotoWithGps(600, 400);
    const marked = await processImage(input, { kind: "foto", maxEdge: 1600, wordmarkSvg: WORDMARK_SVG });
    const plain = await processImage(input, { kind: "cartel", maxEdge: 1600, wordmarkSvg: WORDMARK_SVG });
    assert.deepEqual([marked.width, marked.height], [400, 600], "sus medidas son las de la imagen ya girada");
    assert.equal(plain.mime, "image/jpeg", "la misma imagen sin marca, en el mismo formato");

    const withMark = await rgbPixels(marked.data);
    const withoutMark = await rgbPixels(plain.data);
    const zone = watermarkZone(400, 600);
    const top = mirroredAtTop(zone, 600);
    const atMark = difference(withMark, withoutMark, zone);
    const atTop = difference(withMark, withoutMark, top);
    assert.ok(atMark.mean > 15, `la zona de la marca cambia (diferencia media ${atMark.mean.toFixed(2)})`);
    assert.ok(atTop.mean < 1, `la zona de arriba no cambia (diferencia media ${atTop.mean.toFixed(2)})`);

    // La marca está centrada en la foto ya girada, no donde la pondría el script (que medía 600×400 antes de girar).
    // Se busca en la mitad azul, lejos de la frontera con el rojo (la compresión JPEG mezcla el color de unas filas).
    const ink = inkBox(withMark, { x0: 0, y0: 360, x1: 400, y1: 600 });
    assert.ok(ink, "hay tinta del logo sobre el azul");
    assert.ok(Math.abs((ink.x0 + ink.x1) / 2 - 200) <= 1.5, `centro ${(ink.x0 + ink.x1) / 2} de 400`);
    assert.ok(Math.abs(600 - Math.round(400 * 0.03) - ink.y1) <= 2, `fondo ${ink.y1}: margen de vertical (3 %)`);
  });
});
