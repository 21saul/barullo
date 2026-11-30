// Lo que la extracción automática no puede importar de la web (constantes que no se exportan, o que viven en
// componentes de React) y se copia aquí a mano, cada una con el fichero (y la constante) de donde sale.
// `npm run verify:content` comprueba que cada literal sigue estando, tal cual, en ese fichero; y los campos de un
// mismo dato (un enlace: etiqueta, dirección y descripción), todos en una misma línea. Sin números de línea: mover
// una línea dentro del fichero no rompe nada.
import type { SocialNetwork } from "../../src/domain/lists.ts";

/** Un sitio de la web: ruta relativa a la raíz del repo y, para leer el informe, la constante donde vive. */
export type SourceRef = { file: string; in?: string };

const LOCAL_SITE = "src/lib/local/site.ts";

/** Los enlaces de /links (LINKS de src/lib/local/site.ts). */
export const ENLACES: readonly { label: string; href: string; description: string; from: SourceRef }[] = [
  { label: "Agenda completa", href: "/agenda", description: "Todas las fechas", from: { file: LOCAL_SITE, in: "LINKS" } },
  { label: "Galería", href: "/galeria", description: "Las fotos de cada noche", from: { file: LOCAL_SITE, in: "LINKS" } },
  { label: "El club", href: "/club", description: "Quiénes somos y residentes", from: { file: LOCAL_SITE, in: "LINKS" } },
  {
    label: "Propón una noche",
    href: "/eventos-privados",
    description: "Colectivos, sellos y artistas",
    from: { file: LOCAL_SITE, in: "LINKS" },
  },
];

/** El enlace que se añade al final del grupo legal del pie (CREDITS). */
export const CREDITS_LINK = { label: "Créditos de fotos", href: "/legal/creditos", from: { file: LOCAL_SITE, in: "CREDITS" } };

/** El nombre de cada red, de SOCIAL_LABELS (las seis). */
export const SOCIAL_LABELS: readonly { network: SocialNetwork; label: string; from: SourceRef }[] = [
  { network: "instagram", label: "Instagram", from: { file: LOCAL_SITE, in: "SOCIAL_LABELS" } },
  { network: "tiktok", label: "TikTok", from: { file: LOCAL_SITE, in: "SOCIAL_LABELS" } },
  { network: "soundcloud", label: "SoundCloud", from: { file: LOCAL_SITE, in: "SOCIAL_LABELS" } },
  { network: "spotify", label: "Spotify", from: { file: LOCAL_SITE, in: "SOCIAL_LABELS" } },
  { network: "youtube", label: "YouTube", from: { file: LOCAL_SITE, in: "SOCIAL_LABELS" } },
  { network: "ra", label: "Resident Advisor", from: { file: LOCAL_SITE, in: "SOCIAL_LABELS" } },
];

/** El rango de precios fijo del JSON-LD del club (`priceRange: "€€"`). */
export const PRICE_RANGE = { value: "€€", from: { file: LOCAL_SITE } };

/** La imagen del club del JSON-LD (`/media/` + la clave), constante ORG_IMAGE. */
export const ORG_IMAGE = { file: "fotos/2025-09-05/01.jpg", from: { file: LOCAL_SITE, in: "ORG_IMAGE" } };

/**
 * Un dato transcrito y dónde tiene que estar. `texts` son sus campos: cada uno tiene que aparecer literal en
 * `from.file`, y todos juntos en una misma línea (la precisión del número de línea, sin su fragilidad).
 */
export type LiteralCheck = { what: string; texts: readonly string[]; from: SourceRef };

/** Todos los datos de este fichero, para el comprobador. */
export function transcribedLiterals(): LiteralCheck[] {
  return [
    ...ENLACES.map((link, index) => ({ what: `ENLACES ${index + 1}`, texts: [link.label, link.href, link.description], from: link.from })),
    { what: "Enlace de créditos", texts: [CREDITS_LINK.label, CREDITS_LINK.href], from: CREDITS_LINK.from },
    ...SOCIAL_LABELS.map(({ network, label, from }) => ({ what: `Nombre de la red ${network}`, texts: [label], from })),
    { what: "priceRange", texts: [`priceRange: "${PRICE_RANGE.value}"`], from: PRICE_RANGE.from },
    { what: "Imagen del club", texts: [`/media/${ORG_IMAGE.file}`], from: ORG_IMAGE.from },
  ];
}
