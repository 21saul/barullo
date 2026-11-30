# Ficha 4 (núcleo): correcciones de la revisión en lo común

Los cinco módulos están entregados e integrados: 674 pruebas, servidor real comprobado, paridad con la web
completa. Esta ronda aplica en **lo común** lo que han encontrado la revisión de corrección y la prueba de uso a
ciegas. Después de ti, los agentes de cada módulo adoptarán las piezas compartidas que crees aquí: tus firmas son
contrato.

Mismo protocolo de siempre (skill `barullo-backend-encargo`): Node 26 antepuesto al `PATH` y
`TEST_CONCURRENCY=2`, desde `backend/`, sin git. **En esta ronda trabajas solo.**

**Te pertenece en esta ronda:** `src/app.ts`, `src/config.ts`, `src/lib/` (ficheros nuevos y los tuyos de la
fase 1a, más `src/lib/text.ts`), `test/core/`, `test/lib/` (ficheros nuevos), `.env.example`. No tocas los
módulos (`src/modules/`), `src/auth/`, `src/db/`, `src/domain/`, el esquema, `package.json`, `seed/`, `scripts/`,
`README.md`, `plan.md`, `encargos/` ni las skills.

## 1. El cuerpo JSON: vacío y UTF-8

Dos fallos con la misma causa, el lector de JSON por defecto de Fastify.

- **Cuerpo vacío.** Una petición sin cuerpo que lleva `content-type: application/json` (lo que hace cualquier
  cliente que pone esa cabecera siempre) da hoy 400 «La petición no se entiende.» en `POST /admin/auth/logout`,
  `POST /admin/events/:id/publish`, `…/unpublish` y en todos los `DELETE`. Tiene que funcionar igual que sin la
  cabecera.
- **Texto que no es UTF-8.** Un cuerpo con bytes que no son UTF-8 válido (el `curl` de Git Bash en Windows manda
  «·» como el byte `B7`) se acepta hoy, y el texto se guarda con el carácter de sustitución «�» y un 200. Tiene que
  rechazarse.

Registra en `src/app.ts` un lector propio para `application/json` (`addContentTypeParser` con
`parseAs: "buffer"`):

1. Cuerpo de cero bytes → `undefined` (sin cuerpo).
2. Decodifica con `new TextDecoder("utf-8", { fatal: true })`. Si falla: 400 `validation_error` con el mensaje
   `El cuerpo no está en UTF-8. Si lo escribes en la consola de Windows, mándalo desde un fichero guardado en UTF-8.`
3. Analiza el texto con **el lector por defecto de Fastify** (`app.getDefaultJsonParser("error", "error")`), para
   conservar su protección contra `__proto__` y `constructor`. Un JSON mal formado sigue dando el 400 de ahora.

El límite de tamaño del cuerpo (el general y el de cada ruta) tiene que seguir dando 413.

Pruebas (`test/core/json-body.test.ts`): cuerpo vacío con la cabecera en una ruta sin cuerpo → se ejecuta; el
byte `B7` suelto dentro de una cadena → 400 con ese mensaje y sin llegar al manejador; UTF-8 válido con «·», «ë»
y un emoji → llega intacto; `{"__proto__":{"x":1}}` → 400; JSON mal formado → 400; cuerpo por encima del límite →
413; un cuerpo vacío en una ruta que **sí** exige cuerpo → 400 de validación con sus campos.

## 2. Producción exige decidir sobre el proxy (`src/config.ts`)

Detrás de un proxy y sin `TRUST_PROXY`, todas las peticiones llegan con la IP del proxy: los límites de envíos y
de intentos pasan a ser globales (el sexto formulario de todo el sitio en diez minutos da 429) y todas las
huellas de IP son la misma.

Con `NODE_ENV=production`, `TRUST_PROXY` pasa a ser **obligatoria**. Admite lo de ahora (direcciones, prefijos,
`loopback`, `linklocal`, `uniquelocal`) y un valor nuevo, `none`, que significa «no hay proxy delante» y deja la
lista vacía. Si falta, el error de configuración dice:
`TRUST_PROXY: es obligatoria en producción. Pon la dirección del proxy que hay delante (por ejemplo, loopback) o none si no hay ninguno.`
Fuera de producción sigue siendo opcional. Actualiza `.env.example` y las pruebas de configuración.

## 3. La URL pública por defecto sigue al puerto (`src/config.ts`)

Hoy `PUBLIC_BASE_URL` vale por defecto `http://localhost:4000` aunque `PORT` sea otro, y las imágenes apuntan a
un puerto donde no hay nadie. Sin `PUBLIC_BASE_URL`, el valor por defecto es `http://localhost:<PORT>` (con
`PORT=0`, `http://localhost:4000`, que es lo de ahora). Actualiza `.env.example` y las pruebas.

