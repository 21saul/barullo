// Las piezas de interfaz que comparten todas las pantallas: botones, tarjetas, avisos, ventanas, pestañas…
// Cada función devuelve un elemento listo para colocar. Los estilos están en css/panel.css.
import { h, mount, focusFirst } from "./dom.js";
import { icon } from "./icons.js";

// ───────────────────────────────────────── Botones ─────────────────────────────────────────

/**
 * Un botón. `label` puede ser null si solo lleva icono (entonces `ariaLabel` es obligatorio).
 *   variant   "primary" (rojo, la acción de la pantalla) · "outline" (por defecto) · "ghost" · "danger"
 *   icon      nombre de un icono, delante del texto
 *   size      "sm" para botones pequeños dentro de filas
 *   block     ocupa todo el ancho
 *   type      "button" (por defecto) o "submit"
 *   onClick   lo que hace. Si devuelve una promesa, el botón se queda ocupado (no admite otro clic) hasta que acabe
 */
export function button(label, options = {}) {
  const variant = options.variant ?? "outline";
  const classes = ["btn", `btn-${variant}`];
  if (options.size === "sm") classes.push("btn-sm");
  if (options.block === true) classes.push("btn-block");
  if (label === null || label === undefined) classes.push("btn-icon");
  if (options.class !== undefined) classes.push(options.class);

  const element = h(
    "button",
    {
      class: classes.join(" "),
      type: options.type ?? "button",
      disabled: options.disabled === true,
      title: options.title,
      "aria-label": options.ariaLabel,
    },
    options.icon === undefined ? null : icon(options.icon, { size: options.size === "sm" ? 16 : 18 }),
    label === null || label === undefined ? null : h("span", label),
  );

  if (typeof options.onClick === "function") {
    element.addEventListener("click", async (event) => {
      if (element.classList.contains("is-busy")) return;
      const result = options.onClick(event);
      if (!(result instanceof Promise)) return;
      element.classList.add("is-busy");
      element.setAttribute("aria-busy", "true");
      try {
        await result;
      } finally {
        element.classList.remove("is-busy");
        element.removeAttribute("aria-busy");
      }
    });
  }
  return element;
}

/** Un botón que solo lleva un icono. `ariaLabel` dice lo que hace. */
export function iconButton(iconName, ariaLabel, onClick, options = {}) {
  return button(null, { variant: "ghost", ...options, icon: iconName, ariaLabel, title: options.title ?? ariaLabel, onClick });
}

/** Un enlace con aspecto de botón (para navegar: `href` es "#/noches/nueva" o una dirección de fuera). */
export function linkButton(label, href, options = {}) {
  const variant = options.variant ?? "outline";
  const classes = ["btn", `btn-${variant}`];
  if (options.size === "sm") classes.push("btn-sm");
  if (options.block === true) classes.push("btn-block");
  const external = options.external === true;
  return h(
    "a",
    {
      class: classes.join(" "),
      href,
      target: external ? "_blank" : undefined,
      rel: external ? "noopener noreferrer" : undefined,
    },
    options.icon === undefined ? null : icon(options.icon, { size: options.size === "sm" ? 16 : 18 }),
    h("span", label),
  );
}

// ──────────────────────────────────────── Estructura ───────────────────────────────────────

/**
 * La cabecera de una pantalla: título, una línea de explicación y los botones de la derecha.
 *   back     dirección a la que vuelve la flecha ("#/noches"); sin ella, no hay flecha
 *   actions  botones (elementos)
 */
export function pageHead(options) {
  return h(
    "header.page-head",
    options.back === undefined
      ? null
      : h("a.page-back", { href: options.back, "aria-label": "Volver" }, icon("arrow-left", { size: 20 })),
    h(
      "div.page-head-text",
      h("h1.page-title", options.title),
      options.subtitle === undefined || options.subtitle === null ? null : h("p.page-subtitle", options.subtitle),
    ),
    options.actions === undefined ? null : h("div.page-actions", options.actions),
  );
}

