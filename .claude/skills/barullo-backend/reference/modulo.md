# Cómo se escribe un módulo

Un módulo es una carpeta de `src/modules/` con un complemento de Fastify que `src/app.ts` registra **sin prefijo**
desde una lista fija. Dentro, cada recurso tiene tres ficheros, uno por capa. El código de esta página está
comprobado contra el proyecto; cópialo como punto de partida.

```
src/modules/agenda/
  index.ts              el complemento del módulo: registra los ficheros de rutas con su prefijo
  venues.schemas.ts     zod de entrada y de salida, y sus tipos
  venues.data.ts        lo único que habla con Prisma; devuelve objetos con la forma de la API
  venues.routes.ts      HTTP: esquema, llamada a datos, aviso de cambio
```

Si un recurso tiene muchas rutas, se parte en `<recurso>.public.routes.ts` y `<recurso>.admin.routes.ts`.

## 1. El complemento del módulo (`index.ts`)

```ts
import type { FastifyPluginAsync } from "fastify";
import { ADMIN_PREFIX, API_PREFIX } from "../../lib/http.ts";
import { venuesAdminRoutes, venuesPublicRoutes } from "./venues.routes.ts";

export const agendaModule: FastifyPluginAsync = async (app) => {
  await app.register(venuesPublicRoutes, { prefix: API_PREFIX });
  await app.register(venuesAdminRoutes, { prefix: ADMIN_PREFIX });
};
```

- El nombre exportado (`agendaModule`, `siteModule`, `mediaModule`, `inboxModule`) no se cambia: lo importa
  `app.ts`.
- Lo público va bajo `API_PREFIX` y la administración bajo `ADMIN_PREFIX`. **Todo lo que cuelga de `ADMIN_PREFIX`
  exige sesión sin que el módulo haga nada**: lo impone el complemento de acceso. Una ruta de administración
  declarada por error bajo `API_PREFIX` quedaría abierta.
- Un complemento que solo necesita un módulo (por ejemplo `@fastify/multipart`) se registra dentro de ese módulo,
  no en `app.ts`.

## 2. Esquemas (`<recurso>.schemas.ts`)

```ts
import { z } from "zod";
import { zNullable, zShort, zSlug, zUrl } from "../../lib/text.ts";

// SALIDA: la forma exacta de la respuesta. Sin transformaciones y sin z.date().
export const venueSchema = z.object({
  id: z.number().int(),
  slug: z.string(),
  name: z.string(),
  city: z.string().nullable(),
  mapsUrl: z.string().nullable(),
  eventCount: z.number().int(),
  updatedAt: z.string().describe("Instante ISO en UTC"),
});
export type VenueOut = z.infer<typeof venueSchema>;

// ENTRADA: estricta (un campo desconocido se rechaza) y con los validadores de clase de texto.
export const venueCreateSchema = z.strictObject({
  name: zShort(),
  slug: zSlug().optional(),
  city: zNullable(zShort()),
  mapsUrl: zNullable(zUrl()),
});
export type VenueCreate = z.infer<typeof venueCreateSchema>;

export const venueUpdateSchema = venueCreateSchema.partial();
export type VenueUpdate = z.infer<typeof venueUpdateSchema>;
```

Reglas:

- **Los esquemas de salida no llevan `.transform()`, `.default()` ni `z.date()`.** El proveedor serializa con
  `z.encode`: una transformación en la salida lanza y la respuesta es un 500. Las fechas salen como texto ISO
  (`row.updatedAt.toISOString()`), y lo que puede faltar es `.nullable()`, no opcional: la respuesta lleva siempre
  las mismas claves.
- **Los esquemas de entrada son `z.strictObject`** y nombran cada campo. No existe «acepta lo que venga».
- Todo texto de entrada pasa por un validador de `src/lib/text.ts` (`zShort`, `zLong`, `zUrl`, `zHref`, `zEmail`,
  `zSlug`), que normaliza y limita. Un `z.string()` pelado en una entrada es un error.
- Los valores cerrados usan los validadores de `src/domain/lists.ts` (`zEventStatus`, `zMenu`…), nunca una lista
  escrita en el módulo.
- Lo que llega en la URL es texto: `z.coerce.number().int().positive()` para un `:id`, `z.enum(["1", "0"])` para
  un interruptor, `paginationQuery` para `page` y `pageSize`.
