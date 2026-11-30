// El panel de administración: una aplicación de navegador sin paso de compilación ni dependencias (backend/panel/),
// servida en /admin/. Habla con la API por las mismas rutas que cualquier otro cliente y desde el mismo origen, así
// que no necesita CORS. Aquí solo se sirven sus ficheros, que no llevan ningún dato: lo que protege el contenido es
// la sesión que exige todo lo que cuelga de /api/v1/admin.
import path from "node:path";
import fastifyStatic from "@fastify/static";
import type { FastifyPluginAsync, FastifyReply } from "fastify";
import { BACKEND_ROOT } from "../paths.ts";

/** Dónde se abre el panel. No es ADMIN_PREFIX (/api/v1/admin), que es la API. */
export const PANEL_PREFIX = "/admin";

const PANEL_DIR = path.join(BACKEND_ROOT, "panel");

/** Los ficheros del panel no llevan versión en el nombre: el navegador pregunta siempre si han cambiado (ETag). */
const REVALIDATE_ALWAYS = "no-cache";

/**
 * La política de contenido del panel. Más estricta que la de helmet en lo que importa (solo scripts y estilos
 * propios, nada en línea) y sin `upgrade-insecure-requests`: con esa directiva, abierto por http desde un móvil de
 * la misma red, el navegador pediría por https los scripts y las fotos, y el panel se quedaría en blanco.
 * Las imágenes pueden venir además del origen público de /uploads/ y de `blob:` (la vista previa antes de subir).
 */
export function panelContentSecurityPolicy(publicBaseUrl: string): string {
  const imageOrigin = new URL(publicBaseUrl).origin;
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    `img-src 'self' data: blob: ${imageOrigin}`,
    "connect-src 'self'",
    "font-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join(";");
}

export const panelPlugin: FastifyPluginAsync = async (app) => {
  const policy = panelContentSecurityPolicy(app.config.publicBaseUrl);

  function setPanelHeaders(reply: FastifyReply): void {
    reply.header("content-security-policy", policy);
    reply.header("cache-control", REVALIDATE_ALWAYS);
    reply.header("x-content-type-options", "nosniff");
  }

  // Las direcciones relativas del panel (css/, js/) cuelgan de /admin/: sin la barra final se resolverían contra /.
  app.get(PANEL_PREFIX, { schema: { hide: true } }, async (_request, reply) => reply.redirect(`${PANEL_PREFIX}/`, 302));

  // Sin listado de carpetas y sin ficheros que empiecen por punto. Lo que no existe da el 404 común.
  await app.register(fastifyStatic, {
    root: PANEL_DIR,
    prefix: `${PANEL_PREFIX}/`,
    decorateReply: false,
    list: false,
    index: "index.html",
    redirect: false,
    dotfiles: "ignore",
    cacheControl: false,
    setHeaders: setPanelHeaders,
  });
};
