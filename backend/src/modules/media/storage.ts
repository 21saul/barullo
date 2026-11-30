// Ficheros de las imágenes en disco. Contrato de carpetas (lo comparte la carga inicial): la copia pública en
// `config.uploadsDir/<storageKey>` (lo único que se sirve) y el original en `config.originalsDir/<originalKey>`.
// Una clave es una ruta relativa con `/` (también en Windows); nunca se reutiliza ni se sobrescribe.
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { Config } from "../../config.ts";
import type { MediaKind } from "../../domain/lists.ts";

/** La carpeta de cada tipo de imagen dentro de `uploads/` y de `originals/`. */
const KIND_FOLDERS: Readonly<Record<MediaKind, string>> = { foto: "fotos", cartel: "carteles", imagen: "imagenes" };

/** Una extensión de fichero: minúsculas y números, sin punto. */
const EXTENSION = /^[a-z0-9]{1,10}$/;

/** Errores con los que Windows rechaza a veces un renombrado mientras otro proceso (un antivirus) mira el fichero. */
const TRANSIENT_RENAME_ERRORS = ["EPERM", "EACCES", "EBUSY"];
const RENAME_ATTEMPTS = 5;
const RENAME_RETRY_MS = 40;

function assertExtension(ext: string): void {
  if (!EXTENSION.test(ext)) throw new Error(`Extensión de fichero no válida: «${ext}».`);
}

/**
 * `<carpeta>/<AAAA>/<MM>/<32 hexadecimales aleatorios>.<ext>`, con la carpeta según el tipo (`fotos`, `carteles`,
 * `imagenes`) y el año y el mes de `now` en UTC. El nombre que traía el fichero del usuario no interviene.
 */
export function newStorageKey(kind: MediaKind, ext: string, now: Date): string {
  assertExtension(ext);
  const year = String(now.getUTCFullYear()).padStart(4, "0");
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${KIND_FOLDERS[kind]}/${year}/${month}/${crypto.randomBytes(16).toString("hex")}.${ext}`;
}

/** La clave del original: la misma que la de la copia pública, con la extensión del original. */
export function originalKeyFor(storageKey: string, ext: string): string {
  assertExtension(ext);
  const dot = storageKey.lastIndexOf(".");
  const slash = storageKey.lastIndexOf("/");
  const base = dot > slash ? storageKey.slice(0, dot) : storageKey;
  return `${base}.${ext}`;
}

/** Ni vacía, ni absoluta, ni con `..`, `\`, `:` o un byte nulo, ni con tramos vacíos (`a//b`) o `.`. */
function isSafeKey(key: string): boolean {
  if (key === "" || /[\0\\:]/.test(key) || key.includes("..")) return false;
  if (path.posix.isAbsolute(key) || path.win32.isAbsolute(key)) return false;
  return key.split("/").every((segment) => segment !== "" && segment !== ".");
}

/**
 * Ruta absoluta de una clave dentro de `baseDir`. Lanza si la clave se sale de `baseDir`, es absoluta, o lleva `..`,
 * `\` o un byte nulo (y también `:`, que en Windows nombra una unidad o un flujo alternativo).
 */
export function resolveKey(baseDir: string, key: string): string {
  if (!isSafeKey(key)) throw new Error(`Clave de fichero no válida: ${JSON.stringify(key)}.`);
  const base = path.resolve(baseDir);
  const resolved = path.resolve(base, ...key.split("/"));
  const relative = path.relative(base, resolved);
  if (relative === "" || relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error(`La clave de fichero se sale de su carpeta: ${JSON.stringify(key)}.`);
  }
  return resolved;
}

async function exists(file: string): Promise<boolean> {
  try {
    await fs.lstat(file);
    return true;
  } catch (error) {
    if (isErrorCode(error, "ENOENT")) return false;
    throw error;
  }
}

function isErrorCode(error: unknown, ...codes: string[]): boolean {
  return error instanceof Error && "code" in error && typeof error.code === "string" && codes.includes(error.code);
}

/** Renombra, con unos pocos reintentos si Windows dice que el fichero está ocupado. */
async function renameWithRetry(from: string, to: string): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await fs.rename(from, to);
      return;
    } catch (error) {
      if (!isErrorCode(error, ...TRANSIENT_RENAME_ERRORS) || attempt >= RENAME_ATTEMPTS) throw error;
      await new Promise((resolve) => setTimeout(resolve, RENAME_RETRY_MS * attempt));
    }
  }
}

/**
 * Escribe en `config.tmpDir` y renombra a su sitio, creando las carpetas. Si el destino ya existe es un error
 * interno (una clave no se sobrescribe). Si algo falla, el temporal no se queda en `tmp/`.
 */
export async function writeAtomic(config: Config, baseDir: string, key: string, data: Buffer): Promise<void> {
  const target = resolveKey(baseDir, key);
  await fs.mkdir(config.tmpDir, { recursive: true });
  const temporary = path.join(config.tmpDir, `${crypto.randomBytes(16).toString("hex")}.tmp`);
  try {
    await fs.writeFile(temporary, data, { flag: "wx" });
    await fs.mkdir(path.dirname(target), { recursive: true });
    if (await exists(target)) throw new Error(`Ya existe un fichero con la clave ${JSON.stringify(key)}: no se sobrescribe.`);
    await renameWithRetry(temporary, target);
  } catch (error) {
    // El error que cuenta es el de la escritura; si además no se pudiera borrar el temporal, se vería en tmp/.
    await fs.rm(temporary, { force: true }).catch(() => undefined);
    throw error;
  }
}

/** Borra sin lanzar si el fichero ya no está. */
export async function removeIfExists(baseDir: string, key: string): Promise<void> {
  await fs.rm(resolveKey(baseDir, key), { force: true });
}
