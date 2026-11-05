"""Barullo «chupito gratis» card, built for the printer: 90 x 55 mm, 3 mm bleed, 1200 ppp.

Same design as the first export (bocetos/disenos/chupito-gratis, 25-10-2026; layout from its print HTML), rebuilt
from its sources instead of from a browser screenshot:
- each side is one flattened background image at 1200 ppp (front: the gradient, the line ornament and the medal
  with its shadows; back: the black lacquer mosaic, now continuous to the edge, and the logo's glow), with no
  transparency left in the file;
- on top, everything sharp is vector: the logo (redrawn clean, logo_limpio.py), the lettering as outlines (Anton
  and Nunito 900, shaped with HarfBuzz like the browser did, so no fonts are embedded) and the Instagram mark.

  python imprenta.py <out_dir>
writes the PDF (2 pages: front, back; TrimBox/BleedBox set; sRGB tagged), the same PDF with crop marks, the four
PNGs and the four JPGs (with and without bleed) and the logo SVG.
"""
import io, math, os, sys
import numpy as np
import pymupdf
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, shift as nd_shift
import uharfbuzz as hb
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools.pens.svgPathPen import SVGPathPen

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", "..", "..", ".."))
sys.path.insert(0, HERE)
import logo_limpio

# ---- geometry ------------------------------------------------------------------------------------------------------
# Design space = the browser layout: the card is 340 x 208 px (90 x 55 mm), the bleed 3 mm a side.
TW, TH = 340.0, 208.0
BX, BY = TW / 90 * 3, TH / 55 * 3                  # 3 mm in design px (x, y)
BW, BH = TW + 2 * BX, TH + 2 * BY                  # 362.667 x 230.691: the whole sheet with bleed
PAGE_MM = (96.0, 61.0)
PW, PH = 4535, 2882                                # 96 x 61 mm at 1200 ppp
SX, SY = PW / BW, PH / BH                          # image px per design px (12.505, 12.493)
PT = 72 / 25.4
RED, CREAM = "#E2261C", "#F2EFE8"

FONT_ANTON = os.path.join(REPO, ".next/static/media/9e9f04e3c37952ab-s.p.0pan85mumqyf3.woff2")    # Anton, latin
FONT_NUNITO = os.path.join(REPO, ".next/static/media/07454f8ad8aaac57-s.p.2kjei9psvcorz.woff2")   # Nunito (wght 200-1000), latin
MEDAL = os.path.join(REPO, "bocetos/disenos/logo/estilos/negro-rubi-plata/medalla.png")
MEDAL_CROP = (148, 114, 1285, 1284)                # the medal's alpha box (the first export used this crop)


# ---- fonts: outlines + HarfBuzz shaping --------------------------------------------------------------------------
class Font:
    def __init__(self, path, wght=None):
        tt = TTFont(path)
        if wght is not None:
            tt = instancer.instantiateVariableFont(tt, {"wght": wght})
        buf = io.BytesIO()
        tt.flavor = None
        tt.save(buf)
        self.tt = TTFont(io.BytesIO(buf.getvalue()))
        self.upm = self.tt["head"].unitsPerEm
        os2 = self.tt["OS/2"]
        self.asc, self.desc = os2.sTypoAscender / self.upm, -os2.sTypoDescender / self.upm   # USE_TYPO_METRICS is set
        self.gs = self.tt.getGlyphSet()
        self.order = self.tt.getGlyphOrder()
        self.hbfont = hb.Font(hb.Face(buf.getvalue()))

    def shape(self, text):
        b = hb.Buffer()
        b.add_str(text)
        b.guess_segment_properties()
        # the browser drops ligatures when letter-spacing is set, and keeps kerning
        hb.shape(self.hbfont, b, {"kern": True, "liga": False, "clig": False, "calt": False})
        return [(self.order[i.codepoint], p.x_advance, p.x_offset, p.y_offset) for i, p in zip(b.glyph_infos, b.glyph_positions)]

    def path(self, glyph):
        pen = SVGPathPen(self.gs)
        self.gs[glyph].draw(pen)
        return pen.getCommands()


def text_line(font, text, size, ls, right=None, left=None, baseline=0.0):
    """Glyphs of one line as (glyph, x, y) in design px, laid out like the browser: letter-spacing after every
    character; `right` is where the last advance (without its spacing) ends."""
    g = font.shape(text)
    k = size / font.upm
    width = sum(a * k + ls for _, a, _, _ in g)
    x = left if left is not None else right - (width - ls)
    out = []
    for name, adv, xo, yo in g:
        out.append((name, x + xo * k, baseline - yo * k))
        x += adv * k + ls
    return out


