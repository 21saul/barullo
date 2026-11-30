// Textos legales: la lista (aviso legal, privacidad, cookies…) y la ficha de cada uno, con sus secciones. Los textos
// guardan marcadores como {{site.email}} que la web cambia por los datos del club al enseñarlos.
import { api, getMeta } from "../api.js";
import { h } from "../dom.js";
import { formatDay, today } from "../format.js";
import { createForm, fields, listEditor, row, submit } from "../form.js";
import { banner, button, card, confirmDialog, empty, linkButton, listRow, loadInto, pageHead, saveBar, toast } from "../ui.js";

/** Lo que pone la web en lugar de cada marcador. */
const MARKER_MEANING = {
  "site.name": "El nombre del club, como se lee en la web.",
  "site.legalName": "La razón social: el nombre legal de la empresa.",
  "site.taxId": "El CIF o NIF.",
  "site.url": "La dirección de la web.",
  "site.email": "El correo de contacto.",
  "site.phone": "El teléfono.",
  "site.street": "La calle y el número.",
  "site.postalCode": "El código postal.",
  "site.city": "La ciudad.",
  "site.region": "La provincia o comunidad.",
  "site.minAge": "La edad mínima para entrar.",
  "media.credits": "La lista de autorías y licencias de las imágenes. Va sola, como único párrafo de su sección.",
};

const NEW = "nuevo";

// ───────────────────────────────────────── La lista ────────────────────────────────────────

export function legalListScreen() {
  const body = h("div");
  loadInto(body, () => api.get("/legal"), (result) =>
    result.items.length === 0
      ? empty({
          icon: "file",
          title: "No hay ningún texto legal",
          action: linkButton("Nuevo texto legal", `#/web/legales/${NEW}`, { variant: "primary", icon: "plus" }),
        })
      : card(
          { class: "card-flush" },
          result.items.map((doc) =>
            listRow({
              href: `#/web/legales/${doc.id}`,
              title: doc.title,
              meta: `/legal/${doc.slug} · Actualizado el ${formatDay(doc.updatedOn, { year: true })}`,
            }),
          ),
        ),
  );
  return [
    pageHead({
      title: "Textos legales",
      subtitle: "El aviso legal, la privacidad, las cookies y demás páginas legales, enlazadas al pie de la web.",
      back: "#/web",
      actions: [linkButton("Nuevo", `#/web/legales/${NEW}`, { variant: "primary", icon: "plus" })],
    }),
    body,
  ];
}

// ───────────────────────────────────────── La ficha ────────────────────────────────────────

function docValues(doc) {
  return {
    title: doc.title,
    description: doc.description,
    updatedOn: doc.updatedOn,
    slug: doc.slug,
    sections: doc.sections.map((section) => ({ heading: section.heading, body: [...section.body] })),
  };
}

/** La ayuda plegable con los marcadores que admiten los textos. */
function markersHelp(meta) {
  const names = [...meta.markers.site, ...meta.markers.media];
  return h(
    "details.fold",
    h("summary", h("span", "Datos que se rellenan solos", h("span.fold-hint", " · {{site.email}} y compañía"))),
    h(
      "div.fold-body",
      h(
        "p.small",
        "Escribe uno de estos marcadores, con sus dos llaves, donde quieras que salga ese dato. La web lo cambia por el ",
        "dato que tenga guardado en «Datos del club»: así, si cambia el correo, no hay que tocar los textos legales. ",
        "Si el dato está vacío, la web pone «[PENDIENTE]».",
      ),
      h(
        "dl.facts",
        names.map((name) => h("div", h("dt", `{{${name}}}`), h("dd", MARKER_MEANING[name] ?? "Un dato del club."))),
      ),
      linkButton("Ver los datos del club", "#/web/club", { size: "sm", icon: "arrow-right" }),
    ),
  );
}

