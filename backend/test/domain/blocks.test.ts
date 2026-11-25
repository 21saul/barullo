import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { BLOCK_REGISTRY, blockGroupSpec, validateBlocks, type BlockData } from "../../src/domain/blocks.ts";
import { PAGE_KEYS, type PageKey } from "../../src/domain/lists.ts";
import { AppError } from "../../src/lib/errors.ts";

/** El error que lanza `run`, comprobando que es un AppError. */
function appErrorOf(run: () => unknown): AppError {
  try {
    run();
  } catch (error) {
    assert.ok(error instanceof AppError, `no es un AppError: ${String(error)}`);
    return error;
  }
  assert.fail("tenía que lanzar");
}

function empty(): BlockData {
  return { key: null, eyebrow: null, title: null, text: null, icon: null, mediaId: null, href: null, ctaLabel: null, lang: null };
}

// Los datos reales de la web (src/app/club/page.tsx y src/app/contacto/page.tsx), como los guardará la siembra.
const VALORES = [
  { title: "Raíces urbanas", text: "Nacimos de la música urbana española y vamos más allá: de lo urbano a lo electrónico y lo experimental." },
  { title: "Hecho a mano", text: "Un proyecto independiente y artesanal, lejos de las fórmulas repetidas." },
  { title: "Talento emergente", text: "Damos sitio a lo nuevo y a lo arriesgado: a quien empieza y suena distinto." },
  { title: "Pista segura", text: "Un sitio seguro, inclusivo y respetuoso, donde cada cual baila como quiere." },
];
const PUENTES = [
  { title: "Agenda", href: "/agenda", mediaId: 41 },
  { title: "Galería", href: "/galeria", mediaId: 27 },
];
const VIAS = [
  { key: "booking", icon: "Headphones", title: "Booking", text: "Artistas y agencias. Manda enlaces a tu música, no archivos." },
  {
    key: "propon",
    icon: "Megaphone",
    title: "Propón una noche",
    text: "Colectivos y sellos con una fiesta que encaje en el club.",
    href: "/eventos-privados",
    ctaLabel: "Ver cómo funciona",
  },
  { key: "general", icon: "Mail", title: "General y prensa", text: "Dudas, acreditaciones, objetos perdidos y todo lo demás." },
];

/** El registro de la ficha: página, grupo, campos, obligatorios, mínimo y máximo. */
const EXPECTED: [PageKey, string, string[], string[], number, number][] = [
  ["global", "propon-cta", ["title", "text"], ["title", "text"], 1, 1],
  ["global", "newsletter", ["title", "text"], ["title", "text"], 1, 1],
  ["club", "frase", ["text", "lang"], ["text"], 1, 1],
  ["club", "valores", ["title", "text"], ["title", "text"], 1, 6],
  ["club", "carrete", ["mediaId", "title"], ["mediaId", "title"], 1, 12],
  ["club", "manifiesto", ["text", "lang"], ["text"], 1, 1],
  ["club", "puentes", ["title", "href", "mediaId"], ["title", "href", "mediaId"], 2, 2],
  ["entradas", "pasos", ["icon", "title", "text"], ["title", "text"], 1, 6],
  ["propon", "formatos", ["icon", "title", "text"], ["title", "text"], 1, 6],
  ["propon", "pasos", ["title", "text"], ["title", "text"], 1, 6],
  ["propon", "tipos", ["title"], ["title"], 1, 10],
  ["contacto", "vias", ["key", "icon", "title", "text", "href", "ctaLabel"], ["key", "title", "text"], 1, 4],
  ["contacto", "asuntos", ["title"], ["title"], 1, 10],
];

