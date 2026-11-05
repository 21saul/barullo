"use client";

import { useRef, type ReactNode } from "react";
import { gsap, MOTION_OK, useGSAP } from "@/lib/gsap";
import { cn } from "@/lib/utils";

/**
 * Baraja de tarjetas que se apilan al bajar: cada tarjeta se queda pegada bajo
 * la cabecera (CSS sticky, funciona sin JS) y la siguiente sube por encima. Con
 * movimiento, la que queda debajo encoge un poco y se apaga, para que se lea
 * que hay un montón. Pensado para el pulgar: una tarjeta por pantalla.
 *
 * Cada hijo directo debe ser un elemento con `data-card`; dentro, opcionalmente,
 * un velo `data-card-veil` (div absoluto negro a opacidad 0) que se oscurece.
 */
export function StackDeck({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const cards = gsap.utils.toArray<HTMLElement>("[data-card]", ref.current);
        cards.forEach((card, i) => {
          const next = cards[i + 1];
          if (!next) return;
          const veil = card.querySelector<HTMLElement>("[data-card-veil]");
          const tl = gsap.timeline({
            scrollTrigger: { trigger: next, start: "top bottom", end: "top 30%", scrub: 0.5 },
          });
          tl.to(card, { scale: 0.92, ease: "none", transformOrigin: "50% 0%" }, 0);
          if (veil) tl.to(veil, { opacity: 0.55, ease: "none" }, 0);
        });
      });
      return () => mm.revert();
    },
    { scope: ref },
  );

  return (
    <div ref={ref} className={cn("relative", className)}>
      {children}
    </div>
  );
}
