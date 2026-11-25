import assert from "node:assert/strict";
import fs from "node:fs";
import { afterEach, describe, test } from "node:test";
import { closeDatabase } from "../../src/db/index.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";

describe("salud", () => {
  let t: TestApp | undefined;

  afterEach(async () => {
    await t?.close();
    t = undefined;
  });

  test("GET /health responde 200 con { status: ok }", async () => {
    t = await createTestApp();
    const response = await t.app.inject({ method: "GET", url: "/health" });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { status: "ok" });
  });

  test("GET /health/ready responde 200 con la base y uploads/ en ok", async () => {
    t = await createTestApp();
    const response = await t.app.inject({ method: "GET", url: "/health/ready" });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { status: "ok", checks: { database: "ok", uploads: "ok" } });
  });

  test("con uploads/ borrada, /health/ready da 503 y señala uploads", async () => {
    t = await createTestApp();
    fs.rmSync(t.config.uploadsDir, { recursive: true, force: true });
    const response = await t.app.inject({ method: "GET", url: "/health/ready" });
    assert.equal(response.statusCode, 503);
    assert.deepEqual(response.json(), { status: "error", checks: { database: "ok", uploads: "error" } });
  });

  test("con la base cerrada, /health/ready da 503 y señala la base (y /health sigue en 200)", async () => {
    t = await createTestApp();
    await closeDatabase(t.db);
    const ready = await t.app.inject({ method: "GET", url: "/health/ready" });
    assert.equal(ready.statusCode, 503);
    assert.deepEqual(ready.json(), { status: "error", checks: { database: "error", uploads: "ok" } });
    const live = await t.app.inject({ method: "GET", url: "/health" });
    assert.equal(live.statusCode, 200);
  });
});
