<#
  Cola del cartel Prado en el PC remoto (desktop-utm2p35), en paralelo con render_prado.cmd del PC principal.

  Bloques de imagen de 256 px (tile=256; el principal usa 512): con 512 la GPU del remoto tardaba más de 2 s en algún
  cálculo y Windows reiniciaba su controlador (evento 4101) y cortaba el bloque. El 04-11 se comprobó que el resultado
  es el mismo (f_0413: PSNR 41 dB; solo cambia el detalle fino del musgo, menos que entre dos fotogramas seguidos).
  Hace story world -> story names -> feed world -> feed names, con bloques de 20 de mayor a menor. Cada bloque va
  en un Blender nuevo, como en el principal, y prado.py salta los fotogramas que ya existen. Los fotogramas del
  otro PC llegan por Syncthing a D:\barullo-render.
  Si la cola del principal (render_prado.cmd) sigue viva (su status.txt escrito hace menos de 3 h y sin «parada» ni
  «cola: fin»), esta cola trabaja con ella sin pisarla: en la primera ronda se salta los bloques empezados y el que
  el principal tenga en marcha. Si no, lo hace todo sola.
  Desde el 04-11 17:10 el usuario pasó todo el cartel aquí: la cola del principal está parada.

  Mientras corre, pide a Windows que no se suspenda el PC (SetThreadExecutionState, solo para este proceso: al
  acabar vuelve a lo normal; no cambia ningún ajuste de energía).

  La lanza y la vigila vigia_prado_remoto.ps1 -Bucle (revisa cada 10 min). Si la cola no está en marcha, no ha
  terminado y no hay parada pedida, la relanza desacoplada (Win32_Process Create). Si ya hay una cola en marcha,
  una nueva sale sin hacer nada. Nada arranca solo con Windows: tras un reinicio del remoto se relanza el vigía a
  mano.
  Estado: D:\barullo-render\carteles\fantastica-prado\status_remoto.txt (llega también al principal).
  Parar al acabar el bloque en curso: crear D:\BarulloApps\parar-prado.txt
#>
param(
  [string]$Salida   = 'D:/barullo-render/carteles/fantastica-prado',
  [string]$Blender  = 'D:\BarulloApps\blender.cmd',
  [string]$Opciones = 'engine=cycles samples=64 minspp=12 thr=0.03 grass=30000 child=8 tile=256 oidncpu=1 fps=60 loop=10',
  # Desde el 04-11 ~20:00: reparto por FORMATO. Con CPU el césped (pelo RIBBONS, Embree) sale con otro reparto de
  # briznas que con GPU (PSNR 23,8 frente a la GPU; 48,5 entre dos CPU), así que cada secuencia sale entera de un tipo
  # de dispositivo: el feed (escena y nombres) aquí con CPU, y el story en el PC principal con su iGPU.
  [string[]]$Pasadas = @('feed world', 'feed names'),
  [int]$Total = 600,
  # Rango de fotogramas que hace esta cola. La GPU del remoto (RX 6500 XT) se cuelga, con reinicio del controlador,
  # en el principio y el final del bucle. Probado el 04-11: 100, 571-600 y el 575 con varios arreglos fallan; 330,
  # 413 y 541-570 van bien. La causa no se encontró. Esos fotogramas los hace el PC principal
  # (render_prado_bordes.ps1).
  # Con GPU solo valía 330-570. Con CPU no hay cuelgues: el feed entero.
  [int]$Desde = 1,
  [int]$Hasta = 600,
  # Tras tantos bloques vacíos seguidos (cada uno suele ser un reinicio del controlador de la GPU de un PC ajeno) la
  # cola se para sola, crea D:\BarulloApps\parar-prado.txt y el vigía avisa. El 04-11, siete reinicios seguidos
  # dejaron el controlador sin renderizar nada hasta reiniciar el PC.
  [int]$MaxFallos = 2,
  # CPU o GPU. Desde el 04-11 19:40, CPU: el controlador de su GPU quedó sin renderizar tras siete reinicios y el
  # usuario prefirió no reiniciar ese PC. Con CPU la cola corre con prioridad baja para que su dueño pueda usarlo.
  # Volver a 'GPU' cuando el PC se haya reiniciado alguna vez (y probar antes un fotograma).
  [ValidateSet('CPU', 'GPU')][string]$Dispositivo = 'CPU',
  [int]$Rondas = 10,
  # Fotogramas por Blender. Con 20, la VRAM del remoto (4 GB, compartida con los programas de su dueño) crecía hasta
  # desbordarse hacia el fotograma 10 y Windows reiniciaba el controlador (evento 4101).
  [int]$Bloque = 8,
  # GB de VRAM ocupados (por todo el PC) por encima de los cuales se espera antes de arrancar un Blender.
  [double]$VramMax = 2.0
)
$ErrorActionPreference = 'Continue'
# Una sola cola a la vez (si el vigía la relanza estando ya en marcha, la nueva sale sin hacer nada).
$otra = Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" |
  Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -like '*render_prado_remoto.ps1*' }
