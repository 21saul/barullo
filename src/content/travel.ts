import type { Clip, Travel } from "@/components/home/travel";
import { HERO_BOX } from "@/components/ui/PageHero";
import { AGENDA_CABINA, CLUB_SALON, GALERIA_CUADROS, PROPON_ARCO, CONTACTO_TAQUILLA, type StillBackdrop } from "@/content/heroes";

/**
 * Viajes de cámara desde el riad de la home hasta el héroe de cada sección
 * (TravelLink), por destino y formato. Cada clip sale de la misma escena que
 * el héroe de destino (riad2.py en modo `travel`, 150 fotogramas a 60 fps reales,
 * sin desenfoque de movimiento, 1920×800 y 1080×1350): el primero es la vista
 * de la home y el último, el plano del héroe. El clip apaisado es la
 * banda central 2,4:1 del fijo 16:9; el vertical, el fijo 4:5 entero.
 *
 * `box` son las clases de la caja del héroe de destino (HERO_BOX de PageHero,
 * `compact` en móvil): la capa del vídeo mide con ellas dónde aterrizar.
 *
 * Cada destino tiene su interruptor (`*_TRAVEL_READY`), que `to_web.py`
 * enciende cuando deja sus vídeos; mientras, ese punto es un enlace normal.
 * Hoy: la cabina (→ /agenda), el salón (→ /club), los cuadros (→ /galeria) y
 * el arco (→ /eventos-privados), cada uno con su carpeta en bocetos/animaciones.
 */
export const AGENDA_TRAVEL_READY = true;
export const CLUB_TRAVEL_READY = true;
export const GALERIA_TRAVEL_READY = true;
export const PROPON_TRAVEL_READY = false;
export const CONTACTO_TRAVEL_READY = true;

const still = (f: { width: number; height: number; focus: string }) => ({ width: f.width, height: f.height, focus: f.focus });

/**
 * Versión de los clips de un formato: "v1" son los de antes (VP9 + H.264, sin versión en el nombre); "v2" los de
 * to_web.py desde el 28-10 (AV1 de 10 bits + H.264, matriz BT.709, nombres `-v2`). Cada formato pasa a "v2" cuando
 * su viaje a calidad máxima está codificado y copiado.
 */
type Version = "v1" | "v2";
const clips = (stem: string, v: Version): Clip & { back: Clip } =>
  v === "v1"
    ? { webm: `${stem}.webm`, mp4: `${stem}.mp4`, back: { webm: `${stem}-back.webm`, mp4: `${stem}-back.mp4` } }
    : { av1: `${stem}-v2.webm`, mp4: `${stem}-v2.mp4`, back: { av1: `${stem}-back-v2.webm`, mp4: `${stem}-back-v2.mp4` } };

/** Los dos formatos de un viaje: clips `riad-travel-<nombre>-wide|movil` (y `-back`, el mismo al revés para volver), hacia el fijo `hero`. */
function travel(name: string, hero: StillBackdrop, v: { wide: Version; narrow: Version } = { wide: "v2", narrow: "v2" }): { wide: Travel; narrow: Travel } {
  return {
    wide: {
      ...clips(`/media/brand/riad-travel-${name}-wide`, v.wide),
      width: 1920,
      height: 800,
      still: still(hero.wide),
      box: HERO_BOX.compact,
      image: { avif: hero.wide.img.avif, widths: hero.wide.img.widths },
    },
    narrow: {
      ...clips(`/media/brand/riad-travel-${name}-movil`, v.narrow),
      width: 1080,
      height: 1350,
      still: still(hero.narrow),
      box: HERO_BOX.compact,
      image: { avif: hero.narrow.img.avif, widths: hero.narrow.img.widths },
    },
  };
}

export const RIAD_TRAVEL: Record<string, { wide: Travel; narrow: Travel }> = {
  ...(AGENDA_TRAVEL_READY ? { "/agenda": travel("agenda", AGENDA_CABINA) } : {}),
  ...(CLUB_TRAVEL_READY ? { "/club": travel("club", CLUB_SALON) } : {}),
  ...(GALERIA_TRAVEL_READY ? { "/galeria": travel("galeria", GALERIA_CUADROS) } : {}),
  ...(PROPON_TRAVEL_READY ? { "/eventos-privados": travel("propon", PROPON_ARCO) } : {}),
  ...(CONTACTO_TRAVEL_READY ? { "/contacto": travel("contacto", CONTACTO_TAQUILLA) } : {}),
};

/** Hay al menos un viaje: los puntos sin entrada en RIAD_TRAVEL siguen siendo enlaces normales. */
export const RIAD_TRAVEL_READY = Object.keys(RIAD_TRAVEL).length > 0;
