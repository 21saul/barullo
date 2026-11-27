// Salas: la lista de fichas y la ficha de una sala, que sirve para crearla y para editarla. Una ficha da a los
// buscadores y al mapa la dirección exacta de las noches que se celebran allí.
import { api, ApiError, getAll } from "../api.js";
import { h } from "../dom.js";
import { count } from "../format.js";
import { icon } from "../icons.js";
import { compactRow, createForm, fields, row, submit } from "../form.js";
import { banner, button, card, confirmDialog, empty, linkButton, listRow, loadInto, pageHead, saveBar, toast } from "../ui.js";

// ───────────────────────────────────────── La lista ────────────────────────────────────────

export function venueListScreen() {
  const list = h("div");
  loadInto(
    list,
    () => getAll("/venues"),
    (items) =>
      items.length === 0
        ? card(
            empty({
              icon: "building",
              title: "Todavía no hay fichas de salas",
              text: "Crea la del club para que los buscadores sepan dónde están las noches.",
              action: linkButton("Nueva sala", "#/salas/nueva", { variant: "primary", icon: "plus" }),
            }),
          )
        : card(
            { class: "card-flush" },
            items.map((venue) =>
              listRow({
                href: `#/salas/${venue.id}`,
                media: h("div.thumb.thumb-square.thumb-empty", icon("building", { size: 20 })),
                title: venue.name,
                meta: [venue.city, venue.eventCount === 0 ? "Ninguna noche la usa" : `La usan ${count(venue.eventCount, "noche")}`]
                  .filter((part) => part !== null && part !== "")
                  .join(" · "),
              }),
            ),
          ),
  );
  return [
    pageHead({
      title: "Salas",
      subtitle: "Dónde se celebran las noches. Cada noche puede llevar la ficha de su sala.",
      actions: [linkButton("Nueva sala", "#/salas/nueva", { variant: "primary", icon: "plus" })],
    }),
    list,
  ];
}

// ───────────────────────────────────────── La ficha ────────────────────────────────────────

const TEXT_KEYS = ["name", "street", "postalCode", "city", "region", "country", "mapsUrl", "slug"];

function formValues(venue) {
  return {
    name: venue?.name ?? "",
    street: venue?.street ?? "",
    postalCode: venue?.postalCode ?? "",
    city: venue?.city ?? (venue === null ? "Vigo" : ""),
    region: venue?.region ?? (venue === null ? "Pontevedra" : ""),
    country: venue?.country ?? (venue === null ? "España" : ""),
    capacity: venue?.capacity ?? null,
    mapsUrl: venue?.mapsUrl ?? "",
    lat: venue?.lat ?? null,
    lng: venue?.lng ?? null,
    slug: venue?.slug ?? "",
  };
}

/** Lo que se manda: un texto vacío vacía el dato (`null`); la dirección web vacía no se manda. */
function toBody(values) {
  const body = {};
  for (const [key, value] of Object.entries(values)) {
    if (key === "slug") {
      if (value.trim() !== "") body.slug = value.trim();
      continue;
    }
    // El nombre vacío se manda tal cual: así la API contesta «No puede estar vacío», no «Tiene que ser texto».
    body[key] = key !== "name" && TEXT_KEYS.includes(key) && value.trim() === "" ? null : value;
  }
  return body;
}

export function venueEditScreen(ctx) {
  const isNew = ctx.params.id === "nueva";
  const id = isNew ? null : Number(ctx.params.id);
  const container = h("div");
  loadInto(
    container,
    () => (isNew ? null : api.get(`/venues/${id}`)),
    (venue) => editor(ctx, id, venue),
  );
  return container;
}

