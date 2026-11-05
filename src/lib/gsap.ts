import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

/**
 * GSAP para las piezas que se mueven con el scroll (club y galería).
 *
 * Reglas de la casa (ver .claude/skills/barullo-diseno/reference/movimiento.md):
 * - Todo lo animado va dentro de `gsap.matchMedia()` con MOTION_OK: con «reducir
 *   movimiento» no se registra nada y se ve la página quieta y completa.
 * - Los estados de partida los pone GSAP (`from`/`fromTo`), nunca el CSS: sin JS
 *   la página se ve entera.
 * - Sólo se importa desde componentes de cliente; cada ruta carga lo suyo.
 */
gsap.registerPlugin(ScrollTrigger, useGSAP);

export const MOTION_OK = "(prefers-reduced-motion: no-preference)";
/** Escritorio ancho con movimiento: el carrete de fotos se fija y corre en horizontal. */
export const WIDE_MOTION = "(min-width: 1024px) and (prefers-reduced-motion: no-preference)";

export { gsap, ScrollTrigger, useGSAP };
