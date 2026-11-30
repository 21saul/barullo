import type { FastifyInstance } from "fastify";
import type { Config } from "../config.ts";
import type { Db } from "../db/index.ts";

/** Lo que recibe la capa de datos. `now` se captura una vez por petición. */
export type Ctx = { db: Db; config: Config; now: Date };

export function ctxOf(app: FastifyInstance): Ctx {
  return { db: app.db, config: app.config, now: app.now() };
}
