"""Cadena hero · stage 1: the body, posed. Loaded by cadena.py with exec(); also runnable alone.

The Human Base Meshes female body comes in an A pose with open hands. Here:
  1. the fingers are curled into a fist round a 2.6 cm hole (where the chain runs) and the thumb folds over,
  2. the arms are posed by linear blend skinning with procedural weights: elbows down at the waist,
     forearms up, fists in front of the chest,
and the result is written into the base mesh (the multires detail rides on top). An armature with the
same weights is added afterwards so the arms can sway a little in the loop.
"""
import bpy, math
import numpy as np
from mathutils import Vector, Matrix, Quaternion

HBM = "C:/Users/Veintiuno/barullo-render/assets/hbm/human-base-meshes-bundle-v1.4.1/human_base_meshes_bundle.blend"
ARGS = globals().get("ARGS", {})


def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def load_body():
    with bpy.data.libraries.load(HBM) as (src, dst):
        dst.objects = ["GEO-body_female_realistic"]
    ob = dst.objects[0]
    bpy.context.scene.collection.objects.link(ob)
    ob.location = (0, 0, 0)
    ob.name = "body"
    # bake the multires sculpt into real geometry first: its displacements don't follow a re-posed cage
    md = next((m for m in ob.modifiers if m.type == "MULTIRES"), None)
    if md:
        lv = min(int(ARGS.get("mr", 2)), md.total_levels)
        md.levels = md.sculpt_levels = md.render_levels = lv
        dg = bpy.context.evaluated_depsgraph_get()
        me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
        old = ob.data
        ob.modifiers.clear()
        ob.data = me
        bpy.data.meshes.remove(old)
        me.name = "body"
    return ob


# rest-pose landmarks of the left arm (x > 0; the right one is the mirror)
SH = np.array([0.165, -0.01, 1.37])          # shoulder reference for the arm parameter
ARM_D = np.array([0.356, -0.13, -0.925])      # shoulder -> fingertip direction
S0 = np.array([0.168, -0.008, 1.345])          # shoulder joint
E0 = np.array([0.25, 0.0, 1.075])              # elbow
W0 = np.array([0.343, -0.035, 0.875])          # wrist
HA = np.array([0.439, -0.286, -0.852])         # hand frame: a = towards the fingertips
HW = np.array([-0.166, -0.958, 0.236])         #              w = across the knuckles, thumb side +
HN = np.array([0.883, -0.038, 0.468])          #              n = back of the hand
T_KN = 0.098                                   # knuckle line, distance from the wrist along a
R_FIST = float(ARGS.get("fist_r", 0.016))


# arm centreline (slice centroids of the rest mesh, by t along ARM_D): the arm is not straight
CL_T = np.array([-0.05, 0.0, 0.04, 0.08, 0.12, 0.16, 0.2, 0.24, 0.28, 0.32, 0.36, 0.4, 0.44, 0.48, 0.52, 0.56, 0.6, 0.64, 0.68, 0.72, 0.8])
CL_P = np.array([[0.12, 0.01, 1.39], [0.139, 0.006, 1.357], [0.165, -0.014, 1.327], [0.184, -0.02, 1.291], [0.193, -0.008, 1.253],
                 [0.201, -0.005, 1.211], [0.21, -0.005, 1.171], [0.234, 0.004, 1.137], [0.24, 0.003, 1.095],
                 [0.259, 0.005, 1.059], [0.278, -0.004, 1.023], [0.288, -0.014, 0.985], [0.312, -0.019, 0.949],
                 [0.324, -0.024, 0.915], [0.342, -0.034, 0.878], [0.35, -0.05, 0.841], [0.365, -0.065, 0.807],
                 [0.385, -0.072, 0.773], [0.400, -0.085, 0.739], [0.414, -0.089, 0.703], [0.44, -0.1, 0.63]])


def arm_param(co):
    t = (co - SH) @ ARM_D
    foot = np.stack([np.interp(t, CL_T, CL_P[:, k]) for k in range(3)], 1)
    perp = np.linalg.norm(co - foot, axis=1)
    return t, perp, foot


def arm_weights(co):
    """Weights for (upper, fore, hand) of the left arm, rest pose."""
    t, perp, foot = arm_param(co)
    side = co[:, 0] > 0.02
    near = perp < np.where(t > 0.48, 0.095, 0.068)
    # by the armpit the torso is closer than the arm radius: keep only what is lateral of the arm's inner skin
    lat = smooth((co[:, 0] - (foot[:, 0] - 0.05)) / 0.03)
    inarm = np.where(t > 0.16, 1.0, lat) * near * side * smooth((t + 0.01) / 0.07)
    u = smooth((0.305 - t) / 0.05)            # upper until the elbow
    h = smooth((t - 0.5) / 0.04)              # hand from the wrist
    f = (1 - u) * (1 - h)
    return u * inarm, f * inarm, h * inarm


def hand_local(co):
    d = co - W0
    return d @ HA, d @ HW, d @ HN


# fingers of the left hand in the rest pose: centre across the knuckles (w), tip distance from the wrist (a)
FINGERS = [(-0.053, 0.170), (-0.020, 0.192), (0.007, 0.204), (0.040, 0.193)]   # pinky, ring, middle, index
F_EDGES = [-1.0, -0.036, -0.007, 0.024, 0.06]
FLEX = [math.radians(float(ARGS.get(k, d))) for k, d in (("mcp", 72), ("pip", 92), ("dip", 50))]


