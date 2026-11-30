// Piezas de esquema que comparten los módulos: identificadores, enteros, interruptores de consulta, la respuesta 204
// y los instantes de salida. Un solo sitio para que el mismo dato se valide igual y con el mismo mensaje en toda la API.
import { z } from "zod";

/** El mayor entero que cabe en una columna INT de MySQL. */
export const MAX_INT = 2_147_483_647;

const ID_MESSAGE = "Tiene que ser un identificador: un número entero positivo.";
const SWITCH_MESSAGE = "Tiene que ser 1 o 0.";
/** Solo dígitos: ni signo, ni espacios, ni decimales, ni notación científica, ni hexadecimal. */
const DIGITS = /^\d+$/;

/** El número de un identificador, con un solo mensaje para cualquier fallo. */
function idNumber() {
  return z
    .number({ error: ID_MESSAGE })
    .int({ error: ID_MESSAGE, abort: true })
    .min(1, { error: ID_MESSAGE, abort: true })
    .max(MAX_INT, ID_MESSAGE);
}

/** Identificador en un cuerpo: entero de 1 a MAX_INT. Mensaje: «Tiene que ser un identificador: un número entero positivo.» */
export function zId(): z.ZodType<number> {
  return idNumber();
}

/** Lo mismo cuando llega en la URL o en la consulta (texto): admite solo dígitos. */
export function zIdParam(): z.ZodType<number> {
  return z
    .string({ error: ID_MESSAGE })
    .regex(DIGITS, { error: ID_MESSAGE, abort: true })
    .transform(Number)
    .pipe(idNumber());
}

/** Para `params`: { id }. */
export const idParams = z.object({ id: zIdParam() });

/** Entero entre `min` y `max` (por defecto, de 0 a MAX_INT). Mensaje: «Tiene que ser un número entero de <min> a <max>.» */
export function zInteger(options: { min?: number; max?: number } = {}): z.ZodType<number> {
  const { min = 0, max = MAX_INT } = options;
  const message = `Tiene que ser un número entero de ${min} a ${max}.`;
  return z
    .number({ error: message })
    .int({ error: message, abort: true })
    .min(min, { error: message, abort: true })
    .max(max, message);
}

/** Interruptor de una consulta: "1" o "0". Mensaje: «Tiene que ser 1 o 0.» Sale como boolean. */
export function zSwitch(): z.ZodType<boolean> {
  return z.enum(["1", "0"], { error: SWITCH_MESSAGE }).transform((value) => value === "1");
}

/** Respuesta 204. */
export const noContent: z.ZodNull = z.null().describe("Sin contenido");

/** Instante ISO en UTC, para esquemas de SALIDA. */
export const isoInstant: z.ZodString = z.string().describe("Instante ISO en UTC");
