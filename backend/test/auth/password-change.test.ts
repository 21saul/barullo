import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { verifyPassword } from "../../src/auth/passwords.ts";
import { createSession } from "../../src/auth/sessions.data.ts";
import { ADMIN_PREFIX } from "../../src/lib/http.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";
import { createTestUser } from "../helpers/auth.ts";

const NOW = "2026-11-24T12:00:00.000Z";
const LOGIN = `${ADMIN_PREFIX}/auth/login`;
const ME = `${ADMIN_PREFIX}/auth/me`;
const CHANGE = `${ADMIN_PREFIX}/auth/password`;
const RATE_LIMITED = { error: { code: "rate_limited", message: "Demasiados intentos. Prueba de nuevo en un rato." } };
const WRONG_CURRENT = { currentPassword: ["La contraseña actual no es correcta."] };
const MINUTE = 60_000;

function later(ms: number): Date {
  return new Date(new Date(NOW).getTime() + ms);
}

describe("cambio de contraseña", () => {
  let t: TestApp;
  let ip = 0;

  before(async () => {
    t = await createTestApp({ now: NOW });
  });
  after(async () => {
    await t.close();
  });

  /** Una IP distinta en cada petición: así el límite por IP (10 por minuto) no se mezcla con lo que se prueba. */
  function freshIp(): string {
    ip += 1;
    return `10.1.${Math.floor(ip / 250)}.${(ip % 250) + 1}`;
  }

  async function login(email: string, password: string) {
    return t.app.inject({ method: "POST", url: LOGIN, payload: { email, password }, remoteAddress: freshIp() });
  }

  async function tokenFor(email: string, password: string): Promise<{ authorization: string }> {
    const response = await login(email, password);
    assert.equal(response.statusCode, 200);
    return { authorization: `Bearer ${(response.json() as { token: string }).token}` };
  }

  /**
   * Una sesión creada directamente en la base, sin pasar por el inicio de sesión: el usuario conserva su huella barata
   * de prueba y cada intento fallido cuesta milisegundos (entrar rehace la huella con los parámetros de verdad).
   */
  async function sessionFor(userId: number): Promise<{ authorization: string }> {
    const { token } = await createSession(t.db, { userId, ttlDays: t.config.sessionTtlDays, userAgent: null, now: t.app.now() });
    return { authorization: `Bearer ${token}` };
  }

  function change(headers: { authorization: string }, payload: Record<string, unknown>, remoteAddress = freshIp()) {
    return t.app.inject({ method: "POST", url: CHANGE, headers, payload, remoteAddress });
  }

  /** Un cambio con una contraseña actual incorrecta: 400 en currentPassword (si no, el estado y el cuerpo que lleguen). */
  async function wrongAttempt(headers: { authorization: string }, attempt: string): Promise<number> {
    const response = await change(headers, { currentPassword: `no-es-la-actual-${attempt}`, newPassword: "otra-contraseña-larga" });
    if (response.statusCode === 400) {
      assert.deepEqual((response.json() as { error: { fields: unknown } }).error.fields, WRONG_CURRENT);
    }
    return response.statusCode;
  }

  test("tras cambiar la contraseña, las demás sesiones dejan de valer y la actual sigue", async () => {
    const { user, password } = await createTestUser(t.db);
    const current = await tokenFor(user.email, password);
    const otherBrowser = await tokenFor(user.email, password);
    const otherDevice = await tokenFor(user.email, password);
    const someoneElse = await createTestUser(t.db);
    const notMine = await tokenFor(someoneElse.user.email, someoneElse.password);

    const response = await change(current, { currentPassword: password, newPassword: "una-contraseña-nueva-y-larga" });
    assert.equal(response.statusCode, 204);
    assert.equal(response.body, "");

    assert.equal((await t.app.inject({ method: "GET", url: ME, headers: current })).statusCode, 200, "la actual sigue");
    for (const headers of [otherBrowser, otherDevice]) {
      assert.equal((await t.app.inject({ method: "GET", url: ME, headers })).statusCode, 401, "las demás no");
    }
    assert.equal(await t.db.session.count({ where: { userId: user.id } }), 1);
    assert.equal((await t.app.inject({ method: "GET", url: ME, headers: notMine })).statusCode, 200, "las de otro usuario, sí");
  });

  test("después se entra con la nueva y no con la vieja", async () => {
    const { user, password } = await createTestUser(t.db);
    const headers = await tokenFor(user.email, password);
    const newPassword = "la-nueva-contraseña-123";
    assert.equal((await change(headers, { currentPassword: password, newPassword })).statusCode, 204);
    assert.equal((await login(user.email, password)).statusCode, 401);
    assert.equal((await login(user.email, newPassword)).statusCode, 200);
    const row = await t.db.user.findUniqueOrThrow({ where: { id: user.id } });
    assert.match(row.passwordHash, /^scrypt\$32768\$8\$3\$/);
    assert.equal(await verifyPassword(newPassword, row.passwordHash), true);
  });

  test("la contraseña actual incorrecta da 400 en su campo y no cambia nada", async () => {
    const { user, password } = await createTestUser(t.db);
    const headers = await tokenFor(user.email, password);
    const other = await tokenFor(user.email, password);
    const before = await t.db.user.findUniqueOrThrow({ where: { id: user.id } });

    const response = await change(headers, { currentPassword: "no-es-la-actual-xx", newPassword: "otra-contraseña-larga" });
    assert.equal(response.statusCode, 400);
    assert.deepEqual(response.json(), {
      error: {
        code: "validation_error",
        message: "Revisa los campos marcados.",
        fields: { currentPassword: ["La contraseña actual no es correcta."] },
      },
    });
    const after = await t.db.user.findUniqueOrThrow({ where: { id: user.id } });
    assert.equal(after.passwordHash, before.passwordHash);
    assert.equal((await t.app.inject({ method: "GET", url: ME, headers: other })).statusCode, 200, "no cierra ninguna sesión");
  });

  test("una nueva de 11 caracteres se rechaza, y una igual a la actual también", async () => {
    const { user, password } = await createTestUser(t.db);
    const headers = await tokenFor(user.email, password);

    const short = await change(headers, { currentPassword: password, newPassword: "a".repeat(11) });
    assert.equal(short.statusCode, 400);
    assert.deepEqual((short.json() as { error: { fields: unknown } }).error.fields, {
      newPassword: ["Como mínimo 12 caracteres."],
    });

    const same = await change(headers, { currentPassword: password, newPassword: password });
    assert.equal(same.statusCode, 400);
    assert.deepEqual((same.json() as { error: { fields: unknown } }).error.fields, {
      newPassword: ["Tiene que ser distinta de la actual."],
    });
    assert.equal((await login(user.email, password)).statusCode, 200, "la contraseña no ha cambiado");
  });

  test("sin sesión da 401 antes de mirar el cuerpo", async () => {
    const response = await t.app.inject({
      method: "POST",
      url: CHANGE,
      payload: { currentPassword: "lo-que-sea", newPassword: "x" },
    });
    assert.equal(response.statusCode, 401);
  });

  test("a los 5 fallos, el siguiente intento da 429 aunque lleve la contraseña actual correcta, y la contraseña no cambia; pasada la ventana (setNow), el cambio funciona", async () => {
    const { user, password } = await createTestUser(t.db);
    const headers = await sessionFor(user.id);
    const before = await t.db.user.findUniqueOrThrow({ where: { id: user.id } });
    try {
      for (let i = 0; i < 5; i++) assert.equal(await wrongAttempt(headers, `${i}`), 400, `fallo ${i + 1}`);

      const blocked = await change(headers, { currentPassword: password, newPassword: "la-nueva-tras-el-bloqueo" });
      assert.equal(blocked.statusCode, 429);
      assert.deepEqual(blocked.json(), RATE_LIMITED);
      const unchanged = await t.db.user.findUniqueOrThrow({ where: { id: user.id } });
      assert.equal(unchanged.passwordHash, before.passwordHash, "la contraseña no ha cambiado");
      assert.equal((await login(user.email, "la-nueva-tras-el-bloqueo")).statusCode, 401);

      t.setNow(later(15 * MINUTE - 1000));
      assert.equal((await change(headers, { currentPassword: password, newPassword: "la-nueva-tras-el-bloqueo" })).statusCode, 429, "a falta de un segundo, sigue bloqueado");

      t.setNow(later(15 * MINUTE + 1000));
      const allowed = await change(headers, { currentPassword: password, newPassword: "la-nueva-tras-el-bloqueo" });
      assert.equal(allowed.statusCode, 204);
      assert.equal((await login(user.email, "la-nueva-tras-el-bloqueo")).statusCode, 200);
    } finally {
      t.setNow(NOW);
    }
  });

  test("un cambio correcto pone el contador a cero: 4 fallos, un acierto, y otros 4 fallos siguen dando 400, no 429", async () => {
    const { user, password } = await createTestUser(t.db);
    const headers = await sessionFor(user.id);
    for (let i = 0; i < 4; i++) assert.equal(await wrongAttempt(headers, `antes-${i}`), 400, `fallo ${i + 1} antes del acierto`);
    assert.equal((await change(headers, { currentPassword: password, newPassword: "contraseña-del-acierto" })).statusCode, 204);
    for (let i = 0; i < 4; i++) assert.equal(await wrongAttempt(headers, `despues-${i}`), 400, `fallo ${i + 1} después del acierto`);
  });

  test("el bloqueo es por usuario: otro usuario cambia la suya sin problema mientras el primero está bloqueado", async () => {
    const first = await createTestUser(t.db);
    const second = await createTestUser(t.db);
    const firstHeaders = await sessionFor(first.user.id);
    const secondHeaders = await sessionFor(second.user.id);
    for (let i = 0; i < 5; i++) assert.equal(await wrongAttempt(firstHeaders, `${i}`), 400);
    assert.equal((await change(firstHeaders, { currentPassword: first.password, newPassword: "no-llega-a-cambiar" })).statusCode, 429);

    const other = await change(secondHeaders, { currentPassword: second.password, newPassword: "la-del-segundo-usuario" });
    assert.equal(other.statusCode, 204);
    assert.equal((await login(second.user.email, "la-del-segundo-usuario")).statusCode, 200);
    assert.equal((await change(firstHeaders, { currentPassword: first.password, newPassword: "no-llega-a-cambiar" })).statusCode, 429, "el primero sigue bloqueado");
  });

  test("el límite por IP da 429 a la undécima petición en un minuto", async () => {
    const { user, password } = await createTestUser(t.db);
    const headers = await sessionFor(user.id);
    const ipAddress = "203.0.113.70";
    // Cuerpos que no validan: cuentan para el límite por IP sin gastar los fallos del usuario.
    for (let i = 0; i < 10; i++) {
      const response = await change(headers, { currentPassword: password, newPassword: "corta" }, ipAddress);
      assert.equal(response.statusCode, 400, `petición ${i + 1}`);
    }
    const eleventh = await change(headers, { currentPassword: password, newPassword: "corta" }, ipAddress);
    assert.equal(eleventh.statusCode, 429);
    assert.deepEqual(eleventh.json(), RATE_LIMITED);
    assert.equal((await change(headers, { currentPassword: password, newPassword: "desde-otra-ip-123" })).statusCode, 204, "otra IP no está limitada");
  });
});
