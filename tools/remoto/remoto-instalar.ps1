<#
  Prepara el PC remoto de render (desktop-utm2p35) para Barullo.

  Reglas: es el ordenador de otra persona y su C: está lleno, así que este script
    - SOLO AÑADE cosas, y todas en D:\BarulloApps y D:\Barullo (carpetas nuevas);
    - no borra nada, no cambia variables de entorno globales ni toca programas suyos;
    - antes de cambiar nada exporta su firewall a D:\BarulloApps\backups;
    - apunta cada cambio en D:\BarulloApps\cambios.txt;
    - se para si algo no cuadra (carpetas ocupadas, otro Syncthing, puertos en uso, poco espacio).
  Todo se deshace con remoto-deshacer.ps1 (quita tarea y regla de firewall; no borra carpetas).

  Uso (en el remoto, PowerShell como administrador):
    powershell -NoProfile -ExecutionPolicy Bypass -File remoto-instalar.ps1
  Es idempotente: se puede relanzar y lo ya hecho se salta.
#>
param(
  [string]$BlenderVersion   = '5.2.2',
  [string]$SyncthingVersion = 'v2.1.7',
  [string]$Apps             = 'D:\BarulloApps',
  [string]$Carpeta          = 'D:\Barullo'
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
function Paso($t) { Write-Output "`n== $t" }
function GB($b) { [math]::Round($b / 1GB, 2) }
$registro = "$Apps\cambios.txt"
function Apuntar($t) { "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $t" | Add-Content $registro; "  + $t" }

$stExe  = "$Apps\Syncthing\syncthing.exe"
$stHome = "$Apps\Syncthing\home"

Paso 'Comprobaciones previas (no se cambia nada todavía)'
$yaInstalado = Test-Path $registro
if ((Test-Path $Carpeta) -and -not $yaInstalado -and (Get-ChildItem $Carpeta -Force | Select-Object -First 1)) {
  throw "$Carpeta ya existe y tiene contenido que no es nuestro. Me paro sin tocar nada."
}
$ajenos = Get-Process syncthing -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path -ne $stExe }
if ($ajenos) { throw "Ya hay otro Syncthing funcionando ($($ajenos[0].Path)). Me paro sin tocar nada." }
foreach ($puerto in 8384, 22000) {
  $uso = Get-NetTCPConnection -LocalPort $puerto -State Listen -ErrorAction SilentlyContinue |
    Where-Object { (Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue).Path -ne $stExe }
  if ($uso) { throw "El puerto $puerto ya lo usa otro programa (PID $($uso[0].OwningProcess)). Me paro sin tocar nada." }
}
$libreD = (Get-PSDrive D).Free
if ($libreD -lt 20GB) { throw "D: solo tiene $(GB $libreD) GB libres; quiero al menos 20. Me paro sin tocar nada." }
"OK: carpetas libres, sin otro Syncthing, puertos libres, D: con $(GB $libreD) GB libres"

foreach ($d in $Apps, "$Apps\backups", "$Apps\Descargas", "$Apps\Blender", "$Apps\Syncthing", "$Apps\Temp", $Carpeta) {
  if (-not (Test-Path $d)) { New-Item -ItemType Directory $d | Out-Null; if (Test-Path $registro) { Apuntar "carpeta creada: $d" } }
}
if (-not $yaInstalado) {
  Apuntar "inicio de la instalación de Barullo (carpetas creadas: $Apps, $Carpeta)"
}
# Solo para este proceso: que nada de lo que lancemos escriba temporales en C:.
$env:TEMP = "$Apps\Temp"; $env:TMP = "$Apps\Temp"

