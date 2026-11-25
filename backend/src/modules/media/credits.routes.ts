// Créditos de las imágenes con licencia: lectura pública, bajo API_PREFIX. Sustituye a credits.json de la web.
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { ctxOf } from "../../lib/context.ts";
import { publicCache } from "../../lib/http.ts";
import { listOf } from "../../lib/pagination.ts";
import { listCredits } from "./media.data.ts";
import { creditSchema } from "./media.schemas.ts";

export const creditsPublicRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    "/media/credits",
    {
      schema: {
        tags: ["Público · Imágenes"],
        summary: "Lista los créditos de las imágenes con licencia",
        description: "Por `id`. `title` es el título de la obra; `media`, la imagen.",
        response: { 200: listOf(creditSchema) },
      },
    },
    async (_request, reply) => {
      publicCache(reply, 300);
      return { items: await listCredits(ctxOf(app)) };
    },
  );
};
