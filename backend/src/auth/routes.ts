// Las cuatro rutas de acceso, bajo ADMIN_PREFIX. Todas exigen sesión (la pone el complemento de acceso) salvo
// POST /auth/login. Nada de esto escribe en el registro correos, contraseñas ni tokens.
import crypto from "node:crypto";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { ROLES } from "../domain/lists.ts";
import { ctxOf } from "../lib/context.ts";
import { errors } from "../lib/errors.ts";
import { errorResponses } from "../lib/http.ts";
import { zEmail, zUsername } from "../lib/text.ts";
import type { AttemptLimiter } from "./attempts.ts";
import { currentSessionId, currentUser, sessionExpiresAt } from "./guards.ts";
import { hashPassword, MAX_PASSWORD_LENGTH, needsRehash, verifyPassword, zPassword } from "./passwords.ts";
import { deleteSession, startSession } from "./sessions.data.ts";
import { findUserByEmail, findUserByUsername, setUserPassword, toSessionUser } from "./users.data.ts";

const TAG = "Admin · Acceso";
const LOGIN_FAILED = "Usuario o contraseña incorrectos.";
const BAD_EMAIL = "Escribe un correo válido.";
const ONLY_ONE = "Manda el correo o el nombre de usuario, no los dos.";

/** Una contraseña que se comprueba (no una nueva): basta con que tenga de 1 a 200 caracteres. */
function zGivenPassword() {
  return z
    .string({ error: "Escribe la contraseña." })
    .min(1, { error: "Escribe la contraseña.", abort: true })
    .max(MAX_PASSWORD_LENGTH, `Como mucho ${MAX_PASSWORD_LENGTH} caracteres.`);
}

/** Se entra con el correo o con el nombre de usuario (quien lo tenga): uno de los dos, nunca los dos. */
const loginBody = z
  .strictObject({
    email: zEmail(BAD_EMAIL).optional().describe("El correo. Obligatorio si no llega `username`"),
    username: zUsername("Escribe tu nombre de usuario.")
      .optional()
      .describe("El nombre de usuario, para quien lo tenga. En lugar de `email`"),
    password: zGivenPassword(),
  })
  .superRefine((body, ctx) => {
    if (body.email === undefined && body.username === undefined) {
      ctx.addIssue({ code: "custom", path: ["email"], message: BAD_EMAIL });
    }
    if (body.email !== undefined && body.username !== undefined) {
      ctx.addIssue({ code: "custom", path: ["username"], message: ONLY_ONE });
    }
  });

const passwordBody = z.strictObject({
  currentPassword: zGivenPassword(),
  newPassword: zPassword(),
});

const sessionUserSchema = z.object({
  id: z.number().int(),
  email: z.string(),
  name: z.string(),
  role: z.enum(ROLES),
});

const loginResponse = z.object({
  token: z.string().describe("Para la cabecera `Authorization: Bearer <token>`. Solo se entrega aquí"),
  expiresAt: z.string().describe("Instante ISO en UTC"),
  user: sessionUserSchema,
});

const meResponse = z.object({
  user: sessionUserSchema,
  expiresAt: z.string().describe("Instante ISO en UTC en que caduca la sesión"),
});

const noContent = z.null().describe("Sin contenido");

/**
 * Huella de relleno, calculada una sola vez con los parámetros por defecto: cuando el correo no existe se comprueba
 * la contraseña contra ella, para que la respuesta tarde lo mismo que con un correo que sí existe.
 */
let dummyHash: Promise<string> | undefined;

function getDummyHash(): Promise<string> {
  dummyHash ??= hashPassword(crypto.randomBytes(32).toString("base64url")).catch((error: unknown) => {
    dummyHash = undefined;
    throw error;
  });
  return dummyHash;
}

/**
 * `limiter`: fallos de inicio de sesión por correo (o nombre de usuario) normalizado. `passwordLimiter`: contraseñas actuales incorrectas en
 * el cambio de contraseña, por usuario (su id como texto).
 */
