@echo off
rem Copia de producción de la web para medirla como la verá la gente: sincroniza src y public desde la copia que sirve
rem el dev server, construye, arranca en el puerto 3002 (proceso aparte, sobrevive al cierre de esta ventana) y
rem calienta el optimizador de imágenes. Uso: tools\web\produccion.cmd  (desde cualquier sitio)
rem Requisitos: C:\DEV\barullo-prod existe con node_modules como enlace a C:\DEV\barullo\node_modules y
rem `turbopack: { root: "C:/DEV" }` en su next.config.ts (ver docs/fluidez.md).
setlocal
set SRC=C:\DEV\barullo
set DST=C:\DEV\barullo-prod
set LOG=C:\Users\Veintiuno\barullo-render\web\prod3002.log
set NODE_OPTIONS=--max-old-space-size=1536

robocopy %SRC%\src %DST%\src /E /NFL /NDL /NJH /NJS /NP >nul
robocopy %SRC%\public %DST%\public /E /NFL /NDL /NJH /NJS /NP >nul
cd /d %DST%
call npx next build || exit /b 1

rem Para el servidor anterior (el proceso que escucha en el 3002 y su padre, el `next start` que lo lanzó) y arranca el nuevo.
powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 3002 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique | ForEach-Object { $c = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $_); if ($c -and $c.ParentProcessId) { $pp = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $c.ParentProcessId); if ($pp -and $pp.Name -match 'node|cmd') { Stop-Process -Id $pp.ProcessId -Force -ErrorAction SilentlyContinue } }; Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }"
timeout /t 2 /nobreak >nul
set "CMDLINE=cmd.exe /c cd /d %DST% && npx next start -p 3002 >> %LOG% 2>&1"
powershell -NoProfile -Command "Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{CommandLine=$env:CMDLINE} | Out-Null"

rem Espera a que responda y calienta las imágenes de todo el sitio (sitemap).
powershell -NoProfile -Command "for ($i=0; $i -lt 40; $i++) { try { if ((Invoke-WebRequest -UseBasicParsing http://localhost:3002/ -TimeoutSec 10).StatusCode -eq 200) { break } } catch {}; Start-Sleep 2 }"
node Z:\home\ddev\www\barullo\tools\web\calentar_imagenes.cjs http://localhost:3002 --sitemap / /agenda /club /galeria /contacto /entradas /eventos-privados /links
echo producción lista en http://localhost:3002
