import "server-only";

/**
 * Las variables de entorno de la web. Es el único sitio de `src/` que lee `process.env`: lo demás pide aquí lo que
 * necesita. Una variable vacía o solo con espacios cuenta como no definida.
 */

const API_URL_VAR = "BARULLO_API_URL";
const REVALIDATE_SECRET_VAR = "REVALIDATE_SECRET";

function readVar(name: string): string | null {
  const value = process.env[name]?.trim();
  return value ? value : null;
}

/**
 * Origen de la API, sin barras finales (`http://127.0.0.1:4000`); null si no hay `BARULLO_API_URL`.
 * Lanza si la variable no es una URL http(s) válida.
 */
export function apiOrigin(): string | null {
  const raw = readVar(API_URL_VAR);
  if (raw === null) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`${API_URL_VAR} no es una URL válida: «${raw}». Tiene que ser algo como http://127.0.0.1:4000.`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`${API_URL_VAR} tiene que empezar por http:// o https://: «${raw}».`);
  }
  return raw.replace(/\/+$/, "");
}

/** El secreto que el backend manda al avisar de cambios; null si no hay `REVALIDATE_SECRET`. */
export function revalidateSecret(): string | null {
  return readVar(REVALIDATE_SECRET_VAR);
}

/** ¿Corre con `next dev`? */
export function isDevelopment(): boolean {
  return process.env.NODE_ENV === "development";
}