def glyph_svg(font, glyphs, size, attrs):
    k = size / font.upm
    s = []
    for name, x, y in glyphs:
        d = font.path(name)
        if d:
            s.append(f'<path transform="translate({x:.4f} {y:.4f}) scale({k:.6f} {-k:.6f})" d="{d}" {attrs}/>')
    return "".join(s)


def baseline_in_line_box(font, size, line_height, top):
    """Baseline of a line box whose top is `top`: the font's content area centred in the line height."""
    return top + (line_height - (font.asc + font.desc) * size) / 2 + font.asc * size


# ---- raster helpers ----------------------------------------------------------------------------------------------
def svg_alpha(body, w=PW, h=PH):
    """Render SVG content (in design px, bleed space) at 1200 ppp; returns coverage 0..1 (float32)."""
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">'
           f'<g transform="scale({SX:.6f} {SY:.6f})">{body}</g></svg>')
    doc = pymupdf.open(stream=svg.encode(), filetype="svg")
    page = doc[0]
    m = pymupdf.Matrix(w / page.rect.width, h / page.rect.height)
    pix = page.get_pixmap(matrix=m, alpha=True)
    a = np.frombuffer(pix.samples, np.uint8).reshape(pix.height, pix.width, pix.n)[..., 3]
    assert a.shape == (h, w), (a.shape, (h, w))
    return a.astype(np.float32) / 255


def over(dst, color, alpha):
    """Paint a flat colour with coverage `alpha` over an RGB float image (0..255)."""
    c = np.array(color, np.float32)
    dst *= 1 - alpha[..., None]
    dst += alpha[..., None] * c
    return dst


def hexrgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def to8(img, seed):
    """Float RGB -> 8 bit with a sub-step dither, so dark gradients cannot band."""
    r = np.random.default_rng(seed).random(img.shape[:2], np.float32)[..., None]
    return np.clip(np.floor(img + r), 0, 255).astype(np.uint8)


# ---- front -------------------------------------------------------------------------------------------------------
def dashed_circle(cx, cy, r, on, off):
    """stroke-dasharray drawn out as separate dashes (MuPDF ignores dash arrays in SVG): like the browser, the
    pattern starts at (cx + r, cy) and runs clockwise; each 0.6-unit dash is a chord (its sagitta is 0.001 units)."""
    n = math.ceil(2 * math.pi * r / (on + off))
    d = []
    for k in range(n):
        s0 = k * (on + off)
        s1 = min(s0 + on, 2 * math.pi * r)
        if s1 <= s0:
            break
        a0, a1 = s0 / r, s1 / r
        d.append(f"M{cx + r * math.cos(a0):.4f} {cy + r * math.sin(a0):.4f}L{cx + r * math.cos(a1):.4f} {cy + r * math.sin(a1):.4f}")
    return "".join(d)


def front_background():
    yy, xx = np.mgrid[0:PH, 0:PW].astype(np.float32)
    X, Y = (xx + .5) / SX, (yy + .5) / SY
    # radial-gradient(120% 120% at 17% 13%, #2A1210 0, #150908 45%, #0B0606 100%) over the whole sheet
    t = np.sqrt(((X - .17 * BW) / (1.2 * BW)) ** 2 + ((Y - .13 * BH) / (1.2 * BH)) ** 2)
    c0, c1, c2 = (np.array(hexrgb(h), np.float32) for h in ("#2A1210", "#150908", "#0B0606"))
    t = np.clip(t, 0, 1)[..., None]
    img = np.where(t < .45, c0 + (c1 - c0) * (t / .45), c1 + (c2 - c1) * ((t - .45) / .55))
    del X, Y, xx, yy, t
    # the line ornament behind the medal: a 100-unit SVG at (-83, -82) of the card, 245 px, 35 % as one group
    ox, oy, k = BX - 83, BY - 82, 245 / 100
    sw = .35
    deco = (f'<g transform="translate({ox:.4f} {oy:.4f}) scale({k})" fill="none" stroke="#000" stroke-width="{sw}">'
            f'<rect x="17" y="17" width="66" height="66"/>'
            f'<rect x="17" y="17" width="66" height="66" transform="rotate(45 50 50)"/>'
            f'<circle cx="50" cy="50" r="49"/>'
            f'<path d="{dashed_circle(50, 50, 47.6, .6, 1.4)}"/></g>')
    over(img, hexrgb(RED), .35 * svg_alpha(deco))
    medal_layer(img)
    return img


