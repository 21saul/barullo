@echo off
rem Sexta tanda (27-10-2026, versiones verticales 4:5 de los planos elegidos, 640x360 a 24 muestras, ~1 min cada una): la taquilla (/entradas) y
rem alternativas para que el club y la galeria no se parezcan a la agenda ni a propon. Resultados en scratchpad/vistas.
set B="C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"
set R=C:/Users/Veintiuno/barullo-render/riad/vistas
set SRC=Z:/home/ddev/www/barullo/bocetos/animaciones/riad
set L=here=%SRC% wall_l=-2.9 wall_r=10.7 bolar=0.42 spk=1.15,0.9,5.7,1.3 mmz=3.5 crates=1.85,-0.3 rugsheen=0.15 engine=cycles quality=final tile=1024
set T=samples=24 thr=0.05 minspp=8 denoise=1 w=640 h=360
if not exist %R% mkdir "%R:/=\%"
cd /d "Z:\home\ddev\www\barullo\bocetos\animaciones\riad"
if not exist %R%/cm1.png (
  echo %date% %time% cm1>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% cam=persp backlight=1.5 lens=22 fit=v campos=5.0,-0.2,2.8 camtgt=3.3,2.6,0.25 w=432 h=540 tag=v_cm1 out=%R%/cm1.png > %R%/cm1.log 2>&1
)
if not exist %R%/cm2.png (
  echo %date% %time% cm2>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% cam=persp backlight=1.5 lens=24 fit=v campos=4.7,0.2,2.6 camtgt=3.2,2.7,0.3 w=432 h=540 tag=v_cm2 out=%R%/cm2.png > %R%/cm2.log 2>&1
)
if not exist %R%/tm1.png (
  echo %date% %time% tm1>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% cam=persp backlight=1.0 lens=26 fit=v campos=7.75,2.2,1.5 camtgt=6.35,3.6,1.3 w=432 h=540 tag=v_tm1 out=%R%/tm1.png > %R%/tm1.log 2>&1
)
if not exist %R%/tm2.png (
  echo %date% %time% tm2>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% cam=persp backlight=1.0 lens=24 fit=v campos=7.5,2.35,1.45 camtgt=6.35,3.6,1.25 w=432 h=540 tag=v_tm2 out=%R%/tm2.png > %R%/tm2.log 2>&1
)
if not exist %R%/gm3.png (
  echo %date% %time% gm3>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% cam=persp backlight=2.0 lens=24 fit=v campos=4.1,5.5,1.45 camtgt=2.45,7.0,1.45 shifty=0.08 w=432 h=540 tag=v_gm3 out=%R%/gm3.png > %R%/gm3.log 2>&1
)
if not exist %R%/pm0.png (
  echo %date% %time% pm0>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% cam=persp backlight=2.0 next=70 archl=22 lens=30 fit=v campos=5.4,2.6,1.3 camtgt=5.45,7.0,1.5 shifty=0.02 w=432 h=540 tag=v_pm0 out=%R%/pm0.png > %R%/pm0.log 2>&1
)
echo %date% %time% done6>> %R%/status.txt
