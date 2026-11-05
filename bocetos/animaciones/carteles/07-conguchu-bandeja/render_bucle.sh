#!/usr/bin/env bash
# Bucle de 8 s del cartel «DJ Conguchu en bandeja» (Cycles CPU, ~1 min por fotograma a 1080x1920).
#   bash render_bucle.sh [muestras=16] [color=verde] [frames=1-240]
# Se puede cortar y relanzar: los fotogramas ya hechos se saltan (use_overwrite=False en bandeja.py).
set -e
W='C:/Users/Veintiuno/barullo-render/carteles/conguchu-bandeja'
WM=/mnt/c/Users/Veintiuno/barullo-render/carteles/conguchu-bandeja
S=${1:-16}; C=${2:-verde}; F=${3:-1-240}
B='/mnt/c/Program Files/Blender Foundation/Blender 5.2/blender.exe'
HERE='\\wsl.localhost\DDEV\home\ddev\www\barullo\bocetos\animaciones\carteles\07-conguchu-bandeja'
"$B" -b --factory-startup --python "$HERE\\bandeja.py" -- "$W" "$W/frames-$C" anim "$F" "$S" 100 "$C"
ffmpeg -y -framerate 30 -i "$WM/frames-$C/f%04d.png" -c:v libx264 -crf 16 -preset slow -pix_fmt yuv420p -movflags +faststart "$WM/story-$C.mp4"