function editor(ctx, id, venue) {
  const isNew = id === null;
  const form = createForm(formValues(venue));
  ctx.guard(() => form.isDirty());

  async function save() {
    if (isNew) {
      const outcome = await submit(form, () => api.post("/venues", toBody(form.values)));
      if (!outcome.ok) return;
      toast("Sala creada");
      ctx.navigate(`#/salas/${outcome.result.id}`, { replace: true, force: true });
      return;
    }
    const outcome = await submit(form, () => api.patch(`/venues/${id}`, toBody(form.changes())), { success: "Cambios guardados" });
    if (!outcome.ok) return;
    venue = outcome.result;
    form.reset(formValues(venue));
  }

  async function remove() {
    const sure = await confirmDialog({
      title: `¿Borrar «${venue.name}»?`,
      text: "Se borra la ficha de la sala. No se puede deshacer.",
      confirmLabel: "Borrar la sala",
      danger: true,
    });
    if (!sure) return;
    try {
      await api.del(`/venues/${id}`);
      toast("Sala borrada");
      ctx.navigate("#/salas", { force: true });
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        toast(
          `No se puede borrar: la usan ${count(venue.eventCount, "noche")}. Cambia antes la sala de esas noches (en «Más opciones» de cada una).`,
          "error",
        );
      } else {
        toast(error.message, "error");
      }
    }
  }

  return [
    pageHead({
      title: isNew ? "Nueva sala" : venue.name,
      subtitle: isNew ? "La ficha de un sitio donde se celebran noches." : venue.eventCount === 0 ? "Ninguna noche la usa todavía." : `La usan ${count(venue.eventCount, "noche")}.`,
      back: "#/salas",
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
            h("strong", "Para qué sirve"),
            "Da a Google y al mapa la dirección exacta de las noches que se celebran aquí. Cada noche elige su sala en «Más opciones».",
          ])
        : null,
      card(
        "La sala",
        fields.text(form, "name", "Nombre", { placeholder: "Kingston Club", maxLength: 191 }),
        fields.number(form, "capacity", "Aforo", { min: 0, optional: true, suffix: "personas", hint: "Cuánta gente cabe." }),
      ),
      card(
        { title: "Dirección", hint: "Tal como la escribirías en un sobre." },
        fields.text(form, "street", "Calle y número", { optional: true, placeholder: "Rúa de Ejemplo, 12", autocomplete: "address-line1" }),
        compactRow(
          fields.text(form, "postalCode", "Código postal", { optional: true, inputMode: "numeric", placeholder: "36201" }),
          fields.text(form, "city", "Ciudad", { optional: true }),
        ),
        row(fields.text(form, "region", "Provincia", { optional: true }), fields.text(form, "country", "País", { optional: true })),
      ),
      card(
        { title: "En el mapa", hint: "Para que el mapa y los buscadores pongan el punto en el sitio exacto." },
        fields.text(form, "mapsUrl", "Enlace de Google Maps", {
          type: "url",
          optional: true,
          inputMode: "url",
          placeholder: "https://maps.app.goo.gl/…",
          hint: "En Google Maps, busca la sala, pulsa «Compartir» y copia el enlace.",
        }),
        compactRow(
          fields.number(form, "lat", "Latitud", { step: "any", optional: true, placeholder: "42.2328" }),
          fields.number(form, "lng", "Longitud", { step: "any", optional: true, placeholder: "-8.7226" }),
        ),
        h(
          "p.field-hint",
          "Para sacarlas: en Google Maps, mantén pulsado (en el ordenador, clic derecho) sobre la puerta de la sala. Salen dos números como «42.2328, -8.7226»: el primero es la latitud y el segundo, la longitud.",
        ),
      ),
      h(
        "details.fold",
        h("summary", h("span", "Más opciones", h("span.fold-hint", " · dirección web"))),
        h(
          "div.fold-body",
          fields.text(form, "slug", "Nombre corto", {
            optional: isNew,
            autocapitalize: "off",
            hint: isNew
              ? "Con el que se identifica la sala por dentro. Si lo dejas vacío, sale solo del nombre. Solo minúsculas, números y guiones."
              : "Con el que se identifica la sala por dentro. Solo minúsculas, números y guiones.",
          }),
        ),
      ),
      isNew
        ? null
        : card(
            { title: "Borrar", hint: "Quita la ficha para siempre. No se puede mientras alguna noche la use." },
            h("div", button("Borrar esta sala", { variant: "danger", icon: "trash", onClick: remove })),
          ),
      saveBar(form, { onSave: save, saveLabel: isNew ? "Crear sala" : "Guardar cambios", always: isNew }),
    ),
  ];
}