describe("registro de bloques (plan §9)", () => {
  test("cada grupo tiene los campos, los obligatorios y los límites de la ficha, y una descripción", () => {
    for (const [pageKey, group, fields, required, min, max] of EXPECTED) {
      const spec = blockGroupSpec(pageKey, group);
      assert.ok(spec, `${pageKey}/${group}`);
      assert.deepEqual([...spec.fields].sort(), [...fields].sort(), `${pageKey}/${group}`);
      assert.deepEqual([...spec.required].sort(), [...required].sort(), `${pageKey}/${group}`);
      assert.equal(spec.min, min, `${pageKey}/${group}`);
      assert.equal(spec.max, max, `${pageKey}/${group}`);
      assert.ok(spec.description.length > 10, `${pageKey}/${group} sin descripción`);
      for (const field of spec.required) assert.ok(spec.fields.includes(field), `${pageKey}/${group}: ${field}`);
    }
    assert.equal(blockGroupSpec("contacto", "vias")?.uniqueKey, true);
  });

  test("secciones existe en las diez páginas, con key obligatoria y única, de 0 a 20", () => {
    for (const pageKey of PAGE_KEYS) {
      const spec = blockGroupSpec(pageKey, "secciones");
      assert.ok(spec, pageKey);
      assert.deepEqual([...spec.fields], ["key", "eyebrow", "title", "text"]);
      assert.deepEqual([...spec.required], ["key"]);
      assert.equal(spec.min, 0);
      assert.equal(spec.max, 20);
      assert.equal(spec.uniqueKey, true);
    }
  });

  test("home, agenda, galeria, links y not-found solo tienen secciones; las diez páginas están en el registro", () => {
    assert.deepEqual(Object.keys(BLOCK_REGISTRY).sort(), [...PAGE_KEYS].sort());
    for (const pageKey of ["home", "agenda", "galeria", "links", "not-found"] as const) {
      assert.deepEqual(Object.keys(BLOCK_REGISTRY[pageKey]), ["secciones"], pageKey);
    }
    const groups = Object.entries(BLOCK_REGISTRY).flatMap(([pageKey, byGroup]) =>
      Object.keys(byGroup).map((group) => `${pageKey}/${group}`),
    );
    assert.equal(groups.length, EXPECTED.length + PAGE_KEYS.length);
  });

  test("el registro no se puede modificar por error", () => {
    assert.ok(Object.isFrozen(BLOCK_REGISTRY));
    assert.ok(Object.isFrozen(BLOCK_REGISTRY.club));
    assert.ok(Object.isFrozen(BLOCK_REGISTRY.club["valores"]));
    assert.ok(Object.isFrozen(BLOCK_REGISTRY.club["valores"]?.fields));
  });

  test("blockGroupSpec da null para un grupo que la página no tiene, también para nombres de Object", () => {
    assert.equal(blockGroupSpec("home", "valores"), null);
    assert.equal(blockGroupSpec("club", "no-existe"), null);
    assert.equal(blockGroupSpec("club", "constructor"), null);
    assert.equal(blockGroupSpec("club", "__proto__"), null);
    assert.equal(blockGroupSpec("otra" as PageKey, "secciones"), null);
  });
});

