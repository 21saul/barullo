import "server-only";

import { cache } from "react";
import { apiEnabled } from "@/lib/api/client";
import * as api from "@/lib/api/source";
import * as local from "@/lib/local/content";
import type { PageBlock, PageContent, PageKey, SectionText } from "@/lib/types";

/** SEO, héroe y bloques de una página. Un campo a null significa «la web usa su texto». Una sola lectura por render. */
export const getPage = cache(async (key: PageKey): Promise<PageContent> => {
  return apiEnabled() ? api.page(key) : local.page(key);
});

/** Los bloques de un grupo; [] si el grupo no existe o está vacío. */
export function blocksOf(page: PageContent, group: string): PageBlock[] {
  return page.blocks[group] ?? [];
}

/** Los encabezados de la sección `key` (grupo `secciones`); todo null si no está. */
export function sectionOf(page: PageContent, key: string): SectionText {
  const block = blocksOf(page, "secciones").find((b) => b.key === key);
  return { eyebrow: block?.eyebrow ?? null, title: block?.title ?? null, text: block?.text ?? null };
}

const squash = (text: string) => text.replace(/\s+/g, " ").trim();

/**
 * Para un texto que en la web lleva maqueta dentro (un salto de línea de diseño, una palabra resaltada).
 * Devuelve null si la API no trae nada o trae el mismo texto que la reserva, comparados sin saltos ni espacios
 * repetidos: entonces se pinta la maqueta de siempre. Si devuelve un texto, alguien lo ha cambiado: se pinta ese, liso.
 */
export function customText(value: string | null | undefined, fallback: string): string | null {
  if (value === null || value === undefined) return null;
  return squash(value) === squash(fallback) ? null : value;
}
