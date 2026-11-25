# Ficha 4 (limpieza): reutilización, simplificación, eficiencia y altura

El backend está entregado, integrado y revisado: 713 pruebas en verde y `typecheck` limpio. Cuatro revisores de
solo lectura han señalado duplicación y trabajo de más. Esta ficha es lo que la coordinadora ha decidido aplicar.

**Regla de esta ronda: no cambia ningún comportamiento ni ningún contrato.** Ni rutas, ni formas de respuesta, ni
códigos, ni un solo mensaje que vea el cliente. Las pruebas existentes tienen que pasar **sin tocarlas** (salvo
una importación que cambie de sitio). Si un punto no se puede hacer sin cambiar algo de eso, no lo hagas y dilo.

Protocolo de siempre (skill `barullo-backend-encargo` y skill `barullo-backend` con sus referencias): Node 26
antepuesto al `PATH`, desde `backend/`, sin git. **Trabajas solo**: puedes tocar `src/`, `seed/` y `scripts/`, y
en `test/` únicamente importaciones. No tocas el esquema, `package.json`, `README.md`, `plan.md`, `encargos/` ni
las skills. Pasa `npm run typecheck` y las pruebas de la carpeta afectada después de cada bloque, no todo al final.

## A. Piezas comunes nuevas

1. **`src/domain/lists.ts`**: dos funciones, y con ellas se sustituyen las copias.

   ```ts
   export function isOneOf<T extends string>(values: readonly T[], value: string): value is T;
   /** El valor guardado, si es de la lista. Si no, la fila está mal: lanza un Error (500) que dice dónde. */
   export function storedValue<T extends string>(values: readonly T[], value: string, where: string): T;
   ```

   Sustituyen a `listValue` (`agenda/events.data.ts`), `knownStatus` (`inbox/inbox.data.ts`), `mediaKindOf`
   (`media/media.data.ts`), `ticketProviderOf` y `networkOf` (`site/settings.data.ts`), `isRole`
   (`auth/users.data.ts`), y a las búsquedas con 404 de `site/pages.data.ts` (`pageKeyOf`), `site/faq.data.ts` y
   `site/settings.data.ts` (menú), que conservan cada una su mensaje de 404.

2. **`src/lib/db-errors.ts`** (nuevo): la traducción de los errores de Prisma que hoy está copiada.

   ```ts
   /** Ejecuta `work`; si la fila a modificar o borrar no existe (P2025), 404 con `message`. */
   export function orNotFound<T>(message: string, work: () => Promise<T>): Promise<T>;
   /** Ejecuta `work`; si choca una clave única (P2002), 409 con `message`. */
   export function orConflict<T>(message: string, work: () => Promise<T>): Promise<T>;
   ```

   Sustituyen a los ocho `try/catch` de `isRecordNotFound` (`inbox/inbox.data.ts`, `agenda/events.data.ts`,
   `media/media.data.ts`…) y a los `withSlugConflict` de artistas, salas y noches y los dos en línea de
   `site/legal.data.ts`. Cada sitio sigue pasando **su** mensaje.

3. **`src/lib/pagination.ts`**: `pageResult<T>(items: T[], total: number, pagination: Pagination)` y el tipo
   `PageResult<T>`. Sustituyen a `PageOut` y `pageFrom` del buzón y al objeto montado a mano en `listMedia`.

4. **`src/lib/shared.data.ts`** (nuevo; es capa de datos, puede usar Prisma): lo que un módulo necesita de las
   tablas de otro, para que ningún módulo importe de otro ni repita la consulta.

   ```ts
   /** Pone `updatedAt` a `now` en las noches que cumplan `where` (es lo que da /events/slugs al sitemap). */
   export function touchEvents(tx: DbOrTx, where: Prisma.EventWhereInput, now: Date): Promise<void>;
   export function eventExists(db: DbOrTx, id: number): Promise<boolean>;
   /** De `ids`, los que no son de ninguna imagen. */
   export function missingMediaIds(db: DbOrTx, ids: readonly number[]): Promise<Set<number>>;
   ```

   - `touchEvents` sale de `agenda/events.data.ts` (que la importa de aquí) y la usan también
     `media/media.data.ts` y `media/album.data.ts`, que hoy actualizan la noche a mano.
   - `eventExists` sustituye a los `event.count` de media.
   - `missingMediaIds` sustituye a las cuatro comprobaciones de «la imagen existe» (`assertMediaExists` de
     `site/settings.data.ts`, `checkPhoto` de artistas, las dos de `checkReferences` de noches y
     `assertBlockMediaExists` de páginas). **Cada sitio conserva su mensaje**: hoy la agenda dice «Esa imagen no
     existe.» y el sitio «No existe esa imagen.», y así tiene que seguir.

5. **`src/modules/site/markers.ts` pasa a `src/domain/markers.ts`**: la siembra lo importa, y la siembra no debe
   depender de un fichero interno de un módulo. Actualiza las importaciones (`site/legal.*`, `seed/lib/build.ts`,
   `seed/verify/content.ts`, `test/site/markers.test.ts`).

## B. Imágenes (`src/modules/media/`)

1. `media.routes.ts`: la comprobación del carácter `U+FFFD` está **duplicada línea por línea** (con su
   comentario). Deja una.
2. `watermark.ts`: los dos SVG teñidos (logo y sombra) se preparan **una vez** (al comprobar el wordmark o con una
   pequeña memoria por `wordmarkSvg`), no en cada foto; y la altura del logo sale de
   `toBuffer({ resolveWithObject: true })` en lugar de volver a abrir el PNG para leer su cabecera. El resultado
   tiene que seguir siendo idéntico byte a byte (lo vigila `test/media/parity.test.ts`).