describe("validateBlocks: lo que rechaza (criterio 7)", () => {
  test("un grupo desconocido para esa página da 404 not_found", () => {
    for (const [pageKey, group] of [
      ["club", "no-existe"],
      ["home", "valores"],
      ["global", "constructor"],
    ] as const) {
      const error = appErrorOf(() => validateBlocks(pageKey, group, []));
      assert.equal(error.status, 404);
      assert.equal(error.code, "not_found");
    }
  });

  test("un campo obligatorio ausente da 400 en items.<n>.<campo>", () => {
    const error = appErrorOf(() =>
      validateBlocks("club", "valores", [{ title: "Raíces urbanas", text: "Texto." }, { title: "Sin texto" }]),
    );
    assert.equal(error.status, 400);
    assert.equal(error.code, "validation_error");
    assert.deepEqual(error.fields, { "items.1.text": ["Hace falta este campo."] });
  });

  test("un obligatorio vacío o con solo espacios cuenta como ausente", () => {
    const error = appErrorOf(() => validateBlocks("club", "valores", [{ title: "   ", text: "Texto.", eyebrow: null }]));
    assert.deepEqual(error.fields, { "items.0.title": ["Hace falta este campo."] });
  });

  test("un exceso de elementos da 400 en items", () => {
    const seven = Array.from({ length: 7 }, (_, index) => ({ title: `Valor ${index}`, text: "Texto." }));
    const error = appErrorOf(() => validateBlocks("club", "valores", seven));
    assert.equal(error.status, 400);
    assert.deepEqual(error.fields, { items: ["Como mucho 6 elementos."] });
  });

  test("menos de los que hacen falta también da 400 en items, y una lista vacía solo vale donde el mínimo es 0", () => {
    assert.deepEqual(appErrorOf(() => validateBlocks("club", "puentes", [PUENTES[0]])).fields, {
      items: ["Tiene que tener 2 elementos."],
    });
    assert.deepEqual(appErrorOf(() => validateBlocks("club", "valores", [])).fields, { items: ["Como mínimo 1 elemento."] });
    assert.deepEqual(appErrorOf(() => validateBlocks("global", "newsletter", [])).fields, {
      items: ["Tiene que tener 1 elemento."],
    });
    assert.deepEqual(validateBlocks("home", "secciones", []), []);
  });

  test("un campo que el grupo no admite tiene que venir vacío: con contenido, 400 en su ruta", () => {
    const error = appErrorOf(() =>
      validateBlocks("club", "valores", [{ title: "Raíces urbanas", text: "Texto.", icon: "Star", href: "" }]),
    );
    assert.deepEqual(error.fields, { "items.0.icon": ["Este grupo no admite este campo: tiene que ir vacío."] });
  });

  test("un campo que no es de bloque se rechaza", () => {
    const error = appErrorOf(() => validateBlocks("club", "valores", [{ title: "Raíces", text: "Texto.", color: "" }]));
    assert.deepEqual(error.fields, { "items.0.color": ["No es un campo de bloque."] });
  });

  test("una key repetida donde es única da 400 en la segunda", () => {
    const error = appErrorOf(() =>
      validateBlocks("contacto", "vias", [
        { key: "booking", title: "Booking", text: "Uno." },
        { key: "general", title: "General", text: "Dos." },
        { key: "booking", title: "Otra", text: "Tres." },
      ]),
    );
    assert.deepEqual(error.fields, { "items.2.key": ["Esa clave ya la tiene otro elemento del grupo."] });
    const sections = appErrorOf(() =>
      validateBlocks("agenda", "secciones", [{ key: "proximas" }, { key: "proximas", title: "Otra vez" }]),
    );
    assert.deepEqual(sections.fields, { "items.1.key": ["Esa clave ya la tiene otro elemento del grupo."] });
  });

  test("cada campo con su regla: key slug, textos cortos y largo, href, mediaId entero positivo y lang de dos letras", () => {
    const error = appErrorOf(() =>
      validateBlocks("contacto", "vias", [
        { key: "Con Mayúsculas", title: "t".repeat(192), text: "Texto.", href: "javascript:alert(1)" },
        { key: "bien", title: "Una\nlínea", text: "x".repeat(20_001), ctaLabel: 12 },
      ]),
    );
    assert.deepEqual(error.fields, {
      "items.0.key": ["Solo minúsculas, números y guiones."],
      "items.0.title": ["Como mucho 191 caracteres."],
      "items.0.href": [
        "No es un enlace válido: tiene que ser una dirección http(s), mailto:, tel: o una ruta que empiece por /.",
      ],
      "items.1.title": ["Tiene que ser una sola línea."],
      "items.1.text": ["Como mucho 20000 caracteres."],
      "items.1.ctaLabel": ["Tiene que ser texto."],
    });
    const media = appErrorOf(() =>
      validateBlocks("club", "carrete", [
        { mediaId: 0, title: "La pista" },
        { mediaId: 1.5, title: "La cabina" },
        { mediaId: "3", title: "Bajo el neón" },
      ]),
    );
    assert.deepEqual(media.fields, {
      "items.0.mediaId": ["Tiene que ser el número de una imagen (un entero positivo)."],
      "items.1.mediaId": ["Tiene que ser el número de una imagen (un entero positivo)."],
      "items.2.mediaId": ["Tiene que ser el número de una imagen (un entero positivo)."],
    });
    const lang = appErrorOf(() => validateBlocks("club", "frase", [{ text: "Música feita.", lang: "GAL" }]));
    assert.deepEqual(lang.fields, {
      "items.0.lang": ["Tiene que ser un código de idioma de dos letras minúsculas, como gl o es."],
    });
  });

  test("lo que no es una lista, o un elemento que no es un objeto, se rechaza con su ruta", () => {
    assert.deepEqual(appErrorOf(() => validateBlocks("club", "valores", { title: "x" })).fields, {
      items: ["Tiene que ser una lista."],
    });
    assert.deepEqual(appErrorOf(() => validateBlocks("club", "valores", ["texto", null])).fields, {
      "items.0": ["Cada elemento tiene que ser un objeto."],
      "items.1": ["Cada elemento tiene que ser un objeto."],
    });
  });

  test("varios problemas a la vez salen todos, cada uno en su ruta", () => {
    const seven = Array.from({ length: 7 }, (_, index) => ({ title: `Valor ${index}`, text: index === 3 ? "" : "Texto." }));
    const error = appErrorOf(() => validateBlocks("club", "valores", seven));
    assert.deepEqual(error.fields, { items: ["Como mucho 6 elementos."], "items.3.text": ["Hace falta este campo."] });
    assert.equal(error.message, "Revisa los campos marcados.");
  });
});

