import type { Metadata } from "next";
import Link from "next/link";
import { getUpcomingEvents } from "@/lib/events";
import { getSite } from "@/lib/site";
import { getPage, blocksOf, sectionOf } from "@/lib/pages";
import { getFaq } from "@/lib/faq";
import { faqJsonLd, breadcrumbJsonLd, JsonLd } from "@/lib/seo";
import { EventTicket } from "@/components/events/EventTicket";
import { Carousel } from "@/components/ui/Carousel";
import { Section, SectionHeading } from "@/components/ui/Section";
import { PageHero, HeroLink } from "@/components/ui/PageHero";
import { ENTRADAS_HERO } from "@/content/heroes";
import { Faq } from "@/components/ui/Faq";
import { Icon, iconNameOr } from "@/components/ui/Icon";
export async function generateMetadata(): Promise<Metadata> {
  const page = await getPage("entradas");
  const og = page.seo.ogImage;
  return {
    title: page.seo.title ?? "Entradas",
    description:
      page.seo.description ??
      "Cómo comprar entradas para Barullo en Vigo: preventa online, listas de invitados, precios, edad mínima y condiciones de acceso.",
    alternates: { canonical: "/entradas" },
    openGraph: {
      title: page.seo.ogTitle ?? "Entradas y listas · Barullo Vigo",
      url: "/entradas",
      ...(page.seo.ogDescription ? { description: page.seo.ogDescription } : {}),
      ...(og ? { images: [{ url: og.src, width: og.width, height: og.height, alt: og.alt }] } : {}),
    },
  };
}

export const revalidate = 3600;

const PASOS = [
  {
    icon: "Ticket",
    title: "Compra online",
    text: "Elige la noche en la agenda y pulsa en el botón de entradas. La venta la gestionan Fourvenues o DICE según el evento; el precio de preventa sube conforme se agotan tramos.",
  },
  {
    icon: "ListChecks",
    title: "O apúntate en lista",
    text: "Los jueves y en algunas sesiones hay lista con entrada libre o reducida antes de una hora concreta. El enlace de lista aparece en la ficha del evento.",
  },
  {
    icon: "IdCard",
    title: "Trae tu documento",
    text: "En puerta hace falta DNI, NIE o pasaporte en vigor. Sin documento no se entra, aunque tengas la entrada comprada.",
  },
  {
    icon: "CreditCard",
    title: "Enseña el QR",
    text: "Basta con el QR en el móvil, no hace falta imprimir nada. Si compraste varias, cada persona entra con el suyo.",
  },
] as const;

export default async function EntradasPage() {
  const [upcoming, site, page, faq] = await Promise.all([
    getUpcomingEvents(8),
    getSite(),
    getPage("entradas"),
    getFaq("entradas"),
  ]);
  const bloques = blocksOf(page, "pasos");
  const pasos = bloques.length
    ? bloques.map((b, i) => ({
        icon: iconNameOr(b.icon, (PASOS[i] ?? PASOS[0]).icon),
        title: b.title ?? "",
        text: b.text ?? "",
      }))
    : PASOS;
  const aLaVenta = sectionOf(page, "a-la-venta");
  const dudas = sectionOf(page, "dudas");

  return (
    <>
      {faq.length > 0 && <JsonLd data={faqJsonLd(faq)} />}
      <JsonLd
        data={breadcrumbJsonLd(
          [
            { name: "Inicio", href: "/" },
            { name: "Entradas", href: "/entradas" },
          ],
          site,
        )}
      />

      <PageHero
        backdrop={ENTRADAS_HERO}
        alt={page.hero.alt ?? "Tres pulseras de tela tejidas con el logo de Barullo flotando entre brasas"}
        eyebrow={page.hero.eyebrow ?? "Preventa · listas · puerta"}
        title={page.hero.title ?? "Entradas"}
        lead={
          page.hero.lead ? (
            <p lang={page.hero.leadLang ?? undefined}>{page.hero.lead}</p>
          ) : site.city ? (
            <p>
              Dónde se compran, cómo funcionan las listas y qué te van a pedir en la puerta de la sala en{" "}
              {site.city}.
            </p>
          ) : (
            <p>Dónde se compran, cómo funcionan las listas y qué te van a pedir en la puerta de la sala.</p>
          )
        }
      >
        {upcoming.length > 0 && (
          <HeroLink href="#a-la-venta" primary>
            Noches a la venta
          </HeroLink>
        )}
        <HeroLink href="#como-entrar">Cómo entrar</HeroLink>
      </PageHero>

      <div className="relative overflow-hidden">
        <Section className="pt-8 md:pt-12" id="como-entrar">
          <ol className="grid gap-3 sm:grid-cols-2">
            {pasos.map((p, i) => (
              <li key={p.title} className="rounded-lg bg-coal p-6 ring-1 ring-rule">
                <div className="flex items-center justify-between">
                  <span className="flex size-12 items-center justify-center rounded-full bg-slate text-acid">
                    <Icon name={p.icon} size={22} aria-hidden="true" />
                  </span>
                  <span className="wide text-5xl leading-none text-edge">{i + 1}</span>
                </div>
                <h2 className="wide mt-6 text-3xl uppercase leading-none text-milk">{p.title}</h2>
                <p className="mt-2 leading-relaxed text-ash">{p.text}</p>
              </li>
            ))}
          </ol>
        </Section>
      </div>

      {upcoming.length > 0 && (
        <Section id="a-la-venta">
          <SectionHeading title={aLaVenta.title ?? "A la venta"} action={{ href: "/agenda", label: "Agenda" }} />
          <Carousel label="Noches a la venta" slideClassName="basis-[82%] sm:basis-[46%] lg:basis-[31%]">
            {upcoming.map((e, i) => (
              <EventTicket key={e.slug} event={e} priority={i === 0} />
            ))}
          </Carousel>
        </Section>
      )}

      {faq.length > 0 && (
        <Section>
          <SectionHeading title={dudas.title ?? "Dudas"} />
          <Faq items={faq} />
          <p className="mt-8 text-sm text-ash">
            ¿No está tu duda?{" "}
            <Link href="/contacto" className="font-semibold text-acid hover:text-milk">
              Escríbenos
            </Link>{" "}
            y te respondemos en 24-48 h.
          </p>
        </Section>
      )}
    </>
  );
}
