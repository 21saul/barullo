// La bandeja de administración: suscriptores, mensajes de contacto y propuestas de reserva. Ni la huella de la IP
// (ipHash) ni el token de baja (unsubscribeToken) salen por la API: no están en ninguna forma de salida.
import { z } from "zod";
import {
  BOOKING_STATUSES,
  MESSAGE_STATUSES,
  SUBSCRIBER_STATUSES,
  zBookingStatus,
  zMessageStatus,
  zSubscriberStatus,
} from "../../domain/lists.ts";
import { paginationQuery } from "../../lib/pagination.ts";
import { isoInstant } from "../../lib/schemas.ts";
import { zNullable, zShort } from "../../lib/text.ts";

const instant = () => isoInstant;

// ── Salida ──

export const subscriberSchema = z.object({
  id: z.number().int(),
  email: z.string(),
  status: zSubscriberStatus,
  source: z.string().nullable(),
  consentAt: isoInstant.describe("Instante ISO en UTC en que dio su consentimiento (el último, si se volvió a apuntar)"),
  createdAt: instant(),
  updatedAt: instant(),
});
export type SubscriberOut = z.infer<typeof subscriberSchema>;

export const messageSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  email: z.string(),
  subject: z.string(),
  message: z.string(),
  status: zMessageStatus,
  userAgent: z.string().nullable(),
  createdAt: instant(),
  updatedAt: instant(),
});
export type MessageOut = z.infer<typeof messageSchema>;

export const bookingSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  email: z.string(),
  phone: z.string(),
  preferredDate: z.string().describe("Día AAAA-MM-DD"),
  people: z.number().int(),
  kind: z.string(),
  message: z.string().nullable(),
  status: zBookingStatus,
  createdAt: instant(),
  updatedAt: instant(),
});
export type BookingOut = z.infer<typeof bookingSchema>;

/** Un recuento por cada estado de la lista, también los que están a cero. */
function countsOf<S extends string>(statuses: readonly S[]) {
  const shape = Object.fromEntries(statuses.map((status) => [status, z.number().int()])) as Record<S, z.ZodNumber>;
  return z.object(shape);
}

export const inboxSummarySchema = z.object({
  messages: countsOf(MESSAGE_STATUSES),
  bookings: countsOf(BOOKING_STATUSES),
  subscribers: countsOf(SUBSCRIBER_STATUSES),
});
export type InboxSummary = z.infer<typeof inboxSummarySchema>;

// ── Entrada ──

export { idParams } from "../../lib/schemas.ts";

export const subscribersQuery = paginationQuery.extend({
  status: zSubscriberStatus.optional(),
  q: zNullable(zShort()).describe("Busca este texto dentro del correo"),
});
export type SubscribersQuery = z.infer<typeof subscribersQuery>;

/** Los separadores de la exportación, por su nombre en la consulta. */
const CSV_SEPARATOR_NAMES = ["comma", "semicolon"] as const;
export type CsvSeparatorName = (typeof CSV_SEPARATOR_NAMES)[number];

export const subscribersExportQuery = z.object({
  status: zSubscriberStatus.optional(),
  separator: z
    .enum(CSV_SEPARATOR_NAMES, { error: `Tiene que ser uno de estos valores: ${CSV_SEPARATOR_NAMES.join(", ")}.` })
    .default("comma")
    .describe("`comma` (por defecto) o `semicolon`"),
});

export const messagesQuery = paginationQuery.extend({
  status: zMessageStatus.optional(),
  q: zNullable(zShort()).describe("Busca este texto en el nombre, el correo y el asunto"),
});
export type MessagesQuery = z.infer<typeof messagesQuery>;

export const bookingsQuery = paginationQuery.extend({
  status: zBookingStatus.optional(),
  q: zNullable(zShort()).describe("Busca este texto en el nombre, el correo y el teléfono"),
});
export type BookingsQuery = z.infer<typeof bookingsQuery>;

export const subscriberStatusBody = z.strictObject({ status: zSubscriberStatus });
export const messageStatusBody = z.strictObject({ status: zMessageStatus });
export const bookingStatusBody = z.strictObject({ status: zBookingStatus });
