# Backend de Barullo: plan de implementación con subagentes

| | |
|---|---|
| Estado | **Ejecutado el 2026-11-24.** El servicio está implementado, integrado y revisado: 713 pruebas, 80 operaciones. Sin commit: lo decide el usuario. El registro, en §16. |
| Escrito | 2026-11-24, en la rama `backend` (sale de `main` en `17b33de`). En la rama solo existe este fichero. |
| Resultado | Un servicio Node.js en `backend/` con base de datos, API pública, API de administración y el contenido actual de la web ya cargado. |

## 0. Cómo usar este documento

- **Para ejecutarlo:** abre una sesión de Claude Code en la raíz del repo, en la rama `backend`, y pide «ejecuta el plan de `backend/plan.md`». Esa sesión es la **coordinadora**: hace la Fase 0, lanza los subagentes de §10, comprueba cada puerta y va marcando §16.
- **Cada subagente** recibe como encargo su ficha de §10 y la orden de leer antes §4, §5, §11 y las secciones que cite su ficha. No hay que copiarle el contenido: está aquí.
- **Las referencias `ruta:línea`** son del 2026-11-24. Si el fichero ha cambiado, se busca por el nombre de la constante.
- **Las versiones de §2** se comprobaron en npm ese día. §3 dice qué hay que volver a comprobar antes de empezar.
- **Si la ejecución se corta**, la siguiente sesión lee §16 y sigue desde la primera casilla sin marcar.

## 1. Objetivo y alcance

La web no tiene backend. El contenido vive en `src/content/*.ts` y en constantes dentro de cada `page.tsx`, y los tres formularios de `src/app/actions.ts` validan pero no guardan nada (los envíos se pierden). Este plan crea un servicio aparte que guarda ese contenido y lo sirve por HTTP, para que noches, fotos y textos se cambien sin tocar código.

**Dentro del plan**

- Base de datos con todas las entidades de §5.
- API pública de lectura, con las mismas reglas que hoy aplica `src/lib/events.ts`.
- Recepción de los tres formularios (newsletter, contacto, propuesta de noche), que pasan a guardarse.
- API de administración con acceso por usuario y contraseña.
- Subida de imágenes con la marca de agua de Barullo.
- Carga inicial: las 5 noches reales con sus 84 fotos, los ajustes del sitio, las páginas, las preguntas frecuentes y los textos legales.
- Herramientas para volcar y restaurar todos los datos, pensadas para el salto a MySQL.

**Fuera del plan** (se describen en §15)

- Conectar la web a la API. Este plan no modifica nada de `src/`.
- Panel de administración. De momento se edita con un cliente HTTP, con la documentación interactiva de la API o con scripts.
- Envío de correos (avisos al club, confirmación de alta, baja con un clic).
- Despliegue en un servidor y cambio efectivo a MySQL.
- Varios idiomas. Todo va en castellano; el manifiesto y los textos que hoy están en gallego se guardan tal cual, marcados con su idioma.

**Qué se queda en el código de la web y no entra en la base de datos**

| Qué | Dónde está hoy | Por qué no entra |
|---|---|---|
| Héroes 3D, viajes de cámara y bucles de marca | `src/content/brand.ts`, `heroes.ts`, `travel.ts` | Los generan scripts de Blender con coordenadas y variantes medidas |
| Medallas | `src/content/medals.ts`, `RandomMedal.tsx` | Adorno asignado por posición |
| Colores de cada rama | `src/content/ramas.ts` | Son tokens del sistema de diseño |
| Etiquetas de interfaz | Botones, estados, rótulos de formularios, mensajes de validación | No son contenido editorial |
| Textos con recuentos | «N noches por delante», «N fotos · N noches» | Se calculan a partir de los datos |
| Plantillas de metadatos | `/agenda/[mes]`, `/eventos/[slug]`, migas de pan | Se derivan de cada noche |

**Condiciones del encargo**

- Todo el trabajo va en la rama `backend`. No se hace commit ni push si el usuario no lo pide.
- Fuera de `backend/` solo se tocan dos ficheros de configuración de la raíz (§4.4) y, al final, un `docs/backend.md` nuevo.
- Los dos cambios sin confirmar que ya había en el árbol (`bocetos/disenos/logo/medalla-puas/A.png` y `package-lock.json` de la raíz) no son de este trabajo y no se tocan.
- En las rutas de la documentación del repo, `C:/DEV/barullo` es la carpeta local de otro desarrollador: equivale a la raíz de este repo.

## 2. Decisiones técnicas

### 2.1 Piezas y versiones

| Pieza | Elección | Versión vista en npm (2026-11-24) | Motivo |
|---|---|---|---|
| Lenguaje | TypeScript sobre Node.js, módulos ES, ejecutado con `tsx` | `tsx` 4.23.15 | Igual que el resto del repo. Sin paso de compilación: `tsc` solo comprueba tipos |
| Node.js | LTS 24 (recomendada) o 26 | — | Lo exigen Prisma 7 y `better-sqlite3`. Ver §3 |
| Servidor HTTP | Fastify 5 | 5.12.8 | Validación por ruta y `inject()` para probar sin abrir puerto |
| Contrato y validación | zod 4 con `fastify-type-provider-zod` | 7.0.0 (pide zod ≥ 4.1.5, fastify ^5.5 y `@fastify/swagger` ≥ 9.5.1) | Un solo esquema por ruta valida, da tipos y genera la documentación OpenAPI. La web ya usa zod ^4.6.7 |
| ORM | Prisma ORM **7** | 7.10.1, etiqueta `prev` | Mismo esquema y mismas consultas en SQLite y en MySQL. Ver §2.2 |
| Base de datos | SQLite con `better-sqlite3` y `@prisma/adapter-better-sqlite3` | 13.2.0 y 7.10.1 | Lo acordado para empezar |
| Imágenes | `sharp` | la raíz tiene 0.35.5 | La misma librería que usa `scripts/marca-agua.cjs` |
| Fechas | `date-fns` 4 con `@date-fns/tz` | 1.5.0 | La web ya usa `date-fns`; hace falta zona horaria explícita |
| Contraseñas | `scrypt` de `node:crypto` | incluido en Node | Sin módulo nativo que compilar en Windows |
| Sesiones | Token opaco guardado en la base de datos, enviado como `Authorization: Bearer` | — | Revocable y sin riesgo de CSRF mientras no haya panel |
| Tests | `node:test` con `app.inject()` | incluido en Node | Sin dependencias |
| Complementos de Fastify | `@fastify/multipart`, `static`, `rate-limit`, `helmet`, `cors`, `swagger`, `swagger-ui` | las últimas compatibles con Fastify 5 | Subidas, ficheros, límites, cabeceras y documentación |
| Variables de entorno | `dotenv` | — | Prisma 7 ya no carga `.env` por su cuenta |

### 2.2 Por qué Prisma 7 y no otra cosa

- **`npm install prisma` instala hoy la 8.0.0-rc.35.** Prisma 8 es una reescritura centrada en PostgreSQL: SQLite está en experimental y MySQL figura como «próximamente». No sirve para «SQLite ahora, MySQL después».
- **Prisma 7 admite los dos motores con el mismo esquema y el mismo código de consultas**, y convierte fechas y booleanos igual en ambos. Recibirá correcciones durante 18 meses desde que la 8 sea estable.
- **Descartados.** Drizzle sigue en 1.0-rc y pide un esquema distinto por motor. Kysely y Knex obligan a escribir a mano la conversión de fechas y booleanos entre motores, y esa parte no se probaría hasta el día del cambio.
- **Riesgo asumido.** En algún momento antes de mediados de 2028 habrá que pasar a Prisma 8 o a otro ORM. Para acotarlo, Prisma solo se usa en los ficheros de datos de cada módulo (§4.1): las rutas nunca lo importan.

### 2.3 Diferencias con la versión del plan aprobada el 2026-11-24

| Antes | Ahora | Motivo |
|---|---|---|
| Prisma sin versión | Prisma 7 fijado | La última de npm es la 8 en pruebas |
| `argon2` | `scrypt` incluido en Node | Evita compilar un módulo nativo |
| Sesión en cookie firmada | Token `Bearer` con sesiones en la base de datos | Sin panel no hay navegador que proteger; no hay CSRF |
| La siembra importa `src/content/` | La siembra lee ficheros JSON propios, extraídos una vez de `src/content/` | El backend no debe depender del código de la web, que acabará borrando esos ficheros |
| `Rama` como tabla | Lista fija validada (`B/00`–`B/03`) | Los colores viven en el CSS de la web; una rama nueva exige tocar el diseño |
| Medalla por noche en `Event` | Fuera | Es adorno asignado por posición |
| Sin borradores | `publishedAt` en la noche y `galleryPublished` en el álbum | Sin ellos una noche a medio escribir saldría publicada |
| Géneros sin detallar | Tablas `Genre` y `EventGenre` | Lista ordenada y sin duplicados |
| `Performance` siempre con artista | Artista opcional y nombre libre | «Invitado por anunciar» o «Barullo Club» no son fichas de artista |
| Sin volcado de datos | `data:export` y `data:import` | Es el puente a MySQL y sirve de copia de seguridad |

## 3. Antes de empezar: Fase 0 (sesión coordinadora)

| Comprobación | Cómo | Si no se cumple |
|---|---|---|
| Rama y árbol | `git branch --show-current` da `backend`; `git status` solo muestra los dos cambios previos y este fichero | Parar y preguntar |
| Node.js | `node -v` debe cumplir `^22.12` o `>=24`. **El 2026-11-24 este PC tenía la v23.6.0, que Prisma 7 rechaza** (`^20.19 \|\| ^22.12 \|\| >=24.0`) y que está fuera de soporte | Parar y pedir al usuario que instale Node 24 LTS (instalador oficial o un gestor de versiones). No seguir con la 23 |
| Estado de Prisma | `npm view prisma dist-tags` | Si `latest` ya es una 8 estable y su lista de bases de datos da SQLite y MySQL por estables, parar y replantear §2.2 con el usuario. Si no, seguir con la 7 |
| Línea base de la web | En la raíz, `npm run typecheck` y `npm run lint`. Anotar en §16 el resultado tal cual, aunque ya falle | Se compara al final: el backend no puede empeorarla |
| Memoria y disco | Unos 500 MB libres para dependencias y datos | Avisar |
| Sincronización | Si la carpeta del repo se sincroniza con Syncthing, excluir `backend/data/` en `.stignore` | Una base SQLite abierta no se puede sincronizar en vivo: se corrompe |

**Preguntas al usuario en la Fase 0** (una sola tanda):

1. ¿Autoriza un commit local por fase en la rama `backend`, sin push? Si no, la revisión de la Fase 4 usa `git add -N backend` para que los ficheros nuevos aparezcan en el diff.
2. Correo del primer usuario administrador.
3. Dirección de Kingston Club. En `remotion/src/carteles/dj/ejemplos.ts:5` aparece «Rúa Rogelio Abalde 18, Vigo»; se carga solo si el usuario la confirma.

**Opcional:** `/fewer-permission-prompts` o `/update-config` para permitir de antemano los scripts npm de `backend/`, y así los subagentes no se paran en cada confirmación.

## 4. Arquitectura

### 4.1 Carpetas de `backend/`

| Ruta | Contenido | Dueño |
|---|---|---|
| `plan.md` | Este documento | Coordinadora |
| `README.md` | Cómo arrancar, variables, recetas de uso | 1a lo empieza; coordinadora lo cierra |
| `package.json`, `tsconfig.json`, `.env.example`, `.gitignore` | Proyecto independiente, con su propio `node_modules` | 1a |
| Configuración de Prisma 7 (`prisma7.config.ts` desde la 7.10) | Ruta del esquema, migraciones, comando de siembra y URL de la base | 1a |
| `prisma/schema.prisma`, `prisma/migrations/` | Esquema de §5 y migración inicial | 1a; después, solo la coordinadora |
| `src/config.ts` | Variables de entorno validadas | 1a |
| `src/db/` | Único sitio que conoce el adaptador de la base de datos | 1a |
| `src/app.ts`, `src/server.ts` | Construcción de Fastify y arranque | 1a |
| `src/lib/` | Errores, textos, fechas, slugs, paginación, serialización de media, aviso de cambios | 1a (errores) y 1b (resto) |
| `src/domain/` | Listas fijas de §5.2 y registro de bloques de §9 | 1b |
| `src/auth/` | Contraseñas, sesiones, guardas, rutas de acceso | 1b |
| `src/modules/agenda/` | Noches, line-up, artistas, salas, géneros, lectura de álbumes | A |
| `src/modules/site/` | Ajustes, redes, horario, menús, páginas, bloques, FAQ, legales | B |
| `src/modules/media/` | Subida, tratamiento, marca de agua, ficheros, fotos de álbum | C |
| `src/modules/inbox/` | Los tres formularios y su bandeja | D |
| `src/generated/` | Cliente de Prisma generado. No se versiona | generado |
| `seed/` | Datos iniciales en JSON, extracción desde `src/content/` y siembra | E |
| `scripts/` | Gestión de usuarios (1b), volcado y restauración (E) | 1b y E |
| `test/helpers/` | Aplicación de prueba con base temporal | 1a |
| `test/<módulo>/` | Pruebas de cada módulo | El dueño del módulo |
| `assets/wordmark-kufi.svg` | Copia de `public/media/brand/wordmark-kufi.svg` para la marca de agua | 1a la copia; C la usa |
| `data/` | `barullo.db`, `uploads/` (público), `originals/` (privado), `tmp/`. No se versiona | generado |

Dentro de cada módulo hay tres capas: **datos** (lo único que habla con Prisma y devuelve objetos ya con la forma de la API), **esquemas** (zod de entrada y salida) y **rutas** (HTTP). Cada módulo expone un único complemento de Fastify que `src/app.ts` registra desde una lista fija escrita en la fase 1a, de modo que en la Fase 2 nadie edita `app.ts`.

