// Rutas del sitio: la lectura pública GET /site y la administración de ajustes, redes, horario y menús.
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { MENUS } from "../../domain/lists.ts";
import { ctxOf } from "../../lib/context.ts";
import { errorResponses, publicCache } from "../../lib/http.ts";
import { listOf } from "../../lib/pagination.ts";
import {
  getAdminSite,
  getPublicSite,
  listHours,
  listMenus,
  listSocials,
  patchSite,
  putSite,
  replaceHours,
  replaceMenu,
  replaceSocials,
} from "./settings.data.ts";
import {
  adminSiteSchema,
  hoursInputSchema,
  menuParams,
  navInputSchema,
  navMenuSchema,
  openingHoursSchema,
  publicSiteSchema,
  siteInputSchema,
  sitePatchSchema,
  socialLinkSchema,
  socialsInputSchema,
} from "./settings.schemas.ts";

const PUBLIC_TAG = "Público · Sitio";
const ADMIN_TAG = "Admin · Sitio";

export const settingsPublicRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    "/site",
    {
      schema: {
        tags: [PUBLIC_TAG],
        summary: "Devuelve el sitio con la forma de SITE, sus redes activas, su horario agrupado y sus menús",
        description:
          "Mismos nombres que SITE en la web (address y geo anidados, openingHours agrupado, socials por red), más " +
          "taxId, registryInfo, priceRange, orgImage, socialLinks (la lista de redes activas) y nav (los cinco menús). " +
          "404 si el sitio no está configurado todavía.",
        response: { 200: publicSiteSchema, ...errorResponses(404) },
      },
    },
    async (_request, reply) => {
      const site = await getPublicSite(ctxOf(app));
      publicCache(reply, 300);
      return site;
    },
  );
};

export const settingsAdminRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    "/site",
    {
      schema: {
        tags: [ADMIN_TAG],
        summary: "Devuelve los ajustes del sitio tal como están guardados",
        description: "Los campos de la tabla, con la imagen del club desplegada en orgImage. 404 si aún no hay ajustes.",
        response: { 200: adminSiteSchema, ...errorResponses(401, 404) },
      },
    },
    async () => getAdminSite(ctxOf(app)),
  );

  app.put(
    "/site",
    {
      schema: {
        tags: [ADMIN_TAG],
        summary: "Sustituye los ajustes del sitio",
        description:
          "Sustituye todos los ajustes. Ningún campo es obligatorio: el que falta, llega null o llega vacío se guarda " +
          "como null, y la web no enseña ese dato. orgImage y updatedAt, que devuelve el GET, son de solo lectura y se rechazan. Para cambiar " +
          "un solo dato está PATCH /admin/site. Crea los ajustes si no existen. orgImageId tiene que ser una imagen que exista. Avisa a la web también de los legales: " +
          "sus textos públicos se resuelven con estos ajustes.",
        body: siteInputSchema,
        response: { 200: adminSiteSchema, ...errorResponses(400, 401) },
      },
    },
    async (request) => {
      const site = await putSite(ctxOf(app), request.body);
      app.notifyChange("site", "legal");
      return site;
    },
  );

  app.patch(
    "/site",
    {
      schema: {
        tags: [ADMIN_TAG],
        summary: "Cambia algunos ajustes del sitio",
        description:
          "Cualquiera de los campos de PUT /admin/site, con las mismas reglas; uno que falta no se toca. null solo vale " +
          "en taxId, registryInfo y orgImageId. orgImageId tiene que ser una imagen que exista. Si aún no hay ajustes, " +
          "404: se crean con PUT. Avisa a la web también de los legales.",
        body: sitePatchSchema,
        response: { 200: adminSiteSchema, ...errorResponses(400, 401, 404) },
      },
    },
    async (request) => {
      const site = await patchSite(ctxOf(app), request.body);
      app.notifyChange("site", "legal");
      return site;
    },
  );

  app.get(
    "/site/socials",
    {
      schema: {
        tags: [ADMIN_TAG],
        summary: "Devuelve todas las redes, también las inactivas",
        description: "En su orden (position), con la misma forma que devuelve PUT /site/socials. Sin redes, lista vacía.",
        response: { 200: listOf(socialLinkSchema), ...errorResponses(401) },
      },
    },
    async () => ({ items: await listSocials(ctxOf(app)) }),
  );

  app.get(
    "/site/hours",
    {
      schema: {
        tags: [ADMIN_TAG],
        summary: "Devuelve el horario guardado, sin agrupar",
        description: "Un elemento por día abierto, de lunes a domingo, con la misma forma que devuelve PUT /site/hours.",
        response: { 200: listOf(openingHoursSchema), ...errorResponses(401) },
      },
    },
    async () => ({ items: await listHours(ctxOf(app)) }),
  );

  app.put(
    "/site/socials",
    {
      schema: {
        tags: [ADMIN_TAG],
        summary: "Sustituye la lista entera de redes",
        description:
          "Guarda las redes en el orden recibido. Una red no se puede repetir; isActive vale true si falta. Hasta 6 " +
          "redes. Las inactivas se guardan pero no salen en GET /site. Cada elemento lleva solo network, label, url e " +
          "isActive. Se manda la lista entera, en su orden; los elementos se vuelven a crear: sus id cambian. Si algo no vale, no cambia nada.",
        body: socialsInputSchema,
        response: { 200: listOf(socialLinkSchema), ...errorResponses(400, 401) },
      },
    },
    async (request) => {
      const items = await replaceSocials(ctxOf(app), request.body.items);
      app.notifyChange("site");
      return { items };
    },
  );

  app.put(
    "/site/hours",
    {
      schema: {
        tags: [ADMIN_TAG],
        summary: "Sustituye el horario entero",
        description:
          "Un elemento por día abierto, con horas HH:MM. Un día no se puede repetir; hasta 7. Devuelve los días de " +
          "lunes a domingo. Cada elemento lleva solo weekday, opens y closes. Se manda la lista entera, en su orden; los elementos se vuelven a crear: sus id cambian. Si algo no vale, no cambia nada.",
        body: hoursInputSchema,
        response: { 200: listOf(openingHoursSchema), ...errorResponses(400, 401) },
      },
    },
    async (request) => {
      const items = await replaceHours(ctxOf(app), request.body.items);
      app.notifyChange("site");
      return { items };
    },
  );

  app.get(
    "/nav",
    {
      schema: {
        tags: [ADMIN_TAG],
        summary: "Devuelve los cinco menús con sus enlaces",
        description: `Los menús salen siempre, aunque estén vacíos, en este orden: ${MENUS.join(", ")}.`,
        response: { 200: listOf(navMenuSchema), ...errorResponses(401) },
      },
    },
    async () => ({ items: await listMenus(ctxOf(app)) }),
  );

  app.put(
    "/nav/:menu",
    {
      schema: {
        tags: [ADMIN_TAG],
        summary: "Sustituye los enlaces de un menú",
        description:
          `Guarda los enlaces en el orden recibido; hasta 30. Menús: ${MENUS.join(", ")}; otro da 404. ` +
          "Cada enlace lleva solo label, href y description. Se manda la lista entera, en su orden; los elementos se vuelven a crear: sus id cambian. Si algo no vale, no cambia nada.",
        params: menuParams,
        body: navInputSchema,
        response: { 200: navMenuSchema, ...errorResponses(400, 401, 404) },
      },
    },
    async (request) => {
      const menu = await replaceMenu(ctxOf(app), request.params.menu, request.body.items);
      app.notifyChange("site");
      return menu;
    },
  );
};
