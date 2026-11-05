@echo off
rem Viajes de camara a calidad maxima (peticion del usuario, 27-10-2026): 60 fotogramas por segundo reales (150 por
rem clip, 2,5 s), sin desenfoque de movimiento, apaisado a 1920x800 y vertical a 1080x1350 (la resolucion de los fijos),
rem 96 muestras con umbral 0,02 y denoise. Unos 2 min por fotograma en esta GPU: 5 h por clip. Resumible por fotograma.
rem Primero la cabina (-> /agenda), despues el salon (-> /club): render_hq_all.cmd los encadena.
set B="C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"
set R=C:/Users/Veintiuno/barullo-render/riad/cabina
set SRC=Z:/home/ddev/www/barullo/bocetos/animaciones/riad
set L=here=%SRC% wall_l=-2.9 wall_r=10.7 bolar=0.42 spk=1.15,0.9,5.7,1.3 mmz=3.5 crates=1.85,-0.3 rugsheen=0.15 backlight=0.5 engine=cycles quality=final tile=1024
set T=travel=1 frames=150 samples=96 thr=0.02 minspp=24 denoise=1 far=120 mblur=0 backlight0=3.5
set W=cam=persp lens=28 campos=4.4,0.5,1.2 camtgt=1.1,2.9,1.25 shifty=0.06
set N=cam=persp lens=32 fit=v campos=4.8,0.35,1.55 camtgt=1.05,2.9,1.2 shifty=0.02
cd /d "Z:\home\ddev\www\barullo\bocetos\animaciones\riad"
echo %date% %time% start>> %R%/hq_status.txt
if not exist %R%/travel_hw/f_0149.png (
  echo %date% %time% cabina wide hq>> %R%/hq_status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% %W% w=1920 h=800 ortho=14.4 htgt=3.40,3.80,1.62 tag=hq_w out=%R%/travel_hw/f_ > %R%/travel_hw.log 2>&1
)
if not exist %R%/travel_hn/f_0149.png (
  echo %date% %time% cabina narrow hq>> %R%/hq_status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% %N% w=1080 h=1350 ortho=9.4 htgt=3.41,3.76,1.84 tag=hq_n out=%R%/travel_hn/f_ > %R%/travel_hn.log 2>&1
)
echo %date% %time% cabina done>> %R%/hq_status.txt
