"use client";

import Image from "next/image";
import { useEffect, useId, useMemo, useState } from "react";
import PhotoSwipeLightbox from "photoswipe/lightbox";
import "photoswipe/style.css";
import { cn } from "@/lib/utils";

export type WallPhoto = { src: string; w: number; h: number; alt: string; zoom: string; night: string; tag: string };
export type WallNight = { slug: string; label: string };

const STEP = 24;

/**
 * Todas las fotos de todas las noches en un muro (columnas de alto natural, sin
 * recortar), con filtro por noche y «Ver más» para no bajar 80 fotos de golpe en
 * el móvil. Cada foto se abre en PhotoSwipe a pantalla completa: se pasa con el
 * dedo, zoom con dos dedos y se cierra deslizando hacia abajo. El visor se
 * descarga al tocar la primera foto.
 */
export function PhotoWall({
  photos,
  nights,
  allLabel,
  moreLabel,
  filterLabel,
}: {
  photos: WallPhoto[];
  nights: WallNight[];
  allLabel: string;
  moreLabel: string;
  filterLabel: string;
}) {
  const id = `w${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const [night, setNight] = useState<string>("all");
  const [limit, setLimit] = useState(STEP);
  const shown = useMemo(() => (night === "all" ? photos : photos.filter((p) => p.night === night)), [photos, night]);
  const visible = shown.slice(0, limit);

  useEffect(() => {
    const lightbox = new PhotoSwipeLightbox({
      gallery: `#${id}`,
      children: "a",
      pswpModule: () => import("photoswipe"),
      bgOpacity: 0.96,
      wheelToZoom: true,
      showHideAnimationType: "zoom",
      paddingFn: (vp) => (vp.x < 640 ? { top: 56, bottom: 56, left: 0, right: 0 } : { top: 72, bottom: 72, left: 72, right: 72 }),
    });
    lightbox.init();
    return () => lightbox.destroy();
  }, [id]);

  const choose = (slug: string) => {
    setNight(slug);
    setLimit(STEP);
  };

  return (
    <div>
      <div role="group" aria-label={filterLabel} className="no-scrollbar -mx-4 mb-6 flex gap-2 overflow-x-auto px-4 pb-1 sm:-mx-8 sm:flex-wrap sm:px-8">
        {[{ slug: "all", label: allLabel }, ...nights].map((n) => {
          const on = night === n.slug;
          return (
            <button
              key={n.slug}
              type="button"
              aria-pressed={on}
              onClick={() => choose(n.slug)}
              className={cn(
                "data h-11 shrink-0 rounded-pill border px-4 text-[13px] transition-colors duration-150",
                on ? "border-milk bg-milk text-void" : "border-edge text-milk hover:border-acid",
              )}
            >
              {n.label}
            </button>
          );
        })}
      </div>

      <ul id={id} className="columns-2 gap-2 sm:columns-3 sm:gap-3 lg:columns-4">
        {visible.map((p, i) => (
          <li key={p.src} className="reveal mb-2 break-inside-avoid sm:mb-3">
            <a
              href={p.src}
              data-pswp-width={p.w}
              data-pswp-height={p.h}
              target="_blank"
              rel="noreferrer"
              aria-label={p.zoom}
              className="group relative block overflow-hidden rounded-md bg-slate ring-1 ring-rule"
            >
              <Image
                src={p.src}
                alt={p.alt}
                width={p.w}
                height={p.h}
                sizes="(min-width: 1024px) 22vw, (min-width: 640px) 31vw, 48vw"
                loading={i < 6 ? "eager" : "lazy"}
                className="h-auto w-full transition-transform duration-500 ease-[cubic-bezier(.22,1,.36,1)] group-hover:scale-[1.04]"
              />
              <span className="data pointer-events-none absolute bottom-2 left-2 rounded-pill bg-void/75 px-2 py-0.5 text-[11px] text-milk backdrop-blur">
                {p.tag}
              </span>
            </a>
          </li>
        ))}
      </ul>

      {shown.length > limit && (
        <div className="mt-8 flex justify-center">
          <button
            type="button"
            onClick={() => setLimit((l) => l + STEP)}
            className="inline-flex min-h-12 items-center rounded-pill border border-edge px-6 text-base font-black text-milk transition-colors duration-150 hover:border-acid hover:text-acid active:scale-[0.98]"
          >
            {moreLabel} · {shown.length - limit}
          </button>
        </div>
      )}
    </div>
  );
}
