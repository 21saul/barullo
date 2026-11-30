// El objeto de imagen de las respuestas: siempre { id, src, width, height, alt, focus: { x, y } }, con `src` absoluta.
import { z } from "zod";
import type { Prisma } from "../db/index.ts";

/** { id, src, width, height, alt, focus: { x, y } } */
export const mediaSchema = z.object({
  id: z.number().int(),
  src: z.string().describe("URL absoluta de la copia pública"),
  width: z.number().int(),
  height: z.number().int(),
  alt: z.string().describe("Texto alternativo; vacío si la imagen no tiene"),
  focus: z
    .object({ x: z.number().int(), y: z.number().int() })
    .describe("Punto que hay que mantener a la vista al recortar, de 0 a 100 en cada eje"),
});

export type MediaOut = z.infer<typeof mediaSchema>;

/** Lo mínimo que hay que seleccionar de la tabla Media para serializarla. */
export const mediaSelect = {
  id: true,
  storageKey: true,
  width: true,
  height: true,
  alt: true,
  focusX: true,
  focusY: true,
} as const satisfies Prisma.MediaSelect;

export type MediaRow = {
  id: number;
  storageKey: string;
  width: number;
  height: number;
  alt: string | null;
  focusX: number;
  focusY: number;
};

/** `<publicBaseUrl>/uploads/<clave>`, con cada segmento de la clave codificado. */
export function mediaUrl(storageKey: string, publicBaseUrl: string): string {
  const base = publicBaseUrl.replace(/\/+$/, "");
  const path = storageKey
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  return `${base}/uploads/${path}`;
}

/** `alt` vacío sale como "". */
export function serializeMedia(row: MediaRow, publicBaseUrl: string): MediaOut {
  return {
    id: row.id,
    src: mediaUrl(row.storageKey, publicBaseUrl),
    width: row.width,
    height: row.height,
    alt: row.alt ?? "",
    focus: { x: row.focusX, y: row.focusY },
  };
}

export function serializeMediaOrNull(row: MediaRow | null | undefined, publicBaseUrl: string): MediaOut | null {
  return row === null || row === undefined ? null : serializeMedia(row, publicBaseUrl);
}
