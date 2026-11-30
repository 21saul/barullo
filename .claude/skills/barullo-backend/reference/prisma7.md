# Prisma 7 en el backend de Barullo

Prisma 7 no es el Prisma de versiones anteriores. Todo lo de esta página se comprobó con la 7.10.1 instalada, en
este repo, el 2026-11-24. Ante la duda, mira los tipos del paquete instalado (`node_modules/@prisma/...`) antes que
tu memoria.

## Versiones y por qué están fijadas

| Paquete | Versión | Nota |
|---|---|---|
| `prisma`, `@prisma/client`, `@prisma/adapter-better-sqlite3` | 7.10.1 | La etiqueta `latest` de npm es la 8 (reescritura centrada en PostgreSQL): no vale |
| `better-sqlite3` | 12.11.1 | La que pide el adaptador (`^12.6`). Con la 13 habría dos copias del módulo nativo |

## La CLI

- Se usa **solo con los scripts npm de `backend/`** (`db:migrate`, `db:deploy`, `db:generate`). `npx prisma` desde
  otro sitio descarga la 8.
- La configuración está en `backend/prisma7.config.ts` (desde la 7.10 el fichero se llama así, no
  `prisma.config.ts`): ruta del esquema, carpeta de migraciones y URL de la base. Prisma 7 **no carga `.env`** por su
  cuenta; lo carga ese fichero.
- La URL sale de una única función de `src/db/`, la misma que usa el servidor, y siempre es absoluta
  (`file:C:/…/backend/data/barullo.db`). Así la CLI y el servidor abren el mismo fichero.
- `prisma migrate dev` **no genera el cliente ni siembra**. Tras cambiar el esquema: `npm run db:migrate` y
  `npm run db:generate`.
- `prisma init` instala «skills» de agente por defecto y `prisma migrate reset` se niega a ejecutarse desde un
  agente. No se usa ninguno de los dos: el proyecto ya está creado y el reinicio es `npm run db:reset`.
- La CLI imprime «Update available 7.10.1 -> 8.0.0-rc… `npm i prisma@latest`». **No hay que hacerle caso.**
- Crear una base desde las migraciones dentro de un programa (pruebas, `db:reset`): `deployMigrations(url)` de
  `src/db/index.ts`. Nunca lanzando `npx`.

## El cliente

- El generador es `prisma-client` y escribe **ficheros TypeScript** en `src/generated/prisma/` (no en
  `node_modules`). No se versionan ni se editan. `npm install` los genera; tras un cambio de esquema,
  `npm run db:generate`.
- **Solo `src/db/` importa el cliente generado.** El resto importa de `src/db/index.ts`:

  ```ts
  import { Prisma, type Db, type Tx } from "../../db/index.ts";
  ```

  `Db` es el cliente, `Tx` el cliente dentro de una transacción (`Prisma.TransactionClient`) y `Prisma` el espacio
  de nombres con los tipos (`Prisma.EventGetPayload<…>`, `Prisma.EventWhereInput`…).
- El adaptador es obligatorio: `new PrismaBetterSqlite3({ url, timeout })`. Lo crea `src/db/`; nadie más.
- Las importaciones relativas llevan la extensión `.ts` (`./events.data.ts`), y los tipos se importan con
  `import type` (`verbatimModuleSyntax`).

## Cómo quedan los datos en SQLite

| Tipo de Prisma | En el fichero | En JavaScript |
|---|---|---|
| `DateTime` | Texto ISO con desfase: `2026-11-24T03:25:13.124+00:00` | `Date` |
| `Boolean` | `1` / `0` | `boolean` |
| `Float` | `REAL` | `number` |
| `Int` | `INTEGER` | `number` |

Las claves foráneas están activas (`foreign_keys = 1`) y el modo es WAL, con 5 s de espera ante bloqueo. Esos
`PRAGMA` son el único SQL escrito a mano del proyecto y viven en `src/db/`. (Si algún día hace falta otra consulta
cruda ahí dentro: `$queryRaw` devuelve los enteros como `BigInt`.)

`closeDatabase(db)` es definitivo: después, cualquier consulta falla con «La base de datos está cerrada.». Prisma,
por su cuenta, volvería a abrir el fichero en la siguiente consulta, y en Windows ya no se podría borrar.

