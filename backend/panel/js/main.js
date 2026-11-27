// Arranque del panel: decide entre la pantalla de entrada y el armazón con su menú, y pone en marcha el enrutador.
import { api, getSession, login, logout, onSessionChange, verifySession } from "./api.js";
import { h, mount } from "./dom.js";
import { icon } from "./icons.js";
import { startRouter } from "./router.js";
import { banner, button, closeAllModals, iconButton, modal } from "./ui.js";

const app = document.getElementById("app");

// ───────────────────────────────────────── Rutas ───────────────────────────────────────────

const events = () => import("./screens/events.js");
const album = () => import("./screens/album.js");
const inbox = () => import("./screens/inbox.js");
const artists = () => import("./screens/artists.js");
const venues = () => import("./screens/venues.js");
const site = () => import("./screens/site.js");
const pages = () => import("./screens/pages.js");
const faq = () => import("./screens/faq.js");
const legal = () => import("./screens/legal.js");
const media = () => import("./screens/media.js");

/** `nav` es la entrada del menú que queda marcada; `view`, la función que exporta el módulo de la pantalla. */
const ROUTES = [
  { path: "/", nav: "inicio", title: "Inicio", load: () => import("./screens/home.js"), view: "homeScreen" },
  { path: "/noches", nav: "noches", title: "Noches", load: events, view: "eventListScreen" },
  { path: "/noches/nueva", nav: "noches", title: "Nueva noche", load: events, view: "eventEditScreen" },
  { path: "/noches/:id", nav: "noches", title: "Noche", load: events, view: "eventEditScreen" },
  { path: "/noches/:id/fotos", nav: "fotos", title: "Fotos de la noche", load: album, view: "albumScreen" },
  { path: "/fotos", nav: "fotos", title: "Fotos", load: album, view: "albumListScreen" },
  { path: "/buzon", nav: "buzon", title: "Buzón", load: inbox, view: "inboxScreen" },
  { path: "/buzon/:tab", nav: "buzon", title: "Buzón", load: inbox, view: "inboxScreen" },
  { path: "/artistas", nav: "artistas", title: "Artistas", load: artists, view: "artistListScreen" },
  { path: "/artistas/:id", nav: "artistas", title: "Artista", load: artists, view: "artistEditScreen" },
  { path: "/salas", nav: "salas", title: "Salas", load: venues, view: "venueListScreen" },
  { path: "/salas/:id", nav: "salas", title: "Sala", load: venues, view: "venueEditScreen" },
  { path: "/web", nav: "web", title: "La web", load: site, view: "webHubScreen" },
  { path: "/web/club", nav: "web", title: "Datos del club", load: site, view: "siteSettingsScreen" },
  { path: "/web/horario", nav: "web", title: "Horario", load: site, view: "hoursScreen" },
  { path: "/web/redes", nav: "web", title: "Redes sociales", load: site, view: "socialsScreen" },
  { path: "/web/menus", nav: "web", title: "Menús", load: site, view: "menusScreen" },
  { path: "/web/paginas", nav: "web", title: "Textos de las páginas", load: pages, view: "pageListScreen" },
  { path: "/web/paginas/:key", nav: "web", title: "Página", load: pages, view: "pageEditScreen" },
  { path: "/web/preguntas", nav: "web", title: "Preguntas frecuentes", load: faq, view: "faqScreen" },
  { path: "/web/legales", nav: "web", title: "Textos legales", load: legal, view: "legalListScreen" },
  { path: "/web/legales/:slug", nav: "web", title: "Texto legal", load: legal, view: "legalEditScreen" },
  { path: "/imagenes", nav: "imagenes", title: "Imágenes", load: media, view: "mediaScreen" },
  { path: "/cuenta", nav: "cuenta", title: "Mi cuenta", load: () => import("./screens/account.js"), view: "accountScreen" },
];

/** El menú. Los cuatro primeros son además la barra de abajo del móvil. */
const NAV = [
  { id: "inicio", label: "Inicio", icon: "home", href: "#/" },
  { id: "noches", label: "Noches", icon: "calendar", href: "#/noches" },
  { id: "fotos", label: "Fotos", icon: "images", href: "#/fotos" },
  { id: "buzon", label: "Buzón", icon: "inbox", href: "#/buzon" },
  { id: "artistas", label: "Artistas", icon: "mic", href: "#/artistas", group: "Más" },
  { id: "salas", label: "Salas", icon: "building", href: "#/salas" },
  { id: "web", label: "La web", icon: "globe", href: "#/web" },
  { id: "imagenes", label: "Imágenes", icon: "image", href: "#/imagenes" },
  { id: "cuenta", label: "Mi cuenta", icon: "user", href: "#/cuenta" },
];
const TABBAR = NAV.slice(0, 4);

// ───────────────────────────────────── Pantalla de entrada ─────────────────────────────────