def _rot(a, n, aj, nj, th, wgt):
    """Rotate (a, n) about the joint (aj, nj), curling towards the palm (-n), by th*wgt."""
    t = th * wgt
    da, dn = a - aj, n - nj
    return aj + da * np.cos(t) + dn * np.sin(t), nj - da * np.sin(t) + dn * np.cos(t)


def curl_fist(co, wh):
    """A fist round the chain: each finger flexes at its three joints (distal to proximal, each rotation
    carrying everything beyond it), the thumb swings over to the palm side. The joint positions are
    interpolated smoothly across the hand, so webs and knuckles deform without tears.
    Works on the rest-pose left hand."""
    a, w, n = hand_local(co)
    hand = (wh > 0.02)
    hw_ = np.clip(wh, 0, 1)
    wc = np.array([f[0] for f in FINGERS])
    tips = np.array([f[1] for f in FINGERS])
    Ls = np.array([0.072, 0.092, 0.098, 0.09])
    mcp = np.interp(w, wc, tips - Ls)
    L = np.interp(w, wc, Ls)
    # thumb weight: smooth in w and a; zero on the fingers
    tw = smooth((w - 0.038) / 0.02) * smooth((0.15 - a) / 0.03) * smooth((a - 0.005) / 0.03) * hw_
    fw = (1 - smooth((w - 0.045) / 0.012) * smooth((0.135 - a) / 0.02)) * hw_
    a2, n2, w2 = a.copy(), n.copy(), w.copy()
    for k, frac in ((2, 0.76), (1, 0.46), (0, 0.0)):
        jj = mcp + frac * L
        wg = smooth((a - jj + 0.008) / 0.016) * fw
        a2, n2 = _rot(a2, n2, jj, -0.004, FLEX[k], wg)
    ph = math.radians(float(ARGS.get("thumb", 58)))
    wb, nb = 0.03, 0.0
    dw, dn = w2 - wb, n2 - nb
    t_ = ph * tw
    w2 = wb + dw * np.cos(t_) + dn * np.sin(t_)
    n2 = nb - dw * np.sin(t_) + dn * np.cos(t_)
    a2, n2 = _rot(a2, n2, 0.092, -0.02, math.radians(28), smooth((a - 0.088) / 0.014) * tw)
    new = W0 + np.outer(a2, HA) + np.outer(w2, HW) + np.outer(n2, HN)
    return np.where(hand[:, None], new, co)


def rot_between(u, v):
    return Vector(u).normalized().rotation_difference(Vector(v).normalized()).to_matrix()


def frame_rot(a0, w0, a1, w1):
    """Rotation taking the orthonormal frame built from (a0, w0) onto the one built from (a1, w1)."""
    def fr(a, w):
        a = Vector(a).normalized()
        w = (Vector(w) - a * a.dot(Vector(w))).normalized()
        return Matrix((a, w, a.cross(w))).transposed()
    return fr(a1, w1) @ fr(a0, w0).transposed()


# target pose (left arm, world): elbow down by the waist and a little forward, fist in front of the chest
E1 = np.array([float(ARGS.get("elx", 0.245)), float(ARGS.get("ely", -0.06)), float(ARGS.get("elz", 1.085))])
W1 = np.array([float(ARGS.get("wrx", 0.205)), float(ARGS.get("wry", -0.245)), float(ARGS.get("wrz", 1.215))])
# fist: knuckles forward and in, thumb side up
HA1 = np.array([-0.55, -0.62, 0.56])
HW1 = np.array([-0.15, 0.05, 1.0])


def pose_arm(co, wu, wf, wh, mirror=False):
    m = np.array([-1.0, 1, 1]) if mirror else np.array([1.0, 1, 1])
    S, E, W = S0 * m, E0 * m, W0 * m
    E_, W_ = E1 * m, W1 * m
    Ru = np.array(rot_between(E - S, E_ - S))
    ha0, hw0 = HA * m, HW * m
    ha1, hw1 = HA1 * m, HW1 * m
    Rh = np.array(frame_rot(ha0, hw0, ha1, hw1))
    # forearm: aim at the new wrist and take the hand's twist, so the wrist doesn't wring like a sweet wrapper
    tw0 = hw0
    tw1 = Rh @ hw0
    Rf = np.array(frame_rot(W - E, tw0, W_ - E_, tw1))
    pu = S + (co - S) @ Ru.T
    pf = E_ + (co - E) @ Rf.T
    ph = W_ + (co - W) @ Rh.T
    rest = 1 - wu - wf - wh
    return rest[:, None] * co + wu[:, None] * pu + wf[:, None] * pf + wh[:, None] * ph, (S, E_, W_, Rh)


def build_body():
    ob = load_body()
    me = ob.data
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    out = co.copy()
    joints = {}
    for mirror in (False, True):
        m = np.array([-1.0, 1, 1]) if mirror else np.array([1.0, 1, 1])
        cl = co * m                                   # work in left-arm space
        wu, wf, wh = arm_weights(cl)
        cl = curl_fist(cl, wh)
        posed, j = pose_arm(cl, wu, wf, wh)
        sel = (cl[:, 0] > 0.02)
        out[sel] = (posed * m)[sel]
        joints["R" if mirror else "L"] = (wu, wf, wh, j)
    me.vertices.foreach_set("co", out.ravel())
    me.update()
    return ob, joints
