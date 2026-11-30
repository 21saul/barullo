// Volcado y restauración de todas las tablas en JSON (plan §8.4): copia de seguridad lógica y puente a MySQL.
// Las tablas, su orden (de dependencias) y sus campos salen de prisma/schema.prisma (schema-models.ts). Sin SQL a mano
// y sin nada exclusivo de SQLite: solo findMany y createMany del cliente de Prisma.
// No incluye los ficheros de uploads/ ni de originals/: se copian aparte.
import { z } from "zod";
import type { Db } from "../../src/db/index.ts";
import { delegateOf, readSchemaModels, type ModelField, type ModelInfo } from "./schema-models.ts";

export type Dump = {
  format: "barullo-dump";
  version: 1;
  exportedAt: string;
  tables: string[];
  data: Record<string, Record<string, unknown>[]>;
};

/** Un problema del fichero o de la base que impide restaurar. Su mensaje se puede enseñar tal cual. */
export class DumpError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DumpError";
  }
}

/** Filas por createMany: muy por debajo del límite de variables de SQLite (32 766) con las tablas más anchas. */
const BATCH_SIZE = 200;
/** La restauración va en una sola transacción: diez minutos de margen. */
const IMPORT_TRANSACTION = { timeout: 600_000, maxWait: 10_000 };
/** El volcado lee todas las tablas en una transacción para que sean una foto del mismo momento. */
const EXPORT_TRANSACTION = { timeout: 600_000, maxWait: 10_000 };
/** Un instante como lo escribe toISOString(): en UTC. */
const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

const dumpSchema = z.strictObject({
  format: z.literal("barullo-dump", { error: "El fichero no es un volcado de Barullo (format tiene que ser «barullo-dump»)." }),
  version: z.literal(1, { error: "Versión de volcado no admitida: tiene que ser 1." }),
  exportedAt: z.string({ error: "Falta exportedAt." }),
  tables: z.array(z.string(), { error: "tables tiene que ser una lista de nombres de tabla." }),
  data: z.record(z.string(), z.array(z.record(z.string(), z.unknown()), { error: "Cada tabla tiene que ser una lista de filas." }), {
    error: "data tiene que ser un objeto con una lista de filas por tabla.",
  }),
});

/** Valida la forma de un volcado (lo que llega de un fichero). Lanza DumpError con todos los problemas. */
export function parseDump(value: unknown): Dump {
  const result = dumpSchema.safeParse(value);
  if (!result.success) {
    const problems = result.error.issues.map((issue) => {
      const where = issue.path.join(".");
      return where === "" ? issue.message : `${where}: ${issue.message}`;
    });
    throw new DumpError(`El volcado no es válido:\n${problems.map((problem) => `  - ${problem}`).join("\n")}`);
  }
  return result.data;
}

function serializeValue(model: ModelInfo, field: ModelField, value: unknown): unknown {
  if (value === null) return null;
  if (field.type === "DateTime") {
    if (!(value instanceof Date)) throw new Error(`${model.name}.${field.name} no es una fecha.`);
    return value.toISOString();
  }
  return value;
}

/**
 * Todas las tablas del esquema, en orden de dependencias, con todos sus campos escalares (las fechas en texto ISO en
 * UTC) y las filas por id ascendente. Se lee en una transacción: todas las tablas son del mismo momento.
 */
export async function exportData(db: Db, now: Date): Promise<Dump> {
  const models = readSchemaModels();
  const data: Record<string, Record<string, unknown>[]> = {};
  await db.$transaction(async (tx) => {
    for (const model of models) {
      const rows = await delegateOf(tx, model).findMany({ orderBy: { id: "asc" } });
      data[model.name] = rows.map((row) => {
        const out: Record<string, unknown> = {};
        for (const field of model.fields) {
          if (!Object.hasOwn(row, field.name)) throw new Error(`Falta ${model.name}.${field.name} en una fila leída.`);
          out[field.name] = serializeValue(model, field, row[field.name]);
        }
        return out;
      });
    }
  }, EXPORT_TRANSACTION);
  return {
    format: "barullo-dump",
    version: 1,
    exportedAt: now.toISOString(),
    tables: models.map((model) => model.name),
    data,
  };
}

