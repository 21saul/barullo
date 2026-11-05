@echo off
rem Prueba v2 por CPU (la GPU es de la cola). --background y no -b para no parar la cola.
rem Uso: v2_test.cmd <sufijo> "<args extra clave=valor ...>"  (entre comillas: cmd parte los = si van sueltos)
set R=C:\Users\Veintiuno\barullo-render\carteles\fantastica-prado\sketch
set N=%1
set X=%~2
echo %date% %time% inicio %N% [%X%]> %R%\v2_%N%.status
"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" --background --factory-startup -t 8 --python "Z:\home\ddev\www\barullo\bocetos\animaciones\carteles\08-fantastica-prado\prado_v2.py" -- fmt=story layer=all engine=cycles grass=30000 child=8 tile=512 oidncpu=1 fps=60 loop=10 frame=330 still=C:/Users/Veintiuno/barullo-render/carteles/fantastica-prado/sketch/v2_%N%.png %X% --cycles-device CPU > %R%\v2_%N%.log 2>&1
echo %date% %time% fin %errorlevel%>> %R%\v2_%N%.status
