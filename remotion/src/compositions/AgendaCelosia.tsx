import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { FONT_DISPLAY, FONT_UI, osc, pulse } from '../lib/tokens';
import { loadFonts } from '../lib/fonts';
import { starPath } from '../lib/girih';
import { type PostersProps } from '../lib/poster';

/**
 * Héroe de /agenda «Celosía»: una celosía negra de estrellas de ocho puntas
 * (la del emblema) cubre el encuadre; detrás, la sala en rojo. Las fechas de
 * las próximas noches pasan por detrás, grandes y encendidas, y se leen a
 * través de los calados: la celosía está quieta y es lo único nítido, la luz
 * de atrás respira y las fechas desfilan muy despacio. Negro, rojo y hueso;
 * ningún golpe.
 *
 * Bucle perfecto de 30 s: la banda de fechas recorre justo una vuelta de seis.
 */
export const AGENDA_CELOSIA_SECONDS = 30;

export const AgendaCelosia: React.FC<PostersProps> = ({ posters }) => {
  loadFonts();
  const frame = useCurrentFrame();
  const { width, height, durationInFrames } = useVideoConfig();
  const t = frame / durationInFrames;
  const vertical = height > width;

  // La celosía: estrellas a intervalos regulares; entre ellas queda el listón.
  const R = vertical ? 88 : 80;
  const step = R * 2.07;
  const cols = Math.ceil(width / step) + 2;
  const rows = Math.ceil(height / step) + 2;
  const ox = (width - (cols - 1) * step) / 2;
  const oy = (height - (rows - 1) * step) / 2;
  let stars = '';
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) stars += starPath(ox + c * step, oy + r * step, R);

  // La banda de fechas: un hueco fijo por noche, de derecha a izquierda.
  const slot = vertical ? 760 : 720;
  const n = posters.length;
  const tile = n * slot;
  const dolly = t * tile;
  const fs = vertical ? 540 : 470;
  const bandY = vertical ? height * 0.36 : height * 0.5;
  const dates: Array<{ key: string; x: number; day: string; num: string; month?: string }> = [];
  for (let k = -1; k <= 1; k++) {
    for (let i = 0; i < n; i++) {
      const x = width / 2 - slot / 2 + i * slot + k * tile - dolly;
      if (x < -slot || x > width + slot) continue;
      dates.push({ key: `${k}:${i}`, x, day: posters[i].day, num: posters[i].num, month: posters[i].month });
    }
  }

  const breath = 0.78 + 0.22 * pulse(t, 2, 0.1);
  const driftX = 6 * osc(t, 1, 0.2);
  const driftY = 4 * osc(t, 2, 0.5);

  return (
    <AbsoluteFill style={{ backgroundColor: '#0b0404', overflow: 'hidden' }}>
      {/* la sala roja, al fondo */}
      <AbsoluteFill style={{ background: `radial-gradient(75% 60% at 50% ${vertical ? 36 : 50}%, #5a1511 0%, #220907 55%, #0b0404 100%)`, opacity: 0.75 + 0.25 * breath }} />

      {/* las fechas, encendidas, un pelín fuera de foco */}
      <AbsoluteFill style={{ filter: 'blur(1.2px)' }}>
        {dates.map((d) => (
          <div key={d.key} style={{ position: 'absolute', left: d.x, top: bandY - fs * 0.6, width: slot, textAlign: 'center', color: '#ffc4bb' }}>
            <div style={{ fontFamily: FONT_UI, fontWeight: 700, fontSize: fs * 0.14, letterSpacing: '0.3em', textShadow: '0 0 30px rgba(255,70,50,0.9)' }}>
              {d.day}
              {d.month ? ` · ${d.month}` : ''}
            </div>
            <div
              style={{
                fontFamily: FONT_DISPLAY,
                fontSize: fs,
                lineHeight: 0.95,
                textShadow: `0 0 ${50 * breath}px rgba(255,60,40,0.95), 0 0 ${160 * breath}px rgba(255,40,30,0.6)`,
              }}
            >
              {d.num}
            </div>
          </div>
        ))}
      </AbsoluteFill>

      {/* sombra de la celosía sobre la sala */}
      <svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0, filter: 'blur(14px)', opacity: 0.75, transform: `translate(${22 + driftX}px, ${30 + driftY}px)` }}>
        <defs>
          <mask id="cel-shadow">
            <rect width={width} height={height} fill="#fff" />
            <path d={stars} fill="#000" />
          </mask>
        </defs>
        <rect width={width} height={height} fill="#000" mask="url(#cel-shadow)" />
      </svg>

      {/* la celosía: negra, con un filo de luz arriba y el rojo de atrás rozando el borde de abajo */}
      <svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0, transform: `translate(${driftX}px, ${driftY}px)` }}>
        <defs>
          <mask id="cel-holes">
            <rect width={width} height={height} fill="#fff" />
            <path d={stars} fill="#000" />
          </mask>
          <filter id="cel-wood" x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.02 0.3" numOctaves="3" seed="2" stitchTiles="stitch" />
            <feColorMatrix type="matrix" values="0 0 0 0 0.3  0 0 0 0 0.22  0 0 0 0 0.18  0 0 0 0.5 0" />
          </filter>
        </defs>
        <rect width={width} height={height} fill="#0a0808" mask="url(#cel-holes)" />
        <rect width={width} height={height} filter="url(#cel-wood)" mask="url(#cel-holes)" opacity={0.35} />
        <path d={stars} fill="none" stroke="rgba(255,120,100,0.35)" strokeWidth={2} transform="translate(0,2.5)" />
        <path d={stars} fill="none" stroke="rgba(255,235,225,0.10)" strokeWidth={1.5} transform="translate(0,-1.5)" />
      </svg>

      <AbsoluteFill style={{ background: `radial-gradient(90% 85% at 50% ${vertical ? 40 : 50}%, transparent 50%, rgba(8,3,3,0.75) 100%)` }} />
      <AbsoluteFill style={{ opacity: 0.05, mixBlendMode: 'overlay' }}>
        <svg width={width} height={height}>
          <filter id="cel-grain">
            <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed={frame % 24} stitchTiles="stitch" />
            <feColorMatrix type="saturate" values="0" />
          </filter>
          <rect width={width} height={height} filter="url(#cel-grain)" />
        </svg>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
