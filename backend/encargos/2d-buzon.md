# Ficha 2D: buzón (los tres formularios públicos y su bandeja)

Eres un subagente del backend de Barullo. Esta ficha es tu encargo completo. Las decisiones de diseño ya están
tomadas: cúmplelas tal cual. Trabajas **a la vez que otros cuatro agentes** (agenda, sitio, imágenes y carga
inicial), cada uno en sus carpetas. Antes de escribir nada:

1. Carga la skill `barullo-backend-encargo` (protocolo e informe) y la skill `barullo-backend` (convenciones), con
   **todas** sus referencias (`prisma7.md`, `modulo.md`, `utilidades.md`, `pruebas.md`).
2. Lee de `backend/plan.md`: §4.3, §5.3 (Buzón), §6.3, §6.4 y §11.
3. Lee entero `src/app/actions.ts` de la **web** (raíz del repo): son los formularios que esta API pasa a guardar.
   Y, en `backend/`, `prisma/schema.prisma`, `src/lib/error-handler.ts`, `src/domain/lists.ts` y los ficheros de
   `src/lib/`, `src/auth/index.ts` y `test/helpers/` que vas a usar.

## 0. Qué te pertenece

`src/modules/inbox/` y `test/inbox/`. Nada más. `src/modules/inbox/index.ts` ya existe vacío: lo llenas tú.

| Fichero | Contenido |
|---|---|
| `index.ts` | `inboxModule`: registra los formularios bajo `API_PREFIX` y la bandeja bajo `ADMIN_PREFIX` |
| `forms.schemas.ts` · `forms.routes.ts` | Los tres formularios públicos |
| `inbox.schemas.ts` · `inbox.data.ts` · `inbox.routes.ts` | La bandeja de administración (y las escrituras de los formularios) |
| `ip-hash.ts` | La huella de la IP |
| `csv.ts` | La exportación |

## 1. Formularios públicos (etiqueta `Público · Formularios`)

Reciben JSON. Los nombres de los campos son **los mismos que usan hoy los formularios de la web**; en la base van
en inglés y la traducción se hace en la ruta.

| Ruta | Campos | Respuesta correcta (200) |
|---|---|---|
| `POST /subscribe` | `email`, `source` (opcional) | `{ "ok": true, "message": "Apuntado. Un correo a la semana, y te das de baja con un clic." }` |
| `POST /contact` | `nombre`, `email`, `asunto`, `mensaje` | `{ "ok": true, "message": "Mensaje enviado. Te respondemos en 24-48 h." }` |
| `POST /booking` | `nombre`, `email`, `telefono`, `fecha`, `personas`, `tipo`, `mensaje` (opcional) | `{ "ok": true, "message": "Solicitud recibida. Te confirmamos disponibilidad por teléfono o correo." }` |

Los tres admiten además el campo trampa (§1.3).

### 1.1 Validación

Las reglas y los mensajes salen de `src/app/actions.ts:14-33`, **letra a letra** donde ese fichero define un
mensaje. Donde no lo define (usa el de zod por defecto), se pone el de esta tabla. Todos los textos se normalizan
(`normalizeText`) antes de validar.

| Campo | Regla | Mensaje |
|---|---|---|
| `email` | `zEmail(…)` (queda en minúsculas y recortado) | `Revisa el correo: no parece válido.` |
| `nombre` | mínimo 2 | `Dinos cómo te llamas.` |
| | máximo 120 | `Como mucho 120 caracteres.` |
| `asunto` | de 1 a 191, una línea | `Elige un asunto.` |
| `mensaje` (contacto) | mínimo 10 | `Cuéntanos un poco más (mínimo 10 caracteres).` |
| | máximo 5000 | `Como mucho 5000 caracteres.` |
| `telefono` | mínimo 9 | `Necesitamos un teléfono de contacto.` |
| | máximo 191 | `Como mucho 191 caracteres.` |
| `fecha` | no vacía | `Elige una fecha.` |
| | día real `AAAA-MM-DD` (`isValidDay`) | `La fecha no es válida.` |
| `personas` | entero de 1 a 500; llega como número o como texto numérico | `Indica cuántas personas, entre 1 y 500.` |
| `tipo` | de 1 a 191, una línea | `Elige un tipo de noche.` |
| `mensaje` (propuesta) | opcional; máximo 5000; vacío se guarda como `null` | `Como mucho 5000 caracteres.` |
| `source` | opcional; hasta 60, una línea | `Como mucho 60 caracteres.` |

