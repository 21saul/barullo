<#
  Configura el Syncthing del PC remoto para compartir D:\Barullo con el PC principal.
  Solo toca la configuración de nuestro Syncthing (D:\BarulloApps\Syncthing\home) y D:\Barullo\.stignore.
  Uso (en el remoto):  powershell -NoProfile -ExecutionPolicy Bypass -File st-config-remoto.ps1 -Peer <ID_DEL_PRINCIPAL> [-Activa]
  Sin -Activa la carpeta queda configurada pero en pausa (no mueve datos).
#>
param(
  [Parameter(Mandatory = $true)][string]$Peer,
  [switch]$Activa,
  [string]$Carpeta = 'D:\Barullo',
  [string]$StHome = 'D:\BarulloApps\Syncthing\home',
  [string]$Ignorar,
  [string]$PrincipalIp = '100.103.224.115'
)
$ErrorActionPreference = 'Stop'
# En PowerShell 5.1, $PSScriptRoot está vacío en los valores por defecto del param(): se resuelve aquí.
if (-not $Ignorar) { $Ignorar = Join-Path (Split-Path -Parent $MyInvocation.MyCommand.Path) 'syncthing-ignorar.txt' }
if (-not (Test-Path $Ignorar)) { throw "No encuentro $Ignorar" }
$key = ([xml](Get-Content "$StHome\config.xml")).configuration.gui.apikey
$api = 'http://127.0.0.1:8384/rest'
function Api($metodo, $ruta, $cuerpo) {
  $p = @{ Uri = "$api/$ruta"; Method = $metodo; Headers = @{ 'X-API-Key' = $key }; ContentType = 'application/json' }
  if ($null -ne $cuerpo) { $p.Body = [Text.Encoding]::UTF8.GetBytes(($cuerpo | ConvertTo-Json -Depth 6 -Compress)) }
  Invoke-RestMethod @p
}
$yo = (Api Get 'system/status').myID

# Sin descubrimiento público, relés ni NAT: los dos PCs solo se hablan por Tailscale.
Api Patch 'config/options' @{ globalAnnounceEnabled = $false; localAnnounceEnabled = $false; relaysEnabled = $false;
  natEnabled = $false; urAccepted = -1; crashReportingEnabled = $false; startBrowser = $false } | Out-Null
Api Put "config/devices/$Peer" @{ deviceID = $Peer; name = 'principal (desktop-arhjffe)';
  addresses = @("tcp://${PrincipalIp}:22000"); autoAcceptFolders = $false } | Out-Null

# El .stignore va antes que la carpeta, para que el primer escaneo ya lo respete.
Copy-Item $Ignorar (Join-Path $Carpeta '.stignore') -Force

# Papelera de 30 días: lo que se borre o sustituya desde el otro PC se guarda en .stversions.
Api Put 'config/folders/barullo' @{ id = 'barullo'; label = 'Barullo'; path = $Carpeta; type = 'sendreceive';
  paused = (-not $Activa); fsWatcherEnabled = $true; fsWatcherDelayS = 3; rescanIntervalS = 3600;
  devices = @(@{ deviceID = $yo }, @{ deviceID = $Peer });
  versioning = @{ type = 'trashcan'; params = @{ cleanoutDays = '30' }; cleanupIntervalS = 3600 } } | Out-Null

$estado = if ($Activa) { 'activa' } else { 'pausada' }
"Remoto: carpeta barullo $estado ($Carpeta), dispositivo principal $Peer"
"$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  Syncthing: carpeta barullo $estado, emparejado con $Peer" | Add-Content 'D:\BarulloApps\cambios.txt'

# Otras dos carpetas: la memoria de Claude (compartida entre los dos Claude) y los renders pesados.
function Carpeta($id, $etiqueta, $ruta, $dias, [switch]$Crear) {
  if (-not (Test-Path $ruta)) {
    if (-not $Crear) { "AVISO: no existe $ruta; me salto $id"; return }
    New-Item -ItemType Directory $ruta | Out-Null
    "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  carpeta creada: $ruta" | Add-Content 'D:\BarulloApps\cambios.txt'
  }
  Api Put "config/folders/$id" @{ id = $id; label = $etiqueta; path = $ruta; type = 'sendreceive';
    paused = (-not $Activa); fsWatcherEnabled = $true; fsWatcherDelayS = 3; rescanIntervalS = 3600;
    devices = @(@{ deviceID = $yo }, @{ deviceID = $Peer });
    versioning = @{ type = 'trashcan'; params = @{ cleanoutDays = "$dias" }; cleanupIntervalS = 3600 } } | Out-Null
  "Remoto: carpeta $id $estado ($ruta)"
}
Carpeta 'claude-memoria' 'Memoria de Claude' 'D:\BarulloApps\claude\memoria' 30
Carpeta 'barullo-render' 'barullo-render' 'D:\barullo-render' 14 -Crear
