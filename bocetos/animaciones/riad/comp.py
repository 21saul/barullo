"""Split the still of «El riad» from its passes: the picture with the disco off (the web's base plate), the same with
the kufi neon off and with the ENTRADAS neon off (the blinks), all through the very same glare and view transform
as the render, so they match the still pixel for pixel wherever the light group did not reach.

  blender -b --factory-startup --python comp.py -- exr=<still.exr> w=3840 h=1600 out=<dir> tag=desktop
Writes <tag>_base.png (the still itself), <tag>_neon_off.png, <tag>_entr_off.png (16-bit, display), <tag>_base.exr and
<tag>_base_half.exr (linear, the base at full and half size: the disco frames are rendered over the half one) and
<tag>_base_half.png (the half base through the same chain: what the frames are measured against).
"""
import bpy, os, sys
sys.path.insert(0, "Z:/home/ddev/www/barullo/tools/blender-pipeline")
import barullo_pipeline as bp

ARGS = dict(a.split("=", 1) for a in sys.argv[sys.argv.index("--") + 1:])
EXR, OUT, TAG = ARGS["exr"], ARGS["out"], ARGS.get("tag", "desktop")
sc = bpy.context.scene
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
sc.collection.objects.link(cam)
sc.camera = cam
img = bpy.data.images.load(EXR)
PATCH = bpy.data.images.load(ARGS["patch"]) if ARGS.get("patch") else None     # a border render of the same still
MASK = bpy.data.images.load(ARGS["mask"]) if ARGS.get("mask") else None        # white where the patch replaces it
if MASK:
    MASK.colorspace_settings.name = "Non-Color"
W, H = int(ARGS["w"]), int(ARGS["h"])          # a multilayer EXR reports no size until it is drawn
print("exr", W, H)
cfg = bp.PRESETS["preview"]
cfg.samples, cfg.min_samples, cfg.resolution_percentage, cfg.denoise = 1, 1, 100, False
cfg.resolution = (W, H)
bp.setup_render(sc, cfg)
sc.cycles.use_adaptive_sampling = False
sc.world = sc.world or bpy.data.worlds.new("w")
FX = bp.LensFX(glow_threshold=float(ARGS.get("glow_thr", 1.0)), glow_strength=float(ARGS.get("glow_str", 0.45)),
               glow_size=float(ARGS.get("glow_size", 0.7)), distortion=0.0, dispersion=0.003)
ONLY = ARGS.get("only")            # only=base: just the base picture (to try the glare without redoing the rest)


def mixnode(nt, kind):
    """Blender 5: the shader Mix node in RGBA mode is the compositor's add/subtract."""
    mx = nt.nodes.new("ShaderNodeMix")
    mx.data_type, mx.blend_type = "RGBA", kind
    next(i for i in mx.inputs if i.name == "Factor" and i.type == "VALUE").default_value = 1.0
    a = next(i for i in mx.inputs if i.name == "A" and i.type == "RGBA")
    b = next(i for i in mx.inputs if i.name == "B" and i.type == "RGBA")
    return mx, a, b, next(o for o in mx.outputs if o.type == "RGBA")


def tree(minus, chain=True, half=False):
    """Compositor: the EXR's combined (denoised by Cycles) minus the given light-group passes, each denoised here
    with the render's own guides (Cycles leaves the group passes noisy), then (chain) glare -> lens -> balance."""
    nt = bp.setup_compositor(sc, FX)
    rl = next(n for n in nt.nodes if n.type == "R_LAYERS")
    glare = next(n for n in nt.nodes if n.type == "GLARE")
    out = next(n for n in nt.nodes if n.type == "GROUP_OUTPUT")
    for lk in list(nt.links):
        if lk.from_node == rl:
            nt.links.remove(lk)
    nt.nodes.remove(rl)
    im = nt.nodes.new("CompositorNodeImage")
    im.image = img
    names = [o.name for o in im.outputs]
    if PATCH:
        pim = nt.nodes.new("CompositorNodeImage")
        pim.image = PATCH
        mim = nt.nodes.new("CompositorNodeImage")
        mim.image = MASK

    def passes(name):
        """The still's pass, or (with a patch) the patch's inside the mask and the still's outside."""
        a = next(o for o in im.outputs if o.name == name)
        if not PATCH:
            return a
        b = next(o for o in pim.outputs if o.name == name)
        mx = nt.nodes.new("ShaderNodeMix")
        mx.data_type, mx.blend_type = "RGBA", "MIX"
        nt.links.new(mim.outputs["Image"], next(i for i in mx.inputs if i.name == "Factor" and i.type == "VALUE"))
        nt.links.new(a, next(i for i in mx.inputs if i.name == "A" and i.type == "RGBA"))
        nt.links.new(b, next(i for i in mx.inputs if i.name == "B" and i.type == "RGBA"))
        return next(o for o in mx.outputs if o.type == "RGBA")

    src = passes("Image")
    for p in minus:
        pname = next(o.name for o in im.outputs if p in o.name.lower() and o.type == "RGBA")
        dn = nt.nodes.new("CompositorNodeDenoise")
        nt.links.new(passes(pname), dn.inputs["Image"])
        nt.links.new(passes("Denoising Albedo"), dn.inputs["Albedo"])
        nt.links.new(passes("Denoising Normal"), dn.inputs["Normal"])
        dn.inputs["HDR"].default_value = True
        for k, v in (("Prefilter", "ACCURATE"), ("Quality", "HIGH")):
            try:
                dn.inputs[k].default_value = v
            except (TypeError, KeyError):
                pass
        mx, a, b, o = mixnode(nt, "SUBTRACT")
        nt.links.new(src, a)
        nt.links.new(dn.outputs["Image"], b)
        src = o
    if half:
        scl = nt.nodes.new("CompositorNodeScale")
        try:
            scl.space = "RELATIVE"
        except Exception:
            pass
        for k in ("X", "Y"):
            if k in scl.inputs:
                scl.inputs[k].default_value = 0.5
        nt.links.new(src, scl.inputs["Image"])
        src = scl.outputs["Image"]
    if chain:
        nt.links.new(src, glare.inputs["Image"])
    else:
        for lk in list(nt.links):
            if lk.to_node == out:
                nt.links.remove(lk)
        nt.links.new(src, out.inputs["Image"])
    return names


def save(path, fmt):
    ims = sc.render.image_settings
    if fmt == "png":
        ims.file_format, ims.color_mode, ims.color_depth, ims.compression = "PNG", "RGB", "16", 30
    else:
        ims.file_format, ims.color_mode, ims.color_depth, ims.exr_codec = "OPEN_EXR", "RGB", "16", "ZIP"
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print("wrote", path)


names = tree([])
print("passes:", names)
save(os.path.join(OUT, f"{TAG}_base.png"), "png")                 # = the still (the disco is off in it)
if ONLY == "base":
    sys.exit(0)
tree(["neon"]); save(os.path.join(OUT, f"{TAG}_neon_off.png"), "png")
tree(["entradas"]); save(os.path.join(OUT, f"{TAG}_entr_off.png"), "png")
tree([], chain=False); save(os.path.join(OUT, f"{TAG}_base.exr"), "exr")
sc.render.resolution_x, sc.render.resolution_y = W // 2, H // 2
tree([], chain=False, half=True); save(os.path.join(OUT, f"{TAG}_base_half.exr"), "exr")
tree([], half=True); save(os.path.join(OUT, f"{TAG}_base_half.png"), "png")
print("comp ok")
