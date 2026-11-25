// Rutas de las preguntas frecuentes: lectura pública y administración por grupos.
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { FAQ_GROUPS } from "../../domain/lists.ts";
import { ctxOf } from "../../lib/context.ts";
import { errorResponses, publicCache } from "../../lib/http.ts";
import { listOf } from "../../lib/pagination.ts";
import { listAdminFaq, listPublicFaq, replaceFaqGroup } from "./faq.data.ts";
import {
  adminFaqSchema,
  faqGroupInputSchema,
  faqGroupParams,
  faqQuerySchema,
  publicFaqSchema,
} from "./faq.schemas.ts";

export const faqPublicRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    "/faq",
    {
      schema: {
        tags: ["Público · FAQ"],
        summary: "Lista las preguntas frecuentes",
        description:
          `Por grupo (${FAQ_GROUPS.join(", ")}, en ese orden) y, dentro de cada uno, en su orden. ` +
          "Con group, solo las de ese grupo.",
        querystring: faqQuerySchema,
        response: { 200: listOf(publicFaqSchema), ...errorResponses(400) },
      },
    },
    async (request, reply) => {
      const items = await listPublicFaq(ctxOf(app), request.query.group);
      publicCache(reply, 300);
      return { items };
    },
  );
};

export const faqAdminRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    "/faq",
    {
      schema: {
        tags: ["Admin · FAQ"],
        summary: "Lista todas las preguntas frecuentes, con su id y su posición",
        description: `Por grupo (${FAQ_GROUPS.join(", ")}, en ese orden) y, dentro de cada uno, en su orden.`,
        response: { 200: listOf(adminFaqSchema), ...errorResponses(401) },
      },
    },
    async () => ({ items: await listAdminFaq(ctxOf(app)) }),
  );

  app.put(
    "/faq/:group",
    {
      schema: {
        tags: ["Admin · FAQ"],
        summary: "Sustituye las preguntas de un grupo",
        description:
          `Guarda las preguntas en el orden recibido; hasta 50. Grupos: ${FAQ_GROUPS.join(", ")}; otro da 404. ` +
          "Cada pregunta lleva solo question y answer. Se manda la lista entera, en su orden; los elementos se vuelven a crear: sus id cambian. Si algo no vale, no cambia nada.",
        params: faqGroupParams,
        body: faqGroupInputSchema,
        response: { 200: listOf(adminFaqSchema), ...errorResponses(400, 401, 404) },
      },
    },
    async (request) => {
      const items = await replaceFaqGroup(ctxOf(app), request.params.group, request.body.items);
      app.notifyChange("faq");
      return { items };
    },
  );
};
