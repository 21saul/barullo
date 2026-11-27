// Lo mínimo para construir la interfaz sin librerías: crear elementos, vaciarlos y volver a llenarlos.
// Todo el panel se pinta con `h()`. Nunca se usa innerHTML con datos: el texto entra siempre como texto.

const SVG_NS = "http://www.w3.org/2000/svg";

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value) && !(value instanceof Node);
}

function appendChildren(element, children) {
  for (const child of children) {
    if (child === null || child === undefined || child === false || child === true) continue;
    if (Array.isArray(child)) appendChildren(element, child);
    else element.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

function setProps(element, props, isSvg) {
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") {
      for (const name of String(value).split(/\s+/)) if (name !== "") element.classList.add(name);
    } else if (key === "style") {
      // Por el modelo de objetos, no como atributo: la política de contenido del panel no admite estilos en línea.
      for (const [property, propertyValue] of Object.entries(value)) {
        if (property.startsWith("--")) element.style.setProperty(property, propertyValue);
        else element.style[property] = propertyValue;
      }
    } else if (key === "dataset") {
      Object.assign(element.dataset, value);
    } else if (key.startsWith("on") && typeof value === "function") {
      element.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (!isSvg && key in element && !key.startsWith("aria-")) {
      element[key] = value;
    } else {
      element.setAttribute(key, value === true ? "" : String(value));
    }
  }
}

function create(spec, args, isSvg) {
  const [tag = "div", ...classes] = spec.split(".");
  const element = isSvg ? document.createElementNS(SVG_NS, tag || "svg") : document.createElement(tag || "div");
  for (const name of classes) element.classList.add(name);
  const [first, ...rest] = args;
  if (isPlainObject(first)) {
    setProps(element, first, isSvg);
    appendChildren(element, rest);
  } else {
    appendChildren(element, args);
  }
  return element;
}

/**
 * Crea un elemento. `spec` es la etiqueta y sus clases ("div.card", "button.btn.btn-primary"; sin etiqueta, div).
 * Si el primer argumento es un objeto, son sus propiedades:
 *   class        clases de más (texto)
 *   style        objeto de estilos ({ width: "40%" }, { "--foco": "50%" })
 *   dataset      objeto para data-*
 *   onclick…     manejadores de eventos (on + nombre del evento en minúsculas)
 *   lo demás     propiedad del elemento si existe (value, checked, disabled, hidden, href, type, htmlFor…) y, si no,
 *                atributo (aria-*, role…). `false`, `null` y `undefined` no ponen nada.
 * El resto de argumentos son los hijos: nodos, textos o listas; `null`, `undefined` y `false` se saltan.
 *   h("p.hint", "Texto")   h("a.btn", { href: "#/noches" }, icon("plus"), "Nueva noche")
 */
export function h(spec, ...args) {
  return create(spec, args, false);
}

/** Como `h`, para elementos SVG (los usa icons.js). Todas las propiedades van como atributos. */
export function svg(spec, ...args) {
  return create(spec, args, true);
}

/** Sustituye todo el contenido de `parent` por `children` (mismas reglas que los hijos de `h`). Devuelve `parent`. */
export function mount(parent, ...children) {
  const holder = document.createDocumentFragment();
  appendChildren(holder, children);
  parent.replaceChildren(holder);
  return parent;
}

/** Pone o quita una clase según `on`. */
export function toggleClass(element, name, on) {
  element.classList.toggle(name, on === true);
  return element;
}

/**
 * Una zona que se vuelve a pintar entera cuando cambia algo: `render()` devuelve su contenido.
 *   const lista = zone("div.list", () => items.map(fila));   lista.update();   contenedor.append(lista.el);
 */
export function zone(spec, render) {
  const el = h(spec);
  const update = () => {
    mount(el, render());
    return el;
  };
  update();
  return { el, update };
}

/** Lleva el foco al primer campo que se pueda editar dentro de `container` (si lo hay). */
export function focusFirst(container) {
  const target = container.querySelector(
    "[autofocus], input:not([type=hidden]):not([disabled]), textarea:not([disabled]), select:not([disabled])",
  );
  if (target instanceof HTMLElement) target.focus({ preventScroll: false });
}

/** Un identificador único para enlazar una etiqueta con su campo. */
let idCounter = 0;
export function uid(prefix = "c") {
  idCounter += 1;
  return `${prefix}-${idCounter}`;
}