### 4.2 Configuración

| Variable | Valor por defecto | Para qué |
|---|---|---|
| `PORT`, `HOST` | `4000`, `127.0.0.1` | Dónde escucha |
| `NODE_ENV` | `development` | En `production` se desactivan la documentación abierta y los comandos destructivos |
| `DATA_DIR` | `./data` | Base de datos, subidas y originales |
| `DATABASE_URL` | Fichero `barullo.db` dentro de `DATA_DIR` | Conexión |
| `PUBLIC_BASE_URL` | `http://localhost:4000` | Para construir las URL absolutas de las imágenes |
| `SITE_TZ` | `Europe/Madrid` | Zona en la que se interpretan y agrupan las fechas |
| `CORS_ORIGINS` | vacío | Orígenes de navegador permitidos. Vacío: ninguno |
| `TRUST_PROXY` | vacío | Direcciones de proxy de las que se acepta `X-Forwarded-For` |
| `SESSION_TTL_DAYS` | `30` | Duración de una sesión |
| `IP_HASH_SECRET` | obligatorio en producción | Clave para guardar las IP de los formularios como huella y no en claro |
| `UPLOAD_MAX_MB` | `25` | Tamaño máximo de una subida |
| `MEDIA_MAX_EDGE` | `1600` | Lado largo máximo de la copia pública. Las 84 fotos actuales miden 1600 |
| `DOCS_ENABLED` | activo salvo en producción | Documentación interactiva en `/docs` |
| `REVALIDATE_URL`, `REVALIDATE_SECRET` | vacío | Aviso a la web tras cada cambio. Sin valor no hace nada |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | — | Solo para crear el primer usuario |
| `SEED_DEMO` | `0` | Cargar también los datos de demostración |
| `LOG_LEVEL` | `info` | Detalle del registro |

**Scripts npm** (los nombres quedan fijados en la fase 1a, aunque el fichero al que apuntan llegue después): `dev`, `start`, `typecheck`, `test` (acepta una carpeta), `db:migrate`, `db:deploy`, `db:generate`, `db:seed`, `db:reset`, `content:export`, `data:export`, `data:import`, `user`.

### 4.3 Convenciones comunes

- **Rutas.** Todo cuelga de `/api/v1`. La administración, de `/api/v1/admin`. Las imágenes públicas, de `/uploads/`.
- **Nombres.** Identificadores en inglés (`slug`, `title`, `lineup`), como en `src/content/events.ts`. Valores de dominio en castellano donde la web ya los usa (`anunciado`, `ultimas`, `directo`). Comentarios y mensajes al público en castellano.
- **Colecciones.** Siempre `{ items: [...] }`, con `total`, `page` y `pageSize` cuando hay paginación.
- **Errores.** Siempre `{ error: { code, message, fields? } }`. Códigos: `validation_error` (400), `unauthorized` (401), `forbidden` (403), `not_found` (404), `conflict` (409), `payload_too_large` (413), `unsupported_media_type` (415), `rate_limited` (429), `internal_error` (500). `fields` lleva los mensajes por campo. Un 500 nunca enseña detalles internos.
- **Fechas.** Se guardan en UTC. Si una fecha llega sin zona, se interpreta en `SITE_TZ`. La API devuelve el instante en UTC y, además, la hora local ya calculada (§6.2), para que la web no dependa de la zona del servidor.
- **Días y horas sueltas.** Un día de calendario se guarda como texto `AAAA-MM-DD` y una hora como `HH:MM`. No son instantes.
- **Textos.** Texto plano, sin HTML ni Markdown. Se recortan los espacios de los extremos, los saltos se guardan como `\n` y todo se normaliza a Unicode NFC. Un texto largo separa sus párrafos con una línea en blanco, y la API lo devuelve como lista de párrafos donde la web espera una lista.
- **Dinero.** En céntimos enteros en la base de datos; en euros en la API, como hoy `priceFrom`.
- **Imágenes en las respuestas.** Siempre el mismo objeto: `id`, `src` (URL absoluta), `width`, `height`, `alt` y `focus` con `x` e `y` de 0 a 100.
- **Caché.** Lecturas públicas con `Cache-Control` corto (60 s las noches, 300 s el resto). Imágenes con caché de un año e inmutable, porque una clave de fichero nunca se reutiliza.
- **Registro.** Nunca se escriben cuerpos de petición, contraseñas, tokens ni correos. La cabecera `Authorization` se oculta.
- **Aviso de cambios.** Tras cada modificación correcta, el módulo llama a una función común indicando qué cambió (`events`, `albums`, `site`, `pages`, `faq`, `legal`). Si `REVALIDATE_URL` está configurada, se avisa a la web sin esperar su respuesta.
- **Salud.** `GET /health` (el proceso responde) y `GET /health/ready` (la base responde y `uploads/` es escribible).
- **Documentación.** OpenAPI generado desde los esquemas de cada ruta, visible en `/docs`.

### 4.4 Cambios fuera de `backend/`

| Fichero | Cambio | Por qué |
|---|---|---|
| Boletín | `subscribe` devuelve `FormState` y el formulario enseña la respuesta, como los otros dos | Con la API detrás, un alta que falla no puede parecer una que va bien. Es el único cambio visible de todo el trabajo, y solo aparece al enviar |
| Lugar de una noche | `placeOf()`: la sala enlazada, con lo que se sepa de ella; si no, el club | Barullo se mueve de sala y la dirección del club es de relleno |
| `tsconfig.json` de la raíz | Añadir `backend` a `exclude` | Su `include` es `**/*.ts`: sin esto `next build` comprueba los tipos del backend y falla donde no estén sus dependencias (por ejemplo, en Vercel) |
| `eslint.config.mjs` | Añadir `backend/**` a `globalIgnores` | Mismo trato que ya recibe `remotion/**` |
| `docs/backend.md` (nuevo, Fase 5) | Una página que apunta a `backend/README.md` | Costumbre del repo: cada pieza deja su documento en `docs/` |

El `.gitignore` de la raíz no se toca. Su regla `.env*` ocultaría `backend/.env.example`, así que el `.gitignore` propio de `backend/` lo vuelve a incluir.

## 5. Modelo de datos

### 5.1 Reglas para que el paso a MySQL sea mecánico

1. **Sin `enum` de Prisma y sin columnas `Json`.** Los valores cerrados son texto validado con zod (§5.2) y las listas son tablas.
2. **Sin tipos nativos `@db.*`, sin `Decimal`, `BigInt` ni `Bytes`.** En SQLite no existen o se comportan distinto.
3. **Tres clases de texto**, cada una con su límite en la validación, para que lo que entra en SQLite quepa después en MySQL:

   | Clase | Límite | Tipo en MySQL el día del cambio |
   |---|---|---|
   | `corto` | 191 caracteres | el que Prisma pone por defecto (`VARCHAR(191)`) |
   | `url` | 2048 caracteres | `VARCHAR(2048)` |
   | `largo` | 20 000 caracteres | `MEDIUMTEXT` |

   En `schema.prisma`, cada campo `url` o `largo` lleva un comentario que lo marca, para anotarlo de golpe ese día.
4. **Las claves únicas van sobre texto normalizado**: slugs en minúsculas ASCII, correos en minúsculas, códigos fijos. MySQL compara sin distinguir mayúsculas ni acentos y SQLite sí los distingue; así no hay sorpresas.
5. **Identificadores**: entero autoincremental en todas las tablas.
6. **Sin SQL escrito a mano.** Única excepción: los `PRAGMA` de arranque de SQLite (modo WAL y espera ante bloqueo), dentro de `src/db/`.
7. **Sin funciones exclusivas de un motor** en el cliente de Prisma (`skipDuplicates`, búsqueda de texto completo, filtros `insensitive`).
8. **Una prueba vigila estas reglas** leyendo `schema.prisma` y fallando si aparece algo de los puntos 1 y 2.

### 5.2 Listas fijas (`src/domain/`)

| Lista | Valores | Origen |
|---|---|---|
| Tipo de noche | `club`, `directo`, `showcase` | `EventKind`, `src/content/events.ts:6` |
| Estado de la noche | `anunciado`, `ultimas`, `agotado`, `cancelado`, `gratis` | `EventStatus`, `:5` |
| Proveedor de entradas | `fourvenues`, `dice`, `xceed`, `entradium`, `taquilla` | `TicketProvider`, `:4` |
| Rama | `B/00` Mix, `B/01` Techno, `B/02` Urbano, `B/03` DnB · Afro | `src/content/ramas.ts:23-28` |
| Tipo de imagen | `foto` (lleva marca de agua), `cartel`, `imagen` | nuevo |
| Menú | `header`, `footer-noches`, `footer-club`, `footer-legal`, `links` | `NAV`, `FOOTER_NAV`, `ENLACES` |
| Grupo de FAQ | `entradas`, `propon` | `src/content/faq.ts` |
| Clave de página | `home`, `agenda`, `galeria`, `club`, `contacto`, `entradas`, `propon`, `links`, `not-found`, `global` | rutas de `src/app/` |
| Día de la semana | `Monday` … `Sunday` | formato de schema.org que ya usa `SITE.openingHours` |
| Estado de suscriptor | `activo`, `baja` | nuevo |
| Estado de mensaje | `nuevo`, `leido`, `respondido`, `archivado`, `spam` | nuevo |
| Estado de propuesta | `nueva`, `en-curso`, `aceptada`, `descartada`, `spam` | nuevo |
| Rol | `admin`, `editor` | nuevo |

### 5.3 Tablas

En la columna Tipo, `?` significa opcional y `→` una relación. Todas las tablas de contenido llevan `id`, `createdAt` y `updatedAt`, que no se repiten abajo.

#### Agenda

**`Event`: la noche.** Sustituye a `ClubEvent` (`src/content/events.ts:17-42`) y a `COVERS` (`src/app/galeria/page.tsx:40-46`).

| Campo | Tipo | Notas |
|---|---|---|
| `slug` | corto, único | Minúsculas, números y guiones. No puede ser `months` ni `slugs` (chocan con rutas) |
| `title` | corto | |
| `tagline` | corto ? | |
| `kind` | tipo de noche | Por defecto `club` |
| `startsAt` | fecha y hora | Apertura de puertas |
| `endsAt` | fecha y hora | Cierre. Posterior a `startsAt` |
| `room` | corto | Texto que se muestra tal cual, p. ej. «Kingston Club · Vigo» |
| `venueId` | → `Venue` ? | Datos estructurados del sitio. No se puede borrar una sala en uso |
| `rama` | rama ? | Si falta, la web la sigue deduciendo de los géneros (`ramaOf`) |
| `flyerId` | → `Media` ? | Obligatorio para publicar |
| `coverId` | → `Media` ? | Portada del álbum. Si falta: la primera foto y, si no hay, el cartel |
| `priceFromCents` | entero ? | Vacío: sin precio. 0: gratis |
| `ticketUrl` | url ? | |
| `ticketProvider` | proveedor ? | |
| `status` | estado de la noche | Por defecto `anunciado` |
| `minAge` | entero | Por defecto 18 |
| `description` | largo | Párrafos |
| `featured` | sí/no | Hoy ninguna vista lo usa; se conserva por paridad |
| `galleryPublished` | sí/no | El álbum solo es público si está en sí |
| `publishedAt` | fecha y hora ? | Vacío: borrador, invisible en la API pública |

Que una noche sea «pasada» no es un campo: es `endsAt` anterior a ahora, igual que en `src/lib/events.ts:14`.

**`Performance`: una línea del line-up.** Sustituye a `lineup: Artist[]`.

| Campo | Tipo | Notas |
|---|---|---|
| `eventId` | → `Event` | Se borra con la noche |
| `artistId` | → `Artist` ? | No se puede borrar un artista con actuaciones |
| `name` | corto ? | Obligatorio si no hay artista. Si hay los dos, manda este |
| `role` | corto ? | «warm up», «b2b», «live» |
| `isHeadliner` | sí/no | |
| `position` | entero | Orden en el cartel |

**`Artist`.** Une `Artist` (`events.ts:8-15`) y `Resident` (`src/content/residents.ts:5-15`), que hoy no se relacionan.

| Campo | Tipo | Notas |
|---|---|---|
| `slug` | corto, único | |
| `name` | corto | |
| `sound` | corto ? | Lo que pincha, en dos o tres palabras |
| `bio` | largo ? | |
| `photoId` | → `Media` ? | |
| `instagram`, `soundcloud` | url ? | |
| `isResident` | sí/no | |
| `residentSince` | entero ? | Año |
| `position` | entero ? | Orden entre residentes |

**`Venue`: el sitio donde se celebra.** Hoy es texto libre en `room`. Barullo es una fiesta que se mueve: el sitio va con cada noche.

| Campo | Tipo |
|---|---|
| `slug` | corto, único |
| `name` | corto |
| `street`, `postalCode`, `city`, `region`, `country` | corto ? |
| `lat`, `lng` | decimal de coma flotante ? |
| `capacity` | entero ? |
| `mapsUrl` | url ? |

**`Genre`** (`name` corto, `slug` corto único) y **`EventGenre`** (`eventId`, `genreId`, `position`; clave: noche y género). Sustituyen a `genres: string[]`.

#### Fotos

**`Media`: un fichero subido.** Sustituye a `src/content/photo-sizes.json`, a `credits.json` y a los `pos` sueltos.

