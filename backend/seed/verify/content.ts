// npm run verify:content: demuestra que lo transcrito a mano coincide con su origen en la web.
//   · Páginas: cada texto de pages.json aparece literalmente en sus ficheros de origen (con los espacios y saltos de
//     línea compactados en los dos lados, porque JSX parte las líneas). Lo que no puede aparecer tal cual es una
//     excepción declarada abajo, con su motivo, su forma en el origen y la transformación que la explica.
//   · Legales: legal.json, con los marcadores sustituidos por los valores de site.json (vacío → [PENDIENTE]), es
//     idéntico letra a letra a LEGAL_DOCS de la web. La sección {{media.credits}} se compara por su encabezado.
//   · Constantes transcritas (seed/extract/transcribed.ts) y photo-meta.json: cada literal está donde dice.
// Sale con 0 si todo coincide y con 1 si no. Exporta su lógica para las pruebas.
import "../../src/lib/zod-locale.ts";
import { BLOCK_REGISTRY } from "../../src/domain/blocks.ts";
import { MEDIA_CREDITS_MARKER, type PageKey } from "../../src/domain/lists.ts";
import { slugify } from "../../src/lib/slug.ts";
import { toParagraphs } from "../../src/lib/text.ts";
import { resolveMarkers, type SiteMarkerValues } from "../../src/domain/markers.ts";
import { transcribedLiterals, type SourceRef } from "../extract/transcribed.ts";
import { isMainModule, messageOf } from "../lib/cli.ts";
import { loadSeedData, type LegalDocData, type PageData, type PhotoMeta, type SiteSettingsData } from "../lib/data.ts";
import { loadWebLegal, loadWebSite, readWebFile, type WebLegalDoc, type WebSite } from "../lib/web.ts";

/** Lee un fichero de la web por su ruta relativa a la raíz del repo. Las pruebas lo sustituyen. */
export type SourceReader = (relativePath: string) => string;

/** Los ficheros de origen de cada página (plan §9). */
export const PAGE_SOURCES: Readonly<Record<PageKey, readonly string[]>> = {
  home: ["src/app/page.tsx", "src/components/home/MonthStrip.tsx", "src/components/home/GalleryWall.tsx"],
  agenda: ["src/app/agenda/page.tsx", "src/components/events/PastNights.tsx"],
  galeria: ["src/app/galeria/page.tsx"],
  club: ["src/app/club/page.tsx"],
  contacto: ["src/app/contacto/page.tsx", "src/components/forms/ContactForm.tsx"],
  entradas: ["src/app/entradas/page.tsx"],
  propon: ["src/app/eventos-privados/page.tsx"],
  links: ["src/app/links/page.tsx"],
  "not-found": ["src/app/not-found.tsx"],
  global: ["src/components/home/ProposeCta.tsx", "src/components/home/Newsletter.tsx", "src/components/layout/Header.tsx", "src/app/layout.tsx"],
};

/** Las claves de `secciones` de /club las fija plan §9; las de `global`, la ficha. En el resto, slugify del título. */
const FIXED_SECTION_KEYS: Partial<Record<PageKey, readonly string[]>> = {
  club: ["del-manifiesto", "valores", "carrete", "manifiesto", "puentes"],
  global: ["menu-movil"],
};

