// Lo que comparten las herramientas del panel: las credenciales (nunca escritas aquí), el navegador, la entrada y la
// lista de problemas que se van viendo (errores de consola, respuestas 4xx/5xx, peticiones fallidas).
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

export const REPO = path.resolve(import.meta.dirname, "..", "..");
export const BASE = (process.env.BASE ?? "http://127.0.0.1:4000").replace(/\/+$/, "");

export const VIEWPORTS = {
  mobile: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  desktop: { viewport: { width: 1440, height: 900 } },
};

/** Las variables de backend/.env (sin comillas ni sustituciones: son líneas CLAVE=valor). */
function readBackendEnv() {
  const file = path.join(REPO, "backend", ".env");
  if (!fs.existsSync(file)) return {};
  const values = {};
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = /^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (match !== null && match[2] !== "") values[match[1]] = match[2];
  }
  return values;
}

/**
 * Con quién se entra: PANEL_USER y PANEL_PASSWORD si están en el entorno; si no, el primer usuario de backend/.env
 * (ADMIN_USERNAME o ADMIN_EMAIL, y ADMIN_PASSWORD).
 */
export function credentials() {
  const env = readBackendEnv();
  const user = process.env.PANEL_USER ?? env.ADMIN_USERNAME ?? env.ADMIN_EMAIL;
  const password = process.env.PANEL_PASSWORD ?? env.ADMIN_PASSWORD;
  if (!user || !password) {
    throw new Error(
      "No sé con qué usuario entrar. Pon PANEL_USER y PANEL_PASSWORD en el entorno, o ADMIN_USERNAME y ADMIN_PASSWORD en backend/.env.",
    );
  }
  return { user, password };
}

/**
 * Abre el Chrome del sistema con ese tamaño ("mobile" o "desktop") y devuelve la página, la lista de problemas y
 * cómo cerrarlo. `ignore` son expresiones regulares de problemas que la herramienta provoca a propósito.
 */
export async function open(mode, options = {}) {
  const browser = await chromium.launch({ channel: "chrome" });
  const context = await browser.newContext(VIEWPORTS[mode] ?? VIEWPORTS.mobile);
  const page = await context.newPage();
  const problems = [];
  const note = (text) => {
    if (!(options.ignore ?? []).some((pattern) => pattern.test(text))) problems.push(`[${mode}] ${text}`);
  };
  page.on("console", (message) => {
    if (message.type() === "error" || message.type() === "warning") note(`${message.type()} de consola: ${message.text()}`);
  });
  page.on("pageerror", (error) => note(`error de página: ${error.message}`));
  page.on("requestfailed", (request) => note(`petición fallida: ${request.url()} ${request.failure()?.errorText ?? ""}`));
  page.on("response", (response) => {
    if (response.status() >= 400) note(`${response.status()} ${response.request().method()} ${response.url()}`);
  });
  const tap = (selector) => (mode === "mobile" ? page.tap(selector) : page.click(selector));
  return { page, problems, tap, close: () => browser.close() };
}

/** Entra en el panel y espera al armazón. */
export async function login(page) {
  const { user, password } = credentials();
  await page.goto(`${BASE}/admin/`);
  await page.fill("#login-user", user);
  await page.fill("#login-password", password);
  await page.click("button[type=submit]");
  await page.waitForSelector(".shell");
}

/** Va a una ruta del panel («noches/12»; «inicio» es la portada) y espera a que termine de cargar. */
export async function goTo(page, route) {
  await page.goto(`${BASE}/admin/#/${route === "inicio" ? "" : route}`);
  await page.waitForFunction(() => !document.querySelector(".outlet .loading"), null, { timeout: 15000 });
}

/** El token de la sesión abierta en la página, para comprobar por la API lo que se ha guardado. */
export async function api(page) {
  const token = await page.evaluate(() => JSON.parse(localStorage.getItem("barullo.panel.sesion")).token);
  const headers = { authorization: `Bearer ${token}` };
  const url = (route) => `${BASE}/api/v1/admin${route}`;
  return {
    get: async (route) => (await page.request.get(url(route), { headers })).json(),
    del: (route) => page.request.delete(url(route), { headers }),
  };
}
