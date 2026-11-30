import "server-only";

import { EVENTS, type ContentEvent } from "@/content/events";
import { monthKey } from "@/lib/dates";
import { photoSize } from "@/lib/photo-size";
import type { Album, ClubEvent, Photo } from "@/lib/types";

/** La fuente local de noches y álbumes: `src/content/events.ts` con las reglas de siempre. */

/** Portada de cada álbum (ruta y encuadre): la cara de la noche, no siempre la primera foto. */
const COVERS: Record<string, { src: string; focus?: { x: number; y: number } }> = {
  "barullo-07-11-2025": { src: "/media/fotos/2025-11-07/01.jpg", focus: { x: 50, y: 40 } },
  "barullo-10-10-2025": { src: "/media/fotos/2025-10-10/17.jpg", focus: { x: 52, y: 50 } },
  "barullo-05-09-2025": { src: "/media/fotos/2025-09-05/03.jpg", focus: { x: 60, y: 50 } },
  "barullo-25-07-2025": { src: "/media/fotos/2025-07-25/02.jpg", focus: { x: 50, y: 50 } },
  "barullo-18-07-2025": { src: "/media/fotos/2025-07-18/19.jpg", focus: { x: 50, y: 35 } },
};

const CENTER = { x: 50, y: 50 };

function localPhoto(src: string, alt = "", focus = CENTER): Photo {
  const size = photoSize(src);
  return { src, width: size.w, height: size.h, alt, focus: { ...focus } };
}

/** Portada del álbum: la de la tabla; si no está, la primera foto. */
function albumCover(event: ContentEvent): Photo | undefined {
  const chosen = COVERS[event.slug];
  if (chosen) return localPhoto(chosen.src, "", chosen.focus ?? CENTER);
  const first = event.gallery?.[0];
  return first === undefined ? undefined : localPhoto(first);
}

function toClubEvent(event: ContentEvent): ClubEvent {
  const gallery = event.gallery ?? [];
  const cover = albumCover(event) ?? localPhoto(event.flyer.src, event.flyer.alt);
  return {
    ...event,
    cover,
    photoCount: gallery.length,
    ...(event.gallery !== undefined && { photos: event.gallery.map((src) => localPhoto(src)) }),
  };
}

const byDateAsc = (a: ClubEvent, b: ClubEvent) => a.date.getTime() - b.date.getTime();
const byDateDesc = (a: ClubEvent, b: ClubEvent) => b.date.getTime() - a.date.getTime();

/** Una noche sigue siendo próxima hasta su hora de cierre, no hasta que empieza. */
const isUpcoming = (event: ClubEvent, now: number) => event.endDate.getTime() >= now;

const all = (): ClubEvent[] => EVENTS.map(toClubEvent);

export function upcomingEvents(limit?: number): ClubEvent[] {
  const now = Date.now();
  const list = all()
    .filter((e) => isUpcoming(e, now))
    .filter((e) => e.status !== "cancelado")
    .sort(byDateAsc);
  return limit ? list.slice(0, limit) : list;
}

export function pastEvents(limit?: number): ClubEvent[] {
  const now = Date.now();
  const list = all()
    .filter((e) => !isUpcoming(e, now))
    .sort(byDateDesc);
  return limit ? list.slice(0, limit) : list;
}

export function eventBySlug(slug: string): ClubEvent | null {
  const event = EVENTS.find((e) => e.slug === slug);
  return event ? toClubEvent(event) : null;
}

export function eventSlugs(): string[] {
  return EVENTS.map((e) => e.slug);
}

/**
 * Todas las noches para el sitemap: las próximas de la más cercana a la más lejana y luego las pasadas de la más
 * reciente a la más antigua. El contenido local no guarda cuándo se modificó cada una: de una noche pasada se da su
 * cierre, que es desde cuando no cambia; de una próxima, nada.
 */
export function eventIndex(): { slug: string; updatedAt: Date | null; isPast: boolean }[] {
  const now = Date.now();
  const events = all();
  const upcoming = events.filter((e) => isUpcoming(e, now)).sort(byDateAsc);
  const past = events.filter((e) => !isUpcoming(e, now)).sort(byDateDesc);
  return [
    ...upcoming.map((e) => ({ slug: e.slug, updatedAt: null, isPast: false })),
    ...past.map((e) => ({ slug: e.slug, updatedAt: e.endDate, isPast: true })),
  ];
}

export function eventsOfMonth(key: string): ClubEvent[] {
  return all()
    .filter((e) => monthKey(e.date) === key)
    .sort(byDateAsc);
}

export function upcomingMonths(): { key: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const e of upcomingEvents()) {
    const key = monthKey(e.date);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()].map(([key, count]) => ({ key, count })).sort((a, b) => a.key.localeCompare(b.key));
}

/** Fotos agrupadas por noche, de la más reciente a la más antigua. */
export function albums(): Album[] {
  return pastEvents().flatMap((event) => {
    const photos = event.gallery ?? [];
    const images = event.photos ?? [];
    const cover = event.cover;
    if (photos.length === 0 || cover === undefined) return [];
    return [{ event, photos, images, cover }];
  });
}
