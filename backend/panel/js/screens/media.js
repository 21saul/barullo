// Imágenes: todo lo que se ha subido (carteles, fotos y otras imágenes), con su descripción, su punto de enfoque,
// sus créditos y dónde se usa cada una.
import { api, getMeta, mediaSrc } from "../api.js";
import { h, mount } from "../dom.js";
import { count, formatBytes, formatInstant, MEDIA_KIND } from "../format.js";
import { createForm, fields, row, selectInput, submit } from "../form.js";
import { fileProblem, pickFiles, picture, uploadImage } from "../images.js";
import { banner, button, card, confirmDialog, empty, linkButton, loadInto, modal, pageHead, tabs, toast } from "../ui.js";

const PAGE_SIZE = 60;

const FILTERS = [
  { id: "todas", label: "Todas", query: {} },
  { id: "cartel", label: "Carteles", query: { kind: "cartel" } },
  { id: "foto", label: "Fotos", query: { kind: "foto" } },
  { id: "imagen", label: "Otras", query: { kind: "imagen" } },
  { id: "sin-usar", label: "Sin usar", query: { unused: true } },
];

const UPLOAD_KINDS = [
  { value: "imagen", label: "Imagen para la web (tal cual, sin marca de agua)" },
  { value: "cartel", label: "Cartel de una noche" },
  { value: "foto", label: "Foto con la marca de agua de Barullo" },
];

/** Las frases que dicen dónde se usa una imagen, con enlaces a las noches. */
function usageLines(usage) {
  const nights = (ids, text) =>
    ids.length === 0
      ? null
      : h(
          "li",
          `${text} ${count(ids.length, "noche")}: `,
          ids.slice(0, 6).map((id, index) => [index > 0 ? ", " : null, h("a", { href: `#/noches/${id}` }, `ver la ${index + 1}.ª`)]),
          ids.length > 6 ? "…" : null,
        );
  return [
    nights(usage.flyerOf, "Es el cartel de"),
    nights(usage.coverOf, "Es la portada del álbum de"),
    nights(usage.albumOf, "Está en el álbum de"),
    usage.artists > 0 ? h("li", `Es la foto de ${count(usage.artists, "artista")}.`) : null,
    usage.pageBlocks > 0 ? h("li", `Sale en ${count(usage.pageBlocks, "bloque", "bloques")} de las páginas de la web.`) : null,
    usage.pages > 0 ? h("li", `Es la imagen para redes de ${count(usage.pages, "página")}.`) : null,
    usage.site ? h("li", "Es la imagen del club (la que ven los buscadores).") : null,
  ].filter((line) => line !== null);
}

