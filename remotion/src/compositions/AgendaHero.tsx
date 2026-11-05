import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { FONT_DISPLAY, FONT_UI, osc, pulse } from '../lib/tokens';
import { loadFonts } from '../lib/fonts';

/**
 * Héroe de /agenda: «un emblema, muchas frecuencias». Cada rama de la marca
 * (src/content/ramas.ts en la web) es una pista con su propia onda:
 *   B/01 Techno      → onda cuadrada, rojo láser / magenta
 *   B/02 Urbano      → barras redondas que rebotan, cobalto / cian
 *   B/03 DnB · Afro  → sierra rápida, lima / amarillo
 *   B/00 Mix         → puntos que laten, rojo de marca
 * Bucle perfecto de 6 s: todo oscila con un número entero de ciclos.
 * El hueco del título (abajo en vertical, abajo a la izquierda en apaisado)
 * queda libre.
 */
export const AGENDA_HERO_SECONDS = 6;

// Paleta de la web (src/app/globals.css), no la de las plantillas de IG.
const W = {
  void: '#0b0b0b',
  milk: '#f2efe8',
  acid: '#e63b2e',
  r1: '#ff1e3c',
  r1b: '#ff2bd6',
  r2: '#3f6bff',
  r2b: '#3fe0ff',
  r3: '#b6ff2e',
  r3b: '#ffd60a',
};

type Lane = { id: string; name: string; a: string; b: string; kind: 'square' | 'bars' | 'saw' | 'dots' };

const LANES: Lane[] = [
  { id: 'B/01', name: 'Techno', a: W.r1, b: W.r1b, kind: 'square' },
  { id: 'B/02', name: 'Urbano', a: W.r2, b: W.r2b, kind: 'bars' },
  { id: 'B/03', name: 'DnB · Afro', a: W.r3, b: W.r3b, kind: 'saw' },
  { id: 'B/00', name: 'Mix', a: W.acid, b: '#ff8a5c', kind: 'dots' },
];

/** Altura 0..1 de la onda de cada rama en la posición x (0..1) y la fase t (0..1). */
const wave = (kind: Lane['kind'], x: number, t: number): number => {
  switch (kind) {
    case 'square':
      return osc(x * 3 - t * 4) > 0 ? 0.85 : 0.15;
    case 'bars':
      return 0.5 + 0.32 * osc(x * 2 - t * 3) * Math.abs(osc(t, 6, x * 0.5));
    case 'saw': {
      const p = (((x * 7 - t * 8) % 1) + 1) % 1;
      return 0.2 + 0.7 * p * pulse(t, 6, x);
    }
    case 'dots':
      return 0.5 + 0.3 * osc(x * 1.5 + t * 2);
  }
};

const LaneView: React.FC<{ lane: Lane; t: number; width: number; height: number; index: number }> = ({
  lane,
  t,
  width,
  height,
  index,
}) => {
  const n = lane.kind === 'dots' ? 22 : lane.kind === 'bars' ? 28 : 48;
  const gap = width / n;
  // cada pista «sube» por turnos, como un ecualizador
  const glow = 0.55 + 0.45 * pulse(t, 2, index * 0.25);

  return (
    <svg width={width} height={height} style={{ overflow: 'visible' }}>
      <defs>
        <linearGradient id={`agenda-g-${index}`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor={lane.a} />
          <stop offset="1" stopColor={lane.b} />
        </linearGradient>
        <filter id={`agenda-f-${index}`} x="-20%" y="-50%" width="140%" height="200%">
          <feGaussianBlur stdDeviation={height * 0.08} />
        </filter>
      </defs>
      <line x1={0} x2={width} y1={height} y2={height} stroke={W.milk} strokeOpacity={0.12} strokeWidth={2} />
      {Array.from({ length: n }, (_, i) => {
        const v = wave(lane.kind, i / (n - 1), t);
        const cx = i * gap + gap / 2;
        if (lane.kind === 'dots') {
          return <circle key={i} cx={cx} cy={height * (1 - v)} r={gap * 0.18 + gap * 0.22 * v} fill={`url(#agenda-g-${index})`} opacity={glow} />;
        }
        const h = Math.max(4, v * height);
        const w = lane.kind === 'bars' ? gap * 0.62 : gap * 0.5;
        return (
          <rect
            key={i}
            x={cx - w / 2}
            y={height - h}
            width={w}
            height={h}
            rx={lane.kind === 'bars' ? w / 2 : 1}
            fill={`url(#agenda-g-${index})`}
            opacity={glow}
          />
        );
      })}
      {/* halo de neón */}
      <rect x={0} y={height * 0.3} width={width} height={height * 0.7} fill={`url(#agenda-g-${index})`} opacity={0.14 * glow} filter={`url(#agenda-f-${index})`} />
    </svg>
  );
};

export const AgendaHero: React.FC = () => {
  loadFonts();
  const frame = useCurrentFrame();
  const { width, height, durationInFrames } = useVideoConfig();
  const t = frame / durationInFrames;
  const wide = width > height;

  // Zona del motivo: arriba en vertical, a la derecha en apaisado.
  const box = wide
    ? { left: width * 0.42, top: height * 0.1, w: width * 0.52, h: height * 0.62 }
    : { left: width * 0.07, top: height * 0.08, w: width * 0.86, h: height * 0.5 };
  const laneH = box.h / LANES.length;
  const label = Math.round((wide ? height : width) * 0.028);

  return (
    <AbsoluteFill style={{ backgroundColor: W.void, overflow: 'hidden' }}>
      {/* resplandor que toma el color de la rama que manda en cada momento */}
      {LANES.map((lane, i) => (
        <AbsoluteFill
          key={lane.id}
          style={{
            background: `radial-gradient(45% 35% at ${wide ? 70 : 50}% ${wide ? 40 : 30}%, ${lane.a}, transparent 70%)`,
            opacity: 0.2 * Math.max(0, osc(t, 1, -i * 0.25)) ** 2,
          }}
        />
      ))}

      {/* retícula que avanza como una partitura */}
      <AbsoluteFill
        style={{
          backgroundImage: `linear-gradient(to right, ${W.milk}0d 1px, transparent 1px)`,
          backgroundSize: `${box.w / 16}px 100%`,
          backgroundPositionX: `${-t * (box.w / 16) * 4}px`,
          maskImage: 'linear-gradient(to bottom, #000 0%, #000 55%, transparent 80%)',
        }}
      />

      {LANES.map((lane, i) => (
        <div
          key={lane.id}
          style={{
            position: 'absolute',
            left: box.left,
            top: box.top + i * laneH,
            width: box.w,
            height: laneH,
            paddingTop: laneH * 0.14,
            display: 'flex',
            flexDirection: 'column',
            gap: laneH * 0.05,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'baseline', gap: label * 0.6, fontFamily: FONT_UI, fontWeight: 700, fontSize: label, letterSpacing: '0.08em', color: W.milk }}>
            <span style={{ color: lane.a }}>{lane.id}</span>
            <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 400, fontSize: label * 1.5, textTransform: 'uppercase' }}>{lane.name}</span>
          </div>
          <LaneView lane={lane} t={t} width={box.w} height={laneH * 0.62} index={i} />
        </div>
      ))}

      {/* cabezal que barre las cuatro pistas una vez por bucle */}
      <div
        style={{
          position: 'absolute',
          top: box.top,
          height: box.h,
          width: 3,
          left: box.left + box.w * t,
          background: W.milk,
          boxShadow: `0 0 24px ${W.milk}`,
          opacity: 0.75 * Math.sin(Math.PI * t) ** 0.3,
        }}
      />
    </AbsoluteFill>
  );
};
