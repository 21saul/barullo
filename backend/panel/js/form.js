// Formularios: un modelo con los valores (con la misma forma que pide la API), campos enlazados a él y los errores
// que devuelve el servidor colocados debajo de su campo.
//
//   const form = createForm({ title: "", priceFrom: null, lineup: [] });
//   fields.text(form, "title", "Título")            → el campo, con su etiqueta y su hueco para el error
//   fields.number(form, "priceFrom", "Precio", { suffix: "€" })
//   listEditor(form, "lineup", { row: (linea) => [fields.text(linea, "name", "Nombre")], newItem: () => ({ name: "" }) })
//   await submit(form, () => api.patch(`/events/${id}`, form.changes()), { success: "Guardado" })
//
// `form.values` está siempre al día: cada campo escribe en él al teclear. `form.isDirty()` dice si hay cambios sin
// guardar y `form.reset(valores)` fija un punto de partida nuevo (y vuelve a pintar los campos).
import { ApiError } from "./api.js";
import { h, uid, zone } from "./dom.js";
import { icon } from "./icons.js";
import { button, iconButton, toast } from "./ui.js";

function joinPath(prefix, key) {
  return prefix === "" ? String(key) : `${prefix}.${key}`;
}

function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function makeScope(form, getTarget, prefix) {
  // Los métodos leen `scope.form` al llamarse: el formulario raíz se apunta a sí mismo después de crearse.
  const scope = {
    form,
    /** El valor de `key` dentro de este tramo del formulario. */
    get: (key) => getTarget()[key],
    /** Escribe el valor y avisa de que el formulario ha cambiado. No vuelve a pintar los campos (ver `assign`). */
    set(key, value) {
      getTarget()[key] = value;
      scope.form.touch(joinPath(prefix, key));
    },
    /** Como `set`, y además vuelve a pintar los campos: para cambiar un valor desde el código, no al teclear. */
    assign(key, value) {
      getTarget()[key] = value;
      scope.form.touch(joinPath(prefix, key));
      scope.form.sync();
    },
    /** La ruta completa de `key`, como la nombra la API en sus errores («lineup.0.name»). */
    path: (key) => joinPath(prefix, key),
    /** Un tramo más adentro: `form.at("lineup").at(0)` es la primera línea del line-up. */
    at: (key) => makeScope(scope.form, () => getTarget()[key], joinPath(prefix, key)),
  };
  return scope;
}

/**
 * Crea el modelo de un formulario a partir de sus valores iniciales (se copian). Además de lo que tiene todo tramo
 * (`get`, `set`, `assign`, `path`, `at`), el formulario tiene:
 *   values            los valores actuales
 *   isDirty()         si son distintos de los iniciales
 *   changes()         solo las claves de primer nivel que han cambiado: lo que se manda en un PATCH
 *   reset(valores?)   fija un punto de partida nuevo (sin argumento, vuelve al último) y repinta los campos
 *   onChange(fn)      avisa en cada cambio
 *   setErrors(fields) coloca los errores de la API; devuelve los mensajes que no tienen campo en pantalla
 *   clearErrors()
 */
