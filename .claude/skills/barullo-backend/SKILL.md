---
name: barullo-backend
description: Arquitectura y convenciones del backend de Barullo (servicio Node en `backend/` con Fastify 5, zod 4, Prisma 7 sobre SQLite y node:test). Úsala SIEMPRE que haya que leer, escribir, probar o revisar algo dentro de `backend/` (una ruta, un módulo, el esquema de datos, una migración, una prueba, la siembra, un script), o cuando alguien pregunte cómo se arranca, cómo se prueba o cómo se añade algo a la API. Da el mapa de carpetas y capas, las reglas de la API (rutas, errores, fechas, textos, dinero, imágenes, caché), cómo se usa Prisma 7 aquí, cómo se escribe un módulo y una prueba, y los comandos que funcionan en este PC. Triggers: "backend", "API", "endpoint", "ruta", "Fastify", "Prisma", "esquema", "migración", "siembra", "seed", "módulo", "agenda", "inbox", "media", "subida de imágenes", "marca de agua", "administración", "panel".
version: 1.0.0
---

# Barullo: backend

Un servicio aparte de la web, en `backend/`, que guarda el contenido (noches, fotos, textos, ajustes) y lo sirve por
HTTP. La web lo consume cuando tiene `BARULLO_API_URL` (cómo, en la skill `barullo-web-api`). El porqué de cada
decisión está en
`backend/plan.md`; cómo se usa, en `backend/README.md`. Esta skill es el **cómo se trabaja dentro**: si algo de aquí
contradice al código, manda el código y hay que corregir la skill.

| Referencia | Qué tiene | Cuándo leerla |
|---|---|---|
| `reference/prisma7.md` | Cómo se usa Prisma 7 aquí: scripts, cliente generado, adaptador, errores, transacciones, lo prohibido | Antes de escribir o tocar una capa de datos |
| `reference/modulo.md` | Anatomía de un módulo y plantilla de datos, esquemas y rutas | Antes de escribir una ruta |
| `reference/utilidades.md` | Firmas de lo común: configuración, errores, contexto, textos, fechas, slugs, paginación, imágenes, sesión | Antes de reimplementar algo que ya existe |
| `reference/pruebas.md` | El arnés de pruebas, la plantilla de un fichero de prueba y sus reglas | Antes de escribir una prueba |
| `docs/panel.md` (raíz del repo) | El panel de administración: cómo se entra, cómo está hecho, cómo se añade una pantalla | Antes de tocar `backend/panel/` o `src/panel/` |

## 1. Entorno y comandos

- **Node**: hace falta `^22.12` o `>=24`. En el PC principal el Node del sistema es el 23.6.0, que **no vale**
  (Prisma 7 lo rechaza). Hay un 26 LTS instalado con el nvm de Herd: antepónlo al `PATH` **en cada orden**, porque el
  entorno no se conserva entre llamadas.

  ```powershell
  $env:Path = "C:\Users\DJ\.config\herd\bin\nvm\v26.13.1;" + $env:Path; node -v   # PowerShell
  ```
  ```bash
  export PATH="/c/Users/DJ/.config/herd/bin/nvm/v26.13.1:$PATH"; node -v          # Bash
  ```

  Si `node -v` no dice `v26.x` (o `v24.x`, `v22.12+`), para: los módulos nativos están compilados para esa versión.
- **Todo se ejecuta desde `backend/`** y con sus scripts npm. Es un proyecto independiente, con su `package.json` y
  su `node_modules`; la raíz del repo es la web.

| Script | Qué hace |
|---|---|
| `npm run dev` / `npm start` | Arranca el servicio (con recarga / sin ella) en `HOST:PORT` (por defecto `127.0.0.1:4000`) |
| `npm run typecheck` | `tsc --noEmit`. No hay compilación: el código se ejecuta con `tsx` |
| `npm test` · `npm test -- test/agenda` | Todas las pruebas · solo una carpeta o un fichero. `TEST_CONCURRENCY=2` en un equipo cargado |
| `npm run db:migrate -- --name <nombre>` | Crea y aplica una migración a partir del esquema (desarrollo). **No genera el cliente** |
| `npm run db:deploy` | Aplica las migraciones pendientes (instalación, producción) |
| `npm run db:generate` | Genera el cliente de Prisma en `src/generated/prisma` |
| `npm run db:seed` | Carga inicial (`-- --force`, `-- --demo`, `-- --remove-demo`). Con el servidor parado |
| `npm run db:reset -- --yes` | Borra la base y la vuelve a crear. Bloqueado en producción. Con el servidor parado |
| `npm run data:export` · `data:import -- --file <fichero>` | Volcado y restauración de todas las tablas en JSON |
| `npm run user -- <orden>` | `create`, `list`, `deactivate`, `activate`, `password` |
| `npm run verify:content` | El contenido transcrito de la web coincide con su origen |
| `npm run verify:parity -- --url <servidor>` | La API en marcha responde lo mismo que los datos de origen |
| `npm run content:export` | Extrae contenido de `src/content/` a `seed/data/` (de un solo uso) |

