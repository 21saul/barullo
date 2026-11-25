"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Button } from "@/components/ui/Button";

export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <section className="relative flex min-h-[70dvh] items-center overflow-hidden px-5 pt-10 sm:px-8">
      <div role="alert" className="relative mx-auto w-full max-w-xl text-center">
        <p className="wide uppercase text-acid text-6xl font-black leading-none sm:text-9xl">Error</p>
        <h1 className="mt-6 wide uppercase text-3xl font-black text-milk sm:text-4xl">
          Se ha cortado el sonido
        </h1>
        <p className="mt-4 text-ash">
          No hemos podido cargar esta página. Suele arreglarse sola en un momento.
        </p>
        <div className="mt-9 flex flex-col justify-center gap-3 sm:flex-row">
          <Button type="button" onClick={() => retry()}>
            Reintentar
          </Button>
          <Link
            href="/"
            className="inline-flex min-h-12 items-center justify-center rounded-pill border border-edge px-6 font-bold text-milk hover:border-acid"
          >
            Volver al inicio
          </Link>
        </div>
      </div>
    </section>
  );
}
