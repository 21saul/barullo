// Preguntas frecuentes: lo único de este grupo que habla con Prisma. Salen por grupo (en el orden de FAQ_GROUPS) y,
// dentro de cada grupo, por posición.
import type { Faq } from "../../db/index.ts";
import { FAQ_GROUPS, isOneOf, type FaqGroup } from "../../domain/lists.ts";
import type { Ctx } from "../../lib/context.ts";
import { errors } from "../../lib/errors.ts";
import type { AdminFaqOut, FaqInput, PublicFaqOut } from "./faq.schemas.ts";

const GROUP_NOT_FOUND = "Ese grupo de preguntas no existe.";

/** Cada fila con su grupo ya con tipo: primero las del primer grupo de FAQ_GROUPS, y así; dentro, en el orden recibido. */
function inGroupOrder(rows: readonly Faq[], groups: readonly FaqGroup[]): { group: FaqGroup; row: Faq }[] {
  return groups.flatMap((group) => rows.filter((row) => row.group === group).map((row) => ({ group, row })));
}

function toAdminFaq(group: FaqGroup, row: Faq): AdminFaqOut {
  return { id: row.id, group, question: row.question, answer: row.answer, position: row.position };
}

/** Las preguntas públicas, de todos los grupos o de uno. */
export async function listPublicFaq(ctx: Ctx, group?: FaqGroup): Promise<PublicFaqOut[]> {
  const groups = group === undefined ? FAQ_GROUPS : [group];
  const rows = await ctx.db.faq.findMany({
    where: { group: { in: [...groups] } },
    orderBy: [{ position: "asc" }, { id: "asc" }],
  });
  return inGroupOrder(rows, groups).map(({ group: rowGroup, row }) => ({
    group: rowGroup,
    question: row.question,
    answer: row.answer,
  }));
}

export async function listAdminFaq(ctx: Ctx): Promise<AdminFaqOut[]> {
  const rows = await ctx.db.faq.findMany({
    where: { group: { in: [...FAQ_GROUPS] } },
    orderBy: [{ position: "asc" }, { id: "asc" }],
  });
  return inGroupOrder(rows, FAQ_GROUPS).map(({ group, row }) => toAdminFaq(group, row));
}

/** Sustituye un grupo entero, en una transacción, con `position` en el orden recibido. Grupo desconocido: 404. */
export async function replaceFaqGroup(ctx: Ctx, groupName: string, items: readonly FaqInput[]): Promise<AdminFaqOut[]> {
  if (!isOneOf(FAQ_GROUPS, groupName)) throw errors.notFound(GROUP_NOT_FOUND);
  const group = groupName;
  const rows = await ctx.db.$transaction(async (tx) => {
    await tx.faq.deleteMany({ where: { group } });
    if (items.length > 0) {
      await tx.faq.createMany({
        data: items.map((item, position) => ({ group, position, question: item.question, answer: item.answer })),
      });
    }
    return tx.faq.findMany({ where: { group }, orderBy: [{ position: "asc" }, { id: "asc" }] });
  });
  return rows.map((row) => toAdminFaq(group, row));
}
