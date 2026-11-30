// La web: la portada del apartado y las pantallas de los ajustes del sitio (datos del club, horario, redes y menús).
// Los textos de las páginas, las preguntas frecuentes y los legales tienen sus propios ficheros.
import { api, getMeta } from "../api.js";
import { h } from "../dom.js";
import { MENU, optionsOf, SOCIAL_NETWORK, TICKET_PROVIDER, WEEKDAY } from "../format.js";
import { compactRow, createForm, fields, listEditor, renameFieldErrors, row, submit } from "../form.js";
import { icon } from "../icons.js";
import { imageField } from "../images.js";
import { card, listRow, loadInto, pageHead, saveBar, toast } from "../ui.js";

const BACK = "#/web";

// ───────────────────────────────────────── La portada ──────────────────────────────────────

const SECTIONS = [
  { href: "#/web/club", icon: "building", title: "Datos del club", text: "Nombre, dirección, teléfono, correos y datos legales." },
  { href: "#/web/horario", icon: "clock", title: "Horario", text: "Los días que abre el club y a qué hora." },
  { href: "#/web/redes", icon: "share", title: "Redes sociales", text: "Instagram, TikTok y compañía: los enlaces del pie y de la página de enlaces." },
  { href: "#/web/menus", icon: "menu", title: "Menús", text: "Los enlaces del menú de arriba, del pie y de la página de enlaces." },
  { href: "#/web/paginas", icon: "pages", title: "Textos de las páginas", text: "Lo que se lee en la portada, la agenda, el club, contacto…" },
  { href: "#/web/preguntas", icon: "help", title: "Preguntas frecuentes", text: "Las dudas sobre entradas y sobre proponer una noche." },
  { href: "#/web/legales", icon: "scale", title: "Textos legales", text: "Aviso legal, privacidad y cookies." },
];

export function webHubScreen() {
  return [
    pageHead({ title: "La web", subtitle: "Los datos y textos fijos de la web: lo que no cambia de una noche a otra." }),
    card(
      { class: "card-flush" },
      SECTIONS.map((section) =>
        listRow({
          href: section.href,
          media: h("div.thumb.thumb-square.thumb-empty", icon(section.icon, { size: 20 })),
          title: section.title,
          meta: section.text,
        }),
      ),
    ),
  ];
}

// ───────────────────────────────────── Datos del club ──────────────────────────────────────

/** Los campos de los ajustes que se editan aquí, con las claves de la API. */
const SITE_TEXT_KEYS = new Set([
  "name",
  "tagline",
  "shortDescription",
  "street",
  "postalCode",
  "city",
  "region",
  "country",
  "phone",
  "email",
  "bookingEmail",
  "privateEmail",
  "openingHoursText",
  "priceRange",
  "legalName",
  "taxId",
  "registryInfo",
  "url",
  "locale",
]);

const SITE_KEYS = [
  "name",
  "tagline",
  "shortDescription",
  "street",
  "postalCode",
  "city",
  "region",
  "country",
  "lat",
  "lng",
  "phone",
  "email",
  "bookingEmail",
  "privateEmail",
  "openingHoursText",
  "capacity",
  "minAge",
  "priceRange",
  "defaultTicketProvider",
  "legalName",
  "taxId",
  "registryInfo",
  "url",
  "locale",
  "orgImageId",
];

function siteValues(site) {
  // Ningún dato es obligatorio. Un texto sin rellenar se edita como texto vacío; la API lo guarda como null.
  return Object.fromEntries(SITE_KEYS.map((key) => [key, SITE_TEXT_KEYS.has(key) ? (site[key] ?? "") : site[key]]));
}