/** Compacta espacios y saltos de línea, como hace JSX al pintar. */
export function compact(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

function valueAt(site: WebSite, dotted: string): string {
  let value: unknown = site;
  for (const part of dotted.split(".")) {
    value = typeof value === "object" && value !== null ? Reflect.get(value, part) : undefined;
  }
  if (typeof value !== "string" && typeof value !== "number") throw new Error(`site.${dotted} no es un texto ni un número.`);
  return String(value);
}

/** Sustituye `${SITE.x}`, `{SITE.x}`, `${site.x}` y `{site.x}` por su valor y `{" "}` por un espacio: el texto ya resuelto. */
function resolveSite(source: string, site: WebSite): string {
  return compact(source.replace(/\{" "\}/g, " ").replace(/\$?\{(?:SITE|site)\.([\w.]+)\}/g, (_match, dotted: string) => valueAt(site, dotted)));
}

/**
 * `text="…" accent={["palabra"]}` (ScrubText) o `text: "…", accent: ["palabra"]` (la constante PHRASE) → el texto con
 * cada palabra destacada entre asteriscos.
 */
function accentToAsterisks(source: string): string {
  const match = /text(?:=|:\s*)"([^"]*)",?\s*accent(?:=\{|:\s*)\[([^\]]*)\]\}?/.exec(source);
  if (match?.[1] === undefined || match[2] === undefined) throw new Error(`No se entiende la forma de ScrubText: ${source}`);
  let text = match[1];
  for (const word of match[2].split(",").map((item) => item.trim().replace(/^"|"$/g, ""))) {
    text = text.replace(new RegExp(`(?<![\\p{L}\\p{N}])${word}(?![\\p{L}\\p{N}])`, "u"), `*${word}*`);
  }
  return text;
}

export type DeclaredException = {
  page: PageKey;
  /** El campo dentro de la página: `seoTitle`, `blocks.frase.0.text`… */
  path: string;
  /** Cómo aparece en el origen (compactado). */
  source: string;
  reason: string;
  /** Lo que da `source` al aplicarle el motivo: tiene que ser el texto guardado. */
  derive: (source: string, site: WebSite) => string;
};

/** Las excepciones a la regla «aparece literalmente en su origen». Una que no esté aquí es un fallo. */
export const DECLARED_EXCEPTIONS: readonly DeclaredException[] = [
  {
    page: "home",
    path: "seoTitle",
    source: "${site.name} · Club de música en Vigo",
    reason: "Interpola site.name: se guarda ya resuelto (plan §9).",
    derive: resolveSite,
  },
  {
    page: "agenda",
    path: "heroEyebrow",
    source: "${site.city} · jueves a sábado",
    reason: "Interpola site.city: se guarda ya resuelto (plan §9).",
    derive: resolveSite,
  },
  {
    page: "contacto",
    path: "seoDescription",
    source: "Contacto de Barullo, club de música en ${site.city}: booking, propuestas de noches, prensa y dudas generales.",
    reason: "Interpola site.city: se guarda ya resuelto (plan §9).",
    derive: resolveSite,
  },
  {
    page: "entradas",
    path: "heroLead",
    source: 'Dónde se compran, cómo funcionan las listas y qué te van a pedir en la puerta de la sala en{" "} {site.city}.',
    reason: 'Interpola site.city y el espacio de JSX {" "}: se guarda ya resuelto (plan §9).',
    derive: resolveSite,
  },
  {
    page: "links",
    path: "seoDescription",
    source: "Todos los enlaces de ${site.name}: entradas, agenda, galería y redes.",
    reason: "Interpola site.name: se guarda ya resuelto (plan §9).",
    derive: resolveSite,
  },
  {
    page: "club",
    path: "blocks.frase.0.text",
    source: 'text: "Música feita para conectar coa pista.", accent: ["pista"]',
    reason: "La palabra destacada (accent de la constante PHRASE, que va a ScrubText) va entre asteriscos (plan §9).",
    derive: accentToAsterisks,
  },
  {
    page: "global",
    path: "blocks.newsletter.0.title",
    source: "La agenda, <br /> antes que nadie",
    reason: "El salto <br /> es de maqueta: los títulos van en una línea (plan §9).",
    derive: (source) => compact(source.replace(/<br\s*\/>/g, " ")),
  },
  {
    page: "global",
    path: "blocks.secciones.0.text",
    source: "Jueves a sábado, de 23:59 al cierre. Solo mayores de ${site.minAge}.",
    reason: "La frase del menú móvil (src/app/layout.tsx) interpola site.minAge: se guarda ya resuelta (ficha §1.2).",
    derive: resolveSite,
  },
];

export type PageTextCheck = {
  page: PageKey;
  path: string;
  text: string;
  status: "literal" | "excepción" | "falta";
  detail: string;
};

export type ExceptionCheck = { exception: DeclaredException; text: string | null; ok: boolean; detail: string };

export type Finding = { ok: boolean; message: string };

