// Textos de las páginas: la lista de las diez páginas de la web y la ficha de una, con su cabecera, lo que sale en
// Google y al compartir en redes, y sus listas de bloques (las que define el registro de GET /admin/meta).
import { api, getMeta } from "../api.js";
import { h } from "../dom.js";
import { label, PAGE } from "../format.js";
import { createForm, field, fields, listEditor, row, submit, textInput } from "../form.js";
import { imageField } from "../images.js";
import { banner, card, listRow, loadInto, pageHead, saveBar } from "../ui.js";

/** Dónde se ve cada página y qué es, en una línea. */
const PAGE_INFO = {
  home: { path: "/", text: "La primera página que se ve al entrar en la web." },
  agenda: { path: "/agenda", text: "La lista de las próximas noches." },
  galeria: { path: "/galeria", text: "Los álbumes de fotos de las noches pasadas." },
  club: { path: "/club", text: "Quiénes somos: el manifiesto, lo que nos mueve y el carrete de fotos." },
  contacto: { path: "/contacto", text: "Las formas de escribirnos y el formulario de contacto." },
  entradas: { path: "/entradas", text: "Cómo comprar y cómo entrar, con sus preguntas frecuentes." },
  propon: { path: "/eventos-privados", text: "Para colectivos y sellos que quieren hacer su noche en el club." },
  links: { path: "/links", text: "La página corta de enlaces que se pone en Instagram." },
  "not-found": { path: null, text: "Lo que se ve cuando alguien abre una dirección que no existe." },
  global: { path: null, text: "Textos que se repiten en varias páginas: la invitación a proponer una noche y el boletín." },
};

/** El nombre en castellano de cada grupo de bloques; si falta, se usa su descripción. */
const GROUP_TITLE = {
  secciones: "Encabezados de las secciones",
  frase: "Frase destacada",
  valores: "Lo que nos mueve",
  carrete: "Carrete de fotos",
  manifiesto: "Manifiesto",
  puentes: "Tarjetas del final",
  vias: "Vías de contacto",
  asuntos: "Asuntos del formulario",
  pasos: "Pasos",
  formatos: "Formatos de noche",
  tipos: "Tipos de noche del formulario",
  "propon-cta": "Invitación a proponer una noche",
  newsletter: "Bloque del boletín",
};

/** Cómo se llama un elemento de cada grupo (para los botones y los lectores de pantalla). */
const GROUP_ITEM = {
  secciones: "encabezado",
  valores: "idea",
  carrete: "foto",
  puentes: "tarjeta",
  vias: "vía",
  asuntos: "asunto",
  pasos: "paso",
  formatos: "formato",
  tipos: "tipo",
};

const PAGE_FIELDS = [
  "heroEyebrow",
  "heroTitle",
  "heroLead",
  "heroLeadLang",
  "heroAlt",
  "seoTitle",
  "seoDescription",
  "ogTitle",
  "ogDescription",
  "ogImageId",
];

const EMPTY_RULE = "Vacío: la web usa su texto de siempre.";

// ───────────────────────────────────────── La lista ────────────────────────────────────────

export function pageListScreen() {
  const body = h("div");
  loadInto(body, () => getMeta(), (meta) =>
    card(
      { class: "card-flush" },
      meta.lists.pageKeys.map((key) =>
        listRow({
          href: `#/web/paginas/${key}`,
          title: label(PAGE, key),
          meta: [PAGE_INFO[key]?.path, PAGE_INFO[key]?.text].filter(Boolean).join(" · "),
        }),
      ),
    ),
  );
  return [
    pageHead({
      title: "Textos de las páginas",
      subtitle: "Los títulos, las cabeceras y los bloques de texto de cada página de la web.",
      back: "#/web",
    }),
    body,
  ];
}

// ───────────────────────────────────────── La ficha ────────────────────────────────────────

const groupKey = (group) => `grupo-${group}`;

function asText(value) {
  return value === null || value === undefined ? "" : String(value);
}

/** Un bloque de la API como elemento del formulario: solo los campos que usa el grupo (vacío = ""). */
function blockValues(block, spec) {
  const item = {};
  for (const name of spec.fields) item[name] = name === "mediaId" ? (block?.mediaId ?? null) : asText(block?.[name]);
  return item;
}

