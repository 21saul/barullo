# Ficha web-1b: las fechas, en la zona del sitio

Plan: `backend/plan.md` §15.2, punto «Formatear las fechas en la zona del sitio». Fase 1 de 3. Trabajan a la vez
que tú otros dos agentes: uno en la capa de datos (`src/lib/api/`, `src/lib/local/`, `src/lib/events.ts`,
`site.ts`, `pages.ts`, `faq.ts`, `legal.ts`, `src/app/actions.ts`, `next.config.ts`) y otro en las páginas de error.
No toques sus ficheros.

## El problema

Hoy la web formatea y calcula fechas con la zona horaria de la máquina que ejecuta el código: el servidor al
generar la página y el navegador en los componentes de cliente. En este PC (Europe/Madrid) todo cuadra. En un
servidor en UTC, una noche que abre a las 23:59 saldría a las 22:59 (o a las 21:59 en verano) y podría caer en el
día o el mes anterior; y a una persona que abra la web desde otro huso le bailarían las horas entre lo que pintó
el servidor y lo que recalcula su navegador. La API ya guarda instantes en UTC: la web tiene que pintarlos siempre
en la hora del club.

## Qué tienes que conseguir

Que **todo cálculo de calendario de `src/`** (formatear, saber qué día o mes es, sumar días, «hoy», «este finde»,
construir un mes) ocurra en `SITE_TZ = "Europe/Madrid"`, pase lo que pase con la zona de la máquina, y que el único
fichero de `src/` que importe `date-fns` sea `src/lib/dates.ts`. **Sin que cambie nada de lo que hoy se ve** en este
PC.

## Antes de escribir

1. `.claude/skills/barullo-web-api/SKILL.md` (§3, regla 8), `reference/contrato.md` (apartado `src/lib/dates.ts`)
   y `reference/encargo.md` (protocolo e informe).
2. Los paquetes instalados, no tu memoria: `node_modules/@date-fns/tz` (versión 1.5.0: `README.md` y sus tipos) y
   `node_modules/date-fns` (4.4.0: la opción de contexto `in` de sus funciones). Decide con ellos delante si usas
   `TZDate`, `tz()` con la opción `in`, o las dos.
3. Enteros, todos los ficheros de la tabla de abajo.

## Ficheros

| Fichero | Qué hay hoy |
|---|---|
| `src/lib/dates.ts` | Formatos con `date-fns` en la zona de la máquina; reexporta `isSameDay` e `isToday` |
| `src/lib/agenda.ts` | `isThisWeekend`: semana, inicio y fin de día |
| `src/content/events.ts` | **Solo** las ayudas de fechas de demostración (`base`, `night`, `friday`, `saturday`, `thursday`, `nye`, `pastNight`) y su `import` de `date-fns`. Los tipos de arriba y los datos no se tocan |
| `src/app/page.tsx` | `addDays`, `new Date()` |
| `src/app/agenda/page.tsx` | `format` con `es` |
| `src/app/agenda/[mes]/page.tsx` | `parse`, `isValid` de la clave de mes |
| `src/app/galeria/page.tsx`, `src/app/galeria/[slug]/page.tsx` | `format(…, "dd·MM")` y parecidos |
| `src/components/events/MonthNav.tsx` | `parse` de la clave de mes |
| `src/components/events/MonthRuler.tsx` | Construye el calendario del mes: `startOfMonth`, `getDaysInMonth`, `getDay`, `getDate()`… |
| `src/components/events/PastNights.tsx` | `format` |
| `src/components/events/EventRow.tsx`, `EventTicket.tsx`, `NextNightCard.tsx` | `event.date.getDate()` |
| `src/components/home/month-strip-data.ts` | La regla de 30 días: `addDays`, `differenceInCalendarDays`, `getDay()`, `getDate()`… |
| `src/app/eventos/[slug]/ics/route.ts` | Repásalo: si solo trabaja con instantes en UTC, no hay nada que cambiar |
| `src/app/legal/[doc]/page.tsx` | `longDate(new Date(legal.updated))` con un día `AAAA-MM-DD` |
| `src/components/layout/Footer.tsx` | `new Date().getFullYear()` |

En las páginas y componentes haces **solo** el cambio de fechas: sustituir la llamada y su `import`. Nada más de
esos ficheros es tuyo (en la fase 2 otros agentes los tocarán para otras cosas).

**No tocas**: `src/lib/events.ts`, `src/lib/types.ts`, `src/lib/seo.tsx`, `src/app/sitemap.ts` (sus `new Date()` son
instantes, están bien), `package.json`, nada de `backend/`.

