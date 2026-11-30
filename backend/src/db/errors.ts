// Reconocen los errores de Prisma que la API traduce. Con el adaptador, los detalles (campos de una clave única…)
// no vienen donde los ponía Prisma 6: mejor preguntar por el código que mirar dentro del error.
import { Prisma } from "../generated/prisma/client.ts";

function hasPrismaCode(error: unknown, code: string): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
}

/** Clave única repetida (P2002). */
export function isUniqueViolation(error: unknown): boolean {
  return hasPrismaCode(error, "P2002");
}

/** La fila que se quería modificar o borrar no existe (P2025). */
export function isRecordNotFound(error: unknown): boolean {
  return hasPrismaCode(error, "P2025");
}

/** Clave foránea: se borra algo en uso o se apunta a algo que no existe (P2003). */
export function isForeignKeyViolation(error: unknown): boolean {
  return hasPrismaCode(error, "P2003");
}
