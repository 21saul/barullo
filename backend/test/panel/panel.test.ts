// El panel de administración: cómo se sirven sus ficheros (/admin/) y las reglas que su código tiene que cumplir para
// que la política de contenido lo deje funcionar (nada en línea) y para que un texto nunca se interprete como HTML.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { PANEL_PREFIX, panelContentSecurityPolicy } from "../../src/panel/index.ts";
import { BACKEND_ROOT } from "../../src/paths.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";

const PANEL_DIR = path.join(BACKEND_ROOT, "panel");

type PanelFile = { relative: string; text: string };

function panelFiles(dir: string, extension: string): PanelFile[] {
  const files: PanelFile[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...panelFiles(fullPath, extension));
    else if (entry.name.endsWith(extension)) {
      files.push({ relative: path.relative(PANEL_DIR, fullPath).replaceAll("\\", "/"), text: fs.readFileSync(fullPath, "utf8") });
    }
  }
  return files;
}

/** Líneas de los ficheros que casan con el patrón, como «js/ui.js:12: …». Sin los comentarios de línea entera. */
function linesMatching(files: PanelFile[], pattern: RegExp): string[] {
  const found: string[] = [];
  for (const file of files) {
    file.text.split(/\r?\n/).forEach((line, index) => {
      const code = line.trim();
      if (code.startsWith("//") || code.startsWith("*") || code.startsWith("/*")) return;
      if (pattern.test(line)) found.push(`${file.relative}:${index + 1}: ${code}`);
    });
  }
  return found;
}

describe("panel: cómo se sirve", () => {
  let t: TestApp;

  before(async () => {
    t = await createTestApp({ env: { PUBLIC_BASE_URL: "https://api.barullo.test" } });
  });
  after(async () => {
    await t.close();
  });

  test("/admin redirige a /admin/, para que las direcciones relativas del panel cuelguen de ahí", async () => {
    const response = await t.app.inject({ method: "GET", url: PANEL_PREFIX });
    assert.equal(response.statusCode, 302);
    assert.equal(response.headers.location, "/admin/");
  });

  test("/admin/ sirve la página sin sesión, con su política de contenido, sin caché ciega y sin datos", async () => {
    const response = await t.app.inject({ method: "GET", url: "/admin/" });
    assert.equal(response.statusCode, 200);
    assert.match(String(response.headers["content-type"]), /^text\/html/);
    assert.equal(response.headers["cache-control"], "no-cache");
    assert.equal(response.headers["x-content-type-options"], "nosniff");
    assert.equal(response.headers["content-security-policy"], panelContentSecurityPolicy("https://api.barullo.test"));
    assert.match(response.body, /<script type="module" src="js\/main\.js"><\/script>/);
    assert.ok(response.headers.etag !== undefined, "lleva ETag para que el navegador pregunte si ha cambiado");
  });

  test("sirve los estilos, los módulos, el icono y el manifiesto con su tipo y la misma política", async () => {
    const expected: Record<string, RegExp> = {
      "/admin/css/panel.css": /^text\/css/,
      "/admin/js/main.js": /javascript/,
      "/admin/js/screens/events.js": /javascript/,
      "/admin/icon.svg": /^image\/svg\+xml/,
      "/admin/manifest.webmanifest": /^application\/manifest\+json/,
    };
    for (const [url, type] of Object.entries(expected)) {
      const response = await t.app.inject({ method: "GET", url });
      assert.equal(response.statusCode, 200, url);
      assert.match(String(response.headers["content-type"]), type, url);
      assert.equal(response.headers["cache-control"], "no-cache", url);
      assert.equal(response.headers["content-security-policy"], panelContentSecurityPolicy("https://api.barullo.test"), url);
    }
  });

  test("con el ETag que ya tiene el navegador responde 304 sin cuerpo", async () => {
    const first = await t.app.inject({ method: "GET", url: "/admin/js/main.js" });
    const again = await t.app.inject({ method: "GET", url: "/admin/js/main.js", headers: { "if-none-match": String(first.headers.etag) } });
    assert.equal(again.statusCode, 304);
    assert.equal(again.body, "");
  });

  test("lo que no existe da el 404 común; no hay listado de carpetas, ni ficheros ocultos, ni salida de la carpeta", async () => {
    const missing = await t.app.inject({ method: "GET", url: "/admin/js/no-existe.js" });
    assert.equal(missing.statusCode, 404);
    assert.equal((missing.json() as { error: { code: string } }).error.code, "not_found");
    for (const url of ["/admin/js/", "/admin/js", "/admin/.gitkeep", "/admin/..%2fpackage.json", "/admin/%2e%2e/package.json", "/admin/js/../../package.json"]) {
      const response = await t.app.inject({ method: "GET", url });
      assert.ok([400, 403, 404].includes(response.statusCode), `${url} → ${response.statusCode}`);
      assert.doesNotMatch(response.body, /barullo-backend/, `${url} no enseña ficheros de fuera`);
    }
  });

  test("el panel no abre nada de la API: sus rutas no están bajo /api/v1/admin y la API sigue pidiendo sesión", async () => {
    assert.ok(!t.app.adminRoutes.some((route) => route.url.startsWith(`${PANEL_PREFIX}/`) || route.url === PANEL_PREFIX));
    const response = await t.app.inject({ method: "GET", url: "/api/v1/admin/events" });
    assert.equal(response.statusCode, 401);
  });

  test("las rutas del panel no salen en el documento OpenAPI", async () => {
    const document = (await t.app.inject({ method: "GET", url: "/docs/json" })).json() as { paths: Record<string, unknown> };
    assert.deepEqual(Object.keys(document.paths).filter((url) => url === PANEL_PREFIX || url.startsWith(`${PANEL_PREFIX}/`)), []);
  });
});

