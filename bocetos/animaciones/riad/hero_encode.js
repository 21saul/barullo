// The still for the web, encoded by hand (not through next/image, whose quality is coerced to 75 here):
// AVIF, WebP and JPEG at each width, from the 16-bit base PNG of comp.py.
//   node hero_encode.js <base.png> <out_dir> <name_prefix> <widths comma-separated>
// Writes <out_dir>/<prefix>-<w>.{avif,webp,jpg}
const sharp = require("Z:/home/ddev/www/barullo/node_modules/sharp");
const fs = require("fs");
const path = require("path");
const [src, outDir, prefix, widths] = process.argv.slice(2);
(async () => {
  const meta = await sharp(src).metadata();
  for (const w of widths.split(",").map(Number)) {
    const base = sharp(src).resize(w, Math.round((meta.height * w) / meta.width), { kernel: "lanczos3" });
    const outs = [
      ["avif", base.clone().avif({ quality: 88, effort: 6, chromaSubsampling: "4:4:4" })],
      ["webp", base.clone().webp({ quality: 90, effort: 6, smartSubsample: true })],
      ["jpg", base.clone().jpeg({ quality: 90, chromaSubsampling: "4:4:4", mozjpeg: true })],
    ];
    for (const [ext, s] of outs) {
      const p = path.join(outDir, `${prefix}-${w}.${ext}`);
      await s.toFile(p);
      console.log(p, Math.round(fs.statSync(p).size / 1024) + " KB");
    }
  }
})();
