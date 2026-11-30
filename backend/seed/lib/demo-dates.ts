// Las fechas de las noches de demostración, que son relativas a hoy (src/content/events.ts:44-53 de la web):
//   · «friday»: el próximo viernes después de hoy (nextFriday de date-fns: si hoy es viernes, el de la semana que
//     viene), más `weeks` semanas y `days` días. El jueves es `days: -1` y el sábado `days: 1`.
//   · «nye»: el 31 de diciembre del año en curso, más `days` días.
// «Hoy» es el día local en la zona del sitio. El día y la hora resultantes son hora local de esa zona.
import { parseDateTime, toLocalDay } from "../../src/lib/dates.ts";
import type { DateRule } from "./data.ts";

const FRIDAY = 5; // getUTCDay(): domingo 0 … sábado 6

/** Un día AAAA-MM-DD como fecha de calendario (a medianoche UTC: solo se usan sus campos UTC). */
function calendarDate(day: string): Date {
  const [year, month, date] = day.split("-").map(Number);
  if (year === undefined || month === undefined || date === undefined) throw new RangeError(`Día no válido: «${day}».`);
  return new Date(Date.UTC(year, month - 1, date));
}

function formatDay(date: Date): string {
  const pad = (value: number): string => String(value).padStart(2, "0");
  return `${String(date.getUTCFullYear()).padStart(4, "0")}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** El día `day` más `days` días (pueden ser negativos), en el calendario. */
export function addCalendarDays(day: string, days: number): string {
  const date = calendarDate(day);
  date.setUTCDate(date.getUTCDate() + days);
  return formatDay(date);
}

/** El primer viernes estrictamente posterior a `day`. */
export function nextFridayAfter(day: string): string {
  const weekday = calendarDate(day).getUTCDay();
  const ahead = (FRIDAY - weekday + 7) % 7 || 7;
  return addCalendarDays(day, ahead);
}

/** El día local y la hora (AAAA-MM-DDTHH:MM) de una regla, para el día local `today`. */
export function ruleToLocalDateTime(rule: DateRule, today: string): string {
  const anchor = rule.anchor === "friday" ? nextFridayAfter(today) : `${today.slice(0, 4)}-12-31`;
  return `${addCalendarDays(anchor, rule.weeks * 7 + rule.days)}T${rule.time}`;
}

/** El instante de una regla, con «hoy» calculado desde `now` en `timeZone`. */
export function ruleToInstant(rule: DateRule, now: Date, timeZone: string): Date {
  return parseDateTime(ruleToLocalDateTime(rule, toLocalDay(now, timeZone)), timeZone);
}
