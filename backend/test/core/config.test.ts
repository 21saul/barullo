import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import { loadConfig } from "../../src/config.ts";
import { BACKEND_ROOT } from "../../src/paths.ts";

const PRODUCTION = {
  NODE_ENV: "production",
  IP_HASH_SECRET: "x".repeat(32),
  PUBLIC_BASE_URL: "https://api.barullo.es",
  TRUST_PROXY: "none",
};

const TRUST_PROXY_REQUIRED =
  "TRUST_PROXY: es obligatoria en producción. Pon la dirección del proxy que hay delante (por ejemplo, loopback) " +
  "o none si no hay ninguno.";

function forwardSlashes(file: string): string {
  return file.replaceAll("\\", "/");
}

describe("loadConfig", () => {
  test("sin variables aplica los valores por defecto de plan §4.2", () => {
    const dataDir = path.join(BACKEND_ROOT, "data");
    const config = loadConfig({});
    assert.deepEqual(config, {
      env: "development",
      isProduction: false,
      host: "127.0.0.1",
      port: 4000,
      dataDir,
      uploadsDir: path.join(dataDir, "uploads"),
      originalsDir: path.join(dataDir, "originals"),
      thumbsDir: path.join(dataDir, "thumbs"),
      tmpDir: path.join(dataDir, "tmp"),
      databaseUrl: `file:${forwardSlashes(path.join(dataDir, "barullo.db"))}`,
      publicBaseUrl: "http://localhost:4000",
      siteTz: "Europe/Madrid",
      corsOrigins: [],
      trustProxy: [],
      sessionTtlDays: 30,
      ipHashSecret: config.ipHashSecret,
      uploadMaxBytes: 25 * 1024 * 1024,
      mediaMaxEdge: 1600,
      docsEnabled: true,
      revalidateUrl: null,
      revalidateSecret: null,
      logLevel: "info",
      seed: { adminEmail: null, adminUsername: null, adminPassword: null, demo: false },
    });
    assert.ok(config.ipHashSecret.length >= 32, "fuera de producción hay un secreto fijo de desarrollo");
  });

  test("una variable vacía o con solo espacios cuenta como no definida", () => {
    const config = loadConfig({ PORT: "", SITE_TZ: "   ", CORS_ORIGINS: "", LOG_LEVEL: " " });
    assert.equal(config.port, 4000);
    assert.equal(config.siteTz, "Europe/Madrid");
    assert.deepEqual(config.corsOrigins, []);
    assert.equal(config.logLevel, "info");
  });

  test("DATA_DIR relativo se resuelve contra backend/ y no contra el directorio actual", () => {
    const previous = process.cwd();
    process.chdir(os.tmpdir());
    try {
      const config = loadConfig({ DATA_DIR: "otra/carpeta" });
      const expected = path.join(BACKEND_ROOT, "otra", "carpeta");
      assert.equal(config.dataDir, expected);
      assert.equal(config.uploadsDir, path.join(expected, "uploads"));
      assert.equal(config.databaseUrl, `file:${forwardSlashes(path.join(expected, "barullo.db"))}`);
    } finally {
      process.chdir(previous);
    }
  });

  test("DATABASE_URL relativa se resuelve contra backend/ y manda sobre DATA_DIR", () => {
    const config = loadConfig({ DATA_DIR: "datos", DATABASE_URL: "file:./otra.db" });
    assert.equal(config.databaseUrl, `file:${forwardSlashes(path.join(BACKEND_ROOT, "otra.db"))}`);
    assert.equal(config.dataDir, path.join(BACKEND_ROOT, "datos"));
  });

  test("las listas van separadas por comas y los booleanos admiten 1, true, 0 y false", () => {
    const config = loadConfig({
      CORS_ORIGINS: "https://barullo.es, http://localhost:3000 ,https://barullo.es/",
      TRUST_PROXY: "127.0.0.1, 10.0.0.0/8,::1,loopback",
      DOCS_ENABLED: "0",
      SEED_DEMO: "true",
    });
    assert.deepEqual(config.corsOrigins, ["https://barullo.es", "http://localhost:3000"]);
    assert.deepEqual(config.trustProxy, ["127.0.0.1", "10.0.0.0/8", "::1", "loopback"]);
    assert.equal(config.docsEnabled, false);
    assert.equal(config.seed.demo, true);
    for (const [value, expected] of [["1", true], ["true", true], ["TRUE", true], ["0", false], ["false", false]] as const) {
      assert.equal(loadConfig({ DOCS_ENABLED: value }).docsEnabled, expected, `DOCS_ENABLED=${value}`);
    }
    assert.throws(() => loadConfig({ SEED_DEMO: "sí" }), /SEED_DEMO: tiene que ser 1, true, 0 o false/);
  });

  test("PORT admite 0 (puerto libre) y rechaza lo que no es un puerto", () => {
    assert.equal(loadConfig({ PORT: "0" }).port, 0);
    assert.throws(() => loadConfig({ PORT: "70000" }), /PORT/);
    assert.throws(() => loadConfig({ PORT: "4000a" }), /PORT/);
  });

  test("el resto de valores se convierten: segundos, megas, sesiones, URL sin barra final", () => {
    const config = loadConfig({
      UPLOAD_MAX_MB: "2",
      MEDIA_MAX_EDGE: "2048",
      SESSION_TTL_DAYS: "7",
      PUBLIC_BASE_URL: "https://api.barullo.es/",
      REVALIDATE_URL: "https://barullo.es/api/revalidate",
      REVALIDATE_SECRET: "s3cr3t",
      ADMIN_EMAIL: "admin@barullo.local",
      ADMIN_USERNAME: "Barullo",
      ADMIN_PASSWORD: "una contraseña larga",
      LOG_LEVEL: "debug",
      SITE_TZ: "Atlantic/Canary",
    });
    assert.equal(config.uploadMaxBytes, 2 * 1024 * 1024);
    assert.equal(config.mediaMaxEdge, 2048);
    assert.equal(config.sessionTtlDays, 7);
    assert.equal(config.publicBaseUrl, "https://api.barullo.es");
    assert.equal(config.revalidateUrl, "https://barullo.es/api/revalidate");
    assert.equal(config.revalidateSecret, "s3cr3t");
    assert.deepEqual(config.seed, {
      adminEmail: "admin@barullo.local",
      adminUsername: "barullo",
      adminPassword: "una contraseña larga",
      demo: false,
    });
    assert.equal(config.logLevel, "debug");
    assert.equal(config.siteTz, "Atlantic/Canary");
  });

  test("DATABASE_URL tiene que ser una URL file: que se pueda convertir en ruta", () => {
    assert.throws(() => loadConfig({ DATABASE_URL: "mysql://localhost/barullo" }), /DATABASE_URL: tiene que ser la URL de un fichero SQLite/);
    assert.throws(() => loadConfig({ DATABASE_URL: "file:///datos/a%2Fb.db" }), /DATABASE_URL: no se puede convertir/);
  });

  test("PUBLIC_BASE_URL y REVALIDATE_URL tienen que ser http o https", () => {
    assert.throws(() => loadConfig({ PUBLIC_BASE_URL: "ftp://barullo.es" }), /PUBLIC_BASE_URL/);
    assert.throws(() => loadConfig({ REVALIDATE_URL: "barullo.es/revalidar" }), /REVALIDATE_URL/);
  });

  test("producción sin IP_HASH_SECRET o sin PUBLIC_BASE_URL lanza", () => {
    assert.throws(() => loadConfig({ ...PRODUCTION, IP_HASH_SECRET: "" }), /IP_HASH_SECRET: es obligatoria en producción/);
    assert.throws(() => loadConfig({ ...PRODUCTION, PUBLIC_BASE_URL: "" }), /PUBLIC_BASE_URL: es obligatoria en producción/);
    assert.throws(
      () => loadConfig({ ...PRODUCTION, IP_HASH_SECRET: "x".repeat(31) }),
      /IP_HASH_SECRET: en producción tiene que tener al menos 32 caracteres/,
    );
  });

  test("en producción TRUST_PROXY es obligatoria: sin ella lanza con su mensaje; con none o con direcciones, arranca", () => {
    const { TRUST_PROXY: _omitted, ...withoutProxy } = PRODUCTION;
    let message = "";
    try {
      loadConfig(withoutProxy);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    assert.ok(message.includes(`  - ${TRUST_PROXY_REQUIRED}`), message);
    assert.throws(() => loadConfig({ ...PRODUCTION, TRUST_PROXY: "  " }), /TRUST_PROXY: es obligatoria en producción/);
    assert.deepEqual(loadConfig(PRODUCTION).trustProxy, []);
    assert.deepEqual(loadConfig({ ...PRODUCTION, TRUST_PROXY: "loopback" }).trustProxy, ["loopback"]);
  });

  test("TRUST_PROXY=none deja la lista vacía y va sola; fuera de producción TRUST_PROXY sigue siendo opcional", () => {
    assert.deepEqual(loadConfig({ TRUST_PROXY: "none" }).trustProxy, []);
    assert.deepEqual(loadConfig({ TRUST_PROXY: "NONE" }).trustProxy, []);
    assert.throws(() => loadConfig({ TRUST_PROXY: "none,127.0.0.1" }), /TRUST_PROXY: .*none, sola/);
    assert.throws(() => loadConfig({ TRUST_PROXY: "proxy.local" }), /TRUST_PROXY/);
    assert.deepEqual(loadConfig({}).trustProxy, []);
    assert.deepEqual(loadConfig({ NODE_ENV: "test" }).trustProxy, []);
  });

  test("sin PUBLIC_BASE_URL, la URL pública por defecto sigue al puerto (con PORT=0, la del 4000)", () => {
    assert.equal(loadConfig({}).publicBaseUrl, "http://localhost:4000");
    assert.equal(loadConfig({ PORT: "4010" }).publicBaseUrl, "http://localhost:4010");
    assert.equal(loadConfig({ PORT: "0" }).publicBaseUrl, "http://localhost:4000");
    assert.equal(loadConfig({ PORT: "4010", PUBLIC_BASE_URL: "https://api.barullo.es" }).publicBaseUrl, "https://api.barullo.es");
  });

  test("en producción con lo obligatorio arranca, y la documentación queda apagada salvo que se pida", () => {
    const config = loadConfig(PRODUCTION);
    assert.equal(config.isProduction, true);
    assert.equal(config.docsEnabled, false);
    assert.equal(config.ipHashSecret, PRODUCTION.IP_HASH_SECRET);
    assert.equal(loadConfig({ ...PRODUCTION, DOCS_ENABLED: "1" }).docsEnabled, true);
  });

  test("SITE_TZ inventada lanza, y un desfase suelto no cuenta como zona IANA", () => {
    assert.throws(() => loadConfig({ SITE_TZ: "Europe/Gotham" }), /SITE_TZ: tiene que ser una zona horaria IANA/);
    assert.throws(() => loadConfig({ SITE_TZ: "+01:00" }), /SITE_TZ/);
  });

  test("el mensaje de error nombra cada variable con su problema y no contiene ningún valor", () => {
    const secrets = {
      NODE_ENV: "production",
      PORT: "puerto-secreto-1",
      SITE_TZ: "Zona/Secreta",
      PUBLIC_BASE_URL: "ftp://secreto-base.example",
      IP_HASH_SECRET: "secreto-corto",
      CORS_ORIGINS: "https://ok.example,origen-secreto",
      REVALIDATE_URL: "nada-secreto",
    };
    let message = "";
    try {
      loadConfig(secrets);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    assert.match(message, /^La configuración no es válida:/);
    for (const name of ["PORT", "SITE_TZ", "PUBLIC_BASE_URL", "IP_HASH_SECRET", "CORS_ORIGINS", "REVALIDATE_URL"]) {
      assert.match(message, new RegExp(`- ${name}: `), `falta ${name}`);
    }
    for (const value of Object.values(secrets).filter((value) => value !== "production")) {
      assert.ok(!message.includes(value), `el mensaje repite un valor: ${value}`);
    }
    assert.ok(!message.includes("secreto"), "el mensaje no muestra ningún valor");
  });
});
