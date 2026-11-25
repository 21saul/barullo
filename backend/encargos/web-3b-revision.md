# Ficha web-3b: correcciones de la revisión de código

Fase 3 (correcciones de la revisión de código). Trabaja a la vez que tú otro agente, en el boletín
(`src/app/actions.ts`, `src/components/home/Newsletter.tsx`, `NewsletterForm.tsx`), y la coordinadora en
`src/lib/seo.tsx`, `src/app/eventos/[slug]/ics/route.ts` y `next.config.ts`. No toques esos ficheros.

## Antes de escribir

1. De la skill `barullo-web-api`: `SKILL.md`, `reference/contrato.md` y `reference/encargo.md` (protocolo e
   informe). `backend/encargos/web-2-comun.md` sigue valiendo: lo que se ve no cambia.
2. `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/generate-metadata.md` (cómo se combinan los
   metadatos de un segmento con los de su padre: no se mezclan campo a campo) y
   `01-app/03-api-reference/03-file-conventions/01-metadata/sitemap.md`.
3. Enteros, los ficheros que vayas a tocar.

Hay una API de pruebas en `http://127.0.0.1:4010` (solo lecturas, no la pares).

## Los cuatro arreglos

### A. El sitemap sale de la API

**Fallo.** `src/app/sitemap.ts` lleva cuatro textos legales escritos a mano (falta uno y, si en el panel se borra o
se renombra otro, anunciará una dirección que da 404) y pone `lastModified: ahora` a todo en cada regeneración. La
API da para esto `GET /events/slugs`, con `updatedAt` e `isPast` de cada noche (`backend/plan.md` §6.1).

**Arreglo.**
- Fachada nueva en `src/lib/events.ts`:
  `export const getEventIndex: () => Promise<{ slug: string; updatedAt: Date | null; isPast: boolean }[]>`,
  envuelta en `cache` como las demás. Con la API, de `/events/slugs`. Con el contenido local, de `EVENTS`, con
  `updatedAt: null` e `isPast` calculado con el reloj como hace `pastEvents`. `getAllEventSlugs()` se queda y
  puede apoyarse en ella.
- `sitemap.ts`: las noches salen de `getEventIndex()` (prioridad y frecuencia de cada una, las mismas que hoy tiene
  según sea próxima o pasada; `lastModified` es `updatedAt` y, si es `null`, lo de hoy). Los legales salen de
  `getLegalDocs()`, con su `updated` como fecha (`dayFromKey` de `src/lib/dates.ts`). Meses y álbumes, como están.
  **No cambian** las direcciones que salen con el contenido local, ni su orden, ni sus prioridades, salvo que
  ahora aparece `/legal/creditos` si antes no estaba (dilo en el informe).
- Añade `getEventIndex` al contrato: no es tuyo, pídelo en el informe con la firma exacta.

### B. El usuario de Instagram

**Fallo.** `src/app/galeria/page.tsx` saca el usuario con `instagram.split("/").pop()`: con una dirección que
acabe en `/` o lleve parámetros (`…/barulloclub/`, `…/barulloclub?igsh=abc`), que es lo que pega la gente desde la
aplicación, el botón dice «@» o «@barulloclub?igsh=abc». Y `src/app/contacto/page.tsx` y
`src/components/gallery/LiveMosaic.tsx` llevan «@barulloclub» escrito a mano junto a un enlace que ahora viene de
los ajustes: si el club cambia de cuenta, enseñan la vieja.

**Arreglo.**
- `src/lib/social.ts` (nuevo, sin `server-only`: lo usan componentes de cliente):
  `export function instagramHandle(url: string | undefined): string | null`. Devuelve `"@usuario"` a partir del
  primer tramo de la ruta de la dirección (sin `@` delante, sin barra final, sin parámetros ni ancla); `null` si
  no hay dirección, no es una URL o no tiene usuario.
- Los tres sitios pintan `instagramHandle(…) ?? "@barulloclub"`. `LiveMosaic` es de cliente: recibe la dirección
  por su propiedad `instagram` y calcula el usuario con la función, que es pura.
- Con el contenido local sale «@barulloclub» en los tres, como hoy.

### C. Open Graph de la portada y de `/links`

