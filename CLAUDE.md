# Barullo: guía para agentes

@AGENTS.md

## Animaciones, héroes y renders 3D

Aquí se han hecho varias piezas en Blender (la alfombra voladora, el colgante, la cadena, el riad de la home...). Cada
una tiene su carpeta en `bocetos/animaciones/` con scripts y README. Úsalas para no tropezar dos veces en lo mismo,
**no como molde**: cada pieza nueva merece su propia idea, su propia cámara y su propio lenguaje. El caso más
documentado es `docs/hero-riad.md`; léelo para ver el proceso de principio a fin, no para repetirlo.

### Espíritu

- **Busca una idea con alma antes que una técnica.** Las mejores piezas salen del universo de Barullo (sus noches, su
  gente, su neón, sus rojos, sus fotos reales en `public/media/fotos`, sus diseños en `bocetos/disenos/`), y luego se
  llevan a donde la idea pida: estilos, épocas o formatos que todavía no se hayan probado aquí.
- **Atrévete con propuestas distintas.** Si dudas entre caminos, prueba varios en pequeño y enséñalos (un Artifact con
  renders rápidos funciona muy bien) para que el usuario elija antes del render caro.
- **Exige calidad de estudio**: mira el resultado a resolución completa, por zonas, y pregúntate qué lo separaría de
  una pieza profesional. Esa pregunta ha dado más mejoras que cualquier ajuste fijo.
- **Publicar es decisión del usuario.** No hagas commit ni push sin que lo pida.

### Lo que ha funcionado (úsalo si encaja)

- **Construir la escena entera en Python** con Blender en modo batch
  (`blender -b --factory-startup --python escena.py -- clave=valor`), con argumentos para todo lo ajustable. Así se
  itera rápido y cada versión es reproducible. Pipeline común en `tools/blender-pipeline`.
- **Skills útiles**: `blender-pro-workflow` (orden de trabajo), `blender-modeling`, `blender-lighting`,
  `blender-cameras`, `blender-animation`, `animation-principles`; `artifact-design` para enseñar opciones;
  `claude-in-chrome` para ver el resultado en el navegador real del usuario.
- **Medir en vez de estimar** cuando hay muchas piezas: proyectar cada objeto a la cámara y buscar posiciones con un
  script evita solapes y recortes que a ojo se escapan (ver `riad2.py audit=1`, `place.py`).
- **Texturas propias generadas por código** (NumPy/Pillow, dibujadas a 4× y reducidas): nítidas a cualquier tamaño.
  Estirar la textura de otra pieza siempre se notó.
- **Vida sin vídeo pesado**: separar por *light groups* de Cycles lo que se enciende o se mueve y montarlo en la web por
  capas (luz restada o sumada, bucles cortos solo de esa luz). Pesa poco y la imagen base queda perfecta. No es la única
  forma: un vídeo, Remotion, CSS o Three.js pueden ser mejor elección según la pieza.
- **Arreglar una zona sin repetir todo el render**: render con `border=... cropborder=0` y empalme en los pases
  (`comp.py patch= mask=`, misma semilla, máscara difuminada).

### Trampas conocidas

- **Telas vistas en rasante**: el sheen alto (≥ 0,2) pinta un velo gris y lava la textura.
- **Cristal iluminado en piezas pequeñas** se lee como un panel brillante.
- **Barniz muy pulido en paredes** refleja las lámparas como fantasmas.
- **Color**: Khronos PBR Neutral respeta los rojos de marca; AgX los lleva a rosa. El filtro de píxel por defecto
  (1,5) ablanda; 1,25 queda más nítido.
- **Blender 5.2**: la salida de escena no tiene EXR multicapa (usa el nodo File Output del compositor), no existe
  `CompositorNodeMixRGB` (usa `ShaderNodeMix` en modo RGBA) y Cycles no denoisea los pases de light groups (guarda las
  guías y usa el nodo Denoise).

### Este PC (Radeon integrada, 15 GB de RAM)

- Los renders largos dan «Out of memory» y mueren si se cae la sesión. Usa baldosas (`use_auto_tile`, 1024) sin datos
  persistentes y lanza un `.cmd` reanudable como proceso independiente:
  `Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{CommandLine='cmd.exe /c "<ruta>.cmd"'}`.
- El log de Blender redirigido no se escribe hasta el final: sigue el progreso con un fichero de estado, los
  fotogramas escritos o el uso de GPU del proceso. Comprueba la memoria libre antes de lanzar.

### Llevarlo a la web

- Si es un héroe, que se vea entero al entrar en cualquier pantalla (el Chrome habitual del usuario mide unos
  1600×762), y compruébalo en su navegador real además de con Playwright.
- `next/image` en Next 16 recorta la calidad a 75: para imágenes de héroe, codifica a mano (sharp: AVIF/WebP/JPEG a
  varios anchos en `<picture>`).
- Versiona los nombres de los ficheros (`-v2-`, `-v3-`...) para que ninguna caché sirva la versión vieja.
- Hay dos copias del sitio: `Z:/home/ddev/www/barullo` (repo) y `C:/DEV/barullo` (la que sirve el dev server en el
  puerto 3001; Turbopack falla con la ruta de red de `Z:`). `C:/DEV` tiene i18n propio: ediciones puntuales, nunca
  sobrescribas ficheros enteros.
- Guarda scripts y masters en `bocetos/animaciones/<nombre>/` (nunca solo en la carpeta temporal de la sesión) y deja
  un documento de la pieza en `docs/` para el siguiente.

### Segundo PC (render y trabajo en paralelo)

Barullo se sincroniza en vivo (Syncthing por Tailscale, segundos de retraso) entre este repo y `D:\Barullo` en el PC
remoto desktop-utm2p35 (RX 6500 XT, 4 GB), al que se entra con `ssh remoto`. Todo está en `docs/pc-remoto.md`.

- **Git solo en el PC principal**: `.git` no se sincroniza (tampoco `node_modules` ni `.next`).
- **El remoto es el ordenador de otra persona y su C: está lleno**: todo va en `D:\Barullo` y `D:\BarulloApps`, solo
  se añade y nunca se borra ni se cambia nada suyo. Blender se lanza con `D:\BarulloApps\blender.cmd`.
- **Si los dos editan el mismo fichero a la vez**, sale un `*.sync-conflict-*`. Lo borrado o sustituido desde el otro
  PC se guarda 30 días en `.stversions/`.
- **También se sincronizan `barullo-render` y la memoria de Claude**: los dos Claude comparten memoria, así que en ella
  escribe «PC principal» o «PC remoto», nunca «este PC». El remoto tiene las mismas skills, MCP (Blender, VectorCraft),
  plugin de Figma y Python con numpy y Pillow.
- **Rutas en scripts nuevos**: relativas al script, o con `barullo_pipeline.paths` (`REPO`, `RENDER`, `HDRI`), para que
  funcionen en los dos PCs.
