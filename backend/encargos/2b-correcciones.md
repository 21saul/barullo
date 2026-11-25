# Ficha 2B, segunda ronda: dos ajustes de la puerta

La coordinadora ha leído tu código (marcadores, páginas y bloques) y ha pasado tus pruebas (112 de 112). La
entrega se acepta, con tus decisiones propias incluidas (`key` en las salidas de páginas, los 404 públicos sin
caché, el tope de `capacity`, la validación de marcadores que se para en el primer campo). Quedan dos ajustes, que
salen de tus dudas 1 y 2.

Otros agentes siguen trabajando a la vez: mismas reglas de siempre (solo `src/modules/site/` y `test/site/`, tu
módulo carga siempre, `TEST_CONCURRENCY=2`).

## 1. La administración tiene que poder leer las redes y el horario

Era una laguna de la ficha: un panel no puede cargar esas listas sin escribirlas antes. Añade, bajo
`ADMIN_PREFIX` y con la etiqueta `Admin · Sitio`:

| Ruta | Respuesta |
|---|---|
| `GET /site/socials` | `{ items }` con la misma forma que devuelve `PUT /site/socials`: todas las redes, también las inactivas, por `position` |
| `GET /site/hours` | `{ items }` con la misma forma que devuelve `PUT /site/hours`: sin agrupar, en el orden de `WEEKDAYS` |

Sin filas, `{ items: [] }` (no 404).

Pruebas: cada `GET` devuelve lo que guardó su `PUT`, con las inactivas incluidas; sin datos, lista vacía; sin
sesión, 401 (ya lo cubre la prueba general, pero comprueba que las dos rutas están en `app.adminRoutes`).

## 2. Cambiar los ajustes del sitio también cambia los legales

`PUT /admin/site` avisa con `app.notifyChange("site", "legal")`: los textos legales públicos se resuelven con esos
ajustes. Actualiza la prueba del aviso de cambios.

## Criterios de aceptación

1. `npm run typecheck` sin errores en tus ficheros.
2. `npm test -- test/site test/arch test/auth/admin-guard.test.ts` sin fallos.
3. No has tocado nada fuera de `src/modules/site/` y `test/site/`.

## Informe

Breve, con el formato de la skill: qué cambiaste en cada punto y el resumen de las pruebas.
