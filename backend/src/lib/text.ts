// Las tres clases de texto (plan §5.1) y sus validadores de ENTRADA. Todo texto que entra en el servicio pasa por
// uno de ellos: se normaliza (extremos, saltos de línea, NFC) y se limita, para que lo que cabe hoy en SQLite quepa
// mañana en MySQL. La longitud se mide con `.length`.
import { z } from "zod";

export const TEXT_LIMITS = { short: 191, url: 2048, long: 20_000 } as const;

/** Lo más largo que puede ser un slug. */
const SLUG_MAX_LENGTH = 100;

export const NOT_TEXT = "Tiene que ser texto.";
const EMPTY = "No puede estar vacío.";
const ONE_LINE = "Tiene que ser una sola línea.";
const BAD_URL = "No es una dirección web válida.";
const BAD_HREF = "No es un enlace válido: tiene que ser una dirección http(s), mailto:, tel: o una ruta que empiece por /.";
const BAD_EMAIL = "No es un correo válido.";
const BAD_SLUG = "Solo minúsculas, números y guiones.";
const BAD_USERNAME =
  "De 3 a 32 caracteres: letras sin acento, números, punto, guion o guion bajo, y empieza por letra o número.";
const NOT_PARAGRAPHS = "Tiene que ser una lista de párrafos.";
const EMPTY_PARAGRAPH = "Un párrafo no puede estar vacío.";
const BLANK_LINE_IN_PARAGRAPH = "Un párrafo no puede tener líneas en blanco: sepáralo en dos.";

export const SINGLE_LINE = /^[^\n]*$/;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** Sin «@»: así un nombre de usuario nunca se confunde con un correo. */
const USERNAME = /^[a-z0-9][a-z0-9._-]{2,31}$/;
/** Una línea en blanco: un salto, espacio opcional y otro salto. */
const BLANK_LINE = /\n[^\S\n]*\n/;
/** Lo que no puede aparecer en una dirección: espacios, caracteres de control y barras invertidas. */
const NOT_IN_ADDRESS = /[\s\u0000-\u001f\u007f\\]/;
/** Esquema http(s) y una autoridad no vacía justo después de las dos barras. */
const HTTP_START = /^https?:\/\/[^/?#]/i;
const MAILTO = /^mailto:[^@?]+@[^@?]+(?:\?.*)?$/i;
const TEL = /^tel:\+?[0-9][0-9().-]*$/i;

function characters(count: number): string {
  return `${count} ${count === 1 ? "carácter" : "caracteres"}`;
}

function atMost(count: number): string {
  return `Como mucho ${characters(count)}.`;
}

function atLeast(count: number): string {
  return count <= 1 ? EMPTY : `Como mínimo ${characters(count)}.`;
}

/** Recorta los extremos, convierte `\r\n` y `\r` en `\n` y normaliza a Unicode NFC. */
export function normalizeText(value: string): string {
  return value.replace(/\r\n?/g, "\n").normalize("NFC").trim();
}

/** Recorta a `max` caracteres (191 por defecto) sin partir un carácter en dos. Vacío o ausente, null. */
export function truncateText(value: string | null | undefined, max: number = TEXT_LIMITS.short): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  if (trimmed.length <= max) return trimmed === "" ? null : trimmed;
  const cut = trimmed.slice(0, max);
  // Si el corte cae entre las dos mitades de un par sustituto (un emoji, por ejemplo), la primera sobra.
  const whole = /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut;
  return whole === "" ? null : whole;
}

function isHttpUrl(value: string): boolean {
  if (NOT_IN_ADDRESS.test(value) || !HTTP_START.test(value)) return false;
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") && url.hostname !== "";
  } catch {
    return false;
  }
}

function isHref(value: string): boolean {
  if (NOT_IN_ADDRESS.test(value)) return false;
  if (/^https?:/i.test(value)) return isHttpUrl(value);
  if (/^mailto:/i.test(value)) return MAILTO.test(value);
  if (/^tel:/i.test(value)) return TEL.test(value);
  // Ruta interna. «//otro.sitio» sería una dirección de otro sitio con el esquema de la página.
  return value.startsWith("/") && !value.startsWith("//");
}

/** Una línea (sin `\n`), de `min` (por defecto 1) a `max` (por defecto 191) caracteres. */
export function zShort(options: { min?: number; max?: number } = {}): z.ZodType<string> {
  const { min = 1, max = TEXT_LIMITS.short } = options;
  return z
    .string({ error: NOT_TEXT })
    .overwrite(normalizeText)
    .min(min, { error: atLeast(min), abort: true })
    .max(max, { error: atMost(max), abort: true })
    .regex(SINGLE_LINE, ONE_LINE);
}

