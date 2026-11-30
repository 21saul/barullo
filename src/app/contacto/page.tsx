import type { Metadata } from "next";
import Link from "next/link";
import type { PageContent, Site } from "@/lib/types";
import { getSite } from "@/lib/site";
import { instagramHandle } from "@/lib/social";
import { getPage, blocksOf, sectionOf } from "@/lib/pages";
import { breadcrumbJsonLd, organizationJsonLd, JsonLd } from "@/lib/seo";
import { ContactForm } from "@/components/forms/ContactForm";
import { Section } from "@/components/ui/Section";
import { PageHero, HeroLink } from "@/components/ui/PageHero";
import { CONTACTO_HERO, CONTACTO_TAQUILLA } from "@/content/heroes";
import { StillHero } from "@/components/ui/StillHero";
import { Icon, iconNameOr, type IconName } from "@/components/ui/Icon";
import { BrandIcon } from "@/components/ui/BrandIcon";
import { SelloMedalla } from "@/components/brand/SelloMedalla";

export async function generateMetadata(): Promise<Metadata> {
  const [site, page] = await Promise.all([getSite(), getPage("contacto")]);
  const og = page.seo.ogImage;
  return {
    title: page.seo.title ?? "Contacto",
    description:
      page.seo.description ??
      (site.city
        ? `Contacto de Barullo, club de música en ${site.city}: booking, propuestas de noches, prensa y dudas generales.`
        : "Contacto de Barullo, club de música: booking, propuestas de noches, prensa y dudas generales."),
    alternates: { canonical: "/contacto" },
    openGraph: {
      title: page.seo.ogTitle ?? "Contacto · Barullo Vigo",
      url: "/contacto",
      ...(page.seo.ogDescription ? { description: page.seo.ogDescription } : {}),
      ...(og ? { images: [{ url: og.src, width: og.width, height: og.height, alt: og.alt }] } : {}),
    },
  };
}

type Via = { icon: IconName; title: string; text: string; href: string; cta: string; external?: boolean };

/** A quién escribir según lo que necesites. Una vía por correo solo sale si el club tiene ese correo. */
const vias = (site: Site): Via[] => [
  ...(site.bookingEmail
    ? [
        {
          icon: "Headphones",
          title: "Booking",
          text: "Artistas y agencias. Manda enlaces a tu música, no archivos.",
          href: `mailto:${site.bookingEmail}`,
          cta: site.bookingEmail,
        } satisfies Via,
      ]
    : []),
  {
    icon: "Megaphone",
    title: "Propón una noche",
    text: "Colectivos y sellos con una fiesta que encaje en el club.",
    href: "/eventos-privados",
    cta: "Ver cómo funciona",
  },
  ...(site.email
    ? [
        {
          icon: "Mail",
          title: "General y prensa",
          text: "Dudas, acreditaciones, objetos perdidos y todo lo demás.",
          href: `mailto:${site.email}`,
          cta: site.email,
        } satisfies Via,
      ]
    : []),
];

/** Las vías de la API; una sin enlace lo toma del sitio según su `key`, y si no lo hay, no se pinta. */
function viasDe(site: Site, page: PageContent): Via[] {
  const bloques = blocksOf(page, "vias");
  if (!bloques.length) return vias(site);
  const reserva = vias(site);
  const correos: Record<string, string | null> = { booking: site.bookingEmail, general: site.email };
  return bloques.flatMap((b, i) => {
    const correo = b.key ? correos[b.key] : undefined;
    const href = b.href || (correo ? `mailto:${correo}` : "");
    if (!href) return [];
    return [
      {
        icon: iconNameOr(b.icon, (reserva[i] ?? reserva[0])?.icon ?? "Mail"),
        title: b.title ?? "",
        text: b.text ?? "",
        href,
        cta: b.href ? b.ctaLabel || b.href : (correo ?? ""),
      },
    ];
  });
}