/** Lo que se manda a la API: lo vacío, como null. */
function blockBody(item) {
  const out = {};
  for (const [name, value] of Object.entries(item)) out[name] = typeof value === "string" && value.trim() === "" ? null : value;
  return out;
}

function pageValues(page, groups) {
  const values = {};
  for (const name of PAGE_FIELDS) values[name] = name === "ogImageId" ? page.ogImageId : asText(page[name]);
  for (const [group, spec] of groups) values[groupKey(group)] = (page.blocks[group] ?? []).map((block) => blockValues(block, spec));
  return values;
}

/** La etiqueta, la pista y el tipo de cuadro de cada campo de bloque, según el grupo. */
function blockField(item, name, spec, group, media, iconListId) {
  const required = spec.required.includes(name);
  const optional = !required;
  const onlyTitle = spec.fields.length === 1 && name === "title";
  switch (name) {
    case "key":
      return fields.text(item, "key", "Clave interna", {
        optional,
        autocapitalize: "off",
        hint: "No se ve en la web: es como la web lo encuentra. Mejor no cambiarla.",
      });
    case "eyebrow":
      return fields.text(item, "eyebrow", "Antetítulo", { optional, hint: "La línea pequeña que va encima del título." });
    case "title":
      return fields.text(item, "title", onlyTitle ? "Texto de la opción" : group === "carrete" ? "Pie de foto" : "Título", {
        optional,
      });
    case "text":
      return fields.area(item, "text", group === "frase" ? "Frase" : "Texto", {
        optional,
        rows: group === "manifiesto" ? 8 : 3,
        hint:
          group === "frase"
            ? "La palabra que va entre asteriscos, *así*, sale destacada."
            : "Para separar párrafos, deja una línea en blanco.",
      });
    case "icon":
      return field("Icono", textInput(item, "icon", { list: iconListId, autocapitalize: "off", placeholder: "Ticket, Mail, Headphones…" }), {
        scope: item,
        key: "icon",
        optional,
        hint: "Nombre en inglés de un icono de lucide.dev.",
      });
    case "href":
      return fields.text(item, "href", "Enlace", {
        optional,
        autocapitalize: "off",
        placeholder: "/agenda o https://…",
        hint: "A dónde lleva al pulsarlo.",
      });
    case "ctaLabel":
      return fields.text(item, "ctaLabel", "Texto del botón", { optional, hint: "Lo que pone el botón del enlace." });
    case "lang":
      return fields.text(item, "lang", "Idioma", {
        optional,
        autocapitalize: "off",
        maxLength: 2,
        placeholder: "gl",
        hint: "Dos letras: gl si está en gallego. Vacío si está en castellano.",
      });
    case "mediaId":
      return h(
        "div.field",
        h("span.field-label", group === "carrete" ? "Foto" : "Imagen", optional ? h("span.field-optional", "opcional") : null),
        imageField({
          media: media.get(item.get("mediaId")) ?? null,
          kind: group === "carrete" ? "foto" : "imagen",
          noun: group === "carrete" ? "foto" : "imagen",
          shape: "wide",
          removable: optional,
          onChange: (picked) => {
            if (picked !== null) media.set(picked.id, picked);
            item.set("mediaId", picked?.id ?? null);
          },
        }),
        item.form.errorSlot(item.path("mediaId")),
      );
    default:
      return null;
  }
}

/** Cuántos elementos admite un grupo, dicho en una frase. */
function countRule(spec) {
  if (spec.min === spec.max) return spec.max === 1 ? "Lleva un solo elemento." : `Lleva exactamente ${spec.max}.`;
  return spec.min > 0 ? `De ${spec.min} a ${spec.max}.` : `Hasta ${spec.max}.`;
}