export type PagesVerification = {
  texts: PageTextCheck[];
  exceptions: ExceptionCheck[];
  keys: Finding[];
  ok: boolean;
};

type PageText = { path: string; text: string };

/** Los textos de una página que se comprueban: campos, y de cada bloque todo menos `key` (es un identificador). */
function pageTexts(page: PageData): PageText[] {
  const texts: PageText[] = [];
  const fields = ["seoTitle", "seoDescription", "ogTitle", "ogDescription", "heroEyebrow", "heroTitle", "heroLead", "heroLeadLang", "heroAlt"] as const;
  for (const field of fields) {
    const value = page[field];
    if (value !== null) texts.push({ path: field, text: value });
  }
  for (const [group, blocks] of Object.entries(page.blocks)) {
    blocks.forEach((block, index) => {
      const at = `blocks.${group}.${index}`;
      for (const field of ["eyebrow", "title", "icon", "href", "ctaLabel", "lang"] as const) {
        const value = block[field];
        if (typeof value === "string" && value !== "") texts.push({ path: `${at}.${field}`, text: value });
      }
      if (typeof block.media === "string") texts.push({ path: `${at}.media`, text: `/media/${block.media}` });
      if (typeof block.text === "string" && block.text !== "") texts.push({ path: `${at}.text`, text: block.text });
    });
  }
  return texts;
}

function sectionKeyFindings(page: PageData): Finding[] {
  const sections = page.blocks.secciones ?? [];
  const keys = sections.map((block) => block.key ?? null);
  const fixed = FIXED_SECTION_KEYS[page.key];
  if (fixed !== undefined) {
    const same = keys.length === fixed.length && fixed.every((key, index) => keys[index] === key);
    return [
      {
        ok: same,
        message: same
          ? `${page.key}: claves de secciones ${fixed.join(", ")}`
          : `${page.key}: las claves de secciones tienen que ser ${fixed.join(", ")} y son ${keys.join(", ")}`,
      },
    ];
  }
  return sections.map((block, index) => {
    const base = block.title ?? block.eyebrow ?? "";
    const expected = slugify(base);
    const ok = block.key === expected;
    return {
      ok,
      message: ok
        ? `${page.key}: secciones.${index} con clave ${expected}`
        : `${page.key}: secciones.${index} tiene la clave «${String(block.key)}» y le toca «${expected}» (slugify de «${base}»)`,
    };
  });
}

/** Comprueba pages.json contra sus ficheros de origen. */
export function verifyPages(pages: readonly PageData[], site: WebSite, read: SourceReader = readWebFile): PagesVerification {
  const texts: PageTextCheck[] = [];
  const matched = new Map<DeclaredException, string>();
  const keys: Finding[] = [];
  for (const page of pages) {
    const files = PAGE_SOURCES[page.key];
    const source = compact(files.map((file) => read(file)).join("\n"));
    for (const { path, text } of pageTexts(page)) {
      const exception = DECLARED_EXCEPTIONS.find((candidate) => candidate.page === page.key && candidate.path === path);
      if (exception !== undefined) {
        matched.set(exception, text);
        texts.push({ page: page.key, path, text, status: "excepción", detail: exception.reason });
        continue;
      }
      const paragraphs = path.endsWith(".text") ? toParagraphs(text) : [text];
      const missing = paragraphs.filter((paragraph) => !source.includes(compact(paragraph)));
      texts.push(
        missing.length === 0
          ? { page: page.key, path, text, status: "literal", detail: files.join(", ") }
          : {
              page: page.key,
              path,
              text,
              status: "falta",
              detail: `no aparece en ${files.join(", ")}: «${missing[0] ?? ""}»`,
            },
      );
    }
    if (Object.hasOwn(page.blocks, "secciones")) keys.push(...sectionKeyFindings(page));
    for (const group of Object.keys(BLOCK_REGISTRY[page.key])) {
      if (!Object.hasOwn(page.blocks, group)) keys.push({ ok: false, message: `${page.key}: falta el grupo ${group}` });
    }
  }
  const exceptions = DECLARED_EXCEPTIONS.map((exception): ExceptionCheck => {
    const text = matched.get(exception) ?? null;
    if (text === null) {
      return { exception, text, ok: false, detail: "Excepción declarada sin texto en pages.json: sobra o el campo cambió." };
    }
    const files = PAGE_SOURCES[exception.page];
    const source = compact(files.map((file) => read(file)).join("\n"));
    if (!source.includes(compact(exception.source))) {
      return { exception, text, ok: false, detail: `Su forma en el origen ya no está en ${files.join(", ")}.` };
    }
    const derived = exception.derive(compact(exception.source), site);
    return derived === text
      ? { exception, text, ok: true, detail: exception.reason }
      : { exception, text, ok: false, detail: `Del origen sale «${derived}» y pages.json guarda «${text}».` };
  });
  const ok =
    texts.every((check) => check.status !== "falta") &&
    exceptions.every((check) => check.ok) &&
    keys.every((finding) => finding.ok);
  return { texts, exceptions, keys, ok };
}

