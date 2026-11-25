// Compara dos fotos de la web hechas con foto-rutas.mjs: sirve para comprobar que un cambio de cañerías no cambia lo que se ve.
// Uso: node tools/web/comparar-fotos.mjs <carpeta-a> <carpeta-b> [--max N] [--only ruta]
// Las URL de imagen de la API (http://host/uploads/…) se igualan a las locales (/media/…) antes de comparar.
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const args = process.argv.slice(2);
const [dirA, dirB] = args;
const max = Number(args[args.indexOf("--max") + 1]) || 6;
const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : null;

/** Lo que cambia en cada generación sin que cambie el contenido: sellos de tiempo de sitemap, .ics y JSON-LD. */
const volatile = (s) =>
  s
    .replace(/(<lastmod>)[^<]+/g, "$1T")
    .replace(/(DTSTAMP:)\S+/g, "$1T")
    .replace(/(\$ACTION_KEY:hidden:)\S+/g, "$1K")
    // El número de orden de una acción de servidor y la huella de la imagen OG cambian con cualquier cambio de código.
    .replace(/\$ACTION_(REF_)?\d+/g, "$ACTION_$1N")
    .replace(/(opengraph-image\?)[0-9a-f]+/g, "$1H");

/** El campo trampa de los formularios es nuevo y esperado: no cuenta como diferencia. */
// Tampoco los campos ocultos con los que React codifica una acción de servidor: cambian con la forma de usarla.
const withoutTrap = (lines) => lines.filter((line) => line !== "input:website:text:" && !line.startsWith("input:$ACTION_"));

const normUrl = (s) =>
  typeof s === "string"
    ? volatile(s)
        .replace(/https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/uploads\//g, "/media/")
        .replace(/https?:\/\/(localhost|127\.0\.0\.1):\d+/g, "")
        // Una imagen local se publica con el dominio de la web; una de la API, con el suyo: es la misma imagen.
        .replace(/https:\/\/barulloclub\.com\/media\//g, "/media/")
        // El foco por defecto de la API (centro) es lo mismo que no poner encuadre.
        .replace(/object-position:50%50%;/g, "")
    : s;

function deepNorm(value) {
  if (typeof value === "string") return normUrl(value);
  if (Array.isArray(value)) return value.map(deepNorm);
  if (value && typeof value === "object")
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, k === "validFrom" ? "T" : deepNorm(v)]));
  return value;
}

/** Diferencias entre dos listas de textos, por posición tras alinear con un LCS sencillo. */
function listDiff(a, b) {
  const n = a.length;
  const m = b.length;
  if (n * m > 4_000_000) return a.join("\n") === b.join("\n") ? [] : [`(listas grandes distintas: ${n} frente a ${m})`];
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) out.push(`- ${a[i++]}`);
    else out.push(`+ ${b[j++]}`);
  }
  while (i < n) out.push(`- ${a[i++]}`);
  while (j < m) out.push(`+ ${b[j++]}`);
  return out;
}

const imgLine = (img) => `${normUrl(img.src)} | alt=${img.alt} | ${img.width ?? ""}x${img.height ?? ""} | ${img.style}`;
// El tamaño intrínseco (width/height) puede cambiar al pasar de tablas a medidas reales: se compara aparte.
const imgCore = (img) => `${normUrl(img.src)} | alt=${img.alt} | ${img.style}`;

const files = (await readdir(dirA)).filter((f) => f.endsWith(".json")).sort();
const filesB = new Set((await readdir(dirB)).filter((f) => f.endsWith(".json")));
let different = 0;
let same = 0;
const summary = [];

for (const file of files) {
  if (!filesB.has(file)) {
    console.log(`\n### ${file}: falta en B`);
    different++;
    continue;
  }
  const a = JSON.parse(await readFile(path.join(dirA, file), "utf8"));
  const b = JSON.parse(await readFile(path.join(dirB, file), "utf8"));
  if (only && a.route !== only) continue;
  const diffs = [];
  const section = (name, lines) => {
    if (lines.length === 0) return;
    diffs.push(`  [${name}] ${lines.length} diferencias`);
    for (const line of lines.slice(0, max)) diffs.push(`    ${line.length > 330 ? line.slice(0, 330) + "…" : line}`);
    if (lines.length > max) diffs.push(`    … y ${lines.length - max} más`);
  };
  if (a.status !== b.status) diffs.push(`  [status] ${a.status} → ${b.status}`);
  if ((a.location ?? "") !== (b.location ?? "")) diffs.push(`  [location] ${a.location} → ${b.location}`);
  if ("raw" in a || "raw" in b) {
    section("raw", listDiff(normUrl(a.raw ?? "").split(/\r?\n/), normUrl(b.raw ?? "").split(/\r?\n/)));
  } else {
    if (a.title !== b.title) diffs.push(`  [title] «${a.title}» → «${b.title}»`);
    section("metas", listDiff(a.metas.map(normUrl), b.metas.map(normUrl)));
    section("links", listDiff(a.links.map(normUrl), b.links.map(normUrl)));
    section(
      "jsonLd",
      listDiff(
        JSON.stringify(deepNorm(a.jsonLd), null, 1).split("\n"),
        JSON.stringify(deepNorm(b.jsonLd), null, 1).split("\n"),
      ),
    );
    // El texto se compara sin espacios: que un mismo texto llegue en uno o en tres nodos no es una diferencia.
    const flat = (lines) => lines.join("").replace(/\s+/g, "");
    if (flat(a.text) !== flat(b.text)) section("text", listDiff(a.text, b.text));
    section("images", listDiff(a.images.map(imgCore), b.images.map(imgCore)));
    const sizes = listDiff(a.images.map(imgLine), b.images.map(imgLine));
    if (sizes.length > 0 && listDiff(a.images.map(imgCore), b.images.map(imgCore)).length === 0) section("image-sizes", sizes);
    section("anchors", listDiff(a.anchors.map(normUrl), b.anchors.map(normUrl)));
    section("forms", listDiff(withoutTrap(a.forms.map(volatile)), withoutTrap(b.forms.map(volatile))));
  }
  if (diffs.length > 0) {
    different++;
    summary.push(a.route);
    console.log(`\n### ${a.route}`);
    console.log(diffs.join("\n"));
  } else same++;
}
for (const file of filesB) if (!files.includes(file)) console.log(`\n### ${file}: sobra en B`);
console.log(`\n== ${same} rutas iguales, ${different} con diferencias${different ? ": " + summary.join(", ") : ""}`);
