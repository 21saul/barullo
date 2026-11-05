@echo off
rem Pruebas de punto de vista (27-10-2026, 640x360 a 24 muestras, ~1 min cada una): la taquilla (/entradas) y
rem alternativas para que el club y la galeria no se parezcan a la agenda ni a propon. Resultados en scratchpad/vistas.
set B="C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"
set R=C:/Users/Veintiuno/barullo-render/riad/vistas
set SRC=Z:/home/ddev/www/barullo/bocetos/animaciones/riad
set L=here=%SRC% wall_l=-2.9 wall_r=10.7 bolar=0.42 spk=1.15,0.9,5.7,1.3 mmz=3.5 crates=1.85,-0.3 rugsheen=0.15 engine=cycles quality=final tile=1024
set T=samples=24 thr=0.05 minspp=8 denoise=1 w=640 h=360
if not exist %R% mkdir "%R:/=\%"
cd /d "Z:\home\ddev\www\barullo\bocetos\animaciones\riad"
echo %date% %time% start>> %R%/status.txt
if not exist %R%/t1.png (
  echo %date% %time% t1>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% cam=persp backlight=2.0 lens=28 campos=8.9,2.6,1.5 camtgt=6.26,3.65,1.35 tag=v_t1 out=%R%/t1.png > %R%/t1.log 2>&1
)
if not exist %R%/t2.png (
  echo %date% %time% t2>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% cam=persp backlight=2.0 lens=32 campos=8.2,2.3,1.2 camtgt=6.3,3.62,1.45 tag=v_t2 out=%R%/t2.png > %R%/t2.log 2>&1
)
if not exist %R%/t3.png (
  echo %date% %time% t3>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% cam=persp backlight=2.0 lens=24 campos=9.6,1.9,1.6 camtgt=6.0,3.9,1.3 tag=v_t3 out=%R%/t3.png > %R%/t3.log 2>&1
)
if not exist %R%/c1.png (
  echo %date% %time% c1>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% cam=persp backlight=1.5 lens=24 campos=5.4,1.0,3.0 camtgt=2.9,3.9,0.1 tag=v_c1 out=%R%/c1.png > %R%/c1.log 2>&1
)
if not exist %R%/c2.png (
  echo %date% %time% c2>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% cam=persp backlight=1.5 lens=28 campos=4.8,0.4,2.4 camtgt=3.0,3.2,0.3 tag=v_c2 out=%R%/c2.png > %R%/c2.log 2>&1
)
if not exist %R%/c3.png (
  echo %date% %time% c3>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% cam=persp backlight=1.5 lens=22 campos=3.6,0.2,3.2 camtgt=2.7,3.6,0.0 tag=v_c3 out=%R%/c3.png > %R%/c3.log 2>&1
)
if not exist %R%/g4.png (
  echo %date% %time% g4>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% cam=persp backlight=2.0 lens=28 campos=4.6,5.0,1.5 camtgt=2.0,7.0,1.8 tag=v_g4 out=%R%/g4.png > %R%/g4.log 2>&1
)
if not exist %R%/g5.png (
  echo %date% %time% g5>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% cam=persp backlight=2.0 lens=30 campos=4.2,4.4,1.45 camtgt=1.8,7.0,1.85 tag=v_g5 out=%R%/g5.png > %R%/g5.log 2>&1
)
echo %date% %time% done>> %R%/status.txt