describe("panel: política de contenido", () => {
  test("solo scripts y estilos propios, nada en línea, y las imágenes del origen público, de data: y de blob:", () => {
    const policy = panelContentSecurityPolicy("https://img.barullo.test/");
    const directives = Object.fromEntries(
      policy.split(";").map((directive) => {
        const [name = "", ...values] = directive.trim().split(/\s+/);
        return [name, values.join(" ")];
      }),
    );
    assert.equal(directives["default-src"], "'self'");
    assert.equal(directives["script-src"], "'self'");
    assert.equal(directives["style-src"], "'self'");
    assert.equal(directives["img-src"], "'self' data: blob: https://img.barullo.test");
    assert.equal(directives["connect-src"], "'self'");
    assert.equal(directives["frame-ancestors"], "'none'");
    assert.equal(directives["object-src"], "'none'");
    assert.doesNotMatch(policy, /unsafe-inline|unsafe-eval/);
    assert.doesNotMatch(policy, /upgrade-insecure-requests/, "abierto por http desde la red local tiene que seguir funcionando");
  });
});

describe("panel: reglas de su código", () => {
  const scripts = panelFiles(path.join(PANEL_DIR, "js"), ".js");
  const html = fs.readFileSync(path.join(PANEL_DIR, "index.html"), "utf8");

  test("recorre los módulos del panel", () => {
    assert.ok(scripts.some((file) => file.relative === "js/main.js"));
    assert.ok(scripts.some((file) => file.relative === "js/screens/events.js"));
  });

  test("index.html no lleva scripts, estilos ni manejadores en línea (la política de contenido los bloquearía)", () => {
    assert.doesNotMatch(html, /<script(?![^>]*\ssrc=)[^>]*>/i, "un <script> sin src");
    assert.doesNotMatch(html, /<style[\s>]/i);
    assert.doesNotMatch(html, /\sstyle\s*=/i);
    assert.doesNotMatch(html, /\son[a-z]+\s*=/i);
    assert.doesNotMatch(html, /https?:\/\//i, "no carga nada de fuera");
  });

  test("ningún módulo escribe HTML a partir de texto ni evalúa código: todo se pinta con nodos", () => {
    const unsafe = /\.innerHTML\b|\.outerHTML\s*=|insertAdjacentHTML|document\.write|\beval\s*\(|new Function\s*\(/;
    assert.deepEqual(linesMatching(scripts, unsafe), []);
  });

  test("ningún módulo pone estilos como atributo ni carga nada de otro origen", () => {
    assert.deepEqual(linesMatching(scripts, /setAttribute\(\s*["']style["']|\.cssText\b/), []);
    assert.deepEqual(linesMatching(scripts, /\bimport\s*\(?\s*["']https?:|from\s+["']https?:/), []);
  });

  /** Los nombres que exporta un módulo: `export function x`, `export const x`, `export class x`. */
  function exportsOf(file: PanelFile): Set<string> {
    return new Set([...file.text.matchAll(/^export\s+(?:async\s+)?(?:function\*?|const|let|class)\s+([A-Za-z_$][\w$]*)/gm)].map((match) => match[1] ?? ""));
  }

  function resolveImport(from: PanelFile, specifier: string): PanelFile | undefined {
    const target = path.posix.join(path.posix.dirname(from.relative), specifier);
    return scripts.find((file) => file.relative === target);
  }

  test("todo lo que un módulo importa existe: el fichero y cada nombre", () => {
    const problems: string[] = [];
    for (const file of scripts) {
      for (const match of file.text.matchAll(/^import\s+(?:\{([^}]*)\}\s+from\s+)?["'](\.{1,2}\/[^"']+)["'];?$/gm)) {
        const specifier = match[2] ?? "";
        const target = resolveImport(file, specifier);
        if (target === undefined) {
          problems.push(`${file.relative}: importa ${specifier}, que no existe`);
          continue;
        }
        const available = exportsOf(target);
        const names = (match[1] ?? "")
          .split(",")
          .map((name) => name.trim().split(/\s+as\s+/)[0] ?? "")
          .filter((name) => name !== "");
        for (const name of names) {
          if (!available.has(name)) problems.push(`${file.relative}: importa «${name}» de ${specifier}, que no lo exporta`);
        }
      }
    }
    assert.deepEqual(problems, []);
  });

  test("cada ruta de la tabla de main.js carga un módulo que existe y que exporta su pantalla", () => {
    const main = scripts.find((file) => file.relative === "js/main.js");
    assert.ok(main !== undefined);
    const aliases = new Map(
      [...main.text.matchAll(/^const (\w+) = \(\) => import\("(\.\/[^"]+)"\);$/gm)].map((match) => [match[1] ?? "", match[2] ?? ""]),
    );
    const routes = [...main.text.matchAll(/\{ path: "([^"]+)",.*?load: (?:\(\) => import\("([^"]+)"\)|(\w+)), view: "(\w+)" \}/g)];
    assert.ok(routes.length >= 20, `solo se han reconocido ${routes.length} rutas: ¿ha cambiado la forma de la tabla?`);
    const problems: string[] = [];
    for (const [, routePath = "", inline, alias = "", view = ""] of routes) {
      const specifier = inline ?? aliases.get(alias);
      const target = specifier === undefined ? undefined : resolveImport(main, specifier);
      if (target === undefined) problems.push(`${routePath}: su módulo (${specifier ?? alias}) no existe`);
      else if (!exportsOf(target).has(view)) problems.push(`${routePath}: ${target.relative} no exporta «${view}»`);
    }
    assert.deepEqual(problems, []);
  });

  test("las comprobaciones detectan una infracción", () => {
    const fake: PanelFile[] = [
      { relative: "js/x.js", text: 'el.innerHTML = texto;\n// el.innerHTML en un comentario no cuenta\nel.setAttribute("style", "color:red");' },
    ];
    assert.deepEqual(linesMatching(fake, /\.innerHTML\b/), ["js/x.js:1: el.innerHTML = texto;"]);
    assert.equal(linesMatching(fake, /setAttribute\(\s*["']style["']/).length, 1);
  });
});
