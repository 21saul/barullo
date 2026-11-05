# Héroe de la home «El riad»: cómo se hizo

Documento de referencia del héroe 3D de la home de Barullo (versión v5, 26-10-2026). Explica qué es, de dónde salió la
idea, qué tecnologías se usaron, cómo se renderizó, cómo se animó sin vídeo de fondo, cómo llegó a la web y qué problemas
aparecieron por el camino y cómo se resolvieron.

- Código y escena: `bocetos/animaciones/riad/`
- Detalle técnico del pipeline v5: `bocetos/animaciones/riad/README-v5.md` (y `README.md` para la escena base)
- Componente web: `src/components/home/HeroRiad.tsx`, datos en `src/content/brand.ts` (bloque `HERO_RIAD`)
- Ficheros servidos: `public/media/brand/hero-riad-v5-*`
- Masters y pases de render: `bocetos/animaciones/riad/renders/v5/`

---

## 1. Qué es

Un diorama isométrico de una esquina del club, en estilo árabe (un riad marroquí convertido en sala), renderizado en
Blender. Ocupa la primera pantalla de la home entera y cada objeto es un enlace:

| Objeto | Lleva a |
|---|---|
| La cabina del DJ | Agenda |
| La taquilla «ENTRADAS» | Agenda (entradas) |
| La galería de fotos | Galería |
| La alfombra con el logo | El club |
| El arco abierto a otra sala | Propón tu noche (eventos privados) |

Tiene vida: el neón «barullo» y el rótulo «ENTRADAS» parpadean cada 3 segundos, y la bola de espejos gira despacio con
sus puntos de luz recorriendo paredes, suelo y alfombra.

## 2. Inspiración y por qué así

**Alerón Club** fue la referencia principal de calidad y de formato: su home es un garaje isométrico hiperdetallado con
puntos interactivos sobre cada objeto, a sangre y sin texto encima. De ahí salen la idea del «mundo de la marca como
diorama» y el listón de definición. **Antídoto** aportó la idea de un héroe que domina la pantalla sin titulares.

El estilo árabe sale del propio universo de Barullo, no de un tema genérico:

- **El neón cúfico «barullo»** es el wordmark de la marca. Va sobre una pared de pavés retroiluminada, como el DJ bajo el
  neón rojo que se ve en las fotos reales de las noches.
- **La alfombra persa con el logo tejido** es la pieza de la animación anterior de la alfombra voladora
  (`bocetos/animaciones/alfombra`). Aquí está plana en el suelo: el riad es su casa.
- **La medalla** es uno de los diseños de logo-medalla del proyecto (`bocetos/disenos/logo/estilos/oro-girih-rubi`).
- **La galería** usa fotos reales del club (`public/media/fotos`), y las fundas de los vinilos también.
- **El riad** pone el resto: zócalo de zellige, arco de herradura, faroles de latón calado, pufs de cuero, bandeja de té
  y una taquilla alicatada.

Decisiones de diseño y su motivo:

- **Cámara ortográfica isométrica.** Todo se lee como un plano: nada se deforma por perspectiva, los objetos tienen el
  mismo tamaño en cualquier punto del encuadre y los puntos interactivos se pueden calcular con exactitud.
- **Dos renders, no un recorte.** Uno panorámico 2,4:1 para ordenador y uno cuadrado para móvil, cada uno con su
  encuadre y sus puntos. Recortar uno solo perdía media composición en uno de los dos formatos.
- **Se ve entero al entrar.** El ancho se limita a lo que cabe bajo la cabecera, en cualquier pantalla. Fue una petición
  expresa: una versión anterior se salía 331 px por abajo en el Chrome del usuario (1600×762).
- **Imagen fija con capas de vida, no un vídeo a pantalla completa.** Un vídeo de 3840 px pesa decenas de MB, se ve
  blando por la compresión y tarda en el navegador de Instagram con 4G. La imagen pinta al instante y nítida; la
  animación se añade encima en capas muy ligeras (sección 6).
- **Nada se tapa.** Cada pieza está colocada midiendo su proyección en cámara, no a ojo (sección 4).

## 3. Tecnologías

