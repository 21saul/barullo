"""The web side of «El riad» v5, as targeted edits in both site copies (C:/DEV carries i18n lines this must not touch):
HeroRiad.tsx serves the hand-encoded still (AVIF/WebP/JPEG, three widths, art-directed), the two neon blinks as
cropped «off» overlays, and the disco loop added over the image; brand.ts gets the types; globals.css the blink.
"""
from pathlib import Path

SITES = [Path("Z:/home/ddev/www/barullo"), Path("C:/DEV/barullo")]


def edit(path, pairs):
    s = path.read_text(encoding="utf-8")
    for a, b in pairs:
        assert s.count(a) == 1, (path, s.count(a), a[:70])
        s = s.replace(a, b)
    path.write_text(s, encoding="utf-8")
    print("edited", path)


HERO = [
    ('import { getImageProps } from "next/image";\n', ""),
    ('className="relative mx-auto w-[min(100%,calc((100svh-6rem)*var(--ar-n)))] sm:w-[min(100%,calc((100svh-6rem)*var(--ar-w)))]"',
     'className="relative isolate mx-auto w-[min(100%,calc((100svh-6rem)*var(--ar-n)))] sm:w-[min(100%,calc((100svh-6rem)*var(--ar-w)))]"'),
    (''' * Cada objeto es un enlace (punto que late): la cabina lleva a la agenda, la
 * taquilla a las entradas, los cuadros a la galería... Hay dos renders, no un
 * recorte: panorámico 2,4:1 en ordenador y cuadrado en móvil, y por eso dos juegos de
 * puntos. Puntos, halo del neón y destellos salen proyectados de la escena 3D
 * (brand.ts, bloque generado), así que caen exactamente sobre la imagen.
 * En ordenador la etiqueta sale al pasar el ratón o al tabular; en móvil se ve
 * siempre, porque no hay hover.
''', ''' * Cada objeto es un enlace (punto que late): la cabina lleva a la agenda, la
 * taquilla a las entradas, los cuadros a la galería... Hay dos renders, no un
 * recorte: panorámico 2,4:1 en ordenador y cuadrado en móvil, y por eso dos juegos de
 * puntos. Los puntos salen proyectados de la escena 3D (brand.ts, bloque generado),
 * así que caen exactamente sobre la imagen. En ordenador la etiqueta sale al pasar
 * el ratón o al tabular; en móvil se ve siempre, porque no hay hover.
 *
 * Vida (2026-10-26): los dos neones parpadean y la bola de espejos gira con sus
 * destellos por la sala. Nada de eso es CSS inventado: el render se separa por
 * grupos de luz (riad2.py, comp.py), así que el «neón apagado» es el mismo render
 * sin esa luz, recortado y superpuesto un instante, y la bola es un vídeo de sólo
 * su luz (puntos y destellos) que se SUMA a la imagen (plus-lighter), con el
 * fotograma 0 como póster: sin vídeo, o con «reducir movimiento», se ve la imagen
 * completa y quieta.
'''),
    (''' * Es una imagen, no un vídeo: pinta al instante (AVIF vía next/image) y no
 * compite con nada en el 4G del navegador de Instagram.
 */
/** Sólo lo que necesita next/image: el resto del formato (puntos, efectos) no debe acabar en el <img>. */
const img = (f: { src: string; width: number; height: number }) => ({ src: f.src, width: f.width, height: f.height });
''', ''' * La imagen base pinta al instante y va codificada a mano (hero_encode.js: AVIF
 * 88, WebP 90, JPEG 90 a tres anchos), no por next/image, que en Next 16 recorta
 * la calidad a 75 y emborronaba la alfombra. Los vídeos son ligeros (casi todo
 * negro) y cargan después.
 */
'''),
    ('''  const {
    props: { srcSet: wide },
  } = getImageProps({ ...common, ...img(HERO_RIAD.wide), quality: 82, priority: true });
  const {
    props: { srcSet: narrow, ...rest },
  } = getImageProps({ ...common, ...img(HERO_RIAD.narrow), quality: 80, priority: true });

''', "\n"),
    ('''        <picture>
          <source media="(min-width: 640px)" srcSet={wide} />
          <img {...rest} srcSet={narrow} alt={common.alt} className="block h-auto w-full" />
        </picture>

        {/* Vida sobre el render fijo, sin vídeo: el neón zumba y la bola de espejos destella. */}
''', '''        <Still alt={common.alt} />

        {/* Vida sobre el render: los neones parpadean y la bola gira (ver arriba). */}
'''),
    ('''type Fx = { neon: { x: number; y: number; w: number; h: number }; glints: { x: number; y: number; size: number; delay: number }[] };

/** El halo del neón (se suma a la imagen con screen) y los destellos de cuatro puntas. */
function Life({ fx }: { fx: Fx }) {
  const n = fx.neon;
  return (
    <>
      <div
        className="absolute rounded-full opacity-90 mix-blend-screen blur-2xl motion-safe:animate-neon"
        style={{
          left: `${(n.x - n.w / 2) * 100}%`,
          top: `${(n.y - n.h / 2) * 100}%`,
          width: `${n.w * 100}%`,
          height: `${n.h * 100}%`,
          background: "radial-gradient(closest-side, rgb(255 40 60 / 0.38), transparent)",
        }}
      />
      {fx.glints.map((g, i) => (
        <span
          key={i}
          className="absolute opacity-0 motion-safe:animate-glint"
          style={{ left: `${g.x * 100}%`, top: `${g.y * 100}%`, width: g.size, height: g.size, margin: -g.size / 2, animationDelay: `${g.delay}s` }}
        >
          <svg viewBox="0 0 24 24" className="size-full" fill="white">
            <path d="M12 0 L13.2 10.8 L24 12 L13.2 13.2 L12 24 L10.8 13.2 L0 12 L10.8 10.8 Z" />
          </svg>
        </span>
      ))}
    </>
  );
}
''', '''/** Un formato del héroe (los dos cumplen esto: las etiquetas de los puntos cambian de lado y de literal entre ambos). */
type Fx = { width: number; height: number; img: RiadImage; disco: RiadDisco; blinks: { neon: RiadBlink; entradas: RiadBlink }; spots: RiadSpot[] };

const srcset = (f: Fx, pattern: string) => f.img.widths.map((w) => `${pattern.replace("{w}", String(w))} ${w}w`).join(", ");

/**
 * La imagen base: panorámica de sm en adelante y cuadrada debajo, cada una en AVIF, WebP y JPEG a tres anchos.
 * width/height también en cada <source>: el navegador sabe la proporción del formato elegido antes de cargarlo.
 */
function Still({ alt }: { alt: string }) {
  const w = HERO_RIAD.wide;
  const n = HERO_RIAD.narrow;
  const dims = (f: Fx) => ({ width: f.width, height: f.height });
  return (
    <picture>
      <source media="(min-width: 640px)" type="image/avif" srcSet={srcset(w, w.img.avif)} sizes="100vw" {...dims(w)} />
      <source media="(min-width: 640px)" type="image/webp" srcSet={srcset(w, w.img.webp)} sizes="100vw" {...dims(w)} />
      <source media="(min-width: 640px)" srcSet={srcset(w, w.img.jpg)} sizes="100vw" {...dims(w)} />
      <source type="image/avif" srcSet={srcset(n, n.img.avif)} sizes="100vw" {...dims(n)} />
      <source type="image/webp" srcSet={srcset(n, n.img.webp)} sizes="100vw" {...dims(n)} />
      <img
        src={n.img.jpg.replace("{w}", String(n.img.widths[n.img.widths.length - 1]))}
        srcSet={srcset(n, n.img.jpg)}
        sizes="100vw"
        {...dims(n)}
        alt={alt}
        fetchPriority="high"
        decoding="async"
        className="block h-auto w-full"
      />
    </picture>
  );
}

/**
 * Los parpadeos: la luz de ese neón sola (el render menos el render sin él, recortada) encima de la imagen con
 * mix-blend-mode: difference, que la RESTA; a opacidad a la imagen queda imagen - a·luz. Se deja ver un instante
 * cada 3 s (0 → 0,45 → 0,12 → 0,35 → 0: el neón baja a poco más de la mitad, zumba y vuelve). El de ENTRADAS va desfasado
 * para que no vayan a la vez. Y la bola: su luz sola, sumada (plus-lighter); el póster es
 * el fotograma 0, lo mismo que se ve mientras carga o si el usuario prefiere reducir movimiento.
 */
function Life({ fx }: { fx: Fx }) {
  const d = fx.disco;
  const blinks = [
    { key: "neon", b: fx.blinks.neon, delay: "0s" },
    { key: "entradas", b: fx.blinks.entradas, delay: "-1.35s" },
  ];
  return (
    <>
      {blinks.map(({ key, b, delay }) => (
        <img
          key={key}
          src={b.src}
          alt=""
          loading="lazy"
          decoding="async"
          className="absolute opacity-0 mix-blend-difference motion-safe:animate-blink"
          style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%`, animationDelay: delay }}
        />
      ))}
      <img src={d.poster} alt="" loading="lazy" decoding="async" className="absolute inset-0 size-full mix-blend-plus-lighter motion-safe:hidden" />
      <video
        className="absolute inset-0 size-full object-fill mix-blend-plus-lighter motion-reduce:hidden"
        autoPlay
        muted
        loop
        playsInline
        disablePictureInPicture
        preload="metadata"
        poster={d.poster}
      >
        <source src={d.webm} type="video/webm" />
        <source src={d.mp4} type="video/mp4" />
      </video>
    </>
  );
}
'''),
]

