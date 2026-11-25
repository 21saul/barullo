# Ficha web-3a: el boletín dice si el alta se guardó

Fase 3 (correcciones de la revisión de código). Trabaja a la vez que tú otro agente, en otros ficheros
(`src/lib/`, `sitemap`, galería, contacto, portada, `/links`, imagen OG). No toques los suyos.

## El fallo

`subscribe` (`src/app/actions.ts`) devuelve `Promise<void>` y tira lo que responde la API. Si el alta falla (API
caída, demasiados envíos, correo que el backend rechaza), el formulario del pie se vacía igual que cuando va bien:
quien se apunta cree que está apuntado y no se ha guardado nada. La regla de la skill `barullo-web-api` (§5) es que
un formulario nunca da a entender «enviado» si no se guardó.

## Qué tienes que conseguir

Que el boletín confirme el alta cuando se guarda y diga que no ha podido cuando no, con la misma mecánica que ya
usan `ContactForm` y `BookingForm` (`useActionState` y `FormState`), y sin que la banda roja cambie de aspecto
mientras nadie ha enviado nada.

## Antes de escribir

1. La skill `barullo-diseno` (colores, tipografía, tono) y, de `barullo-web-api`, `SKILL.md` (§5 y §6),
   `reference/contrato.md` (§5, formularios) y `reference/encargo.md` (protocolo e informe).
2. `node_modules/next/dist/docs/01-app/02-guides/forms.md` y `node_modules/next/dist/docs/01-app/02-guides/server-actions.md`:
   cómo se usa hoy `useActionState` con una acción de servidor y un estado pendiente.
3. Enteros: `src/app/actions.ts`, `src/components/home/Newsletter.tsx`, `src/components/forms/ContactForm.tsx` (el
   modelo), `src/components/forms/Honeypot.tsx` y `src/components/layout/Footer.tsx` (quién usa el boletín).

## Ficheros

| Fichero | Qué |
|---|---|
| `src/app/actions.ts` | **Solo** `subscribe`: pasa a `(prev: FormState \| null, formData: FormData) => Promise<FormState>` |
| `src/components/home/NewsletterForm.tsx` (nuevo) | Componente de cliente con el formulario y su respuesta |
| `src/components/home/Newsletter.tsx` | Usa el componente nuevo en sus dos maquetas (móvil y ordenador) |

No tocas ningún otro fichero. En `actions.ts` no cambies `sendContact`, `requestBooking`, `submit` ni los esquemas.

## Órdenes

1. **`subscribe`**
   - Correo que no pasa la validación de zod: `{ ok: false, message: "Revisa el correo: no parece válido." }`.
   - Con API: devuelve lo que devuelva `submit("newsletter", "/subscribe", …)`, tal cual.
   - Sin API: sigue sin guardar nada y devuelve `{ ok: true, message: "Apuntado. Te escribimos pronto." }` (el
     mensaje de la API cuando la hay es el suyo; no lo copies).
2. **`NewsletterForm`** (`"use client"`)
   - Recibe por propiedades lo que cambia entre las dos maquetas (las clases del `<form>`, del campo y del botón,
     y el `id` del campo) y pinta dentro `<Honeypot />`, el campo de correo y el botón, **con el mismo marcado y
     las mismas clases que tienen hoy** `EmailField` y `SubmitButton` en `Newsletter.tsx`. Mueve esas dos piezas
     al componente nuevo si es lo más simple.
   - Mientras envía: botón deshabilitado y con el texto «Apuntando…» (el icono se queda).
   - Respuesta, debajo del formulario y encima de la línea de privacidad: un párrafo con `role="status"` si fue
     bien y `role="alert"` si no, con `state.message`. Texto en negro sobre el rojo de la banda, con el peso de
     la letra del párrafo de privacidad; no uses rojo ni `text-blood` (no se leería sobre rojo). Si fue bien, el
     campo se queda vacío.
   - Sin respuesta todavía, el párrafo **no existe** en el HTML: la banda tiene que verse exactamente como hoy.
3. **`Newsletter.tsx`** sigue siendo de servidor: lee el título y el texto como ya hace y coloca `NewsletterForm`
   donde estaban los dos `<form>`.
4. El enlace de privacidad y la medalla no se tocan.

## Criterios de aceptación

1. Antes de enviar, el HTML del pie es el de ahora: mismos `id` (`newsletter-email-m`, `newsletter-email`), mismas
   clases, mismo orden; el campo `website` sigue dentro de cada formulario.
2. Un alta que la API acepta enseña el mensaje de la API; una que falla (sin respuesta, 429, 400) enseña el
   mensaje de error y **no** vacía el correo escrito.
3. Los dos formularios (móvil y ordenador) llevan cada uno su propio estado.
4. `npm run typecheck` sin errores en tus ficheros; `npx eslint` sobre ellos sin nada.

## En el informe, además

- Las propiedades de `NewsletterForm`.
- Las clases del párrafo de respuesta y por qué se leen sobre el rojo.
