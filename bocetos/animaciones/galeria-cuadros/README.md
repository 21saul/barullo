# «Los cuadros»: héroe de /galeria y viaje de cámara desde la home (27-10-2026)

La pared de fotos del riad vista desde la cabina, los tres marcos de latón en escorzo hacia el arco, con los apliques
encendidos y el zellige debajo (encuadre G2 de `tests_galeria.cmd`; G1 era la pared de frente, más sobria, y G3 un
contrapicado que enseñaba el techo negro del diorama). El punto «Galería» de la home son esos cuadros. Método, trampas
y la parte web en `docs/agenda.md`.

| Fichero | Qué hace |
|---|---|
| `tests_galeria.cmd` | Las pruebas de encuadre de este héroe y del arco (640×360, 24 muestras) |
| `render_galeria.cmd` | Fijos 16:9 (3200×1800) y 4:5 (1080×1350) a 512 muestras con `comp.py`, y los dos viajes a calidad máxima (150 fotogramas, 60 fps, sin desenfoque, 1920×800 y 1080×1350, 96 muestras). Resumible |
| `renders/` | Másteres |

`../render_next_all.cmd` lo lanza cuando acaban los viajes de El club, y detrás el arco. Exportar:
`python ../agenda-cabina/to_web.py <dir de render> galeria` (perfil `galeria`: `galeria-v1-*`, `riad-travel-galeria-*`,
bloque `<galeria:generated>` de `GALERIA_CUADROS`, interruptor `GALERIA_TRAVEL_READY`).

Encuadres: apaisado `lens=28 campos=0.9,4.6,1.4 camtgt=3.2,7.0,1.8 shifty=0.03 backlight=2.0`; vertical
`lens=26 fit=v campos=1.6,4.4,1.5 camtgt=2.6,7.0,1.9 shifty=0.02` (los dos marcos grandes llenan el 4:5, el zellige
abajo para el título).

## Actualización (27-10, noche): encuadre G4b

El G2 miraba la pared de fotos hacia el arco, y el arco es el héroe de propón. El G4b la mira desde el lado del arco
hacia el pavés: las dos fotos grandes en escorzo, la pequeña, los apliques y el zócalo de zellige, con el brillo
violeta del pavés al fondo y sin arco ni neón; la cámara va nivelada y el encuadre sube por desplazamiento de lente
(`shifty`), así que los marcos quedan rectos. Apaisado `lens=28 campos=4.6,5.0,1.5 camtgt=2.0,7.0,1.5 shifty=0.12`,
vertical `lens=24 fit=v campos=4.1,5.5,1.45 camtgt=2.45,7.0,1.45 shifty=0.08` (pruebas g4, g4b, gm1–gm3 en
`../entradas-taquilla/tests_vistas*.cmd`). `render_galeria.cmd` admite `stills`; salidas en
`C:/Users/Veintiuno/barullo-render/riad/galeria`.

## Hecho (30-10-2026)

Fijos publicados el 28-10 (sin parpadeo: el neón no sale en el encuadre y su rebote hacía latir toda la foto) y viajes
a calidad máxima publicados el 30-10 a las 15:54 (`GALERIA_TRAVEL_READY`, clips `riad-travel-galeria-*-v2`). Uniones:
último fotograma contra el fijo 1,24 (apaisado) y 1,12 (vertical). Salidas en `C:/Users/Veintiuno/barullo-render/riad/galeria`.

