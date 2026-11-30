// Las imágenes de la siembra: se miden con sharp (no se fía de photo-sizes.json), se calcula su huella y, si toca, se
// copian a uploads/ (y el original a originals/). Todo esto pasa antes de abrir la transacción.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp, { type Metadata } from "sharp";
import { messageOf } from "./cli.ts";
import { SeedError } from "./errors.ts";
import { keyPath, WEB_MEDIA_DIR, WEB_ORIGINALS_DIR } from "./paths.ts";

export type ImageFacts = {
  width: number;
  height: number;
  /** Bytes de la copia pública. */
  bytes: number;
  /** SHA-256 del original o, si no hay original, de la copia pública. */
  sha256: string;
  /** La clave del original en originals/, o null si no hay. */
  originalKey: string | null;
};

export type ImageSource = {
  key: string;
  /** Si se busca su original en media-originales/ (las fotos reales; la demostración no tiene). */
  withOriginal: boolean;
};

function sha256Of(file: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

/** Mide la copia pública de la web (con la orientación EXIF aplicada) y calcula su huella. */
export async function inspectImage(source: ImageSource): Promise<ImageFacts> {
  const publicFile = keyPath(WEB_MEDIA_DIR, source.key);
  if (!fs.existsSync(publicFile)) {
    throw new SeedError(`Falta la imagen ${source.key} en la web: no existe ${publicFile}.`);
  }
  let metadata: Metadata;
  try {
    metadata = await sharp(publicFile).metadata();
  } catch (error) {
    throw new SeedError(`No se pudo leer la imagen ${publicFile}: ${messageOf(error)}`);
  }
  if (metadata.format !== "jpeg") {
    throw new SeedError(`${publicFile} no es un JPEG (es ${metadata.format ?? "desconocido"}): la siembra guarda image/jpeg.`);
  }
  const { width, height } = metadata.autoOrient;
  if (!(width > 0 && height > 0)) throw new SeedError(`No se pudieron medir las dimensiones de ${publicFile}.`);
  const originalFile = keyPath(WEB_ORIGINALS_DIR, source.key);
  const hasOriginal = source.withOriginal && fs.existsSync(originalFile);
  return {
    width,
    height,
    bytes: fs.statSync(publicFile).size,
    sha256: sha256Of(hasOriginal ? originalFile : publicFile),
    originalKey: hasOriginal ? source.key : null,
  };
}

/** Copia `from` a `to` salvo que `to` ya exista con el mismo tamaño. true si ha copiado. */
export function copyIfChanged(from: string, to: string): boolean {
  const target = fs.statSync(to, { throwIfNoEntry: false });
  if (target?.isFile() && target.size === fs.statSync(from).size) return false;
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
  return true;
}

/**
 * Copia la copia pública a `uploadsDir/<clave>` y, si lo hay, el original a `originalsDir/<clave>`. Devuelve cuántos
 * ficheros ha copiado (0 si los dos ya estaban).
 */
export function copyImage(
  key: string,
  facts: ImageFacts,
  dirs: { uploadsDir: string; originalsDir: string },
): number {
  let copied = copyIfChanged(keyPath(WEB_MEDIA_DIR, key), keyPath(dirs.uploadsDir, key)) ? 1 : 0;
  if (facts.originalKey !== null) {
    if (copyIfChanged(keyPath(WEB_ORIGINALS_DIR, key), keyPath(dirs.originalsDir, facts.originalKey))) copied += 1;
  }
  return copied;
}
