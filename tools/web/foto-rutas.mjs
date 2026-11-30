// Foto del HTML que sirve la web, ruta a ruta, para comparar antes y después de un cambio.
// Uso: node tools/web/foto-rutas.mjs <base-url> <carpeta-de-salida>   (con la web servida: next build && next start)
// Guarda, por ruta, el texto visible, la cabecera (título, metas, canonical), los JSON-LD, las imágenes y los enlaces.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const [base, outDir] = process.argv.slice(2);
if (!base || !outDir) {
  console.error("Uso: node tools/web/foto-rutas.mjs <base-url> <carpeta-de-salida>");
  process.exit(2);
}

const decode = (s) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ");

/** La URL de origen de una imagen: deshace /_next/image y quita el dominio de la API. */
function imageKey(src) {
  let url = decode(src);
  const m = url.match(/\/_next\/image\?url=([^&]+)/);
  if (m) url = decodeURIComponent(m[1]);
  return url;
}

function attrs(tag) {
  const out = {};
  for (const m of tag.matchAll(/([a-zA-Z:-]+)="([^"]*)"/g)) out[m[1]] = decode(m[2]);
  return out;
}

function snapshot(html) {
  const jsonLd = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => {
    try {
      return JSON.parse(m[1]);
    } catch {
      return m[1];
    }
  });
  const headHtml = (html.match(/<head[^>]*>([\s\S]*?)<\/head>/) ?? [, ""])[1];
  // Next mete parte de la cabecera en el cuerpo al transmitir: se buscan las metas en todo el documento.
  const title = decode((html.match(/<title[^>]*>([\s\S]*?)<\/title>/) ?? [, ""])[1]);
  const metas = [...html.matchAll(/<meta\s[^>]*>/g)]
    .map((m) => attrs(m[0]))
    .filter((a) => a.name || a.property)
    .map((a) => `${a.name ?? a.property}=${a.content ?? ""}`)
    .filter((line) => !line.startsWith("next-size-adjust"))
    .sort();
  const links = [...html.matchAll(/<link\s[^>]*>/g)]
    .map((m) => attrs(m[0]))
    .filter((a) => a.rel === "canonical" || a.rel === "alternate")
    .map((a) => `${a.rel}=${a.href}`)
    .sort();

  let body = html.replace(/<head[^>]*>[\s\S]*?<\/head>/, "");
  body = body.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<style[\s\S]*?<\/style>/g, "");
  body = body.replace(/<template[\s\S]*?<\/template>/g, "");
  const images = [...body.matchAll(/<img\s[^>]*>/g)].map((m) => {
    const a = attrs(m[0]);
    return {
      src: imageKey(a.src ?? ""),
      alt: a.alt ?? "",
      width: a.width ?? null,
      height: a.height ?? null,
      style: (a.style ?? "").replace(/\s+/g, ""),
    };
  });
  const anchors = [...body.matchAll(/<a\s[^>]*>/g)].map((m) => attrs(m[0]).href ?? "").filter(Boolean);
  const forms = [...body.matchAll(/<(input|select|textarea|option)\s[^>]*>/g)].map((m) => {
    const a = attrs(m[0]);
    return `${m[1]}:${a.name ?? ""}:${a.type ?? ""}:${a.value ?? ""}`;
  });
  const text = decode(body.replace(/<[^>]+>/g, "\n"))
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  return { title, metas, links, jsonLd, images, anchors, forms, text, headBytes: headHtml.length };
}

async function get(route) {
  const res = await fetch(new URL(route, base), { redirect: "manual" });
  const body = await res.text();
  return { status: res.status, type: res.headers.get("content-type") ?? "", location: res.headers.get("location"), body };
}

const fileOf = (route) => (route === "/" ? "_home" : route.replace(/^\//, "").replace(/[/?#]/g, "__")) + ".json";

await mkdir(outDir, { recursive: true });

// Las rutas salen del propio sitemap, más las que no están en él.
const sitemap = await get("/sitemap.xml");
const fromSitemap = [...sitemap.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
const eventSlugs = fromSitemap.filter((p) => p.startsWith("/eventos/")).map((p) => p.split("/")[2]);
const extra = [
  "/links",
  "/legal/aviso-legal",
  "/legal/privacidad",
  "/legal/cookies",
  "/legal/admision",
  "/legal/creditos",
  "/esta-ruta-no-existe",
  "/eventos/no-existe",
  "/galeria/no-existe",
  "/agenda/1999-01",
  "/reservas",
  "/robots.txt",
  "/sitemap.xml",
  ...eventSlugs.slice(0, 3).map((slug) => `/eventos/${slug}/ics`),
];
const routes = [...new Set([...fromSitemap, ...extra])].sort();

const index = [];
for (const route of routes) {
  const res = await get(route);
  const isHtml = res.type.includes("text/html");
  const data = {
    route,
    status: res.status,
    type: res.type.split(";")[0],
    location: res.location,
    ...(isHtml ? snapshot(res.body) : { raw: res.body }),
  };
  await writeFile(path.join(outDir, fileOf(route)), JSON.stringify(data, null, 1), "utf8");
  index.push(`${res.status} ${route}`);
}
await writeFile(path.join(outDir, "_index.txt"), index.join("\n") + "\n", "utf8");
console.log(`${routes.length} rutas guardadas en ${outDir}`);