**Fallo.** Next no mezcla `openGraph` campo a campo: el de una página **sustituye entero** al del armazón. La
portada (`src/app/page.tsx`) y `/links` (`src/app/links/page.tsx`) hoy no ponen `openGraph` y heredan el del
armazón; con el cambio, si en el panel se rellena solo un campo (el título para redes), emiten `{ title }` y se
pierden la descripción, el nombre del sitio, el idioma, el tipo y la dirección.

**Arreglo.**
- `src/lib/metadata.ts` (nuevo, sin `server-only`):
  `export function siteOpenGraph(site: Site): NonNullable<Metadata["openGraph"]>`, que devuelve exactamente el
  objeto que hoy escribe `src/app/layout.tsx` (`type`, `locale`, `url`, `siteName`, `title`, `description`).
- `layout.tsx` lo usa (mismo resultado que ahora).
- La portada y `/links`: si la API no trae ni título, ni descripción, ni imagen para redes, siguen **sin**
  `openGraph`, como hoy. Si trae alguno, emiten `{ ...siteOpenGraph(site), …lo que traiga }`.
- Las demás páginas no se tocan: ya ponían su `openGraph` antes de este trabajo.

### D. El cartel en la imagen para redes

**Fallo.** `loadFlyer` de `src/app/eventos/[slug]/opengraph-image.tsx` mete el cartel de la API como `data:` sea
del formato y del tamaño que sea. El backend guarda los carteles en su formato de origen (JPEG, PNG, WebP o AVIF)
y el generador de la imagen (Satori y resvg) solo garantiza JPEG y PNG: con un AVIF o un WebP puede lanzar al
pintar, fuera del `try/catch` de `loadFlyer`, y la ruta daría un 500. Tampoco hay tope de tamaño.

**Arreglo.**
- Un cartel remoto solo se usa si su `content-type` es `image/jpeg` o `image/png` y pesa 4 MB como mucho (míralo
  en `content-length` si viene y, en todo caso, en los bytes leídos). Si no, la imagen se genera **sin cartel**,
  igual que cuando hoy no se encuentra el fichero.
- La constante del tope, con nombre y al principio del fichero.
- El camino de `public/` no cambia.

## Ficheros

`src/lib/events.ts` (solo añadir `getEventIndex` y, si quieres, apoyar en ella `getAllEventSlugs`),
`src/lib/api/source.ts`, `src/lib/local/events.ts`, `src/lib/social.ts` (nuevo), `src/lib/metadata.ts` (nuevo),
`src/app/sitemap.ts`, `src/app/layout.tsx` (solo `openGraph`), `src/app/page.tsx`, `src/app/links/page.tsx`,
`src/app/galeria/page.tsx`, `src/app/contacto/page.tsx`, `src/components/gallery/LiveMosaic.tsx` y
`src/app/eventos/[slug]/opengraph-image.tsx`.

En `src/lib/events.ts` hay una comprobación nueva al principio de `getEventBySlug` (forma del slug y nombres
reservados): es de la coordinadora, no la toques.

## Criterios de aceptación

1. Con el contenido local, el HTML visible de todas las páginas es el de antes; el sitemap tiene las mismas
   direcciones (más `/legal/creditos` si no estaba).
2. `instagramHandle` da `"@barulloclub"` para `https://instagram.com/barulloclub`,
   `https://www.instagram.com/barulloclub/`, `https://instagram.com/barulloclub?igsh=abc` y
   `https://instagram.com/@barulloclub`; y `null` para `undefined`, `""`, `"no es una url"` y
   `https://instagram.com/`. Compruébalo ejecutando la función (Node 23.6 ejecuta el `.ts` directamente desde un
   guion en la carpeta temporal del sistema) y pega la salida en el informe.
3. Con la API y solo el título para redes relleno en la portada, sus metadatos conservan descripción, nombre del
   sitio, idioma, tipo y dirección (razónalo sobre el código: no puedes escribir en la API de pruebas).
4. Un cartel `image/avif`, `image/webp` o de más de 4 MB no llega nunca al generador de la imagen.
5. `npm run typecheck` sin errores en tus ficheros; `npx eslint` sobre ellos sin nada nuevo.

## En el informe, además

- La firma de `getEventIndex` y qué devuelve cada fuente.
- La salida de la comprobación del criterio 2.
- Qué direcciones del sitemap cambian, si alguna.
