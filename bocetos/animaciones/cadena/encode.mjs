/**
 * Encodes the «Cadena» loop frames (Blender, 2520x1080, 24 fps, 192 frames) into the web deliverables.
 *
 *   node encode.mjs
 *
 * square = centred 1080x1080 crop, wide = 21:9 scaled to 2240x960.
 * VP9 + H.264 two-pass, bitrate lowered until each file fits its budget.
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { basename, join } from 'node:path';
import { mkdirSync, statSync } from 'node:fs';

// system ffmpeg (Windows build on PATH); the repo's Remotion ffmpeg lives in the WSL node_modules
const BRAND = 'Z:/home/ddev/www/barullo/public/media/brand';
const OUT = 'C:/Users/Veintiuno/barullo-render/cadena/out';
mkdirSync(OUT, { recursive: true });
const ffmpeg = (args) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });
const size = (f) => statSync(f).size;
const mb = (b) => `${(b / 1024 / 1024).toFixed(2)} MB`;

const MB = 1024 * 1024;
const DEST = process.env.CADENA_DEST ?? BRAND;
const RAW = process.env.CADENA_FRAMES ?? 'C:/Users/Veintiuno/barullo-render/cadena/frames';
const FRAMES = join(RAW, 'lifted');
const FPS = 24;
const N = 192;
const SECONDS = N / FPS;
const TARGETS = [
  { name: 'hero-cadena-square', vf: 'crop=1080:1080:720:0', budget: 2.4 * MB },
  { name: 'hero-cadena-wide', vf: 'scale=2240:960:flags=lanczos', budget: 2.4 * MB },
];

const encode = (master, file, codec, kbps) => {
  const log = join(OUT, `${basename(file)}.passlog`);
  const common =
    codec === 'vp9'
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

const last = `f_${String(N - 1).padStart(4, '0')}.png`;
if (!existsSync(join(RAW, last))) throw new Error(`frames incomplete in ${RAW}`);
// photographic finish + black lifted to Barullo #0B0B0B (same pass as the pendant loop)
execFileSync('python', ['Z:/home/ddev/www/barullo/bocetos/animaciones/colgante/lift.py', RAW, FRAMES], { stdio: 'inherit' });
for (const t of TARGETS) {
  const master = join(OUT, `${t.name}-master.mp4`);
  ffmpeg(['-framerate', `${FPS}`, '-start_number', '0', '-i', join(FRAMES, 'f_%04d.png'), '-vf', t.vf, '-c:v', 'libx264', '-crf', '10', '-pix_fmt', 'yuv420p', master]);
  ffmpeg(['-i', join(FRAMES, 'f_0000.png'), '-vf', t.vf, '-q:v', '3', join(DEST, `${t.name}-poster.jpg`)]);
  console.log(`\n${t.name}`);
  for (const codec of ['vp9', 'h264']) fit(master, join(DEST, `${t.name}.${codec === 'vp9' ? 'webm' : 'mp4'}`), codec, t.budget);
  console.log(`  poster ${mb(size(join(DEST, `${t.name}-poster.jpg`)))}`);
}
