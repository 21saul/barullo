# Cadena: hero loop

The home hero (since 2026-10-25), rebuilt in 3D from the reference the club chose. A woman in a red fur coat
and red crop top holds a heavy iced Cuban chain in both fists. The «barullo» nameplate in ruby pavé hangs from
it. Blacks and Barullo reds. The loop is 8 s long (192 frames at 24 fps) and repeats seamlessly.

## Files

- `cadena.py` builds the scene and renders it, headless, with Windows Blender 5.2. It execs `body.py`.
  - The body is `GEO-body_female_realistic` from the Blender Studio *Human Base Meshes* bundle (CC0).
  - `body.py` curls the fists round the chain and poses the arms.
  - The chain is the curb link from `colgante/colgante.py`, scaled up and iced.
  - The plate is the kufi wordmark with ruby pavé scattered by Geometry Nodes.
- `comp.py` composites the two layers. It adds star glints, a slow 1.2 % push-in and looping red haze.
- `encode.mjs` runs `colgante/lift.py` (grain, vignette, black lifted to #0B0B0B). It then writes the following
  to `public/media/brand/` at ≤ 2.4 MB each:
  - `hero-cadena-square.*`: the centred 1080×1080 crop
  - `hero-cadena-wide.*`: 2240×960

## Rendering

The scene is rendered in two layers:
- `layer=bg`: the figure, rendered once (about 19 min).
- `layer=jewel`: the chain and plate every frame (about 30 s per frame on the Radeon iGPU). The figure is a
  matte shadow catcher, so the fingers still cover the chain and the chain still shadows the top.

```bash
cd C:/Users/Veintiuno/barullo-render/cadena          # wordmark-kufi.svg + studio_small_09.hdr live here
blender -b --factory-startup --python cadena.py -- frame=0 layer=bg samples=128 out=C:/Users/Veintiuno/barullo-render/cadena/bg_
blender -b --factory-startup --python cadena.py -- frames=0-191 layer=jewel samples=32 out=C:/Users/Veintiuno/barullo-render/cadena/frames_j/j_
python comp.py bg_0000.png frames_j frames
node encode.mjs
```

The jewel render is resumable: frames that already exist are skipped. Long runs get killed for memory, so render
them in batches.
