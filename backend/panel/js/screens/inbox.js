// Buzón: lo que llega de los tres formularios de la web (contacto, «Propón tu noche» y el boletín). Una pestaña para
// cada uno; los mensajes y las propuestas se abren en una ventana para leerlos, contestarlos y clasificarlos.
import { api, getMeta, isAdmin } from "../api.js";
import { h, mount } from "../dom.js";
import { BOOKING_STATUS, count, formatDayLong, formatInstant, label, MESSAGE_STATUS, SUBSCRIBER_STATUS } from "../format.js";
import { icon } from "../icons.js";
import { badge, button, card, confirmDialog, empty, linkButton, listRow, loadInto, modal, pageHead, tabs, toast } from "../ui.js";

const PAGE_SIZE = 30;
const TABS = ["mensajes", "propuestas", "suscriptores"];

/** El color de la etiqueta de cada estado: lo pendiente llama la atención; lo cerrado, no. */
const STATUS_VARIANT = {
  nuevo: "red",
  nueva: "red",
  leido: "muted",
  "en-curso": "info",
  respondido: "ok",
  aceptada: "ok",
  archivado: "muted",
  descartada: "muted",
  spam: "warn",
  activo: "ok",
  baja: "muted",
};

function statusBadge(names, status) {
  return badge(label(names, status), STATUS_VARIANT[status] ?? "muted");
}

/** Una pareja etiqueta-valor de un `dl.facts`. Sin valor no se pinta. */
function fact(term, value) {
  if (value === null || value === undefined || value === "") return null;
  return h("div", h("dt", term), h("dd", value));
}

/** Un enlace de correo con el asunto ya puesto. */
function mailtoHref(email, subject) {
  return `mailto:${email}?subject=${encodeURIComponent(subject)}`;
}

// ───────────────────────────────── Una lista paginada con filtros ────────────────────────────

/**
 * La lista de una pestaña: buscador, filtro por estado y filas de 30 en 30 con «Ver más».
 *   path        ruta de la API
 *   statuses    nombres de los estados (para el desplegable)
 *   allLabel    texto de la opción «todos»
 *   searchHint  qué busca el buscador
 *   row(item)   la fila de un elemento
 *   emptyFor(status, q)   lo que se enseña si no hay nada
 * Devuelve `{ el, replace(item) }`: `replace` vuelve a pintar la fila de un elemento que ha cambiado.
 */
function pagedList(ctx, options) {
  let status = "";
  let search = "";
  const rowsById = new Map();
  const list = h("div");

  function show() {
    let page = 1;
    let shown = 0;
    rowsById.clear();
    const rows = h("div");
    const more = h("div.pager");
    const q = search.trim();
    const loadPage = async () => {
      const result = await api.get(options.path, { query: { status, q, page, pageSize: PAGE_SIZE } });
      for (const item of result.items) {
        const element = options.row(item);
        rowsById.set(item.id, element);
        rows.append(element);
      }
      shown += result.items.length;
      mount(
        more,
        shown < result.total
          ? [
              h("span", `${shown} de ${result.total}`),
              button("Ver más", {
                onClick: async () => {
                  page += 1;
                  await loadPage();
                },
              }),
            ]
          : null,
      );
      return result;
    };
    loadInto(list, loadPage, (result) =>
      result.total === 0 ? card(options.emptyFor(status, q)) : [card({ class: "card-flush" }, rows), more],
    );
  }

  let timer = null;
  ctx.onLeave(() => clearTimeout(timer));
  const searchBox = h(
    "div.search.grow",
    icon("search", { size: 18 }),
    h("input.input", {
      type: "search",
      placeholder: options.searchHint,
      "aria-label": options.searchHint,
      oninput: (event) => {
        search = event.target.value;
        clearTimeout(timer);
        timer = setTimeout(show, 300);
      },
    }),
  );
  const filter = h(
    "select.input.select",
    {
      "aria-label": "Enseñar solo los que están en un estado",
      onchange: (event) => {
        status = event.target.value;
        show();
      },
    },
    h("option", { value: "" }, options.allLabel),
    Object.entries(options.statuses).map(([value, text]) => h("option", { value }, text)),
  );

  show();
  return {
    el: h("div.stack", h("div.field-row", searchBox, filter), list),
    replace(item) {
      const old = rowsById.get(item.id);
      if (old === undefined) return;
      const next = options.row(item);
      rowsById.set(item.id, next);
      old.replaceWith(next);
    },
    reload: show,
  };
}

