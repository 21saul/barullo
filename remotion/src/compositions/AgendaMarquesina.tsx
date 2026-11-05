import React from 'react';
import { AbsoluteFill, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { FONT_DISPLAY, osc, pulse, rand } from '../lib/tokens';
import { loadFonts } from '../lib/fonts';
import { B, type Poster, type PostersProps } from '../lib/poster';

/**
 * Héroe de /agenda «Marquesina»: la caja de luz de la fachada del club, de
 * noche, con las próximas noches puestas en letras de cartelera sobre el
 * acrílico retroiluminado. Cada cinco segundos la marquesina pasa a la
 * siguiente noche: las letras se cambian una a una, en cascada y en fundido,
 * sin golpes. La luz del panel respira apenas; la cámara deriva un poco; la
 * calle devuelve el reflejo. Es claro (se lee a la primera), luminoso y dice
 * «programa» antes de que se lea el título.
 *
 * Bucle perfecto de 30 s: seis noches de cinco segundos; el cambio de la
 * última a la primera cae justo en la vuelta.
 */
export const AGENDA_MARQUESINA_SECONDS = 30;

const SEG = 150;
const CASCADE = 36;
const FADE = 9;

type Cell = { ch: string; red: boolean };

/** Reparte el texto en filas de `cols` caracteres, por palabras; corta con "…" si no cabe. */
const wrap = (text: string, cols: number, maxRows: number): string[] => {
  const rows: string[] = [];
  let line = '';
  for (const word of text.toUpperCase().split(/\s+/)) {
    if (!line) line = word.length > cols ? word.slice(0, cols) : word;
    else if ((line + ' ' + word).length <= cols) line += ' ' + word;
    else {
      rows.push(line);
      line = word.length > cols ? word.slice(0, cols) : word;
    }
  }
  if (line) rows.push(line);
  if (rows.length > maxRows) {
    const cut = rows.slice(0, maxRows);
    cut[maxRows - 1] = cut[maxRows - 1].slice(0, cols - 1) + '…';
    return cut;
  }
  return rows;
};

/** La rejilla de letras de una noche: fecha en rojo, título, y hora y sala debajo. */
const board = (p: Poster, cols: number, rows: number): Cell[][] => {
  const grid: Cell[][] = Array.from({ length: rows }, () => Array.from({ length: cols }, () => ({ ch: '', red: false })));
  const put = (r: number, text: string, red = false) => {
    if (r < 0 || r >= rows) return;
    const chars = [...text].slice(0, cols);
    const off = Math.floor((cols - chars.length) / 2);
    chars.forEach((ch, c) => {
      grid[r][off + c] = { ch: ch === ' ' ? '' : ch, red: red && ch !== ' ' };
    });
  };
  const date = [p.day, p.num, p.month].filter(Boolean).join(' ');
  const title = wrap(p.title.replace(/[·:]/g, ' ').replace(/\s+/g, ' ').trim(), cols, rows - 4);
  const info = p.info ? wrap(p.info.replace(/[·]/g, ' ').replace(/\s+/g, ' ').trim(), cols, 2) : [];
  const total = 1 + title.length + (info.length ? 1 + info.length : 0);
  const top = Math.max(0, Math.floor((rows - total) / 2));
  put(top, date, true);
  title.forEach((line, k) => put(top + 1 + k, line));
  info.forEach((line, k) => put(top + 2 + title.length + k, line));
  return grid;
};

/** Una letra de la marquesina: la anterior se va y la nueva llega, en fundido y con un pelín de deslizamiento. */
const Tile: React.FC<{ prev: Cell; cur: Cell; p: number; w: number; h: number; seed: number }> = ({ prev, cur, p, w, h, seed }) => {
  const same = prev.ch === cur.ch && prev.red === cur.red;
  const red = same ? cur.red : p < 0.5 ? prev.red : cur.red;
  const tilt = (rand(seed) - 0.5) * 1.1;
  const letter = (cell: Cell, op: number, dy: number) =>
    cell.ch ? (
      <span
        style={{
          position: 'absolute',
          inset: 0,
          display: 'grid',
          placeItems: 'center',
          fontFamily: FONT_DISPLAY,
          fontSize: h * 0.74,
          lineHeight: 1,
          color: cell.red ? B.milk : '#141311',
          opacity: op,
          transform: `translateY(${dy}px) rotate(${tilt}deg)`,
        }}
      >
        {cell.ch}
      </span>
    ) : null;
  return (
    <div
      style={{
        position: 'relative',
        width: w,
        height: h,
        background: red ? B.acid : 'rgba(255,255,255,0.32)',
        boxShadow: red ? 'inset 0 0 0 1px rgba(0,0,0,0.12)' : 'inset 0 0 0 1px rgba(0,0,0,0.07), inset 0 -2px 0 rgba(0,0,0,0.03)',
        borderRadius: 2,
      }}
    >
      {same ? letter(cur, 1, 0) : (
        <>
          {letter(prev, 1 - p, -6 * p)}
          {letter(cur, p, 6 * (1 - p))}
        </>
      )}
    </div>
  );
};

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

export const AgendaMarquesina: React.FC<PostersProps> = ({ posters }) => {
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

  // La caja de luz: arriba y a todo lo ancho en vertical; a la derecha en apaisado (el título va a la izquierda).
  const cols = vertical ? 13 : 15;
  const rows = vertical ? 7 : 6;
  const gapT = 6;
  const pad = 26;
  const frameW = 20;
  const box = vertical ? { x: 60, y: 150, w: 960, h: 1060 } : { x: 770, y: 80, w: 1090, h: 920 };
  const innerW = box.w - 2 * frameW - 2 * pad;
  const innerH = box.h - 2 * frameW - 2 * pad;
  const tw = (innerW - (cols - 1) * gapT) / cols;
  const th = (innerH - (rows - 1) * gapT) / rows;
  const cur = board(posters[seg], cols, rows);
  const prev = board(posters[prevSeg], cols, rows);

  const breath = 1 - 0.035 * pulse(t, 3, 0.2);
  const zoom = 1 + 0.008 * pulse(t, 1, 0.25);
  const driftX = 5 * osc(t, 1, 0.1);
  const driftY = 4 * osc(t, 2, 0.4);
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;

  const panel = (
    <div style={{ position: 'absolute', left: box.x, top: box.y, width: box.w, height: box.h }}>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          borderRadius: 10,
          background: 'linear-gradient(180deg, #3a3a3a, #171717 40%, #262626)',
          boxShadow: `0 40px 80px -30px rgba(0,0,0,0.9), 0 0 ${140 * breath}px ${30 * breath}px rgba(242,239,232,0.16)`,
        }}
      />
      {[
        [10, 10],
        [box.w - 18, 10],
        [10, box.h - 18],
        [box.w - 18, box.h - 18],
      ].map(([x, y], k) => (
        <div key={k} style={{ position: 'absolute', left: x, top: y, width: 8, height: 8, borderRadius: '50%', background: 'radial-gradient(circle at 35% 35%, #777, #222)' }} />
      ))}
      <div style={{ position: 'absolute', left: '50%', top: 4, transform: 'translateX(-50%)', width: 150, height: 12, background: `url(${staticFile('brand/wordmark-milk.svg')}) center / contain no-repeat`, opacity: 0.55 }} />
      <div
        style={{
          position: 'absolute',
          inset: frameW,
          overflow: 'hidden',
          background: 'radial-gradient(70% 60% at 50% 45%, #faf7f1 0%, #ece6db 60%, #d9d2c6 100%)',
          boxShadow: 'inset 0 0 40px rgba(0,0,0,0.18)',
        }}
      >
        {/* los tubos de detrás: tres bandas un poco más claras */}
        {[0.2, 0.5, 0.8].map((f, k) => (
          <div key={k} style={{ position: 'absolute', top: 0, bottom: 0, left: `${f * 100}%`, width: 90, marginLeft: -45, background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.55), transparent)' }} />
        ))}
        {/* marcas en el acrílico */}
        {[
          [0.2, 0.3, 300],
          [0.75, 0.7, 380],
          [0.55, 0.15, 220],
        ].map(([fx, fy, r], k) => (
          <div key={k} style={{ position: 'absolute', left: `${fx * 100}%`, top: `${fy * 100}%`, width: r, height: r * 0.6, marginLeft: -r / 2, marginTop: -r * 0.3, background: 'radial-gradient(closest-side, rgba(0,0,0,0.05), transparent)' }} />
        ))}
        <div style={{ position: 'absolute', left: pad, top: pad, display: 'grid', gridTemplateColumns: `repeat(${cols}, ${tw}px)`, gap: gapT }}>
          {cur.map((row, r) =>
            row.map((cell, c) => {
              const idx = r * cols + c;
              const p = clamp((u - (idx / (rows * cols)) * CASCADE) / FADE);
              return <Tile key={idx} prev={prev[r][c]} cur={cell} p={p} w={tw} h={th} seed={idx + 7} />;
            }),
          )}
        </div>
        <div style={{ position: 'absolute', inset: 0, background: '#000', opacity: 1 - breath }} />
      </div>
    </div>
  );

  return (
    <AbsoluteFill style={{ backgroundColor: '#0c0c0c', overflow: 'hidden' }}>
      <AbsoluteFill style={{ perspective: 2200 }}>
        <AbsoluteFill
          style={{
            transform: `translate(${driftX}px, ${driftY}px) scale(${zoom}) rotateX(-2deg) rotateY(${vertical ? 0 : -5}deg)`,
            transformOrigin: `${cx}px ${cy}px`,
          }}
        >
          {/* la fachada: hormigón oscuro con la luz de la caja cayendo encima */}
          <AbsoluteFill style={{ background: `radial-gradient(70% 60% at ${cx}px ${cy}px, #1e1d1b 0%, #111 45%, #0a0a0a 100%)` }} />
          <svg width={width} height={height} style={{ position: 'absolute', inset: 0, opacity: 0.16 }}>
            <filter id="marq-wall" x="0" y="0" width="100%" height="100%">
              <feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="4" seed="4" stitchTiles="stitch" />
              <feColorMatrix type="matrix" values="0 0 0 0 0.5  0 0 0 0 0.48  0 0 0 0 0.45  0 0 0 0.8 0" />
            </filter>
            <rect width={width} height={height} filter="url(#marq-wall)" />
          </svg>
          {/* la calle mojada devuelve la caja (sólo en vertical: debajo hay sitio) */}
          {vertical && (
            <div
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width,
                height,
                transform: `scaleY(-1) skewX(${0.8 * osc(t, 1, 0.3)}deg)`,
                transformOrigin: `50% ${box.y + box.h + 30}px`,
                filter: 'blur(14px)',
                opacity: 0.16,
                WebkitMaskImage: `linear-gradient(to bottom, transparent ${box.y + box.h - 520}px, black ${box.y + box.h - 60}px, black ${box.y + box.h + 30}px, transparent ${box.y + box.h + 30}px)`,
                maskImage: `linear-gradient(to bottom, transparent ${box.y + box.h - 520}px, black ${box.y + box.h - 60}px, black ${box.y + box.h + 30}px, transparent ${box.y + box.h + 30}px)`,
              }}
            >
              {panel}
            </div>
          )}
          {panel}
        </AbsoluteFill>
      </AbsoluteFill>
      <AbsoluteFill style={{ background: 'radial-gradient(90% 85% at 50% 45%, transparent 55%, rgba(5,5,5,0.7) 100%)' }} />
      <AbsoluteFill style={{ opacity: 0.05, mixBlendMode: 'overlay' }}>
        <svg width={width} height={height}>
          <filter id="marq-grain">
            <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed={frame % 24} stitchTiles="stitch" />
            <feColorMatrix type="saturate" values="0" />
          </filter>
          <rect width={width} height={height} filter="url(#marq-grain)" />
        </svg>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
