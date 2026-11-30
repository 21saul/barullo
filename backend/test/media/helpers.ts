// Ayudantes de las pruebas de imágenes: imágenes generadas con sharp (ningún binario en el repo), el cuerpo
// multipart/form-data escrito a mano para app.inject(), comparación de píxeles, lo que hay en las carpetas de datos
// y un fetch falso para observar el aviso de cambios.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { mock } from "node:test";
import zlib from "node:zlib";
import type { LightMyRequestResponse } from "fastify";
import sharp, { type Sharp } from "sharp";
import { ADMIN_PREFIX } from "../../src/lib/http.ts";
import { BACKEND_ROOT } from "../../src/paths.ts";
import type { TestApp } from "../helpers/app.ts";

/** El «ahora» de las pruebas de imágenes: lejos del reloj real, para que un updatedAt puesto por el código se note. */
export const NOW = "2027-03-15T10:00:00.000Z";

/** Con esta variable, la aplicación de prueba avisa de los cambios por el fetch que se le pase. */
export const REVALIDATE_ENV = { REVALIDATE_URL: "https://web.example/api/revalidate" };

export const WORDMARK_SVG = fs.readFileSync(path.join(BACKEND_ROOT, "assets", "wordmark-kufi.svg"), "utf8");

export const UPLOAD_URL = `${ADMIN_PREFIX}/media`;

// ───────────────────────────────────────── Respuestas ─────────────────────────────────────

export type ErrorBody = { error: { code: string; message: string; fields?: Record<string, string[]> } };

/** Un error de la API entero: estado, código y, si se da, el mensaje general. */
export function assertError(response: LightMyRequestResponse, status: number, code: string, message?: string): void {
  assert.equal(response.statusCode, status, response.body);
  const body = response.json<ErrorBody>();
  assert.equal(body.error.code, code, response.body);
  if (message !== undefined) assert.equal(body.error.message, message);
}

/** 400 `validation_error` con exactamente esos mensajes en ese campo. */
export function assertFieldError(response: LightMyRequestResponse, field: string, messages: string | string[]): void {
  assertError(response, 400, "validation_error");
  const fields = response.json<ErrorBody>().error.fields ?? {};
  assert.deepEqual(fields[field], Array.isArray(messages) ? messages : [messages], JSON.stringify(fields));
}

/** Un fetch falso que responde 204: para pasarlo a createTestApp junto con REVALIDATE_ENV. */
export function fakeFetch() {
  return mock.fn<typeof fetch>(async () => new Response(null, { status: 204 }));
}

/** Las etiquetas de cada aviso enviado por ese fetch falso, en orden. */
export function notifiedTags(fetch: ReturnType<typeof fakeFetch>): string[][] {
  return fetch.mock.calls.map((call) => (JSON.parse(String(call.arguments[1]?.body)) as { tags: string[] }).tags);
}

// ───────────────────────────────────────── Multipart ──────────────────────────────────────

export type FilePart = { name: string; data: Buffer; filename?: string; contentType?: string };
export type FieldPart = { name: string; value: string; contentType?: string };
export type Part = FilePart | FieldPart;

