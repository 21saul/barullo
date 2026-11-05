import type { EventStatus } from "@/content/events";
import type { Rama } from "@/content/ramas";
import { Icon, type IconName } from "@/components/ui/Icon";
import { cn } from "@/lib/utils";

/**
 * Etiquetas de la noche. Cápsula con punto de color o con icono: el punto (o
 * la llama, o la chispa) dice el estado de reojo y el texto lo dice para quien
 * no distingue el color. Macizo sólo cuando hay que correr (últimas) o cuando
 * es gratis.
 */
const STYLES: Record<
  EventStatus,
  { label: string; short: string; className: string; dot?: string; icon?: IconName }
> = {
  anunciado: { label: "A la venta", short: "A la venta", className: "border-edge text-milk", dot: "bg-r3" },
  ultimas: { label: "Últimas entradas", short: "Últimas", className: "border-acid bg-acid text-void", icon: "Flame" },
  agotado: { label: "Agotado", short: "Agotado", className: "border-rule text-dust", dot: "bg-dust" },
  cancelado: { label: "Cancelado", short: "Cancelado", className: "border-rule text-dust line-through", dot: "bg-dust" },
  gratis: { label: "Entrada libre", short: "Entrada libre", className: "border-milk bg-milk text-void", icon: "Sparkle" },
};

const FLAG =
  "inline-flex items-center gap-1.5 whitespace-nowrap rounded-pill border px-2.5 py-1 text-[11px] font-extrabold leading-none tracking-[0.01em]";

/** `short`: la versión de una palabra para las filas estrechas del móvil. */
export function StatusBadge({
  status,
  short = false,
  className,
}: {
  status: EventStatus;
  short?: boolean;
  className?: string;
}) {
  const s = STYLES[status];
  return (
    <span className={cn(FLAG, s.className, className)}>
      {s.icon ? (
        <Icon name={s.icon} size={11} weight={2.5} />
      ) : (
        <span aria-hidden="true" className={cn("size-1.5 rounded-full", s.dot)} />
      )}
      {short ? s.short : s.label}
    </span>
  );
}

/** Género de la noche: punto del color de la rama y el nombre, sin código. */
export function RamaTag({ rama, className }: { rama: Rama; className?: string }) {
  return (
    <span className={cn(FLAG, "border-rule bg-slate/80 text-milk backdrop-blur", className)}>
      <span aria-hidden="true" className={cn("size-1.5 rounded-full", rama.dot)} />
      {rama.name}
    </span>
  );
}
