// Mi cuenta: quién ha entrado, cambiar la contraseña, salir y cómo dejar el panel a mano en el teléfono.
import { api, getMeta, getSession, logout } from "../api.js";
import { h, mount } from "../dom.js";
import { formatInstant } from "../format.js";
import { createForm, fields, submit } from "../form.js";
import { button, card, pageHead, toast } from "../ui.js";

const ROLE = { admin: "Administración (puede hacerlo todo)", editor: "Edición (todo menos borrar del buzón y descargar suscriptores)" };
const MIN_PASSWORD = 12;

function fact(term, value) {
  return h("div", h("dt", term), h("dd", value));
}

export function accountScreen() {
  const session = getSession();
  const expires = h("dd", "…");
  getMeta()
    .then((meta) => mount(expires, formatInstant(session.expiresAt, meta.tz)))
    .catch(() => mount(expires, "dentro de unos días"));

  const form = createForm({ currentPassword: "", newPassword: "", repeated: "" });

  async function changePassword() {
    const { currentPassword, newPassword, repeated } = form.values;
    const problems = {};
    if (currentPassword === "") problems.currentPassword = ["Escribe la contraseña que usas ahora."];
    if (newPassword.length < MIN_PASSWORD) problems.newPassword = [`Como mínimo ${MIN_PASSWORD} caracteres.`];
    else if (newPassword !== repeated) problems.repeated = ["No coincide con la de arriba."];
    if (Object.keys(problems).length > 0) {
      form.setErrors(problems);
      return;
    }
    const outcome = await submit(form, () => api.post("/auth/password", { currentPassword, newPassword }));
    if (!outcome.ok) return;
    form.reset({ currentPassword: "", newPassword: "", repeated: "" });
    toast("Contraseña cambiada. En los demás dispositivos habrá que volver a entrar.");
  }

  return [
    pageHead({ title: "Mi cuenta" }),
    h(
      "div.stack",
      card(
        "Has entrado como",
        h(
          "dl.facts.facts-2",
          fact("Nombre", session.user.name),
          fact("Correo", session.user.email),
          fact("Permisos", ROLE[session.user.role] ?? session.user.role),
          h("div", h("dt", "La sesión de este dispositivo dura hasta"), expires),
        ),
        h("div", button("Cerrar sesión", { icon: "logout", onClick: () => logout() })),
      ),
      card(
        { title: "Cambiar la contraseña", hint: "Al cambiarla se cierran las sesiones abiertas en otros dispositivos." },
        h(
          "form.stack",
          {
            novalidate: true,
            onsubmit: (event) => {
              event.preventDefault();
              changePassword();
            },
          },
          fields.text(form, "currentPassword", "Contraseña de ahora", { type: "password", autocomplete: "current-password" }),
          fields.text(form, "newPassword", "Contraseña nueva", {
            type: "password",
            autocomplete: "new-password",
            hint: `Como mínimo ${MIN_PASSWORD} caracteres. Mejor una frase larga que una palabra rara.`,
          }),
          fields.text(form, "repeated", "Repite la contraseña nueva", { type: "password", autocomplete: "new-password" }),
          h("div", button("Cambiar la contraseña", { variant: "primary", icon: "key", onClick: changePassword })),
        ),
      ),
      card(
        { title: "Tener el panel a mano en el teléfono", hint: "Se puede dejar en la pantalla de inicio, como una aplicación más." },
        h(
          "dl.facts",
          fact("En un iPhone (Safari)", "Pulsa el botón de compartir (el cuadrado con la flecha) y elige «Añadir a pantalla de inicio»."),
          fact("En un Android (Chrome)", "Abre el menú de los tres puntos y elige «Añadir a pantalla de inicio» o «Instalar aplicación»."),
        ),
      ),
    ),
  ];
}