/** Un cuerpo multipart/form-data escrito a mano, con su cabecera Content-Type. */
export function multipartBody(parts: readonly Part[]): { payload: Buffer; contentType: string } {
  const boundary = `----barullo-prueba-${crypto.randomBytes(8).toString("hex")}`;
  const chunks: Buffer[] = [];
  for (const part of parts) {
    chunks.push(Buffer.from(`--${boundary}\r\n`));
    if ("data" in part) {
      const filename = part.filename ?? "imagen.jpg";
      const type = part.contentType ?? "application/octet-stream";
      chunks.push(
        Buffer.from(
          `Content-Disposition: form-data; name="${part.name}"; filename="${filename}"\r\nContent-Type: ${type}\r\n\r\n`,
        ),
      );
      chunks.push(part.data);
    } else {
      const type = part.contentType === undefined ? "" : `Content-Type: ${part.contentType}\r\n`;
      chunks.push(Buffer.from(`Content-Disposition: form-data; name="${part.name}"\r\n${type}\r\n${part.value}`, "utf8"));
    }
    chunks.push(Buffer.from("\r\n"));
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return { payload: Buffer.concat(chunks), contentType: `multipart/form-data; boundary=${boundary}` };
}

/** POST /admin/media con esas partes. Sin `headers`, sin sesión. */
export function postUpload(
  t: TestApp,
  parts: readonly Part[],
  headers: Record<string, string> = {},
): Promise<LightMyRequestResponse> {
  const body = multipartBody(parts);
  return t.app.inject({
    method: "POST",
    url: UPLOAD_URL,
    headers: { ...headers, "content-type": body.contentType },
    payload: body.payload,
  });
}

/** La subida de siempre: el fichero en `file` y los campos que se pasen (`kind`, `alt`, `eventId`). */
export function uploadImage(
  t: TestApp,
  headers: Record<string, string>,
  data: Buffer,
  fields: Record<string, string>,
): Promise<LightMyRequestResponse> {
  const textParts = Object.entries(fields).map(([name, value]) => ({ name, value }));
  return postUpload(t, [...textParts, { name: "file", data, filename: "subida.jpg", contentType: "image/jpeg" }], headers);
}

/** La respuesta de una subida correcta. */
export type UploadedBody = {
  media: {
    id: number;
    src: string;
    width: number;
    height: number;
    alt: string;
    focus: { x: number; y: number };
    kind: string;
    mime: string;
    bytes: number;
    sha256: string;
    hasWatermark: boolean;
    hasOriginal: boolean;
    storageKey: string;
    uploadedById: number | null;
    createdAt: string;
    updatedAt: string;
  };
  duplicates: number[];
};

// ───────────────────────────────────────── Imágenes ───────────────────────────────────────

export type Rgb = { r: number; g: number; b: number };
export const RED: Rgb = { r: 200, g: 40, b: 40 };
export const BLUE: Rgb = { r: 0, g: 0, b: 255 };
export const GREEN: Rgb = { r: 30, g: 160, b: 60 };

export type ImageFamily = "jpeg" | "png" | "webp" | "avif" | "gif";

function encodeAs(image: Sharp, format: ImageFamily): Promise<Buffer> {
  switch (format) {
    case "jpeg":
      return image.jpeg({ quality: 95 }).toBuffer();
    case "png":
      return image.png().toBuffer();
    case "webp":
      return image.webp({ quality: 95 }).toBuffer();
    case "avif":
      return image.avif({ quality: 80 }).toBuffer();
    case "gif":
      return image.gif().toBuffer();
  }
}

/** Una imagen de un color liso. */
export function solidImage(width: number, height: number, format: ImageFamily, color: Rgb = RED): Promise<Buffer> {
  return encodeAs(sharp({ create: { width, height, channels: 3, background: color } }), format);
}

/** Una PNG de un color con transparencia (alfa 0,5). */
export function translucentPng(width: number, height: number, color: Rgb = GREEN): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 4, background: { ...color, alpha: 0.5 } } })
    .png()
    .toBuffer();
}

const XMP_PACKET =
  '<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/">' +
  '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" ' +
  'xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator><rdf:Seq><rdf:li>Pruebas Barullo</rdf:li></rdf:Seq>' +
  '</dc:creator></rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>';

/**
 * Una foto guardada apaisada (`width`×`height`: mitad izquierda roja y derecha azul) con orientación EXIF 6 (hay que
 * girarla 90° a la derecha para verla bien), posición GPS y XMP. Bien orientada mide height×width, rojo arriba y azul
 * abajo.
 */
export async function rotatedPhotoWithGps(width: number, height: number): Promise<Buffer> {
  const left = await sharp({ create: { width: Math.round(width / 2), height, channels: 3, background: RED } })
    .png()
    .toBuffer();
  return sharp({ create: { width, height, channels: 3, background: BLUE } })
    .composite([{ input: left, left: 0, top: 0 }])
    .withExif({
      IFD0: { Copyright: "Pruebas Barullo" },
      IFD3: { GPSLatitudeRef: "N", GPSLatitude: "42/1 14/1 0/1", GPSLongitudeRef: "W", GPSLongitude: "8/1 43/1 0/1" },
    })
    .withXmp(XMP_PACKET)
    .withMetadata({ orientation: 6 })
    .jpeg({ quality: 95 })
    .toBuffer();
}

