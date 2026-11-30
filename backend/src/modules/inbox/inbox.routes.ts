// La bandeja, bajo ADMIN_PREFIX: todas exigen sesión (lo pone el complemento de acceso). Un `editor` lee y clasifica;
// solo un `admin` borra entradas y exporta suscriptores, porque son datos personales. Esas rutas comprueban el rol en
// onRequest, detrás de la guarda de sesión que el complemento pone delante: antes de leer y validar la entrada.
// Nada de esto cambia lo que publica la web: no hay aviso de cambios.
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { ctxOf } from "../../lib/context.ts";
import { toLocalDay } from "../../lib/dates.ts";
import { errorResponses } from "../../lib/http.ts";
import { pageOf } from "../../lib/pagination.ts";
import { noContent } from "../../lib/schemas.ts";
import { toCsv, type CsvSeparator } from "./csv.ts";
import {
  deleteBooking,
  deleteMessage,
  deleteSubscriber,
  getBooking,
  getMessage,
  inboxSummary,
  listBookings,
  listMessages,
  listSubscribers,
  listSubscribersForExport,
  setBookingStatus,
  setMessageStatus,
  setSubscriberStatus,
} from "./inbox.data.ts";
import {
  bookingSchema,
  bookingsQuery,
  bookingStatusBody,
  idParams,
  inboxSummarySchema,
  messageSchema,
  messagesQuery,
  messageStatusBody,
  subscriberSchema,
  subscribersExportQuery,
  subscribersQuery,
  subscriberStatusBody,
  type CsvSeparatorName,
} from "./inbox.schemas.ts";

const TAG = "Admin · Buzón";
const FIELD_NAMES =
  "El formulario público usa los nombres de la web, en castellano; la bandeja los devuelve en inglés: nombre → name, " +
  "asunto → subject, mensaje → message, telefono → phone, fecha → preferredDate, personas → people, tipo → kind.";
const ADMIN_ONLY = "Solo un admin: son datos personales.";
const EXPORT_COLUMNS = ["email", "status", "source", "consentAt", "createdAt"] as const;
const SEPARATORS: Readonly<Record<CsvSeparatorName, CsvSeparator>> = { comma: ",", semicolon: ";" };

