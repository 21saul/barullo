import Link from "next/link";
import { parse } from "date-fns";
import { Icon } from "@/components/ui/Icon";
import { monthShort, monthYear } from "@/lib/dates";
import { cn } from "@/lib/utils";

const PILL =
  "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-pill border px-3.5 text-[13px] font-extrabold transition-colors duration-150";
const OFF = "border-edge text-milk hover:border-acid";
const ON = "border-milk bg-milk text-void";

/** "OCT" → "Oct": la pastilla es corta; el nombre completo va en aria-label. */
const short = (d: Date) => {
  const m = monthShort(d);
  return m.charAt(0) + m.slice(1).toLowerCase();
};

/**
 * Pastillas de mes. Cada mes es una URL propia (/agenda/[mes]): es donde se
 * pesca el long-tail de «eventos en Vigo <mes>», así que son enlaces y no
 * botones. `current` marca el mes abierto; sin él, está activo «Todo».
 */
export function MonthNav({
  months,
  total,
  current,
}: {
  months: { key: string; count: number }[];
  total: number;
  current?: string;
}) {
  if (months.length < 2 && !current) return null;
  return (
    <nav aria-label="Filtrar por mes" className="flex gap-2">
      <Link href="/agenda" aria-current={current ? undefined : "page"} className={cn(PILL, current ? OFF : ON)}>
        <Icon name="CalendarDays" size={14} />
        Todo
        <span className={current ? "text-dust" : "text-void/50"}>{total}</span>
      </Link>
      {months.map((m) => {
        const d = parse(m.key, "yyyy-MM", new Date());
        const on = current === m.key;
        return (
          <Link
            key={m.key}
            href={`/agenda/${m.key}`}
            aria-current={on ? "page" : undefined}
            aria-label={monthYear(d)}
            className={cn(PILL, on ? ON : OFF)}
          >
            {short(d)}
            <span className={on ? "text-void/50" : "text-dust"}>{m.count}</span>
          </Link>
        );
      })}
    </nav>
  );
}
