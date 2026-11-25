// Criterio 9: la exportación CSV neutraliza las fórmulas y aplica las comillas de RFC 4180. Se prueba csvCell suelta,
// toCsv y la exportación entera, con comas y con punto y coma.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { ADMIN_PREFIX } from "../../src/lib/http.ts";
import { csvCell, toCsv } from "../../src/modules/inbox/csv.ts";
import { createTestApp } from "../helpers/app.ts";
import { authHeader } from "../helpers/auth.ts";
import { makeSubscriber, novemberDay, postForm } from "./helpers.ts";

const HEADER = "﻿email,status,source,consentAt,createdAt\r\n";
/** A las 23:30 UTC del 24 de noviembre, en Madrid ya es día 25. */
const NOW = "2026-11-24T23:30:00.000Z";

describe("csvCell y toCsv", () => {
  test("criterio 9: una celda que empieza por =, +, -, @, tabulador o retorno de carro sale neutralizada con un apóstrofo", () => {
    assert.equal(csvCell("=1+1"), "'=1+1");
    assert.equal(csvCell("+34 600 123 456"), "'+34 600 123 456");
    assert.equal(csvCell("-2+3+cmd|' /C calc'!A0"), "'-2+3+cmd|' /C calc'!A0");
    assert.equal(csvCell("@SUM(A1:A9)"), "'@SUM(A1:A9)");
    assert.equal(csvCell("\t=1+1"), "'\t=1+1");
    assert.equal(csvCell("\r=1+1"), "\"'\r=1+1\"", "el retorno de carro, además, obliga a entrecomillar");
    assert.equal(csvCell(-5), "'-5", "también un número negativo: la regla no tiene excepciones");
    assert.equal(csvCell('=HYPERLINK("http://x")'), '"\'=HYPERLINK(""http://x"")"');
  });

  test("criterio 9: lo que lleva esos caracteres en medio no se toca", () => {
    assert.equal(csvCell("ana@ejemplo.es"), "ana@ejemplo.es");
    assert.equal(csvCell("a=b+c-d"), "a=b+c-d");
    assert.equal(csvCell("activo"), "activo");
    assert.equal(csvCell("2026-11-24T12:00:00.000Z"), "2026-11-24T12:00:00.000Z");
  });

  test("criterio 9: una celda con comas y comillas sale entre comillas dobles, con las comillas interiores duplicadas", () => {
    assert.equal(csvCell('Bar "El Club", Madrid'), '"Bar ""El Club"", Madrid"');
    assert.equal(csvCell("uno,dos"), '"uno,dos"');
    assert.equal(csvCell('dijo "hola"'), '"dijo ""hola"""');
    assert.equal(csvCell('"'), '""""');
  });

  test("saltos de línea y espacios en los extremos se entrecomillan; sin valor, celda vacía; un número, su texto", () => {
    assert.equal(csvCell("línea 1\nlínea 2"), '"línea 1\nlínea 2"');
    assert.equal(csvCell("línea 1\r\nlínea 2"), '"línea 1\r\nlínea 2"');
    assert.equal(csvCell(" hueco"), '" hueco"');
    assert.equal(csvCell("hueco "), '"hueco "');
    assert.equal(csvCell("con espacio en medio"), "con espacio en medio");
    assert.equal(csvCell(null), "");
    assert.equal(csvCell(undefined), "");
    assert.equal(csvCell(""), "");
    assert.equal(csvCell(42), "42");
  });

  test("toCsv: marca BOM de UTF-8, cabecera y una línea por fila, todas terminadas en CRLF", () => {
    const csv = toCsv(
      ["email", "source"],
      [
        ["ana@ejemplo.es", null],
        ["bea@ejemplo.es", "=1+1"],
        ["cris@ejemplo.es", "Bar, Madrid"],
      ],
    );
    assert.equal(csv, "﻿email,source\r\nana@ejemplo.es,\r\nbea@ejemplo.es,'=1+1\r\ncris@ejemplo.es,\"Bar, Madrid\"\r\n");
    assert.equal(toCsv(["a", "b"], []), "﻿a,b\r\n");
  });

  test("csvCell con punto y coma entrecomilla la celda con ; y no la que solo tiene comas; con coma (por defecto), al revés", () => {
    assert.equal(csvCell("Bar; Madrid", { separator: ";" }), '"Bar; Madrid"');
    assert.equal(csvCell("Bar, Madrid", { separator: ";" }), "Bar, Madrid");
    assert.equal(csvCell("Bar, Madrid", { separator: "," }), '"Bar, Madrid"');
    assert.equal(csvCell("Bar; Madrid", { separator: "," }), "Bar; Madrid");
    assert.equal(csvCell("Bar; Madrid"), "Bar; Madrid", "sin opciones, el separador es la coma");
  });

  test("con punto y coma, el resto de reglas no cambia: fórmulas neutralizadas, comillas duplicadas, saltos y espacios en los extremos", () => {
    const semicolon = { separator: ";" } as const;
    assert.equal(csvCell("=1+1", semicolon), "'=1+1");
    assert.equal(csvCell("-2;3", semicolon), "\"'-2;3\"");
    assert.equal(csvCell("@SUM(A1)", semicolon), "'@SUM(A1)");
    assert.equal(csvCell('=HYPERLINK("http://x")', semicolon), '"\'=HYPERLINK(""http://x"")"');
    assert.equal(csvCell('dijo "hola"', semicolon), '"dijo ""hola"""');
    assert.equal(csvCell("línea 1\nlínea 2", semicolon), '"línea 1\nlínea 2"');
    assert.equal(csvCell(" hueco", semicolon), '" hueco"');
    assert.equal(csvCell(null, semicolon), "");
  });

  test("toCsv con los dos separadores: la misma marca BOM y los mismos CRLF; sin opciones, comas", () => {
    const header = ["email", "source"];
    const rows = [
      ["ana@ejemplo.es", "Bar; Madrid"],
      ["bea@ejemplo.es", "Bar, Madrid"],
      ["cris@ejemplo.es", "+34"],
    ];
    assert.equal(
      toCsv(header, rows, { separator: ";" }),
      "﻿email;source\r\nana@ejemplo.es;\"Bar; Madrid\"\r\nbea@ejemplo.es;Bar, Madrid\r\ncris@ejemplo.es;'+34\r\n",
    );
    assert.equal(
      toCsv(header, rows, { separator: "," }),
      "﻿email,source\r\nana@ejemplo.es,Bar; Madrid\r\nbea@ejemplo.es,\"Bar, Madrid\"\r\ncris@ejemplo.es,'+34\r\n",
    );
    assert.equal(toCsv(header, rows), toCsv(header, rows, { separator: "," }));
    assert.equal(toCsv(header, [], { separator: ";" }), "﻿email;source\r\n");
  });
});

