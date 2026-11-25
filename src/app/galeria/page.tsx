import type { Metadata } from "next";
import { ViewTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { getGalleryAlbums } from "@/lib/events";
import { longDate, middotDate } from "@/lib/dates";
import { getPage, sectionOf } from "@/lib/pages";
import { objectPosition } from "@/lib/photo";
import { getSite } from "@/lib/site";
import { breadcrumbJsonLd, JsonLd } from "@/lib/seo";
import { instagramHandle } from "@/lib/social";
import { GALERIA_CUADROS } from "@/content/heroes";
import { medalForNight, medalSrc } from "@/content/medals";
import { Section, SectionHeading } from "@/components/ui/Section";
import { PageHero, HeroLink } from "@/components/ui/PageHero";
import { StillHero } from "@/components/ui/StillHero";
import { Icon } from "@/components/ui/Icon";
import { GalleryScene } from "@/components/gallery/GalleryScene";
import { PhotoWall, type WallPhoto } from "@/components/gallery/PhotoWall";
import { StackDeck } from "@/components/fx/StackDeck";
import { SpinOnScroll } from "@/components/fx/SpinOnScroll";

export async function generateMetadata(): Promise<Metadata> {
  const { seo } = await getPage("galeria");
  return {
    title: seo.title ?? "Galería",
    description:
      seo.description ?? "Fotos de las noches en Barullo, Vigo: sesiones, conciertos y aniversarios. Un álbum por noche.",
    alternates: { canonical: "/galeria" },
    openGraph: {
      title: seo.ogTitle ?? "Galería · Barullo Vigo",
      url: "/galeria",
      ...(seo.ogDescription && { description: seo.ogDescription }),
      ...(seo.ogImage && {
        images: [{ url: seo.ogImage.src, width: seo.ogImage.width, height: seo.ogImage.height, alt: seo.ogImage.alt }],
      }),
    },
  };
}

export const revalidate = 3600;

const photosLabel = (n: number) => `${n} ${n === 1 ? "foto" : "fotos"}`;

export default async function GaleriaPage() {
  // «Los cuadros» (render del riad) sustituye al muro de fotos cuando to_web.py deja sus ficheros (GALERIA_CUADROS.ready).
  const cuadros = GALERIA_CUADROS.ready;
  const albums = await getGalleryAlbums();
  const [site, page] = await Promise.all([getSite(), getPage("galeria")]);
  const indice = sectionOf(page, "indice-de-noches");
  const todas = sectionOf(page, "todas-las-fotos");
  const sales = sectionOf(page, "sales-en-alguna");
  const instagram = site.socials.instagram;
  const latest = albums[0];
  const total = albums.reduce((n, a) => n + a.photos.length, 0);
  // Para el muro del héroe: las fotos de todas las noches, intercaladas para
  // que las columnas no salgan agrupadas por fiesta.
  const longest = Math.max(0, ...albums.map((a) => a.photos.length));
  const wallPhotos = Array.from({ length: longest }, (_, i) =>
    albums.map((a) => a.photos[i]).filter((p): p is string => Boolean(p)),
  ).flat();
  // Todas las fotos, de la noche más reciente a la más antigua.
  const wall: WallPhoto[] = albums.flatMap(({ event, images }) =>
    images.map(({ src, width, height }, i) => {
      return {
        src,
        w: width,
        h: height,
        alt: `Foto ${i + 1} de ${event.title} en Barullo`,
        zoom: `Ampliar foto ${i + 1} de ${event.title}`,
        night: event.slug,
        tag: middotDate(event.date),
      };
    }),
  );
  const igHandle = instagramHandle(instagram) ?? "@barulloclub";

  return (
    <>
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Inicio", href: "/" },
          { name: "Galería", href: "/galeria" },
        ], site)}
      />

      <PageHero
        scene={cuadros ? <StillHero backdrop={GALERIA_CUADROS} /> : wallPhotos.length > 0 && <GalleryScene photos={wallPhotos} />}
        compact={cuadros}
        alt={cuadros ? GALERIA_CUADROS.alt : undefined}
        eyebrow={`${total} fotos · ${albums.length} noches`}
        title={page.hero.title ?? "Galería"}
        lead={<p>{page.hero.lead ?? "Busca tu noche y encuéntrate. Las fotos salen el lunes después de cada fiesta."}</p>}
      >
        {latest && (
          <HeroLink href={`/galeria/${latest.event.slug}`} primary>
            Última noche
          </HeroLink>
        )}
        <HeroLink href="#albumes">Todas las noches</HeroLink>
      </PageHero>

      {albums.length === 0 ? (
        <Section>
          <p className="rounded-md bg-coal p-6 text-ash">Todavía no hay fotos publicadas. Las subimos el lunes después de cada noche.</p>
        </Section>
      ) : (
        <>
          {/* Índice: una carta por noche, que se apilan al bajar. */}
          <Section id="albumes" className="scroll-mt-20 pt-10 md:pt-16">
            <SectionHeading
              eyebrow={indice.eyebrow ?? undefined}
              title={indice.title ?? "Índice de noches"}
              description={indice.text ?? "Cada noche tiene su álbum. Baja y elige la tuya."}
            />
            <StackDeck className="space-y-5">
              {albums.map(({ event, photos, cover }, i) => {
                return (
                  <article key={event.slug} data-card="" className="sticky" style={{ top: `calc(5.25rem + ${i * 0.75}rem)` }}>
                    {/* Móvil: la portada vertical llena la carta y el texto va encima. Escritorio: portada a la
                        izquierda y, a la derecha, fecha, título, sala y una tira con más fotos de la noche.
                        Bajo `lg` la portada se amplía un 20 % desde arriba para que la marca de agua (abajo,
                        centrada) quede fuera y no se lea «barullo» dos veces. */}
                    <Link
                      href={`/galeria/${event.slug}`}
                      className="group relative block overflow-hidden rounded-lg bg-coal ring-1 ring-rule lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"
                    >
                      <div className="relative aspect-[4/5] sm:aspect-[16/11] lg:aspect-[4/5]">
                        <Image
                          src={cover.src}
                          alt=""
                          fill
                          sizes="(min-width: 1024px) 34vw, (min-width: 640px) 92vw, 100vw"
                          className="origin-top object-cover transition-transform duration-700 ease-[cubic-bezier(.22,1,.36,1)] max-lg:scale-[1.2] group-hover:scale-[1.03] max-lg:group-hover:scale-[1.23]"
                          style={{ objectPosition: objectPosition(cover) }}
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-void/90 via-void/15 to-transparent lg:hidden" />
                        <span className="data absolute left-4 top-4 rounded-pill bg-void/75 px-3 py-1.5 text-xs text-milk backdrop-blur sm:left-6 sm:top-6">
                          {photosLabel(photos.length)}
                        </span>
                      </div>
                      <div className="absolute right-4 top-4 z-10 size-16 sm:right-6 sm:top-6 sm:size-24 lg:right-10 lg:top-10 lg:size-32">
                        <Image
                          src={medalForNight(i)}
                          alt=""
                          fill
                          sizes="8rem"
                          className="object-contain drop-shadow-[0_10px_20px_rgb(0_0_0/0.6)] motion-safe:animate-[spin_50s_linear_infinite]"
                        />
                      </div>
                      <div className="absolute inset-x-0 bottom-0 z-10 p-5 sm:p-8 lg:static lg:flex lg:flex-col lg:justify-end lg:p-12">
                        <p className="data text-xs text-milk/80 sm:text-sm">{longDate(event.date)}</p>
                        <div className="mt-1 flex items-end justify-between gap-4">
                          <ViewTransition name={`night-${event.slug}`} share="morph" default="none">
                            <h3 className="wide text-[clamp(3rem,14vw,7.5rem)] uppercase leading-[0.86] text-milk transition-colors duration-300 group-hover:text-acid">
                              {event.title}
                            </h3>
                          </ViewTransition>
                          <span className="mb-1 flex size-12 shrink-0 items-center justify-center rounded-full bg-milk text-void transition-[background-color,transform] duration-300 group-hover:rotate-45 group-hover:bg-acid sm:size-14">
                            <Icon name="ArrowUpRight" size={22} />
                          </span>
                        </div>
                        <p className="mt-2 text-sm font-bold text-milk/75">{event.room}</p>
                        <ul className="mt-8 hidden grid-cols-4 gap-2 lg:grid" aria-hidden="true">
                          {photos
                            .filter((src) => src !== cover.src)
                            .slice(0, 4)
                            .map((src) => (
                              <li key={src} className="relative aspect-square overflow-hidden rounded-sm bg-slate">
                                <Image src={src} alt="" fill sizes="8rem" className="object-cover" />
                              </li>
                            ))}
                        </ul>
                      </div>
                      <div data-card-veil="" className="pointer-events-none absolute inset-0 z-20 bg-void opacity-0" />
                    </Link>
                  </article>
                );
              })}
            </StackDeck>
          </Section>

          {/* Todas las fotos: muro con filtro por noche y visor a pantalla completa. */}
          <Section id="fotos" className="scroll-mt-20">
            <SectionHeading
              eyebrow={todas.eyebrow ?? "Encuéntrate"}
              title={todas.title ?? "Todas las fotos"}
              description={todas.text ?? "Toca una foto para verla en grande, pasar con el dedo y guardarla."}
            />
            <PhotoWall
              photos={wall}
              nights={albums.map(({ event, photos }) => ({ slug: event.slug, label: `${middotDate(event.date)} · ${photos.length}` }))}
              allLabel={`Todas · ${total}`}
              moreLabel="Ver más"
              filterLabel="Filtrar por noche"
            />
          </Section>

          {/* ¿Sales en alguna? */}
          <Section className="pt-0">
            <div className="grid items-center gap-6 overflow-hidden rounded-lg bg-coal p-6 ring-1 ring-rule sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-8 sm:p-10">
              <SpinOnScroll className="w-24 sm:w-32" turn={160}>
                <Image src={medalSrc("negro-rubi-plata")} alt="" width={768} height={768} sizes="8rem" className="drop-shadow-[0_14px_24px_rgb(0_0_0/0.55)]" />
              </SpinOnScroll>
              <div>
                <h2 className="wide text-[clamp(2.4rem,10vw,4rem)] uppercase leading-none text-milk">{sales.title ?? "¿Sales en alguna?"}</h2>
                <p className="mt-2 text-lg font-semibold text-ash">
                  {sales.text ?? "Guárdala y etiquétanos en Instagram. Las fotos de cada noche salen el lunes siguiente."}
                </p>
              </div>
              {instagram && (
                <a
                  href={instagram}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-pill border border-edge px-6 text-base font-black text-milk transition-colors duration-150 hover:border-acid hover:text-acid"
                >
                  {igHandle}
                  <Icon name="ArrowUpRight" size={18} />
                </a>
              )}
            </div>
          </Section>
        </>
      )}
    </>
  );
}
