# Contrato de la capa de datos de la web

Lo que sigue son **nombres, tipos y firmas fijados por la sesión coordinadora**. Quien implementa `src/lib/` los
cumple al pie de la letra; quien escribe páginas los usa tal cual. Lo interno (nombres de ficheros dentro de
`src/lib/api/` y `src/lib/local/`, funciones privadas) es libre.

## 1. Tipos de dominio: `src/lib/types.ts`

Solo tipos, sin código: lo puede importar cualquier componente, también de cliente.
`src/content/events.ts` reexporta los que ya exportaba (`ClubEvent`, `Artist`, `EventStatus`, `EventKind`,
`TicketProvider`) para que los `import type` que hay hoy en las vistas sigan valiendo.

```ts
import type { RamaId } from "@/content/ramas";

export type TicketProvider = "fourvenues" | "dice" | "xceed" | "entradium" | "taquilla";
export type EventStatus = "anunciado" | "ultimas" | "agotado" | "cancelado" | "gratis";
export type EventKind = "club" | "directo" | "showcase";
export type SocialNetwork = "instagram" | "tiktok" | "soundcloud" | "spotify" | "youtube" | "ra";
export type MenuKey = "header" | "footer-noches" | "footer-club" | "footer-legal" | "links";
export type PageKey =
  | "home" | "agenda" | "galeria" | "club" | "contacto" | "entradas" | "propon" | "links" | "not-found" | "global";
export type FaqGroup = "entradas" | "propon";

/** Punto que hay que mantener a la vista al recortar, de 0 a 100 en cada eje. */
export interface Focus { x: number; y: number }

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
  role?: string;
  isHeadliner?: boolean;
  soundcloud?: string;
  instagram?: string;
  artistSlug?: string;
}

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
  tagline?: string;
  kind: EventKind;
  /** Apertura de puertas (instante). */
  date: Date;
  /** Cierre (instante). */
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
  description: string[];
  featured?: boolean;
  rama?: RamaId;
}

export interface Album {
  event: ClubEvent;
  /** Rutas de las fotos, en orden (lo que había hasta ahora). */
  photos: string[];
  /** Las mismas fotos, en el mismo orden, con medidas, texto alternativo y foco. */
  images: Photo[];
  /** Portada del álbum, con su foco. Nunca falta: si no hay elegida, la primera foto. */
  cover: Photo;
}

export interface NavLink { href: string; label: string; description?: string }

export interface Site {
  name: string;
  legalName: string;
  url: string;
  // Ningún dato del club es obligatorio: uno sin rellenar llega null y la web no lo enseña. Solo name, legalName,
  // url y locale vienen siempre (si faltan en la API, valen los de la web).
  city: string | null;
  region: string | null;
  country: string | null;
  locale: string;
  tagline: string | null;
  shortDescription: string | null;
  address: { street: string | null; postalCode: string | null; city: string | null; region: string | null; country: string | null };
  geo: { lat: number; lng: number } | null;
  phone: string | null;
  email: string | null;
  bookingEmail: string | null;
  privateEmail: string | null;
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
  /** Una lista por grupo. Un grupo que no existe se lee como lista vacía (usa `blocksOf`). */
  blocks: Record<string, PageBlock[]>;
}

/** Los encabezados de una sección (grupo `secciones`). */
export interface SectionText { eyebrow: string | null; title: string | null; text: string | null }

export interface FaqItem { q: string; a: string }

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
```

Paso de la API al dominio: `null` en un campo opcional de `ClubEvent` o `Artist` se convierte en campo ausente
(`tagline`, `priceFrom`, `ticketUrl`, `ticketProvider`, `rama`, `venue`, `role`, `soundcloud`, `instagram`,
`artistSlug`); `date` y `endDate` pasan de texto ISO a `Date`; `flyer` nulo (no debería ocurrir en una noche
publicada) se sustituye por `cover` y, si tampoco hay, por `{ src: "/media/brand/hero-poster.jpg", alt: "" }`. En FAQ,
`question` y `answer` pasan a `q` y `a`; en legales, `updatedOn` pasa a `updated`.

