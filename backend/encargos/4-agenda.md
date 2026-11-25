# Ficha 4 (agenda): correcciones de la revisión

Los cinco módulos están entregados e integrados (674 pruebas). Esta ronda aplica en la agenda lo que han
encontrado la revisión de corrección y la prueba de uso a ciegas. **Otros cuatro agentes trabajan a la vez**, cada
uno en su módulo: mismas reglas de siempre (skill `barullo-backend-encargo`; Node 26 antepuesto al `PATH` y
`TEST_CONCURRENCY=2`; sin git; tu módulo carga siempre).

**Te pertenece en esta ronda:** `src/modules/agenda/` y `test/agenda/`. Nada más.

Dos cosas que han cambiado sin ti y que ya están en tu código o en lo común:

- `test/agenda/events.admin.test.ts` (criterio 12): la coordinadora cambió la comparación exacta de la lista de
  rutas por «están todas las de la agenda», porque bajo `/admin/events` cuelga también
  `PUT /admin/events/:id/photos`, que es del módulo de imágenes. No lo deshagas.
- `src/lib/schemas.ts` (nuevo): `MAX_INT`, `zId`, `zIdParam`, `idParams`, `zInteger`, `zSwitch`, `noContent`,
  `isoInstant`. Lee sus firmas en el fichero.

## 1. La fecha de cambio de una noche tiene que moverse con todo lo que cambia su ficha

`/events/slugs` da `updatedAt` para el sitemap. Hoy lo mueven las escrituras de la propia noche, pero no las que
cambian su ficha pública desde fuera: renombrar un artista, cambiar sus enlaces o editar la dirección de una sala.

- En `events.data.ts`, una función exportada `touchEvents(tx: Tx, where: Prisma.EventWhereInput, now: Date):
  Promise<void>` que pone `updatedAt` a `now` en las noches que cumplan `where`. Úsala en todos los sitios de la
  agenda donde hoy se pone `updatedAt` a mano.
- Modificar un artista (`PATCH /admin/artists/:id`) toca, en la misma transacción, las noches en cuyo line-up
  está. Modificar una sala (`PATCH /admin/venues/:id`), las noches que la usan.

Pruebas: tras modificar un artista o una sala, `GET /events/slugs` da el `updatedAt` nuevo en sus noches y el de
antes en las demás.

## 2. `GET /albums` con `limit`

Devuelve todos los álbumes con todas sus fotos, sin tope. Añade `limit` (de 1 a 100, opcional), como en
`GET /events`: los más recientes. Sin `limit` se comporta como ahora (la galería de la web los pinta todos).
Dilo en la `description`.

## 3. Lo que `/docs` no explicaba

Quien probó la API a ciegas tuvo que adivinar esto. Ponlo en las descripciones de los campos o de las rutas:

- **`room` y `venueId`**: `room` es el texto que se muestra tal cual («Kingston Club · Vigo») y es lo que exige
  la publicación; `venueId` es opcional y enlaza los datos del sitio (dirección, coordenadas) para buscadores y
  mapas. Uno no se deduce del otro. Hoy la descripción de `room` dice «vacío se guarda como texto vacío» y a la
  vez el esquema exige un carácter: deja claro que `null` (o una cadena vacía) lo vacía.
- **`coverId`**: cualquier imagen que exista; no tiene por qué ser una foto del álbum.
- **`flyerId`**: se sube antes con `POST /admin/media` (`kind=cartel`) y se enlaza aquí.
- **`startsAt` y `endsAt`**: sin zona, hora de Madrid; `endsAt` es el cierre y es obligatorio.
- **El 409** de `POST` y `PATCH /admin/events`: slug repetido.
- **`lineup` y `genres`**: enviar la lista la sustituye entera; no enviarla no la toca.

Y un **ejemplo** de cuerpo en `POST /admin/events` (con `.meta({ examples: [...] })` o como lo admita el
proveedor): tiene que verse en `/docs/json`. Compruébalo con una prueba.

## 4. Piezas compartidas

`common.schemas.ts` definía las suyas. Sustituye las que ahora están en `src/lib/schemas.ts` (`MAX_INT`,
`isoInstant`, `zInteger`, `idParams`, `zSwitch`, `noContent` y los identificadores de referencia con `zId`) por
las comunes, y deja en `common.schemas.ts` solo lo que es de la agenda (`slugParams`…). Los mensajes que ve el
cliente pasan a ser los comunes: ajusta las pruebas que los comparen.

## Criterios de aceptación

1. `npm run typecheck` sin errores en tus ficheros.
2. `npm test -- test/agenda test/arch test/auth/admin-guard.test.ts` sin fallos.
3. No has tocado nada fuera de `src/modules/agenda/` y `test/agenda/`.

## Informe

Breve, con el formato de la skill: qué cambiaste en cada punto, la firma de `touchEvents` y el resumen de las
pruebas.