Un envío que no valida responde **400** con nuestra forma de error, el mensaje general de `actions.ts:44` y los
mensajes por campo:

```json
{ "error": { "code": "validation_error", "message": "Falta algún dato. Revisa lo marcado y vuelve a enviar.",
             "fields": { "nombre": ["Dinos cómo te llamas."], "email": ["Revisa el correo: no parece válido."] } } }
```

Para que el mensaje general sea ese y no el genérico del servicio, las tres rutas declaran su cuerpo en `schema`
(así sale en la documentación y se valida) con `attachValidation: true`, y el manejador, si hay
`request.validationError`, lanza `errors.validation(<ese mensaje>, fieldErrorsOf(request.validationError))`.
`fieldErrorsOf` está en `src/lib/error-handler.ts`.

### 1.2 Qué se guarda

- **`/subscribe`**: la respuesta es **siempre la misma**, exista o no el correo. Si no existía, se crea
  (`status` `activo`, `consentAt` = `ctx.now`, `unsubscribeToken` = 32 bytes aleatorios en base64url, `source`,
  `ipHash`). Si existía de baja, vuelve a `activo` y se renueva `consentAt`. Si existía activo, no cambia nada.
  Apuntarse dos veces no falla ni duplica, tampoco con dos peticiones a la vez (trata la clave única repetida como
  «ya existía»).
- **`/contact`** → `ContactMessage`: `name`, `email`, `subject`, `message`, `status` `nuevo`, `ipHash`,
  `userAgent` (recortado a 191; `null` si no viene).
- **`/booking`** → `BookingRequest`: `name`, `email`, `phone`, `preferredDate`, `people`, `kind`, `message`,
  `status` `nueva`, `ipHash`.

### 1.3 Protección

- **Campo trampa**: se llama `website`. Es un campo oculto que una persona nunca rellena. Si llega con contenido
  (hasta 200 caracteres; más, se rechaza como cualquier validación), la respuesta es **la de éxito**, y el envío se
  guarda con `status` `spam` (contacto y propuesta) o **no se guarda** (boletín).
- **Límite de envíos por IP**: cada ruta, `config: { rateLimit: { max: 5, timeWindow: "10 minutes" } }`. Superado,
  429 `rate_limited`.
- **Tamaño del cuerpo**: `bodyLimit` de 16 KiB en las tres rutas. Superado, 413 `payload_too_large`.
- **La IP nunca se guarda en claro**: `ipHash(config.ipHashSecret, request.ip)` es un HMAC-SHA-256 en
  hexadecimal (64 caracteres).

  ```ts
  export function ipHash(secret: string, ip: string): string;
  ```
- Nada de esto escribe en el registro correos, nombres ni mensajes.

## 2. Bandeja (bajo `ADMIN_PREFIX`, etiqueta `Admin · Buzón`)

Un `editor` lee y clasifica. **Solo un `admin` borra entradas y exporta suscriptores** (son datos personales):
esas rutas llevan `preHandler: app.requireAdmin`.

| Ruta | Entrada | Respuesta | Rol |
|---|---|---|---|
| `GET /inbox/summary` | — | `{ messages: { nuevo, leido, respondido, archivado, spam }, bookings: { nueva, "en-curso", aceptada, descartada, spam }, subscribers: { activo, baja } }` (recuentos) | editor |
| `GET /subscribers` | `status`, `q`, `page`, `pageSize` | `pageOf(subscriber)`, por `createdAt` descendente | editor |
| `PATCH /subscribers/:id` | `{ status }` | `subscriber` | editor |
| `DELETE /subscribers/:id` | | 204 | **admin** |
| `GET /subscribers/export.csv` | `status` | Fichero CSV | **admin** |
| `GET /messages` | `status`, `page`, `pageSize` | `pageOf(message)`, por `createdAt` descendente | editor |
| `GET /messages/:id` | | `message` | editor |
| `PATCH /messages/:id` | `{ status }` | `message` | editor |
| `DELETE /messages/:id` | | 204 | **admin** |
| `GET /bookings` | `status`, `page`, `pageSize` | `pageOf(booking)`, por `createdAt` descendente | editor |
| `GET /bookings/:id` | | `booking` | editor |
| `PATCH /bookings/:id` | `{ status }` | `booking` | editor |
| `DELETE /bookings/:id` | | 204 | **admin** |

