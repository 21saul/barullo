<#
  Cola del cartel Prado en el PC PRINCIPAL para los fotogramas que la GPU del PC remoto no puede hacer: el principio
  (1-301) y el final (571-600) del bucle. Ahí la RX 6500 XT del remoto se cuelga y Windows reinicia su controlador
  (probado el 04-11, causa no encontrada). Los centrales (302-570) los hace el remoto con render_prado_remoto.ps1.
  Todo llega a las dos carpetas por Syncthing (barullo-render).

  Mismos ajustes que la cola original de este PC (render_prado.cmd): bloques de 20, cada uno en un Blender nuevo
  (la iGPU se degrada en procesos largos), y prado.py salta los fotogramas que ya existen. Antes de cada bloque espera
  a tener al menos 3 GB de RAM libres (la iGPU usa la RAM del PC). Si Blender muere, otra ronda rellena los huecos.
  Mientras corre pide a Windows que no suspenda el PC (solo este proceso; no cambia ajustes de energía).

  Lanzar desacoplado (ver CLAUDE.md, «Este PC»):
    Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{CommandLine='powershell -NoProfile -ExecutionPolicy Bypass -File "Z:\home\ddev\www\barullo\bocetos\animaciones\carteles\08-fantastica-prado\render_prado_bordes.ps1"'}
  Estado: C:\Users\Veintiuno\barullo-render\carteles\fantastica-prado\status_bordes.txt
  Parar al acabar el bloque en curso: crear C:\Users\Veintiuno\barullo-render\parar-bordes.txt
#>
param(
  [string]$Salida   = 'C:/Users/Veintiuno/barullo-render/carteles/fantastica-prado',
  [string]$Blender  = 'C:\Program Files\Blender Foundation\Blender 5.2\blender.exe',
  [string]$Opciones = 'engine=cycles samples=64 minspp=12 thr=0.03 grass=30000 child=8 tile=512 oidncpu=1 fps=60 loop=10',
  # pasada y rangos «a-b», en el orden en que se hacen (primero se completa el story)
  # Desde el 04-11 ~20:00: reparto por FORMATO. Este PC hace el story entero con la iGPU (la escena ya tenía 430
  # fotogramas de GPU). El feed lo hace el remoto entero con CPU: CPU y GPU no dan el mismo césped, así que no se
  # mezclan en una secuencia. Se salta lo que ya existe.
  [string[]]$Trabajo = @('story world 418-600', 'story names 1-600'),
  [int]$Bloque = 20,
  [double]$RamMinGB = 3.0,
  [int]$Rondas = 20
)
$ErrorActionPreference = 'Continue'
$otra = Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" |
  Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -like '*render_prado_bordes.ps1*' }
if ($otra) { exit 0 }                                           # una sola cola a la vez
$prado = Join-Path $PSScriptRoot 'prado.py'
$estado = "$Salida/status_bordes.txt"
$parar = 'C:\Users\Veintiuno\barullo-render\parar-bordes.txt'
function Log($t) { "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $t" | Add-Content $estado; $t }
function Hechos($dir, $a, $b) { @($a..$b | Where-Object { Test-Path ('{0}/f_{1:D4}.png' -f $dir, $_) }).Count }
function RamLibreGB { (Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory / 1MB }
function EsperarRam {
  for ($i = 0; $i -lt 60; $i++) {                               # hasta 10 min; luego se intenta igual
    $l = RamLibreGB
    if ($l -ge $RamMinGB) { return }
    if ($i -eq 0) { Log ('  esperando RAM libre ({0:N1} GB, quiero {1})' -f $l, $RamMinGB) | Out-Null }
    Start-Sleep -Seconds 10
  }
}
Add-Type -Namespace Barullo -Name Energia -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint f);'
[void][Barullo.Energia]::SetThreadExecutionState(0x80000001)   # ES_CONTINUOUS | ES_SYSTEM_REQUIRED

Log "cola bordes: inicio (PID $PID)" | Out-Null
for ($r = 1; $r -le $Rondas; $r++) {
  $faltan = 0
  foreach ($w in $Trabajo) {
    $fmt, $capa, $rango = $w -split ' '
    $desde, $hasta = [int[]]($rango -split '-')
    $dir = "$Salida/${fmt}_$capa"
    New-Item -ItemType Directory -Force $dir | Out-Null
    for ($a = $desde; $a -le $hasta; $a += $Bloque) {
      if (Test-Path $parar) { Log 'cola bordes: parada pedida' | Out-Null; [void][Barullo.Energia]::SetThreadExecutionState(0x80000000); exit 0 }
      $b = [math]::Min($hasta, $a + $Bloque - 1)
      $n = Hechos $dir $a $b
      if ($n -eq ($b - $a + 1)) { continue }
      EsperarRam
      Log "$fmt $capa $a-$b" | Out-Null
      $t = Get-Date
      & $Blender -b --factory-startup --python $prado -- "fmt=$fmt" "layer=$capa" ($Opciones -split ' ') "a=$a" "b=$b" "anim=$dir" *>> "$Salida/log_bordes_${fmt}_$capa.txt"
      Log ('  {0} {1} {2}-{3}: {4} fotogramas en {5:N1} min' -f $fmt, $capa, $a, $b, ((Hechos $dir $a $b) - $n), ((Get-Date) - $t).TotalMinutes) | Out-Null
    }
    $faltan += ($hasta - $desde + 1) - (Hechos $dir $desde $hasta)
  }
  if ($faltan -eq 0) { Log 'cola bordes: todo hecho' | Out-Null; break }
  Log "cola bordes: ronda ${r} acabada, faltan $faltan (huecos por Blender caído): otra ronda en 2 min" | Out-Null
  Start-Sleep -Seconds 120
}
[void][Barullo.Energia]::SetThreadExecutionState(0x80000000)   # ES_CONTINUOUS: vuelve a lo normal
