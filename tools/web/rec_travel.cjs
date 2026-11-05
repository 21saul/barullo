// Graba una transición (viaje de cámara) fotograma a fotograma por CDP screencast y registra el estado de la página
// en cada cuadro (clases de main, clip-path de la capa, scroll, rects del héroe y del contenido).
// uso: node rec.cjs <nombre> <W> <H> <ida:/agenda | vuelta:/agenda | link:/agenda> [segundos] [canal]
const { chromium } = require("Z:/home/ddev/www/barullo/node_modules/playwright");
const fs = require("fs"), path = require("path");
const [name, W = "1600", H = "762", what = "ida:/agenda", secs = "6", channel = "chrome"] = process.argv.slice(2);
const [mode, href] = what.split(":");
const OUT = path.join(__dirname, "out"), DIR = path.join(OUT, name);
(async () => {
  fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
  const browser = await chromium.launch({ channel, headless: true, args: ["--autoplay-policy=no-user-gesture-required"] });
  const mobile = +W < 700;
  const ctx = await browser.newContext({ viewport: { width: +W, height: +H }, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
  const page = await ctx.newPage();
  const logs = [];
  page.on("console", (m) => logs.push(`[${m.type()}] ${m.text()}`.slice(0, 300)));
  page.on("pageerror", (e) => logs.push(`[pageerror] ${String(e).slice(0, 300)}`));
  const startUrl = "http://localhost:3001" + (mode === "ida" ? "/" : href);
  await page.goto(startUrl, { waitUntil: "networkidle", timeout: 180000 });
  // calienta el destino (en dev la primera compilación tarda varios segundos)
  const warm = await ctx.newPage();
  await warm.goto("http://localhost:3001" + (mode === "ida" ? href : "/"), { waitUntil: "networkidle", timeout: 180000 }).catch(() => {});
  await warm.close();
  if (mode !== "link") {
    const ok = await page.waitForFunction(() => {
      const vs = Array.from(document.querySelectorAll("video")).filter((x) => (x.getAttribute("src") || "").startsWith("blob:"));
      return vs.length >= 1 && performance.now() > 9000 && vs.every((v) => v.readyState >= 3 && v.buffered.length && v.buffered.end(v.buffered.length - 1) >= v.duration - 0.05);
    }, null, { timeout: 60000, polling: 250 }).then(() => true, () => false);
    console.log("clips enteros antes del clic:", ok);
  }
  await page.waitForTimeout(500);
  // registro de estado por cuadro
  await page.evaluate(() => {
    window.__log = [];
    const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return [Math.round(b.top), Math.round(b.bottom), Math.round(b.left), Math.round(b.right)]; };
    const tick = () => {
      const main = document.getElementById("contenido");
      const ov = Array.from(document.querySelectorAll('body > div[aria-hidden="true"].fixed.z-30')).find((d) => getComputedStyle(d).opacity !== "0") || document.querySelector('body > div[aria-hidden="true"].fixed.z-30');
      const v = ov && ov.querySelector("video");
      const kids = main ? Array.from(main.children).filter((k) => k.tagName !== "SCRIPT") : [];
      window.__log.push({
        t: performance.now() / 1000,
        path: location.pathname,
        cls: main ? main.className : "",
        sy: Math.round(scrollY),
        dh: document.documentElement.scrollHeight,
        ov: ov ? [getComputedStyle(ov.firstElementChild || ov).clipPath, getComputedStyle(ov).opacity] : null,
        vt: v ? +v.currentTime.toFixed(3) : null,
        kids: kids.slice(0, 4).map((k) => [k.tagName.toLowerCase(), r(k), getComputedStyle(k).opacity]),
        hero: r(document.querySelector("main > section")),
        header: r(document.querySelector("header")),
      });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const cdp = await ctx.newCDPSession(page);
  const frames = [];
  cdp.on("Page.screencastFrame", (f) => { frames.push({ t: f.metadata.timestamp, data: f.data }); cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {}); });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 90, everyNthFrame: 1, maxWidth: +W, maxHeight: +H });
  await page.waitForTimeout(500);
  const t0 = await page.evaluate(({ href, mode }) => {
    let a;
    if (mode === "vuelta") a = document.querySelector('header a[href="/"], header a[href="/gl"], header a[href="/en"]');
    else if (mode === "ida") a = Array.from(document.querySelectorAll(`[data-riad-stage] a[href="${href}"]`)).find((x) => x.getClientRects().length);
    else a = Array.from(document.querySelectorAll(`header nav a[href="${href}"]`)).find((x) => x.getClientRects().length);
    window.__t0 = performance.now() / 1000;
    if (a) a.click(); else window.__nolink = true;
    return [Date.now() / 1000, window.__t0];
  }, { href, mode });
  await page.waitForTimeout(+secs * 1000);
  await cdp.send("Page.stopScreencast");
  const log = await page.evaluate(() => ({ log: window.__log, t0: window.__t0, nolink: !!window.__nolink, path: location.pathname }));
  await browser.close();
  // fotogramas y tiempos relativos al clic
  const times = frames.map((f) => +(f.t - t0[0]).toFixed(3));
  frames.forEach((f, i) => fs.writeFileSync(path.join(DIR, `f_${String(i).padStart(4, "0")}.jpg`), Buffer.from(f.data, "base64")));
  fs.writeFileSync(path.join(DIR, "times.json"), JSON.stringify(times));
  const states = log.log.map((s) => ({ ...s, t: +(s.t - log.t0).toFixed(3) }));
  fs.writeFileSync(path.join(DIR, "states.json"), JSON.stringify(states));
  // resumen legible: un estado cada ~100 ms y en cada cambio de ruta/clase
  let last = "";
  const lines = [];
  for (const s of states) {
    const key = s.path + "|" + s.cls + "|" + s.sy;
    if (key !== last || Math.round(s.t * 10) !== Math.round((lines.at(-1)?.t ?? -1) * 10)) {
      lines.push({ t: s.t, line: `${s.t.toFixed(3).padStart(7)}  ${s.path.padEnd(10)} main=[${s.cls}] sy=${s.sy} dh=${s.dh} hero=${JSON.stringify(s.hero)} kid2=${JSON.stringify(s.kids[1])} ov=${s.ov ? s.ov[0].replace(/px/g, "") + " o=" + s.ov[1] : "-"} vt=${s.vt}` });
      last = key;
    }
  }
  fs.writeFileSync(path.join(DIR, "states.txt"), lines.map((l) => l.line).join("\n"));
  fs.writeFileSync(path.join(DIR, "console.txt"), logs.join("\n"));
  console.log(logs.filter((l) => /error|warn/i.test(l)).slice(0, 8).join("\n"));
  console.log(`${name}: ${frames.length} cuadros en ${(frames.at(-1).t - frames[0].t).toFixed(2)} s; sin enlace=${log.nolink}; ruta final ${log.path}; estados ${states.length}`);
})();
