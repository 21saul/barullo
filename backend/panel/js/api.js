// El cliente de la API de administración y la sesión del panel.
//   await api.get("/events", { query: { period: "upcoming" } })
//   await api.patch(`/events/${id}`, { title })
//   await api.upload("/media", { kind: "foto", eventId, file }, { onProgress })
// Todas las rutas cuelgan de /api/v1/admin. Un fallo lanza siempre un ApiError con un mensaje que se puede enseñar.

const ADMIN = "/api/v1/admin";
const STORAGE_KEY = "barullo.panel.sesion";

const NO_CONNECTION = "No hay conexión con el servidor. Comprueba la conexión y vuelve a intentarlo.";
const UNEXPECTED = "Algo ha fallado en el servidor. Vuelve a intentarlo en un momento.";
const SESSION_EXPIRED = "La sesión ha caducado. Vuelve a entrar.";

/** Un fallo de la API. `fields` es `{ campo: [mensajes] }` cuando el servidor señala campos concretos. */
export class ApiError extends Error {
  constructor(status, code, message, fields) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fields = fields ?? null;
  }
}

// ───────────────────────────────────────── Sesión ─────────────────────────────────────────

function readStoredSession() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (stored === null || typeof stored.token !== "string" || typeof stored.user !== "object") return null;
    if (typeof stored.expiresAt === "string" && Date.parse(stored.expiresAt) <= Date.now()) return null;
    return stored;
  } catch {
    return null;
  }
}

let session = readStoredSession();
const sessionListeners = new Set();

/** La sesión abierta, `{ token, expiresAt, user: { id, email, name, role } }`, o null. */
export function getSession() {
  return session;
}

/** Si quien ha entrado tiene el rol `admin` (borra del buzón y exporta suscriptores). */
export function isAdmin() {
  return session !== null && session.user.role === "admin";
}

function setSession(value, reason) {
  session = value;
  try {
    if (value === null) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Sin almacenamiento (modo privado estricto): la sesión dura lo que dure la pestaña.
  }
  for (const listener of sessionListeners) listener(session, reason);
}

/** Avisa cuando se entra o se sale. `reason` es "expired" si la sesión dejó de valer. */
export function onSessionChange(listener) {
  sessionListeners.add(listener);
  return () => sessionListeners.delete(listener);
}

// ──────────────────────────────────────── Peticiones ──────────────────────────────────────

function buildUrl(path, query) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined || value === null || value === "") continue;
    params.set(key, typeof value === "boolean" ? (value ? "1" : "0") : String(value));
  }
  const search = params.toString();
  return `${ADMIN}${path}${search === "" ? "" : `?${search}`}`;
}

function errorFrom(status, payload) {
  const error = payload !== null && typeof payload === "object" ? payload.error : undefined;
  if (error !== undefined && typeof error.message === "string") {
    return new ApiError(status, error.code ?? "error", error.message, error.fields);
  }
  return new ApiError(status, "error", UNEXPECTED);
}

/** Una sesión que el servidor ya no acepta se cierra aquí, y el panel vuelve a la pantalla de entrada. */
function handleUnauthorized(path) {
  if (path !== "/auth/login" && session !== null) setSession(null, "expired");
}

async function request(method, path, options = {}) {
  const headers = { accept: "application/json" };
  if (session !== null) headers.authorization = `Bearer ${session.token}`;
  const init = { method, headers, cache: "no-store", signal: options.signal };
  if (options.body !== undefined) {
    headers["content-type"] = "application/json";
    init.body = JSON.stringify(options.body);
  }

  let response;
  try {
    response = await fetch(buildUrl(path, options.query), init);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError(0, "network", NO_CONNECTION);
  }
  if (response.status === 204) return null;

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (response.ok) return payload;
  if (response.status === 401) {
    handleUnauthorized(path);
    if (path !== "/auth/login") throw new ApiError(401, "unauthorized", SESSION_EXPIRED);
  }
  throw errorFrom(response.status, payload);
}

/**
 * Sube un fichero con `multipart/form-data`. `fields` lleva los campos de texto y el fichero (`file`); lo vacío no se
 * manda. `onProgress(fracción)` avisa del avance de 0 a 1 (solo de la subida: después el servidor trata la imagen).
 */