| Campo | Tipo | Notas |
|---|---|---|
| `kind` | tipo de imagen | |
| `storageKey` | corto, único | Ruta relativa dentro de `uploads/`, siempre con `/` |
| `originalKey` | corto ? | Ruta del original dentro de `originals/`. Nunca se sirve |
| `mime` | corto | |
| `width`, `height`, `bytes` | entero | De la copia pública |
| `sha256` | corto | Del original. Con índice, para avisar de duplicados |
| `alt` | corto ? | Uno por imagen, valga donde se use |
| `focusX`, `focusY` | entero | 0 a 100, por defecto 50. Equivale al `pos: "52% 50%"` de hoy |
| `hasWatermark` | sí/no | |
| `creditTitle`, `author`, `license` | corto ? | Créditos |
| `sourceUrl` | url ? | |
| `uploadedById` | → `User` ? | |

No se puede borrar una imagen que esté en uso (cartel, portada, foto de álbum, bloque de página, foto de artista, imagen del sitio o de una página).

**`Photo`: una foto dentro del álbum de una noche.** Sustituye a `gallery: string[]`.

| Campo | Tipo | Notas |
|---|---|---|
| `eventId` | → `Event` | Se borra con la noche; la imagen se queda |
| `mediaId` | → `Media` | |
| `position` | entero | |

Único: noche e imagen.

#### Sitio

**`SiteSettings`: una sola fila.** Sustituye a `SITE` (`src/content/site.ts:5-53`).

| Campo | Tipo | Notas |
|---|---|---|
| `name`, `legalName`, `city`, `region`, `country`, `locale`, `tagline` | corto | |
| `taxId` | corto ? | CIF, hoy `[PENDIENTE]` en los legales |
| `registryInfo` | largo ? | Datos registrales, hoy `[PENDIENTE]` |
| `url` | url | |
| `shortDescription` | largo | |
| `street`, `postalCode` | corto | |
| `lat`, `lng` | decimal de coma flotante | |
| `phone`, `email`, `bookingEmail`, `privateEmail` | corto | |
| `openingHoursText` | corto | |
| `capacity`, `minAge` | entero | |
| `defaultTicketProvider` | proveedor | |
| `priceRange` | corto | Hoy `€€`, fijo en `src/lib/seo.tsx:36` |
| `orgImageId` | → `Media` ? | Imagen del club para buscadores, hoy fija en `seo.tsx:35` |

**`SocialLink`.** Sustituye a `SITE.socials` y a las dos copias de `SOCIALS` (`Header.tsx:12-17`, `Footer.tsx:9-14`).

| Campo | Tipo | Notas |
|---|---|---|
| `network` | corto, único | `instagram`, `tiktok`, `soundcloud`, `spotify`, `youtube`, `ra` |
| `label` | corto | |
| `url` | url | |
| `position` | entero | |
| `isActive` | sí/no | |

Qué redes salen en la cabecera, en el pie o en `/links` lo sigue decidiendo el diseño de la web.

**`OpeningHours`: una fila por día abierto.** `weekday` (día de la semana, único), `opens` y `closes` (hora). La API agrupa los días con el mismo horario para devolver la forma actual de `SITE.openingHours`.

**`NavLink`.** Sustituye a `NAV` (`site.ts:61-66`), `FOOTER_NAV` (`:68-86`) y `ENLACES` (`src/app/links/page.tsx:23-28`).

| Campo | Tipo |
|---|---|
| `menu` | menú |
| `label` | corto |
| `href` | url |
| `description` | corto ? |
| `position` | entero |

#### Páginas y textos

**`Page`: una fila por página.** El conjunto es fijo (las claves de §5.2): se editan, no se crean ni se borran.

| Campo | Tipo | Notas |
|---|---|---|
| `key` | clave de página, único | |
| `seoTitle` | corto ? | |
| `seoDescription` | largo ? | La de `/club` ya pasa de 191 caracteres |
| `ogImageId` | → `Media` ? | |
| `heroEyebrow`, `heroTitle` | corto ? | |
| `heroLead` | largo ? | |
| `heroLeadLang` | corto ? | `gl` en `/club` |
| `heroAlt` | corto ? | Texto alternativo de la imagen del héroe |

Un campo vacío significa «la web usa su texto calculado». Así los rótulos con recuentos se quedan en código sin inventar un sistema de plantillas.

**`PageBlock`: un elemento de una lista de una página.** Qué grupos existen y qué campos usa cada uno lo fija el registro de §9.

| Campo | Tipo | Notas |
|---|---|---|
| `pageId` | → `Page` | |
| `group` | corto | `valores`, `carrete`, `pasos`… |
| `key` | corto ? | Identificador estable cuando la web necesita encontrar un elemento concreto |
| `position` | entero | |
| `eyebrow`, `title` | corto ? | |
| `text` | largo ? | |
| `icon` | corto ? | Nombre de icono de la web; si no existe, la web no pinta ninguno |
| `mediaId` | → `Media` ? | |
| `href` | url ? | |
| `ctaLabel` | corto ? | |
| `lang` | corto ? | `gl` en el manifiesto y en la frase |

**`Faq`.** `group` (grupo de FAQ), `question` (corto), `answer` (largo), `position`. Sustituye a `src/content/faq.ts`.

**`LegalDoc`** (`slug` corto único, `title`, `description` cortos, `updatedOn` día) y **`LegalSection`** (`docId`, `heading` corto, `body` largo, `position`). Sustituyen a `LEGAL_DOCS` (`src/content/legal.ts:18-210`). El cuerpo admite marcadores de los ajustes del sitio (§6.2), que es lo que hoy hace el fichero al interpolar `SITE`.

#### Buzón

**`Subscriber`**

| Campo | Tipo | Notas |
|---|---|---|
| `email` | corto, único | En minúsculas |
| `status` | estado de suscriptor | |
| `source` | corto ? | Desde dónde se apuntó |
| `consentAt` | fecha y hora | Prueba del consentimiento |
| `unsubscribeToken` | corto, único | Preparado para la baja con un clic |
| `ipHash` | corto ? | |

**`ContactMessage`**: `name`, `email`, `subject` (cortos), `message` (largo), `status` (estado de mensaje), `ipHash`, `userAgent` (cortos ?).

**`BookingRequest`**: `name`, `email`, `phone` (cortos), `preferredDate` (día), `people` (entero), `kind` (corto), `message` (largo ?), `status` (estado de propuesta), `ipHash` (corto ?).

#### Acceso

**`User`**: `email` (corto único, minúsculas), `name` (corto), `passwordHash` (corto; incluye sus parámetros), `role` (rol), `isActive` (sí/no), `lastLoginAt` (fecha y hora ?).

**`Session`**: `userId` (→ `User`, se borra con él), `tokenHash` (corto único; nunca se guarda el token), `expiresAt`, `lastUsedAt` ?, `userAgent` (corto ?).

## 6. API

### 6.1 Lectura pública

| Ruta | Devuelve | Sustituye a |
|---|---|---|
| `GET /events?scope=upcoming&limit=` | Publicadas con cierre posterior a ahora y no canceladas, de la más cercana a la más lejana | `getUpcomingEvents`, `getNextEvent` (`limit=1`), `getFeaturedEvents` |
| `GET /events?scope=past&limit=` | Publicadas ya cerradas, de la más reciente a la más antigua. Incluye canceladas | `getPastEvents` |
| `GET /events?month=AAAA-MM` | Todas las publicadas que empiezan ese mes en `SITE_TZ`, en orden. Incluye pasadas y canceladas | `getEventsByMonth` |
| `GET /events/months` | Meses con próximas noches y cuántas hay en cada uno | `getUpcomingMonths` |
| `GET /events/slugs` | Slug, fecha de cambio y si es pasada, de todas las publicadas | `getAllEventSlugs` y el sitemap |
| `GET /events/:slug` | Una noche publicada, con sus fotos | `getEventBySlug` |
| `GET /albums` | Noches pasadas con galería publicada y al menos una foto, de la más reciente a la más antigua, con portada y fotos | `getGalleryAlbums` |
| `GET /albums/:slug` | Un álbum | `/galeria/[slug]` |
| `GET /artists?resident=1`, `GET /artists/:slug` | Artistas | `RESIDENTS` |
| `GET /site` | Ajustes con la forma de `SITE`, redes, horario y menús | `SITE`, `NAV`, `FOOTER_NAV`, `ENLACES` |
| `GET /pages/:key` | SEO, héroe y bloques agrupados | Constantes de cada `page.tsx` |
| `GET /faq?group=` | Preguntas en orden | `FAQ_ENTRADAS`, `FAQ_PRIVADOS` |
| `GET /legal`, `GET /legal/:slug` | Documentos legales | `LEGAL_DOCS` |
| `GET /media/credits` | Imágenes con autoría y licencia | `credits.json` |

Las reglas de la primera columna reproducen exactamente `src/lib/events.ts:14-70`. Dos detalles que no deben perderse: una noche sigue siendo «próxima» hasta su hora de cierre, y el listado por mes no filtra ni pasadas ni canceladas.

### 6.2 Forma de las respuestas

**Noche.** Lleva los mismos nombres que `ClubEvent`, para que el cambio en la web sea sustituir el cuerpo de las funciones de `src/lib/events.ts`:

| Campo | Contenido |
|---|---|
| `slug`, `title`, `tagline`, `kind`, `status`, `minAge`, `featured`, `rama` | Como hoy |
| `date`, `endDate` | Instantes en UTC |
| `startsAtLocal`, `endsAtLocal`, `monthKey`, `tz` | Hora local ya calculada en `SITE_TZ` y clave de mes `AAAA-MM` |
| `room` | El texto de la noche |
| `venue` | La sala con su dirección y coordenadas, o vacío |
| `lineup` | Lista ordenada con `name`, `role`, `isHeadliner`, `soundcloud`, `instagram` y `artistSlug` |
| `genres` | Lista ordenada de nombres |
| `flyer`, `cover` | Objetos de imagen |
| `gallery` | Lista de URL, como hoy. Solo en el detalle y en los álbumes |
| `photos` | Lista de objetos de imagen. Solo en el detalle y en los álbumes |
| `photoCount` | Número de fotos, en todos los listados |
| `priceFrom`, `ticketUrl`, `ticketProvider` | Como hoy; el precio, en euros |
| `description` | Lista de párrafos |
| `isPast` | Calculado |

**Sitio.** `GET /site` devuelve un objeto con la misma forma que `SITE` (incluidos `address`, `geo`, `openingHours` agrupado y `socials` por red) más la lista completa de redes y los menús por nombre.

**Página.** `GET /pages/:key` devuelve `seo`, `hero` y `blocks`, este último como un objeto con una lista por grupo. Los bloques con imagen la traen ya desplegada. El grupo `manifiesto` devuelve su texto como lista de párrafos.

**Legales.** La lectura pública sustituye los marcadores por los ajustes vigentes; la de administración los devuelve sin tocar. Marcadores admitidos: `{{site.name}}`, `{{site.legalName}}`, `{{site.taxId}}`, `{{site.url}}`, `{{site.email}}`, `{{site.phone}}`, `{{site.street}}`, `{{site.postalCode}}`, `{{site.city}}`, `{{site.region}}`, `{{site.minAge}}`. Guardar un marcador desconocido es un error de validación. El documento `creditos` añade al final una sección calculada con las imágenes que tengan licencia, con el formato de `legal.ts:204-206`.

### 6.3 Formularios

| Ruta | Campos (los mismos nombres que usan hoy los formularios) | Respuesta correcta |
|---|---|---|
| `POST /subscribe` | `email` | Siempre la misma, exista o no el correo |
| `POST /contact` | `nombre`, `email`, `asunto`, `mensaje` | «Mensaje enviado. Te respondemos en 24-48 h.» |
| `POST /booking` | `nombre`, `email`, `telefono`, `fecha`, `personas`, `tipo`, `mensaje` (opcional) | «Solicitud recibida. Te confirmamos disponibilidad por teléfono o correo.» |

- Las reglas y los mensajes de validación se copian de `src/app/actions.ts:14-33`, y los de éxito de `:62` y `:72-75`. Así la web puede seguir mostrando lo mismo.
- Se añaden longitudes máximas: nombre 120, mensaje 5000, resto `corto`.
- Protección: límite de envíos por IP, un campo trampa oculto (si llega relleno se responde como si todo fuera bien y se marca como `spam`) y tamaño máximo del cuerpo.
- De la IP solo se guarda una huella calculada con `IP_HASH_SECRET`.
- En la base de datos los campos van en inglés (`name`, `subject`, `message`, `phone`, `preferredDate`, `people`, `kind`); la traducción se hace en la ruta.

### 6.4 Administración

Todas bajo `/api/v1/admin` y todas con sesión.

| Recurso | Operaciones |
|---|---|
| Acceso | `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`, `POST /auth/password` |
| Noches | Listar (con borradores, filtros por publicación, periodo y texto), crear, leer, modificar, borrar, `POST /events/:id/publish`, `POST /events/:id/unpublish` |
| Line-up y géneros | Van dentro del cuerpo de la noche como listas. Enviar la lista la sustituye entera |
| Fotos del álbum | `PUT /events/:id/photos` con la lista ordenada de imágenes: reordena, añade y quita en una sola operación |
| Artistas, salas | Crear, leer, modificar, borrar |
| Imágenes | `POST /media` (subida, §7), listar (por tipo, por noche, sin usar), leer, modificar (`alt`, foco, créditos), borrar |
| Sitio | `GET` y `PUT /site`; `PUT /site/socials`; `PUT /site/hours` |
| Menús | `GET /nav`; `PUT /nav/:menu` |
| Páginas | `GET /pages`; `GET` y `PATCH /pages/:key`; `PUT /pages/:key/blocks/:group` |
| FAQ | `GET /faq`; `PUT /faq/:group` |
| Legales | Listar, crear, leer, sustituir (documento con sus secciones), borrar |
| Suscriptores | Listar, cambiar estado, borrar, `GET /subscribers/export.csv` |
| Mensajes y propuestas | Listar por estado, cambiar estado, borrar |
| Referencia | `GET /meta`: las listas fijas de §5.2 y el registro de bloques de §9 |

