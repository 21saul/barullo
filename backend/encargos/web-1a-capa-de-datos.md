# Ficha web-1a: la capa de datos de la web

Plan: `backend/plan.md` §15.2 (conectar la web a la API). Fase 1 de 3. Trabajan a la vez que tú otros dos agentes:
uno en las fechas (`src/lib/dates.ts`, `src/lib/agenda.ts`, `src/content/events.ts` y los usos de fechas en las
vistas) y otro en las páginas de error (`src/app/error.tsx`, `src/app/global-error.tsx`). No toques sus ficheros.

## Qué tienes que conseguir

Que `src/lib/` sea la única puerta por la que la web obtiene su contenido, con dos fuentes detrás (la API de
`backend/` y el contenido local de `src/content/`), tal como fija el contrato. Al terminar tú, las páginas siguen
importando `SITE`, `FAQ_*` y `LEGAL_DOCS` como hasta ahora (eso es la fase 2), pero las funciones de
`src/lib/events.ts` ya sirven noches de la API cuando hay `BARULLO_API_URL`, y los formularios ya envían a la API.

## Antes de escribir

1. `.claude/skills/barullo-web-api/SKILL.md`, `reference/contrato.md` (tu especificación: cúmplela al pie de la
   letra) y `reference/encargo.md` (protocolo e informe).
2. `.claude/skills/barullo-backend/SKILL.md`, §3 (convenciones de la API).
3. Los esquemas de **salida** del backend, que son la forma exacta de lo que vas a recibir:
   `backend/src/modules/agenda/events.schemas.ts` (`eventSummarySchema`, `eventDetailSchema`, `monthSchema`,
   `eventSlugSchema`), `backend/src/lib/media.ts` (`mediaSchema`),
   `backend/src/modules/site/settings.schemas.ts` (`publicSiteSchema`), `pages.schemas.ts` (`publicPageSchema`),
   `faq.schemas.ts` (`publicFaqSchema`), `legal.schemas.ts` (`publicLegalSummarySchema`, `publicLegalDocSchema`),
   `backend/src/modules/inbox/forms.schemas.ts` y `forms.routes.ts`, y `backend/src/lib/errors.ts` (forma de un
   error). Mira también en cada `*.routes.ts` público la envoltura de la respuesta (`{ items: [...] }` o el objeto).
4. De Next 16.4, en `node_modules/next/dist/docs/01-app/`: `02-guides/caching-without-cache-components.md`,
   `03-api-reference/04-functions/fetch.md`, `03-api-reference/04-functions/revalidateTag.md`,
   `03-api-reference/04-functions/headers.md`, `03-api-reference/03-file-conventions/route.md`,
   `02-guides/environment-variables.md` y, de `03-api-reference/02-components/image.md`, los apartados
   `remotePatterns` y `dangerouslyAllowLocalIP`.
5. De la web, enteros: `src/lib/types.ts` (ya escrito por la coordinadora: es el contrato en código),
   `src/lib/events.ts`, `src/app/actions.ts`, `next.config.ts`, `src/content/{events,site,faq,legal}.ts`,
   `src/lib/photo-size.ts`, y, solo para copiar datos, `src/app/galeria/page.tsx` (tabla `COVERS`),
   `src/app/links/page.tsx` (lista `ENLACES`), `src/components/layout/Footer.tsx` (enlace de créditos) y
   `src/lib/seo.tsx` (imagen del club).

Hay una API de pruebas en marcha, con los datos de demostración cargados, en `http://127.0.0.1:4010`
(`http://127.0.0.1:4010/api/v1/events?scope=upcoming`, `/albums`, `/site`, `/pages/club`, `/faq?group=entradas`,
`/legal`, `/legal/creditos`…). Úsala con `curl` para ver respuestas reales. **Solo lecturas**: no envíes
formularios contra ella, no la pares y no la reinicies.

## Ficheros

| Fichero | Qué |
|---|---|
| `src/lib/api/**` (nuevo) | Configuración, cliente, formas de la API y su paso a tipos de dominio (contrato §3) |
| `src/lib/local/**` (nuevo) | La fuente local (contrato §4) |
| `src/lib/events.ts` | Las mismas funciones exportadas; el cuerpo elige fuente. Puedes reescribirlo entero |
| `src/lib/site.ts`, `pages.ts`, `faq.ts`, `legal.ts`, `photo.ts` (nuevos) | Fachada (contrato §2) |
| `src/app/actions.ts` | Formularios (contrato §5) |
| `src/app/api/revalidate/route.ts` (nuevo) | Aviso de cambios (contrato §6) |
| `next.config.ts` | Solo el bloque `images` (contrato §7). El resto del fichero y sus comentarios, intactos |
| `.env.example` (nuevo, en la raíz) | Las variables de la web, cada una con un comentario de una o dos líneas: qué es, valor de ejemplo y qué pasa si falta |
| `.gitignore` | Una línea `!.env.example` justo debajo de `.env*`, para que el ejemplo sí se versione |

