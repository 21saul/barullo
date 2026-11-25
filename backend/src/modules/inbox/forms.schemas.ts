// Los tres formularios públicos: entrada y respuesta. Los campos se llaman como en los formularios de la web
// (`nombre`, `telefono`…); la ruta los traduce a los nombres de la base. Las reglas y los mensajes son los de
// src/app/actions.ts de la web, letra a letra donde ese fichero define un mensaje; los que no define, los de la
// ficha del buzón. Todo texto se normaliza (normalizeText) antes de validar.
//
// Un campo obligatorio que falta o no es texto da el mismo mensaje que si llegara vacío (como zEmail).
import { z } from "zod";
import { isValidDay } from "../../lib/dates.ts";
import { normalizeText, NOT_TEXT, SINGLE_LINE, TEXT_LIMITS, zEmail, zNullable } from "../../lib/text.ts";

/** El mensaje general de un envío que no valida (actions.ts:44). */
export const FORM_INVALID = "Falta algún dato. Revisa lo marcado y vuelve a enviar.";

/** Las respuestas de éxito. Las de contacto y propuesta son las de actions.ts:62 y :74. */
export const FORM_SUCCESS = {
  subscribe: "Apuntado. Un correo a la semana, y te das de baja con un clic.",
  contact: "Mensaje enviado. Te respondemos en 24-48 h.",
  booking: "Solicitud recibida. Te confirmamos disponibilidad por teléfono o correo.",
} as const;

/** Los límites de los formularios. Lo que no aparece aquí es `corto` (191). */
const FORM_LIMITS = {
  nameMin: 2,
  nameMax: 120,
  contactMessageMin: 10,
  messageMax: 5000,
  phoneMin: 9,
  peopleMin: 1,
  peopleMax: 500,
  sourceMax: 60,
  trapMax: 200,
} as const;

// De actions.ts:14-33.
const EMAIL_INVALID = "Revisa el correo: no parece válido.";
const NAME_REQUIRED = "Dinos cómo te llamas.";
const CONTACT_MESSAGE_SHORT = "Cuéntanos un poco más (mínimo 10 caracteres).";
const PHONE_REQUIRED = "Necesitamos un teléfono de contacto.";
const DATE_REQUIRED = "Elige una fecha.";
// Donde actions.ts usa el mensaje de zod.
const SUBJECT_REQUIRED = "Elige un asunto.";
const KIND_REQUIRED = "Elige un tipo de noche.";
const DATE_INVALID = "La fecha no es válida.";
const PEOPLE_INVALID = "Indica cuántas personas, entre 1 y 500.";
const DIGITS = /^\d+$/;

function atMost(count: number): string {
  return `Como mucho ${count} caracteres.`;
}

/** Una elección de la web (asunto, tipo de noche): de 1 a 191 caracteres y una línea. Cualquier fallo da `message`. */
function zChoice(message: string) {
  return z
    .string({ error: message })
    .overwrite(normalizeText)
    .min(1, { error: message, abort: true })
    .max(TEXT_LIMITS.short, { error: message, abort: true })
    .regex(SINGLE_LINE, message);
}

/** `"8"` (o `" 8 "`) pasa a 8; lo demás llega tal cual al validador, que lo rechaza si no es un entero. */
function digitsToNumber(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const text = normalizeText(value);
  return DIGITS.test(text) ? Number(text) : value;
}

const nombre = z
  .string({ error: NAME_REQUIRED })
  .overwrite(normalizeText)
  .min(FORM_LIMITS.nameMin, { error: NAME_REQUIRED, abort: true })
  .max(FORM_LIMITS.nameMax, atMost(FORM_LIMITS.nameMax));

const email = zEmail(EMAIL_INVALID);

const telefono = z
  .string({ error: PHONE_REQUIRED })
  .overwrite(normalizeText)
  .min(FORM_LIMITS.phoneMin, { error: PHONE_REQUIRED, abort: true })
  .max(TEXT_LIMITS.short, atMost(TEXT_LIMITS.short));

const fecha = z
  .string({ error: DATE_REQUIRED })
  .overwrite(normalizeText)
  .min(1, { error: DATE_REQUIRED, abort: true })
  .refine(isValidDay, DATE_INVALID)
  .describe("Día AAAA-MM-DD");

const personas = z
  .preprocess(
    digitsToNumber,
    z
      .number({ error: PEOPLE_INVALID })
      .int({ error: PEOPLE_INVALID, abort: true })
      .min(FORM_LIMITS.peopleMin, { error: PEOPLE_INVALID, abort: true })
      .max(FORM_LIMITS.peopleMax, PEOPLE_INVALID),
  )
  .describe("Entero de 1 a 500. También vale como texto: «8»");

const contactMessage = z
  .string({ error: CONTACT_MESSAGE_SHORT })
  .overwrite(normalizeText)
  .min(FORM_LIMITS.contactMessageMin, { error: CONTACT_MESSAGE_SHORT, abort: true })
  .max(FORM_LIMITS.messageMax, atMost(FORM_LIMITS.messageMax));

const bookingMessage = zNullable(
  z.string({ error: NOT_TEXT }).overwrite(normalizeText).max(FORM_LIMITS.messageMax, atMost(FORM_LIMITS.messageMax)),
).describe("Opcional. Vacío se guarda como null");

const source = zNullable(
  z
    .string({ error: NOT_TEXT })
    .overwrite(normalizeText)
    .max(FORM_LIMITS.sourceMax, { error: atMost(FORM_LIMITS.sourceMax), abort: true })
    .regex(SINGLE_LINE, atMost(FORM_LIMITS.sourceMax)),
).describe("Opcional: desde dónde se apunta (por ejemplo, «home»)");

/** El campo trampa: oculto en la web, una persona nunca lo rellena. */
const website = zNullable(
  z.string({ error: NOT_TEXT }).overwrite(normalizeText).max(FORM_LIMITS.trapMax, atMost(FORM_LIMITS.trapMax)),
).describe("Campo trampa, oculto en el formulario: tiene que llegar vacío o no llegar. Con contenido, el envío es spam");

export const subscribeBody = z.strictObject({ email, source, website });

export const contactBody = z.strictObject({ nombre, email, asunto: zChoice(SUBJECT_REQUIRED), mensaje: contactMessage, website });

export const bookingBody = z.strictObject({
  nombre,
  email,
  telefono,
  fecha,
  personas,
  tipo: zChoice(KIND_REQUIRED),
  mensaje: bookingMessage,
  website,
});

/** La respuesta de éxito de los tres: la misma forma que FormState en la web. */
export const formOkSchema = z.object({
  ok: z.literal(true),
  message: z.string().describe("Texto para enseñar a quien envía"),
});
export type FormOk = z.infer<typeof formOkSchema>;

/** El envío trae el campo trampa con contenido (zNullable deja un texto vacío en null). */
export function isTrapFilled(body: { website?: string | null | undefined }): boolean {
  return typeof body.website === "string";
}