/** Si un bloque EXIF lleva el puntero al directorio GPS (etiqueta 0x8825), en cualquiera de los dos órdenes de bytes. */
export function exifHasGps(exif: Buffer): boolean {
  const littleEndian = exif.includes(Buffer.from([0x25, 0x88]));
  const bigEndian = exif.includes(Buffer.from([0x88, 0x25]));
  return littleEndian || bigEndian;
}

/** Ruido determinista: una JPEG cuyos datos de imagen ocupan casi todo el fichero. */
export function noisyJpeg(width: number, height: number): Promise<Buffer> {
  const pixels = Buffer.alloc(width * height * 3);
  let seed = 12345;
  for (let i = 0; i < pixels.length; i += 1) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    pixels[i] = seed % 256;
  }
  return sharp(pixels, { raw: { width, height, channels: 3 } }).jpeg({ quality: 90 }).toBuffer();
}

/** Una JPEG con la firma buena y el resto cortado por la mitad. */
export async function truncatedJpeg(): Promise<Buffer> {
  const whole = await noisyJpeg(200, 150);
  return whole.subarray(0, Math.floor(whole.length / 2));
}

/** Una WebP animada de tres fotogramas. */
export async function animatedWebp(): Promise<Buffer> {
  const frames = await Promise.all([RED, GREEN, BLUE].map((color) => solidImage(24, 16, "png", color)));
  return sharp(frames, { join: { animated: true } }).webp({ loop: 0 }).toBuffer();
}

function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** Offset del final del fragmento IHDR de una PNG: firma (8) + longitud (4) + tipo (4) + datos (13) + CRC (4). */
const AFTER_IHDR = 33;

/** Una PNG con un fragmento `acTL` tras la cabecera: para el formato es una APNG (animada). */
export async function animatedPng(): Promise<Buffer> {
  const png = await solidImage(16, 16, "png", RED);
  const control = Buffer.alloc(8);
  control.writeUInt32BE(2, 0); // dos fotogramas
  control.writeUInt32BE(0, 4); // repetir siempre
  return Buffer.concat([png.subarray(0, AFTER_IHDR), pngChunk("acTL", control), png.subarray(AFTER_IHDR)]);
}

/**
 * Una PNG pequeña cuya cabecera dice medir `width`×`height` (con su CRC corregido): basta para que la lectura de la
 * cabecera vea una imagen enorme sin tener que fabricarla ni decodificarla.
 */
export async function pngClaiming(width: number, height: number): Promise<Buffer> {
  const png = Buffer.from(await solidImage(8, 8, "png", RED));
  png.writeUInt32BE(width, 16);
  png.writeUInt32BE(height, 20);
  png.writeUInt32BE(zlib.crc32(png.subarray(12, 29)), 29);
  return png;
}

export const SVG_IMAGE = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="#c83232"/></svg>',
);
export const TEXT_FILE = Buffer.from("Esto no es una imagen, aunque se llame foto.jpg.\n");

// ───────────────────────────────────────── Píxeles ────────────────────────────────────────

export type Pixels = { data: Buffer; width: number; height: number };
export type Box = { x0: number; y0: number; x1: number; y1: number };

/** Los píxeles de una imagen en RGB de 8 bits, sin alfa. */
export async function rgbPixels(image: Buffer): Promise<Pixels> {
  const { data, info } = await sharp(image).removeAlpha().toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
  assert.equal(info.channels, 3);
  return { data, width: info.width, height: info.height };
}

export function wholeImage(pixels: Pixels): Box {
  return { x0: 0, y0: 0, x1: pixels.width, y1: pixels.height };
}

/** Diferencia media y máxima por canal entre dos imágenes del mismo tamaño, en una zona. */
export function difference(a: Pixels, b: Pixels, box: Box): { mean: number; max: number } {
  assert.deepEqual([a.width, a.height], [b.width, b.height], "las dos imágenes miden lo mismo");
  let sum = 0;
  let max = 0;
  let count = 0;
  for (let y = box.y0; y < box.y1; y += 1) {
    for (let x = box.x0; x < box.x1; x += 1) {
      for (let channel = 0; channel < 3; channel += 1) {
        const index = (y * a.width + x) * 3 + channel;
        const delta = Math.abs((a.data[index] ?? 0) - (b.data[index] ?? 0));
        sum += delta;
        if (delta > max) max = delta;
        count += 1;
      }
    }
  }
  return { mean: count === 0 ? 0 : sum / count, max };
}