**No tocas**: ninguna página ni componente (`src/app/**/page.tsx`, `src/components/**`), `src/lib/types.ts`,
`src/lib/dates.ts`, `src/lib/agenda.ts`, `src/lib/seo.tsx`, `src/lib/photo-size.ts`, `src/content/**`,
`package.json`, `tsconfig.json`, nada de `backend/`.

## Órdenes

1. **Configuración** (`src/lib/api/config.ts`, con `import "server-only"`): único sitio de `src/` que lee
   `process.env` (además de `next.config.ts`). Una variable vacía o solo con espacios cuenta como no definida.
2. **Cliente**: según contrato §3. El tiempo máximo, el reintento y los segundos de revalidación, como constantes
   con nombre al principio del fichero.
3. **Formas de la API** (`src/lib/api/types.ts`): transcritas de los esquemas del punto 3 de «Antes de escribir»,
   con el comentario de procedencia encima de cada una. Contrasta cada una con una respuesta real de la API de
   pruebas.
4. **Paso a dominio**: funciones puras, una por forma (`noche`, `álbum`, `sitio`, `página`, `FAQ`, `legal`,
   `imagen`). Reglas en el contrato §1 (último párrafo). `Album.cover` es `cover` de la API y, si viniera nulo, la
   primera foto. `Album.photos` es `gallery`; `Album.images`, `photos`.
5. **Fuente local**: según contrato §4. Importa `monthKey` de `@/lib/dates` como hacía `src/lib/events.ts` (el
   agente de fechas conserva esa firma). El reloj (`Date.now()`) se lee en cada llamada, no al cargar el módulo.
6. **Fachada**: cada función es corta: si `apiEnabled()`, API; si no, local. Las cinco fachadas empiezan por
   `import "server-only";`. `src/lib/photo.ts` no (lo usan componentes de cliente).
7. **Formularios**: según contrato §5. La cabecera del visitante se lee con `headers()` de `next/headers`.
8. **Revalidación**: según contrato §6.
9. **Imágenes**: según contrato §7. `next.config.ts` no puede importar de `src/` con el alias `@/`: lo que
   necesite, lo calcula el propio fichero con una función pequeña.
10. `.env.example`: `BARULLO_API_URL`, `BARULLO_IMAGE_ORIGINS` y `REVALIDATE_SECRET`, las tres comentadas (sin
    valor activo), con una primera línea que diga que el fichero se copia como `.env.local`.

## Criterios de aceptación

1. Los nombres, tipos y firmas exportados coinciden con el contrato, sin añadir exportaciones públicas a la fachada
   que el contrato no tenga.
2. `npm run typecheck` termina sin errores en tus ficheros. (Al empezar hay errores en `src/lib/events.ts`: son
   los que vienes a arreglar. Puede haber otros, pasajeros, en ficheros del agente de fechas: no son tuyos.)
3. `npx eslint src/lib src/app/actions.ts src/app/api next.config.ts` no da nada.
4. Sin `BARULLO_API_URL`, cada función de `src/lib/events.ts` devuelve las mismas noches, en el mismo orden, que
   devolvía antes; y `getGalleryAlbums()` las mismas fotos en el mismo orden, con su portada de `COVERS`.
5. Con `BARULLO_API_URL`, ninguna función toca `src/content/` en ejecución; un fallo de red, un 5xx o un JSON
   ilegible lanzan `ApiError`; un 404 de `/events/:slug` o `/legal/:slug` devuelve `null`.
6. `grep -rn "process.env" src` solo encuentra `src/lib/api/config.ts`.
7. `actions.ts` no escribe en el registro ningún dato del visitante.
8. La ruta de revalidación responde 503 sin secreto configurado, 401 con secreto malo, 400 con un cuerpo que no
   vale y 200 con `{ revalidated }` cuando todo está bien.
9. `next.config.ts` sin variables deja `remotePatterns` vacío y no activa `dangerouslyAllowLocalIP`.

## En el informe, además

- Lista de lo que exporta cada fichero de `src/lib/api/` y `src/lib/local/`.
- Tabla campo a campo «API → dominio» de la noche y del sitio, marcando cualquier campo de la API que no uses y
  cualquier campo del dominio que la API no dé.
- Cualquier cosa del contrato que, al implementarla, hayas visto que no encaja con la API real o con Next 16.4.
- Qué has comprobado contra la API de pruebas y cómo.
