# Cartel «Prado» · Sala Fantástica · jueves 19-11-2026

Flyer animado (story 1080×1920 y feed 1080×1350, bucle de 10 s a 60 fps, Cycles): prado de césped visto desde arriba
con el logo y los DJs en letras de perla infladas, chapas de Barullo, flores, espejo, nubes y mariposas.
Proceso completo en `docs/cartel-fantastica.md` (pendiente) y en la memoria de la sesión del 03-11-2026.

## Ficheros
- `prado.py`: la escena definitiva (= `prado_v3.py`). `prado_v1.py` (look inicial) y `prado_v2.py` (look nuevo sin
  elementos extra) se guardan por si hay que volver atrás.
- `render_prado.cmd` + `vigia_prado.cmd`: cola reanudable (bloques de 20 fotogramas, Blender nuevo por bloque) y vigía.
  Lanzar por WMI (`Invoke-CimMethod Win32_Process Create`). Salida en `C:/Users/Veintiuno/barullo-render/carteles/fantastica-prado/`.
  `render_prado_v1.cmd`: la cola de 32 muestras del primer intento.
- `v2_test.cmd` / `v3_test.cmd <sufijo> "args"`: un fotograma por CPU sin parar la cola (`--background`, no `-b`).
  Los argumentos van entre comillas: `cmd` parte los `=` sueltos.
- `still_cpu_330.cmd`, `vista_previa_comp.py`: fijo por CPU y composición de la capa 2D sin Remotion (vista previa).
- `render_prado.sh`, `fantastica.json`: montaje Remotion (`remotion/src/carteles/Prado.tsx`).

## Argumentos útiles de prado.py (v3)
`sky=0.12` (fuerza del cielo físico; 1,0 quema), `sun=4.5`, `fill=0` (relleno de estudio, apagado), `wrinkle=0.28`
(pliegues de la perla), `patch=1.6 dry=0.55` (manchas y puntas secas del césped), `glow=0.30`, `contrast=8`,
`mirrorw=0.35` (hierba bajo espejo y chapas), `clusters=40`, `hedge=1` (logo de seto, descartado),
`closeup=<objeto> cdist= clens=` (fichas de detalle), `border=x0,y0,x1,y1 cropborder=0|1`, `audit=1`.

## Trampas aprendidas (Blender 5.2)
- El cielo Nishita se llama `MULTIPLE_SCATTERING`; `dust_density` es `aerosol_density`. No hay looks de contraste
  (ni para AgX): el contraste va como nodo en el compositor.
- Ruido 4D: poner `noise_dimensions` antes de tocar la entrada `W`.
- Pelo: en modo simple manda `hair_length`; `roughness_2` desplaza en metros (0,04 en un musgo de 3 mm = bola de pelo);
  la longitud escala con el objeto (construir la malla ya en metros).
- Seeds de NumPy no admiten negativos.
