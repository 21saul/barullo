// Textos legales: esquemas de entrada y de salida. Los marcadores ({{site.email}}…) se validan en la capa de datos.
import { z } from "zod";
import { zDay } from "../../lib/dates.ts";
import { zParagraphs, zShort, zSlug } from "../../lib/text.ts";

const MAX_SECTIONS = 50;

// ─── Entrada ──────────────────────────────────────────────────────────────────────────────────────────────────

export { idParams as legalIdParams } from "../../lib/schemas.ts";

export const legalSlugParams = z.object({
  slug: z.string().describe("El slug del documento"),
});

const legalSectionInputSchema = z.strictObject({
  heading: zShort(),
  body: zParagraphs().refine((paragraphs) => paragraphs.length > 0, "Hace falta al menos un párrafo."),
});

/** Un documento con todas sus secciones: POST lo crea y PUT lo sustituye entero. */
export const legalDocInputSchema = z.strictObject({
  slug: zSlug(),
  title: zShort(),
  description: zShort(),
  updatedOn: zDay(),
  sections: z
    .array(legalSectionInputSchema, { error: "Tiene que ser una lista de secciones." })
    .min(1, "Hace falta al menos una sección.")
    .max(MAX_SECTIONS, `Como mucho ${MAX_SECTIONS} secciones.`),
});
export type LegalDocInput = z.infer<typeof legalDocInputSchema>;

// ─── Salida ───────────────────────────────────────────────────────────────────────────────────────────────────

const legalSectionSchema = z.object({
  heading: z.string(),
  body: z.array(z.string()).describe("Los párrafos"),
});

const legalSummaryFields = {
  slug: z.string(),
  title: z.string(),
  description: z.string(),
  updatedOn: z.string().describe("Día AAAA-MM-DD"),
};

export const publicLegalSummarySchema = z.object(legalSummaryFields);
export type PublicLegalSummaryOut = z.infer<typeof publicLegalSummarySchema>;

export const publicLegalDocSchema = z.object({ ...legalSummaryFields, sections: z.array(legalSectionSchema) });
export type PublicLegalDocOut = z.infer<typeof publicLegalDocSchema>;

export const adminLegalSummarySchema = z.object({ id: z.number().int(), ...legalSummaryFields });
export type AdminLegalSummaryOut = z.infer<typeof adminLegalSummarySchema>;

export const adminLegalDocSchema = z.object({
  id: z.number().int(),
  ...legalSummaryFields,
  sections: z.array(legalSectionSchema),
});
export type AdminLegalDocOut = z.infer<typeof adminLegalDocSchema>;
