import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { FONT_DISPLAY, FONT_UI, osc, pulse, rand } from '../lib/tokens';
import { loadFonts } from '../lib/fonts';
import { type PostersProps } from '../lib/poster';

/**
 * Héroe de /agenda «Láser»: la pista a oscuras, con niebla. Cuatro cabezas
 * móviles barren desde arriba (dos rojas, dos frías) y cada dos segundos dan
 * un golpe de posición; un láser rojo escribe en la niebla la fecha de la
 * siguiente noche con letra de rotulador, la sostiene y la apaga a
 * chispazos antes de escribir la siguiente. Delante, cabezas y brazos de la
 * pista botando a 120 BPM; polvo flotando en los haces; dos estrobos por
 * vuelta. Bucle perfecto de 8 s: cuatro noches de dos segundos, haces y
 * polvo con ciclos enteros.
 */
export const AGENDA_LASER_SECONDS = 8;

const smooth = (p: number) => {
  const c = Math.min(1, Math.max(0, p));
  return c * c * (3 - 2 * c);
};

/** Ángulos (grados, 90 = hacia abajo) de cada cabeza en cada cuarto de vuelta: el salto es el golpe. */
const QUARTERS = [
  [70, 110, 85, 125],
  [110, 75, 120, 90],
  [60, 100, 70, 115],
  [120, 80, 105, 65],
];

const Beam: React.FC<{ i: number; t: number; width: number; height: number; color: string; alpha: number }> = ({ i, t, width, height, color, alpha }) => {
  const ox = width * [0.1, 0.37, 0.63, 0.9][i % 4];
  const Q = QUARTERS[i % 4];
  const q = Math.floor(t * 4) % 4;
  const p = t * 4 - Math.floor(t * 4);
  const base = Q[q] + (Q[(q + 1) % 4] - Q[q]) * smooth((p - 0.94) / 0.06);
  const angle = base + 9 * osc(t, 2, i * 0.23) + 3 * osc(t, 5, i * 0.41);
  const len = height * 2.2;
  const spread = 70 + 30 * pulse(t, 16, i * 0.1);
  return (
    <>
      <div
        style={{
          position: 'absolute',
          left: ox,
          top: -30 - spread,
          width: len,
          height: spread * 2,
          transformOrigin: '0 50%',
          transform: `rotate(${angle}deg)`,
          clipPath: 'polygon(0 50%, 100% 0, 100% 100%)',
          background: `linear-gradient(90deg, ${color} 0%, ${color} 18%, transparent 100%)`,
          opacity: alpha * (0.75 + 0.25 * pulse(t, 16, i * 0.25)),
          filter: 'blur(10px)',
          mixBlendMode: 'screen',
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: ox - 26,
          top: -56,
          width: 52,
          height: 52,
          borderRadius: '50%',
          background: `radial-gradient(circle, #fff 0%, ${color} 35%, transparent 70%)`,
          opacity: alpha,
          filter: 'blur(2px)',
        }}
      />
    </>
  );
};

/** El láser escribe la fecha (Anton) y el título (rotulador): tres trazos superpuestos, halo, tubo y filamento. */
const LaserText: React.FC<{ lines: Array<[string, string]>; frame: number; width: number; height: number; wide: boolean }> = ({
  lines,
  frame,
  width,
  height,
  wide,
}) => {
  const per = 60;
  const idx = Math.floor(frame / per) % lines.length;
  const u = frame % per;
  const [big, small] = lines[idx];
  const draw = smooth(u / 24);
  const draw2 = smooth((u - 6) / 26);
  const out = u > 48 ? (u % 2 === 0 ? 0.15 : 0.9) * (1 - (u - 48) / 12) : 1;
  const buzz = frame % 3 === 0 ? 1 : 0.86;
  const L = 4000;
  const fs = wide ? 230 : 250;
  const fs2 = wide ? 52 : 54;
  const y = wide ? height * 0.5 : height * 0.36;
  const layer = (stroke: string, w: number, blur?: number) => (
    <g fill="none" stroke={stroke} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" style={{ filter: blur ? `blur(${blur}px)` : undefined }}>
      <text x={width / 2} y={y} textAnchor="middle" fontFamily={FONT_DISPLAY} fontSize={fs} strokeDasharray={L} strokeDashoffset={L * (1 - draw)}>
        {big}
      </text>
      <text x={width / 2} y={y + fs2 * 1.5} textAnchor="middle" fontFamily={FONT_UI} fontWeight={600} fontSize={fs2} letterSpacing="0.12em" strokeDasharray={L} strokeDashoffset={L * (1 - draw2)}>
        {small.toUpperCase()}
      </text>
    </g>
  );
  return (
    <svg width={width} height={height} style={{ position: 'absolute', inset: 0, opacity: out * buzz }}>
      {layer('#ff2a1a', 12, 9)}
      {layer('#ff3b2e', 4.8, 2)}
      {layer('#ffe1dc', 2.1)}
    </svg>
  );
};

