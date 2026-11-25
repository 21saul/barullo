// Noches: lectura pública, bajo API_PREFIX. Solo noches publicadas; caché de 60 s.
// /events/months y /events/slugs son rutas fijas: el enrutador las prefiere siempre a /events/:slug.
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { ctxOf } from "../../lib/context.ts";
import { errors } from "../../lib/errors.ts";
import { errorResponses, publicCache } from "../../lib/http.ts";
import { listOf } from "../../lib/pagination.ts";
import { slugParams } from "./common.schemas.ts";
import {
  getPublishedEvent,
  listEventSlugs,
  listEventsOfMonth,
  listPastEvents,
  listUpcomingEvents,
  listUpcomingMonths,
} from "./events.data.ts";
import {
  eventDetailSchema,
  eventSlugSchema,
  eventSummarySchema,
  monthSchema,
  publicEventsQuery,
} from "./events.schemas.ts";

const TAG = "Público · Noches";
/** Segundos de caché de las noches (los álbumes llevan los mismos). */
const CACHE_SECONDS = 60;

export const eventsPublicRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    "/events",
    {
      schema: {
        tags: [TAG],
        summary: "Lista las noches publicadas: próximas, pasadas o de un mes",
        description:
          "Sin `scope` ni `month`, las próximas: sin cerrar todavía (una noche en curso sigue siendo próxima) y sin " +
          "las canceladas, de la más cercana a la más lejana. `scope=past`: las ya cerradas, canceladas incluidas, de " +
          "la más reciente a la más antigua. `month=AAAA-MM`: las que empiezan ese mes en la hora local del sitio, " +
          "pasadas y canceladas incluidas, en orden. `month` y `scope` no van juntos (400 en `month`).",
        querystring: publicEventsQuery,
        response: { 200: listOf(eventSummarySchema), ...errorResponses(400) },
      },
    },
    async (request, reply) => {
      const { scope, month, limit } = request.query;
      if (scope !== undefined && month !== undefined) {
        throw errors.field("month", "No se puede pedir un mes y un periodo a la vez.");
      }
      const ctx = ctxOf(app);
      const items =
        month !== undefined
          ? await listEventsOfMonth(ctx, month, limit)
          : scope === "past"
            ? await listPastEvents(ctx, limit)
            : await listUpcomingEvents(ctx, limit);
      publicCache(reply, CACHE_SECONDS);
      return { items };
    },
  );

  app.get(
    "/events/months",
    {
      schema: {
        tags: [TAG],
        summary: "Lista los meses con noches próximas y cuántas hay en cada uno",
        description:
          "Meses en la hora local del sitio, del más cercano al más lejano. Cuenta las mismas noches que " +
          "`GET /events` sin filtros: sin cerrar y sin las canceladas.",
        response: { 200: listOf(monthSchema) },
      },
    },
    async (_request, reply) => {
      const items = await listUpcomingMonths(ctxOf(app));
      publicCache(reply, CACHE_SECONDS);
      return { items };
    },
  );

  app.get(
    "/events/slugs",
    {
      schema: {
        tags: [TAG],
        summary: "Lista el slug de cada noche publicada, con su último cambio y si ya pasó",
        description: "Todas las publicadas, por fecha de apertura. Para generar las páginas y el sitemap.",
        response: { 200: listOf(eventSlugSchema) },
      },
    },
    async (_request, reply) => {
      const items = await listEventSlugs(ctxOf(app));
      publicCache(reply, CACHE_SECONDS);
      return { items };
    },
  );

  app.get(
    "/events/:slug",
    {
      schema: {
        tags: [TAG],
        summary: "Devuelve una noche publicada con las fotos de su álbum",
        description: "404 si no existe o es un borrador. Las fotos solo salen si la galería está publicada.",
        params: slugParams,
        response: { 200: eventDetailSchema, ...errorResponses(400, 404) },
      },
    },
    async (request, reply) => {
      const event = await getPublishedEvent(ctxOf(app), request.params.slug);
      publicCache(reply, CACHE_SECONDS);
      return event;
    },
  );
};
