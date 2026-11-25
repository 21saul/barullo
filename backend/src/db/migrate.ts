import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { BACKEND_ROOT } from "../paths.ts";

/** Fichero de entrada de la CLI de Prisma instalada en backend/, según el campo `bin` de su package.json. */
function prismaCliEntry(): string {
  const packageDir = path.join(BACKEND_ROOT, "node_modules", "prisma");
  const manifest = JSON.parse(fs.readFileSync(path.join(packageDir, "package.json"), "utf8")) as {
    bin?: string | Record<string, string>;
  };
  const bin = typeof manifest.bin === "string" ? manifest.bin : manifest.bin?.["prisma"];
  if (!bin) {
    throw new Error("El paquete prisma instalado no declara su ejecutable en package.json.");
  }
  return path.join(packageDir, bin);
}

/**
 * Aplica las migraciones pendientes (`prisma migrate deploy`) a la base de esa URL y espera a que termine.
 * Si el fichero no existe, Prisma lo crea. Es la única función que crea una base desde las migraciones.
 */
export function deployMigrations(databaseUrl: string, options: { silent?: boolean } = {}): void {
  const result = spawnSync(process.execPath, [prismaCliEntry(), "migrate", "deploy"], {
    cwd: BACKEND_ROOT,
    // Se hereda el entorno entero (en Windows, Node lo necesita para arrancar) y se fija la base. Sin la consulta de
    // versión de Prisma: deja un proceso suelto en segundo plano y recomienda actualizar a la 8, que no vale aquí.
    env: { ...process.env, DATABASE_URL: databaseUrl, CHECKPOINT_DISABLE: "1", PRISMA_HIDE_UPDATE_MESSAGE: "1" },
    encoding: "utf8",
    windowsHide: true,
  });
  if (result.error) {
    throw new Error(`No se pudo lanzar prisma migrate deploy: ${result.error.message}`);
  }
  // Prisma escribe la cabecera (configuración, esquema, base) por stderr y el resultado por stdout: en ese orden.
  const output = `${result.stderr}${result.stdout}`;
  if (!options.silent) {
    process.stderr.write(result.stderr);
    process.stdout.write(result.stdout);
  }
  if (result.status !== 0) {
    const reason = result.status === null ? `señal ${result.signal}` : `código ${result.status}`;
    throw new Error(`prisma migrate deploy ha fallado (${reason}).\n${output}`);
  }
}