def medal_layer(img):
    """The medal (left:-46 top:-52 width:196, rotate(-14deg)) with drop-shadow(5px 10px 9px rgba(0,0,0,.8))
    drop-shadow(0 0 14px rgba(226,38,28,.25)). Filters run in the element's own space, so the first shadow's
    offset turns with it. The approved card was rendered by Chrome with a Gaussian of sigma = the blur length
    (not half of it, as the CSS spec reads): measured on its own layers, this matches them to 0.1 %."""
    src = Image.open(MEDAL).convert("RGBA").crop(MEDAL_CROP)
    sw, sh = src.size
    bw, bh = 196.0, 196.0 * sh / sw
    cx, cy = BX - 46 + bw / 2, BY - 52 + bh / 2
    th = math.radians(-14)
    pad = 900                                         # room for the parts (and shadows) outside the sheet
    W2, H2 = PW + 2 * pad, PH + 2 * pad
    # output px -> design px -> unrotate about the centre -> source px  (one resampling, premultiplied)
    c, s = math.cos(-th), math.sin(-th)
    fx, fy = sw / bw, sh / bh
    a = c / SX * fx; b = -s / SY * fx
    d = s / SX * fy; e = c / SY * fy
    ox, oy = -pad / SX - cx, -pad / SY - cy           # px (0,0) of the padded canvas in design px, minus centre
    cc = (c * ox - s * oy + bw / 2) * fx            # Pillow samples output pixels at their centres (x + .5)
    ff = (s * ox + c * oy + bh / 2) * fy
    up = src.convert("RGBa").transform((W2, H2), Image.AFFINE, (a, b, cc, d, e, ff), resample=Image.BICUBIC)
    m = np.asarray(up, np.float32)                    # premultiplied RGBa
    alpha = m[..., 3] / 255
    rgb_p = m[..., :3]                                # colour x alpha
    del up, m
    sig = lambda v: (v * SY, v * SX)                  # design px -> (y, x) image px
    offx, offy = 5 * math.cos(th) - 10 * math.sin(th), 5 * math.sin(th) + 10 * math.cos(th)
    s1 = .8 * gaussian_filter(nd_shift(alpha, (offy * SY, offx * SX), order=1, mode="constant"), sig(9.0), truncate=3.5)
    c1 = alpha + s1 * (1 - alpha)                     # the medal over its black shadow
    s2 = .25 * gaussian_filter(c1, sig(14.0), truncate=3.5)
    crop = (slice(pad, pad + PH), slice(pad, pad + PW))
    over(img, hexrgb(RED), s2[crop])
    over(img, (0, 0, 0), s1[crop])
    a = alpha[crop][..., None]
    img *= 1 - a
    img += rgb_p[crop]
    return img


def front_vectors(fa, fn):
    """Everything sharp on the front, as SVG in design px of the bleed sheet."""
    L, T = BX, BY                                     # the card's top-left in the sheet
    parts = []
    # logo: top 17, right 19, width 52
    lw = 52.0
    parts.append(logo_group(L + TW - 19 - lw, T + 17, lw, RED))
    # VALE POR UN / CHUPITO / GRATIS: a right-aligned column at right 19, top 70
    right = L + TW - 19
    top = T + 70
    s1, s2 = 20.4, 49.6
    b1 = baseline_in_line_box(fa, s1, s1 * 1.0, top)
    g1 = text_line(fa, "VALE POR UN", s1, .09 * s1, right=right, baseline=b1)
    top2 = top + s1 + 4
    b2 = baseline_in_line_box(fa, s2, s2 * .9, top2)
    g2 = text_line(fa, "CHUPITO", s2, .005 * s2, right=right - .005 * s2, baseline=b2)
    top3 = top2 + s2 * .9
    b3 = baseline_in_line_box(fa, s2, s2 * .9, top3)
    g3 = text_line(fa, "GRATIS", s2, .005 * s2, right=right - .005 * s2, baseline=b3)
    sw = .95 / (s1 / fa.upm)
    parts.append(glyph_svg(fa, g1, s1, f'fill="none" stroke="{RED}" stroke-width="{sw:.3f}" stroke-linejoin="miter" stroke-miterlimit="4"'))
    parts.append(glyph_svg(fa, g2, s2, f'fill="{RED}"'))
    parts.append(glyph_svg(fa, g3, s2, f'fill="{CREAM}"'))
    # Instagram: left 18, bottom 15, a 12 px mark, 5 px gap, Nunito 900 10.5 px, letter-spacing .04em
    x0, row_bottom = L + 18, T + TH - 15
    row_top = row_bottom - 12
    k = 12 / 24
    parts.append(f'<g transform="translate({x0:.4f} {row_top:.4f}) scale({k})" fill="none" stroke="{CREAM}" stroke-width="2.4">'
                 f'<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4.2"/>'
                 f'<circle cx="17.4" cy="6.6" r="1.1" fill="{CREAM}" stroke="none"/></g>')
    s4 = 10.5
    b4 = baseline_in_line_box(fn, s4, s4, row_top + (12 - s4) / 2)
    g4 = text_line(fn, "@barull0_", s4, .04 * s4, left=x0 + 12 + 5, baseline=b4)
    parts.append(glyph_svg(fn, g4, s4, f'fill="{CREAM}"'))
    return "".join(parts)


