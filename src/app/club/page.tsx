import type { Metadata } from "next";
import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { CLUB_HERO, CLUB_SALON } from "@/content/heroes";
import { StillHero } from "@/components/ui/StillHero";
import { breadcrumbJsonLd, organizationJsonLd, JsonLd } from "@/lib/seo";
import { medalSrc } from "@/content/medals";
import { getGalleryAlbums, getUpcomingEvents } from "@/lib/events";
import { cn } from "@/lib/utils";
import { blocksOf, getPage, sectionOf } from "@/lib/pages";
import { objectPosition } from "@/lib/photo";
import { getSite } from "@/lib/site";
import { Section } from "@/components/ui/Section";
import { PageHero, HeroLink } from "@/components/ui/PageHero";
import { Icon } from "@/components/ui/Icon";
import { ProposeCta } from "@/components/home/ProposeCta";
import { ScrubText } from "@/components/fx/ScrubText";
import { SpinOnScroll } from "@/components/fx/SpinOnScroll";
import { StackDeck } from "@/components/fx/StackDeck";
import { NightReel, type ReelPhoto } from "@/components/club/NightReel";

export async function generateMetadata(): Promise<Metadata> {
  const { seo } = await getPage("club");
  return {
    title: seo.title ?? "El club",
    description:
      seo.description ??
      "Barullo Club é unha festa nacida da música urbana española, feita de maneira independente e artesanal en Galicia: novos sons, talento emerxente e unha pista segura e inclusiva.",
    alternates: { canonical: "/club" },
    openGraph: {
      title: seo.ogTitle ?? "El club · Barullo",
      url: "/club",
      ...(seo.ogDescription && { description: seo.ogDescription }),
      ...(seo.ogImage && {
        images: [{ url: seo.ogImage.src, width: seo.ogImage.width, height: seo.ogImage.height, alt: seo.ogImage.alt }],
      }),
    },
  };
}

export const revalidate = 3600;

/**
 * Manifesto de Barullo, en galego tal e como o escribiu o colectivo.
 * Non traducir nin reescribir sen eles.
 */
const MANIFESTO = [
  "Barullo Club é unha festa nacida da música urbana española, un movemento que experimentou un enorme crecemento nos últimos anos e que marcou a toda unha xeración. Con todo, a súa masificación e ultracomercialización fixeron que moitas propostas acabasen perdendo parte da súa identidade, repetindo fórmulas e afastándose da espontaneidade e a frescura que a caracterizaban nos seus inicios.",
  "Nese contexto nace Barullo. Un proxecto construído de maneira totalmente independente e artesanal, impulsado pola necesidade de descubrir novos sons e de recuperar a emoción de escoitar música que sorprenda. Cansos da monotonía e das tendencias repetidas ata a saciedade, buscamos explorar territorios diferentes, revisitar sons do pasado e dar espazo a propostas que, independentemente da súa etiqueta, compartan unha mesma esencia: música feita para conectar coa pista.",
  "Aínda que as nosas raíces están na música urbana, Barullo vai máis alá dese concepto. O noso interese está en todas aquelas sonoridades que achegan personalidade, enerxía e autenticidade á experiencia do club, desde influencias urbanas ata propostas máis electrónicas e experimentais.",
  "O noso obxectivo é levar esta visión por toda Galicia, creando festas que conecten cidades, escenas e persoas arredor dunha mesma paixón pola música. Apostamos polo talento emerxente, polas propostas arriscadas e pola creación dunha comunidade que valore a cultura, a creatividade e a liberdade de expresión por enriba das modas do momento.",
  "Entendemos a noite como un espazo de encontro, expresión e descubrimento. Por iso traballamos para que cada evento sexa un lugar seguro, inclusivo e respectuoso para todas as persoas, onde a música sexa a protagonista e onde cada quen poida sentirse libre de participar, bailar e expresarse sen prexuízos.",
];