export function createForm(initial) {
  let values = clone(initial);
  let snapshot = JSON.stringify(values);
  const listeners = new Set();
  const controls = new Set();
  const slots = new Map();

  const form = makeScope(null, () => values, "");
  form.form = form;

  Object.defineProperty(form, "values", { get: () => values });

  const notify = () => {
    for (const listener of listeners) listener();
  };

  form.onChange = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };

  form.isDirty = () => JSON.stringify(values) !== snapshot;

  form.changes = () => {
    const before = JSON.parse(snapshot);
    const changed = {};
    for (const key of Object.keys(values)) {
      if (JSON.stringify(values[key]) !== JSON.stringify(before[key])) changed[key] = clone(values[key]);
    }
    return changed;
  };

  form.touch = (path) => {
    if (path !== undefined) clearSlot(path);
    notify();
  };

  form.sync = () => {
    for (const control of controls) control.sync();
  };

  form.reset = (next) => {
    values = next === undefined ? JSON.parse(snapshot) : clone(next);
    snapshot = JSON.stringify(values);
    form.clearErrors();
    form.sync();
    notify();
  };

  /** Apunta un campo para repintarlo en `sync()` y `reset()`. Lo usan los campos de este fichero. */
  form.register = (el, sync) => {
    controls.add({ el, sync });
  };

  /** Olvida los campos y los huecos de error que están dentro de `container` (antes de volver a pintarlo). */
  form.forget = (container) => {
    for (const control of controls) if (container.contains(control.el)) controls.delete(control);
    for (const [path, elements] of slots) {
      for (const element of elements) if (container.contains(element)) elements.delete(element);
      if (elements.size === 0) slots.delete(path);
    }
  };

  /** El hueco donde se enseñan los errores de `path`. */
  form.errorSlot = (path) => {
    const element = h("p.field-error", { hidden: true, role: "alert" });
    if (!slots.has(path)) slots.set(path, new Set());
    slots.get(path).add(element);
    return element;
  };

  function showIn(element, messages) {
    element.textContent = messages.join(" ");
    element.hidden = false;
    element.closest(".field, .le-row, .list-editor")?.classList.add("has-error");
  }

  function clearSlot(path) {
    for (const element of slots.get(path) ?? []) {
      element.hidden = true;
      element.textContent = "";
      element.closest(".field, .le-row, .list-editor")?.classList.remove("has-error");
    }
  }

  form.clearErrors = () => {
    for (const path of slots.keys()) clearSlot(path);
  };

  /** Los huecos conectados de esa ruta o, si no hay, los de la ruta de arriba («lineup.0.name» → «lineup.0» → «lineup»). */
  function slotsFor(path) {
    let current = path;
    for (;;) {
      const connected = [...(slots.get(current) ?? [])].filter((element) => element.isConnected);
      if (connected.length > 0) return connected;
      const cut = current.lastIndexOf(".");
      if (cut === -1) return [];
      current = current.slice(0, cut);
    }
  }

  form.setErrors = (fieldErrors) => {
    form.clearErrors();
    const leftovers = [];
    let first = null;
    for (const [path, messages] of Object.entries(fieldErrors ?? {})) {
      const targets = path === "_" ? [] : slotsFor(path);
      if (targets.length === 0) {
        leftovers.push(...messages);
        continue;
      }
      for (const element of targets) showIn(element, messages);
      first ??= targets[0];
    }
    if (first !== null) {
      const field = first.closest(".field, .le-row, .list-editor") ?? first;
      // Una sección plegada que esconde el campo con el error se abre.
      for (let parent = field.parentElement; parent !== null; parent = parent.parentElement) {
        if (parent instanceof HTMLDetailsElement) parent.open = true;
      }
      field.scrollIntoView({ block: "center", behavior: "smooth" });
    }
    return leftovers;
  };

  return form;
}

/**
 * Ejecuta `work` (la llamada que guarda) y enseña el resultado: el aviso de `success` si va bien o, si falla, los
 * errores debajo de su campo y un aviso. Devuelve `{ ok: true, result }` o `{ ok: false, error }`; no lanza.
 */
export async function submit(form, work, options = {}) {
  form.clearErrors();
  try {
    const result = await work();
    if (options.success !== undefined) toast(options.success);
    return { ok: true, result };
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return { ok: false, error };
    if (error instanceof ApiError && error.fields !== null) {
      const leftovers = form.setErrors(error.fields);
      toast(leftovers.length > 0 ? leftovers.join(" ") : "Revisa los campos marcados en rojo.", "error");
    } else {
      toast(error instanceof Error && error.message !== "" ? error.message : "No se ha podido guardar.", "error");
    }
    return { ok: false, error };
  }
}

