import type { FastifyPluginAsync } from "fastify";
import { ADMIN_PREFIX, API_PREFIX } from "../../lib/http.ts";
import { faqAdminRoutes, faqPublicRoutes } from "./faq.routes.ts";
import { legalAdminRoutes, legalPublicRoutes } from "./legal.routes.ts";
import { metaRoutes } from "./meta.routes.ts";
import { pagesAdminRoutes, pagesPublicRoutes } from "./pages.routes.ts";
import { settingsAdminRoutes, settingsPublicRoutes } from "./settings.routes.ts";

/** Ajustes, redes, horario, menús, páginas, bloques, FAQ, legales y /admin/meta. Pone sus propios prefijos. */
export const siteModule: FastifyPluginAsync = async (app) => {
  await app.register(settingsPublicRoutes, { prefix: API_PREFIX });
  await app.register(pagesPublicRoutes, { prefix: API_PREFIX });
  await app.register(faqPublicRoutes, { prefix: API_PREFIX });
  await app.register(legalPublicRoutes, { prefix: API_PREFIX });

  await app.register(settingsAdminRoutes, { prefix: ADMIN_PREFIX });
  await app.register(pagesAdminRoutes, { prefix: ADMIN_PREFIX });
  await app.register(faqAdminRoutes, { prefix: ADMIN_PREFIX });
  await app.register(legalAdminRoutes, { prefix: ADMIN_PREFIX });
  await app.register(metaRoutes, { prefix: ADMIN_PREFIX });
};
