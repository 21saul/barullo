// Un móvil emulado (toque, UA y viewport de Pixel 7 en el Chrome del sistema, o iPhone 14 en WebKit) contra una URL:
// carga, hidratación, vídeos y animaciones de la home, armado de los clips de viaje y un viaje al tocar un punto del riad.
// Uso: MSYS_NO_PATHCONV=1 node movil.cjs <baseURL> <agenda|club|galeria|contacto> [effectiveType simulado] [webkit]
//   WAIT=domcontentloaded para no esperar al evento load. Pensado para ver la web por un túnel (cloudflared) como un móvil.
const pw = (() => { try { return require('playwright'); } catch { return require('C:/DEV/barullo/node_modules/playwright'); } })();
const [base, spot = 'agenda', ect = '', engine = 'chromium'] = process.argv.slice(2);
(async () => {
  const browser = await pw[engine].launch({ headless: true, channel: engine === 'chromium' ? 'chrome' : undefined });
  const dev = engine === 'webkit' ? pw.devices['iPhone 14'] : pw.devices['Pixel 7'];
  const ctx = await browser.newContext({ ...dev, ignoreHTTPSErrors: true });
  if (ect) await ctx.addInitScript((e) => { Object.defineProperty(navigator, 'connection', { get: () => ({ saveData: false, effectiveType: e, downlink: 1.4, rtt: 400 }) }); }, ect);
  const page = await ctx.newPage();
  const errors = [], failed = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text().slice(0, 200)); });
  page.on('requestfailed', (r) => failed.push(r.url().slice(-80) + ' ' + (r.failure() || {}).errorText));
  page.on('response', (r) => { if (r.status() >= 400) failed.push(r.status() + ' ' + r.url().slice(-80)); });
  const t0 = Date.now();
  await page.goto(base + '/', { waitUntil: process.env.WAIT || 'load', timeout: 120000 }).catch((e) => console.log('goto:', String(e.message).split(String.fromCharCode(10))[0]));
  console.log('load:', Date.now() - t0, 'ms');
  const layer = await page.waitForSelector('[data-travel-layer]', { timeout: 60000 }).then(() => true).catch(() => false);
  console.log('hidratado (capa de viaje montada):', layer, 'a los', Date.now() - t0, 'ms');
  console.log('connection:', await page.evaluate(() => JSON.stringify(navigator.connection ? { saveData: navigator.connection.saveData, effectiveType: navigator.connection.effectiveType } : null)));
  console.log('reduced motion:', await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches));
  await page.waitForTimeout(3000);
  console.log('vídeos página:', await page.evaluate(() => JSON.stringify(Array.from(document.querySelectorAll('video')).filter(v => !v.closest('[data-travel-layer]')).map(v => ({ src: (v.currentSrc || '').slice(-40), paused: v.paused, t: +v.currentTime.toFixed(2), rs: v.readyState, err: v.error && v.error.code })))));
  console.log('animaciones CSS en marcha:', await page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length));
  const t1 = Date.now();
  const whole = () => Array.from(document.querySelectorAll('[data-travel-layer] video')).filter(v => v.readyState >= 3 && v.duration > 0 && v.buffered.length === 1 && v.buffered.end(0) >= v.duration - 0.05).length;
  const ok = await page.waitForFunction(whole, null, { timeout: 120000, polling: 500 }).then(() => true).catch(() => false);
  console.log('primer clip entero:', ok, 'tras', Date.now() - t1, 'ms');
  const ok4 = await page.waitForFunction((n) => Array.from(document.querySelectorAll('[data-travel-layer] video')).filter(v => v.readyState >= 3 && v.buffered.length === 1 && v.buffered.end(0) >= v.duration - 0.05).length >= n, 4, { timeout: 120000, polling: 500 }).then(() => true).catch(() => false);
  console.log('cuatro clips enteros:', ok4, 'tras', Date.now() - t1, 'ms; clips en capa:', await page.evaluate(() => document.querySelectorAll('[data-travel-layer] video').length));
  const link = page.locator(`[data-riad-stage] a[href$="/${spot}"]:visible`).first();
  console.log('enlace', await link.count(), await link.getAttribute('href'));
  await link.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  await link.tap();
  const log = await page.evaluate(() => new Promise((res) => { const s = performance.now(), out = []; const iv = setInterval(() => { const m = document.getElementById('contenido'); const l = document.querySelector('[data-travel-layer]'); out.push([Math.round(performance.now() - s), location.pathname, m && m.className.replace(/\S*(?:travel|depart|landing|arrive)\S*/g, (x) => x.toUpperCase()).split(' ').filter(c => /TRAVEL|DEPART|LANDING|ARRIVE/.test(c)).join(','), l && getComputedStyle(l).opacity, Array.from(l ? l.querySelectorAll('video') : []).filter(v => !v.paused).length].join(' | ')); if (performance.now() - s > 5500) { clearInterval(iv); res(out); } }, 250); }));
  console.log('t | ruta | clases main | opacidad capa | vídeos capa reproduciendo');
  console.log(log.join('\n'));
  console.log('errores:', errors.length ? errors.slice(0, 8) : 'ninguno');
  console.log('fallidas:', failed.length ? failed.slice(0, 8) : 'ninguna');
  await page.screenshot({ path: `${__dirname}/${engine}_${spot}_${ect || 'sin'}.png` });
  await browser.close();
})().catch((e) => { console.error('FALLO', e); process.exit(1); });