describe("validateBlocks: lo que acepta", () => {
  test("los datos reales de club/valores (4): normalizados y con los nueve campos", () => {
    const blocks = validateBlocks("club", "valores", VALORES);
    assert.equal(blocks.length, 4);
    assert.deepEqual(blocks[0], { ...empty(), title: "Raíces urbanas", text: VALORES[0]?.text ?? "" });
    assert.deepEqual(
      blocks.map((block) => block.title),
      VALORES.map((valor) => valor.title),
    );
  });

  test("los datos reales de club/puentes (2), con su imagen", () => {
    assert.deepEqual(validateBlocks("club", "puentes", PUENTES), [
      { ...empty(), title: "Agenda", href: "/agenda", mediaId: 41 },
      { ...empty(), title: "Galería", href: "/galeria", mediaId: 27 },
    ]);
  });

  test("los datos reales de contacto/vias (3): las que van a un correo, sin enlace ni texto del enlace", () => {
    const blocks = validateBlocks("contacto", "vias", VIAS);
    assert.deepEqual(blocks[0], { ...empty(), key: "booking", icon: "Headphones", title: "Booking", text: VIAS[0]?.text ?? "" });
    assert.deepEqual(blocks[1], {
      ...empty(),
      key: "propon",
      icon: "Megaphone",
      title: "Propón una noche",
      text: "Colectivos y sellos con una fiesta que encaje en el club.",
      href: "/eventos-privados",
      ctaLabel: "Ver cómo funciona",
    });
    assert.equal(blocks[2]?.href, null);
    assert.equal(blocks[2]?.ctaLabel, null);
  });

  test("normaliza: recorta, une \\r\\n, vacío opcional a null; el manifiesto conserva sus párrafos y su idioma", () => {
    const [frase] = validateBlocks("club", "frase", [{ text: "  Música feita para conectar coa *pista*. ", lang: " gl " }]);
    assert.deepEqual(frase, { ...empty(), text: "Música feita para conectar coa *pista*.", lang: "gl" });
    const [manifesto] = validateBlocks("club", "manifiesto", [{ text: "Primeiro.\r\n\r\nSegundo.", lang: "" }]);
    assert.deepEqual(manifesto, { ...empty(), text: "Primeiro.\n\nSegundo." });
    const [section] = validateBlocks("club", "secciones", [{ key: "del-manifiesto", eyebrow: "Del manifiesto", title: null, text: " " }]);
    assert.deepEqual(section, { ...empty(), key: "del-manifiesto", eyebrow: "Del manifiesto" });
  });
});
