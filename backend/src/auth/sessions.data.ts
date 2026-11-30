// Sesiones: un token opaco que el cliente manda en `Authorization: Bearer`. En la base solo está su huella.
import type { Db, DbOrTx } from "../db/index.ts";
import { truncateText } from "../lib/text.ts";
import { generateToken, hashToken } from "./tokens.ts";
import { toSessionUser, type SessionUser } from "./users.data.ts";

const DAY_MS = 86_400_000;
/** La forma de un token de generateToken: 43 caracteres base64url. Lo demás no se busca. */
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

export async function createSession(
  db: DbOrTx,
  input: { userId: number; ttlDays: number; userAgent: string | null; now: Date },
): Promise<{ token: string; expiresAt: Date }> {
  if (!(input.ttlDays > 0)) throw new RangeError("createSession: ttlDays tiene que ser mayor que 0.");
  const token = generateToken();
  const expiresAt = new Date(input.now.getTime() + input.ttlDays * DAY_MS);
  await db.session.create({
    data: {
      userId: input.userId,
      tokenHash: hashToken(token),
      expiresAt,
      userAgent: truncateText(input.userAgent),
    },
    select: { id: true },
  });
  return { token, expiresAt };
}

/** La sesión y su usuario si el token es de una sesión viva (no caducada) de un usuario activo. Si no, null. */
export async function findSession(
  db: DbOrTx,
  token: string,
  now: Date,
): Promise<{ sessionId: number; expiresAt: Date; lastUsedAt: Date | null; user: SessionUser } | null> {
  if (!TOKEN.test(token)) return null;
  const session = await db.session.findUnique({
    where: { tokenHash: hashToken(token) },
    select: {
      id: true,
      expiresAt: true,
      lastUsedAt: true,
      user: { select: { id: true, email: true, name: true, role: true, isActive: true } },
    },
  });
  if (session === null || session.expiresAt.getTime() <= now.getTime() || !session.user.isActive) return null;
  const user = toSessionUser(session.user);
  if (user === null) return null;
  return { sessionId: session.id, expiresAt: session.expiresAt, lastUsedAt: session.lastUsedAt, user };
}

/** Apunta el último uso. Si la sesión ya no existe (se cerró a la vez), no pasa nada. */
export async function touchSession(db: DbOrTx, sessionId: number, now: Date): Promise<void> {
  await db.session.updateMany({ where: { id: sessionId }, data: { lastUsedAt: now } });
}

/** Cierra una sesión. Cerrar una que ya no existe no es un error. */
export async function deleteSession(db: DbOrTx, sessionId: number): Promise<void> {
  await db.session.deleteMany({ where: { id: sessionId } });
}

/** Borra las sesiones caducadas (`expiresAt` no posterior a `now`) y dice cuántas. */
export async function deleteExpiredSessions(db: DbOrTx, now: Date): Promise<number> {
  const { count } = await db.session.deleteMany({ where: { expiresAt: { lte: now } } });
  return count;
}

/**
 * Lo que se escribe al entrar bien, todo o nada: borra las sesiones caducadas, crea la nueva, apunta `lastLoginAt`
 * y, si llega `passwordHash`, guarda la huella recalculada. La transacción empieza escribiendo.
 */
export async function startSession(
  db: Db,
  input: { userId: number; ttlDays: number; userAgent: string | null; now: Date; passwordHash?: string },
): Promise<{ token: string; expiresAt: Date }> {
  const { passwordHash } = input;
  return db.$transaction(async (tx) => {
    await deleteExpiredSessions(tx, input.now);
    const session = await createSession(tx, input);
    await tx.user.update({
      where: { id: input.userId },
      data: passwordHash === undefined ? { lastLoginAt: input.now } : { lastLoginAt: input.now, passwordHash },
      select: { id: true },
    });
    return session;
  });
}
