// Textos legales: lo único de este grupo que habla con Prisma. La lectura pública resuelve los marcadores con los
// ajustes vigentes y convierte la sección `{{media.credits}}` en los créditos de las imágenes; la de administración
// devuelve los textos tal como están guardados.
import type { DbOrTx, LegalSection, Prisma } from "../../db/index.ts";
import type { SITE_MARKERS, SiteMarker } from "../../domain/lists.ts";
import type { Ctx } from "../../lib/context.ts";
import { orConflict, orNotFound } from "../../lib/db-errors.ts";
import { errors } from "../../lib/errors.ts";
import { fromParagraphs, toParagraphs } from "../../lib/text.ts";
import type {
  AdminLegalDocOut,
  AdminLegalSummaryOut,
  LegalDocInput,
  PublicLegalDocOut,
  PublicLegalSummaryOut,
} from "./legal.schemas.ts";
import {
  assertLegalMarkers,
  formatCreditLine,
  isCreditsParagraph,
  resolveMarkers,
  type SiteMarkerValues,
} from "../../domain/markers.ts";
import { SITE_ID } from "./settings.data.ts";

const DOC_NOT_FOUND = "Ese documento no existe.";
const SLUG_TAKEN = "Ya hay un documento con ese slug.";

const docInclude = {
  sections: { orderBy: [{ position: "asc" }, { id: "asc" }] },
} satisfies Prisma.LegalDocInclude;
type DocRow = Prisma.LegalDocGetPayload<{ include: typeof docInclude }>;

/** Los campos de los ajustes que usan los marcadores; ni uno más ni uno menos. */
const siteMarkerSelect = {
  name: true,
  legalName: true,
  taxId: true,
  url: true,
  email: true,
  phone: true,
  street: true,
  postalCode: true,
  city: true,
  region: true,
  minAge: true,
} satisfies Record<(typeof SITE_MARKERS)[SiteMarker], true>;

const summarySelect = {
  id: true,
  slug: true,
  title: true,
  description: true,
  updatedOn: true,
} satisfies Prisma.LegalDocSelect;

async function siteMarkerValues(db: DbOrTx): Promise<SiteMarkerValues> {
  return db.siteSettings.findUnique({ where: { id: SITE_ID }, select: siteMarkerSelect });
}

/** Una línea por cada imagen con licencia, por id. */
async function creditLines(db: DbOrTx): Promise<string[]> {
  const rows = await db.media.findMany({
    where: { license: { not: null } },
    select: { id: true, creditTitle: true, author: true, license: true, sourceUrl: true },
    orderBy: { id: "asc" },
  });
  return rows.flatMap((row) =>
    row.license === null || row.license.trim() === "" ? [] : [formatCreditLine({ ...row, license: row.license })],
  );
}

function sectionsOf(rows: readonly LegalSection[]): { heading: string; body: string[] }[] {
  return rows.map((section) => ({ heading: section.heading, body: toParagraphs(section.body) }));
}

function toAdminDoc(row: DocRow): AdminLegalDocOut {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    updatedOn: row.updatedOn,
    sections: sectionsOf(row.sections),
  };
}

function sectionsData(input: LegalDocInput): { heading: string; body: string; position: number }[] {
  return input.sections.map((section, position) => ({
    heading: section.heading,
    body: fromParagraphs(section.body),
    position,
  }));
}

// ─── Lectura pública ──────────────────────────────────────────────────────────────────────────────────────────

/** Los documentos por id (el orden en que se crearon), con los marcadores de la descripción resueltos. */
export async function listPublicLegal(ctx: Ctx): Promise<PublicLegalSummaryOut[]> {
  const rows = await ctx.db.legalDoc.findMany({ select: summarySelect, orderBy: { id: "asc" } });
  const site = await siteMarkerValues(ctx.db);
  return rows.map((row) => ({
    slug: row.slug,
    title: row.title,
    description: resolveMarkers(row.description, site),
    updatedOn: row.updatedOn,
  }));
}

