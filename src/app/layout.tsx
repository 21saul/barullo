import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { getSite } from "@/lib/site";
import { siteOpenGraph } from "@/lib/metadata";
import { getPage, sectionOf } from "@/lib/pages";
import { organizationJsonLd, JsonLd } from "@/lib/seo";
import { Header, type HeaderSocial } from "@/components/layout/Header";
import { Arrival, TravelLayer } from "@/components/home/travel";
import { Footer } from "@/components/layout/Footer";
import { Grain } from "@/components/ui/Grain";
import { InkFilter } from "@/components/ui/InkFilter";
import "./globals.css";

/**
 * v3 (2026-10-21, a petición del club):
 *
 * Anton para titulares: la Impact de Google, gorda y condensada. Sólo tiene
 * un peso, así que `wide` desactiva la negrita sintética (si no, el navegador
 * la engorda a mano y se emborrona).
 *
 * Nunito para todo lo demás: redondeada, muy legible en pantallas pequeñas y
 * con pesos hasta 900 para datos y botones.
 *
 * El «Kufi Barullo» de la marca no es una fuente: va dibujado en el logo.
 *
 * Las dos van en el repo (src/fonts, WOFF2 del subconjunto latino, que cubre
 * castellano, gallego e inglés) y no en next/font/google: aquello las bajaba
 * de Google al compilar y, si el portátil estaba sin red en ese momento, el
 * servidor de desarrollo se quedaba con Arial toda la sesión.
 */
const anton = localFont({
  src: "../fonts/anton-latin.woff2",
  variable: "--font-anton",
  weight: "400",
  display: "swap",
});

const nunito = localFont({
  src: "../fonts/nunito-latin.woff2",
  variable: "--font-nunito",
  weight: "200 1000",
  display: "swap",
});

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSite();
  return {
    metadataBase: new URL(site.url),
    title: {
      default: site.tagline ? `${site.name} · ${site.tagline}` : site.name,
      template: `%s · ${site.name} Vigo`,
    },
    ...(site.shortDescription && { description: site.shortDescription }),
    applicationName: site.name,
    keywords: [
      "club Vigo",
      "club de música Vigo",
      "música electrónica Vigo",
      "conciertos Vigo",
      "salir de fiesta en Vigo",
      "techno Vigo",
      "sala de conciertos Vigo",
      "residentes Barullo",
    ],
    authors: [{ name: site.legalName }],
    creator: site.legalName,
    alternates: { canonical: "/" },
    openGraph: siteOpenGraph(site),
    twitter: { card: "summary_large_image" },
    robots: {
      index: true,
      follow: true,
      googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 },
    },
    category: "nightlife",
  };
}

export const viewport: Viewport = {
  themeColor: "#0b0b0b",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
  // El navegador de Instagram es propenso al zoom accidental, pero bloquearlo
  // del todo es una barrera de accesibilidad. Se permite hasta 5x.
  maximumScale: 5,
};

/** Las redes de la cabecera, en este orden; la que no esté activa en el sitio no sale. */
const HEADER_SOCIALS = [
  { network: "instagram", label: "Instagram", icon: "Instagram" },
  { network: "tiktok", label: "TikTok", icon: "TikTok" },
  { network: "soundcloud", label: "SoundCloud", icon: "SoundCloud" },
  { network: "spotify", label: "Spotify", icon: "Spotify" },
] as const;

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const [site, global] = await Promise.all([getSite(), getPage("global")]);
  const socials: HeaderSocial[] = HEADER_SOCIALS.flatMap(({ network, label, icon }) => {
    const href = site.socials[network];
    return href ? [{ href, label, icon }] : [];
  });
  const menuNote =
    sectionOf(global, "menu-movil").text ??
    (site.minAge === null
      ? "Jueves a sábado, de 23:59 al cierre."
      : `Jueves a sábado, de 23:59 al cierre. Solo mayores de ${site.minAge}.`);

  return (
    // data-scroll-behavior: con `scroll-behavior: smooth` en el html, Next 16 sólo desactiva el scroll suave mientras
    // cambia de ruta si se lo dices así; sin ello, el salto arriba al navegar se veía como un deslizamiento.
    <html lang="es" data-scroll-behavior="smooth" className={`${anton.variable} ${nunito.variable}`}>
      <body className="min-h-screen-safe flex flex-col bg-void text-milk">
        <JsonLd data={organizationJsonLd(site)} />
        <a
          href="#contenido"
          className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[100] focus:rounded-sm focus:bg-acid focus:px-5 focus:py-3 focus:font-bold focus:text-void"
        >
          Saltar al contenido
        </a>
        <Header nav={site.nav.header} socials={socials} menuNote={menuNote} />
        {/* Hueco de la cabecera fija. La cinta de próximas fechas que iba aquí se
            quitó el 05-11-2026 a petición del club (EventTicker sigue en
            components/home por si vuelve). Mide lo mismo que la cabecera: margen
            seguro de arriba (pt-safe), 4 rem de barra y 1 px de filete. */}
        <div aria-hidden className="box-content h-[calc(4rem+1px)] pt-safe" />
        <main id="contenido" className="flex-1">
          {children}
          {/* Detrás de la página: al montarse una ruta, recoge la llegada de un viaje de cámara. */}
          <Arrival />
        </main>
        <Footer />
        {/* La capa del viaje de cámara (el vídeo que lleva de la home a cada sección y vuelta): una para toda la web. */}
        <TravelLayer />
        {/* Barra fija de compra en móvil. El patrón "CTA en el héroe + CTA
            fijo abajo" existe porque quien llega desde Instagram hace scroll
            largo y no vuelve arriba a buscar el botón. */}
        <Grain />
        {/* Defs de los filtros de tinta. Tienen que existir siempre: un
            `filter: url(#id)` que no resuelve oculta el elemento. */}
        <InkFilter />
      </body>
    </html>
  );
}