/** Los valores de los marcadores sacados de site.json, con la forma que usa la API al resolverlos. */
export function markerValuesOf(settings: SiteSettingsData): SiteMarkerValues {
  return {
    name: settings.name,
    legalName: settings.legalName,
    taxId: settings.taxId,
    url: settings.url,
    email: settings.email,
    phone: settings.phone,
    street: settings.street,
    postalCode: settings.postalCode,
    city: settings.city,
    region: settings.region,
    minAge: settings.minAge,
  };
}

/** Una sección que es solo el marcador de créditos (`{{media.credits}}`). */
export function isCreditsSection(body: readonly string[]): boolean {
  return body.length === 1 && body[0] === `{{${MEDIA_CREDITS_MARKER}}}`;
}

/** legal.json, resuelto con site.json, frente a LEGAL_DOCS de la web: idéntico letra a letra. */
export function verifyLegal(
  legal: readonly LegalDocData[],
  settings: SiteSettingsData,
  web: readonly WebLegalDoc[],
): Finding[] {
  const values = markerValuesOf(settings);
  const findings: Finding[] = [];
  if (legal.length !== web.length) {
    findings.push({ ok: false, message: `legal.json tiene ${legal.length} documentos y LEGAL_DOCS ${web.length}` });
  }
  web.forEach((expected, index) => {
    const doc = legal[index];
    if (doc === undefined) return;
    const problems: string[] = [];
    const differ = (what: string, got: string, want: string): void => {
      if (got !== want) problems.push(`${what}: guarda «${got}» y la web dice «${want}»`);
    };
    differ("slug", doc.slug, expected.slug);
    differ("título", doc.title, expected.title);
    differ("descripción", resolveMarkers(doc.description, values), expected.description);
    differ("fecha", doc.updatedOn, expected.updated);
    if (doc.sections.length !== expected.sections.length) {
      problems.push(`tiene ${doc.sections.length} secciones y la web ${expected.sections.length}`);
    }
    let paragraphs = 0;
    expected.sections.forEach((expectedSection, s) => {
      const section = doc.sections[s];
      if (section === undefined) return;
      differ(`sección ${s + 1}, encabezado`, section.heading, expectedSection.heading);
      if (isCreditsSection(section.body)) return;
      if (section.body.length !== expectedSection.body.length) {
        problems.push(`sección ${s + 1}: ${section.body.length} párrafos y la web ${expectedSection.body.length}`);
      }
      expectedSection.body.forEach((expectedParagraph, p) => {
        const paragraph = section.body[p];
        if (paragraph === undefined) return;
        paragraphs += 1;
        differ(`sección ${s + 1}, párrafo ${p + 1}`, resolveMarkers(paragraph, values), expectedParagraph);
      });
    });
    const credits = doc.sections.filter((section) => isCreditsSection(section.body)).length;
    findings.push(
      problems.length === 0
        ? {
            ok: true,
            message:
              `${doc.slug}: idéntico (${plural(doc.sections.length, "sección", "secciones")}, ${plural(paragraphs, "párrafo", "párrafos")}` +
              `${credits > 0 ? `; la sección {{${MEDIA_CREDITS_MARKER}}}, por su encabezado` : ""})`,
          }
        : { ok: false, message: `${doc.slug}: ${problems.join("; ")}` },
    );
  });
  return findings;
}

