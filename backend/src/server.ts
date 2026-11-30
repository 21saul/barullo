// Arranque del servicio. Es el único fichero que llama a listen.
import "./env.ts";
import fs from "node:fs";
import type { FastifyInstance } from "fastify";
import { buildApp } from "./app.ts";
import { loadConfig, type Config } from "./config.ts";
import { sqliteFilePath } from "./db/index.ts";

/** Explica por qué no arranca y sale con 1. */
function exitWith(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

// La configuración y la base que falta son fallos de instalación: un mensaje claro, sin pila.
let config: Config;
try {
  config = loadConfig();
} catch (error) {
  exitWith(error instanceof Error ? error.message : String(error));
}

const databaseFile = sqliteFilePath(config.databaseUrl);
if (!fs.existsSync(databaseFile)) {
  exitWith(`No existe la base de datos: ${databaseFile}\nCréala con «npm run db:deploy» y vuelve a arrancar.`);
}

// Cualquier otro fallo al construir la aplicación es inesperado: con su pila.
let app: FastifyInstance;
try {
  app = await buildApp({ config });
} catch (error) {
  exitWith(`No se pudo arrancar el servicio: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
}

let closing = false;
const shutDown = (signal: NodeJS.Signals): void => {
  if (closing) return;
  closing = true;
  app.log.info({ signal }, "Cerrando el servicio");
  app.close().then(
    () => process.exit(0),
    (error: unknown) => {
      app.log.error({ err: error }, "El servicio no se cerró bien");
      process.exit(1);
    },
  );
};
process.once("SIGINT", shutDown);
process.once("SIGTERM", shutDown);

try {
  await app.listen({ host: config.host, port: config.port });
} catch (error) {
  await app.close();
  exitWith(`No se pudo escuchar en ${config.host}:${config.port}: ${error instanceof Error ? error.message : String(error)}`);
}
