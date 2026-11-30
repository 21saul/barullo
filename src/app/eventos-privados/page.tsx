import type { Metadata } from "next";
import { getSite } from "@/lib/site";
import { getPage, blocksOf, sectionOf } from "@/lib/pages";
import { getFaq } from "@/lib/faq";
import { faqJsonLd, breadcrumbJsonLd, JsonLd } from "@/lib/seo";
import { SelloMedalla } from "@/components/brand/SelloMedalla";
import { BookingForm } from "@/components/forms/BookingForm";
import { Section, SectionHeading } from "@/components/ui/Section";
import { PageHero, HeroLink } from "@/components/ui/PageHero";
import { PROPON_HERO, PROPON_ARCO } from "@/content/heroes";
import { StillHero } from "@/components/ui/StillHero";
import { Faq } from "@/components/ui/Faq";
import { Icon, iconNameOr, type IconName } from "@/components/ui/Icon";
export async function generateMetadata(): Promise<Metadata> {
  const page = await getPage("propon");
  const og = page.seo.ogImage;
  return {
    title: page.seo.title ?? "Propón una noche",
    description:
      page.seo.description ??
      "Colectivos, sellos y artistas: propón tu noche en Barullo, Vigo. También cedemos el club para presentaciones, rodajes y celebraciones fuera del horario de apertura.",
    alternates: { canonical: "/eventos-privados" },
    openGraph: {
      title: page.seo.ogTitle ?? "Propón una noche · Barullo Vigo",
      url: "/eventos-privados",
      ...(page.seo.ogDescription ? { description: page.seo.ogDescription } : {}),
      ...(og ? { images: [{ url: og.src, width: og.width, height: og.height, alt: og.alt }] } : {}),
    },
  };
}

const TIPOS = ["Noche de colectivo", "Showcase de sello", "Directo o sesión", "Presentación o rodaje", "Otro"];

/** Cómo se programa una noche de fuera, paso a paso. Es una secuencia real. */
const PASOS = [
  { t: "Nos escribes", d: "Quién sois, qué música, qué fecha os iría bien y enlaces a lo que hacéis." },
  { t: "Lo escuchamos", d: "Lo revisa el equipo de programación y te contestamos en una semana." },
  { t: "Cerramos fecha", d: "Acordamos sala, horario, puerta y reparto. Sin letra pequeña." },
  { t: "Lo anunciamos juntos", d: "Cartel, redes y venta de entradas desde la web del club." },
];

const FORMATOS: { icon: IconName; nombre: string; texto: string }[] = [
  { icon: "Users", nombre: "Colectivos", texto: "Vuestra fiesta, con vuestra gente, en el Sótano o en la Sala Principal." },
  { icon: "Disc", nombre: "Sellos", texto: "Showcases, presentaciones de disco y aniversarios de catálogo." },
  { icon: "Headphones", nombre: "Artistas", texto: "Directos y sesiones de formato largo con equipo técnico de la casa." },
  { icon: "Camera", nombre: "Fuera de horario", texto: "Presentaciones, rodajes y celebraciones de lunes a jueves." },
];

