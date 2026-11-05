@echo off
rem Cola maestra de los renders del riad (27-10-2026; el usuario: todos los heroes y sus viajes a calidad maxima, tarde
rem lo que tarde, y que cada heroe se distinga de los demas). Sustituye a render_hq_all/render_next_all/gpu_libre. Orden:
rem   1. la agenda: el viaje apaisado (si falta) y el vertical;
rem   2. los fijos que faltan (galeria, club v2, contacto/taquilla): todas las secciones tienen heroe cuanto antes y los
rem      puntos de vista se revisan antes de gastar 13 h en cada viaje;
rem   3. vistas previas de los caminos y, tras revisarlas (riad/viajes-ok.txt), los viajes: club, contacto, galeria;
rem   4. libera la GPU (gpu-libre.txt) para el render de la lata de la otra sesion.
rem Todo es resumible (cada paso se salta si su ultimo fichero existe): relanzar este .cmd si se corta.
rem Las salidas van a C:\Users\Veintiuno\barullo-render\riad\<heroe> (local y permanente: no la carpeta temporal de
rem una sesion de Claude, que puede desaparecer).
set A=Z:\home\ddev\www\barullo\bocetos\animaciones
set C=C:/Users/Veintiuno/barullo-render/riad
set Q=%C%/cola_status.txt
echo %date% %time% cola: inicio>> %Q%
:libre
rem si hay otro blender -b en marcha (pruebas, otra sesion), espera a que acabe: dos renders a la vez van a la mitad
powershell -NoProfile -Command "exit [int][bool](Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'blender.exe' -and $_.CommandLine -like '* -b *' })"
if errorlevel 1 (
  timeout /t 60 /nobreak >nul
  goto libre
)
echo %date% %time% cola: agenda>> %Q%
call "%A%\agenda-cabina\render_travel_hq.cmd"
call "%A%\publicar.cmd" cabina narrow
echo %date% %time% cola: fijos galeria>> %Q%
call "%A%\galeria-cuadros\render_galeria.cmd" stills
call "%A%\publicar.cmd" galeria
echo %date% %time% cola: fijos club v2>> %Q%
call "%A%\club-salon\render_club_v2.cmd" stills
call "%A%\publicar.cmd" club
echo %date% %time% cola: fijos contacto (taquilla)>> %Q%
call "%A%\contacto-taquilla\render_taquilla.cmd" stills
call "%A%\publicar.cmd" taquilla
echo %date% %time% cola: vistas previas de los caminos>> %Q%
call "%A%\riad\preview_paths.cmd"
rem los viajes esperan a que se revisen las vistas previas (riad/viajes-ok.txt) hasta 90 min; si nadie contesta, siguen
set /a W=0
:revision
if exist %C%/viajes-ok.txt goto viajes
if %W% geq 90 goto viajes
timeout /t 60 /nobreak >nul
set /a W+=1
goto revision
:viajes
echo %date% %time% cola: viajes (revision %W% min)>> %Q%
echo %date% %time% cola: viajes club>> %Q%
call "%A%\club-salon\render_club_v2.cmd"
call "%A%\publicar.cmd" club
echo %date% %time% cola: viajes contacto (taquilla)>> %Q%
call "%A%\contacto-taquilla\render_taquilla.cmd"
call "%A%\publicar.cmd" taquilla
echo %date% %time% cola: viajes galeria>> %Q%
call "%A%\galeria-cuadros\render_galeria.cmd"
call "%A%\publicar.cmd" galeria
echo %date% %time% cola: fin>> %Q%
echo GPU libre: la cadena de viajes de camara (barullo-da) termino el %date% a las %time%.> "C:\Users\Veintiuno\barullo-render\gpu-libre.txt"
