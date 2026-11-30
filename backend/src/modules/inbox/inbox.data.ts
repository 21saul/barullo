// El buzón: lo único del módulo que habla con Prisma. Guarda lo que llega por los tres formularios y sirve la bandeja
// de administración. Las formas de salida no llevan ipHash ni unsubscribeToken: ni siquiera se seleccionan.
//
// Las escrituras de los formularios no van en transacción ni leen antes de escribir: así no chocan con otro proceso
// que escriba en la base a la vez (prisma7.md, «Varios procesos a la vez»).
import crypto from "node:crypto";
import { isUniqueViolation, type Prisma } from "../../db/index.ts";
import {
  BOOKING_STATUSES,
  MESSAGE_STATUSES,
  storedValue,
  SUBSCRIBER_STATUSES,
  type BookingStatus,
  type MessageStatus,
  type SubscriberStatus,
} from "../../domain/lists.ts";
import type { Ctx } from "../../lib/context.ts";
import { orNotFound } from "../../lib/db-errors.ts";
import { errors } from "../../lib/errors.ts";
import { pageResult, skipTake, type PageResult } from "../../lib/pagination.ts";
import { truncateText } from "../../lib/text.ts";
import type {
  BookingOut,
  BookingsQuery,
  InboxSummary,
  MessageOut,
  MessagesQuery,
  SubscriberOut,
  SubscribersQuery,
} from "./inbox.schemas.ts";

const SUBSCRIBER_NOT_FOUND = "Ese suscriptor no existe.";
const MESSAGE_NOT_FOUND = "Ese mensaje no existe.";
const BOOKING_NOT_FOUND = "Esa propuesta no existe.";

/** Bytes aleatorios del token de baja: 32, que en base64url son 43 caracteres. */
const UNSUBSCRIBE_TOKEN_BYTES = 32;

const NEWEST_FIRST = [{ createdAt: "desc" }, { id: "desc" }] as const;
const OLDEST_FIRST = [{ createdAt: "asc" }, { id: "asc" }] as const;

// ───────────────────────────────────────── Suscriptores ─────────────────────────────────────────