- **Prisma, solo con esos scripts.** Nunca `npx prisma` a secas ni desde la raíz del repo: descargaría la versión 8,
  que no sirve aquí.
- **Dependencias con versión exacta.** No se instala nada sin decidirlo antes: cada dependencia nueva es una decisión
  de arquitectura.

## 2. Mapa

```
backend/
  prisma/schema.prisma        el modelo de datos (22 tablas) · prisma/migrations/
  prisma7.config.ts           configuración de la CLI de Prisma 7
  src/
    server.ts  app.ts         arranque · construcción de Fastify (lista fija de módulos)
    config.ts  env.ts         variables de entorno validadas
    db/                       ÚNICO sitio que conoce el adaptador y el cliente generado
    lib/                      errores, http, contexto, textos, fechas, slugs, paginación, imágenes, aviso de cambios
    domain/                   listas fijas (tipos de noche, estados, ramas…) y registro de bloques de página
    auth/                     contraseñas, sesiones, guardas, rutas de acceso
    modules/agenda/           noches, line-up, artistas, salas, géneros, álbumes (lectura)
    modules/site/             ajustes, redes, horario, menús, páginas, bloques, FAQ, legales, /admin/meta
    modules/media/            subida, tratamiento, marca de agua, ficheros, fotos de álbum
    modules/inbox/            los tres formularios públicos y su bandeja
    panel/                    sirve el panel de administración en /admin/ (solo ficheros; ver docs/panel.md)
    generated/                cliente de Prisma (no se versiona, no se edita)
  seed/                       datos iniciales en JSON, extracción y siembra
  scripts/                    usuarios, volcado, restauración, reinicio, ejecutor de pruebas
  test/helpers/               aplicación de prueba con base temporal · test/<módulo>/ sus pruebas
  panel/                      el panel: aplicación de navegador sin compilación ni dependencias (docs/panel.md)
  assets/                     wordmark para la marca de agua
  data/                       barullo.db, uploads/ (público), thumbs/ (miniaturas), originals/ (privado), tmp/ (no se versiona)
```

**Tres capas por módulo**, cada una en su fichero (`<recurso>.data.ts`, `<recurso>.schemas.ts`,
`<recurso>.routes.ts`):

1. **Datos**: lo único que habla con Prisma. Devuelve objetos ya con la forma de la API.
2. **Esquemas**: zod de entrada y de salida. Un solo esquema por ruta valida, da los tipos y genera la documentación.
3. **Rutas**: HTTP. Declaran su esquema, llaman a la capa de datos y avisan del cambio. **Nunca importan Prisma.**

Cada módulo expone un único complemento (`src/modules/<módulo>/index.ts`) que `src/app.ts` registra desde una lista
fija. Añadir una ruta no toca `app.ts`.

## 3. Convenciones de la API

- **Rutas.** Lectura pública y formularios bajo `/api/v1`; administración bajo `/api/v1/admin`; imágenes públicas en
  `/uploads/` y sus miniaturas en `/thumbs/`; el panel en `/admin/`; `/health`, `/health/ready` y `/docs` en la raíz.
  Usa las constantes `API_PREFIX` y `ADMIN_PREFIX`. Ojo: `/admin/` es el panel (ficheros, sin sesión) y
  `/api/v1/admin` es la API (siempre con sesión).
- **Administración protegida de oficio.** Toda ruta bajo `ADMIN_PREFIX` exige sesión sin que el módulo haga nada (lo
  impone el complemento de acceso; la única excepción es el inicio de sesión). Para exigir además rol `admin`:
  `onRequest: app.requireAdmin`.
