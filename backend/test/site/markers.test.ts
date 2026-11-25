// Las funciones de marcadores de los legales, sin aplicación: findMarkers, assertKnownMarkers, resolveMarkers,
// isCreditsParagraph, assertLegalMarkers y formatCreditLine.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { AppError } from "../../src/lib/errors.ts";
import {
  assertKnownMarkers,
  assertLegalMarkers,
  findMarkers,
  formatCreditLine,
  isCreditsParagraph,
  PENDING,
  resolveMarkers,
  type SiteMarkerValues,
} from "../../src/domain/markers.ts";

const SITE_VALUES: NonNullable<SiteMarkerValues> = {
  name: "Barullo",
  legalName: "Barullo Club",
  taxId: null,
  url: "https://barulloclub.com",
  email: "hola@barulloclub.com",
  phone: "+34 986 00 00 00",
  street: "Rúa do Areal, 00",
  postalCode: "36201",
  city: "Vigo",
  region: "Pontevedra",
  minAge: 18,
};

/** El error de validación que lanza `run`, con su campo y su mensaje. */
function fieldErrorOf(run: () => void): { field: string; message: string } {
  try {
    run();
  } catch (error) {
    assert.ok(error instanceof AppError, "lanza un AppError");
    assert.equal(error.code, "validation_error");
    assert.equal(error.status, 400);
    const entries = Object.entries(error.fields ?? {});
    assert.equal(entries.length, 1, "un solo campo");
    const [[field, messages] = ["", []]] = entries;
    assert.equal(messages.length, 1, "un solo mensaje");
    return { field, message: messages[0] ?? "" };
  }
  assert.fail("no ha lanzado");
}

