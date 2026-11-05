@echo off
rem «La taquilla»: heroe de /contacto (27-10-2026; el 28-10 el usuario quito «Entradas», que repetia la agenda, y el punto pasa a Contacto). El quiosco de zellige con su neon ENTRADAS de frente, a la altura
rem de los ojos de quien llega a comprar, el farol delante y la sala detras (prueba t6 de tests_vistas2.cmd). Fijos 16:9 y
rem 4:5 a 512 muestras con sus pases (comp.py; en la web parpadea el cartel ENTRADAS) y los dos viajes desde la home a
rem calidad maxima (150 fotogramas a 60 fps reales, sin desenfoque, 96 muestras). Resumible; "stills": solo los fijos.
set B="C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"
set R=C:/Users/Veintiuno/barullo-render/riad/taquilla
set SRC=Z:/home/ddev/www/barullo/bocetos/animaciones/riad
set L=here=%SRC% wall_l=-2.9 wall_r=10.7 bolar=0.42 spk=1.15,0.9,5.7,1.3 mmz=3.5 crates=1.85,-0.3 rugsheen=0.15 backlight=1.0 engine=cycles quality=final tile=1024
set S=samples=512 thr=0.006 minspp=48
set T=travel=1 frames=150 samples=96 thr=0.02 minspp=24 denoise=1 far=120 mblur=0 backlight0=3.5
set W=cam=persp lens=30 campos=7.75,2.2,1.55 camtgt=6.35,3.6,1.35
set N=cam=persp lens=26 fit=v campos=7.75,2.2,1.5 camtgt=6.35,3.6,1.3
cd /d "Z:\home\ddev\www\barullo\bocetos\animaciones\riad"
if not exist "%R:/=\%" mkdir "%R:/=\%"
echo %date% %time% start>> %R%/status.txt
if not exist %R%/taquilla_w.png (
  echo %date% %time% wide still>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %S% %W% w=3200 h=1800 tag=taq_w out=%R%/taquilla_w.png > %R%/taquilla_w.log 2>&1
)
if not exist %R%/taq_w_base_half.png (
  echo %date% %time% wide comp>> %R%/status.txt
  %B% -b --factory-startup --python comp.py -- exr=%R%/taquilla_w.exr w=3200 h=1800 out=%R% tag=taq_w > %R%/comp_w.log 2>&1
)
if not exist %R%/taquilla_m.png (
  echo %date% %time% narrow still>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %S% %N% w=1080 h=1350 tag=taq_m out=%R%/taquilla_m.png > %R%/taquilla_m.log 2>&1
)
if not exist %R%/taq_m_base_half.png (
  echo %date% %time% narrow comp>> %R%/status.txt
  %B% -b --factory-startup --python comp.py -- exr=%R%/taquilla_m.exr w=1080 h=1350 out=%R% tag=taq_m > %R%/comp_m.log 2>&1
)
rem viajes en tramos de 25 fotogramas, cada uno en un Blender nuevo: un proceso de horas se degrada (la GPU espera a la memoria)
rem "stills": solo los fijos y sus pases (la cola maestra los hace todos antes que los viajes)
if /i "%~1"=="stills" goto :eof
if not exist %R%/travel_tw/f_0149.png (
  echo %date% %time% wide travel>> %R%/status.txt
  for %%p in ("0 24 0024" "25 49 0049" "50 74 0074" "75 99 0099" "100 124 0124" "125 149 0149") do for /f "tokens=1,2,3" %%a in (%%p) do if not exist %R%/travel_tw/f_%%c.png %B% -b --factory-startup --python riad2.py -- %L% %T% %W% w=1920 h=800 ortho=14.4 htgt=3.40,3.80,1.62 f0=%%a f1=%%b tag=trv_tw out=%R%/travel_tw/f_ >> %R%/travel_tw.log 2>&1
)
if not exist %R%/travel_tn/f_0149.png (
  echo %date% %time% narrow travel>> %R%/status.txt
  for %%p in ("0 24 0024" "25 49 0049" "50 74 0074" "75 99 0099" "100 124 0124" "125 149 0149") do for /f "tokens=1,2,3" %%a in (%%p) do if not exist %R%/travel_tn/f_%%c.png %B% -b --factory-startup --python riad2.py -- %L% %T% %N% w=1080 h=1350 ortho=9.4 htgt=3.41,3.76,1.84 f0=%%a f1=%%b tag=trv_tn out=%R%/travel_tn/f_ >> %R%/travel_tn.log 2>&1
)
echo %date% %time% done>> %R%/status.txt
