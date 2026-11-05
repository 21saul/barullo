@echo off
rem Segunda tanda (27-10-2026, taquilla mas cerrada sobre el quiosco, 640x360 a 24 muestras, ~1 min cada una): la taquilla (/entradas) y
rem alternativas para que el club y la galeria no se parezcan a la agenda ni a propon. Resultados en scratchpad/vistas.
set B="C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"
set R=C:/Users/Veintiuno/barullo-render/riad/vistas
set SRC=Z:/home/ddev/www/barullo/bocetos/animaciones/riad
set L=here=%SRC% wall_l=-2.9 wall_r=10.7 bolar=0.42 spk=1.15,0.9,5.7,1.3 mmz=3.5 crates=1.85,-0.3 rugsheen=0.15 engine=cycles quality=final tile=1024
set T=samples=24 thr=0.05 minspp=8 denoise=1 w=640 h=360
if not exist %R% mkdir "%R:/=\%"
cd /d "Z:\home\ddev\www\barullo\bocetos\animaciones\riad"
if not exist %R%/t4.png (
  echo %date% %time% t4>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% cam=persp backlight=1.0 lens=35 campos=8.15,2.05,1.62 camtgt=6.3,3.62,1.38 tag=v_t4 out=%R%/t4.png > %R%/t4.log 2>&1
)
if not exist %R%/t5.png (
  echo %date% %time% t5>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% cam=persp backlight=1.0 lens=40 campos=8.55,1.75,1.6 camtgt=6.3,3.62,1.4 tag=v_t5 out=%R%/t5.png > %R%/t5.log 2>&1
)
if not exist %R%/t6.png (
  echo %date% %time% t6>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% cam=persp backlight=1.0 lens=30 campos=7.75,2.2,1.55 camtgt=6.35,3.6,1.35 tag=v_t6 out=%R%/t6.png > %R%/t6.log 2>&1
)
echo %date% %time% done2>> %R%/status.txt