## Órdenes

1. **`src/lib/dates.ts`**: exporta `SITE_TZ` y conserva todo lo que exporta hoy, con las mismas firmas y el mismo
   resultado visible. `isToday`, `isSameDay` y lo que use `relativeLabel` comparan días **del calendario del
   sitio**. Añade las funciones que hagan falta para que los demás ficheros dejen de importar `date-fns` y de usar
   métodos de `Date` que dependen de la zona (`getDate`, `getDay`, `getMonth`, `getFullYear`, `getHours`,
   `setHours`, `toLocale…`). Pocas, con nombres que digan lo que devuelven, y cada una con una línea de comentario
   y un ejemplo, como las que ya hay. El fichero tiene que seguir valiendo en componentes de cliente: funciones
   puras, sin `server-only`, sin leer el entorno.
2. **Una clave de mes** (`"2026-11"`) no es un instante: quien la convierta en fecha para formatearla o para
   construir un calendario tiene que obtener ese mes en la zona del sitio, también en un servidor en UTC. Una
   clave que no es un mes válido se sigue rechazando igual que hoy.
3. **Un día suelto** (`"2026-10-20"`, el de los textos legales) tampoco es un instante: tiene que pintarse como
   ese día, sea cual sea la zona de la máquina.
4. **`src/lib/agenda.ts`**: `isThisWeekend` con la semana y los días del sitio. Misma firma.
5. **`src/content/events.ts`**: las fechas de demostración se construyen en la zona del sitio («el próximo viernes
   a las 23:59 de Madrid», «31 de diciembre», las noches reales de 2025 a las 23:59 con cierre a las 05:30 de
   Madrid). En un servidor en UTC tienen que dar los mismos instantes que dan hoy en este PC. Puede importar de
   `@/lib/dates`; no de `date-fns`.
6. **`MonthRuler` y `month-strip-data`** son los de más riesgo: lee su lógica entera antes de tocar y conserva
   cada regla (qué día empieza, qué días son de club, cuándo se pinta el mes).
7. Donde un componente de cliente llame a `new Date()` para «hoy» o «ahora», el instante vale; lo que no vale es
   preguntarle luego el día con `getDate()`: pásalo por tus funciones.

## Criterios de aceptación

1. `grep -rn "from \"date-fns" src` solo encuentra `src/lib/dates.ts`.
2. `grep -rnE "\.(getHours|getMinutes|getDay|getDate|getMonth|getFullYear|setHours|setMinutes|setDate|toLocale(Date|Time)?String)\(" src`
   no encuentra nada fuera de `src/lib/dates.ts` (si dentro de él hace falta alguno sobre una fecha ya situada en
   la zona del sitio, vale).
3. Un guion tuyo (en la carpeta temporal del sistema, no en el repo) importa `src/lib/dates.ts` y demuestra que
   **todas** sus funciones exportadas dan exactamente el mismo resultado con `TZ=UTC`, `TZ=America/Los_Angeles`,
   `TZ=Asia/Tokyo` y `TZ=Europe/Madrid`, para una lista de instantes que incluya: una noche que abre a las 23:59
   de Madrid en invierno y otra en verano; las 00:30 de Madrid (día distinto en UTC); el último minuto y el primero
   de un mes; y los dos cambios de hora de 2026 (29 de marzo y 25 de octubre). Node 23.6 ejecuta TypeScript sin
   compilar (`node guion.mjs` importando el `.ts` con su ruta completa); la variable `TZ` se pone delante de la
   orden. Si `src/lib/dates.ts` no se pudiera importar así, dilo en el informe y explica cómo lo comprobaste.
4. Con `TZ=Europe/Madrid`, cada función que ya existía devuelve lo mismo que devolvía antes de tu cambio para esos
   mismos instantes (compáralo con la versión anterior del fichero, que puedes copiar a la carpeta temporal antes
   de empezar).
5. `npm run typecheck` sin errores en tus ficheros y `npx eslint` sobre ellos sin nada nuevo.
6. Ningún texto, clase ni maqueta ha cambiado en las páginas y componentes que has tocado: solo llamadas de fecha.

## En el informe, además

- La lista de funciones nuevas de `src/lib/dates.ts`, con su firma y un ejemplo, para que los demás agentes las
  usen.
- La salida del guion del criterio 3 (resumida: cuántas comprobaciones, cuántas iguales) y la del criterio 4.
- Cada sitio donde el código anterior dependía de la zona de la máquina de una forma que **sí** habría dado un
  resultado distinto en un servidor en UTC (fichero, línea y qué habría salido mal).