/** Varias líneas, de `min` (por defecto 1) a `max` (por defecto 20 000) caracteres. */
export function zLong(options: { min?: number; max?: number } = {}): z.ZodType<string> {
  const { min = 1, max = TEXT_LIMITS.long } = options;
  return z
    .string({ error: NOT_TEXT })
    .overwrite(normalizeText)
    .min(min, { error: atLeast(min), abort: true })
    .max(max, atMost(max));
}

/** URL absoluta `http:` o `https:`, hasta 2048 caracteres. */
export function zUrl(): z.ZodType<string> {
  return z
    .string({ error: NOT_TEXT })
    .overwrite(normalizeText)
    .max(TEXT_LIMITS.url, { error: atMost(TEXT_LIMITS.url), abort: true })
    .refine(isHttpUrl, BAD_URL);
}

/** Enlace de navegación: URL `http(s):`, `mailto:`, `tel:`, o ruta interna que empieza por `/` (admite `#ancla` y `?consulta`). Hasta 2048. */
export function zHref(): z.ZodType<string> {
  return z
    .string({ error: NOT_TEXT })
    .overwrite(normalizeText)
    .max(TEXT_LIMITS.url, { error: atMost(TEXT_LIMITS.url), abort: true })
    .refine(isHref, BAD_HREF);
}

/** Correo: recortado y en minúsculas, hasta 191. `message` es el mensaje cuando no es un correo. */
export function zEmail(message: string = BAD_EMAIL): z.ZodType<string> {
  return z
    .string({ error: message })
    .overwrite((value) => normalizeText(value).toLowerCase())
    .max(TEXT_LIMITS.short, { error: atMost(TEXT_LIMITS.short), abort: true })
    .regex(z.regexes.email, message);
}

/**
 * Nombre de usuario: recortado y en minúsculas; `^[a-z0-9][a-z0-9._-]{2,31}$` (de 3 a 32 caracteres, sin «@»).
 * `message` es el mensaje cuando no vale.
 */
export function zUsername(message: string = BAD_USERNAME): z.ZodType<string> {
  return z
    .string({ error: message })
    .overwrite((value) => normalizeText(value).toLowerCase())
    .regex(USERNAME, message);
}

/** Slug: `^[a-z0-9]+(-[a-z0-9]+)*$`, hasta 100 caracteres. */
export function zSlug(): z.ZodType<string> {
  return z
    .string({ error: NOT_TEXT })
    .overwrite(normalizeText)
    .min(1, { error: EMPTY, abort: true })
    .max(SLUG_MAX_LENGTH, { error: atMost(SLUG_MAX_LENGTH), abort: true })
    .regex(SLUG, BAD_SLUG);
}

/** Un texto vacío tras normalizar cuenta como `null`; lo demás llega intacto al validador. */
function blankToNull(value: unknown): unknown {
  return typeof value === "string" && normalizeText(value) === "" ? null : value;
}

/**
 * Versión opcional de cualquiera de los anteriores. Admite que el campo falte (`undefined`: «no tocar»),
 * `null` o cadena vacía tras normalizar (los dos: «vaciar», y salen como `null`).
 */
export function zNullable<T extends z.ZodType<string>>(schema: T): z.ZodType<string | null | undefined> {
  return z.preprocess(blankToNull, schema.nullable().optional());
}

/** Parte un texto por líneas en blanco. Sin texto, lista vacía. Cada párrafo sale recortado. */
export function toParagraphs(text: string | null | undefined): string[] {
  if (text === null || text === undefined) return [];
  return text
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph !== "");
}

/** Une con una línea en blanco. */
export function fromParagraphs(paragraphs: readonly string[]): string {
  return paragraphs.join("\n\n");
}

/** Lista de párrafos de ENTRADA: cada uno es texto sin líneas en blanco; el total unido no pasa de `max` (20 000). */
export function zParagraphs(options: { maxItems?: number; max?: number } = {}): z.ZodType<string[]> {
  const { maxItems, max = TEXT_LIMITS.long } = options;
  const paragraph = z
    .string({ error: NOT_TEXT })
    .overwrite(normalizeText)
    .min(1, { error: EMPTY_PARAGRAPH, abort: true })
    .refine((value) => !BLANK_LINE.test(value), BLANK_LINE_IN_PARAGRAPH);
  const list = z.array(paragraph, { error: NOT_PARAGRAPHS });
  const limited = maxItems === undefined ? list : list.max(maxItems, `Como mucho ${maxItems} párrafos.`);
  return limited.refine((items) => fromParagraphs(items).length <= max, `Como mucho ${characters(max)} en total.`);
}
