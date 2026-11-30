# Ficha web-2d: páginas de texto, FAQ, legales y formularios

Fase 2 de 3. Lee antes `backend/encargos/web-2-comun.md`: lo que dice vale para ti entero.

## Tus ficheros

| Fichero | Qué hay que hacer |
|---|---|
| `src/app/entradas/page.tsx` | Página `entradas`: SEO, héroe, grupo `pasos`, secciones. FAQ del grupo `entradas` |
| `src/app/eventos-privados/page.tsx` | Página `propon`: SEO, héroe, grupos `formatos`, `pasos` y `tipos`, secciones. FAQ del grupo `propon` |
| `src/app/contacto/page.tsx` | Página `contacto`: SEO, héroe, grupos `vias` y `asuntos`, sección. `SITE` → `getSite()` |
| `src/app/legal/[doc]/page.tsx` | `LEGAL_DOCS` → `getLegalDocs()` y `getLegalDoc()` |
| `src/components/forms/ContactForm.tsx`, `BookingForm.tsx` | Opciones por propiedades; campo trampa |
| `src/components/ui/Faq.tsx` | Solo si su tipo de entrada no encaja con `FaqItem[]` |
| `src/components/ui/Icon.tsx` | **Solo añadir** una función exportada que diga si un texto es un nombre de icono conocido |

**No tocas**: nada de `src/lib/`, `src/app/actions.ts`, `src/components/{layout,events,gallery,club,home}`, las
demás páginas.

## Órdenes

1. **Iconos**: en `src/components/ui/Icon.tsx`, sin tocar nada de lo que hay, añade
   `export function iconNameOr(name: string | null | undefined, fallback: IconName): IconName`, que devuelve
   `name` si es una clave de `SHAPES` y `fallback` si no. Úsala para todo `icon` que venga de un bloque.
2. **`entradas/page.tsx`**
   - `generateMetadata()` con la página `entradas`.
   - Héroe: antetítulo, título, texto alternativo (`page.hero.alt ?? "Tres pulseras…"`) y texto. La reserva del
     texto se compone con `site.city`, como hoy.
   - `pasos`: `icon`, `title` y `text` de cada bloque; sin bloques, `PASOS`. El icono de reserva de cada posición
     es el de `PASOS` en esa posición (y el primero si hay más bloques que pasos).
   - Secciones `a-la-venta` y `dudas` (títulos).
   - FAQ: `const faq = await getFaq("entradas")`. Si viene vacía, no se pinta la sección «Dudas» ni se emite el
     JSON-LD de FAQ.
3. **`eventos-privados/page.tsx`**: lo mismo con la página `propon`: SEO, héroe (con su `alt`), `formatos`
   (`icon`, `title`, `text`), `pasos` (`title`, `text`), `tipos` (el `title` de cada bloque es una opción del
   desplegable de `BookingForm`), secciones `como-funciona`, `cuentanos-tu-idea` (el texto termina con el correo
   de booking, que se sigue pintando aparte, como hoy, con `site.bookingEmail`) y `dudas`. FAQ del grupo `propon`,
   con la misma regla si viene vacía.
4. **`contacto/page.tsx`**
   - `generateMetadata()` con la página `contacto` (la descripción de reserva se compone con `site.city`).
   - `organizationJsonLd(site)`, `breadcrumbJsonLd(…, site)`.
   - `vias`: cada bloque trae `key`, `icon`, `title`, `text` y, a veces, `href` y `ctaLabel`. Si `href` viene
     vacío, el enlace y su texto salen del sitio según la `key`: `booking` → `mailto:` y `site.bookingEmail`;
     `general` → `mailto:` y `site.email`. Una vía sin `href` y con una `key` que no sea ninguna de esas dos no se
     pinta. Sin bloques, `VIAS` (compuesta con `site`).
   - Instagram (botón del héroe y la tarjeta «Lo más rápido»): con `site.socials.instagram`; si falta, no se
     pinta ninguno de los dos. El texto «@barulloclub en Instagram» se queda escrito.
   - Sección `o-dejanos-un-mensaje` (título y texto). Horario, dirección y teléfono, de `site`.
   - `asuntos`: el `title` de cada bloque es una opción del desplegable; se pasan a `ContactForm`.
5. **`ContactForm`**: recibe `asuntos: string[]`. La lista `ASUNTOS` de hoy se queda en la página como reserva
   (o en el formulario como valor por defecto de la propiedad: elige lo más simple). El valor inicial del
   desplegable es el primero de la lista. `<Honeypot />` dentro del `<form>`.
6. **`BookingForm`**: ya recibe `tipos`. Solo `<Honeypot />` dentro del `<form>`.
7. **`legal/[doc]/page.tsx`**: `generateStaticParams` con `getLegalDocs()`; el documento, con `getLegalDoc(doc)`
   (`null` → `notFound()`, como hoy); la lista de «otros documentos», de `getLegalDocs()`. La fecha de
   actualización es un día `AAAA-MM-DD`: la fase 1 ya dejó cómo pintarlo; no lo cambies.
8. **`Honeypot`** (`src/components/forms/Honeypot.tsx`, ya escrito, no es tuyo): va con posición absoluta fuera
   de la pantalla. Comprueba, leyendo las clases de cada formulario, que no desplaza nada ni puede crear una barra
   de desplazamiento horizontal.

## Criterios de aceptación

1. `grep -rn "@/content/site\|@/content/faq\|@/content/legal" src/app/entradas src/app/eventos-privados src/app/contacto src/app/legal src/components/forms` no encuentra nada.
2. Con el contenido local, el HTML visible de `/entradas`, `/eventos-privados`, `/contacto` y los cinco
   `/legal/<doc>` es el de antes. La única diferencia admitida: el campo `website` nuevo en los formularios.
3. Un `icon` desconocido en un bloque no rompe la página: sale el de reserva.
4. Con la API, quitar todas las preguntas de un grupo deja la página sin sección de dudas y sin JSON-LD de FAQ.
5. `npm run typecheck` sin errores en tus ficheros; `npx eslint` sobre ellos sin nada nuevo.

## En el informe, además

- Las propiedades nuevas de `ContactForm`.
- Cualquier texto de tus páginas que esté en la API (páginas `entradas`, `propon`, `contacto`) y que no hayas
  podido conectar, con el motivo.
- Si la página de legales de la API (`curl http://127.0.0.1:4010/api/v1/legal/creditos`) da algo distinto de lo
  que hoy pinta la web para ese documento, qué cambia.
