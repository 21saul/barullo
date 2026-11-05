@echo off
rem «El salon»: heroe de /club desde la escena del riad. Fijos apaisado 16:9 (3200x1800) y vertical 4:5 (1080x1350) a
rem 512 muestras con su comp.py (base + neon apagado), y los dos viajes de camara home -> salon (60 fotogramas, far=120,
rem el panel del paves baja de 3,5 a 1,5 en la primera mitad). Resumible: cada paso se salta si su salida existe.
rem Lanzar desatendido: Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{CommandLine='cmd.exe /c "<ruta>\render_club.cmd"'}
set B="C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"
set R=C:/Users/Veintiuno/barullo-render/riad/club
set SRC=Z:/home/ddev/www/barullo/bocetos/animaciones/riad
set L=here=%SRC% wall_l=-2.9 wall_r=10.7 bolar=0.42 spk=1.15,0.9,5.7,1.3 mmz=3.5 crates=1.85,-0.3 rugsheen=0.15 backlight=1.5 engine=cycles quality=final tile=1024
set S=samples=512 thr=0.006 minspp=48
set T=travel=1 frames=60 samples=64 thr=0.03 minspp=12 denoise=1 far=120 backlight0=3.5
set T2=travel=1 frames=60 samples=48 thr=0.035 minspp=12 denoise=1 far=120 backlight0=3.5
set W=cam=persp lens=26 campos=6.2,0.1,1.15 camtgt=2.8,2.8,0.7 shifty=0.05
set N=cam=persp lens=26 fit=v campos=5.6,-0.6,1.15 camtgt=1.9,2.9,0.9 shifty=0.02
cd /d "Z:\home\ddev\www\barullo\bocetos\animaciones\riad"
echo %date% %time% start>> %R%/club_status.txt
if not exist %R%/salon_w.png (
  echo %date% %time% wide still>> %R%/club_status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %S% %W% w=3200 h=1800 tag=clb_w out=%R%/salon_w.png > %R%/salon_w.log 2>&1
)
if not exist %R%/clb_w_base_half.png (
  echo %date% %time% wide comp>> %R%/club_status.txt
  %B% -b --factory-startup --python comp.py -- exr=%R%/salon_w.exr w=3200 h=1800 out=%R% tag=clb_w > %R%/salon_comp_w.log 2>&1
)
if not exist %R%/salon_m.png (
  echo %date% %time% narrow still>> %R%/club_status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %S% %N% w=1080 h=1350 tag=clb_m out=%R%/salon_m.png > %R%/salon_m.log 2>&1
)
if not exist %R%/clb_m_base_half.png (
  echo %date% %time% narrow comp>> %R%/club_status.txt
  %B% -b --factory-startup --python comp.py -- exr=%R%/salon_m.exr w=1080 h=1350 out=%R% tag=clb_m > %R%/salon_comp_m.log 2>&1
)
if not exist %R%/travel_cw/f_0059.png (
  echo %date% %time% wide travel>> %R%/club_status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T% %W% w=1344 h=560 ortho=14.4 htgt=3.40,3.80,1.62 tag=trv_cw out=%R%/travel_cw/f_ > %R%/travel_cw.log 2>&1
)
if not exist %R%/travel_cn/f_0059.png (
  echo %date% %time% narrow travel>> %R%/club_status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %T2% %N% w=768 h=960 ortho=9.4 htgt=3.41,3.76,1.84 tag=trv_cn out=%R%/travel_cn/f_ > %R%/travel_cn.log 2>&1
)
echo %date% %time% done>> %R%/club_status.txt
