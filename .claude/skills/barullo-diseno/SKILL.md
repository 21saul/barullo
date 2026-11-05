---
name: barullo-diseno
description: Sistema de diseño de la web de Barullo (club de Vigo). Úsala SIEMPRE que haya que diseñar, rediseñar o maquetar una página, sección, componente, héroe, tarjeta, fila, botón, formulario o estado de la web, o revisar que algo «sea continuo con la home». Da los valores exactos (colores, escala tipográfica, radios, espaciado, botones y CTAs, chips, etiquetas, filas, tarjetas, héroes, iconografía, movimiento, accesibilidad) y las reglas de cuándo va cada cosa. Triggers: "diseño", "rediseña", "maqueta", "página nueva", "sección", "hero", "CTA", "botón", "tipografía", "tamaño de letra", "iconos", "consistente con la home", "sistema de diseño", "design system", "UI", "UX".
version: 1.0.0
---

# Barullo: sistema de diseño

Un club, no una discoteca. Negro, hueso y rojo; Anton gorda para gritar y Nunito redonda para contar. Esquinas
redondeadas con continuidad, filetes finos, nada de sombras grises ni degradados decorativos: el color lo ponen los
carteles, las fotos y los renders. La web se abre sobre todo desde el enlace de Instagram, en un móvil, con un pulgar.

Esta skill recoge lo que ya está bien hecho en la home y lo convierte en reglas con número para que cualquier página
nueva (agenda, galería, club, entradas, contacto, fichas) salga de la misma mano. Si algo de aquí contradice al código,
manda el código y hay que actualizar esta skill.

Fuente de verdad en código: `src/app/globals.css` (tokens y utilidades), `src/components/ui/*` (primitivas),
`src/components/events/*` (agenda), `src/components/home/*` (home). Referencias ampliadas en `reference/`:

| Fichero | Qué tiene |
|---|---|
| `reference/tipografia.md` | La escala completa: qué tamaño, peso, color y caja lleva cada tipo de texto, con la clase exacta |
| `reference/componentes.md` | Catálogo de piezas existentes (ruta, props, anatomía) y los patrones que repiten: troquel, enlace estirado, plato con flecha |
| `reference/paginas.md` | Recetas por tipo de página (héroe, listado, ficha, informativa, formulario) y la especificación de la agenda |
| `reference/movimiento.md` | Tokens de movimiento, aparición al hacer scroll, héroes animados, vídeo, reducir movimiento |

## 1. Principios (en este orden)

1. **Primero el objetivo de la página.** Cada página tiene una acción: la agenda vende entradas, la galería enseña
   fotos, contacto consigue un mensaje. El bloque que la cumple va justo debajo del héroe y el CTA rojo es el suyo.
2. **Móvil primero, pulgar primero.** Todo se diseña a 390 px de ancho y luego se abre a escritorio en `sm` (640 px).
   Zona táctil mínima 44 px (`size-11`); los botones de acción, 48 px (`min-h-12`).
3. **Un solo acento.** El rojo Barullo es el único color de acción. Si hay dos cosas rojas a la vista, una sobra.
4. **Jerarquía por tamaño y peso, no por color.** Anton grande para lo que manda, Nunito gruesa para datos, Nunito
   normal para leer. Los grises (`ash`, `dust`) ordenan, no decoran.
5. **Las imágenes mandan.** Carteles, fotos y renders llevan el color; la interfaz se queda en negro, hueso y filetes.
6. **Nada se inventa en CSS si puede salir del render.** Parpadeos, destellos y luces vienen de pases del propio
   render (ver `movimiento.md`). Los efectos CSS son texturas finas (grano al 3 %, tinta solo en titulares grandes).
7. **Accesible tal cual se dibuja.** Contraste AA en cada gris, un solo anillo de foco, enlaces de verdad, etiquetas en
   los iconos solos, `prefers-reduced-motion` respetado en todo.

## 2. Color

Tokens Tailwind v4 (`@theme` en `globals.css`). Se usan como `bg-void`, `text-ash`, `border-rule`, `ring-edge`...