/** Las cuatro ideas del manifiesto, en corto. */
const VALUES = [
  { title: "Raíces urbanas", text: "Nacimos de la música urbana española y vamos más allá: de lo urbano a lo electrónico y lo experimental." },
  { title: "Hecho a mano", text: "Un proyecto independiente y artesanal, lejos de las fórmulas repetidas." },
  { title: "Talento emergente", text: "Damos sitio a lo nuevo y a lo arriesgado: a quien empieza y suena distinto." },
  { title: "Pista segura", text: "Un sitio seguro, inclusivo y respetuoso, donde cada cual baila como quiere." },
];

/**
 * Carrete «Así es una noche»: una foto por idea (pista, cabina, neón, focos, gente), elegidas entre las mejor
 * puntuadas por nitidez y exposición. `pos` encuadra a la persona en el 4:5 sin dejar la marca de agua a medias.
 */
const REEL = [
  { src: "/media/fotos/2025-09-05/07.jpg", caption: "La pista", alt: "Chica bailando con el brazo en alto en la pista llena" },
  { src: "/media/fotos/2025-07-18/16.jpg", caption: "La cabina", alt: "DJ pinchando con un aro de luz bajo el neón rojo de Barullo" },
  { src: "/media/fotos/2025-11-07/02.jpg", caption: "Bajo el neón", alt: "DJ pinchando frente a la pared de pavés, bajo el neón de Barullo" },
  { src: "/media/fotos/2025-07-18/03.jpg", caption: "Focos", alt: "Un haz de luz cruza la cabina mientras pinchan bajo el neón", pos: "42% 50%" },
  { src: "/media/fotos/2025-09-05/02.jpg", caption: "Sin prejuicios", alt: "Chica riéndose junto a la cabina, entre amigos", pos: "45% 50%" },
  { src: "/media/fotos/2025-11-07/03.jpg", caption: "Sonidos nuevos", alt: "DJ con capucha negra pinchando bajo luz morada" },
  { src: "/media/fotos/2025-07-18/15.jpg", caption: "Manos arriba", alt: "Público con las manos en alto junto a la cabina", pos: "60% 50%" },
  { src: "/media/fotos/2025-10-10/11.jpg", caption: "Los de siempre", alt: "Grupo de amigos agachados posando con flash", pos: "45% 50%" },
];

/**
 * Las cuatro ideas, como cartas que se apilan: cada una con su medalla y su
 * fondo (negro, rojo, hueso, negro). Sobre rojo y hueso, el texto va en negro.
 */
const VALUE_LOOK = [
  { box: "bg-coal ring-rule", num: "text-acid", title: "text-milk", text: "text-ash", medal: "rojo-a-llamas" },
  { box: "bg-acid ring-acid", num: "text-void/45", title: "text-void", text: "text-void/80", medal: "cromo-negro-guilloche" },
  { box: "bg-milk ring-milk", num: "text-acid", title: "text-void", text: "text-void/75", medal: "oro-girih-rubi" },
  { box: "bg-coal ring-rule", num: "text-acid", title: "text-milk", text: "text-ash", medal: "plata-joya-rubi" },
];

/** La frase grande del manifiesto, con la palabra que se enciende. */
const PHRASE = { text: "Música feita para conectar coa pista.", accent: ["pista"], lang: "gl" };

/** Foto y encuadre de las tarjetas «Sigue por aquí», por enlace. */
const BRIDGE_IMAGES: Record<string, { img: string; pos: string }> = {
  "/agenda": { img: "/media/fotos/2025-10-10/19.jpg", pos: "55% 40%" },
  "/galeria": { img: "/media/fotos/2025-09-05/05.jpg", pos: "50% 40%" },
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * La frase como la guarda la API, con lo destacado entre asteriscos («…conectar coa *pista*.»): devuelve el texto
 * sin asteriscos y las palabras marcadas, una a una.
 */
function parsePhrase(raw: string): { text: string; accent: string[] } {
  const accent = [...raw.matchAll(/\*([^*]+)\*/g)].flatMap((m) => m[1].split(/\s+/).filter(Boolean));
  return { text: raw.replace(/\*/g, ""), accent };
}

function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={cn("flex items-center gap-2 text-xs font-black uppercase tracking-[0.14em] text-acid", className)}>
      <span className="size-2 rounded-full bg-acid" aria-hidden="true" />
      {children}
    </p>
  );
}

