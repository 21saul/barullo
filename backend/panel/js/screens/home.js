// Inicio: lo que viene, lo que está a medias y los atajos a lo que más se hace.
import { api, getAll, getMeta } from "../api.js";
import { h } from "../dom.js";
import { count, daysBetween, splitLocal, today } from "../format.js";
import { icon } from "../icons.js";
import { card, empty, linkButton, listRow, loadInto, pageHead } from "../ui.js";
import { eventRow } from "./events.js";

const UPCOMING_SHOWN = 5;
/** Hasta cuántos días después de una noche se recuerda que faltan sus fotos. */
const PHOTOS_REMINDER_DAYS = 45;

function quickAction(href, iconName, title, detail, primary) {
  return h(
    "a",
    { class: primary === true ? "quick-action is-primary" : "quick-action", href },
    icon(iconName, { size: 24 }),
    h("span", title, detail === undefined ? null : h("small", detail)),
  );
}

/** Lo que conviene hacer: borradores, noches sin entradas, fotos por subir y mensajes sin leer. */
function pending(data) {
  const { upcoming, past, summary, tz } = data;
  const now = today(tz);
  const tasks = [];

  for (const event of upcoming) {
    if (!event.isPublished) {
      tasks.push({
        href: `#/noches/${event.id}`,
        icon: "pencil",
        title: `«${event.title}» está en borrador`,
        meta: event.flyer === null ? "No se ve en la web. Le falta el cartel para poder publicarla." : "No se ve en la web hasta que la publiques.",
      });
    } else if (event.ticketUrl === null && event.status === "anunciado" && event.ticketProvider !== "taquilla") {
      tasks.push({
        href: `#/noches/${event.id}`,
        icon: "ticket",
        title: `«${event.title}» no tiene enlace de entradas`,
        meta: "Está publicada, pero desde la web no se puede comprar.",
      });
    }
  }

  for (const event of past) {
    const age = daysBetween(splitLocal(event.startsAtLocal).date, now);
    if (!event.isPublished || event.status === "cancelado" || age > PHOTOS_REMINDER_DAYS) continue;
    if (event.photoCount === 0) {
      tasks.push({
        href: `#/noches/${event.id}/fotos`,
        icon: "camera",
        title: `Faltan las fotos de «${event.title}»`,
        meta: "Súbelas para que salga en la galería.",
      });
    } else if (!event.galleryPublished) {
      tasks.push({
        href: `#/noches/${event.id}/fotos`,
        icon: "eye-off",
        title: `Las fotos de «${event.title}» no están publicadas`,
        meta: `Hay ${count(event.photoCount, "foto")} subidas que todavía no se ven en la web.`,
      });
    }
  }

  const messages = summary.messages.nuevo ?? 0;
  const bookings = summary.bookings.nueva ?? 0;
  if (messages > 0) {
    tasks.push({
      href: "#/buzon/mensajes",
      icon: "mail",
      title: messages === 1 ? "Hay un mensaje sin leer" : `Hay ${messages} mensajes sin leer`,
      meta: "Llegan desde el formulario de contacto de la web.",
    });
  }
  if (bookings > 0) {
    tasks.push({
      href: "#/buzon/propuestas",
      icon: "sparkles",
      title: bookings === 1 ? "Hay una propuesta de noche nueva" : `Hay ${bookings} propuestas de noche nuevas`,
      meta: "Llegan desde «Propón tu noche».",
    });
  }
  return tasks;
}

export function homeScreen() {
  const body = h("div.stack");

  loadInto(
    body,
    async () => {
      const [meta, upcoming, past, summary, site] = await Promise.all([
        getMeta(),
        getAll("/events", { period: "upcoming" }),
        api.get("/events", { query: { period: "past", pageSize: 8 } }),
        api.get("/inbox/summary"),
        api.get("/site"),
      ]);
      upcoming.sort((a, b) => a.date.localeCompare(b.date));
      return { tz: meta.tz, upcoming, past: past.items, summary, site };
    },
    (data) => {
      const tasks = pending(data);
      const unread = (data.summary.messages.nuevo ?? 0) + (data.summary.bookings.nueva ?? 0);
      const published = data.upcoming.filter((event) => event.isPublished);
      return [
        h(
          "div.quick-actions",
          quickAction("#/noches/nueva", "plus", "Nueva noche", "Anunciar una fiesta", true),
          quickAction("#/fotos", "camera", "Subir fotos", "De una noche que ya pasó"),
          quickAction("#/buzon", "inbox", "Buzón", unread === 0 ? "Nada nuevo" : unread === 1 ? "1 sin leer" : `${unread} sin leer`),
          quickAction("#/web", "globe", "La web", "Textos, horario, redes…"),
        ),

        tasks.length === 0
          ? null
          : [
              h("h2.section-title", "Pendiente"),
              card(
                { class: "card-flush" },
                tasks.map((task) =>
                  listRow({
                    href: task.href,
                    media: h("div.thumb.thumb-square.thumb-empty", icon(task.icon, { size: 20 })),
                    title: task.title,
                    meta: task.meta,
                  }),
                ),
              ),
            ],

        h(
          "h2.section-title",
          h("span", `Próximas noches · ${published.length} ${published.length === 1 ? "publicada" : "publicadas"}`),
          data.upcoming.length > 0 ? h("a", { href: "#/noches" }, "Ver todas") : null,
        ),
        data.upcoming.length === 0
          ? card(
              empty({
                icon: "calendar",
                title: "No hay ninguna noche por delante",
                text: "La agenda de la web está vacía. Crea la próxima para que la gente la vea.",
                action: linkButton("Nueva noche", "#/noches/nueva", { variant: "primary", icon: "plus" }),
              }),
            )
          : card({ class: "card-flush" }, data.upcoming.slice(0, UPCOMING_SHOWN).map((event) => eventRow(event))),

        !data.site.url ? null : h(
          "p.muted.small",
          "La web pública: ",
          h("a", { href: data.site.url, target: "_blank", rel: "noopener noreferrer" }, String(data.site.url).replace(/^https?:\/\//, "")),
          ". Un cambio hecho aquí tarda como mucho unos minutos en verse.",
        ),
      ];
    },
  );

  return [
    pageHead({ title: "Hola", subtitle: "Desde aquí se cambia todo lo que sale en la web de Barullo." }),
    body,
  ];
}