Criterios comunes:

- **Las listas pequeñas y ordenadas se sustituyen enteras** (line-up, géneros, fotos, redes, horario, un menú, un grupo de bloques, un grupo de FAQ, las secciones de un legal), dentro de una transacción. No hay que gestionar posiciones una a una.
- **Publicar una noche exige** título, slug, fechas coherentes, `room`, cartel y estado. Un borrador puede estar incompleto.
- **El slug** se genera del título si no se envía (sin acentos, en minúsculas, con guiones) y, si ya existe, se le añade un sufijo numérico.
- **Borrar** una noche arrastra su line-up, sus géneros y sus fotos de álbum, pero no las imágenes.
- **Roles.** `editor` gestiona todo el contenido y lee y clasifica el buzón. Solo `admin` borra entradas del buzón y exporta suscriptores, porque son datos personales.
- **La exportación CSV** neutraliza las celdas que empiezan por `=`, `+`, `-` o `@`.

### 6.5 Acceso

- **Inicio de sesión** con correo y contraseña. Devuelve un token aleatorio y su caducidad. En la base solo se guarda su huella.
- **Contraseñas** con `scrypt`, sal por usuario y parámetros guardados junto a la huella, para poder endurecerlos más adelante. Mínimo 12 caracteres.
- **Misma respuesta y tiempo parecido** si el correo no existe o la contraseña es incorrecta.
- **Límite de intentos** por IP y por correo.
- **Cerrar sesión** borra la sesión. **Cambiar la contraseña** cierra las demás sesiones del usuario.
- **No hay registro público ni gestión de usuarios por API.** Los usuarios se crean, se listan, se desactivan y cambian de contraseña con `npm run user`. El primero puede crearlo la siembra con `ADMIN_EMAIL` y `ADMIN_PASSWORD`.

## 7. Imágenes

**Dónde van.** La copia pública en `DATA_DIR/uploads/<storageKey>` y el original en `DATA_DIR/originals/<originalKey>`. Solo `uploads/` se sirve por HTTP. Este reparto es contrato entre el módulo de media (agente C) y la siembra (agente E).

**Qué pasa al subir** (`POST /admin/media`, un fichero por petición, con `kind`, y opcionalmente `alt` y `eventId`):

1. Se comprueba el tamaño y se identifica el tipo **por el contenido**, no por el nombre ni por la cabecera. Entran JPEG, PNG, WebP y AVIF. SVG, GIF y animaciones se rechazan.
2. Se limita el número de píxeles para que una imagen trampa no agote la memoria.
3. Se guarda el original intacto en `originals/`.
4. Se genera la copia pública **siempre recodificando**: se aplica la orientación EXIF, se reduce hasta `MEDIA_MAX_EDGE` y se eliminan los metadatos (posición GPS incluida).
5. Si `kind` es `foto`, se añade la marca de agua.
6. Se miden la anchura y la altura de la copia pública y se crea la fila `Media`.
7. Si llegó `eventId`, la foto se añade al final del álbum de esa noche.
8. Si algo falla, no queda ningún fichero a medias.

**Marca de agua.** Se reescribe dentro del módulo la receta de `scripts/marca-agua.cjs:31-65`, sin importar ese script: el wordmark en hueso `#f2efe8` con opacidad 0,88, de ancho igual al 20 % del lado corto, abajo y centrado, con sombra negra difuminada. Margen inferior del 3 % del lado corto en verticales, 6,5 % si la foto es casi 4:5, y 7,5 % en apaisadas. Salida JPEG calidad 86 con mozjpeg. Se corrige un defecto del script: mide la foto antes de aplicar la orientación EXIF, y hay que medir después.

**Nombres de fichero.** Los genera el servidor, son únicos y nunca se reutilizan. El nombre que trae el fichero del usuario no se usa para nada.

**Cómo se sirven.** Con el tipo correcto, `nosniff`, caché de un año y permiso explícito para incrustarse desde otro origen. Este último punto es fácil de olvidar: con las cabeceras de seguridad por defecto, la web, que estará en otro dominio, no podría mostrar las fotos.

## 8. Carga inicial

### 8.1 De dónde sale cada dato

La siembra lee ficheros JSON de `backend/seed/data/`. Esos ficheros se crean una vez, de dos maneras:

| Fichero | Contenido | Cómo se obtiene | Cómo se verifica |
|---|---|---|---|
| `events.json` | Las 5 noches de `PAST_NIGHTS` (`events.ts:71-142`): datos, line-up, géneros, cartel, orden exacto de la galería, portada y foco de `COVERS` | **Extracción automática**: un script importa `src/content/events.ts` y vuelca el resultado | Recuento y orden de fotos por noche; instantes UTC de §8.3 |
| `site.json` | `SITE`, redes, horario, `NAV`, `FOOTER_NAV` (más «Créditos de fotos», que añade `Footer.tsx:25`) y `ENLACES` | Extracción automática de `site.ts`; `ENLACES` se transcribe de `links/page.tsx:23-28` | 6 redes, 3 días, 20 enlaces de menú |
| `faq.json` | 8 + 3 preguntas | Extracción automática de `faq.ts` | 11 filas |
| `legal.json` | 5 documentos | **Transcripción** de `legal.ts`, cambiando cada `${SITE.x}` por su marcador | Al sustituir los marcadores, el resultado debe ser idéntico, letra a letra, a lo que hoy produce `LEGAL_DOCS` |
| `pages.json` | Las 10 páginas y sus bloques según §9 | **Transcripción** desde cada `page.tsx` y componente | Un script comprueba que cada texto transcrito aparece literalmente en su fichero de origen |
| `venues.json` | Kingston Club, Vigo | A mano; dirección solo si el usuario la confirmó | — |
| `demo/*.json` | 13 noches de demostración, 4 residentes, 28 imágenes de demostración con sus créditos | Transcripción de `events.ts:149-450`, `residents.ts:19-58` y `credits.json` | Las fechas calculadas coinciden con las que da `events.ts` evaluado en el mismo instante |

- **La extracción automática es de un solo uso.** `content:export` es el único punto del backend que lee `src/`, y necesita las dependencias de la raíz instaladas porque `events.ts` importa `date-fns`. Las constantes de las páginas no se pueden importar (no se exportan y esos ficheros cargan React), por eso se transcriben y se verifican.
- **Los ficheros JSON se escriben en UTF-8 sin BOM**: tienen «Nëro», «Lúa» y texto en gallego.
- **Las fechas de las noches reales** se guardan en el JSON como hora local sin zona (`2025-11-07T23:59`) y la siembra las convierte con `SITE_TZ`. No dependen del reloj ni de la zona del equipo.
- **Las noches de demostración** tienen fechas relativas a hoy («el próximo viernes más N semanas»), así que el JSON guarda la regla y no la fecha. Un error conocido del origen: `ruido-blanco-live` cierra antes de abrir (`events.ts:180-181`); en el JSON el cierre pasa a las 03:00 del día siguiente.

### 8.2 Comportamiento de la siembra

- **Fotos.** Copia cada `public/media/fotos/<fecha>/<NN>.jpg` a `uploads/fotos/<fecha>/<NN>.jpg` (ya llevan marca de agua) y cada `media-originales/fotos/<fecha>/<NN>.jpg` a `originals/`. Mide las dimensiones con `sharp`; no se fía de `photo-sizes.json`.
- **Textos alternativos y focos.** Salen de los carteles de `events.ts`, de `COVERS`, de `REEL` (`club/page.tsx:54-63`) y de las dos tarjetas de `club/page.tsx:224-227`. Se ha comprobado que ninguna foto recibe dos valores distintos.
- **No pisa datos.** Si la base ya tiene contenido, la siembra se niega a ejecutarse salvo que se fuerce de forma explícita. `db:reset` no funciona con `NODE_ENV=production`.
- **Repetible.** Ejecutarla dos veces seguidas, forzada, deja exactamente lo mismo.
- **Demostración.** Solo con `SEED_DEMO=1`. Existe la operación inversa, que borra los datos de demostración por sus claves.
- **Primer usuario.** Si no hay ninguno y están `ADMIN_EMAIL` y `ADMIN_PASSWORD`, lo crea con rol `admin`.

### 8.3 Qué debe haber tras sembrar (sin demostración)

| Tabla | Filas | Detalle |
|---|---|---|
| `Event` | 5 | Publicadas, con galería publicada |
| `Performance` | 5 | «Barullo Club», cabeza de cartel, sin artista |
| `Genre` / `EventGenre` | 2 / 10 | Urbano, Club |
| `Venue` | 1 | Kingston Club |
| `Media` | 84 | Tipo `foto`, con marca de agua, 1600 px de lado largo |
| `Photo` | 84 | 22, 14, 20, 20 y 8 por noche |
| `SiteSettings` | 1 | Imagen del club: `fotos/2025-09-05/01.jpg` |
| `SocialLink` | 6 | |
| `OpeningHours` | 3 | Jueves, viernes y sábado |
| `NavLink` | 20 | 4 + 3 + 4 + 5 + 4 |
| `Page` | 10 | |
| `PageBlock` | según §9 | |
| `Faq` | 11 | |
| `LegalDoc` | 5 | |

Instantes que deben salir (la noche del 7 de noviembre ya es horario de invierno):

| Noche | `startsAt` (UTC) | `endsAt` (UTC) |
|---|---|---|
| `barullo-18-07-2025` | 2025-07-18 21:59 | 2025-07-19 03:30 |
| `barullo-25-07-2025` | 2025-07-25 21:59 | 2025-07-26 03:30 |
| `barullo-05-09-2025` | 2025-09-05 21:59 | 2025-09-06 03:30 |
| `barullo-10-10-2025` | 2025-10-10 21:59 | 2025-10-11 03:30 |
| `barullo-07-11-2025` | 2025-11-07 22:59 | 2025-11-08 04:30 |

Orden de galería que debe conservarse: en `barullo-10-10-2025` las tres primeras fotos son la 03, la 07 y la 01; en `barullo-05-09-2025`, la 03, la 07 y la 09; en `barullo-07-11-2025`, la 02 y la 01.

### 8.4 Volcado y restauración

- `data:export` escribe todas las tablas en JSON, en orden de dependencias. `data:import` las carga en una base vacía conservando los identificadores.
- No incluyen los ficheros de `uploads/` ni de `originals/`, que se copian aparte.
- Sirven de copia de seguridad lógica y son el paso de datos el día que se cambie a MySQL (§15.1).

## 9. Registro de bloques de página

El registro vive en `src/domain/` y dice, para cada página, qué grupos admite, qué campos usa cada grupo, cuáles son obligatorios y cuántos elementos caben. La API de administración valida contra él y lo publica en `GET /admin/meta`.

| Página | Grupo | Elementos hoy | Campos | Origen |
|---|---|---|---|---|
| `global` | `propon-cta` | 1 | `title`, `text` | `src/components/home/ProposeCta.tsx:23,33` |
| `global` | `newsletter` | 1 | `title`, `text` | `src/components/home/Newsletter.tsx:52-54,62` |
| `club` | `frase` | 1 | `text` con la palabra destacada entre asteriscos, `lang` | `src/app/club/page.tsx:136-137` |
| `club` | `valores` | 4 | `title`, `text` | `:43-48` |
| `club` | `carrete` | 8 | `mediaId`, `title` (el pie de foto) | `:54-63` |
| `club` | `manifiesto` | 1 | `text` (5 párrafos), `lang` | `:34-40` |
| `club` | `puentes` | 2 | `title`, `href`, `mediaId` | `:224-227` |
| `entradas` | `pasos` | 4 | `icon`, `title`, `text` | `src/app/entradas/page.tsx:24-45` |
| `propon` | `formatos` | 4 | `icon`, `title`, `text` | `src/app/eventos-privados/page.tsx:29-34` |
| `propon` | `pasos` | 4 | `title`, `text` | `:22-27` |
| `propon` | `tipos` | 5 | `title` | `:111` |
| `contacto` | `vias` | 3 | `key`, `icon`, `title`, `text`, `href`, `ctaLabel` | `src/app/contacto/page.tsx:22-44` |
| `contacto` | `asuntos` | 6 | `title` | `src/components/forms/ContactForm.tsx:10-17` |
| todas | `secciones` | varios | `key`, `eyebrow`, `title`, `text` | Encabezados de sección de cada página |

Notas para quien transcriba:

- **Campos de página.** Además de los bloques, cada `Page` lleva su SEO y su héroe. Orígenes: `src/app/page.tsx:13-18`, `agenda/page.tsx:19-29,63-64`, `galeria/page.tsx:22-28,93-94`, `club/page.tsx:20-26,108-115`, `contacto/page.tsx:14-19,62-65`, `entradas/page.tsx:14-20,62-70`, `eventos-privados/page.tsx:13-19,53-57`, `links/page.tsx:14-19`, `not-found.tsx:7,18,21`.
- **Lo que depende de datos se deja vacío.** El antetítulo de `/galeria`, la entradilla de `/agenda` y el texto de las tarjetas `puentes` llevan recuentos: se quedan en código.
- **Donde el código interpola `SITE`**, se guarda el texto ya resuelto («Vigo · jueves a sábado», «Barullo · Club de música en Vigo»).
- **Las `vias` de contacto** que enlazan a un correo del sitio (`booking` y `general`) dejan `href` y `ctaLabel` vacíos y llevan su `key`: la web pone el correo vigente. La vía `propon` sí lleva su enlace y su texto.
- **`secciones`** recoge los encabezados con peso editorial, cada uno con una `key` estable. En `/club`: `del-manifiesto`, `valores`, `carrete`, `manifiesto` y `puentes` (`club/page.tsx:128,146-147,177-181,191-197,222`). En el resto: los de `PastNights.tsx`, `MonthStrip.tsx`, `GalleryWall.tsx` y los títulos y párrafos de sección de cada `page.tsx`.
- **El manifiesto no se traduce ni se reescribe.** Lo pide el comentario de `club/page.tsx:30-33`.
- **Los títulos van en una línea.** Los saltos de «La agenda, / antes que nadie» son de maqueta.