/**
 * Un documento resuelto: marcadores del sitio sustituidos en la descripción y en los párrafos, y cada sección
 * `{{media.credits}}` convertida en un párrafo por imagen con licencia (o fuera, si no hay ninguna).
 */
export async function getPublicLegal(ctx: Ctx, slug: string): Promise<PublicLegalDocOut> {
  const row = await ctx.db.legalDoc.findUnique({ where: { slug }, include: docInclude });
  if (row === null) throw errors.notFound(DOC_NOT_FOUND);
  const site = await siteMarkerValues(ctx.db);
  let credits: string[] | null = null;
  const sections: { heading: string; body: string[] }[] = [];
  for (const section of sectionsOf(row.sections)) {
    const [first] = section.body;
    if (section.body.length === 1 && first !== undefined && isCreditsParagraph(first)) {
      credits ??= await creditLines(ctx.db);
      if (credits.length > 0) sections.push({ heading: section.heading, body: credits });
    } else {
      sections.push({ heading: section.heading, body: section.body.map((paragraph) => resolveMarkers(paragraph, site)) });
    }
  }
  return {
    slug: row.slug,
    title: row.title,
    description: resolveMarkers(row.description, site),
    updatedOn: row.updatedOn,
    sections,
  };
}

// ─── Administración ───────────────────────────────────────────────────────────────────────────────────────────

export async function listAdminLegal(ctx: Ctx): Promise<AdminLegalSummaryOut[]> {
  const rows = await ctx.db.legalDoc.findMany({ select: summarySelect, orderBy: { id: "asc" } });
  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    updatedOn: row.updatedOn,
  }));
}

export async function getAdminLegal(ctx: Ctx, id: number): Promise<AdminLegalDocOut> {
  const row = await ctx.db.legalDoc.findUnique({ where: { id }, include: docInclude });
  if (row === null) throw errors.notFound(DOC_NOT_FOUND);
  return toAdminDoc(row);
}

/** Crea un documento con sus secciones. Slug repetido: 409. Marcador desconocido o mal puesto: 400. */
export async function createLegal(ctx: Ctx, input: LegalDocInput): Promise<AdminLegalDocOut> {
  assertLegalMarkers(input);
  const row = await orConflict(SLUG_TAKEN, () =>
    ctx.db.legalDoc.create({
      data: {
        slug: input.slug,
        title: input.title,
        description: input.description,
        updatedOn: input.updatedOn,
        sections: { create: sectionsData(input) },
      },
      include: docInclude,
    }),
  );
  return toAdminDoc(row);
}

/** Sustituye el documento y todas sus secciones, en una transacción. No existe: 404. Slug de otro: 409. */
export async function replaceLegal(ctx: Ctx, id: number, input: LegalDocInput): Promise<AdminLegalDocOut> {
  assertLegalMarkers(input);
  const row = await orConflict(SLUG_TAKEN, () =>
    ctx.db.$transaction(async (tx) => {
      if ((await tx.legalDoc.count({ where: { id } })) === 0) throw errors.notFound(DOC_NOT_FOUND);
      if ((await tx.legalDoc.count({ where: { slug: input.slug, id: { not: id } } })) > 0) {
        throw errors.conflict(SLUG_TAKEN);
      }
      await tx.legalSection.deleteMany({ where: { docId: id } });
      return tx.legalDoc.update({
        where: { id },
        data: {
          slug: input.slug,
          title: input.title,
          description: input.description,
          updatedOn: input.updatedOn,
          sections: { create: sectionsData(input) },
        },
        include: docInclude,
      });
    }),
  );
  return toAdminDoc(row);
}

/** Borra el documento y sus secciones. No existe: 404. */
export async function deleteLegal(ctx: Ctx, id: number): Promise<void> {
  await orNotFound(DOC_NOT_FOUND, () => ctx.db.legalDoc.delete({ where: { id } }));
}