| Token | Hex | Papel | Contraste sobre `void` |
|---|---|---|---|
| `void` | `#0b0b0b` | Fondo de la página, cabecera, menú | — |
| `coal` | `#131313` | Superficie: tarjetas, paneles, pie, hover de fila | — |
| `slate` | `#1c1c1c` | Superficie elevada: hover de tarjeta, campos de formulario, fondo de miniatura | — |
| `rule` | `#2a2a2a` | Filete por defecto (bordes, divisores, cabecera al hacer scroll) | — |
| `edge` | `#4a4945` | Filete con intención: botones contorno, chips, botones de icono | — |
| `milk` | `#f2efe8` | Texto principal, titulares, botón «cromo» | 17:1 |
| `ash` | `#a8a39a` | Texto secundario: descripciones, line-up, pie | 7,9:1 |
| `dust` | `#8a867e` | Terciario: metadatos, contadores, pistas de formulario | 5,4:1 (AA) |
| `acid` (= `blood`) | `#e63b2e` | Rojo Barullo: CTA primario, eyebrow, estado activo, «hoy», foco | 4,7:1 (AA en texto de 14 px bold o más) |
| `ember` | `#2a100d` | Rojo apagado, solo para velos y fondos de brasa | — |
| `r1` / `r1b` | `#ff1e3c` / `#ff2bd6` | Rama B/01 techno (láser / magenta) | solo puntos y chips |
| `r2` / `r2b` | `#3f6bff` / `#3fe0ff` | Rama B/02 urbano (cobalto / cian) | solo puntos y chips |
| `r3` / `r3b` | `#b6ff2e` / `#ffd60a` | Rama B/03 dnb · afro (lima / sol) | solo puntos y chips |
| `chrome-hi/mid/lo` | `#fff` / `#c9cbd2` / `#6e7076` | Cromo: solo el wordmark (`text-chrome`) | — |

Reglas:
- **Texto sobre rojo va en negro** (`text-void`): el hueso sobre rojo se queda en 3,6:1 y no pasa.
- **Los colores de rama** identifican el género de una noche y nada más: punto de 6 px (`size-1.5`) junto al nombre,
  chip `RamaTag`, franja del cartel en los héroes. Nunca en botones, fondos ni titulares.
- **Velos sobre imagen**: siempre del negro de marca con alfa (`from-void/85`, `bg-void/60`), nunca gris ni de color.
  Cristal: `bg-void/40 backdrop-blur-md border-milk/25` (enlace secundario del héroe), `bg-void/85 backdrop-blur`
  (sello de fecha sobre cartel, etiqueta de punto interactivo).
- **Sombras**: solo negras, cortas y en elementos que flotan de verdad (sello, título del héroe:
  `drop-shadow-[0_2px_24px_rgb(0_0_0/0.45)]`). Una sombra ancha sobre negro se lee como suciedad.
- **Degradados**: solo funcionales (fundir una imagen con el fondo, sostener un título: `bg-gradient-to-t from-void`).
  Nunca de color, nunca como decoración de un botón o un panel.

## 3. Tipografía

Dos familias, cargadas en `src/app/layout.tsx` con `next/font`: **Anton** (`--font-display`, un solo peso) y **Nunito**
(`--font-sans`, pesos 400–900; es también la mono para cifras: `--font-mono`).

- `wide`: titular en Anton. Fuerza peso 400 (sin negrita sintética), `letter-spacing: 0.015em`. Siempre `uppercase`,
  interlineado `leading-none` (0,9–0,96 en los muy grandes), `text-balance` cuando hay dos líneas.
- `data`: dato corto en Nunito 800 con cifras tabulares (fechas, horas, precios, contadores).
- Cuerpo: Nunito 600 (`font-semibold`) o 700 (`font-bold`) en `ash`; el peso sube cuando el texto se lee de reojo.
- La tinta (`ink`, `ink-light`, `ink-heavy`: filtros SVG de `InkFilter`) solo en titulares de más de 28 px.

La escala resumida (completa, con cada clase, en `reference/tipografia.md`):

