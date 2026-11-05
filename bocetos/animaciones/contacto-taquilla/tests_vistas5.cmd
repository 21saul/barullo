@echo off
rem Quinta tanda (27-10-2026, taquilla frontal y cerrada sin el arco; propon sin la taquilla, 640x360 a 24 muestras, ~1 min cada una): la taquilla (/entradas) y
rem alternativas para que el club y la galeria no se parezcan a la agenda ni a propon. Resultados en scratchpad/vistas.
set B="C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"
set R=C:/Users/Veintiuno/barullo-render/riad/vistas
set SRC=Z:/home/ddev/www/barullo/bocetos/animaciones/riad
set L=here=%SRC% wall_l=-2.9 wall_r=10.7 bolar=0.42 spk=1.15,0.9,5.7,1.3 mmz=3.5 crates=1.85,-0.3 rugsheen=0.15 engine=cycles quality=final tile=1024
set T=samples=24 thr=0.05 minspp=8 denoise=1 w=640 h=360
if not exist %R% mkdir "%R:/=\%"
cd /d "Z:\home\ddev\www\barullo\bocetos\animaciones\riad"
if not exist %R%/t7.png (
  echo %date% %time% t7>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% cam=persp backlight=1.0 lens=50 campos=8.94,1.77,1.5 camtgt=6.3,3.62,1.35 tag=v_t7 out=%R%/t7.png > %R%/t7.log 2>&1
)
if not exist %R%/t8.png (
  echo %date% %time% t8>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% cam=persp backlight=1.0 lens=45 campos=8.7,1.85,1.35 camtgt=6.28,3.62,1.42 tag=v_t8 out=%R%/t8.png > %R%/t8.log 2>&1
)
if not exist %R%/t9.png (
  echo %date% %time% t9>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% cam=persp backlight=1.0 lens=55 campos=9.2,1.9,1.55 camtgt=6.25,3.75,1.35 tag=v_t9 out=%R%/t9.png > %R%/t9.log 2>&1
)
if not exist %R%/p4.png (
  echo %date% %time% p4>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% cam=persp backlight=2.0 next=70 archl=22 lens=42 campos=5.3,1.6,1.3 camtgt=5.45,7.0,1.35 shifty=0.03 tag=v_p4 out=%R%/p4.png > %R%/p4.log 2>&1
)
echo %date% %time% done5>> %R%/status.txt
