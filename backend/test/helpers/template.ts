// La plantilla de las bases de prueba: una base SQLite ya migrada y vacía, que cada aplicación de prueba copia.
// Se crea una sola vez por versión del esquema y aguanta a varios procesos creándola a la vez.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { deployMigrations } from "../../src/db/index.ts";
import { BACKEND_ROOT } from "../../src/paths.ts";

/** Carpeta temporal de las pruebas: la plantilla y una carpeta por aplicación de prueba. */
export const TEST_TMP_DIR = path.join(os.tmpdir(), "barullo-backend-test");

const SCHEMA_FILE = path.join(BACKEND_ROOT, "prisma", "schema.prisma");
const MIGRATIONS_DIR = path.join(BACKEND_ROOT, "prisma", "migrations");

function migrationFiles(): string[] {
  return fs
    .readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(MIGRATIONS_DIR, entry.name, "migration.sql"))
    .filter((file) => fs.existsSync(file))
    .sort();
}

/** SHA-256 corto del esquema y de todas las migraciones: un cambio en cualquiera da otra plantilla. */
function fingerprint(): string {
  const hash = crypto.createHash("sha256");
  for (const file of [SCHEMA_FILE, ...migrationFiles()]) {
    hash.update(path.relative(BACKEND_ROOT, file).replaceAll("\\", "/"));
    hash.update("\0");
    hash.update(fs.readFileSync(file));
    hash.update("\0");
  }
  return hash.digest("hex").slice(0, 16);
}

function removeDatabaseFiles(file: string): void {
  for (const suffix of ["", "-journal", "-wal", "-shm"]) fs.rmSync(`${file}${suffix}`, { force: true });
}

/** Ruta de una base SQLite ya migrada y vacía. La primera llamada la crea; las siguientes la reutilizan. */
export function ensureTemplateDb(): string {
  const template = path.join(TEST_TMP_DIR, `template-${fingerprint()}.db`);
  if (fs.existsSync(template)) return template;

  fs.mkdirSync(TEST_TMP_DIR, { recursive: true });
  // Cada proceso migra su propio fichero y lo pone en su sitio con un renombrado, que no deja nunca una plantilla
  // a medias a la vista de los demás.
  const candidate = path.join(TEST_TMP_DIR, `building-${process.pid}-${crypto.randomBytes(6).toString("hex")}.db`);
  try {
    deployMigrations(`file:${candidate.replaceAll("\\", "/")}`, { silent: true });
    try {
      fs.renameSync(candidate, template);
    } catch (error) {
      // Otro proceso llegó antes y su plantilla está en uso: vale la suya.
      if (!fs.existsSync(template)) throw error;
    }
  } finally {
    removeDatabaseFiles(candidate);
  }
  return template;
}
