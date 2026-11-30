---
name: barullo-web-api
description: Cómo lee la web de Barullo (Next 16, `src/`) su contenido de la API de `backend/`, y cómo se trabaja en esa capa. Úsala SIEMPRE que haya que leer, escribir o revisar algo de `src/lib/` (events, site, pages, faq, legal, dates, seo, api), una página de `src/app/` que muestre noches, fotos, textos, ajustes del sitio, FAQ o legales, los formularios y sus acciones, la ruta de revalidación, `next.config.ts` (imágenes remotas) o las variables `BARULLO_API_URL` y `REVALIDATE_SECRET`; y cuando alguien pregunte de dónde sale un dato de la web, por qué no se actualiza una página o qué pasa si la API no responde. Triggers: "conectar la web", "capa de datos", "getSite", "getPage", "getUpcomingEvents", "contenido local", "modo API", "revalidar", "revalidate", "ISR", "caché de la web", "zona horaria", "fechas de la web", "next/image remoto", "formularios", "boletín", "contacto", "propón".
version: 1.0.0
---

# Barullo: la web y la API

La web (`src/`, Next 16.4, React 19) no guarda contenido: lo pide a la API de `backend/` y lo pinta. Esta skill dice
**cómo está montada esa conexión y qué reglas la sostienen**. La API en sí (rutas, formas, errores) es cosa de la skill
`barullo-backend`. Si algo de aquí contradice al código, manda el código y hay que corregir la skill.

| Referencia | Qué tiene | Cuándo leerla |
|---|---|---|
| `reference/contrato.md` | Tipos y firmas exactas de la capa de datos, variables, etiquetas de caché | Antes de escribir o usar una función de `src/lib/` |
| `reference/encargo.md` | Protocolo del subagente que recibe una ficha: qué decide, órdenes en este PC, informe | Si trabajas con una ficha de `backend/encargos/web-*.md` |

Antes de escribir código de Next, lee la guía que toque en `node_modules/next/dist/docs/` (lo pide `AGENTS.md`): esta
versión no es la que recuerdas. Las que más pesan aquí: `01-app/02-guides/caching-without-cache-components.md`,
`01-app/02-guides/incremental-static-regeneration.md`, `01-app/03-api-reference/04-functions/revalidateTag.md`,
`01-app/03-api-reference/04-functions/fetch.md`, `01-app/03-api-reference/02-components/image.md` y
`01-app/03-api-reference/03-file-conventions/error.md`.

## 1. Mapa

```
src/lib/
  types.ts        tipos de dominio: ClubEvent, Photo, Site, PageContent, FaqItem, LegalDoc…
  events.ts       noches y álbumes            ┐
  site.ts         ajustes, redes, menús       │  la FACHADA: lo único que importan las páginas.
  pages.ts        SEO, héroe y bloques        │  Cada función elige la fuente (API o contenido local)
  faq.ts          preguntas frecuentes        │  y devuelve siempre tipos de dominio.
  legal.ts        textos legales              ┘
  api/            cliente HTTP, configuración, formas de la API y su paso a tipos de dominio (solo servidor)
  local/          el contenido de src/content/ adaptado a los mismos tipos (la fuente sin API)
  dates.ts        TODAS las fechas, en la zona del sitio (vale en servidor y en cliente)
  agenda.ts       etiquetas y recuentos de la agenda (puro)
  seo.tsx         JSON-LD; recibe `site` por parámetro
src/app/actions.ts               los tres formularios → API
src/app/api/revalidate/route.ts  recibe el aviso de cambios del backend
src/content/      contenido local (fuente sin API) y lo que es diseño: brand, heroes, travel, medals, ramas
```

## 2. Dos fuentes, una fachada

- **Con `BARULLO_API_URL`**: todo el contenido sale de la API. Es el modo normal.
- **Sin `BARULLO_API_URL`**: la web usa el contenido local de `src/content/`, como antes de conectarla. Sirve para
  trabajar en diseño, héroes y animaciones sin arrancar el backend, y para compilar donde la API no existe todavía.
  En ese modo los formularios validan pero no guardan nada.