/** Los botones para pasar a otro estado (todos menos el actual). */
function statusButtons(names, current, onPick) {
  return h(
    "div.stack-sm",
    h("p.muted.small", "Cambiar a:"),
    h(
      "div.inline",
      Object.entries(names)
        .filter(([value]) => value !== current && value !== "nuevo" && value !== "nueva")
        .map(([value, text]) => button(text, { size: "sm", onClick: () => onPick(value) })),
    ),
  );
}

// ───────────────────────────────────────── El buzón ────────────────────────────────────────

export function inboxScreen(ctx) {
  let current = TABS.includes(ctx.params.tab) ? ctx.params.tab : "mensajes";
  const body = h("div");
  const tz = { value: "Europe/Madrid" };

  const tabBar = tabs(
    [
      { id: "mensajes", label: "Mensajes" },
      { id: "propuestas", label: "Propuestas" },
      { id: "suscriptores", label: "Boletín" },
    ],
    current,
    (id) => {
      current = id;
      history.replaceState(null, "", id === "mensajes" ? "#/buzon" : `#/buzon/${id}`);
      show();
    },
  );

  /** Los números de pendientes de las pestañas y del menú. */
  async function refreshCounts() {
    ctx.refreshNav();
    try {
      const summary = await api.get("/inbox/summary");
      tabBar.setCount("mensajes", summary.messages.nuevo ?? 0);
      tabBar.setCount("propuestas", summary.bookings.nueva ?? 0);
    } catch {
      // Los números son una ayuda: si fallan, la lista ya dirá lo que pasa.
    }
  }

  function show() {
    if (current === "propuestas") mount(body, bookingsTab(ctx, tz, refreshCounts));
    else if (current === "suscriptores") mount(body, subscribersTab(ctx, tz, refreshCounts));
    else mount(body, messagesTab(ctx, tz, refreshCounts));
  }

  // La zona horaria del club, para las fechas de llegada; mientras llega, la de Vigo.
  getMeta()
    .then((meta) => {
      tz.value = meta.tz;
    })
    .catch(() => {})
    .finally(show);
  refreshCounts();

  return [
    pageHead({ title: "Buzón", subtitle: "Lo que la gente manda desde los formularios de la web: contacto, propuestas de noche y boletín." }),
    tabBar,
    body,
  ];
}

// ───────────────────────────────────────── Mensajes ────────────────────────────────────────

function messagesTab(ctx, tz, refreshCounts) {
  const list = pagedList(ctx, {
    path: "/messages",
    statuses: MESSAGE_STATUS,
    allLabel: "Todos los mensajes",
    searchHint: "Buscar por nombre, correo o asunto",
    row: messageRow,
    emptyFor: (status, q) =>
      q !== ""
        ? empty({ icon: "search", title: "Ningún mensaje coincide con la búsqueda" })
        : status === "nuevo"
          ? empty({ icon: "inbox", title: "No hay mensajes nuevos", text: "Todo lo que ha llegado está leído." })
          : status !== ""
            ? empty({ icon: "inbox", title: `No hay mensajes en «${MESSAGE_STATUS[status]}»` })
            : empty({ icon: "mail", title: "Todavía no ha llegado ningún mensaje", text: "Aquí salen los que se mandan desde la página de contacto de la web." }),
  });

  function messageRow(message) {
    const element = listRow({
      onClick: () => openMessage(message),
      title: message.subject,
      badges: [statusBadge(MESSAGE_STATUS, message.status)],
      meta: `${message.name} · ${formatInstant(message.createdAt, tz.value)}`,
    });
    if (message.status === "nuevo") element.classList.add("is-unread");
    return element;
  }

  async function setStatus(message, status) {
    try {
      const saved = await api.patch(`/messages/${message.id}`, { status });
      Object.assign(message, saved);
      list.replace(message);
      refreshCounts();
      return true;
    } catch (error) {
      toast(error.message, "error");
      return false;
    }
  }

  function openMessage(message) {
    const content = h("div.stack");
    const paint = () =>
      mount(
        content,
        h(
          "dl.facts.facts-2",
          fact("De", message.name),
          fact("Correo", h("a", { href: `mailto:${message.email}` }, message.email)),
          fact("Recibido", formatInstant(message.createdAt, tz.value)),
          fact("Estado", statusBadge(MESSAGE_STATUS, message.status)),
        ),
        h("dl.facts", fact("Mensaje", message.message)),
        h("p.muted.small", "«Responder por correo» abre tu aplicación de correo con el asunto ya puesto. Cuando lo hayas contestado, márcalo como «Respondido»."),
        statusButtons(MESSAGE_STATUS, message.status, async (status) => {
          if (await setStatus(message, status)) {
            toast(`Marcado como «${MESSAGE_STATUS[status]}»`);
            paint();
          }
        }),
      );
    paint();
    const handle = modal({
      title: message.subject,
      autofocus: false,
      body: content,
      footer: [
        isAdmin()
          ? button("Borrar", {
              variant: "danger",
              icon: "trash",
              onClick: async () => {
                const sure = await confirmDialog({
                  title: "¿Borrar este mensaje?",
                  text: `Se borra para siempre el mensaje de ${message.name}. Si solo quieres quitarlo de en medio, mejor archívalo.`,
                  confirmLabel: "Borrar el mensaje",
                  danger: true,
                });
                if (!sure) return;
                try {
                  await api.del(`/messages/${message.id}`);
                  handle.close();
                  toast("Mensaje borrado");
                  list.reload();
                  refreshCounts();
                } catch (error) {
                  toast(error.message, "error");
                }
              },
            })
          : null,
        linkButton("Responder por correo", mailtoHref(message.email, `Re: ${message.subject}`), { variant: "primary", icon: "reply" }),
      ],
    });
    // Abrirlo es leerlo: uno nuevo pasa solo a «leído».
    if (message.status === "nuevo") setStatus(message, "leido").then((ok) => ok && handle.body.isConnected && paint());
  }

  return list.el;
}

