# Ficha web-2c: la galería y el club

Fase 2 de 3. Lee antes `backend/encargos/web-2-comun.md`: lo que dice vale para ti entero.

## Tus ficheros

| Fichero | Qué hay que hacer |
|---|---|
| `src/app/galeria/page.tsx` | Página `galeria`: SEO, héroe y secciones. Fotos con `Album`. Portadas con `album.cover`. `SITE` → `getSite()` |
| `src/app/galeria/[slug]/page.tsx` | Fotos con `Album`; `SITE` para el componente de cliente |
| `src/components/gallery/**` | `PhotoGrid` y `LiveMosaic` dejan de depender de `photo-sizes.json` y de `SITE` |
| `src/app/club/page.tsx` | Página `club`: SEO, héroe, secciones y los grupos `frase`, `valores`, `carrete`, `manifiesto` y `puentes` |
| `src/components/club/NightReel.tsx` | Solo si hace falta para el encuadre |

**No tocas**: nada de `src/lib/` (tampoco `photo-size.ts`: lo sigue usando la fuente local),
`src/components/{layout,events,home,forms,ui}`, las demás páginas.

## Órdenes

1. **`PhotoGrid`**: firma nueva, `PhotoGrid({ photos, title }: { photos: Photo[]; title: string })`. Las medidas
   de cada foto salen de `photo.width` y `photo.height`; desaparece el `import` de `photo-sizes.json` (así ese
   JSON deja de viajar al navegador). Los textos alternativos siguen calculándose como hoy. La ficha web-2b
   cambia la llamada desde `src/app/eventos/[slug]/page.tsx`.
2. **`galeria/page.tsx`**
   - `generateMetadata()` con la página `galeria`.
   - Héroe: el antetítulo lleva recuentos y se queda en código; `title` y `lead` vienen de la página, con los de
     hoy como reserva.
   - La tabla `COVERS` **desaparece** de este fichero: la portada de cada noche es `album.cover.src` y su
     encuadre, `objectPosition(album.cover)`. La tira de cuatro fotos de la derecha sigue quitando la portada
     comparando `src`.
   - El muro: `w` y `h` de cada foto, de `album.images[i]`; ya no se llama a `photoSize()`.
   - Secciones `indice-de-noches`, `todas-las-fotos` y `sales-en-alguna` (antetítulo, título y texto).
   - Instagram: si `site.socials.instagram` falta, no se pinta el botón del bloque «¿Sales en alguna?».
3. **`galeria/[slug]/page.tsx`**: `LiveMosaic` recibe las fotos con las medidas de `album.images`. La imagen
   para redes de `generateMetadata` es la primera foto del álbum, como hoy.
4. **`LiveMosaic`** (cliente): deja de importar `SITE`; recibe la URL de Instagram por una propiedad opcional y, si
   no llega, no pinta ese enlace. `savePhoto` no cambia (las fotos de la API llegan con permiso para descargarse
   desde otro origen).
5. **`club/page.tsx`**
   - `generateMetadata()` con la página `club`.
   - Héroe: antetítulo, título y texto; el texto es en gallego: `lang={page.hero.leadLang ?? "gl"}`.
   - `frase`: el bloque trae el texto con la palabra destacada entre asteriscos
     (`Música feita para conectar coa *pista*.`) y su idioma. De ahí salen `text` (sin asteriscos) y `accent` (las
     palabras marcadas) de `ScrubText`, y el `lang` del contenedor. Sin bloque, lo de hoy.
   - `valores`: `title` y `text` de cada bloque. `VALUE_LOOK` es diseño y se queda; se sigue aplicando por
     posición, con el módulo que ya tiene.
   - `carrete`: de cada bloque, `media.src`, `media.alt`, `title` como pie de foto y `objectPosition(media)` como
     encuadre. Un bloque sin imagen se salta. Sin bloques, `REEL`.
   - `manifiesto`: `paragraphs` del primer bloque y su `lang`. Sin bloque, `MANIFESTO`. El comentario que pide no
     traducirlo ni reescribirlo se conserva.
   - `puentes`: `title`, `href` e imagen (`media.src` y `objectPosition(media)`) de cada bloque; el texto de cada
     tarjeta lleva recuentos y sigue en código, emparejado por `href` (`/agenda` y `/galeria`). Un bloque con un
     `href` que no sea ninguno de los dos se pinta sin texto.
   - Secciones `del-manifiesto`, `valores`, `carrete`, `manifiesto` y `puentes`.
   - `organizationJsonLd(site)` y `breadcrumbJsonLd(…, site)`.
6. **Encuadres**: hoy `REEL`, `COVERS` y las tarjetas escriben `pos: "42% 50%"`. Con una imagen de la API el
   encuadre es `objectPosition(media)`. En las listas de reserva, que siguen en código, `pos` se queda como está.
   Ojo con la diferencia entre «sin encuadre» (hoy no se pone `style`) y un foco `50/50`: con el contenido local
   el HTML tiene que salir idéntico al de antes, así que la portada de una noche que hoy no lleva `style` no
   puede empezar a llevarlo. Mira qué devuelve `objectPosition` y cómo construye la fuente local las portadas
   antes de decidir cómo lo pintas; si no se puede cumplir sin tocar `src/lib/`, dilo en el informe.

## Criterios de aceptación

1. `grep -rn "photo-sizes.json\|photoSize\|@/content/site" src/app/galeria src/app/club src/components/gallery src/components/club` no encuentra nada.
2. Con el contenido local, el HTML visible de `/galeria`, `/galeria/<slug>` y `/club` es el de antes, sin ninguna
   diferencia (mismas fotos, en el mismo orden, con el mismo encuadre).
3. Con la API, las portadas, el carrete y las tarjetas salen con el encuadre que traen sus imágenes.
4. `npm run typecheck` sin errores en tus ficheros; `npx eslint` sobre ellos sin nada nuevo.

## En el informe, además

- Las propiedades nuevas o cambiadas de cada componente.
- Cómo has resuelto el punto 6, con un ejemplo de portada con encuadre y otra sin él.
- Cómo se saca la palabra destacada de la frase, con dos ejemplos (una y dos palabras marcadas).
