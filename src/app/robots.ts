import type { MetadataRoute } from "next";
import { getSite } from "@/lib/site";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const site = await getSite();
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        // /links es el sustituto del Linktree: duplica contenido de la home y
        // no aporta nada al índice.
        disallow: ["/links", "/api/"],
      },
    ],
    sitemap: new URL("/sitemap.xml", site.url).toString(),
    host: site.url,
  };
}
