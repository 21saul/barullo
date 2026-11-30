// Las tablas del esquema, leídas de prisma/schema.prisma: sus campos escalares y el orden de dependencias (cada tabla
// después de aquellas a las que apunta). Así el volcado, la restauración y el vaciado de la siembra no dependen de una
// lista escrita a mano: una tabla nueva entra sola.
import fs from "node:fs";
import path from "node:path";
import type { DbOrTx } from "../../src/db/index.ts";
import { BACKEND_ROOT } from "../../src/paths.ts";

export const SCHEMA_FILE = path.join(BACKEND_ROOT, "prisma", "schema.prisma");

/** Los tipos escalares que admite el esquema (plan §5.1: sin Json, Decimal, BigInt ni Bytes). */
export const SCALAR_TYPES = ["Int", "String", "Boolean", "DateTime", "Float"] as const;
export type ScalarType = (typeof SCALAR_TYPES)[number];

export type ModelField = {
  name: string;
  type: ScalarType;
  optional: boolean;
  /** Tiene @default o @updatedAt: puede faltar al crear la fila. */
  hasDefault: boolean;
};

export type ModelInfo = {
  /** El nombre del modelo en el esquema: `EventGenre`. */
  name: string;
  /** El nombre en el cliente de Prisma: `eventGenre`. */
  delegate: string;
  /** Los campos escalares, en el orden del esquema. */
  fields: ModelField[];
  /** Los modelos a los que apunta con una clave foránea (sin él mismo). */
  dependsOn: string[];
};

function isScalarType(value: string): value is ScalarType {
  return (SCALAR_TYPES as readonly string[]).includes(value);
}

/** La línea sin su comentario (`//` y `///`). El esquema no tiene `//` dentro de textos. */
function withoutComment(line: string): string {
  const start = line.indexOf("//");
  return (start === -1 ? line : line.slice(0, start)).trim();
}

type RawModel = { name: string; lines: string[] };

function rawModels(schema: string): RawModel[] {
  const models: RawModel[] = [];
  let current: RawModel | null = null;
  for (const raw of schema.split(/\r?\n/)) {
    const line = withoutComment(raw);
    if (current === null) {
      const opening = /^model\s+(\w+)\s*\{$/.exec(line);
      if (opening?.[1] !== undefined) current = { name: opening[1], lines: [] };
    } else if (line === "}") {
      models.push(current);
      current = null;
    } else if (line !== "" && !line.startsWith("@@")) {
      current.lines.push(line);
    }
  }
  if (current !== null) throw new Error(`El esquema no cierra el modelo ${current.name}.`);
  return models;
}

/** Ordena por dependencias; entre las que están listas a la vez, manda el orden del esquema. */
function dependencyOrder(models: ModelInfo[]): ModelInfo[] {
  const placed = new Set<string>();
  const ordered: ModelInfo[] = [];
  while (ordered.length < models.length) {
    const next = models.find((model) => !placed.has(model.name) && model.dependsOn.every((name) => placed.has(name)));
    if (next === undefined) {
      const left = models.filter((model) => !placed.has(model.name)).map((model) => model.name);
      throw new Error(`Las claves foráneas del esquema forman un ciclo entre: ${left.join(", ")}.`);
    }
    placed.add(next.name);
    ordered.push(next);
  }
  return ordered;
}

/** Los modelos de un esquema en orden de dependencias, con sus campos escalares. Lanza ante un tipo que no conoce. */
export function parseSchemaModels(schema: string): ModelInfo[] {
  const raw = rawModels(schema);
  const modelNames = new Set(raw.map((model) => model.name));
  const models = raw.map((model): ModelInfo => {
    const fields: ModelField[] = [];
    const dependsOn: string[] = [];
    for (const line of model.lines) {
      const match = /^(\w+)\s+(\w+)(\[\])?(\?)?(?:\s|$)/.exec(line);
      const [, name, type, list, optional] = match ?? [];
      if (name === undefined || type === undefined) throw new Error(`No se entiende esta línea del modelo ${model.name}: «${line}».`);
      if (modelNames.has(type)) {
        // Relación: si esta tabla lleva la clave foránea (`fields: [...]`), depende de la otra.
        if (line.includes("fields:") && type !== model.name && !dependsOn.includes(type)) dependsOn.push(type);
        continue;
      }
      if (!isScalarType(type) || list !== undefined) {
        throw new Error(`El campo ${model.name}.${name} es de un tipo que el volcado no sabe tratar: ${type}${list ?? ""}.`);
      }
      fields.push({
        name,
        type,
        optional: optional !== undefined,
        hasDefault: /@default\(|@updatedAt\b/.test(line),
      });
    }
    if (!fields.some((field) => field.name === "id" && field.type === "Int")) {
      throw new Error(`El modelo ${model.name} no tiene un id entero.`);
    }
    return { name: model.name, delegate: model.name.charAt(0).toLowerCase() + model.name.slice(1), fields, dependsOn };
  });
  return dependencyOrder(models);
}

let cached: ModelInfo[] | null = null;

/** Los modelos de prisma/schema.prisma, en orden de dependencias. */
export function readSchemaModels(): ModelInfo[] {
  cached ??= parseSchemaModels(fs.readFileSync(SCHEMA_FILE, "utf8"));
  return cached;
}

/** Lo que el volcado, la restauración y el vaciado usan de cada tabla del cliente de Prisma. */
export type ModelDelegate = {
  count(): Promise<number>;
  findMany(args: { orderBy: { id: "asc" } }): Promise<Record<string, unknown>[]>;
  createMany(args: { data: Record<string, unknown>[] }): Promise<{ count: number }>;
  deleteMany(): Promise<{ count: number }>;
};

function isDelegate(value: unknown): value is ModelDelegate {
  if (typeof value !== "object" || value === null) return false;
  return ["count", "findMany", "createMany", "deleteMany"].every(
    (method) => typeof (value as Record<string, unknown>)[method] === "function",
  );
}

/** La tabla `model` del cliente (o del cliente de una transacción). Lanza si el cliente no la tiene. */
export function delegateOf(db: DbOrTx, model: ModelInfo): ModelDelegate {
  const delegate: unknown = Reflect.get(db, model.delegate);
  if (!isDelegate(delegate)) throw new Error(`El cliente de Prisma no tiene la tabla ${model.name} (${model.delegate}).`);
  return delegate;
}
