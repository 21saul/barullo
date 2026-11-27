// La siembra (plan §8.2 y ficha 2E §2): valida, mide y copia las imágenes, y escribe todo el contenido en una sola
// transacción. Con el servidor parado: comprueba la base antes de escribir y no cuenta con otro proceso escribiendo a
// la vez.
import fs from "node:fs";
import path from "node:path";
import { zPassword } from "../../src/auth/passwords.ts";
import { createUser } from "../../src/auth/users.data.ts";
import type { Config } from "../../src/config.ts";
import type { Db, DbOrTx } from "../../src/db/index.ts";
import { CONTENT_TABLES, mediaRows, planSeed, type ContentTable, type SeedPlan, type SeedRows } from "./build.ts";
import { loadSeedData, type SeedData } from "./data.ts";
import { SeedError } from "./errors.ts";
import { copyImage, inspectImage, type ImageFacts } from "./images.ts";
import { keyPath } from "./paths.ts";
import { delegateOf, readSchemaModels, type ModelInfo } from "./schema-models.ts";

export type SeedOptions = {
  db: Db;
  config: Config;
  now: Date;
  force?: boolean; // vaciar el contenido y volver a cargarlo
  demo?: boolean; // cargar además la demostración
  copyFiles?: boolean; // por defecto true; las pruebas que no miran ficheros lo ponen a false
  log?: (line: string) => void;
};

export type SeedResult = { counts: Record<string, number>; createdAdmin: boolean };

/** Una transacción de Prisma caduca a los 5 s: la siembra escribe unos cientos de filas y se le da margen. */
const SEED_TRANSACTION = { timeout: 60_000, maxWait: 10_000 };
const BATCH_SIZE = 200;
/** El nombre del primer usuario que crea la siembra con ADMIN_EMAIL y ADMIN_PASSWORD. */
export const FIRST_ADMIN_NAME = "Administración";

function isContentTable(name: string): name is ContentTable {
  return (CONTENT_TABLES as readonly string[]).includes(name);
}

/** Las tablas de contenido en orden de dependencias, sacado del esquema. */
function contentModels(): ModelInfo[] {
  const models = readSchemaModels().filter((model) => isContentTable(model.name));
  const missing = CONTENT_TABLES.filter((table) => !models.some((model) => model.name === table));
  if (missing.length > 0) throw new Error(`El esquema no tiene las tablas de contenido ${missing.join(", ")}.`);
  return models;
}

/** Cuántas filas tiene cada tabla de contenido, en orden de dependencias. */
export async function contentCounts(db: DbOrTx): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const model of contentModels()) counts[model.name] = await delegateOf(db, model).count();
  return counts;
}

function busyTables(counts: Record<string, number>): string[] {
  return Object.entries(counts)
    .filter(([, rows]) => rows > 0)
    .map(([table, rows]) => `${table} (${rows})`);
}

function refusal(busy: readonly string[]): SeedError {
  return new SeedError(
    `La base ya tiene contenido: ${busy.join(", ")}. La siembra no pisa datos y no ha cambiado nada. ` +
      "Para vaciar el contenido y volver a cargarlo: npm run db:seed -- --force",
  );
}

/**
 * El primer usuario que hay que crear, si toca: no hay usuarios y la configuración trae correo y contraseña (y, si
 * se quiere, ADMIN_USERNAME: un nombre de usuario para entrar sin escribir el correo).
 */
async function firstAdminToCreate(db: Db, config: Config, log: (line: string) => void): Promise<{ email: string; username: string | null; password: string } | null> {
  const { adminEmail, adminUsername, adminPassword } = config.seed;
  if (adminEmail === null && adminPassword === null) return null;
  if (adminEmail === null || adminPassword === null) {
    log("ADMIN_EMAIL y ADMIN_PASSWORD tienen que ir juntas: no se crea el primer usuario.");
    return null;
  }
  if ((await db.user.count()) > 0) {
    log("Ya hay usuarios: no se crea el primero.");
    return null;
  }
  const checked = zPassword().safeParse(adminPassword);
  if (!checked.success) {
    const reason = checked.error.issues.map((issue) => issue.message).join(" ");
    throw new SeedError(`ADMIN_PASSWORD no vale para crear el primer usuario: ${reason} No se ha cambiado nada.`);
  }
  return { email: adminEmail, username: adminUsername, password: adminPassword };
}