BRAND = [
    ('''/**
 * Héroe «El riad» (2026-10-25): diorama 3D del club (bocetos/animaciones/riad). Dos renders (16:10 y cuadrado) y,
 * para cada uno, los puntos, la caja del neón y los destellos de la medalla espejo. Todo sale proyectado de la
 * escena 3D: `riad2.py` escribe measures_<tag>.json y `measures_to_ts.py` reescribe el bloque generado de abajo.
 */
export const HERO_RIAD = {''', '''/** Un parpadeo: el recorte del render con ese neón apagado y su caja (fracciones del encuadre, desde arriba a la izquierda). */
export interface RiadBlink {
  src: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** La bola de espejos: vídeo de sólo su luz, que se suma a la imagen; el póster es el fotograma 0. */
export interface RiadDisco {
  webm: string;
  mp4: string;
  poster: string;
}

/** La imagen base a tres anchos; `{w}` se sustituye por cada ancho (hero_encode.js la codifica a mano). */
export interface RiadImage {
  avif: string;
  webp: string;
  jpg: string;
  widths: number[];
}

/**
 * Héroe «El riad» (2026-10-25, v5 2026-10-26): diorama 3D del club (bocetos/animaciones/riad). Dos renders
 * (panorámico 2,4:1 y cuadrado) y, para cada uno, los puntos, los dos parpadeos y el bucle de la bola. Todo sale
 * de la escena 3D: `riad2.py` proyecta los puntos (measures_<tag>.json), `comp.py` separa los pases de luz y
 * `overlays.py` recorta los apagados; `measures_to_ts.py` reescribe el bloque generado de abajo.
 */
export const HERO_RIAD = {'''),
]

CSS = [
    ("  --animate-glint: glint 3.6s ease-in-out infinite;\n", "  --animate-glint: glint 3.6s ease-in-out infinite;\n  --animate-blink: blink 3s linear infinite;\n"),
    ("@keyframes glint {", '''/* El riad: un neón que zumba. Cada 3 s el «apagado» se deja ver un instante (0,45 = el neón a poco más de la mitad). */
@keyframes blink {
  0%,
  84%,
  100% {
    opacity: 0;
  }
  85% {
    opacity: 0.45;
  }
  86.5% {
    opacity: 0.12;
  }
  88% {
    opacity: 0.35;
  }
  90.5% {
    opacity: 0;
  }
}

@keyframes glint {'''),
]

import sys
ONLY = sys.argv[1:]          # e.g. www or DEV: patch that copy alone
for site in SITES:
    if ONLY and site.parent.name not in ONLY:
        continue
    edit(site / "src/components/home/HeroRiad.tsx", HERO)
    edit(site / "src/content/brand.ts", BRAND)
    edit(site / "src/app/globals.css", CSS)
print("web patched")
