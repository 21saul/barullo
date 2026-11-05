"""Lens finish in the compositor: Render Layers -> Glare (Fog Glow) -> Lens Distortion -> Color Balance -> output.

Blender 5 replaced scene.node_tree with a compositing node group and dropped the Composite node: the
group's Image output is what gets rendered and saved. Glare and Lens Distortion settings are node inputs now.
"""
from dataclasses import dataclass
import bpy


@dataclass
class LensFX:
    glow_threshold: float = 1.0     # only what is brighter than white glows: metal highlights, lamps, gems
    glow_strength: float = 0.35
    glow_size: float = 0.6          # 0..1, fraction of the image the glow reaches
    glow_saturation: float = 1.0
    glow_quality: str = "High"
    distortion: float = -0.008      # barrel, barely: the edge bends like a real lens
    dispersion: float = 0.012       # chromatic fringe at the corners
    lens_jitter: bool = False       # True dithers the dispersion, but adds visible grain at low samples
    fit: bool = True                # scales to keep the frame filled
    # last step, a Lift/Gamma/Gain grade: neutral is (1, 1, 1). Use it to match a 3D layer to the plate it
    # will sit on (measure a neutral object in both and divide), so render and photo share one cast.
    lift: tuple = (1.0, 1.0, 1.0)
    gamma: tuple = (1.0, 1.0, 1.0)
    gain: tuple = (1.0, 1.0, 1.0)


def _set_menu(node, socket, wanted):
    s = node.inputs[socket]
    for w in wanted:
        try:
            s.default_value = w
            return w
        except (TypeError, ValueError):
            continue
    return s.default_value


def setup_compositor(scene=None, fx: LensFX | None = None):
    scene = scene or bpy.context.scene
    fx = fx or LensFX()
    if hasattr(scene, "use_nodes"):
        scene.use_nodes = True      # pre-5.0 builds
    name = f"COMP-{scene.name}"
    old = bpy.data.node_groups.get(name)
    if old:
        bpy.data.node_groups.remove(old)
    nt = bpy.data.node_groups.new(name, "CompositorNodeTree")
    nt.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    scene.compositing_node_group = nt
    N, L = nt.nodes.new, nt.links.new

    rl = N("CompositorNodeRLayers"); rl.location = (-600, 0)
    rl.scene = scene
    glare = N("CompositorNodeGlare"); glare.location = (-300, 0)
    _set_menu(glare, "Type", ("Fog Glow", "FOG_GLOW"))
    _set_menu(glare, "Quality", (fx.glow_quality, fx.glow_quality.upper()))
    glare.inputs["Threshold"].default_value = fx.glow_threshold
    glare.inputs["Strength"].default_value = fx.glow_strength
    glare.inputs["Size"].default_value = fx.glow_size
    glare.inputs["Saturation"].default_value = fx.glow_saturation
    lens = N("CompositorNodeLensdist"); lens.location = (0, 0)
    _set_menu(lens, "Type", ("Radial", "RADIAL"))
    lens.inputs["Distortion"].default_value = fx.distortion
    lens.inputs["Dispersion"].default_value = fx.dispersion
    lens.inputs["Jitter"].default_value = fx.lens_jitter
    lens.inputs["Fit"].default_value = fx.fit
    bal = N("CompositorNodeColorBalance"); bal.location = (300, 0)
    _set_menu(bal, "Type", ("Lift/Gamma/Gain", "LIFT_GAMMA_GAIN"))
    # Lift, Gamma and Gain each come as a value and a colour socket with the same name: take the colour one
    for name_, rgb in (("Lift", fx.lift), ("Gamma", fx.gamma), ("Gain", fx.gain)):
        sock = next(i for i in bal.inputs if i.name == name_ and i.type == "RGBA")
        sock.default_value = (*rgb, 1.0)
    out = N("NodeGroupOutput"); out.location = (600, 0)
    view = N("CompositorNodeViewer"); view.location = (600, -200)

    L(rl.outputs["Image"], glare.inputs["Image"])
    L(glare.outputs["Image"], lens.inputs["Image"])
    L(lens.outputs["Image"], bal.inputs["Image"])
    L(bal.outputs["Image"], out.inputs["Image"])
    L(bal.outputs["Image"], view.inputs["Image"])
    return nt
