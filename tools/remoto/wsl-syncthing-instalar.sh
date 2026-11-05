#!/bin/bash
# Instala Syncthing en la distro WSL "DDEV" del PC principal como servicio de systemd (usuario ddev).
# Corre dentro de WSL, que ve Barullo en ext4 nativo: rápido y con avisos de cambios al instante
# (desde Windows, \\wsl.localhost es lentísimo y no avisa de cambios).
#
# Uso (desde Windows):
#   wsl -d DDEV -u root --cd / -- bash /home/ddev/www/barullo/tools/remoto/wsl-syncthing-instalar.sh [version] [usuario]
# Es idempotente. Para quitarlo: systemctl disable --now syncthing@ddev; rm /usr/local/bin/syncthing
#   /etc/systemd/system/syncthing@.service /etc/sysctl.d/90-syncthing-inotify.conf
set -euo pipefail
VER="${1:-v2.1.7}"
USR="${2:-ddev}"
BASE="https://github.com/syncthing/syncthing/releases/download/$VER"
NOMBRE="syncthing-linux-amd64-$VER"
ST_HOME="/home/$USR/.local/state/syncthing"

if ! /usr/local/bin/syncthing --version 2>/dev/null | grep -q " $VER "; then
  T=$(mktemp -d)
  trap 'rm -rf "$T"' EXIT
  curl -fsSL -o "$T/$NOMBRE.tar.gz" "$BASE/$NOMBRE.tar.gz"
  curl -fsSL -o "$T/sha256sum.txt.asc" "$BASE/sha256sum.txt.asc"
  (cd "$T" && grep " $NOMBRE.tar.gz\$" sha256sum.txt.asc | sha256sum -c -)
  tar -xzf "$T/$NOMBRE.tar.gz" -C "$T"
  systemctl stop "syncthing@$USR" 2>/dev/null || true
  install -m 0755 "$T/$NOMBRE/syncthing" /usr/local/bin/syncthing
  # Unidad de systemd que trae el propio paquete, apuntando a /usr/local/bin y a nuestro --home.
  sed -E -e 's#/usr/bin/syncthing#/usr/local/bin/syncthing#' \
         -e "s#^(ExecStart=.*)\$#\\1 --home=/home/%i/.local/state/syncthing#" \
    "$T/$NOMBRE/etc/linux-systemd/system/syncthing@.service" > /etc/systemd/system/syncthing@.service
fi
/usr/local/bin/syncthing --version
grep ExecStart /etc/systemd/system/syncthing@.service

# Barullo y los node_modules de otros proyectos superan el límite por defecto de inotify.
echo 'fs.inotify.max_user_watches=524288' > /etc/sysctl.d/90-syncthing-inotify.conf
sysctl -q -p /etc/sysctl.d/90-syncthing-inotify.conf
echo "inotify max_user_watches: $(cat /proc/sys/fs/inotify/max_user_watches)"

if [ ! -f "$ST_HOME/config.xml" ]; then
  runuser -u "$USR" -- env STNODEFAULTFOLDER=1 /usr/local/bin/syncthing generate --home="$ST_HOME"
fi

systemctl daemon-reload
systemctl enable --now "syncthing@$USR"

ID=""
for _ in $(seq 1 60); do
  KEY=$(grep -oP '(?<=<apikey>)[^<]+' "$ST_HOME/config.xml" || true)
  ID=$(curl -fsS -H "X-API-Key: $KEY" http://127.0.0.1:8384/rest/system/status 2>/dev/null \
       | grep -oP '"myID":\s*"\K[^"]+' || true)
  [ -n "$ID" ] && break
  sleep 1
done
[ -n "$ID" ] || { echo "Syncthing no responde en 127.0.0.1:8384"; systemctl status "syncthing@$USR" --no-pager; exit 1; }
echo "DEVICE_ID=$ID"