| Nivel | Fuente y tamaño | Dónde |
|---|---|---|
| Héroe H1 | Anton `clamp(4rem,19vw,11rem)` · `leading-[0.96]` | `PageHero` (interiores). Mes: `clamp(3.5rem,15vw,9.5rem)` |
| Ficha H1 | Anton `clamp(3rem,13vw,6.5rem)` | Título de una noche |
| Sección H2 | Anton `clamp(2.5rem,11vw,5rem)` | `SectionHeading` |
| Panel H2 | Anton `clamp(2.4rem,9vw,5.25rem)` | CTA grande (Propón tu noche) |
| Mes (lista) | Anton `1.75rem` · `sm:2.25rem` | Cabecera pegajosa de mes |
| Tarjeta grande | Anton `1.75rem` · `sm:2.5rem` | `NextNightCard` |
| Tarjeta | Anton `2rem` / `1.625rem` | `MonthTicket` / `EventTicket` |
| Fila | Anton `1.3125rem` · `sm:2rem` | `EventRow` |
| Cifra de fecha | Anton `3.5rem` / `2.625rem` / `2rem` / `1.875rem` | Entrada / bloque de fecha / sello / sello móvil |
| Lead del héroe | Nunito 700 `clamp(1.05rem,3.6vw,1.45rem)` `leading-snug` `text-milk/90` | Bajo el H1 |
| Cuerpo | Nunito 600 `text-base` · `sm:text-lg` `leading-relaxed` `text-ash` | Descripciones |
| Line-up | Nunito 700 `13px` · `sm:15px` `text-ash` + icono 14 | Cascos (dj set) o micro (directo) |
| Metadatos | Nunito 800 `12px` `text-dust` + iconos 13 | Hora · sala · edad · precio |
| Etiqueta micro | Nunito 800 `11px` uppercase `tracking-wide` `text-dust` | «Desde», «Entrada», día de la semana |
| Eyebrow | Nunito 700 `text-sm` `text-acid` (sección) · píldora roja `text-xs` 900 uppercase (héroe) | |
| Chip | Nunito 800 `13px` | Filtros, meses |
| Etiqueta de estado | Nunito 800 `11px` `leading-none` | `StatusBadge`, `RamaTag` |
| Botón | Nunito 900 (`font-black`) `text-sm` / `text-base` / `text-lg` | sm / md / lg |
| Navegación | Nunito 800 `15px` (escritorio) · Anton `clamp(3rem,17vw,5rem)` (menú móvil) | |

## 4. Forma, espacio y rejilla

- **Radios**: `xs` 6 px (sello de fecha, miniatura de regla), `sm` 10 px (cartel en fila, foto), `md` 14 px (tarjetas,
  campos, paneles), `lg` 28 px (bloques grandes: CTA panel, pie, pantalla de salidas), `pill` (botones, chips,
  etiquetas, cabecera de pantalla).
- **Filetes**: `ring-1 ring-rule` en tarjetas y paneles; `border-edge` en lo que se pulsa y no es rojo.
- **Contenedor**: `Section` = `px-4 sm:px-8 py-12 md:py-20` con `max-w-6xl 2xl:max-w-7xl 3xl:max-w-[100rem]`
  centrado (3xl = 1760 px, para monitores de 1920). Sangrados a borde de pantalla en móvil con `-mx-4 sm:-mx-8` y
  `px-4 sm:px-8` dentro (tiras, carruseles).
- **Ritmo vertical**: dentro de una sección, 2–4 (`gap-2/3/4`, 8–16 px) entre piezas de una misma unidad; `mt-6/8`
  entre bloques; `SectionHeading` deja `mb-6 sm:mb-8`. Entre secciones manda `Section` (48/80 px).
- **Cabecera** fija de 73 px (margen seguro `pt-safe` de 8 px + barra `h-16` + filete de 1 px), sin cinta debajo
  (la cinta de fechas se quitó el 05-11-2026; el hueco del layout copia esa medida); `scroll-padding-top` = sólo la cabecera (`calc(4.5rem + env(safe-area-inset-top))`; más alto rompe el scroll de Next al aterrizar en páginas con héroe, ver docs/agenda.md §3) y `scroll-mt-*` en lo que necesite más aire; lo pegajoso dentro de la página
  va a `top-16`.
