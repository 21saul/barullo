// Usuarios: lo único de src/auth/ que habla con Prisma, junto con sessions.data.ts. Los correos y los nombres de
// usuario se guardan y se buscan recortados y en minúsculas.
//
// `npm run user` puede lanzarse con el servidor en marcha: por eso las transacciones de aquí empiezan escribiendo
// (primero el update del usuario, después el borrado de sus sesiones) y no leen nada antes dentro de ellas. Si el
// usuario no existe, lo dice el propio update (orNotFound).
import { isUniqueViolation, type Db, type DbOrTx, type User } from "../db/index.ts";
import { isOneOf, ROLES, storedValue, type Role } from "../domain/lists.ts";
import { orConflict, orNotFound } from "../lib/db-errors.ts";
import { errors } from "../lib/errors.ts";
import { normalizeText } from "../lib/text.ts";
import { hashPassword, type ScryptParams } from "./passwords.ts";

export type SessionUser = { id: number; email: string; name: string; role: Role };

function normalizeEmail(email: string): string {
  return normalizeText(email).toLowerCase();
}

function normalizeUsername(username: string): string {
  return normalizeText(username).toLowerCase();
}

/** El usuario de una sesión, o null si su rol no es uno de los conocidos (entonces no se le deja pasar). */
export function toSessionUser(row: { id: number; email: string; name: string; role: string }): SessionUser | null {
  return isOneOf(ROLES, row.role) ? { id: row.id, email: row.email, name: row.name, role: row.role } : null;
}

export async function findUserByEmail(db: DbOrTx, email: string): Promise<User | null> {
  return db.user.findUnique({ where: { email: normalizeEmail(email) } });
}

/** El usuario que tiene ese nombre de usuario (no todos tienen uno), o null. */
export async function findUserByUsername(db: DbOrTx, username: string): Promise<User | null> {
  return db.user.findUnique({ where: { username: normalizeUsername(username) } });
}

const EMAIL_TAKEN = "Ya hay un usuario con ese correo.";
const USERNAME_TAKEN = "Ya hay un usuario con ese nombre de usuario.";

/** Tras chocar una clave única: el mensaje dice cuál de las dos fue, el nombre de usuario o el correo. */
async function takenMessage(db: DbOrTx, username: string | null): Promise<string> {
  if (username === null) return EMAIL_TAKEN;
  return (await db.user.findUnique({ where: { username }, select: { id: true } })) === null ? EMAIL_TAKEN : USERNAME_TAKEN;
}

/**
 * Crea el usuario con la huella de su contraseña (`params`: los de scrypt; por defecto, los de siempre). El nombre
 * de usuario es opcional. Si el correo o el nombre de usuario ya existen, conflict.
 */
export async function createUser(
  db: DbOrTx,
  input: { email: string; username?: string | null; name: string; role: Role; password: string; params?: ScryptParams },
): Promise<SessionUser> {
  const passwordHash = await hashPassword(input.password, input.params);
  const username = input.username === undefined || input.username === null ? null : normalizeUsername(input.username);
  try {
    const row = await db.user.create({
      data: { email: normalizeEmail(input.email), username, name: input.name, role: input.role, passwordHash },
      select: { id: true, email: true, name: true },
    });
    return { id: row.id, email: row.email, name: row.name, role: input.role };
  } catch (error) {
    if (isUniqueViolation(error)) throw errors.conflict(await takenMessage(db, username));
    throw error;
  }
}

/** Pone, cambia o quita (`null`) el nombre de usuario de quien tiene ese correo. Si no existe, notFound; si ya es de otro, conflict. */
export async function setUsername(db: DbOrTx, email: string, username: string | null): Promise<void> {
  const value = username === null ? null : normalizeUsername(username);
  await orConflict(USERNAME_TAKEN, () =>
    orNotFound("No hay ningún usuario con ese correo.", () =>
      db.user.update({ where: { email: normalizeEmail(email) }, data: { username: value }, select: { id: true } }),
    ),
  );
}

export async function listUsers(
  db: DbOrTx,
): Promise<(SessionUser & { username: string | null; isActive: boolean; lastLoginAt: Date | null; createdAt: Date })[]> {
  const rows = await db.user.findMany({
    select: {
      id: true,
      email: true,
      username: true,
      name: true,
      role: true,
      isActive: true,
      lastLoginAt: true,
      createdAt: true,
    },
    orderBy: [{ email: "asc" }, { id: "asc" }],
  });
  return rows.map((row) => ({
    id: row.id,
    email: row.email,
    username: row.username,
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
