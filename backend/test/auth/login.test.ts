import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, describe, test } from "node:test";
import { verifyPassword } from "../../src/auth/passwords.ts";
import { createSession } from "../../src/auth/sessions.data.ts";
import { hashToken } from "../../src/auth/tokens.ts";
import { sqliteFilePath } from "../../src/db/index.ts";
import { ADMIN_PREFIX } from "../../src/lib/http.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";
import { createTestUser } from "../helpers/auth.ts";

const NOW = "2026-11-24T12:00:00.000Z";
const LOGIN = `${ADMIN_PREFIX}/auth/login`;
const ME = `${ADMIN_PREFIX}/auth/me`;
const FAILED = { error: { code: "unauthorized", message: "Usuario o contraseña incorrectos." } };
const RATE_LIMITED = { error: { code: "rate_limited", message: "Demasiados intentos. Prueba de nuevo en un rato." } };
const MINUTE = 60_000;

let ipCounter = 0;

/** Una IP distinta en cada petición: así el límite por IP (10 por minuto) no se mezcla con lo que se prueba. */
function freshIp(): string {
  ipCounter += 1;
  return `10.0.${Math.floor(ipCounter / 250)}.${(ipCounter % 250) + 1}`;
}

function login(t: TestApp, email: string, password: string, options: { ip?: string; userAgent?: string } = {}) {
  return t.app.inject({
    method: "POST",
    url: LOGIN,
    payload: { email, password },
    remoteAddress: options.ip ?? freshIp(),
    ...(options.userAgent === undefined ? {} : { headers: { "user-agent": options.userAgent } }),
  });
}

/** Como `login`, con el cuerpo que se quiera: para entrar con nombre de usuario. */
function loginAs(t: TestApp, payload: Record<string, unknown>, options: { ip?: string } = {}) {
  return t.app.inject({ method: "POST", url: LOGIN, payload, remoteAddress: options.ip ?? freshIp() });
}

function later(ms: number): Date {
  return new Date(new Date(NOW).getTime() + ms);
}

