# Fase 2 de la conexión de la web: lo común a las cuatro fichas

Plan: `backend/plan.md` §15.2. Esta fase lleva **las vistas** a la capa de datos. Hay cuatro fichas, cada una dueña
de unos ficheros; esto es lo que comparten. Léelo entero antes de leer la tuya.

## Qué hay ya hecho (fase 1)

- `src/lib/types.ts`: los tipos de dominio.
- La fachada: `src/lib/events.ts`, `site.ts`, `pages.ts`, `faq.ts`, `legal.ts` y `photo.ts`, con sus dos fuentes.
  Sus firmas están en `.claude/skills/barullo-web-api/reference/contrato.md`; ábrelas también en el código.
- `src/lib/dates.ts`: todas las fechas en la zona del sitio. Ningún otro fichero importa `date-fns` ni usa métodos de
  `Date` que dependan de la zona. La lista de funciones está al final de este documento.
- `src/lib/seo.tsx`: las funciones de JSON-LD reciben `site`.
- `src/components/forms/Honeypot.tsx`: el campo trampa de los formularios.
- `src/app/actions.ts`, `src/app/api/revalidate/route.ts`, `src/app/error.tsx`, `src/app/global-error.tsx`.

Lo que **queda**, y es esta fase: las páginas y los componentes siguen importando `SITE`, `NAV`, `FOOTER_NAV`,
`FAQ_*` y `LEGAL_DOCS` de `src/content/`, llevan sus textos escritos a fuego y tratan las fotos como rutas sueltas.

## La regla de oro

**Lo que se ve no cambia.** Con el contenido local (sin `BARULLO_API_URL`), cada ruta tiene que dar exactamente el
mismo HTML visible que antes de empezar: mismos textos, mismas clases, misma maqueta, mismas imágenes, mismos
enlaces. La coordinadora tiene una foto de las 49 rutas hecha antes de tocar nada y va a comparar la tuya, texto a
texto e imagen a imagen. Con la API, lo mismo, salvo que las imágenes salen de `/uploads/` de la API.

## Cómo se convierte un fichero

1. **`SITE` → `getSite()`.** En un componente de servidor: `const site = await getSite();` y se usa igual
   (`site.email`, `site.address.street`…). Un componente de cliente no puede: su padre de servidor le pasa por
   propiedades justo lo que pinta. No pases el objeto `site` entero a un componente de cliente.
2. **Redes sociales.** Qué redes salen en cada sitio y en qué orden lo decide el diseño y se queda en código; la
   URL sale de `site.socials[red]`. Una red puede faltar (`socials` es parcial): ese elemento no se pinta.
3. **Metadatos.** `export const metadata` pasa a `export async function generateMetadata()` cuando use el sitio o
   la página. Cada valor que hoy está escrito pasa a ser la reserva del de la API:

   ```ts
   export async function generateMetadata(): Promise<Metadata> {
     const page = await getPage("club");
     return {
       title: page.seo.title ?? "El club",
       description: page.seo.description ?? "Barullo Club é unha festa…",
       alternates: { canonical: "/club" },
       openGraph: { title: page.seo.ogTitle ?? "El club · Barullo", url: "/club" },
     };
   }
   ```

   Si hoy la página no pone `openGraph.description` ni imagen, se añaden **solo** cuando la API las trae
   (`page.seo.ogDescription`, `page.seo.ogImage` → `images: [{ url, width, height, alt }]`). Lo que hoy no depende
   de la página (`robots`, `alternates`) no se toca.
4. **Textos de página.** Para saber qué textos de tu página gobierna la API, pide la página a la API de pruebas
   (`curl http://127.0.0.1:4010/api/v1/pages/club`) y míralo también en `backend/seed/data/pages.json`: todo texto
   de tu fichero que aparezca ahí (SEO, héroe, bloques y el grupo `secciones`) se lee de `getPage()` y deja el
   literal de hoy como reserva. Los que no aparecen ahí se quedan como están.
   - Campo suelto: `page.hero.title ?? "El club"`.
   - Encabezados de una sección: `const s = sectionOf(page, "valores");` y luego `s.eyebrow ?? "Lo que nos mueve"`,
     `s.title ?? "Cuatro ideas, una pista"`.
   - Grupo de bloques: `const items = blocksOf(page, "valores");` Si viene vacío, se usa la lista que la página
     lleva en código; si no, se convierte cada bloque a la forma que ya usa la maqueta.
   - Las constantes de la página **no se borran**: son la reserva.
   - Un texto que la API guarda ya resuelto y la web compone con datos del sitio («…de la sala en Vigo.»): la
     reserva se compone igual que hoy, con `site`.
   - Un texto con **maqueta dentro** (un salto de línea de diseño, una palabra resaltada): usa
     `customText(valor, reserva)` de `src/lib/pages.ts`. Devuelve `null` cuando la API no trae nada o trae el
     mismo texto que la reserva (comparado sin saltos ni espacios repetidos): entonces se pinta la maqueta de
     siempre. Si devuelve un texto, es que alguien lo ha cambiado: se pinta ese, liso.
   - Lo que lleva recuentos o datos vivos («84 fotos · 5 noches», «13 noches por delante») sigue en código.
