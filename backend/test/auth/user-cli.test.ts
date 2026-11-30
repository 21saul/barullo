// `npm run user` lanzado como proceso hijo contra la base de una aplicación de prueba (DATABASE_URL en su entorno),
// mientras la aplicación la tiene abierta: como cuando se usa con el servidor en marcha.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { BACKEND_ROOT } from "../../src/paths.ts";
import { ADMIN_PREFIX } from "../../src/lib/http.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";
import { createTestUser } from "../helpers/auth.ts";

const USER_SCRIPT = path.join(BACKEND_ROOT, "scripts", "user.ts");

type Run = { status: number | null; stdout: string; stderr: string };

describe("npm run user", () => {
  let t: TestApp;
  let ip = 0;

  before(async () => {
    t = await createTestApp();
  });
  after(async () => {
    await t.close();
  });

  function cli(args: string[], env: Record<string, string> = {}): Run {
    const result = spawnSync(process.execPath, ["--import", "tsx", USER_SCRIPT, ...args], {
      cwd: BACKEND_ROOT,
      // USER_PASSWORD vacía cuenta como no puesta (y así no la rellena un .env que la tuviera).
      env: { ...process.env, NODE_ENV: "test", DATA_DIR: t.dataDir, DATABASE_URL: t.config.databaseUrl, USER_PASSWORD: "", ...env },
      encoding: "utf8",
      windowsHide: true,
    });
    return { status: result.status, stdout: result.stdout, stderr: result.stderr };
  }

  function succeeded(run: Run): Run {
    assert.equal(run.status, 0, `la orden falló:\n${run.stdout}\n${run.stderr}`);
    return run;
  }

  async function login(email: string, password: string): Promise<{ status: number; token?: string }> {
    ip += 1;
    const response = await t.app.inject({
      method: "POST",
      url: `${ADMIN_PREFIX}/auth/login`,
      payload: { email, password },
      remoteAddress: `10.2.0.${ip}`,
    });
    return response.statusCode === 200
      ? { status: 200, token: (response.json() as { token: string }).token }
      : { status: response.statusCode };
  }

  async function me(token: string | undefined): Promise<number> {
    const response = await t.app.inject({ method: "GET", url: `${ADMIN_PREFIX}/auth/me`, headers: { authorization: `Bearer ${token ?? ""}` } });
    return response.statusCode;
  }

  test("crear: con --email, --name, --role y --password; el correo se guarda en minúsculas y la contraseña sirve para entrar", async () => {
    const run = succeeded(
      cli(["create", "--email", "  Nueva@Barullo.Test ", "--name", "Nueva Persona", "--role", "admin", "--password", "contraseña-de-la-cli-1"]),
    );
    assert.match(run.stdout, /Usuario creado: nueva@barullo\.test \(admin\)\./);
    assert.doesNotMatch(run.stdout, /contraseña-de-la-cli-1/, "no repite la contraseña dada");
    const user = await t.db.user.findUniqueOrThrow({ where: { email: "nueva@barullo.test" } });
    assert.equal(user.name, "Nueva Persona");
    assert.equal(user.role, "admin");
    assert.equal(user.isActive, true);
    assert.equal((await login("nueva@barullo.test", "contraseña-de-la-cli-1")).status, 200);
  });

  test("crear: rol editor por defecto; sin --password toma USER_PASSWORD", async () => {
    succeeded(cli(["create", "--email", "variable@barullo.test", "--name", "Con variable"], { USER_PASSWORD: "de-la-variable-123" }));
    const user = await t.db.user.findUniqueOrThrow({ where: { email: "variable@barullo.test" } });
    assert.equal(user.role, "editor");
    assert.equal((await login("variable@barullo.test", "de-la-variable-123")).status, 200);
  });

  test("crear: sin --password ni USER_PASSWORD genera una de 20 caracteres y la muestra una sola vez", async () => {
    const run = succeeded(cli(["create", "--email", "generada@barullo.test", "--name", "Generada"]));
    const shown = [...run.stdout.matchAll(/no se vuelve a mostrar\): (\S+)/g)].map((match) => match[1]);
    assert.equal(shown.length, 1);
    const password = shown[0] ?? "";
    assert.equal(password.length, 20);
    assert.equal(run.stdout.split(password).length - 1, 1, "aparece una sola vez");
    assert.equal((await login("generada@barullo.test", password)).status, 200);
  });

  test("un correo repetido sale con código 1 y un mensaje claro, y no crea nada", async () => {
    succeeded(cli(["create", "--email", "repetido@barullo.test", "--name", "Primero", "--password", "contraseña-primera-1"]));
    const second = cli(["create", "--email", "REPETIDO@barullo.test", "--name", "Segundo", "--password", "contraseña-segunda-2"]);
    assert.equal(second.status, 1);
    assert.match(second.stderr, /Ya hay un usuario con ese correo\./);
    assert.equal(await t.db.user.count({ where: { email: "repetido@barullo.test" } }), 1);
    assert.equal((await t.db.user.findUniqueOrThrow({ where: { email: "repetido@barullo.test" } })).name, "Primero");
  });

  async function loginWithUsername(username: string, password: string): Promise<number> {
    ip += 1;
    const response = await t.app.inject({
      method: "POST",
      url: `${ADMIN_PREFIX}/auth/login`,
      payload: { username, password },
      remoteAddress: `10.2.1.${ip}`,
    });
    return response.statusCode;
  }

  test("crear con --username: se guarda en minúsculas y sirve para entrar; repetido, sale con 1 y dice que es el nombre de usuario", async () => {
    const run = succeeded(
      cli(["create", "--email", "club@barullo.test", "--username", "Barullo", "--name", "Barullo", "--role", "admin", "--password", "contraseña-del-club-1"]),
    );
    assert.match(run.stdout, /Usuario creado: club@barullo\.test \(admin\)\./);
    assert.match(run.stdout, /Entra también con el nombre de usuario: barullo\./);
    assert.equal((await t.db.user.findUniqueOrThrow({ where: { email: "club@barullo.test" } })).username, "barullo");
    assert.equal(await loginWithUsername("barullo", "contraseña-del-club-1"), 200);
    assert.equal((await login("club@barullo.test", "contraseña-del-club-1")).status, 200);

    const again = cli(["create", "--email", "otro@barullo.test", "--username", "BARULLO", "--name", "Otro", "--password", "contraseña-de-otro-12"]);
    assert.equal(again.status, 1);
    assert.match(again.stderr, /Ya hay un usuario con ese nombre de usuario\./);
    assert.equal(await t.db.user.count({ where: { email: "otro@barullo.test" } }), 0);
    failsWith(["create", "--email", "malo@barullo.test", "--username", "con espacios", "--name", "Malo", "--password", "contraseña-larga-1"], /--username: /);
    failsWith(["create", "--email", "malo@barullo.test", "--username", "a@b.es", "--name", "Malo", "--password", "contraseña-larga-1"], /--username: /);
  });

  test("username: pone, cambia y quita el nombre de usuario de un correo; el de otro no se puede coger", async () => {
    const { user, password } = await createTestUser(t.db);
    const other = await createTestUser(t.db, { username: "ocupado" });
    assert.match(succeeded(cli(["username", "--email", user.email, "--username", "Taquilla"])).stdout, /Nombre de usuario de .*: taquilla\./);
    assert.equal(await loginWithUsername("taquilla", password), 200);
    succeeded(cli(["username", "--email", user.email, "--username", "puerta"]));
    assert.equal(await loginWithUsername("taquilla", password), 401);
    assert.equal(await loginWithUsername("puerta", password), 200);

    const taken = cli(["username", "--email", user.email, "--username", "ocupado"]);
    assert.equal(taken.status, 1);
    assert.match(taken.stderr, /Ya hay un usuario con ese nombre de usuario\./);
    assert.equal((await t.db.user.findUniqueOrThrow({ where: { id: other.user.id } })).username, "ocupado");

    assert.match(succeeded(cli(["username", "--email", user.email])).stdout, /Nombre de usuario quitado/);
    assert.equal((await t.db.user.findUniqueOrThrow({ where: { id: user.id } })).username, null);
    assert.equal(await loginWithUsername("puerta", password), 401);
    assert.equal((await login(user.email, password)).status, 200);
    failsWith(["username", "--email", "nadie@barullo.test", "--username", "nadie"], /No hay ningún usuario con ese correo\./);
  });

  test("listar: una tabla con correo, nombre de usuario, nombre, rol, activo y último acceso", async () => {
    const { user, password } = await createTestUser(t.db, { name: "Lista Prueba", role: "admin" });
    assert.equal((await login(user.email, password)).status, 200);
    const inactive = await createTestUser(t.db, { name: "Inactiva Prueba", isActive: false, username: "inactiva.lista" });
    const run = succeeded(cli(["list"]));
    assert.match(run.stdout, /CORREO\s+USUARIO\s+NOMBRE\s+ROL\s+ACTIVO\s+ÚLTIMO ACCESO/);
    const line = run.stdout.split(/\r?\n/).find((text) => text.startsWith(user.email)) ?? "";
    assert.match(line, /Lista Prueba\s+admin\s+sí\s+\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    const inactiveLine = run.stdout.split(/\r?\n/).find((text) => text.startsWith(inactive.user.email)) ?? "";
    assert.match(inactiveLine, /\s+inactiva\.lista\s+Inactiva Prueba\s+editor\s+no\s+nunca$/);
    assert.match(line, /^\S+\s+-\s+Lista Prueba\s/, "sin nombre de usuario, un guion");
    assert.doesNotMatch(run.stdout, /scrypt\$/, "no enseña huellas");
  });

  test("desactivar: el usuario ya no entra y sus sesiones dejan de valer; activar lo devuelve", async () => {
    const { user, password } = await createTestUser(t.db);
    const { token } = await login(user.email, password);
    assert.equal(await me(token), 200);

    const run = succeeded(cli(["deactivate", "--email", user.email]));
    assert.match(run.stdout, /Usuario desactivado/);
    assert.equal(await me(token), 401, "la sesión abierta deja de valer");
    assert.equal(await t.db.session.count({ where: { userId: user.id } }), 0);
    assert.equal((await login(user.email, password)).status, 401);

    succeeded(cli(["activate", "--email", user.email]));
    assert.equal((await login(user.email, password)).status, 200);
  });

  test("cambiar la contraseña: la nueva sirve, la vieja no, y se cierran todas sus sesiones", async () => {
    const { user, password } = await createTestUser(t.db);
    const first = await login(user.email, password);
    const second = await login(user.email, password);
    const run = succeeded(cli(["password", "--email", user.email, "--password", "cambiada-desde-la-cli"]));
    assert.match(run.stdout, /Contraseña cambiada/);
    assert.equal(await me(first.token), 401);
    assert.equal(await me(second.token), 401);
    assert.equal((await login(user.email, password)).status, 401);
    assert.equal((await login(user.email, "cambiada-desde-la-cli")).status, 200);
  });

  function failsWith(args: string[], expected: RegExp): void {
    const run = cli(args);
    assert.equal(run.status, 1, args.join(" "));
    assert.match(run.stderr, expected, args.join(" "));
  }

  test("una opción que no vale sale con código 1 y dice cuál y por qué, sin crear nada", async () => {
    const before = await t.db.user.count();
    failsWith(["create", "--email", "corta@barullo.test", "--name", "Corta", "--password", "corta"], /--password: Como mínimo 12 caracteres\./);
    failsWith(["create", "--email", "rol@barullo.test", "--name", "Rol", "--role", "jefe", "--password", "contraseña-larga-1"], /--role: /);
    failsWith(["create", "--email", "no-es-correo", "--name", "X", "--password", "contraseña-larga-1"], /--email: /);
    failsWith(["create", "--name", "Sin correo"], /Falta --email\./);
    assert.equal(await t.db.user.count(), before);
  });

  test("desactivar o cambiar la contraseña de un correo que no existe sale con código 1", () => {
    failsWith(["deactivate", "--email", "nadie@barullo.test"], /No hay ningún usuario con ese correo\./);
    failsWith(["password", "--email", "nadie@barullo.test", "--password", "contraseña-larga-1"], /No hay ningún usuario con ese correo\./);
  });

  test("una orden o una opción desconocidas salen con código 1; --help muestra el uso y sale con 0; sin orden, el uso y 1", () => {
    failsWith(["borrar", "--email", "a@barullo.test"], /Orden desconocida: borrar\./);
    failsWith(["list", "--color"], /Opción desconocida: --color\./);
    const help = cli(["--help"]);
    assert.equal(help.status, 0);
    assert.match(help.stdout, /Uso: npm run user -- <orden>/);
    const none = cli([]);
    assert.equal(none.status, 1);
    assert.match(none.stdout, /Uso: npm run user -- <orden>/);
  });
});