function groupCard(form, group, spec, media, iconListId) {
  const itemName = GROUP_ITEM[group] ?? "elemento";
  const editor = listEditor(form, groupKey(group), {
    itemName,
    addLabel: spec.max === 1 ? "Añadir el texto" : `Añadir ${itemName}`,
    // La API no admite menos de su mínimo: una lista vacía solo existe mientras nadie la ha guardado.
    min: spec.min,
    max: spec.max,
    emptyText:
      spec.min > 0
        ? "Vacío: la web enseña lo suyo de siempre. Si añades uno, la lista sustituye a la de la web y ya no se puede volver a dejar vacía."
        : "Vacío: la web enseña lo suyo de siempre.",
    newItem: () => blockValues(null, spec),
    row: (item) => {
      const parts = spec.fields.map((name) => blockField(item, name, spec, group, media, iconListId));
      // Los campos cortos van de dos en dos en pantallas anchas.
      const short = ["key", "icon", "lang", "eyebrow", "ctaLabel", "href"];
      const out = [];
      let pair = [];
      spec.fields.forEach((name, index) => {
        if (short.includes(name)) {
          pair.push(parts[index]);
          if (pair.length === 2) {
            out.push(row(...pair));
            pair = [];
          }
        } else {
          if (pair.length > 0) out.push(...pair);
          pair = [];
          out.push(parts[index]);
        }
      });
      out.push(...pair);
      return out;
    },
  });
  return card(
    { title: GROUP_TITLE[group] ?? group, hint: `${spec.description} ${countRule(spec)}` },
    editor,
  );
}

export function pageEditScreen(ctx) {
  const key = ctx.params.key;
  const body = h("div");
  loadInto(
    body,
    async () => {
      const [meta, page] = await Promise.all([getMeta(), api.get(`/pages/${encodeURIComponent(key)}`)]);
      return { meta, page };
    },
    ({ meta, page }) => editor(ctx, key, meta, page),
  );
  return [
    pageHead({
      title: label(PAGE, key),
      subtitle: PAGE_INFO[key]?.text ?? "Los textos de esta página.",
      back: "#/web/paginas",
    }),
    body,
  ];
}

