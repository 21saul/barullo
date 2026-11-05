# Tipografía: la escala completa

Dos familias (`src/app/layout.tsx`): **Anton** (`--font-display`, Impact de Google, un solo peso) y **Nunito**
(`--font-sans`, 400–900). Utilidades en `globals.css`: `wide` (Anton sin negrita sintética, `letter-spacing .015em`),
`data` (Nunito 800, cifras tabulares, `letter-spacing .01em`), `ink`/`ink-light`/`ink-heavy` (tinta, solo > 28 px).

Reglas de caja y medida:
- Anton va **siempre en mayúsculas** y con interlineado apretado: `leading-none` en general, `leading-[0.96]` en el H1
  del héroe, `leading-[0.9]`–`[0.95]` en cifras de fecha. Dos líneas como mucho en un titular: `text-balance`.
- Nunito nunca va en mayúsculas salvo en etiquetas micro (11–13 px) con `tracking-wide`/`wider` (0,025–0,05 em) o en
  la cinta (`uppercase tracking-tight`).
- Medida de lectura: `max-w-prose` / `max-w-2xl` (60–70 caracteres). El lead del héroe `max-w-2xl`, el bloque de texto
  del héroe `max-w-3xl`.
- El móvil manda: cada tamaño fluido (`clamp`) se comprueba a 360 px con el titular más largo que exista en los datos
  («Barullo Sessions: Héctor Oaks», «Cómo funcionan las entradas»).
- Cifras: tabulares (`tabular-nums` o `data`) en fechas, horas, precios y contadores para que no bailen al cambiar.

## Escala (clase exacta → dónde)

### Anton (`wide uppercase`)

| Uso | Clases | Ejemplo |
|---|---|---|
| H1 héroe interior | `wide text-[clamp(4rem,19vw,11rem)] uppercase text-milk text-balance leading-[0.96] drop-shadow-[0_2px_24px_rgb(0_0_0/0.45)]` | «Agenda», «Entradas» |
| H1 héroe de mes | `wide text-[clamp(3.5rem,15vw,9.5rem)] uppercase leading-[0.96]` | «Noviembre 2026» |
| H1 ficha de noche | `wide text-[clamp(3rem,13vw,6.5rem)] uppercase leading-none text-milk text-balance` | «Barullo Sessions: Héctor Oaks» |
| H2 sección | `wide text-[clamp(2.5rem,11vw,5rem)] uppercase leading-none text-milk text-balance` | «Este mes», «Ya sonó» |
| H2 panel CTA | `wide text-[clamp(2.4rem,9vw,5.25rem)] uppercase leading-none text-milk` | «¿Tienes una noche en la cabeza?» |
| H2 paso / tarjeta informativa | `wide text-3xl uppercase leading-none text-milk` | «Compra online» |
| Cabecera de mes | `wide text-[1.75rem] uppercase leading-none text-milk sm:text-[2.25rem]` | «Noviembre 2026» |
| Título tarjeta grande | `wide text-[1.75rem] uppercase leading-none sm:text-[2.5rem]` | `NextNightCard` |
| Título entrada carrusel | `wide text-[2rem] uppercase leading-none` | `MonthTicket` |
| Título entrada | `wide text-[1.625rem] uppercase leading-none` | `EventTicket` |
| Título fila | `wide text-[1.3125rem] uppercase leading-none sm:text-[2rem]` | `EventRow` |
| Cabeza de cartel | `wide uppercase leading-none text-[clamp(2.25rem,9vw,4rem)]` | Line-up, headliner |
| Artista | `wide text-3xl uppercase leading-none` | Line-up |
| Cifra de fecha, entrada | `wide text-[3.5rem] leading-[0.8] text-acid` | «30» en `MonthTicket` |
| Cifra de fecha, bloque | `wide text-[2.625rem] leading-[0.9]` | Bloque de fecha de la fila (escritorio) |
| Cifra de fecha, sello | `wide text-[2rem] leading-none` / `text-3xl` | Sello sobre cartel |
| Cifra de fecha, sello móvil | `wide text-[1.875rem] leading-[0.95]` | Sello en fila móvil |
| Fecha de azulejo | `wide text-lg leading-none sm:text-2xl` | «07·11» en `PastNights` |
| Número de paso (adorno) | `wide text-5xl leading-none text-edge` | «1», «2»… |
| Menú móvil | `wide text-[clamp(3rem,17vw,5rem)] uppercase leading-none` | «Agenda» |
| Cinta | `wide font-black` dentro de `text-[13px] uppercase sm:text-sm` | Títulos en la cinta roja (retirada el 05-11-2026) |
| Sello +18 | `wide text-2xl lg:text-3xl` | `Stamp` |

### Nunito

