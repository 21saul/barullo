/**
 * Marca de agua del logo de Barullo en las fotos de las noches.
 *
 *   node scripts/marca-agua.cjs            todas las fotos de public/media/fotos
 *   node scripts/marca-agua.cjs 2025-11-07 sólo esa noche (carpeta)
 *
 * - El original se guarda la primera vez en media-originales/fotos/<noche>/<n>.jpg (fuera de public: no se
 *   sirve) y la foto con marca se genera SIEMPRE desde ese original, así que se puede repetir sin que la
 *   marca se duplique. Para una noche nueva: copia sus fotos a public/media/fotos/<fecha>/ y pasa el script.
 * - Marca: el wordmark de public/media/brand/wordmark-kufi.svg en hueso (#f2efe8) con una sombra negra suave
 *   para que se lea sobre luces y humo, abajo y centrada, con el ancho al 20 % del lado corto de la foto (igual
 *   de grande en vertical y en apaisado). Centrada y no en una esquina porque la web recorta las fotos (portadas
 *   4:5, carrete, miniaturas cuadradas): medido sobre los 6 recortes que usa, en una esquina quedaba a medias en
 *   197 de 504 casos; así, en ninguno. Margen inferior: 3 % del lado corto en las verticales (6,5 % si la foto
 *   ya es casi 4:5, para que el recorte 4:5 la deje entera) y 7,5 % en las apaisadas, para que un recorte apaisado
 *   más ancho no la corte por abajo.
 * - Mismo tamaño en píxeles que el original: public/content/photo-sizes.json sigue valiendo.
 *
 * Necesita sharp (viene con Next). En el repo de Z: no hay node_modules: se pasa en C:/DEV y se copian
 * public/media/fotos y media-originales al repo.
 */
const fs = require("fs");
const path = require("path");
const sharp = require("sharp");

const ROOT = path.resolve(__dirname, "..");
const PUB = path.join(ROOT, "public/media/fotos");
const ORIG = path.join(ROOT, "media-originales/fotos");
const SVG = fs.readFileSync(path.join(ROOT, "public/media/brand/wordmark-kufi.svg"), "utf8");

const SHARE = 0.2; // ancho del logo / lado corto de la foto
const MARGIN_PORTRAIT = 0.03; // margen inferior / lado corto, fotos verticales
const MARGIN_NEAR_45 = 0.065; // ídem, verticales casi 4:5 (ancho/alto > 0,7)
const MARGIN_LANDSCAPE = 0.075; // ídem, apaisadas
const OPACITY = 0.88;

const tint = (fill, opacity) => Buffer.from(SVG.replace(/fill="#000"/g, `fill="${fill}" fill-opacity="${opacity}"`));

async function mark(src, dst) {
  const meta = await sharp(src).metadata();
  const { width: W, height: H } = meta;
  const base = Math.min(W, H);
  const logoW = Math.round(base * SHARE);
  const logo = await sharp(tint("#f2efe8", OPACITY), { density: 600 }).resize({ width: logoW }).png().toBuffer();
  const { height: logoH } = await sharp(logo).metadata();
  const pad = Math.round(logoH * 0.6);
  const shadow = await sharp(tint("#000000", 0.55), { density: 600 })
    .resize({ width: logoW })
    .extend({ top: pad, bottom: pad, left: pad, right: pad, background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .blur(Math.max(2, logoH * 0.14))
    .png()
    .toBuffer();
  const m = Math.round(base * (H > W ? (W / H > 0.7 ? MARGIN_NEAR_45 : MARGIN_PORTRAIT) : MARGIN_LANDSCAPE));
  const x = Math.round((W - logoW) / 2);
  const y = H - logoH - m;
  await sharp(src)
    .rotate() // respeta la orientación EXIF del original
    .composite([
      { input: shadow, left: x - pad, top: y - pad + Math.round(logoH * 0.06) },
      { input: logo, left: x, top: y },
    ])
    .jpeg({ quality: 86, mozjpeg: true })
    .toFile(dst + ".tmp");
  fs.renameSync(dst + ".tmp", dst);
}

(async () => {
  const only = process.argv[2];
  const nights = fs.readdirSync(PUB).filter((d) => fs.statSync(path.join(PUB, d)).isDirectory() && (!only || d === only));
  let n = 0;
  for (const night of nights.sort()) {
    fs.mkdirSync(path.join(ORIG, night), { recursive: true });
    for (const f of fs.readdirSync(path.join(PUB, night)).filter((f) => /\.jpe?g$/i.test(f)).sort()) {
      const pub = path.join(PUB, night, f);
      const orig = path.join(ORIG, night, f);
      if (!fs.existsSync(orig)) fs.copyFileSync(pub, orig); // primera vez: guardar el original sin marca
      await mark(orig, pub);
      n++;
    }
    console.log("noche", night, "ok");
  }
  console.log(`${n} fotos con marca de agua; originales en ${path.relative(ROOT, ORIG)}`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
