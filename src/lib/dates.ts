import { tz } from "@date-fns/tz";
import {
  addDays,
  differenceInCalendarDays,
  endOfDay,
  format,
  getDaysInMonth,
  isSameDay as sameDay,
  isSameMonth as sameMonth,
  isTomorrow,
  isToday as today,
  isValid,
  nextDay,
  parse,
  startOfDay,
  startOfMonth,
  startOfWeek,
  type Day,
} from "date-fns";
import { es } from "date-fns/locale";

/** Zona horaria del club: todo cálculo de calendario de la web ocurre en ella. Coincide con el SITE_TZ del backend. */
export const SITE_TZ = "Europe/Madrid";

const site = tz(SITE_TZ);
const inSite = { in: site } as const;
const opts = { locale: es, in: site } as const;

type DateLike = Date | number | string;

/** Las funciones de date-fns con `in` devuelven un TZDate; fuera de este fichero se entrega un Date normal. */
const plain = (d: Date) => new Date(d.getTime());

/** "Sáb 15 nov" — formato de tarjeta */
export const shortDate = (d: Date) => format(d, "EEE d MMM", opts).replace(".", "");
/** "Sábado 15 de noviembre de 2026" — formato de detalle */
export const longDate = (d: Date) => format(d, "EEEE d 'de' MMMM 'de' yyyy", opts);
/** "15" */
export const dayNumber = (d: Date) => format(d, "d", opts);
/** "NOV" */
export const monthShort = (d: Date) => format(d, "MMM", opts).replace(".", "").toUpperCase();
/** "SÁB" */
export const weekdayShort = (d: Date) => format(d, "EEE", opts).replace(".", "").toUpperCase();
/** "24.10" — formato de cartel y de agenda */
export const dotDate = (d: Date) => format(d, "dd.MM", opts);
/** "23:59" */
export const time = (d: Date) => format(d, "HH:mm", opts);
/** "noviembre 2026" */
export const monthYear = (d: Date) => format(d, "MMMM yyyy", opts);
/** "2026-11" — clave de ruta /agenda/[mes] */
export const monthKey = (d: Date) => format(d, "yyyy-MM", opts);

/** "24·10" — etiqueta de álbum en la galería */
export const middotDate = (d: Date) => format(d, "dd·MM", opts);
/** "24·10·25" */
export const middotDateYear = (d: Date) => format(d, "dd·MM·yy", opts);
/** "sábado 15" */
export const weekdayDay = (d: Date) => format(d, "EEEE d", opts);
/** "2026-11-15" — clave de un día */
export const dayKey = (d: Date) => format(d, "yyyy-MM-dd", opts);

/** 15 — el día del mes, como número */
export const dayOfMonth = (d: Date) => Number(format(d, "d", inSite));
/** 6 — el día de la semana: 0 domingo, 1 lunes… 6 sábado */
export const weekdayIndex = (d: Date) => Number(format(d, "i", inSite)) % 7;
/** 2026 — el año */
export const yearOf = (d: Date) => Number(format(d, "yyyy", inSite));
/** 30 — los días que tiene el mes de esa fecha */
export const daysInMonth = (d: Date) => getDaysInMonth(d, inSite);

/** Sábado 15 nov 2026, 23:59 → sábado 15 nov 2026, 00:00 (de Madrid) */
export const startOfSiteDay = (d: Date) => plain(startOfDay(d, inSite));
/** Sábado 15 nov 2026, 23:59 → sábado 15 nov 2026, 23:59:59,999 */
export const endOfSiteDay = (d: Date) => plain(endOfDay(d, inSite));
/** Sábado 15 nov 2026 → lunes 10 nov 2026, 00:00: la semana empieza en lunes */
export const startOfSiteWeek = (d: Date) => plain(startOfWeek(d, { weekStartsOn: 1, ...inSite }));
/** 15 nov 2026 → 1 nov 2026, 00:00 */
export const startOfSiteMonth = (d: Date) => plain(startOfMonth(d, inSite));
/** (sáb 15 nov 23:59, 1) → dom 16 nov 23:59: misma hora de reloj aunque cambie la hora oficial */
export const addSiteDays = (d: Date, days: number) => plain(addDays(d, days, inSite));
/** (mar 24 nov, 5) → vie 27 nov, misma hora: el siguiente día de la semana pedido, nunca el mismo día */
export const nextWeekday = (d: Date, weekday: Day) => plain(nextDay(d, weekday, inSite));
/** (sáb 15 nov 00:00, 23, 59) → sáb 15 nov 23:59, mismo día; una hora repetida por el cambio de hora, la primera vez */
export const atSiteTime = (d: Date, hours: number, minutes: number) => {
  const t = site(d);
  t.setHours(hours, minutes);
  const earlier = site(t.getTime() - 3_600_000);
  const repeated = earlier.getDate() === t.getDate() && earlier.getHours() === hours && earlier.getMinutes() === minutes;
  return plain(repeated ? earlier : t);
};
/** (2026, 11, 31) → 31 dic 2026, 00:00; el mes empieza en 0 */
export const siteDate = (year: number, monthIndex: number, day: number) => {
  const t = site(Date.now());
  t.setFullYear(year, monthIndex, day);
  t.setHours(0, 0, 0, 0);
  return plain(t);
};
/** (dom 30 nov, sáb 15 nov) → 15: días de calendario entre dos fechas */
export const calendarDaysBetween = (later: Date, earlier: Date) => differenceInCalendarDays(later, earlier, inSite);
/** Las dos fechas caen en el mismo mes */
export const isSameMonth = (a: Date, b: Date) => sameMonth(a, b, inSite);

/** "2026-11" → 1 nov 2026, 00:00; una clave que no es un mes da una fecha no válida */
export const monthFromKey = (key: string) => plain(parse(key, "yyyy-MM", site(Date.now()), inSite));
/** "2026-10-20" → 20 oct 2026, 00:00; un texto que no es un día da una fecha no válida */
export const dayFromKey = (key: string) => plain(parse(key, "yyyy-MM-dd", site(Date.now()), inSite));
/** false para una fecha no válida (la de una clave mal escrita) */
export const isValidDate = (d: Date) => isValid(d);

/** Mismo día del calendario del sitio */
export const isSameDay = (left: DateLike, right: DateLike) => sameDay(left, right, inSite);
/** Es hoy en el calendario del sitio */
export const isToday = (d: DateLike) => today(d, inSite);

/** Etiqueta de urgencia para la home: HOY / MAÑANA / fecha */
export function relativeLabel(d: Date) {
  if (isToday(d)) return "HOY";
  if (isTomorrow(d, inSite)) return "MAÑANA";
  return shortDate(d).toUpperCase();
}

/** El evento está pasando ahora mismo (entre puertas y cierre). */
export const isLive = (start: Date, end: Date) => {
  const now = Date.now();
  return now >= start.getTime() && now <= end.getTime();
};
