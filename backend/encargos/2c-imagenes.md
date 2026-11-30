# Ficha 2C: imágenes (subida, tratamiento, marca de agua, ficheros y fotos de álbum)

Eres un subagente del backend de Barullo. Esta ficha es tu encargo completo. Las decisiones de diseño ya están
tomadas: cúmplelas tal cual. Trabajas **a la vez que otros cuatro agentes** (agenda, sitio, buzón y carga
inicial), cada uno en sus carpetas. Antes de escribir nada:

1. Carga la skill `barullo-backend-encargo` (protocolo e informe) y la skill `barullo-backend` (convenciones), con
   **todas** sus referencias (`prisma7.md`, `modulo.md`, `utilidades.md`, `pruebas.md`).
2. Lee de `backend/plan.md`: §4.3, §5.3 (Fotos), §6.4, §7 y §11.
3. Lee entero `scripts/marca-agua.cjs` de la **web** (raíz del repo): es la receta que vas a reescribir. Y, en
   `backend/`, `prisma/schema.prisma`, `src/config.ts`, `src/lib/media.ts` y los ficheros de `src/lib/` y
   `test/helpers/` que vas a usar. Mira los tipos y el README de `@fastify/multipart` y de `@fastify/static`
   instalados antes de usarlos.

## 0. Qué te pertenece

`src/modules/media/` y `test/media/`. Nada más. `src/modules/media/index.ts` ya existe vacío: lo llenas tú.

| Fichero | Contenido |
|---|---|
| `index.ts` | `mediaModule`: registra `@fastify/multipart` (solo dentro del módulo), el servicio de `/uploads/` y las rutas |
| `sniff.ts` | Identificar el tipo por el contenido |
| `processing.ts` | Del fichero original a la copia pública |
| `watermark.ts` | La marca de agua |
| `storage.ts` | Claves, rutas, escritura atómica y borrado en disco |
| `media.schemas.ts` · `media.data.ts` · `media.routes.ts` | Subida y gestión de imágenes |
| `album.data.ts` · `album.routes.ts` | `PUT /admin/events/:id/photos` |
| `credits.routes.ts` | `GET /media/credits` |

Las noches (`Event`) las **lees** para comprobar que existen; quien las gestiona es el agente de la agenda. El
sistema de ficheros solo se toca dentro de `config.uploadsDir`, `config.originalsDir` y `config.tmpDir`.

## 1. Almacenamiento (`storage.ts`)

- **Contrato de carpetas** (lo comparte la carga inicial): la copia pública en
  `config.uploadsDir/<storageKey>` y el original en `config.originalsDir/<originalKey>`. Solo `uploads/` se sirve.
- **Claves que genera el servidor**: `<carpeta>/<AAAA>/<MM>/<32 hexadecimales aleatorios>.<ext>`, con la carpeta
  según el tipo (`foto` → `fotos`, `cartel` → `carteles`, `imagen` → `imagenes`), y año y mes de `ctx.now` en UTC.
  La clave del original es la misma con la extensión del original. **Siempre con `/`, también en Windows.** El
  nombre que trae el fichero del usuario no se usa para nada.
- Una clave nunca se reutiliza ni se sobrescribe: si el destino existe, es un error interno.

```ts
export function newStorageKey(kind: MediaKind, ext: string, now: Date): string;
/** Ruta absoluta de una clave dentro de `baseDir`. Lanza si la clave se sale de `baseDir`, es absoluta, o lleva `..`, `\` o un byte nulo. */
export function resolveKey(baseDir: string, key: string): string;
/** Escribe en `config.tmpDir` y renombra a su sitio, creando las carpetas. */
export function writeAtomic(config: Config, baseDir: string, key: string, data: Buffer): Promise<void>;
/** Borra sin lanzar si el fichero ya no está. */
export function removeIfExists(baseDir: string, key: string): Promise<void>;
```

## 2. Tratamiento (`sniff.ts`, `processing.ts`, `watermark.ts`)

### 2.1 Tipo por el contenido

`sniffImage(buffer): { format: "jpeg" | "png" | "webp" | "avif"; mime: string; ext: string } | null`, mirando los
primeros bytes, **no** el nombre ni la cabecera `Content-Type`:

| Formato | Firma |
|---|---|
| JPEG | `FF D8 FF` |
| PNG | `89 50 4E 47 0D 0A 1A 0A` |
| WebP | `RIFF` + 4 bytes + `WEBP` |
| AVIF | bytes 4-7 `ftyp` y marca `avif` (la marca `avis`, secuencia animada, no entra) |

Todo lo demás (SVG, GIF, PDF, texto, HEIC…) devuelve `null` → 415.

### 2.2 De original a copia pública

