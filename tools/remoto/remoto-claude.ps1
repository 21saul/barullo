<#
  Deja el Claude del PC remoto con las mismas herramientas y el mismo contexto que el del PC principal.
  Mismas reglas que remoto-instalar.ps1: solo añade, todo lo pesado en D:, copia de seguridad antes de cambiar
  configuración, cada cambio en D:\BarulloApps\cambios.txt y todo se deshace con remoto-deshacer.ps1.

  Necesita D:\BarulloApps\Descargas\paquete-claude.tar: las skills de usuario, las fuentes, VectorCraft y el
  CLAUDE.md de usuario del PC principal. Lo prepara el principal (ver docs/pc-remoto.md).

  Hace:
    1. Python portable (uv) en D:\BarulloApps\python con las librerías de los scripts de Barullo, y lo pone el
       primero en el PATH del usuario. Antes solo estaba el atajo de la Microsoft Store, que no funciona.
    2. Skills de usuario del principal en D:\BarulloApps\claude\skills, enlazadas en ~\.claude\skills con uniones
       (junctions). Las que ya existan no se tocan.
    3. ~\.claude\CLAUDE.md, solo si no existe.
    4. Memoria compartida: ~\.claude\projects\D--Barullo\memory es una unión a D:\BarulloApps\claude\memoria.
    5. Fuentes del principal, registradas solo para este usuario y leídas desde D:.
    6. VectorCraft portable en D:\BarulloApps\vectorcraft.
    7. Caché de npm en D:.
  No toca ~\.claude\settings.json.

  Uso (en el remoto, como administrador):
    powershell -NoProfile -ExecutionPolicy Bypass -File remoto-claude.ps1
  Es idempotente.
#>
param(
  [string]$Apps          = 'D:\BarulloApps',
  [string]$Barullo       = 'D:\Barullo',
  [string]$Paquete       = 'D:\BarulloApps\Descargas\paquete-claude.tar',
  [string]$UvVersion     = '0.13.7',
  [string]$PythonVersion = '3.12'
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$registro = "$Apps\cambios.txt"
function Paso($t) { Write-Output "`n== $t" }
function Apuntar($t) { "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $t" | Add-Content $registro; "  + $t" }
function Copia($fichero) {
  # Copia de seguridad, una sola vez, de un fichero de configuración antes de cambiarlo.
  if (-not (Test-Path $fichero)) { return }
  $dest = "$Apps\backups\" + (Split-Path $fichero -Leaf) + '.antes'
  if (-not (Test-Path $dest)) { Copy-Item $fichero $dest; Apuntar "copia de $fichero -> $dest" }
}
function Union($enlace, $destino) {
  if (Test-Path $enlace) { "  = ya existe, no se toca: $enlace"; return }
  New-Item -ItemType Junction -Path $enlace -Target $destino | Out-Null
  Apuntar "unión: $enlace -> $destino"
}
function Robo($de, $a) {
  & robocopy $de $a /E /NFL /NDL /NJH /NJS /NP | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "robocopy falló: $de -> $a" }
  $global:LASTEXITCODE = 0
}

if (-not (Test-Path $registro)) { throw 'Primero hay que ejecutar remoto-instalar.ps1' }
if (-not (Test-Path $Paquete)) { throw "No encuentro $Paquete" }
$env:TEMP = "$Apps\Temp"; $env:TMP = "$Apps\Temp"
New-Item -ItemType Directory -Force "$Apps\claude", "$Apps\backups", "$Apps\fuentes" | Out-Null

Paso 'Paquete del PC principal'
$tmp = "$Apps\Temp\paquete"
if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }   # carpeta de trabajo nuestra
New-Item -ItemType Directory $tmp | Out-Null
& tar.exe -xf $Paquete -C $tmp
if ($LASTEXITCODE -ne 0) { throw 'No se pudo abrir el paquete' }
Robo "$tmp\skills" "$Apps\claude\skills"
Robo "$tmp\vectorcraft" "$Apps\vectorcraft"
Get-ChildItem -LiteralPath "$tmp\fuentes" -File | Copy-Item -Destination "$Apps\fuentes" -Force
Copy-Item "$tmp\CLAUDE-usuario.md" "$Apps\claude\CLAUDE-usuario.md" -Force
Remove-Item $tmp -Recurse -Force
"skills: $((Get-ChildItem "$Apps\claude\skills" -Directory).Count) | fuentes: $((Get-ChildItem -LiteralPath "$Apps\fuentes" -File).Count) | VectorCraft: $(Test-Path "$Apps\vectorcraft\*\vectorcraft-cli.exe")"

