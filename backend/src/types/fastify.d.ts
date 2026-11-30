// Lo que app.ts añade a la instancia de Fastify, visible en todos los módulos.
import type { Config } from "../config.ts";
import type { Db } from "../db/index.ts";
import type { Notifier } from "../lib/revalidate.ts";

declare module "fastify" {
  interface FastifyInstance {
    config: Config;
    db: Db;
    /** El instante actual. Las pruebas lo fijan: nunca `new Date()` para decidir si algo es pasado o futuro. */
    now(): Date;
    /** Avisa a la web de lo que ha cambiado. Se llama tras cada escritura correcta. */
    notifyChange: Notifier;
  }
}