function typeProblem(field: ModelField, value: unknown): string | null {
  switch (field.type) {
    case "Int":
      return Number.isSafeInteger(value) ? null : "tiene que ser un número entero";
    case "Float":
      return typeof value === "number" && Number.isFinite(value) ? null : "tiene que ser un número";
    case "Boolean":
      return typeof value === "boolean" ? null : "tiene que ser true o false";
    case "String":
      return typeof value === "string" ? null : "tiene que ser texto";
    case "DateTime":
      return typeof value === "string" && ISO_INSTANT.test(value) && !Number.isNaN(Date.parse(value))
        ? null
        : "tiene que ser un instante ISO en UTC (AAAA-MM-DDTHH:MM:SS.sssZ)";
  }
}

/** Una fila del volcado lista para createMany: solo campos del esquema, con su tipo, y las fechas como Date. */
function deserializeRow(model: ModelInfo, row: Record<string, unknown>, where: string): Record<string, unknown> {
  const known = new Set(model.fields.map((field) => field.name));
  const unknown = Object.keys(row).filter((name) => !known.has(name));
  if (unknown.length > 0) throw new DumpError(`${where}: campos que la tabla no tiene: ${unknown.join(", ")}.`);
  const out: Record<string, unknown> = {};
  for (const field of model.fields) {
    if (!Object.hasOwn(row, field.name)) {
      if (field.optional || field.hasDefault) continue;
      throw new DumpError(`${where}: falta el campo ${field.name}.`);
    }
    const value = row[field.name];
    if (value === null) {
      if (!field.optional) throw new DumpError(`${where}: ${field.name} no puede ser null.`);
      out[field.name] = null;
      continue;
    }
    const problem = typeProblem(field, value);
    if (problem !== null) throw new DumpError(`${where}: ${field.name} ${problem}.`);
    out[field.name] = field.type === "DateTime" ? new Date(String(value)) : value;
  }
  return out;
}

/** Comprueba el volcado entero contra el esquema antes de escribir nada y lo deja listo para createMany. */
function prepareImport(dump: Dump, models: ModelInfo[]): Map<string, Record<string, unknown>[]> {
  const byName = new Map(models.map((model) => [model.name, model]));
  const unknownTables = [...new Set([...dump.tables, ...Object.keys(dump.data)])].filter((name) => !byName.has(name));
  if (unknownTables.length > 0) {
    throw new DumpError(`El volcado trae tablas que el esquema no tiene: ${unknownTables.join(", ")}.`);
  }
  const prepared = new Map<string, Record<string, unknown>[]>();
  for (const model of models) {
    const rows = dump.data[model.name] ?? [];
    const ids = new Set<unknown>();
    prepared.set(
      model.name,
      rows.map((row, index) => {
        const where = `${model.name}, fila ${index + 1}`;
        const ready = deserializeRow(model, row, where);
        if (ids.has(ready.id)) throw new DumpError(`${where}: el id ${String(ready.id)} está repetido.`);
        ids.add(ready.id);
        return ready;
      }),
    );
  }
  return prepared;
}

/**
 * Carga un volcado en una base vacía, conservando los identificadores. Todo en una transacción y por lotes: o entra
 * entero o no entra nada. Si alguna tabla tiene filas, se niega (DumpError) y no escribe nada. Con el servidor parado.
 */
export async function importData(db: Db, dump: Dump): Promise<void> {
  const checked = parseDump(dump);
  const models = readSchemaModels();
  const prepared = prepareImport(checked, models);
  await db.$transaction(async (tx) => {
    const occupied: string[] = [];
    for (const model of models) {
      const count = await delegateOf(tx, model).count();
      if (count > 0) occupied.push(`${model.name} (${count})`);
    }
    if (occupied.length > 0) {
      throw new DumpError(
        `La base no está vacía: ${occupied.join(", ")}. No se ha escrito nada. Restaura sobre una base nueva ` +
          "(npm run db:reset -- --yes).",
      );
    }
    for (const model of models) {
      const rows = prepared.get(model.name) ?? [];
      for (let start = 0; start < rows.length; start += BATCH_SIZE) {
        await delegateOf(tx, model).createMany({ data: rows.slice(start, start + BATCH_SIZE) });
      }
    }
  }, IMPORT_TRANSACTION);
}

/** Cuántas filas trae cada tabla de un volcado, en su orden. */
export function dumpCounts(dump: Dump): { table: string; rows: number }[] {
  return dump.tables.map((table) => ({ table, rows: dump.data[table]?.length ?? 0 }));
}
