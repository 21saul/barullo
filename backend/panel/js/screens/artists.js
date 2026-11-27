// Artistas: la lista de fichas y la ficha de un artista, que sirve para crearlo y para editarlo. Una ficha enlaza el
// nombre de un line-up con su foto, su biografía y sus redes, y da la lista de residentes de la web.
import { api, ApiError, getAll } from "../api.js";
import { h } from "../dom.js";
import { createForm, fields, row, submit } from "../form.js";
import { icon } from "../icons.js";
import { imageField, thumb } from "../images.js";
import { badge, banner, button, card, confirmDialog, empty, linkButton, listRow, loadInto, pageHead, saveBar, toast } from "../ui.js";

// ───────────────────────────────────────── La lista ────────────────────────────────────────

export function artistListScreen(ctx) {
  let search = "";
  const list = h("div");

  function show() {
    const q = search.trim();
    loadInto(
      list,
      () => getAll("/artists", { q }),
      (items) => {
        if (items.length === 0) {
          return card(
            q !== ""
              ? empty({ icon: "search", title: "Ningún artista con ese nombre" })
              : empty({
                  icon: "mic",
                  title: "Todavía no hay fichas de artistas",
                  text: "Crea una para que su nombre se enlace solo en los line-ups.",
                  action: linkButton("Nuevo artista", "#/artistas/nuevo", { variant: "primary", icon: "plus" }),
                }),
          );
        }
        return card(
          { class: "card-flush" },
          items.map((artist) =>
            listRow({
              href: `#/artistas/${artist.id}`,
              media: thumb(artist.photo, { square: true, icon: "mic" }),
              title: artist.name,
              badges: artist.isResident ? [badge("Residente", "info")] : [],
              meta: artist.sound,
            }),
          ),
        );
      },
    );
  }

  let timer = null;
  ctx.onLeave(() => clearTimeout(timer));
  const searchBox = h(
    "div.search",
    icon("search", { size: 18 }),
    h("input.input", {
      type: "search",
      placeholder: "Buscar por nombre",
      "aria-label": "Buscar un artista por su nombre",
      oninput: (event) => {
        search = event.target.value;
        clearTimeout(timer);
        timer = setTimeout(show, 300);
      },
    }),
  );

  show();
  return [
    pageHead({
      title: "Artistas",
      subtitle: "Las fichas de los artistas. Al escribir su nombre en el line-up de una noche, se enlaza con su ficha.",
      actions: [linkButton("Nuevo artista", "#/artistas/nuevo", { variant: "primary", icon: "plus" })],
    }),
    h("div.stack", searchBox, list),
  ];
}

// ───────────────────────────────────────── La ficha ────────────────────────────────────────

function formValues(artist) {
  return {
    name: artist?.name ?? "",
    sound: artist?.sound ?? "",
    bio: artist?.bio ?? "",
    photoId: artist?.photoId ?? null,
    instagram: artist?.instagram ?? "",
    soundcloud: artist?.soundcloud ?? "",
    isResident: artist?.isResident ?? false,
    residentSince: artist?.residentSince ?? null,
    position: artist?.position ?? null,
    slug: artist?.slug ?? "",
  };
}

/** Lo que se manda: un texto vacío se manda como `null` (vaciarlo); la dirección web vacía no se manda. */
function toBody(values) {
  const body = {};
  for (const [key, value] of Object.entries(values)) {
    if (key === "slug") {
      if (value.trim() !== "") body.slug = value.trim();
      continue;
    }
    // El nombre vacío se manda tal cual: así la API contesta «No puede estar vacío», no «Tiene que ser texto».
    body[key] = key !== "name" && typeof value === "string" && value.trim() === "" ? null : value;
  }
  return body;
}

export function artistEditScreen(ctx) {
  const isNew = ctx.params.id === "nuevo";
  const id = isNew ? null : Number(ctx.params.id);
  const container = h("div");
  loadInto(
    container,
    () => (isNew ? null : api.get(`/artists/${id}`)),
    (artist) => editor(ctx, id, artist),
  );
  return container;
}

