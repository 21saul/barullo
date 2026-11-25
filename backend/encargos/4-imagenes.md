# Ficha 4 (imágenes): correcciones de la revisión

Los cinco módulos están entregados e integrados (674 pruebas). Esta ronda aplica en las imágenes lo que han
encontrado la revisión de corrección y la prueba de uso a ciegas. **Otros cuatro agentes trabajan a la vez**, cada
uno en su módulo: mismas reglas de siempre (skill `barullo-backend-encargo`; Node 26 antepuesto al `PATH` y
`TEST_CONCURRENCY=2`; sin git; tu módulo carga siempre; imágenes pequeñas en las pruebas).

**Te pertenece en esta ronda:** `src/modules/media/` y `test/media/`. Nada más.

Ya existe en lo común `src/lib/schemas.ts`: `MAX_INT`, `zId`, `zIdParam`, `idParams`, `zInteger`, `zSwitch`,
`noContent`, `isoInstant`. Lee sus firmas en el fichero.

## 1. El tope del álbum también vale para la subida

`PUT /admin/events/:id/photos` rechaza más de 500 fotos, pero subir con `eventId` añade sin mirar: con 500 fotos,
una subida más deja 501 y el álbum ya no se puede reordenar. Si el álbum ya tiene 500 fotos, la subida con
`eventId` da 400 en `eventId`: `El álbum ya tiene 500 fotos: no caben más.` Se comprueba antes de tratar la
imagen y otra vez dentro de la transacción. No queda ningún fichero.

## 2. Una foto diminuta daba un 500

Con una `foto` cuyo lado corto mide 2 px o menos, el ancho del logo se redondea a 0 y `sharp` lanza: sale un 500.

- Una `foto` cuyo lado corto, ya orientada y reducida, mide menos de **100 px** se rechaza con 400 en `file`:
  `La foto es demasiado pequeña: su lado corto tiene que medir al menos 100 px.` Sin restos en disco.
- Los carteles y las imágenes no tienen ese mínimo.
- `applyWatermark` no puede calcular nunca un ancho de 0 aunque se la llame con una imagen pequeña.

## 3. Texto que no es UTF-8 en el formulario

El `curl` de Git Bash en Windows manda «·» como el byte `B7`. Hoy `alt` se guarda como «27�11» y la subida
responde 201. Un campo de texto del formulario (`alt`, `kind`, `eventId`) que traiga el carácter de sustitución
`U+FFFD` se rechaza con 400 en ese campo:
`El texto no está en UTF-8. Si lo escribes en la consola de Windows, mándalo desde un fichero guardado en UTF-8.`
Antes de tratar la imagen y sin restos en disco. (Los cuerpos JSON ya los rechaza el núcleo.)

## 4. Lo que `/docs` no explicaba

La `description` de `POST /admin/media` nombra variables (`UPLOAD_MAX_MB`, `MEDIA_MAX_EDGE`) en lugar de valores
y calla lo que más se pregunta. Tiene que decir, con los valores de la configuración en marcha:

- qué formatos entran (JPEG, PNG, WebP, AVIF) y cuáles no (HEIC, GIF, SVG, animaciones), y el tamaño máximo en MB
  y en megapíxeles;
- que la copia pública se reduce a un lado largo de N px, sin metadatos, y que una `foto` sale en JPEG con marca
  de agua (y pide al menos 100 px de lado corto);
- que `eventId` solo vale con `kind=foto` y la añade al final del álbum de esa noche;
- que un `cartel` no se enlaza a ninguna noche: se enlaza después con `PATCH /admin/events/:id` (`flyerId`), y la
  portada de un álbum, con `coverId`;
- que `duplicates` avisa de imágenes con el mismo original y la subida se hace igual.

Y en `PUT /admin/events/:id/photos`: que la lista es la completa (lo que no esté, sale del álbum) y dónde se ven
los identificadores (`GET /admin/events/:id`, `photos`).

Comprueba con una prueba que la descripción lleva los valores reales.

## 5. Piezas compartidas

Sustituye las tuyas por las de `src/lib/schemas.ts` donde hagan lo mismo (`idParams`, el tope de entero, los
identificadores con `zId` o `zIdParam`, `zSwitch` para `unused`, `noContent`, las fechas de salida con
`isoInstant`). Los mensajes que ve el cliente pasan a ser los comunes: ajusta las pruebas que los comparen.

## Criterios de aceptación

1. `npm run typecheck` sin errores en tus ficheros.
2. `npm test -- test/media test/arch test/auth/admin-guard.test.ts` sin fallos.
3. No has tocado nada fuera de `src/modules/media/` y `test/media/`.

## Informe

Breve, con el formato de la skill: qué cambiaste en cada punto y el resumen de las pruebas.
