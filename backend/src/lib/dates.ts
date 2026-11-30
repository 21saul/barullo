// Fechas: todo cálculo de hora local pasa por aquí, siempre con la zona explícita (SITE_TZ). Ninguna función usa la
// zona del proceso: el desfase de cada instante lo da `tzOffset` de @date-fns/tz (Intl, con la zona que se le pasa)
// y el formato, date-fns con el contexto `tz(zona)`.
//
// Horas locales conflictivas, con la regla «compatible»:
//   · Hora que no existe (se adelanta el reloj): se adelanta lo que dura el salto. 2026-03-29T02:30 en Madrid es
//     2026-03-29T01:30:00.000Z, las 03:30 de verano.
//   · Hora repetida (se atrasa el reloj): la primera, la de verano. 2026-10-25T02:30 en Madrid es
//     2026-10-25T00:30:00.000Z.
// La conversión de hora local a instante se hace aquí y no con `new TZDate(año, mes, …, zona)`: con una hora
// repetida, TZDate da la primera o la segunda según la zona del proceso.
import { tz, tzOffset } from "@date-fns/tz";
import { format } from "date-fns";
import { z } from "zod";

const SECOND_MS = 1000;
const DAY_MS = 86_400_000;

/** AAAA-MM-DDTHH:MM, con segundos y milisegundos opcionales, y con zona (Z o ±HH:MM) opcional. */
const DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})?$/;
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const MONTH_KEY = /^(\d{4})-(0[1-9]|1[0-2])$/;

const BAD_DATE_TIME = "No es una fecha y hora válida: AAAA-MM-DDTHH:MM, con zona (Z, +01:00) o sin ella.";
const BAD_DAY = "No es un día válido: AAAA-MM-DD.";
const BAD_TIME = "No es una hora válida: HH:MM, de 00:00 a 23:59.";
const BAD_MONTH_KEY = "No es un mes válido: AAAA-MM.";

type WallClock = { year: number; month: number; day: number; hour: number; minute: number; second: number; millisecond: number };

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

function isRealDay(year: number, month: number, day: number): boolean {
  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);
}

/** Los campos de un reloj de pared leídos como si fueran UTC, en milisegundos. No depende de ninguna zona. */
function wallClockMs(clock: WallClock): number {
  const date = new Date(0);
  date.setUTCFullYear(clock.year, clock.month - 1, clock.day);
  date.setUTCHours(clock.hour, clock.minute, clock.second, clock.millisecond);
  return date.getTime();
}

/** Desfase de `timeZone` en ese instante, en milisegundos (al segundo). */
function offsetMs(timeZone: string, instantMs: number): number {
  const minutes = tzOffset(timeZone, new Date(instantMs));
  if (Number.isNaN(minutes)) throw new RangeError(`Zona horaria desconocida: «${timeZone}».`);
  return Math.round(minutes * 60) * SECOND_MS;
}

/**
 * La hora de pared de `timeZone` como instante. Se prueban los desfases de un día antes y un día después: los que
 * vuelven a dar esa misma hora de pared son instantes válidos. Si son dos (hora repetida), vale el primero; si no hay
 * ninguno (hora que no existe), se usa el desfase de antes del salto, que adelanta la hora lo que dura el salto.
 */
function wallClockToInstant(wallMs: number, timeZone: string): number {
  const before = offsetMs(timeZone, wallMs - DAY_MS);
  const after = offsetMs(timeZone, wallMs + DAY_MS);
  const valid = [wallMs - before, wallMs - after].filter((instant) => offsetMs(timeZone, instant) === wallMs - instant);
  return valid.length > 0 ? Math.min(...valid) : wallMs - before;
}

function toNumber(digits: string | undefined, fallback = 0): number {
  return digits === undefined ? fallback : Number(digits);
}

/**
 * Convierte una fecha de entrada en un instante.
 *   · Con zona ("2026-11-27T22:59:00Z", "2026-11-27T23:59:00+01:00"): se respeta.
 *   · Sin zona ("2026-11-27T23:59", "2026-11-27T23:59:00", con o sin milisegundos): es hora local de `tz`.
 * Lanza RangeError si el texto no tiene uno de esos formatos o la fecha no existe (2026-02-30).
 */