## 2. Fachada

Todos estos módulos empiezan por `import "server-only";` salvo `types.ts`, `dates.ts`, `agenda.ts`, `photo.ts` y
`seo.tsx`.

Cada lectura de la fachada va envuelta en `cache` de React: dentro de un mismo render (armazón, página y
metadatos) la misma llamada con los mismos argumentos se hace una sola vez. Hace falta porque el `fetch` de la API
lleva un tiempo máximo (`AbortSignal`), y Next no deduplica las peticiones que llevan señal. Consecuencia: lo que
devuelve la fachada se comparte entre quienes lo piden y **no se modifica** (nada de `sort()` o `push()` sobre el
resultado: se copia antes).

### `src/lib/events.ts` (las mismas funciones de siempre)

```ts
export async function getUpcomingEvents(limit?: number): Promise<ClubEvent[]>;   // GET /events?scope=upcoming
export async function getPastEvents(limit?: number): Promise<ClubEvent[]>;       // GET /events?scope=past
export async function getNextEvent(): Promise<ClubEvent | null>;                 // upcoming, limit 1
export async function getFeaturedEvents(excludeSlug?: string): Promise<ClubEvent[]>;
export async function getEventBySlug(slug: string): Promise<ClubEvent | null>;   // GET /events/:slug · 404 → null
export async function getAllEventSlugs(): Promise<string[]>;                     // GET /events/slugs
/** Todas las noches publicadas, con su última modificación y si ya pasaron: lo que necesita el sitemap. */
export async function getEventIndex(): Promise<{ slug: string; updatedAt: Date | null; isPast: boolean }[]>;  // GET /events/slugs
export async function getEventsByMonth(key: string): Promise<ClubEvent[]>;       // GET /events?month=AAAA-MM
export async function getUpcomingMonths(): Promise<{ key: string; count: number }[]>;  // GET /events/months
export async function getGalleryAlbums(): Promise<Album[]>;                      // GET /albums
export type { ClubEvent, Album };
```

- `getEventsByMonth` con una clave que no es `AAAA-MM` válida devuelve `[]` sin llamar a la API.
- `limit`: la API admite de 1 a 100. Sin `limit`, todas.
- `getEventBySlug` con algo que no tiene forma de slug (`^[a-z0-9]+(-[a-z0-9]+)*# Contrato de la capa de datos de la web

Lo que sigue son **nombres, tipos y firmas fijados por la sesión coordinadora**. Quien implementa `src/lib/` los
cumple al pie de la letra; quien escribe páginas los usa tal cual. Lo interno (nombres de ficheros dentro de
`src/lib/api/` y `src/lib/local/`, funciones privadas) es libre.

## 1. Tipos de dominio: `src/lib/types.ts`

Solo tipos, sin código: lo puede importar cualquier componente, también de cliente.
`src/content/events.ts` reexporta los que ya exportaba (`ClubEvent`, `Artist`, `EventStatus`, `EventKind`,
`TicketProvider`) para que los `import type` que hay hoy en las vistas sigan valiendo.

```ts
import type { RamaId } from "@/content/ramas";

export type TicketProvider = "fourvenues" | "dice" | "xceed" | "entradium" | "taquilla";
export type EventStatus = "anunciado" | "ultimas" | "agotado" | "cancelado" | "gratis";
export type EventKind = "club" | "directo" | "showcase";
export type SocialNetwork = "instagram" | "tiktok" | "soundcloud" | "spotify" | "youtube" | "ra";
export type MenuKey = "header" | "footer-noches" | "footer-club" | "footer-legal" | "links";
export type PageKey =
  | "home" | "agenda" | "galeria" | "club" | "contacto" | "entradas" | "propon" | "links" | "not-found" | "global";
export type FaqGroup = "entradas" | "propon";

/** Punto que hay que mantener a la vista al recortar, de 0 a 100 en cada eje. */
export interface Focus { x: number; y: number }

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
  role?: string;
  isHeadliner?: boolean;
  soundcloud?: string;
  instagram?: string;
  artistSlug?: string;
}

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
  tagline?: string;
  kind: EventKind;
  /** Apertura de puertas (instante). */
  date: Date;
  /** Cierre (instante). */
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
  description: string[];
  featured?: boolean;
  rama?: RamaId;
}

