import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { osc, pulse } from '../lib/tokens';
import { loadFonts } from '../lib/fonts';
import { rasterize, starPath } from '../lib/girih';
import { type PostersProps } from '../lib/poster';

/**
 * Héroe de /agenda «Zellige»: la pared del riad, un mosaico de estrellas de
 * ocho puntas rojas sobre negro. Las estrellas son los píxeles: las que se
 * ponen de color hueso escriben la próxima noche («VIE» y «30»). Cada cinco
 * segundos el mosaico pasa a la siguiente fecha: los azulejos que cambian
 * giran sobre sí mismos en una onda diagonal, sin golpes. Un brillo de
 * esmalte recorre la pared una vez por vuelta. Es el emblema, los colores de
 * la marca y la agenda en un solo objeto.
 *
 * Bucle perfecto de 30 s: seis noches de cinco segundos; la onda del último
 * cambio cae justo en la vuelta.
 */
export const AGENDA_ZELLIGE_SECONDS = 30;

const SEG = 150;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

export const AgendaZellige: React.FC<PostersProps> = ({ posters }) => {
  loadFonts();
  const frame = useCurrentFrame();
  const { width, height, durationInFrames } = useVideoConfig();
  const t = frame / durationInFrames;
  const vertical = height > width;
  const n = posters.length;
  const segIndex = Math.floor(frame / SEG);
  const seg = segIndex % n;
  const prevSeg = (seg - 1 + n) % n;
  const u = frame - segIndex * SEG;

  const step = vertical ? 54 : 64;
  const R = step * 0.46;
  const cols = Math.ceil(width / step) + 1;
  const rows = Math.ceil(height / step) + 1;

  /** Qué estrellas enciende una noche: en vertical, el día arriba y el número debajo; en apaisado, en una línea. */
  const lit = (idx: number): Set<string> => {
    const p = posters[idx];
    const on = new Set<string>();
    const place = (text: string, row0: number, col0?: number) => {
      const g = rasterize(text);
      const w = g[0].length;
      const c0 = col0 ?? Math.floor((cols - w) / 2);
      g.forEach((line, r) => line.forEach((v, c) => v && on.add(`${row0 + r}:${c0 + c}`)));
    };
    if (vertical) {
      place(p.day, 4);
      place(p.num, 12);
    } else {
      // el título va a la izquierda: la fecha ocupa el 60 % derecho, día arriba y número debajo
      const right = (text: string) => cols - rasterize(text)[0].length - 3 - Math.floor((Math.floor(cols * 0.56) - rasterize(text)[0].length) / 2);
      place(p.day, 1, right(p.day));
      place(p.num, 9, right(p.num));
    }
    return on;
  };
  const cur = lit(seg);
  const prev = lit(prevSeg);

  const sheenX = (t * 1.6 - 0.3) * (width + height);
  const driftX = 3 * osc(t, 1, 0.2);

  const tiles: React.ReactNode[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const key = `${r}:${c}`;
      const on = cur.has(key);
      const was = prev.has(key);
      let s = 1;
      let milk = on;
      if (on !== was) {
        const p = clamp((u - ((r + c) / (rows + cols)) * 34) / 14);
        s = 1 - 0.92 * Math.sin(p * Math.PI);
        milk = p < 0.5 ? was : on;
      }
      const cx = c * step;
      const cy = r * step;
      const shade = (r + c) % 2 === 0;
      const fill = milk ? '#f2efe8' : shade ? '#8f2019' : '#7a1a13';
      const inner = milk ? '#fbf9f4' : shade ? '#a3271e' : '#8c2118';
      tiles.push(
        <g key={key} transform={`translate(${cx} ${cy}) scale(${s.toFixed(3)})`}>
          <path d={starPath(0, 0, R)} fill={fill} />
          <path d={starPath(0, 0, R * 0.74)} fill={inner} opacity={0.9} />
          <path d={starPath(0, -1.5, R * 0.74)} fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth={1.2} />
        </g>,
      );
    }
  }

  return (
    <AbsoluteFill style={{ backgroundColor: '#0c0a0a', overflow: 'hidden' }}>
      {/* la lechada entre azulejos, con algo de textura */}
      <AbsoluteFill style={{ background: 'radial-gradient(80% 70% at 50% 40%, #171212 0%, #0c0a0a 70%)' }} />
      <svg width={width + step} height={height + step} style={{ position: 'absolute', left: -step / 2 + driftX, top: -step / 2 }}>
        <g transform={`translate(${step / 2} ${step / 2})`}>{tiles}</g>
      </svg>
      {/* brillo del esmalte: una banda diagonal que recorre la pared una vez por vuelta */}
      <AbsoluteFill
        style={{
          background: `linear-gradient(115deg, transparent 0%, rgba(255,255,255,0.09) 45%, rgba(255,255,255,0.14) 50%, rgba(255,255,255,0.09) 55%, transparent 100%)`,
          backgroundSize: `${(width + height) * 0.6}px 100%`,
          backgroundRepeat: 'no-repeat',
          backgroundPosition: `${sheenX - (width + height) * 0.3}px 0`,
          mixBlendMode: 'screen',
        }}
      />
      {/* el rojo del club respirando sobre la pared y la viñeta */}
      <AbsoluteFill style={{ background: `radial-gradient(70% 60% at 50% ${vertical ? 35 : 50}%, rgba(230,59,46,0.22), transparent 70%)`, opacity: 0.6 + 0.4 * pulse(t, 2, 0.2), mixBlendMode: 'screen' }} />
      <AbsoluteFill style={{ background: 'radial-gradient(90% 85% at 50% 45%, transparent 50%, rgba(8,5,5,0.8) 100%)' }} />
      <AbsoluteFill style={{ opacity: 0.05, mixBlendMode: 'overlay' }}>
        <svg width={width} height={height}>
          <filter id="zel-grain">
            <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed={frame % 24} stitchTiles="stitch" />
            <feColorMatrix type="saturate" values="0" />
          </filter>
          <rect width={width} height={height} filter="url(#zel-grain)" />
        </svg>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
