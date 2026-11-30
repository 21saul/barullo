# Ficha web-4: la verificación de la siembra tras conectar la web

Plan: `backend/plan.md` §17 (conexión de la web, §15.2). Encargo de backend, de una sola pasada. Nadie más está
tocando el repo mientras trabajas.

## Qué ha pasado

`npm run verify:content` (y las pruebas de `test/seed/` que lo ejercitan) comprueba que lo transcrito a
`seed/data/` sigue estando, literal, en el código de la web del que salió. Al conectar la web a la API, la web se
ha reorganizado: lee su contenido de una fachada en `src/lib/` y conserva sus textos como reserva. Varios orígenes
se han movido de fichero o han cambiado de forma, y la verificación da ahora **38 fallos** y `npm test -- test/seed`
**6 pruebas en rojo**. El contenido es el mismo: lo que ha cambiado es dónde está.

Además, las referencias de `seed/extract/transcribed.ts` apuntan a un **número de línea exacto** de un fichero de la
web. Eso hace que cualquier edición inocente de esos ficheros (un `import` nuevo) rompa las pruebas del backend.

## Qué tienes que conseguir

Que la verificación vuelva a decir «Todo coincide» contra la web tal como está hoy, **sin perder ninguna
comprobación** y sin depender ya del número de línea.

## Antes de escribir

1. La skill `barullo-backend` (SKILL.md y `reference/pruebas.md`) y la skill `barullo-backend-encargo` (protocolo e
   informe; su regla 1 se lee con la lista de ficheros de esta ficha).
2. `backend/plan.md` §8.1 (de dónde sale cada dato) y §9 (registro de bloques), para saber qué verifica cada parte.
3. Enteros: `seed/verify/content.ts`, `seed/extract/transcribed.ts`, `seed/data/photo-meta.json`,
   `test/seed/verify.test.ts`.
4. La salida de `npm run verify:content` tal como está ahora: es tu lista de trabajo.
5. De la web, **solo para leer**, los sitios donde ahora vive cada cosa:

| Dato | Antes | Ahora |
|---|---|---|
| Menú de `/links` (`ENLACES`) | `src/app/links/page.tsx`, líneas 24-27 | `src/lib/local/site.ts`, constante `LINKS` (cada enlace en una línea: `href`, `label`, `description`) |
| Enlace «Créditos de fotos» | `src/components/layout/Footer.tsx:25` | `src/lib/local/site.ts`, constante `CREDITS` |
| Nombres de las redes | `Header.tsx:13-16` y `links/page.tsx:35` | `src/lib/local/site.ts`, constante `SOCIAL_LABELS`, **las seis** (también YouTube, que antes no tenía origen en la web) |
| `priceRange` («€€») | `src/lib/seo.tsx:36` | `src/lib/local/site.ts` (`priceRange: "€€"`) |
| Imagen del club | `src/lib/seo.tsx:35` | `src/lib/local/site.ts`, constante `ORG_IMAGE` |
| Portadas (`COVERS`) | `src/app/galeria/page.tsx`, con `pos: "50% 40%"` | `src/lib/local/events.ts`, constante `COVERS`, una línea por noche con `src: "/media/…"` y `focus: { x: 50, y: 40 }` |
| Textos con datos del sitio dentro (`${SITE.city}`, `{SITE.minAge}`…) | En cada página, con `SITE` | En la misma página o componente, ahora con `site` en minúscula y, en algún caso, como plantilla en vez de JSX. El de la frase del club es la constante `PHRASE` de `src/app/club/page.tsx`; el del menú móvil está en `src/app/layout.tsx` |

   Lo demás (`REEL` y las tarjetas de `src/app/club/page.tsx`, los textos literales de las páginas, los legales)
   sigue donde estaba y ya pasa.

## Ficheros

`seed/verify/content.ts`, `seed/extract/transcribed.ts`, `seed/data/photo-meta.json` (solo el campo `from` de las
portadas), `test/seed/verify.test.ts` y, si hace falta, otros de `test/seed/`.

**No tocas** nada de `src/`, `public/` ni `media-originales/` de la raíz (la web se lee, no se modifica), ni
`seed/data/pages.json`, `site.json`, `events.json`, `faq.json`, `legal.json` (el contenido sembrado no cambia), ni
el esquema, ni otros módulos.

## Órdenes

1. **Referencias sin número de línea.** Una referencia de `transcribed.ts` pasa a ser el fichero y, si ayuda a
   leer el informe, el nombre de la constante donde vive (`{ file, in?: "LINKS" }`). La comprobación es: el texto
   está, literal, en ese fichero. Para un dato con varios campos que van juntos (un enlace: etiqueta, dirección y
   descripción; una portada: noche, foto y foco) se exige que **todos estén en la misma línea** del fichero: es la
   precisión que daba el número de línea, sin su fragilidad.
2. **Portadas.** Se comprueban contra `COVERS` de `src/lib/local/events.ts`: una línea con el slug de la noche y
   `"/media/<fichero>"`, y el foco como `x: <n>, y: <m>` en esa misma línea. El `from` de cada portada en
   `photo-meta.json` dice dónde está ahora.
3. **Las excepciones declaradas** (textos cuyo origen es una expresión con datos del sitio dentro) siguen siendo
   excepciones, con el mismo mecanismo: se actualiza la expresión de origen de cada una a la que hay hoy en la
   web, y el resolvedor aprende a sustituir `site.x` además de `SITE.x`. Ninguna excepción nueva.
4. **YouTube** deja de ser «sin origen en la web»: su nombre está en `SOCIAL_LABELS` y se comprueba como las demás.
5. **No se debilita nada.** No se quita ninguna comprobación, ninguna pasa a ser excepción para que salga verde,
   no se saltan pruebas. El número total de comprobaciones del informe no baja (anota el de antes y el de
   después). Si un texto transcrito de verdad ya no está en la web, no lo fuerces: dilo en el informe.
6. **Las pruebas** de `test/seed/verify.test.ts` que hablaban de líneas se reescriben para la regla nueva,
   conservando lo que demuestran: que lo que está se encuentra, y que lo que falta (un texto cambiado, un campo
   que ya no va en la misma línea que los demás, una portada con otro foco) **es un fallo**. Los nombres de las
   pruebas dicen qué regla comprueban.
7. Los mensajes del informe nombran el fichero (y la constante) donde se buscó.

## Criterios de aceptación

1. `npm run verify:content` termina con código 0 y «Todo coincide…».
2. El informe tiene, como mínimo, tantas comprobaciones como antes, y una más por YouTube.
3. Mover una línea de sitio dentro de un fichero de la web no puede romper la verificación (demuéstralo con una
   prueba que use el lector de ficheros falso, no editando la web).
4. Cambiar un texto, separar en dos líneas los campos de un enlace o cambiar el foco de una portada **sí** la
   rompe (una prueba por caso).
5. `npm test -- test/seed` sin fallos; `npm test` completo sin fallos (copia los dos resúmenes); `npm run typecheck`
   limpio.

## En el informe, además

- Comprobaciones antes y después, por apartado.
- La forma final de una referencia y un ejemplo de cada tipo.
- Cualquier texto de la siembra que ya no tenga origen literal en la web, si lo hubiera.
