# Ficha 4 (buzón): correcciones de la revisión

Los cinco módulos están entregados e integrados (674 pruebas). Esta ronda aplica en el buzón lo que han encontrado
la revisión de corrección y la prueba de uso a ciegas. **Otros cuatro agentes trabajan a la vez**, cada uno en su
módulo: mismas reglas de siempre (skill `barullo-backend-encargo`; Node 26 antepuesto al `PATH` y
`TEST_CONCURRENCY=2`; sin git; tu módulo carga siempre).

**Te pertenece en esta ronda:** `src/modules/inbox/` y `test/inbox/`. Nada más.

Ya existe en lo común `src/lib/schemas.ts` (`MAX_INT`, `zId`, `zIdParam`, `idParams`, `zInteger`, `zSwitch`,
`noContent`, `isoInstant`) y, en `src/lib/text.ts`, `truncateText(value, max?)`. Lee sus firmas en los ficheros.

## 1. Buscar en la bandeja

Quien probó la API a ciegas tuvo que encontrar su mensaje filtrando por estado y mirándolos uno a uno. Añade `q`
a los dos listados, como ya lo tienen los suscriptores:

- `GET /admin/messages?q=`: busca con `contains` en `name`, `email` y `subject`.
- `GET /admin/bookings?q=`: en `name`, `email` y `phone`.

Se combina con `status` y con la paginación (`total` cuenta lo filtrado). Un `q` vacío no filtra. La
`description` dice en qué campos busca.

## 2. Lo que `/docs` no explicaba

- En los tres formularios: que la respuesta no devuelve ningún identificador (a propósito) y dónde aparece el
  envío (`GET /admin/messages`, `/admin/bookings`, `/admin/subscribers`).
- Que los nombres de los campos del formulario están en castellano, como en la web, y que la bandeja los devuelve
  en inglés, con la correspondencia (`nombre` → `name`, `asunto` → `subject`, `mensaje` → `message`, `telefono` →
  `phone`, `fecha` → `preferredDate`, `personas` → `people`, `tipo` → `kind`).

## 3. Piezas compartidas

- `idParams`: usa el de `src/lib/schemas.ts` (hoy `/admin/messages/abc` da otro mensaje que
  `/admin/events/abc`), y `noContent` e `isoInstant` donde tengas los tuyos.
- `trimUserAgent` de `inbox.data.ts`: sustitúyela por `truncateText` de `src/lib/text.ts` y borra la copia.

Los mensajes que ve el cliente pasan a ser los comunes: ajusta las pruebas que los comparen.

## Criterios de aceptación

1. `npm run typecheck` sin errores en tus ficheros.
2. `npm test -- test/inbox test/arch test/auth/admin-guard.test.ts` sin fallos.
3. No has tocado nada fuera de `src/modules/inbox/` y `test/inbox/`.

## Informe

Breve, con el formato de la skill: qué cambiaste en cada punto y el resumen de las pruebas.