```ts
export type ProcessedImage = {
  data: Buffer; width: number; height: number; mime: string; ext: string; hasWatermark: boolean;
};
export function processImage(input: Buffer, options: { kind: MediaKind; maxEdge: number; wordmarkSvg: string }): Promise<ProcessedImage>;
```

En este orden:

1. `sniffImage`. Si es `null`: `errors.unsupportedMediaType()`.
2. Abre con `sharp` limitando los píxeles de entrada a **50 megapíxeles** (`limitInputPixels`) y con
   `failOn: "error"`. Lee los metadatos. Si falla, si el formato que ve `sharp` no coincide con la firma, o si la
   imagen tiene más de una página o fotograma (animación): `errors.unsupportedMediaType("No se puede leer la
   imagen.")`. Si se pasa de píxeles: `errors.payloadTooLarge("La imagen tiene demasiados píxeles.")`.
3. **Siempre se recodifica.** Aplica la orientación EXIF (`rotate()` sin argumentos), reduce para que el lado largo
   no pase de `maxEdge` (`fit: "inside"`, sin ampliar) y no conserva ningún metadato (ni EXIF, ni GPS, ni XMP).
4. Si `kind` es `foto`: marca de agua (§2.3) **sobre la imagen ya orientada y reducida**, y salida JPEG calidad 86
   con mozjpeg, sea cual sea el formato de entrada. `hasWatermark` es `true`.
5. Si es `cartel` o `imagen`: sin marca, y la salida conserva la familia del original: JPEG (calidad 86, mozjpeg),
   PNG (compresión 9), WebP (calidad 86) o AVIF (calidad 60).
6. `width` y `height` son **los de la copia pública**, medidos del resultado.

### 2.3 Marca de agua

Reescribe en `watermark.ts` la receta de `scripts/marca-agua.cjs:31-65`, sin importar ese script y con el SVG de
`backend/assets/wordmark-kufi.svg` (léelo una vez al registrar el módulo):

- El wordmark en hueso `#f2efe8` con opacidad 0,88, de ancho igual al 20 % del lado corto, abajo y centrado.
- Debajo, la sombra: el mismo wordmark en negro con opacidad 0,55, ampliado con un margen transparente del 60 % de
  la altura del logo y difuminado (`max(2, altura × 0,14)`), desplazada hacia abajo un 6 % de la altura del logo.
- Margen inferior: 3 % del lado corto en verticales, 6,5 % si la foto es casi 4:5 (ancho/alto > 0,7) y 7,5 % en
  apaisadas y cuadradas (la condición del script es `alto > ancho`).
- **Se corrige el defecto del script**: él mide la foto antes de aplicar la orientación EXIF; aquí todas las
  medidas (lado corto, vertical o apaisada, posición) se toman **después** de orientar y reducir.

```ts
export function applyWatermark(image: sharp.Sharp, size: { width: number; height: number }, wordmarkSvg: string): Promise<sharp.Sharp>;
```

(La firma interna es tuya si necesitas otra; lo que cuenta es el resultado.)

## 3. Subida: `POST /admin/media` (etiqueta `Admin · Imágenes`)

`multipart/form-data` con **un** fichero en el campo `file` y los campos de texto `kind` (obligatorio,
`zMediaKind`), `alt` (opcional, `corto`) y `eventId` (opcional, entero). Respuesta 201:
`{ media: <imagen de administración>, duplicates: number[] }`.

1. `@fastify/multipart` con `limits`: un fichero, tamaño máximo `config.uploadMaxBytes`, pocos campos y cortos. Si
   el fichero se pasa: 413 `payload_too_large`. Sin fichero, con más de uno o sin `kind`: 400 `validation_error` en
   su campo. Un cuerpo que no es `multipart`: 415. **Ojo:** en ese caso `@fastify/multipart` lanza un error con
   estado 406, que el manejador común convertiría en un 500: atrápalo y lanza `errors.unsupportedMediaType()`.
   Mira qué errores lanza el complemento (tipos y README) y traduce cada uno al error de la API que le toca;
   ninguno puede acabar en 500.
2. Si llegó `eventId`: la noche tiene que existir (400 en `eventId`) y `kind` tiene que ser `foto` (400 en
   `eventId`: `Solo las fotos van a un álbum.`). Se comprueba **antes** de tratar la imagen.
3. `processImage`.
4. Calcula el SHA-256 **del original**. `duplicates` son los `id` de las imágenes que ya tenían ese mismo SHA-256:
   se avisa, pero la subida sigue.
