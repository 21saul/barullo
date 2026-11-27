// Imágenes: elegir ficheros, subirlos, enseñarlos y el campo «una imagen» de los formularios.
import { api, ApiError, mediaSrc, thumbSrc } from "./api.js";
import { h, mount } from "./dom.js";
import { MEDIA_KIND } from "./format.js";
import { icon } from "./icons.js";
import { button, empty, loadInto, modal, tabs } from "./ui.js";

/** Lo que admite la API. Con esta lista, el iPhone convierte solo sus fotos HEIC a JPEG al elegirlas. */
export const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif"];
const MAX_MEGABYTES = 25;

const WRONG_TYPE =
  "Este formato no vale. Sube la imagen en JPG, PNG o WebP (una foto de iPhone en HEIC hay que exportarla antes a JPG).";
const TOO_BIG = `Pesa demasiado: como mucho ${MAX_MEGABYTES} MB por imagen.`;

/** Por qué no se puede subir ese fichero, o null si vale. Lo definitivo lo decide el servidor. */
export function fileProblem(file) {
  // Algunos teléfonos no dicen el tipo: entonces decide el servidor, que mira el contenido.
  if (file.type !== "" && !ACCEPTED_TYPES.includes(file.type)) return WRONG_TYPE;
  if (file.size > MAX_MEGABYTES * 1024 * 1024) return TOO_BIG;
  return null;
}

/**
 * Abre el selector de ficheros del sistema (en el móvil, la galería o la cámara). Hay que llamarla directamente
 * desde el clic de un botón. Devuelve los ficheros elegidos; ninguno si se cancela.
 */
export function pickFiles(options = {}) {
  return new Promise((resolve) => {
    const input = h("input", {
      type: "file",
      accept: ACCEPTED_TYPES.join(","),
      multiple: options.multiple === true,
      hidden: true,
    });
    const finish = (files) => {
      input.remove();
      resolve(files);
    };
    input.addEventListener("change", () => finish([...(input.files ?? [])]));
    input.addEventListener("cancel", () => finish([]));
    document.body.append(input);
    input.click();
  });
}

/**
 * Sube una imagen y devuelve su ficha (`{ id, src, width, height, alt, … }`).
 *   kind      "foto" (lleva marca de agua), "cartel" o "imagen"
 *   eventId   solo con "foto": la añade al final del álbum de esa noche
 *   alt       texto alternativo
 *   onProgress(fracción), signal (para cancelar)
 */
export async function uploadImage(file, options) {
  const problem = fileProblem(file);
  if (problem !== null) throw new ApiError(415, "unsupported_media_type", problem);
  const result = await api.upload(
    "/media",
    { kind: options.kind, alt: options.alt, eventId: options.eventId, file },
    { onProgress: options.onProgress, signal: options.signal },
  );
  return result.media;
}

/**
 * Una imagen de la API como `<img>`, cargada solo cuando va a verse.
 *   thumb   true para usar su miniatura (rejillas, filas, vistas previas pequeñas): pesa unas veinte veces menos
 *   alt     texto alternativo; por defecto, el de la imagen
 */
export function picture(media, options = {}) {
  const image = h("img", {
    class: options.class,
    src: options.thumb === true ? thumbSrc(media) : mediaSrc(media),
    alt: options.alt ?? media.alt ?? "",
    width: media.width,
    height: media.height,
    loading: "lazy",
    decoding: "async",
    draggable: false,
  });
  if (options.thumb === true) {
    // Si la miniatura no se pudiera hacer, se enseña la imagen entera.
    image.addEventListener(
      "error",
      () => {
        image.src = mediaSrc(media);
      },
      { once: true },
    );
  }
  return image;
}

/** La miniatura de una fila: la imagen o, si no hay, un hueco con un icono. */
export function thumb(media, options = {}) {
  const shape = options.square === true ? "thumb thumb-square" : "thumb";
  if (media === null || media === undefined) {
    return h("div", { class: `${shape} thumb-empty` }, icon(options.icon ?? "image", { size: 20 }));
  }
  return picture(media, { class: shape, alt: "", thumb: true });
}

// ─────────────────────────────── Elegir una imagen ya subida ──────────────────────────────

const PAGE_SIZE = 48;

/**
 * Abre la ventana con las imágenes ya subidas y devuelve la que se elija (o null si se cierra).
 *   kind   el tipo que se enseña primero ("cartel", "foto", "imagen")
 */