/**
 * Una tarjeta: un bloque con título que agrupa campos o una lista.
 *   card("Entradas", campo1, campo2)
 *   card({ title: "Line-up", hint: "En el orden del cartel", actions: [boton] }, contenido)
 */
export function card(head, ...children) {
  // Sin cabecera: `card(contenido)`. El primer argumento ya es contenido.
  if (head instanceof Node || Array.isArray(head)) return card({}, head, ...children);
  const options = typeof head === "string" ? { title: head } : (head ?? {});
  const hasHead = options.title !== undefined || options.actions !== undefined;
  return h(
    "section",
    { class: options.class === undefined ? "card" : `card ${options.class}` },
    hasHead
      ? h(
          "div.card-head",
          h(
            "div",
            options.title === undefined ? null : h("h2.card-title", options.title),
            options.hint === undefined ? null : h("p.card-hint", options.hint),
          ),
          options.actions === undefined ? null : h("div.card-actions", options.actions),
        )
      : null,
    h("div.card-body", children),
  );
}

/** Una etiqueta pequeña de estado. variant: "ok" · "warn" · "red" · "info" · "muted" (por defecto). */
export function badge(text, variant = "muted") {
  return h("span", { class: `badge badge-${variant}` }, text);
}

/** Un aviso dentro de la página. variant: "info" · "ok" · "warn" · "error". `actions`: botones a la derecha. */
export function banner(variant, content, actions) {
  const icons = { info: "info", ok: "ok", warn: "warning", error: "alert" };
  return h(
    "div",
    { class: `banner banner-${variant}`, role: variant === "error" ? "alert" : "status" },
    icon(icons[variant] ?? "info", { size: 20 }),
    h("div.banner-text", content),
    actions === undefined || actions === null ? null : h("div.banner-actions", actions),
  );
}

/** Lo que se ve cuando una lista no tiene nada. `action` es un botón o un enlace. */
export function empty(options) {
  return h(
    "div.empty",
    options.icon === undefined ? null : h("div.empty-icon", icon(options.icon, { size: 28 })),
    h("p.empty-title", options.title),
    options.text === undefined ? null : h("p.empty-text", options.text),
    options.action ?? null,
  );
}

/** «Cargando…» con su rueda. */
export function loading(text = "Cargando…") {
  return h("div.loading", { role: "status" }, icon("spinner", { class: "spin", size: 22 }), h("span", text));
}

/** Un fallo al cargar, con su botón para volver a intentarlo. */
export function errorBox(error, retry) {
  const message = error instanceof Error && error.message !== "" ? error.message : "No se ha podido cargar.";
  return h(
    "div.empty",
    h("div.empty-icon.is-error", icon("alert", { size: 28 })),
    h("p.empty-title", "No se ha podido cargar"),
    h("p.empty-text", message),
    typeof retry === "function" ? button("Volver a intentarlo", { icon: "undo", onClick: retry }) : null,
  );
}

/**
 * Carga datos y pinta el resultado dentro de `container`: mientras tanto enseña «Cargando…» y, si falla, el error con
 * un botón para reintentar. Devuelve la función que vuelve a cargar.
 *   const reload = loadInto(zona, () => api.get("/artists"), (data) => lista(data.items));
 */
export function loadInto(container, load, render) {
  let run = 0;
  async function reload() {
    run += 1;
    const current = run;
    mount(container, loading());
    try {
      const data = await load();
      if (current === run) mount(container, render(data));
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      if (current === run) mount(container, errorBox(error, reload));
    }
  }
  reload();
  return reload;
}

/**
 * Pestañas (un selector de una sola opción). `items`: [{ id, label, count? }]. Devuelve el elemento, con
 * `setActive(id)` y `setCount(id, n)` para actualizarlo sin volver a crearlo.
 */
