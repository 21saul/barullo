// Toda respuesta de error del servicio sale de aquí, con la forma { error: { code, message, fields? } }.
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  hasZodFastifySchemaValidationErrors,
  isResponseSerializationError,
  type ZodFastifySchemaValidationError,
} from "fastify-type-provider-zod";
import { AppError, type ErrorCode, type FieldErrors } from "./errors.ts";

/** Estados de los errores de Fastify y de sus complementos que tienen un código propio en la API. */
const CODE_BY_STATUS: ReadonlyMap<number, ErrorCode> = new Map([
  [400, "validation_error"],
  [401, "unauthorized"],
  [403, "forbidden"],
  [404, "not_found"],
  [413, "payload_too_large"],
  [415, "unsupported_media_type"],
  [429, "rate_limited"],
]);

/** Un 400 que no viene de un esquema (JSON mal formado, cuerpo vacío…) no tiene campos que señalar. */
const BAD_REQUEST_MESSAGE = "La petición no se entiende.";
/** Lo que no está asociado a un campo concreto va bajo esta clave. */
const NO_FIELD = "_";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** `/lineup/0/name` → `lineup.0.name`. */
function fieldOf(instancePath: string): string {
  const field = instancePath.split("/").filter(Boolean).join(".");
  return field === "" ? NO_FIELD : field;
}

function fieldErrorsOfIssues(issues: ZodFastifySchemaValidationError[]): FieldErrors {
  const fields: FieldErrors = {};
  for (const issue of issues) {
    const field = fieldOf(issue.instancePath);
    (fields[field] ??= []).push(issue.message ?? "No es válido.");
  }
  return fields;
}

/**
 * Mensajes por campo de un error de validación de esquema. Si el error no lo es, {}.
 * Vale para el que llega al manejador de errores y para el que Fastify deja en `request.validationError` cuando la
 * ruta lleva `attachValidation: true`.
 */
export function fieldErrorsOf(error: unknown): FieldErrors {
  return hasZodFastifySchemaValidationErrors(error) ? fieldErrorsOfIssues(error.validation) : {};
}

/** Los errores de Prisma llevan en el mensaje, y a veces en `meta`, los argumentos de la consulta. */
function isPrismaError(error: unknown): error is Record<string, unknown> & { name: string } {
  return isObject(error) && typeof error.name === "string" && error.name.startsWith("PrismaClient");
}

/** De un error de Prisma, solo lo que no puede llevar datos personales: tipo, código, modelo y la pila sin el mensaje. */
function loggablePrismaError(error: Record<string, unknown> & { name: string }): Record<string, string> {
  const entry: Record<string, string> = { type: error.name };
  if (typeof error.code === "string") entry["code"] = error.code;
  if (isObject(error.meta) && typeof error.meta.modelName === "string") entry["model"] = error.meta.modelName;
  if (typeof error.stack === "string") {
    entry["stack"] = error.stack
      .split("\n")
      .filter((line) => /^\s*at\s/.test(line))
      .join("\n");
  }
  return entry;
}

function toAppError(error: unknown, request: FastifyRequest): AppError {
  if (error instanceof AppError) return error;

  if (hasZodFastifySchemaValidationErrors(error)) {
    return new AppError("validation_error", undefined, fieldErrorsOf(error));
  }

  // isResponseSerializationError solo mira si el error trae `method`: la causa puede no ser de zod.
  if (isObject(error) && isResponseSerializationError(error)) {
    const issues = isObject(error.cause) ? error.cause.issues : undefined;
    request.log.error({ err: error, issues }, "La respuesta no cumple su esquema");
    return new AppError("internal_error");
  }

  const status = isObject(error) && typeof error.statusCode === "number" ? error.statusCode : undefined;
  const code = status === undefined ? undefined : CODE_BY_STATUS.get(status);
  if (code !== undefined) {
    return new AppError(code, code === "validation_error" ? BAD_REQUEST_MESSAGE : undefined);
  }

  request.log.error({ err: isPrismaError(error) ? loggablePrismaError(error) : error }, "Error no controlado");
  return new AppError("internal_error");
}

function sendError(reply: FastifyReply, error: AppError): FastifyReply {
  const body = {
    error: {
      code: error.code,
      message: error.message,
      ...(error.fields === undefined ? {} : { fields: error.fields }),
    },
  };
  return reply.status(error.status).send(body);
}

export function registerErrorHandling(app: FastifyInstance): void {
  app.setErrorHandler((error, request, reply) => sendError(reply, toAppError(error, request)));
  app.setNotFoundHandler((_request, reply) => sendError(reply, new AppError("not_found")));
}
