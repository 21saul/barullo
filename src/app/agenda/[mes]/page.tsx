import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getSite } from "@/lib/site";
import { AGENDA_CABINA, AGENDA_HERO } from "@/content/heroes";
import { getEventsByMonth, getUpcomingEvents, getUpcomingMonths } from "@/lib/events";
import { filterCounts } from "@/lib/agenda";
import { isValidDate, monthFromKey, monthYear } from "@/lib/dates";
import { itemListJsonLd, breadcrumbJsonLd, JsonLd } from "@/lib/seo";
import { EventList } from "@/components/events/EventRow";
import { AgendaFilters } from "@/components/events/AgendaFilters";
import { MonthNav } from "@/components/events/MonthNav";
import { MonthRuler } from "@/components/events/MonthRuler";
import { Section } from "@/components/ui/Section";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { PageHero, HeroLink } from "@/components/ui/PageHero";
import { StillHero } from "@/components/ui/StillHero";
export const revalidate = 1800;

/**
 * Una URL por mes. Es la página que compite por "qué hacer en Vigo en
 * noviembre", "discotecas Vigo diciembre" y compañía: long-tail barato y con
 * intención de compra alta.
 */
export async function generateStaticParams() {
  const months = await getUpcomingMonths();
  return months.map((m) => ({ mes: m.key }));
}

function parseMonth(mes: string) {
  const d = monthFromKey(mes);
  return isValidDate(d) ? d : null;
}

export async function generateMetadata({
  params,
}: PageProps<"/agenda/[mes]">): Promise<Metadata> {
  const { mes } = await params;
  const date = parseMonth(mes);
  if (!date) return {};

  const label = monthYear(date);
  const Label = label.charAt(0).toUpperCase() + label.slice(1);
  const site = await getSite();

  return {
    title: `Eventos en ${Label}`,
    description: `Agenda de Barullo${site.city ? ` en ${site.city}` : ""} para ${label}: conciertos, sesiones, line-up completo, horarios y entradas.`,
    alternates: { canonical: `/agenda/${mes}` },
    openGraph: {
      title: `Eventos en ${Label} · Barullo Vigo`,
      description: site.city
        ? `Qué hacer en ${site.city} en ${label}: la agenda completa de Barullo.`
        : `La agenda completa de Barullo en ${label}.`,
      url: `/agenda/${mes}`,
    },
  };
}

export default async function MesPage({ params }: PageProps<"/agenda/[mes]">) {
  const { mes } = await params;
  const date = parseMonth(mes);
  if (!date) notFound();

  const events = await getEventsByMonth(mes);
  if (events.length === 0) notFound();
  const months = await getUpcomingMonths();
  const total = (await getUpcomingEvents()).length;
  const site = await getSite();
  const cabina = AGENDA_CABINA.ready;

  const label = monthYear(date);
  const Label = label.charAt(0).toUpperCase() + label.slice(1);

  return (
    <>
      <JsonLd data={itemListJsonLd(events, site)} />
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Inicio", href: "/" },
          { name: "Agenda", href: "/agenda" },
          { name: Label, href: `/agenda/${mes}` },
        ], site)}
      />

      <PageHero
        backdrop={cabina ? undefined : AGENDA_HERO}
        scene={cabina ? <StillHero backdrop={AGENDA_CABINA} /> : undefined}
        compact={cabina}
        alt={cabina ? AGENDA_CABINA.alt : "Los carteles de las próximas noches de Barullo pegados en una pared, bajo el neón rojo del club"}
        eyebrow={site.city ? `Agenda · ${site.city}` : "Agenda"}
        title={Label}
        titleClassName="text-[clamp(3.5rem,15vw,9.5rem)]"
        lead={
          <p>
            {events.length} {events.length === 1 ? "fecha" : "fechas"} en Barullo{site.city ? `, ${site.city}` : ""}.
          </p>
        }
      >
        <HeroLink href="#fechas" primary>
          Ver las fechas
        </HeroLink>
        <HeroLink href="/agenda">Toda la agenda</HeroLink>
      </PageHero>

      <Section className="pt-6" id="fechas">
        <Breadcrumbs
          items={[
            { label: "Inicio", href: "/" },
            { label: "Agenda", href: "/agenda" },
            { label: Label },
          ]}
        />
        <AgendaFilters
          counts={filterCounts(events)}
          months={<MonthNav months={months} total={total} current={mes} />}
        >
          {/* La regla del mes entero, encima de la lista: aquí no hay cabecera de mes. */}
          <MonthRuler month={date} events={events} className="hidden pt-4 md:flex" />
          <EventList events={events} priorityCount={3} />
        </AgendaFilters>
      </Section>
    </>
  );
}
