import Image from "next/image";
import Link from "next/link";
import type { ClubEvent } from "@/content/events";
import { ramaOf } from "@/content/ramas";
import { Icon } from "@/components/ui/Icon";
import { isFree, isThisWeekend, lineupLine, priceLabel } from "@/lib/agenda";
import { dayOfMonth, monthKey, monthShort, monthYear, time, weekdayShort, isToday } from "@/lib/dates";
import { MonthRuler } from "./MonthRuler";
import { StatusBadge } from "./StatusBadge";
import { cn } from "@/lib/utils";

/**
 * Una noche = una fila, pensada primero para el móvil:
 *   [cartel con el sello de la fecha]  [rama · estado / título / line-up / datos / precio + Entradas]
 * El cartel se ve también en el teléfono: la agenda es una cartelera. El sello
 * (día de la semana y número) va sobre el cartel, siempre en el mismo sitio,
 * para recorrer la lista de un vistazo. Los datos llevan icono (hora, sala) y
 * el line-up el suyo (cascos o micro). En escritorio la fecha pasa a un bloque
 * propio y a la derecha van el precio, «Al calendario» y el botón de entradas.
 *
 * El objetivo de la agenda es comprar: por eso cada fila lleva su botón rojo
 * (2026-10-27), que sale directo al proveedor, y no sólo la ficha. La fila
 * entera sigue siendo un enlace a la ficha (enlace estirado en el título); los
 * botones son hermanos por encima, nunca un <a> dentro de otro. Las noches de
 * jueves a domingo de esta semana llevan «Este finde»; la de hoy, el bloque rojo.
 * Cada fila tiene `id` para que la regla del mes pueda saltar a ella.
 */
