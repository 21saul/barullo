import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { z } from "zod";
import {
  fromParagraphs,
  normalizeText,
  truncateText,
  TEXT_LIMITS,
  toParagraphs,
  zEmail,
  zHref,
  zLong,
  zNullable,
  zParagraphs,
  zShort,
  zSlug,
  zUrl,
} from "../../src/lib/text.ts";

/** Los mensajes del primer fallo, o [] si es válido. */
function messagesOf(schema: z.ZodType, value: unknown): string[] {
  const result = schema.safeParse(value);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
}

function urlOfLength(length: number): string {
  const start = "https://barullo.es/";
  return start + "a".repeat(length - start.length);
}

describe("normalizeText", () => {
  test("recorta los extremos, pasa \\r\\n y \\r a \\n y normaliza a NFC", () => {
    assert.equal(normalizeText("  hola \t"), "hola");
    assert.equal(normalizeText("uno\r\ndos\rtres"), "uno\ndos\ntres");
    assert.equal(normalizeText("\r\n\r\n texto \r\n"), "texto");
  });

  test("la «é» compuesta y la descompuesta (e + acento) dan lo mismo", () => {
    const composed = "Héctoé";
    const decomposed = "Hécto" + "é";
    assert.notEqual(composed, decomposed);
    assert.equal(normalizeText(decomposed), normalizeText(composed));
    assert.equal(normalizeText(decomposed), "Héctoé");
    assert.equal(zShort().parse(decomposed), composed);
  });
});

describe("las tres clases de texto", () => {
  test("los límites son 191, 2048 y 20 000", () => {
    assert.deepEqual(TEXT_LIMITS, { short: 191, url: 2048, long: 20_000 });
  });

  test("corto: 191 caracteres entran y 192 no, con el mensaje «Como mucho 191 caracteres.»", () => {
    assert.equal(zShort().parse("a".repeat(191)), "a".repeat(191));
    assert.deepEqual(messagesOf(zShort(), "a".repeat(192)), ["Como mucho 191 caracteres."]);
  });

  test("corto: se mide después de normalizar (los espacios de los extremos no cuentan)", () => {
    assert.equal(zShort().parse(`  ${"a".repeat(191)}  `), "a".repeat(191));
  });

  test("corto: rechaza un salto de línea con «Tiene que ser una sola línea.»", () => {
    assert.deepEqual(messagesOf(zShort(), "uno\ndos"), ["Tiene que ser una sola línea."]);
    assert.deepEqual(messagesOf(zShort(), "uno\r\ndos"), ["Tiene que ser una sola línea."]);
  });

  test("corto: vacío (o solo espacios) no vale, y admite min y max propios", () => {
    assert.deepEqual(messagesOf(zShort(), "   "), ["No puede estar vacío."]);
    assert.deepEqual(messagesOf(zShort({ max: 10 }), "a".repeat(11)), ["Como mucho 10 caracteres."]);
    assert.deepEqual(messagesOf(zShort({ min: 3 }), "ab"), ["Como mínimo 3 caracteres."]);
    assert.equal(zShort({ min: 3, max: 3 }).parse("abc"), "abc");
    assert.deepEqual(messagesOf(zShort(), 42), ["Tiene que ser texto."]);
  });

  test("largo: 20 000 caracteres entran y 20 001 no; admite varias líneas", () => {
    assert.equal(zLong().parse("a".repeat(20_000)).length, 20_000);
    assert.deepEqual(messagesOf(zLong(), "a".repeat(20_001)), ["Como mucho 20000 caracteres."]);
    assert.equal(zLong().parse(" uno\r\n\r\ndos "), "uno\n\ndos");
    assert.deepEqual(messagesOf(zLong({ max: 5000 }), "a".repeat(5001)), ["Como mucho 5000 caracteres."]);
  });

  test("url: 2048 caracteres entran y 2049 no", () => {
    assert.equal(zUrl().parse(urlOfLength(2048)).length, 2048);
    assert.deepEqual(messagesOf(zUrl(), urlOfLength(2049)), ["Como mucho 2048 caracteres."]);
  });
});

