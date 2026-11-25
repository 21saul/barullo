// npm run data:export -- [--out <fichero>]: vuelca todas las tablas a un JSON (seed/lib/dump.ts). Por defecto en
// <DATA_DIR>/dumps/barullo-<AAAAMMDD-HHMMSS>.json, con la hora local del sitio. No incluye los ficheros de uploads/
// ni de originals/: esos se copian aparte.
import "../src/env.ts";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { tz } from "@date-fns/tz";
import { format } from "date-fns";
import { messageOf } from "../seed/lib/cli.ts";
import { dumpCounts, exportData } from "../seed/lib/dump.ts";
import { toJsonText } from "../seed/lib/json.ts";
import { loadConfig, type Config } from "../src/config.ts";
import { closeDatabase, openDatabase, type Db } from "../src/db/index.ts";

const USAGE = `Uso: npm run data:export -- [--out <fichero>]

Vuelca todas las tablas de la base (también usuarios, sesiones y buzón) a un fichero JSON, en orden de
dependencias y con los identificadores. Sirve de copia de seguridad lógica y para pasar los datos a otra base
(npm run data:import). Los ficheros de uploads/ y originals/ no van dentro: cópialos aparte.

  --out <fichero>   Dónde escribirlo. Por defecto: <DATA_DIR>/dumps/barullo-<AAAAMMDD-HHMMSS>.json
`;

function defaultOutput(config: Config, now: Date): string {
  return path.join(config.dataDir, "dumps", `barullo-${format(now, "yyyyMMdd-HHmmss", { in: tz(config.siteTz) })}.json`);
}

async function main(argv: string[]): Promise<number> {
  let values: { out?: string; help?: boolean };
  try {
    values = parseArgs({ args: argv, strict: true, options: { out: { type: "string" }, help: { type: "boolean", short: "h" } } }).values;
  } catch (error) {
    process.stderr.write(`${messageOf(error)}\n\n${USAGE}`);
    return 1;
  }
  if (values.help) {
    process.stdout.write(USAGE);
    return 0;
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
    const now = new Date();
    const dump = await exportData(db, now);
    const file = path.resolve(values.out ?? defaultOutput(config, now));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, toJsonText(dump), "utf8");
    const counts = dumpCounts(dump);
    const width = Math.max(...counts.map((entry) => entry.table.length));
    for (const { table, rows } of counts) process.stdout.write(`  ${table.padEnd(width)}  ${rows}\n`);
    const total = counts.reduce((sum, entry) => sum + entry.rows, 0);
    process.stdout.write(`Volcado: ${total} filas de ${counts.length} tablas en ${file}\n`);
    return 0;
  } catch (error) {
    process.stderr.write(`No se pudo hacer el volcado: ${messageOf(error)}\n`);
    return 1;
  } finally {
    await closeDatabase(db);
  }
}

process.exitCode = await main(process.argv.slice(2));
