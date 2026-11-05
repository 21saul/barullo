<#
  Vigía de la cola del cartel Prado en el PC remoto. Con -Bucle se repite cada 10 minutos hasta que el cartel está
  entero y validado, y entonces se cierra solo (no instala nada que arranque con Windows: si el PC se reinicia, se
  relanza a mano). En cada revisión:
    - cuenta los fotogramas de las cuatro pasadas, el ritmo de la última hora y la previsión de fin;
    - mira si la cola (render_prado_remoto.ps1) y su Blender están vivos y si hay fotogramas nuevos en los últimos
      30 min;
    - mira si hay bloques cortados por la GPU. En el registro salen como «Out of memory», pero el 04-11 eran
      reinicios del controlador (evento 4101 / TDR), que también se cuentan;
    - mira si han aparecido ficheros *.sync-conflict-*;
    - si la cola no está en marcha, falta trabajo y no hay parada pedida (D:\BarulloApps\parar-prado.txt), la
      relanza desacoplada (Win32_Process Create);
    - escribe una línea en vigia_remoto.txt (llega también al PC principal) que empieza por OK, AVISO, RELANZADA,
      PARADA o FIN;
    - cuando está todo, comprueba una vez que cada PNG se abre entero y mide lo que debe (vigia_validacion.txt).

  Lanzar desde el PC principal (desacoplado, sobrevive al cierre de ssh):
    ssh remoto "Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{CommandLine='powershell -NoProfile -ExecutionPolicy Bypass -File D:\Barullo\bocetos\animaciones\carteles\08-fantastica-prado\vigia_prado_remoto.ps1 -Bucle'}"
#>
param(
  [string]$Salida = 'D:\barullo-render\carteles\fantastica-prado',
  [int]$Total = 600,
  [string]$Python = 'D:\BarulloApps\python\Scripts\python.exe',
  [switch]$Bucle,
  [int]$Minutos = 10
)
$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'
$cola = Join-Path $PSScriptRoot 'render_prado_remoto.ps1'
$vig = "$Salida\vigia_remoto.txt"
$memo = 'D:\BarulloApps\Temp\vigia-prado.json'
$pasadas = 'story_world', 'story_names', 'feed_world', 'feed_names'
if ($Bucle) {
  $otro = Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" |
    Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -like '*vigia_prado_remoto.ps1*-Bucle*' }
  if ($otro) { exit 0 }   # ya hay un vigía en marcha
}