## 4. Lo que `/docs` no explicaba (`src/app.ts`)

La prueba de uso a ciegas necesitó el README para todo lo que no es un campo. Añade al documento OpenAPI un
`info.description` (Markdown, en castellano) con lo esencial, en este orden y sin relleno:

- **Sesión**: `POST /api/v1/admin/auth/login` devuelve un `token`; va en `Authorization: Bearer <token>` (botón
  «Authorize»). Todo lo que cuelga de `/api/v1/admin` la exige. Roles `editor` y `admin`.
- **Errores**: siempre `{ error: { code, message, fields? } }`, con la tabla de códigos y su estado.
- **Colecciones**: `{ items }`, y `total`, `page`, `pageSize` cuando hay paginación.
- **Fechas**: sin zona, hora de `Europe/Madrid` (el valor de `config.siteTz`); la respuesta trae el instante en
  UTC y la hora local.
- **Modificar** (`PATCH`): solo lo que cambia; `null` vacía.
- **Sustituir una lista** (`PUT`): la lista entera y en su orden; cada elemento, solo sus campos editables (los
  de solo lectura que devuelve el `GET`, como `id` o `position`, se rechazan); los elementos se vuelven a crear,
  así que sus `id` cambian.
- **Textos**: texto plano en UTF-8; los largos, como lista de párrafos.
- **Imágenes**: el objeto `{ id, src, width, height, alt, focus }`.

Prueba en `test/core/docs.test.ts`: el documento trae esa descripción y nombra `Authorization: Bearer`.

## 5. Piezas de esquema compartidas (`src/lib/schemas.ts`, nuevo)

Los cuatro módulos han definido cada uno las suyas y ya no coinciden (el `:id` de `/admin/messages/abc` da otro
mensaje que el de `/admin/events/abc`; solo uno pone tope al entero). Crea las comunes, con estas firmas:

```ts
/** El mayor entero que cabe en una columna INT de MySQL. */
export const MAX_INT = 2_147_483_647;
/** Identificador en un cuerpo: entero de 1 a MAX_INT. Mensaje: «Tiene que ser un identificador: un número entero positivo.» */
export function zId(): z.ZodType<number>;
/** Lo mismo cuando llega en la URL o en la consulta (texto): admite solo dígitos. */
export function zIdParam(): z.ZodType<number>;
/** Para `params`: { id }. */
export const idParams: z.ZodObject<…>;
/** Entero entre `min` y `max` (por defecto, de 0 a MAX_INT). Mensaje: «Tiene que ser un número entero de <min> a <max>.» */
export function zInteger(options?: { min?: number; max?: number }): z.ZodType<number>;
/** Interruptor de una consulta: "1" o "0". Mensaje: «Tiene que ser 1 o 0.» Sale como boolean. */
export function zSwitch(): z.ZodType<boolean>;
/** Respuesta 204. */
export const noContent: z.ZodNull;
/** Instante ISO en UTC, para esquemas de SALIDA. */
export const isoInstant: z.ZodString;
```

Mira antes cómo lo resolvió cada módulo (`src/modules/agenda/common.schemas.ts`,
`src/modules/media/media.schemas.ts`, `src/modules/inbox/inbox.schemas.ts`, `src/modules/site/legal.schemas.ts`)
y quédate con el comportamiento más estricto de los cuatro; no los modifiques: los adaptará cada agente. Los
esquemas de entrada con `coerce` o `transform` tienen que seguir saliendo bien en `/docs`.

Y en `src/lib/text.ts`, exporta la función que hoy está copiada en `src/auth/sessions.data.ts` y en
`src/modules/inbox/inbox.data.ts`:

```ts
/** Recorta a `max` caracteres (191 por defecto) sin partir un carácter en dos. Vacío o ausente, null. */
export function truncateText(value: string | null | undefined, max?: number): string | null;
```

Pruebas en `test/lib/schemas.test.ts` y en `test/lib/text.test.ts`.

## Criterios de aceptación

1. `npm run typecheck` sin errores.
2. `npm test` completo sin fallos (en esta ronda trabajas solo).
3. Con el servidor real en un puerto libre: `curl -X POST -H "content-type: application/json"
   http://127.0.0.1:<puerto>/api/v1/admin/auth/logout` sin sesión da 401 (no 400), y `/docs/json` trae la
   descripción. Páralo al terminar.
4. No has tocado nada fuera de lo que te pertenece en esta ronda.

## Informe

Con el formato de la skill: qué cambiaste en cada punto, el resumen de las pruebas y **las firmas exportadas
reales** de `src/lib/schemas.ts` y de `truncateText`, copiadas del código, que es lo que usarán los demás.
