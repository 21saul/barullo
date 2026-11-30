// Gestión de usuarios por línea de órdenes. No hay registro ni gestión de usuarios por la API (plan §6.5).
//   npm run user -- create --email <correo> --name "<nombre>" [--username <usuario>] [--role admin|editor] [--password <contraseña>]
//   npm run user -- list
//   npm run user -- username --email <correo> [--username <usuario>]   (sin --username, se lo quita)
//   npm run user -- deactivate --email <correo>      (cierra sus sesiones)
//   npm run user -- activate --email <correo>
//   npm run user -- password --email <correo> [--password <contraseña>]   (cierra todas sus sesiones)
// No es interactiva: sale con 0 si va bien y con 1, y un mensaje, si no. Se puede lanzar con el servidor en marcha.
import "../src/env.ts";
import "../src/lib/zod-locale.ts";
import crypto from "node:crypto";
import { parseArgs } from "node:util";
import type { z } from "zod";
import { zPassword } from "../src/auth/passwords.ts";
import {
  createUser,
  findUserByEmail,
  listUsers,
  setUserActive,
  setUserPassword,
  setUsername,
} from "../src/auth/users.data.ts";
import { loadConfig, type Config } from "../src/config.ts";
import { closeDatabase, openDatabase, type Db } from "../src/db/index.ts";
import { zRole } from "../src/domain/lists.ts";
import { toLocalDateTime } from "../src/lib/dates.ts";
import { AppError } from "../src/lib/errors.ts";
import { zEmail, zShort, zUsername } from "../src/lib/text.ts";
import { messageOf } from "../seed/lib/cli.ts";

const USAGE = `Uso: npm run user -- <orden> [opciones]

Órdenes:
  create --email <correo> --name "<nombre>" [--username <usuario>] [--role admin|editor] [--password <contraseña>]
      Crea un usuario. Rol por defecto: editor. Con --username puede entrar también con ese nombre, sin el correo.
  list
      Lista los usuarios: correo, nombre de usuario, nombre, rol, si está activo y su último acceso.
  username --email <correo> [--username <usuario>]
      Pone o cambia el nombre de usuario. Sin --username, se lo quita.
  deactivate --email <correo>
      Desactiva al usuario y cierra todas sus sesiones.
  activate --email <correo>
      Vuelve a activar al usuario.
  password --email <correo> [--password <contraseña>]
      Cambia la contraseña y cierra todas sus sesiones.

Sin --password, la contraseña se toma de la variable USER_PASSWORD; si tampoco está, se genera una de
20 caracteres y se muestra una sola vez. Una contraseña dada a mano tiene que tener entre 12 y 200 caracteres.
`;

const COMMANDS = new Set(["create", "list", "username", "deactivate", "activate", "password"]);
const GENERATED_LENGTH = 20;
const GENERATED_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

/** Un fallo con un mensaje para quien lanza la orden: sale con 1 sin pila. */
class UsageError extends Error {}

type Options = { email?: string; username?: string; name?: string; role?: string; password?: string; help?: boolean };

/** Los errores de parseArgs vienen en inglés: los dos habituales, en castellano. */
function argumentProblem(error: unknown): string {
  const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
  const message = messageOf(error);
  const option = /'(--?[\w-]+)/.exec(message)?.[1];
  if (code === "ERR_PARSE_ARGS_UNKNOWN_OPTION" && option !== undefined) return `Opción desconocida: ${option}.`;
  if (code === "ERR_PARSE_ARGS_INVALID_OPTION_VALUE" && option !== undefined) return `${option} necesita un valor.`;
  return message;
}

function parse(argv: string[]): { command: string | undefined; options: Options } {
  let parsed: { values: Options; positionals: string[] };
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      strict: true,
      options: {
        email: { type: "string" },
        username: { type: "string" },
        name: { type: "string" },
        role: { type: "string" },
        password: { type: "string" },
        help: { type: "boolean", short: "h" },
      },
    });
  } catch (error) {
    throw new UsageError(argumentProblem(error));
  }
  if (parsed.positionals.length > 1) throw new UsageError(`Sobra: ${parsed.positionals.slice(1).join(" ")}.`);
  return { command: parsed.positionals[0], options: parsed.values };
}

/** Valida una opción con su esquema; si falta o no vale, un UsageError con la opción y el motivo. */
function check<T>(option: string, schema: z.ZodType<T>, value: unknown): T {
  if (value === undefined) throw new UsageError(`Falta --${option}.`);
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw new UsageError(`--${option}: ${result.error.issues.map((issue) => issue.message).join(" ")}`);
}

function generatePassword(): string {
  let password = "";
  for (let i = 0; i < GENERATED_LENGTH; i++) password += GENERATED_ALPHABET[crypto.randomInt(GENERATED_ALPHABET.length)];
  return password;
}