Paso 'Copia de seguridad del firewall'
if (-not (Get-ChildItem "$Apps\backups" -Filter 'firewall-antes-*.wfw' -ErrorAction SilentlyContinue)) {
  $wfw = "$Apps\backups\firewall-antes-$(Get-Date -Format 'yyyyMMdd-HHmmss').wfw"
  & netsh advfirewall export "$wfw" | Out-Null
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path $wfw)) { throw 'No se pudo exportar el firewall. Me paro antes de cambiarlo.' }
  Apuntar "copia del firewall: $wfw (restaurar: netsh advfirewall import `"$wfw`")"
} else { 'Ya existe la copia del firewall' }

function Bajar($url, $destino) {
  if (Test-Path $destino) { return }
  & curl.exe -L --fail --silent --show-error --retry 3 -o "$destino.part" $url
  if ($LASTEXITCODE -ne 0) { throw "Descarga fallida: $url" }
  Move-Item "$destino.part" $destino
}
function ComprobarSha($fichero, $esperado) {
  $h = (Get-FileHash $fichero -Algorithm SHA256).Hash.ToLower()
  if (-not $esperado -or $h -ne $esperado.ToLower()) { throw "SHA256 no coincide: $fichero" }
  "sha256 OK: $(Split-Path $fichero -Leaf)"
}

Paso "Blender $BlenderVersion portable (en $Apps\Blender, sin instalador ni registro)"
$serie = (($BlenderVersion -split '\.')[0..1]) -join '.'
$bNombre = "blender-$BlenderVersion-windows-x64"
$bDir = "$Apps\Blender\$bNombre"
if (-not (Test-Path "$bDir\blender.exe")) {
  $base = "https://download.blender.org/release/Blender$serie"
  $zip = "$Apps\Descargas\$bNombre.zip"
  Bajar "$base/$bNombre.zip" $zip
  try {
    Bajar "$base/blender-$BlenderVersion.sha256" "$Apps\Descargas\blender-$BlenderVersion.sha256"
    $linea = Get-Content "$Apps\Descargas\blender-$BlenderVersion.sha256" | Where-Object { $_ -match [regex]::Escape("$bNombre.zip") }
    ComprobarSha $zip (($linea -split '\s+')[0])
  } catch { "AVISO: no se pudo comprobar el sha256 de Blender: $_" }
  & tar.exe -xf $zip -C "$Apps\Blender"
  if ($LASTEXITCODE -ne 0) { throw 'No se pudo descomprimir Blender' }
  Apuntar "Blender portable: $bDir"
}
# Con una carpeta "portable" junto al ejecutable, Blender guarda ahí su configuración (no en C:).
if (-not (Test-Path "$bDir\portable")) { New-Item -ItemType Directory "$bDir\portable" | Out-Null }
@"
@echo off
rem Lanzador de Blender para Barullo: sus temporales van a D: (C: está lleno). No cambia nada global.
set "TEMP=$Apps\Temp"
set "TMP=$Apps\Temp"
"$bDir\blender.exe" %*
"@ | Set-Content "$Apps\blender.cmd" -Encoding ascii
"Blender: $bDir\blender.exe  (lanzador: $Apps\blender.cmd)"

Paso "Syncthing $SyncthingVersion (en $Apps\Syncthing)"
$sNombre = "syncthing-windows-amd64-$SyncthingVersion"
if (-not ((Test-Path $stExe) -and ((& $stExe --version) -match [regex]::Escape($SyncthingVersion)))) {
  $base = "https://github.com/syncthing/syncthing/releases/download/$SyncthingVersion"
  $zip = "$Apps\Descargas\$sNombre.zip"
  Bajar "$base/$sNombre.zip" $zip
  Bajar "$base/sha256sum.txt.asc" "$Apps\Descargas\syncthing-$SyncthingVersion-sha256sum.txt.asc"
  $linea = Get-Content "$Apps\Descargas\syncthing-$SyncthingVersion-sha256sum.txt.asc" |
    Where-Object { $_ -match (' ' + [regex]::Escape("$sNombre.zip") + '$') }
  ComprobarSha $zip (($linea -split '\s+')[0])
  & tar.exe -xf $zip -C "$Apps\Descargas"
  Get-Process syncthing -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $stExe } | Stop-Process
  Copy-Item "$Apps\Descargas\$sNombre\syncthing.exe" $stExe -Force
  Apuntar "Syncthing ${SyncthingVersion}: $stExe"
}
& $stExe --version
if (-not (Test-Path "$stHome\config.xml")) {
  $env:STNODEFAULTFOLDER = '1'
  & $stExe generate --home="$stHome"
  Apuntar "configuración de Syncthing: $stHome"
}

Paso 'Firewall: Syncthing solo acepta conexiones de Tailscale'
if (-not (Get-NetFirewallRule -Name 'Barullo-Syncthing' -ErrorAction SilentlyContinue)) {
  # Regla por programa (no solo por puerto) para que Windows no muestre su aviso: si alguien lo cancelara,
  # Windows crearía una regla de bloqueo que ganaría a esta.
  New-NetFirewallRule -Name 'Barullo-Syncthing' -DisplayName 'Barullo: Syncthing (solo Tailscale)' `
    -Direction Inbound -Action Allow -Program $stExe -RemoteAddress 100.64.0.0/10 -Profile Any | Out-Null
  Apuntar 'regla de firewall añadida: Barullo-Syncthing (entrada, solo syncthing.exe, solo 100.64.0.0/10)'
} else { 'La regla Barullo-Syncthing ya existe' }

Paso 'Tarea programada "Barullo Syncthing" (arranca al iniciar sesión, sin ventana)'
if (-not (Get-ScheduledTask -TaskName 'Barullo Syncthing' -ErrorAction SilentlyContinue)) {
  $usuario = "$env:USERDOMAIN\$env:USERNAME"
  $accion = New-ScheduledTaskAction -Execute "$env:WINDIR\System32\conhost.exe" `
    -Argument "--headless `"$stExe`" serve --no-browser --home=`"$stHome`""
  $disparador = New-ScheduledTaskTrigger -AtLogOn -User $usuario
  $principal = New-ScheduledTaskPrincipal -UserId $usuario -LogonType Interactive -RunLevel Limited
  $ajustes = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries -StartWhenAvailable -RestartCount 99 -RestartInterval (New-TimeSpan -Minutes 1) `
    -MultipleInstances IgnoreNew
  Register-ScheduledTask -TaskName 'Barullo Syncthing' -Action $accion -Trigger $disparador -Principal $principal `
    -Settings $ajustes | Out-Null
  Apuntar 'tarea programada añadida: Barullo Syncthing (al iniciar sesión de este usuario)'
} else { 'La tarea ya existe' }
if (-not (Get-Process syncthing -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $stExe })) {
  Start-ScheduledTask -TaskName 'Barullo Syncthing'
}

$id = $null
for ($i = 0; $i -lt 60 -and -not $id; $i++) {
  Start-Sleep -Seconds 1
  try {
    $key = ([xml](Get-Content "$stHome\config.xml")).configuration.gui.apikey
    $id = (Invoke-RestMethod -Uri 'http://127.0.0.1:8384/rest/system/status' -Headers @{ 'X-API-Key' = $key }).myID
  } catch {}
}
if (-not $id) { throw 'Syncthing no responde en 127.0.0.1:8384' }

Paso 'Resumen'
"C: libre: $(GB (Get-PSDrive C).Free) GB (no se ha tocado)"
"D: libre: $(GB (Get-PSDrive D).Free) GB"
"Registro de cambios: $registro"
"DEVICE_ID=$id"
