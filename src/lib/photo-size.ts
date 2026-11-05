import SIZES from "@/content/photo-sizes.json";

/** Ancho y alto reales de una foto de /public (los mide scripts al subirlas). */
export function photoSize(src: string): { w: number; h: number } {
  const s = (SIZES as Record<string, number[]>)[src];
  return s ? { w: s[0], h: s[1] } : { w: 1600, h: 1067 };
}