describe("exportación de suscriptores", () => {
  test("criterio 9: un suscriptor con source =HYPERLINK(\"http://x\") sale neutralizado y bien entrecomillado en la exportación", async () => {
    const t = await createTestApp({ now: NOW });
    try {
      const admin = await authHeader(t, "admin");
      const response = await postForm(t, "subscribe", { email: "formula@ejemplo.es", source: '=HYPERLINK("http://x")' });
      assert.equal(response.statusCode, 200);
      const row = await t.db.subscriber.findUniqueOrThrow({ where: { email: "formula@ejemplo.es" } });
      assert.equal(row.source, '=HYPERLINK("http://x")', "se guarda tal cual; se neutraliza al exportar");

      const exported = await t.app.inject({ method: "GET", url: `${ADMIN_PREFIX}/subscribers/export.csv`, headers: admin });
      assert.equal(exported.statusCode, 200);
      assert.equal(
        exported.body,
        `${HEADER}formula@ejemplo.es,activo,"'=HYPERLINK(""http://x"")",${NOW},${row.createdAt.toISOString()}\r\n`,
      );
    } finally {
      await t.close();
    }
  });

  test("la exportación es text/csv, se llama con el día local de hoy, va del más antiguo al más reciente y filtra por estado", async () => {
    const t = await createTestApp({ now: NOW });
    try {
      const admin = await authHeader(t, "admin");
      const url = `${ADMIN_PREFIX}/subscribers/export.csv`;

      const empty = await t.app.inject({ method: "GET", url, headers: admin });
      assert.equal(empty.statusCode, 200);
      assert.equal(empty.body, HEADER, "sin suscriptores, solo la cabecera");

      const third = await makeSubscriber(t.db, { email: "tercero@ejemplo.es", createdAt: novemberDay(3), source: "home" });
      const first = await makeSubscriber(t.db, { email: "primero@ejemplo.es", createdAt: novemberDay(1), status: "baja" });
      const second = await makeSubscriber(t.db, { email: "segundo@ejemplo.es", createdAt: novemberDay(2), source: "Bar, Madrid" });
      const line = (row: typeof first, source: string) =>
        `${row.email},${row.status},${source},${row.consentAt.toISOString()},${row.createdAt.toISOString()}\r\n`;

      const all = await t.app.inject({ method: "GET", url, headers: admin });
      assert.equal(all.statusCode, 200);
      assert.equal(all.headers["content-type"], "text/csv; charset=utf-8");
      assert.equal(all.headers["content-disposition"], 'attachment; filename="suscriptores-2026-11-25.csv"');
      assert.equal(all.body, `${HEADER}${line(first, "")}${line(second, '"Bar, Madrid"')}${line(third, "home")}`);
      assert.ok(all.rawPayload.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf])), "los tres primeros bytes son la marca BOM");

      const active = await t.app.inject({ method: "GET", url: `${url}?status=activo`, headers: admin });
      assert.equal(active.body, `${HEADER}${line(second, '"Bar, Madrid"')}${line(third, "home")}`);
      const unsubscribed = await t.app.inject({ method: "GET", url: `${url}?status=baja`, headers: admin });
      assert.equal(unsubscribed.body, `${HEADER}${line(first, "")}`);
    } finally {
      await t.close();
    }
  });

  test("con separator=semicolon la exportación separa por punto y coma y entrecomilla la celda que lo lleva; comma es lo de por defecto", async () => {
    const t = await createTestApp({ now: NOW });
    try {
      const admin = await authHeader(t, "admin");
      const exportCsv = (query: string) =>
        t.app.inject({ method: "GET", url: `${ADMIN_PREFIX}/subscribers/export.csv${query}`, headers: admin });
      const first = await makeSubscriber(t.db, { email: "uno@ejemplo.es", createdAt: novemberDay(1), source: "Bar; Madrid" });
      const second = await makeSubscriber(t.db, { email: "dos@ejemplo.es", createdAt: novemberDay(2), source: "Bar, Madrid" });
      const third = await makeSubscriber(t.db, { email: "tres@ejemplo.es", createdAt: novemberDay(3), status: "baja", source: "=1" });
      const line = (row: typeof first, source: string, separator: string) =>
        `${[row.email, row.status, source, row.consentAt.toISOString(), row.createdAt.toISOString()].join(separator)}\r\n`;

      const semicolon = await exportCsv("?separator=semicolon");
      assert.equal(semicolon.statusCode, 200);
      assert.equal(semicolon.headers["content-type"], "text/csv; charset=utf-8");
      assert.equal(semicolon.headers["content-disposition"], 'attachment; filename="suscriptores-2026-11-25.csv"');
      assert.equal(
        semicolon.body,
        "﻿email;status;source;consentAt;createdAt\r\n" +
          `${line(first, '"Bar; Madrid"', ";")}${line(second, "Bar, Madrid", ";")}${line(third, "'=1", ";")}`,
      );

      const comma = await exportCsv("?separator=comma");
      assert.equal(comma.statusCode, 200);
      assert.equal(
        comma.body,
        `${HEADER}${line(first, "Bar; Madrid", ",")}${line(second, '"Bar, Madrid"', ",")}${line(third, "'=1", ",")}`,
      );
      assert.equal((await exportCsv("")).body, comma.body, "sin separator, comas");

      const filtered = await exportCsv("?separator=semicolon&status=baja");
      assert.equal(filtered.body, `﻿email;status;source;consentAt;createdAt\r\n${line(third, "'=1", ";")}`);
    } finally {
      await t.close();
    }
  });

  test("un separador que no es comma ni semicolon da 400 en separator", async () => {
    const t = await createTestApp({ now: NOW });
    try {
      const admin = await authHeader(t, "admin");
      for (const separator of ["tab", "SEMICOLON", ";", ""]) {
        const response = await t.app.inject({
          method: "GET",
          url: `${ADMIN_PREFIX}/subscribers/export.csv?separator=${encodeURIComponent(separator)}`,
          headers: admin,
        });
        assert.equal(response.statusCode, 400, JSON.stringify(separator));
        assert.deepEqual(response.json(), {
          error: {
            code: "validation_error",
            message: "Revisa los campos marcados.",
            fields: { separator: ["Tiene que ser uno de estos valores: comma, semicolon."] },
          },
        });
      }
    } finally {
      await t.close();
    }
  });
});