/** Color medio de una zona. */
export function meanColor(pixels: Pixels, box: Box): Rgb {
  const total = [0, 0, 0];
  let count = 0;
  for (let y = box.y0; y < box.y1; y += 1) {
    for (let x = box.x0; x < box.x1; x += 1) {
      for (let channel = 0; channel < 3; channel += 1) {
        total[channel] = (total[channel] ?? 0) + (pixels.data[(y * pixels.width + x) * 3 + channel] ?? 0);
      }
      count += 1;
    }
  }
  const [r = 0, g = 0, b = 0] = total.map((value) => value / count);
  return { r, g, b };
}

/**
 * La caja de los píxeles de tinta del wordmark, buscada en `within`, que tiene que ser un fondo sin rojo (azul puro):
 * el hueso del logo sube el canal rojo y la sombra solo oscurece. Null si no hay ninguno.
 */
export function inkBox(pixels: Pixels, within: Box = wholeImage(pixels), threshold = 100): Box | null {
  let box: Box | null = null;
  for (let y = within.y0; y < within.y1; y += 1) {
    for (let x = within.x0; x < within.x1; x += 1) {
      if ((pixels.data[(y * pixels.width + x) * 3] ?? 0) <= threshold) continue;
      box =
        box === null
          ? { x0: x, y0: y, x1: x + 1, y1: y + 1 }
          : { x0: Math.min(box.x0, x), y0: Math.min(box.y0, y), x1: Math.max(box.x1, x + 1), y1: Math.max(box.y1, y + 1) };
    }
  }
  return box;
}

/** Proporción alto/ancho del wordmark (viewBox 2906×980). */
const WORDMARK_RATIO = 980 / 2906;

/**
 * Dónde va la marca de agua en una imagen de `width`×`height` (las cuentas de la receta, con la sombra incluida y
 * recortada a la imagen): abajo y centrada.
 */
export function watermarkZone(width: number, height: number): Box {
  const shortSide = Math.min(width, height);
  const logoWidth = Math.round(shortSide * 0.2);
  const logoHeight = Math.round(logoWidth * WORDMARK_RATIO);
  const share = height > width ? (width / height > 0.7 ? 0.065 : 0.03) : 0.075;
  const margin = Math.round(shortSide * share);
  const left = Math.round((width - logoWidth) / 2);
  const top = height - logoHeight - margin;
  const pad = Math.round(logoHeight * 0.6);
  return {
    x0: Math.max(0, left - pad),
    y0: Math.max(0, top - pad),
    x1: Math.min(width, left + logoWidth + pad),
    y1: Math.min(height, top + logoHeight + pad + Math.round(logoHeight * 0.06)),
  };
}

/** La zona equivalente arriba: la misma caja reflejada en vertical. */
export function mirroredAtTop(box: Box, height: number): Box {
  return { x0: box.x0, x1: box.x1, y0: height - box.y1, y1: height - box.y0 };
}

// ───────────────────────────────────────── Disco ──────────────────────────────────────────

/** Los ficheros que hay dentro de `dir` (en cualquier subcarpeta), con su ruta relativa con `/`. */
export function filesIn(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)).replaceAll("\\", "/"))
    .sort();
}

/** Lo que hay justo dentro de `dir`: ficheros y carpetas. */
export function entriesIn(dir: string): string[] {
  return fs.existsSync(dir) ? fs.readdirSync(dir).sort() : [];
}

/** Todos los ficheros de uploads/, originals/ y tmp/ de una aplicación de prueba. */
export function dataFiles(t: TestApp): { uploads: string[]; originals: string[]; tmp: string[] } {
  return { uploads: filesIn(t.config.uploadsDir), originals: filesIn(t.config.originalsDir), tmp: filesIn(t.config.tmpDir) };
}

/** Ruta en disco de una clave (con `/`) dentro de una carpeta. */
export function keyPath(baseDir: string, key: string): string {
  return path.join(baseDir, ...key.split("/"));
}

export function sha256(data: Buffer): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}
