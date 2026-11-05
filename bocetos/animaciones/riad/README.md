> Documento completo (inspiración, tecnologías, render, animación, web, problemas): [docs/hero-riad.md](../../../docs/hero-riad.md)

> **v5 (2026-10-26)**: cabina y equipo nuevos, altavoces en pareja, medalla sin vitrina, texturas nítidas, neones que parpadean y bola que gira. Pipeline y comandos en [README-v5.md](README-v5.md); los scripts de abajo siguen valiendo para la escena base.

# El riad (hero de la home)

Diorama 3D isométrico del mundo Barullo en estilo árabe, en el espíritu del garaje de Alerón Club. Es una esquina del
club con planta medida (sala de 7 × 7 m, abierta hacia la cámara) y cada zona en su sitio:

- **DJ:** cabina con tela persa contra la pared de pavés retroiluminada con el neón cúfico «barullo» (con
  separadores de latón); platos con jog, mezclador con faders, auriculares, aro de luz, bafles con rejilla y cajas de
  vinilos con las fotos de las noches como fundas.
- **Centro:** la alfombra «barullo» plana en el suelo, con flecos, y encima la bola de espejos (`bolas.py`, opción
  «clásica»). Una luz con gobó en su centro echa los puntos de luz por paredes, suelo y alfombra.
- **Pared del fondo:** zócalo de zellige (`zellige_col.png` y `zellige_h.png`), galería de tres fotos reales con
  marco de latón y un aplique de estrella a cada lado, el arco de herradura y la vitrina con la medalla esmaltada.
- **La puerta:** el arco está recortado en el muro. Detrás hay otra sala a oscuras, con su suelo y una pared que
  recibe la luz cálida de una lámpara que no se ve. Delante cuelga una cortina de cuentas ligera.
- **Salón:** tres pufs de cuero con la estrella cosida, bandeja de latón grabada, tetera y vasos de té.
- **Taquilla:** zellige, latón y el neón «ENTRADAS» en Anton.
- **Faroles marroquíes:** de latón calado con el girih de las medallas, los dos de pie (uno bajo junto al té y otro
  alto entre la taquilla y la puerta). El farol colgante se quitó: con la bola sobre la alfombra sólo cabía pegado a ella.

Las paredes siguen más allá de la sala (`wall_l`, `wall_r`) para que el encuadre panorámico de escritorio (2,4:1, el
de una pantalla de portátil bajo la cabecera) tenga pared a los lados y no negro.

## Medido, no a ojo

- `riad2.py -- audit=1` construye la escena sin renderizar, proyecta cada grupo a la cámara y lista lo que queda
  cortado por el borde (CROP) y los grupos que se tapan (OVER). También guarda en `measures_<tag>.json` la envolvente
  proyectada de cada objeto y el cuadrilátero de la alfombra.
- `rug_check.py measures_<tag>.json` dice qué parte de la alfombra tapa cada objeto. En el render final se ve al 100 %.
- `place.py` busca, con la misma proyección, dónde poner la alfombra (la mayor que no tapa nada, con aire alrededor),
  la bola (sobre el centro de la alfombra) y los faroles.

- `dj_place.py` recoloca el rincón del DJ con la misma idea: el bafle derecho pasa al final de la cabina (detrás le tapaba el pie), los dos bafles miden 1,3 m (con 1,5 el derecho tocaba la bola), el aro de luz queda sobre el muro de pavés y las cajas de discos delante del bafle izquierdo sin tocarlo. La galería sube a 1,95 m y la taquilla se adelanta 15 cm: la vitrina rozaba el tercer cuadro y el letrero.

Resultado medido en los dos encuadres finales: entre los 14 objetos (y la alfombra) el solape máximo es de 0 píxeles y nada queda a menos del 2 % del borde.

## Opciones de piezas

- `lamparas.py`: seis faroles de techo (estrella, calada, mosaico, fanous, mameluca, thurayya). Usa las texturas que
  genera `lamp_tex.py` (`calada.png`, `mameluca*.png`). Vistas en `lamparas/`.
- `bolas.py`: seis bolas para el centro (estrella espejo, clásica, dorada, estrella 3D, racimo, roja). Vistas en
  `bolas/`. La elegida fue la clásica plateada.

## Render (Blender 5.2, Cycles, `tools/blender-pipeline`)

```
L="wall_l=-2.9 wall_r=10.7 bolar=0.42 engine=cycles quality=final samples=640 thr=0.005 minspp=64"
blender -b --factory-startup --python riad2.py -- $L w=3840 h=1600 ortho=14.4 tgt=3.40,3.80,1.62 tag=desktop out=final4_desktop.png
blender -b --factory-startup --python riad2.py -- $L w=1600 h=1600 ortho=9.4 tgt=3.41,3.76,1.84 tag=movil out=final4_movil.png
python to_web.py
```

El render va por baldosas cacheadas en disco (`tile=1024`), sin datos persistentes: con poca memoria libre el
fotograma entero no cabía y Cycles se quedaba sin memoria. En la Radeon integrada el móvil tarda entre 17 y 30 min y el de
escritorio entre 43 y 56. Conviene lanzarlo como proceso aparte, no colgado de una sesión, para que sobreviva si esta se cae.

`to_web.py` guarda los JPEG maestros en `public/media/brand/hero-riad-v4-*.jpg` de las dos copias del sitio y ejecuta
`measures_to_ts.py`, que reescribe el bloque generado de `HERO_RIAD` en `brand.ts`. Así los puntos, el halo del neón y
los destellos de la web caen exactamente sobre la imagen. Si se cambia una imagen, hay que cambiarle el nombre
(`-v4-`): Next guarda en caché la versión optimizada por nombre de archivo.

`riad.py` es la primera versión, sin medir; se queda como referencia.