/** Mide cada imagen (y la copia, si toca) antes de abrir la transacción. */
async function prepareImages(
  plan: SeedPlan,
  options: { config: Config; copyFiles: boolean; log: (line: string) => void },
): Promise<Map<string, ImageFacts>> {
  const facts = new Map<string, ImageFacts>();
  let copied = 0;
  for (const item of plan.media) {
    const measured = await inspectImage({ key: item.key, withOriginal: item.withOriginal });
    facts.set(item.key, measured);
    if (options.copyFiles) copied += copyImage(item.key, measured, options.config);
  }
  const originals = [...facts.values()].filter((measured) => measured.originalKey !== null).length;
  options.log(
    `Imágenes: ${facts.size} medidas (${originals} con original). ` +
      (options.copyFiles ? `Ficheros copiados: ${copied}; los demás ya estaban.` : "Sin copiar ficheros."),
  );
  return facts;
}

/**
 * Todas las escrituras en una transacción: o cambia todo o no cambia nada. Dentro solo se escribe (la comprobación de
 * que no hay contenido se hace antes): forzada, vacía el contenido en orden inverso de dependencias; después, inserta
 * por lotes en orden de dependencias.
 */
async function writeContent(db: Db, rows: SeedRows, force: boolean): Promise<void> {
  const models = contentModels();
  await db.$transaction(async (tx) => {
    if (force) {
      for (const model of [...models].reverse()) await delegateOf(tx, model).deleteMany();
    }
    for (const model of models) {
      if (!isContentTable(model.name)) continue;
      const data: Record<string, unknown>[] = rows[model.name];
      for (let start = 0; start < data.length; start += BATCH_SIZE) {
        await delegateOf(tx, model).createMany({ data: data.slice(start, start + BATCH_SIZE) });
      }
    }
  }, SEED_TRANSACTION);
}

/** Siembra con los datos de seed/data. */
export async function runSeed(options: SeedOptions): Promise<SeedResult> {
  return runSeedWithData(loadSeedData(), options);
}

/**
 * Siembra con unos datos ya cargados (las pruebas los alteran en memoria). Antes de escribir nada: valida los datos,
 * comprueba la contraseña del primer usuario, se niega si hay contenido y no se fuerza, y mide y copia las imágenes.
 * Después, una transacción con todas las escrituras; y, si toca, el primer usuario.
 */
export async function runSeedWithData(data: SeedData, options: SeedOptions): Promise<SeedResult> {
  const { db, config, now } = options;
  const force = options.force ?? false;
  const demo = options.demo ?? false;
  const copyFiles = options.copyFiles ?? true;
  const log = options.log ?? (() => {});

  if (force && config.isProduction) {
    throw new SeedError("Con NODE_ENV=production la siembra no se puede forzar: vaciaría el contenido de verdad.");
  }
  const plan = planSeed(data, { timeZone: config.siteTz, now, demo });
  const admin = await firstAdminToCreate(db, config, log);
  if (!force) {
    const busy = busyTables(await contentCounts(db));
    if (busy.length > 0) throw refusal(busy);
  }
  const facts = await prepareImages(plan, { config, copyFiles, log });
  const rows: SeedRows = { ...plan.rows, Media: mediaRows(plan, facts) };
  await writeContent(db, rows, force);
  const written = Object.values(rows).reduce((total, table) => total + table.length, 0);
  log(`${force ? "Contenido vaciado y vuelto a cargar" : "Contenido cargado"}: ${written} filas${demo ? ", con la demostración" : ""}.`);

  let createdAdmin = false;
  if (admin !== null) {
    await createUser(db, {
      email: admin.email,
      username: admin.username,
      name: FIRST_ADMIN_NAME,
      role: "admin",
      password: admin.password,
    });
    createdAdmin = true;
    log(
      admin.username === null
        ? `Primer usuario creado: ${admin.email} (admin).`
        : `Primer usuario creado: ${admin.email} (admin), con el nombre de usuario ${admin.username}.`,
    );
  }
  return { counts: await contentCounts(db), createdAdmin };
}