export function parseDateTime(value: string, timeZone: string): Date {
  const match = DATE_TIME.exec(value);
  if (match === null) throw new RangeError(`Fecha y hora sin un formato válido: «${value}».`);
  const [, year, month, day, hour, minute, second, fraction, zone] = match;
  const clock: WallClock = {
    year: toNumber(year),
    month: toNumber(month),
    day: toNumber(day),
    hour: toNumber(hour),
    minute: toNumber(minute),
    second: toNumber(second),
    millisecond: fraction === undefined ? 0 : Number(fraction.padEnd(3, "0")),
  };
  if (!isRealDay(clock.year, clock.month, clock.day) || clock.hour > 23 || clock.minute > 59 || clock.second > 59) {
    throw new RangeError(`Esa fecha y hora no existe: «${value}».`);
  }
  const wallMs = wallClockMs(clock);
  if (zone === undefined) return new Date(wallClockToInstant(wallMs, timeZone));
  if (zone === "Z") return new Date(wallMs);
  const offsetHours = Number(zone.slice(1, 3));
  const offsetMinutes = Number(zone.slice(4, 6));
  if (offsetHours > 23 || offsetMinutes > 59) throw new RangeError(`Zona horaria no válida en «${value}».`);
  const sign = zone.startsWith("-") ? -1 : 1;
  return new Date(wallMs - sign * (offsetHours * 60 + offsetMinutes) * 60 * SECOND_MS);
}

/** zod: texto de entrada → Date, con parseDateTime. */
export function zDateTime(timeZone: string): z.ZodType<Date, string> {
  return z
    .string({ error: BAD_DATE_TIME })
    .trim()
    .transform((value, ctx) => {
      try {
        return parseDateTime(value, timeZone);
      } catch {
        ctx.addIssue({ code: "custom", message: BAD_DATE_TIME });
        return z.NEVER;
      }
    })
    .describe(`Fecha y hora ISO. Sin zona (AAAA-MM-DDTHH:MM) es hora de ${timeZone}; con zona (Z, +01:00) se respeta.`);
}

/** Hora local sin zona: "2025-11-07T23:59". */
export function toLocalDateTime(instant: Date, timeZone: string): string {
  return format(instant, "yyyy-MM-dd'T'HH:mm", { in: tz(timeZone) });
}

/** Día local: "2025-11-07". */
export function toLocalDay(instant: Date, timeZone: string): string {
  return format(instant, "yyyy-MM-dd", { in: tz(timeZone) });
}

/** Clave de mes local: "2025-11". */
export function monthKeyOf(instant: Date, timeZone: string): string {
  return format(instant, "yyyy-MM", { in: tz(timeZone) });
}

/** Límites del mes local como instantes: desde `start` (incluido) hasta `end` (excluido). Lanza RangeError si la clave no vale. */
export function monthRange(monthKey: string, timeZone: string): { start: Date; end: Date } {
  const match = MONTH_KEY.exec(monthKey);
  if (match === null) throw new RangeError(`Clave de mes no válida: «${monthKey}». Tiene que ser AAAA-MM.`);
  const year = toNumber(match[1]);
  const month = toNumber(match[2]);
  const midnight = { day: 1, hour: 0, minute: 0, second: 0, millisecond: 0 };
  const startWall = wallClockMs({ year, month, ...midnight });
  const endWall = wallClockMs(month === 12 ? { year: year + 1, month: 1, ...midnight } : { year, month: month + 1, ...midnight });
  return {
    start: new Date(wallClockToInstant(startWall, timeZone)),
    end: new Date(wallClockToInstant(endWall, timeZone)),
  };
}

/** "AAAA-MM-DD" y fecha real. */
export function isValidDay(value: string): boolean {
  const match = DAY.exec(value);
  return match !== null && isRealDay(toNumber(match[1]), toNumber(match[2]), toNumber(match[3]));
}

/** "HH:MM", de 00:00 a 23:59. */
export function isValidTime(value: string): boolean {
  return TIME.test(value);
}

/** "AAAA-MM", mes 01–12. */
export function isValidMonthKey(value: string): boolean {
  return MONTH_KEY.test(value);
}

/** Día de calendario `AAAA-MM-DD` que existe. `message`, si viene, es el mensaje cuando no lo es. */
export function zDay(message: string = BAD_DAY): z.ZodType<string> {
  return z.string({ error: message }).trim().refine(isValidDay, message).describe("Día AAAA-MM-DD");
}

/** Hora suelta `HH:MM`, de 00:00 a 23:59. */
export function zTime(): z.ZodType<string> {
  return z.string({ error: BAD_TIME }).trim().refine(isValidTime, BAD_TIME).describe("Hora HH:MM");
}

/** Clave de mes `AAAA-MM`. */
export function zMonthKey(): z.ZodType<string> {
  return z.string({ error: BAD_MONTH_KEY }).trim().refine(isValidMonthKey, BAD_MONTH_KEY).describe("Mes AAAA-MM");
}
