# Ficha 4 (sitio): correcciones de la revisión

Los cinco módulos están entregados e integrados (674 pruebas). Esta ronda aplica en el sitio lo que han encontrado
la revisión de corrección y la prueba de uso a ciegas. **Otros cuatro agentes trabajan a la vez**, cada uno en su
módulo: mismas reglas de siempre (skill `barullo-backend-encargo`; Node 26 antepuesto al `PATH` y
`TEST_CONCURRENCY=2`; sin git; tu módulo carga siempre).

**Te pertenece en esta ronda:** `src/modules/site/` y `test/site/`. Nada más.

Ya existe en lo común `src/lib/schemas.ts`: `MAX_INT`, `zId`, `zIdParam`, `idParams`, `zInteger`, `zSwitch`,
`noContent`, `isoInstant`. Lee sus firmas en el fichero.

## 1. `PATCH /admin/site`

Cambiar el teléfono obliga hoy a leer los 25 ajustes, quitar dos y devolverlos todos. Añade
`PATCH /admin/site` (etiqueta `Admin · Sitio`):

- Cuerpo: cualquiera de los campos de `PUT /site`, todos opcionales, con las mismas validaciones. Un campo
  ausente no se toca. `null` solo vale en los que lo admiten (`taxId`, `registryInfo`, `orgImageId`). Esquema
  estricto.
- Responde lo mismo que `GET /admin/site`.
- Si todavía no hay fila de ajustes: 404 `not_found` (`El sitio no está configurado todavía: créalo con PUT.`).
- `orgImageId` tiene que existir (400 en su campo).
- Avisa con `app.notifyChange("site", "legal")`.

Pruebas: cambiar solo `phone` deja lo demás intacto y sale en `GET /site`; un campo desconocido, un correo malo o
`name: null` dan 400 y no cambian nada; sin fila, 404; el aviso de cambios.

## 2. Lo que `/docs` no explicaba

- **`PUT /admin/site`**: la `description` dice que sustituye todos los ajustes, que `orgImage` y `updatedAt` (que
  devuelve el `GET`) son de solo lectura y se rechazan, y que para cambiar un solo dato está el `PATCH`.
- **Las sustituciones de lista** (`PUT /site/socials`, `/site/hours`, `/nav/:menu`, `/faq/:group`,
  `/pages/:key/blocks/:group`, `/legal/:id`): cada `description` dice que se manda la lista entera y en su orden,
  que cada elemento lleva solo sus campos editables (los nombra) y que **los elementos se vuelven a crear: sus
  `id` cambian**.
- **Los parámetros de la ruta** `:menu`, `:group` y `:key`: su `description` enumera los valores que valen (los
  de `MENUS`, `FAQ_GROUPS` y `PAGE_KEYS`). El comportamiento no cambia: uno desconocido sigue dando 404.

Comprueba con una prueba que esas descripciones están en `/docs/json`.

## 3. Piezas compartidas

Sustituye las tuyas por las de `src/lib/schemas.ts` donde hagan lo mismo (`idParams` de `legal.schemas.ts`,
el tope de entero de `capacity`, los identificadores de imagen con `zId`, `noContent`, las fechas de salida con
`isoInstant`). Los mensajes que ve el cliente pasan a ser los comunes: ajusta las pruebas que los comparen.

## Criterios de aceptación

1. `npm run typecheck` sin errores en tus ficheros.
2. `npm test -- test/site test/arch test/auth/admin-guard.test.ts` sin fallos.
3. No has tocado nada fuera de `src/modules/site/` y `test/site/`.

## Informe

Breve, con el formato de la skill: qué cambiaste en cada punto y el resumen de las pruebas.
