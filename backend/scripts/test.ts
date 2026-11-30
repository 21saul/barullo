// Ejecutor de pruebas: `npm test` pasa todas; `npm test -- test/agenda test/core/health.test.ts`, solo esas carpetas
// y ficheros. Reúne los *.test.ts, se asegura de que existe la plantilla de base y lanza node:test con tsx.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { BACKEND_ROOT } from "../src/paths.ts";
import { ensureTemplateDb } from "../test/helpers/template.ts";
import { fail, messageOf } from "../seed/lib/cli.ts";

const TEST_FILE = /\.test\.ts$/;
const SKIPPED_DIRECTORIES = new Set(["node_modules", "generated", "data"]);

/**
 * Cuántos ficheros de prueba se ejecutan a la vez (cada uno es un proceso con su aplicación y su base). Por defecto,
 * hasta 4. La variable TEST_CONCURRENCY lo cambia: 1 o 2 en un equipo cargado o con poca memoria libre.
 */
function concurrency(): number {
  const requested = Number(process.env.TEST_CONCURRENCY);
  if (Number.isInteger(requested) && requested >= 1) return requested;
  return Math.max(1, Math.min(4, os.availableParallelism() - 1));
}

function collectTests(target: string, found: Set<string>): void {
  const stats = fs.statSync(target);
  if (stats.isFile()) {
    found.add(target);
    return;
  }
  for (const entry of fs.readdirSync(target, { withFileTypes: true })) {
    const entryPath = path.join(target, entry.name);
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRECTORIES.has(entry.name)) collectTests(entryPath, found);
    } else if (entry.isFile() && TEST_FILE.test(entry.name)) {
      found.add(entryPath);
    }
  }
}

const requested = process.argv.slice(2);
const targets = requested.length > 0 ? requested : ["test"];
const files = new Set<string>();
for (const target of targets) {
  const fullPath = path.resolve(process.cwd(), target);
  if (!fs.existsSync(fullPath)) fail(`No existe: ${target}`);
  if (fs.statSync(fullPath).isFile() && !TEST_FILE.test(fullPath)) fail(`No es un fichero de prueba (*.test.ts): ${target}`);
  collectTests(fullPath, files);
}
if (files.size === 0) fail(`No hay ningún fichero de prueba (*.test.ts) en: ${targets.join(", ")}`);

try {
  ensureTemplateDb();
} catch (error) {
  fail(`No se pudo preparar la base de prueba.\n${messageOf(error)}`);
}

const testFiles = [...files].map((file) => path.relative(BACKEND_ROOT, file).replaceAll("\\", "/")).sort();
const result = spawnSync(
  process.execPath,
  [
    "--import",
    "tsx",
    "--test",
    "--test-reporter=spec",
    "--test-timeout=60000",
    `--test-concurrency=${concurrency()}`,
    ...testFiles,
  ],
  { cwd: BACKEND_ROOT, stdio: "inherit", env: { ...process.env, NODE_ENV: "test" } },
);
if (result.error) fail(`No se pudo lanzar node --test: ${result.error.message}`);
process.exit(result.status ?? 1);
