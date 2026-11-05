"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { RAMAS, type RamaId } from "@/content/ramas";
import type { FilterCounts } from "@/lib/agenda";
import { Icon } from "@/components/ui/Icon";
import { cn } from "@/lib/utils";

/**
 * Filtros de la agenda: rama (se pueden combinar) y «Gratis». Los meses no
 * van aquí: cada mes es una URL (/agenda/[mes]) y llegan ya pintados en
 * `months`, que sólo se coloca en la misma barra.
 *
 * La lista llega renderizada en el servidor como `children` (filas con
 * `data-rama` y `data-free`, meses con `data-month`). Al cambiar un filtro no
 * se vuelve a renderizar nada: se esconden las filas que no encajan y los
 * meses que se quedan vacíos, y se actualizan los contadores. Así la agenda
 * entera viaja en el HTML para Google y para quien entra sin JS, y el filtro
 * cuesta lo que pesa este componente.
 */
const CHIP =
  "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-pill border px-3.5 text-[13px] font-extrabold transition-colors duration-150";
const OFF = "border-edge text-milk hover:border-acid";
const ON = "border-milk bg-milk text-void";

const nights = (n: number) => `${n} ${n === 1 ? "noche" : "noches"}`;

export function AgendaFilters({
  counts,
  months,
  children,
}: {
  counts: FilterCounts;
  months?: ReactNode;
  children: ReactNode;
}) {
  const [ramas, setRamas] = useState<RamaId[]>([]);
  const [free, setFree] = useState(false);
  const [shown, setShown] = useState(counts.total);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = list.current;
    if (!root) return;
    const sections = [...root.querySelectorAll<HTMLElement>("[data-month]")];
    const groups = sections.length ? sections : [root];
    let visible = 0;
    for (const group of groups) {
      let n = 0;
      for (const row of group.querySelectorAll<HTMLElement>("[data-night]")) {
        const ok =
          (!ramas.length || ramas.includes(row.dataset.rama as RamaId)) &&
          (!free || row.dataset.free !== undefined);
        (row.closest("li") ?? row).hidden = !ok;
        if (ok) n += 1;
      }
      if (group !== root) group.hidden = n === 0;
      const count = group.querySelector("[data-month-count]");
      if (count) count.textContent = nights(n);
      visible += n;
    }
    setShown(visible);
  }, [ramas, free]);

  const toggle = (id: RamaId) =>
    setRamas((cur) => (cur.includes(id) ? cur.filter((r) => r !== id) : [...cur, id]));
  const active = ramas.length > 0 || free;

  return (
    <div>
      <div className="flex items-center gap-2">
        <Icon name="SlidersHorizontal" size={14} className="text-dust" />
        <span className="text-[11px] font-black uppercase tracking-wider text-dust">Filtrar</span>
        <span className="ml-auto text-xs font-extrabold text-dust" aria-live="polite">
          {nights(shown)}
        </span>
      </div>

      {months && (
        <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
          {months}
        </div>
      )}

      <div
        className="no-scrollbar -mx-4 mt-2 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0"
        role="group"
        aria-label="Filtrar por estilo"
      >
        {Object.values(RAMAS)
          .filter((r) => counts.ramas[r.id] > 0 || ramas.includes(r.id))
          .map((r) => {
          const on = ramas.includes(r.id);
          return (
            <button
              key={r.id}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(r.id)}
              className={cn(CHIP, on ? ON : OFF)}
            >
              <span aria-hidden="true" className={cn("size-1.5 rounded-full", r.dot)} />
              {r.name}
              <span className={on ? "text-void/50" : "text-dust"}>{counts.ramas[r.id]}</span>
            </button>
          );
        })}
        {(counts.free > 0 || free) && (
          <button
            type="button"
            aria-pressed={free}
            onClick={() => setFree((v) => !v)}
            className={cn(CHIP, free ? ON : OFF)}
          >
            <Icon name="Sparkle" size={13} />
            Gratis
            <span className={free ? "text-void/50" : "text-dust"}>{counts.free}</span>
          </button>
        )}
        {active && (
          <button
            type="button"
            onClick={() => {
              setRamas([]);
              setFree(false);
            }}
            className={cn(CHIP, "border-transparent text-ash hover:text-milk")}
          >
            <Icon name="X" size={13} />
            Quitar filtros
          </button>
        )}
      </div>

      <div ref={list} className="mt-4 border-t border-rule sm:mt-6">
        {children}
      </div>

      {shown === 0 && (
        <div className="py-12 text-center">
          <p className="text-base font-extrabold text-milk">Ninguna noche con esos filtros.</p>
          <p className="mt-2 text-sm font-semibold text-ash">
            Síguenos en{" "}
            <a href="https://instagram.com/barulloclub" className="text-acid underline">
              Instagram
            </a>{" "}
            para enterarte de los próximos anuncios.
          </p>
        </div>
      )}
    </div>
  );
}
