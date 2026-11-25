// Artistas: la forma de las respuestas (salida) y lo que admiten los cuerpos y las consultas (entrada).
import { z } from "zod";
import { mediaSchema } from "../../lib/media.ts";
import { zLong, zNullable, zShort, zSlug, zUrl } from "../../lib/text.ts";
import { isoInstant, zInteger, zSwitch } from "../../lib/schemas.ts";
import { zReference } from "./common.schemas.ts";

// ───────────────────────────────────────── Salida ─────────────────────────────────────────

export const artistSchema = z.object({
  slug: z.string(),
  name: z.string(),
  sound: z.string().nullable().describe("Lo que pincha, en dos o tres palabras"),
  bio: z.string().nullable(),
  photo: mediaSchema.nullable(),
  instagram: z.string().nullable(),
  soundcloud: z.string().nullable(),
  isResident: z.boolean(),
  residentSince: z.number().int().nullable().describe("Año"),
  position: z.number().int().nullable().describe("Orden entre los residentes"),
});

export const adminArtistSchema = z.object({
  id: z.number().int(),
  ...artistSchema.shape,
  photoId: z.number().int().nullable(),
  createdAt: isoInstant,
  updatedAt: isoInstant,
});

export type ArtistOut = z.infer<typeof artistSchema>;
export type AdminArtistOut = z.infer<typeof adminArtistSchema>;

// ───────────────────────────────────────── Entrada ────────────────────────────────────────

export const publicArtistsQuery = z.object({
  resident: zSwitch()
    .optional()
    .describe(
      "1: solo residentes, primero los que tienen orden (de menor a mayor) y después los demás, cada grupo por nombre; " +
        "0: solo los que no lo son. Sin él, todos por nombre",
    ),
});

export const adminArtistsQuery = z.object({
  q: zNullable(zShort()).describe("Busca en el nombre y en el slug"),
});

const fields = {
  sound: zNullable(zShort()).describe("Lo que pincha, en dos o tres palabras"),
  bio: zNullable(zLong()),
  photoId: zReference().describe("La foto; tiene que existir"),
  instagram: zNullable(zUrl()),
  soundcloud: zNullable(zUrl()),
  residentSince: zInteger({ min: 1990, max: 2100 }).nullable().optional(),
  position: zInteger()
    .nullable()
    .optional()
    .describe("Orden entre los residentes"),
};

export const artistCreateSchema = z.strictObject({
  name: zShort(),
  slug: zSlug().optional().describe("Si no llega, sale del nombre. No cambia solo al cambiar el nombre"),
  ...fields,
  isResident: z.boolean().default(false),
});

/** Todo opcional: lo que no llega no se toca, y lo que admite `null` se vacía con `null`. */
export const artistUpdateSchema = z.strictObject({
  name: zShort().optional(),
  slug: zSlug().optional(),
  ...fields,
  isResident: z.boolean().optional(),
});

export type ArtistCreate = z.output<typeof artistCreateSchema>;
export type ArtistUpdate = z.output<typeof artistUpdateSchema>;
