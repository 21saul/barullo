import type { ClubEvent } from "@/content/events";
import {
  addSiteDays,
  dayOfMonth,
  daysInMonth,
  isSameMonth,
  isToday,
  monthYear,
  startOfSiteDay,
  startOfSiteMonth,
  weekdayIndex,
  weekdayShort,
} from "@/lib/dates";
import { cn } from "@/lib/utils";

/**
 * La regla del mes, en la cabecera de cada mes de la agenda: un tick por día
 * (jueves a sábado más largos, que son las noches del club), un punto rojo en
 * cada noche que enlaza con su fila, hoy en rojo y los días ya pasados
 * atenuados. Es la misma regla de la Tira del mes de la home, quieta y a
 * escala de cabecera: se ve el ritmo del mes de un vistazo antes de leer la
 * lista. El primer y el último día llevan su número para situar la escala.
 */
export function MonthRuler({ month, events, className }: { month: Date; events: ClubEvent[]; className?: string }) {
  const first = startOfSiteMonth(month);
  const days = daysInMonth(month);
  const today = startOfSiteDay(new Date());
  const byDay = new Map<number, ClubEvent>();
  for (const e of events) {
    if (isSameMonth(e.date, month) && !byDay.has(dayOfMonth(e.date))) byDay.set(dayOfMonth(e.date), e);
  }

  return (
    <ol aria-label={`Días de ${monthYear(month)}`} className={cn("flex items-end gap-[7px]", className)}>
      {Array.from({ length: days }, (_, i) => {
        const d = addSiteDays(first, i);
        const n = i + 1;
        const dow = weekdayIndex(d);
        const club = dow >= 4 && dow <= 6;
        const night = byDay.get(n);
        const past = d.getTime() < today.getTime();
        const hoy = isToday(d);
        return (
          <li key={n} className="flex h-[34px] w-[7px] flex-col items-center justify-end gap-[3px]">
            {night && (
              <a
                href={`#noche-${night.slug}`}
                aria-label={`${weekdayShort(d)} ${n}: ${night.title}`}
                className="block size-1.5 rounded-full bg-acid transition-transform duration-150 hover:scale-150 focus-visible:scale-150"
              />
            )}
            <span aria-hidden="true" className={cn("block w-px", club ? "h-3.5 bg-ash" : "h-2 bg-edge", past && "opacity-35")} />
            <span
              aria-hidden="true"
              className={cn("block min-h-[10px] whitespace-nowrap text-[10px] font-black leading-none", hoy ? "text-acid" : "text-dust")}
            >
              {n === 1 || n === days || hoy ? n : ""}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