- Las páginas y los componentes **no saben qué fuente hay**: llaman a la fachada y reciben tipos de dominio. Nadie
  fuera de `src/lib/` importa `src/lib/api/`, `src/lib/local/`, ni los datos de `src/content/{events,site,faq,legal}`.
- Lo que es **diseño** se queda en código y se importa donde haga falta: `src/content/{brand,heroes,travel,medals,ramas}`.

## 3. Reglas para páginas y componentes

1. **Los datos se leen en el servidor.** Un componente de servidor hace `await getSite()`, `await getPage("club")`,
   `await getUpcomingEvents()`… Un componente de cliente (`"use client"`) nunca importa la fachada: recibe por
   propiedades justo lo que pinta (un texto, una lista de enlaces), no el objeto entero.
2. **`SITE`, `NAV`, `FOOTER_NAV`, `FAQ_*` y `LEGAL_DOCS` ya no se importan** fuera de `src/lib/local/`. Sus sustitutos:
   `getSite()` (con `site.nav`), `getFaq(grupo)`, `getLegalDocs()` y `getLegalDoc(slug)`.
3. **Metadatos**: `generateMetadata()` asíncrona, no `export const metadata`, en cuanto dependan del sitio o de la
   página.
4. **Textos de página: la API manda y la web tiene el suyo de reserva.** Un campo que llega `null` significa «la web
   usa su texto». Se escribe siempre `page.hero.title ?? "El club"`. Para un grupo de bloques, lista vacía significa
   lo mismo: se usa la lista que la página lleva en código. Por eso las constantes de cada página **no se borran**:
   pasan a ser el valor de reserva. FAQ y legales no tienen reserva: lo que devuelve la fachada es lo que hay.
5. **Lo que depende de datos sigue en código**: recuentos («84 fotos · 5 noches»), plurales, fechas relativas.
6. **Imágenes**: una imagen de contenido es un `Photo` (`src`, `width`, `height`, `alt`, `focus`). `src` puede ser
   una URL absoluta de la API o una ruta de `/public`: no se parte, no se le añade prefijo, no se usa como clave de
   nada. Las medidas salen del propio objeto, nunca de `photo-sizes.json`. El encuadre sale de `focus`
   (`objectPosition(photo)`), no de tablas por nombre de fichero.
7. **En los listados de noches no vienen las fotos.** `gallery` y `photos` solo llegan con `getEventBySlug()` y con
   los álbumes; para contar se usa `photoCount`.
8. **Fechas: siempre por `src/lib/dates.ts`.** Nada de `date-fns` importado directamente, ni `getHours()`,
   `getDay()`, `toLocaleDateString()` y parecidos: en un servidor en UTC, o en el navegador de alguien de viaje,
   darían otra hora. `Date.now()` y `getTime()` para comparar instantes sí valen.
9. **JSON-LD**: las funciones de `src/lib/seo.tsx` reciben `site`.

## 4. Caché y revalidación

- Cada lectura es un `fetch` con `next: { revalidate, tags }`. Agenda (noches y álbumes): 300 s. Resto: 3600 s.
  `cacheComponents` sigue apagado: es el modelo de ISR por ruta (`export const revalidate` en cada página).
- Etiquetas, las mismas que emite el backend: `events`, `albums`, `site`, `pages`, `faq`, `legal`.
- El backend avisa de cada cambio con `POST /api/revalidate`, cabecera `x-revalidate-secret` y cuerpo
  `{ "tags": [...] }`. La ruta comprueba el secreto y llama a `revalidateTag(tag, "max")`: la primera visita a una
  página afectada la regenera en segundo plano y todavía recibe la versión anterior; la siguiente ya ve el cambio.
  No se usa `{ expire: 0 }` (cambio visible a la primera) porque deja la página sin versión anterior que servir: se
  comprobó que, si la API cae después del aviso y antes de la primera visita, esa página da error.
- En desarrollo (`next dev`) nada se guarda en caché: cada carga pide a la API.

## 5. Si la API no responde

- Una lectura que falla **lanza** (`ApiError`). No hay contenido de reserva: jamás se enseñan noches de demostración
  ni datos viejos haciéndolos pasar por buenos.
