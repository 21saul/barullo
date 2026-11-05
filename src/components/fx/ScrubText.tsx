"use client";

import { Fragment, useRef, type ElementType } from "react";
import { gsap, MOTION_OK, useGSAP } from "@/lib/gsap";
import { cn } from "@/lib/utils";

/**
 * Frase grande que se enciende palabra a palabra al bajar: cada palabra pasa de
 * casi apagada a hueso según avanza el scroll (arrastre, no reloj), así que se
 * lee al ritmo del pulgar. El lector de pantalla oye la frase entera una vez;
 * las palabras sueltas van aria-hidden.
 *
 * Sin JS o con «reducir movimiento», la frase se ve encendida desde el principio.
 * El tamaño y el aire de la frase los pone quien la usa (className).
 */
export function ScrubText({
  text,
  as: Tag = "p",
  className,
  accent,
}: {
  text: string;
  as?: ElementType;
  className?: string;
  /** Palabras (en minúsculas, sin signos) que se encienden en rojo en vez de hueso. */
  accent?: string[];
}) {
  const ref = useRef<HTMLElement>(null);
  const words = text.split(/\s+/).filter(Boolean);
  const isAccent = (w: string) =>
    accent?.includes(
      w
        .toLowerCase()
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .replace(/[^\p{L}\p{N}]/gu, ""),
    );

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const els = ref.current?.querySelectorAll<HTMLElement>("[data-w]");
        if (!els?.length) return;
        gsap.fromTo(
          els,
          { opacity: 0.14 },
          {
            opacity: 1,
            ease: "none",
            stagger: 0.12,
            scrollTrigger: { trigger: ref.current, start: "top 82%", end: "bottom 42%", scrub: 0.6 },
          },
        );
      });
      return () => mm.revert();
    },
    { scope: ref },
  );

  return (
    <Tag ref={ref} className={cn("text-balance", className)}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {words.map((w, i) => (
          <Fragment key={i}>
            <span data-w="" className={cn("inline-block", isAccent(w) && "text-acid")}>
              {w}
            </span>
            {i < words.length - 1 ? " " : null}
          </Fragment>
        ))}
      </span>
    </Tag>
  );
}