export function siteSettingsScreen(ctx) {
  const body = h("div");
  loadInto(
    body,
    () => Promise.all([api.get("/site"), getMeta()]),
    ([site, meta]) => {
      const form = createForm(siteValues(site));
      ctx.guard(() => form.isDirty());
      let savedImage = site.orgImage;

      const image = imageField({
        media: site.orgImage,
        kind: "imagen",
        noun: "imagen",
        shape: "wide",
        hint: "La que enseñan Google y las redes al compartir la web si la página no tiene otra. Mejor apaisada, de 1200 × 630 px.",
        onChange: (media) => form.set("orgImageId", media?.id ?? null),
      });

      const save = async () => {
        const outcome = await submit(form, () => api.patch("/site", form.changes()), { success: "Datos guardados" });
        if (!outcome.ok) return;
        savedImage = outcome.result.orgImage;
        form.reset(siteValues(outcome.result));
        image.setMedia(savedImage);
      };

      const delicate = h(
        "details.fold",
        h("summary", h("span", "Ajustes delicados", h("span.fold-hint", " · dirección de la web, idioma, imagen"))),
        h(
          "div.fold-body",
          fields.text(form, "url", "Dirección de la web", {
            type: "url",
            inputMode: "url",
            hint: "La dirección principal, empezando por https://. Con ella se forman los enlaces que se comparten y los que leen los buscadores. Cámbiala solo si cambia el dominio. Vacía, la web usa la suya de siempre y los botones «Ver en la web» de este panel no funcionan.",
          }),
          fields.text(form, "locale", "Idioma y país", {
            hint: "En código: es-ES es castellano de España. Lo leen los buscadores.",
            maxLength: 5,
          }),
          h("div.field", h("span.field-label", "Imagen para compartir"), image, form.errorSlot("orgImageId")),
        ),
      );

      return h(
        "form.stack",
        {
          novalidate: true,
          onsubmit: (event) => {
            event.preventDefault();
            save();
          },
        },
        card(
          { title: "El club", hint: "Cómo se presenta el club en la web y en los buscadores. Ningún dato de esta pantalla es obligatorio: lo que dejes vacío, la web no lo enseña." },
          fields.text(form, "name", "Nombre", { hint: "El nombre del club tal como se lee en la web." }),
          fields.text(form, "tagline", "Lema", { hint: "Una frase corta que acompaña al nombre." }),
          fields.area(form, "shortDescription", "Descripción breve", {
            rows: 3,
            hint: "Dos o tres frases. Es lo que enseña Google debajo del nombre y lo que sale al compartir la web.",
          }),
        ),
        card(
          { title: "Dónde está", hint: "La dirección sale en el pie, en la página de contacto y en el mapa." },
          fields.text(form, "street", "Calle y número", { autocomplete: "street-address" }),
          row(
            fields.text(form, "postalCode", "Código postal", { inputMode: "numeric", autocomplete: "postal-code" }),
            fields.text(form, "city", "Ciudad"),
          ),
          row(
            fields.text(form, "region", "Provincia o comunidad"),
            fields.text(form, "country", "País", { maxLength: 2, hint: "En código de dos letras mayúsculas: ES es España." }),
          ),
          compactRow(
            fields.number(form, "lat", "Latitud", { step: "any", min: -90, max: 90 }),
            fields.number(form, "lng", "Longitud", { step: "any", min: -180, max: 180 }),
          ),
          h(
            "p.field-hint",
            "Latitud y longitud son el punto exacto del club en el mapa. Se sacan de Google Maps: pulsa con el botón derecho (o deja el dedo) sobre la puerta del club y copia los dos números que salen, el primero es la latitud.",
          ),
        ),
        card(
          { title: "Contacto", hint: "Salen en la página de contacto y en el pie de la web." },
          fields.text(form, "phone", "Teléfono", { type: "tel", inputMode: "tel", autocomplete: "tel" }),
          fields.text(form, "email", "Correo general", {
            type: "email",
            inputMode: "email",
            hint: "El que se enseña en la web para cualquier consulta. También sale en los textos legales.",
          }),
          fields.text(form, "bookingEmail", "Correo para artistas y propuestas", {
            type: "email",
            inputMode: "email",
            hint: "Se enseña en «Propón tu noche», para quien quiera pinchar o montar una fiesta.",
          }),
          fields.text(form, "privateEmail", "Correo para eventos privados", {
            type: "email",
            inputMode: "email",
            hint: "Se enseña a quien quiere alquilar el club para una fiesta privada o de empresa.",
          }),
        ),
        card(
          { title: "Datos prácticos", hint: "Lo que alguien quiere saber antes de venir." },
          fields.text(form, "openingHoursText", "Horario en una frase", {
            hint: "Cómo se lee el horario en la web, por ejemplo «Jueves a sábado, de 23:59 a 06:00». Los días y horas exactos se cambian en «Horario».",
          }),
          compactRow(
            fields.number(form, "capacity", "Aforo", { min: 0, suffix: "personas" }),
            fields.number(form, "minAge", "Edad mínima", { min: 0, max: 99, suffix: "años", hint: "La que se pone por defecto en cada noche nueva." }),
          ),
          row(
            fields.text(form, "priceRange", "Nivel de precios", {
              maxLength: 10,
              hint: "Para Google: de € (barato) a €€€€ (caro), o una horquilla corta como «10-20 €».",
            }),
            fields.select(form, "defaultTicketProvider", "Dónde se venden las entradas", optionsOf(meta.lists.ticketProviders, TICKET_PROVIDER), {
              empty: "Sin elegir",
              hint: "La que sale ya elegida en cada noche nueva.",
            }),
          ),
        ),
        card(
          { title: "Datos legales", hint: "Los de la empresa que lleva el club. Salen en el aviso legal y en la política de privacidad." },
          fields.text(form, "legalName", "Razón social", { hint: "El nombre de la empresa tal como figura en el registro." }),
          fields.text(form, "taxId", "CIF o NIF"),
          fields.area(form, "registryInfo", "Datos del registro", {
            rows: 2,
            hint: "Registro Mercantil, tomo, folio y hoja, si los tiene.",
          }),
        ),
        delicate,
        saveBar(form, { onSave: save, onDiscard: () => image.setMedia(savedImage) }),
      );
    },
  );
  return [
    pageHead({ title: "Datos del club", subtitle: "Nombre, dirección, contacto y datos legales que salen por toda la web.", back: BACK }),
    body,
  ];
}