export function legalEditScreen(ctx) {
  const isNew = ctx.params.slug === NEW;
  const id = isNew ? null : Number(ctx.params.slug);
  const body = h("div");
  loadInto(
    body,
    async () => {
      const [meta, doc] = await Promise.all([getMeta(), isNew ? null : api.get(`/legal/${id}`)]);
      return { meta, doc };
    },
    ({ meta, doc }) => editor(ctx, id, meta, doc),
  );
  return body;
}

function editor(ctx, id, meta, doc) {
  const isNew = doc === null;
  const form = createForm(
    isNew
      ? { title: "", description: "", updatedOn: today(meta.tz), slug: "", sections: [{ heading: "", body: [] }] }
      : docValues(doc),
  );
  ctx.guard(() => form.isDirty() || (isNew && form.values.title !== ""));

  async function save() {
    const outcome = await submit(
      form,
      () => (isNew ? api.post("/legal", form.values) : api.put(`/legal/${id}`, form.values)),
      { success: isNew ? "Texto legal creado" : "Cambios guardados. La web los enseña en unos minutos." },
    );
    if (!outcome.ok) return;
    if (isNew) {
      ctx.navigate(`#/web/legales/${outcome.result.id}`, { replace: true, force: true });
      return;
    }
    form.reset(docValues(outcome.result));
  }

  async function remove() {
    const sure = await confirmDialog({
      title: `¿Borrar «${doc.title}»?`,
      text: "Deja de verse en la web y su dirección da «página no encontrada». Si está en el menú del pie, quítalo también de allí. No se puede deshacer.",
      confirmLabel: "Borrar",
      danger: true,
    });
    if (!sure) return;
    try {
      await api.del(`/legal/${id}`);
      toast("Texto legal borrado");
      ctx.navigate("#/web/legales", { force: true });
    } catch (error) {
      toast(error.message, "error");
    }
  }

  const sections = listEditor(form, "sections", {
    itemName: "sección",
    addLabel: "Añadir sección",
    min: 1,
    max: 50,
    newItem: () => ({ heading: "", body: [] }),
    row: (section) => [
      fields.text(section, "heading", "Encabezado", { placeholder: "1. Quiénes somos" }),
      fields.area(section, "body", "Texto", {
        paragraphs: true,
        rows: 5,
        hint: "Deja una línea en blanco entre párrafos. Para la lista de créditos de las imágenes, escribe solo {{media.credits}}.",
      }),
    ],
  });

  const publicPath = isNew ? null : `/legal/${doc.slug}`;
  return [
    pageHead({
      title: isNew ? "Nuevo texto legal" : doc.title,
      subtitle: isNew ? "Una página legal más, que se verá en /legal/… de la web." : `Se ve en ${publicPath} de la web.`,
      back: "#/web/legales",
    }),
    h(
      "div.stack",
      isNew
        ? banner("info", "Para que se pueda encontrar, añade después su enlace al menú «Pie: enlaces legales» en «Menús».")
        : null,
      card(
        "Lo básico",
        fields.text(form, "title", "Título", { placeholder: "Política de privacidad" }),
        fields.text(form, "description", "Resumen", {
          hint: "Una frase debajo del título. También es lo que enseña Google. Admite los datos que se rellenan solos.",
        }),
        row(
          fields.date(form, "updatedOn", "Última actualización", { hint: "La fecha que la web enseña como «Actualizado el…»." }),
          fields.text(form, "slug", "Dirección en la web", {
            autocapitalize: "off",
            placeholder: "privacidad",
            hint: "Lo que va detrás de /legal/. Solo minúsculas, números y guiones. Si la cambias, los enlaces ya compartidos dejan de funcionar.",
          }),
        ),
      ),
      markersHelp(meta),
      card({ title: "Secciones", hint: "En el orden en que salen en la página. Cada una con su encabezado y su texto." }, sections),
      isNew
        ? null
        : card(
            { title: "Borrar", hint: "Quita este texto de la web para siempre." },
            h("div", button("Borrar este texto", { variant: "danger", icon: "trash", onClick: remove })),
          ),
      saveBar(form, { onSave: save, saveLabel: isNew ? "Crear texto legal" : "Guardar cambios", always: isNew }),
    ),
  ];
}
