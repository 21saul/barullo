import assert from "node:assert/strict";
import { describe, mock, test } from "node:test";
import { setImmediate as nextTurn } from "node:timers/promises";
import { loadConfig } from "../../src/config.ts";
import { createNotifier } from "../../src/lib/revalidate.ts";
import { createTestApp } from "../helpers/app.ts";

const URL_WITH_SECRET_PATH = "https://web.example/api/revalidate?token=ruta-privada";
const SECRET = "secreto-de-revalidacion";

function fakeFetch(answer: () => Promise<Response>) {
  return mock.fn<typeof fetch>(() => answer());
}

function fakeLog() {
  return { warn: mock.fn<(obj: unknown, msg?: string) => void>() };
}

/** Deja que corran las promesas pendientes: el aviso no se espera, así que la prueba tiene que esperar por él. */
async function settle(): Promise<void> {
  await nextTurn();
  await nextTurn();
}

describe("aviso de cambios a la web", () => {
  test("sin REVALIDATE_URL no llama a fetch", async () => {
    const fetch = fakeFetch(async () => new Response(null, { status: 204 }));
    const notify = createNotifier({ config: loadConfig({}), log: fakeLog(), fetch });
    notify("events", "albums");
    await settle();
    assert.equal(fetch.mock.callCount(), 0);
  });

  test("con URL llama una vez: POST, cuerpo { tags } sin repetidos, JSON y la cabecera del secreto", async () => {
    const fetch = fakeFetch(async () => new Response(null, { status: 204 }));
    const config = loadConfig({ REVALIDATE_URL: URL_WITH_SECRET_PATH, REVALIDATE_SECRET: SECRET });
    const log = fakeLog();
    const notify = createNotifier({ config, log, fetch });

    assert.equal(notify("events", "albums", "events"), undefined);
    await settle();

    assert.equal(fetch.mock.callCount(), 1);
    const [url, init] = fetch.mock.calls[0]?.arguments ?? [];
    assert.equal(url, URL_WITH_SECRET_PATH);
    assert.equal(init?.method, "POST");
    assert.deepEqual(JSON.parse(String(init?.body)), { tags: ["events", "albums"] });
    assert.deepEqual(init?.headers, { "content-type": "application/json", "x-revalidate-secret": SECRET });
    assert.ok(init?.signal instanceof AbortSignal, "lleva límite de tiempo");
    assert.equal(log.warn.mock.callCount(), 0);
  });

  test("sin secreto no envía la cabecera x-revalidate-secret", async () => {
    const fetch = fakeFetch(async () => new Response(null, { status: 204 }));
    const notify = createNotifier({ config: loadConfig({ REVALIDATE_URL: URL_WITH_SECRET_PATH }), log: fakeLog(), fetch });
    notify("site");
    await settle();
    assert.deepEqual(fetch.mock.calls[0]?.arguments[1]?.headers, { "content-type": "application/json" });
  });

  test("no espera la respuesta: vuelve enseguida aunque la web no conteste nunca", () => {
    const fetch = fakeFetch(() => new Promise<Response>(() => {}));
    const notify = createNotifier({ config: loadConfig({ REVALIDATE_URL: URL_WITH_SECRET_PATH }), log: fakeLog(), fetch });
    assert.equal(notify("faq"), undefined);
    assert.equal(fetch.mock.callCount(), 1);
  });

  test("un fetch que rechaza, que lanza o que devuelve 500 no lanza y deja un aviso sin la URL completa ni el secreto", async () => {
    const answers: (() => Promise<Response>)[] = [
      () => Promise.reject(new TypeError(`fetch failed: ${URL_WITH_SECRET_PATH}`)),
      () => {
        throw new TypeError(`no se pudo: ${URL_WITH_SECRET_PATH}`);
      },
      async () => new Response("error interno", { status: 500 }),
    ];
    for (const answer of answers) {
      const log = fakeLog();
      const config = loadConfig({ REVALIDATE_URL: URL_WITH_SECRET_PATH, REVALIDATE_SECRET: SECRET });
      const notify = createNotifier({ config, log, fetch: fakeFetch(answer) });
      assert.doesNotThrow(() => notify("legal"));
      await settle();
      assert.equal(log.warn.mock.callCount(), 1);
      const logged = JSON.stringify(log.warn.mock.calls[0]?.arguments);
      assert.match(logged, /https:\/\/web\.example/, "dice a qué sitio avisaba");
      for (const secret of ["ruta-privada", "/api/revalidate", SECRET]) {
        assert.ok(!logged.includes(secret), `el aviso repite: ${secret}`);
      }
    }
  });

  test("la aplicación lo expone como app.notifyChange con el fetch que se le pase", async () => {
    const fetch = fakeFetch(async () => new Response(null, { status: 204 }));
    const t = await createTestApp({ env: { REVALIDATE_URL: URL_WITH_SECRET_PATH }, fetch });
    try {
      t.app.notifyChange("pages");
      await settle();
      assert.equal(fetch.mock.callCount(), 1);
      assert.deepEqual(JSON.parse(String(fetch.mock.calls[0]?.arguments[1]?.body)), { tags: ["pages"] });
    } finally {
      await t.close();
    }
  });
});
