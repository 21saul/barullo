<#
  Conecta el Claude del PC remoto con Blender y VectorCraft (MCP) y le instala el plugin de Figma, como en el
  principal. Mismas reglas que los otros scripts: solo añade, todo en D:, cambios en D:\BarulloApps\cambios.txt y
  se deshace con remoto-deshacer.ps1.

  Necesita:
    - D:\BarulloApps\Descargas\blender_mcp_addon.py, el mismo complemento que usa el Blender del principal;
    - remoto-instalar.ps1 y remoto-claude.ps1 ya ejecutados (Blender portable, uv y VectorCraft).

  Uso (en el remoto):  powershell -NoProfile -ExecutionPolicy Bypass -File remoto-mcp.ps1
  Para usar el MCP de Blender, en Blender: panel lateral (N) > BlenderMCP > "Connect to Claude" (como en el principal).
#>
param([string]$Apps = 'D:\BarulloApps')
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
function Paso($t) { Write-Output "`n== $t" }
function Apuntar($t) { "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $t" | Add-Content "$Apps\cambios.txt"; "  + $t" }
$env:TEMP = "$Apps\Temp"; $env:TMP = "$Apps\Temp"
$uvDir = "$Apps\uv"
$env:UV_CACHE_DIR = "$uvDir\cache"; $env:UV_PYTHON_INSTALL_DIR = "$uvDir\python"; $env:UV_PYTHON_BIN_DIR = "$uvDir\bin"
$env:UV_TOOL_DIR = "$uvDir\tools"; $env:UV_TOOL_BIN_DIR = "$uvDir\bin"; $env:UV_NO_MODIFY_PATH = '1'

Paso 'Servidor MCP de Blender (herramienta de uv, en D:)'
$mcpExe = "$uvDir\bin\blender-mcp.exe"
if (-not (Test-Path $mcpExe)) {
  & "$uvDir\uv.exe" tool install blender-mcp
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path $mcpExe)) { throw 'No se pudo instalar blender-mcp' }
  Apuntar "blender-mcp: $mcpExe"
} else { "Ya estaba: $mcpExe" }

# A partir de aquí se redirige la salida de error de programas externos: en PowerShell 5.1, con 'Stop', cualquier
# aviso suyo por stderr abortaría el script. Los fallos se comprueban a mano (código de salida o texto esperado).
$ErrorActionPreference = 'Continue'

Paso 'Complemento MCP en el Blender portable'
$bDir = (Get-ChildItem "$Apps\Blender" -Directory | Where-Object { Test-Path "$($_.FullName)\blender.exe" } | Select-Object -First 1).FullName
$addons = "$bDir\portable\scripts\addons"
New-Item -ItemType Directory -Force $addons | Out-Null
Copy-Item "$Apps\Descargas\blender_mcp_addon.py" "$addons\blender_mcp_addon.py" -Force
$activar = "$Apps\Temp\activar-blender-mcp.py"
@'
import bpy, addon_utils
addon_utils.enable("blender_mcp_addon", default_set=True, persistent=True)
bpy.ops.wm.save_userpref()
print("ADDON_ACTIVO", "blender_mcp_addon" in bpy.context.preferences.addons)
'@ | Set-Content $activar -Encoding ascii
$salida = & "$bDir\blender.exe" -b --python $activar 2>&1 | Out-String
if ($salida -notmatch 'ADDON_ACTIVO True') { throw "No se pudo activar el complemento:`n$salida" }
Apuntar "complemento blender_mcp_addon activado en el Blender portable ($addons)"

Paso 'MCP en Claude (ámbito de usuario)'
if (-not (Get-Command claude -ErrorAction SilentlyContinue)) { throw 'No encuentro el comando claude' }
$vc = (Get-ChildItem "$Apps\vectorcraft" -Recurse -Filter vectorcraft-cli.exe | Select-Object -First 1).FullName
$servidores = [ordered]@{ blender = @($mcpExe); vectorcraft = @($vc, 'mcp') }
foreach ($n in $servidores.Keys) {
  & claude mcp get $n *> $null
  if ($LASTEXITCODE -eq 0) { "  = ya existe el MCP $n; no se toca"; continue }
  $cmd = $servidores[$n]
  & claude mcp add --scope user $n -- @cmd
  if ($LASTEXITCODE -ne 0) { throw "No se pudo añadir el MCP $n" }
  Apuntar "MCP de Claude añadido: $n -> $($cmd -join ' ')"
}

Paso 'Plugin de Figma'
& claude plugin install figma@claude-plugins-official 2>&1 | Out-String
if ($LASTEXITCODE -eq 0) { Apuntar 'plugin de Claude instalado: figma@claude-plugins-official' }
else { 'AVISO: no se pudo instalar el plugin de Figma desde aquí; en Claude: /plugin install figma@claude-plugins-official' }

Paso 'Comprobación'
& claude mcp list 2>&1 | Select-String -Pattern 'blender|vectorcraft'
