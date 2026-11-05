/**
 * Encodes the «Cadena» v2 loop (comp2.py frames: sq 1080x1080, wide 2240x960, 24 fps, 192 frames).
 *   node encode2.mjs <frames_dir>
 * Same finish (lift.py: grain, vignette, black lifted to #0B0B0B) and the same budget as v1.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';

const BRAND = process.env.CADENA_DEST ?? 'Z:/home/ddev/www/barullo/public/media/brand';
const ROOT = process.argv[2] ?? 'C:/Users/Veintiuno/barullo-render/cadena2/frames';
const OUT = join(ROOT, '..', 'out');
mkdirSync(OUT, { recursive: true });
const ffmpeg = (args) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });
const size = (f) => statSync(f).size;
const mb = (b) => `${(b / 1024 / 1024).toFixed(2)} MB`;
const MB = 1024 * 1024, FPS = 24, N = 192, SECONDS = N / FPS;
const TARGETS = [
  { name: 'hero-cadena-square', dir: 'sq', budget: 2.4 * MB },
  { name: 'hero-cadena-wide', dir: 'wide', budget: 2.4 * MB },
];

const encode = (master, file, codec, kbps) => {
  const log = join(OUT, `${basename(file)}.passlog`);
  const common = codec === 'vp9'
    ? ['-c:v', 'libvpx-vp9', '-b:v', `${kbps}k`, '-row-mt', '1', '-tile-columns', '2', '-deadline', 'good', '-cpu-used', '1', '-auto-alt-ref', '1', '-lag-in-frames', '25', '-g', `${N}`]
    : ['-c:v', 'libx264', '-b:v', `${kbps}k`, '-preset', 'veryslow', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-g', `${N}`];
  ffmpeg(['-i', master, ...common, '-pass', '1', '-passlogfile', log, '-an', '-f', codec === 'vp9' ? 'webm' : 'mp4', 'NUL']);
  ffmpeg(['-i', master, ...common, '-pass', '2', '-passlogfile', log, '-an', ...(codec === 'vp9' ? [] : ['-movflags', '+faststart']), file]);
  return size(file);
};

const fit = (master, file, codec, budget) => {
  let kbps = Math.floor(((budget * 8) / SECONDS / 1000) * 0.92);
  for (let attempt = 1; attempt <= 6; attempt++) {
    const bytes = encode(master, file, codec, kbps);
    console.log(`  ${codec} @ ${kbps} kbps → ${mb(bytes)}`);
    if (bytes <= budget) return bytes;
    kbps = Math.floor(kbps * (budget / bytes) * 0.97);
  }
  throw new Error(`${file} does not fit ${mb(budget)}`);
};

for (const t of TARGETS) {
  const raw = join(ROOT, t.dir), lifted = join(ROOT, `${t.dir}_lifted`);
  execFileSync('python', ['Z:/home/ddev/www/barullo/bocetos/animaciones/colgante/lift.py', raw, lifted], { stdio: 'inherit' });
  const master = join(OUT, `${t.name}-master.mp4`);
  ffmpeg(['-framerate', `${FPS}`, '-start_number', '0', '-i', join(lifted, 'f_%04d.png'), '-c:v', 'libx264', '-crf', '10', '-pix_fmt', 'yuv420p', master]);
  ffmpeg(['-i', join(lifted, 'f_0000.png'), '-q:v', '3', join(BRAND, `${t.name}-poster.jpg`)]);
  console.log(`\n${t.name}`);
  for (const codec of ['vp9', 'h264']) fit(master, join(BRAND, `${t.name}.${codec === 'vp9' ? 'webm' : 'mp4'}`), codec, t.budget);
  console.log(`  poster ${mb(size(join(BRAND, `${t.name}-poster.jpg`)))}`);
}
