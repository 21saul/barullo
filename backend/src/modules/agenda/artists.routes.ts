// Artistas: lectura pública (bajo API_PREFIX, caché de 300 s) y administración (bajo ADMIN_PREFIX, con sesión; basta
// el rol editor). Tras cada escritura correcta se avisa a la web: los artistas salen en el line-up de las noches.
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { ctxOf } from "../../lib/context.ts";
import { errorResponses, publicCache } from "../../lib/http.ts";
import { listOf } from "../../lib/pagination.ts";
import {
  createArtist,
  deleteArtist,
  getAdminArtist,
  getArtistBySlug,
  listAdminArtists,
  listArtists,
  updateArtist,
} from "./artists.data.ts";
import {
  adminArtistSchema,
  adminArtistsQuery,
  artistCreateSchema,
  artistSchema,
  artistUpdateSchema,
  publicArtistsQuery,
} from "./artists.schemas.ts";
import { idParams, noContent } from "../../lib/schemas.ts";
import { slugParams } from "./common.schemas.ts";

const PUBLIC_TAG = "Público · Artistas";
const ADMIN_TAG = "Admin · Artistas";
const CACHE_SECONDS = 300;

export const artistsPublicRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    "/artists",
    {
      schema: {
        tags: [PUBLIC_TAG],
        summary: "Lista los artistas",
        description:
          "Con `resident=1`, solo los residentes: primero los que tienen `position`, de menor a mayor, y después los " +
          "que no; dentro de cada grupo, por nombre. Con `resident=0`, solo los que no lo son; sin él, todos. El orden " +
          "por nombre es el alfabético del castellano: sin distinguir mayúsculas ni acentos, y «2» antes que «10».",
        querystring: publicArtistsQuery,
        response: { 200: listOf(artistSchema), ...errorResponses(400) },
      },
    },
    async (request, reply) => {
      const { resident } = request.query;
      const items = await listArtists(ctxOf(app), resident ?? null);
      publicCache(reply, CACHE_SECONDS);
      return { items };
    },
  );

  app.get(
    "/artists/:slug",
    {
      schema: {
        tags: [PUBLIC_TAG],
        summary: "Devuelve un artista",
        params: slugParams,
        response: { 200: artistSchema, ...errorResponses(400, 404) },
      },
    },
    async (request, reply) => {
      const artist = await getArtistBySlug(ctxOf(app), request.params.slug);
      publicCache(reply, CACHE_SECONDS);
      return artist;
    },
  );
};

export const artistsAdminRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    "/artists",
    {
      schema: {
        tags: [ADMIN_TAG],
        summary: "Lista los artistas",
        description:
          "Por nombre, en el orden alfabético del castellano (sin distinguir mayúsculas ni acentos). `q` busca en el " +
          "nombre y en el slug.",
        querystring: adminArtistsQuery,
        response: { 200: listOf(adminArtistSchema), ...errorResponses(400, 401) },
      },
    },
    async (request) => ({ items: await listAdminArtists(ctxOf(app), request.query.q) }),
  );

  app.post(
    "/artists",
    {
      schema: {
        tags: [ADMIN_TAG],
        summary: "Crea un artista",
        description: "Sin `slug`, sale del nombre, con sufijo si ya existe. Un slug que ya usa otro artista: 409.",
        body: artistCreateSchema,
        response: { 201: adminArtistSchema, ...errorResponses(400, 401, 409) },
      },
    },
    async (request, reply) => {
      const artist = await createArtist(ctxOf(app), request.body);
      app.notifyChange("events", "albums");
      return reply.status(201).send(artist);
    },
  );

  app.get(
    "/artists/:id",
    {
      schema: {
        tags: [ADMIN_TAG],
        summary: "Devuelve un artista",
        params: idParams,
        response: { 200: adminArtistSchema, ...errorResponses(400, 401, 404) },
      },
    },
    async (request) => getAdminArtist(ctxOf(app), request.params.id),
  );

  app.patch(
    "/artists/:id",
    {
      schema: {
        tags: [ADMIN_TAG],
        summary: "Modifica un artista",
        description:
          "Todo es opcional: lo que no llega no se toca y lo que admite null se vacía con null. Cambiar el nombre no " +
          "cambia el slug.",
        params: idParams,
        body: artistUpdateSchema,
        response: { 200: adminArtistSchema, ...errorResponses(400, 401, 404, 409) },
      },
    },
    async (request) => {
      const artist = await updateArtist(ctxOf(app), request.params.id, request.body);
      app.notifyChange("events", "albums");
      return artist;
    },
  );

  app.delete(
    "/artists/:id",
    {
      schema: {
        tags: [ADMIN_TAG],
        summary: "Borra un artista",
        description: "No se puede borrar un artista que tenga actuaciones en alguna noche (409).",
        params: idParams,
        response: { 204: noContent, ...errorResponses(400, 401, 404, 409) },
      },
    },
    async (request, reply) => {
      await deleteArtist(ctxOf(app), request.params.id);
      app.notifyChange("events", "albums");
      return reply.status(204).send(null);
    },
  );
};
