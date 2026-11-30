# Ficha web-2b: la agenda y las noches

Fase 2 de 3. Lee antes `backend/encargos/web-2-comun.md`: lo que dice vale para ti entero.

## Tus ficheros

| Fichero | Qué hay que hacer |
|---|---|
| `src/app/page.tsx` | Página `home`: SEO y los títulos de sus dos secciones. Las fotos del muro, con `Album` |
| `src/app/agenda/page.tsx` | Página `agenda`: SEO, héroe y secciones. `SITE` → `getSite()` |
| `src/app/agenda/[mes]/page.tsx` | `SITE` → `getSite()`. Sus textos llevan el mes y recuentos: se quedan en código |
| `src/app/eventos/[slug]/page.tsx` | `SITE` → `getSite()`; fotos de la noche como `Photo` |
| `src/app/eventos/[slug]/opengraph-image.tsx` | `SITE` → `getSite()`; el cartel puede ser una URL absoluta |
| `src/app/eventos/[slug]/ics/route.ts` | `SITE` → `getSite()` |
| `src/components/events/**` | Lo que haga falta para lo anterior (`PastNights` recibe `Album` y sus textos) |
| `src/components/home/MonthStrip.tsx`, `month-strip-data.ts`, `GalleryWall.tsx`, `GalleryStrip.tsx`, `AgendaPreview.tsx`, `EventTicker.tsx`, `TicketsRail.tsx` | Títulos de sección por propiedades; tipos `Album` |

**No tocas**: nada de `src/lib/`, `src/components/{layout,gallery,club,forms,ui}`, las demás páginas.

## Órdenes

1. **`src/app/page.tsx`**: `generateMetadata()` con la página `home` (el título de reserva se compone con
   `site.name`, como hoy). `itemListJsonLd(upcoming, site)`. Los títulos «Este mes» y «Noches pasadas» viven
   dentro de `MonthStrip` y `GalleryWall`, que son de cliente: la página los lee
   (`sectionOf(page, "este-mes").title ?? "Este mes"`, `"noches-pasadas"`) y se los pasa por una propiedad
   `title`. El reparto de fotos por turnos no cambia.
2. **`src/app/agenda/page.tsx`**: `generateMetadata()` con la página `agenda`, incluida la descripción para
   redes, que hoy sí está escrita (`page.seo.ogDescription ?? "Todos los conciertos…"`). Antetítulo del héroe:
   `page.hero.eyebrow ?? \`${site.city} · jueves a sábado\``; título: `page.hero.title ?? "Agenda"`. El texto del
   héroe lleva recuentos y la próxima noche: se queda en código. «Próxima noche» es el antetítulo de la sección
   `proxima-noche`. El párrafo de «No hay fechas publicadas» usa `site.socials.instagram`: si la red no está, se
   pinta la frase sin el enlace («No hay fechas publicadas ahora mismo.»).
3. **`PastNights`**: recibe `albums: Album[]`. Sus textos («Ya sonó» y su descripción) son la sección `ya-sono`
   de la página `agenda`: quien lo usa se los pasa por propiedades, con los de hoy como valor por defecto, para
   que siga valiendo en `/agenda/[mes]` sin más.
4. **`src/app/eventos/[slug]/page.tsx`**
   - `eventJsonLd(event, site)` y `breadcrumbJsonLd(…, site)`.
   - La galería de una noche pasada: `PhotoGrid` (lo cambia la ficha web-2c) pasa a recibir
     `photos: Photo[]`. Tú cambias la llamada: `event.photos` en lugar de `event.gallery`, y la condición, a
     `event.photos && event.photos.length > 0`. Mientras el otro agente no termine verás un error de tipos en esa
     línea: es esperado.
   - «Otras noches», «Line-up», «Así se vio» y los rótulos de la ficha no están en la API: se quedan.
5. **`opengraph-image.tsx` de la noche**: hoy `loadFlyer` lee el cartel del disco, de `public/`. Tiene que valer
   también para una URL absoluta (`http://` o `https://`), que se descarga con `fetch` con un tiempo máximo de
   5 s; si falla, se sigue sin cartel, como ya ocurre cuando no se encuentra el fichero. Una ruta que empieza por
   `/` se sigue leyendo de `public/`. No se descarga nada que no empiece por `http://`, `https://` o `/`.
6. **`ics/route.ts`**: `getSite()`. El contenido del `.ics` no cambia.
7. **Tipos**: donde un componente declare `{ event: ClubEvent; photos: string[] }[]`, usa `Album[]` de
   `@/lib/types`. Donde se use `photos[0] ?? event.flyer.src` como portada de una noche, usa `album.cover.src` si
   el componente recibe el álbum; no cambies qué foto sale.
8. **`month-strip-data.ts` y `MonthStrip.tsx`**: solo la propiedad `title`. Su lógica de fechas ya la dejó hecha
   la fase 1; no la toques.

## Criterios de aceptación

1. `grep -rn "@/content/site" src/app/page.tsx src/app/agenda src/app/eventos src/components/events src/components/home/MonthStrip.tsx src/components/home/GalleryWall.tsx` no encuentra nada.
2. Con el contenido local, el HTML visible de `/`, `/agenda`, `/agenda/<mes>`, `/eventos/<slug>` y el `.ics` es
   el de antes, sin ninguna diferencia.
3. Con la API, una noche pasada enseña sus fotos en la ficha con las medidas reales de cada una.
4. `npm run typecheck` sin errores en tus ficheros (salvo el de `PhotoGrid` mientras web-2c no haya terminado);
   `npx eslint` sobre ellos sin nada nuevo.

## En el informe, además

- Las propiedades nuevas de cada componente (nombre, tipo, valor por defecto).
- Cómo queda `loadFlyer` y qué has comprobado de él.