// ──────────────────────────────────────── Propuestas ───────────────────────────────────────

function bookingsTab(ctx, tz, refreshCounts) {
  const list = pagedList(ctx, {
    path: "/bookings",
    statuses: BOOKING_STATUS,
    allLabel: "Todas las propuestas",
    searchHint: "Buscar por nombre, correo o teléfono",
    row: bookingRow,
    emptyFor: (status, q) =>
      q !== ""
        ? empty({ icon: "search", title: "Ninguna propuesta coincide con la búsqueda" })
        : status === "nueva"
          ? empty({ icon: "inbox", title: "No hay propuestas nuevas", text: "Todas las que han llegado están vistas." })
          : status !== ""
            ? empty({ icon: "inbox", title: `No hay propuestas en «${BOOKING_STATUS[status]}»` })
            : empty({ icon: "calendar", title: "Todavía no ha llegado ninguna propuesta", text: "Aquí salen las que se mandan desde «Propón tu noche» en la web." }),
  });

  function bookingRow(booking) {
    const element = listRow({
      onClick: () => openBooking(booking),
      title: booking.name,
      badges: [statusBadge(BOOKING_STATUS, booking.status)],
      meta: `${booking.kind} · ${formatDayLong(booking.preferredDate)} · ${count(booking.people, "persona")}`,
    });
    if (booking.status === "nueva") element.classList.add("is-unread");
    return element;
  }

  async function setStatus(booking, status) {
    try {
      const saved = await api.patch(`/bookings/${booking.id}`, { status });
      Object.assign(booking, saved);
      list.replace(booking);
      refreshCounts();
      return true;
    } catch (error) {
      toast(error.message, "error");
      return false;
    }
  }

  function openBooking(booking) {
    const content = h("div.stack");
    const paint = () =>
      mount(
        content,
        h(
          "dl.facts.facts-2",
          fact("Nombre", booking.name),
          fact("Tipo de noche", booking.kind),
          fact("Fecha que prefiere", formatDayLong(booking.preferredDate)),
          fact("Personas", String(booking.people)),
          fact("Teléfono", h("a", { href: `tel:${booking.phone.replace(/[^\d+]/g, "")}` }, booking.phone)),
          fact("Correo", h("a", { href: `mailto:${booking.email}` }, booking.email)),
          fact("Recibida", formatInstant(booking.createdAt, tz.value)),
          fact("Estado", statusBadge(BOOKING_STATUS, booking.status)),
        ),
        h("dl.facts", fact("Lo que cuenta", booking.message ?? "No ha escrito nada más.")),
        statusButtons(BOOKING_STATUS, booking.status, async (status) => {
          if (await setStatus(booking, status)) {
            toast(`Marcada como «${BOOKING_STATUS[status]}»`);
            paint();
          }
        }),
      );
    paint();
    const handle = modal({
      title: `Propuesta de ${booking.name}`,
      autofocus: false,
      body: content,
      footer: [
        isAdmin()
          ? button("Borrar", {
              variant: "danger",
              icon: "trash",
              onClick: async () => {
                const sure = await confirmDialog({
                  title: "¿Borrar esta propuesta?",
                  text: `Se borra para siempre la propuesta de ${booking.name}. Si solo quieres quitarla de en medio, márcala como «Descartada».`,
                  confirmLabel: "Borrar la propuesta",
                  danger: true,
                });
                if (!sure) return;
                try {
                  await api.del(`/bookings/${booking.id}`);
                  handle.close();
                  toast("Propuesta borrada");
                  list.reload();
                  refreshCounts();
                } catch (error) {
                  toast(error.message, "error");
                }
              },
            })
          : null,
        linkButton("Llamar", `tel:${booking.phone.replace(/[^\d+]/g, "")}`, { icon: "phone" }),
        linkButton("Responder por correo", mailtoHref(booking.email, `Tu propuesta de noche en Barullo (${booking.kind})`), {
          variant: "primary",
          icon: "reply",
        }),
      ],
    });
    // Abrirla es verla: una nueva pasa sola a «en curso».
    if (booking.status === "nueva") setStatus(booking, "en-curso").then((ok) => ok && handle.body.isConnected && paint());
  }

  return list.el;
}

