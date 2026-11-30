// Los tres formularios públicos, bajo API_PREFIX. Reciben JSON con los nombres de campo de la web y los guardan con
// los de la base. Protecciones: límite de envíos por IP, tamaño máximo del cuerpo, campo trampa (`website`) y, de la
// IP, solo su huella. Nada de esto escribe en el registro correos, nombres ni mensajes.
import { hasZodFastifySchemaValidationErrors, type FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { ctxOf } from "../../lib/context.ts";
import { fieldErrorsOf } from "../../lib/error-handler.ts";
import { errors } from "../../lib/errors.ts";
import { errorResponses } from "../../lib/http.ts";
import {
  bookingBody,
  contactBody,
  FORM_INVALID,
  FORM_SUCCESS,
  formOkSchema,
  isTrapFilled,
  subscribeBody,
  type FormOk,
} from "./forms.schemas.ts";
import { createBookingRequest, createContactMessage, subscribe } from "./inbox.data.ts";
import { ipHash } from "./ip-hash.ts";

const TAG = "Público · Formularios";
/**
 * Tamaño máximo del cuerpo de un formulario: 32 KiB. Así cabe siempre un mensaje válido de 5000 caracteres, también
 * de caracteres de 3 bytes o con todo lo que no es ASCII escapado como `\uXXXX` (6 bytes por carácter).
 */
const BODY_LIMIT_BYTES = 32 * 1024;
/** Envíos por IP en cada formulario. Superado, 429 hasta que pase la ventana. */
const RATE_LIMIT = { max: 5, timeWindow: "10 minutes" } as const;

const PROTECTIONS =
  "Límite: 5 envíos cada 10 minutos desde una misma IP (después, 429) y un cuerpo de 32 KiB como mucho (413). " +
  "Si el campo trampa `website` llega con contenido, la respuesta es la de éxito";
/** Lo que no dice la respuesta y dónde se ve el envío. */
const WHERE = (list: string) =>
  ` La respuesta no devuelve ningún identificador, a propósito: el envío se ve en \`GET /api/v1/admin/${list}\`. ` +
  "Los campos se llaman como en la web, en castellano; la bandeja los devuelve en inglés (nombre → name, asunto → " +
  "subject, mensaje → message, telefono → phone, fecha → preferredDate, personas → people, tipo → kind).";

function ok(message: string): FormOk {
  return { ok: true, message };
}

export const formsRoutes: FastifyPluginAsyncZod = async (app) => {
  // Un envío que no valida: 400 con el mensaje general de la web y los mensajes de cada campo. Los demás errores
  // siguen al manejador común.
  app.setErrorHandler((error) => {
    if (hasZodFastifySchemaValidationErrors(error)) throw errors.validation(FORM_INVALID, fieldErrorsOf(error));
    throw error;
  });

  const routeOptions = () => ({
    bodyLimit: BODY_LIMIT_BYTES,
    config: { rateLimit: { ...RATE_LIMIT } },
  });

  app.post(
    "/subscribe",
    {
      ...routeOptions(),
      schema: {
        tags: [TAG],
        summary: "Apunta un correo al boletín",
        description:
          "La respuesta es siempre la misma, exista o no el correo: si no estaba, se apunta; si estaba de baja, vuelve " +
          `a estar activo; si ya estaba activo, no cambia nada. ${PROTECTIONS}, y no se guarda nada.${WHERE("subscribers")}`,
        body: subscribeBody,
        response: { 200: formOkSchema, ...errorResponses(400, 413, 415, 429) },
      },
    },
    async (request) => {
      const body = request.body;
      if (!isTrapFilled(body)) {
        const ctx = ctxOf(app);
        await subscribe(ctx, {
          email: body.email,
          source: body.source ?? null,
          ipHash: ipHash(ctx.config.ipHashSecret, request.ip),
        });
      }
      return ok(FORM_SUCCESS.subscribe);
    },
  );

  app.post(
    "/contact",
    {
      ...routeOptions(),
      schema: {
        tags: [TAG],
        summary: "Envía un mensaje de contacto",
        description: `Se guarda en la bandeja como \`nuevo\`. ${PROTECTIONS} y el mensaje se guarda como \`spam\`.${WHERE("messages")}`,
        body: contactBody,
        response: { 200: formOkSchema, ...errorResponses(400, 413, 415, 429) },
      },
    },
    async (request) => {
      const body = request.body;
      const ctx = ctxOf(app);
      await createContactMessage(ctx, {
        name: body.nombre,
        email: body.email,
        subject: body.asunto,
        message: body.mensaje,
        spam: isTrapFilled(body),
        ipHash: ipHash(ctx.config.ipHashSecret, request.ip),
        userAgent: request.headers["user-agent"],
      });
      return ok(FORM_SUCCESS.contact);
    },
  );

  app.post(
    "/booking",
    {
      ...routeOptions(),
      schema: {
        tags: [TAG],
        summary: "Envía una propuesta de reserva",
        description: `Se guarda en la bandeja como \`nueva\`. ${PROTECTIONS} y la propuesta se guarda como \`spam\`.${WHERE("bookings")}`,
        body: bookingBody,
        response: { 200: formOkSchema, ...errorResponses(400, 413, 415, 429) },
      },
    },
    async (request) => {
      const body = request.body;
      const ctx = ctxOf(app);
      await createBookingRequest(ctx, {
        name: body.nombre,
        email: body.email,
        phone: body.telefono,
        preferredDate: body.fecha,
        people: body.personas,
        kind: body.tipo,
        message: body.mensaje ?? null,
        spam: isTrapFilled(body),
        ipHash: ipHash(ctx.config.ipHashSecret, request.ip),
      });
      return ok(FORM_SUCCESS.booking);
    },
  );
};
