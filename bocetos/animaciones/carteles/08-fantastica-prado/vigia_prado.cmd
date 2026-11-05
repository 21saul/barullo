@echo off
rem Vigia de render_prado.cmd: si la cola no esta en marcha y no ha terminado ("cola: fin"), la relanza; mira cada
rem 5 minutos (la memoria de este PC ha matado colas enteras). Para pausar de verdad: parar este vigia y la cola.
set S=C:\Users\Veintiuno\barullo-render\carteles\fantastica-prado\status.txt
:loop
findstr /c:"cola: fin" "%S%" >nul && goto :eof
powershell -NoProfile -Command "exit [int][bool](Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'cmd.exe' -and $_.CommandLine -like '*render_prado.cmd*' })"
if errorlevel 1 goto espera
echo %date% %time% vigia: la cola no estaba en marcha, se relanza>> "%S%"
start "" /b cmd.exe /c "Z:\home\ddev\www\barullo\bocetos\animaciones\carteles\08-fantastica-prado\render_prado.cmd"
:espera
timeout /t 300 /nobreak >nul
goto loop