if ($otra) { exit 0 }
$prado = Join-Path $PSScriptRoot 'prado.py'
$estado = "$Salida/status_remoto.txt"
$parar = 'D:\BarulloApps\parar-prado.txt'
$env:TEMP = 'D:\BarulloApps\Temp'; $env:TMP = 'D:\BarulloApps\Temp'
New-Item -ItemType Directory -Force $Salida | Out-Null
function Log($t) { "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $t" | Add-Content $estado; $t }
function Hechos($dir, $a, $b) { @($a..$b | Where-Object { Test-Path ('{0}/f_{1:D4}.png' -f $dir, $_) }).Count }
function PrincipalActivo {
  # La cola del principal cuenta como viva si su status.txt se escribió hace menos de 3 h y no dice que paró.
  $s = Get-Item "$Salida/status.txt" -ErrorAction SilentlyContinue
  if (-not $s -or $s.LastWriteTime -lt (Get-Date).AddHours(-3)) { return $false }
  return ((Get-Content $s.FullName -Tail 1) -notmatch 'parada|cola: fin')
}
function BloquePrincipal {
  # Último bloque que ha empezado el PC principal (su status.txt llega por Syncthing): "story world 401-420".
  $l = Get-Content "$Salida/status.txt" -Tail 5 -ErrorAction SilentlyContinue | Where-Object { $_ -match '(story|feed) (world|names) (\d+)-(\d+)\s*$' } | Select-Object -Last 1
  if ($l -and $l -match '(story|feed) (world|names) (\d+)-(\d+)\s*$') { "$($Matches[1]) $($Matches[2]) $($Matches[3])" }
}

function VramUsada {
  try { (((Get-Counter '\GPU Adapter Memory(*)\Dedicated Usage' -ErrorAction Stop).CounterSamples | Measure-Object CookedValue -Maximum).Maximum) / 1GB }
  catch { 0 }
}
function EsperarVram {
  # Deja que el controlador libere la memoria del Blender anterior y, si los demás programas ocupan mucha VRAM,
  # espera (hasta 5 min) antes de arrancar otro: arrancar sin sitio era lo que reiniciaba el controlador.
  Start-Sleep -Seconds 20
  for ($i = 0; $i -lt 30; $i++) {
    $v = VramUsada
    if ($v -le $VramMax) { return }
    if ($i -eq 0) { Log ('  esperando memoria libre en la GPU ({0:N2} GB ocupados)' -f $v) | Out-Null }
    Start-Sleep -Seconds 10
  }
}

Add-Type -Namespace Barullo -Name Energia -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint f);'
[void][Barullo.Energia]::SetThreadExecutionState(0x80000001)   # ES_CONTINUOUS | ES_SYSTEM_REQUIRED

$fallos = 0
if ($Dispositivo -eq 'CPU') {
  $env:BARULLO_DEVICE = 'CPU'                                   # barullo_pipeline.render.enable_gpu lo respeta
  [System.Diagnostics.Process]::GetCurrentProcess().PriorityClass = 'BelowNormal'   # Blender la hereda
}
Log "cola remota: inicio (PID $PID, $Dispositivo, fotogramas $Desde-$Hasta)" | Out-Null
for ($r = 1; $r -le $Rondas; $r++) {
  foreach ($p in $Pasadas) {
    $fmt, $capa = $p -split ' '
    $dir = "$Salida/${fmt}_$capa"
    New-Item -ItemType Directory -Force $dir | Out-Null
    for ($b = $Hasta; $b -ge $Desde; $b -= $Bloque) {
      if (Test-Path $parar) { Log 'cola remota: parada pedida' | Out-Null; exit 0 }
      $a = [math]::Max($Desde, $b - $Bloque + 1)
      $n = Hechos $dir $a $b
      if ($n -eq ($b - $a + 1)) { continue }
      # Con la cola del principal viva: en la primera ronda, un bloque empezado es suyo; en las siguientes se
      # rellenan huecos. Sola, se hace todo.
      $conPrincipal = PrincipalActivo
      if ($conPrincipal -and $n -gt 0 -and $r -eq 1) { continue }
      if ($conPrincipal -and (BloquePrincipal) -eq "$fmt $capa $a") { continue }
      if ($Dispositivo -eq 'GPU') { EsperarVram }
      Log "$fmt $capa $a-$b" | Out-Null
      $t = Get-Date
      & $Blender -b --factory-startup --python $prado -- "fmt=$fmt" "layer=$capa" ($Opciones -split ' ') "a=$a" "b=$b" "anim=$dir" *>> "$Salida/log_remoto_${fmt}_$capa.txt"
      $nuevos = (Hechos $dir $a $b) - $n
      Log ('  {0} {1} {2}-{3}: {4} fotogramas en {5:N1} min' -f $fmt, $capa, $a, $b, $nuevos, ((Get-Date) - $t).TotalMinutes) | Out-Null
      if ($nuevos -gt 0) { $fallos = 0 } else { $fallos++ }
      if ($fallos -ge $MaxFallos) {
        New-Item -ItemType File -Force $parar | Out-Null
        Log "cola remota: $fallos bloques seguidos sin fotogramas (la GPU falla): parada para no forzar el controlador" | Out-Null
        [void][Barullo.Energia]::SetThreadExecutionState(0x80000000); exit 1
      }
    }
  }
  $faltan = 0
  foreach ($p in $Pasadas) { $fmt, $capa = $p -split ' '; $faltan += ($Hasta - $Desde + 1) - (Hechos "$Salida/${fmt}_$capa" $Desde $Hasta) }
  if ($faltan -eq 0) { Log "cola remota: hecho todo su rango ($Desde-$Hasta)" | Out-Null; break }
  Log "cola remota: ronda ${r} acabada, faltan $faltan fotogramas (los del otro PC o huecos)" | Out-Null
  Start-Sleep -Seconds 300
}
[void][Barullo.Energia]::SetThreadExecutionState(0x80000000)   # ES_CONTINUOUS: vuelve a lo normal
