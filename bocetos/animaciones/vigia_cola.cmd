@echo off
rem Vigia de la cola (29-10-2026): si render_cola.cmd no esta en marcha y la cola no ha terminado ("cola: fin"),
rem la relanza; mira cada 5 minutos. El 29-10 a las 13:23 la memoria del sistema se agoto y Windows dejo morir la cola
rem y su Blender: sin vigia, todo quedaba parado hasta que alguien lo viera. Para pausar de verdad, parar este vigia
rem ademas de la cola.
set S=C:\Users\Veintiuno\barullo-render\riad\cola_status.txt
:loop
findstr /c:"cola: fin" "%S%" >nul && goto :eof
powershell -NoProfile -Command "exit [int][bool](Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'cmd.exe' -and $_.CommandLine -like '*render_cola.cmd*' })"
if errorlevel 1 goto espera
echo %date% %time% vigia: la cola no estaba en marcha, se relanza>> "%S%"
start "" /b cmd.exe /c "Z:\home\ddev\www\barullo\bocetos\animaciones\render_cola.cmd"
:espera
timeout /t 300 /nobreak >nul
goto loop
