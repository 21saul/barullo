"""Un héroe fijo del riad en la web, en las dos copias del sitio: el fijo de cada formato codificado a mano (AVIF,
WebP, JPEG, varios anchos), el recorte del parpadeo del neón, los dos viajes de cámara (home -> héroe) y los bloques
generados de heroes.ts (<nombre:generated>, ready: true) y travel.ts (<NOMBRE>_TRAVEL_READY).

  python to_web.py <dir de render> [cabina|club|galeria|propon|taquilla] [wide|narrow]   # el scratchpad donde dejaron sus ficheros los .cmd de ese héroe
Lee allí <tag>_base.png y <tag>_neon_off.png (o _entr_off.png si el perfil parpadea con ENTRADAS; comp.py) de cada formato, y <travel_dir>/f_*.png de cada viaje.
Los másteres se copian a renders/ junto a este fichero. Los perfiles (tags, nombres, foco) están en HEROES.
"""
import json, os, re, shutil, subprocess, sys
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
RIAD = HERE.parent / "riad"
R = Path(sys.argv[1])
HERO = sys.argv[2] if len(sys.argv) > 2 else "cabina"
SITES = [Path("Z:/home/ddev/www/barullo"), Path("C:/DEV/barullo")]
HEROES = {
    # formato: (tag de comp.py, nombre web, ancho, alto, anchos codificados, foco), viajes: (carpeta de fotogramas, nombre web)
    "cabina": dict(const="AGENDA_CABINA", alt="La cabina de Barullo bajo el neón cúfico rojo: la consola con su frente de kilim, los reproductores y el aro de luz sobre la pared de pavés",
                   v="cabina-v1", marker="cabina", flag="AGENDA_TRAVEL_READY",
                   formats={"wide": ("cab_w", "wide", 3200, 1800, "1920,2560", "62% 50%"), "narrow": ("cab_m", "narrow", 1080, 1350, "720,1080", "50% 50%")},
                   travel={"wide": ("travel_hw", "riad-travel-agenda-wide"), "narrow": ("travel_hn", "riad-travel-agenda-movil")}),
    # v2 (27-10 noche): el salón desde arriba (club-salon/render_club_v2.cmd); el v1 se parecía a «La cabina»
    "club": dict(const="CLUB_SALON", alt="El salón de Barullo visto desde arriba: la bandeja de té de latón con los vasos, los pufs y el farol delante, la alfombra «barullo» en la pista y la cabina en la esquina",
                 v="club-v2", marker="club", flag="CLUB_TRAVEL_READY",
                 formats={"wide": ("clb2_w", "wide", 3200, 1800, "1920,2560", "50% 50%"), "narrow": ("clb2_m", "narrow", 1080, 1350, "720,1080", "50% 50%")},
                 travel={"wide": ("travel_cw", "riad-travel-club-wide"), "narrow": ("travel_cn", "riad-travel-club-movil")}),
    # sin parpadeo: el neón no sale en el encuadre y su luz rebota por toda la sala (13-19 niveles de media): la foto
    # entera latía cada 3 s sin ver por qué
    "galeria": dict(blink=None, const="GALERIA_CUADROS", alt="La pared de cuadros de Barullo en escorzo: las fotos de la pista enmarcadas en latón sobre el zellige, los apliques encendidos y el brillo violeta del pavés al fondo",
                    v="galeria-v1", marker="galeria", flag="GALERIA_TRAVEL_READY",
                    formats={"wide": ("gal_w", "wide", 3200, 1800, "1920,2560", "50% 50%"), "narrow": ("gal_m", "narrow", 1080, 1350, "720,1080", "50% 50%")},
                    travel={"wide": ("travel_gw", "riad-travel-galeria-wide"), "narrow": ("travel_gn", "riad-travel-galeria-movil")}),
    "propon": dict(const="PROPON_ARCO", alt="El arco de celosía de Barullo, de frente, con su cortina de cuentas y la luz de la otra sala detrás",
                   v="propon-v1", marker="propon", flag="PROPON_TRAVEL_READY",
                   formats={"wide": ("pro_w", "wide", 3200, 1800, "1920,2560", "50% 50%"), "narrow": ("pro_m", "narrow", 1080, 1350, "720,1080", "50% 50%")},
                   travel={"wide": ("travel_pw", "riad-travel-propon-wide"), "narrow": ("travel_pn", "riad-travel-propon-movil")}),
    # «La taquilla» (/contacto; el usuario quitó «Entradas», que repetía la agenda): aquí parpadea el neón del quiosco
    # (pase entr_off de comp.py), no el cúfico
    "taquilla": dict(const="CONTACTO_TAQUILLA", alt="La taquilla de Barullo: el quiosco de zellige con su neón encendido, las entradas sobre el mostrador, el farol y la sala detrás",
                     v="taquilla-v1", marker="taquilla", flag="CONTACTO_TRAVEL_READY", blink="entr",
                     formats={"wide": ("taq_w", "wide", 3200, 1800, "1920,2560", "50% 50%"), "narrow": ("taq_m", "narrow", 1080, 1350, "720,1080", "50% 50%")},
                     travel={"wide": ("travel_tw", "riad-travel-contacto-wide"), "narrow": ("travel_tn", "riad-travel-contacto-movil")}),
}
P_ = HEROES[HERO]
V, FORMATS, TRAVEL = P_["v"], P_["formats"], P_["travel"]
ENC = R / "enc"                           # local al render: codificar por la ruta de red de WSL tardaba minutos
ENC.mkdir(exist_ok=True)
ENCODER = R / "encode_local.js" if (R / "encode_local.js").exists() else RIAD / "hero_encode.js"
(HERE / "renders").mkdir(exist_ok=True)


