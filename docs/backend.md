# El backend: la API de Barullo

Documento de referencia del servicio de `backend/` (24-11-2026): un proceso Node aparte de la web que guarda el
contenido (noches, fotos, textos, ajustes), lo sirve por HTTP y recibe los tres formularios. **La web ya lo
consume** cuando tiene `BARULLO_API_URL`: cómo, en `docs/web-api.md`.

Todo lo necesario para usarlo y mantenerlo está dentro de su carpeta:

- **Cómo se arranca y se usa**: `backend/README.md` (requisitos, primeras órdenes, recetas con `curl`, scripts,
  variables, datos, paso a MySQL y límites conocidos).
- **Por qué está hecho así**: `backend/plan.md` (decisiones técnicas, modelo de datos, API, y en §16 el registro
  de cómo se ejecutó y qué se decidió por el camino).
- **Cómo se trabaja dentro**: la skill `.claude/skills/barullo-backend` (capas, convenciones de la API, Prisma 7,
  cómo se escribe un módulo y una prueba). Para encargar trabajo a un subagente, `barullo-backend-encargo`.
- **Las órdenes que recibió cada agente**: `backend/encargos/`.

## De un vistazo

- Piezas: TypeScript ejecutado con `tsx`, Fastify 5, zod 4, Prisma 7 sobre SQLite (`better-sqlite3`), `sharp`.
- Código: `backend/src/` (`modules/agenda`, `site`, `media`, `inbox`; `auth`; `lib`; `domain`; `db`).
- Datos: `backend/data/` (base, imágenes públicas y originales). No se versiona ni se sincroniza.
- Carga inicial: `backend/seed/` (los JSON extraídos y transcritos de la web, y la siembra).
- Pruebas: `backend/test/` (713, con `node:test`).
- API: 80 operaciones bajo `/api/v1`, documentadas en `/docs` con el servicio en marcha.

## Tres cosas que no hay que olvidar

1. **Node.** Hace falta `^22.12` o `>=24`. En el PC principal el del sistema es el 23.6.0 y no vale: se antepone al
   `PATH` el 26 del nvm de Herd (está en el README).
2. **Prisma, solo con los scripts npm de `backend/`.** `npx prisma` a secas descarga la versión 8, que no sirve.
3. **`backend/data/` fuera de Syncthing.** Una base SQLite abierta no se puede sincronizar en vivo: se corrompe.
   Si la carpeta del repo se sincroniza con el PC remoto, hay que añadir `backend/data` a `.stignore`.

## Qué queda fuera

El panel de administración ya existe: lo sirve el propio backend en `/admin/` y está contado en `docs/panel.md`.

Lo demás lo describe `backend/plan.md` §15: el correo (avisos, alta y baja), el despliegue en
un servidor con disco persistente y el cambio efectivo a MySQL. Conectar la web a la API ya está hecho
(`docs/web-api.md`).
