// Noches: la lista (próximas, pasadas y borradores) y la ficha de una noche, que sirve para crearla y para editarla.
import { api, getAll, getMeta } from "../api.js";
import { h, mount } from "../dom.js";
import {
  addDays,
  count,
  EVENT_KIND,
  EVENT_STATUS,
  formatDay,
  formatDayLong,
  formatLocal,
  formatPrice,
  optionsOf,
  relativeDay,
  splitLocal,
  TICKET_PROVIDER,
} from "../format.js";
import { compactRow, createForm, field, fields, listEditor, renameFieldErrors, row, submit, textInput, toggle } from "../form.js";
import { icon } from "../icons.js";
import { imageField, thumb } from "../images.js";
import {
  badge,
  banner,
  button,
  card,
  confirmDialog,
  empty,
  linkButton,
  listRow,
  loadInto,
  modal,
  pageHead,
  saveBar,
  tabs,
  toast,
} from "../ui.js";

// ─────────────────────────────── Piezas que usan otras pantallas ──────────────────────────

/** El cuadradito con el día y el mes de una noche. */
export function dateChip(event) {
  const { date } = splitLocal(event.startsAtLocal);
  // «vie 27 nov» → «nov»
  const month = formatDay(date).split(" ")[2] ?? "";
  return h("div.date-chip", h("div", h("div.date-chip-day", String(Number(date.slice(8, 10)))), h("div.date-chip-month", month)));
}

/** Las etiquetas de estado de una noche: borrador, cancelada, agotada… */
export function eventBadges(event) {
  const badges = [];
  if (!event.isPublished) badges.push(badge("Borrador", "warn"));
  if (event.status === "cancelado") badges.push(badge("Cancelada", "red"));
  else if (event.status === "agotado") badges.push(badge("Agotado", "info"));
  else if (event.status === "ultimas") badges.push(badge("Últimas entradas", "info"));
  if (event.featured) badges.push(badge("Destacada", "muted"));
  return badges;
}

/** La fila de una noche en una lista. `href` es a dónde lleva (por defecto, a su ficha). */
export function eventRow(event, options = {}) {
  const names = event.lineup.map((line) => line.name).join(", ");
  return listRow({
    href: options.href ?? `#/noches/${event.id}`,
    media: dateChip(event),
    title: event.title,
    badges: eventBadges(event),
    meta: [formatLocal(event.startsAtLocal, { year: options.year === true }), event.room || null, options.extra ?? (names || null)]
      .filter((part) => part !== null && part !== "")
      .join(" · "),
    trailing: options.trailing ?? [
      event.flyer === null ? null : thumb(event.flyer),
      icon("chevron-right", { class: "row-chevron", size: 18 }),
    ],
  });
}

// ───────────────────────────────────────── La lista ────────────────────────────────────────

const PAST_PAGE = 30;