// ───────────────────────────────────────── Horario ─────────────────────────────────────────

const WEEKDAYS = Object.keys(WEEKDAY);
const DEFAULT_OPENS = "23:59";
const DEFAULT_CLOSES = "06:00";

/** El modelo: un tramo por día, `{ Monday: { isOpen, opens, closes }, … }`. Un día cerrado guarda sus horas por si vuelve a abrir. */
function hoursValues(items) {
  return Object.fromEntries(
    WEEKDAYS.map((weekday) => {
      const day = items.find((item) => item.weekday === weekday);
      return [weekday, { isOpen: day !== undefined, opens: day?.opens ?? DEFAULT_OPENS, closes: day?.closes ?? DEFAULT_CLOSES }];
    }),
  );
}

export function hoursScreen(ctx) {
  const body = h("div");
  loadInto(
    body,
    () => api.get("/site/hours"),
    (data) => {
      const form = createForm(hoursValues(data.items));
      ctx.guard(() => form.isDirty());

      const save = async () => {
        const open = WEEKDAYS.filter((weekday) => form.values[weekday].isOpen);
        const missing = {};
        for (const weekday of open) {
          if (!form.values[weekday].opens) missing[`${weekday}.opens`] = ["Pon la hora de apertura."];
          if (!form.values[weekday].closes) missing[`${weekday}.closes`] = ["Pon la hora de cierre."];
        }
        if (Object.keys(missing).length > 0) {
          form.setErrors(missing);
          toast("Falta alguna hora.", "error");
          return;
        }
        const items = open.map((weekday) => ({ weekday, opens: form.values[weekday].opens, closes: form.values[weekday].closes }));
        const outcome = await submit(
          form,
          async () => {
            try {
              return await api.put("/site/hours", { items });
            } catch (error) {
              // La API nombra los días por su posición en la lista que se manda.
              renameFieldErrors(error, (path) => {
                const match = /^items\.(\d+)(\..+)?$/.exec(path);
                const weekday = match === null ? undefined : open[Number(match[1])];
                return weekday === undefined ? null : `${weekday}${match[2] ?? ""}`;
              });
              throw error;
            }
          },
          { success: "Horario guardado" },
        );
        if (outcome.ok) form.reset(hoursValues(outcome.result.items));
      };

      const days = WEEKDAYS.map((weekday) => {
        const day = form.at(weekday);
        const times = compactRow(fields.time(day, "opens", "Abre a las"), fields.time(day, "closes", "Cierra a las"));
        const refresh = () => {
          times.hidden = !form.values[weekday].isOpen;
        };
        form.onChange(refresh);
        refresh();
        return h("div.stack-sm", fields.toggle(day, "isOpen", WEEKDAY[weekday]), times, form.errorSlot(weekday));
      });

      return h(
        "div.stack",
        card(
          {
            title: "Días y horas",
            hint: "Enciende los días que abre. Si cierra de madrugada, la hora de cierre es la del día siguiente: abre el viernes a las 23:59 y cierra a las 06:00.",
          },
          days,
        ),
        h(
          "p.field-hint",
          "Estos días y horas los leen Google y los mapas. La frase del horario que se lee en la web se cambia en «Datos del club».",
        ),
        saveBar(form, { onSave: save }),
      );
    },
  );
  return [pageHead({ title: "Horario", subtitle: "Los días que abre el club, para Google y los mapas.", back: BACK }), body];
}

