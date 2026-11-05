"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, ViewTransition } from "react";
import { Icon } from "@/components/ui/Icon";
import { cn } from "@/lib/utils";

export type IndexNight = {
  slug: string;
  title: string;
  /** "10·10·25" */
  dots: string;
  count: number;
  reel: { src: string; w: number; h: number }[];
};

/**
 * Índice de noches de /galeria: una línea por noche (fecha, nombre en grande,
 * número de fotos). La línea que queda a media pantalla se abre sola y deja
 * correr una cinta con fotos de esa noche; con ratón, se abre la que está
 * debajo del cursor. Cada línea lleva al álbum, y el nombre de la noche viaja
 * hasta el título de la página del álbum (View Transition compartida).
 *
 * Desde el muro de la home se llega con /galeria#<noche>: la página baja a
 * esa línea (id = slug), la abre y la marca un momento.
 */
export function NightIndex({ nights }: { nights: IndexNight[] }) {
  const [open, setOpen] = useState(-1);
  const [hit, setHit] = useState<string | null>(null);
  const rows = useRef<(HTMLLIElement | null)[]>([]);
  const hover = useRef(-1);
  const pinned = useRef(-1);

  useEffect(() => {
    let raf = 0;
    const pick = () => {
      if (hover.current >= 0) return;
      if (pinned.current >= 0) return setOpen(pinned.current);
      const mid = window.innerHeight * 0.45;
      let best = -1;
      let bd = Infinity;
      rows.current.forEach((r, i) => {
        if (!r) return;
        const b = r.firstElementChild!.getBoundingClientRect();
        const d = Math.abs(b.top + b.height / 2 - mid);
        if (d < bd) {
          bd = d;
          best = i;
        }
      });
      setOpen(bd < window.innerHeight * 0.4 ? best : -1);
    };
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(pick);
    };

    // Llegada desde la home: /galeria#slug.
    let unpin: ReturnType<typeof setTimeout> | undefined;
    const fromHash = () => {
      const slug = decodeURIComponent(window.location.hash.slice(1));
      const i = nights.findIndex((n) => n.slug === slug);
      if (i < 0) return;
      pinned.current = i;
      setOpen(i);
      setHit(slug);
      rows.current[i]?.scrollIntoView({ block: "center", behavior: "smooth" });
      clearTimeout(unpin);
      unpin = setTimeout(() => {
        pinned.current = -1;
        setHit(null);
      }, 3500);
    };
    fromHash();
    pick();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("hashchange", fromHash);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(unpin);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("hashchange", fromHash);
    };
  }, [nights]);

  return (
    <ol className="border-t border-rule">
      {nights.map((n, i) => {
        const on = open === i;
        return (
          <li
            key={n.slug}
            id={n.slug}
            ref={(el) => {
              rows.current[i] = el;
            }}
            className="scroll-mt-28 border-b border-rule"
            onPointerEnter={(e) => {
              if (e.pointerType !== "mouse") return;
              hover.current = i;
              setOpen(i);
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === "mouse") hover.current = -1;
            }}
          >
            <Link
              href={`/galeria/${n.slug}`}
              className="group grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-3 py-5 sm:grid-cols-[7rem_minmax(0,1fr)_auto] sm:gap-6 sm:py-7"
            >
              <span className="data text-xs text-dust sm:text-sm">{n.dots}</span>
              <ViewTransition name={`night-${n.slug}`} share="morph" default="none">
                <span
                  className={cn(
                    "caps block text-[clamp(1.5rem,7.5vw,4rem)] leading-[0.95] transition-[color,transform] duration-500 ease-[var(--ease-soft)]",
                    on ? "translate-x-1.5 text-acid" : "text-milk",
                    hit === n.slug && "underline decoration-acid decoration-2 underline-offset-8",
                  )}
                >
                  {n.title}
                </span>
              </ViewTransition>
              <span className="flex items-center gap-2 whitespace-nowrap text-xs font-black text-ash tabular-nums sm:text-sm">
                <span className="max-sm:hidden">{n.count} fotos</span>
                <span className="sm:hidden">{n.count}</span>
                <span
                  className={cn(
                    "flex size-9 items-center justify-center rounded-full transition-[background-color,transform,color] duration-500 ease-[var(--ease-soft)] sm:size-11",
                    on ? "rotate-45 bg-acid text-void" : "text-milk ring-1 ring-edge ring-inset",
                  )}
                >
                  <Icon name="ArrowUpRight" size={18} />
                </span>
              </span>
            </Link>

            {/* Cinta de la noche: se despliega al abrirse la línea y corre en bucle. */}
            <div
              aria-hidden="true"
              className={cn(
                "-mx-4 overflow-hidden transition-[height] duration-700 ease-[cubic-bezier(.76,0,.24,1)] sm:-mx-8",
                on ? "h-40 sm:h-64" : "h-0",
              )}
            >
              <div
                className={cn(
                  "flex h-36 w-max gap-1.5 motion-safe:animate-[marquee_30s_linear_infinite] sm:h-60",
                  !on && "[animation-play-state:paused]",
                )}
              >
                {[...n.reel, ...n.reel].map((p, k) => (
                  <span
                    key={k}
                    className="relative h-full shrink-0 overflow-hidden rounded-sm bg-slate"
                    style={{ aspectRatio: `${p.w} / ${p.h}` }}
                  >
                    {on && <Image src={p.src} alt="" fill sizes="(min-width: 640px) 360px, 220px" className="object-cover" />}
                  </span>
                ))}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
