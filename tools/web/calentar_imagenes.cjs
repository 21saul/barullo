// Calienta la caché del optimizador de imágenes de Next (/_next/image) tras un despliegue o un `next start`:
// pide, en AVIF y en WebP, todas las variantes (srcset) que usan las páginas dadas. Sin esto, el primer visitante de
// cada imagen espera a que sharp la codifique (medido en producción el 05-11-2026: AVIF 0,6-1,4 s por imagen en frío,
// 10-45 ms caliente) y, mientras codifica, hasta el HTML de otras páginas tarda (TTFB de 1,9 s en /eventos-privados).
//
//   node tools/web/calentar_imagenes.cjs <base> ruta1 ruta2 ...
//   p. ej.  node tools/web/calentar_imagenes.cjs http://localhost:3002 / /agenda /club /galeria /contacto /entradas /eventos-privados /links
//
// Las fichas de evento y los álbumes se sacan solos del sitemap si se pasa `--sitemap`.
const [base, ...rest] = process.argv.slice(2);
const routes = rest.filter((r) => !r.startsWith("--"));
const ACCEPTS = ["image/avif,image/webp,*/*", "image/webp,*/*"];

const unescape = (s) => s.replace(/&amp;/g, "&");
function imageUrls(html) {
  const found = new Set();
  const grab = (attr) => {
    const re = new RegExp(`${attr}="([^"]*)"`, "g");
    let m;
    while ((m = re.exec(html))) {
      for (const part of unescape(m[1]).split(",")) {
        const u = part.trim().split(" ")[0];
        if (u.startsWith("/_next/image?")) found.add(u);
      }
    }
  };
  grab("src"); grab("srcSet"); grab("srcset"); grab("imageSrcSet"); grab("imagesrcset");
  return [...found];
}

(async () => {
  let list = [...routes];
  if (rest.includes("--sitemap")) {
    const xml = await (await fetch(base + "/sitemap.xml")).text();
    for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
      const path = new URL(m[1]).pathname;
      if (!list.includes(path)) list.push(path);
    }
  }
  const urls = new Set();
  for (const route of list) {
    try {
      const html = await (await fetch(base + route)).text();
      for (const u of imageUrls(html)) urls.add(u);
    } catch (e) { console.log("no carga", route, String(e).slice(0, 80)); }
  }
  console.log(`${list.length} páginas, ${urls.size} imágenes × ${ACCEPTS.length} formatos`);
  const t0 = Date.now();
  let n = 0, bytes = 0, slow = [];
  const work = [];
  for (const u of urls) for (const accept of ACCEPTS) work.push([u, accept]);
  const worker = async () => {
    while (work.length) {
      const [u, accept] = work.shift();
      const t = Date.now();
      try {
        const r = await fetch(base + u, { headers: { accept } });
        bytes += (await r.arrayBuffer()).byteLength;
        n++;
        const ms = Date.now() - t;
        if (ms > 800) slow.push(`${ms} ms ${decodeURIComponent(u).slice(0, 90)} [${accept.split(",")[0]}]`);
      } catch (e) { console.log("falla", u, String(e).slice(0, 60)); }
    }
  };
  await Promise.all([worker(), worker()]);
  console.log(`${n} variantes calentadas, ${(bytes / 1048576).toFixed(1)} MB, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  if (slow.length) console.log("las más lentas (en frío):\n  " + slow.slice(0, 12).join("\n  "));
})();