# ---- back --------------------------------------------------------------------------------------------------------
def lacquer():
    """Black lacquer khatam relief (tools/negro_hd.py of the first export) at 1200 ppp, without the inner frame:
    the mosaic runs on to every edge."""
    S = (SX + SY) / 2                                 # px per design px (the pattern keeps square proportions)
    W, H = PW, PH
    CX, CY = W / 2, H / 2
    P = lambda v: v * S

    def star8(cx, cy, R):
        r = R * math.cos(math.pi / 4) / math.cos(math.pi / 8)
        return [(cx + (R if k % 2 == 0 else r) * math.cos(k * math.pi / 8 - math.pi / 2),
                 cy + (R if k % 2 == 0 else r) * math.sin(k * math.pi / 8 - math.pi / 2)) for k in range(16)]

    m = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(m)
    tile, R = P(36), P(12)
    for gy in range(-3, int(H / tile) + 4):
        for gx in range(-3, int(W / tile) + 4):
            for cx, cy in ((gx * tile + CX % tile, gy * tile + CY % tile), (gx * tile + tile / 2 + CX % tile, gy * tile + tile / 2 + CY % tile)):
                p = star8(cx, cy, R); d.line(p + [p[0]], fill=255, width=int(P(2.2)), joint="curve")
                q = star8(cx, cy, R * .7); d.line(q + [q[0]], fill=255, width=int(P(.8)), joint="curve")
                d.ellipse([cx - P(2.4), cy - P(2.4), cx + P(2.4), cy + P(2.4)], fill=255)
    h = gaussian_filter(np.asarray(m, np.float32) / 255, P(.75))
    del m
    gy_, gx_ = np.gradient(h * 6 * S / 10)            # the original slope (it ran at 10 px per design px)
    nrm = np.dstack([-gx_, -gy_, np.ones_like(h)])
    del gx_, gy_
    nrm /= np.linalg.norm(nrm, axis=2, keepdims=True)
    Lv = np.array([-.5, -.6, .62], np.float32); Lv /= np.linalg.norm(Lv)
    sh = nrm @ Lv - Lv[2]
    del nrm
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    dd = np.sqrt(((xx / W - .5) / 0.8) ** 2 + ((yy / H - .45) / 1.0) ** 2)
    del xx, yy
    t = np.clip(dd / 0.75, 0, 1)[..., None]
    a, b, c = (np.array(v, np.float32) for v in ((44, 22, 20), (24, 12, 11), (8, 4, 4)))
    base = np.where(t < .5, a + (b - a) * (t / .5), b + (c - b) * ((t - .5) / .5))
    del t, dd
    img = base * (1 + sh[..., None] * 4.5)
    del base, sh
    img *= 1 + np.random.default_rng(7).normal(0, .03, (H, W, 1)).astype(np.float32)
    img += np.clip(h, 0, 1)[..., None] * np.array([40, 6, 4], np.float32)
    return img


BACK_LOGO = (BX + 50, BY + 60, 240.0)                 # left, top, width (design px of the sheet)


def back_background():
    img = lacquer()
    x, y, w = BACK_LOGO
    al = svg_alpha(logo_group(x, y, w, "#000"))
    # drop-shadow(0 0 10px rgba(226,38,28,.35)) then drop-shadow(0 3px 4px rgba(0,0,0,.8)) of the result,
    # with sigma = the blur length like the approved render (fitted on its layer: .347, 9.94; .809, 4.04, 3.02)
    glow = .35 * gaussian_filter(al, (10 * SY, 10 * SX), truncate=3.5)
    r1 = al + glow * (1 - al)
    shadow = .8 * gaussian_filter(nd_shift(r1, (3 * SY, 0), order=1, mode="constant"), (4 * SY, 4 * SX), truncate=3.5)
    over(img, (0, 0, 0), shadow)
    over(img, hexrgb(RED), glow)
    return img


