// El tipo de una imagen sale de sus primeros bytes, nunca del nombre del fichero ni de la cabecera Content-Type.
// Entran JPEG, PNG, WebP y AVIF; todo lo demás (SVG, GIF, PDF, texto, HEIC, AVIF animado…) se rechaza.

export type ImageFormat = "jpeg" | "png" | "webp" | "avif";

export type SniffedImage = { format: ImageFormat; mime: string; ext: string };

const IMAGE_TYPES: Readonly<Record<ImageFormat, Readonly<SniffedImage>>> = Object.freeze({
  jpeg: Object.freeze({ format: "jpeg", mime: "image/jpeg", ext: "jpg" }),
  png: Object.freeze({ format: "png", mime: "image/png", ext: "png" }),
  webp: Object.freeze({ format: "webp", mime: "image/webp", ext: "webp" }),
  avif: Object.freeze({ format: "avif", mime: "image/avif", ext: "avif" }),
});

const JPEG_SIGNATURE = Buffer.from([0xff, 0xd8, 0xff]);
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
/** Cabecera de un fragmento PNG: longitud (4 bytes) y tipo (4). Detrás van los datos y el CRC (4). */
const PNG_CHUNK_HEADER = 8;
const PNG_CHUNK_CRC = 4;

/** Los bytes de `start` a `end` como texto ASCII. Si el buffer no llega, lo que haya (y no coincidirá). */
function ascii(buffer: Buffer, start: number, end: number): string {
  return buffer.toString("latin1", start, Math.min(end, buffer.length));
}

/** Tipo MIME y extensión de un formato admitido. */
export function imageTypeOf(format: ImageFormat): SniffedImage {
  return IMAGE_TYPES[format];
}

function startsWith(buffer: Buffer, signature: Buffer): boolean {
  return buffer.length >= signature.length && buffer.subarray(0, signature.length).equals(signature);
}

/**
 * Formato, tipo MIME y extensión de la imagen, o null si no es de un tipo admitido:
 *   JPEG `FF D8 FF` · PNG `89 50 4E 47 0D 0A 1A 0A` · WebP `RIFF` + 4 bytes + `WEBP` ·
 *   AVIF `ftyp` en los bytes 4-7 y marca principal `avif` (la `avis`, secuencia animada, no entra).
 */
export function sniffImage(buffer: Buffer): SniffedImage | null {
  if (startsWith(buffer, JPEG_SIGNATURE)) return IMAGE_TYPES.jpeg;
  if (startsWith(buffer, PNG_SIGNATURE)) return IMAGE_TYPES.png;
  if (ascii(buffer, 0, 4) === "RIFF" && ascii(buffer, 8, 12) === "WEBP") return IMAGE_TYPES.webp;
  if (ascii(buffer, 4, 8) === "ftyp" && ascii(buffer, 8, 12) === "avif") return IMAGE_TYPES.avif;
  return null;
}

/**
 * Una PNG animada (APNG) lleva un fragmento `acTL` antes del primer `IDAT`. sharp solo lee el primer fotograma y no
 * lo avisa en sus metadatos: por eso se mira aquí, recorriendo los fragmentos hasta el primero de imagen.
 */
export function isAnimatedPng(buffer: Buffer): boolean {
  if (!startsWith(buffer, PNG_SIGNATURE)) return false;
  let offset = PNG_SIGNATURE.length;
  while (offset + PNG_CHUNK_HEADER <= buffer.length) {
    const type = ascii(buffer, offset + 4, offset + PNG_CHUNK_HEADER);
    if (type === "acTL") return true;
    if (type === "IDAT" || type === "IEND") return false;
    offset += PNG_CHUNK_HEADER + buffer.readUInt32BE(offset) + PNG_CHUNK_CRC;
  }
  return false;
}
