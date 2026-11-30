import type { Metadata } from "next";
import type { Site } from "@/lib/types";

/**
 * El Open Graph del armazón. Next no mezcla `openGraph` campo a campo: el de una página sustituye entero al del
 * armazón, así que la página que ponga el suyo parte de este para no perder tipo, idioma, dirección y nombre del sitio.
 */
export function siteOpenGraph(site: Site): NonNullable<Metadata["openGraph"]> {
  return {
    type: "website",
    locale: "es_ES",
    url: site.url,
    siteName: site.name,
    title: site.tagline ? `${site.name} · ${site.tagline}` : site.name,
    ...(site.shortDescription && { description: site.shortDescription }),
  };
}
