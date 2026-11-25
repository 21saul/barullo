import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { BLOCK_REGISTRY } from "../../src/domain/blocks.ts";
import { DOMAIN_LISTS, MEDIA_CREDITS_MARKER, PAGE_KEYS, SITE_MARKERS } from "../../src/domain/lists.ts";
import { ADMIN_PREFIX } from "../../src/lib/http.ts";
import { TEXT_LIMITS } from "../../src/lib/text.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";
import { authHeader } from "../helpers/auth.ts";

type BlockGroupOut = {
  description: string;
  fields: string[];
  required: string[];
  min: number;
  max: number;
  uniqueKey: boolean;
};
type MetaOut = {
  lists: Record<string, unknown[]>;
  blocks: Record<string, Record<string, BlockGroupOut>>;
  markers: { site: string[]; media: string[] };
  textLimits: { short: number; url: number; long: number };
  tz: string;
};

describe("referencia (GET /admin/meta)", () => {
  let t: TestApp;
  let meta: MetaOut;

  before(async () => {
    t = await createTestApp({ now: "2026-11-24T12:00:00Z" });
    const editor = await authHeader(t, "editor");
    const response = await t.app.inject({ method: "GET", url: `${ADMIN_PREFIX}/meta`, headers: editor });
    assert.equal(response.statusCode, 200, response.body);
    meta = response.json<MetaOut>();
  });
  after(async () => {
    await t.close();
  });

  test("criterio 12: devuelve las catorce listas fijas, iguales a DOMAIN_LISTS", () => {
    assert.equal(Object.keys(meta.lists).length, 14);
    assert.deepEqual(meta.lists, DOMAIN_LISTS);
    assert.deepEqual(meta.lists["ramas"], [
      { id: "B/00", name: "Mix" },
      { id: "B/01", name: "Techno" },
      { id: "B/02", name: "Urbano" },
      { id: "B/03", name: "DnB · Afro" },
    ]);
  });

  test("criterio 12: devuelve el registro de bloques de las diez páginas, con description, fields, required, min, max y uniqueKey", () => {
    assert.deepEqual(Object.keys(meta.blocks), [...PAGE_KEYS]);
    for (const key of PAGE_KEYS) {
      const registry = BLOCK_REGISTRY[key];
      assert.deepEqual(Object.keys(meta.blocks[key] ?? {}), Object.keys(registry), key);
      for (const [group, spec] of Object.entries(registry)) {
        assert.deepEqual(
          meta.blocks[key]?.[group],
          {
            description: spec.description,
            fields: [...spec.fields],
            required: [...spec.required],
            min: spec.min,
            max: spec.max,
            uniqueKey: spec.uniqueKey === true,
          },
          `${key}.${group}`,
        );
      }
    }
  });

  test("uniqueKey sale siempre como sí/no, también en los grupos que no lo definen", () => {
    assert.equal(meta.blocks["club"]?.["secciones"]?.uniqueKey, true);
    assert.equal(meta.blocks["contacto"]?.["vias"]?.uniqueKey, true);
    assert.equal(meta.blocks["club"]?.["valores"]?.uniqueKey, false);
    for (const groups of Object.values(meta.blocks)) {
      for (const spec of Object.values(groups)) assert.equal(typeof spec.uniqueKey, "boolean");
    }
  });

  test("criterio 12: devuelve los marcadores de los legales, los límites de texto y la zona horaria", () => {
    assert.deepEqual(meta.markers, { site: Object.keys(SITE_MARKERS), media: [MEDIA_CREDITS_MARKER] });
    assert.deepEqual(meta.markers.site, [
      "site.name",
      "site.legalName",
      "site.taxId",
      "site.url",
      "site.email",
      "site.phone",
      "site.street",
      "site.postalCode",
      "site.city",
      "site.region",
      "site.minAge",
    ]);
    assert.deepEqual(meta.textLimits, { short: TEXT_LIMITS.short, url: TEXT_LIMITS.url, long: TEXT_LIMITS.long });
    assert.equal(meta.tz, "Europe/Madrid");
  });

  test("la zona horaria es la de la configuración (SITE_TZ)", async () => {
    const other = await createTestApp({ env: { SITE_TZ: "Atlantic/Canary" } });
    try {
      const response = await other.app.inject({
        method: "GET",
        url: `${ADMIN_PREFIX}/meta`,
        headers: await authHeader(other, "editor"),
      });
      assert.equal(response.json<MetaOut>().tz, "Atlantic/Canary");
    } finally {
      await other.close();
    }
  });
});
