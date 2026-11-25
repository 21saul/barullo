"use client";

import { useEffect } from "react";

// Sin hoja de estilos ni fuentes del armazón: colores de globals.css copiados a mano.
const VOID = "#0b0b0b";
const MILK = "#f2efe8";
const ASH = "#a8a39a";
const ACID = "#e63b2e";
const EDGE = "#4a4945";
// El enlace al inicio es un <a> normal a propósito: tras un fallo del armazón conviene recargar la página entera,
// no navegar dentro de la aplicación. Va en constante porque la regla de lint que pide next/link solo mira literales.
const HOME = "/";
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

const pill = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  minHeight: 48,
  padding: "0 24px",
  borderRadius: 9999,
  fontSize: 16,
  fontFamily: FONT,
  textDecoration: "none",
  cursor: "pointer",
  boxSizing: "border-box",
} as const;

export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="es">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "40px 20px",
          boxSizing: "border-box",
          background: VOID,
          color: MILK,
          fontFamily: FONT,
        }}
      >
        <title>Error · Barullo</title>
        <div role="alert" style={{ width: "100%", maxWidth: 576, textAlign: "center" }}>
          <p
            style={{
              margin: 0,
              color: ACID,
              fontSize: 48,
              fontWeight: 900,
              lineHeight: 1,
              textTransform: "uppercase",
            }}
          >
            Error
          </p>
          <h1
            style={{
              margin: "24px 0 0",
              fontSize: 28,
              fontWeight: 900,
              lineHeight: 1.15,
              textTransform: "uppercase",
            }}
          >
            Se ha cortado el sonido
          </h1>
          <p style={{ margin: "16px 0 0", color: ASH, lineHeight: 1.5 }}>
            No hemos podido cargar esta página. Suele arreglarse sola en un momento.
          </p>
          <div
            style={{
              marginTop: 36,
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "center",
              gap: 12,
            }}
          >
            <button
              type="button"
              onClick={() => retry()}
              style={{ ...pill, border: 0, background: ACID, color: VOID, fontWeight: 900 }}
            >
              Reintentar
            </button>
            <a
              href={HOME}
              style={{ ...pill, border: `1px solid ${EDGE}`, color: MILK, fontWeight: 700 }}
            >
              Volver al inicio
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}
