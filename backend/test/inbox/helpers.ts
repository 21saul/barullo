// Ayudantes de las pruebas del buzón: envíos a los formularios, cada uno desde una IP distinta (el límite de envíos
// por IP no se mezcla así con lo que se prueba), cuerpos válidos de partida y lectura de los errores.
import crypto from "node:crypto";
import type { BookingRequest, ContactMessage, Db, Prisma, Subscriber } from "../../src/db/index.ts";
import { API_PREFIX } from "../../src/lib/http.ts";
import type { TestApp } from "../helpers/app.ts";

export type FormName = "subscribe" | "contact" | "booking";
export type ErrorBody = { error: { code: string; message: string; fields?: Record<string, string[]> } };

/** El mensaje general de un envío que no valida (actions.ts:44 de la web). */
export const FORM_INVALID = "Falta algún dato. Revisa lo marcado y vuelve a enviar.";
export const SUCCESS = {
  subscribe: "Apuntado. Un correo a la semana, y te das de baja con un clic.",
  contact: "Mensaje enviado. Te respondemos en 24-48 h.",
  booking: "Solicitud recibida. Te confirmamos disponibilidad por teléfono o correo.",
} as const;

let ipCounter = 0;
let emailCounter = 0;

/** Una IP que no se ha usado en este proceso. */
export function freshIp(): string {
  ipCounter += 1;
  return `10.1.${Math.floor(ipCounter / 250)}.${(ipCounter % 250) + 1}`;
}

/** Un correo que no se repite en este proceso. */
export function uniqueEmail(prefix = "persona"): string {
  emailCounter += 1;
  return `${prefix}-${emailCounter}@ejemplo.es`;
}

/**
 * POST a un formulario. Por defecto, desde una IP nueva. `userAgent: undefined` (explícito) manda la petición sin
 * agente de usuario; si no se dice nada, lleva el de light-my-request.
 */
export function postForm(
  t: TestApp,
  form: FormName,
  payload: object | string,
  options: { ip?: string; userAgent?: string | undefined; contentType?: string } = {},
) {
  const headers: Record<string, string | undefined> = {};
  if ("userAgent" in options) headers["user-agent"] = options.userAgent;
  if (options.contentType !== undefined) headers["content-type"] = options.contentType;
  return t.app.inject({
    method: "POST",
    url: `${API_PREFIX}/${form}`,
    payload,
    remoteAddress: options.ip ?? freshIp(),
    headers,
  });
}

export function subscribePayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { email: uniqueEmail("boletin"), ...overrides };
}

export function contactPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    nombre: "Ana Martín",
    email: uniqueEmail("contacto"),
    asunto: "Reservas",
    mensaje: "Hola, quería preguntar por la próxima noche.",
    ...overrides,
  };
}

export function bookingPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    nombre: "Luis Pérez",
    email: uniqueEmail("propuesta"),
    telefono: "600 123 456",
    fecha: "2026-12-12",
    personas: 8,
    tipo: "Cumpleaños",
    mensaje: "Somos un grupo de amigos.",
    ...overrides,
  };
}

export function payloadFor(form: FormName, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  if (form === "subscribe") return subscribePayload(overrides);
  if (form === "contact") return contactPayload(overrides);
  return bookingPayload(overrides);
}

/** Los mensajes por campo de una respuesta de error ({} si no trae). */
export function fieldsOf(response: { json(): unknown }): Record<string, string[]> {
  return (response.json() as ErrorBody).error.fields ?? {};
}

/** La huella esperada, calculada aquí sin pasar por el código del módulo. */
export function expectedIpHash(secret: string, ip: string): string {
  return crypto.createHmac("sha256", secret).update(ip, "utf8").digest("hex");
}

// Filas del buzón creadas directamente en la base (test/helpers/factories.ts no las tiene). Valores únicos de un
// contador; `overrides` manda sobre todo (por ejemplo, `createdAt` para probar el orden).

let rowCounter = 0;

/** Por defecto: activo, consentimiento del 2026-11-01, sin origen, con token de baja y huella de IP. */
export async function makeSubscriber(db: Db, overrides: Partial<Prisma.SubscriberUncheckedCreateInput> = {}): Promise<Subscriber> {
  rowCounter += 1;
  return db.subscriber.create({
    data: {
      email: `suscriptor-${rowCounter}@ejemplo.es`,
      status: "activo",
      consentAt: new Date("2026-11-01T10:00:00.000Z"),
      unsubscribeToken: crypto.randomBytes(32).toString("base64url"),
      ipHash: expectedIpHash("test-secret", `10.9.0.${rowCounter % 250}`),
      ...overrides,
    },
  });
}

/** Por defecto: nuevo, asunto «Prensa», sin agente de usuario, con huella de IP. */
export async function makeMessage(db: Db, overrides: Partial<Prisma.ContactMessageUncheckedCreateInput> = {}): Promise<ContactMessage> {
  rowCounter += 1;
  return db.contactMessage.create({
    data: {
      name: `Persona ${rowCounter}`,
      email: `mensaje-${rowCounter}@ejemplo.es`,
      subject: "Prensa",
      message: `Mensaje de prueba número ${rowCounter}.`,
      status: "nuevo",
      ipHash: expectedIpHash("test-secret", `10.9.1.${rowCounter % 250}`),
      ...overrides,
    },
  });
}

/** Por defecto: nueva, 8 personas el 2026-12-12, sin mensaje, con huella de IP. */
export async function makeBooking(db: Db, overrides: Partial<Prisma.BookingRequestUncheckedCreateInput> = {}): Promise<BookingRequest> {
  rowCounter += 1;
  return db.bookingRequest.create({
    data: {
      name: `Persona ${rowCounter}`,
      email: `propuesta-${rowCounter}@ejemplo.es`,
      phone: "600 000 000",
      preferredDate: "2026-12-12",
      people: 8,
      kind: "Cumpleaños",
      status: "nueva",
      ipHash: expectedIpHash("test-secret", `10.9.2.${rowCounter % 250}`),
      ...overrides,
    },
  });
}

/** Un instante del día `day` de noviembre de 2026 a las 10:00 UTC: para ordenar filas por `createdAt`. */
export function novemberDay(day: number): Date {
  return new Date(Date.UTC(2026, 10, day, 10, 0, 0));
}
