// Piezas de esquema propias de la agenda. Las comunes a toda la API están en src/lib/schemas.ts.
import { z } from "zod";
import { zId } from "../../lib/schemas.ts";
import { zSlug } from "../../lib/text.ts";

/** Número (con decimales) de `min` a `max`, con un solo mensaje para cualquier fallo, también de un `refine` posterior. */
export function zNumberBetween(min: number, max: number, message: string) {
  return z
    .number({ error: message })
    .min(min, { error: message, abort: true })
    .max(max, { error: message, abort: true });
}

/** En un cuerpo, una referencia a otra fila: su identificador, o `null` para quitarla. Ausente: no se toca. */
export function zReference() {
  return zId().nullable().optional();
}

/** `:slug` en la URL. */
export const slugParams = z.object({ slug: zSlug() });
