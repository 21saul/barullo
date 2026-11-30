// Rutas de los textos legales. La lectura pública los devuelve con los marcadores resueltos; la administración, tal
// como están guardados.
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { MEDIA_CREDITS_MARKER, SITE_MARKERS } from "../../domain/lists.ts";
import { ctxOf } from "../../lib/context.ts";
import { errorResponses, publicCache } from "../../lib/http.ts";
import { listOf } from "../../lib/pagination.ts";
import { noContent } from "../../lib/schemas.ts";
import {
  createLegal,
  deleteLegal,
  getAdminLegal,
  getPublicLegal,
  listAdminLegal,
  listPublicLegal,
  replaceLegal,
} from "./legal.data.ts";
import {
  adminLegalDocSchema,
  adminLegalSummarySchema,
  legalDocInputSchema,
  legalIdParams,
  legalSlugParams,
  publicLegalDocSchema,
  publicLegalSummarySchema,
} from "./legal.schemas.ts";

const PUBLIC_TAG = "Público · Legales";
const ADMIN_TAG = "Admin · Legales";

const MARKERS_RULES =
  `Marcadores admitidos en description y en los párrafos: ${Object.keys(SITE_MARKERS)
    .map((name) => `{{${name}}}`)
    .join(", ")}; otro da 400. {{${MEDIA_CREDITS_MARKER}}} solo vale como único párrafo de una sección.`;

export const legalPublicRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    "/legal",
    {
      schema: {
        tags: [PUBLIC_TAG],
        summary: "Lista los textos legales",
        description: "En el orden en que se crearon, con los marcadores de la descripción ya resueltos.",
        response: { 200: listOf(publicLegalSummarySchema) },
      },
    },
    async (_request, reply) => {
      const items = await listPublicLegal(ctxOf(app));
      publicCache(reply, 300);
      return { items };
    },
  );

  app.get(
    "/legal/:slug",
    {
      schema: {
        tags: [PUBLIC_TAG],
        summary: "Devuelve un texto legal con sus secciones",
        description:
          "Los marcadores {{site.…}} salen sustituidos por los ajustes vigentes ([PENDIENTE] si el dato falta). La " +
          `sección {{${MEDIA_CREDITS_MARKER}}} sale con un párrafo por cada imagen con licencia, o no sale si no hay ` +
          "ninguna.",
        params: legalSlugParams,
        response: { 200: publicLegalDocSchema, ...errorResponses(404) },
      },
    },
    async (request, reply) => {
      const doc = await getPublicLegal(ctxOf(app), request.params.slug);
      publicCache(reply, 300);
      return doc;
    },
  );
};

export const legalAdminRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    "/legal",
    {
      schema: {
        tags: [ADMIN_TAG],
        summary: "Lista los textos legales, sin resolver los marcadores",
        description: "En el orden en que se crearon.",
        response: { 200: listOf(adminLegalSummarySchema), ...errorResponses(401) },
      },
    },
    async () => ({ items: await listAdminLegal(ctxOf(app)) }),
  );

  app.post(
    "/legal",
    {
      schema: {
        tags: [ADMIN_TAG],
        summary: "Crea un texto legal con sus secciones",
        description: `De 1 a 50 secciones, cada una con al menos un párrafo. Slug repetido: 409. ${MARKERS_RULES}`,
        body: legalDocInputSchema,
        response: { 201: adminLegalDocSchema, ...errorResponses(400, 401, 409) },
      },
    },
    async (request, reply) => {
      const doc = await createLegal(ctxOf(app), request.body);
      app.notifyChange("legal");
      return reply.status(201).send(doc);
    },
  );

  app.get(
    "/legal/:id",
    {
      schema: {
        tags: [ADMIN_TAG],
        summary: "Devuelve un texto legal tal como está guardado",
        params: legalIdParams,
        response: { 200: adminLegalDocSchema, ...errorResponses(400, 401, 404) },
      },
    },
    async (request) => getAdminLegal(ctxOf(app), request.params.id),
  );

  app.put(
    "/legal/:id",
    {
      schema: {
        tags: [ADMIN_TAG],
        summary: "Sustituye un texto legal y todas sus secciones",
        description: "Se manda el documento entero con todas sus secciones, en su orden; cada sección lleva solo heading y body. " +
          "Las secciones se vuelven a crear: sus id cambian. Si algo no vale, no cambia nada. Slug de otro documento: " +
          `409. ${MARKERS_RULES}`,
        params: legalIdParams,
        body: legalDocInputSchema,
        response: { 200: adminLegalDocSchema, ...errorResponses(400, 401, 404, 409) },
      },
    },
    async (request) => {
      const doc = await replaceLegal(ctxOf(app), request.params.id, request.body);
      app.notifyChange("legal");
      return doc;
    },
  );

  app.delete(
    "/legal/:id",
    {
      schema: {
        tags: [ADMIN_TAG],
        summary: "Borra un texto legal",
        params: legalIdParams,
        response: { 204: noContent, ...errorResponses(400, 401, 404) },
      },
    },
    async (request, reply) => {
      await deleteLegal(ctxOf(app), request.params.id);
      app.notifyChange("legal");
      return reply.status(204).send(null);
    },
  );
};