- Opcional en un `PATCH`: ausente es «no tocar» y `null` es «vaciar» (es lo que da `zNullable`).
- Colecciones: `listOf(item)` para `{ items }` y `pageOf(item)` para `{ items, total, page, pageSize }`.

## 3. Datos (`<recurso>.data.ts`)

```ts
import { isUniqueViolation, type Prisma } from "../../db/index.ts";
import type { Ctx } from "../../lib/context.ts";
import { errors } from "../../lib/errors.ts";
import { slugify, uniqueSlug } from "../../lib/slug.ts";
import type { VenueCreate, VenueOut } from "./venues.schemas.ts";

const venueInclude = { _count: { select: { events: true } } } satisfies Prisma.VenueInclude;
type VenueRow = Prisma.VenueGetPayload<{ include: typeof venueInclude }>;

function toVenueOut(row: VenueRow): VenueOut {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    city: row.city,
    mapsUrl: row.mapsUrl,
    eventCount: row._count.events,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listVenues(ctx: Ctx): Promise<VenueOut[]> {
  const rows = await ctx.db.venue.findMany({ include: venueInclude, orderBy: [{ name: "asc" }, { id: "asc" }] });
  return rows.map(toVenueOut);
}

export async function createVenue(ctx: Ctx, input: VenueCreate): Promise<VenueOut> {
  const slug =
    input.slug ??
    (await uniqueSlug(slugify(input.name) || "sala", async (candidate) =>
      (await ctx.db.venue.count({ where: { slug: candidate } })) > 0,
    ));
  try {
    const row = await ctx.db.venue.create({
      data: { slug, name: input.name, city: input.city ?? null, mapsUrl: input.mapsUrl ?? null },
      include: venueInclude,
    });
    return toVenueOut(row);
  } catch (error) {
    if (isUniqueViolation(error)) throw errors.conflict("Ya hay una sala con ese slug.");
    throw error;
  }
}

export async function deleteVenue(ctx: Ctx, id: number): Promise<void> {
  await ctx.db.$transaction(async (tx) => {
    const venue = await tx.venue.findUnique({ where: { id }, include: venueInclude });
    if (!venue) throw errors.notFound("Esa sala no existe.");
    if (venue._count.events > 0) {
      throw errors.conflict(`No se puede borrar: la usan ${venue._count.events} noches.`);
    }
    await tx.venue.delete({ where: { id } });
  });
}
```

Reglas:

- Las funciones exportadas reciben `ctx: Ctx` (`{ db, config, now }`) y devuelven **objetos con la forma de la
  API**, ya serializados (fechas en ISO, imágenes con `serializeMediaOrNull(row.flyer, ctx.config.publicBaseUrl)`,
  párrafos con `toParagraphs`). Una fila de la base nunca sale tal cual.
- Los errores de negocio se lanzan aquí con `errors.*` y un mensaje en castellano que diga qué pasa.
- **Los campos se pasan a Prisma uno a uno.** Nunca `data: input`.
- **Dentro de `$transaction`, todo va por `tx`.** La conexión es una sola y está en fila: una consulta por `ctx.db`
  dentro de una transacción espera a que termine la transacción que la está esperando, y Prisma la corta a los 5 s.
  Una función que pueda llamarse dentro de otra transacción recibe `DbOrTx` en lugar de `ctx`.
- **Sustituir una lista** es borrar y volver a crear dentro de una transacción, con `position` según el orden
  recibido:

  ```ts
  await ctx.db.$transaction(async (tx) => {
    await tx.navLink.deleteMany({ where: { menu } });
    await tx.navLink.createMany({
      data: items.map((item, position) => ({ menu, position, label: item.label, href: item.href, description: item.description ?? null })),
    });
  });
  ```

  Lo que pueda fallar (una imagen que no existe, una clave repetida) se comprueba **dentro** de la transacción,
  antes de escribir, y se lanza el error de la API: así no cambia nada.
- «Ahora» es `ctx.now`. Ni `new Date()` ni `Date.now()` (lo vigila `test/arch/layers.test.ts`).
- Todo `findMany` lleva `orderBy` con `id` al final como desempate.

## 4. Rutas (`<recurso>.routes.ts`)

