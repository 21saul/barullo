// La traducción a errores de la API de los errores de Prisma que se repiten en la capa de datos. Cada sitio pasa su
// propio mensaje.
import { isRecordNotFound, isUniqueViolation } from "../db/index.ts";
import { errors } from "./errors.ts";

/** Ejecuta `work`; si la fila a modificar o borrar no existe (P2025), 404 con `message`. */
export async function orNotFound<T>(message: string, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (isRecordNotFound(error)) throw errors.notFound(message);
    throw error;
  }
}

/** Ejecuta `work`; si choca una clave única (P2002), 409 con `message`. */
export async function orConflict<T>(message: string, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (isUniqueViolation(error)) throw errors.conflict(message);
    throw error;
  }
}
