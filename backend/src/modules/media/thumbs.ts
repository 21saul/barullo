// Miniaturas de las copias públicas, para las rejillas del panel (y para quien las quiera): la misma imagen que
// /uploads/<clave>, reducida y en WebP. Se hacen la primera vez que se piden y se guardan en `config.thumbsDir`;
// como una clave nunca se reutiliza, una miniatura hecha vale para siempre.
//
// No enseñan nada que no fuera ya público: salen de la copia pública (con su marca de agua, si la lleva), nunca del
// original. Solo se hace miniatura de un fichero que existe en uploads/, así que no se puede usar para llenar el disco.
import fs from "node:fs/promises";
import sharp from "sharp";
import type { Config } from "../../config.ts";
import { MAX_INPUT_PIXELS } from "./processing.ts";
import { removeIfExists, resolveKey, writeAtomic } from "./storage.ts";

/** El lado largo de una miniatura, en píxeles: de sobra para una casilla de 160 px en una pantalla de 3×. */
export const THUMB_EDGE = 480;
export const THUMB_MIME = "image/webp";

const WEBP_QUALITY = 72;
/** Lo que puede llevar una clave pedida por URL: letras, números, `/`, `.`, `_` y `-`. Lo demás no se mira. */
const REQUESTABLE_KEY = /^[A-Za-z0-9][A-Za-z0-9/._-]*$/;

/** Miniaturas que se están haciendo ahora: dos peticiones de la misma a la vez comparten el trabajo. */
const inProgress = new Map<string, Promise<string>>();

/** La clave de la miniatura dentro de `thumbsDir`: la de la imagen (con su extensión, para que no choquen) y `.webp`. */
export function thumbKeyFor(storageKey: string): string {
  return `${storageKey}.webp`;
}

async function isFile(file: string): Promise<boolean> {
  try {
    return (await fs.stat(file)).isFile();
  } catch {
    return false;
  }
}

async function build(config: Config, source: string, storageKey: string): Promise<string> {
  const target = resolveKey(config.thumbsDir, thumbKeyFor(storageKey));
  const data = await sharp(source, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error" })
    .resize({ width: THUMB_EDGE, height: THUMB_EDGE, fit: "inside", withoutEnlargement: true })
    .webp({ quality: WEBP_QUALITY })
    .toBuffer();
  try {
    await writeAtomic(config, config.thumbsDir, thumbKeyFor(storageKey), data);
  } catch (error) {
    // Otro proceso la hizo entre tanto: vale la suya.
    if (!(await isFile(target))) throw error;
  }
  return target;
}

/**
 * La ruta del fichero de la miniatura de esa copia pública; la hace si todavía no existe. `null` si la clave no
 * vale o no hay ninguna imagen con ella en uploads/.
 */
export async function ensureThumb(config: Config, storageKey: string): Promise<string | null> {
  if (!REQUESTABLE_KEY.test(storageKey)) return null;
  let source: string;
  let target: string;
  try {
    source = resolveKey(config.uploadsDir, storageKey);
    target = resolveKey(config.thumbsDir, thumbKeyFor(storageKey));
  } catch {
    return null;
  }
  if (await isFile(target)) return target;
  if (!(await isFile(source))) return null;

  const running = inProgress.get(target);
  if (running !== undefined) return running;
  const work = build(config, source, storageKey).finally(() => inProgress.delete(target));
  inProgress.set(target, work);
  return work;
}

/** Borra la miniatura de una imagen que se borra. Si no se había hecho nunca, no pasa nada. */
export async function removeThumb(config: Config, storageKey: string): Promise<void> {
  await removeIfExists(config.thumbsDir, thumbKeyFor(storageKey));
}
