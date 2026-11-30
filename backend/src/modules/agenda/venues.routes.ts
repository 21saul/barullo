// Salas: solo administración, bajo ADMIN_PREFIX (con sesión; basta el rol editor). En público, la sala sale dentro de
// cada noche. Tras cada escritura correcta se avisa a la web de que cambiaron las noches y los álbumes.
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { ctxOf } from "../../lib/context.ts";
import { errorResponses } from "../../lib/http.ts";
import { listOf } from "../../lib/pagination.ts";
import { idParams, noContent } from "../../lib/schemas.ts";
import { createVenue, deleteVenue, getVenue, listVenues, updateVenue } from "./venues.data.ts";
import { venueCreateSchema, venueSchema, venueUpdateSchema } from "./venues.schemas.ts";

const TAG = "Admin · Salas";

export const venuesAdminRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    "/venues",
    {
      schema: {
        tags: [TAG],
        summary: "Lista las salas",
        description:
          "Por nombre, en el orden alfabético del castellano (sin distinguir mayúsculas ni acentos), cada una con " +
          "cuántas noches la usan.",
        response: { 200: listOf(venueSchema), ...errorResponses(401) },
      },
    },
    async () => ({ items: await listVenues(ctxOf(app)) }),
  );

  app.post(
    "/venues",
    {
      schema: {
        tags: [TAG],
        summary: "Crea una sala",
        description: "Sin `slug`, sale del nombre, con sufijo si ya existe. Un slug que ya usa otra sala: 409.",
        body: venueCreateSchema,
        response: { 201: venueSchema, ...errorResponses(400, 401, 409) },
      },
    },
    async (request, reply) => {
      const venue = await createVenue(ctxOf(app), request.body);
      app.notifyChange("events", "albums");
      return reply.status(201).send(venue);
    },
  );

  app.get(
    "/venues/:id",
    {
      schema: {
        tags: [TAG],
        summary: "Devuelve una sala",
        params: idParams,
        response: { 200: venueSchema, ...errorResponses(400, 401, 404) },
      },
    },
    async (request) => getVenue(ctxOf(app), request.params.id),
  );

  app.patch(
    "/venues/:id",
    {
      schema: {
        tags: [TAG],
        summary: "Modifica una sala",
        description:
          "Todo es opcional: lo que no llega no se toca y lo que admite null se vacía con null. Cambiar el nombre no " +
          "cambia el slug.",
        params: idParams,
        body: venueUpdateSchema,
        response: { 200: venueSchema, ...errorResponses(400, 401, 404, 409) },
      },
    },
    async (request) => {
      const venue = await updateVenue(ctxOf(app), request.params.id, request.body);
      app.notifyChange("events", "albums");
      return venue;
    },
  );

  app.delete(
    "/venues/:id",
    {
      schema: {
        tags: [TAG],
        summary: "Borra una sala",
        description: "No se puede borrar una sala que use alguna noche (409).",
        params: idParams,
        response: { 204: noContent, ...errorResponses(400, 401, 404, 409) },
      },
    },
    async (request, reply) => {
      await deleteVenue(ctxOf(app), request.params.id);
      app.notifyChange("events", "albums");
      return reply.status(204).send(null);
    },
  );
};
