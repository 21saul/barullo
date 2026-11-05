@echo off
rem Segunda tanda de «La cabina»: el fijo vertical en 4:5 (1080x1350, el heroe de movil se ve entero en una caja de
rem 100vw x 1,25), su separacion del neon, y los dos viajes de camara home -> cabina (48 fotogramas, 24 fps).
rem Resumible. Lanzar cuando acabe render_cabina.cmd (comparte GPU).
set B="C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"
set R=C:/Users/Veintiuno/barullo-render/riad/cabina
set SRC=Z:/home/ddev/www/barullo/bocetos/animaciones/riad
set L=here=%SRC% wall_l=-2.9 wall_r=10.7 bolar=0.42 spk=1.15,0.9,5.7,1.3 mmz=3.5 crates=1.85,-0.3 rugsheen=0.15 backlight=0.5 engine=cycles quality=final tile=1024
set S=samples=512 thr=0.006 minspp=48
set T=travel=1 frames=60 samples=64 thr=0.03 minspp=12 denoise=1 far=120
set T2=travel=1 frames=60 samples=48 thr=0.035 minspp=12 denoise=1 far=120
set W=cam=persp lens=28 campos=4.4,0.5,1.2 camtgt=1.1,2.9,1.25 shifty=0.06
set N=cam=persp lens=32 fit=v campos=4.8,0.35,1.55 camtgt=1.05,2.9,1.2 shifty=0.02
cd /d "Z:\home\ddev\www\barullo\bocetos\animaciones\riad"
echo %date% %time% start>> %R%/cabina3_status.txt
if not exist %R%/cabina_n45.png (
  echo %date% %time% narrow 4:5 still>> %R%/cabina3_status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %S% %N% w=1080 h=1350 tag=cab_m out=%R%/cabina_n45.png > %R%/cabina_n45.log 2>&1
)
if not exist %R%/cab_m_base_half.png (
  echo %date% %time% narrow comp>> %R%/cabina3_status.txt
  %B% -b --factory-startup --python comp.py -- exr=%R%/cabina_n45.exr w=1080 h=1350 out=%R% tag=cab_m > %R%/cabina_comp_n45.log 2>&1
)
if not exist %R%/travel_w/f_0059.png (
  echo %date% %time% wide travel>> %R%/cabina3_status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% %W% w=1344 h=560 ortho=14.4 htgt=3.40,3.80,1.62 tag=trv_w out=%R%/travel_w/f_ > %R%/travel_w.log 2>&1
)
rem El panel del paves baja de 3,5 (home) a 0,5 (cabina) en la primera mitad: los fotogramas 0-29 del apaisado se rehacen.
if not exist %R%/travel_w/f_0029.png (
  echo %date% %time% wide travel ramp>> %R%/cabina3_status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% %W% w=1344 h=560 ortho=14.4 htgt=3.40,3.80,1.62 f0=0 f1=29 tag=trv_w out=%R%/travel_w/f_ > %R%/travel_w_ramp.log 2>&1
)
if not exist %R%/travel_n/f_0059.png (
  echo %date% %time% narrow travel>> %R%/cabina3_status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T2% %N% w=768 h=960 ortho=9.4 htgt=3.41,3.76,1.84 tag=trv_n out=%R%/travel_n/f_ > %R%/travel_n.log 2>&1
)
echo %date% %time% done>> %R%/cabina3_status.txt
