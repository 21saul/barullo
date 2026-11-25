import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { slugify, uniqueSlug } from "../../src/lib/slug.ts";
import { zSlug } from "../../src/lib/text.ts";

describe("slugify", () => {
  test("los ejemplos de la ficha: sin acentos, en minúsculas y con guiones", () => {
    assert.equal(slugify("Barullo Sessions: Héctor Oaks"), "barullo-sessions-hector-oaks");
    assert.equal(slugify("Nëro"), "nero");
    assert.equal(slugify("DnB · Afro"), "dnb-afro");
    assert.equal(slugify("¡¡¡"), "");
  });

  test("sin guiones repetidos ni en los extremos; letras latinas sin acento que se pueda quitar, a ASCII", () => {
    assert.equal(slugify("  --Noche   de  Fin de Año!!  "), "noche-de-fin-de-ano");
    assert.equal(slugify("Straße · Ærø · Łódź"), "strasse-aero-lodz");
    assert.equal(slugify("Lúa e Xoán, ¿qué tal?"), "lua-e-xoan-que-tal");
    assert.equal(slugify("R&B 2026"), "r-b-2026");
  });

  test("recorta a 80 por defecto o a maxLength, sin dejar guion final", () => {
    const long = "palabra ".repeat(20);
    const cut = slugify(long);
    assert.ok(cut.length <= 80);
    assert.ok(!cut.endsWith("-"));
    assert.equal(slugify("abcde fghij", 6), "abcde");
    assert.equal(slugify("abcde fghij", 7), "abcde-f");
    assert.equal(slugify("a".repeat(120)).length, 80);
    assert.throws(() => slugify("x", 0), RangeError);
  });

  test("lo que devuelve, si no está vacío, pasa zSlug", () => {
    for (const text of ["Barullo 07·11", "Kingston Club · Vigo", "Ruído Branco (live)", "100% Perreo"]) {
      const slug = slugify(text);
      assert.equal(zSlug().parse(slug), slug, text);
    }
  });
});

describe("uniqueSlug", () => {
  test("devuelve la base si está libre y, si no, base-2, base-3…", async () => {
    const taken = new Set<string>();
    const isTaken = async (slug: string): Promise<boolean> => taken.has(slug);
    const first = await uniqueSlug("noche", isTaken);
    taken.add(first);
    const second = await uniqueSlug("noche", isTaken);
    taken.add(second);
    const third = await uniqueSlug("noche", isTaken);
    assert.deepEqual([first, second, third], ["noche", "noche-2", "noche-3"]);
  });

  test("una base vacía es un error de quien llama", async () => {
    await assert.rejects(uniqueSlug("", async () => false), RangeError);
  });
});
