// Los marcadores de los textos legales. Un texto guarda `{{site.email}}` (con espacios dentro de las llaves o sin
// ellos) en lugar del dato; la lectura pública lo sustituye por el ajuste vigente y la de administración lo deja tal
// cual. `{{media.credits}}`, como único párrafo de una sección, se convierte en los créditos de las imágenes con
// licencia (eso lo hace la capa de datos de los legales).
import { MEDIA_CREDITS_MARKER, SITE_MARKERS, type SiteMarker } from "./lists.ts";
import { errors } from "../lib/errors.ts";

/** `{{nombre}}`, con espacios opcionales dentro de las llaves. Lo que haya entre las llaves es el nombre. */
const MARKER = /\{\{\s*([^{}]*?)\s*\}\}/g;

/** Lo que vale un marcador del sitio cuando el ajuste está vacío o el sitio aún no tiene ajustes. */
export const PENDING = "[PENDIENTE]";

const CREDITS_ALONE = `{{${MEDIA_CREDITS_MARKER}}} tiene que ir solo en su sección.`;

type SiteMarkerField = (typeof SITE_MARKERS)[SiteMarker];

/** Los ajustes que usan los marcadores, o null si el sitio aún no tiene ajustes. */
export type SiteMarkerValues = { readonly [F in SiteMarkerField]: string | number | null } | null;

function isSiteMarker(name: string): name is SiteMarker {
  return Object.hasOwn(SITE_MARKERS, name);
}

function isKnownMarker(name: string): boolean {
  return isSiteMarker(name) || name === MEDIA_CREDITS_MARKER;
}

/** Los nombres de los marcadores del texto, sin llaves ni espacios, en el orden en que aparecen. */
export function findMarkers(text: string): string[] {
  return Array.from(text.matchAll(MARKER), (match) => match[1] ?? "");
}

/** 400 en `field` con el primer marcador del texto que no es de los admitidos. */
export function assertKnownMarkers(text: string, field: string): void {
  const unknown = findMarkers(text).find((name) => !isKnownMarker(name));
  if (unknown !== undefined) throw errors.field(field, `Marcador desconocido: {{${unknown}}}.`);
}

/** Sustituye los marcadores del sitio por sus valores; uno vacío, por [PENDIENTE]. Los demás marcadores no se tocan. */
export function resolveMarkers(text: string, site: SiteMarkerValues): string {
  return text.replace(MARKER, (marker: string, name: string) => {
    if (!isSiteMarker(name)) return marker;
    const value = site === null ? null : site[SITE_MARKERS[name]];
    const resolved = value === null ? "" : String(value);
    return resolved.trim() === "" ? PENDING : resolved;
  });
}

/** Si el párrafo es solo `{{media.credits}}` (con o sin espacios dentro de las llaves). */
export function isCreditsParagraph(paragraph: string): boolean {
  const markers = Array.from(paragraph.matchAll(MARKER));
  const [only] = markers;
  return markers.length === 1 && only?.[1] === MEDIA_CREDITS_MARKER && only[0] === paragraph.trim();
}

/**
 * Los marcadores de un documento legal: en la descripción y en cada párrafo, solo los admitidos; y
 * `{{media.credits}}`, solo como único párrafo de una sección. 400 en el primer campo que no cumpla
 * (`description`, `sections.1.body.0`).
 */
export function assertLegalMarkers(doc: { description: string; sections: readonly { body: readonly string[] }[] }): void {
  assertKnownMarkers(doc.description, "description");
  if (findMarkers(doc.description).includes(MEDIA_CREDITS_MARKER)) throw errors.field("description", CREDITS_ALONE);
  doc.sections.forEach((section, sectionIndex) => {
    section.body.forEach((paragraph, paragraphIndex) => {
      const field = `sections.${sectionIndex}.body.${paragraphIndex}`;
      assertKnownMarkers(paragraph, field);
      const alone = section.body.length === 1 && isCreditsParagraph(paragraph);
      if (!alone && findMarkers(paragraph).includes(MEDIA_CREDITS_MARKER)) throw errors.field(field, CREDITS_ALONE);
    });
  });
}

/**
 * Una línea de créditos, con el formato de los legales de la web:
 * `<título sin «File:»>. Autoría: <autor o «desconocida»>. Licencia: <licencia>. Fuente: <URL>`.
 * Sin URL, la línea acaba en el punto de la licencia; sin título, el título es `Imagen <id>`.
 */
export function formatCreditLine(media: {
  id: number;
  creditTitle: string | null;
  author: string | null;
  license: string;
  sourceUrl: string | null;
}): string {
  const title = media.creditTitle?.replace(/^File:/, "") || `Imagen ${media.id}`;
  const line = `${title}. Autoría: ${media.author || "desconocida"}. Licencia: ${media.license}.`;
  return media.sourceUrl ? `${line} Fuente: ${media.sourceUrl}` : line;
}
