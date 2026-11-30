@echo off
rem Arranca el backend (API + panel de administracion) y la web, cada uno en su ventana.
rem Antes de arrancar el backend aplica las migraciones pendientes de la base de datos.
rem Para pararlos, cierra las dos ventanas.
setlocal
set "RAIZ=%~dp0"
set "NODE_BACKEND=C:\Users\DJ\.config\herd\bin\nvm\v26.13.1"

if not exist "%NODE_BACKEND%\node.exe" (
  echo No encuentro Node 26 en %NODE_BACKEND%
  echo El backend lo necesita. Corrige la ruta NODE_BACKEND en este fichero.
  pause
  exit /b 1
)

start "Barullo - backend (API + panel)" /D "%RAIZ%backend" cmd /k "set "PATH=%NODE_BACKEND%;%PATH%" && npm run db:deploy && npm run dev"

rem Unos segundos de ventaja al backend: la web le pide el contenido al arrancar.
timeout /t 5 /nobreak >nul

start "Barullo - web" /D "%RAIZ%" cmd /k "npm run dev"

echo.
echo   Web:    http://localhost:3000
echo   Panel:  http://127.0.0.1:4000/admin/
echo   API:    http://127.0.0.1:4000/api/v1
echo.
echo Cada uno corre en su ventana. Cierralas para pararlos.
timeout /t 8 >nul
endlocal
