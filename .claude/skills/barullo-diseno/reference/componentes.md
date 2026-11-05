# Componentes: catálogo y patrones

Todo lo que ya existe, con su ruta, para no dibujar dos veces lo mismo. Antes de crear un componente nuevo: ¿lo hace
alguno de estos con una prop más? Los nuevos se nombran en español en el código solo si son de dominio (`EventRow`,
`MonthRuler` son nombres en inglés por convención del repo; los textos siempre en español).

## Capa de página (`src/components/layout`, `src/components/ui`)

| Pieza | Fichero | Qué es y reglas |
|---|---|---|
| `Header` | `layout/Header.tsx` | Fija, maciza (`bg-void`), 64 px: wordmark · nav (lg) · «Entradas» rojo · menú. Filete `rule` al hacer scroll. Menú móvil a pantalla completa con Anton gigante y cierre con Escape |
| `EventTicker` + `Marquee` | `home/EventTicker.tsx`, `ui/Marquee.tsx` | **Retirada de la web el 05-11-2026** (ya no se monta en el layout; el componente sigue en el repo). Era la cinta roja bajo la cabecera: `data` fecha + `wide` título, separador `//`, 30 s, copia `aria-hidden inert` |
| `Footer` | `layout/Footer.tsx` | Bloque `rounded-lg bg-coal ring-1 ring-rule`: boletín rojo, sellos, acceso y correo, redes, legal. Dos maquetas (móvil / `lg`) sin JS |
| `Section` | `ui/Section.tsx` | `px-4 sm:px-8 py-12 md:py-20` + contenedor. Acepta `id` para anclas |
| `SectionHeading` | `ui/Section.tsx` | Eyebrow opcional, título Anton (`as` h1/h2), acción a la derecha con plato, filete `rule` debajo, descripción opcional |
| `SectionAction` | `ui/Section.tsx` | Enlace ancho de contorno con plato rojo, `min-h-14`, para el final de un bloque en móvil |
| `PageHero` + `HeroLink` | `ui/PageHero.tsx` | Héroe interior: `backdrop` (vídeo con dos másteres) o `scene` (DOM); texto abajo-izquierda; velos; `titleClassName` para cambiar el tamaño del H1 |
| `HeroVideo` | `ui/HeroVideo.tsx` | Póster en `<picture>` por proporción de pantalla, vídeo diferido (`requestIdleCallback`), respeta `saveData`/2g/reduced-motion, botón de pausa `size-11` |
| `Button` / `ButtonLink` | `ui/Button.tsx` | Variantes `primary` `chrome` `outline` `ghost` `danger`; tamaños `sm` `md` `lg`; `external` abre en pestaña nueva |
| `Icon` | `ui/Icon.tsx` | Lucide a trazo, `size` y `weight`; `title` lo hace accesible. Generado: no editar a mano |
| `BrandIcon` | `ui/BrandIcon.tsx` | Instagram, TikTok, SoundCloud, Spotify (macizos) |
| `Breadcrumbs` / `BackLink` | `ui/Breadcrumbs.tsx` | Migas con `ChevronRight` 12; última sin enlace. Volver = enlace a ruta concreta, nunca `history.back()` |
| `Field` / `TextArea` / `Select` | `ui/Field.tsx` | Control `min-h-13 rounded-md border-rule bg-slate`, etiqueta encima, pista/error debajo (`role="alert"`), flecha propia en el select |
| `Faq` | `ui/Faq.tsx` | `<details>` nativo en `card`, «+» rojo que gira 45° |
| `Carousel` | `ui/Carousel.tsx` | Embla con `slideClassName`; región con `aria-roledescription="carrusel"` |
| `Grain` / `InkFilter` | `ui/Grain.tsx`, `ui/InkFilter.tsx` | Grano fijo al 3 % y defs de los filtros de tinta; van montados en el layout raíz |

## Marca (`src/components/brand`)

