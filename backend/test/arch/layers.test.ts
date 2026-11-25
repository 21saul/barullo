// Vigila las capas (skill barullo-backend §6): Prisma solo en src/db/ y en los *.data.ts, nada exclusivo de un
// motor, y process.env solo donde se lee la configuración. Los fallos dicen fichero y línea.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";
import { BACKEND_ROOT } from "../../src/paths.ts";

const SRC = path.join(BACKEND_ROOT, "src");
const GENERATED = path.join(SRC, "generated");

/**
 * Dónde se puede leer process.env. migrate.ts no lee la configuración: pasa el entorno entero a la CLI de Prisma,
 * que es otro proceso, con la URL de la base cambiada (en Windows, Node no arranca sin el resto del entorno).
 */
const PROCESS_ENV_ALLOWED = new Set(["src/config.ts", "src/env.ts", "src/db/migrate.ts"]);

type SourceFile = { relative: string; lines: string[] };

function sourceFiles(dir: string): SourceFile[] {
  const files: SourceFile[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (fullPath !== GENERATED) files.push(...sourceFiles(fullPath));
    } else if (/\.(ts|mts|cts)$/.test(entry.name)) {
      files.push({
        relative: path.relative(BACKEND_ROOT, fullPath).replaceAll("\\", "/"),
        lines: fs.readFileSync(fullPath, "utf8").split(/\r?\n/),
      });
    }
  }
  return files;
}

/** Nombres de los modelos como los usa el cliente: `event`, `eventGenre`… Salen del esquema. */
function clientModelNames(): string[] {
  const schema = fs.readFileSync(path.join(BACKEND_ROOT, "prisma", "schema.prisma"), "utf8");
  return [...schema.matchAll(/^model\s+(\w+)\s*\{/gm)].map((match) => {
    const name = match[1] ?? "";
    return name.charAt(0).toLowerCase() + name.slice(1);
  });
}

function findings(files: SourceFile[], applies: (file: SourceFile) => boolean, pattern: RegExp): string[] {
  const found: string[] = [];
  for (const file of files) {
    if (!applies(file)) continue;
    file.lines.forEach((line, index) => {
      if (pattern.test(line)) found.push(`${file.relative}:${index + 1}: ${line.trim()}`);
    });
  }
  return found;
}

/** El instante actual sin pasar por el reloj inyectable. `new Date(valor)` sí vale: convierte, no mira el reloj. */
const READS_REAL_CLOCK = /\bDate\.now\(|\bnew Date\(\s*\)/;

const files = sourceFiles(SRC);
const inDb = (file: SourceFile): boolean => file.relative.startsWith("src/db/");
/** Donde las pruebas fijan el reloj, el instante se pide con app.now() o ctx.now. */
const usesInjectedClock = (file: SourceFile): boolean =>
  file.relative.startsWith("src/modules/") || file.relative.startsWith("src/auth/");
const isDataLayer = (file: SourceFile): boolean => file.relative.endsWith(".data.ts");
const models = clientModelNames().join("|");

describe("capas del código (src/, sin src/generated/)", () => {
  test("recorre los ficheros de src/ y deja fuera src/generated/", () => {
    assert.ok(files.some((file) => file.relative === "src/app.ts"));
    assert.ok(files.every((file) => !file.relative.startsWith("src/generated/")));
    assert.equal(clientModelNames().length, 22);
  });

  test("fuera de src/db/ nadie importa el cliente generado ni paquetes @prisma/", () => {
    const imports = /(?:\bfrom\s*|\bimport\s*\(?\s*)["']([^"']*(?:generated\/prisma|@prisma\/)[^"']*)["']/;
    assert.deepEqual(findings(files, (file) => !inDb(file), imports), []);
  });

  test("fuera de src/db/ y de los *.data.ts nadie usa el cliente (db.<modelo>., tx.<modelo>., $transaction)", () => {
    const usage = new RegExp(`\\b(?:db|tx)\\.(?:${models})\\.|\\$transaction\\b`);
    assert.deepEqual(findings(files, (file) => !inDb(file) && !isDataLayer(file), usage), []);
  });

  test("$queryRaw y $executeRaw (y sus variantes Unsafe) solo aparecen en src/db/", () => {
    assert.deepEqual(findings(files, (file) => !inDb(file), /\$(?:queryRaw|executeRaw)/), []);
  });

  test("no aparecen skipDuplicates, insensitive, createManyAndReturn ni updateManyAndReturn", () => {
    const engineSpecific = /\b(?:skipDuplicates|insensitive|createManyAndReturn|updateManyAndReturn)\b/;
    assert.deepEqual(findings(files, () => true, engineSpecific), []);
  });

  test("process.env solo aparece en src/config.ts y src/env.ts (y en src/db/migrate.ts, que lo pasa a la CLI)", () => {
    const processEnv = /\bprocess\.env\b/;
    assert.deepEqual(findings(files, (file) => !PROCESS_ENV_ALLOWED.has(file.relative), processEnv), []);
  });

  test("en src/modules/ y src/auth/ no aparecen Date.now( ni new Date() sin argumentos: el instante es app.now() o ctx.now", () => {
    assert.deepEqual(findings(files, usesInjectedClock, READS_REAL_CLOCK), []);
  });

  test("las comprobaciones detectan una infracción (con fichero y línea)", () => {
    const fake: SourceFile[] = [
      { relative: "src/modules/agenda/events.routes.ts", lines: ['import { Prisma } from "../../generated/prisma/client.ts";'] },
      { relative: "src/modules/agenda/events.routes.ts", lines: ["", "  const rows = await ctx.db.event.findMany();"] },
      { relative: "src/lib/slug.ts", lines: ["const x = process.env.SITE_TZ;"] },
      {
        relative: "src/auth/sessions.data.ts",
        lines: ["const now = new Date();", "const ms = Date.now();", "const startsAt = new Date(row.startsAt);"],
      },
    ];
    assert.deepEqual(findings(fake, usesInjectedClock, READS_REAL_CLOCK), [
      "src/auth/sessions.data.ts:1: const now = new Date();",
      "src/auth/sessions.data.ts:2: const ms = Date.now();",
    ]);
    assert.deepEqual(findings([{ relative: "src/lib/dates.ts", lines: ["new Date()"] }], usesInjectedClock, READS_REAL_CLOCK), []);
    assert.deepEqual(findings(fake, (file) => !inDb(file), /generated\/prisma/), [
      'src/modules/agenda/events.routes.ts:1: import { Prisma } from "../../generated/prisma/client.ts";',
    ]);
    const usage = new RegExp(`\\b(?:db|tx)\\.(?:${models})\\.`);
    assert.deepEqual(findings(fake, (file) => !isDataLayer(file), usage), [
      "src/modules/agenda/events.routes.ts:2: const rows = await ctx.db.event.findMany();",
    ]);
    assert.equal(findings(fake, (file) => !PROCESS_ENV_ALLOWED.has(file.relative), /\bprocess\.env\b/).length, 1);
  });
});
