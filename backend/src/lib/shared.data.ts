// Lo que un módulo necesita de las tablas de otro, para que ningún módulo importe de otro ni repita la consulta. Es
// capa de datos: usa Prisma.
import type { DbOrTx, Prisma } from "../db/index.ts";

/** Pone `updatedAt` a `now` en las noches que cumplan `where` (es lo que da /events/slugs al sitemap). */
export async function touchEvents(tx: DbOrTx, where: Prisma.EventWhereInput, now: Date): Promise<void> {
  await tx.event.updateMany({ where, data: { updatedAt: now } });
}

export async function eventExists(db: DbOrTx, id: number): Promise<boolean> {
  return (await db.event.count({ where: { id } })) > 0;
}

/** De `ids`, los que no son de ninguna imagen. */
export async function missingMediaIds(db: DbOrTx, ids: readonly number[]): Promise<Set<number>> {
  const wanted = [...new Set(ids)];
  if (wanted.length === 0) return new Set();
  const found = await db.media.findMany({ where: { id: { in: wanted } }, select: { id: true }, orderBy: { id: "asc" } });
  const existing = new Set(found.map((media) => media.id));
  return new Set(wanted.filter((id) => !existing.has(id)));
}