export const inboxRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    "/inbox/summary",
    {
      schema: {
        tags: [TAG],
        summary: "Cuenta las entradas del buzón por estado",
        description: "Mensajes, propuestas y suscriptores, con un recuento por cada estado (también los que están a cero).",
        response: { 200: inboxSummarySchema, ...errorResponses(401) },
      },
    },
    async () => inboxSummary(ctxOf(app)),
  );

  // ── Suscriptores ──

  // Va antes que /subscribers/:id, aunque el enrutador ya prefiere siempre la ruta fija a la que tiene parámetro.
  app.get(
    "/subscribers/export.csv",
    {
      onRequest: app.requireAdmin,
      schema: {
        tags: [TAG],
        summary: "Exporta los suscriptores en CSV",
        description:
          `${ADMIN_ONLY} Columnas: email, status, source, consentAt y createdAt (instantes ISO en UTC), del más antiguo ` +
          "al más reciente. UTF-8 con BOM y líneas terminadas en CRLF. Las celdas que empiezan por =, +, -, @, " +
          "tabulador o retorno de carro llevan delante un apóstrofo, para que la hoja de cálculo no las lea como " +
          "fórmulas. Separador: `separator=comma` (por defecto) separa por comas, para importar en una herramienta de " +
          "correo; `separator=semicolon` separa por punto y coma, para abrir con doble clic en un Excel en español.",
        querystring: subscribersExportQuery,
        response: {
          200: {
            description: "Fichero `suscriptores-<AAAA-MM-DD>.csv`, con el día de hoy en la zona del sitio",
            content: { "text/csv": { schema: z.string() } },
          },
          ...errorResponses(400, 401, 403),
        },
      },
    },
    async (request, reply) => {
      const ctx = ctxOf(app);
      const subscribers = await listSubscribersForExport(ctx, request.query.status);
      const csv = toCsv(
        EXPORT_COLUMNS,
        subscribers.map((subscriber) => [
          subscriber.email,
          subscriber.status,
          subscriber.source,
          subscriber.consentAt,
          subscriber.createdAt,
        ]),
        { separator: SEPARATORS[request.query.separator] },
      );
      const day = toLocalDay(ctx.now, ctx.config.siteTz);
      return reply
        .header("content-type", "text/csv; charset=utf-8")
        .header("content-disposition", `attachment; filename="suscriptores-${day}.csv"`)
        .send(csv);
    },
  );

  app.get(
    "/subscribers",
    {
      schema: {
        tags: [TAG],
        summary: "Lista los suscriptores",
        description: "Del más reciente al más antiguo. Filtra por estado y, con `q`, por un texto dentro del correo.",
        querystring: subscribersQuery,
        response: { 200: pageOf(subscriberSchema), ...errorResponses(400, 401) },
      },
    },
    async (request) => listSubscribers(ctxOf(app), request.query),
  );

  app.patch(
    "/subscribers/:id",
    {
      schema: {
        tags: [TAG],
        summary: "Cambia el estado de un suscriptor",
        params: idParams,
        body: subscriberStatusBody,
        response: { 200: subscriberSchema, ...errorResponses(400, 401, 404) },
      },
    },
    async (request) => setSubscriberStatus(ctxOf(app), request.params.id, request.body.status),
  );

  app.delete(
    "/subscribers/:id",
    {
      onRequest: app.requireAdmin,
      schema: {
        tags: [TAG],
        summary: "Borra un suscriptor",
        description: ADMIN_ONLY,
        params: idParams,
        response: { 204: noContent, ...errorResponses(400, 401, 403, 404) },
      },
    },
    async (request, reply) => {
      await deleteSubscriber(ctxOf(app), request.params.id);
      return reply.status(204).send(null);
    },
  );

  // ── Mensajes de contacto ──

  app.get(
    "/messages",
    {
      schema: {
        tags: [TAG],
        summary: "Lista los mensajes de contacto",
        description:
          "Del más reciente al más antiguo. Filtra por estado y, con `q`, por un texto en el nombre, el correo o el asunto. " +
          FIELD_NAMES,
        querystring: messagesQuery,
        response: { 200: pageOf(messageSchema), ...errorResponses(400, 401) },
      },
    },
    async (request) => listMessages(ctxOf(app), request.query),
  );

  app.get(
    "/messages/:id",
    {
      schema: {
        tags: [TAG],
        summary: "Devuelve un mensaje de contacto",
        params: idParams,
        response: { 200: messageSchema, ...errorResponses(400, 401, 404) },
      },
    },
    async (request) => getMessage(ctxOf(app), request.params.id),
  );

  app.patch(
    "/messages/:id",
    {
      schema: {
        tags: [TAG],
        summary: "Cambia el estado de un mensaje de contacto",
        params: idParams,
        body: messageStatusBody,
        response: { 200: messageSchema, ...errorResponses(400, 401, 404) },
      },
    },
    async (request) => setMessageStatus(ctxOf(app), request.params.id, request.body.status),
  );

  app.delete(
    "/messages/:id",
    {
      onRequest: app.requireAdmin,
      schema: {
        tags: [TAG],
        summary: "Borra un mensaje de contacto",
        description: ADMIN_ONLY,
        params: idParams,
        response: { 204: noContent, ...errorResponses(400, 401, 403, 404) },
      },
    },
    async (request, reply) => {
      await deleteMessage(ctxOf(app), request.params.id);
      return reply.status(204).send(null);
    },
  );

  // ── Propuestas de reserva ──

  app.get(
    "/bookings",
    {
      schema: {
        tags: [TAG],
        summary: "Lista las propuestas de reserva",
        description:
          "De la más reciente a la más antigua. Filtra por estado y, con `q`, por un texto en el nombre, el correo o el teléfono. " +
          FIELD_NAMES,
        querystring: bookingsQuery,
        response: { 200: pageOf(bookingSchema), ...errorResponses(400, 401) },
      },
    },
    async (request) => listBookings(ctxOf(app), request.query),
  );

  app.get(
    "/bookings/:id",
    {
      schema: {
        tags: [TAG],
        summary: "Devuelve una propuesta de reserva",
        params: idParams,
        response: { 200: bookingSchema, ...errorResponses(400, 401, 404) },
      },
    },
    async (request) => getBooking(ctxOf(app), request.params.id),
  );

  app.patch(
    "/bookings/:id",
    {
      schema: {
        tags: [TAG],
        summary: "Cambia el estado de una propuesta de reserva",
        params: idParams,
        body: bookingStatusBody,
        response: { 200: bookingSchema, ...errorResponses(400, 401, 404) },
      },
    },
    async (request) => setBookingStatus(ctxOf(app), request.params.id, request.body.status),
  );

  app.delete(
    "/bookings/:id",
    {
      onRequest: app.requireAdmin,
      schema: {
        tags: [TAG],
        summary: "Borra una propuesta de reserva",
        description: ADMIN_ONLY,
        params: idParams,
        response: { 204: noContent, ...errorResponses(400, 401, 403, 404) },
      },
    },
    async (request, reply) => {
      await deleteBooking(ctxOf(app), request.params.id);
      return reply.status(204).send(null);
    },
  );
};