3. `media.data.ts`:
   - la comprobación «la noche existe y el álbum no está lleno» está escrita dos veces (antes de tratar la imagen
     y dentro de la transacción): una sola función que recibe `DbOrTx`, llamada en los dos momentos;
   - dentro de la transacción, `photo.count` y `photo.aggregate` sobre el mismo álbum pasan a ser **un**
     `aggregate` con `_count` y `_max`;
   - `saveUpload` no vuelve a llamar a `sniffImage`: `ProcessedImage` lleva la extensión del original
     (`originalExt`);
   - `listCredits`: el `flatMap` con una rama que nunca se cumple pasa a ser un `map`.
4. `album.data.ts`: la respuesta se construye con las imágenes ya leídas al validar (seleccionándolas con
   `mediaSelect`), en el orden de `mediaIds`, sin la segunda consulta.

## C. Agenda (`src/modules/agenda/`)

1. `events.data.ts`:
   - los tres listados públicos casi iguales pasan por una función privada común (`where`, `orderBy`, `limit`);
   - `publishedWhere()` es una función sin parámetros que devuelve una constante, y `upcomingWhere` y `pastWhere`
     repiten su contenido: una constante que las dos extienden;
   - la ordenación final de `listUpcomingMonths` sobra (las filas ya llegan por fecha): quítala;
   - `toVenueOut` copia campo a campo una fila que ya tiene esa forma por su `select`: devuelve la fila;
   - en `checkReferences`, el bloque «contar y apuntar el problema» repetido tres veces;
   - `publishEvent` y `unpublishEvent` hacen un `update` y después `touchEvents` sobre la misma fila: una sola
     escritura.

## D. Sitio (`src/modules/site/`)

1. `settings.data.ts`:
   - `getPublicSite` y `getAdminSite` repiten la lectura con 404: una función privada;
   - el literal `[{ position: "asc" }, { id: "asc" }]` aparece seis veces: una constante;
   - `putSite` y `patchSite` repiten el mapeo de 25 campos: una función privada que devuelve los campos a partir
     de la entrada. **Los campos se siguen nombrando uno a uno**: no se pasa el cuerpo a Prisma (`data: input`).
2. `pages.data.ts`, `listAdminPages`: no trae todas las filas de bloque para contarlas; cuenta con un `groupBy`
   por página y grupo (o, si `groupBy` da problemas con el adaptador, con un `Map` construido una vez).

## E. Buzón (`src/modules/inbox/`)

1. `forms.routes.ts`: las tres rutas repiten `attachValidation: true` y la guarda
   `if (request.validationError) …` dentro del manejador; una ruta nueva que la olvide recibiría el cuerpo sin
   validar. Pásalo a un `setErrorHandler` del complemento `formsRoutes`, que convierta el error de validación de
   esquema en `errors.validation(FORM_INVALID, fieldErrorsOf(error))` y deje pasar los demás al manejador común.
   La respuesta tiene que ser exactamente la de ahora (las pruebas de `test/inbox/` lo vigilan). Si con ese
   cambio alguna respuesta varía, déjalo como está y dilo.
2. `forms.schemas.ts`: `NOT_TEXT` y la expresión de «una sola línea» repiten las de `src/lib/text.ts`: expórtalas
   allí y úsalas. Los mensajes propios del formulario no se tocan.

## F. Configuración, siembra y scripts

1. `src/config.ts`: `isBaseUrl` y `asOrigin` analizan la misma URL dos veces; y en la comprobación final,
   `!parsed.success || problems.length > 0` tiene una mitad de sobra.
2. `messageOf` existe en `seed/lib/cli.ts` y está copiada o escrita en línea en otros once sitios de `seed/` y
   `scripts/`; `fail` está repetida en `scripts/test.ts` y `scripts/db-reset.ts`. Una de cada, en
   `seed/lib/cli.ts`.
3. `seed/verify/parity.ts` vuelve a escribir `isCreditsSection` de `seed/verify/content.ts` y escribe a mano
   `"{{media.credits}}"`: una sola, con `MEDIA_CREDITS_MARKER`.
4. Exportaciones que nadie importa (`groupOpeningHours`, `NewUpload` y las que encuentres): quita el `export`.

## Lo que NO se hace en esta ronda

- Pasar el cuerpo validado directamente a Prisma.
- Unificar el análisis de argumentos de las órdenes de consola.
- Generalizar la lista de «usos» de una imagen ni mover a la capa de datos la decisión de qué se avisa.
- Unificar mensajes que hoy son distintos entre módulos.

## Criterios de aceptación

1. `npm run typecheck` sin errores.
2. `TEST_CONCURRENCY=3 npm test` completo: las 713 pruebas pasan, sin haber cambiado ninguna comprobación.
3. `npm run verify:content` sale con 0.
4. `grep` no encuentra ya `listValue`, `knownStatus`, `mediaKindOf`, `ticketProviderOf`, `withSlugConflict`,
   `pageFrom` ni `trimUserAgent` en `src/`, ni importaciones entre módulos de `src/modules/*`, ni de `seed/` a
   `src/modules/`.

## Informe

Con el formato de la skill: qué hiciste en cada punto (A1… F4), qué no hiciste y por qué, las firmas reales de lo
nuevo, el resumen de las pruebas y cuántas líneas tiene ahora `src/` frente a antes (9 368 al integrarse).
