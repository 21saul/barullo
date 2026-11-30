import type { FastifyPluginAsync } from "fastify";
import { ADMIN_PREFIX, API_PREFIX } from "../../lib/http.ts";
import { albumsPublicRoutes } from "./albums.routes.ts";
import { artistsAdminRoutes, artistsPublicRoutes } from "./artists.routes.ts";
import { eventsAdminRoutes } from "./events.admin.routes.ts";
import { eventsPublicRoutes } from "./events.public.routes.ts";
import { venuesAdminRoutes } from "./venues.routes.ts";

/** Noches, line-up, artistas, salas, géneros y lectura de álbumes. Pone sus propios prefijos. */
export const agendaModule: FastifyPluginAsync = async (app) => {
  await app.register(eventsPublicRoutes, { prefix: API_PREFIX });
  await app.register(albumsPublicRoutes, { prefix: API_PREFIX });
  await app.register(artistsPublicRoutes, { prefix: API_PREFIX });
  await app.register(eventsAdminRoutes, { prefix: ADMIN_PREFIX });
  await app.register(artistsAdminRoutes, { prefix: ADMIN_PREFIX });
  await app.register(venuesAdminRoutes, { prefix: ADMIN_PREFIX });
};
