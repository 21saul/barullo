// Páginas y bloques. El conjunto de páginas es fijo (PAGE_KEYS): una clave conocida vale aunque su fila no exista
// todavía (es una página vacía, y la primera escritura crea la fila); una desconocida da 404.
import type { Page, Prisma, Tx } from "../../db/index.ts";
import { BLOCK_REGISTRY, validateBlocks, type BlockData } from "../../domain/blocks.ts";
import { isOneOf, PAGE_KEYS, type PageKey } from "../../domain/lists.ts";
import type { Ctx } from "../../lib/context.ts";
import { errors, type FieldErrors } from "../../lib/errors.ts";
import { mediaSelect, serializeMediaOrNull, type MediaRow } from "../../lib/media.ts";
import { missingMediaIds } from "../../lib/shared.data.ts";
import { toParagraphs } from "../../lib/text.ts";
import type {
  AdminBlockOut,
  AdminPageOut,
  AdminPageSummaryOut,
  PagePatch,
  PublicBlockOut,
  PublicPageOut,
} from "./pages.schemas.ts";
import { assertMediaExists, MEDIA_NOT_FOUND } from "./settings.data.ts";

const PAGE_NOT_FOUND = "Esa página no existe.";

const blockInclude = { media: { select: mediaSelect } } satisfies Prisma.PageBlockInclude;
type BlockRow = Prisma.PageBlockGetPayload<{ include: typeof blockInclude }>;

const pageInclude = {
  ogImage: { select: mediaSelect },
  blocks: { include: blockInclude, orderBy: [{ position: "asc" }, { id: "asc" }] },
} satisfies Prisma.PageInclude;
type PageRow = Prisma.PageGetPayload<{ include: typeof pageInclude }>;

/** Lo que hace falta de una página para sus campos planos. */
type PageFieldsRow = Page & { ogImage: MediaRow | null };

/** La clave de la URL, si es una de las diez páginas; si no, 404. */
function pageKeyOf(value: string): PageKey {
  if (!isOneOf(PAGE_KEYS, value)) throw errors.notFound(PAGE_NOT_FOUND);
  return value;
}

/** Los grupos que el registro define para la página, en su orden. */
function groupsOf(key: PageKey): string[] {
  return Object.keys(BLOCK_REGISTRY[key]);
}

/** Una lista por cada grupo del registro (aunque esté vacía); los bloques de un grupo que la página no tiene no salen. */
function blocksByGroup<T>(key: PageKey, rows: readonly BlockRow[], serialize: (row: BlockRow) => T): Record<string, T[]> {
  return Object.fromEntries(groupsOf(key).map((group) => [group, rows.filter((row) => row.group === group).map(serialize)]));
}

function toPublicBlock(row: BlockRow, publicBaseUrl: string): PublicBlockOut {
  return {
    key: row.key,
    eyebrow: row.eyebrow,
    title: row.title,
    text: row.text,
    paragraphs: toParagraphs(row.text),
    icon: row.icon,
    media: serializeMediaOrNull(row.media, publicBaseUrl),
    href: row.href,
    ctaLabel: row.ctaLabel,
    lang: row.lang,
  };
}

function toAdminBlock(row: BlockRow, publicBaseUrl: string): AdminBlockOut {
  return {
    id: row.id,
    position: row.position,
    key: row.key,
    eyebrow: row.eyebrow,
    title: row.title,
    text: row.text,
    icon: row.icon,
    mediaId: row.mediaId,
    href: row.href,
    ctaLabel: row.ctaLabel,
    lang: row.lang,
    media: serializeMediaOrNull(row.media, publicBaseUrl),
  };
}

/** Los campos planos; sin fila, todos vacíos. */
function pageFieldsOf(key: PageKey, row: PageFieldsRow | null, publicBaseUrl: string): Omit<AdminPageOut, "blocks"> {
  return {
    key,
    seoTitle: row?.seoTitle ?? null,
    seoDescription: row?.seoDescription ?? null,
    ogTitle: row?.ogTitle ?? null,
    ogDescription: row?.ogDescription ?? null,
    ogImageId: row?.ogImageId ?? null,
    ogImage: serializeMediaOrNull(row?.ogImage, publicBaseUrl),
    heroEyebrow: row?.heroEyebrow ?? null,
    heroTitle: row?.heroTitle ?? null,
    heroLead: row?.heroLead ?? null,
    heroLeadLang: row?.heroLeadLang ?? null,
    heroAlt: row?.heroAlt ?? null,
    updatedAt: row === null ? null : row.updatedAt.toISOString(),
  };
}

function toAdminPage(key: PageKey, row: PageRow | null, publicBaseUrl: string): AdminPageOut {
  return {
    ...pageFieldsOf(key, row, publicBaseUrl),
    blocks: blocksByGroup(key, row?.blocks ?? [], (block) => toAdminBlock(block, publicBaseUrl)),
  };
}

// ─── Lectura pública ──────────────────────────────────────────────────────────────────────────────────────────

export async function getPublicPage(ctx: Ctx, keyParam: string): Promise<PublicPageOut> {
  const key = pageKeyOf(keyParam);
  const row = await ctx.db.page.findUnique({ where: { key }, include: pageInclude });
  const publicBaseUrl = ctx.config.publicBaseUrl;
  return {
    key,
    seo: {
      title: row?.seoTitle ?? null,
      description: row?.seoDescription ?? null,
      ogTitle: row?.ogTitle ?? null,
      ogDescription: row?.ogDescription ?? null,
      ogImage: serializeMediaOrNull(row?.ogImage, publicBaseUrl),
    },
    hero: {
      eyebrow: row?.heroEyebrow ?? null,
      title: row?.heroTitle ?? null,
      lead: row?.heroLead ?? null,
      leadLang: row?.heroLeadLang ?? null,
      alt: row?.heroAlt ?? null,
    },
    blocks: blocksByGroup(key, row?.blocks ?? [], (block) => toPublicBlock(block, publicBaseUrl)),
  };
}

