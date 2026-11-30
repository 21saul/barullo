// Salas: la forma de las respuestas (salida) y lo que admiten los cuerpos (entrada). Solo administración.
import { z } from "zod";
import { zNullable, zShort, zSlug, zUrl } from "../../lib/text.ts";
import { isoInstant, zInteger } from "../../lib/schemas.ts";
import { zNumberBetween } from "./common.schemas.ts";

// ───────────────────────────────────────── Salida ─────────────────────────────────────────

export const venueSchema = z.object({
  id: z.number().int(),
  slug: z.string(),
  name: z.string(),
  street: z.string().nullable(),
  postalCode: z.string().nullable(),
  city: z.string().nullable(),
  region: z.string().nullable(),
  country: z.string().nullable(),
  lat: z.number().nullable(),
  lng: z.number().nullable(),
  capacity: z.number().int().nullable(),
  mapsUrl: z.string().nullable(),
  eventCount: z.number().int().describe("Noches que la usan"),
  createdAt: isoInstant,
  updatedAt: isoInstant,
});

export type VenueOut = z.infer<typeof venueSchema>;

// ───────────────────────────────────────── Entrada ────────────────────────────────────────

const fields = {
  street: zNullable(zShort()),
  postalCode: zNullable(zShort()),
  city: zNullable(zShort()),
  region: zNullable(zShort()),
  country: zNullable(zShort()),
  lat: zNumberBetween(-90, 90, "Tiene que ser una latitud: un número de -90 a 90.").nullable().optional(),
  lng: zNumberBetween(-180, 180, "Tiene que ser una longitud: un número de -180 a 180.").nullable().optional(),
  capacity: zInteger().nullable().optional(),
  mapsUrl: zNullable(zUrl()),
};

export const venueCreateSchema = z.strictObject({
  name: zShort(),
  slug: zSlug().optional().describe("Si no llega, sale del nombre. No cambia solo al cambiar el nombre"),
  ...fields,
});

/** Todo opcional: lo que no llega no se toca, y lo que admite `null` se vacía con `null`. */
export const venueUpdateSchema = z.strictObject({
  name: zShort().optional(),
  slug: zSlug().optional(),
  ...fields,
});

export type VenueCreate = z.output<typeof venueCreateSchema>;
export type VenueUpdate = z.output<typeof venueUpdateSchema>;
