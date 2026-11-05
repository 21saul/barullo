"""Three-point rig of area lights (key, fill, rim) that stays aimed at a target empty.

Move `RIG-target` and the three lights follow; scale `RIG-lights` and the whole rig grows round the subject.
Angles are in degrees round the subject: azimuth 0 = from the camera side (-Y), positive towards +X.
"""
from dataclasses import dataclass, field
import math
import bpy
from mathutils import Vector


@dataclass
class Light:
    name: str
    color: tuple
    energy: float           # watts at distance 1 m; scaled by distance² so changing distance keeps exposure
    azimuth: float
    elevation: float
    distance: float = 2.5
    size: float = 1.0
    spread: float = 180.0   # < 180 narrows the area light into a softbox with a grid
    shape: str = "RECTANGLE"
    aspect: float = 1.0     # size_y = size * aspect for rectangles (strip lights for the rim)


@dataclass
class ThreePoint:
    key: Light = field(default_factory=lambda: Light("key", (1.0, 0.18, 0.12), 45, -40, 35, size=1.2))
    fill: Light = field(default_factory=lambda: Light("fill", (0.12, 0.35, 1.0), 10, 55, 10, size=2.0))
    rim: Light = field(default_factory=lambda: Light("rim", (1.0, 0.85, 0.75), 70, 160, 30, size=0.35,
                                                     spread=60, aspect=4.0))

    def lights(self):
        return (self.key, self.fill, self.rim)


# alternatives: the Barullo look (reds on black) and a neutral studio for product checks
RIGS = {
    "contrast": ThreePoint(),
    "barullo": ThreePoint(
        key=Light("key", (1.0, 0.1, 0.06), 55, -35, 30, size=1.2),
        fill=Light("fill", (0.35, 0.02, 0.05), 8, 60, 5, size=2.5),
        rim=Light("rim", (1.0, 0.3, 0.25), 90, 155, 35, size=0.3, spread=50, aspect=5.0)),
    "studio": ThreePoint(
        key=Light("key", (1.0, 0.95, 0.88), 40, -40, 35, size=1.2),
        fill=Light("fill", (0.9, 0.95, 1.0), 12, 55, 10, size=2.0),
        rim=Light("rim", (1.0, 1.0, 1.0), 60, 160, 30, size=0.35, spread=60, aspect=4.0)),
}


def _empty(name, location, parent=None, scene=None):
    ob = bpy.data.objects.get(name) or bpy.data.objects.new(name, None)
    if ob.name not in (scene or bpy.context.scene).collection.all_objects:
        (scene or bpy.context.scene).collection.objects.link(ob)
    ob.location = location
    ob.parent = parent
    ob.empty_display_size = 0.2
    return ob


def three_point_rig(scene=None, target=(0, 0, 1), rig: ThreePoint | str = "contrast", scale=1.0, intensity=1.0):
    """Build (or rebuild) the rig round `target`. Returns {"key": ob, "fill": ob, "rim": ob, "target": ob}."""
    scene = scene or bpy.context.scene
    rig = RIGS[rig] if isinstance(rig, str) else rig
    centre = Vector(target)
    root = _empty("RIG-lights", centre, scene=scene)
    root.empty_display_type = "SPHERE"
    root.scale = (scale,) * 3
    aim = _empty("RIG-target", centre, scene=scene)
    aim.empty_display_type = "PLAIN_AXES"
    out = {"target": aim, "root": root}
    for lt in rig.lights():
        name = f"LGT-{lt.name}"
        old = bpy.data.objects.get(name)
        if old:
            bpy.data.objects.remove(old, do_unlink=True)
        data = bpy.data.lights.get(name) or bpy.data.lights.new(name, "AREA")
        data.type = "AREA"
        data.color = lt.color
        d = lt.distance * scale
        data.energy = lt.energy * d * d * intensity
        data.shape = lt.shape
        data.size = lt.size * scale
        if lt.shape in ("RECTANGLE", "ELLIPSE"):
            data.size_y = lt.size * lt.aspect * scale
        data.spread = math.radians(lt.spread)
        ob = bpy.data.objects.new(name, data)
        scene.collection.objects.link(ob)
        az, el = math.radians(lt.azimuth), math.radians(lt.elevation)
        ob.parent = root
        ob.location = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el))) * lt.distance
        con = ob.constraints.new("TRACK_TO")
        con.target = aim
        con.track_axis = "TRACK_NEGATIVE_Z"
        con.up_axis = "UP_Y"
        out[lt.name] = ob
    return out
