import React from 'react';
import { AbsoluteFill, Img, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { FONT_UI, osc, pulse, rand } from '../lib/tokens';
import { loadFonts } from '../lib/fonts';
import { resolveFlyer } from '../lib/event';
import { type Poster, type PostersProps } from '../lib/poster';

/**
 * Héroe de /agenda «Cuarto oscuro»: las fotos de las próximas noches cuelgan
 * de un hilo con pinzas en un cuarto de revelado, bajo la luz roja de
 * seguridad. La cámara avanza muy despacio a lo largo del hilo; cada copia
 * entra por la derecha en blanco, todavía mojada, y se va revelando conforme
 * la cámara llega a ella. Las copias se mecen apenas con la corriente, la
 * bombilla respira, flota algo de polvo y, una vez por vuelta, una gota se
 * forma en una esquina y cae. Abajo, la cubeta devuelve el reflejo. Nada
 * parpadea, nada golpea: es un fondo que acompaña.
 *
 * Bucle perfecto de 20 s: la cámara recorre justo una tira de copias por
 * vuelta y todo lo demás oscila un número entero de ciclos.
 */
export const AGENDA_DARKROOM_SECONDS = 20;

const PAPER = '#d9d1c5';
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

type Hung = { key: string; i: number; x: number; y: number; poster: Poster; c: number; phase: number; drip: boolean };

/** Una copia colgada: pinzas, papel con borde, la foto revelándose y la nota a lápiz. */
const Print: React.FC<{ h: Hung; w: number; ph: number; dev: number; t: number }> = ({ h, w, ph, dev, t }) => {
  const sway = 0.9 * osc(t, h.c, h.phase);
  const border = w * 0.045;
  const foot = w * 0.16;
  const wet = Math.max(0, 1 - dev * 1.4);
  // la gota: se forma durante un 8 % de la vuelta y cae en un 3 %
  const u = (t - 0.45 + 1) % 1;
  const forming = clamp(u / 0.08);
  const fall = u > 0.08 ? clamp((u - 0.08) / 0.03) : 0;
  const dropOn = h.drip && u < 0.11;
  return (
    <div style={{ position: 'absolute', left: h.x, top: h.y, width: w, height: ph, transformOrigin: '50% 0%', transform: `rotate(${sway}deg)` }}>
      {[0.14, 0.86].map((f, k) => (
        <div
          key={k}
          style={{
            position: 'absolute',
            left: w * f - 8,
            top: -26,
            width: 16,
            height: 48,
            borderRadius: 4,
            background: 'linear-gradient(90deg, #4a3328, #2b1c15)',
            boxShadow: '0 2px 3px rgba(0,0,0,0.6)',
          }}
        />
      ))}
      <div style={{ position: 'absolute', inset: 0, background: PAPER, boxShadow: '0 30px 50px -20px rgba(0,0,0,0.9), 0 0 0 1px rgba(0,0,0,0.25)' }}>
        <div style={{ position: 'absolute', left: border, right: border, top: border, bottom: foot, overflow: 'hidden', background: '#cfc6b9' }}>
          <Img
            src={resolveFlyer(h.poster.src) ?? staticFile('flyers/agenda-01.jpg')}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              filter: `grayscale(1) contrast(${0.2 + 0.85 * dev}) brightness(${1.35 - 0.4 * dev})`,
              opacity: 0.06 + 0.94 * Math.pow(dev, 1.3),
            }}
          />
          <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(160deg, rgba(255,255,255,0.35), transparent 55%)', opacity: wet }} />
        </div>
        <div
          style={{
            position: 'absolute',
            left: border,
            right: border,
            bottom: foot * 0.34,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            fontFamily: FONT_UI,
            fontWeight: 600,
            fontSize: w * 0.05,
            color: '#5a5149',
            letterSpacing: '0.04em',
            whiteSpace: 'nowrap',
          }}
        >
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{h.poster.title}</span>
          <span style={{ marginLeft: 12, fontWeight: 700, flexShrink: 0 }}>
            {h.poster.day} {h.poster.num}
          </span>
        </div>
      </div>
      {dropOn && (
        <div
          style={{
            position: 'absolute',
            left: w * 0.1,
            top: ph - 4 + fall * fall * 900,
            width: 6 + 6 * forming,
            height: 8 + 10 * forming,
            borderRadius: '50% 50% 55% 55%',
            background: 'linear-gradient(180deg, rgba(255,255,255,0.75), rgba(255,255,255,0.35))',
            boxShadow: '0 0 6px rgba(255,255,255,0.3)',
          }}
        />
      )}
    </div>
  );
};

