// Fluidez y cargas de la web, página a página: LCP, CLS, tareas largas (TBT aproximado), bytes por tipo, cuadros
// perdidos con la página quieta (animaciones) y durante un scroll de arriba abajo. Escribe un JSON y una tabla.
//
//   node tools/web/fluidez.cjs <base> <salida> [--headed] [--mobile] ruta1 ruta2 ...
//   p. ej.  node tools/web/fluidez.cjs http://localhost:3001 C:/Users/Veintiuno/barullo-render/web/fluidez-dev / /agenda /club
//
// Con `--headed` abre un Chrome con ventana (GPU de verdad: los cuadros son los reales; sin ventana, Chrome compone
// por software y los cuadros salen peores de lo que son). Sin GPU, LCP, CLS, tareas largas y bytes siguen valiendo.
const { chromium } = require(require("path").join(__dirname, "..", "..", "node_modules", "playwright"));
const fs = require("fs"), path = require("path");
const args = process.argv.slice(2);
const headed = args.includes("--headed"), mobile = args.includes("--mobile");
const [base, outDir, ...routes] = args.filter((a) => !a.startsWith("--"));
const W = mobile ? 390 : 1600, H = mobile ? 844 : 762;

const pct = (arr, p) => { if (!arr.length) return 0; const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch({ channel: "chrome", headless: !headed, args: headed ? ["--window-position=0,0", `--window-size=${W + 16},${H + 88}`] : [] });
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
  await ctx.addInitScript(() => {
    const m = (window.__m = { lcp: 0, lcpEl: "", cls: 0, long: [] });
    try {
      new PerformanceObserver((l) => { for (const e of l.getEntries()) { m.lcp = e.startTime; m.lcpEl = (e.element && (e.element.tagName + (e.element.currentSrc ? " " + e.element.currentSrc.split("/").pop() : ""))) || ""; } }).observe({ type: "largest-contentful-paint", buffered: true });
      new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) m.cls += e.value; }).observe({ type: "layout-shift", buffered: true });
      new PerformanceObserver((l) => { for (const e of l.getEntries()) m.long.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: "longtask", buffered: true });
    } catch {}
  });
  const rows = [];
  for (const route of routes) {
    const page = await ctx.newPage();
    const t0 = Date.now();
    try { await page.goto(base + route, { waitUntil: "load", timeout: 120000 }); } catch (e) { console.log(route, "no carga:", String(e).slice(0, 120)); await page.close(); continue; }
    await page.waitForTimeout(2500);
    // Chrome frena requestAnimationFrame a ~1 Hz en una ventana tapada o sin foco: eso sale como «cuadros de 1000 ms»
    // y no es trabajo de la página. Se trae la pestaña al frente y, si aun así sale un cuadro de ≥ 900 ms, se repite la
    // medida una vez y se marca la fila como «tapada» si persiste.
    await page.bringToFront();
    await page.waitForTimeout(300);
    const focus = await page.evaluate(() => ({ visible: document.visibilityState === "visible", focus: document.hasFocus() }));
    // --- cargas ---
    const load = await page.evaluate(() => {
      const nav = performance.getEntriesByType("navigation")[0] || {};
      const res = performance.getEntriesByType("resource");
      const by = {};
      for (const r of res) {
        const u = r.name.split("?")[0];
        const ext = (u.match(/\.([a-z0-9]+)$/i) || [, ""])[1].toLowerCase();
        const kind = r.initiatorType === "script" || ext === "js" || ext === "mjs" ? "js" : r.initiatorType === "css" || ext === "css" ? "css" : /^(avif|webp|jpe?g|png|svg|gif)$/.test(ext) ? "img" : /^(mp4|webm)$/.test(ext) ? "video" : /^(woff2?|ttf)$/.test(ext) ? "font" : "otro";
        const bytes = r.transferSize || r.encodedBodySize || 0;
        by[kind] = by[kind] || { n: 0, kb: 0 };
        by[kind].n++; by[kind].kb += bytes / 1024;
      }
      const m = window.__m;
      const tbt = m.long.filter(([s]) => s < 8000).reduce((a, [, d]) => a + Math.max(0, d - 50), 0);
      return {
        ttfb: Math.round(nav.responseStart || 0), dcl: Math.round(nav.domContentLoadedEventEnd || 0), load: Math.round(nav.loadEventEnd || 0),
        lcp: Math.round(m.lcp), lcpEl: m.lcpEl, cls: +m.cls.toFixed(3), long: m.long.length, tbt: Math.round(tbt), by, docH: document.documentElement.scrollHeight,
      };
    });
    // --- cuadros con la página quieta (animaciones del héroe) ---
    const measureIdle = () => page.evaluate(() => new Promise((ok) => {
      const d = []; let last = performance.now(); const t0 = last;
      const tick = (t) => { d.push(t - last); last = t; if (t - t0 < 2000) requestAnimationFrame(tick); else ok(d.slice(1)); };
      requestAnimationFrame(tick);
    }));
    const throttled = (d) => d.some((x) => x >= 900);
    let idle = await measureIdle();
    let covered = false;
    if (throttled(idle)) { await page.bringToFront(); await page.waitForTimeout(500); idle = await measureIdle(); covered = throttled(idle); }
    // --- cuadros durante un scroll de arriba abajo (4 s, desde el hilo principal: mide layout y pintado por cuadro) ---
    const measureScroll = () => page.evaluate(() => new Promise((ok) => {
      const h = Math.max(0, document.documentElement.scrollHeight - innerHeight);
      const d = []; const longBefore = window.__m.long.length; let last = performance.now(); const t0 = last; const dur = 4000;
      const tick = (t) => {
        const k = Math.min(1, (t - t0) / dur); const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        window.scrollTo(0, Math.round(h * e)); d.push(t - last); last = t;
        if (k < 1) requestAnimationFrame(tick); else ok({ d: d.slice(1), long: window.__m.long.length - longBefore, h });
      };
      requestAnimationFrame(tick);
    }));
    let scroll = await measureScroll();
    await page.evaluate(() => window.scrollTo(0, 0));
    if (throttled(scroll.d)) { await page.bringToFront(); await page.waitForTimeout(500); scroll = await measureScroll(); await page.evaluate(() => window.scrollTo(0, 0)); covered = covered || throttled(scroll.d); }
    const stat = (d) => ({ fps: +(1000 / (d.reduce((a, b) => a + b, 0) / d.length)).toFixed(1), p95: Math.round(pct(d, 0.95)), max: Math.round(Math.max(...d)), jank: +((d.filter((x) => x > 20).length / d.length) * 100).toFixed(1) });
    const row = { route, ...load, idle: stat(idle), scroll: { ...stat(scroll.d), long: scroll.long, h: scroll.h }, focus, covered, wall: Date.now() - t0 };
    rows.push(row);
    const kb = (k) => (load.by[k] ? Math.round(load.by[k].kb) : 0);
    console.log(`${route.padEnd(30)} LCP ${String(load.lcp).padStart(5)} ms  CLS ${load.cls}  TBT ${String(load.tbt).padStart(4)} ms (${load.long} largas)  js ${kb("js")} kB  img ${kb("img")} kB  video ${kb("video")} kB  | quieta ${row.idle.fps} fps p95 ${row.idle.p95} ms jank ${row.idle.jank}%  | scroll ${row.scroll.fps} fps p95 ${row.scroll.p95} ms max ${row.scroll.max} jank ${row.scroll.jank}% largas ${scroll.long}${covered ? "  ** VENTANA TAPADA: cuadros de ~1 s, medida no válida **" : !focus.visible || !focus.focus ? "  (sin foco al empezar)" : ""}`);
    await page.close();
  }
  await browser.close();
  const tag = `${mobile ? "movil" : "escritorio"}-${headed ? "gpu" : "sin-gpu"}`;
  fs.writeFileSync(path.join(outDir, `fluidez-${tag}.json`), JSON.stringify({ base, when: new Date().toISOString(), viewport: [W, H], headed, rows }, null, 1));
  const md = ["| ruta | LCP ms | CLS | TBT ms | JS kB | img kB | vídeo kB | quieta fps / jank | scroll fps / p95 / jank |", "|---|---:|---:|---:|---:|---:|---:|---|---|",
    ...rows.map((r) => `| ${r.route}${r.covered ? " (ventana tapada, no válida)" : ""} | ${r.lcp} | ${r.cls} | ${r.tbt} | ${r.by.js ? Math.round(r.by.js.kb) : 0} | ${r.by.img ? Math.round(r.by.img.kb) : 0} | ${r.by.video ? Math.round(r.by.video.kb) : 0} | ${r.idle.fps} / ${r.idle.jank}% | ${r.scroll.fps} / ${r.scroll.p95} / ${r.scroll.jank}% |`)];
  fs.writeFileSync(path.join(outDir, `fluidez-${tag}.md`), md.join("\n") + "\n");
  console.log("\n" + md.join("\n"));
})();