| Pieza | Uso |
|---|---|
| `KufiWordmark` (+ `layout/Wordmark`) | El wordmark cúfico «barullo» en `currentColor`; en cabecera a 34 px; firma en la esquina del muro de fotos |
| `Emblem` | La chapa: octograma + pseudo-cúfico. Nunca por debajo de 40 px. `disc` rellena el interior |
| `Stamp` | Sello redondo de adorno (scallop / disc / ring) con texto que da la vuelta; siempre decorativo |
| `SelloMedalla` | Tampón animado al enviar un formulario (`sello-golpe`) |
| `RandomMedal` | Una medalla distinta en cada recarga (panel «Propón tu noche») |

## Agenda y noches (`src/components/events`)

| Pieza | Uso |
|---|---|
| `EventRow` / `EventList` | La fila de noche y la lista con cabeceras de mes pegajosas (`byMonth`), `data-night`/`data-rama`/`data-free` para los filtros |
| `MonthRuler` | Regla del mes en la cabecera: un tick por día, jueves a sábado más largos, punto rojo en cada noche, hoy marcado; cada noche enlaza a su fila (`#noche-<slug>`) |
| `AgendaFilters` | Chips de rama (combinables) y «Gratis»; esconde filas y meses con `hidden` y actualiza contadores. Recibe los meses ya pintados |
| `MonthNav` | Píldoras de mes como enlaces a `/agenda/[mes]` + «Todo» |
| `NextNightCard` | La próxima noche en grande, con forma de entrada (cartel · sello · datos · troquel · precio + calendario + Entradas) |
| `EventTicket` / `home/MonthStrip` | Tarjeta-entrada de carrusel (4:5 o cuadrada) |
| `TicketButton` | El botón de compra de la ficha con sus estados (agotado, cancelado, próximamente, lista) |
| `StatusBadge` / `RamaTag` | Etiquetas de estado y de rama |
| `PastNights` | «Ya sonó»: azulejos de las últimas noches con fotos |
| `DepartureBoard` / `AgendaScene` | Pantalla de salidas tipo Solari (escena DOM alternativa para un héroe) |

## Home (`src/components/home`)

`HeroRiad` (render + puntos + vida), `MonthStrip` (entradas que se deslizan + regla de 30 días con pase automático),
`GalleryWall` (muro de fotos en escorzo que corre solo), `ProposeCta` (panel con medalla), `Newsletter` (banda roja del
pie). Las versiones anteriores (`BrandHero`, `HeroFlash`, `TicketsRail`, `AgendaPreview`, `GalleryStrip`, `QuickLinks`)
siguen en el código como referencia, no se usan.

## Patrones que se repiten (cópialos tal cual)

**Enlace estirado + acción hermana.** La tarjeta o fila entera lleva a la ficha; el botón de entradas va encima y a otro
sitio. Son dos enlaces hermanos, nunca anidados:

```tsx
<article className="group relative ...">
  <h3 className="wide ..."><Link href={`/eventos/${slug}`} className="after:absolute after:inset-0 after:content-['']">{title}</Link></h3>
  <a href={ticketUrl} target="_blank" rel="noopener noreferrer" className="relative z-10 inline-flex h-10 items-center gap-1.5 rounded-pill bg-acid px-4 text-sm font-black text-void hover:bg-milk">Entradas <span className="font-bold text-void/70">· 15 €</span></a>
</article>
```

**Troquel** (la línea de puntos con las dos muescas, entre el cartel y la matriz de una entrada):

```tsx
<div className="relative h-0" aria-hidden="true">
  <span className="absolute -left-2.5 -top-2.5 size-5 rounded-full bg-void ring-1 ring-rule" />
  <span className="absolute -right-2.5 -top-2.5 size-5 rounded-full bg-void ring-1 ring-rule" />
  <span className="absolute inset-x-4 top-0 border-t-2 border-dotted border-edge" />
</div>
```

Entre filas de una lista, el troquel es `divide-y-2 divide-dotted divide-rule` en el `<ul>`.

**Plato con flecha** (el CTA con el disco al final):