describe("zUrl", () => {
  test("acepta http y https absolutas", () => {
    for (const url of ["https://barullo.es", "http://localhost:4000/agenda?mes=2026-11#x", "https://ra.co/clubs/00000"]) {
      assert.equal(zUrl().parse(url), url);
    }
  });

  test("rechaza javascript:, rutas relativas y lo que no es http(s), con «No es una dirección web válida.»", () => {
    for (const url of [
      "javascript:alert(1)",
      "/agenda",
      "agenda",
      "//otro.sitio/x",
      "ftp://barullo.es",
      "mailto:hola@barullo.es",
      "https://",
      "https:/barullo.es",
      "https://barullo.es/con espacio",
      "https://barullo.es\\@otro.sitio",
    ]) {
      assert.deepEqual(messagesOf(zUrl(), url), ["No es una dirección web válida."], url);
    }
  });
});

describe("zHref", () => {
  test("acepta /agenda, /club#manifesto, /agenda?mes=…, mailto:, tel: y https:", () => {
    for (const href of [
      "/agenda",
      "/",
      "/club#manifesto",
      "/agenda?mes=2026-11",
      "/legal/aviso-legal",
      "mailto:hola@barulloclub.com",
      "mailto:booking@barulloclub.com?subject=Hola",
      "tel:+34986000000",
      "https://instagram.com/barulloclub",
    ]) {
      assert.equal(zHref().parse(href), href, href);
    }
  });

  test("rechaza javascript:, //otro.sitio, rutas relativas y barras invertidas", () => {
    for (const href of [
      "javascript:alert(1)",
      "JavaScript:alert(1)",
      "//otro.sitio",
      "/\\otro.sitio",
      "agenda",
      "#ancla",
      "mailto:",
      "tel:",
      "tel:+34 986 00 00 00",
      "data:text/html,hola",
    ]) {
      assert.equal(zHref().safeParse(href).success, false, href);
    }
  });
});

describe("zEmail y zSlug", () => {
  test("zEmail recorta y pasa a minúsculas", () => {
    assert.equal(zEmail().parse("  Ana@Ejemplo.ES "), "ana@ejemplo.es");
  });

  test("zEmail rechaza lo que no es un correo, con su mensaje o el que se le pase", () => {
    assert.deepEqual(messagesOf(zEmail(), "ana@"), ["No es un correo válido."]);
    assert.deepEqual(messagesOf(zEmail("Revisa el correo: no parece válido."), "no-es-correo"), [
      "Revisa el correo: no parece válido.",
    ]);
    assert.deepEqual(messagesOf(zEmail("Revisa el correo: no parece válido."), ""), ["Revisa el correo: no parece válido."]);
    assert.equal(zEmail().parse(`${"a".repeat(186)}@b.es`).length, 191);
    assert.deepEqual(messagesOf(zEmail(), `${"a".repeat(187)}@b.es`), ["Como mucho 191 caracteres."]);
  });

  test("zSlug: minúsculas, números y guiones, hasta 100", () => {
    assert.equal(zSlug().parse("barullo-07-11-2025"), "barullo-07-11-2025");
    for (const slug of ["Barullo", "con espacio", "-delante", "detras-", "dos--guiones", "ñandú"]) {
      assert.deepEqual(messagesOf(zSlug(), slug), ["Solo minúsculas, números y guiones."], slug);
    }
    assert.equal(zSlug().parse("a".repeat(100)).length, 100);
    assert.deepEqual(messagesOf(zSlug(), "a".repeat(101)), ["Como mucho 100 caracteres."]);
    assert.deepEqual(messagesOf(zSlug(), ""), ["No puede estar vacío."]);
  });
});

describe("zNullable", () => {
  test("distingue ausente (undefined: no tocar), null y vacío (los dos: vaciar, salen como null)", () => {
    const schema = zNullable(zShort());
    assert.equal(schema.parse(undefined), undefined);
    assert.equal(schema.parse(null), null);
    assert.equal(schema.parse(""), null);
    assert.equal(schema.parse("   \r\n "), null);
    assert.equal(schema.parse(" Vigo "), "Vigo");
  });

  test("lo que no está vacío pasa por el validador de dentro, con su mensaje", () => {
    assert.deepEqual(messagesOf(zNullable(zShort()), "a".repeat(192)), ["Como mucho 191 caracteres."]);
    assert.deepEqual(messagesOf(zNullable(zUrl()), "javascript:alert(1)"), ["No es una dirección web válida."]);
    assert.equal(zNullable(zEmail()).parse(" A@B.ES "), "a@b.es");
  });

  test("dentro de un objeto estricto, el campo puede faltar y no aparece en el resultado", () => {
    const schema = z.strictObject({ name: zShort(), city: zNullable(zShort()) });
    assert.deepEqual(schema.parse({ name: "Sala" }), { name: "Sala" });
    assert.deepEqual(schema.parse({ name: "Sala", city: "" }), { name: "Sala", city: null });
    assert.deepEqual(schema.parse({ name: "Sala", city: null }), { name: "Sala", city: null });
    assert.deepEqual(schema.parse({ name: "Sala", city: "Vigo" }), { name: "Sala", city: "Vigo" });
  });
});