- Formas (nombres en inglés, como la tabla):
  - `subscriber`: `id`, `email`, `status`, `source`, `consentAt`, `createdAt`, `updatedAt`. Ni `ipHash` ni
    `unsubscribeToken` salen por la API.
  - `message`: `id`, `name`, `email`, `subject`, `message`, `status`, `userAgent`, `createdAt`, `updatedAt`.
  - `booking`: `id`, `name`, `email`, `phone`, `preferredDate`, `people`, `kind`, `message`, `status`,
    `createdAt`, `updatedAt`.
- `status` se valida con su lista (`zSubscriberStatus`, `zMessageStatus`, `zBookingStatus`), en los filtros y en
  los `PATCH`. `q` busca con `contains` en el correo.
- Declara `/subscribers/export.csv` de modo que no la capture `/subscribers/:id`.

### 2.1 Exportación CSV (`csv.ts`)

```ts
/** Una celda segura: neutraliza fórmulas y aplica las comillas de RFC 4180. */
export function csvCell(value: string | number | null | undefined): string;
export function toCsv(header: readonly string[], rows: readonly (readonly (string | number | null)[])[]): string;
```

- Columnas: `email`, `status`, `source`, `consentAt`, `createdAt` (instantes en ISO UTC). Primera fila, los nombres.
  Filas por `createdAt` ascendente.
- **Inyección de fórmulas**: una celda que empieza por `=`, `+`, `-`, `@`, tabulador o retorno de carro se
  neutraliza anteponiéndole un apóstrofo (`'`).
- Comillas dobles alrededor de las celdas con comas, comillas, saltos de línea o espacios en los extremos; las
  comillas interiores, duplicadas. Líneas terminadas en `\r\n`. El fichero empieza por la marca BOM de UTF-8 (para
  que Excel lo abra bien).
- Cabeceras: `Content-Type: text/csv; charset=utf-8` y
  `Content-Disposition: attachment; filename="suscriptores-<AAAA-MM-DD>.csv"` con el día local
  (`toLocalDay(ctx.now, config.siteTz)`).

## 3. Pruebas (`test/inbox/`)

Usa `createTestApp` y `authHeader` (con los dos roles). Reparto sugerido: `subscribe.test.ts`, `contact.test.ts`,
`booking.test.ts`, `protection.test.ts`, `inbox.test.ts`, `csv.test.ts`.

## 4. Criterios de aceptación

1. Los mensajes de validación y de éxito son, letra a letra, los de `actions.ts` (los seis mensajes que define y
   los dos de éxito), y el mensaje general de un envío inválido es el de `actions.ts:44`. Una prueba los compara
   con el texto copiado del fichero.
2. Apuntarse dos veces con el mismo correo no falla ni duplica; quien estaba de baja vuelve a estar activo. La
   respuesta no revela si el correo existía: mismo estado y mismo cuerpo en los tres casos.
3. El correo se guarda en minúsculas y sin espacios (`  Ana@Ejemplo.ES ` → `ana@ejemplo.es`), y así se detecta
   como repetido.
4. Con el campo trampa relleno, la respuesta es de éxito y el envío queda como `spam` (contacto, propuesta) o no
   se guarda (boletín).
5. Superado el límite de envíos, 429. Cuerpo demasiado grande, 413.
6. `personas` fuera de 1–500 (0, 501, 2,5, `abc`) o `fecha` que no es un día válido (`2026-02-30`, `mañana`, vacía)
   se rechazan. `personas` como texto `"8"` se acepta y se guarda como número.
7. La IP nunca aparece en claro en la base: se busca la IP de la petición en todas las columnas de las tres tablas
   y no está; `ipHash` mide 64 caracteres y cambia con el secreto.
8. La bandeja pagina y filtra por estado. `editor` no puede borrar ni exportar (403); `admin` sí.
9. En el CSV, una celda que empieza por `=` sale neutralizada (y también `+`, `-`, `@`); una con comas y comillas
   sale bien entrecomillada. Se prueba `csvCell` suelta y la exportación entera con un suscriptor cuyo `source` es
   `=HYPERLINK("http://x")`.
10. Sin sesión, toda la bandeja da 401.
11. Los límites de longitud: nombre de 121 caracteres y mensaje de 5001 se rechazan; de 120 y 5000 entran.
12. Ni `ipHash` ni `unsubscribeToken` aparecen en ninguna respuesta de la API.
13. `npm test -- test/inbox` sin fallos, `npm test -- test/arch test/auth/admin-guard.test.ts` sin fallos, y
    ningún error de tipos en tus ficheros.

## 5. Qué debe traer el informe

Además de lo que pide la skill del encargo: la tabla de rutas creadas; los límites elegidos; el nombre del campo
trampa; y las dudas.
