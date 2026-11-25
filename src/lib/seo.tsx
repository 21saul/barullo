import { placeOf } from "@/lib/agenda";
import type { ClubEvent, FaqItem, Site } from "@/lib/types";

/** URL absoluta de una ruta de la web. Una URL que ya es absoluta (una imagen de la API) se queda como está. */
const abs = (path: string, site: Pick<Site, "url">) => new URL(path, site.url).toString();

/** NightClub hereda de LocalBusiness: es el tipo correcto para SEO local. */
export function organizationJsonLd(site: Site) {
  return {
    "@context": "https://schema.org",
    "@type": "NightClub",
    "@id": abs("/#club", site),
    name: site.name,
    legalName: site.legalName,
    url: site.url,
    description: site.shortDescription,
    telephone: site.phone,
    email: site.email,
    address: {
      "@type": "PostalAddress",
      streetAddress: site.address.street,
      postalCode: site.address.postalCode,
      addressLocality: site.address.city,
      addressRegion: site.address.region,
      addressCountry: site.address.country,
    },
    geo: { "@type": "GeoCoordinates", latitude: site.geo.lat, longitude: site.geo.lng },
    openingHoursSpecification: site.openingHours.map((h) => ({
      "@type": "OpeningHoursSpecification",
      dayOfWeek: h.days,
      opens: h.opens,
      closes: h.closes,
    })),
    maximumAttendeeCapacity: site.capacity,
    sameAs: Object.values(site.socials),
    ...(site.orgImage && { image: abs(site.orgImage.src, site) }),
    priceRange: site.priceRange,
  };
}

const STATUS_MAP = {
  cancelado: "https://schema.org/EventCancelled",
  agotado: "https://schema.org/EventScheduled",
  anunciado: "https://schema.org/EventScheduled",
  ultimas: "https://schema.org/EventScheduled",
  gratis: "https://schema.org/EventScheduled",
} as const;

/** MusicEvent: lo que hace que el evento salga en el carrusel de eventos de Google. */
export function eventJsonLd(e: ClubEvent, site: Site) {
  const place = placeOf(e, site);
  return {
    "@context": "https://schema.org",
    "@type": "MusicEvent",
    "@id": abs(`/eventos/${e.slug}#event`, site),
    name: e.title,
    description: e.tagline ?? e.description[0],
    startDate: e.date.toISOString(),
    endDate: e.endDate.toISOString(),
    eventStatus: STATUS_MAP[e.status],
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    image: [abs(e.flyer.src, site)],
    url: abs(`/eventos/${e.slug}`, site),
    location: {
      "@type": "MusicVenue",
      name: place.name,
      address: {
        "@type": "PostalAddress",
        ...(place.street && { streetAddress: place.street }),
        ...(place.postalCode && { postalCode: place.postalCode }),
        ...(place.city && { addressLocality: place.city }),
        ...(place.region && { addressRegion: place.region }),
        ...(place.country && { addressCountry: place.country }),
      },
    },
    performer: e.lineup.map((a) => ({ "@type": "MusicGroup", name: a.name })),
    organizer: { "@type": "Organization", name: site.name, url: site.url },
    ...(e.ticketUrl && {
      offers: {
        "@type": "Offer",
        url: e.ticketUrl,
        price: e.priceFrom ?? 0,
        priceCurrency: "EUR",
        availability:
          e.status === "agotado" ? "https://schema.org/SoldOut" : "https://schema.org/InStock",
        validFrom: new Date().toISOString(),
      },
    }),
    typicalAgeRange: `${e.minAge}-`,
  };
}

export function breadcrumbJsonLd(trail: { name: string; href: string }[], site: Pick<Site, "url">) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: trail.map((t, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: t.name,
      item: abs(t.href, site),
    })),
  };
}

export function faqJsonLd(items: FaqItem[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((i) => ({
      "@type": "Question",
      name: i.q,
      acceptedAnswer: { "@type": "Answer", text: i.a },
    })),
  };
}

/** Lista de eventos en una página de agenda: ayuda a Google a entender el conjunto. */
export function itemListJsonLd(events: ClubEvent[], site: Pick<Site, "url">) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: events.map((e, i) => ({
      "@type": "ListItem",
      position: i + 1,
      url: abs(`/eventos/${e.slug}`, site),
      name: e.title,
    })),
  };
}

/** Inyecta JSON-LD. Next no escapa `dangerouslySetInnerHTML`, de ahí el replace. */
export function JsonLd({ data }: { data: object }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  );
}

export { abs };