/** Borra la carpeta si existe y está vacía. */
function removeIfEmpty(dir: string): void {
  if (fs.existsSync(dir) && fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
}

/**
 * Quita la demostración por sus claves (slugs de noches y artistas, claves de imagen de seed/data/demo), los géneros
 * que solo usaban esas noches y los ficheros de uploads/demo/. No toca nada real: si algo que no es de la
 * demostración usa un artista o una imagen suyos, se niega sin cambiar nada.
 */
export async function removeDemo(options: { db: Db; config: Config; log?: (line: string) => void }): Promise<void> {
  const { db, config } = options;
  const log = options.log ?? (() => {});
  const { demo } = loadSeedData();
  const eventSlugs = demo.events.map((event) => event.slug);
  const artistSlugs = demo.artists.map((artist) => artist.slug);
  const mediaKeys = demo.media.map((media) => media.file);
  const byId = { id: "asc" } as const;

  const removed = await db.$transaction(async (tx) => {
    const eventIds = (await tx.event.findMany({ where: { slug: { in: eventSlugs } }, select: { id: true }, orderBy: byId })).map(
      (row) => row.id,
    );
    const artistIds = (await tx.artist.findMany({ where: { slug: { in: artistSlugs } }, select: { id: true }, orderBy: byId })).map(
      (row) => row.id,
    );
    const mediaIds = (await tx.media.findMany({ where: { storageKey: { in: mediaKeys } }, select: { id: true }, orderBy: byId })).map(
      (row) => row.id,
    );
    const otherEvents = { id: { notIn: eventIds } };
    const uses: [string, number][] = [
      [
        "actuaciones en noches que no son de demostración",
        await tx.performance.count({ where: { artistId: { in: artistIds }, eventId: { notIn: eventIds } } }),
      ],
      [
        "carteles o portadas de noches que no son de demostración",
        await tx.event.count({ where: { ...otherEvents, OR: [{ flyerId: { in: mediaIds } }, { coverId: { in: mediaIds } }] } }),
      ],
      ["fotos de álbum de otras noches", await tx.photo.count({ where: { mediaId: { in: mediaIds }, eventId: { notIn: eventIds } } })],
      ["bloques de página", await tx.pageBlock.count({ where: { mediaId: { in: mediaIds } } })],
      ["fotos de otros artistas", await tx.artist.count({ where: { photoId: { in: mediaIds }, id: { notIn: artistIds } } })],
      ["la imagen del club en los ajustes", await tx.siteSettings.count({ where: { orgImageId: { in: mediaIds } } })],
      ["imágenes para redes de las páginas", await tx.page.count({ where: { ogImageId: { in: mediaIds } } })],
    ];
    const inUse = uses.filter(([, count]) => count > 0).map(([what, count]) => `${what} (${count})`);
    if (inUse.length > 0) {
      throw new SeedError(
        `No se puede quitar la demostración sin tocar datos que no son suyos: usan sus artistas o sus imágenes ${inUse.join(", ")}. ` +
          "No se ha cambiado nada.",
      );
    }
    const linkedGenres = await tx.eventGenre.findMany({ where: { eventId: { in: eventIds } }, select: { genreId: true }, orderBy: byId });
    const candidates = [...new Set(linkedGenres.map((link) => link.genreId))];
    // Sus líneas, géneros y fotos de álbum se van con cada noche (en cascada).
    await tx.event.deleteMany({ where: { id: { in: eventIds } } });
    await tx.artist.deleteMany({ where: { id: { in: artistIds } } });
    await tx.media.deleteMany({ where: { id: { in: mediaIds } } });
    const stillUsed = new Set(
      (await tx.eventGenre.findMany({ where: { genreId: { in: candidates } }, select: { genreId: true }, orderBy: byId })).map(
        (link) => link.genreId,
      ),
    );
    const orphans = candidates.filter((id) => !stillUsed.has(id));
    await tx.genre.deleteMany({ where: { id: { in: orphans } } });
    return { events: eventIds.length, artists: artistIds.length, media: mediaIds.length, genres: orphans.length };
  }, SEED_TRANSACTION);

  let files = 0;
  for (const key of mediaKeys) {
    const file = keyPath(config.uploadsDir, key);
    if (fs.existsSync(file)) {
      fs.rmSync(file);
      files += 1;
    }
  }
  removeIfEmpty(path.join(config.uploadsDir, "demo", "commons"));
  removeIfEmpty(path.join(config.uploadsDir, "demo"));
  log(
    `Demostración quitada: ${removed.events} noches, ${removed.artists} artistas, ${removed.media} imágenes, ` +
      `${removed.genres} géneros y ${files} ficheros de uploads/demo/.`,
  );
}