/** Siluetas de la pista: cabezas que botan al pulso y algún brazo en alto. */
const Crowd: React.FC<{ t: number; width: number; height: number; wide: boolean }> = ({ t, width, height, wide }) => {
  const n = wide ? 16 : 10;
  const base = height * (wide ? 0.97 : 0.78);
  return (
    <AbsoluteFill>
      {Array.from({ length: n }, (_, i) => {
        const x = ((i + 0.5) / n) * width + (rand(i) - 0.5) * 60;
        const bob = -22 * Math.pow(pulse(t, 16, rand(i + 1)), 2);
        const r = 58 + rand(i + 2) * 22;
        const arm = rand(i + 3) > 0.55;
        return (
          <React.Fragment key={i}>
            <div
              style={{
                position: 'absolute',
                left: x - r,
                top: base + bob - r * 1.15,
                width: r * 2,
                height: r * 2.3,
                borderRadius: '50% 50% 40% 40%',
                background: '#070707',
                boxShadow: '0 0 40px 10px rgba(0,0,0,0.9)',
              }}
            />
            {arm && (
              <div
                style={{
                  position: 'absolute',
                  left: x + r * 0.5,
                  top: base + bob - r * 1.15 - 230,
                  width: 34,
                  height: 250,
                  borderRadius: 17,
                  background: '#070707',
                  transformOrigin: '50% 100%',
                  transform: `rotate(${(rand(i + 4) - 0.5) * 30 + 10 * osc(t, 2, rand(i + 5))}deg)`,
                }}
              />
            )}
          </React.Fragment>
        );
      })}
      <div style={{ position: 'absolute', left: 0, right: 0, top: base + 40, bottom: 0, background: '#050505' }} />
    </AbsoluteFill>
  );
};

/** Polvo en los haces: puntos que suben o bajan un número entero de veces por vuelta. */
const Dust: React.FC<{ t: number; width: number; height: number }> = ({ t, width, height }) => (
  <AbsoluteFill>
    {Array.from({ length: 70 }, (_, j) => {
      const c = 1 + Math.floor(rand(j + 11) * 2);
      const dir = rand(j + 6) > 0.5 ? 1 : -1;
      const x = (rand(j) + 0.015 * osc(t, 2, rand(j + 1))) * width;
      const y = ((rand(j + 2) + dir * c * t + 2) % 1) * height;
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
            opacity: 0.2 + 0.25 * pulse(t, 3, rand(j + 4)),
            filter: 'blur(0.8px)',
          }}
        />
      );
    })}
  </AbsoluteFill>
);

export const AgendaLaser: React.FC<PostersProps> = ({ posters }) => {
  loadFonts();
  const frame = useCurrentFrame();
  const { width, height, durationInFrames } = useVideoConfig();
  const t = frame / durationInFrames;
  const wide = width > height;
  const lines = posters.slice(0, 4).map((p) => [`${p.day} ${p.num}`, p.title] as [string, string]);
  const strobe = frame === 118 || frame === 238 ? 0.3 : frame === 119 || frame === 239 ? 0.1 : 0;

  return (
    <AbsoluteFill style={{ backgroundColor: '#050505', overflow: 'hidden' }}>
      <AbsoluteFill style={{ background: 'radial-gradient(70% 60% at 50% 30%, #1a0e0e 0%, #050505 75%)' }} />
      {/* niebla: ruido grande teñido de rojo que deriva de lado a lado */}
      <AbsoluteFill style={{ opacity: 0.8, transform: `translateX(${40 * osc(t, 1)}px) scale(1.15)` }}>
        <svg width={width} height={height}>
          <filter id="laser-haze" x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.0022" numOctaves="3" seed="7" />
            <feColorMatrix type="matrix" values="0 0 0 0 0.45  0 0 0 0 0.12  0 0 0 0 0.1  0 0 0 0.6 0" />
          </filter>
          <rect width={width} height={height} filter="url(#laser-haze)" />
        </svg>
      </AbsoluteFill>

      <Beam i={0} t={t} width={width} height={height} color="#ff2a1a" alpha={0.55} />
      <Beam i={1} t={t} width={width} height={height} color="#dfe7ff" alpha={0.22} />
      <Beam i={2} t={t} width={width} height={height} color="#ff2a1a" alpha={0.5} />
      <Beam i={3} t={t} width={width} height={height} color="#dfe7ff" alpha={0.2} />
      <Dust t={t} width={width} height={height} />
      <LaserText lines={lines} frame={frame} width={width} height={height} wide={wide} />
      <Crowd t={t} width={width} height={height} wide={wide} />

      <AbsoluteFill style={{ backgroundColor: '#fff', opacity: strobe }} />
      <AbsoluteFill style={{ background: 'radial-gradient(90% 80% at 50% 45%, transparent 50%, rgba(5,5,5,0.9) 100%)' }} />
      <AbsoluteFill style={{ opacity: 0.09, mixBlendMode: 'overlay' }}>
        <svg width={width} height={height}>
          <filter id="laser-grain">
            <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed={frame % 24} stitchTiles="stitch" />
            <feColorMatrix type="saturate" values="0" />
          </filter>
          <rect width={width} height={height} filter="url(#laser-grain)" />
        </svg>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