## 10. Ejecución con subagentes

### 10.1 Mapa

| Fase | Quién | Tipo de agente | En paralelo con | Entrega |
|---|---|---|---|---|
| 0. Preparación | Coordinadora | — | — | §3 cumplido, línea base anotada |
| 1a. Andamiaje y esquema | Subagente | `general-purpose` | — | Proyecto que arranca, esquema y migración |
| 1b. Acceso y utilidades | Subagente | `general-purpose` | Auditoría | Sesiones, guardas, utilidades, listas fijas, registro de bloques |
| Auditoría del esquema | Subagente | `Explore` (solo lectura) | 1b | Lista de huecos entre el contenido actual y el esquema |
| 2. Rebanadas | 5 subagentes: A, B, C, D, E | `general-purpose` | Entre sí | Cada módulo completo, con pruebas |
| 3. Integración | Coordinadora | — | — | Todo junto, sembrado y con paridad comprobada |
| 4. Revisión | Coordinadora con skills, y un subagente | `general-purpose` | — | Hallazgos corregidos; prueba de uso a ciegas superada |
| 5. Cierre | Coordinadora | — | — | Documentación y resumen |

Son 9 subagentes en total. La coordinadora no delega lo que no puede soltar: decidir cambios de esquema, comprobar las puertas y hablar con el usuario.

**Qué es una puerta.** Antes de lanzar la fase siguiente, la coordinadora comprueba por sí misma los criterios de aceptación de la ficha: lee los ficheros entregados, pasa las pruebas y la comprobación de tipos, y prueba a mano lo que la ficha diga. El informe del subagente orienta, pero no sustituye a esa comprobación. Si un criterio no se cumple, se devuelve al mismo subagente con el fallo concreto.

Los subagentes trabajan todos en el mismo árbol de trabajo, cada uno en sus carpetas (§4.1). No se usan árboles de trabajo aislados porque el trabajo no está confirmado en git y cada árbol nuevo nacería sin el andamiaje.

Si se prefiere repartir el gasto, el agente E puede lanzarse cuando termine el primero de los otros cuatro: no depende de ellos.

### 10.2 Fase 1a: andamiaje y esquema

- **Lee antes:** §2, §3, §4, §5, §11, §14 y la guía de inicio de Prisma 7 para SQLite y su guía de cambios (enlaces en §14).
- **Le pertenece:** todo `backend/` salvo este fichero, y los dos cambios de §4.4.
- **Tarea:**
  1. Crear el proyecto con todas las dependencias de §2.1 **ya instaladas y con versión exacta**, para que nadie más tenga que instalar nada. Prisma, `@prisma/client` y el adaptador, fijados a la 7.
  2. Configurar Prisma 7 según su guía: generador nuevo con carpeta de salida, fichero de configuración, adaptador de `better-sqlite3`.
  3. Escribir `schema.prisma` con §5 entero, crear la migración inicial y generar el cliente.
  4. Escribir la configuración validada, el acceso a la base (con WAL y espera ante bloqueo), la construcción de la aplicación (cabeceras de seguridad, CORS según configuración, límites sin activar por defecto, tratamiento de errores de §4.3, documentación OpenAPI) y el arranque con cierre ordenado.
  5. Dejar registrados en `app.ts` los complementos de `auth` y de los cuatro módulos, vacíos.
  6. Montar el arnés de pruebas: una función que da una aplicación con base de datos propia y vacía. La base se obtiene copiando una plantilla ya migrada que se crea una sola vez, de forma atómica, antes de las pruebas.
  7. Aplicar los dos cambios de §4.4 y copiar el SVG del wordmark a `assets/`.
  8. Empezar `README.md` con las versiones instaladas y cómo arrancar.
- **Criterios de aceptación:**
  - Desde una copia limpia: instalar, migrar y pasar las pruebas funciona con tres órdenes.
  - `GET /health` y `GET /health/ready` responden bien; `/docs` muestra la documentación.
  - El comando de migración y el servidor abren **el mismo fichero** de base de datos (prueba: migrar, insertar una fila con una herramienta y leerla desde el servidor).
  - La prueba de portabilidad del esquema (§5.1, punto 8) pasa.
  - Dos escrituras simultáneas no devuelven error de base bloqueada.
  - En la raíz, `npm run typecheck` y `npm run lint` dan lo mismo que la línea base.
- **Informe:** versiones instaladas, árbol de ficheros creado, resultado de las pruebas, cualquier desviación respecto a §5 y por qué.

### 10.3 Auditoría del esquema (en paralelo con 1b)

- **Tipo:** `Explore`. No modifica nada.
- **Encargo:** «Recorre `src/content/*.ts`, cada `page.tsx` de `src/app/`, `src/components/layout/`, `src/components/home/`, `src/components/forms/` y `src/lib/seo.tsx`. Para cada dato editable que encuentres, di en qué tabla y campo de `backend/prisma/schema.prisma` cae. Devuelve dos listas: datos sin sitio en el esquema, y campos del esquema sin origen ni propósito claro. Usa §1 de `backend/plan.md` para saber qué se queda fuera a propósito.»
- **No se le dan las conclusiones de este plan** más allá de esa referencia: interesa una lectura que no esté anclada en la nuestra.
- **Qué hace la coordinadora con el resultado:** decide qué huecos son reales, cambia el esquema ella misma cuando 1b haya terminado, crea la migración y regenera el cliente. A partir de ahí el esquema queda **congelado** para la Fase 2.

### 10.4 Fase 1b: acceso y utilidades

- **Lee antes:** §4.3, §5.2, §6.5, §9, §11.
- **Le pertenece:** `src/auth/`, `src/lib/` (menos errores), `src/domain/`, `scripts/` (gestión de usuarios), `test/auth/`, `test/lib/`.
- **Tarea:**
  1. Contraseñas, sesiones, guardas (`requiere usuario`, `requiere admin`) y las cuatro rutas de acceso, con su límite de intentos.
  2. Gestión de usuarios por línea de órdenes: crear, listar, desactivar, cambiar contraseña.
  3. Utilidades comunes: clases de texto con sus límites y normalización, párrafos, slugs, paginación, conversión de fechas con `SITE_TZ` (incluidos límites de mes), serialización de imágenes con su URL, aviso de cambios.
  4. Listas fijas de §5.2 y registro de bloques de §9, con su validación.
  5. Un ayudante de pruebas que devuelva una cabecera de sesión válida para cada rol.
- **Criterios de aceptación:**
  - Token caducado, revocado o mal formado: 401. Usuario desactivado: 401. Rol insuficiente: 403.
  - Tras cambiar la contraseña, las demás sesiones dejan de valer.
  - Correo inexistente y contraseña incorrecta devuelven lo mismo.
  - En la base no aparece ningún token ni contraseña en claro.
  - Las conversiones son correctas en los límites de mes y en las noches de cambio de hora (29 de marzo y 25 de octubre de 2026).
  - Una fecha sin zona se interpreta en `SITE_TZ`; una con zona se respeta.
  - El registro rechaza un grupo desconocido, un campo obligatorio ausente y un exceso de elementos.
- **Informe:** interfaz de las guardas y de cada utilidad (nombre, entrada, salida), para pegarlo en los encargos de la Fase 2.

### 10.5 Fase 2, agente A: agenda

- **Lee antes:** §4.3, §5.3 (Agenda y Fotos), §6.1, §6.2, §6.4, §11 y `src/lib/events.ts` entero.
- **Le pertenece:** `src/modules/agenda/`, `test/agenda/`.
- **Tarea:** capa de datos, esquemas y rutas públicas y de administración de noches, artistas y salas; lectura de álbumes.
- **Criterios de aceptación:**
  - Una noche en curso (ya abierta, aún no cerrada) sale en «próximas» y no en «pasadas».
  - «Próximas» excluye canceladas; «pasadas» y el listado por mes las incluyen. Ninguna lectura pública devuelve borradores.
  - Una noche que empieza a las 00:30 del día 1, hora de Madrid, pertenece a ese mes aunque en UTC sea el anterior.
  - El detalle respeta el orden del line-up, de los géneros y de las fotos.
  - La portada sigue la regla: portada, primera foto, cartel.
  - Un álbum solo aparece si la noche es pasada, tiene fotos y su galería está publicada.
  - El precio va y vuelve sin perder céntimos (15, 12,5, 0 y vacío).
  - Crear una noche con line-up y géneros en una sola petición funciona; modificarla enviando otra lista la sustituye.
  - No se puede publicar sin cartel. No se aceptan cierre anterior a la apertura, estados inventados ni los slugs reservados.
  - Dos títulos iguales reciben slugs distintos.
  - Borrar una noche borra sus líneas y deja las imágenes. Borrar un artista con actuaciones o una sala en uso da 409.
  - Sin sesión, toda la administración da 401.
- **Informe:** rutas creadas, forma final de la respuesta de noche y de álbum, dudas.

### 10.6 Fase 2, agente B: sitio y páginas

- **Lee antes:** §4.3, §5.3 (Sitio; Páginas y textos), §6.1 a §6.4, §9, §11, y `src/content/site.ts`, `faq.ts` y `legal.ts`.
- **Le pertenece:** `src/modules/site/`, `test/site/`.
- **Tarea:** ajustes, redes, horario, menús, páginas, bloques, FAQ y legales; lectura pública y administración; marcadores de los legales; sección calculada de créditos; `GET /admin/meta`.
- **Criterios de aceptación:**
  - `GET /site` tiene la forma de `SITE`: mismos nombres, `address` y `geo` anidados, `socials` por red.
  - Con jueves 23:59–05:30 y viernes y sábado 23:59–06:30, el horario agrupado da dos entradas, como `SITE.openingHours`.
  - Sustituir un menú, un grupo de bloques o un grupo de FAQ es atómico: si un elemento no valida, no cambia nada.
  - Una clave de página desconocida da 404. No se pueden crear ni borrar páginas.
  - Un bloque con imagen la devuelve desplegada. El manifiesto sale como lista de párrafos y conserva su idioma.
  - Un legal con marcadores sale resuelto en público y sin tocar en administración. Un marcador desconocido no se puede guardar.
  - Cambiar el correo del sitio cambia el texto público de los legales sin editarlos.
  - Validaciones: correos, URL, coordenadas dentro de rango, horas `HH:MM`.
- **Informe:** rutas creadas, forma de las respuestas de sitio y de página, dudas.

### 10.7 Fase 2, agente C: imágenes y fotos de álbum

- **Lee antes:** §4.3, §5.3 (Fotos), §6.4, §7, §11 y `scripts/marca-agua.cjs` entero.
- **Le pertenece:** `src/modules/media/`, `test/media/`.
- **Tarea:** subida, tratamiento, marca de agua, almacenamiento, servicio de ficheros, gestión de imágenes y `PUT /admin/events/:id/photos`.
- **Criterios de aceptación:**
  - Una foto subida deja su original intacto y una copia pública orientada, reducida, sin metadatos y con marca de agua.
  - **Paridad con lo publicado:** al tratar `media-originales/fotos/2025-11-07/01.jpg`, el resultado coincide con `public/media/fotos/2025-11-07/01.jpg` en tamaño y, salvo diferencias de compresión, en imagen. Repetirlo con una vertical y una apaisada.
  - Una foto con orientación EXIF girada sale derecha y con la marca abajo y centrada.
  - Un `cartel` no lleva marca.
  - Un fichero que no es imagen, un SVG, uno corrupto o uno demasiado grande se rechazan sin dejar restos en disco.
  - La anchura y la altura guardadas son las de la copia pública.
  - La URL devuelve la imagen con su tipo, caché larga y permiso de incrustación desde otro origen. Los originales no son alcanzables por ninguna URL.
  - Ningún parámetro permite salir de `uploads/`.
  - Subir con `eventId` añade la foto al final del álbum. `PUT` reordena, añade y quita en una operación.
  - Borrar una imagen en uso da 409; una libre desaparece de la base y del disco.
  - Las claves de fichero usan `/` también en Windows.
- **Informe:** rutas creadas, formato de las claves de fichero, cómo se probó la paridad, dudas.

### 10.8 Fase 2, agente D: buzón

- **Lee antes:** §4.3, §5.3 (Buzón), §6.3, §6.4, §11 y `src/app/actions.ts` entero.
- **Le pertenece:** `src/modules/inbox/`, `test/inbox/`.
- **Tarea:** los tres formularios públicos con sus protecciones, y la bandeja de administración con la exportación de suscriptores.
- **Criterios de aceptación:**
  - Los mensajes de validación y de éxito son, letra a letra, los de `actions.ts`.
  - Apuntarse dos veces con el mismo correo no falla ni duplica; quien estaba de baja vuelve a estar activo. La respuesta no revela si el correo existía.
  - El correo se guarda en minúsculas y sin espacios.
  - Con el campo trampa relleno, la respuesta es de éxito y el envío queda como `spam` o no se guarda.
  - Superado el límite de envíos, 429. Cuerpo demasiado grande, 413.
  - `personas` fuera de 1–500 o `fecha` que no es un día válido se rechazan.
  - La IP nunca aparece en claro en la base.
  - La bandeja pagina y filtra por estado. `editor` no puede borrar ni exportar; `admin` sí.
  - En el CSV, una celda que empieza por `=` sale neutralizada.
- **Informe:** rutas creadas, límites elegidos, nombre del campo trampa, dudas.

### 10.9 Fase 2, agente E: carga inicial

