@echo off
rem Segunda tanda de «La cabina»: el fijo vertical en 4:5 (1080x1350, el heroe de movil se ve entero en una caja de
rem 100vw x 1,25), su separacion del neon, y los dos viajes de camara home -> cabina (48 fotogramas, 24 fps).
rem Resumible. Lanzar cuando acabe render_cabina.cmd (comparte GPU).
set B="C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"
set R=C:/Users/Veintiuno/barullo-render/riad/cabina
set SRC=Z:/home/ddev/www/barullo/bocetos/animaciones/riad
set L=here=%SRC% wall_l=-2.9 wall_r=10.7 bolar=0.42 spk=1.15,0.9,5.7,1.3 mmz=3.5 crates=1.85,-0.3 rugsheen=0.15 backlight=0.5 engine=cycles quality=final tile=1024
set S=samples=512 thr=0.006 minspp=48
set T=travel=1 frames=48 samples=96 thr=0.02 minspp=16 denoise=1 far=40
set W=cam=persp lens=28 campos=4.4,0.5,1.2 camtgt=1.1,2.9,1.25 shifty=0.06
set N=cam=persp lens=32 fit=v campos=4.8,0.35,1.55 camtgt=1.05,2.9,1.2 shifty=0.02
cd /d "Z:\home\ddev\www\barullo\bocetos\animaciones\riad"
echo %date% %time% start>> %R%/cabina2_status.txt
if not exist %R%/cabina_n45.png (
  echo %date% %time% narrow 4:5 still>> %R%/cabina2_status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %S% %N% w=1080 h=1350 tag=cab_m out=%R%/cabina_n45.png > %R%/cabina_n45.log 2>&1
)
if not exist %R%/cab_m_base_half.png (
  echo %date% %time% narrow comp>> %R%/cabina2_status.txt
  %B% -b --factory-startup --python comp.py -- exr=%R%/cabina_n45.exr w=1080 h=1350 out=%R% tag=cab_m > %R%/cabina_comp_n45.log 2>&1
)
if not exist %R%/travel_w/f_0047.png (
  echo %date% %time% wide travel>> %R%/cabina2_status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% %W% w=1920 h=800 ortho=14.4 htgt=3.40,3.80,1.62 tag=trv_w out=%R%/travel_w/f_ > %R%/travel_w.log 2>&1
)
if not exist %R%/travel_n/f_0047.png (
  echo %date% %time% narrow travel>> %R%/cabina2_status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% %N% w=1080 h=1350 ortho=9.4 htgt=3.41,3.76,1.84 tag=trv_n out=%R%/travel_n/f_ > %R%/travel_n.log 2>&1
)
echo %date% %time% done>> %R%/cabina2_status.txt