- **Breakpoints**: `sm` 640 (móvil → escritorio en casi todo), `md` 768, `lg` 1024 (navegación de escritorio),
  `2xl` 1536 y `3xl` 1760 (contenedores). El móvil es 360–430 px: el titular más largo cabe a 360.
- **Alturas de pantalla**: `dvh`/`svh`, nunca `vh` (el navegador de Instagram tapa el final). Utilidades
  `min-h-screen-safe`, `pt-safe`, `pb-safe`, `pb-dock`.

## 5. Botones y llamadas a la acción

Tres niveles y ni uno más: **macizo** (la acción que queremos), **contorno** (la alternativa razonable), **fantasma**
(lo terciario). Relleno sólido para lo importante, borde para lo secundario, nada para lo demás. Siempre píldora
(`rounded-pill`), Nunito 900, `transition-colors duration-150`, `active:scale-[0.98]`.

| Pieza | Clases | Cuándo |
|---|---|---|
| Primario | `bg-acid text-void hover:bg-milk` | Comprar, apuntarse, enviar, «Ver las noches». Uno por vista |
| Cromo | `bg-milk text-void hover:bg-acid` | Primario sobre fondos ya rojos o cuando el rojo ya está en uso al lado |
| Contorno | `border border-edge text-milk hover:border-acid hover:text-acid` | Ver agenda, ver galería, al calendario |
| Fantasma | `text-ash hover:bg-slate hover:text-milk` | Cancelar, volver, quitar filtros |
| Urgencia | `bg-blood` (= rojo) con icono `Flame` en la etiqueta de estado | «Últimas entradas»: el botón no cambia de color, cambia la etiqueta |

Tamaños (`Button`/`ButtonLink` en `src/components/ui/Button.tsx`): `sm` `min-h-10 px-4 text-sm`, `md` `min-h-12 px-6
text-base` (el pulgar), `lg` `min-h-14 px-8 text-lg`. A ancho completo en móvil (`w-full sm:w-auto`) con `px-4`: las
etiquetas largas en condensada se parten a 393 px si no.

Patrones fijos:
- **Plato con flecha**: etiqueta + disco redondo con la flecha al final (`pl-6 pr-2`, disco `size-10`). En un botón
  rojo el disco es negro (`bg-void text-milk`); en un contorno, rojo (`bg-acid text-void`); en un enlace de texto
  (`SectionHeading` → «Agenda · 13»), disco hueso `size-8` que pasa a rojo. Hover: `ArrowUpRight` gira 45°,
  `ArrowRight` se desplaza `translate-x-0.5`.
- **Enlaces del héroe** (`HeroLink`): `min-h-11 px-5 text-sm sm:text-base`. Primario rojo; secundario de cristal
  (`border-milk/25 bg-void/40 backdrop-blur-md`). Máximo dos; el primario ancla al bloque objetivo (`#noches`).
- **Entradas en tarjeta y en fila**: píldora roja `h-10`/`h-11` `px-4`/`px-5` `text-sm`, con el precio dentro en segundo
  plano (`· 15 €` en `text-void/70`). Va `relative z-10` por encima del enlace estirado de la tarjeta o la fila.
- **Entradas en ficha** (`TicketButton`): botón `lg` con icono `Ticket` 18 y la etiqueta corta («Comprar entradas» /
  «Apuntarme a la lista»); el precio y el proveedor van DEBAJO en `13px text-dust`, nunca dentro del botón.
- **Botón de icono**: redondo `size-11` (44 px) `border-edge text-milk hover:border-acid hover:text-acid`, con
  `aria-label`. Redes sociales: `size-12 ring-1 ring-edge hover:bg-acid hover:text-void`.
- **Enlace ancho para el pulgar** (`SectionAction`): contorno a todo el ancho `min-h-14` con plato rojo, al final de un
  bloque solo en móvil (`sm:hidden`).