do {
  $parada = Test-Path 'D:\BarulloApps\parar-prado.txt'
  $antes = if (Test-Path $memo) { Get-Content $memo -Raw | ConvertFrom-Json } else { [pscustomobject]@{ oom = 0; validado = $false } }

  # Fotogramas (solo f_NNNN.png: los *.sync-conflict-* aparte)
  $todos = @(); $partes = @()
  foreach ($p in $pasadas) {
    $f = @(Get-ChildItem "$Salida\$p" -Filter 'f_*.png' -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '^f_\d{4}\.png$' })
    $todos += $f; $partes += "$p $($f.Count)/$Total"
  }
  $faltan = 4 * $Total - $todos.Count
  $conflictos = @(Get-ChildItem $Salida -Recurse -File -Filter '*sync-conflict*' -ErrorAction SilentlyContinue).Count
  # Un corte = una línea «RuntimeError: ... Out of memory» (el mismo error sale repetido en otras líneas).
  $oom = @(Select-String -Path "$Salida\log_remoto_*.txt" -Pattern '^RuntimeError: .*Out of memory' -ErrorAction SilentlyContinue).Count

  # Cola y Blender
  $procCola = Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -like '*render_prado_remoto.ps1*' } | Select-Object -First 1
  $procBlender = Get-CimInstance Win32_Process -Filter "Name='blender.exe'" | Where-Object { $_.CommandLine -like '*prado.py*' } | Select-Object -First 1
  $enCurso = if ($procBlender -and $procBlender.CommandLine -match 'fmt=(\w+) layer=(\w+) .*a=(\d+) b=(\d+)') { "$($Matches[1]) $($Matches[2]) $($Matches[3])-$($Matches[4])" } else { 'ninguno' }

  # Ritmo y previsión
  $ultimaHora = @($todos | Where-Object { $_.LastWriteTime -gt (Get-Date).AddHours(-1) }).Count
  $ultimo = ($todos | Sort-Object LastWriteTime | Select-Object -Last 1).LastWriteTime
  $prevision = if ($ultimaHora -gt 0 -and $faltan -gt 0) { (Get-Date).AddHours($faltan / $ultimaHora).ToString('dd-MM HH:mm') } else { '?' }

  $estado = 'OK'; $avisos = @()
  if ($faltan -le 0) { $estado = 'FIN' }
  elseif ($parada) { $estado = 'PARADA'; $avisos += 'parada pedida (D:\BarulloApps\parar-prado.txt)' }
  elseif (-not $procCola) {
    $r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = "powershell -NoProfile -ExecutionPolicy Bypass -File `"$cola`"" }
    $estado = 'RELANZADA'; $avisos += "la cola no estaba en marcha: relanzada (PID $($r.ProcessId))"
  } else {
    $desde = @($ultimo, $procCola.CreationDate) | Sort-Object | Select-Object -Last 1
    if ($desde -lt (Get-Date).AddMinutes(-30)) { $estado = 'AVISO'; $avisos += "sin fotogramas nuevos desde $($desde.ToString('HH:mm'))" }
  }
  if ($oom -gt $antes.oom) { if ($estado -eq 'OK') { $estado = 'AVISO' }; $avisos += "$($oom - $antes.oom) bloques cortados por la GPU (se reintentan)" }
  # Reinicios del controlador de la GPU (evento 4101, TDR): Windows corta trabajos de la GPU de más de 2 s.
  $tdr = @(Get-WinEvent -FilterHashtable @{ LogName = 'System'; Id = 4101; StartTime = (Get-Date).AddMinutes(-($Minutos + 1)) } -ErrorAction SilentlyContinue).Count
  if ($tdr -gt 0) { if ($estado -eq 'OK') { $estado = 'AVISO' }; $avisos += "$tdr reinicios del controlador de la GPU en $Minutos min" }
  if ($conflictos -gt 0) { $avisos += "$conflictos ficheros sync-conflict (fotogramas hechos por los dos PCs: quedarse con uno)" }

  $libreD = [math]::Round((Get-PSDrive D).Free / 1GB, 1)
  $linea = "$(Get-Date -Format 'yyyy-MM-dd HH:mm') $estado | $($partes -join ', ') | en curso: $enCurso | $ultimaHora fot/h, faltan $faltan, fin ~$prevision | D: $libreD GB libres"
  if ($avisos) { $linea += ' | ' + ($avisos -join '; ') }

  # Validación final, una sola vez
  $validado = [bool]$antes.validado
  if ($estado -eq 'FIN' -and -not $validado) {
    $py = 'D:\BarulloApps\Temp\validar-prado.py'
    @'
import sys, pathlib
from PIL import Image
base, total = pathlib.Path(sys.argv[1]), int(sys.argv[2])
tam = {"story": (1080, 1920), "feed": (1080, 1350)}
malos, n = [], 0
for p in ("story_world", "story_names", "feed_world", "feed_names"):
    for i in range(1, total + 1):
        f = base / p / f"f_{i:04d}.png"
        n += 1
        try:
            with Image.open(f) as im:
                im.load()
                if im.size != tam[p.split("_")[0]]:
                    malos.append(f"{p}/{f.name}: mide {im.size}")
        except Exception as e:
            malos.append(f"{p}/{f.name}: {e}")
print(f"{n - len(malos)}/{n} fotogramas correctos")
print("\n".join(malos[:100]))
'@ | Set-Content $py -Encoding ascii
    $res = & $Python $py $Salida $Total 2>&1 | Out-String
    $res | Set-Content "$Salida\vigia_validacion.txt" -Encoding UTF8
    $linea += ' | validación: ' + (($res -split "`n")[0]).Trim()
    $validado = $true
  }

  $linea | Add-Content $vig -Encoding UTF8
  @{ oom = $oom; validado = $validado } | ConvertTo-Json | Set-Content $memo -Encoding UTF8
  $terminado = ($estado -eq 'FIN' -and $validado)
  if ($Bucle -and -not $terminado) { Start-Sleep -Seconds (60 * $Minutos) }
} while ($Bucle -and -not $terminado)