export function pickFromLibrary(options = {}) {
  return new Promise((resolve) => {
    let chosen = null;
    let kind = options.kind ?? null;
    const grid = h("div");

    function show() {
      let page = 1;
      const items = [];
      const list = h("div.photo-grid");
      const more = h("div.pager");
      const loadPage = async () => {
        const result = await api.get("/media", { query: { kind, page, pageSize: PAGE_SIZE } });
        items.push(...result.items);
        for (const media of result.items) {
          list.append(
            h(
              "button.photo",
              {
                type: "button",
                title: media.alt || `Imagen ${media.id}`,
                onclick: () => {
                  chosen = media;
                  handle.close();
                },
              },
              picture(media, { alt: media.alt || `Imagen ${media.id}`, thumb: true }),
            ),
          );
        }
        mount(
          more,
          items.length < result.total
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
      loadInto(grid, loadPage, (result) =>
        result.total === 0
          ? empty({ icon: "image", title: "No hay ninguna todavía", text: "Cierra esta ventana y sube una imagen nueva." })
          : [list, more],
      );
    }

    const filter = tabs(
      [
        { id: "cartel", label: "Carteles" },
        { id: "foto", label: "Fotos" },
        { id: "imagen", label: "Otras" },
        { id: "todas", label: "Todas" },
      ],
      kind ?? "todas",
      (id) => {
        kind = id === "todas" ? null : id;
        show();
      },
    );
    const handle = modal({
      title: "Elegir una imagen ya subida",
      wide: true,
      autofocus: false,
      body: [filter, grid],
      onClose: () => resolve(chosen),
    });
    show();
  });
}

// ─────────────────────────────────── El campo «una imagen» ────────────────────────────────

/**
 * Un campo de formulario para una sola imagen (el cartel de una noche, la foto de un artista…): la enseña y deja
 * subir otra, elegir una ya subida o quitarla.
 *   media      la imagen actual (objeto de la API) o null
 *   kind       con qué tipo se sube: "cartel", "foto" o "imagen"
 *   onChange   recibe la imagen nueva (objeto) o null al quitarla: ahí se guarda su `id` en el formulario
 *   shape      "poster" (vertical, por defecto), "wide" (apaisada) o "square"
 *   removable  false si no se puede quitar
 *   noun       cómo se llama, en minúsculas y con su artículo en los botones: «cartel», «foto», «imagen»
 */
export function imageField(options) {
  let media = options.media ?? null;
  const noun = options.noun ?? "imagen";
  const shapeClass = options.shape === "wide" ? " is-wide" : options.shape === "square" ? " is-square" : "";
  const preview = h("div", { class: `image-preview${shapeClass}` });
  const side = h("div.image-field-side");
  const progressBar = h("div.progress-bar");
  const progress = h("div.progress", { hidden: true }, progressBar);
  const problem = h("p.field-error", { hidden: true, role: "alert" });

  const set = (next) => {
    media = next;
    paint();
    options.onChange(media);
  };

  async function uploadPicked() {
    const [file] = await pickFiles();
    if (file === undefined) return;
    problem.hidden = true;
    progress.hidden = false;
    progressBar.style.width = "0%";
    try {
      const uploaded = await uploadImage(file, {
        kind: options.kind,
        onProgress: (fraction) => {
          progressBar.style.width = `${Math.round(fraction * 100)}%`;
        },
      });
      set(uploaded);
    } catch (error) {
      problem.textContent = error.fields?.file?.join(" ") ?? error.message;
      problem.hidden = false;
    } finally {
      progress.hidden = true;
    }
  }

  function paint() {
    preview.classList.toggle("has-image", media !== null);
    mount(preview, media === null ? icon("image", { size: 28 }) : picture(media, { alt: media.alt || `El ${noun}`, thumb: true }));
    mount(
      side,
      options.hint === undefined ? null : h("p.field-hint", options.hint),
      h(
        "div.inline",
        button(media === null ? `Subir ${noun}` : `Cambiar ${noun}`, {
          icon: "upload",
          variant: media === null ? "primary" : "outline",
          onClick: uploadPicked,
        }),
        button("Elegir una ya subida", {
          variant: "ghost",
          icon: "images",
          onClick: async () => {
            const picked = await pickFromLibrary({ kind: options.kind });
            if (picked !== null) set(picked);
          },
        }),
        media !== null && options.removable !== false
          ? button("Quitar", { variant: "ghost", icon: "x", onClick: () => set(null) })
          : null,
      ),
      progress,
      problem,
      media === null ? null : h("p.field-hint", `${MEDIA_KIND[media.kind] ?? "Imagen"} · ${media.width} × ${media.height} px`),
    );
  }

  paint();
  const element = h("div.image-field", preview, side);
  /** Para repintarlo desde fuera (al descartar los cambios de un formulario). */
  element.setMedia = (next) => {
    media = next ?? null;
    paint();
  };
  return element;
}
