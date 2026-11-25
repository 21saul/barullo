import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { after, before, describe, test } from "node:test";
import { pathToFileURL } from "node:url";
import Database from "better-sqlite3";
import { loadConfig } from "../../src/config.ts";
import {
  closeDatabase,
  isForeignKeyViolation,
  isRecordNotFound,
  isUniqueViolation,
  openDatabase,
  resolveDatabaseUrl,
  resolveDataDir,
  sqliteFilePath,
} from "../../src/db/index.ts";
import { BACKEND_ROOT } from "../../src/paths.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";
import { writeOne } from "../helpers/db-writer.ts";
import { TEST_TMP_DIR } from "../helpers/template.ts";

const PRISMA_CLI = path.join(BACKEND_ROOT, "node_modules", "prisma", "build", "index.js");
const WRITER = path.join(BACKEND_ROOT, "test", "helpers", "db-writer.ts");

function forwardSlashes(file: string): string {
  return file.replaceAll("\\", "/");
}

/** Lo que Prisma 7 escribe en una columna DateTime de SQLite. */
function sqliteDateTime(date: Date): string {
  return date.toISOString().replace("Z", "+00:00");
}

function errorOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => assert.fail("tenía que fallar"),
    (error: unknown) => error,
  );
}

describe("base de datos", () => {
  let t: TestApp;

  before(async () => {
    t = await createTestApp();
  });

  after(async () => {
    await t.close();
  });

  test("(a) la CLI y el servidor abren el mismo fichero: una fila escrita con better-sqlite3 se lee por app.db", async () => {
    const file = sqliteFilePath(t.config.databaseUrl);
    const raw = new Database(file, { fileMustExist: true });
    try {
      const migrations = raw.prepare('SELECT migration_name FROM "_prisma_migrations"').all();
      assert.ok(migrations.length > 0, "la base la crearon las migraciones de la CLI");
      const now = sqliteDateTime(new Date());
      raw
        .prepare('INSERT INTO "Genre" ("slug", "name", "createdAt", "updatedAt") VALUES (?, ?, ?, ?)')
        .run("desde-sqlite", "Escrito con better-sqlite3", now, now);
    } finally {
      raw.close();
    }
    const genre = await t.db.genre.findUnique({ where: { slug: "desde-sqlite" } });
    assert.equal(genre?.name, "Escrito con better-sqlite3");
  });

  test("(a) la CLI, lanzada desde otra carpeta con DATA_DIR relativo, crea la base que después abre el servidor", async () => {
    const target = path.join(TEST_TMP_DIR, `cli-${process.pid}-${crypto.randomBytes(4).toString("hex")}`);
    const otherCwd = fs.mkdtempSync(path.join(os.tmpdir(), "barullo-otra-carpeta-"));
    // Sin la consulta de versión: deja un proceso en segundo plano que en Windows retiene la carpeta de trabajo.
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      DATA_DIR: path.relative(BACKEND_ROOT, target),
      CHECKPOINT_DISABLE: "1",
    };
    delete env.DATABASE_URL;
    try {
      const cli = spawnSync(
        process.execPath,
        [PRISMA_CLI, "migrate", "deploy", "--config", path.join(BACKEND_ROOT, "prisma7.config.ts")],
        { cwd: otherCwd, env, encoding: "utf8", windowsHide: true },
      );
      assert.equal(cli.status, 0, `${cli.stdout}${cli.stderr}`);
      assert.ok(fs.existsSync(path.join(target, "barullo.db")), "la CLI resolvió DATA_DIR contra backend/");

      const config = loadConfig({ DATA_DIR: path.relative(BACKEND_ROOT, target) });
      const db = await openDatabase(config.databaseUrl);
      try {
        assert.equal(await db.genre.count(), 0);
      } finally {
        await closeDatabase(db);
      }
    } finally {
      fs.rmSync(target, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
      fs.rmSync(otherCwd, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  test("(b) la conexión trabaja en modo WAL, con claves foráneas, synchronous NORMAL y 5 s de espera ante bloqueo", async () => {
    assert.deepEqual(await t.db.$queryRaw`PRAGMA journal_mode`, [{ journal_mode: "wal" }]);
    assert.deepEqual(await t.db.$queryRaw`PRAGMA foreign_keys`, [{ foreign_keys: 1n }]);
    assert.deepEqual(await t.db.$queryRaw`PRAGMA synchronous`, [{ synchronous: 1n }]);
    assert.deepEqual(await t.db.$queryRaw`PRAGMA busy_timeout`, [{ timeout: 5000n }]);
  });

  test("(c) veinte escrituras simultáneas por el mismo cliente, incluidas transacciones, terminan todas bien", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 20 }, (_, index) =>
        index % 4 === 3
          ? // Transacción interactiva que lee y después escribe: la que más fácilmente choca.
            t.db.$transaction(async (tx) => {
              const before = await tx.genre.count({ where: { slug: { startsWith: "simultanea-" } } });
              await tx.genre.create({ data: { slug: `simultanea-${index}`, name: `vio ${before}` } });
            })
          : writeOne(t.db, "simultanea", index),
      ),
    );
    assert.deepEqual(
      results.filter((result) => result.status === "rejected"),
      [],
    );
    assert.equal(await t.db.genre.count({ where: { slug: { startsWith: "simultanea-" } } }), 20);
  });

  test("(c) una transacción que se deshace no se lleva las escrituras que llegan mientras está abierta", async () => {
    let insideTransaction!: () => void;
    const transactionStarted = new Promise<void>((resolve) => {
      insideTransaction = resolve;
    });
    const failing = t.db.$transaction(async (tx) => {
      await tx.genre.create({ data: { slug: "se-deshace", name: "no debe quedar" } });
      insideTransaction();
      await new Promise((resolve) => setTimeout(resolve, 100));
      throw new Error("fallo a propósito");
    });
    await transactionStarted;
    const outside = t.db.genre.create({ data: { slug: "llega-durante", name: "debe quedar" } });
    const seenDuring = t.db.genre.findUnique({ where: { slug: "se-deshace" } });

    await assert.rejects(failing, /fallo a propósito/);
    await outside;
    assert.equal(await seenDuring, null, "una lectura suelta no ve lo que la transacción aún no ha confirmado");
    assert.equal(await t.db.genre.findUnique({ where: { slug: "se-deshace" } }), null);
    assert.equal((await t.db.genre.findUnique({ where: { slug: "llega-durante" } }))?.name, "debe quedar");
  });

  test("(d) dos procesos escribiendo a la vez en el mismo fichero no dan error de base bloqueada", async () => {
    const count = 150;
    const child = spawn(process.execPath, ["--import", "tsx", WRITER, t.config.databaseUrl, "hijo", String(count)], {
      cwd: BACKEND_ROOT,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    // «close» llega cuando el hijo ha terminado y sus flujos están cerrados; «exit» puede llegar antes de que el
    // lector haya entregado la última línea. Se espera a los dos cierres antes de leer el resultado.
    const closed = new Promise<number | null>((resolve) => child.once("close", (code) => resolve(code)));
    const lines = readline.createInterface({ input: child.stdout });
    const linesDone = new Promise<void>((resolve) => lines.once("close", () => resolve()));
    const outputLines: string[] = [];
    const ready = new Promise<void>((resolve, reject) => {
      lines.on("line", (line) => {
        outputLines.push(line);
        if (line === "listo") resolve();
      });
      void closed.then(() => reject(new Error(`el proceso hijo terminó antes de empezar: ${stderr}`)));
    });
    await ready;

    child.stdin.write("empieza\n");
    const failures: string[] = [];
    for (let index = 0; index < count; index++) {
      try {
        await writeOne(t.db, "padre", index);
      } catch (error) {
        failures.push(error instanceof Error ? error.message : String(error));
      }
    }
    const [code] = await Promise.all([closed, linesDone]);
    const result = outputLines.filter((line) => line.startsWith("{")).at(-1);
    assert.ok(result !== undefined, `el hijo no dio su resultado: ${outputLines.join(" | ")} ${stderr}`);
    const report = JSON.parse(result) as { written?: number; failures?: string[] };

    assert.deepEqual(failures, [], "el padre no tuvo errores");
    assert.deepEqual(report.failures, [], `el hijo no tuvo errores ${stderr}`);
    assert.equal(code, 0);
    assert.equal(report.written, count);
    assert.equal(await t.db.genre.count({ where: { slug: { startsWith: "padre-" } } }), count);
    assert.equal(await t.db.genre.count({ where: { slug: { startsWith: "hijo-" } } }), count);
  });

  test("(e) isUniqueViolation reconoce una clave única repetida (P2002)", async () => {
    await t.db.genre.create({ data: { slug: "repetido", name: "Uno" } });
    const error = await errorOf(t.db.genre.create({ data: { slug: "repetido", name: "Dos" } }));
    assert.equal(isUniqueViolation(error), true);
    assert.equal(isRecordNotFound(error), false);
    assert.equal(isForeignKeyViolation(error), false);
  });

  test("(e) isRecordNotFound reconoce que la fila a modificar o borrar no existe (P2025)", async () => {
    const updating = await errorOf(t.db.genre.update({ where: { id: 987654 }, data: { name: "x" } }));
    const deleting = await errorOf(t.db.genre.delete({ where: { id: 987654 } }));
    assert.equal(isRecordNotFound(updating), true);
    assert.equal(isRecordNotFound(deleting), true);
    assert.equal(isUniqueViolation(updating), false);
  });

  test("(e) isForeignKeyViolation reconoce borrar algo en uso y apuntar a algo que no existe (P2003)", async () => {
    const genre = await t.db.genre.create({ data: { slug: "en-uso", name: "En uso" } });
    const event = await t.db.event.create({
      data: {
        slug: "noche-fk",
        title: "Noche",
        startsAt: new Date("2026-01-01T22:00:00Z"),
        endsAt: new Date("2026-01-02T04:00:00Z"),
        description: "",
      },
    });
    await t.db.eventGenre.create({ data: { eventId: event.id, genreId: genre.id, position: 0 } });

    const deletingInUse = await errorOf(t.db.genre.delete({ where: { id: genre.id } }));
    const pointingNowhere = await errorOf(
      t.db.eventGenre.create({ data: { eventId: event.id, genreId: 987654, position: 1 } }),
    );
    assert.equal(isForeignKeyViolation(deletingInUse), true);
    assert.equal(isForeignKeyViolation(pointingNowhere), true);
    assert.equal(isUniqueViolation(deletingInUse), false);
  });

  test("(e) los ayudantes dicen que no a lo que no es un error de Prisma", () => {
    for (const value of [new Error("P2002"), { code: "P2002" }, null, undefined, "P2025"]) {
      assert.equal(isUniqueViolation(value), false);
      assert.equal(isRecordNotFound(value), false);
      assert.equal(isForeignKeyViolation(value), false);
    }
  });
});

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Si la cola de la conexión perdiera un turno, la consulta no acabaría nunca: la prueba falla a los 2 s, sin colgarse. */
async function withinTwoSeconds<T>(work: Promise<T>, what: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`${what} no se resolvió en 2 s: la cola de la conexión ha perdido el turno`)),
      2000,
    );
  });
  try {
    return await Promise.race([work, limit]);
  } finally {
    clearTimeout(timer);
  }
}

