// Los errores de la API. Una ruta los lanza con `errors.*`; el manejador común (error-handler.ts) los convierte en
// la respuesta `{ error: { code, message, fields? } }`. Ninguna ruta construye esa respuesta a mano.

/** Códigos de error de la API, en el orden de su estado HTTP. */
export const ERROR_CODES = [
  "validation_error",
  "unauthorized",
  "forbidden",
  "not_found",
  "conflict",
  "payload_too_large",
  "unsupported_media_type",
  "rate_limited",
  "internal_error",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

/** Mensajes por campo. La clave es la ruta del campo separada por puntos (`lineup.0.name`). */
export type FieldErrors = Record<string, string[]>;

const STATUS: Record<ErrorCode, number> = {
  validation_error: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  payload_too_large: 413,
  unsupported_media_type: 415,
  rate_limited: 429,
  internal_error: 500,
};

/** `conflict` lleva siempre su propio mensaje (`errors.conflict(message)`): el suyo aquí es solo un último recurso. */
const DEFAULT_MESSAGE: Record<ErrorCode, string> = {
  validation_error: "Revisa los campos marcados.",
  unauthorized: "Hace falta iniciar sesión.",
  forbidden: "No tienes permiso para hacer esto.",
  not_found: "No existe.",
  conflict: "Choca con el estado actual.",
  payload_too_large: "El envío es demasiado grande.",
  unsupported_media_type: "Tipo de fichero no admitido.",
  rate_limited: "Demasiados intentos. Prueba de nuevo en un rato.",
  internal_error: "Algo ha fallado. Inténtalo de nuevo.",
};

export class AppError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly fields?: FieldErrors;

  constructor(code: ErrorCode, message?: string, fields?: FieldErrors) {
    super(message ?? DEFAULT_MESSAGE[code]);
    this.name = "AppError";
    this.status = STATUS[code];
    this.code = code;
    if (fields !== undefined) this.fields = fields;
  }
}

export const errors = {
  /** 400 */
  validation(message?: string, fields?: FieldErrors): AppError {
    return new AppError("validation_error", message, fields);
  },
  /** 400 con un solo campo y el mensaje general por defecto. */
  field(field: string, message: string): AppError {
    return new AppError("validation_error", undefined, { [field]: [message] });
  },
  /** 401 */
  unauthorized(message?: string): AppError {
    return new AppError("unauthorized", message);
  },
  /** 403 */
  forbidden(message?: string): AppError {
    return new AppError("forbidden", message);
  },
  /** 404 */
  notFound(message?: string): AppError {
    return new AppError("not_found", message);
  },
  /** 409 */
  conflict(message: string): AppError {
    return new AppError("conflict", message);
  },
  /** 413 */
  payloadTooLarge(message?: string): AppError {
    return new AppError("payload_too_large", message);
  },
  /** 415 */
  unsupportedMediaType(message?: string): AppError {
    return new AppError("unsupported_media_type", message);
  },
  /** 429 */
  rateLimited(message?: string): AppError {
    return new AppError("rate_limited", message);
  },
};