| Para qué | Herramienta |
|---|---|
| Escena 3D, modelado procedural | Blender 5.2.2, todo en Python (`bpy`, `bmesh`). Sin modelos descargados: cada objeto se construye por código |
| Render | Cycles en GPU por HIP (Radeon integrada), denoise OpenImageDenoise, transformada de color Khronos PBR Neutral |
| Postproceso | Compositor de Blender: Fog Glow suave, separación y empalme de pases, nodo Denoise |
| Texturas generadas | Python con NumPy, SciPy y Pillow: kilim de la cabina, alfombra, gobo de la bola, pantallas de los CDJ |
| Medición y colocación | Proyección de la cámara en NumPy, máscaras rasterizadas, búsqueda de posiciones sin solapes |
| Codificación de imagen | Node + sharp (libvips): AVIF, WebP y MozJPEG |
| Vídeo de la bola | ffmpeg: VP9 (WebM) y H.264 (MP4) |
| Web | Next.js 16.4 (App Router, Turbopack), React, Tailwind CSS v4 |
| Verificación | Playwright con Edge (9 tamaños de pantalla) y Claude en Chrome sobre el navegador real del usuario |

## 4. La escena

Una sala de 7 × 7 m abierta hacia la cámara, con planta medida y cada zona en su sitio:

- **DJ:** consola de 2,6 × 0,95 × 1 m con frente de kilim, cinta de latón, tapa negra brillante y una línea LED roja.
  Encima, dos reproductores tipo CDJ a escala real (plato con anillo LED, pantalla con forma de onda, pads de colores,
  play/cue, pitch) y una mesa de mezclas de 4 canales (faders, EQ, vúmetros, crossfader). Auriculares, aro de luz,
  dos altavoces iguales a la misma distancia de la pared y cajas de vinilos.
- **Centro:** la alfombra plana con flecos de lana y, encima, la bola de espejos clásica de teselas reales.
- **Pared del fondo:** zócalo de zellige, tres fotos con marco de latón, apliques de estrella, la medalla sobre su
  plinto y el arco de herradura recortado en el muro. Detrás del arco hay otra sala a oscuras con una lámpara que no
  se ve, para sugerir que el club sigue. Cortina de cuentas ligera.
- **Salón:** tres pufs, bandeja de latón grabada, tetera y vasos de té.
- **Taquilla:** alicatada, con el neón «ENTRADAS» en tipografía Anton.
- **Faroles marroquíes:** dos de pie, de latón calado con el patrón girih de las medallas.

### Medido, no a ojo

`riad2.py -- audit=1` construye la escena sin renderizar, proyecta cada objeto a la cámara y guarda su silueta
proyectada en `measures_<tag>.json`. Con eso:

- `rug_check.py` calcula qué parte de la alfombra tapa cada objeto, los solapes entre objetos y lo que queda cortado
  por el borde.
- `place.py` y `dj_place2.py` buscan posiciones: la alfombra más grande que no tapa nada, la bola sobre su centro, la
  pareja de altavoces simétrica que no choca con la cabina ni con la bola, las cajas de discos dentro del encuadre móvil.

Resultado: **0 píxeles de solape** entre los 14 grupos de objetos en los dos encuadres, alfombra visible al 100 % y nada
a menos del 2 % del borde. Los puntos interactivos de la web salen de esa misma proyección, así que caen exactamente
sobre cada objeto.

## 5. El render

| Ajuste | Valor |
|---|---|
| Resolución | 3840×1600 (ordenador) y 1600×1600 (móvil) |
| Muestras | 640, muestreo adaptativo con umbral 0,005 y mínimo 64 |
| Filtro de píxel | 1,25 (el 1,5 por defecto ablandaba bordes y texturas) |
| Rebotes | 12 en total, 6 especulares, 4 difusos |
| Color | Khronos PBR Neutral: mantiene los rojos de marca, AgX los llevaba a rosa |
| Glow | Fog Glow con umbral 1,0: solo brilla lo que supera el blanco (neones, latón, gemas) |
| Memoria | Render por baldosas de 1024 px cacheadas en disco, sin datos persistentes |

**Cómo se lanzó.** La GPU es una Radeon integrada que comparte la memoria del sistema, y el PC suele tener poca libre
(WSL, navegadores, varias sesiones). Los renders largos se lanzan como proceso independiente con WMI
(`Invoke-CimMethod Win32_Process Create` sobre `render5.cmd`). Así sobreviven si se cae la sesión, conservan la GPU y el
driver es reanudable: cada paso se salta si su resultado ya existe.

| Paso | Tiempo |
|---|---|
| Fijo de ordenador | 57 min |
| Fijo de móvil | 20 min |
| Bucle de la bola, ordenador (144 fotogramas a 1920×800) | 90 min |
| Bucle de la bola, móvil (144 a 800×800) | 32 min |