| Uso | Clases | Nota |
|---|---|---|
| Lead del héroe | `text-[clamp(1.05rem,3.6vw,1.45rem)] font-bold leading-snug text-milk/90 text-pretty` | Una o dos frases |
| Descripción de sección | `text-base leading-relaxed text-ash sm:text-lg` | `max-w-prose` |
| Cuerpo de ficha | `text-lg leading-relaxed text-ash` + `space-y-4` | `max-w-2xl` |
| Párrafo de panel | `text-lg font-semibold leading-snug text-ash` | CTA panel, `max-w-md` |
| Texto de paso | `leading-relaxed text-ash` | Tarjetas informativas |
| Tagline de noche | `text-[15px] font-bold leading-snug text-milk/80 sm:text-base` | Bajo el título |
| Line-up | `text-[13px] font-bold leading-snug text-ash sm:text-[15px]` + `Icon` 14–15 | `line-clamp-2 sm:line-clamp-1` en fila |
| Metadatos | `text-xs font-extrabold text-dust` + `Icon` 13–14, `gap-x-2.5` | Hora · sala · edad |
| Etiqueta de dato | `text-[11px] font-extrabold uppercase tracking-wide text-dust` | «Desde», «Entrada», «Puertas» |
| Dato | `data text-xl leading-none text-milk` | «15 €», «Gratis» |
| Dato de matriz | `data text-[15px] capitalize text-milk` + `text-[13px] font-bold text-dust` | «Sáb 15 nov» + «Puertas 23:59» |
| Día de la semana (sello) | `text-[11px] font-extrabold uppercase leading-none text-ash` (`text-void` sobre rojo) | «SÁB», «Hoy» |
| Mes (bloque de fecha) | `text-[11px] font-extrabold uppercase leading-none tracking-wide text-dust` | «NOV» |
| Eyebrow de sección | `text-sm font-bold text-acid` | |
| Eyebrow del héroe | `inline-flex rounded-pill bg-acid px-3 py-1 text-xs font-black uppercase tracking-wide text-void sm:text-sm` | |
| Kicker con pulso | `text-xs font-black uppercase tracking-wider text-acid` + punto `size-2 animate-pulse-dot` | «Próxima noche · hoy» |
| Rama en fila | `text-[11px] font-extrabold uppercase tracking-wider text-ash` + punto `size-1.5` | «Techno» |
| Chip | `text-[13px] font-extrabold` (h-9) | Filtros, meses |
| Etiqueta de estado | `text-[11px] font-extrabold leading-none tracking-[0.01em]` | `StatusBadge` |
| Contador de sección | `text-[13px] font-extrabold text-dust` | «8 noches» |
| Contador vivo | `text-xs font-extrabold text-dust` + `aria-live="polite"` | «13 noches» |
| Botón sm / md / lg | `font-black text-sm` / `text-base` / `text-lg` | |
| Enlace de acción | `text-sm font-extrabold text-milk sm:text-base` + plato | «Agenda · 13» |
| Enlace del héroe | `text-sm font-black sm:text-base` | `HeroLink` |
| Navegación escritorio | `text-[15px] font-extrabold` (activa: `bg-milk text-void`) | |
| Etiqueta de punto 3D | `text-[13px] font-black text-milk` en píldora de cristal | `HeroRiad` |
| Migas | `text-sm`; actual `font-semibold text-milk`; enlaces `text-ash hover:text-acid` | |
| Formulario: etiqueta | `text-sm font-bold text-milk` | |
| Formulario: control | `text-base font-semibold text-milk placeholder:text-dust` (`min-h-13`) | |
| Formulario: pista / error | `text-xs text-dust` / `text-xs font-medium text-blood` | |
| FAQ pregunta | `text-[17px] font-black leading-snug text-milk` | `<details>` |
| Pie: dato | `text-sm font-bold text-ash` + `text-base font-extrabold text-milk` | Acceso, correo |
| Pie: legal | `text-sm font-semibold text-ash` | |
| Pista de gesto | `text-xs font-extrabold text-dust` + flechas 14 | «Desliza para cambiar de noche» |
| Aviso bajo botón | `text-[13px] font-semibold text-dust` (`font-bold text-ash` para el precio) | «Entradas desde 15 € · Venta gestionada por…» |

## Formatos de texto (`src/lib/dates.ts` y `src/lib/agenda.ts`)

| Función | Sale | Dónde |
|---|---|---|
| `shortDate` | «sáb 15 nov» (se pone `capitalize` o `uppercase` según la pieza) | Cinta, matriz de entrada, kicker |
| `longDate` | «sábado 15 de noviembre de 2026» | Ficha (sin año en el dato de fecha) |
| `dayNumber` / `monthShort` / `weekdayShort` | «15» / «NOV» / «SÁB» | Sellos y bloques de fecha |
| `time` | «23:59» | Puertas, horario «23:59 – 05:30» |
| `monthYear` / `monthKey` | «noviembre 2026» / «2026-11» | Cabecera de mes / ruta `/agenda/[mes]` |
| `relativeLabel` | «HOY» / «MAÑANA» / «SÁB 15 NOV» | Urgencia |
| `priceLabel` | «15 €» / «Gratis» / `null` | Filas y tarjetas; en botón de ficha: «desde 15 €» debajo |
| `lineupLine` | «Héctor Oaks · all night long, Nëro · warm up» | Filas y tarjetas |

Voz: de tú, frases cortas, sin exclamaciones. «Noche», «club», «sala», «puertas», «line-up», «entradas», «lista».
Nunca «evento» ni «discoteca» en la interfaz (en metadatos SEO sí se usan las palabras que busca la gente).

## Dónde viven las fuentes

Anton y Nunito van en el repo (`src/fonts/*.woff2`, subconjunto latino, `next/font/local` en el layout), no en
`next/font/google`: aquello las bajaba de Google al compilar y, sin red en ese momento, el servidor de desarrollo se
quedaba con Arial toda la sesión (y se notaba: títulos, CTAs, pie y filas «con otra letra»). Si una vez ves Arial
donde toca Anton, mira `document.fonts` en la consola antes de tocar CSS.
