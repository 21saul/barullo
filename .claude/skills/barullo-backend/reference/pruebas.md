# Cómo se escribe una prueba

Las pruebas usan `node:test` y `node:assert/strict`, sin dependencias. Cada fichero `*.test.ts` se ejecuta en su
propio proceso y construye su propia aplicación, con su propia base de datos vacía y su propia carpeta de datos.
Nada se comparte entre ficheros y no se abre ningún puerto: las peticiones van con `app.inject()`.

## Ejecutarlas

Desde `backend/`, con el Node válido antepuesto al `PATH` (ver la skill):

```bash
npm test                                   # todas
npm test -- test/agenda                    # una carpeta
npm test -- test/agenda/venues.test.ts     # un fichero
npm test -- test/agenda test/arch          # varias cosas
```

El ejecutor (`scripts/test.ts`) solo admite carpetas y ficheros `*.test.ts`. Cada prueba tiene 60 s de límite.
Ejecuta hasta 4 ficheros a la vez; la variable `TEST_CONCURRENCY` lo cambia (`TEST_CONCURRENCY=2 npm test`): cada
fichero es un proceso de unos 200 MB, así que en un equipo cargado conviene bajarlo.

## El arnés (`test/helpers/`)

```ts
// test/helpers/app.ts
export type TestApp = {
  app: FastifyInstance;               // sin ready(): se le pueden añadir rutas antes de la primera petición
  db: Db;                             // el mismo cliente que usa la aplicación
  config: Config;
  dataDir: string;                    // carpeta temporal propia: barullo.db, uploads/, originals/, tmp/
  setNow(now: Date | string): void;   // cambia el reloj de app.now()
  close(): Promise<void>;             // cierra la aplicación y la base, y borra dataDir
};
export function createTestApp(options?: {
  env?: Record<string, string>;       // variables que se añaden o pisan las de prueba
  now?: Date | string;                // reloj inicial; si falta, el reloj real
  fetch?: typeof fetch;               // para observar el aviso de cambios
  logStream?: { write(msg: string): void };
}): Promise<TestApp>;
```

- La base de cada aplicación es una copia de una **plantilla ya migrada**, que se crea sola la primera vez (y cada
  vez que cambian el esquema o las migraciones) en la carpeta temporal del sistema. No hay que hacer nada.
- El entorno de la aplicación de prueba no es el del proceso: `NODE_ENV=test`, `LOG_LEVEL=silent`,
  `PUBLIC_BASE_URL=http://test.local`, `IP_HASH_SECRET=test-secret`, y la base y los datos en `dataDir`. Lo que haya
  en `backend/.env` no influye. Para cambiar algo: `createTestApp({ env: { UPLOAD_MAX_MB: "1" } })`.
- Los límites de envíos se cuentan por aplicación: una aplicación nueva empieza a cero.

## Plantilla de un fichero

```ts
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { ADMIN_PREFIX, API_PREFIX } from "../../src/lib/http.ts";
import { createTestApp, type TestApp } from "../helpers/app.ts";
import { authHeader } from "../helpers/auth.ts";
import { makeEvent } from "../helpers/factories.ts";

describe("salas", () => {
  let t: TestApp;
  let editor: { authorization: string };

  before(async () => {
    t = await createTestApp({ now: "2026-11-24T12:00:00Z" });
    editor = await authHeader(t, "editor");
  });
  after(async () => {
    await t.close();
  });

  test("crear una sala devuelve 201 con su slug generado", async () => {
    const response = await t.app.inject({
      method: "POST",
      url: `${ADMIN_PREFIX}/venues`,
      headers: editor,
      payload: { name: "Kingston Club" },
    });
    assert.equal(response.statusCode, 201);
    assert.equal(response.json().slug, "kingston-club");
  });

  test("borrar una sala en uso da 409 y no la borra", async () => {
    const venue = await t.db.venue.create({ data: { slug: "en-uso", name: "En uso" } });
    await makeEvent(t.db, { startsAt: "2026-12-04T22:59:00Z", endsAt: "2026-12-05T05:00:00Z", venueId: venue.id });

    const response = await t.app.inject({ method: "DELETE", url: `${ADMIN_PREFIX}/venues/${venue.id}`, headers: editor });

    assert.equal(response.statusCode, 409);
    assert.equal(response.json().error.code, "conflict");
    assert.equal(await t.db.venue.count({ where: { id: venue.id } }), 1);
  });
});
```

## Reglas

1. **Cada criterio de aceptación tiene al menos una prueba**, y el nombre de la prueba dice qué demuestra, en
   castellano («una noche en curso sale en próximas y no en pasadas»).
2. **Reloj fijo.** Lo que dependa de «ahora» se prueba con `createTestApp({ now })` y `t.setNow(...)`, con fechas
   escritas en la prueba. Una prueba no puede depender del día en que se ejecuta ni de la zona horaria del equipo.
3. **Preparar con la base, actuar por HTTP, comprobar las dos cosas.** Los datos de partida se crean con `t.db` o
   con las fábricas de `test/helpers/factories.ts`; lo que se prueba se hace con `t.app.inject()`; y se comprueba
   la respuesta **y** el estado de la base cuando la prueba va de escribir o de no escribir.
4. **Una aplicación por fichero** (o por `describe`), en `before`, y siempre `await t.close()` en `after`: si no,
   quedan carpetas temporales y, en Windows, ficheros bloqueados. La base se va llenando a lo largo del fichero:
   usa valores únicos (las fábricas ya lo hacen) o abre otra aplicación para lo que necesite una base limpia.
5. **Los errores se comprueban enteros**: estado, `error.code` y, si es de validación, el campo de `error.fields`
   y su mensaje.
6. **Atómico se demuestra**: una prueba de «si falla no cambia nada» comprueba que lo anterior sigue intacto.
7. **Sin sesión, 401** lo cubre ya `test/auth/admin-guard.test.ts` para todas las rutas de administración. Lo que
   sí prueba cada módulo es el rol: lo que exige `admin` da 403 a un `editor`.
8. **Nada de servidores, puertos ni red.** Si una prueba necesita observar una llamada saliente, se le pasa un
   `fetch` falso a `createTestApp`.
9. **Ficheros de prueba**: las imágenes se generan con `sharp` dentro de la prueba; no se añaden binarios al repo.
   Los ficheros que escriba una prueba van a `t.dataDir`.
10. **Ni `skip` ni `todo`**, ni una prueba retocada para que pase cuando el fallo está en el código. Una prueba
    que depende de ficheros que pueden no estar (las fotos reales del repo) se omite con un mensaje que lo diga.
11. Las pruebas pueden usar Prisma directamente (`t.db.event.create(...)`): la regla de capas es para `src/`.
