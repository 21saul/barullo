// Del fichero original a la copia pública. Siempre se recodifica: se aplica la orientación EXIF, se reduce hasta
// `maxEdge` y no se conserva ningún metadato (ni EXIF, ni GPS, ni XMP, ni perfil de color: la salida va en sRGB).
// Las fotos llevan marca de agua y salen en JPEG; los carteles y las imágenes conservan la familia del original.
import sharp, {
  type AvifOptions,
  type JpegOptions,
  type Metadata,
  type OutputInfo,
  type PngOptions,
  type Sharp,
  type SharpOptions,
  type WebpOptions,
} from "sharp";
import type { MediaKind } from "../../domain/lists.ts";
import { errors } from "../../lib/errors.ts";
import { imageTypeOf, isAnimatedPng, sniffImage, type ImageFormat, type SniffedImage } from "./sniff.ts";
import { applyWatermark } from "./watermark.ts";

/** Lo más que puede medir una imagen de entrada, para que una imagen trampa no agote la memoria: 50 megapíxeles. */
export const MAX_INPUT_PIXELS = 50_000_000;

export type ProcessedImage = {
  data: Buffer;
  width: number;
  height: number;
  mime: string;
  ext: string;
  /** La extensión del original, según su contenido: la de su fichero en `originals/`. */
  originalExt: string;
  hasWatermark: boolean;
};

const UNREADABLE = "No se puede leer la imagen.";
const TOO_MANY_PIXELS = "La imagen tiene demasiados píxeles.";
/** Lo menos que puede medir el lado corto de una foto, ya orientada y reducida: la marca tiene que caber. */
export const MIN_PHOTO_SHORT_SIDE = 100;
const PHOTO_TOO_SMALL = `La foto es demasiado pequeña: su lado corto tiene que medir al menos ${MIN_PHOTO_SHORT_SIDE} px.`;

/** Cómo se abre lo que llega: con el límite de píxeles y fallando ante datos de imagen dañados o truncados. */
const INPUT_OPTIONS = { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error" } as const satisfies SharpOptions;

const JPEG_OPTIONS = { quality: 86, mozjpeg: true } as const satisfies JpegOptions;
const PNG_OPTIONS = { compressionLevel: 9 } as const satisfies PngOptions;
const WEBP_OPTIONS = { quality: 86 } as const satisfies WebpOptions;
const AVIF_OPTIONS = { quality: 60 } as const satisfies AvifOptions;

/** El formato que ve sharp, en los términos de sniffImage. Para sharp, un AVIF es un HEIF comprimido con AV1. */
function sharpFormatOf(metadata: Metadata): ImageFormat | null {
  switch (metadata.format) {
    case "jpeg":
    case "png":
    case "webp":
      return metadata.format;
    case "heif":
      return metadata.compression === "av1" ? "avif" : null;
    default:
      return null;
  }
}

/** Si la cabecera declara más píxeles de los admitidos. Se lee sin el límite, pero solo la cabecera: no decodifica. */
async function exceedsPixelLimit(input: Buffer): Promise<boolean> {
  try {
    const { width, height } = await sharp(input, { limitInputPixels: false, failOn: "error" }).metadata();
    return width * height > MAX_INPUT_PIXELS;
  } catch {
    return false;
  }
}

/** Abre la imagen con el límite de píxeles y lee sus metadatos: 413 si se pasa de píxeles, 415 si no se puede leer. */
async function readMetadata(input: Buffer): Promise<Metadata> {
  try {
    return await sharp(input, INPUT_OPTIONS).metadata();
  } catch {
    if (await exceedsPixelLimit(input)) throw errors.payloadTooLarge(TOO_MANY_PIXELS);
    throw errors.unsupportedMediaType(UNREADABLE);
  }
}

/** 415 si sharp ve otro formato que el de la firma, o si la imagen tiene más de una página o fotograma (animación). */
function assertStillImage(input: Buffer, sniffed: SniffedImage, metadata: Metadata): void {
  const animated = (metadata.pages ?? 1) > 1 || (sniffed.format === "png" && isAnimatedPng(input));
  if (sharpFormatOf(metadata) !== sniffed.format || animated) throw errors.unsupportedMediaType(UNREADABLE);
}

/**
 * Decodifica, aplica la orientación EXIF y reduce sin ampliar hasta que el lado largo no pase de `maxEdge`. Devuelve
 * los píxeles en crudo (8 bits por canal) y sus medidas. Con `failOn: "error"`, una imagen truncada o con datos dañados
 * pasa la lectura de la cabecera y falla aquí: también es una imagen que no se puede leer.
 */
async function orientAndReduce(input: Buffer, maxEdge: number): Promise<{ data: Buffer; info: OutputInfo }> {
  try {
    return await sharp(input, INPUT_OPTIONS)
      .rotate()
      .resize({ width: maxEdge, height: maxEdge, fit: "inside", withoutEnlargement: true })
      .raw({ depth: "uchar" })
      .toBuffer({ resolveWithObject: true });
  } catch {
    throw errors.unsupportedMediaType(UNREADABLE);
  }
}

/** La salida de carteles e imágenes: la familia del original. */
function inFamilyOf(image: Sharp, format: ImageFormat): Sharp {
  switch (format) {
    case "jpeg":
      return image.jpeg(JPEG_OPTIONS);
    case "png":
      return image.png(PNG_OPTIONS);
    case "webp":
      return image.webp(WEBP_OPTIONS);
    case "avif":
      return image.avif(AVIF_OPTIONS);
  }
}

/** Codifica y mide el resultado: la anchura y la altura son las de la copia pública. */
async function encode(
  image: Sharp,
  type: SniffedImage,
  original: SniffedImage,
  hasWatermark: boolean,
): Promise<ProcessedImage> {
  const { data, info } = await image.toBuffer({ resolveWithObject: true });
  return {
    data,
    width: info.width,
    height: info.height,
    mime: type.mime,
    ext: type.ext,
    originalExt: original.ext,
    hasWatermark,
  };
}

/**
 * Del original a la copia pública, en este orden:
 *   1. Tipo por el contenido: si no es JPEG, PNG, WebP ni AVIF, 415.
 *   2. Lectura con el límite de 50 megapíxeles (413 si se pasa) y `failOn: "error"`; 415 si no se puede leer, si sharp
 *      ve otro formato que la firma o si es una animación.
 *   3. Orientación EXIF, reducción hasta `maxEdge` y fuera los metadatos.
 *   4. Una `foto` lleva la marca de agua (sobre la imagen ya orientada y reducida) y sale en JPEG calidad 86 con
 *      mozjpeg; un `cartel` o una `imagen` no llevan marca y salen en la familia del original.
 */
export async function processImage(
  input: Buffer,
  options: { kind: MediaKind; maxEdge: number; wordmarkSvg: string },
): Promise<ProcessedImage> {
  const sniffed = sniffImage(input);
  if (sniffed === null) throw errors.unsupportedMediaType();
  const metadata = await readMetadata(input);
  assertStillImage(input, sniffed, metadata);

  const { data, info } = await orientAndReduce(input, options.maxEdge);
  const size = { width: info.width, height: info.height };
  const image = sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } });

  if (options.kind === "foto") {
    if (Math.min(size.width, size.height) < MIN_PHOTO_SHORT_SIDE) throw errors.field("file", PHOTO_TOO_SMALL);
    const marked = await applyWatermark(image, size, options.wordmarkSvg);
    return encode(marked.jpeg(JPEG_OPTIONS), imageTypeOf("jpeg"), sniffed, true);
  }
  return encode(inFamilyOf(image, sniffed.format), sniffed, sniffed, false);
}
