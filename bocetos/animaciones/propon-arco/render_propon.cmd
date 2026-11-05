@echo off
rem «El arco»: heroe de /eventos-privados (encuadre C a 42 mm, 27-10 noche: el arco de frente y solo; la taquilla salía al borde y ya es el héroe de /entradas). La sala de detras mas
rem encendida (next=70) y el arco con mas luz (archl=22); en el viaje suben desde el nivel de la home (next0, archl0).
set B="C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"
set R=C:/Users/Veintiuno/barullo-render/riad/propon
set SRC=Z:/home/ddev/www/barullo/bocetos/animaciones/riad
set L=here=%SRC% wall_l=-2.9 wall_r=10.7 bolar=0.42 spk=1.15,0.9,5.7,1.3 mmz=3.5 crates=1.85,-0.3 rugsheen=0.15 backlight=2.0 next=70 archl=22 engine=cycles quality=final tile=1024
set S=samples=512 thr=0.006 minspp=48
set T=travel=1 frames=150 samples=96 thr=0.02 minspp=24 denoise=1 far=120 mblur=0 backlight0=3.5 next0=14 archl0=14
set W=cam=persp lens=42 campos=5.3,1.6,1.3 camtgt=5.45,7.0,1.35 shifty=0.03
set N=cam=persp lens=30 fit=v campos=5.4,2.6,1.3 camtgt=5.45,7.0,1.5 shifty=0.02
cd /d "Z:\home\ddev\www\barullo\bocetos\animaciones\riad"
echo %date% %time% start>> %R%/status.txt
if not exist %R%/arco_w.png (
  echo %date% %time% wide still>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %S% %W% w=3200 h=1800 tag=pro_w out=%R%/arco_w.png > %R%/arco_w.log 2>&1
)
if not exist %R%/pro_w_base_half.png (
  echo %date% %time% wide comp>> %R%/status.txt
  %B% -b --factory-startup --python comp.py -- exr=%R%/arco_w.exr w=3200 h=1800 out=%R% tag=pro_w > %R%/comp_w.log 2>&1
)
if not exist %R%/arco_m.png (
  echo %date% %time% narrow still>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %S% %N% w=1080 h=1350 tag=pro_m out=%R%/arco_m.png > %R%/arco_m.log 2>&1
)
if not exist %R%/pro_m_base_half.png (
  echo %date% %time% narrow comp>> %R%/status.txt
  %B% -b --factory-startup --python comp.py -- exr=%R%/arco_m.exr w=1080 h=1350 out=%R% tag=pro_m > %R%/comp_m.log 2>&1
)
rem viajes en tramos de 25 fotogramas, cada uno en un Blender nuevo: un proceso de horas se degrada (la GPU espera a la memoria)
rem "stills": solo los fijos y sus pases (la cola maestra los hace todos antes que los viajes)
if /i "%~1"=="stills" goto :eof
if not exist %R%/travel_pw/f_0149.png (
  echo %date% %time% wide travel>> %R%/status.txt
  for %%p in ("0 24 0024" "25 49 0049" "50 74 0074" "75 99 0099" "100 124 0124" "125 149 0149") do for /f "tokens=1,2,3" %%a in (%%p) do if not exist %R%/travel_pw/f_%%c.png %B% -b --factory-startup --python riad2.py -- %L% %T% %W% w=1920 h=800 ortho=14.4 htgt=3.40,3.80,1.62 f0=%%a f1=%%b tag=trv_pw out=%R%/travel_pw/f_ >> %R%/travel_pw.log 2>&1
)
if not exist %R%/travel_pn/f_0149.png (
  echo %date% %time% narrow travel>> %R%/status.txt
  for %%p in ("0 24 0024" "25 49 0049" "50 74 0074" "75 99 0099" "100 124 0124" "125 149 0149") do for /f "tokens=1,2,3" %%a in (%%p) do if not exist %R%/travel_pn/f_%%c.png %B% -b --factory-startup --python riad2.py -- %L% %T% %N% w=1080 h=1350 ortho=9.4 htgt=3.41,3.76,1.84 f0=%%a f1=%%b tag=trv_pn out=%R%/travel_pn/f_ >> %R%/travel_pn.log 2>&1
)
echo %date% %time% done>> %R%/status.txt