- **Lee antes:** §5, §7 (reparto de carpetas), §8, §9, §11, y los ficheros de origen que cita §8.1.
- **Le pertenece:** `seed/`, `scripts/` (volcado y restauración), `test/seed/`.
- **Tarea:** extracción desde `src/content/`, transcripción de páginas y legales con sus verificadores, siembra, datos de demostración, volcado y restauración, y un comprobador de paridad contra la API.
- **Criterios de aceptación:**
  - Sobre una base vacía, la siembra deja exactamente lo de §8.3: recuentos, instantes y orden de galerías.
  - Cada texto de `pages.json` aparece literalmente en su fichero de origen. El verificador lo demuestra y lista las excepciones documentadas en §9.
  - Los legales, con los marcadores sustituidos por los valores de `SITE`, son idénticos a `LEGAL_DOCS`.
  - Sobre una base con contenido, la siembra se niega. Forzada dos veces, el resultado no cambia.
  - Con `SEED_DEMO=1` aparecen 13 noches futuras cuyas fechas coinciden con las de `events.ts` evaluado en ese momento (salvo la corrección de `ruido-blanco-live`). La operación inversa las quita sin tocar las reales.
  - Volcar, vaciar y restaurar deja la base igual, fila a fila.
  - Los ficheros JSON están en UTF-8 sin BOM y «Nëro» se lee bien.
- **Informe:** recuentos reales por tabla, excepciones de la verificación literal, y la lista de comprobaciones de paridad que quedan pendientes de que existan las rutas de A y B.

### 10.10 Fase 3: integración (coordinadora)

1. Aplicar los cambios de esquema que hayan pedido los agentes, en una sola migración, y regenerar el cliente.
2. Comprobación de tipos y batería completa de pruebas. Corregir las costuras entre módulos.
3. Base nueva: migrar, sembrar, arrancar.
4. Pasar el comprobador de paridad de E contra el servidor en marcha.
5. Recorrer §12.

### 10.11 Fase 4: revisión

| Paso | Con qué | Qué se hace con el resultado |
|---|---|---|
| Hacer visible el diff | Commit local si el usuario lo autorizó en la Fase 0; si no, `git add -N backend` | — |
| Revisión de corrección | Skill `/code-review` con nivel `high` sobre `backend/`. El nivel máximo, solo si el usuario lo pide | La coordinadora corrige lo confirmado y vuelve a pasar las pruebas |
| Revisión de seguridad | Skill `/security-review` | Igual. Atención especial a la lista de abajo |
| Limpieza | Skill `/simplify` | Aplica y vuelve a pasar las pruebas |
| Prueba de uso a ciegas | Subagente `general-purpose` | Si no consigue algo, se arregla la documentación o la API, no se le explica |

**Lista para la revisión de seguridad:** huellas de contraseñas y tokens; respuesta idéntica ante correo inexistente; límites de intentos y de envíos; subidas (tipo por contenido, tamaño, píxeles, nombres, recorrido de directorios, restos en disco); campos aceptados uno a uno y no en bloque; errores sin detalles internos; cabeceras y CORS; originales inalcanzables; inyección en CSV; registro sin datos personales; `.env` fuera de git; comandos destructivos bloqueados en producción.

**Encargo de la prueba a ciegas:** «Tienes un servidor en `http://127.0.0.1:<puerto>` y dos fuentes de información: `backend/README.md` y la documentación de `/docs`. No leas el código fuente. Con peticiones HTTP: inicia sesión; crea una noche para el próximo viernes a las 23:59 con dos artistas; sube un cartel; publícala y comprueba que sale en la lectura pública; sube tres fotos a una noche pasada, cámbialas de orden y pon la tercera de portada; cambia el teléfono del sitio; añade una pregunta a las FAQ de entradas; envía el formulario de contacto y encuentra el mensaje en la bandeja. Devuelve qué conseguiste, qué no, y qué te faltó en la documentación.»

### 10.12 Fase 5: cierre (coordinadora)

- Completar `backend/README.md`: requisitos, arranque, variables, scripts, recetas de las tareas editoriales habituales y el procedimiento de §15.1.
- Crear `docs/backend.md` apuntando al README.
- Marcar §16 y cambiar el estado de la cabecera de este documento.
- Resumen al usuario: qué hay, qué se probó, qué quedó pendiente y si quiere confirmar los cambios en git.

## 11. Reglas comunes para todos los subagentes

1. **Solo escribes en tus carpetas** (§4.1). Si necesitas un cambio fuera, no lo hagas: descríbelo en tu informe.
2. **El esquema está congelado.** Si te falta un campo, pídelo en el informe y sigue con lo demás.
3. **No instales dependencias.** Están todas instaladas desde la fase 1a. Dos instalaciones a la vez rompen `node_modules`.
4. **Prisma, siempre con los scripts npm de `backend/`.** Nunca `npx prisma` a secas ni desde la raíz: descargaría la versión 8.
5. **Prisma 7 no es el Prisma que conoces.** Antes de usar algo de lo que no estés seguro, lee su guía (§14).
6. **Prisma solo en la capa de datos** de tu módulo. Las rutas no lo importan.
7. **Durante la Fase 2, pasa solo tus pruebas** (`npm test -- test/<tu-módulo>`) y, en la comprobación de tipos, atiende solo a los errores de tus ficheros: los demás agentes tienen código a medias.
8. **No arranques el servidor en el puerto por defecto.** Las pruebas usan `inject()`. Si necesitas un servidor de verdad, usa un puerto libre al azar y páralo al terminar.
9. **Ficheros de texto en UTF-8 sin BOM**, escritos con la herramienta de escritura y no con redirecciones de la consola de Windows.
10. **Nada de git**: ni commit, ni stash, ni cambio de rama.
11. **No toques `src/`, `public/` ni `media-originales/`.** Se leen, no se modifican.
12. **Cada criterio de aceptación de tu ficha tiene al menos una prueba** que lo demuestra.
13. **Cada ruta declara su esquema** de entrada y de salida, con etiqueta y descripción en castellano: es lo que alimenta la documentación.
14. **Tu informe final** lleva: ficheros creados, resultado literal de tus pruebas, criterios no cumplidos y por qué, cambios que pides fuera de tus carpetas, y dudas.

## 12. Verificación final

Desde `backend/`, con una base nueva:

1. Instalar, migrar, sembrar, comprobar tipos y pasar todas las pruebas, sin errores.
2. Con el servidor en marcha:
   - `GET /api/v1/events?scope=past` devuelve las 5 noches reales, con los slugs de hoy y de la más reciente a la más antigua.
   - `GET /api/v1/events?scope=upcoming` devuelve una lista vacía (sin datos de demostración).
   - `GET /api/v1/albums/barullo-10-10-2025` devuelve 20 fotos que empiezan por la 03, la 07 y la 01, cada una con anchura y altura, y con la 17 de portada.
   - `GET /api/v1/events/barullo-07-11-2025` da `date` 2025-11-07T22:59:00Z y hora local 23:59.
   - `GET /api/v1/pages/club` devuelve 5 párrafos de manifiesto, 4 valores y 8 fotos de carrete con su pie.
   - `GET /api/v1/site` devuelve el horario en dos grupos y 6 redes.
   - `GET /api/v1/faq?group=entradas` devuelve 8 preguntas.
   - Una foto de `/uploads/` se ve en el navegador y trae las cabeceras de §7.
   - `POST /api/v1/contact` con datos válidos crea un mensaje; con datos inválidos responde 400 con los mensajes de `actions.ts`.
   - Sin sesión, `POST /api/v1/admin/events` responde 401. Con sesión, la noche se crea como borrador, no sale en público, y tras publicarla sí.
   - `POST /api/v1/admin/media` con un JPEG crea el original y la copia con marca.
3. Con `SEED_DEMO=1` hay 13 noches próximas y `GET /api/v1/events/months` devuelve los meses con sus recuentos.
4. Volcar, vaciar y restaurar deja la API respondiendo lo mismo.
5. En la raíz, `npm run typecheck` y `npm run lint` dan lo mismo que la línea base de la Fase 0.
6. `git status` muestra: `backend/` nuevo, `tsconfig.json` y `eslint.config.mjs` modificados, `docs/backend.md` nuevo y los dos cambios previos. Nada en `src/`.
7. Skill `/run` para arrancar el servicio y repetir el punto 2 de principio a fin.

## 13. Skills que se usan

| Skill | Cuándo | Para qué |
|---|---|---|
| `/fewer-permission-prompts` o `/update-config` | Fase 0, opcional | Que los subagentes no se detengan en cada confirmación |
| `/code-review` | Fase 4 | Errores de corrección en `backend/` |
| `/security-review` | Fase 4 | Revisión de seguridad de los cambios |
| `/simplify` | Fase 4, tras corregir | Reutilización y limpieza |
| `/run` | Fases 3 y 5 | Arrancar el servicio y comprobarlo en marcha |

La orquestación se hace con la herramienta de agentes. Si se prefiere un workflow determinista para la Fase 2, hay que pedirlo expresamente al ejecutar.

## 14. Trampas previstas