describe("la cola de la conexión no pierde nunca el turno", () => {
  let q: TestApp;

  before(async () => {
    q = await createTestApp();
  });

  after(async () => {
    await q.close();
  });

  test("(g) una transacción que agota su maxWait esperando el turno falla, y después la conexión sigue funcionando", async () => {
    let holdsTurn!: () => void;
    const turnTaken = new Promise<void>((resolve) => {
      holdsTurn = resolve;
    });
    const holder = q.db.$transaction(async (tx) => {
      await tx.genre.create({ data: { slug: "g-retiene", name: "retiene el turno" } });
      holdsTurn();
      await sleep(800);
    });
    await turnTaken;
    const waiter = q.db.$transaction(
      async (tx) => {
        await tx.genre.create({ data: { slug: "g-espera", name: "no llega a empezar" } });
      },
      { maxWait: 200 },
    );

    await assert.rejects(waiter, /Unable to start a transaction in the given time/);
    await holder;
    const slugs = await withinTwoSeconds(
      q.db.genre.findMany({ where: { slug: { startsWith: "g-" } }, orderBy: { id: "asc" }, select: { slug: true } }),
      "la consulta tras el maxWait agotado",
    );
    assert.deepEqual(slugs, [{ slug: "g-retiene" }]);
  });

  test("(h) una transacción cuyo cuerpo pasa de su timeout se deshace, y después la conexión sigue funcionando", async () => {
    const slow = q.db.$transaction(
      async (tx) => {
        await tx.genre.create({ data: { slug: "h-no-queda", name: "se deshace" } });
        await sleep(600);
      },
      { timeout: 300 },
    );

    await assert.rejects(slow, /expired transaction/);
    const row = await withinTwoSeconds(
      q.db.genre.findUnique({ where: { slug: "h-no-queda" } }),
      "la consulta tras el timeout agotado",
    );
    assert.equal(row, null, "lo que escribió la transacción no queda");
  });

  test("(i) mal uso: una consulta por db dentro de $transaction hace fallar la transacción, y la conexión sigue funcionando", async () => {
    const misuse = q.db.$transaction(
      async (tx) => {
        await tx.genre.create({ data: { slug: "i-mal-uso", name: "mal uso" } });
        // Por db y no por tx: espera el turno que retiene su propia transacción hasta que esta caduca.
        await q.db.genre.count();
      },
      { timeout: 300 },
    );

    await assert.rejects(misuse, /expired transaction/);
    const row = await withinTwoSeconds(
      q.db.genre.findUnique({ where: { slug: "i-mal-uso" } }),
      "la consulta tras el mal uso",
    );
    assert.equal(row, null);
  });

  test("(j) tras una transacción cuyo cuerpo lanza, veinte consultas en paralelo se resuelven todas", async () => {
    await assert.rejects(
      q.db.$transaction(async (tx) => {
        await tx.genre.create({ data: { slug: "j-lanza", name: "lanza" } });
        throw new Error("el cuerpo lanza");
      }),
      /el cuerpo lanza/,
    );
    const counts = await withinTwoSeconds(
      Promise.all(Array.from({ length: 20 }, () => q.db.genre.count({ where: { slug: "j-lanza" } }))),
      "las veinte consultas tras el cuerpo que lanza",
    );
    assert.deepEqual(counts, Array.from({ length: 20 }, () => 0));
  });
});