BLINK = P_.get("blink", "neon")           # el pase de comp.py que parpadea: "neon" (el cúfico), "entr" (el cartel ENTRADAS) o None
BLINK_NAME = {"neon": "neon", "entr": "entradas", None: None}[BLINK]


def neon_crop(tag, name):
    """La luz del neón sola (base menos apagado), recortada a donde suma más del 2 %, como overlays.py."""
    base = np.asarray(Image.open(R / f"{tag}_base.png").convert("RGB")).astype(np.int32)
    off = np.asarray(Image.open(R / f"{tag}_{BLINK}_off.png").convert("RGB")).astype(np.int32)
    H, W = base.shape[:2]
    light = np.clip(base - off, 0, 255)
    ys, xs = np.nonzero(light.max(axis=2) > 6)
    pad = 12
    x0, x1 = max(0, xs.min() - pad), min(W, xs.max() + pad + 1)
    y0, y1 = max(0, ys.min() - pad), min(H, ys.max() + pad + 1)
    out = ENC / f"{V}-{name}-{BLINK_NAME}-off.webp"
    crop = Image.fromarray(light[y0:y1, x0:x1].astype(np.uint8))
    if crop.width > 1600:        # the neon lights the whole frame: a soft layer, half resolution is plenty and a third of the bytes
        crop = crop.resize((crop.width // 2, crop.height // 2), Image.LANCZOS)
    crop.save(out, quality=88, method=6)
    return out, {"x": round(float(x0) / W, 5), "y": round(float(y0) / H, 5), "w": round(float(x1 - x0) / W, 5), "h": round(float(y1 - y0) / H, 5)}   # float(): con numpy 2 el repr sería np.float64(...)


# Los fotogramas salen a 60 fps reales (150 por clip, render_travel_hq.cmd), sin desenfoque de movimiento: el usuario
# quiere el viaje nítido en todo momento. Antes se renderizaban 60 a 24 fps con desenfoque y se interpolaban
# (minterpolate): se veía blando. Tasa de bits alta por lo mismo (VP9 crf 20, H.264 crf 16).
FPS, FRAMES = 60, 150


def encode_travel(frames, name):
    """El clip de ida y el mismo al revés (`-back`, el viaje de vuelta desde el logo), en AV1 de 10 bits (crf 26) para
    quien lo decodifica por hardware y H.264 (crf 17) para el resto, los dos con la matriz BT.709 etiquetada: sin ella el
    navegador pintaba el vídeo más verde que el fijo (+8 niveles al aterrizar; medido con tools/color_check.cjs). Pesa
    la tercera parte que el VP9 crf 20 de antes con la misma nitidez (riad/enc_tests). Nombres con `-v2`."""
    seq = str(R / frames / "f_%04d.png")
    tags = ["-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "iec61966-2-1", "-color_range", "tv"]
    out = []
    for suffix, vf in (("", ""), ("-back", "reverse,")):
        av1, mp4 = ENC / f"{name}{suffix}-v2.webm", ENC / f"{name}{suffix}-v2.mp4"
        if not av1.exists():
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(FPS), "-i", seq, "-vf", vf + "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p10le",
                            "-c:v", "libsvtav1", "-crf", "26", "-preset", "4", "-svtav1-params", "tune=0", *tags, "-an", str(av1)], check=True)
        if not mp4.exists():
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(FPS), "-i", seq, "-vf", vf + "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
                            "-c:v", "libx264", "-crf", "17", "-preset", "slow", *tags, "-movflags", "+faststart", "-an", str(mp4)], check=True)
        out += [av1, mp4]
    return out


