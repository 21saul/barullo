"use client";

import Image from "next/image";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type PhotoSwipeLightbox from "photoswipe/lightbox";
import "photoswipe/style.css";
import { Icon } from "@/components/ui/Icon";
import { savePhoto } from "@/lib/seal-photo";
import { instagramHandle } from "@/lib/social";
import { cn } from "@/lib/utils";

export type MosaicPhoto = { src: string; w: number; h: number };

/** Cada foto se queda en grande 4 s; al tocar algo, el pase para 10 s. */
const STEP_MS = 4000;
const IDLE_MS = 10000;
const two = (n: number) => String(n).padStart(2, "0");

// Clases estáticas (Tailwind no ve clases montadas con plantillas).
const SPAN = ["hidden", "col-span-1", "col-span-2", "col-span-3", "col-span-4", "col-span-5"];
const SPAN_XL = ["@xl:hidden", "@xl:flex @xl:col-span-1", "@xl:flex @xl:col-span-2", "@xl:flex @xl:col-span-3"];
const SPAN_4XL = ["@4xl:hidden", "@4xl:flex @4xl:col-span-1", "@4xl:flex @4xl:col-span-2", "@4xl:flex @4xl:col-span-3", "@4xl:flex @4xl:col-span-4", "@4xl:flex @4xl:col-span-5"];
/** Celdas que faltan para cerrar la última fila: la grande ocupa 4 celdas (2 × 2) o 9 (3 × 3). */
const gap = (n: number, cols: number, bigCells: number) => (cols - ((n - 1 + bigCells) % cols)) % cols;

/**
 * Mosaico vivo del álbum: todas las fotos de la noche en rejilla cuadrada y
 * una en grande (2 × 2 en móvil, 3 × 3 en ordenador) que va pasando sola a la
 * siguiente. Al cambiar, las demás se recolocan deslizándose (técnica FLIP:
 * se miden antes y después y se anima la diferencia con transform), así que
 * el mosaico parece que respira.
 *
 * Tocar una foto la pone en grande; tocar la grande la abre a pantalla
 * completa (PhotoSwipe, que se descarga al primer uso). La grande lleva la
 * firma «barullo» y el botón «Guardar en la galería», que guarda la foto con
 * la firma grabada.
 *
 * El pase sólo corre con la rejilla a la vista, sin el ratón encima y sin
 * «reducir movimiento».
 */
