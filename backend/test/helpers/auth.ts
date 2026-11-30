// Usuarios y sesiones para las pruebas, sin pasar por el inicio de sesión.
//   const editor = await authHeader(t, "editor");  →  t.app.inject({ …, headers: editor })
import { createSession } from "../../src/auth/sessions.data.ts";
import { createUser, type SessionUser } from "../../src/auth/users.data.ts";
import type { Db } from "../../src/db/index.ts";
import type { Role } from "../../src/domain/lists.ts";
import type { TestApp } from "./app.ts";

/** Una huella barata: con los parámetros de verdad, cada usuario de prueba costaría unos 200 ms. */
const TEST_SCRYPT_PARAMS = { N: 1024, r: 8, p: 1 };

let counter = 0;

/** Crea un usuario con una huella barata (N = 1024) para que las pruebas no tarden. */
export async function createTestUser(
  db: Db,
  options: { role?: Role; email?: string; username?: string; name?: string; password?: string; isActive?: boolean } = {},
): Promise<{ user: SessionUser; password: string }> {
  counter += 1;
  const password = options.password ?? `contraseña-de-prueba-${counter}`;
  const user = await createUser(db, {
    email: options.email ?? `usuario-${counter}@barullo.test`,
    ...(options.username === undefined ? {} : { username: options.username }),
    name: options.name ?? `Usuario de prueba ${counter}`,
    role: options.role ?? "editor",
    password,
    params: TEST_SCRYPT_PARAMS,
  });
  if (options.isActive === false) await db.user.update({ where: { id: user.id }, data: { isActive: false } });
  return { user, password };
}

/** Crea usuario y sesión directamente en la base (sin pasar por login) y devuelve la cabecera lista. Rol por defecto: editor. */
export async function authHeader(t: TestApp, role: Role = "editor"): Promise<{ authorization: string }> {
  const { user } = await createTestUser(t.db, { role });
  const { token } = await createSession(t.db, {
    userId: user.id,
    ttlDays: t.config.sessionTtlDays,
    userAgent: null,
    now: t.app.now(),
  });
  return { authorization: `Bearer ${token}` };
}
