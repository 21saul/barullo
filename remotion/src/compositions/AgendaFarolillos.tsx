import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { FONT_DISPLAY, FONT_UI, osc, pulse, rand, twinkle } from '../lib/tokens';
import { loadFonts } from '../lib/fonts';
import { starPath } from '../lib/girih';
import { type Poster, type PostersProps } from '../lib/poster';

/**
 * Héroe de /agenda «Farolillos»: una fila de faroles marroquíes colgados en
 * la oscuridad, como los del riad. Cada uno lleva calada una noche: el día y
 * el número son calados en la chapa y la vela los enciende, con las estrellas
 * de ocho puntas del emblema caladas alrededor. La luz tiembla apenas, los
 * faroles se mecen un poco, su calado se proyecta en la pared y la cámara
 * avanza muy despacio a lo largo de la fila.
 *
 * Bucle perfecto de 30 s: la cámara recorre una fila entera por vuelta; vela y
 * vaivén oscilan ciclos enteros.
 */
export const AGENDA_FAROLILLOS_SECONDS = 30;

const BODY = 'M60,62 L160,62 L192,122 L192,300 L160,362 L60,362 L28,300 L28,122 Z';

/** Un farol: cadena, corona, cuerpo calado con la fecha, base y luz dentro. Coordenadas locales 220×440. */
const Lantern: React.FC<{ poster: Poster; id: string; flame: number }> = ({ poster, id, flame }) => {
  let holes = '';
  for (let r = 0; r < 9; r++) for (let c = 0; c < 6; c++) holes += starPath(42 + c * 27.2, 90 + r * 29, 8.5);
  return (
    <svg width={220} height={440} viewBox="0 0 220 440" style={{ overflow: 'visible', display: 'block' }}>
      <defs>
        <radialGradient id={`${id}-glow`} cx="50%" cy="48%" r="60%">
          <stop offset="0%" stopColor="#ffd6a0" />
          <stop offset="35%" stopColor="#ff8a3c" />
          <stop offset="100%" stopColor="#7a1a0c" />
        </radialGradient>
        <clipPath id={`${id}-clip`}>
          <path d={BODY} />
        </clipPath>
        <mask id={`${id}-mask`}>
          <path d={BODY} fill="#fff" />
          <rect x="34" y="78" width="152" height="248" fill="#000" opacity={0} />
          <path d={holes} fill="#000" />
          <text x="110" y={poster.num.length > 1 ? 230 : 238} textAnchor="middle" fontFamily={FONT_DISPLAY} fontSize={poster.num.length > 1 ? 118 : 150} fill="#000">
            {poster.num}
          </text>
          <text x="110" y="300" textAnchor="middle" fontFamily={FONT_UI} fontWeight="700" fontSize="24" letterSpacing="6" fill="#000">
            {poster.day}
          </text>
          <rect x="24" y="118" width="172" height="6" fill="#fff" />
          <rect x="24" y="296" width="172" height="6" fill="#fff" />
          <rect x="24" y="320" width="172" height="6" fill="#fff" />
        </mask>
      </defs>
      {/* cadena y corona */}
      <line x1="110" y1="-260" x2="110" y2="18" stroke="#2a211c" strokeWidth="3" />
      {Array.from({ length: 11 }, (_, k) => (
        <ellipse key={k} cx="110" cy={-250 + k * 25} rx="4" ry="7" fill="none" stroke="#4a3a30" strokeWidth="2" />
      ))}
      <path d="M78,46 Q110,2 142,46 Z" fill="#1a1411" stroke="#4a3a30" strokeWidth="2" />
      <rect x="66" y="46" width="88" height="14" rx="3" fill="#221a16" stroke="#4a3a30" strokeWidth="1.5" />
      {/* la luz de dentro */}
      <g clipPath={`url(#${id}-clip)`}>
        <rect x="0" y="0" width="220" height="440" fill={`url(#${id}-glow)`} opacity={0.55 + 0.45 * flame} />
      </g>
      {/* la chapa negra, calada */}
      <path d={BODY} fill="#120e0c" mask={`url(#${id}-mask)`} />
      <path d={BODY} fill="none" stroke="#4a3a30" strokeWidth="2.5" />
      <path d="M60,62 L160,62 L192,122" fill="none" stroke="rgba(255,200,150,0.35)" strokeWidth="1.5" />
      {/* base y remate */}
      <path d="M84,362 L136,362 L110,414 Z" fill="#1a1411" stroke="#4a3a30" strokeWidth="2" />
      <circle cx="110" cy="424" r="8" fill="#221a16" stroke="#4a3a30" strokeWidth="2" />
    </svg>
  );
};

