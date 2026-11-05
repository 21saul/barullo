@echo off
rem Variantes del encuadre A (el salon) con la esquina inferior izquierda libre para el titulo, y el vertical 4:5. 640x360 / 384x480, 24 muestras.
set B="C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"
set R=C:/Users/Veintiuno/barullo-render/riad/club
set SRC=Z:/home/ddev/www/barullo/bocetos/animaciones/riad
set L=here=%SRC% wall_l=-2.9 wall_r=10.7 bolar=0.42 spk=1.15,0.9,5.7,1.3 mmz=3.5 crates=1.85,-0.3 rugsheen=0.15 engine=cycles quality=final tile=1024
set T=samples=24 thr=0.05 minspp=8 denoise=1
cd /d "Z:\home\ddev\www\barullo\bocetos\animaciones\riad"
echo %date% %time% start>> %R%/tests2_status.txt
if not exist %R%/test_a2_salon.png (
  echo %date% %time% a2>> %R%/tests2_status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% w=640 h=360 cam=persp lens=30 campos=5.4,-1.0,1.0 camtgt=2.5,2.7,0.75 shifty=0.04 backlight=1.5 tag=t_a2 out=%R%/test_a2_salon.png > %R%/test_a2_salon.log 2>&1
)
if not exist %R%/test_a3_salon.png (
  echo %date% %time% a3>> %R%/tests2_status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% w=640 h=360 cam=persp lens=26 campos=6.2,0.1,1.15 camtgt=2.8,2.8,0.7 shifty=0.05 backlight=1.5 tag=t_a3 out=%R%/test_a3_salon.png > %R%/test_a3_salon.log 2>&1
)
if not exist %R%/test_a_movil.png (
  echo %date% %time% a_movil>> %R%/tests2_status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% w=384 h=480 cam=persp lens=30 fit=v campos=5.6,-0.6,1.15 camtgt=2.9,2.9,0.85 shifty=0.02 backlight=1.5 tag=t_am out=%R%/test_a_movil.png > %R%/test_a_movil.log 2>&1
)
echo %date% %time% done>> %R%/tests2_status.txt
