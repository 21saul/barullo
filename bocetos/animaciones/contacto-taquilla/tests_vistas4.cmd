@echo off
rem Cuarta tanda (27-10-2026, galeria g4 con verticales rectas y sus versiones verticales 4:5, 640x360 a 24 muestras, ~1 min cada una): la taquilla (/entradas) y
rem alternativas para que el club y la galeria no se parezcan a la agenda ni a propon. Resultados en scratchpad/vistas.
set B="C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"
set R=C:/Users/Veintiuno/barullo-render/riad/vistas
set SRC=Z:/home/ddev/www/barullo/bocetos/animaciones/riad
set L=here=%SRC% wall_l=-2.9 wall_r=10.7 bolar=0.42 spk=1.15,0.9,5.7,1.3 mmz=3.5 crates=1.85,-0.3 rugsheen=0.15 engine=cycles quality=final tile=1024
set T=samples=24 thr=0.05 minspp=8 denoise=1 w=640 h=360
if not exist %R% mkdir "%R:/=\%"
cd /d "Z:\home\ddev\www\barullo\bocetos\animaciones\riad"
if not exist %R%/g4b.png (
  echo %date% %time% g4b>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% cam=persp backlight=2.0 lens=28 campos=4.6,5.0,1.5 camtgt=2.0,7.0,1.5 shifty=0.12 tag=v_g4b out=%R%/g4b.png > %R%/g4b.log 2>&1
)
if not exist %R%/gm1.png (
  echo %date% %time% gm1>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% cam=persp backlight=2.0 lens=24 fit=v campos=4.1,5.5,1.45 camtgt=2.2,7.0,1.45 shifty=0.08 w=432 h=540 tag=v_gm1 out=%R%/gm1.png > %R%/gm1.log 2>&1
)
if not exist %R%/gm2.png (
  echo %date% %time% gm2>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% cam=persp backlight=2.0 lens=26 fit=v campos=4.4,5.1,1.5 camtgt=2.0,7.0,1.5 shifty=0.1 w=432 h=540 tag=v_gm2 out=%R%/gm2.png > %R%/gm2.log 2>&1
)
echo %date% %time% done4>> %R%/status.txt
