// Paginación de los listados: la consulta de entrada (`page`, `pageSize`) y la forma de las colecciones de salida.
import { z } from "zod";

const MAX_PAGE_SIZE = 100;
const DEFAULT_PAGE_SIZE = 20;

/** Para `querystring`: `page` (≥ 1, por defecto 1) y `pageSize` (1 a 100, por defecto 20). Llegan como texto. */
export const paginationQuery = z.object({
  page: z.coerce
    .number({ error: "Tiene que ser un número entero desde 1." })
    .int("Tiene que ser un número entero desde 1.")
    .min(1, "Tiene que ser un número entero desde 1.")
    .default(1),
  pageSize: z.coerce
    .number({ error: `Tiene que ser un número entero de 1 a ${MAX_PAGE_SIZE}.` })
    .int(`Tiene que ser un número entero de 1 a ${MAX_PAGE_SIZE}.`)
    .min(1, `Tiene que ser un número entero de 1 a ${MAX_PAGE_SIZE}.`)
    .max(MAX_PAGE_SIZE, `Tiene que ser un número entero de 1 a ${MAX_PAGE_SIZE}.`)
    .default(DEFAULT_PAGE_SIZE),
});

export type Pagination = { page: number; pageSize: number };

export function skipTake(pagination: Pagination): { skip: number; take: number } {
  return { skip: (pagination.page - 1) * pagination.pageSize, take: pagination.pageSize };
}

export type PageResult<T> = { items: T[]; total: number; page: number; pageSize: number };

/** Una página de un listado, con la forma de `pageOf`. */
export function pageResult<T>(items: T[], total: number, pagination: Pagination): PageResult<T> {
  return { items, total, page: pagination.page, pageSize: pagination.pageSize };
}

/** { items: T[] } */
export function listOf<T extends z.ZodType>(item: T) {
  return z.object({ items: z.array(item) });
}

/** { items: T[], total, page, pageSize } */
export function pageOf<T extends z.ZodType>(item: T) {
  return z.object({
    items: z.array(item),
    total: z.number().int().describe("Elementos en total, sumando todas las páginas"),
    page: z.number().int(),
    pageSize: z.number().int(),
  });
}
