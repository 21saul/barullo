// Rutas de páginas y bloques. El conjunto de páginas es fijo: se leen y se editan, pero no hay rutas para crear ni
// para borrar ninguna.
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { PAGE_KEYS } from "../../domain/lists.ts";
import { ctxOf } from "../../lib/context.ts";
import { errorResponses, publicCache } from "../../lib/http.ts";
import { listOf } from "../../lib/pagination.ts";
import { getAdminPage, getPublicPage, listAdminPages, patchPage, replaceBlocks } from "./pages.data.ts";
import {
  adminBlockSchema,
  adminPageSchema,
  adminPageSummarySchema,
  blockGroupParams,
  blocksInputSchema,
  pageKeyParams,
  pagePatchSchema,
  publicPageSchema,
} from "./pages.schemas.ts";

const PUBLIC_TAG = "Público · Páginas";
const ADMIN_TAG = "Admin · Páginas";

export const pagesPublicRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    "/pages/:key",
    {
      schema: {
        tags: [PUBLIC_TAG],
        summary: "Devuelve el SEO, el héroe y los bloques de una página",
        description:
          `Páginas: ${PAGE_KEYS.join(", ")}; otra clave da 404. blocks lleva una lista por cada grupo de la página, ` +
          "aunque esté vacía. Cada bloque trae su texto tal cual en text y, además, partido en paragraphs; la imagen " +
          "va desplegada en media. Un campo vacío es null: la web usa su texto calculado.",
        params: pageKeyParams,
        response: { 200: publicPageSchema, ...errorResponses(404) },
      },
    },
    async (request, reply) => {
      const page = await getPublicPage(ctxOf(app), request.params.key);
      publicCache(reply, 300);
      return page;
    },
  );
};

export const pagesAdminRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    "/pages",
    {
      schema: {
        tags: [ADMIN_TAG],
        summary: "Lista las diez páginas con sus campos y el número de bloques de cada grupo",
        description: `En este orden: ${PAGE_KEYS.join(", ")}. Una página que no se ha guardado nunca sale vacía.`,
        response: { 200: listOf(adminPageSummarySchema), ...errorResponses(401) },
      },
    },
    async () => ({ items: await listAdminPages(ctxOf(app)) }),
  );

  app.get(
    "/pages/:key",
    {
      schema: {
        tags: [ADMIN_TAG],
        summary: "Devuelve una página con sus campos y sus bloques",
        description:
          "Los campos planos de la página y blocks por grupo; cada bloque con id, position, sus nueve campos y la " +
          "imagen desplegada en media. Una clave que no es de una de las diez páginas da 404.",
        params: pageKeyParams,
        response: { 200: adminPageSchema, ...errorResponses(401, 404) },
      },
    },
    async (request) => getAdminPage(ctxOf(app), request.params.key),
  );

  app.patch(
    "/pages/:key",
    {
      schema: {
        tags: [ADMIN_TAG],
        summary: "Cambia los campos de SEO y de héroe de una página",
        description:
          "Solo cambia los campos que llegan; null (o texto vacío) vacía uno, y un campo vacío hace que la web use su " +
          "texto calculado. ogImageId tiene que ser una imagen que exista. La primera escritura crea la página.",
        params: pageKeyParams,
        body: pagePatchSchema,
        response: { 200: adminPageSchema, ...errorResponses(400, 401, 404) },
      },
    },
    async (request) => {
      const page = await patchPage(ctxOf(app), request.params.key, request.body);
      app.notifyChange("pages");
      return page;
    },
  );

  app.put(
    "/pages/:key/blocks/:group",
    {
      schema: {
        tags: [ADMIN_TAG],
        summary: "Sustituye un grupo de bloques entero",
        description:
          "Se manda la lista entera, en su orden; los bloques se vuelven a crear: sus id cambian. " +
          "Cada elemento de items admite solo estos campos: key, eyebrow, title, text, icon, mediaId, href, ctaLabel " +
          "y lang; los que el grupo no usa tienen que ir vacíos. Lo demás que devuelve GET (id, position, media, " +
          "paragraphs) no se puede reenviar tal cual: da 400. La lista se valida contra el registro de bloques (GET " +
          "/admin/meta): un grupo que la página no tiene da 404, y un campo que no vale, 400 con su ruta " +
          "(items.2.title). Cada mediaId tiene que ser una imagen que exista. Si algo falla, no cambia nada.",
        params: blockGroupParams,
        body: blocksInputSchema,
        response: { 200: listOf(adminBlockSchema), ...errorResponses(400, 401, 404) },
      },
    },
    async (request) => {
      const items = await replaceBlocks(ctxOf(app), request.params.key, request.params.group, request.body.items);
      app.notifyChange("pages");
      return { items };
    },
  );
};
