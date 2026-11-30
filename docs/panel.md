# Panel de administración

El panel es la forma cómoda de cambiar lo que sale en la web: noches, fotos, textos, horario, redes y el buzón de los
formularios. Lo sirve el propio backend en **`/admin/`** (en desarrollo, `http://127.0.0.1:4000/admin/`) y habla con
la API de administración (`/api/v1/admin`, ver `docs/backend.md`). Está pensado para el móvil primero y para quien no
sabe nada de la API.

- Código: `backend/panel/` (lo que llega al navegador) y `backend/src/panel/index.ts` (quien lo sirve).
- Pruebas: `backend/test/panel/`.

## Cómo se entra

Con un nombre de usuario (o un correo) y su contraseña. Son usuarios de la API: se crean y se cambian con
`npm run user` dentro de `backend/` (`backend/README.md`, «Usuarios»).

```bash
npm run user -- create --email club@correo.es --username barullo --name "Barullo" --role admin --password "…"
npm run user -- password --email club@correo.es --password "…"     # cambiarla; cierra todas sus sesiones
```

- En una instalación nueva, la siembra crea ese primer usuario si `backend/.env` tiene `ADMIN_EMAIL`,
  `ADMIN_USERNAME` y `ADMIN_PASSWORD`.
- **La contraseña no se escribe en el repositorio**: vive en `backend/.env` (que no se versiona) y, cifrada, en la base.
- La sesión dura 30 días (`SESSION_TTL_DAYS`) y se guarda en el navegador: en el móvil no hay que volver a entrar cada
  vez. «Salir» la cierra también en el servidor.
- Hay dos roles: `editor` lo gestiona todo; solo `admin` borra entradas del buzón y descarga la lista de suscriptores.
- Para usarlo desde un móvil de la misma red en desarrollo, el backend tiene que escuchar fuera de la propia máquina
  (`HOST=0.0.0.0` en `backend/.env`) y se abre con la IP del ordenador: `http://192.168.x.x:4000/admin/`.

## Qué se hace en cada apartado

En el móvil, los cuatro primeros están en la barra de abajo y el resto en «Más»; en escritorio, todos en el menú de la
izquierda.

| Apartado | Qué se hace |
|---|---|
| **Inicio** | Atajos a lo más habitual, lo que está pendiente (borradores, noches sin enlace de entradas, fotos por subir, mensajes sin leer) y las próximas noches. |
| **Noches** | Crear, editar, duplicar y borrar noches: nombre, día y horas (siempre en hora de Vigo; si cierra de madrugada se entiende que es el día siguiente), sala, cartel, line-up ordenable, entradas, descripción y géneros. Una noche nueva es un **borrador**: no se ve en la web hasta pulsar «Publicar», y para publicar hacen falta la sala y el cartel. |
| **Fotos** | El álbum de cada noche: subir muchas fotos a la vez (se les pone sola la marca de agua), ordenarlas, elegir la portada, describirlas, borrarlas y **publicar el álbum**, que es lo que lo hace salir en la galería. |
| **Buzón** | Lo que llega de los tres formularios de la web: mensajes de contacto, propuestas de noche y altas en el boletín. Se leen, se contestan por correo, se marcan y se archivan. |
| **Artistas** | Las fichas de residentes e invitados. Al escribir en un line-up un nombre que tiene ficha, se enlaza solo. |
| **Salas** | La dirección exacta de los sitios donde se celebran las noches, para buscadores y mapas. |
| **La web** | Lo que no cambia de una noche a otra: datos del club, horario, redes sociales, menús, textos de cada página, preguntas frecuentes y textos legales. |
| **Imágenes** | Todo lo subido, con dónde se usa cada imagen, su descripción, su punto de enfoque (lo que se queda a la vista cuando la web la recorta) y sus créditos. Las que no se usan se pueden borrar. |
| **Mi cuenta** | Cambiar la contraseña, cerrar la sesión y cómo dejar el panel en la pantalla de inicio del teléfono. |

Cosas que conviene saber:

- **Nada se guarda solo**, salvo el orden de las fotos de un álbum. En los formularios aparece abajo la barra
  «Guardar cambios»; si se intenta salir sin guardar, el panel pregunta.
- **Un cambio tarda como mucho unos minutos en verse en la web** (y a veces hace falta recargar la página dos veces):
  la web guarda sus páginas ya hechas y las rehace cuando el panel avisa.
- **Las fotos de iPhone** se convierten solas a JPG al elegirlas. Entran JPG, PNG, WebP y AVIF de hasta 25 MB.
- **Un texto vacío en «Textos de las páginas»** no es un error: significa «la web usa su texto de siempre».
- **Borrar es para siempre.** El panel pregunta antes, y no deja borrar una imagen que se esté usando, un artista con
  actuaciones ni una sala con noches.

## Cómo está hecho

Una aplicación de una sola página **sin compilación y sin dependencias**: módulos ES que el navegador carga tal cual.
El servidor solo entrega ficheros (no llevan ningún dato); todo lo demás son llamadas a la API con el token de la
sesión.