## 6. La animación sin vídeo de fondo

La clave es que **nada de la animación es un efecto inventado en CSS**: todo sale del mismo render.

**Grupos de luz.** La escena declara tres *light groups* de Cycles: `neon`, `entradas` y `disco`. El render fijo guarda
en un EXR multicapa la imagen, el pase de cada neón y las guías del denoiser.

**Los parpadeos.** `comp.py` resta del render el pase de cada neón (denoiseado aparte, porque Cycles no limpia los pases
de grupo) y obtiene «la misma imagen con ese neón apagado», con el mismo glow y el mismo color que el render.
`overlays.py` guarda solo la luz de ese neón, recortada a la zona donde aporta algo. En la web esa luz va encima de la
imagen con `mix-blend-mode: difference`, que la resta: un instante cada 3 segundos el neón baja a poco más de la mitad,
zumba y vuelve. El de ENTRADAS va desfasado para que no coincidan.

**La bola.** Se renderiza aparte solo su luz: todo lo demás apagado, 144 fotogramas de un giro de 30°. El gobo de los
puntos (`gobo12.png`) y las filas de teselas tienen simetría de 12, así que 30° de giro dejan la bola igual y el bucle
de 6 s cierra sin salto. Cada fotograma se resta de la imagen base y queda solo la luz de la bola, que se codifica en
VP9 y H.264 y se **suma** sobre la imagen con `mix-blend-mode: plus-lighter`.

**Accesibilidad y carga.** El póster del vídeo es su fotograma 0. Si el vídeo no carga o el usuario tiene activado
«reducir movimiento», se ve la imagen completa y quieta con los puntos de luz en su sitio.

## 7. En la web

- **Imagen codificada a mano** (`hero_encode.js`): AVIF calidad 88, WebP 90 y JPEG 90, a 1920/2560/3840 px en ordenador
  y 800/1200/1600 en móvil, servidos con `<picture>`. No pasa por `next/image` porque en Next 16 la calidad se recorta a
  75 por defecto y emborronaba la alfombra.
- **Pesos.** Imagen de ordenador: 252 KB a 1920 px. Bucle de la bola: 1,2 MB (ordenador) y 645 KB (móvil). Luz del neón:
  165 KB. Luz de ENTRADAS: 17 KB.
- **Datos generados.** `measures_to_ts.py` reescribe el bloque generado de `HERO_RIAD` en `brand.ts` (rutas, tamaños,
  cajas de los parpadeos y posición de cada punto). Los nombres llevan versión (`-v5-`) para que ninguna caché sirva
  la imagen vieja.
- **Las dos copias del sitio.** `to_web.py` copia los ficheros a `Z:/home/ddev/www/barullo` y a `C:/DEV/barullo`.
  Los cambios de código en `C:/DEV` se hicieron con ediciones puntuales (`web_patch5.py`) porque esa copia tiene además
  la traducción (i18n), que no se debía tocar.

## 8. Historia de iteraciones

| Versión | Qué cambió | Por qué |
|---|---|---|
| v1 (`riad.py`) | Primera escena, a ojo | Prototipo |
| v2–v3 | Escena medida, auditoría de solapes, encuadre panorámico, ajuste a la primera pantalla | El héroe se salía de la pantalla y había objetos tapándose |
| v4 | Alfombra plana en el suelo (antes ondulada y flotando), bola de espejos clásica elegida entre 6 opciones, arco abierto a una sala oscura, 0 px de solape | Revisión del usuario |
| v5 | Cabina profesional, altavoces en pareja, medalla sin vitrina, texturas nítidas, parpadeos y bola girando | Revisión del usuario, con Alerón como listón de calidad |
| v5 + arreglo | Alfombra sin velo gris | Último detalle señalado por el usuario |

Las opciones de lámparas y bolas que se enseñaron antes de decidir siguen en `lamparas.py`/`lamparas/` y
`bolas.py`/`bolas/`.

## 9. Problemas y cómo se resolvieron