export default async function EventosPrivadosPage() {
  // «El arco» (render del riad) sustituye al corredor que se desenrolla cuando to_web.py deja sus ficheros (PROPON_ARCO.ready).
  const arco = PROPON_ARCO.ready;
  const [site, page, faq] = await Promise.all([getSite(), getPage("propon"), getFaq("propon")]);
  const bFormatos = blocksOf(page, "formatos");
  const formatos = bFormatos.length
    ? bFormatos.map((b, i) => ({
        icon: iconNameOr(b.icon, (FORMATOS[i] ?? FORMATOS[0]).icon),
        nombre: b.title ?? "",
        texto: b.text ?? "",
      }))
    : FORMATOS;
  const bPasos = blocksOf(page, "pasos");
  const pasos = bPasos.length ? bPasos.map((b) => ({ t: b.title ?? "", d: b.text ?? "" })) : PASOS;
  const bTipos = blocksOf(page, "tipos").flatMap((b) => (b.title ? [b.title] : []));
  const tipos = bTipos.length ? bTipos : TIPOS;
  const comoFunciona = sectionOf(page, "como-funciona");
  const idea = sectionOf(page, "cuentanos-tu-idea");
  const dudas = sectionOf(page, "dudas");
  return (
    <>
      {faq.length > 0 && <JsonLd data={faqJsonLd(faq)} />}
      <JsonLd
        data={breadcrumbJsonLd(
          [
            { name: "Inicio", href: "/" },
            { name: "Propón una noche", href: "/eventos-privados" },
          ],
          site,
        )}
      />

      <PageHero
        backdrop={arco ? undefined : PROPON_HERO}
        scene={arco ? <StillHero backdrop={PROPON_ARCO} /> : undefined}
        compact={arco}
        alt={
          arco
            ? PROPON_ARCO.alt
            : (page.hero.alt ?? "Una alfombra persa larga desenrollándose sin fin por el suelo del club")
        }
        eyebrow={page.hero.eyebrow ?? "Colectivos · sellos · artistas"}
        title={page.hero.title ?? "Propón una noche"}
        titleClassName="text-[clamp(3.5rem,15vw,9.5rem)]"
        lead={
          <p lang={page.hero.leadLang ?? undefined}>
            {page.hero.lead ??
              "Si tienes una fiesta, un sello o un proyecto con algo que contar, te extendemos la alfombra."}
          </p>
        }
      >
        <HeroLink href="#propuesta" primary>
          Contar mi idea
        </HeroLink>
        <HeroLink href="#como-funciona">Cómo funciona</HeroLink>
      </PageHero>

      <Section className="pt-8 md:pt-12">
        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {formatos.map((f) => (
            <li key={f.nombre} className="rounded-lg bg-coal p-5 ring-1 ring-rule">
              <span className="flex size-12 items-center justify-center rounded-full bg-slate text-acid">
                <Icon name={f.icon} size={22} />
              </span>
              <h2 className="wide mt-6 text-3xl uppercase leading-none text-milk">{f.nombre}</h2>
              <p className="mt-2 text-sm font-semibold leading-snug text-ash">{f.texto}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="como-funciona">
        <SectionHeading title={comoFunciona.title ?? "Cómo funciona"} />
        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {pasos.map((p, i) => (
            <li key={p.t} className="relative rounded-lg bg-coal p-5 ring-1 ring-rule">
              <span className="wide text-6xl leading-none text-acid">{i + 1}</span>
              <h3 className="mt-4 text-lg font-black text-milk">{p.t}</h3>
              <p className="mt-1 text-sm font-semibold leading-snug text-ash">{p.d}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section id="propuesta">
        <div className="grid gap-10 rounded-lg bg-coal p-6 ring-1 ring-rule sm:p-10 lg:grid-cols-[1fr_1.3fr] lg:gap-16">
          <div>
            <h2 className="wide text-[clamp(2.5rem,9vw,4rem)] uppercase leading-none text-milk">
              {idea.title ?? "Cuéntanos tu idea"}
            </h2>
            <p className="mt-4 leading-relaxed text-ash">
              {site.bookingEmail ? (
                <>
                  {idea.text ?? "Con una fecha aproximada y un par de enlaces nos basta para empezar. También por correo:"}{" "}
                  <a href={`mailto:${site.bookingEmail}`} className="font-bold text-acid hover:text-milk">
                    {site.bookingEmail}
                  </a>
                </>
              ) : (
                (idea.text ?? "Con una fecha aproximada y un par de enlaces nos basta para empezar.")
              )}
            </p>
            <SelloMedalla
              id="propon"
              text="PROPÓN TU NOCHE · BARULLO · "
              className="mt-8 size-32 rotate-6 sm:size-40"
            />
          </div>
          <BookingForm
            tipos={tipos}
            submitLabel="Enviar propuesta"
          />
        </div>
      </Section>

      {faq.length > 0 && (
        <Section>
          <SectionHeading title={dudas.title ?? "Dudas"} />
          <Faq items={faq} />
        </Section>
      )}
    </>
  );
}
