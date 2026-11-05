# Páginas: recetas por tipo y la especificación de la agenda

Toda página interior sigue el mismo orden: **héroe → bloque objetivo → cuerpo → puente**. Lo que cambia es el motivo
del héroe y el bloque objetivo. La home es la excepción: héroe a sangre sin texto (el riad) → Tira del mes → Noches
pasadas → Propón tu noche.

## Receta: página de listado (la agenda)

Objetivo: que quien llega desde Instagram vea en segundos **cuándo** hay noche, **quién** pincha y **compre**.

1. **Héroe «La cabina»** (`PageHero` con `StillHero`): el render de la cabina del riad bajo el neón, a sangre; eyebrow
   «Vigo · jueves a sábado», H1 «Agenda», lead con el número de noches y la próxima («10 noches por delante. La próxima,
   el viernes 30: Héctor Oaks.»), enlaces «Ver las noches» (rojo, ancla a `#noches`) y «Cómo funcionan las entradas».
2. **Próxima noche** (`NextNightCard`) con su kicker de pulso. Es el bloque objetivo: tiene el botón de entradas.
3. **Lista** (`Section#noches`): barra «Filtrar» (icono + contador vivo), píldoras de mes (enlaces), chips de rama y
   «Gratis»; filete; secciones de mes con cabecera pegajosa (mes · n noches · regla del mes) y filas con troquel.
4. **Ya sonó** (`PastNights`): azulejos de las últimas noches → galería. Puente a la galería.

### La fila (`EventRow`), anatomía definitiva

Móvil (< 640):
- Rejilla `grid-cols-[5.75rem_minmax(0,1fr)] gap-3.5 py-3.5`.
- Cartel 5,75 × 7,25 rem `rounded-sm` con el sello de fecha abajo-izquierda (rojo si es hoy).
- Columna de texto: línea de rama (+ estado, + «Este finde» si toca) → título Anton 1,3125 rem (dos líneas máx.) →
  line-up con icono (dos líneas máx.) → metadatos (hora · sala · precio) → **acción**: precio en `data` a la
  izquierda y píldora roja «Entradas» `h-9` a la derecha (o «Entrada libre» / «Agotado» de contorno).

Escritorio (≥ 640):
- Rejilla `grid-cols-[4.5rem_6rem_minmax(0,1fr)_auto] items-center gap-6 rounded-md px-3 py-5 hover:bg-coal`.
- Bloque de fecha (día · cifra · mes), cartel 6 × 7,5 rem, texto (rama · estado / título 2 rem / line-up / hora ·
  sala · edad), y a la derecha: etiqueta «Desde» + precio `data text-xl`, botón de icono «Al calendario» (`size-11`,
  contorno) y píldora roja «Entradas» `h-11 px-5`. Al pasar el ratón la fila se eleva a `coal` y el título pasa a rojo.
- La fila entera es un enlace a la ficha; calendario y entradas son hermanos `relative z-10`.
- Estados: `agotado`/`cancelado` apagan el cartel (`grayscale brightness-[0.6]`) y cambian la píldora por un contorno
  gris; `gratis` pone «Apuntarme»; sin `ticketUrl`, «Ver noche» de contorno.

### La cabecera de mes

`sticky top-16 z-10 border-b border-rule bg-void/90 backdrop-blur pb-2.5 pt-4`, con `flex items-end gap-3`:
mes en Anton (`1.75rem` / `sm:2.25rem`), «n noches» en `13px text-dust`, y a la derecha (solo `md:`) la **regla del
mes** (`MonthRuler`): un tick por día del mes (`w-px`, `h-2 bg-edge`; jueves a sábado `h-3.5 bg-ash`), un punto rojo
`size-1.5` sobre los días con noche (enlace a `#noche-<slug>`, zona táctil 44 px por `before:`), «hoy» con el número en
rojo, los días pasados del mes en curso atenuados. El primer y el último día llevan su número en `10px text-dust`.

### Filtros

- Sin re-render: `AgendaFilters` esconde filas (`data-rama`, `data-free`) y meses vacíos (`data-month`) y reescribe los
  contadores. La URL no cambia con los chips (los meses sí: son páginas).
- Vacío con filtros: «Ninguna noche con esos filtros.» + enlace a Instagram. Sin noches en absoluto: el mismo texto
  sin la primera frase.

