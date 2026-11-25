// El comprobador de lo transcrito (seed/verify/content.ts): páginas literales con sus excepciones (criterio 2),
// legales idénticos a LEGAL_DOCS (criterio 3), constantes transcritas y photo-meta.json.
import assert from "node:assert/strict";
import { before, describe, test } from "node:test";
import { loadSeedData, type PageData, type SeedData } from "../../seed/lib/data.ts";
import { loadWebLegal, loadWebSite, readWebFile, type WebLegalDoc, type WebSite } from "../../seed/lib/web.ts";
import {
  COVERS_FILE,
  DECLARED_EXCEPTIONS,
  formatContentReport,
  verifyContent,
  verifyLegal,
  verifyPages,
  verifyPhotoMeta,
  verifyTranscribed,
} from "../../seed/verify/content.ts";

function pageOf(pages: PageData[], key: string): PageData {
  const page = pages.find((candidate) => candidate.key === key);
  assert.ok(page, `no está la página ${key}`);
  return page;
}

describe("comprobador de lo transcrito", () => {
  let data: SeedData;
  let site: WebSite;
  let legal: WebLegalDoc[];

  before(async () => {
    data = loadSeedData();
    site = (await loadWebSite()).SITE;
    legal = await loadWebLegal();
  });

  test("criterio 2: cada texto de pages.json aparece literalmente en su origen, salvo las 8 excepciones declaradas", () => {
    const result = verifyPages(data.pages, site);
    assert.equal(result.ok, true);
    assert.deepEqual(result.texts.filter((check) => check.status === "falta"), []);
    assert.equal(result.exceptions.length, DECLARED_EXCEPTIONS.length);
    assert.equal(DECLARED_EXCEPTIONS.length, 8);
    assert.ok(result.exceptions.every((check) => check.ok));
    assert.equal(result.texts.filter((check) => check.status === "excepción").length, 8);
    assert.ok(result.texts.filter((check) => check.status === "literal").length > 150);
    assert.ok(result.keys.every((finding) => finding.ok));
  });

  test("criterio 2: el informe enumera las excepciones declaradas con su motivo", async () => {
    const report = await verifyContent();
    assert.equal(report.ok, true);
    const text = formatContentReport(report);
    assert.match(text, /Excepciones declaradas \(8\)/);
    for (const exception of DECLARED_EXCEPTIONS) {
      assert.ok(text.includes(`${exception.page} · ${exception.path}`), `el informe no nombra ${exception.page} · ${exception.path}`);
      assert.ok(text.includes(exception.reason), `el informe no da el motivo de ${exception.page} · ${exception.path}`);
    }
  });

  test("criterio 2: un texto que no está en su origen y no es una excepción declarada es un fallo", () => {
    const pages = structuredClone(data.pages);
    const valores = pageOf(pages, "club").blocks.valores;
    assert.ok(valores?.[0]);
    valores[0].text = "Un texto que no está en club/page.tsx.";
    const result = verifyPages(pages, site);
    assert.equal(result.ok, false);
    const failed = result.texts.filter((check) => check.status === "falta");
    assert.deepEqual(
      failed.map((check) => `${check.page} ${check.path}`),
      ["club blocks.valores.0.text"],
    );
    assert.match(failed[0]?.detail ?? "", /no aparece en src\/app\/club\/page\.tsx/);
  });

  test("criterio 2: un párrafo del manifiesto cambiado es un fallo (se comprueba párrafo a párrafo)", () => {
    const pages = structuredClone(data.pages);
    const manifesto = pageOf(pages, "club").blocks.manifiesto?.[0];
    assert.ok(manifesto?.text);
    manifesto.text = manifesto.text.replace("Nese contexto nace Barullo.", "Nese contexto naceu Barullo.");
    const result = verifyPages(pages, site);
    assert.equal(result.ok, false);
    assert.match(result.texts.find((check) => check.status === "falta")?.detail ?? "", /Nese contexto naceu Barullo/);
  });

  test("criterio 2: una excepción declarada cuyo texto no sale de su origen es un fallo", () => {
    const pages = structuredClone(data.pages);
    pageOf(pages, "home").seoTitle = "Barullo · Club de música en Lugo";
    const result = verifyPages(pages, site);
    assert.equal(result.ok, false);
    const bad = result.exceptions.filter((check) => !check.ok);
    assert.equal(bad.length, 1);
    assert.equal(bad[0]?.exception.path, "seoTitle");
    assert.match(bad[0]?.detail ?? "", /Del origen sale «Barullo · Club de música en Vigo»/);
  });

  test("criterio 2: la clave de una sección que no es slugify de su título es un fallo", () => {
    const pages = structuredClone(data.pages);
    const sections = pageOf(pages, "galeria").blocks.secciones;
    assert.ok(sections?.[0]);
    sections[0].key = "indice";
    const result = verifyPages(pages, site);
    assert.equal(result.ok, false);
    assert.ok(result.keys.some((finding) => !finding.ok && finding.message.includes("indice-de-noches")));
  });

  test("criterio 3: los legales, con los marcadores sustituidos por los valores de site.json, son idénticos a LEGAL_DOCS", () => {
    const findings = verifyLegal(data.legal, data.site.settings, legal);
    assert.equal(findings.length, 5);
    assert.deepEqual(findings.filter((finding) => !finding.ok), []);
  });

  test("criterio 3: el CIF va como {{site.taxId}} y, vacío, se resuelve como [PENDIENTE]", () => {
    const avisoLegal = data.legal.find((doc) => doc.slug === "aviso-legal");
    assert.ok(avisoLegal?.sections[0]?.body.includes("CIF: {{site.taxId}}."));
    assert.equal(data.site.settings.taxId, null);
    assert.ok(legal[0]?.sections[0]?.body.includes("CIF: [PENDIENTE]."));
  });

  test("criterio 3: un párrafo legal distinto, o un marcador que resuelve otro valor, es un fallo", () => {
    const changed = structuredClone(data.legal);
    const body = changed[2]?.sections[0]?.body;
    assert.ok(body);
    body[0] = `${body[0] ?? ""} Y algo más.`;
    const findings = verifyLegal(changed, data.site.settings, legal);
    assert.deepEqual(
      findings.filter((finding) => !finding.ok).map((finding) => finding.message.split(":")[0]),
      ["cookies"],
    );
    const otherEmail = verifyLegal(data.legal, { ...data.site.settings, email: "otro@barulloclub.com" }, legal);
    assert.ok(otherEmail.some((finding) => !finding.ok && finding.message.startsWith("aviso-legal")));
  });

  test("constantes transcritas: cada campo está literal en su fichero, y los de un mismo dato en una misma línea (YouTube incluida)", () => {
    const findings = verifyTranscribed();
    assert.equal(findings.length, 22);
    assert.deepEqual(findings.filter((finding) => !finding.ok), []);
    assert.ok(findings.some((finding) => finding.message === "Nombre de la red youtube: «YouTube» en src/lib/local/site.ts (SOCIAL_LABELS)"));
    assert.ok(findings.every((finding) => !finding.message.includes("sin origen")));
    assert.ok(
      findings.some(
        (finding) =>
          finding.message ===
          "ENLACES 1: «Agenda completa» en src/lib/local/site.ts (LINKS), en la misma línea que «/agenda», «Todas las fechas»",
      ),
    );
  });

  test("criterio 3: mover líneas de sitio dentro de un fichero de la web no rompe la verificación (sin números de línea)", () => {
    const shuffled = (text: string): string => {
      const lines = text.split(/\r?\n/);
      return ["// una línea nueva arriba", 'import "algo-nuevo";', "", ...lines.reverse()].join("\n");
    };
    const read = (file: string): string =>
      file === "src/lib/local/site.ts" || file === COVERS_FILE ? shuffled(readWebFile(file)) : readWebFile(file);
    assert.deepEqual(verifyTranscribed(read).filter((finding) => !finding.ok), []);
    assert.deepEqual(verifyPhotoMeta(data.photoMeta, read).filter((finding) => !finding.ok), []);
  });

  test("criterio 4: un texto transcrito cambiado en la web es un fallo que nombra el fichero y la constante", () => {
    const read = (file: string): string => {
      const text = readWebFile(file);
      return file === "src/lib/local/site.ts" ? text.replace('priceRange: "€€"', 'priceRange: "EUR"').replace('"YouTube"', '"Youtube"') : text;
    };
    const failed = verifyTranscribed(read).filter((finding) => !finding.ok);
    assert.deepEqual(failed.map((finding) => finding.message), [
      "Nombre de la red youtube: «YouTube» ya no está en src/lib/local/site.ts (SOCIAL_LABELS)",
      "priceRange: «priceRange: \"€€\"» ya no está en src/lib/local/site.ts",
    ]);
  });

  test("criterio 4: los campos de un enlace separados en dos líneas son un fallo aunque cada uno siga en el fichero", () => {
    const read = (file: string): string => {
      const text = readWebFile(file);
      if (file !== "src/lib/local/site.ts") return text;
      const split = text.replace('label: "Galería", description:', 'label: "Galería",\n    description:');
      assert.notEqual(split, text, "la línea del enlace de Galería no tiene la forma esperada");
      return split;
    };
    const failed = verifyTranscribed(read).filter((finding) => !finding.ok);
    assert.equal(failed.length, 3);
    assert.ok(failed.every((finding) => finding.message.startsWith("ENLACES 2: ")));
    assert.ok(failed.every((finding) => finding.message.includes("está en src/lib/local/site.ts (LINKS), pero no, en la misma línea que")));
  });

  test("photo-meta.json: cada portada (noche y foto en una línea de COVERS), texto alternativo y foco sigue en la línea de su foto", () => {
    const findings = verifyPhotoMeta(data.photoMeta);
    assert.equal(findings.length, 5 + data.photoMeta.photos.length);
    assert.deepEqual(findings.filter((finding) => !finding.ok), []);
    assert.ok(findings.some((finding) => finding.message.includes(`${COVERS_FILE} (COVERS)`)));
    const moved = structuredClone(data.photoMeta);
    const reel = moved.photos.find((photo) => photo.from.includes("REEL") && photo.focus !== undefined);
    assert.ok(reel?.focus);
    reel.focus = { x: 10, y: 10 };
    assert.ok(verifyPhotoMeta(moved).some((finding) => !finding.ok && finding.message.includes("el foco 10% 10%")));
  });

  test("criterio 4: una portada con otro foco en COVERS es un fallo", () => {
    const read = (file: string): string => {
      const text = readWebFile(file);
      if (file !== COVERS_FILE) return text;
      const changed = text.replace("focus: { x: 50, y: 40 }", "focus: { x: 50, y: 45 }");
      assert.notEqual(changed, text, "la portada de barullo-07-11-2025 no tiene el foco esperado");
      return changed;
    };
    const failed = verifyPhotoMeta(data.photoMeta, read).filter((finding) => !finding.ok);
    assert.deepEqual(failed.map((finding) => finding.message), [
      "fotos/2025-11-07/01.jpg (src/lib/local/events.ts COVERS): el foco 50% 40% no está en su línea",
    ]);
  });

  test("criterio 4: una portada cuya noche y foto ya no van en la misma línea de COVERS es un fallo", () => {
    const read = (file: string): string => {
      const text = readWebFile(file);
      if (file !== COVERS_FILE) return text;
      const changed = text.replace('"barullo-10-10-2025": {', '"barullo-10-10-2025":\n  {');
      assert.notEqual(changed, text);
      return changed;
    };
    const failed = verifyPhotoMeta(data.photoMeta, read).filter((finding) => !finding.ok);
    assert.deepEqual(failed.map((finding) => finding.message), [
      "Portada de barullo-10-10-2025: no hay ninguna línea con «barullo-10-10-2025» y «/media/fotos/2025-10-10/17.jpg» en src/lib/local/events.ts (COVERS)",
    ]);
  });

  test("las excepciones declaradas se resuelven con site.x (minúscula) como con SITE.x", () => {
    const result = verifyPages(data.pages, site);
    for (const check of result.exceptions) assert.ok(check.ok, `${check.exception.page} · ${check.exception.path}: ${check.detail}`);
    assert.ok(DECLARED_EXCEPTIONS.some((exception) => exception.source.includes("${site.")));
  });
});
