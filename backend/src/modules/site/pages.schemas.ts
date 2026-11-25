// Páginas y bloques: esquemas de entrada y de salida. La validación fina de los bloques no está aquí: es la del
// registro de bloques (src/domain/blocks.ts), que se aplica en la capa de datos.
import { z } from "zod";
import { PAGE_KEYS } from "../../domain/lists.ts";
import { mediaSchema } from "../../lib/media.ts";
import { zLong, zNullable, zShort } from "../../lib/text.ts";
import { zMediaIdOrNull } from "./settings.schemas.ts";

const BAD_LANG = "Tiene que ser un código de idioma de dos letras minúsculas, como gl o es.";
const NOT_A_LIST = "Tiene que ser una lista.";
const NOT_AN_OBJECT = "Cada elemento tiene que ser un objeto.";

// ─── Entrada ──────────────────────────────────────────────────────────────────────────────────────────────────

export const pageKeyParams = z.object({
  key: z.string().describe(`La clave de la página. Valores que valen: ${PAGE_KEYS.join(", ")}; otra da 404`),
});

export const blockGroupParams = pageKeyParams.extend({
  group: z.string().describe("Un grupo de bloques de esa página (el registro está en GET /admin/meta)"),
});

/** PATCH /admin/pages/:key: solo cambia lo que llega; null o vacío lo vacía. */
export const pagePatchSchema = z.strictObject({
  seoTitle: zNullable(zShort()),
  seoDescription: zNullable(zLong()),
  ogTitle: zNullable(zShort()),
  ogDescription: zNullable(zLong()),
  ogImageId: zMediaIdOrNull(),
  heroEyebrow: zNullable(zShort()),
  heroTitle: zNullable(zShort()),
  heroLead: zNullable(zLong()),
  heroLeadLang: zNullable(zShort().refine((value) => /^[a-z]{2}$/.test(value), BAD_LANG)),
  heroAlt: zNullable(zShort()),
});
export type PagePatch = z.infer<typeof pagePatchSchema>;

/** PUT /admin/pages/:key/blocks/:group: una lista de objetos; cada uno se valida contra el registro. */
export const blocksInputSchema = z.strictObject({
  items: z
    .array(z.record(z.string(), z.unknown(), { error: NOT_AN_OBJECT }), { error: NOT_A_LIST })
    .describe(
      "Los bloques del grupo, en orden. Cada uno admite solo key, eyebrow, title, text, icon, mediaId, href, ctaLabel y lang",
    ),
});

// ─── Salida ───────────────────────────────────────────────────────────────────────────────────────────────────

const publicBlockSchema = z.object({
  key: z.string().nullable(),
  eyebrow: z.string().nullable(),
  title: z.string().nullable(),
  text: z.string().nullable(),
  paragraphs: z.array(z.string()).describe("El texto partido por sus líneas en blanco; vacío si no hay texto"),
  icon: z.string().nullable(),
  media: mediaSchema.nullable(),
  href: z.string().nullable(),
  ctaLabel: z.string().nullable(),
  lang: z.string().nullable(),
});
export type PublicBlockOut = z.infer<typeof publicBlockSchema>;

/** GET /pages/:key. Un campo vacío es null: la web usa su texto calculado. */
export const publicPageSchema = z.object({
  key: z.enum(PAGE_KEYS),
  seo: z.object({
    title: z.string().nullable(),
    description: z.string().nullable(),
    ogTitle: z.string().nullable().describe("Título para redes; null: el de buscadores"),
    ogDescription: z.string().nullable().describe("Descripción para redes; null: la de buscadores"),
    ogImage: mediaSchema.nullable(),
  }),
  hero: z.object({
    eyebrow: z.string().nullable(),
    title: z.string().nullable(),
    lead: z.string().nullable(),
    leadLang: z.string().nullable(),
    alt: z.string().nullable(),
  }),
  blocks: z
    .record(z.string(), z.array(publicBlockSchema))
    .describe("Una lista por cada grupo que el registro define para la página, aunque esté vacía, en su orden"),
});
export type PublicPageOut = z.infer<typeof publicPageSchema>;

export const adminBlockSchema = z.object({
  id: z.number().int(),
  position: z.number().int(),
  key: z.string().nullable(),
  eyebrow: z.string().nullable(),
  title: z.string().nullable(),
  text: z.string().nullable(),
  icon: z.string().nullable(),
  mediaId: z.number().int().nullable(),
  href: z.string().nullable(),
  ctaLabel: z.string().nullable(),
  lang: z.string().nullable(),
  media: mediaSchema.nullable().describe("La imagen de mediaId, desplegada"),
});
export type AdminBlockOut = z.infer<typeof adminBlockSchema>;

/** Los campos planos de una página, con la imagen para redes desplegada. */
const pageFields = {
  key: z.enum(PAGE_KEYS),
  seoTitle: z.string().nullable(),
  seoDescription: z.string().nullable(),
  ogTitle: z.string().nullable(),
  ogDescription: z.string().nullable(),
  ogImageId: z.number().int().nullable(),
  ogImage: mediaSchema.nullable(),
  heroEyebrow: z.string().nullable(),
  heroTitle: z.string().nullable(),
  heroLead: z.string().nullable(),
  heroLeadLang: z.string().nullable(),
  heroAlt: z.string().nullable(),
  updatedAt: z
    .string()
    .nullable()
    .describe(
      "Instante ISO en UTC de la última escritura de la página (sustituir sus bloques no lo cambia); null si nunca se ha guardado",
    ),
};

export const adminPageSchema = z.object({
  ...pageFields,
  blocks: z
    .record(z.string(), z.array(adminBlockSchema))
    .describe("Una lista por cada grupo que el registro define para la página, aunque esté vacía, en su orden"),
});
export type AdminPageOut = z.infer<typeof adminPageSchema>;

export const adminPageSummarySchema = z.object({
  ...pageFields,
  groups: z
    .array(z.object({ group: z.string(), count: z.number().int() }))
    .describe("Los grupos que el registro define para la página, con cuántos bloques tiene guardados cada uno"),
});
export type AdminPageSummaryOut = z.infer<typeof adminPageSummarySchema>;
