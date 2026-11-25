import "server-only";

import { FOOTER_NAV, NAV, SITE } from "@/content/site";
import { photoSize } from "@/lib/photo-size";
import type { NavLink, Site, SocialNetwork } from "@/lib/types";

/** La fuente local de los ajustes del sitio: `src/content/site.ts` más lo que la web tenía repartido por las vistas. */

/** El menú de /links. */
const LINKS: NavLink[] = [
  { href: "/agenda", label: "Agenda completa", description: "Todas las fechas" },
  { href: "/galeria", label: "Galería", description: "Las fotos de cada noche" },
  { href: "/club", label: "El club", description: "Quiénes somos y residentes" },
  { href: "/eventos-privados", label: "Propón una noche", description: "Colectivos, sellos y artistas" },
];

const CREDITS: NavLink = { href: "/legal/creditos", label: "Créditos de fotos" };

const SOCIAL_LABELS: Record<SocialNetwork, string> = {
  instagram: "Instagram",
  tiktok: "TikTok",
  soundcloud: "SoundCloud",
  spotify: "Spotify",
  youtube: "YouTube",
  ra: "Resident Advisor",
};

const ORG_IMAGE = "/media/fotos/2025-09-05/01.jpg";

const links = (list: readonly { href: string; label: string }[]): NavLink[] =>
  list.map((link) => ({ href: link.href, label: link.label }));

export function site(): Site {
  const socials: Partial<Record<SocialNetwork, string>> = { ...SITE.socials };
  const orgSize = photoSize(ORG_IMAGE);
  return {
    name: SITE.name,
    legalName: SITE.legalName,
    url: SITE.url,
    city: SITE.city,
    region: SITE.region,
    country: SITE.country,
    locale: SITE.locale,
    tagline: SITE.tagline,
    shortDescription: SITE.shortDescription,
    address: { ...SITE.address },
    geo: { ...SITE.geo },
    phone: SITE.phone,
    email: SITE.email,
    bookingEmail: SITE.bookingEmail,
    privateEmail: SITE.privateEmail,
    openingHours: SITE.openingHours.map((group) => ({ days: [...group.days], opens: group.opens, closes: group.closes })),
    openingHoursText: SITE.openingHoursText,
    capacity: SITE.capacity,
    minAge: SITE.minAge,
    socials,
    socialLinks: (Object.keys(socials) as SocialNetwork[]).flatMap((network) => {
      const url = socials[network];
      return url ? [{ network, label: SOCIAL_LABELS[network], url }] : [];
    }),
    defaultTicketProvider: SITE.defaultTicketProvider,
    taxId: null,
    registryInfo: null,
    priceRange: "€€",
    orgImage: { src: ORG_IMAGE, width: orgSize.w, height: orgSize.h, alt: "", focus: { x: 50, y: 50 } },
    nav: {
      header: links(NAV),
      "footer-noches": links(FOOTER_NAV.Noches),
      "footer-club": links(FOOTER_NAV.Club),
      "footer-legal": [...links(FOOTER_NAV.Legal), { ...CREDITS }],
      links: LINKS.map((link) => ({ ...link })),
    },
  };
}
