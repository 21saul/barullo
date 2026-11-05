import React from 'react';
import { Img, staticFile } from 'remotion';
import { z } from 'zod';
import { FONT_DISPLAY, FONT_UI, rand } from './tokens';
import { resolveFlyer } from './event';

/**
 * Piezas compartidas por los héroes de /agenda: el cartel de una noche (foto,
 * wordmark, título y franja de rama) y su pegatina roja con la fecha. Cada
 * composición decide cómo se mueven; aquí sólo se pintan.
 */
export const B = {
  void: '#0b0b0b',
  coal: '#131313',
  milk: '#f2efe8',
  ash: '#a8a39a',
  acid: '#e63b2e',
  r1: '#ff1e3c',
  r2: '#3f6bff',
  r3: '#b6ff2e',
} as const;

export const posterSchema = z.object({
  title: z.string().min(1),
  /** "VIE" */
  day: z.string().min(1),
  /** "30" */
  num: z.string().min(1),
  /** Ruta dentro de remotion/public o URL https://. */
  src: z.string().min(1),
  /** Color de la rama: la franja inferior del cartel. */
  color: z.string().min(1),
  /** "OCT" (opcional: lo usa la marquesina). */
  month: z.string().optional(),
  /** "23:59 · Sala Principal" (opcional: lo usa la marquesina). */
  info: z.string().optional(),
});

export const postersSchema = z.object({ posters: z.array(posterSchema).min(2) });
export type Poster = z.infer<typeof posterSchema>;
export type PostersProps = z.infer<typeof postersSchema>;

/** Las seis noches demo de la web (src/content/events.ts), con sus carteles. */
export const DEMO_POSTERS: Poster[] = [
  { title: 'Barullo Sessions: Héctor Oaks', day: 'VIE', num: '30', src: 'flyers/agenda-01.jpg', color: B.r1, month: 'OCT', info: '23:59 · Sala Principal' },
  { title: 'Ruido Blanco · Live', day: 'SÁB', num: '31', src: 'flyers/agenda-02.jpg', color: B.acid, month: 'OCT', info: '23:59 · Sótano' },
  { title: 'Sótano: Afrohouse', day: 'JUE', num: '5', src: 'flyers/agenda-03.jpg', color: B.r3, month: 'NOV', info: '23:59 · Sótano' },
  { title: 'Barullo x Mondo · Takeover', day: 'VIE', num: '6', src: 'flyers/agenda-04.jpg', color: B.r1, month: 'NOV', info: '23:59 · Sala Principal' },
  { title: 'Madrugada Dub', day: 'SÁB', num: '7', src: 'flyers/agenda-05.jpg', color: B.r3, month: 'NOV', info: '23:59 · Sala Principal' },
  { title: 'Showcase: Sello Ría', day: 'VIE', num: '13', src: 'flyers/agenda-06.jpg', color: B.r1, month: 'NOV', info: '23:59 · Sala Principal' },
];

/** El cartel (sin pegatina). `lit` 0..1 es cuánta luz le llega; `old` lo deja descolorido, como un resto de otra noche. */
export const Flyer: React.FC<{ poster: Poster; w: number; lit?: number; radius?: number; old?: boolean }> = ({
  poster,
  w,
  lit = 1,
  radius = 6,
  old = false,
}) => (
  <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', borderRadius: radius, background: '#161616' }}>
    <Img
      src={resolveFlyer(poster.src) ?? staticFile('flyers/agenda-01.jpg')}
      style={{
        width: '100%',
        height: '100%',
        objectFit: 'cover',
        filter: old ? 'grayscale(0.85) brightness(0.48) sepia(0.35) contrast(0.9)' : `brightness(${0.62 + 0.5 * lit}) saturate(${0.85 + 0.35 * lit})`,
      }}
    />
    <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(135deg, rgba(255,255,255,0.10), transparent 45%, rgba(0,0,0,0.25))' }} />
    <div style={{ position: 'absolute', inset: 0, boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.08)', borderRadius: radius }} />
    <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '48%', background: `linear-gradient(to top, ${B.void} 0%, rgba(11,11,11,0.8) 40%, transparent 100%)` }} />
    <Img src={staticFile('brand/wordmark-milk.svg')} style={{ position: 'absolute', left: w * 0.06, top: w * 0.06, height: w * 0.075, opacity: old ? 0.5 : 0.92 }} />
    <div
      style={{
        position: 'absolute',
        left: w * 0.06,
        right: w * 0.06,
        bottom: w * 0.08,
        fontFamily: FONT_DISPLAY,
        fontSize: w * 0.112,
        lineHeight: 0.95,
        letterSpacing: '0.01em',
        textTransform: 'uppercase',
        color: B.milk,
        opacity: old ? 0.6 : 1,
        display: '-webkit-box',
        WebkitLineClamp: 2,
        WebkitBoxOrient: 'vertical',
        overflow: 'hidden',
      }}
    >
      {poster.title}
    </div>
    <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: w * 0.022, background: poster.color, opacity: old ? 0.4 : 1 }} />
  </div>
);

/** Pegatina roja con el día y el número. Posición y giro los pone quien la usa vía `style`. */
export const Sticker: React.FC<{ poster: Poster; size: number; glow?: number; style?: React.CSSProperties }> = ({ poster, size, glow = 0, style }) => (
  <div
    style={{
      position: 'absolute',
      width: size,
      height: size,
      borderRadius: '50%',
      background: B.acid,
      color: B.void,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      boxShadow: `0 ${size * 0.05}px 0 rgba(0,0,0,0.4), 0 0 ${size * 0.4 * glow}px rgba(230,59,46,${0.55 * glow})`,
      ...style,
    }}
  >
    <span style={{ fontFamily: FONT_UI, fontWeight: 700, fontSize: size * 0.15, letterSpacing: '0.14em', lineHeight: 1 }}>{poster.day}</span>
    <span style={{ fontFamily: FONT_DISPLAY, fontSize: size * 0.52, lineHeight: 0.9 }}>{poster.num}</span>
  </div>
);

/** Polígono de papel rasgado, determinista por semilla, para `clipPath`. */
export const torn = (seed: number, jag = 0.09) => {
  const pts: Array<[number, number]> = [];
  const steps = 8;
  const j = (k: number) => rand(seed * 7 + k) * jag * 100;
  for (let k = 0; k <= steps; k++) pts.push([(k / steps) * 100, j(k)]);
  for (let k = 1; k <= steps; k++) pts.push([100 - j(k + 20), (k / steps) * 100]);
  for (let k = steps - 1; k >= 0; k--) pts.push([(k / steps) * 100, 100 - j(k + 40)]);
  for (let k = steps - 1; k >= 1; k--) pts.push([j(k + 60), (k / steps) * 100]);
  return `polygon(${pts.map(([x, y]) => `${x.toFixed(1)}% ${y.toFixed(1)}%`).join(',')})`;
};

export const SCRAWLS = ['BARULLO', 'VIGO', 'B/01', '23:59', 'RÍA', 'B/03', 'NOCHE', '★', 'B/02'];
