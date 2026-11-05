@echo off
rem Pruebas de encuadre para los heroes de /galeria (la pared de cuadros) y /eventos-privados (el arco). 640x360, 24 muestras.
set B="C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"
set R=C:/Users/Veintiuno/barullo-render/riad/next
set SRC=Z:/home/ddev/www/barullo/bocetos/animaciones/riad
set L=here=%SRC% wall_l=-2.9 wall_r=10.7 bolar=0.42 spk=1.15,0.9,5.7,1.3 mmz=3.5 crates=1.85,-0.3 rugsheen=0.15 engine=cycles quality=final tile=1024
set T=samples=24 thr=0.05 minspp=8 denoise=1 w=640 h=360
cd /d "Z:\home\ddev\www\barullo\bocetos\animaciones\riad"
echo %date% %time% start>> %R%/status.txt
if not exist %R%/g1.png (
  echo %date% %time% g1>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% cam=persp lens=35 campos=2.6,2.6,1.5 camtgt=2.4,7.0,1.9 shifty=0.03 backlight=2.0 tag=t_g1 out=%R%/g1.png > %R%/g1.log 2>&1
)
if not exist %R%/g2.png (
  echo %date% %time% g2>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% cam=persp lens=28 campos=0.9,4.6,1.4 camtgt=3.2,7.0,1.8 shifty=0.03 backlight=2.0 tag=t_g2 out=%R%/g2.png > %R%/g2.log 2>&1
)
if not exist %R%/g3.png (
  echo %date% %time% g3>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% cam=persp lens=24 campos=3.2,3.6,0.7 camtgt=2.3,7.0,2.2 shifty=0.0 backlight=2.0 tag=t_g3 out=%R%/g3.png > %R%/g3.log 2>&1
)
if not exist %R%/p2.png (
  echo %date% %time% p2>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% cam=persp lens=30 campos=3.6,3.0,1.2 camtgt=5.6,7.0,1.4 shifty=0.03 backlight=2.0 tag=t_p2 out=%R%/p2.png > %R%/p2.log 2>&1
)
if not exist %R%/p3.png (
  echo %date% %time% p3>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% cam=persp lens=40 campos=5.45,3.6,1.2 camtgt=5.45,7.0,1.5 shifty=0.02 backlight=2.0 tag=t_p3 out=%R%/p3.png > %R%/p3.log 2>&1
)
echo %date% %time% done>> %R%/status.txt