- Una página ya generada **sigue sirviéndose** con su última versión buena: es lo que hace ISR cuando la
  regeneración falla, y lo reintenta en la siguiente visita.
- Una ruta que nunca se generó enseña la página de error de la marca (`src/app/error.tsx`; si falla el armazón,
  `src/app/global-error.tsx`).
- `next build` con la API configurada y caída **falla**. Es lo que se quiere: no se publica una web a medias.
- Los formularios responden con un mensaje claro y el correo de contacto; nunca dicen «enviado» si no se guardó.

## 6. Formularios

`src/app/actions.ts` valida como siempre y envía a `POST /subscribe`, `/contact` y `/booking` con los mismos nombres
de campo. Reenvía tal cual la cabecera `x-forwarded-for` que recibió Next, para que el límite de envíos del backend
cuente por visitante y no por servidor (el backend tiene que confiar en la web: `TRUST_PROXY`). Los errores de campo
de la API (`error.fields`) se devuelven al formulario con la misma forma que los de zod. Cada formulario lleva el
campo trampa `website`, oculto: si llega relleno, el backend lo marca como spam.

Las tres acciones tienen la misma firma y se pasan **tal cual** a `useActionState` (sin envolverlas en una función
de cliente), para que el formulario funcione también sin JavaScript. React 19 vacía los campos no controlados al
terminar la acción: si un campo no debe perderse cuando el envío falla, tiene que ser controlado (así lo hace
`NewsletterForm`).

## 7. Variables

| Variable | Dónde | Para qué |
|---|---|---|
| `BARULLO_API_URL` | web (`.env.local`) | Origen de la API, sin `/api/v1`: `http://127.0.0.1:4000`. Sin ella, contenido local |
| `BARULLO_IMAGE_ORIGINS` | web | Orígenes extra de imágenes, separados por comas, si el `PUBLIC_BASE_URL` del backend no coincide con `BARULLO_API_URL` |
| `REVALIDATE_SECRET` | web y backend | El mismo valor en los dos. Sin él, la ruta de revalidación responde 503 |
| `REVALIDATE_URL` | backend | `http://<web>/api/revalidate` |
| `TRUST_PROXY` | backend | La dirección desde la que llama la web (`loopback` si están en la misma máquina) |

Ninguna lleva `NEXT_PUBLIC_`: nada de esto llega al navegador.

## 8. La web y las pruebas del backend

El backend comprueba su siembra contra el código de la web: `npm run verify:content` y las pruebas de
`backend/test/seed/` exigen que cada texto sembrado esté, literal, en el fichero de la web del que salió (las
reservas de las páginas, `src/lib/local/site.ts`, `COVERS` de `src/lib/local/events.ts`), y
`backend/test/inbox/messages.test.ts`, que los mensajes de los formularios sean los de `src/app/actions.ts`.

- **Tras tocar la web, pasa también la batería del backend** (`npm test` en `backend/`, con su Node).
- Un dato de varios campos (un enlace, una portada con su foco) va **en una sola línea**: así lo busca la
  verificación.
- `src/content/events.ts` importa `../lib/dates` con ruta relativa a propósito: el backend lo importa y allí no
  existe el alias `@/`. No lo cambies por `@/lib/dates`.
- En `src/app/actions.ts`, un texto entre comillas dobles que acaba en punto es un mensaje para quien envía, y
  tiene que existir igual en la API. Los avisos del registro no acaban en punto.

## 9. Lo que no se hace

- Importar `src/lib/api/` o `src/lib/local/` desde una página o un componente.
- Llamar a la API desde el navegador (no hay CORS ni hace falta).
- Tragarse un fallo de la API devolviendo una lista vacía: una agenda vacía en caché durante una hora es peor que un
  error.
- Guardar en `src/content/` contenido nuevo que debería estar en la API.
- Construir a mano la URL de una imagen, o deducir algo del nombre de su fichero.
- Leer `process.env` fuera de `src/lib/api/config.ts` y `next.config.ts`.
- `any`, `@ts-ignore`, pruebas o comprobaciones desactivadas para que algo «pase».
