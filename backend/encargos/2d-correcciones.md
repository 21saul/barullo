# Ficha 2D, segunda ronda: tres ajustes de la puerta

La coordinadora ha leído tu código y ha pasado tus pruebas (61 de 61) y la de cabeceras. La entrega se acepta.
Quedan tres ajustes, que salen de tus propias dudas 2, 3 y 11. El resto de dudas quedan aceptadas tal como están
(los comodines de `q`, el apóstrofo en un correo que empiece por `+` o `-`, el límite por ruta y en memoria, la
fecha pasada). `trimUserAgent` repetida se unificará en la fase de limpieza: no la toques.

Otros agentes siguen trabajando a la vez: mismas reglas de siempre (solo `src/modules/inbox/` y `test/inbox/`, tu
módulo carga siempre, `TEST_CONCURRENCY=2`).

## 1. El cuerpo de los formularios: 32 KiB

Un mensaje válido de 5000 caracteres puede pasar de 16 KiB (caracteres de 3 bytes, o un cliente que escapa lo que
no es ASCII como `\uXXXX`), y un envío válido no puede rechazarse por tamaño. Sube el límite de los tres
formularios a **32 KiB** y actualiza el texto de las descripciones.

Pruebas: un mensaje de contacto de 5000 caracteres de 3 bytes (por ejemplo `日`) entra; el mismo mensaje escapado
como `\uXXXX` en el cuerpo, también; un cuerpo de 32 KiB más un byte da 413.

## 2. La exportación CSV, también con punto y coma

Excel en español abre en una sola columna un CSV separado por comas. `GET /subscribers/export.csv` admite un
parámetro nuevo, `separator`: `comma` (por defecto, el de ahora) o `semicolon`.

```ts
export function toCsv(
  header: readonly string[],
  rows: readonly (readonly (string | number | null)[])[],
  options?: { separator?: "," | ";" },
): string;
```

Con `;`, una celda que contenga `;` va entre comillas (y una que solo contenga comas, no hace falta). El resto de
reglas no cambia (fórmulas neutralizadas, CRLF, BOM). La `description` de la ruta dice para qué sirve cada uno:
comas para importar en una herramienta de correo, punto y coma para abrir con doble clic en un Excel en español.
Un valor que no sea ninguno de los dos, 400 en `separator`.

Pruebas: la exportación con `separator=semicolon` separa por `;` y entrecomilla una celda con `;`; `csvCell` y
`toCsv` sueltas con los dos separadores; un valor desconocido da 400.

## 3. El rol se comprueba antes que la entrada

En las rutas solo para `admin` (borrar suscriptores, mensajes y propuestas; exportar), cambia
`preHandler: app.requireAdmin` por **`onRequest: app.requireAdmin`**. La guarda de sesión se pone delante sola, así
que `request.user` ya está cuando se ejecuta. Con eso el rol se comprueba antes de leer y validar la entrada.

Prueba: un `editor` recibe 403 (no 400) en `DELETE /messages/abc` y en `GET /subscribers/export.csv?status=nada`;
un `admin` recibe 400 en los dos.

## Criterios de aceptación

1. `npm run typecheck` sin errores en tus ficheros.
2. `npm test -- test/inbox test/arch test/auth/admin-guard.test.ts` sin fallos.
3. No has tocado nada fuera de `src/modules/inbox/` y `test/inbox/`.

## Informe

Breve, con el formato de la skill: qué cambiaste en cada punto, el resumen de las pruebas y la firma de `toCsv`.
