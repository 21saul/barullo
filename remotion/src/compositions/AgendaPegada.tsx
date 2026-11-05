import React from 'react';
import { AbsoluteFill, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { FONT_SCRIBBLE, osc, pulse, rand, twinkle } from '../lib/tokens';
import { loadFonts } from '../lib/fonts';
import { B, Flyer, SCRAWLS, Sticker, torn, type Poster, type PostersProps } from '../lib/poster';

/**
 * Héroe de /agenda «Pegada»: la cartelera, pero viva. La cámara avanza por
 * una pared de hormigón negro llena de restos de carteles viejos, cinta y
 * pintadas; en el tercio derecho del encuadre, a cada dos pulsos (120 BPM),
 * alguien pega de un golpe el cartel de la siguiente noche —con brillo de
 * engrudo— y, un instante después, le planta la pegatina roja de la fecha.
 * Por delante pasan farolas y un rótulo colgante con el neón de Barullo, que
 * parpadea y baña de rojo los carteles que tiene cerca. Llueve. Abajo, en
 * vertical, el suelo mojado devuelve el reflejo. Cada pulso la cámara da un
 * respingo y cada dos segundos salta el flash de una cámara.
 *
 * Bucle perfecto de 8 s: la pared se repite cada `tile`; el travelling avanza
 * una baldosa justa por vuelta; rótulo y farolas van a velocidades que son
 * múltiplos exactos; todo lo demás oscila un número entero de ciclos.
 */
export const AGENDA_PEGADA_SECONDS = 8;

/** Huecos por baldosa (4 columnas × 2 filas). Con 6 noches, la 3 y la 4 repiten, lejos de sí mismas. */
const ORDER = [0, 1, 2, 3, 4, 5, 2, 3];
const SHAKE: Array<[number, number]> = [[-9, 6], [7, -4], [-3, 2]];

type Slot = { key: string; i: number; x: number; y: number; u: number; poster: Poster; old: Poster };

/** Lo que hay debajo: un cartel de otra noche, rasgado y descolorido, cinta, engrudo y una pintada. */
const OldWall: React.FC<{ slot: Slot; w: number; h: number }> = ({ slot, w, h }) => {
  const s = slot.i * 13 + 5;
  const rot = (rand(s) - 0.5) * 9;
  const scrawl = SCRAWLS[Math.floor(rand(s + 2) * SCRAWLS.length)];
  return (
    <>
      <div
        style={{
          position: 'absolute',
          left: slot.x + w * 0.04,
          top: slot.y - h * 0.03,
          width: w * 0.96,
          height: h * 1.02,
          transform: `rotate(${rot}deg)`,
          clipPath: torn(s),
          opacity: 0.85,
        }}
      >
        <Flyer poster={slot.old} w={w} old radius={2} />
      </div>
      {[0, 1].map((k) => (
        <div
          key={k}
          style={{
            position: 'absolute',
            left: slot.x + (k ? w * 0.72 : w * 0.02),
            top: slot.y + (k ? h * 0.9 : -8),
            width: 74,
            height: 22,
            background: 'rgba(232,216,180,0.32)',
            transform: `rotate(${k ? 38 : -42}deg)`,
            boxShadow: '0 1px 2px rgba(0,0,0,0.4)',
          }}
        />
      ))}
      <div
        style={{
          position: 'absolute',
          left: slot.x - 60 + rand(s + 4) * 200,
          top: slot.y + h * 0.7,
          width: 320,
          height: 200,
          background: 'radial-gradient(closest-side, rgba(255,255,255,0.045), transparent)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: slot.x + (rand(s + 6) - 0.2) * w,
          top: slot.y + rand(s + 7) * h,
          fontFamily: FONT_SCRIBBLE,
          fontSize: 36 + rand(s + 8) * 36,
          color: B.milk,
          opacity: 0.14,
          transform: `rotate(${(rand(s + 9) - 0.5) * 24}deg)`,
          whiteSpace: 'nowrap',
        }}
      >
        {scrawl}
      </div>
    </>
  );
};

/** El cartel nuevo: llega de golpe desde la cámara, se asienta con rebote y recibe la pegatina. */
const Pasted: React.FC<{ slot: Slot; w: number; h: number; lit: number; fps: number }> = ({ slot, w, h, lit, fps }) => {
  const { u, i } = slot;
  if (u < 0) return null;
  const rot = (((i * 37) % 7) - 3) * 0.9;
  const s = spring({ frame: u, fps, config: { damping: 12, stiffness: 190, mass: 0.8 } });
  const s2 = spring({ frame: Math.max(0, u - 7), fps, config: { damping: 9, stiffness: 230, mass: 0.6 } });
  const sticker = w * 0.32;
  const sheen = u >= 2 && u <= 18 ? (u - 2) / 16 : -1;
  return (
    <div
      style={{
        position: 'absolute',
        left: slot.x,
        top: slot.y,
        width: w,
        height: h,
        opacity: Math.min(1, 0.3 + u / 2),
        transform: `rotate(${rot + (1 - s) * 7}deg) scale(${1 + (1 - s) * 0.5}) skewX(${(1 - s) * 3}deg)`,
        boxShadow: `0 ${22 + (1 - s) * 60}px ${44 + (1 - s) * 40}px -18px rgba(0,0,0,0.95), 0 2px 0 rgba(255,255,255,0.04)`,
      }}
    >
      <Flyer poster={slot.poster} w={w} lit={lit} />
      {sheen >= 0 && (
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            height: '45%',
            top: `${-45 + sheen * 145}%`,
            background: 'linear-gradient(175deg, transparent 20%, rgba(255,255,255,0.22) 50%, transparent 80%)',
            mixBlendMode: 'screen',
          }}
        />
      )}
      <div style={{ position: 'absolute', inset: 0, borderRadius: 6, background: B.acid, opacity: 0.2 * lit, mixBlendMode: 'screen' }} />
      {u >= 7 && (
        <Sticker
          poster={slot.poster}
          size={sticker}
          glow={lit}
          style={{
            right: -sticker * 0.16,
            top: -sticker * 0.18,
            opacity: Math.min(1, (u - 7) / 1.5),
            transform: `rotate(${-14 - (1 - s2) * 40}deg) scale(${1 + (1 - s2) * 1.6})`,
          }}
        />
      )}
    </div>
  );
};