- **Nombres.** Identificadores en inglés y `camelCase` (`slug`, `title`, `lineup`), como en `src/content/events.ts`.
  Valores de dominio en castellano donde la web ya los usa (`anunciado`, `ultimas`, `directo`). Comentarios del
  código y mensajes al público, en castellano.
- **Colecciones.** Siempre `{ items: [...] }`; con paginación, además `total`, `page` y `pageSize`.
- **Errores.** Siempre `{ error: { code, message, fields? } }`. Se lanzan con las funciones de `src/lib/errors.ts`;
  una ruta nunca construye la respuesta de error a mano. `fields` es `{ campo: [mensajes] }`, con la ruta del campo
  separada por puntos (`lineup.0.name`).

  | Código | HTTP | Cuándo |
  |---|---|---|
  | `validation_error` | 400 | La entrada no cumple el esquema o una regla de negocio de un campo |
  | `unauthorized` | 401 | Sin sesión, o sesión caducada, revocada o mal formada |
  | `forbidden` | 403 | Con sesión, pero sin el rol que hace falta |
  | `not_found` | 404 | El recurso no existe (o no es público) |
  | `conflict` | 409 | Choca con el estado actual: slug repetido, borrar algo en uso |
  | `payload_too_large` | 413 | Cuerpo o fichero demasiado grande |
  | `unsupported_media_type` | 415 | El fichero no es de un tipo admitido |
  | `rate_limited` | 429 | Demasiados intentos |
  | `internal_error` | 500 | Cualquier otra cosa. Nunca enseña detalles internos |

- **Fechas.** Se guardan en UTC. Una fecha que llega con zona se respeta; una sin zona (`2026-11-27T23:59`) se
  interpreta en `SITE_TZ` (`Europe/Madrid`). La API devuelve el instante en UTC (`2025-11-07T22:59:00.000Z`) y,
  además, la hora local ya calculada, para que la web no dependa de la zona del servidor. Todo cálculo local (mes de
  una noche, «hoy») pasa por las funciones de `src/lib/dates.ts`: nunca `getHours()`, `getMonth()` ni similares.
- **Ahora.** El instante actual se pide con `app.now()` (o `ctx.now`). Nunca `new Date()` ni `Date.now()` para
  decidir si algo es pasado o futuro: las pruebas fijan el reloj.
- **Días y horas sueltas.** Un día de calendario es texto `AAAA-MM-DD` y una hora, `HH:MM`. No son instantes.
- **Textos.** Texto plano, sin HTML ni Markdown. Se recortan los extremos, los saltos se guardan como `\n` y todo se
  normaliza a Unicode NFC. Un texto largo separa sus párrafos con una línea en blanco, y la API lo devuelve como
  lista de párrafos donde la web espera una lista. Tres clases, cada una con su validador:
  `corto` (191), `url` (2048) y `largo` (20 000).
- **Dinero.** Céntimos enteros en la base (`priceFromCents`); euros en la API (`priceFrom`).
- **Imágenes en las respuestas.** Siempre el mismo objeto: `{ id, src, width, height, alt, focus: { x, y } }`, con
  `src` absoluta y el foco de 0 a 100.
- **Caché.** Lecturas públicas: `Cache-Control: public, max-age=60` las noches y los álbumes, `max-age=300` el
  resto. Administración: `no-store`. Imágenes: un año e `immutable` (una clave de fichero nunca se reutiliza).
- **Registro.** Nunca cuerpos de petición, contraseñas, tokens, correos ni IP. `Authorization` va oculto.
- **Aviso de cambios.** Tras cada escritura correcta, la ruta llama a `app.notifyChange(...)` con lo que cambió:
  `events`, `albums`, `site`, `pages`, `faq`, `legal`.
- **Documentación.** Cada ruta declara `tags`, `summary` en castellano, su entrada y **todas** sus respuestas. Es lo
  que alimenta `/docs`.

## 4. Datos

Reglas para que el paso a MySQL sea mecánico (las vigilan las pruebas de `test/arch/`):

1. Sin `enum` de Prisma y sin columnas `Json`. Los valores cerrados son texto validado con zod (`src/domain/`); las
   listas son tablas.