export const AgendaFarolillos: React.FC<PostersProps> = ({ posters }) => {
  loadFonts();
  const frame = useCurrentFrame();
  const { width, height, durationInFrames } = useVideoConfig();
  const t = frame / durationInFrames;
  const vertical = height > width;
  const n = posters.length;

  // Una fila en apaisado; dos en vertical (la segunda a medio paso). La cámara recorre una fila por vuelta.
  const scale = vertical ? 1.0 : 0.92;
  const pitch = vertical ? 360 : 400;
  const perRow = vertical ? Math.ceil(n / 2) : n;
  const tile = perRow * pitch;
  const dolly = t * tile;
  const rowsY = vertical ? [40, 760] : [120];

  const placed: Array<{ key: string; i: number; x: number; y: number; sway: number; flame: number }> = [];
  rowsY.forEach((y, li) => {
    for (let k = -1; k <= 1; k++) {
      for (let j = 0; j < perRow; j++) {
        const i = (li * perRow + j) % n;
        const x = j * pitch + k * tile - dolly + (li ? pitch / 2 : 0) + (vertical ? 70 : 60);
        if (x < -300 || x > width + 100) continue;
        const sway = 1.3 * osc(t, 2 + ((j + li) % 2), rand(i + 3));
        const flame = 0.88 + 0.08 * (0.5 + 0.5 * osc(t, 9, rand(i))) + 0.04 * twinkle(t, 13, rand(i + 1), 8);
        placed.push({ key: `${li}:${k}:${j}`, i, x, y, sway, flame });
      }
    }
  });

  const breath = 0.85 + 0.15 * pulse(t, 2, 0.3);
  const driftY = 4 * osc(t, 2, 0.5);

  return (
    <AbsoluteFill style={{ backgroundColor: '#0a0505', overflow: 'hidden' }}>
      <AbsoluteFill style={{ background: `radial-gradient(80% 70% at 50% ${vertical ? 35 : 45}%, #2a0c0a 0%, #140605 55%, #0a0505 100%)`, opacity: breath }} />
      <svg width={width} height={height} style={{ position: 'absolute', inset: 0, opacity: 0.2 }}>
        <filter id="far-wall" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.012" numOctaves="4" seed="6" stitchTiles="stitch" />
          <feColorMatrix type="matrix" values="0 0 0 0 0.5  0 0 0 0 0.3  0 0 0 0 0.25  0 0 0 0.8 0" />
        </filter>
        <rect width={width} height={height} filter="url(#far-wall)" />
      </svg>

      <AbsoluteFill style={{ transform: `translateY(${driftY}px)` }}>
        {/* la luz de cada farol en la pared: un halo y su calado proyectado, que se mueve con el vaivén */}
        {placed.map((p) => (
          <React.Fragment key={`l${p.key}`}>
            <div
              style={{
                position: 'absolute',
                left: p.x + 110 * scale - 520,
                top: p.y + 210 * scale - 520,
                width: 1040,
                height: 1040,
                background: 'radial-gradient(circle, rgba(255,140,70,0.34) 0%, rgba(255,90,40,0.12) 35%, transparent 65%)',
                opacity: p.flame,
              }}
            />
            <svg
              width={900}
              height={900}
              viewBox="0 0 900 900"
              style={{ position: 'absolute', left: p.x + 110 * scale - 450 + p.sway * 26, top: p.y + 210 * scale - 450 + 60, opacity: 0.055 * p.flame, filter: 'blur(2.5px)' }}
            >
              <defs>
                <radialGradient id={`far-pm-${p.key}`}>
                  <stop offset="0%" stopColor="#fff" />
                  <stop offset="55%" stopColor="#333" />
                  <stop offset="100%" stopColor="#000" />
                </radialGradient>
                <mask id={`far-pmask-${p.key}`}>
                  <rect width="900" height="900" fill={`url(#far-pm-${p.key})`} />
                </mask>
              </defs>
              <g mask={`url(#far-pmask-${p.key})`} fill="#ffb070">
                {Array.from({ length: 11 }, (_, r) =>
                  Array.from({ length: 11 }, (_, c) => <path key={`${r}-${c}`} d={starPath(50 + c * 80, 50 + r * 80, 22)} />),
                )}
              </g>
            </svg>
          </React.Fragment>
        ))}
        {placed.map((p) => (
          <div
            key={p.key}
            style={{
              position: 'absolute',
              left: p.x,
              top: p.y,
              width: 220 * scale,
              height: 440 * scale,
              transformOrigin: '50% -260px',
              transform: `rotate(${p.sway}deg)`,
            }}
          >
            <div style={{ transform: `scale(${scale})`, transformOrigin: '0 0' }}>
              <Lantern poster={posters[p.i]} id={`far-${p.key.replace(/[^a-z0-9]/gi, '')}`} flame={p.flame} />
            </div>
          </div>
        ))}
      </AbsoluteFill>

      <AbsoluteFill style={{ background: 'radial-gradient(90% 85% at 50% 45%, transparent 50%, rgba(6,3,3,0.8) 100%)' }} />
      <AbsoluteFill style={{ opacity: 0.05, mixBlendMode: 'overlay' }}>
        <svg width={width} height={height}>
          <filter id="far-grain">
            <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed={frame % 24} stitchTiles="stitch" />
            <feColorMatrix type="saturate" values="0" />
          </filter>
          <rect width={width} height={height} filter="url(#far-grain)" />
        </svg>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