| Trampa | Qué pasa | Qué hacer |
|---|---|---|
| `npm install prisma` | Instala la 8.0.0-rc, que no vale | Fijar `prisma`, `@prisma/client` y el adaptador a la 7 |
| `npx prisma` desde la raíz | Descarga la 8 | Usar siempre los scripts de `backend/` |
| Node 23 | Prisma 7 no la admite | Node 24 LTS o 26 |
| Prisma 7 cambió respecto a versiones anteriores | Generador nuevo con carpeta de salida obligatoria; adaptador obligatorio; la URL sale del fichero de configuración; `.env` no se carga solo; `migrate dev` ya no genera el cliente ni siembra | Leer la guía antes de escribir |
| Ruta del fichero SQLite | El comando de Prisma y el servidor pueden resolver una ruta relativa desde sitios distintos y abrir dos bases | Una sola función calcula la ruta y la usan los dos. Hay un criterio de aceptación para esto |
| `tsconfig.json` de la raíz | Incluye `**/*.ts`: `next build` comprobaría el backend | §4.4 |
| `.env*` ignorado en la raíz | `backend/.env.example` no entraría en git | Volver a incluirlo en el `.gitignore` de `backend/` |
| Cabeceras de seguridad por defecto | Bloquean las imágenes cuando la web está en otro dominio | Permiso de incrustación en `/uploads/` (§7) |
| Zona horaria del servidor | Fechas y meses mal calculados fuera de España y en los cambios de hora | Todo cálculo local pasa por `SITE_TZ` |
| Comparación de texto en MySQL | No distingue mayúsculas ni acentos; SQLite sí | Claves únicas solo sobre texto normalizado |
| Texto largo en MySQL | Sin anotar, se queda en 191 caracteres | Clases de texto de §5.1 y anotación el día del cambio |
| Bloqueos de fichero en Windows | No se puede borrar una base temporal abierta | Cerrar el cliente antes de borrar |
| Separador de rutas en Windows | Claves con `\` en la base | Siempre `/` |
| Consola de Windows | Escribe ficheros con BOM o en otra codificación | Regla 9 de §11 |
| Varias plantillas de prueba a la vez | Cinco agentes creando el mismo fichero | Creación atómica e idempotente |
| Syncthing | Corrompe una base SQLite abierta | Excluir `backend/data/` |
| `scripts/marca-agua.cjs` | Mide antes de girar | Medir después (§7) |
| `scripts/photo-sizes.cjs` | Solo recorre las carpetas de demostración; si se vuelve a ejecutar, borra del JSON las medidas de las 84 fotos reales | No ejecutarlo. La siembra mide por su cuenta |

**Documentación que hay que leer antes de escribir**

- Inicio de Prisma 7 con SQLite: https://www.prisma.io/docs/v7/prisma-orm/quickstart/sqlite
- Cambios de Prisma 7: https://www.prisma.io/docs/guides/upgrade-prisma-orm/v7
- SQLite en Prisma 7: https://www.prisma.io/docs/orm/v7/core-concepts/supported-databases/sqlite
- MySQL en Prisma 7: https://www.prisma.io/docs/orm/v7/core-concepts/supported-databases/mysql
- Estado de Prisma 8: https://www.prisma.io/docs/orm/release-status
- `fastify-type-provider-zod`: https://npmjs.com/package/fastify-type-provider-zod

## 15. Después de este plan

### 15.1 Paso a MySQL o MariaDB

1. Preparar la base con juego de caracteres `utf8mb4`.
2. Con el servidor parado, `data:export`.
3. En `schema.prisma`, cambiar el proveedor y anotar los campos marcados como `url` y `largo` (§5.1).
4. En `src/db/`, cambiar el adaptador por el de MariaDB e instalar su dependencia.
5. Guardar aparte la carpeta de migraciones de SQLite y crear la migración inicial de MySQL. Las migraciones de Prisma son de un solo motor.
6. `data:import`.
7. Adaptar la única función que crea la base de pruebas y pasar toda la batería contra MySQL.
8. Repetir §12.

El código de las rutas y de la capa de datos no cambia.

### 15.2 Conectar la web

> **Hecho el 2026-11-24.** El registro está en §17 y la referencia, en `docs/web-api.md`.

- Leer antes `node_modules/next/dist/docs/`, como pide `AGENTS.md`.
- Cambiar el cuerpo de las funciones de `src/lib/events.ts` por llamadas a la API. Las vistas no se tocan.
- Sustituir los `import` de `src/content/` por lecturas de `/site`, `/pages/:key`, `/faq` y `/legal`.
- Hacer que las tres acciones de `src/app/actions.ts` envíen a la API, reenviando la IP del visitante.
- Permitir en `next/image` el dominio de la API.
- **Formatear las fechas en la zona del sitio.** Hoy `src/lib/dates.ts` usa la zona del servidor, y en un servidor en UTC las horas saldrían mal. La API ya trae la hora local calculada.
- Añadir en la web la ruta que recibe el aviso de cambios, para no esperar a la revalidación periódica.
- Decidir qué hace la web si la API no responde.

### 15.3 Lo demás

- **Panel de administración.** La API está pensada para él. Si es una aplicación de navegador, se puede añadir el envío del token en una cookie sin cambiar el esquema.
  > **Hecho el 2026-11-27.** El registro está en §18 y la referencia, en `docs/panel.md`.
- **Correo.** Aviso al club cuando llega un mensaje o una propuesta, confirmación de alta y baja con un clic. El `unsubscribeToken` ya existe.
- **Despliegue.** Un servidor con disco persistente (no Vercel), un proxy con HTTPS delante y copia diaria de `data/`.
- **Datos reales pendientes.** Dirección, teléfono y redes de `SITE` son de relleno; CIF y datos registrales están como `[PENDIENTE]`. Se corrigen por la API en cuanto existan.
- **Rama por género** (de la auditoría, §16.2). Hoy la web deduce la rama con una expresión regular sobre los géneros y `Event.rama` la corrige noche a noche. Si el club crea géneros nuevos a menudo, compensa un `Genre.rama` y que la API devuelva la rama ya resuelta.
- **Marcadores en las páginas** (de la auditoría). Los textos de página que hoy interpolan `SITE` se guardan ya resueltos. Si se quiere que sigan a los ajustes, se puede extender `{{site.*}}` a `Page` y `PageBlock`: el resolvedor ya existe para los legales.

## 16. Registro de ejecución

La coordinadora marca cada casilla al cumplirse y anota al lado la fecha y lo relevante.

- [x] Fase 0: rama y árbol comprobados (2026-11-24: rama `backend`; solo los dos cambios previos y este fichero)
- [x] Fase 0: Node válido (versión: v26.13.1 LTS, ya instalado con el nvm de Herd en `C:\Users\DJ\.config\herd\bin\nvm\v26.13.1` y antepuesto al `PATH` en cada orden; el del sistema sigue en la 23.6.0, que no vale)
- [x] Fase 0: estado de Prisma comprobado (etiquetas: `latest` 8.0.0-rc.35 · `prev` 7.10.1; se sigue con la 7)
- [x] Fase 0: línea base de la raíz anotada (typecheck: código 2, 204 errores, todos en `remotion/` y `remotion-bg/` · lint: código 1, 22 problemas: 17 errores `no-require-imports` y 5 avisos `no-img-element`, en 9 ficheros)
- [x] Fase 0: respuestas del usuario (el usuario pidió que decidiera la coordinadora: commits por fase: no, la Fase 4 usa `git add -N backend` · correo admin: `admin@barullo.local`, de desarrollo, en `backend/.env` · dirección de Kingston: sin cargar)
- [x] Fase 1a entregada y puerta superada (2026-11-24, en dos rondas: 88 pruebas, `typecheck` limpio, servidor real comprobado, línea base de la raíz intacta. La segunda ronda, `encargos/1a-correcciones.md`, arregló una prueba intermitente y añadió las pruebas de la cola de la conexión, `fieldErrorsOf`, el registro sin datos personales y la regla del reloj. Pendiente del usuario: borrar a mano `C:\AppData`, que el agente creó por error)
- [x] Auditoría del esquema recibida; cambios aplicados: `Page.ogTitle` y `Page.ogDescription`; migración inicial rehecha (`20261124043438_init`) y cliente regenerado (2026-11-24; el detalle de cada hallazgo, en §16.2)
- [x] Fase 1b entregada y puerta superada (2026-11-24, en dos rondas: 230 pruebas en la primera, `typecheck` limpio; la segunda, `encargos/1b-correcciones.md`, añadió el límite de intentos al cambio de contraseña. La coordinadora comprobó además que el código de ejemplo de la skill compila y funciona contra el proyecto)
- [x] Esquema congelado (2026-11-24: 22 modelos, migración `20261124043438_init`)
- Nota de ejecución: el equipo va al 100 % de CPU y con unos 2 GB libres (el usuario está usando otros programas). La Fase 2 se lanza en dos tandas, con tres agentes como máximo a la vez (A, B y D primero; C y E según terminen), y las pruebas con `TEST_CONCURRENCY=2`.
- [x] Agente A entregado (2026-11-24, en dos rondas: 64 pruebas, 27 rutas. La coordinadora leyó la capa de datos de noches y pasó las pruebas. La segunda ronda, `encargos/2a-correcciones.md`, hizo que el orden por nombre no dependa del motor)
- [x] Agente B entregado (2026-11-24, en dos rondas: 116 pruebas, 25 rutas. La coordinadora leyó marcadores y páginas y pasó las pruebas. La segunda ronda, `encargos/2b-correcciones.md`, añadió la lectura de redes y horario en administración y el aviso `legal` al cambiar los ajustes)
- [x] Agente C entregado (2026-11-24, tras dos cortes y dos reanudaciones: 113 pruebas, 7 rutas más `/uploads/`. La coordinadora leyó almacenamiento, tratamiento y subida, y pasó las pruebas. Paridad con lo publicado: las tres fotos tratadas salen idénticas byte a byte a las de `public/media/fotos/`. Incluye las dos órdenes que se le dieron al reanudar: `updatedAt` de la noche al cambiar su álbum y aviso `legal` al cambiar créditos)
- Costura corregida por la coordinadora (2026-11-24): `test/agenda/events.admin.test.ts` exigía la lista exacta de rutas bajo `/admin/events` y falló al aparecer `PUT /admin/events/:id/photos`, que es de imágenes. Ahora exige que estén todas las de la agenda.
- [x] Agente D entregado (2026-11-24, en dos rondas: 68 pruebas, 16 rutas. La coordinadora leyó formularios, esquemas y capa de datos y pasó las pruebas. La segunda ronda, `encargos/2d-correcciones.md`, subió el cuerpo a 32 KiB, añadió el CSV con punto y coma y puso el rol antes que la entrada)
- [x] Agente E entregado (2026-11-24, en dos rondas y tras un corte de red: 79 pruebas. Siembra de 331 filas sin demostración y 455 con ella; paridad contra un servidor real 122/122 y 125/125 según su informe. La segunda ronda, `encargos/2e-correcciones.md`, dejó vacío el `heroAlt` de las cuatro páginas cuyo héroe es un render)
- [x] Fase 3: integración, siembra y paridad (2026-11-24, hecha por la coordinadora. Ningún agente pidió cambios de esquema. `typecheck` limpio y batería completa: 674 de 674. Base nueva sembrada: 331 filas, 84 + 84 ficheros, administrador de desarrollo creado. Contra el servidor en marcha: `verify:content` (168 textos, 8 excepciones declaradas), `verify:parity` 122/122 y, con demostración, 125/125; las 28 comprobaciones de §12.2 (noches, álbum, fechas, página club, sitio, FAQ, cabeceras de `/uploads/`, formulario, sesión, borrador, publicación, subida con marca). §12.3: 13 noches próximas en tres meses (2 + 9 + 2). §12.4: volcar, vaciar y restaurar deja 14 respuestas de la API idénticas byte a byte y el administrador sigue entrando. §12.5: la raíz, igual que la línea base (204 errores de tipos, ninguno de `backend/`; 22 problemas de lint). §12.6: `git status` como se esperaba, más las dos skills. Añadido `backend/.gitattributes` (LF siempre) porque hay pruebas que comparan ficheros byte a byte)
- [x] Fase 4: `/code-review` y correcciones (correcciones entregadas por los seis agentes y comprobadas: 713 de 713 pruebas, `typecheck` limpio. Revisión hecha el 2026-11-24 a nivel `high` sobre `src`, `seed` y `scripts`, con `git add -N backend` para hacer visible el diff: 10 hallazgos, la mayoría reproducidos por el revisor. Las correcciones están repartidas en `encargos/4-nucleo.md` (primero, sola) y `4-acceso.md`, `4-agenda.md`, `4-sitio.md`, `4-imagenes.md`, `4-buzon.md` (después, a la vez). Lo decidido: lector de JSON propio (cuerpo vacío y UTF-8 estricto); `TRUST_PROXY` obligatoria en producción; URL pública por defecto según el puerto; fallos de inicio de sesión por correo e IP, sin bloqueo de la cuenta entera; tope de 500 fotos también al subir; foto mínima de 100 px; `updatedAt` de la noche al cambiar un artista o una sala; `limit` en `/albums`; piezas de esquema comunes en `src/lib/schemas.ts`. No se corrige: los comodines `%` y `_` de las búsquedas de administración, que quedan como límite conocido)
- [x] Fase 4: `/security-review` y correcciones (2026-11-24: ninguna vulnerabilidad alta o media explotable, aparte de las cuatro ya detectadas por `/code-review` y en corrección. Repasada punto por punto la lista de §10.11. Una observación de diseño, aceptada como está: un `editor` no puede exportar el CSV de suscriptores pero sí ver la lista paginada, tal como fija §6.4)
- [x] Fase 4: `/simplify` (2026-11-24: cuatro revisores de solo lectura, uno por ángulo; lo adoptado se aplicó con `encargos/4-limpieza.md` sin cambiar ningún comportamiento: piezas comunes en `src/lib/db-errors.ts`, `src/lib/shared.data.ts`, `src/domain/lists.ts` y `src/domain/markers.ts`; ya no hay importaciones entre módulos ni de la siembra a un módulo. No se adoptó pasar el cuerpo validado directamente a Prisma)
- [x] Fase 4: prueba de uso a ciegas superada (2026-11-24: un agente con solo el README y `/docs`, sin leer código, completó las 8 tareas sin que ninguna petición diera error. Su hallazgo principal: el texto mal codificado se guardaba con «�» sin avisar; se corrige en esta fase. De sus propuestas se adoptan `PATCH /admin/site`, la búsqueda en la bandeja y una documentación de `/docs` más explicativa. No se adopta que un `PUT` ignore los campos de solo lectura de su `GET`)
- [x] Fase 5: README, `docs/backend.md` y resumen al usuario (2026-11-24)
- [x] Verificación final de §12 completa (2026-11-24, tras la limpieza: `typecheck` limpio, 713 de 713 pruebas, base nueva sembrada, paridad 122/122 y las 28 comprobaciones de §12.2 contra el servidor en marcha. La base de desarrollo queda sembrada sin demostración. Pendiente del usuario: decidir el commit, borrar a mano `C:\AppData` y, para usar el servicio fuera de los agentes, tener un Node 24 o superior)

### 16.1 Decisiones tomadas durante la ejecución

El usuario lanzó la ejecución el 2026-11-24 con este encargo: la coordinadora (Fable) toma las decisiones y los subagentes (Opus) solo cumplen órdenes detalladas y skills personalizadas. Lo que cambia respecto a lo escrito arriba:

| Qué | Decisión | Motivo |
|---|---|---|
| Fichas de §10 | La coordinadora entrega a cada subagente órdenes detalladas (ficheros, firmas, rutas, pruebas) en lugar de la ficha resumida | Encargo del usuario |
| Skills | Dos skills propias en `.claude/skills/`: `barullo-backend` (arquitectura y convenciones, con referencias) y `barullo-backend-encargo` (protocolo del subagente e informe). Es un tercer cambio fuera de `backend/`, además de los de §4.4 | Encargo del usuario |
| `prisma/schema.prisma` | Lo escribe la coordinadora, no el agente 1a | El esquema es el contrato de todo lo demás |
| Cambios de §4.4 y copia del wordmark | Los hace la coordinadora | Son tres ediciones mínimas |
| `better-sqlite3` | 12.11.1 en lugar de 13.2.0 | `@prisma/adapter-better-sqlite3` 7.10.1 depende de `^12.6`; con la 13 habría dos copias del módulo nativo y la del adaptador sería otra |
| Node | 26.13.1 LTS por `PATH`, sin instalar nada | Ya estaba en el equipo; §2.1 admite la 24 o la 26 |
| Syncthing | Sin `.stignore` | Este PC no sincroniza la carpeta del repo (no hay `.stfolder` ni proceso) |
| `Event.room` | Con valor por defecto vacío; `description` y los demás textos `largo`, sin `@default` | Un borrador puede no tener sala; MySQL no admite valores por defecto en columnas `TEXT` |
| `EventGenre` | Con `id` propio además de la clave única noche y género | §5.1, punto 5: identificador entero en todas las tablas |
| Marca de clase de texto | Comentario al final de la línea: `// @texto url`, `// @texto largo` | Se puede buscar de golpe el día del cambio y sobrevive a `prisma format` |
| Auditoría del esquema | Adelantada: se lanzó a la vez que 1a, no que 1b | El esquema ya estaba escrito y la auditoría solo lee |
| Fichas | Guardadas en `backend/encargos/`, una por agente | Cada subagente lee su ficha de un fichero; queda constancia de las órdenes y se puede relanzar |
| Sección de créditos de los legales | Marcador `{{media.credits}}` como único párrafo de una sección, en lugar de «una sección añadida al final» | El encabezado y la posición de la sección quedan editables y la paridad con la web de hoy es exacta |
| Orden de los legales | Por `id` (orden de creación) | Es el orden que tiene hoy `LEGAL_DOCS`; no hace falta un campo `position` para cinco documentos |
| Bloques de página | Cada bloque devuelve `text` y, además, `paragraphs` | El manifiesto sale como lista de párrafos sin que el tipo de `text` cambie de un grupo a otro |
| Guarda de administración | La impone el complemento de acceso a toda ruta bajo `/api/v1/admin` (gancho `onRoute`), no cada módulo | Un módulo no puede olvidarse de proteger una ruta; una sola prueba las cubre todas |

### 16.2 Auditoría del esquema: qué se hizo con cada hallazgo

