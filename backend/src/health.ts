import { constants } from "node:fs";
import fs from "node:fs/promises";
import type { FastifyPluginAsync } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { pingDatabase } from "./db/index.ts";

const checkSchema = z.enum(["ok", "error"]);

const readySchema = z.object({
  status: checkSchema,
  checks: z.object({
    database: checkSchema.describe("La base de datos responde a una consulta."),
    uploads: checkSchema.describe("Se puede escribir en la carpeta de subidas."),
  }),
});

async function isWritableDirectory(dir: string): Promise<boolean> {
  try {
    const stats = await fs.stat(dir);
    if (!stats.isDirectory()) return false;
    await fs.access(dir, constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

export const healthRoutes: FastifyPluginAsync = async (app) => {
  const routes = app.withTypeProvider<ZodTypeProvider>();

  routes.get(
    "/health",
    {
      schema: {
        tags: ["Salud"],
        summary: "El servicio está en marcha",
        description: "Responde mientras el proceso vive. No consulta la base de datos.",
        response: { 200: z.object({ status: z.literal("ok") }) },
      },
    },
    async () => ({ status: "ok" as const }),
  );

  routes.get(
    "/health/ready",
    {
      schema: {
        tags: ["Salud"],
        summary: "El servicio puede atender peticiones",
        description: "Comprueba que la base de datos responde y que se puede escribir en `uploads/`. Si algo falla, 503.",
        response: { 200: readySchema, 503: readySchema },
      },
    },
    async (_request, reply) => {
      const [database, uploads] = await Promise.all([
        pingDatabase(app.db),
        isWritableDirectory(app.config.uploadsDir),
      ]);
      const ready = database && uploads;
      return reply.status(ready ? 200 : 503).send({
        status: ready ? "ok" : "error",
        checks: { database: database ? "ok" : "error", uploads: uploads ? "ok" : "error" },
      });
    },
  );
};