/** Rótulo colgante con el wordmark en tubo de neón: tres capas enmascaradas (halo, tubo, filamento). */
const Sign: React.FC<{ x: number; w: number; on: number; wide: boolean }> = ({ x, w, on, wide }) => {
  const h = w * 0.36;
  const top = wide ? 18 : 30;
  const mask: React.CSSProperties = {
    position: 'absolute',
    inset: `${h * 0.18}px ${w * 0.08}px`,
    WebkitMaskImage: `url(${staticFile('brand/wordmark-milk.svg')})`,
    maskImage: `url(${staticFile('brand/wordmark-milk.svg')})`,
    WebkitMaskSize: 'contain',
    maskSize: 'contain',
    WebkitMaskRepeat: 'no-repeat',
    maskRepeat: 'no-repeat',
    WebkitMaskPosition: 'center',
    maskPosition: 'center',
  };
  return (
    <div style={{ position: 'absolute', left: x, top, width: w, height: h }}>
      <div style={{ position: 'absolute', left: w * 0.5 - 3, top: -top, width: 6, height: top + 4, background: '#1a1a1a' }} />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: 'linear-gradient(180deg, #171717, #0a0a0a)',
          borderRadius: 8,
          boxShadow: '0 30px 60px -20px rgba(0,0,0,0.9), inset 0 0 0 2px #222',
        }}
      />
      <div style={{ position: 'absolute', inset: 0, filter: 'blur(28px)', opacity: 0.9 * on }}>
        <div style={{ ...mask, background: '#ff2416' }} />
      </div>
      <div style={{ position: 'absolute', inset: 0, filter: 'blur(7px)', opacity: on }}>
        <div style={{ ...mask, background: '#ff4a3a' }} />
      </div>
      <div style={{ ...mask, background: '#ffd9d3', opacity: 0.35 + 0.65 * on }} />
    </div>
  );
};

/** Lluvia fina en primer plano: cada gota cae un número entero de veces por vuelta. */
const Rain: React.FC<{ width: number; height: number; t: number }> = ({ width, height, t }) => (
  <AbsoluteFill>
    {Array.from({ length: 56 }, (_, j) => {
      const c = 3 + Math.floor(rand(j + 9) * 3);
      const len = 50 + rand(j + 1) * 70;
      const y = ((rand(j + 3) + c * t) % 1) * (height + 240) - 120;
      return (
        <div
          key={j}
          style={{
            position: 'absolute',
            left: rand(j) * width * 1.1 - width * 0.05,
            top: y,
            width: 2,
            height: len,
            background: `linear-gradient(to bottom, transparent, rgba(242,239,232,${0.1 + 0.18 * rand(j + 5)}))`,
            transform: 'rotate(7deg)',
            filter: 'blur(0.6px)',
          }}
        />
      );
    })}
  </AbsoluteFill>
);