## Receta: ficha de noche (`/eventos/[slug]`)

Cartel desenfocado a sangre tiñendo el fondo (`opacity-45 blur-3xl`), migas, rejilla cartel 4:5 (`rounded-lg`) + ficha
(etiquetas · H1 Anton · tagline · datos en paneles `bg-coal/80 ring-rule backdrop-blur` con icono rojo · `TicketButton`
+ «Al calendario»). Luego `Section` Line-up (cabeza de cartel a lo ancho en hueso), descripción, fotos si ya pasó,
«Otras noches» en carrusel de entradas. Noche pasada: `robots noindex`, sin precio, etiqueta «Noche pasada».

## Receta: página informativa (entradas, el club)

Héroe con su máster → pasos o bloques en `rounded-lg bg-coal ring-1 ring-rule p-6` con icono en plato `size-12
bg-slate text-acid` y número Anton en `edge` → carrusel de noches a la venta → FAQ (`Faq`) → enlace a contacto.

## Receta: formulario (contacto, propón tu noche)

Héroe → un solo formulario en `panel`, campos `Field` a una columna en móvil y dos en `sm`, botón primario `lg` a todo
el ancho en móvil, texto legal en `text-xs text-dust`, confirmación con `SelloMedalla`. Errores en `blood` bajo el
campo con `role="alert"`.

## Receta: galería (05-11-2026)

Héroe escena DOM (muro de fotos) → **índice de noches** en cartas que se apilan (`StackDeck`): portada vertical a
sangre en móvil con fecha, título Anton, sala y medalla de la noche; en `lg`, portada a la izquierda y tira de 4 fotos
→ **todas las fotos** (`PhotoWall`: chips por noche, «Ver más», visor) → panel «¿Sales en alguna?» con medalla y
enlace a Instagram. Sin bloques que repitan lo que dice el héroe.

## Receta: el club (05-11-2026)

Héroe → frase del manifiesto enorme (`ScrubText`, «pista» en rojo) con medalla que gira (`SpinOnScroll`) → «Cuatro
ideas, una pista»: cuatro cartas apiladas (negro, rojo, hueso, negro), cada una con su medalla → «Así es una noche»
(`NightReel`, 8 fotos con pie) → manifiesto: primer párrafo con capitular roja y el resto en `<details>` («Seguir
leyendo») → puentes con foto a agenda y galería → `ProposeCta`.

## Home: anatomía (referencia de continuidad)

1. `HeroRiad`: render a sangre, entero en la primera pantalla, puntos que llevan a cada sección, neones que parpadean y
   bola que gira (capas de luz sumadas y restadas, nada inventado en CSS).
2. `MonthStrip`: «Este mes» con acción «Agenda · n»; entradas grandes que se deslizan (Embla) y la regla de 30 días.
3. `GalleryWall`: «Noches pasadas» con acción «Galería · n»; muro inclinado que corre solo.
4. `ProposeCta`: panel `rounded-lg bg-coal` con medalla sobre plato rojo y dos botones (rojo con plato / contorno).

## SEO y datos

`generateMetadata` con `alternates.canonical`, OpenGraph; JSON-LD (`itemListJsonLd`, `eventJsonLd`,
`breadcrumbJsonLd`, `faqJsonLd`); una URL por mes (`/agenda/[mes]`) para el long-tail; `revalidate` 1800–3600.

## Lista de comprobación antes de enseñar una página

- [ ] Un objetivo, un CTA rojo por vista; el resto contorno o fantasma.
- [ ] 390 px: nada se corta, el titular más largo cabe, zonas táctiles de 44 px, `pb-dock` si hay barra fija.
- [ ] 1600×762 en el Chrome real: el héroe deja ver lo siguiente (interior) o se ve entero (home).
- [ ] Grises con contraste AA (`ash` 7,9:1, `dust` 5,4:1), texto sobre rojo en negro.
- [ ] Foco visible con teclado en cada control; `aria-current`, `aria-pressed`, `aria-label` donde toca.
- [ ] `prefers-reduced-motion`: todo quieto y completo; vídeo con botón de pausa.
- [ ] Imágenes con `sizes` reales; másteres de héroe codificados a mano; nada pesado en la ruta crítica del móvil.
- [ ] Las dos copias del sitio (`Z:` repo y `C:/DEV` con i18n) reciben el cambio; en `C:/DEV`, ediciones puntuales.