export default async function ClubPage() {
  // «El salón» sustituye a la alfombra voladora cuando to_web.py deja sus ficheros (CLUB_SALON.ready).
  const salon = CLUB_SALON.ready;
  const albums = await getGalleryAlbums();
  const photos = albums.reduce((n, a) => n + a.photos.length, 0);
  const ahead = (await getUpcomingEvents()).length;
  const [site, page] = await Promise.all([getSite(), getPage("club")]);
  const del = sectionOf(page, "del-manifiesto");
  const valores = sectionOf(page, "valores");
  const carrete = sectionOf(page, "carrete");
  const manifiesto = sectionOf(page, "manifiesto");
  const puentes = sectionOf(page, "puentes");

  const fraseBlock = blocksOf(page, "frase")[0];
  const phrase = fraseBlock?.text ? { ...parsePhrase(fraseBlock.text), lang: fraseBlock.lang ?? PHRASE.lang } : PHRASE;

  const valueBlocks = blocksOf(page, "valores");
  const values = valueBlocks.length > 0 ? valueBlocks.map((b) => ({ title: b.title ?? "", text: b.text ?? "" })) : VALUES;

  const reelBlocks = blocksOf(page, "carrete");
  const reel: ReelPhoto[] =
    reelBlocks.length > 0
      ? reelBlocks.flatMap((b) =>
          b.media ? [{ src: b.media.src, alt: b.media.alt, caption: b.title ?? "", pos: objectPosition(b.media) }] : [],
        )
      : REEL;

  const manifestoBlock = blocksOf(page, "manifiesto")[0];
  const manifesto = manifestoBlock && manifestoBlock.paragraphs.length > 0 ? manifestoBlock.paragraphs : MANIFESTO;
  const manifestoLang = manifestoBlock?.lang ?? "gl";

  // El texto de cada tarjeta lleva recuentos: va en código, emparejado por enlace.
  const bridgeText: Record<string, string> = {
    "/agenda": `${plural(ahead, "noche", "noches")} por delante. Elige la tuya.`,
    "/galeria": `${photos} fotos de ${plural(albums.length, "noche", "noches")}. Busca la tuya.`,
  };
  const bridgeBlocks = blocksOf(page, "puentes");
  const bridges: { href: string; title: string; text?: string; img: string; pos?: string }[] =
    bridgeBlocks.length > 0
      ? bridgeBlocks.flatMap((b) => {
          if (!b.href) return [];
          const img = b.media ? { img: b.media.src, pos: objectPosition(b.media) } : BRIDGE_IMAGES[b.href];
          return img ? [{ href: b.href, title: b.title ?? "", text: bridgeText[b.href], ...img }] : [];
        })
      : [
          { href: "/agenda", title: "Agenda", text: bridgeText["/agenda"], ...BRIDGE_IMAGES["/agenda"] },
          { href: "/galeria", title: "Galería", text: bridgeText["/galeria"], ...BRIDGE_IMAGES["/galeria"] },
        ];

  return (
    <>
      <JsonLd data={organizationJsonLd(site)} />
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Inicio", href: "/" },
          { name: "El club", href: "/club" },
        ], site)}
      />

      <PageHero
        backdrop={salon ? undefined : CLUB_HERO}
        scene={salon ? <StillHero backdrop={CLUB_SALON} /> : undefined}
        compact={salon}
        alt={salon ? CLUB_SALON.alt : "El logo de Barullo tejido en una alfombra persa que vuela entre brasas"}
        eyebrow={page.hero.eyebrow ?? "Barullo Club · Galicia"}
        title={page.hero.title ?? "El club"}
        lead={
          <p lang={page.hero.leadLang ?? "gl"}>
            {page.hero.lead ??
              "Barullo non nace para seguir tendencias. Nace para crear experiencias e descubrir novos camiños dentro da cultura club en Galicia."}
          </p>
        }
      >
        <HeroLink href="#manifesto" primary>
          Ler o manifesto
        </HeroLink>
        <HeroLink href="/agenda">Próximas noches</HeroLink>
      </PageHero>

      {/* La frase del manifiesto, enorme, que se enciende al bajar. */}
      <section className="relative overflow-x-clip px-4 pb-4 pt-14 sm:px-8 md:pt-24">
        <div className="relative mx-auto w-full max-w-6xl 2xl:max-w-7xl 3xl:max-w-[100rem]">
          <div className="flex items-start justify-between gap-4">
            <Eyebrow className="pt-4">{del.eyebrow ?? "Del manifiesto"}</Eyebrow>
            <SpinOnScroll className="pointer-events-none -mr-5 -mt-6 w-32 shrink-0 sm:-mr-2 sm:w-44 lg:absolute lg:-bottom-6 lg:right-2 lg:mr-0 lg:mt-0 lg:w-[15rem] xl:w-[19rem] 2xl:w-[21rem]" turn={140} lift={60}>
              <Image src={medalSrc("rojo-d-girih")} alt="" width={768} height={768} sizes="(min-width: 1024px) 22rem, 8rem" className="drop-shadow-[0_24px_40px_rgb(0_0_0/0.55)]" />
            </SpinOnScroll>
          </div>
          <div lang={phrase.lang}>
            <ScrubText
              as="p"
              text={phrase.text}
              accent={phrase.accent}
              className="wide relative mt-2 max-w-[14ch] text-[clamp(3.2rem,15.5vw,10rem)] uppercase leading-[0.88] text-milk lg:mt-6 lg:max-w-none lg:pr-[17rem] lg:text-[7rem] xl:pr-[21rem] xl:text-[8.5rem] 2xl:pr-[23rem] 2xl:text-[9.25rem]"
            />
          </div>
        </div>
      </section>

      {/* Lo que nos mueve: cuatro cartas que se apilan con el pulgar. */}
      <Section className="pt-12 md:pt-16">
        <Eyebrow>{valores.eyebrow ?? "Lo que nos mueve"}</Eyebrow>
        <h2 className="wide mt-3 text-[clamp(2.5rem,11vw,5rem)] uppercase leading-none text-milk text-balance">{valores.title ?? "Cuatro ideas, una pista"}</h2>
        <StackDeck className="mt-8 space-y-5 sm:mt-10">
          {values.map((v, i) => {
            const look = VALUE_LOOK[i % VALUE_LOOK.length];
            return (
              <article
                key={v.title}
                data-card=""
                className={cn("sticky overflow-hidden rounded-lg p-6 ring-1 sm:p-10 lg:p-12", look.box)}
                style={{ top: `calc(5.25rem + ${i * 0.85}rem)` }}
              >
                <div data-card-veil="" className="pointer-events-none absolute inset-0 z-20 bg-void opacity-0" />
                <SpinOnScroll className="pointer-events-none absolute -right-10 -top-8 w-44 sm:right-8 sm:top-8 sm:w-64 lg:w-80" turn={100}>
                  <Image src={medalSrc(look.medal)} alt="" width={768} height={768} sizes="(min-width: 1024px) 20rem, (min-width: 640px) 16rem, 11rem" className="drop-shadow-[0_18px_30px_rgb(0_0_0/0.45)]" />
                </SpinOnScroll>
                <div className="relative z-10 flex min-h-[20rem] flex-col sm:min-h-[24rem] lg:min-h-[26rem]">
                  <span className={cn("wide text-6xl leading-none sm:text-7xl", look.num)}>{String(i + 1).padStart(2, "0")}</span>
                  <h3 className={cn("wide mt-auto max-w-[10ch] text-[clamp(2.7rem,12.5vw,6rem)] uppercase leading-[0.88]", look.title)}>{v.title}</h3>
                  <p className={cn("mt-4 max-w-md text-lg font-bold leading-snug sm:text-xl", look.text)}>{v.text}</p>
                </div>
              </article>
            );
          })}
        </StackDeck>
      </Section>

      {/* Así es una noche: carrete de fotos reales. */}
      <Section className="overflow-x-clip">
        <div className="mb-8 grid gap-4 sm:mb-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:items-end">
          <div>
            <Eyebrow>{carrete.eyebrow ?? "Fotos reales"}</Eyebrow>
            <h2 className="wide mt-3 text-[clamp(2.5rem,11vw,5rem)] uppercase leading-none text-milk text-balance">{carrete.title ?? "Así es una noche"}</h2>
          </div>
          <p className="max-w-md text-base font-semibold leading-relaxed text-ash sm:text-lg">
            {carrete.text ?? "Nuestras noches, con la gente que viene. Hay muchas más en la galería."}
          </p>
        </div>
        <NightReel label="Carrete de fotos de nuestras noches" photos={reel} />
      </Section>

      {/* El manifiesto, en gallego: el primer párrafo a la vista y el resto a un toque. */}
      <Section id="manifesto" className="scroll-mt-20">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
          <div className="lg:sticky lg:top-28 lg:self-start">
            <Eyebrow>{manifiesto.eyebrow ?? "Quiénes somos"}</Eyebrow>
            <h2 lang="gl" className="wide mt-3 text-[clamp(3.2rem,14vw,7rem)] uppercase leading-[0.86] text-milk">{manifiesto.title ?? "Manifesto"}</h2>
            <div className="mt-6 flex items-end gap-5 lg:mt-10 lg:block">
              <SpinOnScroll className="w-28 shrink-0 sm:w-36 lg:w-60" turn={180}>
                <Image src={medalSrc("obsidiana-d-rosetas")} alt="" width={768} height={768} sizes="(min-width: 1024px) 15rem, 7rem" className="drop-shadow-[0_18px_30px_rgb(0_0_0/0.5)]" />
              </SpinOnScroll>
              <p className="text-sm font-bold leading-relaxed text-dust lg:mt-8">{manifiesto.text ?? "Escrito en gallego por el colectivo."}</p>
            </div>
          </div>
          <div lang={manifestoLang} className="max-w-[38rem] text-[1.0625rem] leading-[1.75] text-ash sm:text-lg sm:leading-[1.75]">
            <p className="text-milk first-letter:float-left first-letter:mr-3 first-letter:mt-1.5 first-letter:font-display first-letter:text-[4.4rem] first-letter:leading-[0.8] first-letter:text-acid">
              {manifesto[0]}
            </p>
            <details className="group mt-6">
              <summary lang="es" className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-pill border border-edge pl-5 pr-3 text-sm font-black text-milk transition-colors duration-150 hover:border-acid hover:text-acid [&::-webkit-details-marker]:hidden">
                <span className="group-open:hidden">Seguir leyendo</span>
                <span className="hidden group-open:inline">Leer menos</span>
                <Icon name="ChevronDown" size={16} className="transition-transform duration-200 group-open:rotate-180" />
              </summary>
              <div className="mt-6 space-y-6">
                {manifesto.slice(1).map((p, i) => (
                  <p key={i}>{p}</p>
                ))}
              </div>
            </details>
          </div>
        </div>
      </Section>

      {/* Puentes: la agenda y la galería, con foto. */}
      <Section>
        <h2 className="wide mb-6 text-[clamp(2.5rem,11vw,5rem)] uppercase leading-none text-milk">{puentes.title ?? "Sigue por aquí"}</h2>
        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
          {bridges.map((b) => (
            <Link key={b.href} href={b.href} className="group relative block aspect-[4/3] overflow-hidden rounded-lg bg-slate ring-1 ring-rule sm:aspect-[5/4]">
              <Image src={b.img} alt="" fill sizes="(min-width: 640px) 48vw, 100vw" className="object-cover transition-transform duration-700 ease-[cubic-bezier(.22,1,.36,1)] group-hover:scale-[1.04]" style={{ objectPosition: b.pos }} />
              <div className="absolute inset-0 bg-gradient-to-t from-void/90 via-void/35 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 p-5 sm:p-7">
                <div>
                  <p className="wide text-[clamp(2.6rem,11vw,4.5rem)] uppercase leading-none text-milk">{b.title}</p>
                  {b.text && <p className="mt-2 text-base font-bold text-milk/85">{b.text}</p>}
                </div>
                <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-milk text-void transition-[background-color,transform] duration-300 group-hover:rotate-45 group-hover:bg-acid">
                  <Icon name="ArrowUpRight" size={20} />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </Section>

      <ProposeCta />
    </>
  );
}