export function LiveMosaic({
  photos,
  title,
  slug,
  instagram,
}: {
  photos: MosaicPhoto[];
  title: string;
  slug: string;
  /** URL del perfil de Instagram; sin ella no se pinta el enlace del cierre. */
  instagram?: string;
}) {
  const [big, setBig] = useState(0);
  const [paused, setPaused] = useState(false);
  const [held, setHeld] = useState(false);
  const [visible, setVisible] = useState(false);
  const [hover, setHover] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [saving, setSaving] = useState<"idle" | "busy" | "done" | "error">("idle");
  const gridRef = useRef<HTMLUListElement>(null);
  const before = useRef<Map<Element, DOMRect> | null>(null);
  const holdT = useRef<ReturnType<typeof setTimeout>>(undefined);
  const lightbox = useRef<PhotoSwipeLightbox | null>(null);

  const running = visible && !paused && !held && !hover && !reduced && photos.length > 1;

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.25 });
    if (gridRef.current) io.observe(gridRef.current);
    return () => {
      mq.removeEventListener("change", sync);
      io.disconnect();
      clearTimeout(holdT.current);
      lightbox.current?.destroy();
    };
  }, []);

  /** Cambia la grande midiendo antes todas las piezas, para animar después. */
  const feature = useCallback(
    (k: number) => {
      if (k === big) return;
      if (!reduced && gridRef.current) {
        before.current = new Map([...gridRef.current.children].map((el) => [el, el.getBoundingClientRect()]));
      }
      setBig(k);
      setSaving("idle");
    },
    [big, reduced],
  );

  useLayoutEffect(() => {
    const prev = before.current;
    before.current = null;
    if (!prev || !gridRef.current) return;
    [...gridRef.current.children].forEach((el) => {
      const a = prev.get(el);
      if (!a) return;
      const b = el.getBoundingClientRect();
      const dx = a.left - b.left;
      const dy = a.top - b.top;
      const sx = a.width / b.width;
      const sy = a.height / b.height;
      if (!dx && !dy && sx === 1 && sy === 1) return;
      (el as HTMLElement).animate(
        [{ transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` }, { transform: "none" }],
        { duration: 650, easing: "cubic-bezier(.76,0,.24,1)" },
      );
    });
  }, [big]);

  useEffect(() => {
    if (!running) return;
    const t = setTimeout(() => feature((big + 1) % photos.length), STEP_MS);
    return () => clearTimeout(t);
  }, [running, big, feature, photos.length]);

  const hold = () => {
    setHeld(true);
    clearTimeout(holdT.current);
    holdT.current = setTimeout(() => setHeld(false), IDLE_MS);
  };

  const open = async (index: number) => {
    hold();
    if (!lightbox.current) {
      const { default: Lightbox } = await import("photoswipe/lightbox");
      lightbox.current = new Lightbox({
        dataSource: photos.map((p) => ({ src: p.src, width: p.w, height: p.h, alt: `Foto de ${title} en Barullo` })),
        pswpModule: () => import("photoswipe"),
        bgOpacity: 0.96,
        wheelToZoom: true,
        showHideAnimationType: "fade",
      });
      // Al pasar fotos en el visor, la grande del mosaico le sigue.
      lightbox.current.on("change", () => {
        const i = lightbox.current?.pswp?.currIndex;
        if (typeof i === "number") setBig(i);
      });
      lightbox.current.on("close", () => setHeld(false));
      lightbox.current.init();
    }
    lightbox.current.loadAndOpen(index);
  };

  const save = async () => {
    hold();
    setSaving("busy");
    try {
      const r = await savePhoto(photos[big].src, `barullo-${slug}-${two(big + 1)}`);
      setSaving(r === "cancelled" ? "idle" : "done");
    } catch {
      setSaving("error");
    }
  };

  return (
    <div className="@container" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <ul
        ref={gridRef}
        className="grid grid-flow-row-dense auto-rows-[calc((100cqi_-_10px)/3)] grid-cols-3 gap-[5px] @xl:auto-rows-[calc((100cqi_-_24px)/4)] @xl:grid-cols-4 @xl:gap-2 @4xl:auto-rows-[calc((100cqi_-_40px)/6)] @4xl:grid-cols-6"
      >
        {photos.map((p, i) => {
          const on = i === big;
          return (
            <li
              key={p.src}
              className={cn(
                "relative overflow-hidden rounded-sm bg-slate will-change-transform",
                on && "z-10 col-span-2 row-span-2 shadow-[0_0_0_2px_var(--color-acid),0_24px_50px_-20px_rgb(0_0_0/0.9)] @4xl:col-span-3 @4xl:row-span-3",
              )}
            >
              <button
                type="button"
                onClick={() => (on ? open(i) : (hold(), feature(i)))}
                aria-label={on ? `Ver la foto ${i + 1} a pantalla completa` : `Poner en grande la foto ${i + 1}`}
                aria-current={on ? "true" : undefined}
                className={cn("absolute inset-0", on ? "cursor-zoom-in" : "cursor-pointer")}
              >
                <Image
                  src={p.src}
                  alt={`Foto ${i + 1} de ${title} en Barullo`}
                  fill
                  priority={i < 4}
                  sizes={on ? "(min-width: 1024px) 50vw, 66vw" : "(min-width: 1024px) 16vw, (min-width: 640px) 25vw, 33vw"}
                  className={cn("object-cover transition-[filter,transform] duration-500", !on && "hover:scale-105")}
                />
              </button>

              {on && (
                <>
                  <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-t from-void/80 via-transparent via-45% to-void/40" />
                  <span className="wide pointer-events-none absolute left-3 top-2 text-[2.2rem] leading-none text-milk drop-shadow-[0_2px_8px_rgb(0_0_0/0.6)] tabular-nums @xl:text-5xl">
                    {two(i + 1)}
                  </span>
                  <div className="absolute inset-x-3 bottom-3 flex items-end justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => open(i)}
                      aria-label="Ver a pantalla completa"
                      className="flex size-10 shrink-0 items-center justify-center rounded-full bg-void/70 text-milk backdrop-blur transition-colors hover:bg-milk hover:text-void"
                    >
                      <Icon name="Maximize" size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={save}
                      disabled={saving === "busy"}
                      className="inline-flex h-10 items-center gap-2 rounded-pill bg-acid px-4 text-sm font-black text-void transition-colors hover:bg-milk disabled:opacity-70"
                    >
                      <Icon name={saving === "done" ? "Check" : "Download"} size={16} />
                      {saving === "busy" ? "Preparando…" : saving === "done" ? "Guardada" : saving === "error" ? "Reintentar" : "Guardar en la galería"}
                    </button>
                  </div>
                </>
              )}
            </li>
          );
        })}
        {/* Cierre de la última fila: lo que falte para que no queden huecos. */}
        <li
          className={cn(
            "flex-col justify-end gap-1 rounded-sm bg-coal p-3 ring-1 ring-rule ring-inset",
            SPAN[gap(photos.length, 3, 4)],
            gap(photos.length, 3, 4) > 0 && "flex",
            SPAN_XL[gap(photos.length, 4, 4)],
            SPAN_4XL[gap(photos.length, 6, 9)],
          )}
        >
          <span className="text-[10px] font-black uppercase tracking-[0.14em] text-dust">¿Sales en alguna?</span>
          {instagram && (
            <a href={instagram} target="_blank" rel="noopener noreferrer" className="caps text-sm leading-tight text-milk hover:text-acid">
              Guárdala y etiquétanos en {instagramHandle(instagram) ?? "@barulloclub"}
            </a>
          )}
        </li>
      </ul>

      {/* Barra de control: qué foto manda, cuánto le queda y pausa. */}
      <div className="mt-4 flex items-center gap-4">
        <p className="data shrink-0 text-sm text-ash">
          <span className="text-milk">{two(big + 1)}</span> / {two(photos.length)}
        </p>
        <div className="relative h-1 flex-1 overflow-hidden rounded-pill bg-rule" aria-hidden="true">
          {running && (
            <span
              key={big}
              className="absolute inset-y-0 left-0 w-full origin-left bg-acid motion-safe:animate-[fill-x_4s_linear_forwards]"
            />
          )}
        </div>
        <button
          type="button"
          onClick={() => setPaused((v) => !v)}
          aria-pressed={paused}
          className="inline-flex h-9 shrink-0 items-center gap-2 rounded-pill border border-edge px-4 text-xs font-black text-milk transition-colors hover:border-milk"
        >
          <Icon name={paused ? "Play" : "Pause"} size={13} />
          {paused ? "Reanudar" : "Pausar"}
        </button>
      </div>
    </div>
  );
}