function upload(path, fields, options = {}) {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    for (const [key, value] of Object.entries(fields)) {
      if (value === undefined || value === null || value === "") continue;
      if (value instanceof Blob) form.append(key, value, value.name ?? "imagen");
      else form.append(key, String(value));
    }
    const xhr = new XMLHttpRequest();
    xhr.open("POST", buildUrl(path));
    xhr.responseType = "json";
    xhr.setRequestHeader("accept", "application/json");
    if (session !== null) xhr.setRequestHeader("authorization", `Bearer ${session.token}`);
    if (typeof options.onProgress === "function") {
      xhr.upload.addEventListener("progress", (event) => {
        if (event.lengthComputable) options.onProgress(event.loaded / event.total);
      });
    }
    xhr.addEventListener("load", () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(xhr.response);
        return;
      }
      if (xhr.status === 401) {
        handleUnauthorized(path);
        reject(new ApiError(401, "unauthorized", SESSION_EXPIRED));
        return;
      }
      reject(errorFrom(xhr.status, xhr.response));
    });
    xhr.addEventListener("error", () => reject(new ApiError(0, "network", NO_CONNECTION)));
    xhr.addEventListener("abort", () => reject(new DOMException("Subida cancelada", "AbortError")));
    options.signal?.addEventListener("abort", () => xhr.abort());
    xhr.send(form);
  });
}

/** Descarga un fichero de la API (un CSV) y lo guarda con ese nombre. */
async function download(path, query, filename) {
  let response;
  try {
    response = await fetch(buildUrl(path, query), {
      headers: session === null ? {} : { authorization: `Bearer ${session.token}` },
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, "network", NO_CONNECTION);
  }
  if (!response.ok) {
    if (response.status === 401) handleUnauthorized(path);
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    throw errorFrom(response.status, payload);
  }
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const api = {
  get: (path, options) => request("GET", path, options),
  post: (path, body, options) => request("POST", path, { ...options, body }),
  put: (path, body, options) => request("PUT", path, { ...options, body }),
  patch: (path, body, options) => request("PATCH", path, { ...options, body }),
  del: (path, options) => request("DELETE", path, options),
  upload,
  download,
};

/**
 * Todas las páginas de un listado paginado, una detrás de otra (hasta `max` elementos). Para listas que el panel
 * enseña enteras: noches, artistas, salas.
 */
export async function getAll(path, query = {}, max = 1000) {
  const items = [];
  for (let page = 1; items.length < max; page += 1) {
    const result = await api.get(path, { query: { ...query, page, pageSize: 100 } });
    items.push(...result.items);
    if (result.total === undefined || items.length >= result.total || result.items.length === 0) break;
  }
  return items;
}

// ───────────────────────────────────────── Acceso ─────────────────────────────────────────

/** Entra con el nombre de usuario (o el correo, si lleva «@») y la contraseña. */
export async function login(identifier, password) {
  const name = identifier.trim();
  const body = name.includes("@") ? { email: name, password } : { username: name, password };
  const result = await api.post("/auth/login", body);
  setSession({ token: result.token, expiresAt: result.expiresAt, user: result.user }, "login");
  return result.user;
}

/** Cierra la sesión en el servidor (si se puede) y en este navegador. */
export async function logout() {
  try {
    await api.post("/auth/logout");
  } catch {
    // Sin conexión o con la sesión ya caducada: se cierra aquí igualmente.
  }
  setSession(null, "logout");
}

/** Comprueba con el servidor que la sesión guardada sigue valiendo. Si no, la cierra y devuelve false. */
export async function verifySession() {
  if (session === null) return false;
  try {
    const result = await api.get("/auth/me");
    setSession({ ...session, user: result.user, expiresAt: result.expiresAt }, "refresh");
    return true;
  } catch (error) {
    // Sin conexión no se echa a nadie: se sigue con lo guardado y cada pantalla dirá que no hay conexión.
    return error instanceof ApiError && error.status === 0 && session !== null;
  }
}

// ──────────────────────────────────────── Imágenes ────────────────────────────────────────

/**
 * La dirección con la que el panel enseña una imagen de la API. La API da `src` absoluta, con el dominio público;
 * el panel se sirve desde el mismo servicio que /uploads/, así que usa solo la ruta: funciona igual abierto desde
 * otro dominio o desde un móvil de la misma red.
 */
export function mediaSrc(media) {
  if (media === null || media === undefined) return "";
  const src = typeof media === "string" ? media : media.src;
  try {
    const url = new URL(src, location.origin);
    return url.pathname.startsWith("/uploads/") ? url.pathname : src;
  } catch {
    return src;
  }
}

/**
 * La dirección de la miniatura de una imagen (480 px de lado largo, en WebP): la misma ruta, en /thumbs/. Para
 * rejillas y filas, donde la imagen entera pesaría de más; para verla en grande, `mediaSrc`.
 */
export function thumbSrc(media) {
  const src = mediaSrc(media);
  return src.startsWith("/uploads/") ? `/thumbs/${src.slice("/uploads/".length)}` : src;
}

// ─────────────────────────────── Datos de referencia (GET /meta) ──────────────────────────

let metaPromise = null;

/** Las listas fijas, el registro de bloques, los límites de texto y la zona horaria. Se pide una vez por sesión. */
export function getMeta() {
  metaPromise ??= api.get("/meta").catch((error) => {
    metaPromise = null;
    throw error;
  });
  return metaPromise;
}

onSessionChange((current) => {
  if (current === null) metaPromise = null;
});
