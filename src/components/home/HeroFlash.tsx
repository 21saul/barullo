"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { EventStatus } from "@/content/events";
import { StatusBadge } from "@/components/events/StatusBadge";
import { RandomMedal } from "@/components/home/RandomMedal";
import { Icon } from "@/components/ui/Icon";

export interface FlashPhoto {
  src: string;
  alt: string;
  /** Noche y sala, p. ej. «Barullo 18·07 · Kingston Club». */
  caption: string;
}

/** La próxima noche, ya formateada en el servidor (fechas en hora de Vigo). */
export interface FlashNight {
  slug: string;
  title: string;
  day: string;
  weekday: string;
  month: string;
  doors: string;
  room: string;
  minAge: number;
  priceFrom?: number;
  ticketUrl?: string;
  status: EventStatus;
}

const STEP_MS = 2600;
const FLASH_MS = 120;

/**
 * Héroe «Flash»: lo que es Barullo (las fotos de flash de sus noches, gente de
 * verdad bajo el neón) y lo que se viene a buscar (la próxima noche y su
 * entrada). Sustituye al vídeo de marca, que dependía de que un render
 * quedase perfecto y no decía qué es esto ni llevaba a ninguna entrada.
 *
 * Las fotos pasan solas con un destello blanco entre una y otra, como el flash
 * de la cámara. Sólo se montan la actual y la siguiente (precarga). Con
 * `prefers-reduced-motion` se queda quieta, y hay botón de pausa: algo que se
 * mueve solo más de cinco segundos tiene que poder pararse (WCAG 2.2.2).
 */