5. Guarda el original **intacto** (los mismos bytes) en `originals/` y la copia pública en `uploads/`.
6. En una transacción: crea la fila `Media` (`kind`, `storageKey`, `originalKey`, `mime`, `width`, `height` y
   `bytes` de la copia pública, `sha256` del original, `alt`, `hasWatermark`, `uploadedById` del usuario de la
   sesión) y, si llegó `eventId`, una fila `Photo` **al final** del álbum (`position` = la mayor + 1).
7. **Si algo falla en cualquier paso, no queda ningún fichero a medias**: ni en `tmp/`, ni en `uploads/`, ni en
   `originals/`. Y no queda fila.
8. `app.notifyChange("events", "albums")` si se añadió a un álbum.

El fichero se lee a memoria (está acotado por `uploadMaxBytes`); no hace falta un flujo.

## 4. Gestión de imágenes (etiqueta `Admin · Imágenes`)

**Imagen de administración** (`adminMediaSchema`): el objeto de imagen (`id`, `src`, `width`, `height`, `alt`,
`focus`) más `kind`, `mime`, `bytes`, `sha256`, `hasWatermark`, `hasOriginal`, `storageKey`, `creditTitle`,
`author`, `license`, `sourceUrl`, `uploadedById`, `createdAt`, `updatedAt`. `originalKey` no se devuelve.

| Ruta | Entrada | Respuesta |
|---|---|---|
| `GET /media` | `kind`, `eventId`, `unused` (`1`), `page`, `pageSize` | `pageOf(adminMedia)`, por `id` descendente. Con `eventId`, las fotos de ese álbum en su orden |
| `GET /media/:id` | | `adminMedia` más `usage` |
| `PATCH /media/:id` | `alt`, `focusX`, `focusY`, `creditTitle`, `author`, `license`, `sourceUrl` | `adminMedia` |
| `DELETE /media/:id` | | 204, o 409 si está en uso |

- **En uso** quiere decir: cartel o portada de una noche, foto de un álbum, bloque de página, foto de artista,
  imagen del sitio o imagen de una página. `usage` lo detalla:
  `{ flyerOf: number[], coverOf: number[], albumOf: number[], pageBlocks: number, artists: number, site: boolean, pages: number }`
  (identificadores de noche en los tres primeros).
- `unused=1`: las que no están en uso por nada.
- `PATCH`: `alt`, `creditTitle`, `author`, `license` son `zNullable(zShort())`; `sourceUrl`, `zNullable(zUrl())`;
  `focusX` y `focusY`, enteros de 0 a 100. Esquema estricto. El tipo y el fichero no se cambian: para eso se sube
  otra. Tras modificar: `app.notifyChange("events", "albums", "pages", "site")`.
- `DELETE` de una imagen en uso: 409 `conflict` (`No se puede borrar: la imagen está en uso.`). De una libre: borra
  la fila y **después** sus dos ficheros; si un fichero ya no estaba, no es un error.

## 5. Fotos de un álbum: `PUT /admin/events/:id/photos` (etiqueta `Admin · Álbumes`)

Entrada `{ mediaIds: number[] }`: la lista **ordenada y completa** de las fotos del álbum. Reordena, añade y quita
en una sola operación. Respuesta `{ items: <objetos de imagen> }` en el orden guardado.

- La noche tiene que existir (404). Hasta 500 fotos. Los identificadores no se repiten (400 en `mediaIds.<n>`),
  existen todos y son de tipo `foto` (400 en `mediaIds.<n>`).
- En una transacción: se borran las fotos del álbum y se crean las nuevas con `position` 0, 1, 2… **Si algo falla,
  el álbum queda como estaba.**
- La portada (`coverId`) de la noche no se toca aunque su imagen salga del álbum.
- `app.notifyChange("events", "albums")`.

## 6. Lectura pública

- **`GET /media/credits`** (bajo `API_PREFIX`, etiqueta `Público · Imágenes`, `publicCache(reply, 300)`):
  `{ items: [{ title, author, license, sourceUrl, media }] }` con las imágenes que tengan `license`, por `id`.
  `title` es `creditTitle`; `media` es el objeto de imagen.
- **`/uploads/*`**: `@fastify/static` con raíz `config.uploadsDir` y prefijo `/uploads/`, sin listado de
  carpetas, sin fichero índice, sin servir ficheros que empiecen por punto. Cada respuesta lleva:
  - el `Content-Type` correcto,
  - `X-Content-Type-Options: nosniff`,
  - `Cache-Control: public, max-age=31536000, immutable`,
  - `Cross-Origin-Resource-Policy: cross-origin` y `Access-Control-Allow-Origin: *` (**permiso explícito para
    incrustarse desde otro origen**: con las cabeceras de seguridad por defecto, la web, que estará en otro
    dominio, no podría mostrar las fotos).

  Un fichero que no existe da nuestro 404 en JSON. **Los originales no son alcanzables por ninguna URL**, y ningún
  parámetro ni ruta permite salir de `uploads/`.

