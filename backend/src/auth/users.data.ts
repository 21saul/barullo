// Usuarios: lo único de src/auth/ que habla con Prisma, junto con sessions.data.ts. Los correos se guardan y se
// buscan recortados y en minúsculas.
//
// `npm run user` puede lanzarse con el servidor en marcha: por eso las transacciones de aquí empiezan escribiendo
// (primero el update del usuario, después el borrado de sus sesiones) y no leen nada antes dentro de ellas. Si el
// usuario no existe, lo dice el propio update (orNotFound).
import type { Db, DbOrTx, User } from "../db/index.ts";
import { isOneOf, ROLES, storedValue, type Role } from "../domain/lists.ts";
import { orConflict, orNotFound } from "../lib/db-errors.ts";
import { normalizeText } from "../lib/text.ts";
import { hashPassword, type ScryptParams } from "./passwords.ts";

export type SessionUser = { id: number; email: string; name: string; role: Role };

function normalizeEmail(email: string): string {
  return normalizeText(email).toLowerCase();
}

/** El usuario de una sesión, o null si su rol no es uno de los conocidos (entonces no se le deja pasar). */
export function toSessionUser(row: { id: number; email: string; name: string; role: string }): SessionUser | null {
  return isOneOf(ROLES, row.role) ? { id: row.id, email: row.email, name: row.name, role: row.role } : null;
}

export async function findUserByEmail(db: DbOrTx, email: string): Promise<User | null> {
  return db.user.findUnique({ where: { email: normalizeEmail(email) } });
}

/** Crea el usuario con la huella de su contraseña (`params`: los de scrypt; por defecto, los de siempre). Si el correo ya existe, conflict. */
export async function createUser(
  db: DbOrTx,
  input: { email: string; name: string; role: Role; password: string; params?: ScryptParams },
): Promise<SessionUser> {
  const passwordHash = await hashPassword(input.password, input.params);
  const row = await orConflict("Ya hay un usuario con ese correo.", () =>
    db.user.create({
      data: { email: normalizeEmail(input.email), name: input.name, role: input.role, passwordHash },
      select: { id: true, email: true, name: true },
    }),
  );
  return { id: row.id, email: row.email, name: row.name, role: input.role };
}

export async function listUsers(
  db: DbOrTx,
): Promise<(SessionUser & { isActive: boolean; lastLoginAt: Date | null; createdAt: Date })[]> {
  const rows = await db.user.findMany({
    select: { id: true, email: true, name: true, role: true, isActive: true, lastLoginAt: true, createdAt: true },
    orderBy: [{ email: "asc" }, { id: "asc" }],
  });
  return rows.map((row) => ({
    id: row.id,
    email: row.email,
    name: row.name,
    role: storedValue(ROLES, row.role, `El usuario ${row.id}, en role,`),
    isActive: row.isActive,
    lastLoginAt: row.lastLoginAt,
    createdAt: row.createdAt,
  }));
}

/** Activa o desactiva a un usuario por su correo. Al desactivar, borra todas sus sesiones. Si no existe, notFound. */
export async function setUserActive(db: Db, email: string, isActive: boolean): Promise<void> {
  await orNotFound("No hay ningún usuario con ese correo.", () =>
    db.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { email: normalizeEmail(email) },
        data: { isActive },
        select: { id: true },
      });
      if (!isActive) await tx.session.deleteMany({ where: { userId: user.id } });
    }),
  );
}

/**
 * Cambia la huella y borra las demás sesiones del usuario, en una transacción. Con `keepSessionId` se conserva esa
 * sesión (la de quien cambia su propia contraseña); sin él, se cierran todas. Si el usuario no existe, notFound.
 */
export async function setUserPassword(
  db: Db,
  userId: number,
  password: string,
  options: { keepSessionId?: number } = {},
): Promise<void> {
  // Fuera de la transacción: calcular la huella tarda y una transacción tiene que ser corta.
  const passwordHash = await hashPassword(password);
  const keep = options.keepSessionId;
  await orNotFound("Ese usuario no existe.", () =>
    db.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { passwordHash }, select: { id: true } });
      await tx.session.deleteMany({ where: keep === undefined ? { userId } : { userId, id: { not: keep } } });
    }),
  );
}
