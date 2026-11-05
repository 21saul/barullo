@echo off
rem Vista previa: fotograma 330 del story con todas las capas, por CPU (la GPU es de la cola). Usa --background y no -b
rem para que render_prado.cmd (que espera a cualquier "blender -b") no se pare por este proceso.
set R=C:\Users\Veintiuno\barullo-render\carteles\fantastica-prado\sketch
echo %date% %time% inicio> %R%\still_cpu_330.status
"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" --background --factory-startup -t 8 --python "Z:\home\ddev\www\barullo\bocetos\animaciones\carteles\08-fantastica-prado\prado.py" -- fmt=story layer=all engine=cycles samples=32 minspp=8 thr=0.05 grass=30000 child=8 tile=512 oidncpu=1 fps=60 loop=10 frame=330 still=C:/Users/Veintiuno/barullo-render/carteles/fantastica-prado/sketch/c06_story_330_cpu.png --cycles-device CPU > %R%\still_cpu_330.log 2>&1
echo %date% %time% fin %errorlevel%>> %R%\still_cpu_330.status
