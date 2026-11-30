# Ficha web-5: actualizar Next por el aviso de seguridad

Encargo aparte de la conexión con la API. Trabajas **en tu propio worktree de git**, una copia aislada del repo:
nada de lo que hagas toca la carpeta principal. Todas las órdenes se lanzan desde la raíz de tu worktree (el
directorio en el que arrancas), no desde `C:\Users\User\barullo`.

## Qué pasa

La web usa Next 16.4.2. `next build` avisa de que esa versión tiene una vulnerabilidad publicada y corta la
primera compilación de cada tanda con `SecurityFatalError` («Your version of Next.js is affected by a known
security vulnerability»). El usuario ha pedido actualizar.

## Qué tienes que conseguir

Next en la versión segura que proponga el propio actualizador (política `security`: la última versión corregida
dentro de la misma versión mayor), con la web **idéntica** a como está: mismas páginas, mismo HTML visible, tipos
limpios, lint en su línea base y `next build` sin el aviso.

## Antes de escribir

1. De la skill `barullo-web-api`: `SKILL.md` y `reference/encargo.md` (protocolo e informe; donde dice
   `C:\Users\User\barullo`, entiende la raíz de tu worktree; la regla de no lanzar `next build` **no** vale para
   ti: tú sí compilas, porque estás solo en tu copia).
2. `tools/web/README.md`, apartado «Comprobar que un cambio de cañerías no cambia lo que se ve».
3. Cuando el actualizador te entregue la tarea y las guías de migración, léelas enteras antes de tocar nada.
   `AGENTS.md` lo pide: esta versión de Next no es la que recuerdas.

## Órdenes

1. **Comprueba dónde estás**: `git rev-parse --show-toplevel`, `git branch --show-current` y `git log --oneline -3`.
   Si la raíz es `C:/Users/User/barullo`, para y dilo: no estás en un worktree.
2. **Dependencias**: `npm ci` en la raíz del worktree (con el Node del sistema; no antepongas el de Herd).
3. **Foto de antes.** Compila con el contenido local (`BARULLO_API_URL=` vacía delante de la orden; en tu
   worktree no hay `.env.local`, así que ya es el modo por defecto). La primera compilación puede cortarse con el
   aviso de seguridad: repítela. Sirve en el puerto **3121** (`npx next start -p 3121`, en segundo plano), guarda
   la foto con `node tools/web/foto-rutas.mjs http://127.0.0.1:3121 <carpeta temporal>/antes` y para el servidor
   (solo el proceso que escucha en el 3121).
4. **Actualiza** con `npx next upgrade --agent=security`. Dentro de un agente, la orden no cambia nada por sí
   sola: imprime la tarea (versión de destino, guías de migración, pasos). Síguela en lo que toca a **subir Next y
   lo que vaya con él** (`eslint-config-next`, tipos, React si lo exige) y a adaptar el código a lo que cambie.
   - Si la tarea propone algo que no es necesario para llegar a la versión segura (adoptar funciones nuevas,
     activar opciones experimentales, guardar la política de actualización en `next.config.ts`, instalar skills),
     **no lo hagas**: anótalo en el informe para que decida la coordinadora.
   - Si el actualizador dice que no hay nada que actualizar o no puede fijar un destino, copia su salida en el
     informe y para ahí.
   - Las versiones en `package.json` conservan el estilo que tienen (Next y `eslint-config-next`, exactas).
5. **Comprueba**:
   - `npm run typecheck`: sin errores.
   - `npx eslint src`: 0 errores y los 5 avisos `no-img-element` de siempre.
   - `npm run build` con el contenido local: termina **a la primera**, sin `SecurityFatalError` ni el aviso.
   - Foto de después en `<carpeta temporal>/despues` (mismo puerto) y
     `node tools/web/comparar-fotos.mjs <…>/antes <…>/despues`: tiene que decir que las 49 rutas son iguales. Si
     hay diferencias, entiéndelas una a una: o se arreglan, o se explican en el informe.
6. **Nada de git** más allá de mirar (`status`, `diff`, `log`): no hagas commit, ni stash, ni cambies de rama. La
   coordinadora revisará tu diff y confirmará ella.
7. No dejes procesos en marcha. La carpeta `.next` de tu worktree puede quedarse.

## Criterios de aceptación

1. `npm ls next eslint-config-next react react-dom` enseña la versión nueva de Next y las demás coherentes con ella.
2. `next build` termina a la primera, sin aviso de seguridad.
3. Tipos limpios y lint en su línea base.
4. Las 49 rutas, iguales antes y después (o cada diferencia explicada).
5. `git status --short` en tu worktree solo enseña lo que la actualización necesita (`package.json`,
   `package-lock.json` y, si acaso, los ficheros que una guía de migración obligue a tocar).

## En el informe, además

- La ruta de tu worktree y el nombre de su rama.
- Versión de antes y de después de cada paquete que cambie.
- El texto esencial de la tarea que imprimió el actualizador y qué hiciste y qué no de ella.
- Qué decía la guía de migración que afectase a esta web, si algo.
- La salida final de `comparar-fotos.mjs` y de `git status --short`.
