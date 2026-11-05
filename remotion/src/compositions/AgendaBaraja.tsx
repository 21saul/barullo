import React from 'react';
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { osc, pulse, rand, twinkle } from '../lib/tokens';
import { loadFonts } from '../lib/fonts';
import { B, Flyer, Sticker, type PostersProps } from '../lib/poster';

/**
 * Héroe de /agenda «Baraja»: una mesa de fieltro negro bajo un foco, con el
 * neón del club entrando por la izquierda. Alguien reparte los carteles de
 * las próximas noches como cartas: cada dos pulsos (120 BPM) cae uno desde
 * fuera del encuadre, girando, rebota al aterrizar —la mesa tiembla— y
 * recibe la pegatina roja de la fecha. Con las seis en abanico, un respiro,
 * y en el último segundo las barre de un manotazo hacia la izquierda para
 * empezar de nuevo. Bucle perfecto de 8 s: la mesa está vacía al principio y
 * al final.
 */
export const AGENDA_BARAJA_SECONDS = 8;
const SHAKE: Array<[number, number]> = [
  [0, 7],
  [0, -4],
];

export const AgendaBaraja: React.FC<PostersProps> = ({ posters }) => {
  loadFonts();
  const frame = useCurrentFrame();
  const { width, height, fps, durationInFrames } = useVideoConfig();
  const t = frame / durationInFrames;
  const wide = width > height;
  const cards = posters.slice(0, 6);
  const n = cards.length;
  const w = wide ? 400 : 470;
  const h = w * 1.25;
  const cx = width / 2 - w / 2;
  const cy = (wide ? height * 0.5 : height * 0.4) - h / 2;
  const spreadX = wide ? 190 : 76;
  const spreadY = wide ? 6 : 26;
  const dealEvery = 30;
  const sweepAt = 210;
  // golpe en la mesa cuando aterriza cada carta (6 frames después de salir)
  const land = (frame - 6) % dealEvery;
  const landing = frame >= 6 && frame < n * dealEvery + 6 && land < 2 ? SHAKE[land] : [0, 0];
  const zoom = 1 + 0.02 * pulse(t, 1, 0.25);
  const spot = 1 - 0.08 * twinkle(t, 5, 0.3, 20);
  const inBeat = frame % 60;
  const flash = inBeat === 7 ? 0.2 : inBeat === 8 ? 0.07 : 0;

  return (
    <AbsoluteFill style={{ backgroundColor: B.void, overflow: 'hidden' }}>
      <AbsoluteFill
        style={{
          background: `radial-gradient(${wide ? '55% 70%' : '80% 45%'} at 50% ${wide ? 55 : 40}%, #2c2c2c 0%, #121212 45%, ${B.void} 85%)`,
          opacity: spot,
        }}
      />
      <AbsoluteFill
        style={{
          background: 'radial-gradient(60% 50% at 0% 20%, rgba(230,59,46,0.35), transparent 70%)',
          opacity: 0.6 + 0.4 * pulse(t, 16),
          mixBlendMode: 'screen',
        }}
      />
      <AbsoluteFill style={{ opacity: 0.12, mixBlendMode: 'overlay' }}>
        <svg width={width} height={height}>
          <filter id="baraja-felt">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="5" stitchTiles="stitch" />
            <feColorMatrix type="saturate" values="0" />
          </filter>
          <rect width={width} height={height} filter="url(#baraja-felt)" />
        </svg>
      </AbsoluteFill>

      <AbsoluteFill style={{ perspective: 1900 }}>
        <AbsoluteFill
          style={{
            transform: `translate(${landing[0]}px, ${landing[1]}px) scale(${zoom}) rotateX(${wide ? 42 : 38}deg)`,
            transformOrigin: `50% ${wide ? 60 : 50}%`,
            transformStyle: 'preserve-3d',
          }}
        >
          {cards.map((poster, i) => {
            const u = frame - i * dealEvery;
            if (u < 0) return null;
            const s = spring({ frame: u, fps, config: { damping: 13, stiffness: 150, mass: 0.9 } });
            const s2 = spring({ frame: Math.max(0, u - 9), fps, config: { damping: 9, stiffness: 230, mass: 0.6 } });
            const fx = cx + (i - (n - 1) / 2) * spreadX;
            const fy = cy + (i - (n - 1) / 2) * spreadY;
            const frot = (i - (n - 1) / 2) * 6 + (rand(i) - 0.5) * 4;
            // llega desde arriba a la derecha, girando, y cae con rebote
            let x = fx + (1 - s) * 1100;
            let y = fy - (1 - s) * 1300;
            let rot = frot + (1 - s) * 70;
            const z = (1 - s) * 420;
            let op = 1;
            const sw = frame - sweepAt - (n - 1 - i) * 2;
            if (sw >= 0) {
              x -= sw * sw * 9;
              rot -= sw * 5;
              y += sw * 6;
              op = Math.max(0, 1 - sw / 26);
            }
            const breathe = 0.5 * osc(t, 8, i * 0.13);
            const sticker = w * 0.3;
            return (
              <React.Fragment key={i}>
                <div
                  style={{
                    position: 'absolute',
                    left: x + 20,
                    top: y + 30,
                    width: w,
                    height: h,
                    borderRadius: 10,
                    background: 'rgba(0,0,0,0.6)',
                    filter: `blur(${16 + (1 - s) * 50}px)`,
                    transform: `rotate(${rot}deg) scale(${1 + (1 - s) * 0.6})`,
                    opacity: op * (0.3 + 0.5 * s),
                  }}
                />
                <div
                  style={{
                    position: 'absolute',
                    left: x,
                    top: y,
                    width: w,
                    height: h,
                    transform: `translateZ(${z}px) rotate(${rot + breathe}deg)`,
                    opacity: op,
                    boxShadow: '0 2px 0 rgba(255,255,255,0.05)',
                  }}
                >
                  <Flyer poster={poster} w={w} lit={0.9} radius={10} />
                  {u >= 9 && (
                    <Sticker
                      poster={poster}
                      size={sticker}
                      glow={0.4}
                      style={{
                        right: -sticker * 0.14,
                        top: -sticker * 0.16,
                        opacity: Math.min(1, (u - 9) / 1.5),
                        transform: `rotate(${-12 - (1 - s2) * 45}deg) scale(${1 + (1 - s2) * 1.8})`,
                      }}
                    />
                  )}
                </div>
              </React.Fragment>
            );
          })}
        </AbsoluteFill>
      </AbsoluteFill>

      <AbsoluteFill style={{ backgroundColor: '#fff4ec', opacity: flash }} />
      <AbsoluteFill style={{ background: 'radial-gradient(90% 80% at 50% 45%, transparent 55%, rgba(11,11,11,0.85) 100%)' }} />
      <AbsoluteFill style={{ opacity: 0.08, mixBlendMode: 'overlay' }}>
        <svg width={width} height={height}>
          <filter id="baraja-grain">
            <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed={frame % 24} stitchTiles="stitch" />
            <feColorMatrix type="saturate" values="0" />
          </filter>
          <rect width={width} height={height} filter="url(#baraja-grain)" />
        </svg>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
