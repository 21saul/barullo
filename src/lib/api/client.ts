import "server-only";

import { apiOrigin, isDevelopment } from "./config";
import type { ApiErrorBody } from "./types";

/** Tiempo máximo de cada petición a la API. */
const TIMEOUT_MS = 8_000;
/** Espera antes del único reintento de una lectura (sin respuesta o 5xx). */
const RETRY_DELAY_MS = 300;
/** Segundos de caché de las noches y los álbumes. */
const REVALIDATE_AGENDA_SECONDS = 300;
/** Segundos de caché del sitio, las páginas, la FAQ y los legales. */
const REVALIDATE_CONTENT_SECONDS = 3_600;

const API_PREFIX = "/api/v1";

/** Las etiquetas de caché: las mismas que manda el backend al avisar de un cambio. */
export const API_TAGS = ["events", "albums", "site", "pages", "faq", "legal"] as const;
export type ApiTag = (typeof API_TAGS)[number];

const REVALIDATE: Record<ApiTag, number> = {
  events: REVALIDATE_AGENDA_SECONDS,
  albums: REVALIDATE_AGENDA_SECONDS,
  site: REVALIDATE_CONTENT_SECONDS,
  pages: REVALIDATE_CONTENT_SECONDS,
  faq: REVALIDATE_CONTENT_SECONDS,
  legal: REVALIDATE_CONTENT_SECONDS,
};

export class ApiError extends Error {
  /** Código HTTP; null si no hubo respuesta (red caída, tiempo agotado). */
  readonly status: number | null;
  /** `error.code` de la API (`not_found`, `validation_error`, `rate_limited`…); null si no vino. */
  readonly code: string | null;
  /** `error.fields` de la API, si vino. */
  readonly fields?: Record<string, string[]>;

  constructor(
    message: string,
    details: { status: number | null; code?: string | null; fields?: Record<string, string[]>; cause?: unknown },
  ) {
    super(message, details.cause === undefined ? undefined : { cause: details.cause });
    this.name = "ApiError";
    this.status = details.status;
    this.code = details.code ?? null;
    if (details.fields !== undefined) this.fields = details.fields;
  }
}

/** ¿Hay API configurada? (BARULLO_API_URL) */
export function apiEnabled(): boolean {
  return apiOrigin() !== null;
}

function requireOrigin(): string {
  const origin = apiOrigin();
  if (origin === null) throw new Error("No hay BARULLO_API_URL: la web no puede llamar a la API.");
  return origin;
}

function failureMessage(method: string, path: string, origin: string, what: string): string {
  const base = `La API de Barullo (${origin}) ${what} al pedir ${method} ${API_PREFIX}${path}.`;
  return isDevelopment()
    ? `${base} Arranca el backend, o quita BARULLO_API_URL de .env.local para usar el contenido local.`
    : base;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Una petición, con un reintento opcional si no hubo respuesta o fue un 5xx. Lanza si no hubo respuesta. */
async function send(
  method: string,
  path: string,
  init: RequestInit,
  retry: boolean,
): Promise<{ response: Response; origin: string }> {
  const origin = requireOrigin();
  const url = `${origin}${API_PREFIX}${path}`;
  for (let attempt = 0; ; attempt++) {
    let response: Response | null = null;
    let cause: unknown;
    try {
      response = await fetch(url, { ...init, method, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (error) {
      cause = error;
    }
    const retryable = response === null || response.status >= 500;
    if (retry && retryable && attempt === 0) {
      await response?.body?.cancel();
      await sleep(RETRY_DELAY_MS);
      continue;
    }
    if (response === null) {
      throw new ApiError(failureMessage(method, path, origin, "no ha respondido"), { status: null, cause });
    }
    return { response, origin };
  }
}

async function readJson(response: Response): Promise<{ ok: true; value: unknown } | { ok: false }> {
  try {
    return { ok: true, value: await response.json() };
  } catch {
    return { ok: false };
  }
}

/** El `error` de un cuerpo de error de la API (`{ error: { code, message, fields? } }`); null si no lo es. */
export function errorBodyOf(value: unknown): ApiErrorBody["error"] | null {
  if (typeof value !== "object" || value === null || !("error" in value)) return null;
  const error = (value as { error: unknown }).error;
  if (typeof error !== "object" || error === null) return null;
  return error as ApiErrorBody["error"];
}

async function errorFrom(response: Response, method: string, path: string, origin: string): Promise<ApiError> {
  const body = await readJson(response);
  const error = body.ok ? errorBodyOf(body.value) : null;
  const detail = error?.message ? `: ${error.message}` : "";
  return new ApiError(failureMessage(method, path, origin, `ha respondido ${response.status}${detail}`), {
    status: response.status,
    code: typeof error?.code === "string" ? error.code : null,
    fields: error?.fields,
  });
}

async function get<T>(path: string, tag: ApiTag, notFoundAsNull: boolean): Promise<T | null> {
  const { response, origin } = await send(
    "GET",
    path,
    { headers: { accept: "application/json" }, next: { revalidate: REVALIDATE[tag], tags: [tag] } },
    true,
  );
  if (notFoundAsNull && response.status === 404) {
    await response.body?.cancel();
    return null;
  }
  if (!response.ok) throw await errorFrom(response, "GET", path, origin);
  const body = await readJson(response);
  if (!body.ok) {
    throw new ApiError(failureMessage("GET", path, origin, "ha devuelto una respuesta ilegible"), {
      status: response.status,
    });
  }
  return body.value as T;
}

/** Lectura. Cualquier respuesta que no sea 2xx lanza `ApiError`. */
export async function apiGet<T>(path: string, tag: ApiTag): Promise<T> {
  return (await get<T>(path, tag, false)) as T;
}

/** Lectura en la que un 404 significa «no existe»: devuelve null. */
export async function apiGetOrNull<T>(path: string, tag: ApiTag): Promise<T | null> {
  return get<T>(path, tag, true);
}

/**
 * Escritura (formularios): sin caché y sin reintento. Devuelve el estado y el cuerpo leído (null si no era JSON);
 * lanza `ApiError` solo si no hubo respuesta.
 */
export async function apiPost(
  path: string,
  payload: unknown,
  headers: Record<string, string> = {},
): Promise<{ status: number; body: unknown }> {
  const { response } = await send(
    "POST",
    path,
    {
      cache: "no-store",
      headers: { accept: "application/json", "content-type": "application/json", ...headers },
      body: JSON.stringify(payload),
    },
    false,
  );
  const body = await readJson(response);
  return { status: response.status, body: body.ok ? body.value : null };
}