/**
 * Cambia las rutas de los errores de la API antes de que `submit` los coloque, cuando el formulario llama a un campo
 * de otra manera que la API: `rename(ruta)` devuelve la ruta nueva, o null para dejarla como está. Se usa dentro del
 * trabajo de `submit`, en un `catch` que vuelve a lanzar el error.
 *   renameFieldErrors(error, (path) => (path === "startsAt" ? "day" : null));
 */
export function renameFieldErrors(error, rename) {
  if (!(error instanceof ApiError) || error.fields === null) return;
  const renamed = {};
  for (const [path, messages] of Object.entries(error.fields)) {
    const to = rename(path) ?? path;
    renamed[to] = [...(renamed[to] ?? []), ...messages];
  }
  error.fields = renamed;
}

// ───────────────────────────────────────── Campos ──────────────────────────────────────────

function asText(value) {
  return value === null || value === undefined ? "" : String(value);
}

/** Párrafos de la API (lista de textos) ↔ el texto de un cuadro, con una línea en blanco entre párrafos. */
export function paragraphsToText(paragraphs) {
  return Array.isArray(paragraphs) ? paragraphs.join("\n\n") : asText(paragraphs);
}

export function textToParagraphs(text) {
  return String(text)
    .replace(/\r\n?/g, "\n")
    .split(/\n[^\S\n]*\n/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph !== "");
}

/**
 * Un cuadro de texto de una línea enlazado a `scope[key]`.
 *   type          "text" (por defecto), "url", "email", "tel", "password", "search"
 *   placeholder, maxLength, autocomplete, inputMode, required, readOnly
 */
export function textInput(scope, key, options = {}) {
  const type = options.type ?? "text";
  const input = h("input.input", {
    type,
    value: asText(scope.get(key)),
    placeholder: options.placeholder,
    maxLength: options.maxLength,
    autocomplete: options.autocomplete ?? "off",
    inputMode: options.inputMode,
    required: options.required === true,
    readOnly: options.readOnly === true,
    spellcheck: type === "text" ? undefined : false,
    autocapitalize: type === "text" ? undefined : "off",
  });
  if (options.list !== undefined) input.setAttribute("list", options.list);
  input.addEventListener("input", () => {
    scope.set(key, input.value);
    if (typeof options.onInput === "function") options.onInput(input.value);
  });
  scope.form.register(input, () => {
    input.value = asText(scope.get(key));
  });
  return input;
}

function autoGrow(area) {
  area.style.height = "auto";
  area.style.height = `${area.scrollHeight + 2}px`;
}

/**
 * Un cuadro de texto de varias líneas, que crece con lo que se escribe.
 *   rows         altura inicial en líneas (4 por defecto)
 *   paragraphs   true si el valor es una lista de párrafos de la API: se edita como texto, con una línea en blanco
 *                entre párrafos, y se guarda como lista
 */
export function textArea(scope, key, options = {}) {
  const asParagraphs = options.paragraphs === true;
  const read = () => (asParagraphs ? paragraphsToText(scope.get(key)) : asText(scope.get(key)));
  const area = h("textarea.input.textarea", {
    rows: options.rows ?? 4,
    placeholder: options.placeholder,
    maxLength: options.maxLength,
  });
  area.value = read();
  area.addEventListener("input", () => {
    scope.set(key, asParagraphs ? textToParagraphs(area.value) : area.value);
    autoGrow(area);
  });
  scope.form.register(area, () => {
    area.value = read();
    autoGrow(area);
  });
  // La altura depende del ancho: se ajusta cuando el cuadro ya está colocado en la página.
  requestAnimationFrame(() => {
    if (area.isConnected) autoGrow(area);
  });
  return area;
}

/**
 * Un cuadro para un número. El valor es un número o `null` (vacío).
 *   min, max, step (1 por defecto; 0.01 para euros)   suffix: unidad que se enseña al lado («€», «años»)
 */
