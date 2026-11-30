// Fotos: la lista de noches con su álbum y el álbum de una noche (subir, ordenar, elegir portada, publicar, quitar).
import { api, ApiError } from "../api.js";
import { h, mount } from "../dom.js";
import { count, formatLocal, naturalCompare } from "../format.js";
import { icon } from "../icons.js";
import { fileProblem, pickFiles, picture, thumb, uploadImage } from "../images.js";
import { badge, banner, button, card, confirmDialog, empty, linkButton, listRow, loadInto, modal, pageHead, toast } from "../ui.js";
import { dateChip } from "./events.js";

const MAX_ALBUM_PHOTOS = 500;
/** Subidas a la vez. El servidor trata cada foto (reducirla, marca de agua): más de dos no va más rápido. */
const PARALLEL_UPLOADS = 2;
const LIST_PAGE = 30;

// ─────────────────────────────────── Noches con su álbum ───────────────────────────────────

function albumBadge(event) {
  if (event.photoCount === 0) return badge("Sin fotos", "muted");
  if (!event.galleryPublished) return badge("Sin publicar", "warn");
  return badge("En la web", "ok");
}

export function albumListScreen() {
  const list = h("div");
  let page = 1;
  const rows = h("div");
  const more = h("div.pager");

  const loadPage = async () => {
    const result = await api.get("/events", { query: { period: "past", page, pageSize: LIST_PAGE } });
    rows.append(
      ...result.items.map((event) =>
        listRow({
          href: `#/noches/${event.id}/fotos`,
          media: event.cover === null || event.photoCount === 0 ? dateChip(event) : thumb(event.cover, { square: true }),
          title: event.title,
          badges: [albumBadge(event)],
          meta: `${formatLocal(event.startsAtLocal, { year: true }).split(" · ")[0]} · ${count(event.photoCount, "foto")}`,
        }),
      ),
    );
    const shown = (page - 1) * LIST_PAGE + result.items.length;
    mount(
      more,
      shown < result.total
        ? button("Ver más antiguas", {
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
          empty({
            icon: "camera",
            title: "Todavía no ha pasado ninguna noche",
            text: "Las fotos se suben al álbum de cada noche cuando ya se ha celebrado.",
            action: linkButton("Ver las noches", "#/noches", { icon: "calendar" }),
          }),
        )
      : [card({ class: "card-flush" }, rows), more],
  );

  return [
    pageHead({ title: "Fotos", subtitle: "Elige una noche para subir sus fotos o cambiar su álbum." }),
    list,
  ];
}

// ───────────────────────────────────── El álbum de una noche ───────────────────────────────

export function albumScreen(ctx) {
  const id = Number(ctx.params.id);
  const container = h("div");
  loadInto(
    container,
    async () => {
      const [event, site] = await Promise.all([api.get(`/events/${id}`), api.get("/site")]);
      return { event, site };
    },
    (data) => album(ctx, data.event, data.site),
  );
  return container;
}

function album(ctx, initialEvent, site) {
  let event = initialEvent;
  const id = event.id;
  /** Las fotos en el orden del álbum. */
  let photos = [...event.photos];
  const selected = new Set();
  const tiles = new Map();
  let uploading = false;
  let abort = null;
  let saveTimer = null;
  let dragged = null;
  let gridMode = null;

  ctx.guard(() => uploading);
  ctx.onLeave(() => {
    abort?.abort();
    clearTimeout(saveTimer);
  });

  const statusBox = h("div");
  const grid = h("div.photo-grid");
  const gridBox = h("div");
  const selectionBox = h("div.selection-dock");
  const uploadBox = h("div");
  const countLabel = h("p.muted.small");

  // ── Guardar el orden ──

  async function saveOrder() {
    clearTimeout(saveTimer);
    try {
      await api.put(`/events/${id}/photos`, { mediaIds: photos.map((photo) => photo.id) });
    } catch (error) {
      toast(`No se ha podido guardar el orden. ${error.message}`, "error");
      await reload();
    }
  }

  /** El orden se guarda solo, un momento después del último cambio. */
  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveOrder, 700);
  }

  async function reload() {
    event = await api.get(`/events/${id}`);
    photos = [...event.photos];
    for (const photoId of [...selected]) if (!photos.some((photo) => photo.id === photoId)) selected.delete(photoId);
    paint();
  }

  // ── La rejilla ──

  function coverId() {
    return event.coverId ?? photos[0]?.id ?? null;
  }

  function toggle(photo) {
    if (selected.has(photo.id)) selected.delete(photo.id);
    else selected.add(photo.id);
    paintGrid();
    paintSelection();
  }

  /** Mueve las fotos elegidas, juntas y sin cambiar su orden entre ellas, a la posición `index` de las demás. */
  function moveSelectedTo(index) {
    const moving = photos.filter((photo) => selected.has(photo.id));
    const rest = photos.filter((photo) => !selected.has(photo.id));
    const position = Math.max(0, Math.min(index, rest.length));
    photos = [...rest.slice(0, position), ...moving, ...rest.slice(position)];
    paintGrid();
    paintSelection();
    scheduleSave();
  }

  /** Un paso hacia delante (-1) o hacia atrás (+1) respecto a la primera elegida. */
  function nudge(offset) {
    const first = photos.findIndex((photo) => selected.has(photo.id));
    if (first === -1) return;
    const before = photos.slice(0, first).filter((photo) => !selected.has(photo.id)).length;
    moveSelectedTo(before + offset);
    tiles.get(photos.find((photo) => selected.has(photo.id))?.id)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  function tileFor(photo) {
    let tile = tiles.get(photo.id);
    if (tile !== undefined) return tile;
    tile = h(
      "button.photo",
      {
        type: "button",
        draggable: true,
        onclick: () => toggle(photo),
        ondragstart: (dragEvent) => {
          dragged = photo.id;
          tile.classList.add("is-dragging");
          dragEvent.dataTransfer.effectAllowed = "move";
          dragEvent.dataTransfer.setData("text/plain", String(photo.id));
        },
        ondragend: () => {
          dragged = null;
          for (const element of tiles.values()) element.classList.remove("is-dragging", "is-drop-target");
        },
        ondragover: (dragEvent) => {
          if (dragged === null || dragged === photo.id) return;
          dragEvent.preventDefault();
          tile.classList.add("is-drop-target");
        },
        ondragleave: () => tile.classList.remove("is-drop-target"),
        ondrop: (dragEvent) => {
          if (dragged === null) return;
          dragEvent.preventDefault();
          // Se arrastra una foto suelta o, si la arrastrada estaba elegida, todas las elegidas.
          if (!selected.has(dragged)) {
            selected.clear();
            selected.add(dragged);
          }
          if (selected.has(photo.id)) return;
          const rest = photos.filter((item) => !selected.has(item.id));
          const from = photos.findIndex((item) => item.id === dragged);
          const to = photos.findIndex((item) => item.id === photo.id);
          const target = rest.findIndex((item) => item.id === photo.id);
          moveSelectedTo(from < to ? target + 1 : target);
          selected.clear();
          paintGrid();
          paintSelection();
        },
      },
      picture(photo, { alt: photo.alt || "Foto del álbum", thumb: true }),
      h("span.photo-number"),
      h("span.photo-check", icon("check", { size: 14 })),
      h("span.photo-flag", { hidden: true }, "Portada"),
    );
    tiles.set(photo.id, tile);
    return tile;
  }

  function paintGrid() {
    const cover = coverId();
    for (const [photoId, tile] of [...tiles]) {
      if (photos.some((photo) => photo.id === photoId)) continue;
      tiles.delete(photoId);
      tile.remove();
    }
    photos.forEach((photo, index) => {
      const tile = tileFor(photo);
      const isSelected = selected.has(photo.id);
      tile.classList.toggle("is-selected", isSelected);
      tile.setAttribute("aria-pressed", isSelected ? "true" : "false");
      tile.setAttribute("aria-label", `Foto ${index + 1}${photo.id === cover ? ", portada" : ""}${isSelected ? ", elegida" : ""}`);
      tile.querySelector(".photo-number").textContent = String(index + 1);
      tile.querySelector(".photo-flag").hidden = photo.id !== cover;
      // Recolocar un nodo que ya está en su sitio no hace nada: solo se mueven los que cambian.
      if (grid.children[index] !== tile) grid.insertBefore(tile, grid.children[index] ?? null);
    });
    countLabel.textContent =
      photos.length === 0
        ? ""
        : `${count(photos.length, "foto")}. Toca una foto para elegirla y moverla, ponerla de portada o quitarla.`;
    // La rejilla solo se coloca al pasar de vacío a con fotos (y al revés): recolocarla quitaría el foco de la foto tocada.
    const mode = photos.length === 0 ? "empty" : "grid";
    if (mode === gridMode) return;
    gridMode = mode;
    mount(
      gridBox,
      mode === "empty"
        ? card(
            empty({
              icon: "camera",
              title: "Este álbum está vacío",
              text: "Sube las fotos de la noche. Puedes elegir muchas a la vez; se les pone sola la marca de agua de Barullo.",
              action: button("Subir fotos", { variant: "primary", icon: "upload", onClick: choose }),
            }),
          )
        : [countLabel, grid],
    );
  }

  // ── Lo que se hace con las fotos elegidas ──

  async function setCover(photo) {
    try {
      event = await api.patch(`/events/${id}`, { coverId: photo.id });
      selected.clear();
      paint();
      toast("Portada cambiada");
    } catch (error) {
      toast(error.message, "error");
    }
  }

  function editAlt(photo) {
    const input = h("input.input", { type: "text", value: photo.alt ?? "", maxLength: 191, placeholder: "Gente bailando frente a la cabina" });
    const handle = modal({
      title: "Descripción de la foto",
      body: [
        picture(photo, { alt: "" }),
        h(
          "div.field",
          h("label.field-label", "Qué se ve", h("span.field-optional", "opcional")),
          input,
          h("p.field-hint", "Una frase para quien no puede ver la imagen y para los buscadores."),
        ),
      ],
      footer: [
        button("Cancelar", { onClick: () => handle.close() }),
        button("Guardar", {
          variant: "primary",
          onClick: async () => {
            try {
              const updated = await api.patch(`/media/${photo.id}`, { alt: input.value });
              photo.alt = updated.alt;
              tiles.get(photo.id)?.querySelector("img")?.setAttribute("alt", updated.alt || "Foto del álbum");
              handle.close();
              toast("Descripción guardada");
            } catch (error) {
              toast(error.fields?.alt?.join(" ") ?? error.message, "error");
            }
          },
        }),
      ],
    });
  }

  function view(photo) {
    modal({
      title: `Foto ${photos.indexOf(photo) + 1}`,
      wide: true,
      autofocus: false,
      body: [picture(photo, { alt: photo.alt || "Foto del álbum" }), photo.alt ? h("p.muted.small", photo.alt) : null],
    });
  }

  async function removeSelected() {
    const removing = photos.filter((photo) => selected.has(photo.id));
    const sure = await confirmDialog({
      title: removing.length === 1 ? "¿Borrar esta foto?" : `¿Borrar estas ${removing.length} fotos?`,
      text: "Salen del álbum y se borran del servidor. No se puede deshacer.",
      confirmLabel: removing.length === 1 ? "Borrar la foto" : `Borrar ${removing.length} fotos`,
      danger: true,
    });
    if (!sure) return;
    clearTimeout(saveTimer);
    photos = photos.filter((photo) => !selected.has(photo.id));
    selected.clear();
    try {
      // Si se borra la que era portada, la noche deja de usarla: si no, la imagen no se podría borrar.
      if (removing.some((photo) => photo.id === event.coverId)) await api.patch(`/events/${id}`, { coverId: null });
      await api.put(`/events/${id}/photos`, { mediaIds: photos.map((photo) => photo.id) });
    } catch (error) {
      toast(error.message, "error");
      await reload();
      return;
    }
    // La imagen se borra del todo salvo que se use en otro sitio (de portada, por ejemplo): entonces se queda.
    await Promise.all(
      removing.map((photo) =>
        api.del(`/media/${photo.id}`).catch((error) => {
          if (!(error instanceof ApiError) || error.status !== 409) throw error;
        }),
      ),
    ).catch((error) => toast(error.message, "error"));
    await reload();
    toast(removing.length === 1 ? "Foto borrada" : `${removing.length} fotos borradas`);
  }

  function paintSelection() {
    if (selected.size === 0) {
      mount(selectionBox);
      return;
    }
    const chosen = photos.filter((photo) => selected.has(photo.id));
    const one = chosen.length === 1 ? chosen[0] : null;
    const firstIndex = photos.findIndex((photo) => selected.has(photo.id));
    const lastIndex = photos.findLastIndex((photo) => selected.has(photo.id));
    const together = lastIndex - firstIndex + 1 === chosen.length;
    mount(
      selectionBox,
      h(
        "div.selection-bar",
        { role: "toolbar", "aria-label": "Acciones con las fotos elegidas" },
        h(
          "div.selection-bar-title",
          h("span", chosen.length === 1 ? `Foto ${firstIndex + 1} elegida` : `${chosen.length} fotos elegidas`),
          button("Soltar", {
            variant: "ghost",
            size: "sm",
            icon: "x",
            onClick: () => {
              selected.clear();
              paintGrid();
              paintSelection();
            },
          }),
        ),
        h(
          "div.selection-bar-actions",
          button("Antes", { size: "sm", icon: "arrow-left", disabled: together && firstIndex === 0, onClick: () => nudge(-1) }),
          button("Después", { size: "sm", icon: "arrow-right", disabled: together && lastIndex === photos.length - 1, onClick: () => nudge(1) }),
          button("Primera", { size: "sm", icon: "arrow-up", disabled: together && firstIndex === 0, onClick: () => moveSelectedTo(0) }),
          button("Última", { size: "sm", icon: "arrow-down", disabled: together && lastIndex === photos.length - 1, onClick: () => moveSelectedTo(photos.length) }),
          one === null ? null : button("Portada", { size: "sm", icon: "star", disabled: one.id === coverId(), onClick: () => setCover(one) }),
          one === null ? null : button("Texto", { size: "sm", icon: "pencil", onClick: () => editAlt(one) }),
          one === null ? null : button("Ver", { size: "sm", icon: "eye", onClick: () => view(one) }),
          button("Borrar", { size: "sm", variant: "danger", icon: "trash", onClick: removeSelected }),
        ),
      ),
    );
  }

  // ── Subir ──

  async function choose() {
    const files = await pickFiles({ multiple: true });
    if (files.length > 0) await addFiles(files);
  }

  async function addFiles(picked) {
    if (uploading) {
      toast("Espera a que terminen de subirse las fotos de antes.", "info");
      return;
    }
    let files = [...picked].sort((a, b) => naturalCompare(a.name, b.name));
    const room = MAX_ALBUM_PHOTOS - photos.length;
    if (files.length > room) {
      toast(`Un álbum admite hasta ${MAX_ALBUM_PHOTOS} fotos: solo se suben las ${Math.max(room, 0)} primeras.`, "info");
      files = files.slice(0, Math.max(room, 0));
    }
    if (files.length === 0) return;

    uploading = true;
    abort = new AbortController();
    const jobs = files.map((file) => {
      const bar = h("div.progress-bar");
      const state = h("span.upload-status", "En cola");
      const element = h("div.upload-item", h("span.upload-name", file.name), state, h("div.progress", bar));
      return { file, bar, state, element, media: null, failed: false };
    });
    const summary = h("strong");
    const listBox = h("div.upload-list", jobs.map((job) => job.element));
    const cancel = button("Cancelar lo que falta", { size: "sm", onClick: () => abort?.abort() });
    const refreshSummary = () => {
      const done = jobs.filter((job) => job.media !== null).length;
      const failed = jobs.filter((job) => job.failed).length;
      summary.textContent = `Subiendo ${count(jobs.length, "foto")}: ${done} ${done === 1 ? "lista" : "listas"}${failed > 0 ? `, ${failed} con problemas` : ""}`;
    };
    refreshSummary();
    mount(uploadBox, card({ title: "Subiendo fotos", actions: [cancel] }, summary, listBox));
    uploadBox.scrollIntoView({ block: "nearest", behavior: "smooth" });

    let next = 0;
    const worker = async () => {
      while (next < jobs.length && !abort.signal.aborted) {
        const job = jobs[next];
        next += 1;
        const problem = fileProblem(job.file);
        if (problem !== null) {
          job.failed = true;
          job.state.textContent = problem;
          job.element.classList.add("is-error");
          refreshSummary();
          continue;
        }
        job.state.textContent = "Subiendo…";
        try {
          job.media = await uploadImage(job.file, {
            kind: "foto",
            eventId: id,
            signal: abort.signal,
            onProgress: (fraction) => {
              job.bar.style.width = `${Math.round(fraction * 100)}%`;
              if (fraction >= 1) job.state.textContent = "Preparando…";
            },
          });
          job.bar.style.width = "100%";
          job.state.textContent = "Lista";
          job.element.classList.add("is-done");
          photos.push(job.media);
          paintGrid();
        } catch (error) {
          if (error instanceof DOMException && error.name === "AbortError") {
            job.state.textContent = "Cancelada";
          } else {
            job.failed = true;
            job.state.textContent = error.fields?.file?.join(" ") ?? error.message;
          }
          job.element.classList.add("is-error");
        }
        refreshSummary();
      }
    };
    await Promise.all(Array.from({ length: PARALLEL_UPLOADS }, worker));

    // Al subir de dos en dos, las fotos pueden haber llegado desordenadas: se dejan en el orden de sus nombres.
    const uploaded = jobs.filter((job) => job.media !== null).map((job) => job.media);
    const uploadedIds = new Set(uploaded.map((media) => media.id));
    const expected = [...photos.filter((photo) => !uploadedIds.has(photo.id)), ...uploaded];
    const outOfOrder = expected.some((photo, index) => photos[index]?.id !== photo.id);
    photos = expected;
    if (outOfOrder) await saveOrder();

    uploading = false;
    abort = null;
    const failed = jobs.filter((job) => job.failed);
    cancel.remove();
    if (failed.length === 0 && uploaded.length === jobs.length) {
      mount(uploadBox);
      toast(uploaded.length === 1 ? "Foto subida" : `${uploaded.length} fotos subidas`);
    } else {
      summary.textContent = `${count(uploaded.length, "foto subida", "fotos subidas")}. ${count(jobs.length - uploaded.length, "no se ha subido", "no se han subido")}:`;
      mount(listBox, jobs.filter((job) => job.media === null).map((job) => job.element));
      uploadBox.querySelector(".card-actions")?.append(button("Cerrar", { size: "sm", onClick: () => mount(uploadBox) }));
    }
    await reload();
  }

  // ── El estado del álbum en la web ──

  async function setPublished(published) {
    try {
      event = await api.patch(`/events/${id}`, { galleryPublished: published });
      paintStatus();
      toast(published ? "Álbum publicado: ya sale en la galería" : "Álbum oculto: ya no sale en la galería");
    } catch (error) {
      toast(error.message, "error");
    }
  }

  function paintStatus() {
    const publicUrl = `${String(site.url ?? "").replace(/\/+$/, "")}/galeria/${event.slug}`;
    if (photos.length === 0) {
      mount(statusBox);
    } else if (!event.isPublished) {
      mount(
        statusBox,
        banner("warn", [h("strong", "La noche es un borrador"), "Su álbum no se verá hasta que publiques la noche."], [
          linkButton("Ir a la noche", `#/noches/${id}`, { size: "sm" }),
        ]),
      );
    } else if (!event.galleryPublished) {
      mount(
        statusBox,
        banner("warn", [h("strong", "El álbum no se ve en la web"), "Cuando las fotos estén como quieres, publícalo."], [
          button("Publicar el álbum", { variant: "primary", size: "sm", icon: "megaphone", onClick: () => setPublished(true) }),
        ]),
      );
    } else if (!event.isPast) {
      mount(
        statusBox,
        banner("info", [h("strong", "Álbum publicado"), "Saldrá en la galería en cuanto la noche haya pasado."], [
          button("Ocultar", { size: "sm", icon: "eye-off", onClick: () => setPublished(false) }),
        ]),
      );
    } else {
      mount(
        statusBox,
        banner("ok", [h("strong", "Álbum publicado"), "Se ve en la galería de la web."], [
          linkButton("Ver en la web", publicUrl, { size: "sm", icon: "external", external: true }),
          button("Ocultar", { size: "sm", icon: "eye-off", onClick: () => setPublished(false) }),
        ]),
      );
    }
  }

  function paint() {
    paintStatus();
    paintGrid();
    paintSelection();
  }

  // Soltar ficheros desde el ordenador sobre la página también los sube.
  const dropArea = h(
    "div.stack",
    {
      ondragover: (dragEvent) => {
        if (dragged !== null || !dragEvent.dataTransfer?.types.includes("Files")) return;
        dragEvent.preventDefault();
        dropArea.classList.add("is-file-over");
      },
      ondragleave: () => dropArea.classList.remove("is-file-over"),
      ondrop: (dragEvent) => {
        dropArea.classList.remove("is-file-over");
        if (dragged !== null || !dragEvent.dataTransfer?.types.includes("Files")) return;
        dragEvent.preventDefault();
        addFiles([...dragEvent.dataTransfer.files]);
      },
    },
    statusBox,
    uploadBox,
    gridBox,
    selectionBox,
  );

  paint();
  return [
    pageHead({
      title: event.title,
      subtitle: `Fotos · ${formatLocal(event.startsAtLocal, { year: true }).split(" · ")[0]}`,
      back: "#/fotos",
      actions: [
        button("Subir fotos", { variant: "primary", icon: "upload", onClick: choose }),
        linkButton("La noche", `#/noches/${id}`, { variant: "ghost", icon: "calendar" }),
      ],
    }),
    dropArea,
  ];
}
