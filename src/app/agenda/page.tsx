import type { Metadata } from "next";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { SITE } from "@/content/site";
import { AGENDA_CABINA, AGENDA_HERO } from "@/content/heroes";
import { getUpcomingEvents, getUpcomingMonths, getGalleryAlbums } from "@/lib/events";
import { filterCounts } from "@/lib/agenda";
import { shortDate, isToday } from "@/lib/dates";
import { itemListJsonLd, breadcrumbJsonLd, JsonLd } from "@/lib/seo";
import { EventList } from "@/components/events/EventRow";
import { NextNightCard } from "@/components/events/NextNightCard";
import { AgendaFilters } from "@/components/events/AgendaFilters";
import { MonthNav } from "@/components/events/MonthNav";
import { PastNights } from "@/components/events/PastNights";
import { Section } from "@/components/ui/Section";
import { PageHero, HeroLink } from "@/components/ui/PageHero";
import { StillHero } from "@/components/ui/StillHero";

export const metadata: Metadata = {
  title: "Agenda de eventos",
  description:
    "Todos los conciertos y sesiones de Barullo en Vigo: fechas, line-up, horarios, precios y entradas. Agenda actualizada cada semana.",
  alternates: { canonical: "/agenda" },
  openGraph: {
    title: "Agenda de eventos · Barullo Vigo",
    description: "Todos los conciertos y sesiones de Barullo en Vigo.",
    url: "/agenda",
  },
};

export const revalidate = 1800;

/**
 * La agenda, pensada para abrirse desde el enlace de Instagram y para una
 * cosa: ver cuándo hay noche, quién pincha y comprar.
 *   héroe («La cabina», el plano al que llega la cámara desde la home) → la
 *   próxima noche en grande → filtros → la lista por meses, con la regla de
 *   cada mes y el botón de entradas en cada fila → las últimas noches en fotos.
 * La lista entera viaja en el HTML; los filtros sólo esconden.
 */
export default async function AgendaPage() {
  const upcoming = await getUpcomingEvents();
  const months = await getUpcomingMonths();
  const albums = (await getGalleryAlbums()).slice(0, 6);
  const next = upcoming[0];
  const cabina = AGENDA_CABINA.ready;

  return (
    <>
      <JsonLd data={itemListJsonLd(upcoming)} />
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Inicio", href: "/" },
          { name: "Agenda", href: "/agenda" },
        ])}
      />

      <PageHero
        backdrop={cabina ? undefined : AGENDA_HERO}
        scene={cabina ? <StillHero backdrop={AGENDA_CABINA} /> : undefined}
        compact={cabina}
        alt={cabina ? AGENDA_CABINA.alt : "Los carteles de las próximas noches de Barullo pegados en una pared, bajo el neón rojo del club"}
        eyebrow={`${SITE.city} · jueves a sábado`}
        title="Agenda"
        lead={
          <p>
            {upcoming.length} noches por delante en Barullo.
            {next && (
              <>
                {" "}
                La próxima, {isToday(next.date) ? "hoy" : `el ${format(next.date, "EEEE d", { locale: es })}`}: {next.title}.
              </>
            )}
          </p>
        }
      >
        <HeroLink href="#noches" primary>
          Ver las noches
        </HeroLink>
        <HeroLink href="/entradas">Cómo funcionan las entradas</HeroLink>
      </PageHero>

      {next && (
        <Section className="pb-0 pt-8 md:pt-12">
          <p className="mb-3 flex items-center gap-2 text-xs font-black uppercase tracking-wider text-acid">
            <span aria-hidden="true" className="size-2 rounded-full bg-acid animate-pulse-dot" />
            Próxima noche
            <span className="font-extrabold normal-case tracking-normal text-dust">
              · {isToday(next.date) ? "hoy" : shortDate(next.date)}
            </span>
          </p>
          <NextNightCard event={next} />
        </Section>
      )}

      <Section className="pt-8 md:pt-12" id="noches">
        {upcoming.length === 0 ? (
          <p className="text-ash">
            No hay fechas publicadas ahora mismo. Síguenos en{" "}
            <a href={SITE.socials.instagram} className="text-acid underline">
              Instagram
            </a>{" "}
            para enterarte de los próximos anuncios.
          </p>
        ) : (
          <AgendaFilters
            counts={filterCounts(upcoming)}
            months={<MonthNav months={months} total={upcoming.length} />}
          >
            <EventList events={upcoming} byMonth priorityCount={3} />
          </AgendaFilters>
        )}
      </Section>

      <PastNights albums={albums} />
    </>
  );
}
