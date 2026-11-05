@echo off
rem «El riad» v5, detached from any Claude session; resumable (every step is skipped when its output exists).
rem Stills with light-group passes, the splits (comp.py), the disco loops (anim mode), the videos and the overlays.
set B="C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"
set R=C:/Users/VEINTI~1/AppData/Local/Temp/claude/Z--home-ddev-www-barullo/582650ce-a26e-4d75-8b93-ffce8df72745/scratchpad/riad
set L=here=%R% wall_l=-2.9 wall_r=10.7 bolar=0.42 engine=cycles quality=final spk=1.15,0.9,5.7,1.3 mmz=3.5 crates=1.85,-0.3
set S=samples=640 thr=0.005 minspp=64
set D=w=3840 h=1600 ortho=14.4 tgt=3.40,3.80,1.62
set M=w=1600 h=1600 ortho=9.4 tgt=3.41,3.76,1.84
set A=anim=1 frames=144 samples=32 thr=0.02 minspp=16 denoise=0
cd /d "C:\Users\VEINTI~1\AppData\Local\Temp\claude\Z--home-ddev-www-barullo\582650ce-a26e-4d75-8b93-ffce8df72745\scratchpad\riad"
echo %date% %time% start>> render5_status.txt
if not exist final5_desktop.png (
  echo %date% %time% desktop still>> render5_status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %S% %D% tag=desktop out=%R%/final5_desktop.png > render5_desktop.log 2>&1
)
if not exist desktop_base_half.png (
  echo %date% %time% desktop comp>> render5_status.txt
  %B% -b --factory-startup --python comp.py -- exr=%R%/final5_desktop.exr w=3840 h=1600 out=%R% tag=desktop > render5_comp_desktop.log 2>&1
)
if not exist final5_movil.png (
  echo %date% %time% movil still>> render5_status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %S% %M% tag=movil out=%R%/final5_movil.png > render5_movil.log 2>&1
)
if not exist movil_base_half.png (
  echo %date% %time% movil comp>> render5_status.txt
  %B% -b --factory-startup --python comp.py -- exr=%R%/final5_movil.exr w=1600 h=1600 out=%R% tag=movil > render5_comp_movil.log 2>&1
)
if not exist anim5_desktop\f_0143.png (
  echo %date% %time% desktop anim>> render5_status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %A% w=1920 h=800 ortho=14.4 tgt=3.40,3.80,1.62 tag=desktop base=%R%/desktop_base_half.exr out=%R%/anim5_desktop/f_ > render5_anim_desktop.log 2>&1
)
if not exist anim5_movil\f_0143.png (
  echo %date% %time% movil anim>> render5_status.txt
  %B% -b --factory-startup --python riad2.py -- %L% %A% w=800 h=800 ortho=9.4 tgt=3.41,3.76,1.84 tag=movil base=%R%/movil_base_half.exr out=%R%/anim5_movil/f_ > render5_anim_movil.log 2>&1
)
echo %date% %time% videos and overlays>> render5_status.txt
if not exist disco5_desktop.webm python frames_to_video.py anim5_desktop desktop_base_half.png disco5_desktop > render5_video.log 2>&1
if not exist disco5_movil.webm python frames_to_video.py anim5_movil movil_base_half.png disco5_movil >> render5_video.log 2>&1
python overlays.py %R% desktop >> render5_video.log 2>&1
python overlays.py %R% movil >> render5_video.log 2>&1
echo %date% %time% done>> render5_status.txt
