<#
  Deshace lo que instalaron remoto-instalar.ps1 y remoto-claude.ps1 en el PC remoto, sin borrar ningún fichero:
    - para Syncthing y quita la tarea programada "Barullo Syncthing" y la regla de firewall "Barullo-Syncthing";
    - quita del PATH del usuario la carpeta de Python de Barullo (deja el resto como esté);
    - quita las uniones (junctions) que apuntan a D:\BarulloApps o D:\Barullo: skills y memoria de Claude.
      Solo el enlace; lo enlazado sigue en D:;
    - quita los MCP "blender" y "vectorcraft" de Claude y las fuentes registradas desde D:\BarulloApps\fuentes.
  Las carpetas D:\Barullo, D:\barullo-render y D:\BarulloApps se quedan como están. Si se quieren quitar, se
  borran a mano después de comprobar que no hay nada que guardar (lo borrado o sustituido está en .stversions).
  Copias de lo que había antes, en D:\BarulloApps\backups: el firewall (netsh advfirewall import <fichero>),
  el PATH del usuario (PATH-usuario-antes.txt) y ~\.npmrc (.npmrc.antes, si existía).

  Uso (en el remoto, PowerShell como administrador):
    powershell -NoProfile -ExecutionPolicy Bypass -File remoto-deshacer.ps1
#>
param([string]$Apps = 'D:\BarulloApps', [string]$Barullo = 'D:\Barullo')
$ErrorActionPreference = 'Continue'
$stExe = "$Apps\Syncthing\syncthing.exe"
function Apuntar($t) { "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  DESHACER: $t" | Add-Content "$Apps\cambios.txt"; "  - $t" }

foreach ($tarea in 'Barullo vigia Prado', 'Barullo render Prado') {
  if (Get-ScheduledTask -TaskName $tarea -ErrorAction SilentlyContinue) {
    Unregister-ScheduledTask -TaskName $tarea -Confirm:$false
    Apuntar "tarea programada quitada: $tarea"
  }
}
New-Item -ItemType File -Force "$Apps\parar-prado.txt" | Out-Null   # la cola del cartel, si va, para tras su bloque
if (Get-ScheduledTask -TaskName 'Barullo Syncthing' -ErrorAction SilentlyContinue) {
  Stop-ScheduledTask -TaskName 'Barullo Syncthing' -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName 'Barullo Syncthing' -Confirm:$false
  Apuntar 'tarea programada quitada: Barullo Syncthing'
}
Get-Process syncthing -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $stExe } | ForEach-Object {
  Stop-Process -Id $_.Id; Apuntar "Syncthing parado (PID $($_.Id))"
}
if (Get-NetFirewallRule -Name 'Barullo-Syncthing' -ErrorAction SilentlyContinue) {
  Remove-NetFirewallRule -Name 'Barullo-Syncthing'
  Apuntar 'regla de firewall quitada: Barullo-Syncthing'
}

# PATH: se quita solo nuestra entrada.
$clave = 'HKCU:\Environment'
$raw = (Get-Item $clave).GetValue('Path', '', 'DoNotExpandEnvironmentNames')
$scripts = "$Apps\python\Scripts"
if (($raw -split ';') -contains $scripts) {
  $nuevo = (($raw -split ';') | Where-Object { $_ -ne $scripts }) -join ';'
  Set-ItemProperty $clave -Name Path -Value $nuevo -Type ExpandString
  Apuntar "PATH del usuario: quitado $scripts"
}

# Uniones: solo las que apuntan a nuestras carpetas. Se quitan con rmdir, que borra el enlace y no lo enlazado.
$uniones = @(Get-ChildItem "$env:USERPROFILE\.claude\skills" -Force -ErrorAction SilentlyContinue) +
           @(Get-Item "$env:USERPROFILE\.claude\projects\D--Barullo\memory" -Force -ErrorAction SilentlyContinue)
foreach ($u in $uniones) {
  if (-not $u -or $u.LinkType -ne 'Junction') { continue }
  $destino = "$($u.Target)"
  if ($destino.StartsWith($Apps, 'OrdinalIgnoreCase') -or $destino.StartsWith($Barullo, 'OrdinalIgnoreCase')) {
    & cmd.exe /c rmdir "$($u.FullName)"
    Apuntar "unión quitada: $($u.FullName) -> $destino"
  }
}

# MCP y plugin de Claude añadidos por nosotros (remoto-mcp.ps1).
if (Get-Command claude -ErrorAction SilentlyContinue) {
  foreach ($m in 'blender', 'vectorcraft') {
    & claude mcp get $m *> $null
    if ($LASTEXITCODE -eq 0) { & claude mcp remove $m --scope user *> $null; Apuntar "MCP de Claude quitado: $m" }
  }
  if (Select-String -Path "$Apps\cambios.txt" -Pattern 'plugin de Claude instalado: figma' -Quiet) {
    & claude plugin uninstall figma@claude-plugins-official *> $null
    if ($LASTEXITCODE -eq 0) { Apuntar 'plugin de Claude quitado: figma@claude-plugins-official' }
  }
}

# Fuentes registradas desde nuestra carpeta.
$fk = 'HKCU:\Software\Microsoft\Windows NT\CurrentVersion\Fonts'
if (Test-Path $fk) {
  $props = (Get-ItemProperty $fk).PSObject.Properties | Where-Object { "$($_.Value)".StartsWith("$Apps\fuentes", 'OrdinalIgnoreCase') }
  foreach ($p in $props) { Remove-ItemProperty $fk -Name $p.Name; Apuntar "fuente quitada: $($p.Name)" }
}

'Hecho. No se ha borrado ninguna carpeta: D:\Barullo, D:\barullo-render y D:\BarulloApps siguen ahí.'
'~\.claude\CLAUDE.md y ~\.npmrc no se tocan: sus copias previas, si las había, están en D:\BarulloApps\backups.'
