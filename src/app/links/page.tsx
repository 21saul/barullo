import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { getNextEvent } from "@/lib/events";
import { getSite } from "@/lib/site";
import { siteOpenGraph } from "@/lib/metadata";
import { getPage } from "@/lib/pages";
import { relativeLabel, time } from "@/lib/dates";
import { BrandHero } from "@/components/home/BrandHero";
import { WORDMARK_LOOP } from "@/content/brand";
/**
 * Sustituto propio de Linktree: la página a la que apunta la bio de Instagram.
 * Vive en nuestro dominio, así que el tráfico y los datos son nuestros.
 * No se indexa (ver robots.ts): duplicaría contenido de la home.
 */
export async function generateMetadata(): Promise<Metadata> {
  const [site, page] = await Promise.all([getSite(), getPage("links")]);
  return {
    title: page.seo.title ?? "Enlaces",
    description: page.seo.description ?? `Todos los enlaces de ${site.name}: entradas, agenda, galería y redes.`,
    robots: { index: false, follow: true },
    alternates: { canonical: "/links" },
    ...(page.seo.ogTitle || page.seo.ogDescription || page.seo.ogImage
      ? {
          openGraph: {
            ...siteOpenGraph(site),
            ...(page.seo.ogTitle ? { title: page.seo.ogTitle } : {}),
            ...(page.seo.ogDescription ? { description: page.seo.ogDescription } : {}),
            ...(page.seo.ogImage
              ? {
                  images: [
                    {
                      url: page.seo.ogImage.src,
                      width: page.seo.ogImage.width,
                      height: page.seo.ogImage.height,
                      alt: page.seo.ogImage.alt,
                    },
                  ],
                }
              : {}),
          },
        }
      : {}),
  };
}

export const revalidate = 900;

/** Las redes de esta página, en este orden; la que no esté activa en el sitio no sale. */
const REDES = [
  { network: "instagram", label: "Instagram" },
  { network: "tiktok", label: "TikTok" },
  { network: "soundcloud", label: "SoundCloud" },
  { network: "spotify", label: "Spotify" },
  { network: "ra", label: "Resident Advisor" },
] as const;

export default async function LinksPage() {
  const [next, site] = await Promise.all([getNextEvent(), getSite()]);
  const redes = REDES.flatMap(({ network, label }) => {
    const href = site.socials[network];
    return href ? [{ href, label }] : [];
  });
  // La línea del final, con lo que el club tenga: calle, ciudad y edad mínima.
  const pie = [site.address.street, site.address.city, site.minAge === null ? null : `+${site.minAge}`]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="relative min-h-screen-safe overflow-hidden px-5 pb-16 pt-8">
      <div className="relative mx-auto w-full max-w-md">
        {/* El wordmark es la portada; el h1 va para lectores y buscadores. */}
        <h1 className="sr-only">{`${site.name} · Enlaces`}</h1>
        <div>
          {/* El wordmark animado vive aquí: es la portada de quien llega
              desde la bio de Instagram. Entra diferido, como en la home. */}
          <BrandHero loop={WORDMARK_LOOP} alt={site.tagline ? `${site.name} · ${site.tagline}` : site.name} sizes="(max-width: 640px) 100vw, 28rem" />
          {site.tagline && <p className="mt-4 text-center text-sm text-ash">{site.tagline}</p>}
        </div>

        {/* El próximo evento primero: es a lo que viene el 90% del tráfico. */}
        {next && (
          <Link
            href={`/eventos/${next.slug}`}
            className="panel group mt-9 flex items-center gap-4 overflow-hidden p-3"
          >
            <div className="relative size-20 shrink-0 overflow-hidden ">
              <Image
                src={next.flyer.src}
                alt={next.flyer.alt}
                fill
                priority
                sizes="80px"
                className="object-cover"
              />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-extrabold text-acid">
                {relativeLabel(next.date)} · {time(next.date)}
              </p>
              <p className="mt-1 line-clamp-2 wide uppercase text-lg font-bold leading-tight text-milk">
                {next.title}
              </p>
            </div>
            <span className="shrink-0 pr-2 text-acid" aria-hidden="true">
              →
            </span>
          </Link>
        )}

        {next?.ticketUrl && next.status !== "agotado" && (
          <a
            href={next.ticketUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 flex min-h-14 w-full items-center justify-center bg-acid text-lg font-semibold text-void transition-colors hover:bg-milk"
          >
            Entradas
            {next.priceFrom ? ` desde ${next.priceFrom} €` : ""}
          </a>
        )}

        <ul className="mt-3 space-y-3">
          {site.nav.links.map((e) => (
            <li key={e.href}>
              <Link
                href={e.href}
                className="panel flex min-h-14 items-center justify-between gap-4 px-5 py-3 transition-colors hover:border-acid/50"
              >
                <span>
                  <span className="block font-semibold text-milk">{e.label}</span>
                  <span className="block text-xs text-ash">{e.description}</span>
                </span>
                <span className="text-acid" aria-hidden="true">
                  →
                </span>
              </Link>
            </li>
          ))}
        </ul>

        <ul className="mt-8 flex flex-wrap justify-center gap-x-5 gap-y-2">
          {redes.map((r) => (
            <li key={r.label}>
              <a
                href={r.href}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm text-ash transition-colors hover:text-acid"
              >
                {r.label}
              </a>
            </li>
          ))}
        </ul>

        {pie && <p className="mt-10 text-center text-xs text-dust">{pie}</p>}
      </div>
    </div>
  );
}