export function numberInput(scope, key, options = {}) {
  const step = options.step ?? 1;
  // El teclado numérico del iPhone no tiene signo menos: solo se pide cuando el número no puede ser negativo.
  const neverNegative = options.min !== undefined && options.min >= 0;
  const input = h("input.input", {
    type: "number",
    value: asText(scope.get(key)),
    min: options.min,
    max: options.max,
    step,
    inputMode: neverNegative ? (Number.isInteger(step) ? "numeric" : "decimal") : undefined,
    placeholder: options.placeholder,
    autocomplete: "off",
  });
  input.addEventListener("input", () => {
    scope.set(key, input.value === "" || Number.isNaN(input.valueAsNumber) ? null : input.valueAsNumber);
  });
  scope.form.register(input, () => {
    input.value = asText(scope.get(key));
  });
  if (options.suffix === undefined) return input;
  return h("div.input-group", input, h("span.input-suffix", options.suffix));
}

/**
 * Un desplegable. `options`: [{ value, label }], con valores de cualquier tipo (textos, números, null).
 *   empty   texto de una primera opción que guarda `null` («Sin sala», «Automática»)
 */
export function selectInput(scope, key, choices, options = {}) {
  const all = options.empty === undefined ? choices : [{ value: null, label: options.empty }, ...choices];
  const select = h(
    "select.input.select",
    all.map((choice, index) => h("option", { value: String(index) }, choice.label)),
  );
  const show = () => {
    const current = scope.get(key) ?? null;
    const index = all.findIndex((choice) => choice.value === current);
    select.value = index === -1 ? "" : String(index);
  };
  show();
  select.addEventListener("change", () => {
    const choice = all[Number(select.value)];
    if (choice !== undefined) scope.set(key, choice.value);
    if (typeof options.onChange === "function") options.onChange(choice?.value);
  });
  scope.form.register(select, show);
  return select;
}

/** Un interruptor de sí o no, con su texto al lado. */
export function toggle(scope, key, text, options = {}) {
  const input = h("input", { type: "checkbox", checked: scope.get(key) === true });
  input.addEventListener("change", () => {
    scope.set(key, input.checked);
    if (typeof options.onChange === "function") options.onChange(input.checked);
  });
  scope.form.register(input, () => {
    input.checked = scope.get(key) === true;
  });
  return h(
    "label.switch",
    input,
    h("span.switch-track", { "aria-hidden": "true" }),
    h("span.switch-text", h("span.switch-label", text), options.hint === undefined ? null : h("span.switch-hint", options.hint)),
  );
}

function nativeInput(type, scope, key, options) {
  const input = h("input.input", { type, value: asText(scope.get(key)), min: options.min, max: options.max, required: options.required === true });
  const write = () => {
    scope.set(key, input.value === "" ? null : input.value);
    if (typeof options.onChange === "function") options.onChange(input.value);
  };
  input.addEventListener("input", write);
  input.addEventListener("change", write);
  scope.form.register(input, () => {
    input.value = asText(scope.get(key));
  });
  return input;
}

/** Un día: guarda «AAAA-MM-DD» o `null`. Abre el calendario del teléfono o del navegador. */
export function dateInput(scope, key, options = {}) {
  return nativeInput("date", scope, key, options);
}

/** Una hora: guarda «HH:MM» o `null`. */
export function timeInput(scope, key, options = {}) {
  return nativeInput("time", scope, key, options);
}

/**
 * Una lista de textos cortos como etiquetas (géneros). Se añade escribiendo y pulsando Intro o una coma.
 *   suggestions   textos que se ofrecen al escribir      max   cuántas como mucho      placeholder
 */