# `to_web.py <dir> <héroe> wide|narrow`: solo el viaje de ese formato (codificar y copiar a las dos copias), en cuanto
# están sus 150 fotogramas, sin tocar fijos ni heroes.ts; el formato pasa a "v2" en travel.ts a mano (travel(..., {...})).
if len(sys.argv) > 3:
    frames, name = TRAVEL[sys.argv[3]]
    assert (R / frames / f"f_{FRAMES - 1:04d}.png").exists(), f"{frames}: faltan fotogramas"
    for f in encode_travel(frames, name):
        for site in SITES:
            shutil.copyfile(f, site / "public/media/brand" / f.name)
        print(f.name, os.path.getsize(f) // 1024, "KB")
    # y ese formato pasa a "v2" en travel.ts: travel("agenda", AGENDA_CABINA, { wide: "v2", narrow: "v1" }); con los dos
    # en "v2" el tercer argumento sobra (es el valor por defecto)
    slug = name.split("riad-travel-", 1)[1].rsplit("-", 1)[0]
    for site in SITES:
        tv = site / "src/content/travel.ts"; t = tv.read_text(encoding="utf-8")
        m = re.search(rf'travel\("{slug}", (\w+), \{{ wide: "(v\d)", narrow: "(v\d)" \}}\)', t)
        if m:
            v = {"wide": m.group(2), "narrow": m.group(3)}; v[sys.argv[3]] = "v2"
            arg = "" if v["wide"] == v["narrow"] == "v2" else f', {{ wide: "{v['wide']}", narrow: "{v['narrow']}" }}'
            tv.write_text(t[: m.start()] + f'travel("{slug}", {m.group(1)}{arg})' + t[m.end():], encoding="utf-8")
            print(site, "travel.ts:", slug, v)
    sys.exit(0)


blocks, copies = {}, []
for key, (tag, name, w, h, widths, focus) in FORMATS.items():
    base = R / f"{tag}_base.png"
    encoded = [ENC / f"{V}-{name}-{wd}.{ext}" for wd in widths.split(",") for ext in ("avif", "webp", "jpg")]
    if not all(f.exists() for f in encoded):
        subprocess.run(["node", str(ENCODER), str(base), str(ENC), f"{V}-{name}", widths], check=True)
    crop, box = neon_crop(tag, name) if BLINK else (None, None)
    for f in encoded + ([crop] if crop else []):
        copies.append(("heroes", f))
    shutil.copyfile(base, HERE / "renders" / f"{V}-{name}.png")
    p = f"/media/heroes/{V}-{name}"
    blocks[key] = f"""  {key}: {{
    width: {w},
    height: {h},
    img: {{ avif: "{p}-{{w}}.avif", webp: "{p}-{{w}}.webp", jpg: "{p}-{{w}}.jpg", widths: [{widths.replace(',', ', ')}] }},
    focus: "{focus}",
    blinks: [{f'{{ src: "{p}-{BLINK_NAME}-off.webp", x: {box["x"]}, y: {box["y"]}, w: {box["w"]}, h: {box["h"]} }}' if box else ""}],
  }},"""
    print(key, "neon box", box)

travel_ok = all((R / frames / f"f_{FRAMES - 1:04d}.png").exists() for frames, _ in TRAVEL.values())
if travel_ok:
    for frames, name in TRAVEL.values():
        for f in encode_travel(frames, name):
            copies.append(("brand", f))
            print(name, f.suffix, os.path.getsize(f) // 1024, "KB")
else:
    print("travel: frames not complete yet, skipped")

for site in SITES:
    for sub, f in copies:
        dst = site / "public/media" / sub / f.name
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(f, dst)
    ts = site / "src/content/heroes.ts"
    s = ts.read_text(encoding="utf-8")
    a, b = f"  // <{P_['marker']}:generated> (bocetos/animaciones/agenda-cabina/to_web.py)", f"  // </{P_['marker']}:generated>"
    i, j = s.index(a), s.index(b)
    s = s[: i + len(a)] + "\n  ready: true,\n" + blocks["wide"] + "\n" + blocks["narrow"] + "\n" + s[j:]
    # el texto alternativo cambia con la imagen: un encuadre nuevo publicado describe lo que se ve, no lo de antes
    s, k = re.subn(rf'(export const {P_["const"]}: StillBackdrop = {{\r?\n  alt: )"[^"]*"', lambda m: m.group(1) + json.dumps(P_["alt"], ensure_ascii=False), s)
    assert k == 1, P_["const"]
    ts.write_text(s, encoding="utf-8")
    if travel_ok:
        tv = site / "src/content/travel.ts"
        tv.write_text(tv.read_text(encoding="utf-8").replace(f"{P_['flag']} = false", f"{P_['flag']} = true"), encoding="utf-8")
    print(site, "->", len(copies), "files; heroes.ts rewritten" + ("; travel on" if travel_ok else ""))
json.dump({k: v for k, v in blocks.items()}, open(HERE / "renders" / "blocks.json", "w"), indent=1)