```
backend/panel/
  index.html            la página: carga css/panel.css y js/main.js
  css/panel.css         todos los estilos (móvil primero; escritorio desde 900 px)
  js/main.js            arranque, pantalla de entrada, armazón con el menú y la tabla de rutas
  js/router.js          rutas en la parte «#» de la dirección (#/noches/12) y aviso de cambios sin guardar
  js/api.js             cliente de la API, sesión, datos de referencia (GET /admin/meta)
  js/dom.js             h(): crear elementos; mount(), zone()
  js/ui.js              botones, tarjetas, avisos, ventanas, pestañas, filas, barra de guardar
  js/form.js            formularios: modelo, campos enlazados, listas editables, errores de la API en su campo
  js/images.js          elegir y subir imágenes, el campo «una imagen», la ventana de imágenes ya subidas
  js/format.js          fechas en la hora del club, cifras y nombres en castellano de los valores de la API
  js/icons.js           iconos (trazos de Lucide, licencia ISC)
  js/screens/*.js       una pantalla (o una familia de pantallas) por fichero
```

### Reglas

1. **Nada en línea.** La política de contenido del panel solo deja ejecutar scripts y estilos propios: ni `<script>`
   ni `<style>` dentro del HTML, ni atributos `style` o `onclick`. Los estilos puntuales se ponen con
   `h("div", { style: { width: "40%" } })`, que los aplica por el modelo de objetos.
2. **El texto nunca es HTML.** Todo se pinta con `h()`; nada de `innerHTML`. Así, un nombre con `<` no rompe nada.
3. **Sin dependencias ni compilación.** Ni paquetes, ni CDN, ni fuentes de fuera. Un icono nuevo se copia de Lucide a
   `icons.js`.
4. **Móvil primero.** Se diseña a 390 px y con el pulgar: zonas táctiles de 44 px, campos a 16 px, nada que desborde a
   lo ancho. Después se comprueba a 1440 px.
5. **Castellano llano.** Los textos dicen qué es cada cosa y dónde sale en la web; nada de «slug», «endpoint» ni
   nombres de campos de la API a la vista.
6. **Lo que se guarda tiene la forma de la API.** El modelo de un formulario usa las mismas claves que la API, así lo
   que se manda es `form.changes()` (en un `PATCH`) o `form.values` (en un `PUT` que sustituye una lista).
7. **Las fechas, en la hora del club.** Se usan `startsAtLocal` y compañía tal como llegan, con `format.js`; nunca
   `new Date()` del navegador para saber qué hora es en Vigo.

Las pruebas de `backend/test/panel/` vigilan las reglas 1 a 3.

### Una pantalla

Una función que recibe `ctx` y devuelve sus nodos. Se apunta en la tabla `ROUTES` de `js/main.js`.

```js
import { api } from "../api.js";
import { h } from "../dom.js";
import { createForm, fields, submit } from "../form.js";
import { card, loadInto, pageHead, saveBar } from "../ui.js";

export function ejemploScreen(ctx) {
  const body = h("div");
  loadInto(body, () => api.get("/site"), (site) => {
    const form = createForm({ phone: site.phone, email: site.email });
    ctx.guard(() => form.isDirty());                    // pregunta antes de salir con cambios sin guardar
    const save = async () => {
      const outcome = await submit(form, () => api.patch("/site", form.changes()), { success: "Guardado" });
      if (outcome.ok) form.reset({ phone: outcome.result.phone, email: outcome.result.email });
    };
    return h("div.stack",
      card("Contacto", fields.text(form, "phone", "Teléfono"), fields.text(form, "email", "Correo", { type: "email" })),
      saveBar(form, { onSave: save }),
    );
  });
  return [pageHead({ title: "Ejemplo", subtitle: "Qué es y dónde sale.", back: "#/web" }), body];
}
```

- `ctx`: `params` (trozos de la dirección), `query`, `navigate(to, { replace, force })`, `guard(fn)`, `onLeave(fn)`,
  `refreshNav()` (vuelve a contar los avisos del menú).
- `loadInto(contenedor, cargar, pintar)` enseña «Cargando…», el contenido o el error con «Volver a intentarlo».
- `submit(form, trabajo, { success })` coloca cada error de la API debajo de su campo (`error.fields`, con rutas como
  `items.2.label`) y avisa. Devuelve `{ ok, result }`.
- `saveBar(form, { onSave })` es la barra pegada abajo que aparece cuando hay cambios. Tiene que ser **hija directa**
  de la columna de la página (un `div.stack` o un `form.stack`) para quedarse pegada.
- Las listas ordenadas (line-up, preguntas, enlaces de un menú) se editan con `listEditor(form, "items", { row, newItem })`.
- Cada función de `dom.js`, `ui.js`, `form.js`, `images.js`, `api.js` y `format.js` lleva su explicación encima. El
  ejemplo más completo es `js/screens/events.js`; el de una lista con acciones propias, `js/screens/album.js`.

### Estilos que ya existen

Columna y huecos: `stack`, `stack-sm`, `inline`, `grow`, `muted`, `small`. Bloques: `card` (con `card-flush` para
listas de filas), `details.fold` (sección plegable), `banner`, `empty`, `section-title`, `facts` (parejas
etiqueta-valor; `facts-2` en dos columnas), `search`, `pager`. Filas: `row` (con `is-unread`), `thumb`, `date-chip`,
`badge`. Formularios: `field`, `field-row`, `field-row-compact`, `input`, `switch`, `chips`, `list-editor`.
Imágenes: `image-field`, `photo-grid`, `photo`, `progress`, `focus-picker`.

### Probarlo

- `npm test -- test/panel` (dentro de `backend/`, con su Node): cómo se sirve y las reglas del código.
- En un navegador de verdad, en móvil y en escritorio. Con Playwright hay que lanzar el Chrome del sistema
  (`chromium.launch({ channel: "chrome" })`) y esperar a que no quede ningún `.loading` antes de mirar.
