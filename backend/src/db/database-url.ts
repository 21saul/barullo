// Una sola manera de saber qué fichero SQLite se abre. La usan la CLI de Prisma (prisma7.config.ts) y el servicio,
// así los dos abren siempre el mismo fichero. No importa config.ts: prisma7.config.ts la carga sin el resto.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BACKEND_ROOT } from "../paths.ts";

const FILE_SCHEME = "file:";
const DATABASE_FILE_NAME = "barullo.db";

/** Una variable vacía o con solo espacios cuenta como no definida. */
function readVariable(env: NodeJS.ProcessEnv, name: string): string | undefined {
  const value = env[name]?.trim();
  return value ? value : undefined;
}

/** La ruta escrita en una URL `file:`, tal cual venga (puede ser relativa). */
function pathInFileUrl(databaseUrl: string): string {
  const url = databaseUrl.trim();
  if (!url.startsWith(FILE_SCHEME)) {
    throw new Error("La URL de la base de datos tiene que ser de SQLite y empezar por «file:».");
  }
  // file:///C:/… o file:///srv/…: URL de fichero en regla, con su codificación de caracteres.
  const filePath = url.startsWith("file://") ? fileURLToPath(url) : url.slice(FILE_SCHEME.length);
  if (filePath === "") {
    throw new Error("La URL de la base de datos no dice qué fichero abrir.");
  }
  return filePath;
}

/** Carpeta de datos, absoluta. DATA_DIR relativo se resuelve contra BACKEND_ROOT, nunca contra el directorio actual. */
export function resolveDataDir(env: NodeJS.ProcessEnv): string {
  return path.resolve(BACKEND_ROOT, readVariable(env, "DATA_DIR") ?? "data");
}

/** URL `file:` absoluta y con `/`. Usa DATABASE_URL si viene (resolviéndola contra BACKEND_ROOT si es relativa); si no, `<dataDir>/barullo.db`. */
export function resolveDatabaseUrl(env: NodeJS.ProcessEnv): string {
  const fromEnv = readVariable(env, "DATABASE_URL");
  const file = fromEnv ? sqliteFilePath(fromEnv) : path.join(resolveDataDir(env), DATABASE_FILE_NAME);
  return FILE_SCHEME + file.replaceAll("\\", "/");
}

/** Ruta del fichero de una URL `file:`. Lanza si la URL no es `file:`. */
export function sqliteFilePath(databaseUrl: string): string {
  return path.resolve(BACKEND_ROOT, pathInFileUrl(databaseUrl));
}
