// Preguntas frecuentes: los dos grupos en pestañas, cada uno con su lista de preguntas y respuestas.
import { api, getMeta } from "../api.js";
import { h, mount } from "../dom.js";
import { FAQ_GROUP, label } from "../format.js";
import { createForm, fields, listEditor, submit } from "../form.js";
import { card, loadInto, pageHead, saveBar, tabs } from "../ui.js";

/** En qué página de la web sale cada grupo. */
const FAQ_WHERE = {
  entradas: "Salen al final de la página «Entradas» (/entradas).",
  propon: "Salen al final de la página «Propón tu noche» (/eventos-privados).",
};

const MAX_QUESTIONS = 50;

const questionsOf = (items, group) =>
  items.filter((item) => item.group === group).map((item) => ({ question: item.question, answer: item.answer }));

export function faqScreen(ctx) {
  const body = h("div");
  loadInto(
    body,
    async () => {
      const [meta, faq] = await Promise.all([getMeta(), api.get("/faq")]);
      return { groups: meta.lists.faqGroups, items: faq.items };
    },
    ({ groups, items }) => {
      // Un formulario con una lista por grupo: así cambiar de pestaña no pierde lo escrito en la otra.
      const initial = Object.fromEntries(groups.map((group) => [group, questionsOf(items, group)]));
      const form = createForm(initial);
      ctx.guard(() => form.isDirty());

      let active = ctx.query.get("grupo");
      if (!groups.includes(active)) active = groups[0];

      const editors = new Map(
        groups.map((group) => [
          group,
          card(
            { title: label(FAQ_GROUP, group), hint: FAQ_WHERE[group] ?? "" },
            listEditor(form, group, {
              itemName: "pregunta",
              addLabel: "Añadir pregunta",
              max: MAX_QUESTIONS,
              emptyText: "No hay preguntas: esta sección no sale en la web.",
              newItem: () => ({ question: "", answer: "" }),
              row: (item) => [
                fields.text(item, "question", "Pregunta", { placeholder: "¿…?" }),
                fields.area(item, "answer", "Respuesta", { rows: 3, hint: "Para separar párrafos, deja una línea en blanco." }),
              ],
            }),
          ),
        ]),
      );
      const panel = h("div");
      const show = () => mount(panel, editors.get(active));

      // Sin número en las pestañas: en el panel, un número rojo en una pestaña significa «pendiente de atender».
      const bar = tabs(
        groups.map((group) => ({ id: group, label: label(FAQ_GROUP, group) })),
        active,
        (id) => {
          active = id;
          history.replaceState(null, "", `#/web/preguntas?grupo=${id}`);
          show();
        },
      );
      show();

      async function save() {
        const changes = form.changes();
        const baseline = JSON.parse(JSON.stringify(initial));
        const outcome = await submit(
          form,
          async () => {
            for (const group of groups) {
              if (!(group in changes)) continue;
              try {
                const result = await api.put(`/faq/${group}`, { items: changes[group] });
                baseline[group] = questionsOf(result.items, group);
              } catch (error) {
                // La API dice «items.2.question»; aquí la lista se llama como el grupo. Y se enseña su pestaña.
                if (error?.fields) {
                  error.fields = Object.fromEntries(
                    Object.entries(error.fields).map(([path, messages]) => [path.replace(/^items/, group), messages]),
                  );
                }
                if (active !== group) {
                  active = group;
                  bar.setActive(group);
                  show();
                }
                // Lo que ya se guardó en el otro grupo queda como punto de partida.
                const current = JSON.parse(JSON.stringify(form.values));
                Object.assign(initial, baseline);
                form.reset(baseline);
                for (const other of groups) {
                  if (JSON.stringify(current[other]) !== JSON.stringify(baseline[other])) form.assign(other, current[other]);
                }
                throw error;
              }
            }
          },
          { success: "Preguntas guardadas" },
        );
        if (!outcome.ok) return;
        Object.assign(initial, baseline);
        form.reset(baseline);
      }

      return h("div.stack", bar, panel, saveBar(form, { onSave: save }));
    },
  );
  return [
    pageHead({
      title: "Preguntas frecuentes",
      subtitle: "Las preguntas con su respuesta que salen en las páginas de entradas y de propuestas.",
      back: "#/web",
    }),
    body,
  ];
}