describe("inicio de sesión", () => {
  let t: TestApp;

  before(async () => {
    t = await createTestApp({ now: NOW });
  });
  after(async () => {
    await t.close();
  });

  test("entrar devuelve el token, su caducidad (ahora + SESSION_TTL_DAYS) y el usuario; el token sirve para /auth/me", async () => {
    const { user, password } = await createTestUser(t.db, { role: "admin", name: "Ana" });
    const response = await login(t, user.email, password);
    assert.equal(response.statusCode, 200);
    assert.equal(response.headers["cache-control"], "no-store");
    const body = response.json() as { token: string; expiresAt: string; user: unknown };
    assert.match(body.token, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(body.expiresAt, "2026-12-24T12:00:00.000Z");
    assert.deepEqual(body.user, { id: user.id, email: user.email, name: "Ana", role: "admin" });

    const me = await t.app.inject({ method: "GET", url: ME, headers: { authorization: `Bearer ${body.token}` } });
    assert.equal(me.statusCode, 200);
    assert.deepEqual(me.json(), { user: body.user, expiresAt: body.expiresAt });
  });

  test("correo inexistente, contraseña incorrecta y usuario desactivado devuelven exactamente el mismo estado y cuerpo", async () => {
    const active = await createTestUser(t.db);
    const inactive = await createTestUser(t.db, { isActive: false });
    const responses = [
      await login(t, "nadie@barullo.test", "una-contraseña-cualquiera"),
      await login(t, active.user.email, "no-es-la-contraseña"),
      await login(t, inactive.user.email, inactive.password),
    ];
    for (const response of responses) {
      assert.equal(response.statusCode, 401);
      assert.deepEqual(response.json(), FAILED);
      assert.equal(response.body, responses[0]?.body);
      assert.equal(response.headers["content-type"], responses[0]?.headers["content-type"]);
    }
    assert.equal(await t.db.session.count({ where: { userId: { in: [active.user.id, inactive.user.id] } } }), 0);
  });

  test("el correo no distingue mayúsculas ni espacios en los extremos", async () => {
    const { user, password } = await createTestUser(t.db, { email: "Mayusculas@Barullo.Test" });
    assert.equal(user.email, "mayusculas@barullo.test");
    const response = await login(t, `  ${user.email.toUpperCase()}  `, password);
    assert.equal(response.statusCode, 200);
  });

  test("con nombre de usuario: entra igual que con el correo, sin distinguir mayúsculas ni espacios, y devuelve el mismo usuario", async () => {
    const { user, password } = await createTestUser(t.db, { username: "Barullo.Club", name: "Barullo" });
    assert.equal((await t.db.user.findUniqueOrThrow({ where: { id: user.id } })).username, "barullo.club");
    const response = await loginAs(t, { username: "  BARULLO.club ", password });
    assert.equal(response.statusCode, 200);
    const body = response.json() as { token: string; user: unknown };
    assert.deepEqual(body.user, { id: user.id, email: user.email, name: "Barullo", role: "editor" });
    const me = await t.app.inject({ method: "GET", url: ME, headers: { authorization: `Bearer ${body.token}` } });
    assert.equal(me.statusCode, 200);
    assert.equal((await login(t, user.email, password)).statusCode, 200, "con el correo sigue entrando");
  });

  test("con nombre de usuario: uno que no existe, una contraseña incorrecta y un usuario desactivado dan el mismo 401 que con correo", async () => {
    const active = await createTestUser(t.db, { username: "activa" });
    const inactive = await createTestUser(t.db, { username: "inactiva", isActive: false });
    const responses = [
      await loginAs(t, { username: "nadie", password: "una-contraseña-cualquiera" }),
      await loginAs(t, { username: "activa", password: "no-es-la-contraseña" }),
      await loginAs(t, { username: "inactiva", password: inactive.password }),
    ];
    for (const response of responses) {
      assert.equal(response.statusCode, 401);
      assert.deepEqual(response.json(), FAILED);
    }
    assert.equal(await t.db.session.count({ where: { userId: { in: [active.user.id, inactive.user.id] } } }), 0);
  });

  test("con nombre de usuario: tras 8 fallos desde una IP, esa IP recibe 429 para ese nombre; con su correo y desde otra IP sigue entrando", async () => {
    const { user, password } = await createTestUser(t.db, { username: "limitada" });
    const ip = freshIp();
    for (let i = 0; i < 8; i++) {
      assert.equal((await loginAs(t, { username: "limitada", password: "no-es-la-contraseña" }, { ip })).statusCode, 401);
    }
    const blocked = await loginAs(t, { username: "limitada", password }, { ip });
    assert.equal(blocked.statusCode, 429);
    assert.deepEqual(blocked.json(), RATE_LIMITED);
    assert.equal((await loginAs(t, { username: "limitada", password })).statusCode, 200, "desde otra IP entra");
    assert.equal((await login(t, user.email, password, { ip })).statusCode, 200, "el contador del correo es otro");
  });

  test("ni correo ni nombre de usuario, los dos a la vez o un nombre que no vale: 400 con el campo", async () => {
    const fieldsOf = async (payload: Record<string, unknown>): Promise<unknown> => {
      const response = await t.app.inject({ method: "POST", url: LOGIN, payload, remoteAddress: freshIp() });
      assert.equal(response.statusCode, 400);
      return (response.json() as { error: { fields: unknown } }).error.fields;
    };
    assert.deepEqual(await fieldsOf({ password: "x" }), { email: ["Escribe un correo válido."] });
    assert.deepEqual(await fieldsOf({ email: "a@barullo.test", username: "barullo", password: "x" }), {
      username: ["Manda el correo o el nombre de usuario, no los dos."],
    });
    assert.deepEqual(await fieldsOf({ username: "con espacios", password: "x" }), {
      username: ["Escribe tu nombre de usuario."],
    });
    assert.deepEqual(await fieldsOf({ username: "a@barullo.test", password: "x" }), {
      username: ["Escribe tu nombre de usuario."],
    });
  });

  test("al entrar bien: borra las sesiones caducadas, guarda el agente de usuario y lastLoginAt, y rehace una huella débil", async () => {
    const other = await createTestUser(t.db);
    const expired = await createSession(t.db, { userId: other.user.id, ttlDays: 1, userAgent: null, now: later(-2 * 86_400_000) });
    const alive = await createSession(t.db, { userId: other.user.id, ttlDays: 30, userAgent: null, now: later(0) });
    const { user, password } = await createTestUser(t.db);
    const before = await t.db.user.findUniqueOrThrow({ where: { id: user.id } });
    assert.match(before.passwordHash, /^scrypt\$1024\$/, "el usuario de prueba empieza con una huella barata");

    const response = await login(t, user.email, password, { userAgent: `Navegador/1.0 ${"x".repeat(300)}` });
    assert.equal(response.statusCode, 200);
    const token = (response.json() as { token: string }).token;

    assert.equal(await t.db.session.count({ where: { tokenHash: hashToken(expired.token) } }), 0, "la caducada se ha borrado");
    assert.equal(await t.db.session.count({ where: { tokenHash: hashToken(alive.token) } }), 1, "la viva sigue");
    const session = await t.db.session.findUniqueOrThrow({ where: { tokenHash: hashToken(token) } });
    assert.equal(session.userAgent?.length, 191);
    assert.ok(session.userAgent?.startsWith("Navegador/1.0 "));
    assert.equal(session.expiresAt.toISOString(), "2026-12-24T12:00:00.000Z");
    const after = await t.db.user.findUniqueOrThrow({ where: { id: user.id } });
    assert.equal(after.lastLoginAt?.toISOString(), NOW);
    assert.match(after.passwordHash, /^scrypt\$32768\$8\$3\$/, "la huella se ha rehecho con los parámetros de por defecto");
    assert.equal(await verifyPassword(password, after.passwordHash), true);
  });

  test("en la base no hay ningún token ni contraseña en claro: se buscan en todas las columnas de User y Session", async () => {
    const password = "contraseña-que-no-debe-aparecer-1";
    const newPassword = "otra-contraseña-que-tampoco-2";
    const { user } = await createTestUser(t.db, { password });
    const first = (await login(t, user.email, password)).json() as { token: string };
    const second = (await login(t, user.email, password)).json() as { token: string };
    const change = await t.app.inject({
      method: "POST",
      url: `${ADMIN_PREFIX}/auth/password`,
      headers: { authorization: `Bearer ${first.token}` },
      payload: { currentPassword: password, newPassword },
    });
    assert.equal(change.statusCode, 204);
    const secrets = [password, newPassword, first.token, second.token];

    const rows: Record<string, unknown>[] = [...(await t.db.user.findMany()), ...(await t.db.session.findMany())];
    assert.ok(rows.length >= 3);
    for (const row of rows) {
      for (const [column, value] of Object.entries(row)) {
        const text = value instanceof Date ? value.toISOString() : String(value);
        for (const secret of secrets) assert.ok(!text.includes(secret), `${column} contiene un secreto en claro`);
      }
    }
    const stored = await t.db.session.findUniqueOrThrow({ where: { tokenHash: hashToken(first.token) } });
    assert.match(stored.tokenHash, /^[0-9a-f]{64}$/);

    // Ni siquiera en los ficheros de la base (ni en el diario WAL, que tiene lo último escrito).
    const file = sqliteFilePath(t.config.databaseUrl);
    for (const path of [file, `${file}-wal`]) {
      if (!fs.existsSync(path)) continue;
      const bytes = fs.readFileSync(path);
      for (const secret of secrets) assert.equal(bytes.includes(Buffer.from(secret, "utf8")), false, `${path} contiene un secreto`);
    }
  });

  test("una entrada que no valida da 400 con el campo, y no cuenta como fallo de ese correo", async () => {
    const malformed = await t.app.inject({ method: "POST", url: LOGIN, payload: { email: "no-es-correo", password: "x" } });
    assert.equal(malformed.statusCode, 400);
    assert.deepEqual(malformed.json(), {
      error: { code: "validation_error", message: "Revisa los campos marcados.", fields: { email: ["Escribe un correo válido."] } },
    });
    const extra = await t.app.inject({
      method: "POST",
      url: LOGIN,
      payload: { email: "a@barullo.test", password: "x", role: "admin" },
    });
    assert.equal(extra.statusCode, 400);
    const empty = await t.app.inject({ method: "POST", url: LOGIN, payload: { email: "a@barullo.test", password: "" } });
    assert.deepEqual((empty.json() as { error: { fields: unknown } }).error.fields, { password: ["Escribe la contraseña."] });

    const { user, password } = await createTestUser(t.db);
    for (let i = 0; i < 9; i++) {
      const invalid = await t.app.inject({
        method: "POST",
        url: LOGIN,
        payload: { email: user.email, password: "" },
        remoteAddress: freshIp(),
      });
      assert.equal(invalid.statusCode, 400);
    }
    assert.equal((await login(t, user.email, password)).statusCode, 200, "nueve entradas inválidas no bloquean el correo");
  });
});

describe("registro del acceso", () => {
  test("entrar, fallar, consultar la sesión, cambiar la contraseña y salir no dejan en el registro correos, contraseñas ni tokens", async () => {
    const lines: string[] = [];
    const t = await createTestApp({ now: NOW, env: { LOG_LEVEL: "trace" }, logStream: { write: (line) => lines.push(line) } });
    const secrets: string[] = [];
    try {
      const { user, password } = await createTestUser(t.db, { email: "registro@barullo.test" });
      const newPassword = "nueva-contraseña-del-registro";
      secrets.push(user.email, password, newPassword, "nadie-en-el-registro@barullo.test", "contraseña-equivocada-1");
      await login(t, "nadie-en-el-registro@barullo.test", "contraseña-equivocada-1");
      await login(t, user.email, "contraseña-equivocada-1");
      const response = await login(t, user.email, password);
      const token = (response.json() as { token: string }).token;
      secrets.push(token);
      const headers = { authorization: `Bearer ${token}` };
      await t.app.inject({ method: "GET", url: ME, headers });
      await t.app.inject({ method: "POST", url: `${ADMIN_PREFIX}/auth/password`, headers, payload: { currentPassword: password, newPassword } });
      await t.app.inject({ method: "POST", url: `${ADMIN_PREFIX}/auth/logout`, headers });
    } finally {
      await t.close();
    }
    const log = lines.join("");
    assert.match(log, /\/api\/v1\/admin\/auth\/login/, "las peticiones sí se registran");
    for (const secret of secrets) assert.ok(!log.includes(secret), `el registro contiene ${secret}`);
  });
});

describe("límites de intentos del inicio de sesión", () => {
  let t: TestApp;

  before(async () => {
    t = await createTestApp({ now: NOW });
  });
  after(async () => {
    await t.close();
  });

  test("tras 8 fallos desde una IP, esa IP recibe 429 para ese correo aun con la contraseña buena; desde otra IP entra; pasada la ventana (setNow), la primera vuelve a poder", async () => {
    t.setNow(NOW);
    const ip = "198.51.100.10";
    const { user, password } = await createTestUser(t.db);
    try {
      for (let i = 0; i < 8; i++) {
        const response = await login(t, user.email, `fallo-numero-${i}-xx`, { ip });
        assert.equal(response.statusCode, 401, `fallo ${i + 1}`);
      }
      const blocked = await login(t, user.email, password, { ip });
      assert.equal(blocked.statusCode, 429, "ni con la contraseña buena");
      assert.deepEqual(blocked.json(), RATE_LIMITED);
      assert.equal((await login(t, user.email, password, { ip: "198.51.100.11" })).statusCode, 200, "desde otra IP entra: no hay bloqueo de la cuenta");

      // 10 peticiones desde la primera IP en total: no llega al límite de la ruta (10 por minuto).
      t.setNow(later(15 * MINUTE + 1000));
      assert.equal((await login(t, user.email, password, { ip })).statusCode, 200);
    } finally {
      t.setNow(NOW);
    }
  });

  test("un acierto pone a cero el contador de esa pareja de correo e IP", async () => {
    t.setNow(NOW);
    const ip = "198.51.100.20";
    const { user, password } = await createTestUser(t.db);
    // 4 + 1 + 4 + 1: sin la puesta a cero, el último acierto llegaría tras 8 fallos y daría 429.
    for (let round = 0; round < 2; round++) {
      for (let i = 0; i < 4; i++) assert.equal((await login(t, user.email, `fallo-${round}-${i}-xxxx`, { ip })).statusCode, 401);
      assert.equal((await login(t, user.email, password, { ip })).statusCode, 200, `ronda ${round + 1}`);
    }
  });

  test("el límite por IP da 429 a la undécima petición en un minuto, aunque cada una sea de un correo distinto", async () => {
    const ip = "203.0.113.50";
    for (let i = 0; i < 10; i++) {
      const response = await login(t, `desconocido-${i}@barullo.test`, "una-contraseña-cualquiera", { ip });
      assert.equal(response.statusCode, 401, `petición ${i + 1}`);
    }
    const eleventh = await login(t, "desconocido-10@barullo.test", "una-contraseña-cualquiera", { ip });
    assert.equal(eleventh.statusCode, 429);
    assert.deepEqual(eleventh.json(), RATE_LIMITED);
    assert.ok(eleventh.headers["retry-after"] !== undefined);
    const otherIp = await login(t, "desconocido-10@barullo.test", "una-contraseña-cualquiera", { ip: "203.0.113.51" });
    assert.equal(otherIp.statusCode, 401, "otra IP no está limitada");
  });
});