/** Polvo que flota despacio en la luz: ciclos enteros por vuelta. */
const Motes: React.FC<{ t: number; width: number; height: number }> = ({ t, width, height }) => (
  <AbsoluteFill>
    {Array.from({ length: 40 }, (_, j) => {
      const dir = rand(j + 6) > 0.5 ? 1 : -1;
      const x = (rand(j) + 0.02 * osc(t, 1, rand(j + 1))) * width;
      const y = ((rand(j + 2) + dir * t + 2) % 1) * height;
      const s = 2 + rand(j + 3) * 3;
      return (
        <div
          key={j}
          style={{
            position: 'absolute',
            left: x,
            top: y,
            width: s,
            height: s,
            borderRadius: '50%',
            background: '#ffd9d3',
            opacity: 0.12 + 0.18 * pulse(t, 2, rand(j + 4)),
            filter: 'blur(0.8px)',
          }}
        />
      );
    })}
  </AbsoluteFill>
);

export const AgendaDarkroom: React.FC<PostersProps> = ({ posters }) => {
  loadFonts();
  const frame = useCurrentFrame();
  const { width, height, durationInFrames } = useVideoConfig();
  const t = frame / durationInFrames;
  const wide = width > height;

  // Copias: una fila en apaisado, dos en vertical (la segunda, a medio paso y con las noches rotadas).
  const w = wide ? 360 : 380;
  const ph = w * 1.3;
  const gap = wide ? 70 : 76;
  const pitch = w + gap;
  const n = posters.length;
  const tile = n * pitch;
  const dolly = t * tile;
  const lines = wide ? [150] : [120, 120 + ph + 110];
  const printsBottom = lines[lines.length - 1] + ph;
  const trayTop = wide ? printsBottom + 110 : printsBottom + 90;
  // La copia entra en blanco por la derecha y está revelada del todo al llegar al 22 % del encuadre.
  const xDev = width * 0.72;
  const span = width * 0.5;
  const devOf = (x: number) => clamp((xDev - (x + w / 2)) / span);

  const hung: Hung[] = [];
  lines.forEach((ly, li) => {
    for (let k = -1; k <= 1; k++) {
      for (let i = 0; i < n; i++) {
        const x = i * pitch + k * tile - dolly + (li ? pitch * 0.5 : 0);
        if (x < -w - 100 || x > width + 100) continue;
        hung.push({
          key: `${li}:${k}:${i}`,
          i,
          x,
          y: ly,
          poster: posters[(i + li * Math.ceil(n / 2)) % n],
          c: 2 + ((i + li) % 2),
          phase: rand(i * 3 + li),
          drip: li === 0 && i === 2,
        });
      }
    }
  });

  const breath = 0.86 + 0.14 * pulse(t, 2, 0.1);
  const zoom = 1 + 0.006 * pulse(t, 1, 0.25);
  const bulbX = width * (wide ? 0.72 : 0.66);
  const wallPeriod = (0.85 * tile) / 4;

  const prints = (
    <>
      {lines.map((ly) => (
        <svg key={ly} width={width} height={height} style={{ position: 'absolute', inset: 0 }}>
          <path d={`M -200 ${ly - 16} Q ${width / 2} ${ly - 2} ${width + 200} ${ly - 16}`} fill="none" stroke="#3a2f2a" strokeWidth={2.5} />
          <path d={`M -200 ${ly - 17} Q ${width / 2} ${ly - 3} ${width + 200} ${ly - 17}`} fill="none" stroke="rgba(255,200,180,0.22)" strokeWidth={1} />
        </svg>
      ))}
      {hung.map((h) => (
        <Print key={h.key} h={h} w={w} ph={ph} dev={devOf(h.x)} t={t} />
      ))}
    </>
  );

  return (
    <AbsoluteFill style={{ backgroundColor: '#070404', overflow: 'hidden' }}>
      <AbsoluteFill style={{ transform: `scale(${zoom})` }}>
        {/* la pared del cuarto, con su textura, un poco más lenta que las copias (paralaje) */}
        <AbsoluteFill style={{ background: `radial-gradient(80% 70% at ${bulbX}px 0%, #2a1412 0%, #130807 50%, #070404 100%)` }} />
        <svg width={width} height={height} style={{ position: 'absolute', inset: 0, opacity: 0.28 }}>
          <defs>
            <filter id="dark-wall" x="0" y="0" width="100%" height="100%">
              <feTurbulence type="fractalNoise" baseFrequency="0.01" numOctaves="4" seed="9" stitchTiles="stitch" />
              <feColorMatrix type="matrix" values="0 0 0 0 0.5  0 0 0 0 0.3  0 0 0 0 0.28  0 0 0 0.8 0" />
            </filter>
            <pattern id="dark-pat" patternUnits="userSpaceOnUse" width={wallPeriod} height={wallPeriod} patternTransform={`translate(${-0.85 * dolly} 0)`}>
              <rect width={wallPeriod} height={wallPeriod} filter="url(#dark-wall)" />
            </pattern>
          </defs>
          <rect width={width} height={height} fill="url(#dark-pat)" />
        </svg>

        {/* la cubeta: una superficie oscura que devuelve el reflejo, con un leve rizo */}
        <div style={{ position: 'absolute', left: 0, right: 0, top: trayTop, bottom: 0, background: 'linear-gradient(180deg, #2a1210, #130807 40%, #080404)' }} />
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width,
            height,
            transform: `scaleY(-1) skewX(${0.6 * osc(t, 1, 0.3)}deg)`,
            transformOrigin: `50% ${(printsBottom + trayTop) / 2}px`,
            filter: 'blur(6px)',
            opacity: 0.38,
            WebkitMaskImage: `linear-gradient(to bottom, transparent ${printsBottom - 420}px, black ${printsBottom - 40}px, black ${printsBottom}px, transparent ${printsBottom}px)`,
            maskImage: `linear-gradient(to bottom, transparent ${printsBottom - 420}px, black ${printsBottom - 40}px, black ${printsBottom}px, transparent ${printsBottom}px)`,
          }}
        >
          {prints}
        </div>
        <div style={{ position: 'absolute', left: 0, right: 0, top: trayTop, height: 1, background: 'rgba(255,140,120,0.28)' }} />

        {prints}

        {/* la bombilla roja: cable, bulbo y su halo, respirando despacio */}
        <div style={{ position: 'absolute', left: bulbX - 1, top: 0, width: 2, height: 64, background: '#1c1210' }} />
        <div
          style={{
            position: 'absolute',
            left: bulbX - 18,
            top: 60,
            width: 36,
            height: 36,
            borderRadius: '50%',
            background: 'radial-gradient(circle at 40% 35%, #ffe0da, #ff5a46 45%, #b8261b 80%)',
            boxShadow: `0 0 ${60 * breath}px ${18 * breath}px rgba(255,70,50,${0.55 * breath})`,
          }}
        />
        <AbsoluteFill
          style={{
            background: `radial-gradient(60% 55% at ${bulbX}px 70px, rgba(255,90,70,0.75), transparent 70%)`,
            opacity: breath,
            mixBlendMode: 'screen',
          }}
        />
        <Motes t={t} width={width} height={height} />
      </AbsoluteFill>

      {/* luz de seguridad: todo el cuarto en rojo, más claro cerca de la bombilla */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(75% 75% at ${bulbX}px 0%, #ff7a68 0%, #d8402c 45%, #5a1a12 100%)`,
          mixBlendMode: 'multiply',
        }}
      />
      <AbsoluteFill style={{ backgroundColor: '#000', opacity: (1 - breath) * 0.4 }} />
      <AbsoluteFill style={{ background: 'radial-gradient(85% 80% at 50% 40%, transparent 55%, rgba(5,2,2,0.6) 100%)' }} />
      <AbsoluteFill style={{ opacity: 0.05, mixBlendMode: 'overlay' }}>
        <svg width={width} height={height}>
          <filter id="dark-grain">
            <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed={frame % 24} stitchTiles="stitch" />
            <feColorMatrix type="saturate" values="0" />
          </filter>
          <rect width={width} height={height} filter="url(#dark-grain)" />
        </svg>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
