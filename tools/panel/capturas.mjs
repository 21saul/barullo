// Repaso visual del panel: entra y captura cada ruta en móvil (390 × 844) y en escritorio (1440 × 900), y avisa de
// errores de consola, respuestas 4xx/5xx, pantallas que no terminan de cargar y desbordes a lo ancho.
//
//   node tools/panel/capturas.mjs <carpeta de salida> inicio noches noches/nueva fotos buzon web web/club …
//
// Las rutas van sin «#/» (Git Bash convierte lo que empieza por «/»). Variables: BASE (http://127.0.0.1:4000),
// ONLY=mobile|desktop, FULL=1 (la página entera, no solo lo que cabe en pantalla).
import fs from "node:fs";
import path from "node:path";
import { VIEWPORTS, goTo, login, open } from "./comun.mjs";

const TODAS = [
  "inicio",
  "noches",
  "noches/nueva",
  "fotos",
  "buzon",
  "buzon/propuestas",
  "buzon/suscriptores",
  "artistas",
  "artistas/nuevo",
  "salas",
  "salas/nueva",
  "web",
  "web/club",
  "web/horario",
  "web/redes",
  "web/menus",
  "web/paginas",
  "web/paginas/home",
  "web/preguntas",
  "web/legales",
  "imagenes",
  "cuenta",
];

(async () => {
  const [outDir, ...asked] = process.argv.slice(2);
  if (outDir === undefined) {
    console.error("Uso: node tools/panel/capturas.mjs <carpeta de salida> [rutas…]   (sin rutas, todas las pantallas)");
    process.exit(1);
  }
  const routes = asked.length > 0 ? asked : TODAS;
  fs.mkdirSync(outDir, { recursive: true });
  const all = [];

  for (const mode of Object.keys(VIEWPORTS)) {
    if (process.env.ONLY && process.env.ONLY !== mode) continue;
    const { page, problems, close } = await open(mode);
    await login(page);
    for (const route of routes) {
      await goTo(page, route).catch(() => problems.push(`[${mode}] ${route}: sigue cargando a los 15 s`));
      await page.waitForTimeout(400);
      const name = `${route.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "")}-${mode}.png`;
      await page.screenshot({ path: path.join(outDir, name), fullPage: process.env.FULL === "1" });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (overflow > 1) problems.push(`[${mode}] ${route}: desborda ${overflow} px a lo ancho`);
      if (await page.locator(".outlet .empty-icon.is-error").count()) problems.push(`[${mode}] ${route}: la pantalla enseña un error`);
      console.log(`${mode} ${route} → ${name}`);
    }
    await close();
    all.push(...problems);
  }
  console.log(all.length === 0 ? "SIN PROBLEMAS" : `PROBLEMAS:\n${all.join("\n")}`);
  process.exit(all.length === 0 ? 0 : 1);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