export function eventListScreen(ctx) {
  let tab = ctx.query.get("ver") ?? "proximas";
  let search = "";
  const list = h("div");

  function show() {
    const q = search.trim();
    if (tab === "pasadas") {
      let page = 1;
      const rows = h("div");
      const more = h("div.pager");
      const loadPage = async () => {
        const result = await api.get("/events", { query: { period: "past", q, page, pageSize: PAST_PAGE } });
        rows.append(...result.items.map((event) => eventRow(event, { year: true })));
        const shown = (page - 1) * PAST_PAGE + result.items.length;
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
          ? empty({ icon: "calendar", title: q === "" ? "Todavía no ha pasado ninguna noche" : "Ninguna noche pasada con ese nombre" })
          : [card({ class: "card-flush" }, rows), more],
      );
      return;
    }

    const query = tab === "borradores" ? { published: false, q } : { period: "upcoming", q };
    loadInto(
      list,
      () => getAll("/events", query),
      (items) => {
        // La API las da de la más lejana a la más cercana; aquí interesa primero la que viene antes.
        const sorted = [...items].sort((a, b) => a.date.localeCompare(b.date));
        if (sorted.length === 0) {
          if (q !== "") return empty({ icon: "search", title: "Ninguna noche con ese nombre" });
          return tab === "borradores"
            ? empty({ icon: "pencil", title: "No hay borradores", text: "Una noche nueva nace como borrador y no se ve en la web hasta que la publicas." })
            : empty({
                icon: "calendar",
                title: "No hay ninguna noche por delante",
                text: "Crea la próxima para que salga en la agenda de la web.",
                action: linkButton("Nueva noche", "#/noches/nueva", { variant: "primary", icon: "plus" }),
              });
        }
        return card({ class: "card-flush" }, sorted.map((event) => eventRow(event, { year: tab === "borradores" })));
      },
    );
  }

  let timer = null;
  const searchBox = h(
    "div.search",
    icon("search", { size: 18 }),
    h("input.input", {
      type: "search",
      placeholder: "Buscar por nombre",
      "aria-label": "Buscar una noche por su nombre",
      oninput: (event) => {
        search = event.target.value;
        clearTimeout(timer);
        timer = setTimeout(show, 300);
      },
    }),
  );
  ctx.onLeave(() => clearTimeout(timer));

  show();
  return [
    pageHead({
      title: "Noches",
      subtitle: "Las fiestas y conciertos que salen en la agenda de la web.",
      actions: [linkButton("Nueva noche", "#/noches/nueva", { variant: "primary", icon: "plus" })],
    }),
    tabs(
      [
        { id: "proximas", label: "Próximas" },
        { id: "pasadas", label: "Pasadas" },
        { id: "borradores", label: "Borradores" },
      ],
      tab,
      (id) => {
        tab = id;
        history.replaceState(null, "", id === "proximas" ? "#/noches" : `#/noches?ver=${id}`);
        show();
      },
    ),
    h("div.stack", searchBox, list),
  ];
}

// ───────────────────────────────────────── La ficha ────────────────────────────────────────

const DEFAULT_OPENS = "23:59";
const DEFAULT_CLOSES = "06:00";

/** El día en que cierra una noche que abre `day` a `opens` y cierra a `closes`: el mismo o, si cruza la medianoche, el siguiente. */
function usualEndDay(day, opens, closes) {
  if (day === null || day === "") return "";
  return closes !== null && opens !== null && closes <= opens ? addDays(day, 1) : day;
}

/** Los valores del formulario a partir de una noche de la API (o de nada, para una nueva). */
function formValues(event, defaults) {
  if (event === null) {
    return {
      title: "",
      tagline: "",
      day: null,
      opens: defaults.opens,
      closes: defaults.closes,
      otherEndDay: false,
      endDay: null,
      room: defaults.room,
      venueId: defaults.venueId,
      flyerId: null,
      lineup: [],
      genres: [],
      kind: "club",
      rama: null,
      status: "anunciado",
      priceFrom: null,
      ticketUrl: "",
      ticketProvider: defaults.ticketProvider,
      minAge: defaults.minAge,
      description: [],
      featured: false,
      slug: "",
    };
  }
  const start = splitLocal(event.startsAtLocal);
  const end = splitLocal(event.endsAtLocal);
  return {
    title: event.title,
    tagline: event.tagline ?? "",
    day: start.date,
    opens: start.time,
    closes: end.time,
    otherEndDay: end.date !== usualEndDay(start.date, start.time, end.time),
    endDay: end.date,
    room: event.room,
    venueId: event.venueId,
    flyerId: event.flyerId,
    lineup: event.lineup.map((line) => ({
      name: line.name,
      role: line.role ?? "",
      isHeadliner: line.isHeadliner,
      startTime: line.startTime ?? null,
      endTime: line.endTime ?? null,
      artistId: line.artistId,
      linkedName: line.name,
    })),
    genres: [...event.genres],
    kind: event.kind,
    rama: event.rama,
    status: event.status,
    priceFrom: event.priceFrom,
    ticketUrl: event.ticketUrl ?? "",
    ticketProvider: event.ticketProvider,
    minAge: event.minAge,
    description: [...event.description],
    featured: event.featured,
    slug: event.slug,
  };
}

