// Proceso auxiliar de test/core/db.test.ts: escribe en la base que le pasan a la vez que la prueba, para comprobar
// que dos procesos pueden escribir en el mismo fichero sin «database is locked».
//   node --import tsx test/helpers/db-writer.ts <url> <prefijo> <cuántas>
// Abre la base, escribe «listo» y espera una línea por la entrada estándar para empezar a la vez que la prueba.
// Al terminar escribe una línea JSON { written, failures } y sale con 0 solo si no ha fallado ninguna escritura.
import readline from "node:readline";
import { closeDatabase, openDatabase, type Db } from "../../src/db/index.ts";

/** Una escritura de cada tipo, por turnos: suelta, lote en transacción y transacción interactiva que escribe primero. */
export async function writeOne(db: Db, prefix: string, index: number): Promise<void> {
  const slug = `${prefix}-${index}`;
  switch (index % 3) {
    case 0:
      await db.genre.create({ data: { slug, name: slug } });
      return;
    case 1:
      await db.$transaction([db.genre.create({ data: { slug, name: slug } })]);
      return;
    default:
      await db.$transaction(async (tx) => {
        const genre = await tx.genre.create({ data: { slug, name: slug } });
        await tx.genre.update({ where: { id: genre.id }, data: { name: `${slug} (revisado)` } });
      });
  }
}

async function main(): Promise<void> {
  const [databaseUrl, prefix, countArg] = process.argv.slice(2);
  const count = Number(countArg);
  if (!databaseUrl || !prefix || !Number.isInteger(count)) {
    throw new Error("Uso: db-writer.ts <url> <prefijo> <cuántas>");
  }
  const db = await openDatabase(databaseUrl);
  const input = readline.createInterface({ input: process.stdin });
  const go = new Promise<void>((resolve) => input.once("line", () => resolve()));
  process.stdout.write("listo\n");
  await go;
  input.close();

  let written = 0;
  const failures: string[] = [];
  for (let index = 0; index < count; index++) {
    try {
      await writeOne(db, prefix, index);
      written++;
    } catch (error) {
      failures.push(error instanceof Error ? error.message : String(error));
    }
  }
  await closeDatabase(db);
  process.stdout.write(`${JSON.stringify({ written, failures })}\n`);
  process.exitCode = failures.length === 0 ? 0 : 1;
}

if (process.argv[1] !== undefined && import.meta.filename.toLowerCase() === process.argv[1].toLowerCase()) {
  await main();
}
