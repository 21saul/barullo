"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

/**
 * Las doce medallas rojas (bocetos/disenos/logo/estilos-nuevos): pulidas,
 * martilladas y de obsidiana rojiza, con hueco abierto o macizas. Se elige una
 * al montar: cada recarga o cada vez que se vuelve a la página sale otra, nunca
 * la misma dos veces seguidas. Mientras no hay elección (SSR) sólo se ve el plato.
 * Las seis del catálogo anterior siguen en public/media/brand/medallas/.
 */
const MEDALS = [
  "rojo-a-llamas",
  "rojo-b-rayos",
  "rojo-c-rombos",
  "rojo-d-girih",
  "martillado-a-escamas",
  "martillado-b-contorno",
  "martillado-c-granulado",
  "martillado-d-arabesco",
  "obsidiana-a-mandala",
  "obsidiana-b-sol",
  "obsidiana-c-rosa",
  "obsidiana-d-rosetas",
];
const LAST_KEY = "barullo:medalla";

function pick() {
  let last: string | null = null;
  try {
    last = sessionStorage.getItem(LAST_KEY);
  } catch {}
  const pool = MEDALS.filter((m) => m !== last);
  const next = pool[Math.floor(Math.random() * pool.length)];
  try {
    sessionStorage.setItem(LAST_KEY, next);
  } catch {}
  return next;
}

export function RandomMedal({ className, sizes }: { className?: string; sizes: string }) {
  const [medal, setMedal] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    // Aleatorio sólo en cliente: en el servidor daría un desajuste de hidratación.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMedal(pick());
  }, []);

  return (
    <div aria-hidden="true" className={className}>
      {medal && (
        <Image
          src={`/media/brand/medallas/${medal}.webp`}
          alt=""
          fill
          sizes={sizes}
          // En las páginas de texto (legales, enlaces, 404) es la imagen más grande del primer pantallazo: no esperar al lazy.
          loading="eager"
          onLoad={() => setLoaded(true)}
          className={`object-contain drop-shadow-[0_24px_40px_rgb(0_0_0/0.55)] transition-[opacity,scale] duration-700 ease-out motion-safe:animate-[spin_60s_linear_infinite] ${loaded ? "scale-100 opacity-100" : "scale-90 opacity-0"}`}
        />
      )}
    </div>
  );
}
