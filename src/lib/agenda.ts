import { addDays, endOfDay, isWithinInterval, startOfDay, startOfWeek } from "date-fns";
import type { ClubEvent } from "@/content/events";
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
  const monday = startOfWeek(now, { weekStartsOn: 1 });
  return isWithinInterval(d, { start: startOfDay(addDays(monday, 3)), end: endOfDay(addDays(monday, 6)) });
};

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