export function HeroFlash({
  night,
  photos,
  totalPhotos,
  totalNights,
}: {
  night?: FlashNight;
  photos: FlashPhoto[];
  totalPhotos: number;
  totalNights: number;
}) {
  const [i, setI] = useState(0);
  const [flash, setFlash] = useState(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    // La preferencia sólo se conoce en cliente: en el servidor daría un desajuste de hidratación.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setPaused(true);
  }, []);

  useEffect(() => {
    if (paused || photos.length < 2) return;
    let inner: number | undefined;
    const outer = window.setTimeout(() => {
      setFlash(true);
      inner = window.setTimeout(() => {
        setI((n) => (n + 1) % photos.length);
        setFlash(false);
      }, FLASH_MS);
    }, STEP_MS);
    return () => {
      window.clearTimeout(outer);
      window.clearTimeout(inner);
    };
  }, [i, paused, photos.length]);

  const current = photos[i];
  const next = photos[(i + 1) % photos.length];
  const canBuy = night?.ticketUrl && night.status !== "agotado" && night.status !== "cancelado";

  return (
    <section aria-labelledby="hero-titulo" className="px-4 pb-12 pt-4 sm:px-8 sm:pt-12 lg:pb-20">
      <div className="mx-auto grid w-full max-w-6xl items-center gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)] lg:gap-16 2xl:max-w-7xl 3xl:max-w-[100rem]">
        {/* Foto: arriba en móvil (apaisada, para que la entrada quepa en la primera pantalla), a la derecha en ordenador. */}
        <figure className="relative mx-auto aspect-[5/4] w-full max-w-md sm:aspect-[4/5] lg:order-last lg:max-w-none">
          {next && (
            <div
              aria-hidden="true"
              className="absolute inset-x-[-4%] bottom-[-2%] top-[3%] hidden rotate-[4deg] overflow-hidden rounded-lg opacity-50 lg:block"
            >
              <Image src={next.src} alt="" fill sizes="30rem" className="object-cover brightness-[0.6] grayscale-[0.3]" />
            </div>
          )}
          <div className="absolute inset-0 overflow-hidden rounded-lg bg-coal">
            {current && (
              <Image
                key={current.src}
                src={current.src}
                alt={current.alt}
                fill
                priority={i === 0}
                sizes="(min-width: 1024px) 30rem, (min-width: 448px) 28rem, 100vw"
                className="object-cover"
              />
            )}
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 bg-white transition-opacity ease-out ${
                flash ? "opacity-90 duration-75" : "opacity-0 duration-[420ms]"
              }`}
            />
            <span className="wide absolute right-4 top-4 rounded-pill bg-void/75 px-3 py-1 text-lg text-milk">
              {String(i + 1).padStart(2, "0")} / {totalPhotos}
            </span>
            <figcaption className="absolute inset-x-4 bottom-4 flex items-end justify-between gap-3">
              <span className="inline-flex min-w-0 items-center gap-2 rounded-pill bg-void/80 px-3.5 py-2 text-[13px] font-extrabold text-milk">
                <Icon name="Camera" size={15} />
                <span className="truncate">{current?.caption}</span>
              </span>
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? "Reanudar las fotos" : "Pausar las fotos"}
                className="flex size-11 shrink-0 items-center justify-center rounded-pill border border-rule bg-void/70 text-ash backdrop-blur-md transition-colors hover:border-acid hover:text-acid"
              >
                <Icon name={paused ? "Play" : "Pause"} size={16} />
              </button>
            </figcaption>
          </div>
          <RandomMedal
            className="absolute -left-6 -top-6 hidden size-28 -rotate-12 sm:block lg:-left-12 lg:-top-12 lg:size-32"
            sizes="8rem"
          />
        </figure>

        <div className="flex min-w-0 flex-col items-start gap-5 sm:gap-6 lg:gap-7">
          <span className="rounded-pill bg-acid px-3.5 py-1.5 text-[13px] font-black uppercase tracking-[0.06em] text-void">
            Club de música · Vigo
          </span>
          <h1 id="hero-titulo" className="wide text-[clamp(4rem,10vw,8.25rem)] uppercase leading-[0.86] text-milk">
            Esto es <span className="text-acid">Barullo.</span>
          </h1>
          <p className="hidden max-w-md text-lg font-semibold leading-snug text-ash sm:block">
            Música urbana y cultura club en Vigo. Fotos de verdad de las noches de verdad: así se ve un viernes aquí.
          </p>

          {night ? (
            <article
              aria-label="Próxima noche"
              className="flex w-full max-w-xl flex-wrap items-center gap-x-5 gap-y-4 rounded-md bg-coal p-4 ring-1 ring-rule sm:flex-nowrap sm:pl-5"
            >
              <p className="flex shrink-0 items-baseline gap-1.5">
                <span className="wide text-[3.5rem] leading-[0.85] text-acid">{night.day}</span>
                <span className="text-xs font-black leading-tight tracking-[0.1em] text-ash">
                  {night.weekday}
                  <br />
                  {night.month}
                </span>
              </p>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <p className="flex flex-wrap items-center gap-2 text-xs font-extrabold uppercase tracking-[0.06em] text-ash">
                  Próxima noche
                  {night.status !== "anunciado" && <StatusBadge status={night.status} />}
                </p>
                <h2 className="wide text-[1.6rem] uppercase leading-[1.05] text-milk text-balance">
                  <Link href={`/eventos/${night.slug}`} className="hover:text-acid">
                    {night.title}
                  </Link>
                </h2>
                <p className="text-sm font-bold text-ash">
                  {night.doors} · {night.room} · +{night.minAge}
                </p>
              </div>
              {canBuy ? (
                <a
                  href={night.ticketUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-12 w-full shrink-0 items-center justify-center gap-1.5 rounded-pill bg-acid px-5 text-[15px] font-black text-void transition-colors hover:bg-milk sm:w-auto"
                >
                  Entradas
                  {night.priceFrom ? <span className="font-bold text-void/70">· {night.priceFrom} €</span> : null}
                </a>
              ) : (
                <Link
                  href={`/eventos/${night.slug}`}
                  className="inline-flex h-12 w-full shrink-0 items-center justify-center rounded-pill px-5 text-[15px] font-black text-milk ring-2 ring-edge ring-inset transition-colors hover:bg-milk hover:text-void sm:w-auto"
                >
                  {night.status === "gratis" ? "Entrada libre" : night.status === "agotado" ? "Agotado" : "Ver noche"}
                </Link>
              )}
            </article>
          ) : null}

          <Link href="/agenda" className="group inline-flex min-h-11 items-center gap-3 text-[15px] font-extrabold text-milk">
            Toda la agenda · {totalNights} {totalNights === 1 ? "noche" : "noches"}
            <span className="flex size-9 items-center justify-center rounded-full bg-milk text-void transition-transform group-hover:rotate-45">
              <Icon name="ArrowUpRight" size={17} />
            </span>
          </Link>
        </div>
      </div>
    </section>
  );
}
