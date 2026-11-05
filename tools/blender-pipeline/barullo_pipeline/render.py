"""Cycles core setup: GPU compute, samples tuned for animation, denoising, motion blur, colour management."""
import os
from dataclasses import dataclass
import bpy

# best first: whichever the machine offers is used, CPU only as the last resort
GPU_BACKENDS = ("OPTIX", "CUDA", "HIP", "ONEAPI", "METAL")


@dataclass
class RenderSettings:
    samples: int = 128                  # ceiling; adaptive sampling stops most pixels well before it
    adaptive_threshold: float = 0.02    # 0.01 for stills, 0.02-0.03 is invisible in motion
    min_samples: int = 16
    denoise: bool = True
    # light paths: enough for metal, glass and fur without the cost of the 12-bounce default
    max_bounces: int = 8
    diffuse_bounces: int = 3
    glossy_bounces: int = 4
    transmission_bounces: int = 8
    transparent_bounces: int = 8
    volume_bounces: int = 0
    clamp_indirect: float = 10.0        # kills fireflies from caustic paths; 0 disables
    caustics: bool = False
    motion_blur: bool = True
    shutter: float = 0.5                # in frames: 0.5 = the 180° shutter of film cameras
    motion_blur_position: str = "CENTER"
    resolution: tuple = (1920, 1080)
    resolution_percentage: int = 100
    fps: int = 24
    # AgX desaturates saturated reds towards pink; Khronos PBR Neutral keeps brand colours true
    view_transform: str = "Khronos PBR Neutral"
    look: str = "None"
    exposure: float = 0.0
    film_transparent: bool = False
    persistent_data: bool = True        # keeps the scene on the device between animation frames


PRESETS = {
    "preview": RenderSettings(samples=32, adaptive_threshold=0.08, min_samples=4, resolution_percentage=50,
                              max_bounces=4, glossy_bounces=2, diffuse_bounces=2),
    "animation": RenderSettings(),
    "final": RenderSettings(samples=512, adaptive_threshold=0.01, min_samples=32, max_bounces=12,
                            glossy_bounces=6, diffuse_bounces=4),
}


def enable_gpu():
    """Turn on every GPU of the best backend this machine has. Returns (backend, device names).
    BARULLO_DEVICE=CPU in the environment forces the CPU (e.g. the remote PC when its GPU driver is unwell)."""
    prefs = bpy.context.preferences.addons["cycles"].preferences
    if os.environ.get("BARULLO_DEVICE", "").upper() == "CPU":
        prefs.compute_device_type = "NONE"
        return "NONE", []
    for backend in GPU_BACKENDS:
        try:
            prefs.compute_device_type = backend
        except TypeError:
            continue                    # backend not compiled into this build
        prefs.refresh_devices()
        gpus = [d for d in prefs.devices if d.type == backend]
        if gpus:
            for d in prefs.devices:
                d.use = d.type == backend
            return backend, [d.name for d in gpus]
    prefs.compute_device_type = "NONE"
    return "NONE", []


def _set_enum(owner, prop, wanted):
    """Assign the first value of `wanted` this build knows; returns the one used (or None)."""
    # assignment, not enum_items: dynamic enums (denoiser, view transform) list nothing through bl_rna
    if not hasattr(owner, prop):
        return None
    for w in wanted:
        try:
            setattr(owner, prop, w)
            return w
        except TypeError:
            continue
    return None


def _cpu_like_gpu(cy):
    """On the CPU, intersect with Cycles' own BVH2 (what the HIP GPU uses) instead of Embree. With Embree the hair
    (RIBBONS curves) came out differently placed than on the GPU, so CPU and GPU frames of one sequence didn't match."""
    try:
        if "BVH2" in cy.bl_rna.properties["debug_bvh_layout"].enum_items.keys():
            cy.debug_bvh_layout = "BVH2"
            print("barullo_pipeline: CPU with BVH2 (no Embree), to match GPU renders")
    except (KeyError, AttributeError, TypeError) as e:
        print("barullo_pipeline: could not switch the CPU to BVH2:", e)


def setup_render(scene=None, cfg: RenderSettings | str = "animation"):
    scene = scene or bpy.context.scene
    cfg = PRESETS[cfg] if isinstance(cfg, str) else cfg
    scene.render.engine = "CYCLES"
    backend, gpus = enable_gpu()
    cy = scene.cycles
    cy.device = "GPU" if gpus else "CPU"
    if os.environ.get("BARULLO_DEVICE", "").upper() == "CPU":
        _cpu_like_gpu(cy)

    cy.samples = cfg.samples
    cy.use_adaptive_sampling = True
    cy.adaptive_threshold = cfg.adaptive_threshold
    cy.adaptive_min_samples = cfg.min_samples

    cy.use_denoising = cfg.denoise
    # OptiX only on NVIDIA; OpenImageDenoise everywhere else (and on the GPU when it can)
    denoiser = _set_enum(cy, "denoiser", ("OPTIX",) if backend == "OPTIX" else ("OPENIMAGEDENOISE",))
    if denoiser == "OPENIMAGEDENOISE":
        cy.denoising_input_passes = "RGB_ALBEDO_NORMAL"
        cy.denoising_prefilter = "ACCURATE"
        if hasattr(cy, "denoising_use_gpu"):
            cy.denoising_use_gpu = bool(gpus)
    # temporal stability: the same noise pattern every frame flickers less after denoising
    cy.seed = 0
    cy.use_animated_seed = False

    cy.max_bounces = cfg.max_bounces
    cy.diffuse_bounces = cfg.diffuse_bounces
    cy.glossy_bounces = cfg.glossy_bounces
    cy.transmission_bounces = cfg.transmission_bounces
    cy.transparent_max_bounces = cfg.transparent_bounces
    cy.volume_bounces = cfg.volume_bounces
    cy.sample_clamp_indirect = cfg.clamp_indirect
    cy.sample_clamp_direct = 0.0
    cy.caustics_reflective = cy.caustics_refractive = cfg.caustics
    cy.blur_glossy = 1.0                # filter glossy: fewer fireflies on metals

    r = scene.render
    r.use_motion_blur = cfg.motion_blur
    r.motion_blur_shutter = cfg.shutter
    _set_enum(r, "motion_blur_position", (cfg.motion_blur_position,))
    r.resolution_x, r.resolution_y = cfg.resolution
    r.resolution_percentage = cfg.resolution_percentage
    r.fps = cfg.fps
    r.film_transparent = cfg.film_transparent
    r.use_persistent_data = cfg.persistent_data

    vs = scene.view_settings
    _set_enum(vs, "view_transform", (cfg.view_transform, "AgX", "Filmic"))
    try:
        vs.look = cfg.look
    except TypeError:
        vs.look = "None"
    vs.exposure = cfg.exposure
    scene.display_settings.display_device = "sRGB"
    return {"backend": backend, "gpus": gpus, "denoiser": denoiser, "samples": cy.samples}
