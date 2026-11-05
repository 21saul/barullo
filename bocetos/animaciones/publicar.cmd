@echo off
rem publicar.cmd <heroe> [wide|narrow]: lleva a las dos copias del sitio lo que haya de ese heroe (agenda-cabina/to_web.py):
rem los fijos y, si estan sus dos viajes, los clips y el interruptor de travel.ts; con wide/narrow, solo ese viaje.
rem Lo llama render_cola.cmd despues de cada paso, asi la web se pone al dia sola. Registro en riad/publicar.log.
set PATH=C:\Program Files\nodejs;C:\Users\Veintiuno\AppData\Local\Microsoft\WinGet\Packages\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\ffmpeg-8.0.1-full_build\bin;C:\Users\Veintiuno\AppData\Local\Microsoft\WindowsApps;%PATH%
set D=C:/Users/Veintiuno/barullo-render/riad
echo ==== %date% %time% %1 %2>> %D%/publicar.log
python "Z:\home\ddev\www\barullo\bocetos\animaciones\agenda-cabina\to_web.py" %D%/%1 %1 %2 >> %D%/publicar.log 2>&1
echo %date% %time% publicado %1 %2 (codigo %errorlevel%)>> %D%/cola_status.txt