Paso "Python $PythonVersion portable (uv $UvVersion), todo en $Apps"
$uvDir = "$Apps\uv"
New-Item -ItemType Directory -Force $uvDir | Out-Null
# uv no debe escribir nada en C: ni tocar el PATH por su cuenta.
$env:UV_CACHE_DIR = "$uvDir\cache"; $env:UV_PYTHON_INSTALL_DIR = "$uvDir\python"; $env:UV_PYTHON_BIN_DIR = "$uvDir\bin"
$env:UV_TOOL_DIR = "$uvDir\tools"; $env:UV_TOOL_BIN_DIR = "$uvDir\bin"; $env:UV_NO_MODIFY_PATH = '1'
$uv = "$uvDir\uv.exe"
if (-not (Test-Path $uv)) {
  $base = "https://github.com/astral-sh/uv/releases/download/$UvVersion"
  $zip = "$Apps\Descargas\uv-$UvVersion-windows.zip"
  if (-not (Test-Path $zip)) {
    & curl.exe -L --fail --silent --show-error --retry 3 -o "$zip.part" "$base/uv-x86_64-pc-windows-msvc.zip"
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo descargar uv' }
    Move-Item "$zip.part" $zip
  }
  $sha = (& curl.exe -L --fail --silent "$base/uv-x86_64-pc-windows-msvc.zip.sha256") -split '\s+' | Select-Object -First 1
  if ((Get-FileHash $zip -Algorithm SHA256).Hash -ne $sha.ToUpper()) { throw 'SHA256 de uv no coincide' }
  & tar.exe -xf $zip -C $uvDir
  if (-not (Test-Path $uv)) { throw "No aparece $uv tras descomprimir" }
  Apuntar "uv ${UvVersion}: $uvDir"
}
$py = "$Apps\python\Scripts\python.exe"
if (-not (Test-Path $py)) {
  & $uv venv "$Apps\python" --python $PythonVersion --seed
  if ($LASTEXITCODE -ne 0) { throw 'uv venv falló' }
  Apuntar "Python: $Apps\python (entorno de uv)"
}
# pip, si alguien lo usa, también guarda su caché en D:.
"[global]`r`ncache-dir = $Apps\pip-cache`r`n" | Set-Content "$Apps\python\pip.ini" -Encoding ascii
& $uv pip install --python $py --quiet numpy pillow scipy shapely scikit-image fonttools opencv-python-headless requests graphifyy
if ($LASTEXITCODE -ne 0) { throw 'Falló la instalación de librerías de Python' }
& $py -c "import sys, numpy, PIL, scipy, shapely, skimage, fontTools, cv2; print('Python', sys.version.split()[0], '| numpy', numpy.__version__, '| Pillow', PIL.__version__, '| scipy', scipy.__version__, '| OpenCV', cv2.__version__)"

Paso 'PATH del usuario: este Python el primero'
$clave = 'HKCU:\Environment'
$raw = (Get-Item $clave).GetValue('Path', '', 'DoNotExpandEnvironmentNames')
$scripts = "$Apps\python\Scripts"
if (($raw -split ';') -notcontains $scripts) {
  $bk = "$Apps\backups\PATH-usuario-antes.txt"
  if (-not (Test-Path $bk)) { Set-Content $bk $raw -Encoding UTF8 }
  Set-ItemProperty $clave -Name Path -Value ("$scripts;" + $raw) -Type ExpandString
  Apuntar "PATH del usuario: añadido al principio $scripts (el anterior está en $bk)"
  # Aviso a Windows del cambio; las ventanas ya abiertas no lo ven hasta reabrirse (o cerrar sesión).
  Add-Type -Namespace Barullo -Name Entorno -MemberDefinition '[DllImport("user32.dll", CharSet = CharSet.Auto)] public static extern System.IntPtr SendMessageTimeout(System.IntPtr h, uint m, System.UIntPtr w, string l, uint f, uint t, out System.UIntPtr r);'
  $r = [UIntPtr]::Zero
  [void][Barullo.Entorno]::SendMessageTimeout([IntPtr]0xffff, 0x1A, [UIntPtr]::Zero, 'Environment', 2, 3000, [ref]$r)
} else { 'El PATH ya lo tenía' }

