import type { FastifyReply } from "fastify";
import { z } from "zod";
import { ERROR_CODES } from "./errors.ts";

export const API_PREFIX = "/api/v1";
export const ADMIN_PREFIX = "/api/v1/admin";

/** { error: { code, message, fields? } } */
export const errorSchema = z
  .object({
    error: z.object({
      code: z.enum(ERROR_CODES),
      message: z.string(),
      fields: z.record(z.string(), z.array(z.string())).optional(),
    }),
  })
  .describe("Error. `fields` lleva los mensajes de cada campo, con su ruta separada por puntos (`lineup.0.name`).");

/** Para el campo `response` de una ruta: errorResponses(400, 404) → { 400: errorSchema, 404: errorSchema }. */
export function errorResponses<const S extends readonly number[]>(
  ...statuses: S
): Record<S[number], typeof errorSchema> {
  return Object.fromEntries(statuses.map((status) => [status, errorSchema])) as Record<
    S[number],
    typeof errorSchema
  >;
}

/** Cache-Control: public, max-age=<segundos>. */
export function publicCache(reply: FastifyReply, seconds: number): void {
  reply.header("cache-control", `public, max-age=${seconds}`);
}