export function tabs(items, activeId, onChange) {
  const buttons = new Map();
  const counts = new Map();
  const element = h("div.tabs", { role: "tablist" });
  for (const item of items) {
    const counter = h("span.tab-count", { hidden: !(item.count > 0) }, item.count > 0 ? String(item.count) : "");
    const tab = h(
      "button.tab",
      {
        type: "button",
        role: "tab",
        "aria-selected": item.id === activeId ? "true" : "false",
        onclick: () => {
          if (tab.getAttribute("aria-selected") === "true") return;
          element.setActive(item.id);
          onChange(item.id);
        },
      },
      h("span", item.label),
      counter,
    );
    buttons.set(item.id, tab);
    counts.set(item.id, counter);
    element.append(tab);
  }
  element.setActive = (id) => {
    for (const [key, tab] of buttons) tab.setAttribute("aria-selected", key === id ? "true" : "false");
  };
  element.setCount = (id, amount) => {
    const counter = counts.get(id);
    if (counter === undefined) return;
    counter.hidden = !(amount > 0);
    counter.textContent = amount > 0 ? String(amount) : "";
  };
  return element;
}

/**
 * Una fila de lista que lleva a otra pantalla (o hace algo al pulsarla).
 *   href / onClick   a dónde va o qué hace
 *   media            elemento a la izquierda (una miniatura, un icono)
 *   title, meta      texto principal y línea secundaria (texto o nodos)
 *   badges           etiquetas a la derecha del título
 *   trailing         elemento al final (por defecto, una flecha si la fila navega)
 */
export function listRow(options) {
  const navigates = options.href !== undefined || typeof options.onClick === "function";
  const content = [
    options.media === undefined || options.media === null ? null : h("div.row-media", options.media),
    h(
      "div.row-text",
      h("div.row-title", h("span.row-title-text", options.title), options.badges ?? null),
      options.meta === undefined || options.meta === null || options.meta === "" ? null : h("div.row-meta", options.meta),
    ),
    options.trailing !== undefined ? options.trailing : navigates ? icon("chevron-right", { class: "row-chevron", size: 18 }) : null,
  ];
  if (options.href !== undefined) return h("a.row", { href: options.href }, content);
  if (typeof options.onClick === "function") return h("button.row", { type: "button", onclick: options.onClick }, content);
  return h("div.row", content);
}

// ───────────────────────────────────────── Avisos ──────────────────────────────────────────

let toastStack = null;

/** Un aviso breve que se va solo (arriba en el móvil, abajo a la derecha en escritorio). variant: "ok" (por defecto) · "error" · "info". */
export function toast(message, variant = "ok") {
  if (toastStack === null) {
    toastStack = h("div.toasts", { "aria-live": "polite" });
    document.body.append(toastStack);
  }
  const icons = { ok: "ok", error: "alert", info: "info" };
  const element = h(
    "div",
    { class: `toast toast-${variant}`, role: variant === "error" ? "alert" : "status" },
    icon(icons[variant] ?? "info", { size: 18 }),
    h("span", message),
  );
  const remove = () => element.remove();
  element.addEventListener("click", remove);
  // Uno cada vez: el aviso nuevo sustituye al anterior.
  toastStack.replaceChildren(element);
  setTimeout(remove, variant === "error" ? 8000 : 4000);
}

// ──────────────────────────────────────── Ventanas ─────────────────────────────────────────

const openModals = [];

function onModalKey(event) {
  if (event.key !== "Escape" || openModals.length === 0) return;
  const top = openModals[openModals.length - 1];
  if (top.persistent !== true) top.close();
}

/**
 * Una ventana sobre la página (en el móvil sube desde abajo y ocupa el ancho).
 *   title     título
 *   body      contenido (nodos)
 *   footer    botones de abajo (nodos); sin ellos no hay pie
 *   wide      más ancha, para listas e imágenes
 *   onClose   se llama al cerrarla, por el motivo que sea
 * Devuelve `{ el, body, close() }`. Se cierra con la X, con Escape o pulsando fuera.
 */
