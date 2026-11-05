@echo off
rem ?La cabina?, heroe de /agenda: la escena del riad (riad2.py) con camara en perspectiva. Dos fijos con sus pases de
rem luz y la separacion del neon (comp.py). Resumible: cada paso se salta si su salida existe.
set B="C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"
set R=C:/Users/Veintiuno/barullo-render/riad/cabina
set SRC=Z:/home/ddev/www/barullo/bocetos/animaciones/riad
set L=here=%SRC% wall_l=-2.9 wall_r=10.7 bolar=0.42 spk=1.15,0.9,5.7,1.3 mmz=3.5 crates=1.85,-0.3 rugsheen=0.15 backlight=0.5 engine=cycles quality=final tile=1024
set S=samples=512 thr=0.006 minspp=48
set W=cam=persp lens=28 campos=4.4,0.5,1.2 camtgt=1.1,2.9,1.25 shifty=0.06 w=3200 h=1800
set N=cam=persp lens=26 fit=v campos=4.3,0.5,2.0 camtgt=1.05,3.35,0.95 w=1080 h=1920
cd /d "Z:\home\ddev\www\barullo\bocetos\animaciones\riad"
echo %date% %time% start>> %R%/cabina_status.txt
if not exist %R%/cabina_w.png (
  echo %date% %time% wide still>> %R%/cabina_status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %S% %W% tag=cab_w out=%R%/cabina_w.png > %R%/cabina_w.log 2>&1
)
if not exist %R%/cab_w_base_half.png (
  echo %date% %time% wide comp>> %R%/cabina_status.txt
  %B% -b --factory-startup --python comp.py -- exr=%R%/cabina_w.exr w=3200 h=1800 out=%R% tag=cab_w > %R%/cabina_comp_w.log 2>&1
)
if not exist %R%/cabina_n.png (
  echo %date% %time% narrow still>> %R%/cabina_status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %S% %N% tag=cab_n out=%R%/cabina_n.png > %R%/cabina_n.log 2>&1
)
if not exist %R%/cab_n_base_half.png (
  echo %date% %time% narrow comp>> %R%/cabina_status.txt
  %B% -b --factory-startup --python comp.py -- exr=%R%/cabina_n.exr w=1080 h=1920 out=%R% tag=cab_n > %R%/cabina_comp_n.log 2>&1
)
echo %date% %time% done>> %R%/cabina_status.txt