export interface Album {
  event: ClubEvent;
  /** Rutas de las fotos, en orden (lo que había hasta ahora). */
  photos: string[];
  /** Las mismas fotos, en el mismo orden, con medidas, texto alternativo y foco. */
  images: Photo[];
  /** Portada del álbum, con su foco. Nunca falta: si no hay elegida, la primera foto. */
  cover: Photo;
}

export interface NavLink { href: string; label: string; description?: string }

export interface Site {
  name: string;
  legalName: string;
  url: string;
  // Ningún dato del club es obligatorio: uno sin rellenar llega null y la web no lo enseña. Solo name, legalName,
  // url y locale vienen siempre (si faltan en la API, valen los de la web).
  city: string | null;
  region: string | null;
  country: string | null;
  locale: string;
  tagline: string | null;
  shortDescription: string | null;
  address: { street: string | null; postalCode: string | null; city: string | null; region: string | null; country: string | null };
  geo: { lat: number; lng: number } | null;
  phone: string | null;
  email: string | null;
  bookingEmail: string | null;
  privateEmail: string | null;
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
  /** Una lista por grupo. Un grupo que no existe se lee como lista vacía (usa `blocksOf`). */
  blocks: Record<string, PageBlock[]>;
}

/** Los encabezados de una sección (grupo `secciones`). */
export interface SectionText { eyebrow: string | null; title: string | null; text: string | null }

export interface FaqItem { q: string; a: string }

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
```

Paso de la API al dominio: `null` en un campo opcional de `ClubEvent` o `Artist` se convierte en campo ausente
(`tagline`, `priceFrom`, `ticketUrl`, `ticketProvider`, `rama`, `venue`, `role`, `soundcloud`, `instagram`,
`artistSlug`); `date` y `endDate` pasan de texto ISO a `Date`; `flyer` nulo (no debería ocurrir en una noche
publicada) se sustituye por `cover` y, si tampoco hay, por `{ src: "/media/brand/hero-poster.jpg", alt: "" }`. En FAQ,
`question` y `answer` pasan a `q` y `a`; en legales, `updatedOn` pasa a `updated`.

## 2. Fachada

Todos estos módulos empiezan por `import "server-only";` salvo `types.ts`, `dates.ts`, `agenda.ts`, `photo.ts` y
`seo.tsx`.

Cada lectura de la fachada va envuelta en `cache` de React: dentro de un mismo render (armazón, página y
metadatos) la misma llamada con los mismos argumentos se hace una sola vez. Hace falta porque el `fetch` de la API
lleva un tiempo máximo (`AbortSignal`), y Next no deduplica las peticiones que llevan señal. Consecuencia: lo que
devuelve la fachada se comparte entre quienes lo piden y **no se modifica** (nada de `sort()` o `push()` sobre el
resultado: se copia antes).

### `src/lib/events.ts` (las mismas funciones de siempre)

```ts
export async function getUpcomingEvents(limit?: number): Promise<ClubEvent[]>;   // GET /events?scope=upcoming
export async function getPastEvents(limit?: number): Promise<ClubEvent[]>;       // GET /events?scope=past
export async function getNextEvent(): Promise<ClubEvent | null>;                 // upcoming, limit 1
export async function getFeaturedEvents(excludeSlug?: string): Promise<ClubEvent[]>;
export async function getEventBySlug(slug: string): Promise<ClubEvent | null>;   // GET /events/:slug · 404 → null
export async function getAllEventSlugs(): Promise<string[]>;                     // GET /events/slugs
/** Todas las noches publicadas, con su última modificación y si ya pasaron: lo que necesita el sitemap. */
export async function getEventIndex(): Promise<{ slug: string; updatedAt: Date | null; isPast: boolean }[]>;  // GET /events/slugs
export async function getEventsByMonth(key: string): Promise<ClubEvent[]>;       // GET /events?month=AAAA-MM
export async function getUpcomingMonths(): Promise<{ key: string; count: number }[]>;  // GET /events/months
export async function getGalleryAlbums(): Promise<Album[]>;                      // GET /albums
export type { ClubEvent, Album };
```

- `getEventsByMonth` con una clave que no es `AAAA-MM` válida devuelve `[]` sin llamar a la API.
, hasta 100 caracteres) o con un
  nombre reservado de la API (`months`, `slugs`) devuelve `null` sin llamar: la API respondería 400, o una lista, y
  la web enseñaría un error en vez de un 404.
- `getEventIndex`: con el contenido local, `updatedAt` es el cierre de una noche pasada y `null` en una próxima.
- Las reglas de qué es próxima, pasada o álbum las aplica la API (plan §6.1); la fuente local conserva las que
  tenía `src/lib/events.ts`.

### `src/lib/site.ts`

```ts
export async function getSite(): Promise<Site>;      // GET /site
```

### `src/lib/pages.ts`

```ts
export async function getPage(key: PageKey): Promise<PageContent>;   // GET /pages/:key
/** Los bloques de un grupo; [] si el grupo no existe o está vacío. */
export function blocksOf(page: PageContent, group: string): PageBlock[];
/** Los encabezados de la sección `key` (grupo `secciones`); todo null si no está. */
export function sectionOf(page: PageContent, key: string): SectionText;
/**
 * Para un texto que en la web lleva maqueta dentro (un salto de diseño, una palabra resaltada): null si la API no
 * trae nada o trae el mismo texto que la reserva (comparados sin saltos ni espacios repetidos), y entonces se
 * pinta la maqueta de siempre; si devuelve un texto, se pinta ese, liso.
 */
