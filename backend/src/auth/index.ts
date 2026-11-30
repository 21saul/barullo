// El complemento de acceso. Va envuelto en fastify-plugin para que lo que decora (la sesión de la petición, las
// guardas) se vea desde los módulos. Hace cuatro cosas:
//   1. Decora la petición: request.user y request.sessionId, a null por defecto (tipos en types.d.ts).
//   2. Decora la instancia: app.requireUser, app.requireAdmin y app.adminRoutes.
//   3. Protege la administración de oficio: a toda ruta bajo ADMIN_PREFIX (salvo POST /auth/login) le pone
//      app.requireUser en onRequest, antes de leer el cuerpo. Los módulos no tienen que hacer nada.
//   4. Registra las rutas de acceso (routes.ts).
import type { FastifyPluginAsync, RouteOptions } from "fastify";
import fp from "fastify-plugin";
import { ADMIN_PREFIX } from "../lib/http.ts";
import { createAttemptLimiter } from "./attempts.ts";
import { createGuards } from "./guards.ts";
import { authRoutes } from "./routes.ts";

export { currentUser } from "./guards.ts";
export type { SessionUser } from "./users.data.ts";

const LOGIN_URL = `${ADMIN_PREFIX}/auth/login`;
/** Con 8 fallos en 15 minutos de una IP para un correo, esa IP queda bloqueada para ese correo hasta que pase la ventana. */
const LOGIN_FAILURES = { max: 8, windowMs: 15 * 60 * 1000 };
/** Con 5 contraseñas actuales incorrectas en 15 minutos, el usuario no puede cambiar la suya hasta que pase la ventana. */
const PASSWORD_FAILURES = { max: 5, windowMs: 15 * 60 * 1000 };

function isAdminUrl(url: string): boolean {
  return url === ADMIN_PREFIX || url.startsWith(`${ADMIN_PREFIX}/`);
}

function methodsOf(routeOptions: RouteOptions): string[] {
  return Array.isArray(routeOptions.method) ? [...routeOptions.method] : [routeOptions.method];
}

type OnRequestHooks = NonNullable<RouteOptions["onRequest"]>;
type OnRequestHook = Extract<OnRequestHooks, readonly unknown[]>[number];

const auth: FastifyPluginAsync = async (app) => {
  const { requireUser, requireAdmin } = createGuards(app);
  const guard: OnRequestHook = requireUser;

  app.decorateRequest("user", null);
  app.decorateRequest("sessionId", null);
  app.decorate("requireUser", requireUser);
  app.decorate("requireAdmin", requireAdmin);
  app.decorate("adminRoutes", []);

  // Fastify llama a este gancho también con las rutas HEAD que crea solo para cada GET: quedan protegidas igual.
  app.addHook("onRoute", (routeOptions) => {
    const url = routeOptions.url;
    if (!isAdminUrl(url)) return;
    const methods = methodsOf(routeOptions);
    if (url === LOGIN_URL && methods.length === 1 && methods[0] === "POST") return;

    const current = routeOptions.onRequest;
    const hooks: OnRequestHook[] = current === undefined ? [] : Array.isArray(current) ? [...current] : [current];
    if (!hooks.includes(guard)) routeOptions.onRequest = [guard, ...hooks];
    if (routeOptions.schema !== undefined) {
      routeOptions.schema = { ...routeOptions.schema, security: [{ bearerAuth: [] }] };
    }
    for (const method of methods) app.adminRoutes.push({ method, url });
  });

  await app.register(authRoutes, {
    prefix: ADMIN_PREFIX,
    limiter: createAttemptLimiter(LOGIN_FAILURES),
    passwordLimiter: createAttemptLimiter(PASSWORD_FAILURES),
  });
};

export const authPlugin = fp(auth, { name: "barullo-auth" });
