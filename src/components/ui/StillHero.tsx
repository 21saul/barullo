import type { CSSProperties } from "react";
import type { StillBackdrop, StillFormat } from "@/content/heroes";

/**
 * Fondo de héroe a partir de un render fijo con capas de vida, el mismo método
 * que el riad de la home (HeroRiad): la imagen a varios anchos en <picture>
 * (AVIF/WebP/JPEG codificados a mano, no por next/image), cada neón que
 * parpadea como su propia luz recortada y restada con mix-blend-mode:
 * difference, y, si lo hay, el bucle de la bola de espejos sumado con
 * plus-lighter. Sin vídeo o con «reducir movimiento» se ve la imagen completa
 * y quieta.
 *
 * Va como `scene` de PageHero. Cada formato (apaisado desde 4:5, vertical
 * debajo) llena la caja como lo haría object-fit: cover con su foco, pero
 * hecho con un marco del tamaño de la imagen (unidades de contenedor), para
 * que los recortes de los parpadeos, que van en fracciones de la imagen,
 * caigan exactamente sobre el render recortado.
 */
export function StillHero({ backdrop }: { backdrop: StillBackdrop }) {
  return (
    <div className="absolute inset-0 overflow-hidden [container-type:size]">
      <Format f={backdrop.wide} alt={backdrop.alt} className="hidden [@media(min-aspect-ratio:4/5)]:block" />
      <Format f={backdrop.narrow} alt={backdrop.alt} className="[@media(min-aspect-ratio:4/5)]:hidden" />
    </div>
  );
}

const srcset = (f: StillFormat, pattern: string) => f.img.widths.map((w) => `${pattern.replace("{w}", String(w))} ${w}w`).join(", ");

function Format({ f, alt, className }: { f: StillFormat; alt: string; className: string }) {
  const [fx, fy] = f.focus.split(" ");
  const ar = f.width / f.height;
  // El marco mide lo que mediría la imagen con object-fit: cover, y se coloca
  // con el foco: el punto (fx, fy) de la imagen sobre el punto (fx, fy) de la caja.
  const frame: CSSProperties = {
    left: fx,
    top: fy,
    transform: `translate(-${fx}, -${fy})`,
    width: `max(100cqw, calc(100cqh * ${ar}))`,
    height: `max(100cqh, calc(100cqw / ${ar}))`,
  };
  const largest = f.img.widths[f.img.widths.length - 1];
  return (
    <div className={className}>
      <div className="absolute" style={frame}>
        <picture>
          <source type="image/avif" srcSet={srcset(f, f.img.avif)} sizes="100vw" />
          <source type="image/webp" srcSet={srcset(f, f.img.webp)} sizes="100vw" />
          <img
            src={f.img.jpg.replace("{w}", String(largest))}
            srcSet={srcset(f, f.img.jpg)}
            sizes="100vw"
            width={f.width}
            height={f.height}
            alt={alt}
            fetchPriority="high"
            // síncrono: al aterrizar desde el viaje de la home la imagen ya está en caché y se pinta en el mismo cuadro, sin un negro
            decoding="sync"
            className="block size-full"
          />
        </picture>
        {f.blinks.map((b, i) => (
          <img
            key={b.src}
            src={b.src}
            alt=""
            loading="lazy"
            decoding="async"
            className="absolute opacity-0 mix-blend-difference motion-safe:animate-blink"
            style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%`, animationDelay: `${-1.35 * i}s` }}
          />
        ))}
        {f.disco && (
          <>
            <img src={f.disco.poster} alt="" loading="lazy" decoding="async" className="absolute inset-0 size-full mix-blend-plus-lighter motion-safe:hidden" />
            <video
              className="absolute inset-0 size-full object-fill mix-blend-plus-lighter motion-reduce:hidden"
              autoPlay
              muted
              loop
              playsInline
              disablePictureInPicture
              preload="metadata"
              poster={f.disco.poster}
            >
              <source src={f.disco.webm} type="video/webm" />
              <source src={f.disco.mp4} type="video/mp4" />
            </video>
          </>
        )}
      </div>
    </div>
  );
}
