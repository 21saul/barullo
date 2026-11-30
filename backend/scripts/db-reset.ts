// Borra la base de datos y la vuelve a crear vacía desde las migraciones.
//   npm run db:reset -- --yes            solo la base
//   npm run db:reset -- --yes --files    además vacía uploads/ y originals/
//   npm run db:reset -- --yes --seed     y después siembra
// Se niega con NODE_ENV=production y sin --yes. Se lanza con el servidor parado.
import "../src/env.ts";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { loadConfig, type Config } from "../src/config.ts";
import { deployMigrations, sqliteFilePath } from "../src/db/index.ts";
import { BACKEND_ROOT } from "../src/paths.ts";
import { fail, messageOf } from "../seed/lib/cli.ts";

const OPTIONS = new Set(["--yes", "--files", "--seed"]);

const args = process.argv.slice(2);
const unknown = args.filter((arg) => !OPTIONS.has(arg));
if (unknown.length > 0) fail(`Opción desconocida: ${unknown.join(" ")}. Se admiten --yes, --files y --seed.`);

if (process.env.NODE_ENV?.trim() === "production") {
  fail("db:reset no se ejecuta con NODE_ENV=production: borraría los datos de verdad.");
}
if (!args.includes("--yes")) {
  fail(
    [
      "db:reset borra la base de datos y la vuelve a crear vacía. Lánzala con el servidor parado. Si es lo que quieres:",
      "  npm run db:reset -- --yes            (añade --files para vaciar también uploads/ y originals/,",
      "                                        y --seed para sembrar después)",
    ].join("\n"),
  );
}

let config: Config;
try {
  config = loadConfig();
} catch (error) {
  fail(messageOf(error));
}

const databaseFile = sqliteFilePath(config.databaseUrl);
try {
  for (const suffix of ["", "-wal", "-shm", "-journal"]) fs.rmSync(`${databaseFile}${suffix}`, { force: true });
} catch (error) {
  fail(`No se pudo borrar ${databaseFile} (${messageOf(error)}). Si el servicio está en marcha, páralo y repite.`);
}

if (args.includes("--files")) {
  for (const dir of [config.uploadsDir, config.originalsDir, config.thumbsDir]) {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
  }
  process.stdout.write("Vaciadas uploads/, originals/ y thumbs/.\n");
}

try {
  deployMigrations(config.databaseUrl);
} catch (error) {
  fail(messageOf(error));
}
process.stdout.write(`Base de datos creada de nuevo, vacía: ${databaseFile}\n`);

if (args.includes("--seed")) {
  const seedScript = path.join(BACKEND_ROOT, "seed", "seed.ts");
  if (!fs.existsSync(seedScript)) {
    process.stdout.write("Todavía no hay siembra (seed/seed.ts): la base se queda vacía.\n");
    process.exit(0);
  }
  const result = spawnSync(process.execPath, ["--import", "tsx", seedScript], { cwd: BACKEND_ROOT, stdio: "inherit" });
  if (result.error) fail(`No se pudo lanzar la siembra: ${result.error.message}`);
  process.exit(result.status ?? 1);
}