// ─── Administración ───────────────────────────────────────────────────────────────────────────────────────────

/** Las diez páginas, en el orden de PAGE_KEYS, con sus campos y cuántos bloques tiene cada grupo del registro. */
export async function listAdminPages(ctx: Ctx): Promise<AdminPageSummaryOut[]> {
  const [rows, counts] = await Promise.all([
    ctx.db.page.findMany({ include: { ogImage: { select: mediaSelect } }, orderBy: [{ key: "asc" }, { id: "asc" }] }),
    ctx.db.pageBlock.groupBy({ by: ["pageId", "group"], _count: { _all: true }, orderBy: [{ pageId: "asc" }, { group: "asc" }] }),
  ]);
  const countOf = new Map(counts.map((count) => [`${count.pageId}/${count.group}`, count._count._all]));
  return PAGE_KEYS.map((key) => {
    const row = rows.find((candidate) => candidate.key === key) ?? null;
    return {
      ...pageFieldsOf(key, row, ctx.config.publicBaseUrl),
      groups: groupsOf(key).map((group) => ({
        group,
        count: row === null ? 0 : (countOf.get(`${row.id}/${group}`) ?? 0),
      })),
    };
  });
}

export async function getAdminPage(ctx: Ctx, keyParam: string): Promise<AdminPageOut> {
  const key = pageKeyOf(keyParam);
  const row = await ctx.db.page.findUnique({ where: { key }, include: pageInclude });
  return toAdminPage(key, row, ctx.config.publicBaseUrl);
}

/** Cambia los campos que llegan (undefined: no tocar; null: vaciar). Crea la fila si la página aún no la tenía. */
export async function patchPage(ctx: Ctx, keyParam: string, input: PagePatch): Promise<AdminPageOut> {
  const key = pageKeyOf(keyParam);
  const fields = {
    seoTitle: input.seoTitle,
    seoDescription: input.seoDescription,
    ogTitle: input.ogTitle,
    ogDescription: input.ogDescription,
    ogImageId: input.ogImageId,
    heroEyebrow: input.heroEyebrow,
    heroTitle: input.heroTitle,
    heroLead: input.heroLead,
    heroLeadLang: input.heroLeadLang,
    heroAlt: input.heroAlt,
  };
  const row = await ctx.db.$transaction(async (tx) => {
    if (typeof fields.ogImageId === "number") await assertMediaExists(tx, fields.ogImageId, "ogImageId");
    const existing = await tx.page.findUnique({ where: { key }, select: { id: true } });
    return existing === null
      ? tx.page.create({ data: { key, ...fields }, include: pageInclude })
      : tx.page.update({ where: { id: existing.id }, data: fields, include: pageInclude });
  });
  return toAdminPage(key, row, ctx.config.publicBaseUrl);
}

/** 400 en `items.<n>.mediaId` por cada bloque cuya imagen no existe. */
async function assertBlockMediaExists(tx: Tx, blocks: readonly BlockData[]): Promise<void> {
  const missing = await missingMediaIds(tx, blocks.flatMap((block) => (block.mediaId === null ? [] : [block.mediaId])));
  const fields: FieldErrors = {};
  blocks.forEach((block, index) => {
    if (block.mediaId !== null && missing.has(block.mediaId)) fields[`items.${index}.mediaId`] = [MEDIA_NOT_FOUND];
  });
  if (Object.keys(fields).length > 0) throw errors.validation(undefined, fields);
}

/**
 * Sustituye un grupo de bloques entero. Valida contra el registro (404 si la página no tiene el grupo; 400 con la
 * ruta de cada campo) y, dentro de la transacción y antes de escribir, que cada imagen exista: si algo falla, no
 * cambia nada. Devuelve los bloques guardados, en orden.
 */
export async function replaceBlocks(ctx: Ctx, keyParam: string, group: string, items: unknown): Promise<AdminBlockOut[]> {
  const key = pageKeyOf(keyParam);
  const blocks = validateBlocks(key, group, items);
  const rows = await ctx.db.$transaction(async (tx) => {
    await assertBlockMediaExists(tx, blocks);
    const page =
      (await tx.page.findUnique({ where: { key }, select: { id: true } })) ??
      (await tx.page.create({ data: { key }, select: { id: true } }));
    await tx.pageBlock.deleteMany({ where: { pageId: page.id, group } });
    if (blocks.length > 0) {
      await tx.pageBlock.createMany({
        data: blocks.map((block, position) => ({
          pageId: page.id,
          group,
          position,
          key: block.key,
          eyebrow: block.eyebrow,
          title: block.title,
          text: block.text,
          icon: block.icon,
          mediaId: block.mediaId,
          href: block.href,
          ctaLabel: block.ctaLabel,
          lang: block.lang,
        })),
      });
    }
    return tx.pageBlock.findMany({
      where: { pageId: page.id, group },
      include: blockInclude,
      orderBy: [{ position: "asc" }, { id: "asc" }],
    });
  });
  return rows.map((row) => toAdminBlock(row, ctx.config.publicBaseUrl));
}
