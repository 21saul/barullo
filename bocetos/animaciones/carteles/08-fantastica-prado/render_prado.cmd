@echo off
rem (ojo: las variables de cmd no distinguen mayusculas; B y b eran la misma)
rem Cola del cartel Prado (03-11-2026, relanzada 18:20 con la escena v3 a 64 muestras): story y feed, cada uno en dos pasadas (world = prado sin nombres, names = solo
rem los nombres con el resto en holdout) para poder cambiar el line-up sin repetir el prado. 600 fotogramas (10 s a
rem 60 fps) en bloques de 20, cada bloque en un Blender nuevo (esta iGPU se degrada en procesos largos). Resumible:
rem un bloque se salta si su ultimo fotograma existe y prado.py no sobrescribe los que ya hay. Lanzar como proceso
rem independiente (WMI) y con vigia_prado.cmd. Salidas en C:\Users\Veintiuno\barullo-render\carteles\fantastica-prado.
set BL="C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"
set P=Z:\home\ddev\www\barullo\bocetos\animaciones\carteles\08-fantastica-prado\prado.py
set R=C:/Users/Veintiuno/barullo-render/carteles/fantastica-prado
set Q=%R%/status.txt
set S=engine=cycles samples=64 minspp=12 thr=0.03 grass=30000 child=8 tile=512 oidncpu=1 fps=60 loop=10
echo %date% %time% cola: inicio>> %Q%
set /a RONDA=0
:ronda
set /a RONDA+=1
call :pasada story world
call :pasada story names
call :pasada feed world
call :pasada feed names
rem si Blender murio (memoria: la iGPU comparte la RAM), quedan huecos: otra ronda tras 2 min, hasta 40
set FALTAN=0
for %%F in (story feed) do for %%L in (world names) do call :cuenta %%F %%L
if %FALTAN% GTR 0 (
  echo %date% %time% ronda %RONDA%: faltan %FALTAN% fotogramas, se repite>> %Q%
  if %RONDA% LSS 40 (
    timeout /t 120 /nobreak >nul
    goto ronda
  )
)
echo %date% %time% cola: fin>> %Q%
echo %date% %time% prado>> C:/Users/Veintiuno/barullo-render/gpu-libre.txt
goto :eof

:cuenta
set N=0
set DD=%R:/=\%
for %%f in ("%DD%\%1_%2\f_*.png") do set /a N+=1
set /a FALTAN+=600-N
goto :eof

:pasada
set D=%R%/%1_%2
set DW=%D:/=\%
if not exist "%DW%" mkdir "%DW%"
for /L %%a in (1,20,600) do call :bloque %1 %2 %%a
goto :eof

:bloque
set /a END=%3+19
set pad=0000%END%
set pad=%pad:~-4%
if exist %D%/f_%pad%.png goto :eof
:libre
powershell -NoProfile -Command "exit [int][bool](Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'blender.exe' -and $_.CommandLine -like '* -b *' })"
if errorlevel 1 (
  timeout /t 60 /nobreak >nul
  goto libre
)
echo %date% %time% %1 %2 %3-%END%>> %Q%
%BL% -b --factory-startup --python "%P%" -- fmt=%1 layer=%2 %S% a=%3 b=%END% anim=%D% >> %R%/log_%1_%2.txt 2>&1
goto :eof
