"""Write the HERO_RIAD block of src/content/brand.ts from what riad2.py projects out of the scene and what comp.py
cut out of the passes.

  python measures_to_ts.py <dir with measures_*.json and overlays_*.json> <brand.ts>

Hotspots come from the 3D scene through the camera, the blink boxes from the difference between the still and the
still with that neon off, so the web overlay sits exactly on the render. The block lives between the two marker
comments and is replaced whole. v5: hand-encoded AVIF/WebP/JPEG at three widths, the two blinks, the disco loop.
"""
import json, sys
from pathlib import Path

D, TS = Path(sys.argv[1]), Path(sys.argv[2])
V = "hero-riad-v5"
# Four spots, one per section of the site (Agenda, El club, Galería, Contacto): the arch («Propón tu noche», key
# "propon" in the measures) is no longer a spot anywhere, so the home matches the menu (user, 2026-11-05).
LABELS = [("agenda", "Agenda", "/agenda"), ("entradas", "Contacto", "/contacto"), ("galeria", "Galería", "/galeria"),
          ("club", "El club", "/club")]
FORMATS = {"wide": ("desktop", "wide", 3840, 1600, [1920, 2560, 3840]), "narrow": ("movil", "movil", 1600, 1600, [800, 1200, 1600])}
# mobile shows every label all the time: each gets the side where it has room
NARROW_SIDE = {"agenda": "right", "galeria": "left", "club": "bottom", "entradas": "right"}
# on desktop the kiosk's label opens to the right, clear of its sign
WIDE_SIDE = {"entradas": "right"}


def r4(v):
    return round(v, 4)


def block():
    out = []
    for key, (tag, name, w, h, widths) in FORMATS.items():
        m = json.load(open(D / f"measures_{tag}.json"))
        ov = json.load(open(D / f"overlays_{tag}.json"))
        spots = []
        for k, label, href in LABELS:
            x, y = m["spots"][k]
            if key == "narrow" and k not in NARROW_SIDE:
                continue
            if 0.03 <= x <= 0.97 and 0.03 <= y <= 0.97:          # a spot whose object is out of frame is left out
                sides = NARROW_SIDE if key == "narrow" else WIDE_SIDE
                side = f', side: "{sides[k]}"' if k in sides else ""
                spots.append(f'      {{ x: {r4(x)}, y: {r4(y)}, label: "{label}", href: "{href}"{side} }},')
        p = f"/media/brand/{V}-{name}"
        blinks = []
        for k, fn in (("neon", "neon-off"), ("entradas", "entradas-off")):
            b = ov[k]
            blinks.append(f'      {k}: {{ src: "{p}-{fn}.webp", x: {b["x"]}, y: {b["y"]}, w: {b["w"]}, h: {b["h"]} }},')
        out.append(f"""  {key}: {{
    width: {w},
    height: {h},
    img: {{ avif: "{p}-{{w}}.avif", webp: "{p}-{{w}}.webp", jpg: "{p}-{{w}}.jpg", widths: {widths} }},
    disco: {{ webm: "{p}-disco.webm", mp4: "{p}-disco.mp4", poster: "{p}-disco-poster.webp" }},
    blinks: {{
{chr(10).join(blinks)}
    }},
    spots: [
{chr(10).join(spots)}
    ] satisfies RiadSpot[],
  }},""")
    return "\n".join(out)


START, END = "  // <riad:generated> (bocetos/animaciones/riad/measures_to_ts.py)", "  // </riad:generated>"
s = TS.read_text(encoding="utf-8")
i, j = s.index(START), s.index(END)
s = s[: i + len(START)] + "\n" + block() + "\n" + s[j:]
TS.write_text(s, encoding="utf-8")
print("ok", TS)
