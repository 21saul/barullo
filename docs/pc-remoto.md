# PC remoto de render y carpeta compartida

Barullo se trabaja en dos ordenadores a la vez. Sus copias del proyecto se mantienen iguales con
**Syncthing**, a través de **Tailscale**. Se montó el 2026-11-04.

| | PC principal (este repo) | PC remoto |
|---|---|---|
| Nombre Tailscale | desktop-arhjffe, 100.103.224.115 | desktop-utm2p35, 100.108.199.94 |
| Barullo | `/home/ddev/www/barullo` en WSL (`Z:` desde Windows) | `D:\Barullo` |
| Syncthing | Servicio de systemd `syncthing@ddev` en la distro DDEV | Tarea programada «Barullo Syncthing» (al iniciar sesión) |
| Panel de Syncthing | <http://127.0.0.1:8384> | <http://127.0.0.1:8384> (en el remoto) |
| GPU | Radeon integrada | AMD Radeon RX 6500 XT, 4 GB (HIP) |

Los dos PCs están en la cuenta de Tailscale `alvarezsaulmonzon21@gmail.com`. Desde el principal se entra al
remoto con `ssh remoto` (usuario `danib`, clave `~/.ssh/id_ed25519`, shell PowerShell 5.1).

## El remoto es el ordenador de otra persona

- **Su C: está lleno** (~0,1 GB libres). Todo lo nuestro va en `D:\Barullo` y `D:\BarulloApps`, y Blender se lanza con
  `D:\BarulloApps\blender.cmd`, que manda sus temporales a `D:\BarulloApps\Temp`.
- **Solo se añade, no se borra ni se cambia nada suyo.** Cada cambio queda apuntado en `D:\BarulloApps\cambios.txt`.
  Antes de instalar se exportó su firewall a `D:\BarulloApps\backups\firewall-antes-*.wfw`.
- **Para deshacerlo**: `tools/remoto/remoto-deshacer.ps1` quita la tarea y la regla de firewall y para Syncthing. No
  borra carpetas.
- Si se usa su GPU, él puede estar usando el PC (Parsec incluido): mejor renders largos cuando no lo esté usando.

## Qué se sincroniza

Todo Barullo menos lo que pone `tools/remoto/syncthing-ignorar.txt`:

- **`node_modules`, `.next`, `__pycache__`, `*.tsbuildinfo`**: cada PC genera los suyos (`npm install`, `next build`).
- **`.git`**: el historial vive solo en el PC principal. Si dos PCs tocaran `.git` a la vez se podría corromper, así
  que los commits se hacen desde aquí.

Ese fichero es la fuente. Si se cambia, hay que volver a ejecutar `st-config-wsl.sh` y `st-config-remoto.ps1`, que lo
copian al `.stignore` de cada lado; el `.stignore` no viaja.

Los cambios llegan al otro PC en segundos: en la prueba de ida y vuelta del 2026-11-04, un fichero tardó unos 6 s en
cada sentido. La primera copia, de 1,85 GB y 2.030 ficheros, tardó unos 3 minutos. **Red de seguridad**: lo que se borra o se sustituye desde el otro PC se
guarda 30 días en `.stversions/` dentro de la carpeta, en los dos lados. Si dos personas editan el mismo fichero a la
vez, aparece un `*.sync-conflict-*` junto al original: hay que mirarlo y quedarse con lo bueno.

**Mayúsculas**: Windows no distingue `a.png` de `A.png`. En `bocetos/disenos/logo/medalla-puas/` existen las dos;
al remoto solo llega `A.png`, que es la que usan `carpet.py` y la galería. Por eso Syncthing muestra siempre «1
fichero sin sincronizar» en el remoto: es esa `a.png`, que nadie usa. No pongas en el repo nombres que solo se
diferencien en mayúsculas.

Además de Barullo se sincronizan otras dos carpetas:

| Carpeta | PC principal | PC remoto | Detalle |
|---|---|---|---|
| `barullo-render` | `C:/Users/Veintiuno/barullo-render` | `D:\barullo-render` | Renders pesados, unos 35 GB. Se revisa cada 5 min y la papelera guarda 14 días |
| `claude-memoria` | `~\.claude\projects\Z--home-ddev-www-barullo\memory` | `D:\BarulloApps\claude\memoria`, enlazada desde `~\.claude\projects\D--Barullo\memory` | La memoria de los dos Claude es una sola. Se revisa cada 30 s |

En el principal, esas dos carpetas están en el disco de Windows, y Syncthing, que corre en WSL, no recibe avisos de
lo que cambia allí: por eso se revisan cada cierto tiempo y no al instante.

Lo que **no** se sincroniza es `C:/DEV/barullo` (la copia que usa el servidor de desarrollo en el principal).