export function chipsInput(scope, key, options = {}) {
  const listId = uid("sugerencias");
  const input = h("input.chips-input", {
    type: "text",
    placeholder: options.placeholder ?? "Escribe y pulsa Intro",
    autocomplete: "off",
    enterKeyHint: "done",
  });
  input.setAttribute("list", listId);
  const chips = h("div.chips-list");
  const element = h(
    "div.chips",
    chips,
    input,
    h("datalist", { id: listId }, (options.suggestions ?? []).map((text) => h("option", { value: text }))),
  );

  const current = () => (Array.isArray(scope.get(key)) ? scope.get(key) : []);
  const paint = () => {
    chips.replaceChildren(
      ...current().map((text, index) =>
        h(
          "span.chip",
          h("span", text),
          h(
            "button.chip-remove",
            {
              type: "button",
              "aria-label": `Quitar ${text}`,
              onclick: () => {
                scope.set(key, current().filter((_, position) => position !== index));
                paint();
              },
            },
            icon("x", { size: 14 }),
          ),
        ),
      ),
    );
  };
  const add = () => {
    const text = input.value.replaceAll(",", " ").trim().replace(/\s+/g, " ");
    input.value = "";
    if (text === "") return;
    const items = current();
    if (items.some((item) => item.toLowerCase() === text.toLowerCase())) return;
    if (options.max !== undefined && items.length >= options.max) return;
    scope.set(key, [...items, text]);
    paint();
  };
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      add();
    } else if (event.key === "Backspace" && input.value === "" && current().length > 0) {
      scope.set(key, current().slice(0, -1));
      paint();
    }
  });
  input.addEventListener("blur", add);
  // Al elegir una sugerencia de la lista no hay tecla Intro: se añade al coincidir con una.
  input.addEventListener("input", () => {
    if ((options.suggestions ?? []).includes(input.value)) add();
  });
  element.addEventListener("click", (event) => {
    if (event.target === element || event.target === chips) input.focus();
  });
  scope.form.register(element, paint);
  paint();
  return element;
}

/**
 * Envuelve un control con su etiqueta, su pista y su hueco para el error.
 *   scope, key   el tramo y la clave del valor: con ellos el error de la API sale debajo
 *   hint         una línea de ayuda
 *   optional     añade «opcional» junto a la etiqueta
 */
export function field(labelText, control, options = {}) {
  const target = control.matches?.("input, select, textarea") ? control : control.querySelector?.("input, select, textarea");
  if (target instanceof HTMLElement && target.id === "") target.id = uid("campo");
  return h(
    "div",
    { class: options.class === undefined ? "field" : `field ${options.class}` },
    h(
      "label.field-label",
      { htmlFor: target instanceof HTMLElement ? target.id : undefined },
      labelText,
      options.optional === true ? h("span.field-optional", "opcional") : null,
    ),
    control,
    options.hint === undefined || options.hint === null ? null : h("p.field-hint", options.hint),
    options.scope === undefined ? null : options.scope.form.errorSlot(options.scope.path(options.key)),
  );
}

/** Los campos más usados ya envueltos: `fields.text(scope, key, "Etiqueta", opciones)`. */
export const fields = {
  text: (scope, key, labelText, options = {}) => field(labelText, textInput(scope, key, options), { ...options, scope, key }),
  area: (scope, key, labelText, options = {}) => field(labelText, textArea(scope, key, options), { ...options, scope, key }),
  number: (scope, key, labelText, options = {}) => field(labelText, numberInput(scope, key, options), { ...options, scope, key }),
  select: (scope, key, labelText, choices, options = {}) =>
    field(labelText, selectInput(scope, key, choices, options), { ...options, scope, key }),
  date: (scope, key, labelText, options = {}) => field(labelText, dateInput(scope, key, options), { ...options, scope, key }),
  time: (scope, key, labelText, options = {}) => field(labelText, timeInput(scope, key, options), { ...options, scope, key }),
  chips: (scope, key, labelText, options = {}) => field(labelText, chipsInput(scope, key, options), { ...options, scope, key }),
  /** El interruptor no lleva etiqueta encima: su texto va al lado. `hint` sale debajo del texto. */
  toggle: (scope, key, text, options = {}) =>
    h("div.field.field-toggle", toggle(scope, key, text, options), scope.form.errorSlot(scope.path(key))),
};

/** Varios campos en fila que se apilan en el móvil: `row(campo1, campo2)`. */
export function row(...children) {
  return h("div.field-row", children);
}

