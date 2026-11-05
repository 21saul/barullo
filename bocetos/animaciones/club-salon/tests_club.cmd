@echo off
rem Pruebas de encuadre para el heroe de /club (El club = el salon del riad: alfombra, pufs, bandeja, arco). 640x360, 24 muestras.
set B="C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"
set R=C:/Users/Veintiuno/barullo-render/riad/club
set SRC=Z:/home/ddev/www/barullo/bocetos/animaciones/riad
set L=here=%SRC% wall_l=-2.9 wall_r=10.7 bolar=0.42 spk=1.15,0.9,5.7,1.3 mmz=3.5 crates=1.85,-0.3 rugsheen=0.15 engine=cycles quality=final tile=1024
set T=samples=24 thr=0.05 minspp=8 denoise=1 w=640 h=360
cd /d "Z:\home\ddev\www\barullo\bocetos\animaciones\riad"
echo %date% %time% start>> %R%/tests_status.txt
if not exist %R%/test_a_salon.png (
  echo %date% %time% a_salon>> %R%/tests_status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% cam=persp lens=30 campos=6.0,-0.6,1.05 camtgt=3.0,2.6,0.7 shifty=0.04 backlight=1.5 tag=t_a_salon out=%R%/test_a_salon.png > %R%/test_a_salon.log 2>&1
)
if not exist %R%/test_b_alfombra.png (
  echo %date% %time% b_alfombra>> %R%/tests_status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% cam=persp lens=28 campos=2.7,0.2,0.8 camtgt=2.7,5.5,1.0 shifty=0.05 backlight=1.5 tag=t_b_alfombra out=%R%/test_b_alfombra.png > %R%/test_b_alfombra.log 2>&1
)
if not exist %R%/test_c_arco.png (
  echo %date% %time% c_arco>> %R%/tests_status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% cam=persp lens=32 campos=5.3,1.6,1.3 camtgt=5.45,7.0,1.35 shifty=0.03 backlight=1.5 tag=t_c_arco out=%R%/test_c_arco.png > %R%/test_c_arco.log 2>&1
)
if not exist %R%/test_d_bola.png (
  echo %date% %time% d_bola>> %R%/tests_status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% cam=persp lens=24 campos=4.2,1.2,0.9 camtgt=2.75,4.5,2.4 shifty=0.0 backlight=1.5 tag=t_d_bola out=%R%/test_d_bola.png > %R%/test_d_bola.log 2>&1
)
echo %date% %time% done>> %R%/tests_status.txt
