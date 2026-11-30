# Ficha web-1c: las páginas de error

Plan: `backend/plan.md` §15.2, punto «Decidir qué hace la web si la API no responde». Fase 1 de 3. Trabajan a la
vez que tú otros dos agentes, en `src/lib/` y en los usos de fechas de las vistas. No toques sus ficheros.

## Contexto

La web va a leer su contenido de una API. La decisión está tomada (skill `barullo-web-api`, §5): si la API no
responde, las páginas ya generadas siguen sirviéndose con su última versión buena, y **una ruta que nunca se generó
enseña una página de error de la marca**. Hoy la web no tiene ninguna: solo `src/app/not-found.tsx`. Tú escribes
las dos que faltan.

## Antes de escribir

1. La skill `barullo-diseno` (sistema de diseño: colores, tipografías, tono) y, de `barullo-web-api`,
   `reference/encargo.md` (protocolo e informe).
2. `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/error.md` entero, y
   `node_modules/next/dist/docs/01-app/01-getting-started/10-error-handling.md`. Next 16.4 no es el que recuerdas:
   mira ahí qué propiedades recibe hoy un `error.tsx`, cómo se reintenta y qué exige `global-error.tsx`.
3. Enteros: `src/app/not-found.tsx` (es el modelo de tono y de maqueta), `src/app/layout.tsx`,
   `src/app/globals.css`, `src/components/ui/Button.tsx` y `src/components/ui/Section.tsx`.

## Ficheros

| Fichero | Qué |
|---|---|
| `src/app/error.tsx` (nuevo) | Error de una página, dentro del armazón (cabecera y pie siguen ahí) |
| `src/app/global-error.tsx` (nuevo) | Error del propio armazón: sustituye al `layout.tsx` entero |

No tocas ningún otro fichero.

## Órdenes

1. **`error.tsx`**: componente de cliente. Misma familia visual que `not-found.tsx` (mismos componentes, mismas
   clases de titular y de texto), para que parezcan hermanas. Textos:
   - Antetítulo: `Error`
   - Titular: `Se ha cortado el sonido`
   - Texto: `No hemos podido cargar esta página. Suele arreglarse sola en un momento.`
   - Botón principal: `Reintentar` (vuelve a intentar cargar la página, con el mecanismo que diga la documentación
     de esta versión).
   - Enlace secundario: `Volver al inicio`, a `/`.
   El titular es un `h1`. El bloque lleva `role="alert"`. No enseña el mensaje del error ni su `digest` al
   visitante. Registra el error una vez con `console.error` dentro de un efecto, como recomienda la documentación.
   No lee datos: ni la capa de datos ni `src/content/`.
2. **`global-error.tsx`**: componente de cliente, con sus propias etiquetas `<html lang="es">` y `<body>`. No
   puede contar con la hoja de estilos ni con las fuentes del armazón: estilos en línea, con los colores de la
   marca sacados de `globals.css` (fondo, texto, acento) y una tipografía del sistema. Mismos textos que
   `error.tsx`, con `<title>Error · Barullo</title>`. `Reintentar` y un enlace a `/` (un `<a>` normal: aquí no
   hay enrutador). Mínimo y sobrio: es la última red.
3. Los dos tienen que verse bien en un móvil de 360 px de ancho y respetar `prefers-reduced-motion` (no añadas
   animaciones).

## Criterios de aceptación

1. Las propiedades y el mecanismo de reintento son los que documenta Next 16.4 (cita el apartado en el informe).
2. `error.tsx` no importa nada de `src/lib/` (salvo `utils`) ni de `src/content/`.
3. `global-error.tsx` no importa `globals.css`, ni fuentes, ni componentes del proyecto.
4. Ningún detalle interno del error llega a la pantalla.
5. `npm run typecheck` sin errores en tus ficheros; `npx eslint src/app/error.tsx src/app/global-error.tsx` sin
   nada.

## En el informe, además

- Qué clases y componentes de `not-found.tsx` has reutilizado.
- Los valores de color que has puesto en línea en `global-error.tsx` y de qué variable de `globals.css` sale cada
  uno.
