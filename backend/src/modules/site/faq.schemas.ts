// Preguntas frecuentes: esquemas de entrada y de salida.
import { z } from "zod";
import { FAQ_GROUPS, zFaqGroup } from "../../domain/lists.ts";
import { zLong, zShort } from "../../lib/text.ts";

const MAX_FAQ_PER_GROUP = 50;

// ─── Entrada ──────────────────────────────────────────────────────────────────────────────────────────────────

export const faqQuerySchema = z.object({
  group: zFaqGroup.optional().describe("Solo las preguntas de este grupo"),
});

export const faqGroupParams = z.object({
  group: z.string().describe(`El grupo. Valores que valen: ${FAQ_GROUPS.join(", ")}; otro da 404`),
});

const faqInputSchema = z.strictObject({
  question: zShort(),
  answer: zLong(),
});
export type FaqInput = z.infer<typeof faqInputSchema>;

export const faqGroupInputSchema = z.strictObject({
  items: z
    .array(faqInputSchema, { error: "Tiene que ser una lista." })
    .max(MAX_FAQ_PER_GROUP, `Como mucho ${MAX_FAQ_PER_GROUP} preguntas.`),
});

// ─── Salida ───────────────────────────────────────────────────────────────────────────────────────────────────

export const publicFaqSchema = z.object({
  group: z.enum(FAQ_GROUPS),
  question: z.string(),
  answer: z.string(),
});
export type PublicFaqOut = z.infer<typeof publicFaqSchema>;

export const adminFaqSchema = z.object({
  id: z.number().int(),
  group: z.enum(FAQ_GROUPS),
  question: z.string(),
  answer: z.string(),
  position: z.number().int(),
});
export type AdminFaqOut = z.infer<typeof adminFaqSchema>;
