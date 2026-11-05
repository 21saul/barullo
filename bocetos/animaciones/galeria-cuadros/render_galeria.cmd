@echo off
rem «Los cuadros»: heroe de /galeria (encuadre G4b, 27-10 noche: la pared de fotos en escorzo desde el lado del arco, mirando hacia el pavés; sin el arco, que es el héroe de propón, y con verticales rectas por desplazamiento de lente). Fijos 16:9 y 4:5 a 512
rem muestras con comp.py, y los dos viajes a calidad maxima (150 fotogramas, 60 fps, sin desenfoque). Resumible.
set B="C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"
set R=C:/Users/Veintiuno/barullo-render/riad/galeria
set SRC=Z:/home/ddev/www/barullo/bocetos/animaciones/riad
set L=here=%SRC% wall_l=-2.9 wall_r=10.7 bolar=0.42 spk=1.15,0.9,5.7,1.3 mmz=3.5 crates=1.85,-0.3 rugsheen=0.15 backlight=2.0 engine=cycles quality=final tile=1024
set S=samples=512 thr=0.006 minspp=48
set T=travel=1 frames=150 samples=96 thr=0.02 minspp=24 denoise=1 far=120 mblur=0 backlight0=3.5
set W=cam=persp lens=28 campos=4.6,5.0,1.5 camtgt=2.0,7.0,1.5 shifty=0.12
set N=cam=persp lens=24 fit=v campos=4.1,5.5,1.45 camtgt=2.45,7.0,1.45 shifty=0.08
cd /d "Z:\home\ddev\www\barullo\bocetos\animaciones\riad"
echo %date% %time% start>> %R%/status.txt
if not exist %R%/cuadros_w.png (
  echo %date% %time% wide still>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %S% %W% w=3200 h=1800 tag=gal_w out=%R%/cuadros_w.png > %R%/cuadros_w.log 2>&1
)
if not exist %R%/gal_w_base_half.png (
  echo %date% %time% wide comp>> %R%/status.txt
  %B% -b --factory-startup --python comp.py -- exr=%R%/cuadros_w.exr w=3200 h=1800 out=%R% tag=gal_w > %R%/comp_w.log 2>&1
)
if not exist %R%/cuadros_m.png (
  echo %date% %time% narrow still>> %R%/status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %S% %N% w=1080 h=1350 tag=gal_m out=%R%/cuadros_m.png > %R%/cuadros_m.log 2>&1
)
if not exist %R%/gal_m_base_half.png (
  echo %date% %time% narrow comp>> %R%/status.txt
  %B% -b --factory-startup --python comp.py -- exr=%R%/cuadros_m.exr w=1080 h=1350 out=%R% tag=gal_m > %R%/comp_m.log 2>&1
)
rem viajes en tramos de 25 fotogramas, cada uno en un Blender nuevo: un proceso de horas se degrada (la GPU espera a la memoria)
rem "stills": solo los fijos y sus pases (la cola maestra los hace todos antes que los viajes)
if /i "%~1"=="stills" goto :eof
if not exist %R%/travel_gw/f_0149.png (
  echo %date% %time% wide travel>> %R%/status.txt
  for %%p in ("0 24 0024" "25 49 0049" "50 74 0074" "75 99 0099" "100 124 0124" "125 149 0149") do for /f "tokens=1,2,3" %%a in (%%p) do if not exist %R%/travel_gw/f_%%c.png %B% -b --factory-startup --python riad2.py -- %L% %T% %W% w=1920 h=800 ortho=14.4 htgt=3.40,3.80,1.62 f0=%%a f1=%%b tag=trv_gw out=%R%/travel_gw/f_ >> %R%/travel_gw.log 2>&1
)
if not exist %R%/travel_gn/f_0149.png (
  echo %date% %time% narrow travel>> %R%/status.txt
  for %%p in ("0 24 0024" "25 49 0049" "50 74 0074" "75 99 0099" "100 124 0124" "125 149 0149") do for /f "tokens=1,2,3" %%a in (%%p) do if not exist %R%/travel_gn/f_%%c.png %B% -b --factory-startup --python riad2.py -- %L% %T% %N% w=1080 h=1350 ortho=9.4 htgt=3.41,3.76,1.84 f0=%%a f1=%%b tag=trv_gn out=%R%/travel_gn/f_ >> %R%/travel_gn.log 2>&1
)
echo %date% %time% done>> %R%/status.txt
