#!/bin/bash
# Montaje Remotion del cartel «Prado» (desde WSL: bash -ic, que carga nvm). Necesita las secuencias de Blender en
# /mnt/c/Users/Veintiuno/barullo-render/carteles/fantastica-prado/{story,feed}_{world,names}.
#   bash render_prado.sh still <Prado-Story|Prado-Feed> <frame> <out.png> [props.json]
#   bash render_prado.sh video <Prado-Story|Prado-Feed> <out.mp4> [props.json]
# Arranca el servidor de assets (puerto 8765, raíz barullo-render/carteles) si no está. Los props cambian los textos
# (sala, horario, line-up extra) y las carpetas de frames; sin props, los de Root.tsx (fantastica.json tiene los finales).
set -e
R=/mnt/c/Users/Veintiuno/barullo-render/carteles
cd /home/ddev/www/barullo/remotion
curl -sf -o /dev/null http://127.0.0.1:8765/fantastica-prado/sketch/ || { nohup python3 ../bocetos/animaciones/carteles/comun/serve.py $R 8765 >/dev/null 2>&1 & sleep 2; }
MODE=$1; COMP=$2
case $MODE in
  still) FRAME=$3; OUT=$4; PROPS=${5:-}
    npx remotion still src/carteles/index.ts "$COMP" "$OUT" ${PROPS:+--props="$PROPS"} --frame="$FRAME" --public-dir="$R/public" --log=error ;;
  video) OUT=$3; PROPS=${4:-}
    npx remotion render src/carteles/index.ts "$COMP" "$OUT" ${PROPS:+--props="$PROPS"} --public-dir="$R/public" \
      --codec=h264 --crf=16 --pixel-format=yuv420p --concurrency=${CONC:-2} --log=error ;;
  *) echo "modo: still|video"; exit 1 ;;
esac
echo "OK $OUT"
