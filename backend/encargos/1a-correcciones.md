# Ficha 1a, segunda ronda: correcciones de la puerta

La coordinadora ha comprobado tu entrega (lectura del código, `typecheck`, `npm test`, servidor real). El trabajo
es bueno y se acepta, salvo lo que sigue. Son órdenes cerradas: cúmplelas tal cual, con el mismo protocolo de la
skill `barullo-backend-encargo`.

## 0. Qué ha cambiado desde tu entrega (no lo toques)

- `prisma/schema.prisma` tiene dos campos nuevos (`Page.ogTitle` y `Page.ogDescription`), la migración inicial se
  ha rehecho (`prisma/migrations/20261124043438_init/`) y el cliente está regenerado. La plantilla de pruebas se
  recrea sola porque cambia su huella.
- Tus peticiones: `BEGIN IMMEDIATE` **no** se adopta (se documentará que los scripts con transacciones de lectura y
  escritura se lanzan con el servidor parado); la excepción de `process.env` en `src/db/migrate.ts` queda aceptada;
  `/data/` en `.gitignore` está bien; `C:\AppData` lo borrará el usuario: no lo intentes.

## 1. Prueba intermitente: `test/core/db.test.ts`, caso (d)

En la primera ejecución de la coordinadora falló con
`SyntaxError: Unexpected token 'l', "listo" is not valid JSON` (línea 187). La prueba lee la última línea de la
salida del hijo al llegar `exit`, y `exit` puede dispararse antes de que el lector de líneas haya entregado la
última. Espera al `close` del proceso (cuando ya se han cerrado sus flujos) y al cierre del lector antes de leer
el resultado. Demuéstralo: ejecuta `npm test -- test/core/db.test.ts` **30 veces seguidas** en un bucle y da el
recuento de fallos (tiene que ser 0).

## 2. La cola de la conexión no puede perder nunca el turno

Si `serializeConnection` (`src/db/client.ts`) pierde un turno, todas las consultas del servicio se quedan
esperando para siempre. Añade a `db.test.ts` pruebas que demuestren que no pasa. Cada una termina con una consulta
suelta que tiene que resolverse en menos de 2 s: si no, la prueba falla con un mensaje claro en lugar de colgar la
batería.

| Caso | Situación | Qué se comprueba |
|---|---|---|
| (g) | Una transacción espera el turno más que su `maxWait` (otra lo retiene: `maxWait` de 200 ms frente a un cuerpo de 800 ms) | Falla, y después la conexión sigue funcionando |
| (h) | El cuerpo de una transacción tarda más que su `timeout` (300 ms) | Se deshace: lo que escribió no queda, y después la conexión sigue funcionando |
| (i) | El mal uso: dentro de `$transaction`, una consulta por `db` en lugar de por `tx` (con `timeout` corto, para no esperar 5 s) | La transacción falla, y después la conexión sigue funcionando |
| (j) | Tras una transacción cuyo cuerpo lanza, veinte consultas en paralelo | Se resuelven todas |

Si alguno de los casos deja el turno perdido, corrige `client.ts` y explica en el informe qué camino de Prisma lo
provocaba.

## 3. `fieldErrorsOf` exportada (`src/lib/error-handler.ts`)

```ts
/** Mensajes por campo de un error de validación de esquema. Si el error no lo es, {}. */
export function fieldErrorsOf(error: unknown): FieldErrors;
```

Recibe el error de validación de una petición: el que llega al manejador de errores o el que Fastify deja en
`request.validationError` cuando la ruta lleva `attachValidation: true`. Aplica las mismas reglas que ya usa el
manejador (ruta con puntos; `_` para lo que no tiene campo). La función interna que hoy recibe la lista de
incidencias puede seguir, privada y con otro nombre. La usarán los formularios públicos para dar su propio mensaje
general.

Prueba en `errors.test.ts`: una ruta con `attachValidation: true` cuyo manejador hace
`if (request.validationError) throw errors.validation("Mensaje propio.", fieldErrorsOf(request.validationError))`
responde 400 con `Mensaje propio.` y con los mensajes en sus campos; y `fieldErrorsOf(new Error("x"))` es `{}`.

## 4. El registro no puede llevar datos personales

Hoy un error no controlado se registra entero (`{ err: error }`). Los errores de Prisma llevan en el mensaje los
argumentos de la consulta (correos, nombres, mensajes de un formulario).

Cambia el manejador: de un error cuyo `name` empiece por `PrismaClient` se registra **solo** el tipo (`name`), el
`code` si lo tiene, el modelo (`meta.modelName`) si lo tiene, y la pila **sin el mensaje** (únicamente las líneas
`at …`). Nunca `message` ni `meta` entero. Los demás errores se registran como hasta ahora.

Prueba en `logging.test.ts`, con `logStream` y nivel `error`: una ruta de prueba que provoca (a) un error de
validación de Prisma (un `create` con un campo de tipo incorrecto, forzado con una conversión de tipos) y otra que
provoca (b) una clave única repetida, las dos con el valor `persona@ejemplo.es` entre los datos. En los dos casos:
la respuesta es el 500 genérico, lo registrado contiene el tipo del error y **no** contiene `persona@ejemplo.es`.

## 5. Clave del límite de intentos (`src/app.ts`)

Quita el `keyGenerator` propio. La orden de la ficha («clave por `request.ip`») era peor que el valor por defecto
del complemento, que ya usa `request.ip` normalizada y agrupa las IPv6 por `/64`. Deja un comentario de una línea
que lo diga. La prueba del 429 tiene que seguir pasando.

## 6. Regla nueva en `test/arch/layers.test.ts`: el reloj

En `src/modules/` y en `src/auth/` no puede aparecer `Date.now(` ni `new Date()` **sin argumentos**: el instante
actual se pide con `app.now()` o `ctx.now`, porque las pruebas fijan el reloj. `new Date(valor)` sí vale. Con su
caso de «la comprobación detecta una infracción», como las demás reglas.

## 7. Scripts nuevos (`package.json` y `README.md`)

Añade, después de `content:export`:

```json
"verify:content": "tsx seed/verify/content.ts",
"verify:parity": "tsx seed/verify/parity.ts",
```

Y sus dos filas en la tabla de scripts del README: «Comprueba que el contenido transcrito coincide con su origen
en la web» y «Comprueba la API en marcha contra los datos de origen (`-- --url http://127.0.0.1:4000`)». Si el
README cita la carpeta de la migración, ahora es `20261124043438_init`.

## Criterios de aceptación

1. `npm run typecheck` sin errores.
2. `npm test` completo, **5 veces seguidas**, sin ningún fallo.
3. El bucle de 30 ejecuciones de `db.test.ts`, sin ningún fallo.
4. Cada punto de 2 a 6 tiene su prueba, y pasa.
5. No has tocado el esquema, las migraciones, `encargos/`, `plan.md`, las skills ni nada fuera de `backend/`.

## Informe

Breve, con el formato de la skill, solo de esta ronda: qué cambiaste en cada punto, los recuentos de los bucles y,
si lo hubo, el caso de turno perdido y su arreglo. Añade las firmas exportadas que hayan cambiado.