def back_vectors():
    x, y, w = BACK_LOGO
    return logo_group(x, y, w, RED)


# ---- logo --------------------------------------------------------------------------------------------------------
_LOGO_D = None


def logo_group(x, y, w, fill):
    global _LOGO_D
    if _LOGO_D is None:
        _LOGO_D, _ = logo_limpio.bezier_svg(logo_limpio.build())
    k = w / logo_limpio.W
    return f'<path transform="translate({x:.4f} {y:.4f}) scale({k:.6f})" fill="{fill}" fill-rule="evenodd" d="{_LOGO_D}"/>'


# ---- output ------------------------------------------------------------------------------------------------------
def vector_svg_pt(body):
    """The vector layer as a page-sized SVG in PDF points (MuPDF turns it into vector PDF)."""
    wpt, hpt = PAGE_MM[0] * PT, PAGE_MM[1] * PT
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{wpt:.4f}pt" height="{hpt:.4f}pt" viewBox="0 0 {wpt:.4f} {hpt:.4f}">'
            f'<g transform="scale({wpt / BW:.7f} {hpt / BH:.7f})">{body}</g></svg>')


def build_page(out_pdf, bg8, body):
    """One PDF page: the background image at 1200 ppp under the vector layer."""
    vec = pymupdf.open(stream=vector_svg_pt(body).encode(), filetype="svg")
    pdfbytes = vec.convert_to_pdf()
    doc = pymupdf.open("pdf", pdfbytes)
    page = doc[0]
    buf = io.BytesIO()
    Image.fromarray(bg8).save(buf, format="PNG", compress_level=6)
    page.insert_image(page.rect, stream=buf.getvalue(), overlay=False, keep_proportion=False)
    out_pdf.insert_pdf(doc)
    return page.rect


def raster_page(bg8, body):
    """The same page as pixels: the vector layer rendered by MuPDF over the exact background pixels."""
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{PW}" height="{PH}" viewBox="0 0 {PW} {PH}">'
           f'<g transform="scale({SX:.6f} {SY:.6f})">{body}</g></svg>')
    doc = pymupdf.open(stream=svg.encode(), filetype="svg")
    pix = doc[0].get_pixmap(matrix=pymupdf.Matrix(PW / doc[0].rect.width, PH / doc[0].rect.height), alpha=True)
    v = np.frombuffer(pix.samples, np.uint8).reshape(pix.height, pix.width, 4).astype(np.float32)
    a = v[..., 3:] / 255
    rgb = bg8.astype(np.float32) * (1 - a) + v[..., :3] * a     # MuPDF pixmaps are premultiplied
    return np.clip(np.round(rgb), 0, 255).astype(np.uint8)


def trim(img):
    """The 90 x 55 mm card without bleed: 4252 x 2598 px at 1200 ppp."""
    x0, y0 = round(3 * PW / PAGE_MM[0]), round(3 * PH / PAGE_MM[1])
    return img[y0:y0 + round(55 / 25.4 * 1200), x0:x0 + round(90 / 25.4 * 1200)]


SRGB_ICC = "C:/Windows/System32/spool/drivers/color/sRGB Color Space Profile.icm"


def save_png(img, path):
    Image.fromarray(img).save(path, dpi=(1200, 1200), optimize=False, compress_level=6)


def save_jpg(img, path):
    """Same pixels as the PNG, for printers that ask for JPG: quality 100, no chroma subsampling (4:4:4),
    1200 ppp in the JFIF header and the sRGB profile embedded (the PNG carries none)."""
    Image.fromarray(img).save(path, format="JPEG", quality=100, subsampling=0, optimize=True, progressive=False,
                              dpi=(1200, 1200), icc_profile=open(SRGB_ICC, "rb").read())
MM = PT                                            # points per mm


def tag_srgb(doc):
    """Say what the RGB means: every page maps DeviceRGB to the sRGB ICC profile (DefaultRGB)."""
    icc = open(SRGB_ICC, "rb").read()
    x = doc.get_new_xref()
    doc.update_object(x, "<< /N 3 /Alternate /DeviceRGB >>")
    doc.update_stream(x, icc)
    for page in doc:
        res = doc.xref_get_key(page.xref, "Resources")
        if res[0] == "xref":
            rx = int(res[1].split()[0])
            doc.xref_set_key(rx, "ColorSpace/DefaultRGB", f"[/ICCBased {x} 0 R]")
        else:
            doc.xref_set_key(page.xref, "Resources/ColorSpace/DefaultRGB", f"[/ICCBased {x} 0 R]")