function editor(ctx, id, artist) {
  const isNew = id === null;
  let photo = artist?.photo ?? null;
  let savedPhoto = photo;
  const form = createForm(formValues(artist));
  ctx.guard(() => form.isDirty());

  const photoField = imageField({
    media: photo,
    kind: "imagen",
    noun: "foto",
    shape: "square",
    hint: "Sale en su ficha y en la lista de residentes. Mejor cuadrada o vertical, con la cara bien visible.",
    onChange: (media) => {
      photo = media;
      form.set("photoId", media?.id ?? null);
    },
  });

  // Los datos de residente solo se enseñan si lo es.
  const residentFields = row(
    fields.number(form, "residentSince", "Residente desde", { min: 1990, max: 2100, optional: true, placeholder: "2019", hint: "El año en que empezó." }),
    fields.number(form, "position", "Orden entre los residentes", {
      min: 0,
      optional: true,
      hint: "1 sale primero. Sin número, va detrás de los que lo tienen, por orden alfabético.",
    }),
  );
  const refreshResident = () => {
    residentFields.hidden = form.values.isResident !== true;
  };
  form.onChange(refreshResident);
  refreshResident();

  async function save() {
    if (isNew) {
      const outcome = await submit(form, () => api.post("/artists", toBody(form.values)));
      if (!outcome.ok) return;
      toast("Artista creado");
      ctx.navigate(`#/artistas/${outcome.result.id}`, { replace: true, force: true });
      return;
    }
    const changes = form.changes();
    const outcome = await submit(form, () => api.patch(`/artists/${id}`, toBody(changes)), { success: "Cambios guardados" });
    if (!outcome.ok) return;
    artist = outcome.result;
    photo = artist.photo;
    savedPhoto = photo;
    form.reset(formValues(artist));
    photoField.setMedia(photo);
  }

  async function remove() {
    const sure = await confirmDialog({
      title: `¿Borrar a «${artist.name}»?`,
      text: "Se borra su ficha. Su foto se queda entre las imágenes subidas. No se puede deshacer.",
      confirmLabel: "Borrar la ficha",
      danger: true,
    });
    if (!sure) return;
    try {
      await api.del(`/artists/${id}`);
      toast("Ficha borrada");
      ctx.navigate("#/artistas", { force: true });
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        toast(
          "No se puede borrar: sale en el line-up de alguna noche. Quítalo antes de esas noches (o déjalo: no estorba).",
          "error",
        );
      } else {
        toast(error.message, "error");
      }
    }
  }

  return [
    pageHead({
      title: isNew ? "Nuevo artista" : artist.name,
      subtitle: isNew ? "Una ficha para alguien que pincha o toca en Barullo." : artist.sound,
      back: "#/artistas",
    }),
    h(
      "form.stack",
      {
        novalidate: true,
        onsubmit: (event) => {
          event.preventDefault();
          save();
        },
      },
      isNew
        ? banner("info", [
            h("strong", "Para qué sirve una ficha"),
            "Cuando escribas este mismo nombre en el line-up de una noche, se enlaza solo con la ficha, y la noche enseña su foto y sus redes.",
          ])
        : null,
      card(
        "Lo básico",
        fields.text(form, "name", "Nombre artístico", { placeholder: "Nëro", maxLength: 191, hint: "Tal como se escribe en los line-ups." }),
        fields.text(form, "sound", "Lo que pincha", { optional: true, placeholder: "Techno, house", maxLength: 191, hint: "Dos o tres palabras." }),
        fields.area(form, "bio", "Biografía", { optional: true, rows: 5, hint: "Unas líneas sobre quién es. Sale en la web junto a su foto." }),
      ),
      card("Foto", h("div.field", photoField, form.errorSlot("photoId"))),
      card(
        { title: "Redes", hint: "Las noches en las que sale enlazan a ellas." },
        row(
          fields.text(form, "instagram", "Instagram", { type: "url", optional: true, inputMode: "url", placeholder: "https://instagram.com/…" }),
          fields.text(form, "soundcloud", "SoundCloud", { type: "url", optional: true, inputMode: "url", placeholder: "https://soundcloud.com/…" }),
        ),
      ),
      card(
        "Residente",
        fields.toggle(form, "isResident", "Es residente", { hint: "Sale en la lista de residentes de la web." }),
        residentFields,
      ),
      h(
        "details.fold",
        h("summary", h("span", "Más opciones", h("span.fold-hint", " · dirección web"))),
        h(
          "div.fold-body",
          fields.text(form, "slug", "Dirección de su ficha en la web", {
            optional: isNew,
            autocapitalize: "off",
            hint: isNew
              ? "El nombre corto de la ficha en las direcciones de la web. Si lo dejas vacío, sale solo del nombre. Solo minúsculas, números y guiones."
              : "El nombre corto de la ficha en las direcciones de la web. Solo minúsculas, números y guiones. No cambia solo al cambiar el nombre.",
          }),
        ),
      ),
      isNew
        ? null
        : card(
            { title: "Borrar", hint: "Quita la ficha para siempre. No se puede si sale en el line-up de alguna noche." },
            h("div", button("Borrar esta ficha", { variant: "danger", icon: "trash", onClick: remove })),
          ),
      saveBar(form, {
        onSave: save,
        saveLabel: isNew ? "Crear artista" : "Guardar cambios",
        always: isNew,
        onDiscard: () => {
          photo = savedPhoto;
          photoField.setMedia(savedPhoto);
        },
      }),
    ),
  ];
}