describe("párrafos", () => {
  test("toParagraphs parte por líneas en blanco, recorta cada párrafo y sin texto da []", () => {
    assert.deepEqual(toParagraphs("Uno.\n\nDos,\nen dos líneas.\n \n\n  Tres.  "), ["Uno.", "Dos,\nen dos líneas.", "Tres."]);
    assert.deepEqual(toParagraphs("Uno.\r\n\r\nDos."), ["Uno.", "Dos."]);
    assert.deepEqual(toParagraphs(""), []);
    assert.deepEqual(toParagraphs("   "), []);
    assert.deepEqual(toParagraphs(null), []);
    assert.deepEqual(toParagraphs(undefined), []);
  });

  test("fromParagraphs une con una línea en blanco, y la ida y vuelta conserva el texto", () => {
    const paragraphs = ["Barullo Club é unha festa.", "Nese contexto nace Barullo.", "Uno\ncon salto."];
    const text = fromParagraphs(paragraphs);
    assert.equal(text, "Barullo Club é unha festa.\n\nNese contexto nace Barullo.\n\nUno\ncon salto.");
    assert.deepEqual(toParagraphs(text), paragraphs);
    assert.equal(fromParagraphs(toParagraphs(text)), text);
    assert.equal(fromParagraphs([]), "");
  });

  test("zParagraphs normaliza cada párrafo y rechaza los vacíos y los que tienen líneas en blanco, con su posición", () => {
    assert.deepEqual(zParagraphs().parse(["  Uno. ", "Dos\r\ncon salto."]), ["Uno.", "Dos\ncon salto."]);
    assert.deepEqual(zParagraphs().parse([]), []);
    const result = zParagraphs().safeParse(["Bien.", "  ", "Uno.\n\nDos."]);
    assert.equal(result.success, false);
    const issues = result.success ? [] : result.error.issues.map((issue) => [issue.path.join("."), issue.message]);
    assert.deepEqual(issues, [
      ["1", "Un párrafo no puede estar vacío."],
      ["2", "Un párrafo no puede tener líneas en blanco: sepáralo en dos."],
    ]);
  });

  test("zParagraphs limita el total unido (20 000 por defecto) y, si se pide, el número de párrafos", () => {
    const half = "a".repeat(9_999);
    assert.equal(zParagraphs().safeParse([half, half]).success, true); // 9 999 + 2 + 9 999 = 20 000
    assert.deepEqual(messagesOf(zParagraphs(), [half, `${half}a`]), ["Como mucho 20000 caracteres en total."]);
    assert.deepEqual(messagesOf(zParagraphs({ maxItems: 2 }), ["a", "b", "c"]), ["Como mucho 2 párrafos."]);
    assert.deepEqual(messagesOf(zParagraphs({ max: 5 }), ["abc", "d"]), ["Como mucho 5 caracteres en total."]);
    assert.deepEqual(messagesOf(zParagraphs(), "no es una lista"), ["Tiene que ser una lista de párrafos."]);
  });
});

describe("truncateText", () => {
  test("vacío o ausente da null; recorta extremos; lo corto sale igual", () => {
    for (const value of [null, undefined, "", "   "]) assert.equal(truncateText(value), null);
    assert.equal(truncateText("  hola  "), "hola");
    assert.equal(truncateText("a".repeat(191)), "a".repeat(191));
  });

  test("recorta a 191 por defecto o al máximo pedido, sin partir un emoji en dos", () => {
    assert.equal(truncateText("a".repeat(300))?.length, 191);
    assert.equal(truncateText("abcdef", 3), "abc");
    assert.equal(truncateText(`${"a".repeat(190)}😀b`), "a".repeat(190));
    assert.equal(truncateText("ab😀cd", 3), "ab");
    assert.equal(truncateText("ab😀cd", 4), "ab😀");
    assert.equal(truncateText("😀", 1), null);
  });
});
