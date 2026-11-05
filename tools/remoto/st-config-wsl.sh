#!/bin/bash
# Configura el Syncthing de WSL (PC principal) para compartir Barullo con el PC remoto.
# Uso (como ddev dentro de WSL):  bash st-config-wsl.sh <ID_DEL_REMOTO> [pausada|activa]
# "pausada" deja la carpeta configurada pero sin mover datos; "activa" la pone a sincronizar.
set -euo pipefail
PEER="$1"
ESTADO="${2:-pausada}"
DIR="$(cd "$(dirname "$0")" && pwd)"
CARPETA="/home/ddev/www/barullo"
REMOTO_IP="100.108.199.94"
ST_HOME="$HOME/.local/state/syncthing"
KEY=$(grep -oP '(?<=<apikey>)[^<]+' "$ST_HOME/config.xml")
API="http://127.0.0.1:8384/rest"
c() { curl -fsS -H "X-API-Key: $KEY" -H 'Content-Type: application/json' "$@"; }
MYID=$(c "$API/system/status" | grep -oP '"myID":\s*"\K[^"]+')
PAUSED=$([ "$ESTADO" = activa ] && echo false || echo true)

# Sin descubrimiento público, relés ni NAT: los dos PCs solo se hablan por Tailscale.
c -X PATCH "$API/config/options" -d '{"globalAnnounceEnabled":false,"localAnnounceEnabled":false,"relaysEnabled":false,"natEnabled":false,"urAccepted":-1,"crashReportingEnabled":false,"startBrowser":false}'
c -X PUT "$API/config/devices/$PEER" \
  -d "{\"deviceID\":\"$PEER\",\"name\":\"remoto (desktop-utm2p35)\",\"addresses\":[\"tcp://$REMOTO_IP:22000\"],\"autoAcceptFolders\":false}"

# El .stignore va antes que la carpeta, para que el primer escaneo ya lo respete.
cp "$DIR/syncthing-ignorar.txt" "$CARPETA/.stignore"

# Que git no vea los ficheros de control de Syncthing (solo en este clon; no toca .gitignore).
EXCL="$CARPETA/.git/info/exclude"
grep -q '^# syncthing' "$EXCL" 2>/dev/null || printf '%s\n' '# syncthing (tools/remoto)' '.stfolder' '.stignore' '.stversions/' >> "$EXCL"

# Papelera de 30 días: lo que se borre o sustituya desde el otro PC se guarda en .stversions.
c -X PUT "$API/config/folders/barullo" -d @- <<EOF
{"id":"barullo","label":"Barullo","path":"$CARPETA","type":"sendreceive","paused":$PAUSED,
 "fsWatcherEnabled":true,"fsWatcherDelayS":3,"rescanIntervalS":3600,
 "devices":[{"deviceID":"$MYID"},{"deviceID":"$PEER"}],
 "versioning":{"type":"trashcan","params":{"cleanoutDays":"30"},"cleanupIntervalS":3600}}
EOF
echo "WSL: carpeta barullo $ESTADO ($CARPETA), dispositivo remoto $PEER"

# Otras dos carpetas en el disco de Windows (/mnt/c). Ahí inotify no ve lo que escribe Windows, así que se repasan
# cada cierto tiempo en vez de vigilarlas.
#   carpeta <id> <etiqueta> <ruta> <repaso_s> <días_papelera>
carpeta() {
  [ -d "$3" ] || { echo "AVISO: no existe $3; me salto $1"; return; }
  c -X PUT "$API/config/folders/$1" -d @- <<EOF
{"id":"$1","label":"$2","path":"$3","type":"sendreceive","paused":$PAUSED,
 "fsWatcherEnabled":false,"rescanIntervalS":$4,"ignorePerms":true,
 "devices":[{"deviceID":"$MYID"},{"deviceID":"$PEER"}],
 "versioning":{"type":"trashcan","params":{"cleanoutDays":"$5"},"cleanupIntervalS":3600}}
EOF
  echo "WSL: carpeta $1 $ESTADO ($3)"
}
# Memoria de Claude de este proyecto: los dos Claude comparten lo que aprenden.
carpeta claude-memoria "Memoria de Claude" "/mnt/c/Users/Veintiuno/.claude/projects/Z--home-ddev-www-barullo/memory" 30 30
# Renders pesados (fuera del repo): los del remoto llegan aquí y al revés.
carpeta barullo-render "barullo-render" "/mnt/c/Users/Veintiuno/barullo-render" 300 14
