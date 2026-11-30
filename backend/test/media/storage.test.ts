import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { loadConfig, type Config } from "../../src/config.ts";
import {
  newStorageKey,
  originalKeyFor,
  removeIfExists,
  resolveKey,
  writeAtomic,
} from "../../src/modules/media/storage.ts";
import { filesIn } from "./helpers.ts";

const KEY_FORMAT = /^(fotos|carteles|imagenes)\/\d{4}\/\d{2}\/[0-9a-f]{32}\.[a-z0-9]+$/;

describe("claves de fichero", () => {
  test("criterio 11: newStorageKey da <carpeta>/<AAAA>/<MM>/<32 hex>.<ext>, con / también en Windows y sin \\", () => {
    const now = new Date("2026-11-24T12:00:00Z");
    const foto = newStorageKey("foto", "jpg", now);
    assert.match(foto, /^fotos\/2026\/11\/[0-9a-f]{32}\.jpg$/);
    assert.match(newStorageKey("cartel", "png", now), /^carteles\/2026\/11\/[0-9a-f]{32}\.png$/);
    assert.match(newStorageKey("imagen", "webp", now), /^imagenes\/2026\/11\/[0-9a-f]{32}\.webp$/);
    assert.ok(!foto.includes("\\"));
    assert.match(foto, KEY_FORMAT);
  });

  test("el año y el mes son los de UTC, no los de Madrid", () => {
    // 2026-11-30T23:30Z es ya 1 de diciembre en Madrid.
    assert.match(newStorageKey("foto", "jpg", new Date("2026-11-30T23:30:00Z")), /^fotos\/2026\/11\//);
    assert.match(newStorageKey("foto", "jpg", new Date("2027-01-01T00:00:00Z")), /^fotos\/2027\/01\//);
  });

  test("cada clave es nueva: dos llamadas con el mismo instante no coinciden", () => {
    const now = new Date("2026-11-24T12:00:00Z");
    const keys = new Set(Array.from({ length: 50 }, () => newStorageKey("foto", "jpg", now)));
    assert.equal(keys.size, 50);
  });

  test("la clave del original es la misma con la extensión del original", () => {
    assert.equal(originalKeyFor("fotos/2026/11/abc.jpg", "png"), "fotos/2026/11/abc.png");
    assert.equal(originalKeyFor("fotos/2026/11/abc.jpg", "jpg"), "fotos/2026/11/abc.jpg");
  });

  test("una extensión que no es minúsculas y números se rechaza", () => {
    assert.throws(() => newStorageKey("foto", "../jpg", new Date()));
    assert.throws(() => originalKeyFor("fotos/a.jpg", "j/pg"));
  });
});

describe("resolveKey: ningún parámetro permite salir de la carpeta", () => {
  const base = path.join(os.tmpdir(), "barullo-media-resolve");

  test("criterio 11: una clave con / da la ruta de cada tramo dentro de la carpeta", () => {
    assert.equal(resolveKey(base, "fotos/2026/11/abc.jpg"), path.join(base, "fotos", "2026", "11", "abc.jpg"));
    assert.equal(resolveKey(base, "fotos/2025-11-07/01.jpg"), path.join(base, "fotos", "2025-11-07", "01.jpg"));
  });

  test("criterio 8: rechaza .., rutas absolutas, \\ y bytes nulos", () => {
    const rejected = [
      "..",
      "../originals/fotos/a.jpg",
      "fotos/../../originals/a.jpg",
      "fotos/..",
      "a..b/c.jpg",
      "/etc/passwd",
      "/fotos/a.jpg",
      "C:/Windows/win.ini",
      "C:\\Windows\\win.ini",
      "\\\\servidor\\recurso\\a.jpg",
      "//servidor/recurso/a.jpg",
      "fotos\\a.jpg",
      "..\\originals\\a.jpg",
      "fotos/a.jpg\0.png",
      "\0",
    ];
    for (const key of rejected) assert.throws(() => resolveKey(base, key), /clave de fichero/i, JSON.stringify(key));
  });

  test("rechaza también lo que no es una clave limpia: vacía, tramos vacíos o '.', y ':' (unidad o flujo de Windows)", () => {
    for (const key of ["", "fotos//a.jpg", "./a.jpg", "fotos/./a.jpg", "fotos/", "C:a.jpg", "fotos/a.jpg:flujo"]) {
      assert.throws(() => resolveKey(base, key), /clave de fichero/i, JSON.stringify(key));
    }
  });
});

describe("escritura atómica y borrado", () => {
  let dir: string;
  let config: Config;

  before(() => {
    dir = path.join(os.tmpdir(), "barullo-backend-test", `media-storage-${process.pid}-${crypto.randomBytes(4).toString("hex")}`);
    config = loadConfig({ NODE_ENV: "test", DATA_DIR: dir, LOG_LEVEL: "silent" });
  });
  after(() => {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  test("writeAtomic crea las carpetas, deja el fichero en su sitio y nada en tmp/", async () => {
    const data = crypto.randomBytes(1000);
    await writeAtomic(config, config.uploadsDir, "fotos/2026/11/uno.jpg", data);
    assert.deepEqual(fs.readFileSync(path.join(config.uploadsDir, "fotos", "2026", "11", "uno.jpg")), data);
    assert.deepEqual(filesIn(config.tmpDir), []);
  });

  test("una clave no se sobrescribe: si el destino existe, error y el fichero de antes sigue intacto, sin restos en tmp/", async () => {
    const first = Buffer.from("primero");
    await writeAtomic(config, config.uploadsDir, "fotos/2026/11/dos.jpg", first);
    await assert.rejects(writeAtomic(config, config.uploadsDir, "fotos/2026/11/dos.jpg", Buffer.from("segundo")));
    assert.deepEqual(fs.readFileSync(path.join(config.uploadsDir, "fotos", "2026", "11", "dos.jpg")), first);
    assert.deepEqual(filesIn(config.tmpDir), []);
  });

  test("si no se puede escribir en su sitio, falla sin dejar el temporal en tmp/", async () => {
    // «bloqueo» es un fichero: no se puede crear una carpeta con ese nombre.
    fs.mkdirSync(config.uploadsDir, { recursive: true });
    fs.writeFileSync(path.join(config.uploadsDir, "bloqueo"), "x");
    await assert.rejects(writeAtomic(config, config.uploadsDir, "bloqueo/a.jpg", Buffer.from("datos")));
    assert.deepEqual(filesIn(config.tmpDir), []);
  });

  test("writeAtomic rechaza una clave que se sale de la carpeta sin escribir nada", async () => {
    const before = filesIn(dir);
    await assert.rejects(writeAtomic(config, config.uploadsDir, "../originals/robada.jpg", Buffer.from("x")));
    assert.deepEqual(filesIn(dir), before);
  });

  test("removeIfExists borra el fichero, y no lanza si ya no estaba", async () => {
    await writeAtomic(config, config.originalsDir, "fotos/2026/11/tres.jpg", Buffer.from("x"));
    await removeIfExists(config.originalsDir, "fotos/2026/11/tres.jpg");
    assert.equal(fs.existsSync(path.join(config.originalsDir, "fotos", "2026", "11", "tres.jpg")), false);
    await removeIfExists(config.originalsDir, "fotos/2026/11/tres.jpg");
    await removeIfExists(config.originalsDir, "fotos/nunca/existio.jpg");
  });

  test("removeIfExists rechaza una clave que se sale de la carpeta", async () => {
    await assert.rejects(removeIfExists(config.uploadsDir, "../originals/fotos/2026/11/tres.jpg"));
  });
});
