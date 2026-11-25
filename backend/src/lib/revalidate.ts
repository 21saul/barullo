// El aviso de cambios a la web: tras una escritura correcta, la ruta dice qué cambió y la web revalida esas páginas.
import type { Config } from "../config.ts";

export type ChangeTag = "events" | "albums" | "site" | "pages" | "faq" | "legal";
export type Notifier = (...tags: ChangeTag[]) => void;

const TIMEOUT_MS = 3000;

/** Solo el origen: la ruta y la consulta de REVALIDATE_URL pueden llevar algo privado. */
function originOf(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return "(URL no válida)";
  }
}

/** Nombre y código del fallo, sin su mensaje: el de fetch puede repetir la dirección completa. */
function describeFailure(error: unknown): { name: string; code?: string } {
  if (!(error instanceof Error)) return { name: typeof error };
  const cause: unknown = error.cause;
  const code =
    typeof cause === "object" && cause !== null && "code" in cause && typeof cause.code === "string"
      ? cause.code
      : undefined;
  return code === undefined ? { name: error.name } : { name: error.name, code };
}

/**
 * Sin `config.revalidateUrl` no hace nada. Con ella, cada llamada envía `POST { "tags": [...] }` (sin repetidos) con
 * un límite de 3 s, sin esperar la respuesta y sin lanzar nunca: un fallo solo deja un aviso en el registro.
 */
export function createNotifier(deps: {
  config: Config;
  log: { warn(obj: unknown, msg?: string): void };
  fetch?: typeof fetch;
}): Notifier {
  const { revalidateUrl, revalidateSecret } = deps.config;
  if (revalidateUrl === null) return () => {};

  const send = deps.fetch ?? globalThis.fetch;
  const target = originOf(revalidateUrl);
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (revalidateSecret !== null) headers["x-revalidate-secret"] = revalidateSecret;

  const warnFailure = (error: unknown): void => {
    deps.log.warn({ target, error: describeFailure(error) }, "No se pudo avisar a la web del cambio");
  };

  return (...tags) => {
    const unique = [...new Set(tags)];
    if (unique.length === 0) return;
    try {
      send(revalidateUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({ tags: unique }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
        .then((response) => {
          if (!response.ok) {
            deps.log.warn({ target, status: response.status }, "La web respondió con error al aviso de cambio");
          }
          // El cuerpo no interesa; se descarta para no dejar la conexión ocupada.
          response.body?.cancel().catch(() => {});
        })
        .catch(warnFailure);
    } catch (error) {
      warnFailure(error);
    }
  };
}