5. **Iconos que vienen de la API** (`icon` de un bloque): es un texto libre. Si no es un nombre que el componente
   `Icon` conozca, se usa el icono de reserva de esa posición. Nunca se pasa sin comprobar.
6. **Enlaces que vienen de la API** (`href` de un bloque o de un menú): interno si empieza por `/` (`Link`),
   externo en otro caso (`<a>`), como ya hace `src/app/contacto/page.tsx`.
7. **Imágenes.** Un `Photo` trae `src`, `width`, `height`, `alt` y `focus`. Las medidas salen de él, no de
   `photoSize()` ni de `photo-sizes.json`; el encuadre, de `objectPosition(photo)` (`src/lib/photo.ts`), no de
   tablas por nombre. `src` se usa tal cual: puede ser `/media/…` o `http://…/uploads/…`.
8. **Noches.** En los listados no vienen `gallery` ni `photos`; para contar, `photoCount`. `getGalleryAlbums()`
   devuelve `Album`: `photos` (rutas, como siempre), `images` (las mismas, con medidas) y `cover`.
9. **JSON-LD.** `organizationJsonLd(site)`, `eventJsonLd(event, site)`, `breadcrumbJsonLd(trail, site)`,
   `itemListJsonLd(events, site)`. `faqJsonLd(items)` no cambia.
10. **Fechas.** Solo con las funciones de `src/lib/dates.ts`.
11. **Lo que devuelve la fachada no se modifica.** Cada lectura se comparte dentro de un mismo render (va envuelta
    en `cache` de React): llamar dos veces a `getSite()` o a `getPage("global")` no cuesta nada, y por eso mismo no
    se hace `sort()`, `reverse()`, `push()` ni `splice()` sobre lo recibido. Si hay que ordenar o recortar, sobre
    una copia (`[...lista]`, `slice()`, `filter()`).

## Lo que no se hace

- Importar `@/content/site`, `@/content/faq`, `@/content/legal` o los datos de `@/content/events` (el `import type`
  de `ClubEvent` sí vale). `@/content/{brand,heroes,travel,medals,ramas}` es diseño y se sigue importando.
- Importar `@/lib/api/…` o `@/lib/local/…`.
- Llamar a la fachada desde un componente de cliente.
- Tocar clases, orden del marcado o textos que no sean los del punto 4.
- Reescribir un fichero entero: cambios pequeños y exactos.

## Comprobar

- `cd /c/Users/User/barullo && npm run typecheck`: sin errores **en tus ficheros**. Mientras los cuatro agentes
  trabajáis habrá errores en ficheros de otros (una firma que uno cambia y otro todavía no usa): no los toques.
- `npx eslint <tus ficheros>`: nada nuevo (la línea base de `src` son 5 avisos `no-img-element`).
- Relee tu diff entero antes de informar, buscando un texto, una clase o un atributo cambiados sin querer.
- No arrancas `next dev` ni `next build`: la compilación y la comparación de las 49 rutas las hace la coordinadora.

La API de pruebas está en `http://127.0.0.1:4010`, con los datos de demostración. Solo lecturas; no la pares.

## Funciones de `src/lib/dates.ts`

Todas calculan en `SITE_TZ` (`Europe/Madrid`) y valen en servidor y en cliente. Cada una lleva su ejemplo en el
fichero.

- Formatos: `shortDate` («Sáb 15 nov»), `longDate`, `dayNumber`, `monthShort`, `weekdayShort`, `dotDate`
  («24.10»), `time` («23:59»), `monthYear`, `monthKey` («2026-11»), `middotDate` («24·10»), `middotDateYear`
  («24·10·25»), `weekdayDay` («sábado 15»), `dayKey` («2026-11-15»), `relativeLabel` (HOY / MAÑANA / fecha).
- Números: `dayOfMonth`, `weekdayIndex` (0 domingo … 6 sábado), `yearOf`, `daysInMonth`,
  `calendarDaysBetween(later, earlier)`.
- Comparar: `isSameDay`, `isToday`, `isSameMonth`, `isLive(start, end)`, `isValidDate`.
- Mover: `startOfSiteDay`, `endOfSiteDay`, `startOfSiteWeek` (empieza en lunes), `startOfSiteMonth`,
  `addSiteDays(d, n)`, `nextWeekday(d, día)`, `atSiteTime(d, horas, minutos)`, `siteDate(año, mes0, día)`.
- De texto a fecha: `monthFromKey("2026-11")`, `dayFromKey("2026-10-20")`; un texto que no vale da una fecha no
  válida (compruébalo con `isValidDate`).