// ─────────────────────────────────────── Suscriptores ──────────────────────────────────────

function subscribersTab(ctx, tz, refreshCounts) {
  const list = pagedList(ctx, {
    path: "/subscribers",
    statuses: SUBSCRIBER_STATUS,
    allLabel: "Activos y de baja",
    searchHint: "Buscar por correo",
    row: subscriberRow,
    emptyFor: (status, q) =>
      q !== ""
        ? empty({ icon: "search", title: "Ningún correo coincide con la búsqueda" })
        : status !== ""
          ? empty({ icon: "users", title: `No hay suscriptores «${SUBSCRIBER_STATUS[status]}»` })
          : empty({ icon: "users", title: "Todavía no se ha apuntado nadie", text: "Aquí salen los correos que se apuntan al boletín desde la web." }),
  });

  function subscriberRow(subscriber) {
    const active = subscriber.status === "activo";
    return listRow({
      // Un correo largo no tiene espacios: se deja partir donde haga falta para no desbordar en el móvil.
      title: h("span", { style: { overflowWrap: "anywhere" } }, subscriber.email),
      badges: [statusBadge(SUBSCRIBER_STATUS, subscriber.status)],
      // El botón va debajo del texto y no al lado: así el correo tiene todo el ancho.
      meta: h("div.stack-sm", h("span", `Apuntado el ${formatInstant(subscriber.consentAt, tz.value)}${subscriber.source ? ` · desde «${subscriber.source}»` : ""}`), h("div", button(active ? "Dar de baja" : "Reactivar", {
        size: "sm",
        icon: active ? "ban" : "undo",
        onClick: async () => {
          if (active) {
            const sure = await confirmDialog({
              title: "¿Dar de baja este correo?",
              text: `${subscriber.email} deja de recibir el boletín. No se borra: lo puedes volver a activar.`,
              confirmLabel: "Dar de baja",
            });
            if (!sure) return;
          }
          try {
            const saved = await api.patch(`/subscribers/${subscriber.id}`, { status: active ? "baja" : "activo" });
            Object.assign(subscriber, saved);
            list.replace(subscriber);
            refreshCounts();
            toast(active ? "Dado de baja" : "Vuelve a estar activo");
          } catch (error) {
            toast(error.message, "error");
          }
        },
      }))),
      trailing: null,
    });
  }

  const download = (separator, filename) =>
    api.download("/subscribers/export.csv", { separator }, filename).catch((error) => toast(error.message, "error"));

  const exportCard = isAdmin()
    ? card(
        { title: "Descargar la lista", hint: "Todos los correos, con su estado y desde cuándo están apuntados. Son datos personales: guárdalos con cuidado." },
        h(
          "div.inline",
          button("Para Excel", { variant: "primary", icon: "download", onClick: () => download("semicolon", "suscriptores-barullo.csv") }),
          button("Para una herramienta de correo", { icon: "download", onClick: () => download("comma", "suscriptores-barullo-comas.csv") }),
        ),
        h("p.field-hint", "«Para Excel» se abre bien con doble clic en un Excel en español. La otra versión, separada por comas, es la que piden Mailchimp, Brevo y compañía para importar contactos."),
      )
    : null;

  return h("div.stack", list.el, exportCard);
}
