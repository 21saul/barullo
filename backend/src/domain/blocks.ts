// El registro de bloques de página (plan §9): qué grupos tiene cada página, qué campos usa cada grupo, cuáles son
// obligatorios y cuántos elementos caben. La administración valida contra él y lo publica en GET /admin/meta.
import type { z } from "zod";
import { errors, type FieldErrors } from "../lib/errors.ts";
import { normalizeText, zHref, zLong, zShort, zSlug } from "../lib/text.ts";
import type { PageKey } from "./lists.ts";

export type BlockField = "key" | "eyebrow" | "title" | "text" | "icon" | "mediaId" | "href" | "ctaLabel" | "lang";

export type BlockGroupSpec = {
  description: string; // una frase en castellano: qué es y dónde sale
  fields: readonly BlockField[]; // los campos que admite; cualquier otro tiene que venir vacío
  required: readonly BlockField[]; // subconjunto de fields
  min: number;
  max: number;
  uniqueKey?: boolean; // `key` no se repite dentro del grupo
};

/** Un elemento ya validado: todos los campos presentes; los que no usa el grupo, a null. */
export type BlockData = {
  key: string | null;
  eyebrow: string | null;
  title: string | null;
  text: string | null;
  icon: string | null;
  mediaId: number | null;
  href: string | null;
  ctaLabel: string | null;
  lang: string | null;
};

const BLOCK_FIELDS: readonly BlockField[] = ["key", "eyebrow", "title", "text", "icon", "mediaId", "href", "ctaLabel", "lang"];

function spec(group: BlockGroupSpec): BlockGroupSpec {
  return Object.freeze({ ...group, fields: Object.freeze([...group.fields]), required: Object.freeze([...group.required]) });
}

/** Los encabezados de sección: los tienen las diez páginas. */
const SECCIONES = spec({
  description:
    "Encabezados de las secciones de la página (antetítulo, título y entradilla), cada uno con una clave estable para que la web lo encuentre.",
  fields: ["key", "eyebrow", "title", "text"],
  required: ["key"],
  min: 0,
  max: 20,
  uniqueKey: true,
});

function page(groups: Record<string, BlockGroupSpec>): Readonly<Record<string, BlockGroupSpec>> {
  return Object.freeze({ ...groups, secciones: SECCIONES });
}

