/**
 * Tipos de dominio de la web: lo que reciben las páginas y los componentes, venga el contenido de la API o del
 * contenido local. Solo tipos, sin código: los puede importar cualquier componente, también de cliente.
 */
import type { RamaId } from "@/content/ramas";

export type TicketProvider = "fourvenues" | "dice" | "xceed" | "entradium" | "taquilla";
export type EventStatus = "anunciado" | "ultimas" | "agotado" | "cancelado" | "gratis";
export type EventKind = "club" | "directo" | "showcase";
export type SocialNetwork = "instagram" | "tiktok" | "soundcloud" | "spotify" | "youtube" | "ra";
export type MenuKey = "header" | "footer-noches" | "footer-club" | "footer-legal" | "links";
export type PageKey =
  | "home"
  | "agenda"
  | "galeria"
  | "club"
  | "contacto"
  | "entradas"
  | "propon"
  | "links"
  | "not-found"
  | "global";
export type FaqGroup = "entradas" | "propon";

/** Punto que hay que mantener a la vista al recortar, de 0 a 100 en cada eje. */
export interface Focus {
  x: number;
  y: number;
}

/** Una imagen de contenido con todo lo necesario para pintarla sin saltos y encuadrarla. */
export interface Photo {
  /** URL absoluta (API) o ruta de /public (contenido local). Se usa tal cual. */
  src: string;
  width: number;
  height: number;
  /** "" si no tiene. */
  alt: string;
  focus: Focus;
}

/** El cartel de una noche. Las medidas pueden faltar en el contenido local. */
export interface EventImage {
  src: string;
  alt: string;
  width?: number;
  height?: number;
  focus?: Focus;
}

export interface Artist {
  name: string;
  /** "b2b", "live", "warm up"... se pinta junto al nombre */
  role?: string;
  isHeadliner?: boolean;
  /** Horas «HH:MM» de su turno. Opcionales: sin ellas no se enseña horario. */
  startTime?: string;
  endTime?: string;
  soundcloud?: string;
  instagram?: string;
  artistSlug?: string;
}

/** La sala de una noche, con lo que hace falta para la dirección y el mapa. */
export interface Venue {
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

export interface ClubEvent {
  slug: string;
  title: string;
  /** Frase corta de cartel. Sale en la home y en el OG. */
  tagline?: string;
  kind: EventKind;
  /** Inicio real del evento (apertura de puertas) */
  date: Date;
  /** Hora de cierre, para schema.org endDate */
  endDate: Date;
  room: string;
  venue?: Venue;
  lineup: Artist[];
  genres: string[];
  flyer: EventImage;
  /** Portada del álbum; si no hay, la primera foto; si no, el cartel. */
  cover?: Photo;
  /** Rutas de las fotos del álbum, en orden. Solo en el detalle y en los álbumes. */
  gallery?: string[];
  /** Las mismas fotos, con medidas. Solo en el detalle y en los álbumes. */
  photos?: Photo[];
  /** Cuántas fotos tiene el álbum. Viene siempre, también en los listados. */
  photoCount: number;
  priceFrom?: number;
  ticketUrl?: string;
  ticketProvider?: TicketProvider;
  status: EventStatus;
  minAge: number;
  /** Párrafos. El primero se usa como meta description si no hay tagline. */
  description: string[];
  featured?: boolean;
  /** Rama de marca. Si no se pone, se deduce de `genres` (ver ramas.ts). */
  rama?: RamaId;
}

/** Las fotos de una noche pasada. */
export interface Album {
  event: ClubEvent;
  /** Rutas de las fotos, en orden. */
  photos: string[];
  /** Las mismas fotos, en el mismo orden, con medidas, texto alternativo y foco. */
  images: Photo[];
  /** Portada del álbum, con su foco. Nunca falta: si no hay elegida, la primera foto. */
  cover: Photo;
}

export interface NavLink {
  href: string;
  label: string;
  description?: string;
}

/** Los ajustes del club: NAP para SEO local, redes, horario y menús. */
/**
 * Los ajustes del sitio. Ningún dato del club es obligatorio: uno sin rellenar llega `null` y la web no lo enseña.
 * Solo `name`, `legalName`, `url` y `locale` vienen siempre: si faltan en la API, valen los de la web.
 */
export interface Site {
  name: string;
  legalName: string;
  url: string;
  city: string | null;
  region: string | null;
  country: string | null;
  locale: string;
  tagline: string | null;
  shortDescription: string | null;
  address: {
    street: string | null;
    postalCode: string | null;
    city: string | null;
    region: string | null;
    country: string | null;
  };
  /** El punto del club en el mapa; `null` si no hay coordenadas. */
  geo: { lat: number; lng: number } | null;
  phone: string | null;
  email: string | null;
  bookingEmail: string | null;
  privateEmail: string | null;
  /** Horario de apertura en formato schema.org */
  openingHours: { days: string[]; opens: string; closes: string }[];
  openingHoursText: string | null;
  capacity: number | null;
  minAge: number | null;
  /** La URL de cada red activa. Una red desactivada no está: hay que contar con que falte. */
  socials: Partial<Record<SocialNetwork, string>>;
  /** Las redes activas, en su orden, con su etiqueta. */
  socialLinks: { network: SocialNetwork; label: string; url: string }[];
  defaultTicketProvider: TicketProvider | null;
  taxId: string | null;
  registryInfo: string | null;
  priceRange: string | null;
  /** Imagen del club para buscadores. */
  orgImage: Photo | null;
  /** Los cinco menús, siempre presentes aunque estén vacíos. */
  nav: Record<MenuKey, NavLink[]>;
}

export interface PageBlock {
  key: string | null;
  eyebrow: string | null;
  title: string | null;
  text: string | null;
  /** `text` partido por sus líneas en blanco; vacío si no hay texto. */
  paragraphs: string[];
  icon: string | null;
  media: Photo | null;
  href: string | null;
  ctaLabel: string | null;
  lang: string | null;
}

/** SEO, héroe y bloques de una página. Un campo a `null` significa «la web usa su texto». */
export interface PageContent {
  key: PageKey;
  seo: {
    title: string | null;
    description: string | null;
    ogTitle: string | null;
    ogDescription: string | null;
    ogImage: Photo | null;
  };
  hero: {
    eyebrow: string | null;
    title: string | null;
    lead: string | null;
    leadLang: string | null;
    alt: string | null;
  };
  /** Una lista por grupo. Un grupo que no existe se lee como lista vacía (ver `blocksOf`). */
  blocks: Record<string, PageBlock[]>;
}

/** Los encabezados de una sección (grupo `secciones`). */
export interface SectionText {
  eyebrow: string | null;
  title: string | null;
  text: string | null;
}

export interface FaqItem {
  q: string;
  a: string;
}

export interface LegalSummary {
  slug: string;
  title: string;
  description: string;
  /** Día AAAA-MM-DD. */
  updated: string;
}

export interface LegalDoc extends LegalSummary {
  sections: { heading: string; body: string[] }[];
}
