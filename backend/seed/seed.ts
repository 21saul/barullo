// npm run db:seed -- [--force] [--demo] [--remove-demo]: la carga inicial. Con el servidor parado.
import "../src/env.ts";
import "../src/lib/zod-locale.ts";
import { parseArgs } from "node:util";
import { loadConfig, type Config } from "../src/config.ts";
import { closeDatabase, openDatabase, type Db } from "../src/db/index.ts";
import { AppError } from "../src/lib/errors.ts";
import { messageOf } from "./lib/cli.ts";
import { SeedError } from "./lib/errors.ts";
import { contentCounts, removeDemo, runSeed } from "./lib/run.ts";

const USAGE = `Uso: npm run db:seed -- [--force] [--demo] [--remove-demo]

Carga en la base el contenido de seed/data (noches reales, fotos, sitio, páginas, FAQ y legales).
Lánzala con el servidor parado.

  (sin opciones)   Siembra una base sin contenido. Si ya tiene contenido, se niega y no cambia nada.
  --force          Vacía el contenido y lo vuelve a cargar. No toca usuarios, sesiones ni el buzón.
                   No se puede con NODE_ENV=production.
  --demo           Carga además la demostración: 13 noches futuras, 4 residentes y 28 imágenes.
                   SEED_DEMO=1 hace lo mismo.
  --remove-demo    Quita la demostración (por sus claves) y sus ficheros de uploads/demo/.

Con ADMIN_EMAIL y ADMIN_PASSWORD, y si no hay ningún usuario, crea el primero con rol admin (con ADMIN_USERNAME,
además, con ese nombre de usuario).
`;

type Options = { force?: boolean; demo?: boolean; "remove-demo"?: boolean; help?: boolean };

function parse(argv: string[]): Options {
  return parseArgs({
    args: argv,
    strict: true,
    options: {
      force: { type: "boolean" },
      demo: { type: "boolean" },
      "remove-demo": { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  }).values;
}

function printCounts(counts: Record<string, number>): void {
  const width = Math.max(...Object.keys(counts).map((table) => table.length));
  process.stdout.write("Filas por tabla:\n");
  for (const [table, rows] of Object.entries(counts)) process.stdout.write(`  ${table.padEnd(width)}  ${rows}\n`);
}

async function run(options: Options, db: Db, config: Config): Promise<void> {
  const log = (line: string): void => {
    process.stdout.write(`${line}\n`);
  };
  const started = performance.now();
  if (options["remove-demo"]) {
    await removeDemo({ db, config, log });
  } else {
    const demo = (options.demo ?? false) || config.seed.demo;
    await runSeed({ db, config, now: new Date(), force: options.force ?? false, demo, log });
  }
  printCounts(await contentCounts(db));
  process.stdout.write(`Hecho en ${((performance.now() - started) / 1000).toFixed(1)} s.\n`);
}

async function main(argv: string[]): Promise<number> {
  let options: Options;
  try {
    options = parse(argv);
  } catch (error) {
    process.stderr.write(`${messageOf(error)}\n\n${USAGE}`);
    return 1;
  }
  if (options.help) {
    process.stdout.write(USAGE);
    return 0;
  }
  if (options["remove-demo"] && (options.force || options.demo)) {
    process.stderr.write(`--remove-demo no se combina con --force ni con --demo.\n\n${USAGE}`);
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
    await run(options, db, config);
    return 0;
  } catch (error) {
    if (error instanceof SeedError || error instanceof AppError) process.stderr.write(`${error.message}\n`);
    else process.stderr.write(`No se pudo completar la siembra: ${messageOf(error)}\n`);
    return 1;
  } finally {
    await closeDatabase(db);
  }
}

process.exitCode = await main(process.argv.slice(2));