export function customText(value: string | null | undefined, fallback: string): string | null;
```

Con contenido local, `getPage` devuelve la página con todos los campos a `null` y `blocks: {}`: la página pinta sus
textos de reserva.

### `src/lib/faq.ts` y `src/lib/legal.ts`

```ts
export async function getFaq(group: FaqGroup): Promise<FaqItem[]>;        // GET /faq?group=
export async function getLegalDocs(): Promise<LegalSummary[]>;             // GET /legal
export async function getLegalDoc(slug: string): Promise<LegalDoc | null>; // GET /legal/:slug · 404 → null
```

### `src/lib/dates.ts` (servidor y cliente)

Conserva todo lo que exporta hoy, con el mismo resultado visible, pero calculado en `SITE_TZ`:
`shortDate`, `longDate`, `dayNumber`, `monthShort`, `weekdayShort`, `dotDate`, `time`, `monthYear`, `monthKey`,
`relativeLabel`, `isLive`, `isSameDay`, `isToday`. Añade:

```ts
export const SITE_TZ = "Europe/Madrid";   // tiene que coincidir con el SITE_TZ del backend
```

y las funciones que hagan falta para que ningún otro fichero de `src/` importe `date-fns` (sumar días, inicio de
día, de semana o de mes en la zona del sitio, «dd·MM», día de la semana, etc.). Sus nombres los elige quien las
escribe y los entrega en su informe.

### `src/lib/agenda.ts` (servidor y cliente)

Además de lo que ya tenía (`isFree`, `lineupLine`, `priceLabel`, `isThisWeekend`, `filterCounts`):

```ts
export interface Place { name: string; street?: string; postalCode?: string; city?: string; region?: string; country?: string }
/** El sitio de una noche: su sala, si la tiene enlazada, con lo que se sepa de ella; si no, el club. */
export function placeOf(event: Pick<ClubEvent, "venue">, site: Pick<Site, "name" | "address">): Place;
```

Lo usan el JSON-LD de la noche y el `.ics`: Barullo se mueve de sala, y la dirección del club no vale para todas.

### `src/lib/seo.tsx`

```ts
export function abs(path: string, site: Pick<Site, "url">): string;
export function organizationJsonLd(site: Site): object;
export function eventJsonLd(e: ClubEvent, site: Site): object;
export function breadcrumbJsonLd(trail: { name: string; href: string }[], site: Pick<Site, "url">): object;
export function faqJsonLd(items: FaqItem[]): object;
export function itemListJsonLd(events: ClubEvent[], site: Pick<Site, "url">): object;
export function JsonLd(props: { data: object }): JSX.Element;
```

### Imágenes

```ts
// src/lib/photo.ts (vale en servidor y en cliente)
/** `object-position` de CSS a partir del foco: "52% 40%". undefined si no hay foco. */
export function objectPosition(image: { focus?: Focus } | null | undefined): string | undefined;
```

## 3. Cliente de la API: `src/lib/api/`

```ts
export type ApiTag = "events" | "albums" | "site" | "pages" | "faq" | "legal";

