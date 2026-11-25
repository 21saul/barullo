// Lo que el complemento de acceso (index.ts) añade a la petición y a la instancia de Fastify.
import type { FastifyReply, FastifyRequest } from "fastify";
import type { SessionUser } from "./users.data.ts";

declare module "fastify" {
  interface FastifyRequest {
    /** El usuario de la sesión. null hasta que pasa por app.requireUser (en la administración, siempre ha pasado). */
    user: SessionUser | null;
    /** La sesión con la que llega la petición. null hasta que pasa por app.requireUser. */
    sessionId: number | null;
  }

  interface FastifyInstance {
    /** Exige `Authorization: Bearer <token>` de una sesión viva de un usuario activo; si no, 401. */
    requireUser(request: FastifyRequest, reply: FastifyReply): Promise<void>;
    /** 401 sin usuario y 403 si su rol no es `admin`. Se usa como `preHandler: app.requireAdmin`. */
    requireAdmin(request: FastifyRequest, reply: FastifyReply): Promise<void>;
    /** Las rutas de administración registradas, con su método (una entrada por método). Sin el inicio de sesión. */
    adminRoutes: { method: string; url: string }[];
  }
}
