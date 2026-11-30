import type { FastifyPluginAsync } from "fastify";
import { ADMIN_PREFIX, API_PREFIX } from "../../lib/http.ts";
import { formsRoutes } from "./forms.routes.ts";
import { inboxRoutes } from "./inbox.routes.ts";

/** Los tres formularios públicos y su bandeja. Pone sus propios prefijos. */
export const inboxModule: FastifyPluginAsync = async (app) => {
  await app.register(formsRoutes, { prefix: API_PREFIX });
  await app.register(inboxRoutes, { prefix: ADMIN_PREFIX });
};