function renderLogin(notice) {
  document.title = "Entrar · Barullo";
  const user = h("input.input", {
    id: "login-user",
    type: "text",
    name: "username",
    autocomplete: "username",
    autocapitalize: "off",
    spellcheck: false,
    required: true,
    autofocus: true,
  });
  const password = h("input.input", {
    id: "login-password",
    type: "password",
    name: "password",
    autocomplete: "current-password",
    required: true,
  });
  const reveal = iconButton("eye", "Ver la contraseña", () => {
    const visible = password.type === "text";
    password.type = visible ? "password" : "text";
    reveal.setAttribute("aria-label", visible ? "Ver la contraseña" : "Ocultar la contraseña");
    mount(reveal, icon(visible ? "eye" : "eye-off", { size: 18 }));
  });
  const problem = h("div", { hidden: true });
  const submit = button("Entrar", { variant: "primary", type: "submit", block: true });

  const form = h(
    "form.login-form",
    {
      onsubmit: async (event) => {
        event.preventDefault();
        if (submit.classList.contains("is-busy")) return;
        submit.classList.add("is-busy");
        problem.hidden = true;
        try {
          await login(user.value, password.value);
        } catch (error) {
          const fieldMessages = Object.values(error.fields ?? {}).flat();
          const message = fieldMessages.length > 0 ? fieldMessages.join(" ") : error.message;
          mount(problem, banner("error", message));
          problem.hidden = false;
          password.select();
        } finally {
          submit.classList.remove("is-busy");
        }
      },
    },
    h("div.field", h("label.field-label", { htmlFor: "login-user" }, "Usuario"), user),
    h(
      "div.field",
      h("label.field-label", { htmlFor: "login-password" }, "Contraseña"),
      h("div.password-field", password, reveal),
    ),
    problem,
    submit,
  );

  mount(
    app,
    h(
      "main.login",
      h(
        "div.login-card",
        h("h1.login-brand", "Barullo", h("span", "Panel de la web")),
        notice === undefined ? null : banner("warn", notice),
        form,
      ),
    ),
  );
  user.focus();
}

// ───────────────────────────────────────── Armazón ─────────────────────────────────────────

let router = null;

function renderShell() {
  const session = getSession();
  let counters = [];
  let links = [];
  let activeNav = null;
  let pending = 0;

  const paintCounter = (element) => {
    element.hidden = pending === 0;
    element.textContent = pending > 99 ? "99+" : String(pending);
  };
  const counter = () => {
    const element = h("span.nav-count");
    paintCounter(element);
    counters.push(element);
    return element;
  };

  function navLink(item, className) {
    const link = h(
      `a.${className}`,
      { href: item.href, dataset: { nav: item.id } },
      icon(item.icon, { size: className === "tabbar-item" ? 22 : 20 }),
      h("span", item.label),
      item.id === "buzon" ? counter() : null,
    );
    links.push(link);
    return link;
  }

  function navList() {
    return h(
      "nav.nav-list",
      { "aria-label": "Secciones" },
      NAV.map((item) => [item.group === undefined ? null : h("p.nav-group", item.group), navLink(item, "nav-item")]),
    );
  }

  function userBox() {
    return h(
      "div.nav-user",
      icon("user", { size: 18 }),
      h("span.nav-user-name", session?.user.name ?? ""),
      button("Salir", { size: "sm", icon: "logout", onClick: () => logout() }),
    );
  }

  function markActive() {
    // El menú de «Más» se crea cada vez que se abre: los enlaces de los que ya se cerraron se olvidan.
    links = links.filter((link) => link.isConnected);
    for (const link of links) {
      if (link.dataset.nav === activeNav) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    more.classList.toggle("is-active", activeNav !== null && !TABBAR.some((item) => item.id === activeNav));
  }

  let moreMenu = null;
  const more = h(
    "button.tabbar-item",
    {
      type: "button",
      onclick: () => {
        moreMenu = modal({
          title: "Menú",
          autofocus: false,
          body: [navList(), userBox()],
          onClose: () => {
            moreMenu = null;
          },
        });
        markActive();
      },
    },
    icon("menu", { size: 22 }),
    h("span", "Más"),
  );

  const outlet = h("main.outlet", { id: "contenido" });
  mount(
    app,
    h(
      "div.shell",
      h("aside.sidebar", h("a.brand", { href: "#/" }, "Barullo", h("span.brand-tag", "Panel")), navList(), userBox()),
      h(
        "div.shell-main",
        h("header.topbar", h("a.brand", { href: "#/" }, "Barullo", h("span.brand-tag", "Panel"))),
        outlet,
      ),
      h("nav.tabbar", { "aria-label": "Secciones principales" }, TABBAR.map((item) => navLink(item, "tabbar-item")), more),
    ),
  );

  async function refreshNav() {
    try {
      const summary = await api.get("/inbox/summary");
      pending = (summary.messages.nuevo ?? 0) + (summary.bookings.nueva ?? 0);
      counters = counters.filter((element) => element.isConnected);
      for (const element of counters) paintCounter(element);
    } catch {
      // El contador es un adorno: si falla, las pantallas ya dirán lo que pasa.
    }
  }

  router = startRouter(outlet, ROUTES, {
    refreshNav,
    onChange: (route) => {
      activeNav = route?.nav ?? null;
      document.title = `${route?.title ?? "Panel"} · Barullo`;
      moreMenu?.close();
      markActive();
    },
  });
  refreshNav();
}

// ───────────────────────────────────────── Arranque ────────────────────────────────────────

function start(notice) {
  router?.stop();
  router = null;
  if (getSession() === null) renderLogin(notice);
  else renderShell();
}

onSessionChange((_session, reason) => {
  if (reason === "refresh") return;
  // Al salir se cierran las ventanas que hubiera abiertas.
  closeAllModals();
  start(reason === "expired" ? "La sesión ha caducado. Vuelve a entrar para seguir." : undefined);
});

start();
if (getSession() !== null) verifySession();
