import Image from "next/image";
import Link from "next/link";
import type { ClubEvent } from "@/content/events";
import { ramaOf } from "@/content/ramas";
import { Icon } from "@/components/ui/Icon";
import { isFree, lineupLine } from "@/lib/agenda";
import { dayOfMonth, time, weekdayShort, isToday } from "@/lib/dates";
import { RamaTag, StatusBadge } from "./StatusBadge";
import { cn } from "@/lib/utils";

/**
 * La próxima noche, en grande y con forma de entrada: el cartel, el sello de
 * la fecha, el título, el line-up y los datos con icono; debajo del troquel,
 * el precio y los botones (añadir al calendario, entradas). En móvil va
 * apilada y en escritorio a dos columnas. Toda la tarjeta lleva a la ficha
 * (enlace estirado) y los botones van por encima, como en EventTicket.
 */
export function NextNightCard({ event }: { event: ClubEvent }) {
  const rama = ramaOf(event);
  const today = isToday(event.date);
  const lineup = lineupLine(event);
  const free = isFree(event);
  const live = event.kind === "directo";
  const canBuy = !!event.ticketUrl && event.status !== "agotado" && event.status !== "cancelado";

  return (
    <article className="group relative overflow-hidden rounded-md bg-coal ring-1 ring-rule sm:grid sm:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div className="relative aspect-[3/2] overflow-hidden bg-slate sm:aspect-auto sm:min-h-[22rem]">
        <Image
          src={event.flyer.src}
          alt={event.flyer.alt}
          fill
          priority
          sizes="(min-width: 640px) 45vw, 100vw"
          className="object-cover transition-transform duration-500 ease-[var(--ease-soft)] group-hover:scale-[1.03]"
        />
        <div className="absolute inset-x-0 top-0 flex flex-wrap gap-1.5 p-3">
          {event.status !== "anunciado" && <StatusBadge status={event.status} />}
          <RamaTag rama={rama} />
        </div>
        <div
          className={cn(
            "absolute bottom-3 left-3 rounded-sm px-3 py-2 text-center backdrop-blur",
            today ? "bg-acid text-void" : "bg-void/85 text-milk",
          )}
        >
          <p className={cn("text-[11px] font-extrabold uppercase leading-none", today ? "text-void" : "text-ash")}>
            {today ? "Hoy" : weekdayShort(event.date)}
          </p>
          <p className="wide mt-1 text-[2rem] leading-none">{dayOfMonth(event.date)}</p>
        </div>
      </div>

      <div className="flex flex-col">
        <div className="flex-1 px-4 pb-4 pt-4 sm:px-6 sm:pt-6">
          <h2 className="wide text-[1.75rem] uppercase leading-none text-milk text-balance sm:text-[2.5rem]">
            <Link href={`/eventos/${event.slug}`} className="after:absolute after:inset-0 after:content-['']">
              {event.title}
            </Link>
          </h2>
          {event.tagline && (
            <p className="mt-2 text-[15px] font-bold leading-snug text-milk/80 sm:text-base">{event.tagline}</p>
          )}
          {lineup && (
            <p className="mt-2.5 flex items-start gap-1.5 text-sm font-bold leading-snug text-ash sm:text-[15px]">
              <Icon name={live ? "Mic" : "Headphones"} size={15} className="mt-0.5 shrink-0" />
              <span>{lineup}</span>
            </p>
          )}
          <dl className="mt-3.5 flex flex-wrap gap-x-4 gap-y-1.5 text-xs font-extrabold text-ash sm:text-[13px]">
            <div className="inline-flex items-center gap-1">
              <dt className="sr-only">Horario</dt>
              <Icon name="Clock3" size={14} />
              <dd>
                {time(event.date)} – {time(event.endDate)}
              </dd>
            </div>
            <div className="inline-flex items-center gap-1">
              <dt className="sr-only">Sala</dt>
              <Icon name="DoorOpen" size={14} />
              <dd>{event.room}</dd>
            </div>
            <div className="inline-flex items-center gap-1">
              <dt className="sr-only">Edad mínima</dt>
              <Icon name="IdCard" size={14} />
              <dd>+{event.minAge}</dd>
            </div>
          </dl>
        </div>

        {/* Troquel: muescas del color del fondo + línea de puntos. */}
        <div className="relative h-0" aria-hidden="true">
          <span className="absolute -left-2.5 -top-2.5 size-5 rounded-full bg-void ring-1 ring-rule" />
          <span className="absolute -right-2.5 -top-2.5 size-5 rounded-full bg-void ring-1 ring-rule" />
          <span className="absolute inset-x-4 top-0 border-t-2 border-dotted border-edge sm:inset-x-6" />
        </div>

        <div className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4">
          <dl className="leading-tight">
            <dt className="text-[11px] font-extrabold uppercase tracking-wide text-dust">{free ? "Entrada" : "Desde"}</dt>
            <dd className="data mt-0.5 text-xl leading-none text-milk">
              {free ? "Gratis" : event.priceFrom ? `${event.priceFrom} €` : "Por anunciar"}
            </dd>
          </dl>
          <div className="relative z-10 flex items-center gap-2">
            <a
              href={`/eventos/${event.slug}/ics`}
              aria-label="Añadir al calendario"
              className="flex size-11 items-center justify-center rounded-full border border-edge text-milk transition-colors hover:border-acid hover:text-acid"
            >
              <Icon name="CalendarPlus" size={18} />
            </a>
            {canBuy ? (
              <a
                href={event.ticketUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-11 items-center gap-2 rounded-pill bg-acid px-5 text-sm font-black text-void transition-colors hover:bg-milk"
              >
                {free ? "Apuntarme" : "Entradas"}
                <Icon name="ArrowUpRight" size={16} />
              </a>
            ) : (
              <span className="rounded-pill border border-edge px-4 py-2 text-sm font-bold text-ash">
                {event.status === "agotado" ? "Agotado" : "Ver noche"}
              </span>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
