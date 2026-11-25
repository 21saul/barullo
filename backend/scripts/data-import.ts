// npm run data:import -- --file <fichero>: carga un volcado de data:export en una base vacía (seed/lib/dump.ts).
// Con el servidor parado.
import "../src/env.ts";
import "../src/lib/zod-locale.ts";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { messageOf } from "../seed/lib/cli.ts";
import { DumpError, dumpCounts, importData, parseDump } from "../seed/lib/dump.ts";
import { readJsonFile } from "../seed/lib/json.ts";
import { loadConfig, type Config } from "../src/config.ts";
import { closeDatabase, openDatabase, type Db } from "../src/db/index.ts";

const USAGE = `Uso: npm run data:import -- --file <fichero>

Carga un volcado de «npm run data:export» en una base vacía, conservando los identificadores, en una sola
transacción: o entra entero o no entra nada. Si la base tiene alguna fila, se niega y no escribe nada.
Lánzala con el servidor parado. Para empezar de una base vacía: npm run db:reset -- --yes
Los ficheros de uploads/ y originals/ no van en el volcado: cópialos aparte.
`;

async function main(argv: string[]): Promise<number> {
  let values: { file?: string; help?: boolean };
  try {
    values = parseArgs({ args: argv, strict: true, options: { file: { type: "string" }, help: { type: "boolean", short: "h" } } }).values;
  } catch (error) {
    process.stderr.write(`${messageOf(error)}\n\n${USAGE}`);
    return 1;
  }
  if (values.help) {
    process.stdout.write(USAGE);
    return 0;
  }
  if (values.file === undefined) {
    process.stderr.write(`Falta --file.\n\n${USAGE}`);
    return 1;
  }
  const file = path.resolve(values.file);
  if (!fs.existsSync(file)) {
    process.stderr.write(`No existe ${file}.\n`);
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
    const dump = parseDump(readJsonFile(file));
    await importData(db, dump);
    const total = dumpCounts(dump).reduce((sum, entry) => sum + entry.rows, 0);
    process.stdout.write(`Restaurado: ${total} filas de ${dump.tables.length} tablas desde ${file}\n`);
    return 0;
  } catch (error) {
    if (error instanceof DumpError) process.stderr.write(`${error.message}\n`);
    else process.stderr.write(`No se pudo restaurar el volcado: ${messageOf(error)}\n`);
    return 1;
  } finally {
    await closeDatabase(db);
  }
}

process.exitCode = await main(process.argv.slice(2));
