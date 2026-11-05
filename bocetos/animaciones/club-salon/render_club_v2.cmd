@echo off
rem «El salon» v2: heroe de /club (27-10-2026). El A3 (desde la pista, con el neon de fondo) se parecia demasiado a «La
rem cabina» de /agenda; este mira el salon desde arriba, como desde un altillo: la mesa de te y los pufs delante, la
rem alfombra «barullo» en el centro y la cabina en la esquina (prueba c4 de entradas-taquilla/tests_vistas3.cmd). Fijos
rem 16:9 y 4:5 a 512 muestras con sus pases y los dos viajes a calidad maxima. Resumible; "stills": solo los fijos.
set B="C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"
set R=C:/Users/Veintiuno/barullo-render/riad/club
set SRC=Z:/home/ddev/www/barullo/bocetos/animaciones/riad
set L=here=%SRC% wall_l=-2.9 wall_r=10.7 bolar=0.42 spk=1.15,0.9,5.7,1.3 mmz=3.5 crates=1.85,-0.3 rugsheen=0.15 backlight=1.5 engine=cycles quality=final tile=1024
set S=samples=512 thr=0.006 minspp=48
set T=travel=1 frames=150 samples=96 thr=0.02 minspp=24 denoise=1 far=120 mblur=0 backlight0=3.5
set W=cam=persp lens=24 campos=5.3,-0.4,2.7 camtgt=3.2,2.9,0.2
set N=cam=persp lens=22 fit=v campos=5.0,-0.2,2.8 camtgt=3.3,2.6,0.25
cd /d "Z:\home\ddev\www\barullo\bocetos\animaciones\riad"
if not exist "%R:/=\%" mkdir "%R:/=\%"
echo %date% %time% start>> %R%/status.txt
if not exist %R%/salon2_w.png (
  echo %date% %time% wide still>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %S% %W% w=3200 h=1800 tag=clb2_w out=%R%/salon2_w.png > %R%/salon2_w.log 2>&1
)
if not exist %R%/clb2_w_base_half.png (
  echo %date% %time% wide comp>> %R%/status.txt
  %B% -b --factory-startup --python comp.py -- exr=%R%/salon2_w.exr w=3200 h=1800 out=%R% tag=clb2_w > %R%/comp_w.log 2>&1
)
if not exist %R%/salon2_m.png (
  echo %date% %time% narrow still>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %S% %N% w=1080 h=1350 tag=clb2_m out=%R%/salon2_m.png > %R%/salon2_m.log 2>&1
)
if not exist %R%/clb2_m_base_half.png (
  echo %date% %time% narrow comp>> %R%/status.txt
  %B% -b --factory-startup --python comp.py -- exr=%R%/salon2_m.exr w=1080 h=1350 out=%R% tag=clb2_m > %R%/comp_m.log 2>&1
)
rem viajes en tramos de 25 fotogramas, cada uno en un Blender nuevo: un proceso de horas se degrada (la GPU espera a la memoria)
rem "stills": solo los fijos y sus pases (la cola maestra los hace todos antes que los viajes)
if /i "%~1"=="stills" goto :eof
if not exist %R%/travel_cw/f_0149.png (
  echo %date% %time% wide travel>> %R%/status.txt
  for %%p in ("0 24 0024" "25 49 0049" "50 74 0074" "75 99 0099" "100 124 0124" "125 149 0149") do for /f "tokens=1,2,3" %%a in (%%p) do if not exist %R%/travel_cw/f_%%c.png %B% -b --factory-startup --python riad2.py -- %L% %T% %W% w=1920 h=800 ortho=14.4 htgt=3.40,3.80,1.62 f0=%%a f1=%%b tag=trv_cw out=%R%/travel_cw/f_ >> %R%/travel_cw.log 2>&1
)
if not exist %R%/travel_cn/f_0149.png (
  echo %date% %time% narrow travel>> %R%/status.txt
  for %%p in ("0 24 0024" "25 49 0049" "50 74 0074" "75 99 0099" "100 124 0124" "125 149 0149") do for /f "tokens=1,2,3" %%a in (%%p) do if not exist %R%/travel_cn/f_%%c.png %B% -b --factory-startup --python riad2.py -- %L% %T% %N% w=1080 h=1350 ortho=9.4 htgt=3.41,3.76,1.84 f0=%%a f1=%%b tag=trv_cn out=%R%/travel_cn/f_ >> %R%/travel_cn.log 2>&1
)
echo %date% %time% done>> %R%/status.txt