```tsx
<Link href="/eventos-privados" className="group inline-flex min-h-14 items-center gap-3 rounded-pill bg-acid pl-6 pr-2 text-lg font-black text-void transition-colors hover:bg-milk">
  Propón tu noche
  <span className="flex size-10 items-center justify-center rounded-full bg-void text-milk transition-transform group-hover:rotate-45"><Icon name="ArrowUpRight" size={20} /></span>
</Link>
```

**Sello de fecha sobre cartel** (abajo-izquierda, siempre en el mismo sitio; rojo si es hoy):

```tsx
<div className={cn("absolute bottom-3 left-3 rounded-sm px-3 py-2 text-center backdrop-blur", today ? "bg-acid text-void" : "bg-void/85 text-milk")}>
  <p className={cn("text-[11px] font-extrabold uppercase leading-none", today ? "text-void" : "text-ash")}>{today ? "Hoy" : weekdayShort(date)}</p>
  <p className="wide mt-1 text-[2rem] leading-none">{date.getDate()}</p>
</div>
```

**Bloque de fecha** (escritorio, en la fila): `hidden h-24 flex-col items-center justify-center gap-1 rounded-sm ring-1
sm:flex` + `bg-coal ring-rule` (o `bg-acid text-void ring-acid` si es hoy): día de la semana 11 px · cifra Anton 2,625
rem · mes 11 px.

**Dato con icono** (`<dl>` con `<dt class="sr-only">`): `inline-flex items-center gap-1` + `Icon` 13–14 + texto.

**Cristal** sobre imagen: `bg-void/40 backdrop-blur-md border border-milk/25` (enlace), `bg-void/85 backdrop-blur`
(sello, etiqueta), `bg-slate/80 backdrop-blur` (chip de rama sobre cartel).

**Cabecera pegajosa dentro de una lista**: `sticky top-16 z-10 border-b border-rule bg-void/90 backdrop-blur`.

**Filtros sin re-render**: la lista viaja en el HTML con `data-*`; el cliente pone `hidden` y toca `textContent` de los
contadores (`[data-month-count]`). Así la agenda entera está en el HTML para Google y para quien entra sin JS.

**Barra de datos** (`databar`): celdas a ancho completo separadas por filete, para carteles y fichas.

**Pase automático**: 5 s por elemento, se detiene 7 s al tocar, se para con el ratón encima, solo corre cuando el bloque
se ve (`IntersectionObserver` al 35 %) y nunca con `prefers-reduced-motion`.

## Piezas con scroll (GSAP, 05-11-2026: rediseño de club y galería)

| Pieza | Ruta | Qué hace |
|---|---|---|
| `ScrubText` | `fx/ScrubText.tsx` | Frase enorme que se enciende palabra a palabra con el scroll (arrastre). `accent` = palabras en rojo. Lector de pantalla: la frase entera una vez |
| `SpinOnScroll` | `fx/SpinOnScroll.tsx` | Gira lo que envuelve (una medalla) un tercio de vuelta mientras cruza la pantalla, con paralaje opcional (`lift`) |
| `StackDeck` | `fx/StackDeck.tsx` | Baraja de cartas `sticky` (funciona sin JS) que se apilan; con movimiento, la de abajo encoge y se apaga (`data-card`, `data-card-veil`) |
| `NightReel` | `club/NightReel.tsx` | Carrete de fotos 4:5 con pie en Anton: tira con scroll-snap en móvil, fijada y en horizontal con el scroll en `lg` |
| `PhotoWall` | `gallery/PhotoWall.tsx` | Todas las fotos en columnas, chips por noche (`aria-pressed`), «Ver más» de 24 en 24 y PhotoSwipe |
| Medallas | `content/medals.ts` | `medalSrc(nombre)` y `medalForNight(i)`: una medalla fija por noche (índice de la galería y cabecera del álbum) |

Las fotos de `public/media/fotos` llevan el logo grabado (marca de agua, `scripts/marca-agua.cjs`; originales en
`media-originales/fotos`). No se pinta otra firma encima en la web ni al guardar.