Paso 'Skills de usuario (uniones en ~\.claude\skills)'
$usk = "$env:USERPROFILE\.claude\skills"
if (-not (Test-Path $usk)) { New-Item -ItemType Directory $usk | Out-Null }
foreach ($d in Get-ChildItem "$Apps\claude\skills" -Directory) { Union (Join-Path $usk $d.Name) $d.FullName }
# En el repo son enlaces simbólicos que Windows no crea: se enlazan aquí a su copia sincronizada.
foreach ($n in 'ui-ux-pro-max', 'web-design-guidelines', 'find-skills') {
  if (Test-Path "$Barullo\.agents\skills\$n") { Union (Join-Path $usk $n) "$Barullo\.agents\skills\$n" }
}

Paso 'CLAUDE.md de usuario'
$umd = "$env:USERPROFILE\.claude\CLAUDE.md"
if (-not (Test-Path $umd)) { Copy-Item "$Apps\claude\CLAUDE-usuario.md" $umd; Apuntar "CLAUDE.md de usuario creado: $umd" }
else { "Ya tiene $umd; no se toca (el del principal está en $Apps\claude\CLAUDE-usuario.md)" }

Paso 'Memoria compartida'
$mem = "$Apps\claude\memoria"
New-Item -ItemType Directory -Force $mem | Out-Null
$proj = "$env:USERPROFILE\.claude\projects\D--Barullo"
if (-not (Test-Path $proj)) { New-Item -ItemType Directory $proj | Out-Null; Apuntar "carpeta de proyecto de Claude: $proj" }
$lnk = "$proj\memory"
if ((Test-Path $lnk) -and -not (Get-Item $lnk -Force).LinkType) { "AVISO: $lnk ya es una carpeta real con su memoria; no la toco" }
else { Union $lnk $mem }

Paso 'Fuentes (solo este usuario, leídas desde D:)'
Add-Type -AssemblyName System.Drawing
$fk = 'HKCU:\Software\Microsoft\Windows NT\CurrentVersion\Fonts'
if (-not (Test-Path $fk)) { New-Item $fk -Force | Out-Null }
foreach ($f in Get-ChildItem -LiteralPath "$Apps\fuentes" -File) {
  $pfc = New-Object System.Drawing.Text.PrivateFontCollection
  $pfc.AddFontFile($f.FullName); $familia = $pfc.Families[0].Name; $pfc.Dispose()
  $nombre = "$familia (TrueType)"
  $hklm = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts' -Name $nombre -ErrorAction SilentlyContinue
  $hkcu = Get-ItemProperty $fk -Name $nombre -ErrorAction SilentlyContinue
  if ($hklm -or $hkcu) { "  = ya instalada: $familia" }
  else { New-ItemProperty $fk -Name $nombre -Value $f.FullName -PropertyType String | Out-Null; Apuntar "fuente: $nombre -> $($f.FullName)" }
}

Paso 'npm: caché en D:'
if (Get-Command npm.cmd -ErrorAction SilentlyContinue) {
  $actual = "$(& npm.cmd config get cache)".Trim()
  if ($actual -ne "$Apps\npm-cache") {
    Copia "$env:USERPROFILE\.npmrc"
    & npm.cmd config set cache "$Apps\npm-cache"
    Apuntar "npm: caché $actual -> $Apps\npm-cache (en ~\.npmrc)"
  } else { 'Ya estaba en D:' }
}

Paso 'Resumen'
"C: libre: $([math]::Round((Get-PSDrive C).Free / 1GB, 2)) GB"
"D: libre: $([math]::Round((Get-PSDrive D).Free / 1GB, 2)) GB"
