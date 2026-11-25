import Image from "next/image";
import Link from "next/link";
import { middotDate } from "@/lib/dates";
import type { Album } from "@/lib/types";
import { Icon } from "@/components/ui/Icon";
import { Section, SectionHeading, SectionAction } from "@/components/ui/Section";

/**
 * «Ya sonó»: las últimas noches como azulejos de foto que llevan a su álbum.
 * En móvil es una tira que se desplaza con el dedo; en escritorio, una
 * rejilla. Cada azulejo lleva la fecha en Anton y cuántas fotos hay.
 */
export function PastNights({
  albums,
  title = "Ya sonó",
  description = "Las últimas noches del club. Las fotos de cada una están en la galería.",
}: {
  albums: Album[];
  title?: string;
  description?: string;
}) {
  if (!albums.length) return null;
  return (
    <Section>
      <SectionHeading
        title={title}
        description={description}
        action={{ href: "/galeria", label: "Galería" }}
      />
      <ul className="no-scrollbar -mx-4 flex gap-2.5 overflow-x-auto px-4 sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-3.5 sm:overflow-visible sm:px-0 lg:grid-cols-6">
        {albums.map(({ event, photos }) => (
          <li key={event.slug} className="w-[8.25rem] shrink-0 sm:w-auto">
            <Link
              href={`/galeria/${event.slug}`}
              className="group relative block aspect-square overflow-hidden rounded-md bg-slate ring-1 ring-rule"
            >
              <Image
                src={photos[0]}
                alt={event.flyer.alt}
                fill
                sizes="(min-width: 1024px) 16vw, (min-width: 640px) 30vw, 132px"
                className="object-cover transition-transform duration-500 ease-[var(--ease-soft)] group-hover:scale-[1.04]"
              />
              <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-void/90 via-void/20 to-transparent" />
              <span className="absolute bottom-2.5 left-3 flex flex-col gap-1">
                <span className="wide text-lg leading-none text-milk sm:text-2xl">{middotDate(event.date)}</span>
                <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-ash">
                  <Icon name="Camera" size={11} weight={2.5} />
                  {photos.length} fotos
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="sm:hidden">
        <SectionAction href="/galeria#fotos" label="Todas las fotos" />
      </div>
    </Section>
  );
}