- **Externos** (venta de entradas): `target="_blank" rel="noopener noreferrer"` y una línea que lo diga («Venta
  gestionada por Fourvenues, se abre en otra pestaña»).
- **Cabecera**: «Entradas» siempre visible, también en móvil: `h-10 bg-acid px-4 text-sm` con icono `Ticket` 16.

## 6. Chips, etiquetas y estados

- **Chip de filtro / mes**: `h-9 rounded-pill border px-3.5 text-[13px] font-extrabold`. Apagado `border-edge
  text-milk hover:border-acid`; encendido `border-milk bg-milk text-void` (hueso, no rojo: el rojo es acción). El
  contador va después del nombre en `text-dust` (apagado) o `text-void/50` (encendido). Los filtros son `<button
  aria-pressed>`; los meses son enlaces (`/agenda/2026-11`, `aria-current="page"`). En móvil, fila con scroll
  horizontal (`no-scrollbar -mx-4 px-4`); en escritorio, `flex-wrap`.
- **Etiqueta de estado** (`StatusBadge`): cápsula `px-2.5 py-1 text-[11px] font-extrabold leading-none` con punto o
  icono. `anunciado` contorno + punto lima; `ultimas` maciza roja + `Flame`; `gratis` maciza hueso + `Sparkle`;
  `agotado` contorno `rule` + texto `dust`; `cancelado` igual y tachado. Macizo solo cuando hay que correr o es gratis.
- **Rama** (`RamaTag`): cápsula `border-rule bg-slate/80 backdrop-blur` con punto del color de rama. En filas, solo
  punto + nombre en `11px uppercase tracking-wider text-ash`.
- **Hoy**: el bloque o sello de fecha pasa a rojo macizo (`bg-acid text-void`), el día de la semana dice «Hoy».
  **Este finde**: etiqueta pequeña roja de contorno (`border-acid text-acid`) junto a la rama, para las noches de
  jueves a sábado de la semana en curso.
- **Vacío**: titular corto en `text-base font-extrabold text-milk` + salida en `text-sm text-ash` con enlace a Instagram.
- **Eyebrow con pulso**: «Próxima noche» = punto `size-2 bg-acid animate-pulse-dot` + `text-xs font-black uppercase
  tracking-wider text-acid` + fecha en `text-dust normal-case`.

## 7. Filas, tarjetas y listas

- **Fila de noche** (`EventRow`): toda la fila es un enlace a la ficha. Móvil: `[cartel 5.75rem][texto]`, el sello de
  fecha sobre el cartel (abajo-izquierda, siempre en el mismo sitio) y, bajo los datos, el precio con la píldora
  «Entradas». Escritorio: `[bloque de fecha 4.5rem][cartel 6rem][texto][precio + al calendario + Entradas]`,
  `px-3 py-5 rounded-md hover:bg-coal`, título a rojo al pasar. Separador entre filas: **troquel**
  (`divide-y-2 divide-dotted divide-rule`). Datos con icono: hora `Clock3`, sala `DoorOpen`, edad `IdCard`, precio
  `Ticket`; line-up con `Headphones` (dj) o `Mic` (directo).
- **Cabecera de mes**: pegajosa (`sticky top-16 z-10 bg-void/90 backdrop-blur border-b border-rule`), mes en Anton,
  «n noches» en `13px text-dust` y, en escritorio, la **regla del mes** (`MonthRuler`: un tick por día, los jueves a
  sábado más largos, un punto rojo en cada noche, «hoy» marcado): la misma regla de la Tira del mes de la home. Las
  secciones de mes llevan `data-month` y `data-ramas` para que los filtros escondan sin volver a renderizar.
- **Tarjeta-entrada** (`EventTicket`, `MonthTicket`, `NextNightCard`): cartel arriba con etiquetas (arriba-izquierda,
  `p-3`) y sello de fecha (abajo-izquierda), título Anton, line-up en una línea, **troquel** (dos muescas `size-5
  bg-void ring-1 ring-rule` y línea `border-t-2 border-dotted border-edge`) y matriz abajo con dato a la izquierda y
  botón a la derecha. Enlace estirado en el título (`after:absolute after:inset-0`); los botones, `relative z-10`.
