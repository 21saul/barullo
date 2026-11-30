// Dónde están los datos de la siembra y los ficheros de la web de los que sale cada imagen.
import path from "node:path";
import { BACKEND_ROOT, REPO_ROOT } from "../../src/paths.ts";

/** seed/data: los JSON de la carga inicial. */
export const SEED_DATA_DIR = path.join(BACKEND_ROOT, "seed", "data");
/** seed/data/demo: los JSON de la demostración. */
export const DEMO_DATA_DIR = path.join(SEED_DATA_DIR, "demo");

/** public/media de la web: las copias públicas (las fotos ya llevan la marca de agua). */
export const WEB_MEDIA_DIR = path.join(REPO_ROOT, "public", "media");
/** media-originales de la web: los originales de las fotos, sin marca. */
export const WEB_ORIGINALS_DIR = path.join(REPO_ROOT, "media-originales");

/** Una clave de almacenamiento (`fotos/2025-11-07/01.jpg`, siempre con `/`) como ruta dentro de `dir`. */
export function keyPath(dir: string, key: string): string {
  return path.join(dir, ...key.split("/"));
}