## Errores

Prisma lanza `Prisma.PrismaClientKnownRequestError` con un `code`. En Prisma 7 con adaptador, los campos de una
clave única repetida **no vienen en `meta.target`**: vienen en `meta.driverAdapterError.cause.constraint.fields`.
No lo mires a mano: usa los ayudantes de `src/db/` y traduce a un error de la API.

| Código | Qué pasó | Ayudante | Se traduce a |
|---|---|---|---|
| `P2002` | Clave única repetida | `isUniqueViolation(e)` | `conflict` (409) |
| `P2025` | La fila que se quería modificar o borrar no existe | `isRecordNotFound(e)` | `not_found` (404) |
| `P2003` | Clave foránea: se borra algo en uso, o se apunta a algo que no existe (el mismo código en los dos casos) | `isForeignKeyViolation(e)` | `conflict` (409) al borrar; `validation_error` (400) al crear o modificar |

Mejor que esperar al error: cuando la regla es de negocio («no se puede borrar una sala en uso»), comprueba antes
con un `count` dentro de la misma transacción y lanza el error de la API con un mensaje claro. El ayudante queda
como red.

## Transacciones

```ts
await db.$transaction(async (tx) => {
  await tx.performance.deleteMany({ where: { eventId } });
  await tx.performance.createMany({ data: lines });
});
```

- **Dentro, todo va por `tx`, nunca por `db`.** No es una costumbre, es una condición: el adaptador abre una sola
  conexión y `src/db/` la pone en fila, de modo que mientras una transacción está abierta nadie más la usa. Una
  consulta por `db` dentro de una transacción se queda esperando a la transacción que la está esperando, hasta que
  Prisma la corta a los 5 s («expired transaction»). (Sin esa fila sería peor: la consulta suelta se ejecutaría
  dentro de la transacción ajena y se perdería con ella si se deshace.)
- Cortas: nada de red, ni de disco, ni de tratamiento de imágenes dentro. SQLite tiene un solo escritor, y la
  transacción caduca a los 5 s.
- Si la función lanza, no queda nada escrito. Es lo que hace atómica la sustitución de una lista.
- Las funciones de datos que puedan llamarse dentro de otra transacción reciben `DbOrTx`.

### Varios procesos a la vez

El servicio es **un solo proceso** que escribe. Otro proceso puede escribir en el mismo fichero mientras tanto
(modo WAL y 5 s de espera), con una salvedad: Prisma abre las transacciones con `BEGIN` diferido, y una
transacción que **primero lee y después escribe** falla a veces si el otro proceso escribió entre medias (sale
como `P1008`, sin esperar). Por eso:

- Un script que pueda lanzarse con el servidor en marcha (`npm run user`) usa escrituras sueltas o transacciones
  que **empiezan escribiendo**.
- Los que hacen transacciones largas de lectura y escritura (`db:seed`, `data:import`, `db:reset`) se lanzan con
  el servidor parado.

## Lo que no se usa

Porque no existe o no se comporta igual en MySQL, que es adonde va esto:

- `skipDuplicates`, `createManyAndReturn`, `updateManyAndReturn`.
- `mode: "insensitive"` y la búsqueda de texto completo. Un `contains` normal distingue mayúsculas en SQLite solo
  fuera de ASCII y en MySQL depende del cotejamiento: vale para el buscador de la administración, no para una regla.
  Además, sobre SQLite `contains` no escapa los comodines `%` y `_`: una búsqueda `q=_` devuelve todo. Nunca
  oculta resultados, pero puede añadir alguno.
- `orderBy` con `nulls`.
- `$queryRaw`, `$executeRaw` y sus variantes `Unsafe`, fuera de `src/db/`.
- `enum`, `Json`, `Decimal`, `BigInt`, `Bytes` y `@db.*` en el esquema.

Y dos costumbres:

- **Todo `findMany` lleva `orderBy`**, y termina con `id` como desempate. Sin él, el orden no está garantizado y
  cambia de un motor a otro.
- **`select` o `include` explícitos** con lo que el serializador necesita. Para los tipos:

  ```ts
  const eventInclude = { flyer: true, cover: true, venue: true } satisfies Prisma.EventInclude;
  type EventRow = Prisma.EventGetPayload<{ include: typeof eventInclude }>;
  ```
