@echo off
rem Tercera tanda (27-10-2026, el club desde arriba con el salon delante, 640x360 a 24 muestras, ~1 min cada una): la taquilla (/entradas) y
rem alternativas para que el club y la galeria no se parezcan a la agenda ni a propon. Resultados en scratchpad/vistas.
set B="C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"
set R=C:/Users/Veintiuno/barullo-render/riad/vistas
set SRC=Z:/home/ddev/www/barullo/bocetos/animaciones/riad
set L=here=%SRC% wall_l=-2.9 wall_r=10.7 bolar=0.42 spk=1.15,0.9,5.7,1.3 mmz=3.5 crates=1.85,-0.3 rugsheen=0.15 engine=cycles quality=final tile=1024
set T=samples=24 thr=0.05 minspp=8 denoise=1 w=640 h=360
if not exist %R% mkdir "%R:/=\%"
cd /d "Z:\home\ddev\www\barullo\bocetos\animaciones\riad"
if not exist %R%/c4.png (
  echo %date% %time% c4>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% cam=persp backlight=1.5 lens=24 campos=5.3,-0.4,2.7 camtgt=3.2,2.9,0.2 tag=v_c4 out=%R%/c4.png > %R%/c4.log 2>&1
)
if not exist %R%/c5.png (
  echo %date% %time% c5>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% cam=persp backlight=1.5 lens=24 campos=5.6,-0.2,2.2 camtgt=3.0,2.9,0.35 tag=v_c5 out=%R%/c5.png > %R%/c5.log 2>&1
)
if not exist %R%/c6.png (
  echo %date% %time% c6>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% cam=persp backlight=1.5 lens=26 campos=4.7,-0.5,3.0 camtgt=3.1,2.8,0.1 tag=v_c6 out=%R%/c6.png > %R%/c6.log 2>&1
)
echo %date% %time% done3>> %R%/status.txt