const subscriberSelect = {
  id: true,
  email: true,
  status: true,
  source: true,
  consentAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.SubscriberSelect;
type SubscriberRow = Prisma.SubscriberGetPayload<{ select: typeof subscriberSelect }>;

function toSubscriberOut(row: SubscriberRow): SubscriberOut {
  return {
    id: row.id,
    email: row.email,
    status: storedValue(SUBSCRIBER_STATUSES, row.status, `El suscriptor ${row.id}, en status,`),
    source: row.source,
    consentAt: row.consentAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Apunta un correo (ya normalizado) al boletín. Si no estaba, se crea activo, con el consentimiento de ahora y un
 * token de baja. Si estaba de baja, vuelve a activo y se renueva el consentimiento. Si estaba activo, no cambia nada.
 * Nunca falla por estar repetido, tampoco con dos peticiones a la vez: la clave única repetida es «ya estaba».
 */
export async function subscribe(ctx: Ctx, input: { email: string; source: string | null; ipHash: string }): Promise<void> {
  const active: SubscriberStatus = "activo";
  const unsubscribed: SubscriberStatus = "baja";
  const { count } = await ctx.db.subscriber.updateMany({
    where: { email: input.email, status: unsubscribed },
    data: { status: active, consentAt: ctx.now },
  });
  if (count > 0) return;
  try {
    await ctx.db.subscriber.create({
      data: {
        email: input.email,
        status: active,
        source: input.source,
        consentAt: ctx.now,
        unsubscribeToken: crypto.randomBytes(UNSUBSCRIBE_TOKEN_BYTES).toString("base64url"),
        ipHash: input.ipHash,
      },
      select: { id: true },
    });
  } catch (error) {
    if (isUniqueViolation(error)) return;
    throw error;
  }
}

/** Del más reciente al más antiguo. `q` busca dentro del correo (los correos se guardan en minúsculas). */
export async function listSubscribers(ctx: Ctx, query: SubscribersQuery): Promise<PageResult<SubscriberOut>> {
  const where: Prisma.SubscriberWhereInput = {
    ...(query.status === undefined ? {} : { status: query.status }),
    ...(query.q ? { email: { contains: query.q.toLowerCase() } } : {}),
  };
  const [total, rows] = await Promise.all([
    ctx.db.subscriber.count({ where }),
    ctx.db.subscriber.findMany({ where, select: subscriberSelect, orderBy: [...NEWEST_FIRST], ...skipTake(query) }),
  ]);
  return pageResult(rows.map(toSubscriberOut), total, query);
}

/** Para la exportación: todos (o los de un estado), del más antiguo al más reciente. */
export async function listSubscribersForExport(ctx: Ctx, status: SubscriberStatus | undefined): Promise<SubscriberOut[]> {
  const rows = await ctx.db.subscriber.findMany({
    where: status === undefined ? {} : { status },
    select: subscriberSelect,
    orderBy: [...OLDEST_FIRST],
  });
  return rows.map(toSubscriberOut);
}

export async function setSubscriberStatus(ctx: Ctx, id: number, status: SubscriberStatus): Promise<SubscriberOut> {
  const row = await orNotFound(SUBSCRIBER_NOT_FOUND, () => ctx.db.subscriber.update({ where: { id }, data: { status }, select: subscriberSelect }));
  return toSubscriberOut(row);
}

export async function deleteSubscriber(ctx: Ctx, id: number): Promise<void> {
  await orNotFound(SUBSCRIBER_NOT_FOUND, () => ctx.db.subscriber.delete({ where: { id }, select: { id: true } }));
}

// ──────────────────────────────────────── Mensajes de contacto ────────────────────────────────────────

const messageSelect = {
  id: true,
  name: true,
  email: true,
  subject: true,
  message: true,
  status: true,
  userAgent: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ContactMessageSelect;
type MessageRow = Prisma.ContactMessageGetPayload<{ select: typeof messageSelect }>;

function toMessageOut(row: MessageRow): MessageOut {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    subject: row.subject,
    message: row.message,
    status: storedValue(MESSAGE_STATUSES, row.status, `El mensaje ${row.id}, en status,`),
    userAgent: row.userAgent,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Guarda un mensaje del formulario de contacto: `nuevo`, o `spam` si llegó con el campo trampa relleno. */
export async function createContactMessage(
  ctx: Ctx,
  input: {
    name: string;
    email: string;
    subject: string;
    message: string;
    spam: boolean;
    ipHash: string;
    userAgent: string | undefined;
  },
): Promise<void> {
  const status: MessageStatus = input.spam ? "spam" : "nuevo";
  await ctx.db.contactMessage.create({
    data: {
      name: input.name,
      email: input.email,
      subject: input.subject,
      message: input.message,
      status,
      ipHash: input.ipHash,
      userAgent: truncateText(input.userAgent),
    },
    select: { id: true },
  });
}

/** Del más reciente al más antiguo. */
export async function listMessages(ctx: Ctx, query: MessagesQuery): Promise<PageResult<MessageOut>> {
  const where: Prisma.ContactMessageWhereInput = {
    ...(query.status === undefined ? {} : { status: query.status }),
    ...(query.q ? { OR: [{ name: { contains: query.q } }, { email: { contains: query.q.toLowerCase() } }, { subject: { contains: query.q } }] } : {}),
  };
  const [total, rows] = await Promise.all([
    ctx.db.contactMessage.count({ where }),
    ctx.db.contactMessage.findMany({ where, select: messageSelect, orderBy: [...NEWEST_FIRST], ...skipTake(query) }),
  ]);
  return pageResult(rows.map(toMessageOut), total, query);
}

export async function getMessage(ctx: Ctx, id: number): Promise<MessageOut> {
  const row = await ctx.db.contactMessage.findUnique({ where: { id }, select: messageSelect });
  if (row === null) throw errors.notFound(MESSAGE_NOT_FOUND);
  return toMessageOut(row);
}

export async function setMessageStatus(ctx: Ctx, id: number, status: MessageStatus): Promise<MessageOut> {
  const row = await orNotFound(MESSAGE_NOT_FOUND, () => ctx.db.contactMessage.update({ where: { id }, data: { status }, select: messageSelect }));
  return toMessageOut(row);
}

export async function deleteMessage(ctx: Ctx, id: number): Promise<void> {
  await orNotFound(MESSAGE_NOT_FOUND, () => ctx.db.contactMessage.delete({ where: { id }, select: { id: true } }));
}

// ──────────────────────────────────────── Propuestas de reserva ────────────────────────────────────────

const bookingSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  preferredDate: true,
  people: true,
  kind: true,
  message: true,
  status: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.BookingRequestSelect;
type BookingRow = Prisma.BookingRequestGetPayload<{ select: typeof bookingSelect }>;

function toBookingOut(row: BookingRow): BookingOut {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    preferredDate: row.preferredDate,
    people: row.people,
    kind: row.kind,
    message: row.message,
    status: storedValue(BOOKING_STATUSES, row.status, `La propuesta ${row.id}, en status,`),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Guarda una propuesta de reserva: `nueva`, o `spam` si llegó con el campo trampa relleno. */
export async function createBookingRequest(
  ctx: Ctx,
  input: {
    name: string;
    email: string;
    phone: string;
    preferredDate: string;
    people: number;
    kind: string;
    message: string | null;
    spam: boolean;
    ipHash: string;
  },
): Promise<void> {
  const status: BookingStatus = input.spam ? "spam" : "nueva";
  await ctx.db.bookingRequest.create({
    data: {
      name: input.name,
      email: input.email,
      phone: input.phone,
      preferredDate: input.preferredDate,
      people: input.people,
      kind: input.kind,
      message: input.message,
      status,
      ipHash: input.ipHash,
    },
    select: { id: true },
  });
}

/** Del más reciente al más antiguo. */
export async function listBookings(ctx: Ctx, query: BookingsQuery): Promise<PageResult<BookingOut>> {
  const where: Prisma.BookingRequestWhereInput = {
    ...(query.status === undefined ? {} : { status: query.status }),
    ...(query.q ? { OR: [{ name: { contains: query.q } }, { email: { contains: query.q.toLowerCase() } }, { phone: { contains: query.q } }] } : {}),
  };
  const [total, rows] = await Promise.all([
    ctx.db.bookingRequest.count({ where }),
    ctx.db.bookingRequest.findMany({ where, select: bookingSelect, orderBy: [...NEWEST_FIRST], ...skipTake(query) }),
  ]);
  return pageResult(rows.map(toBookingOut), total, query);
}

export async function getBooking(ctx: Ctx, id: number): Promise<BookingOut> {
  const row = await ctx.db.bookingRequest.findUnique({ where: { id }, select: bookingSelect });
  if (row === null) throw errors.notFound(BOOKING_NOT_FOUND);
  return toBookingOut(row);
}

export async function setBookingStatus(ctx: Ctx, id: number, status: BookingStatus): Promise<BookingOut> {
  const row = await orNotFound(BOOKING_NOT_FOUND, () => ctx.db.bookingRequest.update({ where: { id }, data: { status }, select: bookingSelect }));
  return toBookingOut(row);
}

export async function deleteBooking(ctx: Ctx, id: number): Promise<void> {
  await orNotFound(BOOKING_NOT_FOUND, () => ctx.db.bookingRequest.delete({ where: { id }, select: { id: true } }));
}

// ───────────────────────────────────────────── Resumen ─────────────────────────────────────────────

/** Los recuentos de un groupBy por estado, con un cero en cada estado de la lista que no aparece. */
function countsByStatus<S extends string>(
  statuses: readonly S[],
  rows: readonly { status: string; _count: { _all: number } }[],
): Record<S, number> {
  const found = new Map(rows.map((row) => [row.status, row._count._all]));
  return Object.fromEntries(statuses.map((status) => [status, found.get(status) ?? 0])) as Record<S, number>;
}

export async function inboxSummary(ctx: Ctx): Promise<InboxSummary> {
  const [messages, bookings, subscribers] = await Promise.all([
    ctx.db.contactMessage.groupBy({ by: ["status"], _count: { _all: true } }),
    ctx.db.bookingRequest.groupBy({ by: ["status"], _count: { _all: true } }),
    ctx.db.subscriber.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);
  return {
    messages: countsByStatus(MESSAGE_STATUSES, messages),
    bookings: countsByStatus(BOOKING_STATUSES, bookings),
    subscribers: countsByStatus(SUBSCRIBER_STATUSES, subscribers),
  };
}