export const BLOCK_REGISTRY: Readonly<Record<PageKey, Readonly<Record<string, BlockGroupSpec>>>> = Object.freeze({
  home: page({}),
  agenda: page({}),
  galeria: page({}),
  club: page({
    frase: spec({
      description: "La frase del manifiesto que se enciende al bajar en /club, con la palabra destacada entre asteriscos.",
      fields: ["text", "lang"],
      required: ["text"],
      min: 1,
      max: 1,
    }),
    valores: spec({
      description: "Las ideas de «Lo que nos mueve» en /club: cartas con título y texto.",
      fields: ["title", "text"],
      required: ["title", "text"],
      min: 1,
      max: 6,
    }),
    carrete: spec({
      description: "El carrete de fotos «Así es una noche» en /club: cada foto con su pie.",
      fields: ["mediaId", "title"],
      required: ["mediaId", "title"],
      min: 1,
      max: 12,
    }),
    manifiesto: spec({
      description: "El manifiesto de /club, en gallego tal como lo escribió el colectivo: un texto con sus párrafos.",
      fields: ["text", "lang"],
      required: ["text"],
      min: 1,
      max: 1,
    }),
    puentes: spec({
      description: "Las dos tarjetas con foto del final de /club que llevan a la agenda y a la galería.",
      fields: ["title", "href", "mediaId"],
      required: ["title", "href", "mediaId"],
      min: 2,
      max: 2,
    }),
  }),
  contacto: page({
    vias: spec({
      description:
        "Las vías de contacto de /contacto. Las que van a un correo del sitio dejan vacíos el enlace y su texto: la web pone el correo vigente.",
      fields: ["key", "icon", "title", "text", "href", "ctaLabel"],
      required: ["key", "title", "text"],
      min: 1,
      max: 4,
      uniqueKey: true,
    }),
    asuntos: spec({
      description: "Los asuntos que se pueden elegir en el formulario de contacto.",
      fields: ["title"],
      required: ["title"],
      min: 1,
      max: 10,
    }),
  }),
  entradas: page({
    pasos: spec({
      description: "Los pasos de «Cómo entrar» en /entradas, cada uno con su icono.",
      fields: ["icon", "title", "text"],
      required: ["title", "text"],
      min: 1,
      max: 6,
    }),
  }),
  propon: page({
    formatos: spec({
      description: "Los formatos de noche que se pueden proponer, en las tarjetas de arriba de /eventos-privados.",
      fields: ["icon", "title", "text"],
      required: ["title", "text"],
      min: 1,
      max: 6,
    }),
    pasos: spec({
      description: "Los pasos de «Cómo funciona» en /eventos-privados.",
      fields: ["title", "text"],
      required: ["title", "text"],
      min: 1,
      max: 6,
    }),
    tipos: spec({
      description: "Los tipos de noche que se pueden elegir en el formulario de propuesta.",
      fields: ["title"],
      required: ["title"],
      min: 1,
      max: 10,
    }),
  }),
  links: page({}),
  "not-found": page({}),
  global: page({
    "propon-cta": spec({
      description: "La llamada «¿Tienes una noche en la cabeza?» que invita a proponer una noche, al final de varias páginas.",
      fields: ["title", "text"],
      required: ["title", "text"],
      min: 1,
      max: 1,
    }),
    newsletter: spec({
      description: "El título y la entradilla del bloque del boletín.",
      fields: ["title", "text"],
      required: ["title", "text"],
      min: 1,
      max: 1,
    }),
  }),
});

export function blockGroupSpec(pageKey: PageKey, group: string): BlockGroupSpec | null {
  const groups: Readonly<Record<string, BlockGroupSpec>> | undefined = Object.hasOwn(BLOCK_REGISTRY, pageKey)
    ? BLOCK_REGISTRY[pageKey]
    : undefined;
  if (groups === undefined || !Object.hasOwn(groups, group)) return null;
  return groups[group] ?? null;
}

// ─── Validación ───────────────────────────────────────────────────────────────────────────────────────────────

const NOT_A_LIST = "Tiene que ser una lista.";
const NOT_AN_OBJECT = "Cada elemento tiene que ser un objeto.";
const UNKNOWN_FIELD = "No es un campo de bloque.";
const FIELD_NOT_ADMITTED = "Este grupo no admite este campo: tiene que ir vacío.";
const REQUIRED = "Hace falta este campo.";
const REPEATED_KEY = "Esa clave ya la tiene otro elemento del grupo.";
const BAD_MEDIA_ID = "Tiene que ser el número de una imagen (un entero positivo).";
const BAD_LANG = "Tiene que ser un código de idioma de dos letras minúsculas, como gl o es.";

type TextField = Exclude<BlockField, "mediaId">;
type Checked<T> = { ok: true; value: T } | { ok: false; messages: string[] };

function fromZod(schema: z.ZodType<string>): (value: unknown) => Checked<string> {
  return (value) => {
    const result = schema.safeParse(value);
    return result.success
      ? { ok: true, value: result.data }
      : { ok: false, messages: result.error.issues.map((issue) => issue.message) };
  };
}