const DATE_KEYS = ["day", "opens", "closes", "otherEndDay", "endDay"];

/** Lo que se manda a la API: las claves del formulario que no son suyas (día y horas, line-up) se traducen. */
function toBody(changes, values, artists) {
  const body = {};
  for (const [key, value] of Object.entries(changes)) {
    if (DATE_KEYS.includes(key) || key === "lineup") continue;
    if (key === "slug" && value === "") continue;
    body[key] = value;
  }
  if (DATE_KEYS.some((key) => key in changes)) {
    const endDay = values.otherEndDay ? values.endDay : usualEndDay(values.day, values.opens, values.closes);
    body.startsAt = `${values.day ?? ""}T${values.opens ?? ""}`;
    body.endsAt = `${endDay ?? ""}T${values.closes ?? ""}`;
  }
  if ("lineup" in changes) {
    body.lineup = values.lineup.map((line) => {
      const name = line.name.trim();
      // Si el nombre es el de una ficha de artista, la línea se enlaza con ella (y hereda sus redes).
      const sameName = artists.find((artist) => artist.name.toLowerCase() === name.toLowerCase());
      const artistId = sameName?.id ?? (name === line.linkedName ? (line.artistId ?? null) : null);
      const artist = artists.find((item) => item.id === artistId);
      return {
        artistId,
        name: artist !== undefined && artist.name === name ? null : name,
        role: line.role.trim() === "" ? null : line.role,
        isHeadliner: line.isHeadliner === true,
        startTime: line.startTime || null,
        endTime: line.endTime || null,
      };
    });
  }
  return body;
}

/** Los errores de fechas de la API (startsAt, endsAt) se enseñan en los campos de día y hora del formulario. */
const DATE_FIELDS = { startsAt: "day", endsAt: "closes" };
function mapFieldErrors(error) {
  renameFieldErrors(error, (path) => DATE_FIELDS[path] ?? null);
}

function missingDates(values) {
  const fieldErrors = {};
  if (values.day === null || values.day === "") fieldErrors.day = ["Elige el día."];
  if (values.opens === null || values.opens === "") fieldErrors.opens = ["Pon la hora de apertura."];
  if (values.closes === null || values.closes === "") fieldErrors.closes = ["Pon la hora de cierre."];
  if (values.otherEndDay && (values.endDay === null || values.endDay === "")) fieldErrors.endDay = ["Elige el día en que termina."];
  return Object.keys(fieldErrors).length === 0 ? null : fieldErrors;
}

export function eventEditScreen(ctx) {
  const id = ctx.params.id === undefined ? null : Number(ctx.params.id);
  const copyFrom = ctx.query.get("copiar");
  const container = h("div");

  loadInto(
    container,
    async () => {
      const [meta, artists, venues, site, recent, source] = await Promise.all([
        getMeta(),
        getAll("/artists"),
        getAll("/venues"),
        api.get("/site"),
        api.get("/events", { query: { pageSize: 60 } }),
        id !== null ? api.get(`/events/${id}`) : copyFrom !== null ? api.get(`/events/${Number(copyFrom)}`) : null,
      ]);
      return { meta, artists, venues, site, recent: recent.items, source };
    },
    (data) => editor(ctx, id, data),
  );
  return container;
}

