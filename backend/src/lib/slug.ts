// Slugs: claves de URL en minúsculas ASCII, números y guiones (las únicas que admite zSlug).

const DEFAULT_MAX_LENGTH = 80;
/** Cuántos sufijos se prueban antes de rendirse: con más, algo va mal en quien comprueba. */
const MAX_ATTEMPTS = 10_000;

/** Letras latinas que no se descomponen en letra y acento, con su equivalente ASCII. */
const LATIN_LETTERS: Readonly<Record<string, string>> = {
  ß: "ss",
  æ: "ae",
  œ: "oe",
  ø: "o",
  ł: "l",
  đ: "d",
  ð: "d",
  þ: "th",
  ı: "i",
};

/**
 * Sin acentos, en minúsculas, lo que no sea letra o número pasa a guion, sin guiones repetidos ni en los extremos,
 * recortado a `maxLength` (por defecto 80) sin dejar guion final. Puede devolver "".
 */
export function slugify(text: string, maxLength: number = DEFAULT_MAX_LENGTH): string {
  if (!Number.isInteger(maxLength) || maxLength < 1) {
    throw new RangeError("slugify: maxLength tiene que ser un entero mayor que 0.");
  }
  const slug = text
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[ßæœøłđðþı]/g, (letter) => LATIN_LETTERS[letter] ?? "-")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug.slice(0, maxLength).replace(/-+$/, "");
}

/** Devuelve `base` si está libre; si no, `base-2`, `base-3`… */
export async function uniqueSlug(base: string, isTaken: (slug: string) => Promise<boolean>): Promise<string> {
  if (base === "") throw new RangeError("uniqueSlug necesita una base que no esté vacía.");
  if (!(await isTaken(base))) return base;
  for (let suffix = 2; suffix <= MAX_ATTEMPTS; suffix++) {
    const candidate = `${base}-${suffix}`;
    if (!(await isTaken(candidate))) return candidate;
  }
  throw new Error(`No hay ningún slug libre para «${base}» tras ${MAX_ATTEMPTS} intentos.`);
}
