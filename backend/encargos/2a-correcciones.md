# Ficha 2A, segunda ronda: un ajuste de la puerta

La coordinadora ha leído tu capa de datos y ha pasado tus pruebas (59 de 59). La entrega se acepta, con tus
decisiones propias incluidas (la regla del `PATCH` sobre una noche publicada, `updatedAt` con el reloj inyectable,
el singular en los 409, el fichero `common.schemas.ts`). Queda un ajuste, que sale de tu primera duda.

Otros agentes siguen trabajando a la vez: mismas reglas de siempre (solo `src/modules/agenda/` y `test/agenda/`, tu
módulo carga siempre, `TEST_CONCURRENCY=2`).

## 1. El orden por nombre no puede depender del motor

Hoy los artistas y las salas se ordenan por nombre en la base: en SQLite, «Ángel» y «alba» van después de «Zeta»,
y en MySQL no. El orden tiene que ser el alfabético del castellano en los dos.

- En `artists.data.ts` y `venues.data.ts`, las listas que hoy se ordenan por `name` se ordenan **en memoria**, con
  un `Intl.Collator("es", { sensitivity: "base", numeric: true })` y el `id` como desempate. Son listas cortas y
  sin paginar. La consulta a la base lleva su `orderBy` por `id`, para que el resultado de partida sea estable.
- `GET /artists?resident=1`: primero los que tienen `position`, de menor a mayor; después los que no la tienen;
  dentro de cada grupo, por nombre con el mismo criterio.
- El listado paginado de noches no cambia (se ordena por fecha).

Pruebas (en `artists.test.ts` y `venues.test.ts`): con «Zeta», «alba», «Ángel» y «Óscar 2» y «Óscar 10», el orden
es `alba`, `Ángel`, `Óscar 2`, `Óscar 10`, `Zeta`; los residentes sin `position` van después de los que la tienen.

## Criterios de aceptación

1. `npm run typecheck` sin errores en tus ficheros.
2. `npm test -- test/agenda test/arch test/auth/admin-guard.test.ts` sin fallos.
3. No has tocado nada fuera de `src/modules/agenda/` y `test/agenda/`.

## Informe

Breve, con el formato de la skill: qué cambiaste y el resumen de las pruebas.