function editor(ctx, id, data) {
  const { meta, artists, venues, site } = data;
  const isNew = id === null;
  let event = isNew ? null : data.source;

  // Para una noche nueva, lo habitual sale ya puesto: la sala y las horas de la última, la edad y la venta del club.
  const last = data.recent[0] ?? null;
  const defaults = {
    opens: last === null ? DEFAULT_OPENS : splitLocal(last.startsAtLocal).time,
    closes: last === null ? DEFAULT_CLOSES : splitLocal(last.endsAtLocal).time,
    room: last?.room ?? "",
    venueId: last?.venueId ?? null,
    minAge: site.minAge ?? 18,
    ticketProvider: site.defaultTicketProvider ?? null,
  };
  let initial = formValues(event, defaults);
  let flyer = event?.flyer ?? null;
  if (isNew && data.source !== null) {
    // Copia de otra noche: todo menos el día, la dirección web y su publicación.
    initial = { ...formValues(data.source, defaults), day: null, endDay: null, otherEndDay: false, slug: "" };
    flyer = data.source.flyer;
  }
  /** El cartel del último punto de partida: al descartar los cambios se vuelve a él. */
  let savedFlyer = flyer;
  const form = createForm(initial);
  // Una copia ya trae contenido: cuenta como cambios sin guardar aunque no se toque nada.
  ctx.guard(() => form.isDirty() || (isNew && data.source !== null && form.values.title !== ""));

  const genreSuggestions = [...new Set(data.recent.flatMap((item) => item.genres))].sort((a, b) => a.localeCompare(b, "es"));
  const artistListId = "artistas-conocidos";
  const tz = meta.tz;

  // ── Cuándo ──
  const dateHint = h("p.field-hint");
  const endDayField = fields.date(form, "endDay", "Día en que termina");
  function refreshDates() {
    const values = form.values;
    endDayField.hidden = !values.otherEndDay;
    if (values.day === null || values.day === "" || !values.opens || !values.closes) {
      dateHint.textContent = "La hora es siempre la de Vigo. Si cierra de madrugada, se entiende que es la del día siguiente.";
      return;
    }
    const endDay = values.otherEndDay ? values.endDay : usualEndDay(values.day, values.opens, values.closes);
    const closing = endDay === values.day ? "ese mismo día" : endDay ? `el ${formatDayLong(endDay)}` : "…";
    dateHint.textContent = `Abre el ${formatDayLong(values.day)} a las ${values.opens} y cierra ${closing} a las ${values.closes}.`;
  }
  form.onChange(refreshDates);
  refreshDates();

  // ── Cartel ──
  const flyerField = imageField({
    media: flyer,
    kind: "cartel",
    noun: "cartel",
    hint: "La imagen de la noche. Sin cartel no se puede publicar.",
    onChange: (media) => {
      flyer = media;
      form.set("flyerId", media?.id ?? null);
    },
  });

  // ── Publicación ──
  const status = h("div");
  function paintStatus() {
    if (event === null) {
      mount(status, banner("info", [h("strong", "Noche nueva"), "Se guarda como borrador. No se ve en la web hasta que la publiques."]));
      return;
    }
    const publicUrl = `${String(site.url ?? "").replace(/\/+$/, "")}/eventos/${event.slug}`;
    const seeIt = linkButton("Ver en la web", publicUrl, { size: "sm", icon: "external", external: true });
    if (!event.isPublished) {
      mount(
        status,
        banner("warn", [h("strong", "Borrador"), "Todavía no se ve en la web."], [
          button("Publicar", { variant: "primary", size: "sm", icon: "megaphone", onClick: publish }),
        ]),
      );
    } else if (event.isPast) {
      mount(
        status,
        banner("info", [h("strong", "Ya ha pasado"), `Sigue en la web como noche pasada. Tiene ${count(event.photoCount, "foto")}.`], [
          linkButton("Fotos", `#/noches/${event.id}/fotos`, { size: "sm", icon: "images" }),
          seeIt,
        ]),
      );
    } else {
      mount(
        status,
        banner("ok", [h("strong", "Publicada"), `Se ve en la web. Es ${relativeDay(splitLocal(event.startsAtLocal).date, tz)}.`], [
          seeIt,
          button("Retirar", { size: "sm", icon: "eye-off", onClick: unpublish }),
        ]),
      );
    }
  }

  function adopt(saved, message) {
    event = saved;
    flyer = saved.flyer;
    savedFlyer = saved.flyer;
    form.reset(formValues(saved, defaults));
    flyerField.setMedia(flyer);
    paintStatus();
    refreshDates();
    if (message !== undefined) toast(message);
  }

  async function save() {
    const missing = missingDates(form.values);
    if (missing !== null) {
      form.setErrors(missing);
      toast("Falta el día o alguna hora.", "error");
      return false;
    }
    if (isNew) {
      const outcome = await submit(form, async () => {
        try {
          // Al crear se manda todo lo que tenga valor, no solo lo que haya cambiado.
          const everything = Object.fromEntries(Object.entries(form.values).filter(([, value]) => value !== null && value !== ""));
          return await api.post("/events", toBody(everything, form.values, artists));
        } catch (error) {
          mapFieldErrors(error);
          throw error;
        }
      });
      if (!outcome.ok) return false;
      toast("Noche creada como borrador. Cuando esté lista, publícala.");
      ctx.navigate(`#/noches/${outcome.result.id}`, { replace: true, force: true });
      return true;
    }
    if (!form.isDirty()) return true;
    const outcome = await submit(form, async () => {
      try {
        return await api.patch(`/events/${id}`, toBody(form.changes(), form.values, artists));
      } catch (error) {
        mapFieldErrors(error);
        throw error;
      }
    });
    if (!outcome.ok) return false;
    adopt(outcome.result, "Cambios guardados");
    return true;
  }

  async function publish() {
    if (!(await save())) return;
    const outcome = await submit(form, () => api.post(`/events/${id}/publish`));
    if (outcome.ok) adopt(outcome.result, "Publicada: ya se ve en la web");
  }

  async function unpublish() {
    const sure = await confirmDialog({
      title: "¿Retirar la noche de la web?",
      text: "Vuelve a ser un borrador: deja de verse en la agenda hasta que la publiques otra vez. No se borra nada.",
      confirmLabel: "Retirar",
    });
    if (!sure) return;
    const outcome = await submit(form, () => api.post(`/events/${id}/unpublish`));
    if (outcome.ok) adopt({ ...outcome.result }, "Retirada: ahora es un borrador");
  }

  async function remove() {
    const sure = await confirmDialog({
      title: `¿Borrar «${event.title}»?`,
      text:
        event.photoCount > 0
          ? `Se borra la noche con su line-up y su álbum de ${count(event.photoCount, "foto")}. No se puede deshacer.`
          : "Se borra la noche con su line-up. No se puede deshacer.",
      confirmLabel: "Borrar la noche",
      danger: true,
    });
    if (!sure) return;
    try {
      await api.del(`/events/${id}`);
      toast("Noche borrada");
      ctx.navigate("#/noches", { force: true });
    } catch (error) {
      toast(error.message, "error");
    }
  }

  paintStatus();

  const lineup = listEditor(form, "lineup", {
    itemName: "artista",
    addLabel: "Añadir artista",
    emptyText: "Todavía no hay nadie en el cartel.",
    max: 50,
    newItem: () => ({ name: "", role: "", isHeadliner: false, startTime: null, endTime: null, artistId: null, linkedName: "" }),
    row: (line) => [
      row(
        field("Nombre", textInput(line, "name", { list: artistListId, placeholder: "Nombre artístico" }), { scope: line, key: "name" }),
        fields.text(line, "role", "Detalle", { optional: true, placeholder: "warm up, b2b, live…" }),
      ),
      compactRow(fields.time(line, "startTime", "Empieza", { optional: true }), fields.time(line, "endTime", "Acaba", { optional: true })),
      toggle(line, "isHeadliner", "Cabeza de cartel"),
    ],
  });

  // ── Dónde: una de las salas registradas, o una nueva que se crea aquí mismo ──
  const roomOf = (venue) => (venue.city ? `${venue.name} · ${venue.city}` : venue.name);

  /** Elige la sala y escribe su nombre en «Cómo se lee en la web», salvo que ahí haya algo escrito a mano. */
  let pickedId = form.values.venueId;
  function pickVenue(venueId) {
    const venue = venues.find((item) => item.id === venueId);
    const previous = venues.find((item) => item.id === pickedId);
    pickedId = venueId;
    const room = (form.values.room ?? "").trim();
    const untouched = room === "" || (previous !== undefined && room === roomOf(previous));
    if (venue !== undefined && untouched) form.set("room", roomOf(venue));
    form.sync();
  }

  function newVenue() {
    const draft = createForm({ name: "", street: "", postalCode: "", city: site.city ?? "" });
    const create = async () => {
      const text = (key) => (draft.values[key].trim() === "" ? null : draft.values[key]);
      const outcome = await submit(
        draft,
        () => api.post("/venues", { name: draft.values.name, street: text("street"), postalCode: text("postalCode"), city: text("city") }),
        { success: "Sala creada" },
      );
      if (!outcome.ok) return;
      venues.push(outcome.result);
      paintVenue();
      form.set("venueId", outcome.result.id);
      pickVenue(outcome.result.id);
      handle.close();
    };
    const handle = modal({
      title: "Sala nueva",
      body: h(
        "form.stack-sm",
        {
          novalidate: true,
          onsubmit: (event) => {
            event.preventDefault();
            create();
          },
        },
        fields.text(draft, "name", "Nombre de la sala", { placeholder: "Kingston Club", maxLength: 191 }),
        fields.text(draft, "street", "Calle y número", { optional: true }),
        row(fields.text(draft, "postalCode", "Código postal", { optional: true, inputMode: "numeric" }), fields.text(draft, "city", "Ciudad", { optional: true })),
        h("p.field-hint", "Con esto basta. El mapa, el aforo y lo demás se completan cuando quieras en «Salas»."),
      ),
      footer: [button("Cancelar", { onClick: () => handle.close() }), button("Crear sala", { variant: "primary", onClick: create })],
    });
  }

  const venueSlot = h("div.stack-sm");
  function paintVenue() {
    form.forget(venueSlot);
    mount(
      venueSlot,
      fields.select(
        form,
        "venueId",
        "Dónde",
        venues.map((venue) => ({ value: venue.id, label: roomOf(venue) })),
        {
          empty: venues.length === 0 ? "Todavía no hay ninguna sala" : "Elige una sala…",
          hint: "Las salas registradas en «Salas». La web toma de su ficha la dirección para el mapa y los buscadores.",
          onChange: (venueId) => pickVenue(venueId ?? null),
        },
      ),
      h("div", button("Crear una sala nueva", { size: "sm", icon: "plus", onClick: newVenue })),
    );
  }
  paintVenue();

  const advanced = h(
    "details.fold",
    h("summary", h("span", "Más opciones", h("span.fold-hint", " · tipo, color, dirección web"))),
    h(
      "div.fold-body",
      row(
        fields.select(form, "kind", "Tipo de noche", optionsOf(meta.lists.eventKinds, EVENT_KIND)),
        fields.select(
          form,
          "rama",
          "Color en la agenda",
          meta.lists.ramas.map((rama) => ({ value: rama.id, label: `${rama.id} · ${rama.name}` })),
          { empty: "Automático, según los géneros", hint: "El color con el que la web marca la noche." },
        ),
      ),
      fields.toggle(form, "featured", "Destacar esta noche", { hint: "La web la enseña en grande en la portada." }),
      isNew
        ? null
        : fields.text(form, "slug", "Dirección en la web", {
            hint: `${String(site.url ?? "").replace(/\/+$/, "")}/eventos/… Solo minúsculas, números y guiones. Si la cambias, los enlaces ya compartidos dejan de funcionar.`,
            autocapitalize: "off",
          }),
    ),
  );

  return [
    pageHead({
      title: isNew ? "Nueva noche" : event.title,
      subtitle: isNew ? null : formatLocal(event.startsAtLocal, { year: true }),
      back: "#/noches",
      actions: isNew
        ? undefined
        : [
            linkButton(`Fotos (${event.photoCount})`, `#/noches/${id}/fotos`, { icon: "images" }),
            linkButton("Duplicar", `#/noches/nueva?copiar=${id}`, { icon: "copy", variant: "ghost" }),
          ],
    }),
    h("datalist", { id: artistListId }, artists.map((artist) => h("option", { value: artist.name }))),
    h(
      "form.stack",
      {
        novalidate: true,
        onsubmit: (submitEvent) => {
          submitEvent.preventDefault();
          save();
        },
      },
      status,
      card(
        "Lo básico",
        fields.text(form, "title", "Nombre de la noche", { placeholder: "Sótano: Nëro toda la noche", maxLength: 191 }),
        row(fields.date(form, "day", "Día"), compactRow(fields.time(form, "opens", "Abre"), fields.time(form, "closes", "Cierra"))),
        dateHint,
        fields.toggle(form, "otherEndDay", "Termina otro día", { hint: "Solo para algo que dure más de una noche, como un festival." }),
        endDayField,
        venueSlot,
        fields.text(form, "room", "Cómo se lee en la web", {
          placeholder: "Kingston Club · Vigo",
          hint: "El sitio tal como sale en la agenda. Se rellena solo al elegir la sala y lo puedes retocar. Hace falta para publicar.",
        }),
        fields.text(form, "tagline", "Frase corta", { optional: true, placeholder: "Una línea que acompaña al nombre" }),
      ),
      card("Cartel", h("div.field", flyerField, form.errorSlot("flyerId"))),
      card({ title: "Line-up", hint: "En el orden del cartel. Al escribir un nombre que ya tiene ficha en «Artistas», se enlaza solo. Las horas de cada uno son opcionales: si no las pones, la web no enseña horarios." }, lineup),
      card(
        "Entradas",
        row(
          fields.number(form, "priceFrom", "Precio desde", { min: 0, step: 0.01, suffix: "€", optional: true, hint: "Vacío: sin precio. 0: gratis." }),
          fields.select(form, "status", "Estado", optionsOf(meta.lists.eventStatuses, EVENT_STATUS)),
        ),
        fields.text(form, "ticketUrl", "Enlace para comprar", { type: "url", optional: true, placeholder: "https://…", inputMode: "url" }),
        row(
          fields.select(form, "ticketProvider", "Dónde se venden", optionsOf(meta.lists.ticketProviders, TICKET_PROVIDER), { empty: "Sin indicar" }),
          fields.number(form, "minAge", "Edad mínima", { min: 0, max: 99, suffix: "años" }),
        ),
      ),
      card(
        "Descripción",
        fields.area(form, "description", "Texto de la noche", {
          paragraphs: true,
          rows: 6,
          optional: true,
          hint: "Deja una línea en blanco entre párrafos.",
        }),
        fields.chips(form, "genres", "Géneros", {
          optional: true,
          suggestions: genreSuggestions,
          max: 20,
          placeholder: "Techno, Urbano… y pulsa Intro",
          hint: "Salen como etiquetas y deciden el color de la noche en la agenda.",
        }),
      ),
      advanced,
      isNew
        ? null
        : card(
            { title: "Borrar", hint: "Quita la noche de la web y del panel para siempre." },
            h("div", button("Borrar esta noche", { variant: "danger", icon: "trash", onClick: remove })),
          ),
      saveBar(form, {
        onSave: save,
        saveLabel: isNew ? "Crear noche" : "Guardar cambios",
        always: isNew,
        onDiscard: () => {
          flyer = savedFlyer;
          flyerField.setMedia(savedFlyer);
        },
      }),
    ),
  ];
}

/** Para otras pantallas: el precio y el estado de venta de una noche en una línea. */
export function ticketSummary(event) {
  return [formatPrice(event.priceFrom), EVENT_STATUS[event.status]].filter((part) => part !== "" && part !== undefined).join(" · ");
}
