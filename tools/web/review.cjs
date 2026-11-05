// Repaso de la web: para cada ruta y tamaño, captura (pantalla y página entera), errores de consola, peticiones
// fallidas, desbordamiento horizontal, ajuste del héroe a la primera pantalla, h1 y enlaces internos rotos.
// uso: node review.cjs <outDir> ruta1 ruta2 ...
const { chromium } = require("Z:/home/ddev/www/barullo/node_modules/playwright");
const fs = require("fs"), path = require("path");
const [outDir, ...routes] = process.argv.slice(2);
const SIZES = [["1600x762", 1600, 762, false], ["390x844", 390, 844, true]];
const BASE = "http://localhost:3001";
(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const report = [];
  const linkStatus = new Map();
  for (const [tag, W, H, mobile] of SIZES) {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
    for (const route of routes) {
      const page = await ctx.newPage();
      const errors = [], failed = [];
      page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errors.push(`[${m.type()}] ${m.text()}`.slice(0, 240)); });
      page.on("pageerror", (e) => errors.push(`[pageerror] ${String(e).slice(0, 240)}`));
      page.on("response", (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url().replace(BASE, "")}`.slice(0, 200)); });
      const t0 = Date.now();
      let status = 0;
      try {
        const resp = await page.goto(BASE + route, { waitUntil: "networkidle", timeout: 120000 });
        status = resp ? resp.status() : 0;
      } catch (e) { errors.push("[goto] " + String(e).slice(0, 200)); }
      const loadMs = Date.now() - t0;
      await page.waitForTimeout(1500);
      const info = await page.evaluate(() => {
        const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right) }; };
        const hero = document.querySelector("main > section");
        const links = Array.from(document.querySelectorAll("a[href]")).map((a) => a.getAttribute("href")).filter((h) => h && (h.startsWith("/") || h.startsWith("#")));
        const imgsNoAlt = Array.from(document.querySelectorAll("img")).filter((i) => !i.hasAttribute("alt")).length;
        const h1 = Array.from(document.querySelectorAll("h1")).map((h) => h.textContent.trim().slice(0, 60));
        const headings = Array.from(document.querySelectorAll("h1,h2,h3")).map((h) => h.tagName + " " + h.textContent.trim().replace(/\s+/g, " ").slice(0, 50));
        const anchors = new Set(Array.from(document.querySelectorAll("[id]")).map((e) => "#" + e.id));
        const brokenHash = links.filter((h) => h.startsWith("#") && h.length > 1 && !anchors.has(h));
        const big = Array.from(document.querySelectorAll("body *")).filter((e) => { const b = e.getBoundingClientRect(); return b.right > innerWidth + 1 && b.width > 20 && getComputedStyle(e).position !== "fixed"; }).slice(0, 5).map((e) => e.tagName.toLowerCase() + (e.className && typeof e.className === "string" ? "." + e.className.split(" ").slice(0, 3).join(".") : ""));
        return {
          title: document.title, h1, headings: headings.slice(0, 14), hero: r(hero), heroClass: hero ? hero.className.slice(0, 80) : null,
          scrollW: document.documentElement.scrollWidth, innerW: innerWidth, docH: document.documentElement.scrollHeight,
          links: Array.from(new Set(links)), imgsNoAlt, brokenHash, overflowers: big,
          lang: document.documentElement.lang, metaDesc: (document.querySelector('meta[name="description"]') || {}).content || "",
          canonical: (document.querySelector('link[rel="canonical"]') || {}).href || "",
        };
      });
      const slug = (route === "/" ? "home" : route.replace(/^\//, "").replace(/[\/\[\]]/g, "_")) + "_" + tag;
      await page.screenshot({ path: path.join(outDir, slug + "_view.jpg"), type: "jpeg", quality: 80 });
      await page.screenshot({ path: path.join(outDir, slug + "_full.jpg"), type: "jpeg", quality: 70, fullPage: true });
      report.push({ route, tag, status, loadMs, ...info, errors: errors.slice(0, 12), failed: failed.slice(0, 12) });
      for (const h of info.links) if (h.startsWith("/") && !linkStatus.has(h)) linkStatus.set(h, null);
      await page.close();
    }
    await ctx.close();
  }
  // enlaces internos: estado HTTP (una vez)
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  for (const h of linkStatus.keys()) {
    try { const r = await p.goto(BASE + h, { waitUntil: "domcontentloaded", timeout: 60000 }); linkStatus.set(h, r ? r.status() : 0); } catch { linkStatus.set(h, -1); }
  }
  await browser.close();
  const bad = Array.from(linkStatus.entries()).filter(([, s]) => s !== 200);
  fs.writeFileSync(path.join(outDir, "report.json"), JSON.stringify({ pages: report, links: Object.fromEntries(linkStatus) }, null, 1));
  for (const r of report) {
    console.log(`\n## ${r.route} @${r.tag}  HTTP ${r.status} ${r.loadMs} ms  title="${r.title}"  h1=${JSON.stringify(r.h1)}`);
    console.log(`   hero=${JSON.stringify(r.hero)} docH=${r.docH} scrollW=${r.scrollW}/${r.innerW}${r.scrollW > r.innerW ? "  <-- DESBORDA" : ""} imgsSinAlt=${r.imgsNoAlt} hashRotos=${JSON.stringify(r.brokenHash)}`);
    if (r.overflowers.length) console.log("   desbordan: " + r.overflowers.join(", "));
    if (r.errors.length) console.log("   consola: " + r.errors.join(" | "));
    if (r.failed.length) console.log("   fallidas: " + r.failed.join(" | "));
  }
  console.log("\n## enlaces internos no 200: " + (bad.length ? bad.map(([h, s]) => `${h} -> ${s}`).join(", ") : "ninguno"));
})();
