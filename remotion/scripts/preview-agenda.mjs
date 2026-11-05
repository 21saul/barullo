/**
 * Previsualizaciones de las propuestas de héroe de /agenda, a media resolución.
 *
 *   node scripts/preview-agenda.mjs stills   → out/preview/<id>-<frame>.jpg
 *   node scripts/preview-agenda.mjs videos   → out/preview/<id>.mp4 (H.264, 540×960 / 960×540)
 *
 * Son para elegir; el render definitivo va por render-loop.mjs.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { OUT, run } from './lib.mjs';

const mode = process.argv[2] ?? 'stills';
const only = process.argv[3];
const IDS = ['AgendaPegada', 'AgendaPegadaWide', 'AgendaLaser', 'AgendaLaserWide', 'AgendaBaraja', 'AgendaBarajaWide', 'AgendaDarkroom', 'AgendaDarkroomWide', 'AgendaTaquilla', 'AgendaTaquillaWide', 'AgendaMarquesina', 'AgendaMarquesinaWide', 'AgendaCelosia', 'AgendaCelosiaWide', 'AgendaFarolillos', 'AgendaFarolillosWide', 'AgendaZellige', 'AgendaZelligeWide'];
const STILLS = [
  ['AgendaPegada', 45], ['AgendaPegada', 128], ['AgendaPegadaWide', 100],
  ['AgendaLaser', 16], ['AgendaLaser', 100], ['AgendaLaserWide', 70],
  ['AgendaBaraja', 68], ['AgendaBaraja', 165], ['AgendaBarajaWide', 150],
  ['AgendaDarkroom', 90], ['AgendaDarkroom', 280], ['AgendaDarkroomWide', 200], ['AgendaDarkroomWide', 420],
  ['AgendaTaquilla', 120], ['AgendaTaquilla', 520], ['AgendaTaquillaWide', 300], ['AgendaTaquillaWide', 700],
  ['AgendaMarquesina', 100], ['AgendaMarquesina', 165], ['AgendaMarquesinaWide', 250], ['AgendaMarquesinaWide', 620],
  ['AgendaCelosia', 80], ['AgendaCelosiaWide', 300], ['AgendaFarolillos', 120], ['AgendaFarolillosWide', 400], ['AgendaZellige', 100], ['AgendaZellige', 168], ['AgendaZelligeWide', 320],
];
const dir = join(OUT, 'preview');
mkdirSync(dir, { recursive: true });

if (mode === 'stills') {
  for (const [id, f] of STILLS) {
    if (only && !id.startsWith(only)) continue;
    run(['remotion', 'still', id, join(dir, `${id}-${f}.jpg`), `--frame=${f}`, '--scale=0.5', '--image-format=jpeg', '--jpeg-quality=80', '--log=error'], { quiet: true });
    console.log(`ok ${id} #${f}`);
  }
} else {
  for (const id of IDS) {
    if (only && !id.startsWith(only)) continue;
    run(['remotion', 'render', id, join(dir, `${id}.mp4`), '--scale=0.5', '--codec=h264', '--crf=22', '--log=error'], { quiet: true });
    console.log(`ok ${id}`);
  }
}