export function EventRow({ event, priority = false }: { event: ClubEvent; priority?: boolean }) {
  const rama = ramaOf(event);
  const lineup = lineupLine(event);
  const today = isToday(event.date);
  const finde = !today && isThisWeekend(event.date);
  const free = isFree(event);
  const price = priceLabel(event);
  const live = event.kind === "directo";
  const off = event.status === "agotado" || event.status === "cancelado";
  const canBuy = !!event.ticketUrl && !off;
  const href = `/eventos/${event.slug}`;

  return (
    <article
      id={`noche-${event.slug}`}
      className="group relative grid scroll-mt-28 grid-cols-[5.75rem_minmax(0,1fr)] items-start gap-3.5 py-3.5 transition-colors duration-150 sm:grid-cols-[4.5rem_6rem_minmax(0,1fr)_auto] sm:items-center sm:gap-6 sm:rounded-md sm:px-3 sm:py-5 sm:hover:bg-coal"
      data-night=""
      data-rama={rama.id}
      data-free={free ? "" : undefined}
    >
      {/* Escritorio: bloque de fecha */}
      <div
        className={cn(
          "hidden h-24 flex-col items-center justify-center gap-1 rounded-sm ring-1 sm:flex",
          today ? "bg-acid text-void ring-acid" : "bg-coal text-milk ring-rule group-hover:bg-slate",
        )}
      >
        <span className={cn("text-[11px] font-extrabold uppercase leading-none tracking-wide", today ? "text-void" : "text-ash")}>
          {today ? "Hoy" : weekdayShort(event.date)}
        </span>
        <span className="wide text-[2.625rem] leading-[0.9]">{dayOfMonth(event.date)}</span>
        <span className={cn("text-[11px] font-extrabold uppercase leading-none tracking-wide", today ? "text-void" : "text-dust")}>
          {monthShort(event.date)}
        </span>
      </div>

      {/* Cartel. El sello de la fecha sólo en móvil, que es donde no hay bloque. */}
      <div className="relative h-[7.25rem] w-[5.75rem] overflow-hidden rounded-sm bg-slate sm:h-[7.5rem] sm:w-24">
        <Image
          src={event.flyer.src}
          alt=""
          fill
          sizes="96px"
          priority={priority}
          className={cn("object-cover transition duration-300 group-hover:scale-105", off && "grayscale brightness-[0.6]")}
        />
        <span
          className={cn(
            "absolute bottom-0 left-0 flex flex-col items-center rounded-tr-sm px-2 pb-1 pt-1.5 sm:hidden",
            today ? "bg-acid text-void" : "bg-void/85 text-milk backdrop-blur",
          )}
        >
          <span className={cn("text-[10px] font-extrabold uppercase leading-none", today ? "text-void" : "text-ash")}>
            {today ? "Hoy" : weekdayShort(event.date)}
          </span>
          <span className="wide text-[1.875rem] leading-[0.95]">{dayOfMonth(event.date)}</span>
        </span>
      </div>

      <div className="min-w-0">
        <div className="flex min-h-[1.375rem] flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-ash">
            <span aria-hidden="true" className={cn("size-1.5 rounded-full", rama.dot)} />
            {rama.name}
          </span>
          {event.status !== "anunciado" && <StatusBadge status={event.status} short />}
          {finde && (
            <span className="inline-flex items-center rounded-pill border border-acid px-2.5 py-1 text-[11px] font-extrabold leading-none text-acid">
              Este finde
            </span>
          )}
        </div>
        <h3 className="wide mt-1.5 text-[1.3125rem] uppercase leading-none text-milk text-balance transition-colors group-hover:text-acid sm:text-[2rem]">
          <Link href={href} className="after:absolute after:inset-0 after:content-['']">
            {event.title}
          </Link>
        </h3>
        {lineup && (
          <p className="mt-1.5 flex items-start gap-1.5 text-[13px] font-bold leading-snug text-ash sm:mt-2 sm:text-[15px]">
            <Icon name={live ? "Mic" : "Headphones"} size={14} className="mt-0.5 shrink-0" />
            <span className="line-clamp-2 sm:line-clamp-1">{lineup}</span>
          </p>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-extrabold text-dust">
          <span className="inline-flex items-center gap-1">
            <Icon name="Clock3" size={13} />
            {time(event.date)}
          </span>
          <span className="inline-flex items-center gap-1">
            <Icon name="DoorOpen" size={13} />
            {event.room}
          </span>
          <span className="hidden items-center gap-1 sm:inline-flex">
            <Icon name="IdCard" size={13} />+{event.minAge}
          </span>
        </div>

        {/* Móvil: el precio y el botón de entradas, debajo de los datos. */}
        <div className="relative z-10 mt-2.5 flex items-center justify-between gap-2 sm:hidden">
          <p className="data text-[15px] leading-none text-milk">
            {price ? (
              <>
                <span className="text-[11px] uppercase tracking-wide text-dust">{free ? "Entrada " : "Desde "}</span>
                {price}
              </>
            ) : (
              <span className="text-[11px] uppercase tracking-wide text-dust">Precio por anunciar</span>
            )}
          </p>
          <Cta event={event} canBuy={canBuy} free={free} small />
        </div>
      </div>

      {/* Escritorio: precio, al calendario y entradas */}
      <div className="relative z-10 hidden items-center gap-3 sm:flex">
        {price && (
          <div className="text-right">
            <p className="text-[11px] font-extrabold uppercase tracking-wide text-dust">{free ? "Entrada" : "Desde"}</p>
            <p className="data mt-0.5 text-xl leading-none text-milk">{price}</p>
          </div>
        )}
        <a
          href={`${href}/ics`}
          aria-label={`Añadir al calendario: ${event.title}`}
          className="flex size-11 items-center justify-center rounded-full border border-edge text-milk transition-colors hover:border-acid hover:text-acid"
        >
          <Icon name="CalendarPlus" size={18} />
        </a>
        <Cta event={event} canBuy={canBuy} free={free} />
      </div>
    </article>
  );
}

/**
 * El botón de la fila: rojo y directo al proveedor cuando se puede comprar (o
 * apuntarse); si no, una píldora de contorno que dice el estado. Va por encima
 * del enlace estirado de la fila.
 */
function Cta({ event, canBuy, free, small = false }: { event: ClubEvent; canBuy: boolean; free: boolean; small?: boolean }) {
  const size = small ? "h-9 px-3.5 text-[13px]" : "h-11 px-5 text-sm";
  if (canBuy) {
    return (
      <a
        href={event.ticketUrl}
        target="_blank"
        rel="noopener noreferrer"
        className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-pill bg-acid font-black text-void transition-colors hover:bg-milk", size)}
      >
        {free ? "Apuntarme" : "Entradas"}
        <Icon name="ArrowUpRight" size={small ? 14 : 16} />
      </a>
    );
  }
  return (
    <span className={cn("inline-flex shrink-0 items-center rounded-pill border border-edge font-bold text-ash", size)}>
      {event.status === "agotado" ? "Agotado" : event.status === "cancelado" ? "Cancelado" : "Ver noche"}
    </span>
  );
}

/**
 * Lista de noches, separadas por el troquel (línea de puntos). Con `byMonth`,
 * agrupa por meses con una cabecera pegajosa: al hacer scroll largo siempre
 * sabes en qué mes estás. La cabecera lleva, en escritorio, la regla del mes
 * (MonthRuler) con un punto por noche que salta a su fila. Cada sección lleva
 * en `data-*` las ramas que contiene: es lo que leen los filtros (AgendaFilters)
 * para esconder meses que se quedan vacíos sin volver a renderizar nada.
 */
export function EventList({
  events,
  byMonth = false,
  priorityCount = 0,
}: {
  events: ClubEvent[];
  byMonth?: boolean;
  priorityCount?: number;
}) {
  if (!byMonth) {
    return (
      <ul className="divide-y-2 divide-dotted divide-rule">
        {events.map((e, i) => (
          <li key={e.slug}>
            <EventRow event={e} priority={i < priorityCount} />
          </li>
        ))}
      </ul>
    );
  }

  const groups = new Map<string, ClubEvent[]>();
  for (const e of events) {
    const k = monthKey(e.date);
    groups.set(k, [...(groups.get(k) ?? []), e]);
  }
  let n = 0;

  return (
    <div className="flex flex-col gap-3">
      {[...groups.values()].map((list) => {
        const key = monthKey(list[0].date);
        const ramas = [...new Set(list.map((e) => ramaOf(e).id))].join(" ");
        return (
          <section key={key} aria-label={monthYear(list[0].date)} data-month={key} data-ramas={ramas}>
            <div className="sticky top-16 z-10 -mx-1 flex items-end gap-3 border-b border-rule bg-void/90 px-1 pb-2.5 pt-4 backdrop-blur">
              <h3 className="flex items-baseline gap-3">
                <span className="wide text-[1.75rem] uppercase leading-none text-milk sm:text-[2.25rem]">{monthYear(list[0].date)}</span>
                <span className="text-[13px] font-extrabold text-dust" data-month-count="">
                  {list.length} {list.length === 1 ? "noche" : "noches"}
                </span>
              </h3>
              <MonthRuler month={list[0].date} events={list} className="ml-auto hidden md:flex" />
            </div>
            <ul className="divide-y-2 divide-dotted divide-rule">
              {list.map((e) => (
                <li key={e.slug}>
                  <EventRow event={e} priority={n++ < priorityCount} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