export function modal(options) {
  const previousFocus = document.activeElement;
  let closed = false;
  const handle = { persistent: options.persistent === true };

  const body = h("div.modal-body", options.body ?? null);
  const dialog = h(
    "div",
    {
      class: options.wide === true ? "modal modal-wide" : "modal",
      role: "dialog",
      "aria-modal": "true",
      "aria-label": options.title,
    },
    h(
      "div.modal-head",
      h("h2.modal-title", options.title),
      iconButton("x", "Cerrar", () => handle.close()),
    ),
    body,
    options.footer === undefined || options.footer === null ? null : h("div.modal-foot", options.footer),
  );
  const backdrop = h("div.modal-backdrop", dialog);
  backdrop.addEventListener("mousedown", (event) => {
    if (event.target === backdrop && handle.persistent !== true) handle.close();
  });

  handle.el = dialog;
  handle.body = body;
  handle.close = () => {
    if (closed) return;
    closed = true;
    backdrop.remove();
    const index = openModals.indexOf(handle);
    if (index !== -1) openModals.splice(index, 1);
    if (openModals.length === 0) {
      document.body.classList.remove("has-modal");
      document.removeEventListener("keydown", onModalKey);
    }
    if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    if (typeof options.onClose === "function") options.onClose();
  };

  if (openModals.length === 0) {
    document.body.classList.add("has-modal");
    document.addEventListener("keydown", onModalKey);
  }
  openModals.push(handle);
  document.body.append(backdrop);
  if (options.autofocus !== false) focusFirst(body);
  return handle;
}

/** Cierra todas las ventanas abiertas (al cambiar de pantalla o al salir). */
export function closeAllModals() {
  for (const handle of [...openModals].reverse()) handle.close();
}

/**
 * Pregunta antes de hacer algo. Devuelve una promesa con `true` si se confirma.
 *   await confirmDialog({ title: "¿Borrar la noche?", text: "No se puede deshacer.", confirmLabel: "Borrar", danger: true })
 */
export function confirmDialog(options) {
  return new Promise((resolve) => {
    let answer = false;
    const handle = modal({
      title: options.title,
      body: options.text === undefined ? null : h("p.modal-text", options.text),
      autofocus: false,
      footer: [
        button(options.cancelLabel ?? "Cancelar", { onClick: () => handle.close() }),
        button(options.confirmLabel ?? "Aceptar", {
          variant: options.danger === true ? "danger" : "primary",
          onClick: () => {
            answer = true;
            handle.close();
          },
        }),
      ],
      onClose: () => resolve(answer),
    });
    handle.el.querySelector(".modal-foot .btn:last-child")?.focus();
  });
}

// ─────────────────────────────────── Guardar un formulario ─────────────────────────────────

/**
 * La barra de guardar de un formulario (ver form.js). Se queda pegada abajo y solo aparece cuando hay cambios.
 *   onSave      guarda (asíncrona). Los errores los enseña `submit` de form.js
 *   saveLabel   texto del botón; por defecto «Guardar cambios»
 *   always      visible aunque no haya cambios (formularios de alta)
 *   extra       más botones, a la izquierda del de guardar
 */
export function saveBar(form, options) {
  const discard = button("Descartar", {
    variant: "ghost",
    onClick: () => {
      form.reset();
      if (typeof options.onDiscard === "function") options.onDiscard();
    },
  });
  const save = button(options.saveLabel ?? "Guardar cambios", { variant: "primary", icon: "check", onClick: () => options.onSave() });
  const element = h(
    "div.savebar",
    h("span.savebar-text", "Hay cambios sin guardar"),
    h("div.savebar-actions", options.always === true ? null : discard, options.extra ?? null, save),
  );
  const refresh = () => {
    const dirty = form.isDirty();
    element.classList.toggle("is-visible", dirty || options.always === true);
    element.classList.toggle("is-dirty", dirty);
  };
  form.onChange(refresh);
  refresh();
  return element;
}