export function mediaScreen(ctx) {
  let filter = FILTERS.find((item) => item.id === ctx.query.get("ver")) ?? FILTERS[0];
  const list = h("div");
  let tz = "Europe/Madrid";
  getMeta()
    .then((meta) => {
      tz = meta.tz;
    })
    .catch(() => {});

  function show() {
    let page = 1;
    let shown = 0;
    const grid = h("div.photo-grid");
    const more = h("div.pager");
    const total = h("p.muted.small");
    const loadPage = async () => {
      const result = await api.get("/media", { query: { ...filter.query, page, pageSize: PAGE_SIZE } });
      for (const media of result.items) {
        grid.append(
          h(
            "button.photo",
            { type: "button", title: media.alt || `Imagen ${media.id}`, onclick: () => openDetail(media.id) },
            picture(media, { alt: media.alt || `${MEDIA_KIND[media.kind] ?? "Imagen"} sin descripción`, thumb: true }),
          ),
        );
      }
      shown += result.items.length;
      total.textContent =
        filter.id === "sin-usar"
          ? `${count(result.total, "imagen que no se usa", "imágenes que no se usan")} en ningún sitio de la web. Se pueden borrar para hacer limpieza.`
          : `${count(result.total, "imagen", "imágenes")}. Toca una para ver dónde se usa o cambiar su descripción.`;
      mount(
        more,
        shown < result.total
          ? button("Ver más", {
              onClick: async () => {
                page += 1;
                await loadPage();
              },
            })
          : null,
      );
      return result;
    };
    loadInto(list, loadPage, (result) =>
      result.total === 0
        ? card(
            empty(
              filter.id === "sin-usar"
                ? { icon: "ok", title: "Todo lo subido se está usando", text: "No hay ninguna imagen suelta que limpiar." }
                : { icon: "image", title: "Todavía no hay ninguna", text: "Las imágenes aparecen aquí cuando se suben desde una noche, un álbum o esta misma pantalla." },
            ),
          )
        : [total, grid, more],
    );
  }

  // ── La ficha de una imagen ──

  function openDetail(id) {
    const body = h("div.stack");
    const handle = modal({ title: "Imagen", wide: true, autofocus: false, body });
    loadInto(
      body,
      () => api.get(`/media/${id}`),
      (media) => detail(media, handle),
    );
  }

  function detail(media, handle) {
    const form = createForm({
      alt: media.alt ?? "",
      focusX: media.focus.x,
      focusY: media.focus.y,
      creditTitle: media.creditTitle ?? "",
      author: media.author ?? "",
      license: media.license ?? "",
      sourceUrl: media.sourceUrl ?? "",
    });
    const used = usageLines(media.usage);

    // El punto de enfoque: lo que la web mantiene a la vista cuando recorta la imagen.
    const dot = h("span.focus-dot");
    const placeDot = () => {
      dot.style.left = `${form.values.focusX}%`;
      dot.style.top = `${form.values.focusY}%`;
    };
    placeDot();
    const picker = h(
      "button.focus-picker",
      {
        type: "button",
        "aria-label": "Elegir el punto de enfoque tocando sobre la imagen",
        onclick: (event) => {
          const box = picker.getBoundingClientRect();
          form.set("focusX", Math.max(0, Math.min(100, Math.round(((event.clientX - box.left) / box.width) * 100))));
          form.set("focusY", Math.max(0, Math.min(100, Math.round(((event.clientY - box.top) / box.height) * 100))));
          placeDot();
        },
      },
      picture(media, { alt: "" }),
      dot,
    );

    const save = button("Guardar", {
      variant: "primary",
      icon: "check",
      onClick: async () => {
        if (!form.isDirty()) {
          handle.close();
          return;
        }
        const outcome = await submit(form, () => api.patch(`/media/${media.id}`, form.changes()), { success: "Imagen guardada" });
        if (outcome.ok) {
          handle.close();
          show();
        }
      },
    });

    const remove = button("Borrar", {
      variant: "danger",
      icon: "trash",
      disabled: used.length > 0,
      onClick: async () => {
        const sure = await confirmDialog({
          title: "¿Borrar esta imagen?",
          text: "Se borra del servidor. No se puede deshacer.",
          confirmLabel: "Borrar la imagen",
          danger: true,
        });
        if (!sure) return;
        try {
          await api.del(`/media/${media.id}`);
          toast("Imagen borrada");
          handle.close();
          show();
        } catch (error) {
          toast(error.message, "error");
        }
      },
    });

    return [
      h(
        "div.field",
        h("span.field-label", "Punto de enfoque"),
        picker,
        h("p.field-hint", "Toca sobre lo importante de la imagen (una cara, el nombre del cartel): cuando la web la recorte, eso se queda a la vista."),
      ),
      fields.text(form, "alt", "Descripción", {
        optional: true,
        maxLength: 191,
        placeholder: "Qué se ve en la imagen",
        hint: "Una frase para quien no puede verla y para los buscadores.",
      }),
      h(
        "details.fold",
        h("summary", h("span", "Autoría y licencia", h("span.fold-hint", " · solo si la imagen es de otra persona"))),
        h(
          "div.fold-body",
          h("p.field-hint", "Si rellenas la licencia, la imagen aparece en la página de créditos de la web."),
          row(
            fields.text(form, "creditTitle", "Título de la obra", { optional: true }),
            fields.text(form, "author", "Quién la hizo", { optional: true }),
          ),
          row(
            fields.text(form, "license", "Licencia", { optional: true, placeholder: "CC BY 4.0" }),
            fields.text(form, "sourceUrl", "De dónde sale", { optional: true, type: "url", placeholder: "https://…" }),
          ),
        ),
      ),
      h(
        "div.field",
        h("span.field-label", "Dónde se usa"),
        used.length === 0
          ? banner("info", "No se usa en ningún sitio de la web. Si no la vas a usar, puedes borrarla.")
          : [h("ul.muted.small", used), h("p.field-hint", "Para poder borrarla, antes hay que quitarla de esos sitios.")],
      ),
      h(
        "p.muted.small",
        `${MEDIA_KIND[media.kind] ?? "Imagen"} · ${media.width} × ${media.height} px · ${formatBytes(media.bytes)} · subida el ${formatInstant(media.createdAt, tz)}`,
        media.hasWatermark ? " · con marca de agua" : "",
      ),
      h(
        "div.inline",
        save,
        linkButton("Abrir a tamaño completo", mediaSrc(media), { icon: "external", external: true, variant: "ghost" }),
        remove,
      ),
    ];
  }

  // ── Subir desde aquí ──

  function openUpload() {
    const form = createForm({ kind: "imagen" });
    const progress = h("div.upload-list");
    let busy = false;
    const handle = modal({
      title: "Subir imágenes",
      autofocus: false,
      body: [
        h(
          "div.field",
          h("label.field-label", "Qué vas a subir"),
          selectInput(form, "kind", UPLOAD_KINDS),
          h("p.field-hint", "Las fotos de una noche es mejor subirlas desde su álbum, en «Fotos»: así quedan ya colocadas."),
        ),
        h(
          "div",
          button("Elegir las imágenes", {
            variant: "primary",
            icon: "upload",
            onClick: async () => {
              if (busy) return;
              const files = await pickFiles({ multiple: true });
              if (files.length === 0) return;
              busy = true;
              let done = 0;
              for (const file of files) {
                const bar = h("div.progress-bar");
                const state = h("span.upload-status", "Subiendo…");
                const item = h("div.upload-item", h("span.upload-name", file.name), state, h("div.progress", bar));
                progress.append(item);
                const problem = fileProblem(file);
                try {
                  if (problem !== null) throw new Error(problem);
                  await uploadImage(file, {
                    kind: form.values.kind,
                    onProgress: (fraction) => {
                      bar.style.width = `${Math.round(fraction * 100)}%`;
                    },
                  });
                  bar.style.width = "100%";
                  state.textContent = "Lista";
                  item.classList.add("is-done");
                  done += 1;
                } catch (error) {
                  state.textContent = error.fields?.file?.join(" ") ?? error.message;
                  item.classList.add("is-error");
                }
              }
              busy = false;
              show();
              if (done === files.length) {
                handle.close();
                toast(done === 1 ? "Imagen subida" : `${done} imágenes subidas`);
              }
            },
          }),
        ),
        progress,
      ],
    });
  }

  show();
  return [
    pageHead({
      title: "Imágenes",
      subtitle: "Todo lo que se ha subido: carteles, fotos de los álbumes y otras imágenes de la web.",
      actions: [button("Subir", { icon: "upload", onClick: openUpload })],
    }),
    tabs(
      FILTERS.map((item) => ({ id: item.id, label: item.label })),
      filter.id,
      (id) => {
        filter = FILTERS.find((item) => item.id === id) ?? FILTERS[0];
        history.replaceState(null, "", id === "todas" ? "#/imagenes" : `#/imagenes?ver=${id}`);
        show();
      },
    ),
    list,
  ];
}
