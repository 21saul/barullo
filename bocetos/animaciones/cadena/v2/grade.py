"""Plate layer grade: whatever the render's pinks, the stones become ruby; the glints stay white."""
import numpy as np


def ruby(rgba, hue=0.985, sat=0.92, gamma=1.25, keep_white=0.82, depth=1.0):
    rgb, a = rgba[..., :3], rgba[..., 3:4]
    mx, mn = rgb.max(-1), rgb.min(-1)
    s = np.where(mx > 1e-5, (mx - mn) / np.maximum(mx, 1e-5), 0)
    # stones darker (ruby, not coral); the glints, near white, keep their full value
    glint = np.clip((s - 0.0) * 0 + (mx - 0.9) / 0.1, 0, 1) * np.clip((0.35 - s) / 0.2, 0, 1)
    v = mx ** gamma * (depth + (1 - depth) * glint)
    # saturated pixels (stones, bed) go to ruby; near-neutral ones (silver, glints) keep their grey/white
    # stones are far above 0.4; the silver, now tinted to the photo's cast, sits below 0.25 and must stay silver
    w = np.clip((s - 0.26) / 0.2, 0, 1) * (1 - np.clip((v - keep_white) / (1 - keep_white), 0, 1) * 0.6)
    h6 = hue * 6
    i = int(h6) % 6
    f = h6 - int(h6)
    S = sat
    p, q, t = v * (1 - S), v * (1 - S * f), v * (1 - S * (1 - f))
    R, G, Bc = [(v, t, p), (q, v, p), (p, v, t), (p, q, v), (t, p, v), (v, p, q)][i]
    red = np.stack([R, G, Bc], -1)
    out = rgb * (1 - w[..., None]) + red * w[..., None]
    return np.concatenate([out, a], -1)