// ───────────────────────────────────────── Redes ───────────────────────────────────────────

function socialsValues(items) {
  return { items: items.map((item) => ({ network: item.network, label: item.label, url: item.url, isActive: item.isActive })) };
}

export function socialsScreen(ctx) {
  const body = h("div");
  loadInto(
    body,
    () => Promise.all([api.get("/site/socials"), getMeta()]),
    ([data, meta]) => {
      const networks = meta.lists.socialNetworks;
      const form = createForm(socialsValues(data.items));
      ctx.guard(() => form.isDirty());

      const save = async () => {
        const outcome = await submit(form, () => api.put("/site/socials", form.values), { success: "Redes guardadas" });
        if (outcome.ok) form.reset(socialsValues(outcome.result.items));
      };

      const list = listEditor(form, "items", {
        itemName: "red",
        addLabel: "Añadir una red",
        emptyText: "Todavía no hay ninguna red.",
        max: networks.length,
        newItem: () => {
          // La primera que no esté ya en la lista.
          const used = new Set(form.values.items.map((item) => item.network));
          const network = networks.find((name) => !used.has(name)) ?? networks[0];
          return { network, label: SOCIAL_NETWORK[network] ?? network, url: "", isActive: true };
        },
        row: (item) => [
          row(
            fields.select(item, "network", "Red", optionsOf(networks, SOCIAL_NETWORK), { hint: "Cada red solo puede estar una vez." }),
            fields.text(item, "label", "Texto", { hint: "Lo que se lee en el enlace, como «Instagram»." }),
          ),
          fields.text(item, "url", "Dirección", { type: "url", inputMode: "url", placeholder: "https://www.instagram.com/…" }),
          fields.toggle(item, "isActive", "Se ve en la web", { hint: "Apagada, se guarda aquí pero no sale en la web." }),
        ],
      });

      return h(
        "div.stack",
        card({ title: "Redes del club", hint: "Salen en el pie de la web y en la página de enlaces, en este orden." }, list),
        saveBar(form, { onSave: save }),
      );
    },
  );
  return [pageHead({ title: "Redes sociales", subtitle: "Los perfiles del club que enlaza la web.", back: BACK }), body];
}

// ───────────────────────────────────────── Menús ───────────────────────────────────────────

const MENU_HINT = {
  header: "Los enlaces de arriba del todo, en todas las páginas.",
  "footer-noches": "La columna «Noches» del pie de la web.",
  "footer-club": "La columna «Club» del pie de la web.",
  "footer-legal": "La línea de enlaces legales del final del pie.",
  links: "Los botones de la página de enlaces, la que se pone en la biografía de Instagram.",
};

function menuLinks(links) {
  return links.map((link) => ({ label: link.label, href: link.href, description: link.description ?? "" }));
}

/** El modelo: los cinco menús a la vez, `{ header: [enlaces], … }`. Así se puede cambiar de pestaña sin perder nada. */
function menusValues(items) {
  return Object.fromEntries(items.map((menu) => [menu.menu, menuLinks(menu.links)]));
}