- **Tarjeta pulsable** = `card` (reacciona al ratón). **Panel informativo** = `panel` (quieto). No se mezclan: si un
  bloque reacciona, el usuario lo intenta pulsar.
- **Azulejo de foto** (`PastNights`, `AlbumCard`): cuadrado o 4:5, `rounded-md ring-1 ring-rule`, velo
  `from-void/90` abajo, fecha en Anton `dd·MM` y contador con `Camera` 11.
- **Carruseles**: Embla con `basis-[82%] sm:basis-[46%] lg:basis-[31%]`; en móvil la tira nativa con scroll y
  `-mx-4 px-4` cuando no hace falta Embla.

## 8. Héroes

- **Home**: `HeroRiad`. Render fijo a sangre sin texto, puntos interactivos, vida por capas (parpadeos y bola).
  Se ve ENTERO al entrar en cualquier pantalla (ancho limitado a `(100svh - 4.75rem) × proporción`); comprobar en el
  Chrome real del usuario (1600×762).
- **Interiores**: `PageHero`. La animación ES el fondo y el texto va dentro, abajo a la izquierda (`max-w-3xl`): píldora
  roja (eyebrow) → H1 Anton → lead → hasta dos `HeroLink`. Alto: móvil casi toda la pantalla
  (`min(100svh - 4.5rem, 50rem)`), escritorio `min(84dvh, 56rem)` dejando asomar lo siguiente. Velos: abajo (46 %
  móvil / 50 % escritorio), izquierda 62 % solo en escritorio, arriba 96 px.
- **Másteres**: dos por héroe, no un recorte: vertical 9:16 (motivo arriba, hueco abajo) y apaisado 16:9 (motivo a la
  derecha, hueco abajo-izquierda), con `focus` (`object-position`) que sacrifica el lado del texto y nunca el motivo.
  Póster primero (LCP), vídeo diferido y solo el máster que toca; botón de pausa en cuanto se mueve. Un héroe puede
  ser también un **render fijo con capas de vida** (`StillHero`: imagen AVIF/WebP/JPEG a tres anchos + parpadeos por
  `mix-blend-mode: difference` + bucle de luz sumado con `plus-lighter`), como el riad y «La cabina» de la agenda.
- **Carácter**: lento (≈ 5 % del encuadre por segundo), una sola luz de color, sin flashes, golpes ni temblores.
  Del universo Barullo: el riad, el neón cúfico, la estrella de ocho puntas, los faroles, el zellige, las fotos reales.

## 9. Iconografía

- **Trazo**: Lucide a través de `Icon` (`src/components/ui/Icon.tsx`, generado por `scripts/gen-icons.cjs`; para
  añadir uno, al `MAP` del script y `npm run icons`). Grosor 2,25 por defecto (2,5 en 11–13 px, 2 en 26+), puntas
  redondas, `currentColor`. Decorativo por defecto (`aria-hidden`); si es la única etiqueta, `title`.
- **Macizo**: `BrandIcon` (Phosphor bold, rejilla 256) solo para logotipos de redes.
- **Tamaños**: 11–13 en etiquetas y metadatos; 14–16 en chips, enlaces y línea de line-up; 18–20 en botones y fichas;
  22 en pasos; 26–28 en el menú móvil.
- **Significado fijo**: `Ticket` entradas · `CalendarPlus` al calendario · `CalendarDays` mes/fecha · `Clock3` hora ·
  `DoorOpen` sala · `IdCard` edad/DNI · `ShieldCheck` acceso · `Headphones` dj set · `Mic` directo · `Camera`/`Images`
  fotos · `Sparkle` gratis · `Flame` últimas · `SlidersHorizontal` filtrar · `ArrowUpRight` ir a / externo ·
  `ArrowRight` siguiente · `ArrowLeft` volver · `ChevronRight` migas · `ChevronDown` desplegable · `X` cerrar/quitar ·
  `Menu` menú · `Play`/`Pause` vídeo · `Mail`/`Phone`/`MessageCircle` contacto · `Disc`/`Music` música.