describe("marcadores de los legales", () => {
  test("findMarkers devuelve los nombres sin llaves ni espacios, en el orden en que aparecen", () => {
    assert.deepEqual(findMarkers("Escribe a {{site.email}} o llama al {{ site.phone }}. {{site.email}}"), [
      "site.email",
      "site.phone",
      "site.email",
    ]);
    assert.deepEqual(findMarkers("Sin marcadores, ni {una llave} ni {{ a medias"), []);
    assert.deepEqual(findMarkers("{{}} y {{  media.credits  }}"), ["", "media.credits"]);
  });

  test("assertKnownMarkers admite los de SITE_MARKERS y {{media.credits}}, y rechaza los demás con «Marcador desconocido: {{…}}.»", () => {
    assertKnownMarkers("{{site.name}} {{site.legalName}} {{site.taxId}} {{site.url}} {{site.email}}", "description");
    assertKnownMarkers("{{site.phone}} {{site.street}} {{site.postalCode}} {{site.city}} {{site.region}} {{site.minAge}}", "x");
    assertKnownMarkers("{{media.credits}}", "x");
    assert.deepEqual(
      fieldErrorOf(() => assertKnownMarkers("Correo: {{site.email}}. Fax: {{ site.fax }}.", "sections.0.body.1")),
      { field: "sections.0.body.1", message: "Marcador desconocido: {{site.fax}}." },
    );
    assert.deepEqual(fieldErrorOf(() => assertKnownMarkers("{{SITE.EMAIL}}", "description")), {
      field: "description",
      message: "Marcador desconocido: {{SITE.EMAIL}}.",
    });
    assert.deepEqual(fieldErrorOf(() => assertKnownMarkers("Vacío: {{ }}", "description")).message, "Marcador desconocido: {{}}.");
  });

  test("resolveMarkers sustituye los del sitio (con o sin espacios dentro de las llaves) y deja el resto como está", () => {
    assert.equal(
      resolveMarkers("{{site.legalName}}, {{ site.street }}, {{site.postalCode}} {{site.city}}. Mayores de {{site.minAge}}.", SITE_VALUES),
      "Barullo Club, Rúa do Areal, 00, 36201 Vigo. Mayores de 18.",
    );
    assert.equal(resolveMarkers("{{media.credits}} {{site.fax}}", SITE_VALUES), "{{media.credits}} {{site.fax}}");
    assert.equal(resolveMarkers("Sin marcadores.", SITE_VALUES), "Sin marcadores.");
  });

  test("resolveMarkers pone [PENDIENTE] en un ajuste vacío y, sin ajustes, en todos los del sitio", () => {
    assert.equal(PENDING, "[PENDIENTE]");
    assert.equal(resolveMarkers("CIF: {{site.taxId}}.", SITE_VALUES), "CIF: [PENDIENTE].");
    assert.equal(resolveMarkers("CIF: {{site.taxId}}.", { ...SITE_VALUES, taxId: "   " }), "CIF: [PENDIENTE].");
    assert.equal(resolveMarkers("{{site.email}} · {{site.minAge}}", null), "[PENDIENTE] · [PENDIENTE]");
    assert.equal(resolveMarkers("Edad: {{site.minAge}}", { ...SITE_VALUES, minAge: 0 }), "Edad: 0", "0 no es un valor vacío");
  });

  test("isCreditsParagraph: solo el marcador {{media.credits}}, sin nada más", () => {
    assert.equal(isCreditsParagraph("{{media.credits}}"), true);
    assert.equal(isCreditsParagraph("  {{ media.credits }} "), true);
    assert.equal(isCreditsParagraph("Créditos: {{media.credits}}"), false);
    assert.equal(isCreditsParagraph("{{media.credits}}{{media.credits}}"), false);
    assert.equal(isCreditsParagraph("{{site.email}}"), false);
  });

  test("assertLegalMarkers: {{media.credits}} solo vale como único párrafo de una sección; si no, 400 en su ruta", () => {
    const doc = (sections: string[][], description = "Créditos de {{site.legalName}}.") => ({
      description,
      sections: sections.map((body) => ({ body })),
    });
    assertLegalMarkers(doc([["Intro con {{site.email}}."], ["{{media.credits}}"]]));
    assertLegalMarkers(doc([["{{ media.credits }}"]]));

    const message = "{{media.credits}} tiene que ir solo en su sección.";
    assert.deepEqual(fieldErrorOf(() => assertLegalMarkers(doc([["Intro."], ["Fotos: {{media.credits}}"]]))), {
      field: "sections.1.body.0",
      message,
    });
    assert.deepEqual(fieldErrorOf(() => assertLegalMarkers(doc([["{{media.credits}}", "Y otro párrafo."]]))), {
      field: "sections.0.body.0",
      message,
    });
    assert.deepEqual(fieldErrorOf(() => assertLegalMarkers(doc([["Antes.", "{{media.credits}}"]]))), {
      field: "sections.0.body.1",
      message,
    });
    assert.deepEqual(fieldErrorOf(() => assertLegalMarkers(doc([["Texto."]], "Ver {{media.credits}}"))), {
      field: "description",
      message,
    });
    assert.deepEqual(fieldErrorOf(() => assertLegalMarkers(doc([["Texto."]], "De {{site.nombre}}"))), {
      field: "description",
      message: "Marcador desconocido: {{site.nombre}}.",
    });
    assert.deepEqual(fieldErrorOf(() => assertLegalMarkers(doc([["Uno."], ["Dos.", "Tres {{site.mail}}."]]))), {
      field: "sections.1.body.1",
      message: "Marcador desconocido: {{site.mail}}.",
    });
  });

  test("formatCreditLine sigue el formato de los legales de la web (legal.ts:204-206)", () => {
    // La primera entrada real de public/media/demo/commons/credits.json y la línea que la web hace con ella.
    const commons = {
      title: "File:Bob Beaman Nightclub Munich 4.jpg",
      author: "Arnold Jaeger Werner",
      license: "CC BY 2.0",
      source: "https://commons.wikimedia.org/wiki/File:Bob_Beaman_Nightclub_Munich_4.jpg",
    };
    const web = `${commons.title.replace(/^File:/, "")}. Autoría: ${commons.author || "desconocida"}. Licencia: ${commons.license}. Fuente: ${commons.source}`;
    assert.equal(
      formatCreditLine({ id: 7, creditTitle: commons.title, author: commons.author, license: commons.license, sourceUrl: commons.source }),
      web,
    );
    assert.equal(
      web,
      "Bob Beaman Nightclub Munich 4.jpg. Autoría: Arnold Jaeger Werner. Licencia: CC BY 2.0. Fuente: https://commons.wikimedia.org/wiki/File:Bob_Beaman_Nightclub_Munich_4.jpg",
    );
  });

  test("formatCreditLine: sin fuente acaba en el punto de la licencia; sin título, «Imagen <id>»; sin autor, «desconocida»", () => {
    assert.equal(
      formatCreditLine({ id: 12, creditTitle: null, author: null, license: "CC0", sourceUrl: null }),
      "Imagen 12. Autoría: desconocida. Licencia: CC0.",
    );
    assert.equal(
      formatCreditLine({ id: 3, creditTitle: "Pista llena", author: "Ana", license: "CC BY-SA 4.0", sourceUrl: null }),
      "Pista llena. Autoría: Ana. Licencia: CC BY-SA 4.0.",
    );
  });
});
