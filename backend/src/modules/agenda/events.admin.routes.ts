// Noches: administración, bajo ADMIN_PREFIX (el complemento de acceso exige sesión en todas). Basta el rol editor.
// Tras cada escritura correcta se avisa a la web de que cambiaron las noches y los álbumes.
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { ctxOf } from "../../lib/context.ts";
import { errorResponses } from "../../lib/http.ts";
import { pageOf } from "../../lib/pagination.ts";
import { idParams, noContent } from "../../lib/schemas.ts";
import {
  createEvent,
  deleteEvent,
  getAdminEvent,
  listAdminEvents,
  publishEvent,
  unpublishEvent,
  updateEvent,
} from "./events.data.ts";
import { adminEventSchema, adminEventSummarySchema, adminEventsQuery, eventBodySchemas } from "./events.schemas.ts";

const TAG = "Admin · Noches";

const LISTS_RULE =
  "`lineup` y `genres`, si llegan, sustituyen la lista entera (en el orden recibido); si no llegan, no se tocan. " +
  "Un género se reutiliza si ya hay uno con el mismo slug. Todo se guarda en una transacción: si algo no vale, no " +
  "se guarda nada.";

export const eventsAdminRoutes: FastifyPluginAsyncZod = async (app) => {
  // Las fechas sin zona se leen en la del sitio: el esquema del cuerpo se construye aquí, una vez.
  const body = eventBodySchemas(app.config.siteTz);

  app.get(
    "/events",
    {
      schema: {
        tags: [TAG],
        summary: "Lista las noches, borradores incluidos",
        description:
          "De la más reciente a la más antigua, sin las fotos (solo su recuento). `period` usa la misma frontera que " +
          "la web, el cierre frente a ahora, sin quitar las canceladas. `q` busca en el título y en el slug.",
        querystring: adminEventsQuery,
        response: { 200: pageOf(adminEventSummarySchema), ...errorResponses(400, 401) },
      },
    },
    async (request) => {
      const { page, pageSize, published, period, q } = request.query;
      const filters = { published, period, q };
      const { items, total } = await listAdminEvents(ctxOf(app), filters, { page, pageSize });
      return { items, total, page, pageSize };
    },
  );

  app.post(
    "/events",
    {
      schema: {
        tags: [TAG],
        summary: "Crea una noche como borrador",
        description:
          "Obligatorios: `title`, `startsAt` y `endsAt` (posterior a `startsAt`). Sin `slug`, sale del título, con " +
          `sufijo si ya existe; los slugs reservados no valen. ${LISTS_RULE} 409: el slug que llega ya lo usa otra noche.`,
        body: body.create,
        response: { 201: adminEventSchema, ...errorResponses(400, 401, 409) },
      },
    },
    async (request, reply) => {
      const event = await createEvent(ctxOf(app), request.body);
      app.notifyChange("events", "albums");
      return reply.status(201).send(event);
    },
  );

  app.get(
    "/events/:id",
    {
      schema: {
        tags: [TAG],
        summary: "Devuelve una noche, publicada o no, con todas sus fotos",
        params: idParams,
        response: { 200: adminEventSchema, ...errorResponses(400, 401, 404) },
      },
    },
    async (request) => getAdminEvent(ctxOf(app), request.params.id),
  );

  app.patch(
    "/events/:id",
    {
      schema: {
        tags: [TAG],
        summary: "Modifica una noche",
        description:
          "Todo es opcional: lo que no llega no se toca y lo que admite null se vacía con null. Las fechas se " +
          "comparan con el resultado final. Una noche publicada no puede quedarse sin sala ni sin cartel. Cambiar " +
          `el título no cambia el slug. ${LISTS_RULE} 409: el slug que llega ya lo usa otra noche.`,
        params: idParams,
        body: body.update,
        response: { 200: adminEventSchema, ...errorResponses(400, 401, 404, 409) },
      },
    },
    async (request) => {
      const event = await updateEvent(ctxOf(app), request.params.id, request.body);
      app.notifyChange("events", "albums");
      return event;
    },
  );

  app.delete(
    "/events/:id",
    {
      schema: {
        tags: [TAG],
        summary: "Borra una noche",
        description: "Se borran con ella su line-up, sus géneros y sus fotos de álbum. Las imágenes se quedan.",
        params: idParams,
        response: { 204: noContent, ...errorResponses(400, 401, 404) },
      },
    },
    async (request, reply) => {
      await deleteEvent(ctxOf(app), request.params.id);
      app.notifyChange("events", "albums");
      return reply.status(204).send(null);
    },
  );

  app.post(
    "/events/:id/publish",
    {
      schema: {
        tags: [TAG],
        summary: "Publica una noche",
        description:
          "Hace falta la sala (`room`) y un cartel (`flyerId`): si falta algo, 400 con cada falta en su campo y no se " +
          "publica. Si ya estaba publicada, no cambia `publishedAt`.",
        params: idParams,
        response: { 200: adminEventSchema, ...errorResponses(400, 401, 404) },
      },
    },
    async (request) => {
      const event = await publishEvent(ctxOf(app), request.params.id);
      app.notifyChange("events", "albums");
      return event;
    },
  );

  app.post(
    "/events/:id/unpublish",
    {
      schema: {
        tags: [TAG],
        summary: "Retira una noche publicada y la deja como borrador",
        params: idParams,
        response: { 200: adminEventSchema, ...errorResponses(400, 401, 404) },
      },
    },
    async (request) => {
      const event = await unpublishEvent(ctxOf(app), request.params.id);
      app.notifyChange("events", "albums");
      return event;
    },
  );
};
