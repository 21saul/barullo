# Ficha web-2a: el armazón y lo que cuelga del sitio

Fase 2 de 3. Lee antes `backend/encargos/web-2-comun.md`: lo que dice vale para ti entero.

## Tus ficheros

| Fichero | Qué hay que hacer |
|---|---|
| `src/app/layout.tsx` | `metadata` → `generateMetadata()` con `getSite()`. El armazón pasa a ser asíncrono, lee `site` y la página `global`, y da a la cabecera sus datos |
| `src/components/layout/Header.tsx` | Es de cliente: deja de importar `NAV` y `SITE` y recibe por propiedades el menú, las redes y la frase del menú móvil |
| `src/components/layout/Footer.tsx` | `SITE` y `FOOTER_NAV` → `getSite()` |
| `src/components/home/Newsletter.tsx` | Título y texto del bloque `newsletter` de la página `global`; campo trampa en los dos formularios |
| `src/components/home/ProposeCta.tsx` | Título y texto del bloque `propon-cta` de la página `global` |
| `src/components/home/HeroRiad.tsx` | `SITE` → `getSite()` |
| `src/app/not-found.tsx` | Página `not-found`: título de pestaña, titular y texto |
| `src/app/links/page.tsx` | Página `links` (SEO), `ENLACES` → `site.nav.links`, redes y datos del sitio |
| `src/app/robots.ts`, `src/app/sitemap.ts`, `src/app/opengraph-image.tsx` | `SITE` → `getSite()` |

Si al leerlos ves que otro componente de `src/components/home/` que no esté en la ficha web-2b (`MonthStrip`,
`month-strip-data`, `AgendaPreview`, `EventTicker`, `TicketsRail`, `GalleryWall`, `GalleryStrip` son de web-2b)
importa `SITE`, también es tuyo: dilo en el informe.

**No tocas**: nada de `src/lib/`, las demás páginas de `src/app/`, `src/components/{events,gallery,club,forms,ui}`.

## Órdenes

1. **`layout.tsx`**
   - `generateMetadata()` devuelve lo mismo que el `metadata` de hoy, cambiando cada `SITE.x` por `site.x`. Las
     palabras clave, `category`, `robots` y `twitter` se quedan como están. El «Vigo» de la plantilla del título se
     queda escrito, como hoy.
   - `viewport` no cambia.
   - `<JsonLd data={organizationJsonLd(site)} />`.
   - A `<Header>` le pasa: `nav={site.nav.header}`; las redes ya resueltas (las cuatro que hoy pinta la cabecera,
     en su orden, con etiqueta e icono, quitando la que no esté en `site.socials`); y la frase del menú móvil:
     `sectionOf(global, "menu-movil").text ?? \`Jueves a sábado, de 23:59 al cierre. Solo mayores de ${site.minAge}.\``.
   - Los comentarios del fichero se conservan.
2. **`Header.tsx`**: sigue siendo de cliente y con el mismo marcado. Tipos de sus propiedades, exportados desde el
   propio fichero. `NavLink` se importa como tipo de `@/lib/types`.
3. **`Footer.tsx`**: componente de servidor asíncrono. `SOCIALS`, `INFO` y `LEGAL`, que hoy son constantes del
   módulo, pasan a calcularse dentro con `site`. `LEGAL` es `site.nav["footer-legal"]` tal cual: el enlace a los
   créditos ya viene dentro, no se añade a mano. Las piezas internas que hoy leen esas constantes (`InfoItem`,
   `SocialLink`, `LegalLinks`, `Copyright`…) reciben lo que necesiten por propiedades.
4. **`Newsletter.tsx`** y **`ProposeCta.tsx`**: componentes de servidor asíncronos que leen
   `getPage("global")` y toman el primer bloque de su grupo. Los dos títulos tienen maqueta dentro (saltos de
   línea): `customText()` (ver lo común, punto 4). En `Newsletter`, `<Honeypot />`
   (`src/components/forms/Honeypot.tsx`) dentro de cada uno de los dos `<form>`. Va con posición absoluta fuera
   de la pantalla: comprueba, leyendo las clases de sus contenedores, que no desplaza nada ni puede crear una
   barra de desplazamiento horizontal.
5. **`HeroRiad.tsx`**: lee `site` donde hoy usa `SITE.name` y `SITE.tagline`. Si es un componente de servidor,
   `await getSite()` dentro; si resultara ser de cliente, lo recibe de su padre (`Hero.tsx`, que entonces también
   es tuyo).
6. **`not-found.tsx`**: `generateMetadata()` con `page.seo.title ?? "Página no encontrada"` y el `robots` de hoy;
   titular `page.hero.title ?? …` y texto `page.hero.lead ?? …`. El «404» y los botones no cambian.
7. **`links/page.tsx`**: `generateMetadata()` con la página `links` (la descripción de reserva se compone con
   `site.name`, como hoy). La lista de enlaces sale de `site.nav.links` (`href`, `label`, `description`). `REDES`:
   las cinco de hoy, en su orden, con la URL de `site.socials` y saltando la que falte. La imagen del próximo
   evento usa `next.flyer` tal cual.
8. **`robots.ts`, `sitemap.ts`**: funciones asíncronas con `getSite()`. En `sitemap.ts` no cambies qué rutas
   salen ni sus prioridades.
9. **`opengraph-image.tsx`** (el de la raíz): `export const alt` es hoy una constante calculada con `SITE`. Mira
   en `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/01-metadata/opengraph-image.md`
   cómo se da un texto alternativo que depende de datos en esta versión y hazlo así; si la única forma es una
   constante, deja el texto escrito y dilo en el informe.

## Criterios de aceptación

1. `grep -rn "@/content/site" src/app/layout.tsx src/components/layout src/components/home src/app/not-found.tsx src/app/links src/app/robots.ts src/app/sitemap.ts src/app/opengraph-image.tsx` no encuentra nada.
2. `Header.tsx` no importa nada de `@/lib/` salvo tipos y `utils`.
3. Con el contenido local, el HTML visible de cabecera, pie, boletín, «Propón tu noche», 404, `/links`,
   `/robots.txt` y `/sitemap.xml` es el de antes. La única diferencia admitida: el campo `website` nuevo en los
   dos formularios del boletín.
4. Si en la API se desactiva una red, desaparece de cabecera, pie y `/links` sin dejar hueco ni enlace vacío.
5. `npm run typecheck` sin errores en tus ficheros; `npx eslint` sobre ellos sin nada nuevo.

## En el informe, además

- Las propiedades nuevas de `Header` (nombre y tipo).
- Cómo has resuelto el `alt` de la imagen OG.
- Cualquier texto de tus ficheros que esté en la página `global`, `links` o `not-found` de la API y que no hayas
  podido conectar, con el motivo.
