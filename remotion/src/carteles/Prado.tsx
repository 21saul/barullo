import React from 'react';
import { AbsoluteFill, Img, useCurrentFrame, useVideoConfig } from 'remotion';
import { C, FONT, Kufi, Star, asset, pad4 } from './ui';
import { useFonts } from './dj/comun';

// CARTEL «PRADO» · Sala Fantástica, jueves 19-11-2026 (bocetos/animaciones/carteles/08-fantastica-prado/).
// El 3D viene de Blender en dos secuencias PNG servidas por comun/serve.py: el prado (world) y los nombres de los DJs
// (names, con alfa) encima. Aquí solo va la capa 2D: fecha en Kufi, sala, dirección y horario, y el line-up extra.
// Todo es bucle de `frames` fotogramas a `fps`; la capa 2D entra con el logo (t≈0.45) y sale con el resto (t≈0.82).

export type PradoProps = {
  fecha: string; // '19.11'
  dia: string; // 'JUEVES'
  anio: string;
  sala: { nombre: string; direccion: string; ciudad: string; horario: string };
  handle: string; // '@BARULL0_'
  /** línea pequeña bajo los nombres 3D ('' para ocultar), p. ej. '+ MÁS POR CONFIRMAR' */
  extra: string;
  /** carpetas de frames (relativas a la raíz que sirve serve.py) y nº de frames de cada secuencia */
  seqWorld: string;
  seqNames: string;
  seqFrames: number;
};

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (u: number) => { const v = clamp(u); return v * v * (3 - 2 * v); };

export const Prado: React.FC<PradoProps> = (p) => {
  const f = useCurrentFrame();
  const { width: W, height: H, durationInFrames: N } = useVideoConfig();
  useFonts();
  const story = H / W > 1.5;
  const pad = W * 0.06;
  const t = (f % N) / N;
  const seqF = Math.floor((f % N) * (p.seqFrames / N)) + 1;
  // entrada con el logo, salida con el prado (misma curva que prado.py)
  const io = smooth((t - 0.42) / 0.12) * (1 - smooth((t - 0.84) / 0.12));
  const rise = (1 - io) * W * 0.02;

  const line = `${W * 0.0016}px solid ${C.bone}55`;
  const cell: React.CSSProperties = { borderRight: line, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: `0 ${W * 0.02}px` };
  const mono: React.CSSProperties = { fontFamily: FONT.data, color: C.bone, fontSize: W * 0.0158, lineHeight: 1.4, letterSpacing: '0.06em', whiteSpace: 'nowrap' };
  const barH = W * 0.085;
  const barBottom = story ? H * 0.065 : pad * 0.9;
  const topY = story ? H * 0.06 : pad * 0.9;

  return (
    <AbsoluteFill style={{ background: '#1d4a12', overflow: 'hidden' }}>
      <Img src={asset(`${p.seqWorld}/f_${pad4(seqF)}.png`)} style={{ position: 'absolute', inset: 0, width: W, height: H, objectFit: 'cover' }} />
      {p.seqNames && <Img src={asset(`${p.seqNames}/f_${pad4(seqF)}.png`)} style={{ position: 'absolute', inset: 0, width: W, height: H, objectFit: 'cover' }} />}

      {/* cabecera: día y fecha larga a la izquierda, cuenta a la derecha */}
      <div style={{ position: 'absolute', left: pad, right: pad, top: topY + rise, opacity: io, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ fontFamily: FONT.data, fontWeight: 700, fontSize: W * 0.0175, letterSpacing: '0.26em', color: C.bone, background: `${C.black}B8`,
          padding: `${W * 0.011}px ${W * 0.024}px ${W * 0.011}px ${W * 0.028}px`, borderRadius: W }}>
          {p.dia} {p.fecha.split('.')[0]} NOV {p.anio}
        </div>
        <div style={{ fontFamily: FONT.data, fontWeight: 700, fontSize: W * 0.0175, letterSpacing: '0.2em', color: C.bone, background: `${C.black}B8`,
          padding: `${W * 0.011}px ${W * 0.022}px ${W * 0.011}px ${W * 0.026}px`, borderRadius: W }}>
          {p.handle}
        </div>
      </div>

      {/* line-up extra, bajo los nombres 3D */}
      {p.extra && (
        <div style={{ position: 'absolute', left: 0, right: 0, top: (story ? H * 0.835 : H * 0.80) + rise, opacity: io, textAlign: 'center',
          fontFamily: FONT.lineup, fontWeight: 800, fontStretch: '125%', fontSize: W * 0.03, letterSpacing: '0.04em', color: C.bone,
          textShadow: `0 ${W * 0.003}px ${W * 0.012}px #0009` }}>
          {p.extra}
        </div>
      )}

      {/* barra de datos en celdas: estrella · sala y dirección · día y horario · fecha en Kufi sobre rojo */}
      <div style={{ position: 'absolute', left: pad, right: pad, bottom: barBottom - rise, height: barH, border: line, display: 'flex',
        background: `${C.black}D9`, opacity: io }}>
        <div style={{ ...cell, width: barH, padding: 0 }}><Star size={barH * 0.62} fill={C.red} /></div>
        <div style={{ ...cell, flex: 1, justifyContent: 'flex-start', overflow: 'hidden' }}>
          <div style={mono}><b style={{ fontWeight: 700 }}>{p.sala.nombre}</b><br />{p.sala.direccion} · {p.sala.ciudad}</div>
        </div>
        <div style={cell}><div style={{ ...mono, textAlign: 'center' }}>{p.dia}<br />{p.sala.horario}</div></div>
        <div style={{ ...cell, borderRight: 'none', width: W * 0.2, background: C.red }}>
          <Kufi text={p.fecha} height={W * 0.031} fill={C.black} />
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const PRADO_DEFAULT: PradoProps = {
  fecha: '19.11', dia: 'JUEVES', anio: '2026',
  sala: { nombre: 'SALA FANTÁSTICA', direccion: 'RÚA DOS LOUREIROS, 16', ciudad: 'SANTIAGO', horario: '00:00 — 04:30' },
  handle: '@BARULL0_', extra: '+ MÁS POR CONFIRMAR',
  seqWorld: 'fantastica-prado/story_world', seqNames: 'fantastica-prado/story_names', seqFrames: 600,
};
