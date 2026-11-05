import React from 'react';
import { AbsoluteFill, Img, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { FONT_DISPLAY, FONT_UI, osc, pulse, rand } from '../lib/tokens';
import { loadFonts } from '../lib/fonts';
import { resolveFlyer } from '../lib/event';
import { B, type Poster, type PostersProps } from '../lib/poster';

/**
 * Héroe de /agenda «Taquilla»: la tira de entradas de las próximas noches
 * saliendo de la impresora térmica de la taquilla. El papel llega en blanco
 * (sólo con la matriz roja preimpresa y la marca de agua) y, al pasar bajo el
 * cabezal, se imprime la noche: la foto, el título, la fecha, la sala y el
 * código de barras. La tira avanza tan despacio que casi no se nota, sobre
 * una mesa oscura con un foco cálido y el rojo del neón del club entrando
 * por el lado del cabezal. Nada parpadea ni golpea.
 *
 * Bucle perfecto de 30 s: la tira avanza justo una vuelta de seis entradas y
 * la luz respira un número entero de veces.
 */
export const AGENDA_TAQUILLA_SECONDS = 30;

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ROOMS = ['Sala Principal', 'Sótano', 'Sala Principal', 'Sótano', 'Sala Principal', 'Sala Principal'];

/** Una entrada: cuerpo (foto, título, datos, código de barras) y matriz roja, unidas por el troquel. */
const Ticket: React.FC<{ poster: Poster; i: number; w: number; h: number; printed: number; vertical: boolean }> = ({ poster, i, w, h, printed, vertical }) => {
  const s = w / 560;
  const stub = w * 0.24;
  const body = w - stub;
  const photo = h * 0.64;
  const pad = 18 * s;
  // Lo impreso hasta ahora: la parte que ya pasó bajo el cabezal (la izquierda en apaisado, la de abajo en vertical).
  const clip = vertical ? `inset(${(1 - printed) * 100}% 0 0 0)` : `inset(0 ${(1 - printed) * 100}% 0 0)`;
  const notch = `radial-gradient(circle ${12 * s}px at ${body}px 0, transparent 98%, #000), radial-gradient(circle ${12 * s}px at ${body}px 100%, transparent 98%, #000)`;
  const num = `0${4120 + i * 37}`;
  const bars: Array<[number, number]> = [];
  let bx = 0;
  for (let k = 0; k < 36; k++) {
    const bw = 1 + Math.floor(rand(i * 50 + k) * 3);
    if (k % 2 === 0) bars.push([bx, bw * 1.6]);
    bx += bw * 2.2;
  }
  return (
    <div
      style={{
        position: 'absolute',
        width: w,
        height: h,
        background: 'linear-gradient(180deg, #171615, #121110)',
        boxShadow: '0 24px 40px -20px rgba(0,0,0,0.9), 0 0 0 1px rgba(255,255,255,0.05)',
        WebkitMaskImage: notch,
        maskImage: notch,
        WebkitMaskComposite: 'source-in',
        maskComposite: 'intersect',
      }}
    >
      <div style={{ position: 'absolute', inset: 0, background: 'repeating-linear-gradient(45deg, rgba(255,255,255,0.035) 0 1px, transparent 1px 7px)' }} />
      <Img src={staticFile('brand/wordmark-milk.svg')} style={{ position: 'absolute', left: body * 0.3, top: h * 0.3, height: h * 0.34, opacity: 0.045 }} />
      <div style={{ position: 'absolute', left: body - 1, top: 10 * s, bottom: 10 * s, borderLeft: '2px dashed rgba(242,239,232,0.28)' }} />
      {vertical ? (
        <div style={{ position: 'absolute', left: 14 * s, right: 14 * s, top: -1, borderTop: '2px dashed rgba(242,239,232,0.18)' }} />
      ) : (
        <div style={{ position: 'absolute', top: 14 * s, bottom: 14 * s, left: -1, borderLeft: '2px dashed rgba(242,239,232,0.18)' }} />
      )}
      {/* matriz preimpresa */}
      <div style={{ position: 'absolute', left: body, top: 0, width: stub, height: h, background: B.acid, color: B.void }}>
        <div
          style={{
            position: 'absolute',
            left: 4 * s,
            top: '50%',
            transform: 'translateY(-50%) rotate(-90deg)',
            fontFamily: FONT_UI,
            fontWeight: 700,
            fontSize: 11 * s,
            letterSpacing: '0.3em',
            whiteSpace: 'nowrap',
          }}
        >
          ENTRADA
        </div>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', paddingLeft: 24 * s }}>
          <span style={{ fontFamily: FONT_UI, fontWeight: 700, fontSize: 13 * s, letterSpacing: '0.18em' }}>{poster.day}</span>
          <span style={{ fontFamily: FONT_DISPLAY, fontSize: h * 0.38, lineHeight: 0.9 }}>{poster.num}</span>
        </div>
        <div style={{ position: 'absolute', right: 10 * s, bottom: 8 * s, fontFamily: FONT_UI, fontWeight: 700, fontSize: 10 * s, letterSpacing: '0.12em', opacity: 0.75, clipPath: clip }}>
          Nº {num}
        </div>
      </div>
      {/* lo que imprime el cabezal */}
      <div style={{ position: 'absolute', left: 0, top: 0, width: body, height: h, clipPath: clip }}>
        <div style={{ position: 'absolute', left: pad, top: (h - photo) / 2, width: photo, height: photo, overflow: 'hidden', borderRadius: 4 * s, background: '#0b0b0b' }}>
          <Img
            src={resolveFlyer(poster.src) ?? staticFile('flyers/agenda-01.jpg')}
            style={{ width: '100%', height: '100%', objectFit: 'cover', filter: 'saturate(0.7) contrast(1.05) brightness(0.92)' }}
          />
          <div style={{ position: 'absolute', inset: 0, background: 'repeating-linear-gradient(0deg, rgba(0,0,0,0.12) 0 1px, transparent 1px 3px)' }} />
        </div>
        <Img src={staticFile('brand/wordmark-milk.svg')} style={{ position: 'absolute', left: pad * 2 + photo, top: pad, height: 16 * s, opacity: 0.9 }} />
        <div style={{ position: 'absolute', right: pad, top: pad - 2 * s, fontFamily: FONT_UI, fontWeight: 700, fontSize: 12 * s, color: B.ash, letterSpacing: '0.1em' }}>
          {poster.num.length > 1 ? '15 €' : '12 €'}
        </div>
        <div
          style={{
            position: 'absolute',
            left: pad * 2 + photo,
            right: pad,
            top: pad + 26 * s,
            fontFamily: FONT_DISPLAY,
            fontSize: 27 * s,
            lineHeight: 0.95,
            textTransform: 'uppercase',
            color: B.milk,
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
          }}
        >
          {poster.title}
        </div>
        <div
          style={{
            position: 'absolute',
            left: pad * 2 + photo,
            right: pad,
            bottom: pad + 30 * s,
            fontFamily: FONT_UI,
            fontWeight: 600,
            fontSize: 11.5 * s,
            color: B.ash,
            letterSpacing: '0.08em',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {poster.day} {poster.num} · 23:59 · {ROOMS[i % ROOMS.length].toUpperCase()}
        </div>
        <svg style={{ position: 'absolute', left: pad * 2 + photo, bottom: pad }} width={bx * s} height={22 * s} viewBox={`0 0 ${bx} 22`} preserveAspectRatio="none">
          {bars.map(([x, bw], k) => (
            <rect key={k} x={x} y={0} width={bw} height={22} fill={B.milk} opacity={0.85} />
          ))}
        </svg>
      </div>
    </div>
  );
};

export const AgendaTaquilla: React.FC<PostersProps> = ({ posters }) => {
  loadFonts();
  const frame = useCurrentFrame();
  const { width, height, durationInFrames } = useVideoConfig();
  const t = frame / durationInFrames;
  const vertical = height > width;

  // La tira es continua: una entrada tras otra, sin hueco. En apaisado corre hacia la izquierda; en vertical, hacia abajo.
  const w = vertical ? 760 : 560;
  const h = vertical ? 340 : 250;
  const pitch = vertical ? h : w;
  const n = posters.length;
  const tile = n * pitch;
  const dolly = t * tile;
  const head = vertical ? height * 0.22 : width * 0.74;
  const stripX = vertical ? (width - w) / 2 : 0;
  const stripY = vertical ? 0 : height * 0.5 - h / 2;

  const tickets: Array<{ key: string; i: number; pos: number; printed: number }> = [];
  for (let k = -1; k <= 1; k++) {
    for (let i = 0; i < n; i++) {
      // apaisado: borde izquierdo; vertical: borde superior. En t=0 la entrada 0 está entrando en el cabezal.
      const pos = vertical ? head - i * pitch - k * tile + dolly - h : head + i * pitch + k * tile - dolly;
      const limit = vertical ? height : width;
      if (pos < -pitch - 60 || pos > limit + 60) continue;
      const printed = vertical ? clamp((pos + h - head) / h) : clamp((head - pos) / w);
      tickets.push({ key: `${k}:${i}`, i, pos, printed });
    }
  }

  const breath = 0.75 + 0.25 * pulse(t, 3, 0.2);
  const led = 0.35 + 0.65 * pulse(t, 6, 0.1);
  const zoom = 1 + 0.006 * pulse(t, 1, 0.25);
  const driftX = 4 * osc(t, 1, 0.1);
  const driftY = 3 * osc(t, 2, 0.3);
  const headLen = (vertical ? w : h) + 80;

  return (
    <AbsoluteFill style={{ backgroundColor: '#0e0d0c', overflow: 'hidden' }}>
      {/* la mesa de la taquilla: madera oscura con veta tenue */}
      <AbsoluteFill style={{ background: 'radial-gradient(90% 80% at 40% 40%, #181614 0%, #0e0d0c 60%, #080808 100%)' }} />
      <svg width={width} height={height} style={{ position: 'absolute', inset: 0, opacity: 0.16 }}>
        <filter id="taq-desk" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency={vertical ? '0.004 0.03' : '0.03 0.004'} numOctaves="3" seed="11" />
          <feColorMatrix type="matrix" values="0 0 0 0 0.55  0 0 0 0 0.45  0 0 0 0 0.38  0 0 0 0.7 0" />
        </filter>
        <rect width={width} height={height} filter="url(#taq-desk)" />
      </svg>

      <AbsoluteFill style={{ perspective: 2400 }}>
        <AbsoluteFill
          style={{
            transform: `translate(${driftX}px, ${driftY}px) scale(${zoom}) ${vertical ? 'rotateX(-4deg)' : 'rotateX(5deg) rotate(-1.5deg)'}`,
            transformOrigin: vertical ? '50% 40%' : '60% 50%',
          }}
        >
          {tickets.map((tk) => (
            <div key={tk.key} style={{ position: 'absolute', left: vertical ? stripX : tk.pos, top: vertical ? tk.pos : stripY }}>
              <Ticket poster={posters[tk.i]} i={tk.i} w={w} h={h} printed={tk.printed} vertical={vertical} />
            </div>
          ))}

          {/* el cabezal: una barra metálica fija; el papel sale por su borde iluminado */}
          <div
            style={{
              position: 'absolute',
              left: vertical ? stripX - 40 : head,
              top: vertical ? head : stripY - 40,
              width: vertical ? headLen : 26,
              height: vertical ? 26 : headLen,
              background: vertical ? 'linear-gradient(180deg, #2c2c2c, #0f0f0f 55%, #262626)' : 'linear-gradient(90deg, #2c2c2c, #0f0f0f 55%, #262626)',
              borderRadius: 4,
              boxShadow: vertical ? '0 10px 24px rgba(0,0,0,0.7), 0 3px 14px rgba(255,225,205,0.25)' : '-10px 0 24px rgba(0,0,0,0.7), -3px 0 14px rgba(255,225,205,0.25)',
            }}
          >
            <div
              style={{
                position: 'absolute',
                ...(vertical ? { left: 30, right: 30, bottom: -1, height: 2 } : { top: 30, bottom: 30, left: -1, width: 2 }),
                background: 'rgba(255,236,220,0.75)',
                boxShadow: '0 0 10px rgba(255,236,220,0.6)',
              }}
            />
            <div
              style={{
                position: 'absolute',
                ...(vertical ? { right: 10, top: 9 } : { left: 9, top: 10 }),
                width: 7,
                height: 7,
                borderRadius: '50%',
                background: B.r3,
                opacity: led,
                boxShadow: `0 0 ${8 * led}px rgba(182,255,46,${0.8 * led})`,
              }}
            />
          </div>
        </AbsoluteFill>
      </AbsoluteFill>

      {/* luz: foco cálido del flexo y el rojo del club por el lado del cabezal */}
      <AbsoluteFill style={{ background: `radial-gradient(${vertical ? '70% 45%' : '55% 70%'} at ${vertical ? '50% 55%' : '30% 40%'}, rgba(255,235,215,0.13), transparent 70%)`, mixBlendMode: 'screen' }} />
      <AbsoluteFill
        style={{
          background: vertical ? 'radial-gradient(80% 40% at 50% 0%, rgba(230,59,46,0.45), transparent 70%)' : 'radial-gradient(45% 90% at 100% 50%, rgba(230,59,46,0.42), transparent 70%)',
          opacity: breath,
          mixBlendMode: 'screen',
        }}
      />
      <AbsoluteFill style={{ background: 'radial-gradient(85% 80% at 50% 45%, transparent 55%, rgba(6,5,5,0.7) 100%)' }} />
      <AbsoluteFill style={{ opacity: 0.05, mixBlendMode: 'overlay' }}>
        <svg width={width} height={height}>
          <filter id="taq-grain">
            <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed={frame % 24} stitchTiles="stitch" />
            <feColorMatrix type="saturate" values="0" />
          </filter>
          <rect width={width} height={height} filter="url(#taq-grain)" />
        </svg>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