```ts
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { ctxOf } from "../../lib/context.ts";
import { errorResponses, publicCache } from "../../lib/http.ts";
import { listOf } from "../../lib/pagination.ts";
import { createVenue, deleteVenue, listVenues } from "./venues.data.ts";
import { venueCreateSchema, venueSchema } from "./venues.schemas.ts";

const idParams = z.object({ id: z.coerce.number().int().positive() });

export const venuesPublicRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    "/venues",
    {
      schema: {
        tags: ["Público · Salas"],
        summary: "Lista las salas",
        response: { 200: listOf(venueSchema) },
      },
    },
    async (_request, reply) => {
      publicCache(reply, 300);
      return { items: await listVenues(ctxOf(app)) };
    },
  );
};

export const venuesAdminRoutes: FastifyPluginAsyncZod = async (app) => {
  app.post(
    "/venues",
    {
      schema: {
        tags: ["Admin · Salas"],
        summary: "Crea una sala",
        body: venueCreateSchema,
        response: { 201: venueSchema, ...errorResponses(400, 401, 409) },
      },
    },
    async (request, reply) => {
      const venue = await createVenue(ctxOf(app), request.body);
      app.notifyChange("events");
      return reply.status(201).send(venue);
    },
  );

  app.delete(
    "/venues/:id",
    {
      schema: {
        tags: ["Admin · Salas"],
        summary: "Borra una sala",
        description: "No se puede borrar una sala que use alguna noche.",
        params: idParams,
        response: { 204: z.null().describe("Sin contenido"), ...errorResponses(400, 401, 404, 409) },
      },
    },
    async (request, reply) => {
      await deleteVenue(ctxOf(app), request.params.id);
      app.notifyChange("events");
      return reply.status(204).send(null);
    },
  );
};
```

Reglas:

- El complemento es un `FastifyPluginAsyncZod`: con él, `request.body`, `request.params` y `request.query` ya
  vienen validados y tipados. La aplicación que devuelve `buildApp` no lleva ese tipo: no declares rutas con un
  `FastifyPluginAsync` normal.
- **Cada ruta declara** `tags` (una sola etiqueta: `Público · <Recurso>` o `Admin · <Recurso>`), `summary` en
  castellano (una frase, sin punto final), su entrada (`body`, `params`, `querystring`) y **todas** sus respuestas:
  la correcta con su esquema y las de error con `errorResponses(...)`. `description` cuando haya una regla que el
  resumen no cuenta.
- Códigos: crear, **201** con el recurso; leer y modificar, **200** con el recurso; borrar, **204** sin cuerpo; una
  acción (`publish`), **200** con el recurso.
- Una ruta no construye errores a mano ni atrapa los de la capa de datos: los deja pasar al manejador común.
- La ruta **no importa Prisma ni toca `app.db`**: llama a la capa de datos con `ctxOf(app)`.
- Lecturas públicas: `publicCache(reply, 60)` en noches y álbumes y `publicCache(reply, 300)` en el resto. La
  administración ya sale con `no-store` sola.
- Tras cada escritura correcta: `app.notifyChange(...)` con lo que cambió (`events`, `albums`, `site`, `pages`,
  `faq`, `legal`).
- Rol `admin` obligatorio: `onRequest: app.requireAdmin` en las opciones de la ruta. Va en `onRequest` y no en
  `preHandler` para que se compruebe antes de leer y validar el cuerpo: un `editor` recibe 403 aunque su entrada no
  valga. El usuario de la sesión: `currentUser(request)` (de `src/auth/index.ts`).
- Límite de envíos: `config: { rateLimit: { max: 5, timeWindow: "10 minutes" } }` en las opciones de la ruta. Sin
  eso, la ruta no tiene límite.
- Una ruta fija y una con parámetro que compiten (`/events/months` y `/events/:slug`) conviven sin problema: el
  enrutador prefiere siempre la fija.
- Mensaje general propio para un formulario: `attachValidation: true` en la ruta y, en el manejador,
  `if (request.validationError) throw errors.validation("…", fieldErrorsOf(request.validationError))`.

## 5. Antes de dar un módulo por terminado

- `npm run typecheck` sin errores en sus ficheros.
- `npm test -- test/<módulo> test/arch test/auth/admin-guard.test.ts`: las pruebas del módulo, las de capas y la
  prueba general que comprueba que toda ruta de administración da 401 sin sesión.
- Sus rutas aparecen en `/docs` con su etiqueta, su resumen y sus esquemas.
