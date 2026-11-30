/**
 * La forma de las respuestas de la API, transcrita de los esquemas de salida del backend. No se valida en ejecución:
 * si la API cambia, se repasa cada forma contra el esquema que cita su comentario.
 */
import type { RamaId } from "@/content/ramas";
import type {
  EventKind,
  EventStatus,
  FaqGroup,
  MenuKey,
  PageKey,
  SocialNetwork,
  TicketProvider,
} from "@/lib/types";

/** backend/src/lib/pagination.ts · listOf */
export interface ApiList<T> {
  items: T[];
}

/** backend/src/lib/errors.ts · AppError (lo serializa backend/src/lib/error-handler.ts) */
export interface ApiErrorBody {
  error: { code: string; message: string; fields?: Record<string, string[]> };
}

/** backend/src/lib/media.ts · mediaSchema */
export interface ApiMedia {
  id: number;
  src: string;
  width: number;
  height: number;
  alt: string;
  focus: { x: number; y: number };
}

/** backend/src/modules/agenda/events.schemas.ts · eventVenueSchema */
export interface ApiVenue {
  slug: string;
  name: string;
  street: string | null;
  postalCode: string | null;
  city: string | null;
  region: string | null;
  country: string | null;
  lat: number | null;
  lng: number | null;
  capacity: number | null;
  mapsUrl: string | null;
}

/** backend/src/modules/agenda/events.schemas.ts · lineupItemSchema */
export interface ApiLineupItem {
  name: string;
  role: string | null;
  isHeadliner: boolean;
  startTime: string | null;
  endTime: string | null;
  soundcloud: string | null;
  instagram: string | null;
  artistSlug: string | null;
}

/** backend/src/modules/agenda/events.schemas.ts · eventSummarySchema */
export interface ApiEventSummary {
  slug: string;
  title: string;
  tagline: string | null;
  kind: EventKind;
  status: EventStatus;
  minAge: number;
  featured: boolean;
  rama: RamaId | null;
  date: string;
  endDate: string;
  startsAtLocal: string;
  endsAtLocal: string;
  monthKey: string;
  tz: string;
  room: string;
  venue: ApiVenue | null;
  lineup: ApiLineupItem[];
  genres: string[];
  flyer: ApiMedia | null;
  cover: ApiMedia | null;
  photoCount: number;
  priceFrom: number | null;
  ticketUrl: string | null;
  ticketProvider: TicketProvider | null;
  description: string[];
  isPast: boolean;
}

/** backend/src/modules/agenda/events.schemas.ts · eventDetailSchema */
export interface ApiEventDetail extends ApiEventSummary {
  gallery: string[];
  photos: ApiMedia[];
}

/** backend/src/modules/agenda/events.schemas.ts · monthSchema */
export interface ApiMonth {
  key: string;
  count: number;
}

/** backend/src/modules/agenda/events.schemas.ts · eventSlugSchema */
export interface ApiEventSlug {
  slug: string;
  updatedAt: string;
  isPast: boolean;
}

/** backend/src/modules/site/settings.schemas.ts · publicNavLinkSchema */
export interface ApiNavLink {
  label: string;
  href: string;
  description: string | null;
}

/** backend/src/domain/lists.ts · WEEKDAYS */
export type ApiWeekday = "Monday" | "Tuesday" | "Wednesday" | "Thursday" | "Friday" | "Saturday" | "Sunday";

/** backend/src/modules/site/settings.schemas.ts · openingHoursGroupSchema */
export interface ApiOpeningHoursGroup {
  days: ApiWeekday[];
  opens: string;
  closes: string;
}

/** backend/src/modules/site/settings.schemas.ts · publicSiteSchema */
export interface ApiSite {
  name: string | null;
  legalName: string | null;
  url: string | null;
  city: string | null;
  region: string | null;
  country: string | null;
  locale: string | null;
  tagline: string | null;
  shortDescription: string | null;
  address: {
    street: string | null;
    postalCode: string | null;
    city: string | null;
    region: string | null;
    country: string | null;
  };
  geo: { lat: number; lng: number } | null;
  phone: string | null;
  email: string | null;
  bookingEmail: string | null;
  privateEmail: string | null;
  openingHours: ApiOpeningHoursGroup[];
  openingHoursText: string | null;
  capacity: number | null;
  minAge: number | null;
  socials: Partial<Record<SocialNetwork, string>>;
  defaultTicketProvider: TicketProvider | null;
  taxId: string | null;
  registryInfo: string | null;
  priceRange: string | null;
  orgImage: ApiMedia | null;
  socialLinks: { network: SocialNetwork; label: string; url: string }[];
  nav: Record<MenuKey, ApiNavLink[]>;
}

/** backend/src/modules/site/pages.schemas.ts · publicBlockSchema */
export interface ApiBlock {
  key: string | null;
  eyebrow: string | null;
  title: string | null;
  text: string | null;
  paragraphs: string[];
  icon: string | null;
  media: ApiMedia | null;
  href: string | null;
  ctaLabel: string | null;
  lang: string | null;
}

/** backend/src/modules/site/pages.schemas.ts · publicPageSchema */
export interface ApiPage {
  key: PageKey;
  seo: {
    title: string | null;
    description: string | null;
    ogTitle: string | null;
    ogDescription: string | null;
    ogImage: ApiMedia | null;
  };
  hero: {
    eyebrow: string | null;
    title: string | null;
    lead: string | null;
    leadLang: string | null;
    alt: string | null;
  };
  blocks: Record<string, ApiBlock[]>;
}

/** backend/src/modules/site/faq.schemas.ts · publicFaqSchema */
export interface ApiFaq {
  group: FaqGroup;
  question: string;
  answer: string;
}

/** backend/src/modules/site/legal.schemas.ts · publicLegalSummarySchema */
export interface ApiLegalSummary {
  slug: string;
  title: string;
  description: string;
  updatedOn: string;
}

/** backend/src/modules/site/legal.schemas.ts · publicLegalDocSchema */
export interface ApiLegalDoc extends ApiLegalSummary {
  sections: { heading: string; body: string[] }[];
}

/** backend/src/modules/inbox/forms.schemas.ts · formOkSchema */
export interface ApiFormOk {
  ok: true;
  message: string;
}