La auditoría (agente `Explore`, sin conocer el plan más allá de §1) leyó 49 ficheros de la web y contó unos 960 datos editables.

| Hallazgo | Decisión |
|---|---|
| Título y descripción propios para redes (`entradas/page.tsx:19`, `club/page.tsx:25`, `agenda/page.tsx:26`) sin campo | **Hueco real.** Se añaden `Page.ogTitle` (corto) y `Page.ogDescription` (largo). Vacíos, la web los deriva del SEO |
| Textos comunes a varias páginas (boletín, «Propón tu noche») sin página | Ya previsto: la página `global` de §9. Se añade a `global/secciones` la frase del menú móvil (`Header.tsx:154`) |
| Rama de cada género (`Genre.rama`) | No se añade. `Event.rama` ya corrige noche a noche y §2.3 dejó las ramas como lista fija. Queda anotado en §15.3 |
| Qué redes salen en cabecera, pie y `/links` | No se añade: lo decide el diseño de la web (§5.3, `SocialLink`) |
| Enlace de lista de cada noche | No es un hueco: es `ticketUrl` con estado `gratis` |
| Palabras clave SEO (`layout.tsx:51-60`) | Se quedan en código: los buscadores no las usan |
| `heroAlt` de 211 caracteres | Es el texto del render del riad (`brand.ts:179`), que se queda en código. Medidos todos los textos de la web que van a campos `corto`: el más largo tiene 74 caracteres |
| `LegalDoc` sin `position` | Se ordena por `id` |
| Marcadores solo en el cuerpo de los legales | Se admiten también en `LegalDoc.description`. En páginas se guarda el texto resuelto (§9); extender los marcadores a las páginas queda anotado en §15.3 |
| Campos sin uso hoy en la web (`privateEmail`, `locale`, `defaultTicketProvider`, `featured`, datos de residentes, menús del pie que no se pintan, dirección de la sala) | Se conservan: vienen de `src/content/` y el plan pide paridad con ese contenido |
| Incoherencias editoriales de la web (plazo de respuesta «24-48 h» frente a «un par de días», horario escrito en cinco sitios, «Vigo» fijo en títulos) | Fuera de este plan. Se avisa al usuario en el resumen final |

## 17. Registro de la conexión de la web (§15.2)

El usuario lanzó este paso el 2026-11-24 con el mismo reparto: la coordinadora (Fable) decide y subagentes Opus
cumplen fichas detalladas, con skills propias. Las fichas están en `encargos/web-*.md`; la skill, en
`.claude/skills/barullo-web-api` (convenciones, contrato de tipos y firmas, y protocolo del subagente).

- [x] Preparación (coordinadora): contrato de la capa de datos en la skill y en `src/lib/types.ts`; foto de las 49
  rutas de la web **antes de tocar nada**, para comparar después; API de pruebas aparte, con la demostración, en una
  carpeta de datos temporal (la base de desarrollo no se ha tocado).
- [x] Fase 1, tres agentes a la vez: capa de datos (`web-1a`), fechas en la zona del sitio (`web-1b`) y páginas de
  error (`web-1c`). Puerta: tipos limpios; con el contenido local, las 49 rutas idénticas a la foto.
- [x] Entre fases (coordinadora): `src/lib/seo.tsx` recibe el sitio por parámetro; las lecturas de la fachada van
  envueltas en `cache` de React; `customText()` para los textos con maqueta dentro; campo trampa `Honeypot`.
- [x] Fase 2, cuatro agentes por ficheros (tres a la vez): armazón y sitio (`web-2a`), agenda y noches (`web-2b`),
  galería y club (`web-2c`), páginas de texto y formularios (`web-2d`). Puerta: tipos y lint en su línea base;
  ninguna vista importa `src/content/{site,faq,legal}` ni los datos de `events`; **49 de 49 rutas idénticas con el
  contenido local** y 41 de 49 con la API (las 8 restantes, por datos de la demostración).
- [x] Fase 3, pruebas de extremo a extremo (coordinadora): navegador real, formularios, límite de envíos por
  visitante, aviso de cambios, caída de la API y zona horaria. El detalle, en `docs/web-api.md`.
- [x] Fase 4, revisión (2026-11-25): `/code-review` a nivel `high` sobre `src` y `next.config.ts`, 10 hallazgos.
  Corregidos 8: la coordinadora, tres (dirección de noche mal formada o reservada → 404; la sala de cada noche en
  JSON-LD y `.ics`; imágenes con la API en una red privada); el agente `web-3a`, el boletín con respuesta; el
  agente `web-3b`, cuatro (sitemap desde la API, usuario de Instagram, Open Graph de portada y `/links`, cartel en
  la imagen para redes). No se adoptan 2: las listas de redes por sitio (decisión de §16.2) y pedir los álbumes
  por partes (anotado como límite). Tras corregir: tipos limpios, lint en su línea base, las 49 rutas comparadas
  otra vez en los dos modos y 28 comprobaciones de extremo a extremo bien.
- [x] Fase 5, lo que la web rompió en el backend (2026-11-25). Catorce pruebas de `test/seed/` y una de
  `test/inbox/` leen o ejecutan el código de la web y dejaron de pasar al reorganizarla. Arreglado en tres pasos:
  `src/content/events.ts` importa `../lib/dates` con ruta relativa (el backend lo importa y allí no existe el alias
  `@/`); el agente `web-4` puso al día `verify:content` (orígenes nuevos, sin números de línea: un dato de varios
  campos tiene que tenerlos en la misma línea); y el mensaje de alta del boletín es el mismo en la web y en la API.
  Batería completa: 718 de 718. `verify:content`: «Todo coincide».
- [x] Base de pruebas (2026-11-25, a petición del usuario): `backend/data-pruebas/`, con la demostración. Es la
  que usa el servicio mientras `DATA_DIR=./data-pruebas` esté en `backend/.env`; `backend/data/` no se ha tocado.
- [x] Commits (2026-11-25, a petición del usuario): en la rama `backend`, sin push.

### 17.1 Decisiones tomadas

| Qué | Decisión | Motivo |
|---|---|---|
| Si la API no responde | Las lecturas lanzan. Las páginas generadas siguen sirviéndose (ISR); una ruta nunca generada enseña la página de error de la marca; `next build` falla | Una agenda vacía en caché durante una hora es peor que un error, y nunca se enseñan noches de demostración como si fueran reales |
| Web sin API | Sin `BARULLO_API_URL`, la web usa el contenido local de `src/content/`, como antes | El backend aún no está desplegado y el trabajo de diseño y animación no debe depender de arrancarlo |
| Textos de página | La API manda y cada página conserva el suyo de reserva; un grupo de bloques vacío también usa la reserva | Es lo que fija §6.2 («un campo vacío significa que la web usa su texto») |
| FAQ y legales | Sin reserva: lo que da la API es lo que hay; sin preguntas, la sección no se pinta | Son contenido, no plantilla |
| Tipos | `ClubEvent` y compañía pasan a `src/lib/types.ts`; `src/content/events.ts` los reexporta | Las vistas no cambian sus importaciones de tipos |
| Fotos | `Photo` con medidas y foco; `Album` añade `images` y `cover` a `photos` | `photo-sizes.json` y las tablas de encuadre por nombre de fichero no valen para imágenes de la API |
| Fechas | `@date-fns/tz` 1.5.0; todo cálculo de calendario pasa por `src/lib/dates.ts`, en `Europe/Madrid` | Único fichero que importa `date-fns`; vale en servidor y en cliente |
| Caché | `fetch` con `revalidate` (300 s agenda, 3600 s resto) y las etiquetas del backend. `cacheComponents` sigue apagado | El ISR por ruta que ya había |
| Deduplicación | `cache` de React en la fachada | El `fetch` lleva tiempo máximo (`AbortSignal`) y Next no deduplica las peticiones con señal (lo encontró el agente 1a) |
| Aviso de cambios | `revalidateTag(tag, "max")`, no `{ expire: 0 }` | Con `expire: 0` se comprobó que, si la API cae tras el aviso, la página da 500 en vez de servir la versión anterior. El precio: el cambio se ve a la segunda carga |
| IP del visitante | La acción reenvía tal cual la cabecera `x-forwarded-for` que recibió Next; el backend decide con `TRUST_PROXY` | La web no interpreta la cadena de proxies: lo hace quien sabe en qué proxies confía |
| Imágenes remotas | `remotePatterns` calculado del entorno; con un origen de la propia máquina, sus tres nombres y `dangerouslyAllowLocalIP` | Next 16 no optimiza imágenes de una IP local sin esa opción, y el backend anuncia `localhost` aunque se le llame por `127.0.0.1` |
| Redes sociales | Qué redes salen en cada sitio lo decide el diseño; la URL sale del sitio y una red desactivada no se pinta | §16.2 |
| `tsconfig.json` de la raíz | Excluye también `remotion` y `remotion-bg` | Sus 204 errores de tipos impedían `next build`; son proyectos aparte, como ya decía `eslint.config.mjs` |

### 17.2 Lo que queda

- **Push y fusión con `main`**: los commits están en la rama `backend`, sin publicar.
- **Next 16.4.2** tiene un aviso de seguridad publicado: la actualización se hace aparte, en su propio worktree
  (`encargos/web-5-actualizar-next.md`).
- **Las pruebas del backend que leen la web**: `verify:content`, la extracción y `test/inbox/messages.test.ts`
  comparan la siembra con el código de la web. Ya no dependen del número de línea, pero un cambio en un texto de
  reserva de la web, o en un mensaje de `src/app/actions.ts`, hay que llevarlo también a la siembra o a la API.
- **SoundCloud de una línea de cartel sin artista**: la API no lo guarda (lo lleva el artista enlazado).
- **Agenda vacía**: con cero noches el héroe de `/agenda` dice «0 noches por delante en Barullo.». Es texto de la
  maqueta de antes; no se ha tocado.
- Lo demás de §15.3: correo, despliegue, datos reales (el panel está hecho: §18).

## 18. Registro del panel de administración (§15.3)

Rama `feat/api/admin`, sacada de `backend` el 2026-11-27. Referencia: `docs/panel.md`.

### 18.1 Decisiones tomadas

| Qué | Decisión | Motivo |
|---|---|---|
| Dónde vive | Lo sirve el propio backend en `/admin/` (`src/panel/`, ficheros en `backend/panel/`) | Mismo origen que la API: sin CORS, sin cookies y con subidas directas de hasta 25 MB. No depende de dónde se aloje la web (un alojamiento como Vercel limita el tamaño de lo que pasa por él) |
| Con qué está hecho | Módulos ES escritos a mano, sin compilación y sin dependencias | El backend no compila nada y cada dependencia nueva es una decisión de arquitectura. Se intentó Preact con htm y la instalación no se autorizó: se hizo un juego de piezas propio (`dom.js`, `form.js`, `ui.js`) |
| Sesión | El token `Bearer` de la API, guardado en el navegador | No hay cookie, así que no hay CSRF; la política de contenido solo deja ejecutar scripts propios |
| Entrada | Nombre de usuario o correo. `User.username`, opcional y único (migración `20261127120000_user_username`) | Se pidió entrar con un nombre corto («barullo»), no con un correo. Minúsculas ASCII y sin «@»: nunca se confunde con un correo |
| Credenciales | En `backend/.env` (`ADMIN_USERNAME`, `ADMIN_PASSWORD`) y, cifradas, en la base. Nunca en el repositorio | Un repositorio no es sitio para una contraseña |
| Política de contenido | Propia de `/admin/`: solo scripts y estilos propios, nada en línea, sin `upgrade-insecure-requests` | Con la de helmet, abierto por http desde un móvil de la red local, el navegador pediría todo por https y el panel quedaría en blanco |
| Caché de sus ficheros | `no-cache` con ETag | No llevan versión en el nombre: el navegador pregunta siempre y recibe un 304 si no han cambiado |
| Fechas | Día, hora de apertura y hora de cierre, en la hora del club. El cierre de madrugada es del día siguiente | Es como lo piensa quien lo rellena. La API recibe la fecha sin zona y la interpreta en `SITE_TZ` |
| Orden de las fotos | Se guarda solo, un momento después del último cambio. El resto de formularios, con «Guardar» | Ordenar es una ráfaga de gestos; pedir «guardar» tras cada uno estorba |
| Subida de fotos | De dos en dos, cada una ya dentro del álbum; al acabar se dejan en el orden de sus nombres | Si se corta a medias, lo subido ya está en el álbum; el orden de llegada no es el de los ficheros |
| Miniaturas | `/thumbs/<clave>`: la copia pública a 480 px en WebP, hecha la primera vez que se pide y guardada en `data/thumbs/` | Un álbum de cientos de fotos a tamaño completo es inviable con datos móviles. Sale de la copia pública: no enseña nada nuevo |
| Borrar una foto del álbum | La quita del álbum y borra la imagen; si era la portada, deja de serlo | Quien borra una foto quiere que desaparezca, no que se quede suelta o de portada |

### 18.2 Lo que queda

- **Usuarios desde el panel**: se siguen creando con `npm run user`. Con un solo usuario no compensaba.
- **Avisos por correo** de lo que llega al buzón (§15.3): hay que mirar el panel.
- **Arrastrar con el dedo** para ordenar fotos: en el móvil se ordena eligiendo la foto y pulsando «Antes», «Después»,
  «Primera» o «Última»; arrastrar solo funciona con ratón.
- **Volver a «la web usa su lista»** en un grupo de bloques con mínimo: la API no admite una lista vacía donde el
  registro pide al menos un elemento, así que una lista ya guardada no se puede dejar vacía desde el panel. Si hace
  falta, es un cambio de `countProblem` (`src/domain/blocks.ts`) y de su prueba.
- **Despliegue**: el panel viaja con el backend. En producción, detrás de HTTPS.
