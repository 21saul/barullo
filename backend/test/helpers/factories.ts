// Datos de prueba mínimos y válidos, con valores únicos sacados de un contador. Cada fábrica acepta `overrides` con
// cualquier campo de su tabla (que mandan sobre los de por defecto) y devuelve la fila creada.
import crypto from "node:crypto";
import type { Artist, Db, Event, Media, Photo, Prisma, Venue } from "../../src/db/index.ts";
import { parseDateTime } from "../../src/lib/dates.ts";

/** La zona de las pruebas (SITE_TZ por defecto). Una fecha sin zona que llegue a makeEvent es hora de aquí. */
const TEST_TZ = "Europe/Madrid";
const DAY_MS = 86_400_000;

let counter = 0;

function next(): number {
  counter += 1;
  return counter;
}

/** Un Date tal cual; un texto ISO con zona se respeta y uno sin zona es hora de Madrid (parseDateTime). */
function toInstant(value: Date | string): Date {
  return value instanceof Date ? new Date(value.getTime()) : parseDateTime(value, TEST_TZ);
}

/** Por defecto: kind "foto", 1600×1067, image/jpeg, clave única `test/<n>.jpg`. No crea ningún fichero. */
export async function makeMedia(db: Db, overrides: Partial<Prisma.MediaUncheckedCreateInput> = {}): Promise<Media> {
  const n = next();
  return db.media.create({
    data: {
      kind: "foto",
      storageKey: `test/${n}.jpg`,
      mime: "image/jpeg",
      width: 1600,
      height: 1067,
      bytes: 250_000,
      sha256: crypto.createHash("sha256").update(`imagen-de-prueba-${n}`).digest("hex"),
      ...overrides,
    },
  });
}

/** Por defecto: slug `sala-prueba-<n>` y nombre `Sala de pruebas <n>`, sin dirección. */
export async function makeVenue(db: Db, overrides: Partial<Prisma.VenueUncheckedCreateInput> = {}): Promise<Venue> {
  const n = next();
  return db.venue.create({ data: { slug: `sala-prueba-${n}`, name: `Sala de pruebas ${n}`, ...overrides } });
}

/** Por defecto: slug `artista-prueba-<n>` y nombre `Artista de prueba <n>`, no residente. */
export async function makeArtist(db: Db, overrides: Partial<Prisma.ArtistUncheckedCreateInput> = {}): Promise<Artist> {
  const n = next();
  return db.artist.create({ data: { slug: `artista-prueba-${n}`, name: `Artista de prueba ${n}`, ...overrides } });
}

/**
 * Por defecto: publicada (publishedAt = startsAt − 7 días), kind "club", status "anunciado", sala "Sala de pruebas",
 * description "", sin cartel. `startsAt` y `endsAt` son obligatorios para quien llama: un Date, un texto ISO con zona,
 * o uno sin zona, que es hora de Madrid. Para un borrador, `publishedAt: null`.
 */
export async function makeEvent(
  db: Db,
  input: { startsAt: Date | string; endsAt: Date | string } & Partial<Prisma.EventUncheckedCreateInput>,
): Promise<Event> {
  const n = next();
  const { startsAt, endsAt, ...overrides } = input;
  const start = toInstant(startsAt);
  const end = toInstant(endsAt);
  return db.event.create({
    data: {
      slug: `noche-prueba-${n}`,
      title: `Noche de prueba ${n}`,
      kind: "club",
      status: "anunciado",
      room: "Sala de pruebas",
      description: "",
      publishedAt: new Date(start.getTime() - 7 * DAY_MS),
      ...overrides,
      startsAt: start,
      endsAt: end,
    },
  });
}

/** Añade una imagen al álbum de una noche, en esa posición. */
export async function addPhoto(db: Db, eventId: number, mediaId: number, position: number): Promise<Photo> {
  return db.photo.create({ data: { eventId, mediaId, position } });
}