describe("(f) rutas de la base", () => {
  const absolute = path.join(os.tmpdir(), "barullo", "absoluta.db");

  test("sin variables, la base es data/barullo.db dentro de backend/, como URL file: absoluta y con /", () => {
    assert.equal(resolveDatabaseUrl({}), `file:${forwardSlashes(path.join(BACKEND_ROOT, "data", "barullo.db"))}`);
    assert.equal(resolveDataDir({}), path.join(BACKEND_ROOT, "data"));
  });

  test("DATA_DIR relativo o absoluto decide la carpeta de la base", () => {
    assert.equal(resolveDatabaseUrl({ DATA_DIR: "datos" }), `file:${forwardSlashes(path.join(BACKEND_ROOT, "datos", "barullo.db"))}`);
    assert.equal(resolveDatabaseUrl({ DATA_DIR: path.dirname(absolute) }), `file:${forwardSlashes(path.join(path.dirname(absolute), "barullo.db"))}`);
  });

  test("DATABASE_URL relativa se resuelve contra backend/; absoluta se respeta; la URL resultante no lleva \\", () => {
    assert.equal(resolveDatabaseUrl({ DATABASE_URL: "file:./otra.db" }), `file:${forwardSlashes(path.join(BACKEND_ROOT, "otra.db"))}`);
    assert.equal(resolveDatabaseUrl({ DATABASE_URL: `file:${absolute}` }), `file:${forwardSlashes(absolute)}`);
    assert.ok(!resolveDatabaseUrl({ DATABASE_URL: `file:${absolute}` }).includes("\\"));
  });

  test("sqliteFilePath da la ruta del fichero con rutas relativas, absolutas, con \\ y con URL file:///", () => {
    assert.equal(sqliteFilePath("file:./x.db"), path.join(BACKEND_ROOT, "x.db"));
    assert.equal(sqliteFilePath("file:sub/x.db"), path.join(BACKEND_ROOT, "sub", "x.db"));
    assert.equal(sqliteFilePath(`file:${absolute}`), absolute);
    assert.equal(sqliteFilePath(`file:${forwardSlashes(absolute)}`), path.resolve(forwardSlashes(absolute)));
    assert.equal(sqliteFilePath("file:sub\\x.db"), path.resolve(BACKEND_ROOT, "sub\\x.db"));
    if (process.platform === "win32") assert.equal(sqliteFilePath("file:sub\\x.db"), path.join(BACKEND_ROOT, "sub", "x.db"));
    assert.equal(sqliteFilePath(pathToFileURL(absolute).href), absolute);
  });

  test("ida y vuelta: sqliteFilePath(resolveDatabaseUrl(env)) es el fichero de DATA_DIR", () => {
    assert.equal(sqliteFilePath(resolveDatabaseUrl({ DATA_DIR: "datos" })), path.join(BACKEND_ROOT, "datos", "barullo.db"));
  });

  test("una URL que no es file: se rechaza", () => {
    assert.throws(() => sqliteFilePath("mysql://localhost/barullo"), /file:/);
    assert.throws(() => resolveDatabaseUrl({ DATABASE_URL: "postgres://localhost/barullo" }), /file:/);
    assert.throws(() => sqliteFilePath("file:"), /fichero/);
  });
});
