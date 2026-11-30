// El enrutador del panel. Las pantallas van en la parte de la dirección que sigue a «#» (#/noches/12), así el
// servidor solo tiene que servir ficheros. Cada ruta carga su pantalla cuando se visita por primera vez.
//
// Una pantalla es una función `pantalla(ctx)` que devuelve un elemento. `ctx` trae:
//   params        los trozos variables de la dirección ({ id: "12" })
//   query         lo que va detrás de «?» en la dirección, como URLSearchParams
//   navigate(to)  va a otra pantalla ("#/noches"); con { replace: true } no deja rastro en el historial
//   guard(fn)     `fn()` devuelve true si hay cambios sin guardar: antes de salir se pregunta
//   onLeave(fn)   se llama al dejar la pantalla (para cancelar subidas, soltar vistas previas…)
//   refreshNav()  vuelve a contar los avisos del menú (mensajes nuevos del buzón)
import { h, mount } from "./dom.js";
import { closeAllModals, confirmDialog, errorBox, loading } from "./ui.js";

function compile(path) {
  const keys = [];
  const pattern = path
    .split("/")
    .map((part) => {
      if (!part.startsWith(":")) return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      keys.push(part.slice(1));
      return "([^/]+)";
    })
    .join("/");
  return { regex: new RegExp(`^${pattern}/?$`), keys };
}

function parseHash(hash) {
  const raw = hash.startsWith("#") ? hash.slice(1) : hash;
  const [path = "/", search = ""] = (raw === "" ? "/" : raw).split("?");
  return { path: path === "" ? "/" : path, query: new URLSearchParams(search) };
}

/**
 * Arranca el enrutador sobre `outlet`. `routes`: [{ path, load, view, nav, title }], donde `load()` importa el módulo
 * de la pantalla y `view` es el nombre de la función que exporta. `onChange(route)` avisa de cada cambio de pantalla.
 * Devuelve `{ navigate, stop, refresh }`.
 */
export function startRouter(outlet, routes, options = {}) {
  const compiled = routes.map((route) => ({ ...route, ...compile(route.path) }));
  let currentHash = null;
  let guard = null;
  let leaveHandlers = [];
  let renderCount = 0;
  let restoring = false;

  function match(path) {
    for (const route of compiled) {
      const found = route.regex.exec(path);
      if (found === null) continue;
      const params = {};
      route.keys.forEach((key, index) => {
        params[key] = decodeURIComponent(found[index + 1]);
      });
      return { route, params };
    }
    return null;
  }

  function leave() {
    for (const handler of leaveHandlers) {
      try {
        handler();
      } catch {
        // Lo que falle al limpiar una pantalla no impide abrir la siguiente.
      }
    }
    leaveHandlers = [];
    guard = null;
  }

  function navigate(to, navigateOptions = {}) {
    const hash = to.startsWith("#") ? to : `#${to}`;
    if (navigateOptions.force === true) guard = null;
    if (navigateOptions.replace === true) {
      history.replaceState(null, "", hash);
      render();
    } else if (location.hash === hash) {
      render();
    } else {
      location.hash = hash;
    }
  }

  async function render() {
    closeAllModals();
    leave();
    renderCount += 1;
    const current = renderCount;
    currentHash = location.hash;
    const { path, query } = parseHash(location.hash);
    const found = match(path);
    if (typeof options.onChange === "function") options.onChange(found?.route ?? null);
    window.scrollTo(0, 0);

    if (found === null) {
      mount(
        outlet,
        errorBox(new Error("Esta dirección no existe en el panel."), () => navigate("#/")),
      );
      return;
    }
    mount(outlet, loading());
    const ctx = {
      params: found.params,
      query,
      navigate,
      guard: (fn) => {
        guard = fn;
      },
      onLeave: (fn) => {
        leaveHandlers.push(fn);
      },
      refreshNav: () => {
        if (typeof options.refreshNav === "function") options.refreshNav();
      },
    };
    try {
      const module = await found.route.load();
      if (current !== renderCount) return;
      const view = module[found.route.view];
      if (typeof view !== "function") throw new Error("Esta pantalla todavía no está disponible.");
      mount(outlet, h("div.page", view(ctx)));
    } catch (error) {
      if (current !== renderCount) return;
      console.error(error);
      mount(outlet, errorBox(error, () => render()));
    }
  }

  async function onHashChange() {
    if (restoring) {
      restoring = false;
      return;
    }
    if (guard !== null && guard() === true && location.hash !== currentHash) {
      const target = location.hash;
      // Se vuelve a la pantalla de antes mientras se pregunta: la dirección no puede adelantarse a lo que se ve.
      restoring = true;
      location.hash = currentHash;
      const leaveAnyway = await confirmDialog({
        title: "Hay cambios sin guardar",
        text: "Si sales ahora, lo que has cambiado en esta pantalla se pierde.",
        confirmLabel: "Salir sin guardar",
        cancelLabel: "Seguir aquí",
        danger: true,
      });
      if (leaveAnyway) {
        guard = null;
        location.hash = target;
      }
      return;
    }
    render();
  }

  function onBeforeUnload(event) {
    if (guard !== null && guard() === true) {
      event.preventDefault();
      event.returnValue = "";
    }
  }

  window.addEventListener("hashchange", onHashChange);
  window.addEventListener("beforeunload", onBeforeUnload);
  render();

  return {
    navigate,
    refresh: render,
    stop() {
      leave();
      window.removeEventListener("hashchange", onHashChange);
      window.removeEventListener("beforeunload", onBeforeUnload);
    },
  };
}
