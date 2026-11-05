# Vista previa del cartel Prado: look Cycles (c04) + capa 2D de Remotion (sacada de remotion_story_330 por diferencia
# con el fondo EEVEE que usó, preview_story/f_0166 escalado). Solo CPU y ligero: no toca la GPU de la cola.
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as ndi
R0 = "C:/Users/Veintiuno/barullo-render/carteles/fantastica-prado/"
OUT = "C:/Users/VEINTI~1/AppData/Local/Temp/claude/d07ac60c562b0597/c4c9a2c4-3d74-453b-a47d-72cd2a8e48d3/scratchpad/prado-preview/img/"
W, H = 1080, 1920
R = np.asarray(Image.open(R0 + "sketch/remotion_story_330.png").convert("RGB"), np.float32)
C = np.asarray(Image.open(R0 + "sketch/c06_story_330_cpu.png").convert("RGB"), np.float32)
B = np.asarray(Image.open(R0 + "preview_story/f_0166.png").convert("RGB").resize((W, H), Image.BICUBIC), np.float32)
diff = np.abs(R - B).max(axis=2)
M = np.zeros((H, W), np.float32)

def region_mask(x0, y0, x1, y1, thr, soft=False):
    sub = diff[y0:y1, x0:x1]
    if soft:
        m = np.clip((sub - thr) / 60.0, 0, 1)
    else:
        m = sub > thr
        m = ndi.binary_closing(m, iterations=3)
        m = ndi.binary_fill_holes(m)
        m = ndi.binary_opening(m, iterations=2).astype(np.float32)
    M[y0:y1, x0:x1] = np.maximum(M[y0:y1, x0:x1], m)

# chips de cabecera (fecha y @), texto «+ más por confirmar»
region_mask(50, 95, 440, 190, 45)
region_mask(800, 95, 1030, 190, 45)
region_mask(250, 1580, 840, 1665, 18, soft=True)
# barra de datos: rectángulo exacto de Prado.tsx (pad = 0.06 W, bottom = 0.065 H, alto = 0.085 W)
x0, x1 = W * 0.06, W - W * 0.06
y1 = H - H * 0.065; y0 = y1 - W * 0.085
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
bar = np.clip(np.minimum.reduce([xx + 0.5 - x0, x1 - (xx - 0.5), yy + 0.5 - y0, y1 - (yy - 0.5)]), 0, 1)
M = np.maximum(M, bar)
# bordes de los chips sin escalones
M = np.asarray(Image.fromarray((M * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8)), np.float32) / 255
# lo translúcido (chips 72 %, barra 85 % de negro) deja ver el prado: allí se suma la diferencia de detalle Cycles/EEVEE
alpha = np.where(bar > 0, 0.85, 0.72)
alpha = np.where(R.max(axis=2) > 150, 1.0, alpha)  # letras opacas
alpha = np.where((bar > 0) & (xx > x1 - W * 0.2), 1.0, alpha)  # celda roja opaca
inner = (M > 0.99) & ((bar > 0) | (yy < 200))
F = M[..., None] * R + (1 - M[..., None]) * C
F = np.where(inner[..., None], R + (1 - alpha[..., None]) * (C - B), F)
F = np.clip(F, 0, 255).astype(np.uint8)
im = Image.fromarray(F)
im.save(OUT + "story-final-330.jpg", quality=90, optimize=True, progressive=True)
Image.fromarray((M * 255).astype(np.uint8)).save(OUT + "_mask.png")
# detalle 1:1 del look Cycles
Cim = Image.open(R0 + "sketch/c06_story_330_cpu.png").convert("RGB")
Cim.crop((0, 380, 1080, 900)).save(OUT + "detalle-logo.jpg", quality=92, optimize=True)
Cim.crop((560, 40, 1080, 400)).save(OUT + "detalle-espejo.jpg", quality=92, optimize=True)
Cim.crop((200, 990, 1000, 1480)).save(OUT + "detalle-nombres.jpg", quality=92, optimize=True)
print("ok")
