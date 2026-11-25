// Una aplicación de prueba con su propia base vacía (copia de la plantilla) y su propia carpeta de datos.
// Uso: `const t = await createTestApp()` en `before` y `await t.close()` en `after`.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../../src/app.ts";
import { loadConfig, type Config } from "../../src/config.ts";
import type { Db } from "../../src/db/index.ts";
import { ensureTemplateDb, TEST_TMP_DIR } from "./template.ts";

export type TestApp = {
  app: FastifyInstance;
  db: Db;
  config: Config;
  dataDir: string; // carpeta temporal propia de esta aplicación
  setNow(now: Date | string): void; // cambia el reloj de app.now()
  close(): Promise<void>; // cierra la aplicación y la base, y borra dataDir
};

function toDate(value: Date | string): Date {
  const date = new Date(value instanceof Date ? value.getTime() : value);
  if (Number.isNaN(date.getTime())) throw new Error(`Fecha no válida para el reloj de prueba: ${String(value)}`);
  return date;
}

/** Borra con reintentos: en Windows, un fichero recién cerrado puede tardar un poco en soltarse. */
async function removeDir(dir: string): Promise<void> {
  await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}

export async function createTestApp(
  options: {
    env?: Record<string, string>; // variables que se añaden o pisan las de prueba
    now?: Date | string; // reloj inicial; si falta, el reloj real
    fetch?: typeof fetch;
    logStream?: { write(msg: string): void };
  } = {},
): Promise<TestApp> {
  const template = ensureTemplateDb();
  const dataDir = path.join(TEST_TMP_DIR, `run-${process.pid}-${crypto.randomBytes(6).toString("hex")}`);
  fs.mkdirSync(dataDir, { recursive: true });
  const databaseFile = path.join(dataDir, "barullo.db");
  fs.copyFileSync(template, databaseFile);

  let clock = options.now === undefined ? null : toDate(options.now);
  try {
    // Un entorno propio, no el del proceso: lo que haya en backend/.env no afecta a las pruebas.
    const config = loadConfig({
      NODE_ENV: "test",
      DATA_DIR: dataDir,
      DATABASE_URL: `file:${databaseFile.replaceAll("\\", "/")}`,
      LOG_LEVEL: "silent",
      PUBLIC_BASE_URL: "http://test.local",
      IP_HASH_SECRET: "test-secret",
      ...options.env,
    });
    const app = await buildApp({
      config,
      now: () => (clock === null ? new Date() : new Date(clock.getTime())),
      ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
      ...(options.logStream === undefined ? {} : { logStream: options.logStream }),
    });

    let closing: Promise<void> | null = null;
    return {
      app,
      db: app.db,
      config,
      dataDir,
      setNow(now) {
        clock = toDate(now);
      },
      close() {
        // Primero se cierra (Windows no deja borrar un fichero abierto) y después se borra.
        closing ??= app.close().then(() => removeDir(dataDir));
        return closing;
      },
    };
  } catch (error) {
    await removeDir(dataDir);
    throw error;
  }
}