export function menusScreen(ctx) {
  const body = h("div");
  loadInto(
    body,
    () => api.get("/nav"),
    (data) => {
      const menus = data.items.map((menu) => menu.menu);
      const form = createForm(menusValues(data.items));
      ctx.guard(() => form.isDirty());
      let active = menus.includes(ctx.query.get("menu")) ? ctx.query.get("menu") : menus[0];

      const hint = h("p.field-hint");
      const panels = new Map(
        menus.map((menu) => [
          menu,
          listEditor(form, menu, {
            itemName: "enlace",
            addLabel: "Añadir enlace",
            emptyText: "Este menú no tiene ningún enlace.",
            max: 30,
            newItem: () => ({ label: "", href: "", description: "" }),
            row: (link) => [
              row(
                fields.text(link, "label", "Texto"),
                fields.text(link, "href", "Enlace", {
                  inputMode: "url",
                  autocapitalize: "off",
                  placeholder: "/agenda o https://…",
                }),
              ),
              fields.text(link, "description", "Descripción", { optional: true }),
            ],
          }),
        ]),
      );

      // Un desplegable y no pestañas: los nombres de los menús son largos para la anchura de un móvil.
      const options = new Map(menus.map((menu) => [menu, h("option", { value: menu }, MENU[menu] ?? menu)]));
      const picker = h("select.input.select", { id: "menu-elegido", onchange: () => show(picker.value) }, [...options.values()]);

      const show = (menu) => {
        active = menu;
        picker.value = menu;
        hint.textContent = MENU_HINT[menu] ?? "";
        for (const [key, panel] of panels) panel.hidden = key !== menu;
        history.replaceState(null, "", `#/web/menus?menu=${menu}`);
      };

      // Los menús con cambios sin guardar lo dicen en el desplegable: al cambiar de uno a otro no se pierde nada.
      let saved = menusValues(data.items);
      const markDirty = () => {
        for (const menu of menus) {
          const dirty = JSON.stringify(form.values[menu]) !== JSON.stringify(saved[menu]);
          options.get(menu).textContent = `${MENU[menu] ?? menu}${dirty ? " · sin guardar" : ""}`;
        }
      };
      form.onChange(markDirty);

      const save = async () => {
        const changed = menus.filter((menu) => JSON.stringify(form.values[menu]) !== JSON.stringify(saved[menu]));
        for (const menu of changed) {
          const items = form.values[menu].map((link) => ({
            label: link.label,
            href: link.href,
            description: link.description.trim() === "" ? null : link.description,
          }));
          const outcome = await submit(form, async () => {
            try {
              return await api.put(`/nav/${encodeURIComponent(menu)}`, { items });
            } catch (error) {
              // Los errores salen en el menú que se estaba guardando: se enseña su pestaña.
              renameFieldErrors(error, (path) => (path.startsWith("items") ? `${menu}${path.slice(5)}` : null));
              show(menu);
              throw error;
            }
          });
          if (!outcome.ok) return;
          saved = { ...saved, [menu]: menuLinks(outcome.result.links) };
        }
        // Lo que no se ha tocado sigue igual; lo guardado queda como punto de partida.
        form.reset(saved);
        markDirty();
        toast(changed.length === 1 ? "Menú guardado" : "Menús guardados");
      };

      show(active);
      return h(
        "div.stack",
        card(
          h("div.field", h("label.field-label", { htmlFor: "menu-elegido" }, "Menú"), picker, hint),
          h(
            "p.field-hint",
            "Cada enlace lleva el texto que se lee y a dónde va: una página de esta web, empezando por «/» (como /agenda o /club), o una dirección completa de fuera, empezando por https://. La descripción es una línea pequeña debajo del texto, solo donde el diseño la enseña.",
          ),
          [...panels.values()],
        ),
        saveBar(form, {
          onSave: save,
          // Si una parte ya se guardó, descartar vuelve a lo guardado, no a lo que había al entrar.
          onDiscard: () => {
            form.reset(saved);
            markDirty();
          },
        }),
      );
    },
  );
  return [
    pageHead({ title: "Menús", subtitle: "Los enlaces de los menús de la web, en el orden en que salen.", back: BACK }),
    body,
  ];
}
