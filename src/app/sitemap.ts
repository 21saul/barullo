import type { MetadataRoute } from "next";
import { getSite } from "@/lib/site";
import { getEventIndex, getUpcomingMonths, getGalleryAlbums } from "@/lib/events";
import { getLegalDocs } from "@/lib/legal";
import { dayFromKey, isValidDate } from "@/lib/dates";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const site = await getSite();
  const abs = (p: string) => new URL(p, site.url).toString();
  const now = new Date();

  const estaticas: MetadataRoute.Sitemap = [
    { url: abs("/"), lastModified: now, changeFrequency: "daily", priority: 1 },
    { url: abs("/agenda"), lastModified: now, changeFrequency: "daily", priority: 0.9 },
    { url: abs("/entradas"), lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: abs("/eventos-privados"), lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: abs("/club"), lastModified: now, changeFrequency: "monthly", priority: 0.7 },
    { url: abs("/galeria"), lastModified: now, changeFrequency: "weekly", priority: 0.6 },
    { url: abs("/contacto"), lastModified: now, changeFrequency: "yearly", priority: 0.6 },
  ];

  // Los legales salen de la API (o del contenido local): solo los que existen, con su fecha de actualización.
  const legales: MetadataRoute.Sitemap = (await getLegalDocs()).map((doc) => {
    const updated = dayFromKey(doc.updated);
    return {
      url: abs(`/legal/${doc.slug}`),
      ...(isValidDate(updated) && { lastModified: updated }),
      changeFrequency: "yearly" as const,
      priority: doc.slug === "admision" ? 0.3 : 0.2,
    };
  });

  const meses = (await getUpcomingMonths()).map((m) => ({
    url: abs(`/agenda/${m.key}`),
    lastModified: now,
    changeFrequency: "weekly" as const,
    priority: 0.7,
  }));

  const noches = await getEventIndex();

  const proximos = noches.filter((e) => !e.isPast).map((e) => ({
    url: abs(`/eventos/${e.slug}`),
    lastModified: e.updatedAt ?? now,
    changeFrequency: "weekly" as const,
    priority: 0.9,
  }));

  // Los pasados se listan con prioridad baja: siguen aportando enlaces internos
  // e histórico, pero no deben competir con las fechas vivas.
  const pasados = noches.filter((e) => e.isPast).map((e) => ({
    url: abs(`/eventos/${e.slug}`),
    lastModified: e.updatedAt ?? now,
    changeFrequency: "yearly" as const,
    priority: 0.2,
  }));

  const albumes = (await getGalleryAlbums()).map(({ event }) => ({
    url: abs(`/galeria/${event.slug}`),
    lastModified: event.endDate,
    changeFrequency: "yearly" as const,
    priority: 0.4,
  }));

  return [...estaticas, ...legales, ...meses, ...proximos, ...pasados, ...albumes];
}