export const authRoutes: FastifyPluginAsyncZod<{ limiter: AttemptLimiter; passwordLimiter: AttemptLimiter }> = async (
  app,
  options,
) => {
  const { limiter, passwordLimiter } = options;

  app.post(
    "/auth/login",
    {
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
      schema: {
        tags: [TAG],
        summary: "Inicia sesión con correo (o nombre de usuario) y contraseña",
        description:
          "Devuelve un token de sesión y su caducidad. Se entra con `email` o, quien lo tenga, con `username`: uno " +
          "de los dos. Si no existe, la contraseña no coincide o el usuario está desactivado, la respuesta es la " +
          "misma: 401. Límites: 10 intentos por minuto desde una misma IP y 8 fallos en 15 minutos para un mismo " +
          "correo o nombre de usuario desde una misma IP (después, esa IP recibe 429 para él hasta que pase la " +
          "ventana; desde otra IP se sigue pudiendo entrar).",
        body: loginBody,
        response: { 200: loginResponse, ...errorResponses(400, 401, 429) },
      },
    },
    async (request) => {
      const ctx = ctxOf(app);
      const { email, username, password } = request.body;
      // Por correo (o nombre de usuario) y por IP: quien sabe el de alguien no puede dejarlo fuera desde otra IP.
      // Un nombre de usuario no lleva «@»: nunca coincide con un correo.
      const attemptsKey = `${email ?? username ?? ""} ${request.ip}`;
      if (limiter.isBlocked(attemptsKey, ctx.now)) throw errors.rateLimited();

      const row =
        email !== undefined
          ? await findUserByEmail(ctx.db, email)
          : username !== undefined
            ? await findUserByUsername(ctx.db, username)
            : null;
      const matches = await verifyPassword(password, row === null ? await getDummyHash() : row.passwordHash);
      const user = row !== null && matches && row.isActive ? toSessionUser(row) : null;
      if (row === null || user === null) {
        limiter.fail(attemptsKey, ctx.now);
        throw errors.unauthorized(LOGIN_FAILED);
      }
      limiter.reset(attemptsKey);

      const rehashed = needsRehash(row.passwordHash) ? await hashPassword(password) : undefined;
      const session = await startSession(ctx.db, {
        userId: user.id,
        ttlDays: ctx.config.sessionTtlDays,
        userAgent: request.headers["user-agent"] ?? null,
        now: ctx.now,
        ...(rehashed === undefined ? {} : { passwordHash: rehashed }),
      });
      return { token: session.token, expiresAt: session.expiresAt.toISOString(), user };
    },
  );

  app.post(
    "/auth/logout",
    {
      schema: {
        tags: [TAG],
        summary: "Cierra la sesión",
        description: "Borra la sesión con la que se llama: su token deja de valer.",
        response: { 204: noContent, ...errorResponses(401) },
      },
    },
    async (request, reply) => {
      await deleteSession(ctxOf(app).db, currentSessionId(request));
      return reply.status(204).send(null);
    },
  );

  app.get(
    "/auth/me",
    {
      schema: {
        tags: [TAG],
        summary: "Devuelve el usuario de la sesión y cuándo caduca",
        response: { 200: meResponse, ...errorResponses(401) },
      },
    },
    async (request) => ({ user: currentUser(request), expiresAt: sessionExpiresAt(request).toISOString() }),
  );

  app.post(
    "/auth/password",
    {
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
      schema: {
        tags: [TAG],
        summary: "Cambia la contraseña",
        description:
          "Exige la contraseña actual. La nueva tiene que tener entre 12 y 200 caracteres y ser distinta de la actual. " +
          "Cierra las demás sesiones del usuario; la de esta petición sigue valiendo. Límites: 10 intentos por minuto " +
          "desde una misma IP y 5 contraseñas actuales incorrectas en 15 minutos para un mismo usuario (después, 429 " +
          "hasta que pase la ventana).",
        body: passwordBody,
        response: { 204: noContent, ...errorResponses(400, 401, 429) },
      },
    },
    async (request, reply) => {
      const ctx = ctxOf(app);
      const user = currentUser(request);
      const sessionId = currentSessionId(request);
      const attemptsKey = String(user.id);
      // Bloqueado: no se comprueba la contraseña, para que no se pueda seguir probando con un token robado.
      if (passwordLimiter.isBlocked(attemptsKey, ctx.now)) throw errors.rateLimited();
      const { currentPassword, newPassword } = request.body;

      const row = await findUserByEmail(ctx.db, user.email);
      if (row === null || row.id !== user.id) throw errors.unauthorized();
      if (!(await verifyPassword(currentPassword, row.passwordHash))) {
        passwordLimiter.fail(attemptsKey, ctx.now);
        throw errors.field("currentPassword", "La contraseña actual no es correcta.");
      }
      if (newPassword === currentPassword) throw errors.field("newPassword", "Tiene que ser distinta de la actual.");

      await setUserPassword(ctx.db, user.id, newPassword, { keepSessionId: sessionId });
      passwordLimiter.reset(attemptsKey);
      return reply.status(204).send(null);
    },
  );
};