def set_boxes(page, bleed_mm=3.0, offset_mm=0.0):
    """TrimBox = the 90 x 55 card, BleedBox = card + 3 mm (page coordinates, top-left origin)."""
    o, b = offset_mm * MM, bleed_mm * MM
    trim = pymupdf.Rect(o + b, o + b, o + b + 90 * MM, o + b + 55 * MM)
    page.set_bleedbox(trim + (-b, -b, b, b))
    page.set_trimbox(trim)


def write_pdf(path, sides, marks=False):
    """Page 1 the front, page 2 the back. With marks: a larger sheet with crop marks outside the bleed."""
    base = pymupdf.open()
    for name, (bg8, body) in sides.items():
        build_page(base, bg8, body)
    for p in base:
        set_boxes(p)
    if not marks:
        doc = base
    else:
        M = 10.0                                      # mm of paper around the bleed
        doc = pymupdf.open()
        for i in range(len(base)):
            pg = doc.new_page(width=(96 + 2 * M) * MM, height=(61 + 2 * M) * MM)
            pg.show_pdf_page(pymupdf.Rect(M * MM, M * MM, (M + 96) * MM, (M + 61) * MM), base, i)
            set_boxes(pg, offset_mm=M)
            x0, y0, x1, y1 = (M + 3) * MM, (M + 3) * MM, (M + 93) * MM, (M + 58) * MM
            gap, ln = 3.5 * MM, 5 * MM               # marks start 0.5 mm beyond the bleed, 5 mm long
            sh = pg.new_shape()
            for x in (x0, x1):
                for y, sgn in ((y0, -1), (y1, 1)):
                    sh.draw_line((x, y + sgn * gap), (x, y + sgn * (gap + ln)))
            for y in (y0, y1):
                for x, sgn in ((x0, -1), (x1, 1)):
                    sh.draw_line((x + sgn * gap, y), (x + sgn * (gap + ln), y))
            sh.finish(color=(0, 0, 0), width=.25, closePath=False)
            sh.commit()
    tag_srgb(doc)
    doc.set_metadata({"title": "Barullo - Chupito gratis (anverso y reverso)", "author": "Barullo Clvb",
                      "subject": "Tarjeta 90 x 55 mm, sangrado 3 mm, 1200 ppp, textos en curvas",
                      "creator": "bocetos/disenos/chupito-gratis/fuente/imprenta.py", "producer": "PyMuPDF"})
    doc.save(path, garbage=4, deflate=True, deflate_images=True)
    return os.path.getsize(path)


if __name__ == "__main__":
    out = sys.argv[1]
    chk = os.path.join(out, "_check")
    os.makedirs(chk, exist_ok=True)
    fa, fn = Font(FONT_ANTON), Font(FONT_NUNITO, wght=900)
    print("front background...", flush=True)
    sides = {"anverso": (to8(front_background(), 1), front_vectors(fa, fn))}
    print("back background...", flush=True)
    sides["reverso"] = (to8(back_background(), 2), back_vectors())
    for name, (bg8, body) in sides.items():
        full = raster_page(bg8, body)
        save_png(full, os.path.join(out, f"barullo-chupito-{name}-sangrado-1200ppp.png"))
        save_png(trim(full), os.path.join(out, f"barullo-chupito-{name}-1200ppp.png"))
        save_jpg(full, os.path.join(out, f"barullo-chupito-{name}-sangrado-1200ppp.jpg"))
        save_jpg(trim(full), os.path.join(out, f"barullo-chupito-{name}-1200ppp.jpg"))
        print(name, "png+jpg", full.shape, flush=True)
    n1 = write_pdf(os.path.join(out, "barullo-chupito-gratis-IMPRENTA.pdf"), sides)
    n2 = write_pdf(os.path.join(out, "barullo-chupito-gratis-IMPRENTA-con-marcas-de-corte.pdf"), sides, marks=True)
    d, svg = logo_limpio.bezier_svg(logo_limpio.build())
    open(os.path.join(out, "barullo-logo-rojo-vectorial.svg"), "w", encoding="utf-8").write(svg)
    print(f"pdf {n1 // 1024} KB, with marks {n2 // 1024} KB")
    print("done")
