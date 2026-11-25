import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { z } from "zod";
import { listOf, pageOf, paginationQuery, skipTake } from "../../src/lib/pagination.ts";

describe("paginación", () => {
  test("sin nada, page 1 y pageSize 20", () => {
    assert.deepEqual(paginationQuery.parse({}), { page: 1, pageSize: 20 });
  });

  test("llegan como texto y salen como números", () => {
    assert.deepEqual(paginationQuery.parse({ page: "3", pageSize: "50" }), { page: 3, pageSize: 50 });
  });

  test("límites: page desde 1 y pageSize de 1 a 100", () => {
    assert.deepEqual(paginationQuery.parse({ page: "1", pageSize: "1" }), { page: 1, pageSize: 1 });
    assert.deepEqual(paginationQuery.parse({ page: "999", pageSize: "100" }), { page: 999, pageSize: 100 });
    for (const query of [{ page: "0" }, { page: "-1" }, { page: "1.5" }, { page: "uno" }, { pageSize: "0" }, { pageSize: "101" }]) {
      assert.equal(paginationQuery.safeParse(query).success, false, JSON.stringify(query));
    }
    const result = paginationQuery.safeParse({ pageSize: "101" });
    assert.deepEqual(result.success ? [] : result.error.issues.map((issue) => issue.message), [
      "Tiene que ser un número entero de 1 a 100.",
    ]);
  });

  test("se puede ampliar con los filtros de cada listado", () => {
    const query = paginationQuery.extend({ status: z.enum(["nuevo", "leido"]).optional() });
    assert.deepEqual(query.parse({ status: "nuevo" }), { page: 1, pageSize: 20, status: "nuevo" });
  });

  test("skipTake: la página 1 empieza en 0 y la 3 de 20 en 40", () => {
    assert.deepEqual(skipTake({ page: 1, pageSize: 20 }), { skip: 0, take: 20 });
    assert.deepEqual(skipTake({ page: 3, pageSize: 20 }), { skip: 40, take: 20 });
    assert.deepEqual(skipTake({ page: 2, pageSize: 7 }), { skip: 7, take: 7 });
  });

  test("listOf da { items } y pageOf { items, total, page, pageSize }", () => {
    const item = z.object({ id: z.number() });
    assert.deepEqual(listOf(item).parse({ items: [{ id: 1 }] }), { items: [{ id: 1 }] });
    assert.equal(listOf(item).safeParse({ items: [{ id: "1" }] }).success, false);
    const page = { items: [{ id: 1 }, { id: 2 }], total: 12, page: 2, pageSize: 2 };
    assert.deepEqual(pageOf(item).parse(page), page);
    assert.equal(pageOf(item).safeParse({ items: [] }).success, false);
  });
});