export const AgendaPegada: React.FC<PostersProps> = ({ posters }) => {
  loadFonts();
  const frame = useCurrentFrame();
  const { width, height, durationInFrames, fps } = useVideoConfig();
  const t = frame / durationInFrames;
  const wide = width > height;

  // Geometría de la pared: dos filas a ladrillo, cuatro columnas por baldosa.
  const pw = wide ? 360 : 440;
  const ph = pw * 1.25;
  const gap = 56;
  const pitch = pw + gap;
  const tile = 4 * pitch;
  const top = wide ? 56 : 140;
  const rowBottom = top + 2 * ph + gap;
  // El punto de pegada cae en un pulso (múltiplo de 1/16 de baldosa): un cartel cada dos pulsos.
  const xPaste = (tile * (wide ? 12 : 6)) / 16;
  const dolly = t * tile;
  const slots = ORDER.map((o) => posters[o % posters.length]);

  const placed: Slot[] = [];
  for (let k = -1; k <= 1; k++) {
    slots.forEach((poster, i) => {
      const row = i % 2;
      const col = Math.floor(i / 2);
      const x0 = col * pitch + row * (pitch / 2) + k * tile;
      const x = x0 - dolly;
      if (x < -pw - 200 || x > width + 200) return;
      // frames desde que la cámara llegó al punto de pegada de este hueco (negativo: aún sin pegar)
      const u = frame - ((x0 - xPaste) / tile) * durationInFrames;
      placed.push({ key: `${k}:${i}`, i, x, y: top + row * (ph + gap), u, poster, old: slots[(i + 3) % slots.length] });
    });
  }

  // Rótulo colgante en primer plano: paralaje (1,25×) y una pasada por vuelta.
  const signW = wide ? 400 : 440;
  const signs: number[] = [];
  for (let m = -1; m <= 2; m++) {
    const sx = 0.42 * tile - 1.25 * dolly + m * 1.25 * tile;
    if (sx > -signW - 400 && sx < width + 400) signs.push(sx);
  }
  const neonOn = Math.max(0.06, 1 - 0.95 * twinkle(t, 7, 0.13, 40) - 0.6 * twinkle(t, 11, 0.61, 70));
  const signC = signs.length ? signs.reduce((a, b) => (Math.abs(a - width / 2) < Math.abs(b - width / 2) ? a : b)) + signW / 2 : -9999;
  const litOf = (x: number) => neonOn * Math.max(0, 1 - Math.abs(x + pw / 2 - signC) / (wide ? 760 : 820));

  // Farolas en primer plano, desenfocadas: 1,6× de velocidad, una cada 0,8 baldosas.
  const poles: number[] = [];
  for (let m = -2; m <= 2; m++) {
    const px = 0.3 * tile - 1.6 * dolly + m * 0.8 * tile;
    if (px > -80 && px < width + 80) poles.push(px);
  }

  // Cámara: respingo en cada pulso, sacudida cuando cae un cartel, mano no del todo quieta.
  const beat = pulse(t, 16);
  const punch = Math.exp(-((t * 16) % 1) * 7);
  const zoom = 1 + 0.014 * punch;
  const sb = frame % 30;
  const shake = sb < 3 ? SHAKE[sb] : [0, 0];
  const swayX = 5 * osc(t, 2, 0.1) + 3 * osc(t, 5, 0.7) + shake[0];
  const swayY = 4 * osc(t, 3, 0.4) + shake[1];
  const roll = 0.25 * osc(t, 1, 0.2);
  const yaw = (wide ? -13 : -8) + 1.2 * osc(t, 1, 0.5);
  const inBeat = frame % 60;
  const flash = inBeat === 7 ? 0.22 : inBeat === 8 ? 0.08 : 0;
  const ambient = (0.14 + 0.06 * beat) * neonOn;

  const wall = (
    <AbsoluteFill style={{ transform: `rotateY(${yaw}deg)`, transformOrigin: wide ? '58% 50%' : '50% 36%', transformStyle: 'preserve-3d' }}>
      <svg width={width * 1.3} height={height} style={{ position: 'absolute', left: -width * 0.15, top: 0 }}>
        <defs>
          <filter id="peg-wall" x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.012" numOctaves="4" seed="3" stitchTiles="stitch" />
            <feColorMatrix type="matrix" values="0 0 0 0 0.1  0 0 0 0 0.1  0 0 0 0 0.1  0 0 0 0.9 0" />
          </filter>
          <pattern id="peg-pat" patternUnits="userSpaceOnUse" width={pitch} height={pitch} patternTransform={`translate(${-dolly} 0)`}>
            <rect width={pitch} height={pitch} filter="url(#peg-wall)" />
          </pattern>
        </defs>
        <rect width={width * 1.3} height={height} fill="url(#peg-pat)" opacity={0.5} />
      </svg>
      {placed.map((p) => (
        <OldWall key={`o${p.key}`} slot={p} w={pw} h={ph} />
      ))}
      {placed.map((p) => (
        <Pasted key={p.key} slot={p} w={pw} h={ph} lit={litOf(p.x)} fps={fps} />
      ))}
    </AbsoluteFill>
  );

  return (
    <AbsoluteFill style={{ backgroundColor: B.void, overflow: 'hidden' }}>
      <AbsoluteFill style={{ background: `radial-gradient(120% 90% at 50% 40%, #141414 0%, ${B.void} 70%)` }} />

      <AbsoluteFill style={{ perspective: wide ? 1700 : 1500 }}>
        <AbsoluteFill style={{ transform: `translate(${swayX}px, ${swayY}px) rotate(${roll}deg) scale(${zoom})` }}>
          {wall}
          {/* luz del rótulo sobre la pared */}
          <AbsoluteFill
            style={{
              background: `radial-gradient(900px 700px at ${signC}px ${wide ? 90 : 110}px, rgba(230,59,46,0.5), transparent 70%)`,
              opacity: neonOn,
              mixBlendMode: 'screen',
            }}
          />
          {/* suelo mojado: la pared al revés, desenfocada y desvaneciéndose */}
          {!wide && (
            <div
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width,
                height,
                transform: 'scaleY(-1)',
                transformOrigin: `50% ${rowBottom}px`,
                filter: 'blur(7px)',
                opacity: 0.32,
                WebkitMaskImage: `linear-gradient(to bottom, transparent ${rowBottom - 440}px, black ${rowBottom - 30}px, black ${rowBottom}px, transparent ${rowBottom}px)`,
                maskImage: `linear-gradient(to bottom, transparent ${rowBottom - 440}px, black ${rowBottom - 30}px, black ${rowBottom}px, transparent ${rowBottom}px)`,
              }}
            >
              {wall}
            </div>
          )}
          {!wide &&
            [60, 170, 300].map((dy, j) => (
              <div
                key={j}
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  top: rowBottom + dy,
                  height: 2,
                  background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.07) 35%, transparent 75%)',
                  transform: `translateX(${40 * osc(t, 1 + j, j * 0.3)}px)`,
                }}
              />
            ))}
        </AbsoluteFill>
      </AbsoluteFill>

      {/* primer plano: farolas, rótulo colgante y lluvia */}
      {poles.map((px, j) => (
        <div
          key={j}
          style={{
            position: 'absolute',
            left: px,
            top: 0,
            width: 36,
            height,
            background: 'linear-gradient(90deg, #050505, #1c1c1c 40%, #050505)',
            filter: 'blur(7px)',
            opacity: 0.92,
          }}
        />
      ))}
      {signs.map((sx, j) => (
        <Sign key={j} x={sx} w={signW} on={neonOn} wide={wide} />
      ))}
      <Rain width={width} height={height} t={t} />

      {/* resplandor ambiente del neón, viñeta, flash y grano */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(${wide ? '55% 70%' : '80% 36%'} at ${wide ? '78% 20%' : '50% 8%'}, ${B.acid}, transparent 70%)`,
          opacity: ambient,
          mixBlendMode: 'screen',
        }}
      />
      <AbsoluteFill style={{ background: 'radial-gradient(90% 80% at 50% 45%, transparent 55%, rgba(11,11,11,0.85) 100%)' }} />
      <AbsoluteFill style={{ backgroundColor: '#fff4ec', opacity: flash }} />
      <AbsoluteFill style={{ opacity: 0.08, mixBlendMode: 'overlay' }}>
        <svg width={width} height={height}>
          <filter id="peg-grain">
            <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed={frame % 24} stitchTiles="stitch" />
            <feColorMatrix type="saturate" values="0" />
          </filter>
          <rect width={width} height={height} filter="url(#peg-grain)" />
        </svg>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