## 7. Pruebas (`test/media/`)

- Las imágenes de prueba se **generan con `sharp`** en la propia prueba (colores planos o degradados, del tamaño
  que haga falta), incluidas una con orientación EXIF girada y con datos GPS, una PNG con transparencia, una WebP
  y una AVIF. No añadas imágenes binarias al repo.
- Para la paridad, lee (sin modificar) `media-originales/fotos/…` y `public/media/fotos/…` de la raíz del repo
  (`REPO_ROOT`). Si esas carpetas no existen, la prueba se marca como omitida con un mensaje, no falla.
- Las subidas se prueban con `app.inject()` y un cuerpo `multipart` construido a mano (un ayudante tuyo en
  `test/media/`), no con un servidor.

Reparto sugerido: `sniff.test.ts`, `processing.test.ts`, `watermark.test.ts`, `parity.test.ts`,
`upload.test.ts`, `manage.test.ts`, `album.test.ts`, `static.test.ts`, `storage.test.ts`.

## 8. Criterios de aceptación

1. Una foto subida deja su original intacto (mismo SHA-256 que lo enviado) y una copia pública orientada,
   reducida a `MEDIA_MAX_EDGE`, sin metadatos (ni EXIF ni GPS) y con marca de agua.
2. **Paridad con lo publicado**: al tratar `media-originales/fotos/2025-11-07/01.jpg` como `foto`, el resultado
   tiene el mismo tamaño que `public/media/fotos/2025-11-07/01.jpg` y, salvo diferencias de compresión, la misma
   imagen: compara píxel a píxel (decodificando las dos) y exige una diferencia media por canal pequeña, tanto en
   la imagen entera como en la franja de la marca. Repítelo con una vertical y con una apaisada (elige dos de
   `media-originales/fotos/` mirando sus medidas). Pon el umbral que demuestre que es la misma imagen y di en el
   informe qué diferencias mediste.
3. Una foto con orientación EXIF girada sale derecha (sus medidas son las de la imagen ya girada) y con la marca
   abajo y centrada: se comprueba que la zona donde debe estar la marca ha cambiado respecto a la misma imagen sin
   marca, y que la zona equivalente de arriba no.
4. Un `cartel` no lleva marca (`hasWatermark` falso y la imagen no cambia en esa zona).
5. Un fichero que no es imagen (texto con extensión `.jpg` y `Content-Type: image/jpeg`), un SVG, un GIF, una
   imagen corrupta (firma válida y resto truncado) y una demasiado grande se rechazan con su código (415, 415,
   415, 415, 413) **sin dejar restos**: tras cada rechazo, `uploads/`, `originals/` y `tmp/` están vacías y no hay
   fila nueva.
6. La anchura y la altura guardadas son las de la copia pública.
7. La URL de `src` devuelve la imagen con su tipo, `nosniff`, caché de un año e `immutable`, y permiso de
   incrustación desde otro origen. Los originales no son alcanzables: `/originals/<clave>`,
   `/uploads/../originals/<clave>` y sus variantes codificadas (`%2e%2e`, `..%2f`, `%5c`) no los devuelven.
8. Ningún parámetro permite salir de `uploads/`: `resolveKey` rechaza `..`, rutas absolutas, `\` y bytes nulos.
9. Subir con `eventId` añade la foto al final del álbum. `PUT …/photos` reordena, añade y quita en una operación.
   Con un identificador repetido, inexistente o de un `cartel`, el álbum queda como estaba.
10. Borrar una imagen en uso da 409 (una prueba por cada uno de los siete usos); una libre desaparece de la base y
    del disco (copia pública y original).
11. Las claves de fichero usan `/` también en Windows, y `storageKey` en la base no contiene `\`.
12. Dos subidas del mismo fichero crean dos imágenes distintas, y la segunda avisa de la primera en `duplicates`.
13. Sin sesión, la subida y toda la gestión dan 401, **antes de leer el cuerpo**.
14. Si la escritura en la base falla después de escribir los ficheros (fuerza el fallo, por ejemplo con un
    `eventId` que deja de existir o cerrando la base), no queda ningún fichero.
15. `npm test -- test/media` sin fallos, `npm test -- test/arch test/auth/admin-guard.test.ts` sin fallos, y
    ningún error de tipos en tus ficheros.

## 9. Qué debe traer el informe

Además de lo que pide la skill del encargo: la tabla de rutas creadas; el formato exacto de las claves con un
ejemplo; cómo probaste la paridad y **las cifras** (diferencia media y máxima por imagen); cuánto tarda en este PC
tratar una foto de 1600 px; y las dudas.