function editor(ctx, key, meta, page) {
  // Encabezados de sección al final: son lo menos habitual de tocar.
  const registry = meta.blocks[key] ?? {};
  const groups = Object.entries(registry).sort(([a], [b]) => (a === "secciones") - (b === "secciones"));
  const specs = new Map(groups);

  /** Las imágenes que ya se conocen, por su número: para enseñar la de cada bloque. */
  const media = new Map();
  for (const list of Object.values(page.blocks)) for (const block of list) if (block.media) media.set(block.media.id, block.media);
  let ogImage = page.ogImage;
  let savedOgImage = ogImage;

  let saved = pageValues(page, groups);
  const form = createForm(saved);
  ctx.guard(() => form.isDirty());

  const iconListId = "iconos-conocidos";
  const knownIcons = new Set(["Ticket", "Mail", "Headphones", "Megaphone", "Users", "Camera", "Disc", "CreditCard", "IdCard", "ListChecks"]);
  for (const list of Object.values(page.blocks)) for (const block of list) if (block.icon) knownIcons.add(block.icon);

  const ogField = imageField({
    media: ogImage,
    kind: "imagen",
    noun: "imagen",
    shape: "wide",
    hint: "La que sale al compartir el enlace en WhatsApp o en redes. Mejor apaisada (1200 × 630). Sin ella, la web usa la suya.",
    onChange: (picked) => {
      ogImage = picked;
      form.set("ogImageId", picked?.id ?? null);
    },
  });

  async function save() {
    const changes = form.changes();
    const baseline = JSON.parse(JSON.stringify(saved));
    const pending = { ...changes };
    const outcome = await submit(form, async () => {
      try {
        const patch = {};
        for (const name of PAGE_FIELDS) if (name in changes) patch[name] = changes[name] === "" ? null : changes[name];
        if (Object.keys(patch).length > 0) {
          const result = await api.patch(`/pages/${encodeURIComponent(key)}`, patch);
          const fresh = pageValues(result, []);
          for (const name of PAGE_FIELDS) {
            baseline[name] = fresh[name];
            delete pending[name];
          }
          savedOgImage = result.ogImage;
        }
        for (const [group, spec] of groups) {
          const name = groupKey(group);
          if (!(name in changes)) continue;
          try {
            const result = await api.put(`/pages/${encodeURIComponent(key)}/blocks/${encodeURIComponent(group)}`, {
              items: changes[name].map(blockBody),
            });
            for (const block of result.items) if (block.media) media.set(block.media.id, block.media);
            baseline[name] = result.items.map((block) => blockValues(block, spec));
            delete pending[name];
          } catch (error) {
            // La API nombra los errores «items.2.title»: en el formulario, esa lista se llama «grupo-…».
            if (error?.fields) {
              error.fields = Object.fromEntries(
                Object.entries(error.fields).map(([path, messages]) => [path.replace(/^items/, name), messages]),
              );
            }
            throw error;
          }
        }
      } catch (error) {
        // Lo que sí se guardó queda como punto de partida; lo que falta sigue como cambio sin guardar.
        saved = baseline;
        form.reset(baseline);
        for (const [name, value] of Object.entries(pending)) form.assign(name, value);
        ogField.setMedia(ogImage);
        throw error;
      }
    }, { success: "Cambios guardados. La web los enseña en unos minutos." });
    if (!outcome.ok) return;
    saved = baseline;
    form.reset(baseline);
    ogImage = savedOgImage;
    ogField.setMedia(ogImage);
  }

  const where = PAGE_INFO[key]?.path;
  const intro = banner(
    "info",
    [
      h("strong", "Un campo vacío no es un error."),
      " Significa que la web usa su texto de siempre. Rellénalo solo si quieres cambiarlo.",
      where ? ` Esta página está en ${where}.` : null,
    ],
  );

  const head = card(
    { title: "Cabecera de la página", hint: "Lo primero que se ve, arriba del todo. " + EMPTY_RULE },
    fields.text(form, "heroEyebrow", "Antetítulo", { optional: true, hint: "La línea pequeña encima del título." }),
    fields.text(form, "heroTitle", "Título grande", { optional: true }),
    fields.area(form, "heroLead", "Entradilla", { optional: true, rows: 3, hint: "El párrafo que acompaña al título." }),
    row(
      fields.text(form, "heroLeadLang", "Idioma de la entradilla", {
        optional: true,
        maxLength: 2,
        autocapitalize: "off",
        placeholder: "gl",
        hint: "gl si está en gallego. Vacío si está en castellano.",
      }),
      fields.text(form, "heroAlt", "Descripción de la imagen de fondo", {
        optional: true,
        hint: "Para quien no ve la imagen (lectores de pantalla).",
      }),
    ),
  );

  const google = card(
    { title: "Lo que sale en Google", hint: "El título y el resumen que enseñan los buscadores en sus resultados. " + EMPTY_RULE },
    fields.text(form, "seoTitle", "Título en Google", { optional: true, hint: "Corto: unas 60 letras. También es el nombre de la pestaña del navegador." }),
    fields.area(form, "seoDescription", "Resumen en Google", { optional: true, rows: 3, hint: "Una o dos frases: unas 155 letras." }),
  );

  const social = card(
    { title: "Al compartir en redes", hint: "Lo que se ve al pegar el enlace en WhatsApp, Instagram o X. " + EMPTY_RULE },
    fields.text(form, "ogTitle", "Título al compartir", { optional: true, hint: "Vacío: el mismo que en Google." }),
    fields.area(form, "ogDescription", "Resumen al compartir", { optional: true, rows: 3, hint: "Vacío: el mismo que en Google." }),
    h("div.field", h("span.field-label", "Imagen al compartir", h("span.field-optional", "opcional")), ogField, form.errorSlot("ogImageId")),
  );

  return h(
    "div.stack",
    intro,
    head,
    groups.length === 0
      ? null
      : [
          h("h2.section-title", "Bloques de la página"),
          h("p.muted.small", "Cada lista sustituye a la de la web. Mientras una lista está vacía, la web usa la suya."),
          groups.map(([group]) => groupCard(form, group, specs.get(group), media, iconListId)),
        ],
    google,
    social,
    h("datalist", { id: iconListId }, [...knownIcons].sort().map((name) => h("option", { value: name }))),
    saveBar(form, {
      onSave: save,
      onDiscard: () => {
        ogImage = savedOgImage;
        ogField.setMedia(ogImage);
      },
    }),
  );
}
