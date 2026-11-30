// Vigila que el esquema siga siendo portable a MySQL (plan §5.1): si falla, el cambio de esquema rompe una regla.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";
import { BACKEND_ROOT } from "../../src/paths.ts";

const SCHEMA_FILE = path.join(BACKEND_ROOT, "prisma", "schema.prisma");
const FORBIDDEN_TYPES = new Set(["Json", "Decimal", "BigInt", "Bytes", "Unsupported"]);
const ID_FIELD = /^id\s+Int\s+@id\s+@default\(autoincrement\(\)\)$/;
const EXPECTED_MODELS = 22;

type Block = { kind: string; name: string; startLine: number; lines: { number: number; text: string }[] };

/** Quita el comentario de una línea (`//` y `///`). El esquema no tiene `//` dentro de textos. */
function withoutComment(line: string): string {
  const start = line.indexOf("//");
  return (start === -1 ? line : line.slice(0, start)).trim();
}

function blocksOf(schema: string): Block[] {
  const blocks: Block[] = [];
  let current: Block | null = null;
  schema.split(/\r?\n/).forEach((raw, index) => {
    const number = index + 1;
    const line = withoutComment(raw);
    if (current === null) {
      const opening = /^(\w+)\s+(\w+)\s*\{$/.exec(line);
      if (opening) current = { kind: opening[1] ?? "", name: opening[2] ?? "", startLine: number, lines: [] };
    } else if (line === "}") {
      blocks.push(current);
      current = null;
    } else {
      current.lines.push({ number, text: raw });
    }
  });
  return blocks;
}

/** Problemas de portabilidad de un esquema, con su línea. Vacío si cumple todas las reglas. */
function schemaProblems(schema: string): string[] {
  const problems: string[] = [];
  const blocks = blocksOf(schema);

  for (const block of blocks) {
    if (block.kind === "enum") {
      problems.push(`línea ${block.startLine}: bloque enum ${block.name} (los valores cerrados son String validados con zod)`);
    }
    if (block.kind === "datasource") {
      const provider = block.lines.map((line) => /^provider\s*=\s*"([^"]*)"$/.exec(withoutComment(line.text)))
        .find((match) => match !== null);
      if (provider?.[1] !== "sqlite") {
        problems.push(`línea ${block.startLine}: el proveedor de ${block.name} es «${provider?.[1] ?? "?"}», no sqlite`);
      }
    }
    if (block.kind !== "model") continue;

    if (!block.lines.some((line) => ID_FIELD.test(withoutComment(line.text).replace(/\s+/g, " ")))) {
      problems.push(`línea ${block.startLine}: el modelo ${block.name} no tiene id Int @id @default(autoincrement())`);
    }
    for (const line of block.lines) {
      const code = withoutComment(line.text);
      if (code === "" || code.startsWith("@@")) continue;
      const field = /^(\w+)\s+([A-Za-z_]\w*)/.exec(code);
      if (field?.[2] !== undefined && FORBIDDEN_TYPES.has(field[2])) {
        problems.push(`línea ${line.number}: ${block.name}.${field[1]} es de tipo ${field[2]}`);
      }
      if (code.includes("@db.")) {
        problems.push(`línea ${line.number}: ${block.name} usa un tipo nativo @db.`);
      }
      if (/\/\/\s*@texto\s+largo/.test(line.text) && code.includes("@default")) {
        problems.push(`línea ${line.number}: ${block.name}.${field?.[1] ?? "?"} es @texto largo y lleva @default`);
      }
    }
  }
  return problems;
}

function modelCount(schema: string): number {
  return blocksOf(schema).filter((block) => block.kind === "model").length;
}

const schema = fs.readFileSync(SCHEMA_FILE, "utf8");

describe("portabilidad del esquema (plan §5.1)", () => {
  test("el esquema real no tiene enum, ni campos Json, Decimal, BigInt, Bytes o Unsupported, ni @db., y todo modelo tiene id autoincremental", () => {
    assert.deepEqual(schemaProblems(schema), []);
  });

  test("ningún campo marcado // @texto largo lleva @default, y el proveedor es sqlite", () => {
    const problems = schemaProblems(schema).filter((problem) => /texto largo|proveedor/.test(problem));
    assert.deepEqual(problems, []);
  });

  test("hay 22 modelos", () => {
    assert.equal(modelCount(schema), EXPECTED_MODELS);
  });

  test("la comprobación falla con una copia del esquema que tiene un enum", () => {
    const withEnum = `${schema}\nenum Estado {\n  anunciado\n  agotado\n}\n`;
    const problems = schemaProblems(withEnum);
    assert.equal(problems.length, 1);
    assert.match(problems[0] ?? "", /enum Estado/);
  });

  test("la comprobación detecta cada regla rota en una copia en memoria", () => {
    const cases: { name: string; from: string; to: string; expected: RegExp }[] = [
      { name: "Json", from: "  tagline          String?", to: "  tagline          Json?", expected: /Event\.tagline es de tipo Json/ },
      { name: "Decimal", from: "  lat        Float?", to: "  lat        Decimal?", expected: /Venue\.lat es de tipo Decimal/ },
      { name: "BigInt", from: "  bytes        Int", to: "  bytes        BigInt", expected: /Media\.bytes es de tipo BigInt/ },
      { name: "Bytes", from: "  sha256       String", to: "  sha256       Bytes", expected: /Media\.sha256 es de tipo Bytes/ },
      {
        name: "Unsupported",
        from: "  mime         String",
        to: '  mime         Unsupported("circle")',
        expected: /Media\.mime es de tipo Unsupported/,
      },
      { name: "@db.", from: "  title            String", to: "  title            String @db.VarChar(191)", expected: /@db\./ },
      {
        name: "@texto largo con @default",
        from: "  description      String // @texto largo",
        to: '  description      String @default("") // @texto largo',
        expected: /Event\.description es @texto largo y lleva @default/,
      },
      { name: "proveedor", from: 'provider = "sqlite"', to: 'provider = "mysql"', expected: /proveedor de db es «mysql»/ },
      {
        name: "id sin autoincrement",
        from: "model Genre {\n  id        Int      @id @default(autoincrement())",
        to: "model Genre {\n  id        String   @id",
        expected: /Genre no tiene id Int/,
      },
    ];
    for (const { name, from, to, expected } of cases) {
      assert.ok(schema.includes(from), `el caso «${name}» no encuentra su línea en el esquema`);
      const broken = schema.replace(from, to);
      assert.match(schemaProblems(broken).join("\n"), expected, `no detecta: ${name}`);
    }
  });
});
