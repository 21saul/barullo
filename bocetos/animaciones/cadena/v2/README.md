# Cadena v2 (hero de la home)

La v1 (carpeta de arriba) era la figura entera en 3D y no se parecía a la propuesta aprobada. La v2 anima la propia
propuesta 03: la foto de referencia en rojos y negros Barullo, con la placa «barullo» en pavé de rubíes.

Orden:

1. `python recolor.py ref.png rec.png`: pasa los rosas a rojos conservando el modelado del pelo del abrigo (la
   propuesta lo aplastaba a un solo tono) con un peso suave en los bordes de las manos.
2. `python belly.py rec.png base.png`: rellena donde estaban la placa FTCU y los tacones. La tripa sale de la
   piel real de alrededor con sombreado cilíndrico y ombligo, el abrigo estirando el pelo de al lado y la cinturilla
   fila a fila.
3. `blender -b --factory-startup --python placa.py -- out=<dir> frames=0-191`: la placa en 3D con
   `tools/blender-pipeline`. Pavé en rejilla hexagonal, bisel de plata, fondo transparente y giro periódico. Guarda las
   anillas en pantalla en `lugs.json`. Unos 7 s por fotograma.
4. `python comp2.py base.png <plate_dir> <frames_dir> [a b]`: gradúa la placa a rubí (`grade.py`) y la cuelga de la
   cadena de la foto con eslabones recortados de ella misma y anillas. Añade el titilar del hielo, un barrido de luz,
   destellos, sombra sobre la tripa, humo, zoom con respiración y la versión 21:9 con laterales extendidos.
5. `node encode2.mjs <frames_dir>`: acabado (`colgante/lift.py`) y webm/mp4 de 2,4 MB como mucho en `public/media/brand`.

Todo el movimiento es periódico en 192 fotogramas (8 s a 24 fps): el bucle no tiene costura.