**Rutas en scripts**: unos 60 scripts antiguos llevan escritas a mano rutas del principal (`/home/ddev/...`, `Z:/...`,
`C:/Users/Veintiuno/barullo-render`). En el remoto hay que adaptarlas. En scripts nuevos usa rutas relativas al
propio script, o `barullo_pipeline.paths` (`REPO`, `RENDER`, `HDRI`), que resuelve la ruta correcta en cada PC.

## El Claude del remoto trabaja como el del principal

`remoto-claude.ps1` y `remoto-mcp.ps1` le dejan lo mismo que hay aquí:

- **Skills**: las del proyecto llegan con el repo. Las de usuario del principal (20) están copiadas en
  `D:\BarulloApps\claude\skills` y enlazadas en `~\.claude\skills`. Para actualizarlas, vuelve a hacer el paquete
  (ver «Scripts») y relanza `remoto-claude.ps1`.
- **Instrucciones**: el `CLAUDE.md` del proyecto llega con el repo, y el de usuario del principal se copió en
  `~\.claude\CLAUDE.md`.
- **Memoria**: compartida en vivo (tabla de arriba).
- **Python 3.12** en `D:\BarulloApps\python`, primero en el PATH del usuario, con numpy, Pillow, scipy, OpenCV,
  shapely, scikit-image, fontTools y graphify. Su caché de pip está en D:.
- **MCP**: `blender` (servidor en `D:\BarulloApps\uv\bin`; el complemento está activado en el Blender portable: en
  Blender, panel N > BlenderMCP > «Connect to Claude») y `vectorcraft` (portable, en `D:\BarulloApps\vectorcraft`).
  Además conserva sus propios MCP (FilmCraft, EffectCraft).
- **Plugin de Figma** instalado. Hay que autorizarlo la primera vez que se use.
- **npm**: dependencias instaladas en `D:\Barullo`, `remotion` y `remotion-bg`, con la caché en D:.
- **Fuentes**: las dos de usuario del principal (Returns, Ubuntu Mono), registradas desde `D:\BarulloApps\fuentes`.
  Las demás ya estaban: son de Windows o del repo.
- **Su `settings.json` de Claude no se tocó**: ya tenía Opus con esfuerzo alto.
- **No se puede hacer desde aquí**: la extensión Claude in Chrome se instala a mano en su Chrome, con sesión
  iniciada en Claude.

Antes de la primera sincronización se guardó una copia completa del repo, con `.git`, en
`~/backups/barullo-antes-de-sincronizar-20261104.tar`, dentro de WSL.

## Renders en el remoto

```powershell
# Desde el PC principal (las escenas y scripts ya están en D:\Barullo gracias a la sincronización)
ssh remoto 'D:\BarulloApps\blender.cmd -b --factory-startup --python D:\Barullo\bocetos\animaciones\<pieza>\escena.py -- clave=valor'
```

- Blender 5.2.2 portable, la misma versión que en el principal, con su configuración dentro de su carpeta
  (`portable/`).
- Las comillas se pierden al pasar por PowerShell → ssh → PowerShell. Para órdenes complicadas, usa
  `powershell -NoProfile -EncodedCommand <base64 UTF-16LE>` o copia un script con `scp` y ejecútalo con `-File`.
- Los procesos lanzados por ssh mueren al cerrar la sesión. Para renders largos, lánzalos desacoplados, como en el
  PC principal (ver `CLAUDE.md`, «Este PC»).
- **Reinicios del controlador (TDR) y memoria de vídeo**: su RX 6500 XT (4 GB) también genera la pantalla y la
  comparte con sus programas. El 2026-11-04 tenía 3,61 GB ocupados durante un render: Blender 1,77 GB, Insta360 Studio
  0,81 GB, Chrome 0,42 GB y el escritorio (dwm) 0,40 GB.
  - Cuando Blender sube una escena pesada (el césped del cartel Prado) no cabe. La GPU se atasca y Windows reinicia
    su controlador (evento 4101 en el registro del sistema), sobre todo al arrancar cada bloque.
  - Cycles lo informa como `Out of memory in hipStreamCreateWithFlags`.
  - Antes de un render largo, pide que se cierren Insta360 Studio y Chrome en el remoto. Son programas de su dueño:
    no se cierran sin preguntar.
  - Mira la VRAM con `Get-Counter '\GPU Process Memory(*)\Dedicated Usage'`.
  - Trocear más (`tile=256`) da el mismo resultado, pero no lo arregló.
  - Lo que funciona en la propia cola:
    - Bloques cortos: 8 fotogramas por Blender. Con 20, la VRAM crecía y desbordaba hacia el fotograma 10.
    - Antes de arrancar cada Blender, esperar ~20 s a que el controlador libere la memoria del anterior y a que haya
      ≥ 2 GB libres. Ver `render_prado_remoto.ps1`.
  - Subir `TdrDelay` es un cambio de sistema en su PC que exige reiniciar: solo con permiso del usuario.
