import "server-only";

import { cache } from "react";
import { apiEnabled } from "@/lib/api/client";
import * as api from "@/lib/api/source";
import * as local from "@/lib/local/events";
import type { Album, ClubEvent } from "@/lib/types";

/**
 * Noches y álbumes. Con BARULLO_API_URL salen de la API, que aplica las reglas de qué es próxima, pasada o álbum;
 * sin ella, del contenido local.
 *
 * Las lecturas van envueltas en `cache` de React: dentro de un mismo render (armazón, página y metadatos) la misma
 * llamada se hace una sola vez. El `fetch` de la API no se deduplica solo porque lleva un tiempo máximo.
 */

const MONTH_KEY = /^\d{4}-(0[1-9]|1[0-2])$/;
/** La forma de un slug en la API (minúsculas, números y guiones sueltos). */
const EVENT_SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const RESERVED_SLUGS = new Set(["months", "slugs"]);

export const getUpcomingEvents = cache(async (limit?: number): Promise<ClubEvent[]> => {
  return apiEnabled() ? api.upcomingEvents(limit) : local.upcomingEvents(limit);
});

export const getPastEvents = cache(async (limit?: number): Promise<ClubEvent[]> => {
  return apiEnabled() ? api.pastEvents(limit) : local.pastEvents(limit);
});

/** La noche que manda en la home: la próxima en el calendario. */
export async function getNextEvent(): Promise<ClubEvent | null> {
  return (await getUpcomingEvents(1))[0] ?? null;
}

/** Destacadas para la home, sin la que ya ocupa el héroe. */
export async function getFeaturedEvents(excludeSlug?: string): Promise<ClubEvent[]> {
  const upcoming = await getUpcomingEvents();
  return upcoming.filter((e) => e.slug !== excludeSlug);
}

/** Una noche con las fotos de su álbum; null si no existe. */
export const getEventBySlug = cache(async (slug: string): Promise<ClubEvent | null> => {
  // Lo que no tiene forma de slug no puede existir: no se pregunta a la API, que lo rechazaría con un 400 (y la web
  // enseñaría un error en vez de un 404). `months` y `slugs` son rutas fijas de la API, no noches.
  if (slug.length > 100 || !EVENT_SLUG.test(slug) || RESERVED_SLUGS.has(slug)) return null;
  return apiEnabled() ? api.eventBySlug(slug) : local.eventBySlug(slug);
});

/** Todas las noches con su última modificación (null en el contenido local) y si ya pasaron. */
export const getEventIndex = cache(async (): Promise<{ slug: string; updatedAt: Date | null; isPast: boolean }[]> => {
  return apiEnabled() ? api.eventIndex() : local.eventIndex();
});

export const getAllEventSlugs = cache(async (): Promise<string[]> => {
  return apiEnabled() ? api.eventSlugs() : local.eventSlugs();
});

/** Noches de un mes. `key` en formato "2026-11"; otra cosa da []. */
export const getEventsByMonth = cache(async (key: string): Promise<ClubEvent[]> => {
  if (!MONTH_KEY.test(key)) return [];
  return apiEnabled() ? api.eventsOfMonth(key) : local.eventsOfMonth(key);
});

/** Meses con noches próximas y cuántas hay en cada uno. */
export const getUpcomingMonths = cache(async (): Promise<{ key: string; count: number }[]> => {
  return apiEnabled() ? api.upcomingMonths() : local.upcomingMonths();
});

/** Fotos agrupadas por noche, de la más reciente a la más antigua. */
export const getGalleryAlbums = cache(async (): Promise<Album[]> => {
  return apiEnabled() ? api.albums() : local.albums();
});

export type { ClubEvent, Album };
