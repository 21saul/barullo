import React from 'react';
import { AbsoluteFill, Img, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { z } from 'zod';
import { FONT_DISPLAY, FONT_UI, osc, pulse, twinkle } from '../lib/tokens';
import { loadFonts } from '../lib/fonts';
import { resolveFlyer } from '../lib/event';

/**
 * Héroe de /agenda: «Cartelera». Los carteles de las próximas noches pegados
 * en una pared negra, vistos en perspectiva y con un travelling lateral que
 * no para. Cada cartel lleva su pegatina roja con la fecha y una franja del
 * color de su rama (src/content/ramas.ts). Un neón rojo barre la pared una vez
 * por bucle, la luz late a 120 BPM y cada dos segundos salta el flash de una
 * cámara. Grano por encima.
 *
 * Bucle perfecto de 8 s: la pared se repite cada `tile` píxeles y el travelling
 * avanza exactamente una baldosa por vuelta; todo lo demás oscila un número
 * entero de ciclos. El hueco del título (abajo en vertical, abajo a la
 * izquierda en apaisado) lo dejan libre las filas y lo oscurecen los velos de
 * PageHero.
 */
export const AGENDA_WALL_SECONDS = 8;

const W = {
  void: '#0b0b0b',
  milk: '#f2efe8',
  acid: '#e63b2e',
  r1: '#ff1e3c',
  r3: '#b6ff2e',
};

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
});

export const agendaWallSchema = z.object({
  posters: z.array(posterSchema).min(2),
});

export type AgendaWallProps = z.infer<typeof agendaWallSchema>;

/** Las seis noches demo de la web (src/content/events.ts), con sus carteles. */
export const DEMO_POSTERS: AgendaWallProps['posters'] = [
  { title: 'Barullo Sessions: Héctor Oaks', day: 'VIE', num: '30', src: 'flyers/agenda-01.jpg', color: W.r1 },
  { title: 'Ruido Blanco · Live', day: 'SÁB', num: '31', src: 'flyers/agenda-02.jpg', color: W.acid },
  { title: 'Sótano: Afrohouse', day: 'JUE', num: '5', src: 'flyers/agenda-03.jpg', color: W.r3 },
  { title: 'Barullo x Mondo · Takeover', day: 'VIE', num: '6', src: 'flyers/agenda-04.jpg', color: W.r1 },
  { title: 'Madrugada Dub', day: 'SÁB', num: '7', src: 'flyers/agenda-05.jpg', color: W.r3 },
  { title: 'Showcase: Sello Ría', day: 'VIE', num: '13', src: 'flyers/agenda-06.jpg', color: W.r1 },
];

type Placed = {
  key: string;
  index: number;
  x: number;
  y: number;
  poster: AgendaWallProps['posters'][number];
};

/** Un cartel pegado: foto, wordmark, título, franja de rama y pegatina con la fecha. */
const Poster: React.FC<{ p: Placed; w: number; h: number; lit: number; t: number }> = ({ p, w, h, lit, t }) => {
  const { poster, index } = p;
  // Cada cartel está pegado un poco torcido, siempre igual (determinista).
  const rot = (((index * 37) % 7) - 3) * 0.9;
  const sticker = w * 0.32;
  // La pegatina late cuando pasa la luz y, de fondo, con el pulso de la sala.
  const pop = 1 + 0.05 * lit + 0.012 * twinkle(t, 16, index * 0.21, 3);

  return (
    <div
      style={{
        position: 'absolute',
        left: p.x,
        top: p.y,
        width: w,
        height: h,
        transform: `rotate(${rot}deg)`,
        boxShadow: '0 22px 44px -18px rgba(0,0,0,0.95), 0 2px 0 rgba(255,255,255,0.04)',
      }}
    >
      <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', borderRadius: 6, background: '#161616' }}>
        <Img
          src={resolveFlyer(poster.src) ?? staticFile('flyers/agenda-01.jpg')}
          style={{ width: '100%', height: '100%', objectFit: 'cover', filter: `brightness(${0.72 + 0.4 * lit}) saturate(${0.9 + 0.3 * lit})` }}
        />
        {/* papel: un poco más claro arriba a la izquierda, como si le diera la luz */}
        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(135deg, rgba(255,255,255,0.10), transparent 45%, rgba(0,0,0,0.25))' }} />
        <div style={{ position: 'absolute', inset: 0, boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.08)', borderRadius: 6 }} />
        {/* pie del cartel: velo para el título */}
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '48%', background: `linear-gradient(to top, ${W.void} 0%, rgba(11,11,11,0.8) 40%, transparent 100%)` }} />
        <Img src={staticFile('brand/wordmark-milk.svg')} style={{ position: 'absolute', left: w * 0.06, top: w * 0.06, height: w * 0.075, opacity: 0.92 }} />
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
            color: W.milk,
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
          }}
        >
          {poster.title}
        </div>
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: w * 0.022, background: poster.color }} />
      </div>

      <div
        style={{
          position: 'absolute',
          right: -sticker * 0.16,
          top: -sticker * 0.18,
          width: sticker,
          height: sticker,
          borderRadius: '50%',
          background: W.acid,
          color: W.void,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          transform: `rotate(-14deg) scale(${pop})`,
          boxShadow: `0 ${sticker * 0.05}px 0 rgba(0,0,0,0.4), 0 0 ${sticker * 0.4 * lit}px rgba(230,59,46,${0.55 * lit})`,
        }}
      >
        <span style={{ fontFamily: FONT_UI, fontWeight: 700, fontSize: sticker * 0.15, letterSpacing: '0.14em', lineHeight: 1 }}>{poster.day}</span>
        <span style={{ fontFamily: FONT_DISPLAY, fontSize: sticker * 0.52, lineHeight: 0.9 }}>{poster.num}</span>
      </div>
    </div>
  );
};