2. Sin tipos nativos `@db.*`, sin `Decimal`, `BigInt` ni `Bytes`.
3. Claves únicas solo sobre texto normalizado: slugs en minúsculas ASCII, correos en minúsculas, códigos fijos.
4. Identificador entero autoincremental en todas las tablas.
5. Sin SQL escrito a mano fuera de `src/db/`, y sin funciones exclusivas de un motor (`skipDuplicates`, filtros
   `insensitive`, búsqueda de texto completo, `createManyAndReturn`).
6. Todo lo que entra pasa por un validador de clase de texto: lo que cabe hoy en SQLite debe caber mañana en MySQL.

**El esquema no se toca en caliente.** Un cambio en `prisma/schema.prisma` es una decisión aparte: migración nueva
(`db:migrate`), cliente regenerado (`db:generate`) y pruebas completas.

**Listas pequeñas y ordenadas se sustituyen enteras** (line-up, géneros, fotos de un álbum, redes, horario, un menú,
un grupo de bloques, un grupo de FAQ, las secciones de un legal), dentro de una transacción: o cambia todo o no
cambia nada. No se gestionan posiciones una a una.

**Una sola conexión, en fila.** El servicio es un único proceso con una única conexión a la base, y `src/db/` pone
en fila todo lo que pasa por ella. Dos consecuencias que no admiten excepción: dentro de `$transaction` todo va por
`tx` (una consulta por `db` ahí dentro se queda colgada hasta que la transacción caduca a los 5 s), y las
transacciones son cortas (nada de red, disco ni imágenes dentro). Los scripts que escriben mucho (`db:seed`,
`data:import`, `db:reset`) se lanzan con el servidor parado. El detalle, en `reference/prisma7.md`.

## 5. Trampas conocidas

| Trampa | Qué hacer |
|---|---|
| `npx prisma` o `npm install prisma` sin versión | Instalan la 8. Scripts npm y versión fijada a la 7 |
| `migrate dev` ya no genera el cliente ni siembra | `db:generate` después de cada cambio de esquema |
| Ruta del fichero SQLite | La calcula una sola función (`src/db/`), que usan la CLI y el servidor. Nunca una ruta relativa suelta |
| Base temporal en Windows | No se puede borrar un fichero abierto: cerrar la aplicación de prueba antes |
| Separador de rutas | Las claves de fichero que se guardan llevan `/`, también en Windows |
| Consola de Windows | Los ficheros se escriben con la herramienta de escritura, en UTF-8 sin BOM. Nada de redirecciones |
| Zona horaria | Un servidor en UTC calcula mal meses y horas si no se pasa por `SITE_TZ` |
| Comparación de texto | SQLite distingue mayúsculas y acentos; MySQL, no. Por eso las claves únicas van normalizadas |
| Cabeceras de seguridad | Las de por defecto impiden a la web (otro dominio) mostrar `/uploads/`. Llevan permiso explícito |
| Syncthing | Corrompe una base SQLite abierta. `backend/data/` no se sincroniza |
| `scripts/photo-sizes.cjs` (raíz) | No ejecutarlo: borra del JSON las medidas de las 84 fotos reales |

## 6. Lo que no se hace

- Importar Prisma, o el cliente generado, fuera de `src/db/` y de los ficheros `*.data.ts`.
- Leer `process.env` fuera de `src/config.ts`. La configuración llega por `app.config` (o `ctx.config`).
- Importar nada de la web (`src/`, `public/`) desde el servicio. La única excepción es `content:export`, que es de un
  solo uso.
- Devolver una fila de la base tal cual: siempre por su serializador, con su esquema de salida.
- `.transform()`, `.default()` o `z.date()` en un esquema de **salida**: el proveedor serializa con `z.encode` y la
  respuesta acaba en 500. Las fechas salen como texto ISO.
- Aceptar un cuerpo «en bloque» y pasarlo a Prisma: los campos se nombran uno a uno, y los esquemas de entrada son
  estrictos (`z.strictObject`).
- `new Date()` sin argumentos o `Date.now()` en un módulo o en el acceso: la hora se pide con `app.now()` o
  `ctx.now`.
- HTML o Markdown en los textos, `enum` en el esquema, SQL a mano, fechas calculadas con la zona del servidor.
- Arrancar el servidor en el puerto por defecto para probar: las pruebas usan `app.inject()`.
- Saltarse una prueba (`skip`, `todo`) o retocarla para que pase cuando el fallo está en el código.