| Problema | Causa | Solución |
|---|---|---|
| La alfombra parecía elevada y solapada | Era la alfombra voladora, ondulada | Plano en el suelo con 1 cm de grosor y flecos tumbados |
| La alfombra se veía borrosa | Textura de nudos a 2 px por nudo y relieve más fino que un píxel | Textura regenerada con sombreado suave y relieve al 35 % |
| Velo gris sobre la alfombra | *Sheen* (terciopelo) del material a 0,6, que con cámara rasante pinta una capa blanquecina | Sheen a 0,15. Se re-renderizó solo la zona de la alfombra y se empalmó en los pases con máscara difuminada: fuera de la máscara no cambió ningún píxel |
| Brillo raro junto a la puerta | La vitrina de cristal iluminada se leía como un panel y la medalla se veía de canto | Sin vitrina: la medalla real, de cara a la cámara, sobre un pie de latón |
| Altavoces desiguales | Uno más adelantado que el otro | Pareja simétrica buscada con `dj_place2.py` (la bola sube 20 cm para dejar sitio) |
| Reflejos fantasma de los faroles en la pared | Barniz demasiado pulido en el tadelakt | Rugosidad del barniz a 0,3 |
| Cycles «Out of memory» a mitad de render | La GPU integrada usa memoria del sistema, casi agotada | Baldosas en disco, sin datos persistentes, lanzamiento independiente por WMI |
| Pases de neón con ruido | Cycles no denoisea los pases de grupos de luz | Se guardan las guías del denoiser y se limpian en el compositor |
| Fotogramas de la bola con grano | 32 muestras sin denoise por fotograma | Mediana 3×3 fuera de la bola en la diferencia de cada fotograma |
| Blender 5 sin EXR multicapa en la salida ni nodo MixRGB | Cambios de API en 5.x | Nodo File Output en el compositor y nodo Mix de shaders en modo color |
| Turbopack fallaba sirviendo la copia `Z:` | Ruta de red de WSL | Se sirve la copia `C:/DEV` (puerto 3001) |

## 10. Verificación

- Auditoría de solapes: 0 px en ordenador y móvil.
- Cada render final revisado por zonas a resolución completa (cabina, puerta, alfombra, bola).
- Tras el empalme de la alfombra: diferencia 0 fuera de la máscara y 0,2 niveles de media en la transición.
- TypeScript sin errores nuevos.
- Playwright: el héroe cabe entero en 9 tamaños de pantalla (de 390×664 a 2560×1300).
- Chrome real del usuario: se sirven las imágenes v5, el vídeo avanza, los dos parpadeos tienen su animación y no hay
  errores de consola.

## 11. Cómo reproducirlo

```
cd bocetos/animaciones/riad
# render completo, desatendido (fijos, separación de luces, bucles, vídeos y recortes)
Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{CommandLine='cmd.exe /c "<ruta>\render5.cmd"'}
python rugfix.py      # solo si hay que rehacer el empalme de la alfombra
python to_web.py      # codifica, copia a las dos copias del sitio y reescribe brand.ts
python web_patch5.py  # cambios del componente, tipos y CSS (una sola vez; web_restore.py los deshace)
```

`render5.cmd` y varios scripts tienen rutas absolutas a la carpeta de trabajo donde se generaron. Antes de relanzar,
cambia la variable `R` del `.cmd` a la ruta de `bocetos/animaciones/riad`.

## 12. Dónde está cada cosa

| Qué | Dónde (en `bocetos/animaciones/riad/`) |
|---|---|
| Escena principal | `riad2.py` |
| Bola de espejos y opciones | `bolas.py` (y `lamparas.py`, que aporta el kit de piezas) |
| Separación de pases, parpadeos, vídeo | `comp.py`, `overlays.py`, `frames_to_video.py` |
| Colocación y auditoría | `place.py`, `dj_place2.py`, `rug_check.py`, `measures_*.json` |
| Texturas generadas | `kilim_tex.py`, `gobo_tex.py`, `rug_tex_crisp.py` (sale en `rugtex/`), `cdj_screen.png`, `jog_screen.png` |
| Paso a la web | `hero_encode.js`, `to_web.py`, `measures_to_ts.py`, `web_patch5.py`, `web_restore.py` |
| Masters, EXR multicapa, parches de la alfombra, bucles fuente | `renders/v5/` (214 MB) |

## 13. Estado

Todo está en local, en las dos copias del sitio. **No se ha subido al repositorio remoto ni publicado.** Falta decidir
cómo se suben el resto de cambios pendientes del repositorio y la traducción, que solo existe en `C:/DEV`. Los masters
de `renders/v5/` pesan 214 MB: conviene decidir si van al repositorio (con Git LFS) o se guardan aparte.