/** La contraseña de --password, o de USER_PASSWORD, o una generada (y entonces `generated` es true). */
function choosePassword(options: Options): { password: string; generated: boolean } {
  const given = options.password ?? (process.env.USER_PASSWORD || undefined);
  if (given === undefined) return { password: generatePassword(), generated: true };
  const source = options.password === undefined ? "USER_PASSWORD" : "password";
  const result = zPassword().safeParse(given);
  if (!result.success) {
    const message = result.error.issues.map((issue) => issue.message).join(" ");
    throw new UsageError(source === "password" ? `--password: ${message}` : `USER_PASSWORD: ${message}`);
  }
  return { password: result.data, generated: false };
}

function announceGenerated(password: string): void {
  process.stdout.write(`Contraseña generada (apúntala ahora: no se vuelve a mostrar): ${password}\n`);
}

function table(rows: string[][]): string {
  const widths = rows[0]?.map((_, column) => Math.max(...rows.map((row) => (row[column] ?? "").length))) ?? [];
  return rows.map((row) => row.map((cell, column) => cell.padEnd(widths[column] ?? 0)).join("  ").trimEnd()).join("\n");
}

async function run(command: string, options: Options, db: Db, config: Config): Promise<void> {
  switch (command) {
    case "create": {
      const email = check("email", zEmail(), options.email);
      const username = options.username === undefined ? null : check("username", zUsername(), options.username);
      const name = check("name", zShort(), options.name);
      const role = options.role === undefined ? "editor" : check("role", zRole, options.role);
      const { password, generated } = choosePassword(options);
      const user = await createUser(db, { email, username, name, role, password });
      process.stdout.write(`Usuario creado: ${user.email} (${user.role}).\n`);
      if (username !== null) process.stdout.write(`Entra también con el nombre de usuario: ${username}.\n`);
      if (generated) announceGenerated(password);
      return;
    }
    case "list": {
      const users = await listUsers(db);
      if (users.length === 0) {
        process.stdout.write("No hay ningún usuario. Créalo con: npm run user -- create --email <correo> --name \"<nombre>\"\n");
        return;
      }
      const rows = users.map((user) => [
        user.email,
        user.username ?? "-",
        user.name,
        user.role,
        user.isActive ? "sí" : "no",
        user.lastLoginAt === null ? "nunca" : toLocalDateTime(user.lastLoginAt, config.siteTz).replace("T", " "),
      ]);
      process.stdout.write(`${table([["CORREO", "USUARIO", "NOMBRE", "ROL", "ACTIVO", "ÚLTIMO ACCESO"], ...rows])}\n`);
      process.stdout.write(`${users.length} ${users.length === 1 ? "usuario" : "usuarios"}. Horas de ${config.siteTz}.\n`);
      return;
    }
    case "username": {
      const email = check("email", zEmail(), options.email);
      const username = options.username === undefined ? null : check("username", zUsername(), options.username);
      await setUsername(db, email, username);
      process.stdout.write(
        username === null
          ? `Nombre de usuario quitado: ${email} entra solo con su correo.\n`
          : `Nombre de usuario de ${email}: ${username}.\n`,
      );
      return;
    }
    case "deactivate":
    case "activate": {
      const email = check("email", zEmail(), options.email);
      const isActive = command === "activate";
      await setUserActive(db, email, isActive);
      process.stdout.write(
        isActive ? `Usuario activado: ${email}.\n` : `Usuario desactivado: ${email}. Sus sesiones se han cerrado.\n`,
      );
      return;
    }
    case "password": {
      const email = check("email", zEmail(), options.email);
      const user = await findUserByEmail(db, email);
      if (user === null) throw new UsageError("No hay ningún usuario con ese correo.");
      const { password, generated } = choosePassword(options);
      await setUserPassword(db, user.id, password);
      process.stdout.write(`Contraseña cambiada para ${user.email}. Se han cerrado todas sus sesiones.\n`);
      if (generated) announceGenerated(password);
      return;
    }
    default:
      throw new UsageError(`Orden desconocida: ${command}.`);
  }
}

async function main(argv: string[]): Promise<number> {
  let command: string | undefined;
  let options: Options;
  try {
    ({ command, options } = parse(argv));
  } catch (error) {
    process.stderr.write(`${messageOf(error)}\n\n${USAGE}`);
    return 1;
  }
  if (options.help) {
    process.stdout.write(USAGE);
    return 0;
  }
  if (command === undefined) {
    process.stdout.write(USAGE);
    return 1;
  }
  if (!COMMANDS.has(command)) {
    process.stderr.write(`Orden desconocida: ${command}.\n\n${USAGE}`);
    return 1;
  }

  let config: Config;
  let db: Db;
  try {
    config = loadConfig();
    db = await openDatabase(config.databaseUrl);
  } catch (error) {
    process.stderr.write(`${messageOf(error)}\n`);
    return 1;
  }
  try {
    await run(command, options, db, config);
    return 0;
  } catch (error) {
    if (error instanceof UsageError || error instanceof AppError) {
      process.stderr.write(`${error.message}\n`);
      return 1;
    }
    process.stderr.write(`No se pudo completar la orden: ${messageOf(error)}\n`);
    return 1;
  } finally {
    await closeDatabase(db);
  }
}

process.exitCode = await main(process.argv.slice(2));
