// Álbumes: lectura pública, bajo API_PREFIX. Un álbum es una noche pasada, con la galería publicada y al menos una
// foto. Caché de 60 s, como las noches.
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { ctxOf } from "../../lib/context.ts";
import { errorResponses, publicCache } from "../../lib/http.ts";
import { listOf } from "../../lib/pagination.ts";
import { slugParams } from "./common.schemas.ts";
import { getAlbum, listAlbums } from "./events.data.ts";
import { albumsQuery, eventDetailSchema } from "./events.schemas.ts";

const TAG = "Público · Álbumes";
/** Segundos de caché: los mismos que las noches. */
const CACHE_SECONDS = 60;

export const albumsPublicRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    "/albums",
    {
      schema: {
        tags: [TAG],
        summary: "Lista los álbumes de fotos",
        description:
          "Noches pasadas con la galería publicada y al menos una foto, de la más reciente a la más antigua, cada " +
          "una con su portada y todas sus fotos. Con `limit` (1 a 100), solo los más recientes; sin él, todos.",
        querystring: albumsQuery,
        response: { 200: listOf(eventDetailSchema), ...errorResponses(400) },
      },
    },
    async (request, reply) => {
      const items = await listAlbums(ctxOf(app), request.query.limit);
      publicCache(reply, CACHE_SECONDS);
      return { items };
    },
  );

  app.get(
    "/albums/:slug",
    {
      schema: {
        tags: [TAG],
        summary: "Devuelve un álbum de fotos",
        description: "404 si esa noche no es un álbum: no ha pasado, no tiene fotos o su galería no está publicada.",
        params: slugParams,
        response: { 200: eventDetailSchema, ...errorResponses(400, 404) },
      },
    },
    async (request, reply) => {
      const album = await getAlbum(ctxOf(app), request.params.slug);
      publicCache(reply, CACHE_SECONDS);
      return album;
    },
  );
};
