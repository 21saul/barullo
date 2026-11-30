import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { currentUser } from "../../src/auth/index.ts";
import { createSession } from "../../src/auth/sessions.data.ts";
import { generateToken, hashToken } from "../../src/auth/tokens.ts";
import { setUserActive } from "../../src/auth/users.data.ts";
import { ADMIN_PREFIX } from "../../src/lib/http.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";
import { authHeader, createTestUser } from "../helpers/auth.ts";

const NOW = "2026-11-24T12:00:00.000Z";
const ME = `${ADMIN_PREFIX}/auth/me`;
const ADMIN_ONLY = `${ADMIN_PREFIX}/prueba/solo-admin`;
const UNAUTHORIZED = { error: { code: "unauthorized", message: "Hace falta iniciar sesión." } };
const FORBIDDEN = { error: { code: "forbidden", message: "No tienes permiso para hacer esto." } };
const MINUTE = 60_000;
const DAY = 86_400_000;

function later(ms: number): Date {
  return new Date(new Date(NOW).getTime() + ms);
}

describe("sesiones y guardas", () => {
  let t: TestApp;

  /** Usuario y sesión creados en la base, con el token a mano. */
  async function session(options: { role?: "admin" | "editor" } = {}) {
    const { user, password } = await createTestUser(t.db, options);
    const created = await createSession(t.db, { userId: user.id, ttlDays: t.config.sessionTtlDays, userAgent: null, now: t.app.now() });
    return { user, password, token: created.token, expiresAt: created.expiresAt, headers: { authorization: `Bearer ${created.token}` } };
  }

  function me(headers: Record<string, string> = {}) {
    return t.app.inject({ method: "GET", url: ME, headers });
  }

  before(async () => {
    t = await createTestApp({ now: NOW });
    // Una ruta de administración que además exige rol admin, como las de borrar del buzón.
    t.app.get(ADMIN_ONLY, { preHandler: t.app.requireAdmin }, async (request) => ({ role: currentUser(request).role }));
    // requireAdmin fuera de la administración: sin requireUser delante, no hay usuario.
    t.app.get("/prueba/requiere-admin-sin-sesion", { preHandler: t.app.requireAdmin }, async () => ({ ok: true }));
  });
  after(async () => {
    await t.close();
  });

  test("me devuelve el usuario de la sesión y cuándo caduca", async () => {
    const { user, headers, expiresAt } = await session({ role: "editor" });
    const response = await me(headers);
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), {
      user: { id: user.id, email: user.email, name: user.name, role: "editor" },
      expiresAt: expiresAt.toISOString(),
    });
    assert.equal(expiresAt.toISOString(), "2026-12-24T12:00:00.000Z");
  });

  test("token caducado (setNow): 401; un milisegundo antes de caducar todavía vale", async () => {
    const { headers, expiresAt } = await session();
    try {
      t.setNow(new Date(expiresAt.getTime() - 1));
      assert.equal((await me(headers)).statusCode, 200);
      t.setNow(expiresAt);
      const response = await me(headers);
      assert.equal(response.statusCode, 401);
      assert.deepEqual(response.json(), UNAUTHORIZED);
      t.setNow(later(365 * DAY));
      assert.equal((await me(headers)).statusCode, 401);
    } finally {
      t.setNow(NOW);
    }
  });

  test("token revocado (tras logout): 401, y la sesión ya no está en la base", async () => {
    const { password, user } = await session();
    const login = await t.app.inject({
      method: "POST",
      url: `${ADMIN_PREFIX}/auth/login`,
      payload: { email: user.email, password },
    });
    const token = (login.json() as { token: string }).token;
    const headers = { authorization: `Bearer ${token}` };
    assert.equal((await me(headers)).statusCode, 200);

    const logout = await t.app.inject({ method: "POST", url: `${ADMIN_PREFIX}/auth/logout`, headers });
    assert.equal(logout.statusCode, 204);
    assert.equal(logout.body, "");
    assert.equal(await t.db.session.count({ where: { tokenHash: hashToken(token) } }), 0);

    const response = await me(headers);
    assert.equal(response.statusCode, 401);
    assert.deepEqual(response.json(), UNAUTHORIZED);
    assert.equal((await t.app.inject({ method: "POST", url: `${ADMIN_PREFIX}/auth/logout`, headers })).statusCode, 401);
  });

  test("token mal formado (Bearer solo, Basic xxx, sin cabecera, token inventado): 401", async () => {
    const { token } = await session();
    const invented = generateToken();
    const cases: [string, Record<string, string>][] = [
      ["sin cabecera", {}],
      ["Bearer", { authorization: "Bearer" }],
      ["Bearer y espacio", { authorization: "Bearer " }],
      ["Basic xxx", { authorization: "Basic xxx" }],
      ["Basic con el token", { authorization: `Basic ${token}` }],
      ["el token sin Bearer", { authorization: token }],
      ["token inventado", { authorization: `Bearer ${invented}` }],
      ["token con un carácter de más", { authorization: `Bearer ${token}x` }],
      ["token con un carácter de menos", { authorization: `Bearer ${token.slice(1)}` }],
      ["token con un carácter que no es base64url", { authorization: `Bearer ${token.slice(1)}=` }],
      ["la huella en vez del token", { authorization: `Bearer ${hashToken(token)}` }],
    ];
    for (const [name, headers] of cases) {
      const response = await me(headers);
      assert.equal(response.statusCode, 401, name);
      assert.deepEqual(response.json(), UNAUTHORIZED, name);
    }
    assert.equal((await me({ authorization: `bearer ${token}` })).statusCode, 200, "el esquema no distingue mayúsculas");
  });

  test("usuario desactivado: 401, aunque su sesión siga en la base; y desactivarlo con setUserActive la borra", async () => {
    const kept = await session();
    await t.db.user.update({ where: { id: kept.user.id }, data: { isActive: false } });
    assert.equal(await t.db.session.count({ where: { userId: kept.user.id } }), 1);
    const response = await me(kept.headers);
    assert.equal(response.statusCode, 401);
    assert.deepEqual(response.json(), UNAUTHORIZED);

    const closed = await session();
    assert.equal((await me(closed.headers)).statusCode, 200);
    await setUserActive(t.db, closed.user.email, false);
    assert.equal(await t.db.session.count({ where: { userId: closed.user.id } }), 0);
    assert.equal((await me(closed.headers)).statusCode, 401);
  });

  test("rol insuficiente: 403 en una ruta con preHandler app.requireAdmin; admin pasa y sin sesión es 401", async () => {
    const editor = await authHeader(t, "editor");
    const admin = await authHeader(t, "admin");
    const asEditor = await t.app.inject({ method: "GET", url: ADMIN_ONLY, headers: editor });
    assert.equal(asEditor.statusCode, 403);
    assert.deepEqual(asEditor.json(), FORBIDDEN);
    const asAdmin = await t.app.inject({ method: "GET", url: ADMIN_ONLY, headers: admin });
    assert.equal(asAdmin.statusCode, 200);
    assert.deepEqual(asAdmin.json(), { role: "admin" });
    const anonymous = await t.app.inject({ method: "GET", url: ADMIN_ONLY });
    assert.equal(anonymous.statusCode, 401);
  });

  test("requireAdmin sin usuario en la petición da 401, no 403", async () => {
    const response = await t.app.inject({ method: "GET", url: "/prueba/requiere-admin-sin-sesion" });
    assert.equal(response.statusCode, 401);
    assert.deepEqual(response.json(), UNAUTHORIZED);
  });

  test("lastUsedAt no se reescribe en cada petición: solo si han pasado más de cinco minutos del último uso", async () => {
    const { token, headers } = await session();
    const lastUsedAt = async (): Promise<string | undefined> =>
      (await t.db.session.findUniqueOrThrow({ where: { tokenHash: hashToken(token) } })).lastUsedAt?.toISOString();
    try {
      assert.equal(await lastUsedAt(), undefined, "recién creada no se ha usado");
      await me(headers);
      assert.equal(await lastUsedAt(), NOW, "el primer uso se apunta");
      t.setNow(later(MINUTE));
      await me(headers);
      assert.equal(await lastUsedAt(), NOW, "al minuto no se reescribe");
      t.setNow(later(5 * MINUTE));
      await me(headers);
      assert.equal(await lastUsedAt(), NOW, "a los cinco minutos justos, tampoco");
      t.setNow(later(5 * MINUTE + 1000));
      await me(headers);
      assert.equal(await lastUsedAt(), later(5 * MINUTE + 1000).toISOString(), "pasados cinco minutos, sí");
    } finally {
      t.setNow(NOW);
    }
  });

  test("authHeader da una cabecera que vale, con el rol pedido (editor por defecto)", async () => {
    const response = await me(await authHeader(t));
    assert.equal(response.statusCode, 200);
    assert.equal((response.json() as { user: { role: string } }).user.role, "editor");
  });
});
