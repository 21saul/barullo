import { addSiteDays, endOfSiteDay, startOfSiteWeek } from "@/lib/dates";
import type { ClubEvent } from "@/content/events";
import type { Site } from "@/lib/types";
import { RAMAS, ramaOf, type RamaId } from "@/content/ramas";

/** Una noche es gratis si lo dice el estado o si el precio mínimo es 0. */
export const isFree = (e: ClubEvent) => e.status === "gratis" || e.priceFrom === 0;

/** Line-up en una línea: "Héctor Oaks · all night long, Nëro · warm up". */
export const lineupLine = (e: ClubEvent) =>
  e.lineup.map((a) => (a.role ? `${a.name} · ${a.role}` : a.name)).join(", ");

/** "15 €", "Gratis" o null si no hay precio publicado. */
export const priceLabel = (e: ClubEvent) =>
  isFree(e) ? "Gratis" : e.priceFrom ? `${e.priceFrom} €` : null;

/**
 * «Este finde»: la noche cae entre el jueves y el domingo de la semana en curso (la semana empieza en lunes). El
 * lunes ya apunta al finde que viene; el domingo por la noche el finde se ha acabado y la etiqueta desaparece.
 */
export const isThisWeekend = (d: Date, now = new Date()) => {
  const monday = startOfSiteWeek(now);
  const t = d.getTime();
  return t >= addSiteDays(monday, 3).getTime() && t <= endOfSiteDay(addSiteDays(monday, 6)).getTime();
};

/** Dónde es una noche, con los datos que haya. */
export interface Place {
  name: string;
  street?: string;
  postalCode?: string;
  city?: string;
  region?: string;
  country?: string;
}

/**
 * El sitio de una noche: su sala, si la tiene enlazada (Barullo se mueve de sala), con lo que se sepa de ella; si no,
 * el club con su dirección. De una sala no se inventa nada: un dato que falta, falta.
 */
export function placeOf(event: Pick<ClubEvent, "venue">, site: Pick<Site, "name" | "address">): Place {
  const venue = event.venue;
  if (!venue) {
    const { street, postalCode, city, region, country } = site.address;
    return {
      name: site.name,
      ...(street && { street }),
      ...(postalCode && { postalCode }),
      ...(city && { city }),
      ...(region && { region }),
      ...(country && { country }),
    };
  }
  return {
    name: venue.name,
    ...(venue.street && { street: venue.street }),
    ...(venue.postalCode && { postalCode: venue.postalCode }),
    ...(venue.city && { city: venue.city }),
    ...(venue.region && { region: venue.region }),
    ...(venue.country && { country: venue.country }),
  };
}

/** Cuántas noches hay por rama y cuántas gratis: los números de las pastillas de filtro. */
export interface FilterCounts {
  total: number;
  free: number;
  ramas: Record<RamaId, number>;
}

export function filterCounts(events: ClubEvent[]): FilterCounts {
  const ramas = Object.fromEntries(Object.keys(RAMAS).map((id) => [id, 0])) as Record<RamaId, number>;
  for (const e of events) ramas[ramaOf(e).id] += 1;
  return { total: events.length, free: events.filter(isFree).length, ramas };
}
