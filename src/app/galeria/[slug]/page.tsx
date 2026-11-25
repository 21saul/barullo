import type { Metadata } from "next";
import Link from "next/link";
import { ViewTransition } from "react";
import { notFound } from "next/navigation";
import { getGalleryAlbums } from "@/lib/events";
import { getSite } from "@/lib/site";
import { longDate, middotDateYear } from "@/lib/dates";
import { breadcrumbJsonLd, JsonLd } from "@/lib/seo";
import { Section } from "@/components/ui/Section";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { LiveMosaic } from "@/components/gallery/LiveMosaic";
import { Icon } from "@/components/ui/Icon";
import Image from "next/image";
import { medalForNight } from "@/content/medals";

export const revalidate = 3600;

export async function generateStaticParams() {
  return (await getGalleryAlbums()).map(({ event }) => ({ slug: event.slug }));
}

export async function generateMetadata({ params }: PageProps<"/galeria/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const album = (await getGalleryAlbums()).find((a) => a.event.slug === slug);
  if (!album) return {};
  return {
    title: `Fotos: ${album.event.title}`,
    description: `${album.photos.length} fotos de ${album.event.title} en Barullo, ${longDate(album.event.date)}.`,
    alternates: { canonical: `/galeria/${slug}` },
    openGraph: { images: [album.photos[0]] },
  };
}

export default async function AlbumPage({ params }: PageProps<"/galeria/[slug]">) {
  const { slug } = await params;
  const albums = await getGalleryAlbums();
  const i = albums.findIndex((a) => a.event.slug === slug);
  if (i < 0) notFound();
  const { event, photos, images } = albums[i];
  const site = await getSite();
  // La lista va de la más reciente a la más antigua: al final, la anterior
  // (o vuelta a la más reciente desde la última).
  const older = albums[i + 1];
  const next = older ?? (albums.length > 1 ? albums[0] : undefined);

  return (
    <>
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Inicio", href: "/" },
          { name: "Galería", href: "/galeria" },
          { name: event.title, href: `/galeria/${slug}` },
        ], site)}
      />
      <Section className="pt-6">
        <Breadcrumbs
          items={[
            { label: "Inicio", href: "/" },
            { label: "Galería", href: "/galeria" },
            { label: event.title },
          ]}
        />

        <header className="relative mb-8 grid gap-4 border-b border-rule pb-7">
          {/* La medalla de esta noche: la misma que en su carta del índice de la galería. */}
          <div aria-hidden="true" className="pointer-events-none absolute -top-2 right-0 size-20 sm:size-28 lg:size-36">
            <Image
              src={medalForNight(i)}
              alt=""
              fill
              sizes="9rem"
              className="object-contain drop-shadow-[0_14px_24px_rgb(0_0_0/0.55)] motion-safe:animate-[spin_60s_linear_infinite]"
            />
          </div>
          <p className="text-xs font-black uppercase tracking-[0.12em] text-acid">{longDate(event.date)}</p>
          <ViewTransition name={`night-${event.slug}`} share="morph" default="none">
            <h1 className="wide text-[clamp(3.6rem,17vw,8rem)] uppercase leading-[0.84] text-milk text-balance">
              {event.title}
            </h1>
          </ViewTransition>
          <ul className="flex flex-wrap gap-2 text-xs font-black text-milk">
            <li className="rounded-pill bg-coal px-3 py-1.5 ring-1 ring-rule">{photos.length} fotos</li>
            <li className="rounded-pill bg-coal px-3 py-1.5 ring-1 ring-rule">{event.room}</li>
            {i === 0 && <li className="rounded-pill bg-acid px-3 py-1.5 text-void">Última noche</li>}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Link
              href={`/eventos/${event.slug}`}
              className="inline-flex min-h-11 items-center gap-2 rounded-pill bg-acid px-5 text-sm font-black text-void transition-colors hover:bg-milk"
            >
              Ficha de la noche
              <Icon name="ArrowUpRight" size={16} />
            </Link>
          </div>
        </header>

        <LiveMosaic
          photos={images.map(({ src, width, height }) => ({ src, w: width, h: height }))}
          title={event.title}
          slug={event.slug}
          instagram={site.socials.instagram}
        />

        {/* La noche de al lado, con el mismo estilo de línea que el índice. */}
        {next && (
          <nav aria-label="Otra noche" className="mt-14 border-t border-rule pt-5">
            <p className="text-[11px] font-black uppercase tracking-[0.14em] text-dust">
              {older ? "Noche anterior" : "Volver a la más reciente"}
            </p>
            <Link
              href={`/galeria/${next.event.slug}`}
              className="group grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-3 py-5 sm:grid-cols-[7rem_minmax(0,1fr)_auto] sm:gap-6"
            >
              <span className="data text-xs text-dust sm:text-sm">{middotDateYear(next.event.date)}</span>
              <ViewTransition name={`night-${next.event.slug}`} share="morph" default="none">
                <span className="caps block text-[clamp(1.5rem,7.5vw,4rem)] leading-[0.95] text-milk transition-colors group-hover:text-acid">
                  {next.event.title}
                </span>
              </ViewTransition>
              <span className="flex size-9 items-center justify-center rounded-full text-milk ring-1 ring-edge ring-inset transition-[background-color,transform,color] duration-500 group-hover:rotate-45 group-hover:bg-acid group-hover:text-void sm:size-11">
                <Icon name="ArrowUpRight" size={18} />
              </span>
            </Link>
            <Link href="/galeria#albumes" className="inline-flex items-center gap-2 text-sm font-black text-ash hover:text-milk">
              <Icon name="ArrowLeft" size={14} /> Índice de noches
            </Link>
          </nav>
        )}
      </Section>
    </>
  );
}
