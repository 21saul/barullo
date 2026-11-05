"use client";

import { useRef, type ReactNode } from "react";
import { gsap, MOTION_OK, useGSAP } from "@/lib/gsap";
import { cn } from "@/lib/utils";

/**
 * Gira lo que lleva dentro (una medalla) según pasa por la pantalla: un tercio
 * de vuelta, despacio y con el scroll, como una moneda que se mira a contraluz.
 * Nada de giros solos ni rebotes. Quieto con «reducir movimiento».
 */
export function SpinOnScroll({
  children,
  className,
  turn = 120,
  lift = 0,
}: {
  children: ReactNode;
  className?: string;
  /** Grados de giro mientras atraviesa la pantalla (negativo: al revés). */
  turn?: number;
  /** Píxeles que sube mientras tanto (paralaje suave). */
  lift?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        gsap.fromTo(
          ref.current,
          { rotate: -turn / 2, y: lift / 2 },
          {
            rotate: turn / 2,
            y: -lift / 2,
            ease: "none",
            scrollTrigger: { trigger: ref.current, start: "top bottom", end: "bottom top", scrub: 0.8 },
          },
        );
      });
      return () => mm.revert();
    },
    { scope: ref },
  );

  return (
    <div ref={ref} className={cn("will-change-transform", className)} aria-hidden="true">
      {children}
    </div>
  );
}