/** «src/lib/local/site.ts (LINKS)»: el fichero y, si se declara, la constante donde se busca. */
function placeOf(from: SourceRef): string {
  return from.in === undefined ? from.file : `${from.file} (${from.in})`;
}

/**
 * Cada dato de seed/extract/transcribed.ts sigue en el fichero que cita: cada campo, literal, y todos los campos del
 * dato en una misma línea. Una comprobación por campo.
 */
export function verifyTranscribed(read: SourceReader = readWebFile): Finding[] {
  return transcribedLiterals().flatMap(({ what, texts, from }) => {
    const source = read(from.file);
    const lines = source.split(/\r?\n/);
    const together = lines.some((candidate) => texts.every((text) => candidate.includes(text)));
    const place = placeOf(from);
    return texts.map((text): Finding => {
      const others = texts.filter((other) => other !== text);
      const withOthers = others.length === 0 ? "" : `, en la misma línea que ${others.map((other) => `«${other}»`).join(", ")}`;
      if (!source.includes(text)) return { ok: false, message: `${what}: «${text}» ya no está en ${place}` };
      if (!together) return { ok: false, message: `${what}: «${text}» está en ${place}, pero no${withOthers}` };
      return { ok: true, message: `${what}: «${text}» en ${place}${withOthers}` };
    });
  });
}

/** Donde vive COVERS (la portada de cada noche) en la web. */
export const COVERS_FILE = "src/lib/local/events.ts";

/**
 * El foco de una foto escrito en su línea, en cualquiera de las dos formas de la web: `"50% 40%"` (posición CSS,
 * REEL) o `x: 50, y: 40` (objeto de foco, COVERS). Los números tienen que ser exactos: `x: 5` no vale por `x: 50`.
 */
function hasFocus(line: string, focus: { x: number; y: number }): boolean {
  if (line.includes(`"${focus.x}% ${focus.y}%"`)) return true;
  return new RegExp(`(?<![\\w.])x:\\s*${focus.x},\\s*y:\\s*${focus.y}(?![\\w.])`).test(line);
}

/** photo-meta.json: cada portada y cada texto alternativo o foco sigue en la línea de su foto en el fichero que cita. */
export function verifyPhotoMeta(meta: PhotoMeta, read: SourceReader = readWebFile): Finding[] {
  const linesOf = (file: string): string[] => {
    try {
      return read(file).split(/\r?\n/);
    } catch {
      return [];
    }
  };
  const findings: Finding[] = [];
  const covers = linesOf(COVERS_FILE);
  for (const [slug, file] of Object.entries(meta.covers)) {
    const ok = covers.some((line) => line.includes(`"${slug}"`) && line.includes(`"/media/${file}"`));
    findings.push({
      ok,
      message: ok
        ? `Portada de ${slug}: ${file}, en la misma línea, en ${COVERS_FILE} (COVERS)`
        : `Portada de ${slug}: no hay ninguna línea con «${slug}» y «/media/${file}» en ${COVERS_FILE} (COVERS)`,
    });
  }
  for (const photo of meta.photos) {
    const sourceFile = photo.from.split(" ")[0] ?? "";
    const line = linesOf(sourceFile).find((candidate) => candidate.includes(`"/media/${photo.file}"`));
    const problems: string[] = [];
    if (line === undefined) problems.push(`no hay ninguna línea con /media/${photo.file} en ${sourceFile || "(sin fichero)"}`);
    else {
      if (photo.alt !== undefined && !line.includes(`"${photo.alt}"`)) problems.push(`el texto alternativo no está en su línea`);
      if (photo.focus !== undefined && !hasFocus(line, photo.focus)) {
        problems.push(`el foco ${photo.focus.x}% ${photo.focus.y}% no está en su línea`);
      }
    }
    findings.push(
      problems.length === 0
        ? { ok: true, message: `${photo.file}: ${[photo.alt === undefined ? null : "texto alternativo", photo.focus === undefined ? null : "foco"].filter(Boolean).join(" y ")} de ${photo.from}` }
        : { ok: false, message: `${photo.file} (${photo.from}): ${problems.join("; ")}` },
    );
  }
  return findings;
}