- **Puntos de color** (`size-1.5` / `size-2`) acompañan siempre a un texto: dicen el estado o la rama de reojo, el
  texto lo dice para quien no distingue el color. Nunca emojis.

## 10. Movimiento (resumen; completo en `reference/movimiento.md`)

Tokens `--ease-soft: cubic-bezier(.22,1,.36,1)`, `--dur-fast` 150 ms (color), `--dur-base` 240 ms (forma),
`--dur-slow` 420 ms (entrada). Hover de imagen `scale-[1.04] duration-500`. Aparición al hacer scroll con la clase
`reveal` (CSS puro, `animation-timeline: view()`; sin soporte no pasa nada y se ve todo). Texto del héroe `hero-rise`
escalonado. Tira de fotos de la galería con `marquee` 30 s (la cinta de fechas ya no está). Carruseles: pase automático 5 s, pausa 7 s al tocar, se paran con el ratón encima y
cuando no se ven. `prefers-reduced-motion` lo para todo (regla global).

## 11. Accesibilidad y contenido

- Un solo foco: `outline 2px acid, offset 3px`. Nunca `outline-none` sin sustituto más visible.
- Enlaces y botones de verdad (`<a href>`, `<button>`), `aria-current="page"`, `aria-pressed`, `aria-live="polite"` en
  contadores, `aria-label` en iconos solos, `sr-only` para la etiqueta de un dato (`<dt>`).
- Enlace estirado + botón hermano, nunca `<a>` dentro de `<a>`.
- Alt: descriptivo en carteles y renders; vacío (`""`) cuando el texto de al lado ya lo dice.
- Texto en español, de tú. En la interfaz se dice **noche** (no «evento»), **club** (no «discoteca»), **entradas**,
  **line-up**, **sala**, **puertas**. Mayúsculas solo en Anton. Fechas por `src/lib/dates.ts` («Sáb 15 nov», «HOY»,
  «MAÑANA», «23:59», «noviembre 2026»); precios «desde 15 €» (espacio antes del €), «Gratis», «Por anunciar».

## 12. Cómo llevar el sistema a una página nueva

1. Escribe en una línea el objetivo de la página y cuál es su CTA rojo.
2. Héroe `PageHero` con su propio máster (dos formatos) o una escena de datos; eyebrow + H1 + lead + hasta dos enlaces.
3. Justo debajo, el bloque que cumple el objetivo (la próxima noche, el formulario, las fotos).
4. El cuerpo en `Section` con `SectionHeading` (eyebrow opcional, título Anton, acción «ver todo» a la derecha).
5. Al final, un puente a otra sección (galería desde la agenda, agenda desde entradas) y `SectionAction` en móvil.
6. Metadatos: `generateMetadata`, JSON-LD, migas visibles (`Breadcrumbs`) en interiores.
7. Revisión antes de enseñarlo: a 390 px y a 1600×762 en el Chrome real del usuario; el titular más largo cabe a 360;
   un solo rojo por vista; contraste de cada gris; `reduced-motion`; nada tapa el CTA fijo de móvil (`pb-dock`).

## 13. Lo que no se hace

- Degradados de color, sombras grises o difusas, bordes de color, tarjetas dentro de tarjetas, emojis.
- Negrita sintética en Anton (`font-black` sobre `wide` se ignora a propósito), tinta por debajo de 28 px.
- Rojo en más de una acción por vista; para un error de formulario se usa `blood` (el mismo rojo) solo en texto.
- `next/image` para másteres de héroe (Next 16 recorta la calidad a 75): codificar a mano con sharp (`<picture>`).
- `vh`, zonas táctiles menores de 44 px, `history.back()` como botón de volver, blanco puro (`#fff`) en interfaz.
- Flashes, estrobos, pulsos a tempo, temblores en héroes y fondos; vídeo que se descarga aunque no se vea.
- Colores de rama fuera de puntos, chips y franjas de cartel.