export default async function ContactoPage() {
  const taquilla = CONTACTO_TAQUILLA.ready;
  const [site, page] = await Promise.all([getSite(), getPage("contacto")]);
  const instagram = site.socials.instagram;
  const viasPintadas = viasDe(site, page);
  // «Calle, código postal ciudad», con lo que haya.
  const direccion = [site.address.street, [site.address.postalCode, site.address.city].filter(Boolean).join(" ")]
    .filter(Boolean)
    .join(", ");
  const mensaje = sectionOf(page, "o-dejanos-un-mensaje");
  const bAsuntos = blocksOf(page, "asuntos").flatMap((b) => (b.title ? [b.title] : []));
  return (
    <>
      <JsonLd data={organizationJsonLd(site)} />
      <JsonLd
        data={breadcrumbJsonLd(
          [
            { name: "Inicio", href: "/" },
            { name: "Contacto", href: "/contacto" },
          ],
          site,
        )}
      />

      <PageHero
        backdrop={taquilla ? undefined : CONTACTO_HERO}
        scene={taquilla ? <StillHero backdrop={CONTACTO_TAQUILLA} /> : undefined}
        compact={taquilla}
        alt={
          taquilla
            ? CONTACTO_TAQUILLA.alt
            : (page.hero.alt ?? "El neón rojo de Barullo encendido sobre la pared de bloques de vidrio del club")
        }
        eyebrow={page.hero.eyebrow ?? "Booking · propuestas · prensa"}
        title={page.hero.title ?? "Contacto"}
        lead={
          <p lang={page.hero.leadLang ?? undefined}>
            {page.hero.lead ?? "Escríbenos a quien toque y te contestamos en un par de días."}
          </p>
        }
      >
        {instagram && (
          <HeroLink href={instagram} primary>
            Mensaje por Instagram
          </HeroLink>
        )}
        <HeroLink href="#formulario">Formulario</HeroLink>
      </PageHero>

      <Section className="pt-8 md:pt-12">
        <ul className="grid gap-3 md:grid-cols-3">
          {viasPintadas.map((v) => {
            const inner = (
              <>
                <span className="flex size-14 items-center justify-center rounded-full bg-slate text-acid transition-colors group-hover:bg-void">
                  <Icon name={v.icon} size={24} />
                </span>
                <span className="mt-8 block">
                  <span className="wide block text-4xl uppercase leading-none text-milk group-hover:text-void">{v.title}</span>
                  <span className="mt-2 block leading-snug text-ash group-hover:text-void/75">{v.text}</span>
                  <span className="mt-5 inline-flex items-center gap-1.5 break-all font-extrabold text-milk group-hover:text-void">
                    {v.cta}
                    <Icon name="ArrowUpRight" size={16} className="shrink-0" />
                  </span>
                </span>
              </>
            );
            const cls =
              "group flex h-full flex-col rounded-lg bg-coal p-6 ring-1 ring-rule transition-colors duration-200 hover:bg-acid hover:ring-acid";
            return (
              <li key={v.title}>
                {v.href.startsWith("/") ? (
                  <Link href={v.href} className={cls}>{inner}</Link>
                ) : (
                  <a href={v.href} className={cls}>{inner}</a>
                )}
              </li>
            );
          })}
        </ul>

        {instagram && (
          <a
            href={instagram}
            target="_blank"
            rel="noopener noreferrer"
            className="group mt-3 flex items-center gap-4 rounded-lg bg-milk p-5 text-void transition-colors hover:bg-acid sm:p-6"
          >
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-void text-milk">
              <BrandIcon name="Instagram" size={22} />
            </span>
            <span className="flex-1">
              <span className="block font-black">Lo más rápido: un mensaje directo</span>
              <span className="block text-sm font-semibold text-void/70">{instagramHandle(instagram) ?? "@barulloclub"} en Instagram</span>
            </span>
            <Icon name="ArrowUpRight" size={22} />
          </a>
        )}
      </Section>

      <Section id="formulario">
        <div className="grid gap-10 rounded-lg bg-coal p-6 ring-1 ring-rule sm:p-10 lg:grid-cols-[1fr_1.3fr] lg:gap-16">
          <div>
            <h2 className="wide text-[clamp(2.5rem,9vw,4rem)] uppercase leading-none text-milk">
              {mensaje.title ?? "O déjanos un mensaje"}
            </h2>
            <p className="mt-4 leading-relaxed text-ash">
              {mensaje.text ??
                "Elige el asunto y llegará a la persona que lo lleva. Respondemos en 24 a 48 horas laborables."}
            </p>
            <SelloMedalla id="contacto" className="mt-8 size-32 -rotate-6 sm:size-40" />
            {/* NAP: debe coincidir con la ficha de Google Business. Cada dato sale solo si el club lo tiene. */}
            {(site.openingHoursText || direccion || site.phone) && (
              <address className="mt-8 space-y-3 text-sm font-semibold not-italic text-ash">
                {site.openingHoursText && (
                  <p className="flex items-start gap-3">
                    <Icon name="Clock3" size={17} className="mt-0.5 shrink-0 text-acid" />
                    {site.openingHoursText}
                  </p>
                )}
                {direccion && (
                  <p className="flex items-start gap-3">
                    <Icon name="MapPin" size={17} className="mt-0.5 shrink-0 text-acid" />
                    {direccion}
                  </p>
                )}
                {site.phone && (
                  <p className="flex items-start gap-3">
                    <Icon name="Phone" size={17} className="mt-0.5 shrink-0 text-acid" />
                    <a href={`tel:${site.phone.replace(/\s/g, "")}`} className="hover:text-milk">
                      {site.phone}
                    </a>
                  </p>
                )}
              </address>
            )}
          </div>
          <ContactForm asuntos={bAsuntos.length ? bAsuntos : undefined} />
        </div>
      </Section>
    </>
  );
}