- **Fotogramas que su GPU no puede hacer** (cartel Prado, 2026-11-04): el principio y el final del bucle, donde las
  figuras aparecen y desaparecen.
  - La GPU se cuelga unos 20 s después de empezar a subir la escena, siempre, y Windows reinicia su controlador.
  - No se arregló ocultando las figuras ni con escala mínima, trozos de 256 px o bloques más cortos. La iGPU del PC
    principal sí puede con ellos.
  - Si una escena nueva da este cuelgue en fotogramas concretos, reparte: el remoto hace los que van bien y el
    principal el resto. No insistas con pruebas en su PC: cada fallo reinicia su controlador.
  - Varios reinicios seguidos dejaron el controlador sin renderizar nada hasta reiniciar el PC (el 04-11, siete en
    13 minutos). Por eso `render_prado_remoto.ps1` se para sola tras 2 bloques vacíos seguidos.
- **CPU del remoto como alternativa**: con `BARULLO_DEVICE=CPU`, `barullo_pipeline` renderiza con la CPU (Ryzen 5 2600,
  ~3,4 min por fotograma del cartel Prado, como la iGPU del principal). Lánzala con prioridad baja para que su dueño
  pueda usar el PC.
  - **Ojo**: CPU y GPU no dan el mismo pelo. Cycles en CPU siempre usa Embree, y las curvas `RIBBONS` salen con otro
    reparto de briznas.
  - Nunca mezcles CPU y GPU dentro de una misma secuencia (ni entre una capa y sus nombres, si los nombres van
    recortados por el pelo). Reparte por secuencias enteras.
- **Colas largas**: patrón de `bocetos/animaciones/carteles/08-fantastica-prado/` (`render_prado_remoto.ps1` y
  `vigia_prado_remoto.ps1 -Bucle`, lanzados con `Win32_Process Create` para que no mueran al cerrar ssh). No se
  instalan tareas que arranquen con Windows (el modo automático lo deniega como persistencia), así que tras un
  reinicio del remoto el vigía se relanza a mano.
- **El mismo fotograma renderizado en los dos PCs** sale idéntico salvo los pelos más finos (redondeo distinto de
  cada GPU), con una diferencia menor que la que hay entre dos fotogramas seguidos. Se puede repartir una secuencia
  entre los dos PCs.
- `tools/remoto/blender-gpu-prueba.py` dice qué GPU ve Cycles y cronometra un render corto. El 2026-11-04 vio la
  RX 6500 XT por HIP: la escena por defecto a 1280×720 con 128 muestras tardó 10 s. 4 GB de VRAM pueden quedarse
  cortos para escenas pesadas como el riad: pruébalo antes del render largo.

## Scripts (`tools/remoto/`)

| Script | Dónde corre | Qué hace |
|---|---|---|
| `remoto-instalar.ps1` | Remoto, como administrador | Blender portable, Syncthing, regla de firewall solo para Tailscale y tarea programada. Idempotente; se para si algo no cuadra |
| `remoto-claude.ps1` | Remoto, como administrador | Python (uv), skills de usuario, `CLAUDE.md` de usuario, memoria compartida, fuentes, VectorCraft y caché de npm. Necesita `D:\BarulloApps\Descargas\paquete-claude.tar` |
| `remoto-mcp.ps1` | Remoto | MCP de Blender (servidor y complemento) y de VectorCraft, y plugin de Figma. Necesita `D:\BarulloApps\Descargas\blender_mcp_addon.py` |
| `remoto-deshacer.ps1` | Remoto, como administrador | Quita tarea, regla de firewall, entrada del PATH, uniones, MCP, plugin y fuentes, y para Syncthing. No borra carpetas |
| `wsl-syncthing-instalar.sh` | WSL, como root | Syncthing como servicio de systemd y límite de inotify |
| `st-config-wsl.sh` / `st-config-remoto.ps1` | Cada lado | Emparejado, opciones (sin descubrimiento público ni relés), `.stignore` y carpeta con papelera de 30 días |
| `syncthing-ignorar.txt` | — | Qué no se sincroniza |

El paquete para `remoto-claude.ps1` se hace en el principal: copia con `robocopy` (que sigue las uniones) cada skill
de `~\.claude\skills` salvo `synced` y `find-skills` a `paquete\skills`, las fuentes de usuario a `paquete\fuentes`,
VectorCraft a `paquete\vectorcraft` y `~\.claude\CLAUDE.md` como `paquete\CLAUDE-usuario.md`. Después
`tar -cf paquete-claude.tar -C paquete .` y `scp` a `D:\BarulloApps\Descargas`.

Para ejecutar los `.ps1` en el remoto, cópialos con `scp` a `D:\BarulloApps\scripts`. Su PowerShell 5.1 los quiere en
UTF-8 **con BOM**; sin él, los acentos rompen el análisis del script.