export type ContentReport = {
  pages: PagesVerification;
  legal: Finding[];
  transcribed: Finding[];
  photoMeta: Finding[];
  ok: boolean;
};

export async function verifyContent(): Promise<ContentReport> {
  const data = loadSeedData();
  const { SITE } = await loadWebSite();
  const pages = verifyPages(data.pages, SITE);
  const legal = verifyLegal(data.legal, data.site.settings, await loadWebLegal());
  const transcribed = verifyTranscribed();
  const photoMeta = verifyPhotoMeta(data.photoMeta);
  const ok = pages.ok && [...legal, ...transcribed, ...photoMeta].every((finding) => finding.ok);
  return { pages, legal, transcribed, photoMeta, ok };
}

function line(ok: boolean, message: string): string {
  return `  ${ok ? "✓" : "✗"} ${message}`;
}

/** El informe legible: una línea por comprobación o por fallo, y la lista de excepciones con su motivo. */
export function formatContentReport(report: ContentReport): string {
  const out: string[] = [];
  const { pages } = report;
  out.push("Páginas (seed/data/pages.json frente a su origen en la web)");
  const byPage = new Map<string, PageTextCheck[]>();
  for (const check of pages.texts) byPage.set(check.page, [...(byPage.get(check.page) ?? []), check]);
  for (const [page, checks] of byPage) {
    const literal = checks.filter((check) => check.status === "literal").length;
    const exceptions = checks.filter((check) => check.status === "excepción").length;
    const missing = checks.filter((check) => check.status === "falta");
    out.push(
      line(
        missing.length === 0,
        `${page}: ${plural(literal, "texto literal", "textos literales")}${exceptions > 0 ? `, ${plural(exceptions, "excepción", "excepciones")}` : ""}`,
      ),
    );
    for (const check of missing) out.push(line(false, `${page} · ${check.path}: ${check.detail}`));
  }
  for (const finding of pages.keys) if (!finding.ok) out.push(line(false, finding.message));
  out.push(`  Claves de secciones: ${pages.keys.filter((finding) => finding.ok).length} correctas, ${pages.keys.filter((finding) => !finding.ok).length} mal.`);
  out.push("", `Excepciones declaradas (${pages.exceptions.length})`);
  for (const check of pages.exceptions) {
    const { exception } = check;
    out.push(line(check.ok, `${exception.page} · ${exception.path}: «${check.text ?? ""}» ← ${exception.source}`));
    out.push(`      ${check.detail}`);
  }
  out.push("", "Legales (seed/data/legal.json resuelto con site.json frente a LEGAL_DOCS)");
  for (const finding of report.legal) out.push(line(finding.ok, finding.message));
  out.push("", "Constantes transcritas (seed/extract/transcribed.ts)");
  for (const finding of report.transcribed) out.push(line(finding.ok, finding.message));
  out.push("", "Textos alternativos, focos y portadas (seed/data/photo-meta.json)");
  for (const finding of report.photoMeta) out.push(line(finding.ok, finding.message));
  const failures =
    pages.texts.filter((check) => check.status === "falta").length +
    pages.exceptions.filter((check) => !check.ok).length +
    pages.keys.filter((finding) => !finding.ok).length +
    [...report.legal, ...report.transcribed, ...report.photoMeta].filter((finding) => !finding.ok).length;
  out.push(
    "",
    report.ok
      ? `Todo coincide: ${pages.texts.length} textos de páginas (${pages.exceptions.length} excepciones declaradas), ${report.legal.length} legales, ${report.transcribed.length} constantes y ${report.photoMeta.length} datos de fotos.`
      : `${plural(failures, "fallo", "fallos")}.`,
  );
  return `${out.join("\n")}\n`;
}

async function main(): Promise<number> {
  try {
    const report = await verifyContent();
    process.stdout.write(formatContentReport(report));
    return report.ok ? 0 : 1;
  } catch (error) {
    process.stderr.write(`${messageOf(error)}\n`);
    return 1;
  }
}

if (isMainModule(import.meta.filename)) process.exitCode = await main();