/** Las reglas de cada campo de texto: `key` es un slug; `text`, largo; `href`, un enlace; `lang`, dos letras. */
const TEXT_CHECKS: Readonly<Record<TextField, (value: unknown) => Checked<string>>> = {
  key: fromZod(zSlug()),
  eyebrow: fromZod(zShort()),
  title: fromZod(zShort()),
  text: fromZod(zLong()),
  icon: fromZod(zShort()),
  href: fromZod(zHref()),
  ctaLabel: fromZod(zShort()),
  lang: (value) => {
    const lang = typeof value === "string" ? normalizeText(value) : null;
    return lang !== null && /^[a-z]{2}$/.test(lang) ? { ok: true, value: lang } : { ok: false, messages: [BAD_LANG] };
  },
};

/** Que la imagen exista lo comprueba quien guarda. */
function checkMediaId(value: unknown): Checked<number> {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0
    ? { ok: true, value }
    : { ok: false, messages: [BAD_MEDIA_ID] };
}

function isEmpty(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === "string" && normalizeText(value) === "");
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function elements(count: number): string {
  return `${count} ${count === 1 ? "elemento" : "elementos"}`;
}

function countProblem(spec: BlockGroupSpec, count: number): string | null {
  if (count >= spec.min && count <= spec.max) return null;
  if (spec.min === spec.max) return `Tiene que tener ${elements(spec.min)}.`;
  return count < spec.min ? `Como mínimo ${elements(spec.min)}.` : `Como mucho ${elements(spec.max)}.`;
}

function emptyBlock(): BlockData {
  return { key: null, eyebrow: null, title: null, text: null, icon: null, mediaId: null, href: null, ctaLabel: null, lang: null };
}

/**
 * Valida y normaliza la lista entera de un grupo. Lanza AppError `validation_error` con `fields`
 * (`"items"` para el número de elementos; `"items.2.title"` para un campo de un elemento).
 * Lanza `errors.notFound(...)` si la página no tiene ese grupo.
 */
export function validateBlocks(pageKey: PageKey, group: string, items: unknown): BlockData[] {
  const groupSpec = blockGroupSpec(pageKey, group);
  if (groupSpec === null) throw errors.notFound("Esta página no tiene ese grupo de bloques.");
  if (!Array.isArray(items)) throw errors.validation(undefined, { items: [NOT_A_LIST] });

  const fields: FieldErrors = {};
  const report = (path: string, ...messages: string[]): void => {
    (fields[path] ??= []).push(...messages);
  };

  const countMessage = countProblem(groupSpec, items.length);
  if (countMessage !== null) report("items", countMessage);

  const blocks: BlockData[] = [];
  const keysSeen = new Set<string>();
  items.forEach((item: unknown, index) => {
    const at = `items.${index}`;
    if (!isPlainObject(item)) {
      report(at, NOT_AN_OBJECT);
      return;
    }
    for (const name of Object.keys(item)) {
      if (!(BLOCK_FIELDS as readonly string[]).includes(name)) report(`${at}.${name}`, UNKNOWN_FIELD);
    }
    const block = emptyBlock();
    for (const field of BLOCK_FIELDS) {
      const raw = item[field];
      if (!groupSpec.fields.includes(field)) {
        if (!isEmpty(raw)) report(`${at}.${field}`, FIELD_NOT_ADMITTED);
        continue;
      }
      if (isEmpty(raw)) {
        if (groupSpec.required.includes(field)) report(`${at}.${field}`, REQUIRED);
        continue;
      }
      if (field === "mediaId") {
        const checked = checkMediaId(raw);
        if (checked.ok) block.mediaId = checked.value;
        else report(`${at}.${field}`, ...checked.messages);
      } else {
        const checked = TEXT_CHECKS[field](raw);
        if (checked.ok) block[field] = checked.value;
        else report(`${at}.${field}`, ...checked.messages);
      }
    }
    if (groupSpec.uniqueKey && block.key !== null) {
      if (keysSeen.has(block.key)) report(`${at}.key`, REPEATED_KEY);
      keysSeen.add(block.key);
    }
    blocks.push(block);
  });

  if (Object.keys(fields).length > 0) throw errors.validation(undefined, fields);
  return blocks;
}
