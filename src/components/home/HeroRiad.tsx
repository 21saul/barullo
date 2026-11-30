import type { CSSProperties } from "react";
import { HERO_RIAD, type RiadBlink, type RiadDisco, type RiadImage, type RiadSpot, RIAD_STAGE_WIDTH } from "@/content/brand";
import { RIAD_TRAVEL, RIAD_TRAVEL_READY } from "@/content/travel";
import { TravelLink } from "./travel";
import { cn } from "@/lib/utils";
import { getSite } from "@/lib/site";

/**
 * Héroe «El riad» (2026-10-25): el mundo de Barullo en un diorama 3D isométrico
 * (Blender, bocetos/animaciones/riad), a sangre y sin texto, como los héroes de
 * Alerón Club o Antídoto. La pared de pavés con el neón, la cabina con su tela
 * persa, la alfombra en el suelo bajo la bola de espejos, los faroles, la
 * taquilla y el arco abierto a otra sala a oscuras.
 *
 * Cada objeto es un enlace (punto que late): la cabina lleva a la agenda, la
 * taquilla a las entradas, los cuadros a la galería... Hay dos renders, no un
 * recorte: panorámico 2,4:1 en ordenador y cuadrado en móvil, y por eso dos juegos de
 * puntos. Los puntos salen proyectados de la escena 3D (brand.ts, bloque generado),
 * así que caen exactamente sobre la imagen. En ordenador la etiqueta sale al pasar
 * el ratón o al tabular; en móvil sólo late el punto: las etiquetas tapaban el render.
 *
 * Vida (2026-10-26): los dos neones parpadean y la bola de espejos gira con sus
 * destellos por la sala. Nada de eso es CSS inventado: el render se separa por
 * grupos de luz (riad2.py, comp.py), así que el «neón apagado» es el mismo render
 * sin esa luz, recortado y superpuesto un instante, y la bola es un vídeo de sólo
 * su luz (puntos y destellos) que se SUMA a la imagen (plus-lighter), con el
 * fotograma 0 como póster: sin vídeo, o con «reducir movimiento», se ve la imagen
 * completa y quieta.
 *
 * Se ve entera al entrar: el ancho se limita a lo que cabe en el alto de la
 * pantalla bajo la cabecera (73 px medidos; 4,75rem con aire). Si sobra
 * ancho, el render queda centrado y sus bordes se funden con el negro.
 *
 * La imagen base pinta al instante y va codificada a mano (hero_encode.js: AVIF
 * 88, WebP 90, JPEG 90 a tres anchos), no por next/image, que en Next 16 recorta
 * la calidad a 75 y emborronaba la alfombra. Los vídeos son ligeros (casi todo
 * negro) y cargan después.
 *
 * Viaje (2026-10-27): al pulsar un punto con viaje (RIAD_TRAVEL), la cámara va
 * desde esta vista hasta el plano del héroe de esa sección en un vídeo de dos
 * segundos, y la página aterriza allí (TravelLink). El marco lleva
 * `data-riad-stage` para que el vídeo se pinte justo encima del render.
 */

export async function HeroRiad() {
  const site = await getSite();
  const common = { alt: `${site.name}: el club en 3D. ${HERO_RIAD.alt}`, sizes: "100vw" };

  return (
    <section aria-labelledby="hero-titulo" className="relative bg-void">
      <h1 id="hero-titulo" className="sr-only">
        {site.tagline ? `${site.name} · ${site.tagline}` : site.name}
      </h1>
      <div
        data-riad-stage=""
        className={cn("relative isolate mx-auto", RIAD_STAGE_WIDTH)}
        style={{ "--ar-n": HERO_RIAD.narrow.width / HERO_RIAD.narrow.height, "--ar-w": HERO_RIAD.wide.width / HERO_RIAD.wide.height } as CSSProperties}
      >
        <Still alt={common.alt} />

        {/* Vida sobre el render: los neones parpadean y la bola gira (ver arriba). */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 hidden sm:block">
          <Life fx={HERO_RIAD.wide} />
        </div>
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 sm:hidden">
          <Life fx={HERO_RIAD.narrow} />
        </div>

        <nav aria-label="El club en 3D" className="absolute inset-0">
          <ul className="hidden sm:block">
            {HERO_RIAD.wide.spots.map((s, i) => (
              <Spot key={s.href + s.label} order={i} spot={s} format="wide" hoverLabel />
            ))}
          </ul>
          <ul className="sm:hidden">
            {HERO_RIAD.narrow.spots.map((s, i) => (
              <Spot key={s.href + s.label} order={i} spot={s} format="narrow" />
            ))}
          </ul>
        </nav>

        {/* El render acaba en negro puro y la página es pizarra: se funde abajo y, si queda estrecho, por los lados. */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-b from-transparent to-void" aria-hidden="true" />
        <div className="pointer-events-none absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-void to-transparent" aria-hidden="true" />
        <div className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-void to-transparent" aria-hidden="true" />
      </div>
    </section>
  );
}

/** Un formato del héroe (los dos cumplen esto: las etiquetas de los puntos cambian de lado y de literal entre ambos). */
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

/** Dónde se abre la etiqueta respecto al punto. Las de la mitad derecha, hacia la izquierda: si no, se salen de la pantalla. */
const SIDE = {
  left: { right: 44, top: "50%", transform: "translateY(-50%)" },
  right: { left: 44, top: "50%", transform: "translateY(-50%)" },
  top: { bottom: 40, left: "50%", transform: "translateX(-50%)" },
  bottom: { top: 40, left: "50%", transform: "translateX(-50%)" },
} as const;

function Spot({ spot, order, format, hoverLabel = false }: { spot: RiadSpot; order: number; format: "wide" | "narrow"; hoverLabel?: boolean }) {
  const travel = RIAD_TRAVEL_READY ? RIAD_TRAVEL[spot.href]?.[format] : undefined;
  return (
    <li className="absolute" style={{ left: `${spot.x * 100}%`, top: `${spot.y * 100}%` }}>
      <TravelLink
        href={spot.href}
        travel={travel}
        armDelay={3500 + order * 800}
        className="group relative -ml-[22px] -mt-[22px] flex size-11 items-center justify-center rounded-full outline-none"
      >
        <span
          aria-hidden="true"
          className="absolute size-4 rounded-full bg-milk/30 motion-safe:animate-ping"
        />
        <span
          aria-hidden="true"
          className={cn(
            "relative size-3.5 rounded-full bg-milk ring-4 ring-void/40 transition-colors group-hover:bg-acid group-focus-visible:bg-acid",
            // en móvil el punto late un poco: es lo único que señala el enlace
            !hoverLabel && "motion-safe:animate-beat",
          )}
        />
        {hoverLabel ? (
          <span
            style={SIDE[spot.side ?? (spot.x > 0.6 ? "left" : "right")]}
            className="absolute whitespace-nowrap rounded-pill border border-rule bg-void/85 px-3 py-1.5 text-[13px] font-black text-milk opacity-0 backdrop-blur-md transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
          >
            {spot.label}
          </span>
        ) : (
          // En móvil las etiquetas tapaban los detalles del render (usuario, 05-11-2026): sólo el punto; el nombre
          // queda para lectores de pantalla.
          <span className="sr-only">{spot.label}</span>
        )}
      </TravelLink>
    </li>
  );
}
