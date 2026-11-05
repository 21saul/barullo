"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { gsap, useGSAP, WIDE_MOTION } from "@/lib/gsap";

export type ReelPhoto = { src: string; alt: string; caption: string; pos?: string };

/**
 * Carrete de fotos de una noche. En el móvil es una tira que se pasa con el
 * dedo (scroll-snap nativo, sin JS para moverse) con contador y barra roja de
 * progreso. En escritorio, con movimiento, la sección se queda fija y las fotos
 * corren en horizontal mientras se baja: cada foto entra por la derecha a su paso.
 */
export function NightReel({ photos, label }: { photos: ReelPhoto[]; label: string }) {
  const root = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLUListElement>(null);
  const [pos, setPos] = useState({ i: 1, p: 0 });

  // Contador y barra en la tira táctil (ventana con scroll propio).
  useEffect(() => {
    const vp = viewport.current;
    if (!vp) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const max = vp.scrollWidth - vp.clientWidth;
        const first = vp.querySelector<HTMLElement>("[data-reel-item]");
        const step = first ? first.offsetWidth + parseFloat(getComputedStyle(track.current!).columnGap || "0") : vp.clientWidth;
        const i = Math.min(photos.length, Math.round(vp.scrollLeft / Math.max(step, 1)) + 1);
        setPos({ i: vp.scrollLeft >= max - 2 ? photos.length : i, p: max > 0 ? vp.scrollLeft / max : 0 });
      });
    };
    vp.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      vp.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
    };
  }, [photos.length]);

  // Escritorio: fijar y correr en horizontal con el scroll.
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(WIDE_MOTION, () => {
        const vp = viewport.current!;
        const tr = track.current!;
        const distance = () => Math.max(0, tr.scrollWidth - vp.clientWidth);
        if (distance() < 40) return;
        vp.style.overflow = "visible";
        const tween = gsap.to(tr, {
          x: () => -distance(),
          ease: "none",
          scrollTrigger: {
            trigger: root.current,
            start: "top 12%",
            end: () => `+=${distance()}`,
            pin: true,
            scrub: 0.6,
            invalidateOnRefresh: true,
            onUpdate: (st) =>
              setPos({ i: Math.min(photos.length, Math.floor(st.progress * photos.length) + 1), p: st.progress }),
          },
        });
        return () => {
          tween.scrollTrigger?.kill();
          tween.kill();
          vp.style.overflow = "";
          gsap.set(tr, { clearProps: "transform" });
        };
      });
      return () => mm.revert();
    },
    { scope: root, dependencies: [photos.length] },
  );

  return (
    <div ref={root} className="relative">
      <div
        ref={viewport}
        role="region"
        aria-label={label}
        tabIndex={0}
        className="no-scrollbar -mx-4 snap-x snap-mandatory overflow-x-auto overscroll-x-contain scroll-px-4 px-4 pb-1 sm:-mx-8 sm:scroll-px-8 sm:px-8"
      >
        <ul ref={track} className="flex w-max gap-3 sm:gap-4 lg:gap-6">
          {photos.map((p, i) => (
            <li
              key={p.src}
              data-reel-item=""
              className="w-[78vw] max-w-[23rem] shrink-0 snap-start sm:w-[46vw] lg:w-[24rem] xl:w-[27rem]"
            >
              <figure className="group">
                <div className="relative aspect-[4/5] overflow-hidden rounded-md bg-slate ring-1 ring-rule">
                  <Image
                    src={p.src}
                    alt={p.alt}
                    fill
                    sizes="(min-width: 1280px) 27rem, (min-width: 1024px) 24rem, (min-width: 640px) 46vw, 78vw"
                    className="object-cover transition-transform duration-500 ease-[cubic-bezier(.22,1,.36,1)] group-hover:scale-[1.04]"
                    style={p.pos ? { objectPosition: p.pos } : undefined}
                  />
                  <span className="data absolute left-3 top-3 rounded-pill bg-void/75 px-2.5 py-1 text-[11px] text-milk backdrop-blur">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                </div>
                <figcaption className="wide mt-3 text-[1.7rem] uppercase leading-none text-milk sm:text-3xl">{p.caption}</figcaption>
              </figure>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-6 flex items-center gap-4" aria-hidden="true">
        <span className="data w-14 shrink-0 text-sm text-milk">
          {String(pos.i).padStart(2, "0")} <span className="text-dust">/ {String(photos.length).padStart(2, "0")}</span>
        </span>
        <span className="relative h-0.5 flex-1 overflow-hidden rounded-full bg-rule">
          <span
            className="absolute inset-y-0 left-0 w-full origin-left rounded-full bg-acid"
            style={{ transform: `scaleX(${Math.max(0.04, pos.p)})` }}
          />
        </span>
      </div>
    </div>
  );
}