export const AgendaWall: React.FC<AgendaWallProps> = ({ posters }) => {
  loadFonts();
  const frame = useCurrentFrame();
  const { width, height, durationInFrames } = useVideoConfig();
  const t = frame / durationInFrames;
  const wide = width > height;

  // Geometría de la pared: dos filas a ladrillo. Una baldosa = una columna por
  // cada dos carteles; el travelling recorre justo una baldosa por bucle.
  const pw = wide ? 360 : 440;
  const ph = pw * 1.25;
  const gap = 56;
  const pitch = pw + gap;
  // En apaisado caben más columnas que carteles: la secuencia se dobla con el
  // orden rotado, así la baldosa es más ancha que el encuadre y ningún cartel
  // sale dos veces en el mismo fotograma.
  const half = Math.ceil(posters.length / 2);
  const slots = wide && posters.length < 12 ? [...posters, ...posters.slice(half), ...posters.slice(0, half)] : posters;
  const perRow = Math.ceil(slots.length / 2);
  const tile = perRow * pitch;
  const top = wide ? 56 : 140;
  const rowShift = pitch * 0.5;
  const dolly = t * tile;

  const placed: Placed[] = [];
  for (let k = -1; k <= 1; k++) {
    slots.forEach((poster, i) => {
      const row = i % 2;
      const col = Math.floor(i / 2);
      const x = col * pitch + row * rowShift - dolly + k * tile;
      if (x < -pw - 320 || x > width + 320) return;
      placed.push({ key: `${k}:${i}`, index: i, x, y: top + row * (ph + gap), poster });
    });
  }

  // Barrido del neón: entra por la izquierda y sale por la derecha una vez por vuelta.
  const sweep = -0.45 + t * 1.9;
  const litOf = (x: number) => Math.max(0, 1 - Math.abs((x + pw / 2) / width - sweep) / 0.24);

  // Luz de sala: late a 120 BPM (16 pulsos en 8 s) y de vez en cuando titila.
  const beat = pulse(t, 16);
  const flicker = 1 - 0.5 * twinkle(t, 2, 0.37, 30);
  const ambient = (0.2 + 0.07 * beat) * flicker;
  // Flash de cámara: dos fotogramas cada dos segundos.
  const inBeat = frame % 60;
  const flash = inBeat === 7 ? 0.26 : inBeat === 8 ? 0.1 : 0;
  // La cámara respira un pelín y se escora con el travelling.
  const yaw = (wide ? -14 : -8) + 1.4 * osc(t);
  const zoom = 1 + 0.012 * pulse(t, 1, 0.25);

  return (
    <AbsoluteFill style={{ backgroundColor: W.void, overflow: 'hidden' }}>
      {/* pared: un negro con algo de textura de pintura */}
      <AbsoluteFill style={{ background: `radial-gradient(120% 90% at 50% 40%, #151515 0%, ${W.void} 70%)` }} />

      <AbsoluteFill style={{ perspective: wide ? 1700 : 1500 }}>
        <AbsoluteFill style={{ transform: `scale(${zoom}) rotateY(${yaw}deg)`, transformOrigin: wide ? '58% 50%' : '50% 36%', transformStyle: 'preserve-3d' }}>
          {placed.map((p) => (
            <Poster key={p.key} p={p} w={pw} h={ph} lit={litOf(p.x)} t={t} />
          ))}
        </AbsoluteFill>
      </AbsoluteFill>

      {/* neón rojo que barre la pared */}
      <AbsoluteFill
        style={{
          background: `linear-gradient(100deg, transparent ${(sweep - 0.26) * 100}%, rgba(230,59,46,0.55) ${sweep * 100}%, transparent ${(sweep + 0.26) * 100}%)`,
          mixBlendMode: 'screen',
        }}
      />
      {/* resplandor ambiente del neón del club */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(${wide ? '55% 70%' : '80% 36%'} at ${wide ? '78% 20%' : '50% 8%'}, ${W.acid}, transparent 70%)`,
          opacity: ambient,
          mixBlendMode: 'screen',
        }}
      />
      {/* viñeta */}
      <AbsoluteFill style={{ background: 'radial-gradient(90% 80% at 50% 45%, transparent 55%, rgba(11,11,11,0.85) 100%)' }} />
      {/* flash */}
      <AbsoluteFill style={{ backgroundColor: '#fff4ec', opacity: flash }} />
      {/* grano */}
      <AbsoluteFill style={{ opacity: 0.08, mixBlendMode: 'overlay' }}>
        <svg width={width} height={height}>
          <filter id="agenda-grain">
            <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed={frame % 24} stitchTiles="stitch" />
            <feColorMatrix type="saturate" values="0" />
          </filter>
          <rect width={width} height={height} filter="url(#agenda-grain)" />
        </svg>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
