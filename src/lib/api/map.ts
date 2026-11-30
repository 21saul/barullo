import "server-only";

import { SITE } from "@/content/site";
import type {
  Album,
  Artist,
  ClubEvent,
  EventImage,
  FaqItem,
  LegalDoc,
  LegalSummary,
  NavLink,
  PageBlock,
  PageContent,
  Photo,
  Site,
  Venue,
} from "@/lib/types";
import type {
  ApiBlock,
  ApiEventDetail,
  ApiEventSummary,
  ApiFaq,
  ApiLegalDoc,
  ApiLegalSummary,
  ApiLineupItem,
  ApiMedia,
  ApiNavLink,
  ApiPage,
  ApiSite,
  ApiVenue,
} from "./types";

/** Cartel de reserva para una noche que llegara sin cartel ni portada (una noche publicada siempre tiene cartel). */
const FALLBACK_FLYER: EventImage = { src: "/media/brand/hero-poster.jpg", alt: "" };

/** Imagen. */
export function toPhoto(media: ApiMedia): Photo {
  return {
    src: media.src,
    width: media.width,
    height: media.height,
    alt: media.alt,
    focus: { x: media.focus.x, y: media.focus.y },
  };
}

function toPhotoOrNull(media: ApiMedia | null): Photo | null {
  return media === null ? null : toPhoto(media);
}

function toVenue(venue: ApiVenue): Venue {
  return { ...venue };
}

function toArtist(item: ApiLineupItem): Artist {
  return {
    name: item.name,
    isHeadliner: item.isHeadliner,
    ...(item.role !== null && { role: item.role }),
    ...(item.startTime && { startTime: item.startTime }),
    ...(item.endTime && { endTime: item.endTime }),
    ...(item.soundcloud !== null && { soundcloud: item.soundcloud }),
    ...(item.instagram !== null && { instagram: item.instagram }),
    ...(item.artistSlug !== null && { artistSlug: item.artistSlug }),
  };
}

function isDetail(event: ApiEventSummary | ApiEventDetail): event is ApiEventDetail {
  return "gallery" in event && "photos" in event;
}

/** Noche. Con el detalle (o un álbum) lleva además `gallery` y `photos`. */
export function toEvent(event: ApiEventSummary | ApiEventDetail): ClubEvent {
  const cover = toPhotoOrNull(event.cover);
  const flyer: EventImage = event.flyer !== null ? toPhoto(event.flyer) : (cover ?? FALLBACK_FLYER);
  return {
    slug: event.slug,
    title: event.title,
    kind: event.kind,
    date: new Date(event.date),
    endDate: new Date(event.endDate),
    room: event.room,
    lineup: event.lineup.map(toArtist),
    genres: [...event.genres],
    flyer,
    photoCount: event.photoCount,
    status: event.status,
    minAge: event.minAge,
    description: [...event.description],
    featured: event.featured,
    ...(event.tagline !== null && { tagline: event.tagline }),
    ...(event.venue !== null && { venue: toVenue(event.venue) }),
    ...(cover !== null && { cover }),
    ...(isDetail(event) && { gallery: [...event.gallery], photos: event.photos.map(toPhoto) }),
    ...(event.priceFrom !== null && { priceFrom: event.priceFrom }),
    ...(event.ticketUrl !== null && { ticketUrl: event.ticketUrl }),
    ...(event.ticketProvider !== null && { ticketProvider: event.ticketProvider }),
    ...(event.rama !== null && { rama: event.rama }),
  };
}

/** Álbum: la noche con sus fotos. La portada es la de la API y, si viniera nula, la primera foto. */
export function toAlbum(event: ApiEventDetail): Album {
  const images = event.photos.map(toPhoto);
  const cover = event.cover !== null ? toPhoto(event.cover) : images[0];
  if (cover === undefined) {
    throw new Error(`El álbum «${event.slug}» ha llegado de la API sin portada ni fotos.`);
  }
  return { event: toEvent(event), photos: [...event.gallery], images, cover };
}

function toNavLink(link: ApiNavLink): NavLink {
  return { href: link.href, label: link.label, ...(link.description !== null && { description: link.description }) };
}

/**
 * Sitio. Un dato sin rellenar llega `null` y así sigue: la web no lo enseña. Los cuatro que la web necesita para
 * funcionar (nombre, razón social, dirección de la web e idioma) usan los de la web si faltan.
 */
export function toSite(site: ApiSite): Site {
  const name = site.name ?? SITE.name;
  return {
    name,
    legalName: site.legalName ?? name,
    url: site.url ?? SITE.url,
    city: site.city,
    region: site.region,
    country: site.country,
    locale: site.locale ?? SITE.locale,
    tagline: site.tagline,
    shortDescription: site.shortDescription,
    address: { ...site.address },
    geo: site.geo === null ? null : { lat: site.geo.lat, lng: site.geo.lng },
    phone: site.phone,
    email: site.email,
    bookingEmail: site.bookingEmail,
    privateEmail: site.privateEmail,
    openingHours: site.openingHours.map((group) => ({ days: [...group.days], opens: group.opens, closes: group.closes })),
    openingHoursText: site.openingHoursText,
    capacity: site.capacity,
    minAge: site.minAge,
    socials: { ...site.socials },
    socialLinks: site.socialLinks.map((link) => ({ network: link.network, label: link.label, url: link.url })),
    defaultTicketProvider: site.defaultTicketProvider,
    taxId: site.taxId,
    registryInfo: site.registryInfo,
    priceRange: site.priceRange,
    orgImage: toPhotoOrNull(site.orgImage),
    nav: {
      header: (site.nav.header ?? []).map(toNavLink),
      "footer-noches": (site.nav["footer-noches"] ?? []).map(toNavLink),
      "footer-club": (site.nav["footer-club"] ?? []).map(toNavLink),
      "footer-legal": (site.nav["footer-legal"] ?? []).map(toNavLink),
      links: (site.nav.links ?? []).map(toNavLink),
    },
  };
}

function toBlock(block: ApiBlock): PageBlock {
  return { ...block, paragraphs: [...block.paragraphs], media: toPhotoOrNull(block.media) };
}

/** Página. */
export function toPage(page: ApiPage): PageContent {
  const blocks: Record<string, PageBlock[]> = {};
  for (const [group, list] of Object.entries(page.blocks)) blocks[group] = list.map(toBlock);
  return {
    key: page.key,
    seo: { ...page.seo, ogImage: toPhotoOrNull(page.seo.ogImage) },
    hero: { ...page.hero },
    blocks,
  };
}

/** Pregunta frecuente. */
export function toFaq(item: ApiFaq): FaqItem {
  return { q: item.question, a: item.answer };
}

/** Legal (resumen). */
export function toLegalSummary(doc: ApiLegalSummary): LegalSummary {
  return { slug: doc.slug, title: doc.title, description: doc.description, updated: doc.updatedOn };
}

/** Legal (documento). */
export function toLegalDoc(doc: ApiLegalDoc): LegalDoc {
  return {
    ...toLegalSummary(doc),
    sections: doc.sections.map((section) => ({ heading: section.heading, body: [...section.body] })),
  };
}
