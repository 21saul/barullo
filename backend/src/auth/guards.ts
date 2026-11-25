// Las guardas de la administración. `requireUser` lee la sesión de la cabecera Authorization; `requireAdmin` exige
// además el rol `admin`. El complemento de acceso (index.ts) las decora en la instancia y pone `requireUser` de oficio
// en toda ruta bajo ADMIN_PREFIX.
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { ctxOf } from "../lib/context.ts";
import { errors } from "../lib/errors.ts";
import { findSession, touchSession } from "./sessions.data.ts";
import type { SessionUser } from "./users.data.ts";

/** El último uso solo se reescribe si han pasado más de cinco minutos: no una escritura por petición. */
const TOUCH_INTERVAL_MS = 5 * 60 * 1000;
/** `Bearer <token>`. El esquema no distingue mayúsculas (RFC 7235); el token tiene la forma de generateToken. */
const BEARER = /^bearer +([A-Za-z0-9_-]{43})$/i;

/** La caducidad de la sesión de cada petición, para /auth/me. Se va con la petición. */
const sessionExpiry = new WeakMap<FastifyRequest, Date>();

/** El token de la cabecera, o null si falta o tiene otra forma. */
function bearerToken(header: string | undefined): string | null {
  if (header === undefined) return null;
  return BEARER.exec(header.trim())?.[1] ?? null;
}

export function createGuards(app: FastifyInstance): {
  requireUser(request: FastifyRequest, reply: FastifyReply): Promise<void>;
  requireAdmin(request: FastifyRequest, reply: FastifyReply): Promise<void>;
} {
  return {
    /** Sesión viva de un usuario activo, o 401. Rellena request.user y request.sessionId. */
    async requireUser(request) {
      const token = bearerToken(request.headers.authorization);
      if (token === null) throw errors.unauthorized();
      const { db, now } = ctxOf(app);
      const session = await findSession(db, token, now);
      if (session === null) throw errors.unauthorized();
      request.user = session.user;
      request.sessionId = session.sessionId;
      sessionExpiry.set(request, session.expiresAt);
      const lastUsedAt = session.lastUsedAt;
      if (lastUsedAt === null || now.getTime() - lastUsedAt.getTime() > TOUCH_INTERVAL_MS) {
        await touchSession(db, session.sessionId, now);
      }
    },

    /** 401 sin usuario; 403 si su rol no es `admin`. */
    async requireAdmin(request) {
      if (!request.user) throw errors.unauthorized();
      if (request.user.role !== "admin") throw errors.forbidden();
    },
  };
}

/** El usuario de la sesión, o 401. Para los manejadores: con él, TypeScript sabe que no es null. */
export function currentUser(request: FastifyRequest): SessionUser {
  if (!request.user) throw errors.unauthorized();
  return request.user;
}

/** El identificador de la sesión con la que llega la petición, o 401. */
export function currentSessionId(request: FastifyRequest): number {
  if (typeof request.sessionId !== "number") throw errors.unauthorized();
  return request.sessionId;
}

/** Cuándo caduca la sesión con la que llega la petición, o 401 si no pasó por requireUser. */
export function sessionExpiresAt(request: FastifyRequest): Date {
  const expiresAt = sessionExpiry.get(request);
  if (expiresAt === undefined) throw errors.unauthorized();
  return expiresAt;
}