/** Como `row`, para campos cortos (horas, números): siguen de dos en dos también en el móvil. */
export function compactRow(...children) {
  return h("div.field-row.field-row-compact", children);
}

// ───────────────────────────────────── Listas editables ────────────────────────────────────

/**
 * Edita una lista ordenada que está en `scope[key]`: cada elemento en su fila, con botones para subirlo, bajarlo y
 * quitarlo, y un botón para añadir al final. La API sustituye estas listas enteras, así que se manda `form.values[key]`.
 *   row(itemScope, index)   lo que lleva la fila: campos enlazados a `itemScope` (un tramo del formulario)
 *   newItem()               el elemento que se añade
 *   addLabel                texto del botón de añadir
 *   itemName                cómo se llama un elemento, para los lectores de pantalla («pregunta», «enlace»)
 *   min, max                cuántos como poco y como mucho
 *   emptyText               lo que se lee cuando no hay ninguno
 *   onChange()              tras añadir, quitar o mover
 */
export function listEditor(scope, key, options) {
  const form = scope.form;
  const itemName = options.itemName ?? "elemento";
  const min = options.min ?? 0;
  const items = () => {
    if (!Array.isArray(scope.get(key))) scope.set(key, []);
    return scope.get(key);
  };
  const changed = () => {
    form.touch(scope.path(key));
    rows.update();
    refreshAdd();
    if (typeof options.onChange === "function") options.onChange();
  };
  const move = (index, offset) => {
    const list = items();
    const target = index + offset;
    if (target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];
    changed();
    rows.el.children[target]?.querySelector(`.le-actions button[data-move="${offset}"]`)?.focus();
  };

  const rows = zone("div.le-rows", () => {
    const list = items();
    if (list.length === 0) return h("p.le-empty", options.emptyText ?? "Todavía no hay ninguno.");
    return list.map((_, index) => {
      const itemScope = scope.at(key).at(index);
      return h(
        "div.le-row",
        h("div.le-number", { "aria-hidden": "true" }, String(index + 1)),
        h("div.le-body", options.row(itemScope, index), form.errorSlot(scope.at(key).path(index))),
        h(
          "div.le-actions",
          iconButton("arrow-up", `Subir ${itemName} ${index + 1}`, () => move(index, -1), {
            size: "sm",
            disabled: index === 0,
            class: "le-move-up",
          }),
          iconButton("arrow-down", `Bajar ${itemName} ${index + 1}`, () => move(index, 1), {
            size: "sm",
            disabled: index === list.length - 1,
            class: "le-move-down",
          }),
          iconButton(
            "trash",
            `Quitar ${itemName} ${index + 1}`,
            () => {
              items().splice(index, 1);
              changed();
            },
            { size: "sm", disabled: list.length <= min, class: "le-remove" },
          ),
        ),
      );
    });
  });
  // Antes de repintar las filas, el formulario olvida los campos de las anteriores.
  const paintRows = rows.update;
  rows.update = () => {
    form.forget(rows.el);
    paintRows();
    for (const [index, element] of [...rows.el.children].entries()) {
      element.querySelector(".le-move-up")?.setAttribute("data-move", "-1");
      element.querySelector(".le-move-down")?.setAttribute("data-move", "1");
      element.dataset.index = String(index);
    }
    return rows.el;
  };
  rows.update();

  const add = button(options.addLabel ?? "Añadir", {
    icon: "plus",
    onClick: () => {
      items().push(options.newItem());
      changed();
      const last = rows.el.lastElementChild;
      last?.querySelector("input, textarea, select")?.focus();
      last?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    },
  });
  const refreshAdd = () => {
    add.disabled = options.max !== undefined && items().length >= options.max;
  };
  refreshAdd();

  const element = h("div.list-editor", rows.el, form.errorSlot(scope.path(key)), h("div.le-add", add));
  // En `reset()` o `sync()` la lista puede ser otra: se repinta entera.
  form.register(element, () => {
    rows.update();
    refreshAdd();
  });
  return element;
}