export class ApiError extends Error {
  /** Código HTTP; null si no hubo respuesta (red caída, tiempo agotado). */
  readonly status: number | null;
  /** `error.code` de la API (`not_found`, `validation_error`, `rate_limited`…); null si no vino. */
  readonly code: string | null;
  /** `error.fields` de la API, si vino. */
  readonly fields?: Record<string, string[]>;
}

/** ¿Hay API configurada? (BARULLO_API_URL) */
export function apiEnabled(): boolean;
```

- Rutas bajo `<BARULLO_API_URL>/api/v1`. La URL se normaliza quitando barras finales; si no es una URL `http(s)`
  válida, se lanza un error que lo dice, con el nombre de la variable.
- Lecturas: `fetch` con `next: { revalidate, tags }`, cabecera `accept: application/json`, tiempo máximo de 8 s
  (`AbortSignal.timeout`) y **un** reintento tras 300 ms solo si no hubo respuesta o fue un 5xx.
- `revalidate`: 300 s para noches y álbumes; 3600 s para sitio, páginas, FAQ y legales.
- Etiquetas: noches → `events`; álbumes → `albums`; `/site` → `site`; `/pages/*` → `pages`; `/faq` → `faq`;
  `/legal*` → `legal`.
- Un 404 es `null` solo en las funciones que lo dicen arriba; en las demás es un error.
- Cualquier otro fallo lanza `ApiError`. El mensaje nombra la ruta pedida y el origen de la API, y en desarrollo
  recuerda cómo arreglarlo (arrancar el backend, o quitar `BARULLO_API_URL` para usar el contenido local).
- Escrituras (formularios): `POST` con `cache: "no-store"`, mismo tiempo máximo, sin reintento.
- `src/lib/api/types.ts`: las formas de las respuestas, transcritas de los esquemas de salida del backend. Encima de
  cada una, un comentario con el fichero y el esquema del que sale (`backend/src/modules/agenda/events.schemas.ts ·
  eventSummarySchema`), para poder repasarlas si la API cambia. No se valida en ejecución.

## 4. Fuente local: `src/lib/local/`

Adapta `src/content/` a los tipos de dominio. Tiene que dar, pintado, **lo mismo que la web daba antes de conectarla**.

- Noches: `EVENTS` con las reglas que tenía `src/lib/events.ts`. `photos` e `images` salen de `gallery` y de
  `src/content/photo-sizes.json`; `photoCount`, de `gallery`. Texto alternativo de cada foto: `""`.
- Portadas: la tabla `COVERS` de `src/app/galeria/page.tsx` (ruta y encuadre por noche) se copia aquí. `"52% 50%"` es
  `focus: { x: 52, y: 50 }`; sin encuadre, `{ x: 50, y: 50 }`. Una noche que no está en la tabla usa su primera foto.
- Sitio: `SITE`, más `nav` (`header` ← `NAV`; `footer-noches`, `footer-club` y `footer-legal` ← `FOOTER_NAV`, con
  «Créditos de fotos» → `/legal/creditos` al final de `footer-legal`, como hace hoy `Footer.tsx`; `links` ← `ENLACES`
  de `src/app/links/page.tsx`), `socialLinks` (de `socials`, con las etiquetas «Instagram», «TikTok», «SoundCloud»,
  «Spotify», «YouTube», «Resident Advisor»), `taxId: null`, `registryInfo: null`, `priceRange: "€€"` y `orgImage`
  con `/media/fotos/2025-09-05/01.jpg` (lo que hoy pone `seo.tsx`).
- Páginas: todo `null`, sin bloques.
- FAQ: `FAQ_ENTRADAS` → `entradas`; `FAQ_PRIVADOS` → `propon`.
- Legales: `LEGAL_DOCS`.

## 5. Formularios: `src/app/actions.ts`

Tres acciones con la misma firma, `(prev: FormState | null, formData: FormData) => Promise<FormState>`, para usarlas
con `useActionState`: `subscribe`, `sendContact` y `requestBooking`. Se pasan tal cual a `useActionState`, sin
envolverlas en una función de cliente, para que el formulario funcione también sin JavaScript.

- Primero, la validación de zod que ya hay. Si falla, no se llama a la API.
- Con API: `POST /subscribe` (`email`), `/contact` (`nombre`, `email`, `asunto`, `mensaje`), `/booking` (`nombre`,
  `email`, `telefono`, `fecha`, `personas`, `tipo`, `mensaje`), todos con `website` si vino en el formulario.
- Cabecera `x-forwarded-for`: la que recibió Next, tal cual (`(await headers()).get("x-forwarded-for")`); si no hay,
  no se envía.
- Respuestas: 200 → `{ ok: true, message }` con el mensaje de la API. 400 con `error.fields` →
  `{ ok: false, message: "Falta algún dato. Revisa lo marcado y vuelve a enviar.", errors: fields }`. 429 →
  `{ ok: false, message }` con el mensaje de la API. Cualquier otro fallo →
  `{ ok: false, message: "No hemos podido enviarlo. Inténtalo de nuevo en unos minutos o escríbenos a <correo>." }`,
  con `site.email` si se pudo leer.
- Sin API: lo que hacen hoy (validar y registrar en consola).
- En el registro del servidor no se escribe ningún dato personal: ni correo, ni nombre, ni mensaje, ni IP.

## 6. Revalidación: `src/app/api/revalidate/route.ts`

- `POST`. Sin `REVALIDATE_SECRET` en el entorno: 503. Cabecera `x-revalidate-secret` ausente o distinta: 401, con
  comparación en tiempo constante (`crypto.timingSafeEqual` sobre huellas de la misma longitud).
- Cuerpo `{ "tags": [...] }`: lista no vacía de etiquetas conocidas, validada con zod; si no, 400.
- Por cada etiqueta, `revalidateTag(tag, "max")`: la página afectada se sigue sirviendo mientras se regenera en
  segundo plano, y si la regeneración falla (API caída) se queda la versión anterior. Respuesta:
  `{ "revalidated": [...] }`, sin etiquetas repetidas.
- Cualquier otro método: 405 (basta con exportar solo `POST`).
- No escribe el secreto ni el cuerpo en el registro.

## 7. Imágenes remotas: `next.config.ts`

- `images.remotePatterns` se calcula con `BARULLO_API_URL` y `BARULLO_IMAGE_ORIGINS`: para cada origen, protocolo,
  dominio y puerto exactos, y `pathname: "/uploads/**"`. Sin ninguna de las dos, la lista queda vacía.
- Si un origen es de la propia máquina, se permiten `localhost` y `127.0.0.1` con ese puerto (el backend anuncia
  `localhost` aunque se le llame por `127.0.0.1`).
- Si algún origen es de una red privada (esta máquina, una IPv4 privada o del rango de Tailscale, un nombre sin
  puntos como un servicio de Docker, o un dominio de uso interno: `.local`, `.internal`, `.lan`, `.home.arpa`,
  `.ts.net`), se activa `images.dangerouslyAllowLocalIP`, que Next 16 exige para optimizar imágenes de una IP
  local. Con un dominio público no se activa. Una dirección IPv6 distinta de `[::1]` se rechaza con un error.
- Lo demás de `next.config.ts` no se toca.
