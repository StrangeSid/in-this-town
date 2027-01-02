#!/usr/bin/env python3
"""Manifest-driven Blender EEVEE renderer for Robux v2 (9:16 Shorts & 16:9 long-form).

Supports built-in character archetypes (guy, girl, dad, mom, grandpa, grandma, kid, baby),
crowd rigs (`BouxR6_Crowd`), wearable accessories, drop-in UGC hair meshes, outfit print
textures, WP2 layered anime faces, WP3 standardized animations/grounding/RMS lip-sync,
declarative superpower choreography macros, and reusable world.blend props/buildings.

Usage:
  blender --background --python tools/blender/render_blender.py -- --work episodes/00-asset-catalog --stills-only
  blender --background --python tools/blender/render_blender.py -- --work episodes/02-<slug> --aspect 9:16
"""
import argparse
import bmesh
import json
import math
import pathlib
import shutil
import subprocess
import sys

import bpy
from mathutils import Euler, Matrix, Vector

HERE = pathlib.Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

import animations as anim_lib

try:
    import choreography as choreo_lib
except Exception:
    choreo_lib = None

try:
    import face_compositor as face_comp
except Exception:
    face_comp = None

ROOT = HERE.parent.parent
ASSETS = ROOT / "assets" / "blender"
OUTFITS_DIR = ASSETS / "outfits"
FACES_DIR = ASSETS / "faces"

MOOD_FACE_EMIT = {
    "day": 0.22,
    "indoor": 0.18,
    "sunset": 0.15,
    "night": 0.08,
}

PROP_PROTECTED_TOKENS = (
    "Glass", "Tire", "Silver", "Lamp", "Tail", "Brass", "Screen", "Rim", "Blade", "Sole",
)

_FACE_IMG_CACHE: dict[str, bpy.types.Image] = {}

# Reusable character archetypes (uniform scale = zero shear; exact Neon §2.1 values)
ARCHETYPES = {
    "guy": {
        "scale": [1.00, 1.00, 1.00], "head_scale": 1.00, "hair": "hair_spiky", "eye_color": "dark",
        "accessories": [],
        "colors": {
            "skin": [0.85, 0.62, 0.45], "hair": [0.22, 0.16, 0.12],
            "torso": [0.14, 0.16, 0.22], "sleeve": [0.26, 0.44, 0.76],
            "pants": [0.14, 0.15, 0.20],
        },
    },
    "girl": {
        "scale": [0.94, 0.94, 0.94], "head_scale": 1.03, "hair": "hair_long_wave", "eye_color": "blue",
        "accessories": ["acc_skirt"],
        "colors": {
            "skin": [0.90, 0.68, 0.53], "hair": [0.46, 0.26, 0.16],
            "torso": [0.95, 0.94, 0.96], "sleeve": [0.88, 0.42, 0.58],
            "pants": [0.16, 0.18, 0.26], "skirt": [0.22, 0.26, 0.48],
        },
    },
    "dad": {
        "scale": [1.08, 1.08, 1.08], "head_scale": 0.96, "hair": "hair_slick", "eye_color": "dark",
        "accessories": ["acc_tie", "acc_mustache"],
        "colors": {
            "skin": [0.74, 0.50, 0.35], "hair": [0.20, 0.15, 0.12],
            "torso": [0.92, 0.94, 0.96], "sleeve": [0.20, 0.26, 0.36],
            "pants": [0.16, 0.18, 0.24],
        },
    },
    "mom": {
        "scale": [0.97, 0.97, 0.97], "head_scale": 1.00, "hair": "hair_bun", "eye_color": "green",
        "accessories": ["acc_skirt"],
        "colors": {
            "skin": [0.86, 0.63, 0.47], "hair": [0.36, 0.20, 0.12],
            "torso": [0.96, 0.92, 0.86], "sleeve": [0.26, 0.58, 0.52],
            "pants": [0.18, 0.22, 0.28], "skirt": [0.18, 0.42, 0.40],
        },
    },
    "grandpa": {
        "scale": [0.93, 0.93, 0.93], "head_scale": 1.02, "hair": "hair_slick", "eye_color": "dark",
        "idle_torso_pitch": 6.0,
        "accessories": ["acc_glasses", "acc_beard", "acc_cane"],
        "colors": {
            "skin": [0.80, 0.58, 0.43], "hair": [0.82, 0.83, 0.86],
            "torso": [0.48, 0.36, 0.26], "sleeve": [0.44, 0.32, 0.22],
            "pants": [0.24, 0.22, 0.20],
        },
    },
    "grandma": {
        "scale": [0.90, 0.90, 0.90], "head_scale": 1.03, "hair": "hair_bun", "eye_color": "dark",
        "idle_torso_pitch": 6.0,
        "accessories": ["acc_glasses", "acc_skirt"],
        "colors": {
            "skin": [0.88, 0.66, 0.52], "hair": [0.85, 0.86, 0.89],
            "torso": [0.86, 0.76, 0.88], "sleeve": [0.64, 0.44, 0.72],
            "pants": [0.26, 0.22, 0.32], "skirt": [0.44, 0.30, 0.52],
        },
    },
    "kid": {
        "scale": [0.74, 0.74, 0.74], "head_scale": 1.14, "hair": "hair_swept", "eye_color": "gold",
        "accessories": ["acc_cap", "acc_backpack"],
        "colors": {
            "skin": [0.88, 0.64, 0.46], "hair": [0.28, 0.18, 0.10],
            "torso": [0.96, 0.74, 0.20], "sleeve": [0.22, 0.56, 0.86],
            "pants": [0.18, 0.24, 0.42], "cap": [0.86, 0.24, 0.20],
        },
    },
    "baby": {
        "scale": [0.48, 0.48, 0.48], "head_scale": 1.30, "hair": "hair_swept", "eye_color": "blue",
        "accessories": ["acc_pacifier"], "hide_lapels": True,
        "colors": {
            "skin": [0.92, 0.72, 0.57], "hair": [0.58, 0.40, 0.22],
            "torso": [0.56, 0.84, 0.98], "sleeve": [0.56, 0.84, 0.98],
            "pants": [0.56, 0.84, 0.98],
        },
    },
}

ACC_ANCHOR = {
    "acc_glasses":  ("Head",  (0, 0, 4.62)),
    "acc_mustache": ("Head",  (0, 0, 4.62)),
    "acc_beard":    ("Head",  (0, 0, 4.62)),
    "acc_cap":      ("Head",  (0, 0, 4.62)),
    "acc_crown":    ("Head",  (0, 0, 4.62)),
    "acc_pacifier": ("Head",  (0, 0, 4.62)),
    "acc_tie":      ("Torso", (0, 0, 3.00)),
    "acc_backpack": ("Torso", (0, 0, 3.00)),
    "acc_skirt":    ("Root",  (0, 0, 2.00)),
    "acc_cane":     ("Arm.R", (-1.49, 0, 2.00)),
}

# Re-exported from animations.py (v2 fixed axis conventions)
POSE_PRESETS = dict(anim_lib.POSE_PRESETS)

VFX_LIGHT_SPECS = {
    "vfx_fireball":     ((1.00, 0.50, 0.14), 140.0, 0.60),
    "vfx_heal_ring":    ((0.36, 0.90, 0.63), 120.0, 0.50),
    "vfx_lightning":    ((0.55, 0.85, 1.00), 130.0, 0.40),
    "vfx_beam":         ((0.35, 0.85, 1.00), 120.0, 0.50),
    "vfx_impact_burst": ((1.00, 0.82, 0.42), 110.0, 0.50),
}


def _clamp01(v: float) -> float:
    return max(0.0, min(1.0, float(v)))


def exact_srgb_to_lin(rgb) -> tuple[float, float, float]:
    """Piecewise IEC 61966-2-1 sRGB -> Linear."""
    out = []
    for c in rgb[:3]:
        v = _clamp01(c)
        out.append(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4)
    return tuple(out)


def _scale_rgb(rgb, factor: float) -> tuple[float, float, float]:
    return tuple(_clamp01(float(c) * factor) for c in rgb[:3])


def _desaturate_rgb(rgb, amount: float = 0.35) -> tuple[float, float, float]:
    r, g, b = (float(rgb[0]), float(rgb[1]), float(rgb[2]))
    luma = 0.299 * r + 0.587 * g + 0.114 * b
    return (
        r + (luma - r) * amount,
        g + (luma - g) * amount,
        b + (luma - b) * amount,
    )


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", required=True, help="Episode directory (e.g. episodes/02-slug)")
    ap.add_argument("--aspect", default=None, choices=["9:16", "16:9"], help="Override aspect ratio")
    ap.add_argument("--scenes", default=None, help="Comma-separated scene/shot IDs to render")
    ap.add_argument("--stills-only", action="store_true", help="Render 1 preview still per scene")
    ap.add_argument("--samples", type=int, default=24, help="EEVEE samples")
    ap.add_argument("--out-dir", default=None, help="Override stills/frames output directory")
    return ap.parse_args(argv)


def _get_bsdf(mat):
    if mat is None or mat.node_tree is None:
        return None
    nodes = mat.node_tree.nodes
    bsdf = nodes.get("Principled BSDF")
    if bsdf is not None and bsdf.type == "BSDF_PRINCIPLED":
        return bsdf
    return next((n for n in nodes if n.type == "BSDF_PRINCIPLED"), None)


def _get_face_tex_node(mat):
    if mat is None or mat.node_tree is None:
        return None
    nodes = mat.node_tree.nodes
    node = nodes.get("FaceTexture")
    if node is not None and node.type == "TEX_IMAGE":
        return node
    return next((n for n in nodes if n.type == "TEX_IMAGE"), None)


def configure_eevee(scene, width, height, fps, samples=24):
    try:
        scene.render.engine = "BLENDER_EEVEE"
    except Exception:
        pass
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.render.fps = fps
    scene.render.image_settings.file_format = "JPEG"
    scene.render.image_settings.quality = 92
    if hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = samples
    if hasattr(scene.eevee, "use_raytracing"):
        try:
            scene.eevee.use_raytracing = True
        except Exception:
            pass
    if hasattr(scene.eevee, "shadow_resolution_scale"):
        try:
            scene.eevee.shadow_resolution_scale = 1.0
        except Exception:
            pass

    # View transform: AgX + Punchy with graceful fallback chain
    try:
        scene.view_settings.view_transform = "AgX"
        try:
            scene.view_settings.look = "AgX - Punchy"
        except Exception:
            try:
                scene.view_settings.look = "AgX - Medium High Contrast"
            except Exception:
                pass
    except Exception:
        try:
            scene.view_settings.view_transform = "Filmic"
        except Exception:
            pass

    if hasattr(scene.render, "compositor_device"):
        try:
            scene.render.compositor_device = "CPU"
        except Exception:
            pass

    if bpy.app.version >= (5, 0, 0):
        nt = bpy.data.node_groups.new("RobuxComp", "CompositorNodeTree")
        scene.compositing_node_group = nt
        nt.interface.new_socket(name="Image", in_out="OUTPUT", socket_type="NodeSocketColor")
        rl = nt.nodes.new("CompositorNodeRLayers")
        glare = nt.nodes.new("CompositorNodeGlare")
        # No dead "Mix" socket in Blender 5.3.1!
        for sock, val in (
            ("Type", "Bloom"),
            ("Quality", "Medium"),
            ("Threshold", 1.35),
            ("Size", 0.60),
            ("Strength", 0.32),
        ):
            if sock in glare.inputs:
                try:
                    glare.inputs[sock].default_value = val
                except Exception:
                    pass
        comp = nt.nodes.new("NodeGroupOutput")
        nt.links.new(rl.outputs["Image"], glare.inputs["Image"])
        nt.links.new(glare.outputs["Image"], comp.inputs["Image"])
    else:
        scene.use_nodes = True
        nt = scene.node_tree
        nt.nodes.clear()
        rl = nt.nodes.new("CompositorNodeRLayers")
        glare = nt.nodes.new("CompositorNodeGlare")
        glare.glare_type = "FOG_GLOW"
        glare.quality = "MEDIUM"
        glare.threshold = 1.35
        glare.size = 7
        comp = nt.nodes.new("CompositorNodeComposite")
        nt.links.new(rl.outputs["Image"], glare.inputs["Image"])
        nt.links.new(glare.outputs["Image"], comp.inputs["Image"])


def _setup_world_sky(world, horizon, mid, zenith, sky_strength, ambient, ambient_strength):
    """Atmospheric sky gradient for camera rays + clean slate-blue ambient fill for scene lighting."""
    if world.node_tree is None:
        world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputWorld")
    mix = nt.nodes.new("ShaderNodeMixShader")
    lp = nt.nodes.new("ShaderNodeLightPath")
    bg_amb = nt.nodes.new("ShaderNodeBackground")
    bg_cam = nt.nodes.new("ShaderNodeBackground")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    mr = nt.nodes.new("ShaderNodeMapRange")
    ramp = nt.nodes.new("ShaderNodeValToRGB")

    bg_amb.inputs["Color"].default_value = (*ambient, 1.0)
    bg_amb.inputs["Strength"].default_value = float(ambient_strength)
    bg_cam.inputs["Strength"].default_value = float(sky_strength)

    # World ray Z: horizon at 0.0, visible sky band 0.0..0.36 -> crisp blue zenith
    mr.clamp = True
    mr.inputs["From Min"].default_value = 0.0
    mr.inputs["From Max"].default_value = 0.36
    mr.inputs["To Min"].default_value = 0.0
    mr.inputs["To Max"].default_value = 1.0

    els = ramp.color_ramp.elements
    els[0].position = 0.0
    els[0].color = (*horizon, 1.0)
    els[1].position = 1.0
    els[1].color = (*zenith, 1.0)
    mid_el = els.new(0.32)
    mid_el.color = (*mid, 1.0)

    nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], mr.inputs["Value"])
    nt.links.new(mr.outputs["Result"], ramp.inputs[0])
    nt.links.new(ramp.outputs["Color"], bg_cam.inputs["Color"])
    nt.links.new(lp.outputs["Is Camera Ray"], mix.inputs[0])
    nt.links.new(bg_amb.outputs["Background"], mix.inputs[1])
    nt.links.new(bg_cam.outputs["Background"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])


def setup_world_and_sun(scene, mood="day"):
    mood = str(mood or "day").lower()
    world = bpy.data.worlds.new("RobuxWorld")
    scene.world = world

    world_presets = {
        "day": {
            "horizon": (1.00, 0.64, 0.30),
            "mid":     (0.18, 0.46, 0.94),
            "zenith":  (0.04, 0.18, 0.76),
            "sky_str": 1.06,
            "ambient": (0.28, 0.44, 0.76),
            "amb_str": 0.56,
        },
        "indoor": {
            "horizon": (0.34, 0.29, 0.24),
            "mid":     (0.34, 0.29, 0.24),
            "zenith":  (0.34, 0.29, 0.24),
            "sky_str": 0.68,
            "ambient": (0.38, 0.33, 0.27),
            "amb_str": 0.62,
        },
        "night": {
            "horizon": (0.05, 0.08, 0.19),
            "mid":     (0.05, 0.08, 0.19),
            "zenith":  (0.04, 0.06, 0.16),
            "sky_str": 0.50,
            "ambient": (0.09, 0.13, 0.26),
            "amb_str": 0.52,
        },
        "sunset": {
            "horizon": (1.00, 0.38, 0.12),
            "mid":     (0.34, 0.20, 0.44),
            "zenith":  (0.05, 0.08, 0.26),
            "sky_str": 1.05,
            "ambient": (0.46, 0.29, 0.34),
            "amb_str": 0.52,
        },
    }
    wp = world_presets.get(mood, world_presets["day"])
    _setup_world_sky(
        world,
        wp["horizon"], wp["mid"], wp["zenith"], wp["sky_str"],
        wp["ambient"], wp["amb_str"],
    )

    def add_light(name, ltype, energy, color, loc, rot_deg=None, size=None,
                  target=None, angle_deg=None, spot_deg=None):
        ldata = bpy.data.lights.new(name, type=ltype)
        ldata.energy = float(energy)
        ldata.color = tuple(float(c) for c in color[:3])
        if size is not None and hasattr(ldata, "size"):
            ldata.size = float(size)
        if angle_deg is not None and hasattr(ldata, "angle"):
            ldata.angle = math.radians(float(angle_deg))
        if spot_deg is not None and hasattr(ldata, "spot_size"):
            ldata.spot_size = math.radians(float(spot_deg))
            if hasattr(ldata, "spot_blend"):
                ldata.spot_blend = 0.35
        lobj = bpy.data.objects.new(name, ldata)
        scene.collection.objects.link(lobj)
        lobj.location = Vector(loc)
        if target is not None:
            direction = Vector(target) - Vector(loc)
            if direction.length > 1e-6:
                lobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        elif rot_deg is not None:
            lobj.rotation_euler = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ")
        return lobj

    if mood == "indoor":
        add_light("WindowSun", "SPOT", 1280, (1.0, 0.89, 0.70), (-7.5, 4.5, 9.0),
                  target=(2.0, -1.5, 1.0), spot_deg=48.0)
        add_light("CeilingBounce", "AREA", 1250, (1.0, 0.91, 0.78), (2.0, -4.0, 8.0),
                  size=6.0, target=(0.0, 0.0, 2.0))
        add_light("CoolFill", "AREA", 400, (0.74, 0.86, 1.0), (-7.0, -6.0, 6.5),
                  size=7.0, target=(0.0, 0.0, 2.5))
    elif mood == "night":
        add_light("MoonRim", "SUN", 3.6, (0.58, 0.76, 1.0), (-8.0, 8.0, 14.0),
                  rot_deg=(52, 0, 145))
        add_light("RimCool", "AREA", 1550, (0.42, 0.72, 1.0), (-6.0, 8.0, 8.0),
                  size=5.5, target=(0.0, 0.0, 2.5))
        add_light("NightFill", "AREA", 700, (0.58, 0.78, 1.0), (0.0, -15.0, 9.5),
                  size=10.0, target=(0.0, 0.0, 3.0))
    elif mood == "sunset":
        add_light("SunsetSun", "SUN", 3.4, (1.0, 0.68, 0.40), (8.0, -12.0, 10.0),
                  rot_deg=(68, 0, -38))
        add_light("VioletFill", "AREA", 130, (0.56, 0.42, 0.78), (-8.0, -4.0, 9.0),
                  size=10.0, target=(0.0, 0.0, 2.5))
        add_light("WarmRim", "AREA", 280, (1.0, 0.76, 0.48), (-5.0, 8.0, 7.0),
                  size=4.0, target=(0.0, 0.0, 2.5))
    else:  # day
        # Raking warm sun (40 deg elev / 40 deg azimuth) + cool slate-blue sky fill + warm rim
        add_light("KeySun", "SUN", 4.75, (1.0, 0.90, 0.72), (8.0, -10.0, 14.0),
                  rot_deg=(50, 0, -40), angle_deg=0.85)
        add_light("SkyFill", "AREA", 240, (0.58, 0.78, 1.0), (0.0, 0.0, 16.0),
                  size=12.0, target=(0.0, 0.0, 0.0))
        add_light("RimLight", "AREA", 480, (1.0, 0.82, 0.55), (6.5, 8.5, 7.5),
                  size=4.0, target=(0.0, -1.0, 3.2))


def append_collection(blend_path: pathlib.Path, col_name: str, scene):
    with bpy.data.libraries.load(str(blend_path), link=False) as (data_from, data_to):
        if col_name not in data_from.collections:
            raise KeyError(f"Collection '{col_name}' not found in {blend_path}")
        data_to.collections = [col_name]
    col = data_to.collections[0]
    scene.collection.children.link(col)
    return col


def append_object(blend_path: pathlib.Path, obj_name: str, scene):
    with bpy.data.libraries.load(str(blend_path), link=False) as (data_from, data_to):
        if obj_name not in data_from.objects:
            raise KeyError(f"Object '{obj_name}' not found in {blend_path}")
        data_to.objects = [obj_name]
    obj = data_to.objects[0]
    scene.collection.objects.link(obj)
    return obj


def _apply_color_to_material(mat, color_rgb, emission=None):
    if mat is None or mat.node_tree is None:
        return
    nt = mat.node_tree
    lin = exact_srgb_to_lin(color_rgb)
    bsdf = _get_bsdf(mat)
    if bsdf is None:
        return

    # Handle Mat_Hair 4-node ColorRamp gradient chain (Generated.Z -> ColorRamp -> Base Color)
    base_in = bsdf.inputs.get("Base Color")
    if base_in is not None and base_in.is_linked:
        link = base_in.links[0]
        src = link.from_node
        if src is not None and src.type == "VALTORGB" and src.color_ramp is not None:
            els = sorted(src.color_ramp.elements, key=lambda e: e.position)
            if len(els) >= 3:
                els[0].color = (*_scale_rgb(lin, 0.82), 1.0)
                els[len(els) // 2].color = (*lin, 1.0)
                els[-1].color = (*_scale_rgb(lin, 1.10), 1.0)
            elif len(els) == 2:
                els[0].color = (*_scale_rgb(lin, 0.82), 1.0)
                els[1].color = (*_scale_rgb(lin, 1.10), 1.0)
        elif base_in is not None:
            base_in.default_value = (*lin, 1.0)
    elif base_in is not None:
        base_in.default_value = (*lin, 1.0)

    if emission is not None:
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = (*lin, 1.0)
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = float(emission)


def _tune_material_pbr(mat, profile: str | None = None):
    """Enforce tactile material separation: skin velvet, matte-satin hair, matte cloth, crisp metal."""
    if mat is None or mat.node_tree is None:
        return
    bsdf = _get_bsdf(mat)
    if bsdf is None:
        return
    if profile is None:
        base = (mat.name or "").split(".")[0].lower()
        if "skin" in base:
            profile = "skin"
        elif "hair" in base:
            profile = "hair"
        elif "gold" in base or "metal" in base:
            profile = "metal"
        elif any(tok in base for tok in ("torso", "sleeve", "pants", "trim")):
            profile = "cloth"
    if profile == "skin":
        if "Roughness" in bsdf.inputs:
            bsdf.inputs["Roughness"].default_value = 0.58
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = 0.22
        if "Subsurface Weight" in bsdf.inputs:
            cur = float(bsdf.inputs["Subsurface Weight"].default_value)
            bsdf.inputs["Subsurface Weight"].default_value = max(0.0, min(cur, 0.04))
        if "Subsurface Scale" in bsdf.inputs:
            bsdf.inputs["Subsurface Scale"].default_value = 0.02
        if "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = 0.0
        if "Sheen Weight" in bsdf.inputs:
            bsdf.inputs["Sheen Weight"].default_value = 0.0
        if "Metallic" in bsdf.inputs:
            bsdf.inputs["Metallic"].default_value = 0.0
    elif profile == "hair":
        if "Roughness" in bsdf.inputs:
            bsdf.inputs["Roughness"].default_value = 0.54
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = 0.32
        if "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = 0.03
        if "Coat Roughness" in bsdf.inputs:
            bsdf.inputs["Coat Roughness"].default_value = 0.45
        if "Sheen Weight" in bsdf.inputs:
            bsdf.inputs["Sheen Weight"].default_value = 0.0
        if "Metallic" in bsdf.inputs:
            bsdf.inputs["Metallic"].default_value = 0.0
    elif profile == "cloth":
        if "Roughness" in bsdf.inputs:
            bsdf.inputs["Roughness"].default_value = 0.74
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = 0.22
        if "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = 0.0
        if "Sheen Weight" in bsdf.inputs:
            bsdf.inputs["Sheen Weight"].default_value = 0.18
        if "Sheen Roughness" in bsdf.inputs:
            bsdf.inputs["Sheen Roughness"].default_value = 0.65
        if "Metallic" in bsdf.inputs:
            bsdf.inputs["Metallic"].default_value = 0.0
    elif profile == "metal":
        if "Roughness" in bsdf.inputs:
            bsdf.inputs["Roughness"].default_value = 0.22
        if "Metallic" in bsdf.inputs:
            bsdf.inputs["Metallic"].default_value = 0.92
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = 0.55
        if "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = 0.0


def set_bsdf_color(obj, color_rgb, emission=None, profile=None):
    if not obj or not getattr(obj, "data", None) or not getattr(obj.data, "materials", None):
        return
    if len(obj.data.materials) == 0:
        return
    orig = obj.data.materials[0]
    if orig is None:
        return
    mat = orig.copy()
    obj.data.materials[0] = mat
    _apply_color_to_material(mat, color_rgb, emission=emission)
    if profile is not None:
        _tune_material_pbr(mat, profile)


def _tune_mesh_materials(obj, profile: str, slot_predicate=None):
    """Clone (if shared) and tune PBR response on matching material slots of a mesh."""
    if not obj or not getattr(obj, "data", None) or not getattr(obj.data, "materials", None):
        return
    mats = obj.data.materials
    for si in range(len(mats)):
        orig = mats[si]
        if orig is None:
            continue
        if slot_predicate is not None and not slot_predicate(orig):
            continue
        mat = orig.copy()
        mats[si] = mat
        _tune_material_pbr(mat, profile)


_TORSO_BLANK_IMG = None


def _get_torso_blank_image():
    global _TORSO_BLANK_IMG
    if _TORSO_BLANK_IMG is not None:
        try:
            if _TORSO_BLANK_IMG.name in bpy.data.images:
                return _TORSO_BLANK_IMG
        except Exception:
            pass
    img = bpy.data.images.new("TorsoPrintTransparent", 4, 4, alpha=True)
    img.pixels = [0.0] * (4 * 4 * 4)
    img.update()
    try:
        img.pack()
    except Exception:
        pass
    _TORSO_BLANK_IMG = img
    return img


def _find_mix_rgba_node(nt):
    if nt is None:
        return None
    for node in nt.nodes:
        if node.type == "MIX_RGB":
            return node
        if node.type == "MIX" and getattr(node, "data_type", "") == "RGBA":
            return node
    return None


def _torso_mix_base_socket(mix_node):
    if mix_node.type == "MIX_RGB":
        return mix_node.inputs.get("Color1")
    for sock in mix_node.inputs:
        if sock.type == "RGBA" and sock.identifier == "A_Color":
            return sock
    return mix_node.inputs[6] if len(mix_node.inputs) > 6 else None


def _torso_mix_factor_socket(mix_node):
    if mix_node.type == "MIX_RGB":
        return mix_node.inputs.get("Factor")
    return mix_node.inputs[0]


def _torso_mix_tex_color_socket(mix_node):
    if mix_node.type == "MIX_RGB":
        return mix_node.inputs.get("Color2")
    for sock in mix_node.inputs:
        if sock.type == "RGBA" and sock.identifier == "B_Color":
            return sock
    return mix_node.inputs[7] if len(mix_node.inputs) > 7 else None


def _torso_mix_result_socket(mix_node):
    if mix_node.type == "MIX_RGB":
        return mix_node.outputs.get("Color")
    for sock in mix_node.outputs:
        if sock.type == "RGBA" and sock.identifier == "Result_Color":
            return sock
    return mix_node.outputs[2] if len(mix_node.outputs) > 2 else None


def _configure_torso_print_material(mat, base_lin, tex_image=None, bind_print: bool = False):
    """Wire Mat_TorsoPrint (MixRGB or Blender 5 Mix RGBA) for base cloth or outfit overlay."""
    if mat is None or mat.node_tree is None:
        return
    nt = mat.node_tree
    bsdf = _get_bsdf(mat)
    tex = _get_tex_node_named(mat, "TorsoPrintTex")
    mix = _find_mix_rgba_node(nt)
    if bsdf is None:
        return
    base_in = bsdf.inputs.get("Base Color")
    if base_in is not None:
        base_in.default_value = (*base_lin, 1.0)
    if mix is None:
        return
    base_sock = _torso_mix_base_socket(mix)
    fac_sock = _torso_mix_factor_socket(mix)
    col2_sock = _torso_mix_tex_color_socket(mix)
    res_sock = _torso_mix_result_socket(mix)
    if base_sock is not None:
        base_sock.default_value = (*base_lin, 1.0)
    if bind_print and tex is not None:
        if tex_image is not None:
            tex.image = tex_image
        if fac_sock is not None:
            for lnk in list(fac_sock.links):
                nt.links.remove(lnk)
            nt.links.new(tex.outputs["Alpha"], fac_sock)
        if col2_sock is not None:
            for lnk in list(col2_sock.links):
                nt.links.remove(lnk)
            nt.links.new(tex.outputs["Color"], col2_sock)
    else:
        # Unset outfit: force Mix to pass base color cleanly (avoids opaque black TorsoPrintBlank)
        if tex is not None:
            tex.image = _get_torso_blank_image()
        if fac_sock is not None:
            for lnk in list(fac_sock.links):
                nt.links.remove(lnk)
            fac_sock.default_value = 0.0
    if base_in is not None and res_sock is not None:
        for lnk in list(base_in.links):
            nt.links.remove(lnk)
        nt.links.new(res_sock, base_in)
    _tune_material_pbr(mat, "cloth")


def set_torso_color(torso_obj, color_rgb):
    """Recolor torso slot 0 (base cloth) and slot 1 (Mat_TorsoPrint MixRGBA/MixRGB base)."""
    if not torso_obj or not getattr(torso_obj, "data", None) or not torso_obj.data.materials:
        return
    lin = exact_srgb_to_lin(color_rgb)
    orig0 = torso_obj.data.materials[0]
    if orig0 is not None:
        mat0 = orig0.copy()
        torso_obj.data.materials[0] = mat0
        _apply_color_to_material(mat0, color_rgb)
        _tune_material_pbr(mat0, "cloth")
    for si in range(1, len(torso_obj.data.materials)):
        orig = torso_obj.data.materials[si]
        if orig is None:
            continue
        mat = orig.copy()
        torso_obj.data.materials[si] = mat
        _configure_torso_print_material(mat, lin, bind_print=False)


def _is_protected_prop_material(name: str) -> bool:
    n = (name or "").lower()
    return any(tok.lower() in n for tok in PROP_PROTECTED_TOKENS)


def set_prop_color(obj, color_rgb, emission=None):
    """Multi-material prop tinting: skips Glass/Tire/Silver/Lamp/Tail/Brass/Screen/Rim/Blade/Sole."""
    if not obj or not getattr(obj, "data", None) or not getattr(obj.data, "materials", None):
        return
    mats = list(obj.data.materials)
    if not mats:
        return

    if len(mats) == 1:
        targets = [0] if mats[0] is not None and not _is_protected_prop_material(mats[0].name) else []
    else:
        non_prot = [
            i for i, m in enumerate(mats)
            if m is not None and not _is_protected_prop_material(m.name)
        ]
        if not non_prot:
            targets = []
        elif (obj.name or "").startswith("vfx_"):
            targets = [
                i for i in non_prot
                if "core" not in (mats[i].name or "").lower()
                and "white" not in (mats[i].name or "").lower()
            ] or non_prot
        elif (obj.name or "").startswith(("env_house", "env_shopfront")):
            wall_cands = [
                i for i in non_prot
                if any(k in (mats[i].name or "").lower() for k in ("house", "shop", "brick"))
                and "awning" not in (mats[i].name or "").lower()
            ]
            if wall_cands:
                targets = wall_cands[:1]
            else:
                targets = [0] if 0 in non_prot else [non_prot[0]]
        else:
            targets = [0] if 0 in non_prot else [non_prot[0]]

    for i in targets:
        orig = mats[i]
        if orig is None:
            continue
        mat = orig.copy()
        obj.data.materials[i] = mat
        _apply_color_to_material(mat, color_rgb, emission=emission)


def _tint_vfx_object(obj, color_rgb):
    if not obj or not getattr(obj, "data", None) or not getattr(obj.data, "materials", None):
        return
    lin = exact_srgb_to_lin(color_rgb)
    for si, orig in enumerate(obj.data.materials):
        if orig is None:
            continue
        mname = (orig.name or "").lower()
        if "core" in mname or "white" in mname:
            continue
        mat = orig.copy()
        obj.data.materials[si] = mat
        if mat.node_tree is None:
            continue
        bsdf = _get_bsdf(mat)
        if bsdf is None:
            continue
        if "Base Color" in bsdf.inputs:
            bsdf.inputs["Base Color"].default_value = (*lin, 1.0)
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = (*lin, 1.0)


def _attach_vfx_light(scene, obj, asset_name: str, color=None):
    if asset_name not in VFX_LIGHT_SPECS:
        return
    default_col, energy, radius = VFX_LIGHT_SPECS[asset_name]
    lcol = tuple(float(c) for c in color[:3]) if color is not None else default_col
    ldata = bpy.data.lights.new(f"VfxLight_{obj.name}", type="POINT")
    ldata.energy = float(energy)
    ldata.color = lcol
    if hasattr(ldata, "shadow_soft_size"):
        ldata.shadow_soft_size = float(radius)
    lobj = bpy.data.objects.new(f"VfxLightL_{obj.name}", ldata)
    scene.collection.objects.link(lobj)
    lobj.location = obj.location.copy()


def attach_practical_lights(scene, objs, mood: str):
    """Auto-attach practical lights for night/indoor moods from light_socket custom properties."""
    if mood not in ("night", "indoor"):
        return
    for obj in objs:
        if obj is None:
            continue
        if "light_socket" in obj:
            try:
                sock = tuple(float(v) for v in obj["light_socket"])
                world_pos = obj.matrix_world @ Vector(sock)
            except Exception:
                continue
            is_spot = "arena_spot" in (obj.name or "").lower()
            ldata = bpy.data.lights.new(f"Pract_{obj.name}", type="POINT")
            if mood == "night":
                ldata.energy = 4200.0 if is_spot else 360.0
            else:
                ldata.energy = 360.0 if is_spot else 360.0
            ldata.color = (0.88, 0.95, 1.0) if is_spot else (1.0, 0.82, 0.56)
            if is_spot and hasattr(ldata, "use_shadow"):
                ldata.use_shadow = False
            if hasattr(ldata, "shadow_soft_size"):
                ldata.shadow_soft_size = 0.45
            lobj = bpy.data.objects.new(f"PractL_{obj.name}", ldata)
            scene.collection.objects.link(lobj)
            lobj.location = world_pos
        if "spotlight_sockets" in obj:
            try:
                pts = list(obj["spotlight_sockets"])
            except Exception:
                pts = []
            for idx, pt in enumerate(pts):
                try:
                    pv = Vector(tuple(float(v) for v in pt))
                    wpos = obj.matrix_world @ pv
                except Exception:
                    continue
                ldata = bpy.data.lights.new(f"Spot_{obj.name}_{idx}", type="SPOT")
                ldata.energy = 9500.0 if mood == "night" else 1400.0
                ldata.color = (0.88, 0.94, 1.0)
                if hasattr(ldata, "spot_size"):
                    ldata.spot_size = math.radians(48.0 if mood == "night" else 40.0)
                if hasattr(ldata, "spot_blend"):
                    ldata.spot_blend = 0.45
                if hasattr(ldata, "shadow_soft_size"):
                    ldata.shadow_soft_size = 0.4
                lobj = bpy.data.objects.new(f"SpotL_{obj.name}_{idx}", ldata)
                scene.collection.objects.link(lobj)
                lobj.location = wpos
                aim = Vector((0.0, 0.0, 0.0)) - wpos
                if aim.length > 1e-6:
                    lobj.rotation_euler = aim.to_track_quat("-Z", "Y").to_euler()


def parent_to_bone(obj, arm, bone_name):
    obj.parent = arm
    obj.parent_type = "BONE"
    obj.parent_bone = bone_name
    b = arm.data.bones[bone_name]
    obj.matrix_parent_inverse = (
        arm.matrix_world @ b.matrix_local @ Matrix.Translation((0, b.length, 0))
    ).inverted()


def resolve_char_spec(spec: dict) -> dict:
    """Merge archetype defaults with per-character overrides from episode.json."""
    arch_name = spec.get("archetype")
    base = dict(ARCHETYPES.get(arch_name, {})) if arch_name else {}
    merged = {**base, **{k: v for k, v in spec.items() if k != "colors"}}
    merged["colors"] = {**base.get("colors", {}), **spec.get("colors", {})}
    return merged


def _configure_face_material(mat, mood: str):
    if mat is None or mat.node_tree is None:
        return
    nt = mat.node_tree
    bsdf = nt.nodes.get("FaceBSDF") or _get_bsdf(mat)
    if bsdf is not None and "Emission Strength" in bsdf.inputs:
        bsdf.inputs["Emission Strength"].default_value = float(MOOD_FACE_EMIT.get(mood, 0.22))
    if hasattr(mat, "surface_render_method"):
        try:
            mat.surface_render_method = "BLENDED"
        except Exception:
            pass


def _bind_outfit_to_torso(torso_obj, outfit_name: str):
    if not torso_obj or not outfit_name or not getattr(torso_obj, "data", None):
        return
    raw = str(outfit_name)
    cand = OUTFITS_DIR / (raw if raw.lower().endswith(".png") else f"{raw}.png")
    if not cand.exists():
        alt = pathlib.Path(raw)
        if alt.exists():
            cand = alt
        else:
            return
    img = _load_cached_image(str(cand))
    if img is None:
        return
    mats = torso_obj.data.materials
    if not mats:
        return
    target_idx = None
    for i, m in enumerate(mats):
        if m is not None and m.node_tree is not None:
            tex = _get_tex_node_named(m, "TorsoPrintTex")
            if tex is not None:
                target_idx = i
                break
    if target_idx is None:
        return
    orig = mats[target_idx]
    mat = orig.copy()
    mats[target_idx] = mat
    bsdf = _get_bsdf(mat)
    mix = _find_mix_rgba_node(mat.node_tree)
    base_lin = None
    if mix is not None:
        base_sock = _torso_mix_base_socket(mix)
        if base_sock is not None:
            base_lin = tuple(float(c) for c in base_sock.default_value[:3])
    if base_lin is None and bsdf is not None and "Base Color" in bsdf.inputs:
        base_lin = tuple(float(c) for c in bsdf.inputs["Base Color"].default_value[:3])
    if base_lin is None:
        base_lin = (0.1, 0.1, 0.14)
    _configure_torso_print_material(mat, base_lin, tex_image=img, bind_print=True)


def _get_tex_node_named(mat, preferred_name: str):
    if mat is None or mat.node_tree is None:
        return None
    node = mat.node_tree.nodes.get(preferred_name)
    if node is not None and node.type == "TEX_IMAGE":
        return node
    return None


def _apply_short_sleeve(by_suffix: dict, skin_rgb):
    """Swap cuff/lower sleeve material to Mat_Skin when short_sleeve is requested."""
    if skin_rgb is None:
        skin_rgb = (0.85, 0.62, 0.45)
    skin_cache = None
    skin_src = by_suffix.get("HandL") or by_suffix.get("Head")
    for part in ("ArmL", "ArmR"):
        arm_obj = by_suffix.get(part)
        if not arm_obj or not getattr(arm_obj, "data", None) or not arm_obj.data.materials:
            continue
        if arm_obj.data.users > 1:
            arm_obj.data = arm_obj.data.copy()
        me = arm_obj.data
        if skin_cache is None:
            base_src = None
            if skin_src is not None and getattr(skin_src.data, "materials", None) and skin_src.data.materials:
                base_src = skin_src.data.materials[0]
            if base_src is None:
                base_src = me.materials[0]
            skin_cache = base_src.copy()
            _apply_color_to_material(skin_cache, skin_rgb)
            _tune_material_pbr(skin_cache, "skin")
        me.materials.append(skin_cache)
        skin_idx = len(me.materials) - 1
        try:
            zs = [v.co.z for v in me.vertices]
            z_mid = 0.5 * (min(zs) + max(zs))
            bm = bmesh.new()
            bm.from_mesh(me)
            bmesh.ops.bisect_plane(
                bm,
                geom=bm.verts[:] + bm.edges[:] + bm.faces[:],
                plane_co=(0.0, 0.0, z_mid),
                plane_no=(0.0, 0.0, 1.0),
                clear_inner=False,
                clear_outer=False,
            )
            for f in bm.faces:
                if f.calc_center_median().z < z_mid - 1e-4:
                    f.material_index = skin_idx
            bm.to_mesh(me)
            bm.free()
            me.update()
        except Exception:
            pass
    for cuff_name in ("CuffL", "CuffR"):
        cuff = by_suffix.get(cuff_name)
        if cuff:
            set_bsdf_color(cuff, skin_rgb, profile="skin")


def spawn_character(char_id: str, raw_spec: dict, scene, mood: str = "day"):
    spec = resolve_char_spec(raw_spec)
    tier = str(spec.get("tier", "lead")).lower()
    col_name = "BouxR6_Crowd" if tier == "crowd" else "BouxR6"
    col = append_collection(ASSETS / "rigs.blend", col_name, scene)
    col.name = f"Char_{char_id}"
    arm = next(o for o in col.objects if o.type == "ARMATURE")
    arm.name = f"Rig_{char_id}"

    by_suffix = {o.name.split("_")[-1].split(".")[0]: o for o in col.objects if o.type == "MESH"}
    colors = dict(spec.get("colors", {}))
    if tier == "crowd":
        colors = {
            k: (_desaturate_rgb(v, 0.35) if isinstance(v, (list, tuple)) and len(v) >= 3 else v)
            for k, v in colors.items()
        }
        spec["colors"] = colors

    skin_rgb = colors.get("skin")
    skin_parts = [by_suffix.get(p) for p in ("Head", "Neck", "HandL", "HandR")]
    skin_src_mat = None
    for sp_obj in skin_parts:
        if sp_obj and getattr(sp_obj.data, "materials", None) and sp_obj.data.materials:
            orig_sm = sp_obj.data.materials[0]
            if orig_sm is not None:
                if skin_rgb is not None:
                    skin_src_mat = orig_sm.copy()
                    _apply_color_to_material(skin_src_mat, skin_rgb)
                    _tune_material_pbr(skin_src_mat, "skin")
                else:
                    skin_src_mat = orig_sm.copy()
                    _tune_material_pbr(skin_src_mat, "skin")
                break
    if skin_src_mat is not None:
        for sp_obj in skin_parts:
            if sp_obj and getattr(sp_obj.data, "materials", None) and len(sp_obj.data.materials) > 0:
                sp_obj.data.materials[0] = skin_src_mat
    if "torso" in colors:
        torso_obj = by_suffix.get("Torso")
        if torso_obj:
            set_torso_color(torso_obj, colors["torso"])
    else:
        # Ensure TorsoPrint slot uses base cloth color and is detached from shared library
        torso_obj = by_suffix.get("Torso")
        if torso_obj and getattr(torso_obj.data, "materials", None):
            mats = torso_obj.data.materials
            bsdf0 = _get_bsdf(mats[0]) if len(mats) > 0 and mats[0] is not None else None
            base_lin = (
                tuple(float(c) for c in bsdf0.inputs["Base Color"].default_value[:3])
                if bsdf0 is not None and "Base Color" in bsdf0.inputs
                else (0.1, 0.1, 0.14)
            )
            for i in range(1, len(mats)):
                orig = mats[i]
                if orig is not None and _get_tex_node_named(orig, "TorsoPrintTex") is not None:
                    mc = orig.copy()
                    mats[i] = mc
                    _configure_torso_print_material(mc, base_lin, bind_print=False)
    if "sleeve" in colors:
        for part in ("ArmL", "ArmR", "LapelL", "LapelR"):
            set_bsdf_color(by_suffix.get(part), colors["sleeve"], profile="cloth")
    if "pants" in colors:
        set_bsdf_color(by_suffix.get("LegL"), colors["pants"], profile="cloth")
        set_bsdf_color(by_suffix.get("LegR"), colors["pants"], profile="cloth")
    if "shoe" in colors:
        set_bsdf_color(by_suffix.get("ShoeL"), colors["shoe"])
        set_bsdf_color(by_suffix.get("ShoeR"), colors["shoe"])

    if spec.get("short_sleeve"):
        _apply_short_sleeve(by_suffix, skin_rgb or colors.get("skin", (0.85, 0.62, 0.45)))

    # Outfit print binding to slot 1 (Mat_TorsoPrint / TorsoPrintTex)
    if spec.get("outfit"):
        torso_obj = by_suffix.get("Torso")
        if torso_obj:
            _bind_outfit_to_torso(torso_obj, spec["outfit"])

    if spec.get("hide_lapels"):
        for lp in ("LapelL", "LapelR"):
            lp_obj = by_suffix.get(lp)
            if lp_obj:
                lp_obj.hide_render = True
                lp_obj.hide_viewport = True

    # Collar remains visible by default; GlowCuff (and Collar glow) toggled by glow_cuff
    glow_spec = spec.get("glow_cuff", colors.get("glow_cuff"))
    glow_enabled = bool(glow_spec)
    glow_color = (
        colors.get("glow_cuff")
        if isinstance(colors.get("glow_cuff"), (list, tuple))
        else (glow_spec if isinstance(glow_spec, (list, tuple)) else (0.15, 0.98, 0.55))
    )
    g_obj = by_suffix.get("GlowCuff")
    c_obj = by_suffix.get("Collar")
    if g_obj:
        if glow_enabled:
            g_obj.hide_render = False
            g_obj.hide_viewport = False
            set_bsdf_color(g_obj, glow_color, emission=5.5)
        else:
            g_obj.hide_render = True
            g_obj.hide_viewport = True
    if c_obj:
        c_obj.hide_render = False
        c_obj.hide_viewport = False
        if glow_enabled:
            set_bsdf_color(c_obj, glow_color, emission=5.5)
        elif "collar" in colors:
            set_bsdf_color(c_obj, colors["collar"], profile="cloth")

    # Attach 3D hair (supports drop-in assets/blender/hair/*.obj|fbx|glb OR rigs.blend presets)
    hair_style = spec.get("hair", "hair_spiky")
    if hair_style:
        drop_path = ASSETS / "hair" / hair_style
        hair = None
        if drop_path.exists() and drop_path.is_file():
            before = set(bpy.data.objects)
            ext = drop_path.suffix.lower()
            if ext == ".obj":
                bpy.ops.wm.obj_import(filepath=str(drop_path))
            elif ext == ".fbx":
                bpy.ops.import_scene.fbx(filepath=str(drop_path))
            elif ext in (".glb", ".gltf"):
                bpy.ops.import_scene.gltf(filepath=str(drop_path))
            added = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]
            if added:
                bpy.ops.object.select_all(action="DESELECT")
                for o in added:
                    o.select_set(True)
                bpy.context.view_layer.objects.active = added[0]
                if len(added) > 1:
                    bpy.ops.object.join()
                hair = bpy.context.active_object
                hair.location = (0, 0, 4.62)
        if hair is None:
            hair = append_object(ASSETS / "rigs.blend", hair_style, scene)
            hair.location = (0, 0, 4.62)
        hair.name = f"Hair_{char_id}"
        if "hair" in colors:
            set_bsdf_color(hair, colors["hair"], profile="hair")
        else:
            _tune_mesh_materials(
                hair, "hair",
                slot_predicate=lambda m: "hair" in (m.name or "").lower(),
            )
        # Prevent hair poking through caps
        if "acc_cap" in spec.get("accessories", []):
            hair.scale = (hair.scale[0], hair.scale[1], hair.scale[2] * 0.82)
        parent_to_bone(hair, arm, "Head")

    # Attach wearable accessories
    for acc_name in spec.get("accessories", []):
        if acc_name not in ACC_ANCHOR:
            continue
        bone_name, anchor = ACC_ANCHOR[acc_name]
        acc = append_object(ASSETS / "rigs.blend", acc_name, scene)
        acc.name = f"{acc_name}_{char_id}"
        acc.location = anchor
        if acc_name in ("acc_mustache", "acc_beard") and "hair" in colors:
            set_bsdf_color(acc, colors["hair"], profile="hair")
        elif acc_name == "acc_skirt" and "skirt" in colors:
            set_bsdf_color(acc, colors["skirt"], profile="cloth")
        elif acc_name == "acc_cap" and "cap" in colors:
            set_bsdf_color(acc, colors["cap"], profile="cloth")
        elif acc_name == "acc_backpack" and "backpack" in colors:
            set_bsdf_color(acc, colors["backpack"], profile="cloth")
        elif acc_name == "acc_tie" and "tie" in colors:
            set_bsdf_color(acc, colors["tie"], profile="cloth")
        elif acc_name == "acc_crown" and "crown" in colors:
            set_bsdf_color(acc, colors["crown"], profile="metal")
        parent_to_bone(acc, arm, bone_name)

    # Apply archetype body scale (uniform) & head scale
    if "scale" in spec:
        s = spec["scale"]
        arm.scale = (float(s), float(s), float(s)) if isinstance(s, (int, float)) else tuple(float(x) for x in s)
    if "head_scale" in spec and float(spec["head_scale"]) != 1.0:
        hs = float(spec["head_scale"])
        if "Head" in arm.pose.bones:
            arm.pose.bones["Head"].scale = (hs, hs, hs)
    if "idle_torso_pitch" in spec:
        try:
            arm["idle_torso_pitch"] = float(spec["idle_torso_pitch"])
        except Exception:
            pass

    # Dedicated per-character Mat_Face copy + mood-adaptive emission (no per-frame copies!)
    face_obj = by_suffix.get("Face")
    if face_obj and getattr(face_obj.data, "materials", None) and len(face_obj.data.materials) > 0:
        orig_fmat = face_obj.data.materials[0]
        if orig_fmat is not None:
            fmat = orig_fmat.copy()
            face_obj.data.materials[0] = fmat
            _configure_face_material(fmat, mood)
        face_obj.visible_shadow = False

    return arm, face_obj, spec


def _load_cached_image(path_str: str):
    key = str(pathlib.Path(path_str).resolve())
    img = _FACE_IMG_CACHE.get(key)
    if img is not None:
        return img
    try:
        img = bpy.data.images.load(key, check_existing=True)
    except Exception:
        return None
    _FACE_IMG_CACHE[key] = img
    return img


def _face_key_to_legacy_expr(face_key) -> str:
    eye, brow, mouth, fx = face_key
    fx_no_band = tuple(sorted(f for f in fx if f != "bandage"))
    for name, (pe, pb, pm, pfx) in anim_lib.FACE_PRESETS.items():
        if (pe, pb, pm) == (eye, brow, mouth) and tuple(sorted(pfx)) == fx_no_band:
            return name
    if eye == "ko_cross":
        return "ko"
    if eye == "glow_power":
        return "power"
    if eye == "blink":
        return "blink"
    if eye == "side_smug" or mouth == "smirk_asym":
        return "smirk"
    if eye == "wide_shock":
        return "shocked"
    if eye == "narrow_fierce":
        return "shout" if mouth == "shout_wide" else "angry"
    if eye == "closed_wince":
        if mouth == "shout_wide":
            return "cry"
        if mouth == "smile_curve":
            return "smile"
        if mouth in ("grin_open", "talk_open"):
            return "grin"
        return "wince"
    if eye == "closed_happy":
        return "grin"
    if eye == "half_lid":
        return "sad" if mouth == "frown_curve" else "determined"
    if mouth == "smile_curve":
        return "smile"
    if mouth == "grin_open":
        return "grin"
    if mouth == "shout_wide":
        return "shout"
    if mouth == "grit_teeth":
        return "angry"
    if mouth == "frown_curve":
        return "sad"
    if mouth == "shock_o":
        return "shocked"
    if mouth == "talk_small":
        return "talk_a"
    if mouth in ("talk_mid", "talk_open"):
        return "talk_b"
    return "neutral"


def _flat_face_path(eye_color: str, face_key) -> pathlib.Path:
    expr = _face_key_to_legacy_expr(face_key)
    bandage = "bandage" in face_key[3]
    if bandage:
        p_dark = FACES_DIR / f"dark_{expr}_bandage.png"
        if eye_color == "dark" and p_dark.exists():
            return p_dark
    p = FACES_DIR / f"{eye_color}_{expr}.png"
    if p.exists():
        return p
    p_dark = FACES_DIR / f"dark_{expr}.png"
    if p_dark.exists():
        return p_dark
    return FACES_DIR / "dark_neutral.png"


_FACE_COMP_SUBPROCESS = r"""
import json, sys
blender_dir = sys.argv[1]
sys.path.insert(0, blender_dir)
try:
    import face_compositor as fc
    reqs = json.loads(sys.stdin.read())
except Exception as exc:
    print(json.dumps({"__error__": str(exc)}))
    sys.exit(0)
out = {}
for req in reqs:
    tid = str(req["track_idx"])
    eye_color = str(req["eye_color"])
    hair_rgb = tuple(float(c) for c in req["hair_rgb"]) if req.get("hair_rgb") is not None else None
    keys = req.get("keys") or []
    tl = {}
    for i, k in enumerate(keys):
        tl[i] = (str(k[0]), str(k[1]), str(k[2]), tuple(str(x) for x in (k[3] or [])))
    if not tl:
        out[tid] = {}
        continue
    try:
        mp = fc.prebuild_shot_cache(eye_color, tl, hair_rgb=hair_rgb)
        out[tid] = {
            f"{k[0]}|{k[1]}|{k[2]}|{','.join(k[3])}": str(p)
            for k, p in mp.items()
        }
    except Exception:
        out[tid] = {}
print(json.dumps(out))
"""


def _decode_face_key_str(s: str):
    parts = s.split("|", 3)
    if len(parts) != 4:
        return None
    fx_raw = parts[3]
    fx = tuple(sorted(x for x in fx_raw.split(",") if x)) if fx_raw else ()
    return (parts[0], parts[1], parts[2], fx)


def _prebuild_face_maps(reqs: list[dict]) -> dict[int, dict[tuple, str]]:
    """Prebuild WP2 layered faces once per shot; falls back cleanly if PIL/layers missing."""
    if not reqs:
        return {}

    # 1. Direct in-process face_compositor if PIL is bundled with this Blender Python
    if face_comp is not None:
        try:
            out = {}
            for req in reqs:
                tl = {}
                for i, k in enumerate(req["keys"]):
                    tl[i] = (str(k[0]), str(k[1]), str(k[2]), tuple(str(x) for x in (k[3] or [])))
                if not tl:
                    out[req["track_idx"]] = {}
                    continue
                mp = face_comp.prebuild_shot_cache(
                    req["eye_color"], tl, hair_rgb=tuple(req["hair_rgb"])
                )
                out[req["track_idx"]] = {tuple(k): str(p) for k, p in mp.items()}
            if any(out.values()):
                return out
        except Exception:
            pass

    # 2. Host Python subprocess bridge (Blender's bundled Python lacks Pillow on macOS builds)
    payload = json.dumps(reqs)
    candidates = []
    for cand in (
        shutil.which("python3"),
        "/opt/homebrew/bin/python3",
        "/usr/local/bin/python3",
        "/usr/bin/python3",
    ):
        if cand and pathlib.Path(cand).exists() and cand not in candidates:
            candidates.append(cand)
    for py in candidates:
        try:
            proc = subprocess.run(
                [py, "-c", _FACE_COMP_SUBPROCESS, str(HERE)],
                input=payload,
                text=True,
                capture_output=True,
                timeout=30,
            )
        except Exception:
            continue
        if proc.returncode != 0 or not proc.stdout.strip():
            continue
        try:
            raw = json.loads(proc.stdout.strip().splitlines()[-1])
        except Exception:
            continue
        if not isinstance(raw, dict) or "__error__" in raw:
            continue
        out = {}
        for req in reqs:
            tid = str(req["track_idx"])
            entry = raw.get(tid) or {}
            mapped = {}
            if isinstance(entry, dict):
                for ks, path_str in entry.items():
                    fk = _decode_face_key_str(ks)
                    if fk is not None and pathlib.Path(path_str).exists():
                        mapped[fk] = path_str
            out[req["track_idx"]] = mapped
        if any(out.values()):
            return out
    return {}


def set_face(face_obj, eye_color: str, expr_or_key, bandage: bool = False, prebuilt_map=None):
    """Cached face setter (never copies materials per call). Accepts expr preset name or FaceKey."""
    if not face_obj or not getattr(face_obj.data, "materials", None) or not face_obj.data.materials:
        return
    mat = face_obj.data.materials[0]
    if mat is None:
        return
    if isinstance(expr_or_key, (tuple, list)) and len(expr_or_key) == 4:
        fkey = (
            str(expr_or_key[0]),
            str(expr_or_key[1]),
            str(expr_or_key[2]),
            tuple(sorted(str(x) for x in expr_or_key[3])),
        )
    else:
        fkey = anim_lib.resolve_face_preset(str(expr_or_key), bandage=bandage)
    path = None
    if prebuilt_map:
        path = prebuilt_map.get(fkey)
    if not path:
        path = str(_flat_face_path(eye_color, fkey))
    if face_obj.get("_robux_last_face_path") == path:
        return
    tex = _get_face_tex_node(mat)
    img = _load_cached_image(path)
    if tex is not None and img is not None:
        tex.image = img
        try:
            face_obj["_robux_last_face_path"] = path
        except Exception:
            pass


def apply_pose(arm, pose_name: str, frame: int, auto_ground: bool = True, has_shoes: bool = True):
    if pose_name == "sit_idle" and pose_name not in POSE_PRESETS:
        preset = anim_lib.LOOP_ANIMS["sit_idle"][1][0][1]
    else:
        preset = POSE_PRESETS.get(pose_name, POSE_PRESETS["idle"])
    idle_pitch = float(arm.get("idle_torso_pitch", 0.0)) if pose_name in ("idle", "relaxed") else 0.0
    for pb in arm.pose.bones:
        pb.rotation_mode = "XYZ"
        deg = list(preset.get(pb.name, (0, 0, 0)))
        if pb.name == "Torso" and idle_pitch:
            deg[0] = float(deg[0]) + idle_pitch
        pb.rotation_euler = Euler(tuple(math.radians(float(a)) for a in deg), "XYZ")
        pb.keyframe_insert(data_path="rotation_euler", frame=frame)
    if "Torso" in arm.pose.bones:
        arm.pose.bones["Torso"].scale = (1.0, 1.0, 1.0)
        arm.pose.bones["Torso"].keyframe_insert(data_path="scale", frame=frame)
    if "Root" in arm.pose.bones:
        if auto_ground:
            seat_z = 1.25 if pose_name in ("sit_idle", "sit") else None
            rz = anim_lib.solve_ground_root_z(preset, seat_top_z=seat_z, has_shoes=has_shoes)
        else:
            rz = 0.0
        root_pb = arm.pose.bones["Root"]
        root_pb.location = Vector((0.0, float(rz), 0.0))
        root_pb.keyframe_insert(data_path="location", frame=frame)


def aim_camera(cam, pos, target, lens=45.0, fstop=2.2, frame=1):
    cam.location = Vector(pos)
    direction = Vector(target) - Vector(pos)
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = float(lens)
    use_dof = bool(fstop is not None and float(fstop) > 0.0)
    cam.data.dof.use_dof = use_dof
    if use_dof:
        cam.data.dof.focus_distance = max(0.5, direction.length)
        cam.data.dof.aperture_fstop = float(fstop)
    cam.keyframe_insert(data_path="location", frame=frame)
    cam.keyframe_insert(data_path="rotation_euler", frame=frame)
    cam.data.keyframe_insert(data_path="lens", frame=frame)
    try:
        cam.data.dof.keyframe_insert(data_path="use_dof", frame=frame)
    except Exception:
        pass
    if cam.data.dof.use_dof:
        # Blender 5.3.1 crash fix: keyframe focus_distance on cam.data.dof, NOT cam.data
        cam.data.dof.keyframe_insert(data_path="focus_distance", frame=frame)
        cam.data.dof.keyframe_insert(data_path="aperture_fstop", frame=frame)


def render_shot(
    work: pathlib.Path,
    cfg: dict,
    shot: dict,
    f_start: int,
    f_end: int,
    width: int,
    height: int,
    fps: int,
    samples: int,
    stills_only: bool,
    out_dir=None,
):
    _FACE_IMG_CACHE.clear()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.app.handlers.frame_change_pre.clear()
    scene = bpy.context.scene
    mood = str(shot.get("mood", "day")).lower()
    configure_eevee(scene, width, height, fps, samples=samples)
    setup_world_and_sun(scene, mood=mood)

    spawned_objs = []
    set_name = shot.get("set", "set_town_street")
    set_col = append_collection(ASSETS / "sets.blend", set_name, scene)
    if set_col is not None:
        try:
            spawned_objs.extend(list(set_col.all_objects))
        except Exception:
            spawned_objs.extend(list(set_col.objects))

    # Spawn reusable world.blend props/buildings/trees/rocks/cars
    for prop in shot.get("props", []):
        asset_name = prop["asset"]
        src = ASSETS / ("world.blend" if asset_name.startswith("env_") else "vfx.blend")
        obj = append_object(src, asset_name, scene)
        obj.location = Vector(prop.get("pos", [0, 0, 0]))
        if "yaw" in prop:
            obj.rotation_euler = Euler((0, 0, math.radians(prop["yaw"])), "XYZ")
        if "scale" in prop:
            s = prop["scale"]
            obj.scale = (float(s), float(s), float(s)) if isinstance(s, (int, float)) else tuple(float(x) for x in s)
        if "color" in prop:
            if asset_name.startswith("vfx_"):
                _tint_vfx_object(obj, prop["color"])
            else:
                set_prop_color(obj, prop["color"])
        spawned_objs.append(obj)

    # Spawn characters
    char_defs = cfg.get("blender", {}).get("characters", {})
    actors = {}
    for idx, c_act in enumerate(shot.get("characters", [])):
        cid = c_act["id"]
        raw_spec = {**char_defs.get(cid, {})}
        for key in (
            "archetype", "tier", "outfit", "short_sleeve", "glow_cuff",
            "hair", "eye_color", "bandage", "accessories", "scale",
            "head_scale", "hide_lapels",
        ):
            if key in c_act:
                raw_spec[key] = c_act[key]
        if isinstance(c_act.get("colors"), dict):
            merged_colors = dict(raw_spec.get("colors", {}))
            merged_colors.update(c_act["colors"])
            raw_spec["colors"] = merged_colors

        arm, face_obj, spec = spawn_character(cid, raw_spec, scene, mood=mood)
        pos_vec = c_act.get("pos", [0, 0, 0])
        arm.location = Vector(pos_vec)
        arm.rotation_euler = Euler((0, 0, math.radians(c_act.get("yaw", 0))), "XYZ")
        arm.keyframe_insert(data_path="location", frame=f_start)
        arm.keyframe_insert(data_path="rotation_euler", frame=f_start)
        if "pos_end" in c_act:
            arm.location = Vector(c_act["pos_end"])
            arm.keyframe_insert(data_path="location", frame=f_end)
        if "yaw_end" in c_act:
            arm.rotation_euler = Euler((0, 0, math.radians(c_act["yaw_end"])), "XYZ")
            arm.keyframe_insert(data_path="rotation_euler", frame=f_end)

        base_expr = c_act.get("face", "neutral")
        eye_color = spec.get("eye_color", "dark")
        bandage = bool(spec.get("bandage", False))
        hair_raw = spec.get("colors", {}).get("hair", (0.22, 0.19, 0.25))
        if isinstance(hair_raw, (list, tuple)) and len(hair_raw) >= 3:
            hair_rgb = tuple(float(x) for x in hair_raw[:3])
        else:
            hair_rgb = (0.22, 0.19, 0.25)

        # Standardized animation clip OR static pose / pose-to-pose
        anim_name = c_act.get("anim")
        if anim_name and anim_lib.apply_animation(
            arm, anim_name, f_start, f_end, speed=float(c_act.get("anim_speed", 1.0))
        ):
            pass
        else:
            apply_pose(arm, c_act.get("pose", "idle"), f_start)
            if "pose_end" in c_act:
                apply_pose(arm, c_act["pose_end"], f_end)

        # Face update callback: swap image ONLY when path changes (zero material copy leak!)
        actors[cid] = {
            "arm": arm,
            "face_obj": face_obj,
            "spec": spec,
            "pos": tuple(float(x) for x in pos_vec),
            "face_overrides": [],
            "_base_expr": base_expr,
            "_eye_color": eye_color,
            "_bandage": bandage,
            "_hair_rgb": hair_rgb,
            "_is_talking": bool(c_act.get("talking", anim_name in ("talk", "talk_excited", "argue"))),
            "_auto_blink": bool(c_act.get("auto_blink", not stills_only)),
            "_voice_slug": c_act.get("voice_slug"),
            "_seed": idx + 1,
        }

    # WP3 Choreography macros: execute before face timelines so macro face overrides merge cleanly
    choreo_list = shot.get("choreo") or shot.get("choreography") or []
    if choreo_list and choreo_lib is not None:
        def _spawn_choreo_vfx(asset, pos, vf0, vf1, scale_keys=None, pos_keys=None, color=None, direction=None):
            obj = append_object(ASSETS / "vfx.blend", asset, scene)
            obj.visible_shadow = False
            base_pos = Vector(pos)
            obj.location = base_pos
            obj.keyframe_insert(data_path="location", frame=int(vf0))
            if pos_keys:
                for fr, pt in pos_keys:
                    obj.location = Vector(pt)
                    obj.keyframe_insert(data_path="location", frame=int(fr))
            else:
                obj.location = base_pos
                obj.keyframe_insert(data_path="location", frame=int(vf1))
            if direction is not None:
                dvec = Vector(direction)
                if dvec.length > 1e-9:
                    obj.rotation_euler = dvec.normalized().to_track_quat("-Y", "Z").to_euler()
                    obj.keyframe_insert(data_path="rotation_euler", frame=int(vf0))
                    obj.keyframe_insert(data_path="rotation_euler", frame=int(vf1))
            if color is not None:
                _tint_vfx_object(obj, color)
            if scale_keys:
                for fr, s in scale_keys:
                    if isinstance(s, (int, float)):
                        sv = (float(s), float(s), float(s))
                    else:
                        sv = tuple(float(x) for x in s)
                    obj.scale = sv
                    obj.keyframe_insert(data_path="scale", frame=int(fr))
                # Collapse cleanly one frame after macro window ends
                obj.scale = (0.001, 0.001, 0.001)
                obj.keyframe_insert(data_path="scale", frame=int(vf1) + 1)
            else:
                obj.scale = (1.0, 1.0, 1.0)
                obj.keyframe_insert(data_path="scale", frame=int(vf0))
            return obj

        def _add_choreo_light(name, color, lf0, lf1, energy_keys, pos, radius=0.5):
            ldata = bpy.data.lights.new(str(name), type="POINT")
            ldata.color = tuple(float(c) for c in color[:3])
            if hasattr(ldata, "shadow_soft_size"):
                ldata.shadow_soft_size = float(radius)
            lobj = bpy.data.objects.new(f"L_{name}", ldata)
            scene.collection.objects.link(lobj)
            lobj.location = Vector(pos)
            if energy_keys:
                ldata.energy = float(energy_keys[0][1])
                for fr, en in energy_keys:
                    ldata.energy = float(en)
                    ldata.keyframe_insert(data_path="energy", frame=int(fr))
            else:
                ldata.energy = 0.0
            return lobj

        choreo_meta = choreo_lib.apply_choreography(
            choreo_list,
            actors,
            scene,
            f_start,
            f_end,
            fps=fps,
            spawn_vfx_fn=_spawn_choreo_vfx,
            add_light_fn=_add_choreo_light,
        )
        ev_dir = work / "choreo_events"
        ev_dir.mkdir(parents=True, exist_ok=True)
        (ev_dir / f"{shot['id']}.json").write_text(
            json.dumps(choreo_meta, indent=2, default=list),
            encoding="utf-8",
        )

    # Build WP2/WP3 face timelines + prebuild WP2 layered cache once per shot
    face_tracks = []
    face_prebuild_reqs = []
    for cid, entry in actors.items():
        face_obj = entry["face_obj"]
        if not face_obj:
            continue
        is_talking = entry["_is_talking"]
        auto_blink = entry["_auto_blink"]
        base_expr = entry["_base_expr"]
        bandage = entry["_bandage"]
        eye_color = entry["_eye_color"]
        hair_rgb = entry["_hair_rgb"]
        overrides = entry["face_overrides"] or None
        visemes = None
        if is_talking:
            vslug = entry.get("_voice_slug")
            if vslug:
                wav_path = work / "audio" / "decoded" / f"{vslug}.wav"
                if not wav_path.exists():
                    alt_wav = work / "audio" / "lines" / f"{vslug}.wav"
                    if alt_wav.exists():
                        wav_path = alt_wav
                if wav_path.exists():
                    try:
                        visemes = anim_lib.compute_rms_visemes(
                            wav_path, fps=fps, f_start=f_start, f_end=f_end
                        )
                    except Exception as exc:
                        print(f"WARN RMS lip-sync {vslug}: {exc}")
        tl = anim_lib.build_face_timeline_v2(
            base_expr,
            f_start,
            f_end,
            talking=is_talking,
            auto_blink=auto_blink,
            bandage=bandage,
            seed=entry["_seed"],
            visemes=visemes,
            overrides=overrides,
        )
        unique_keys = sorted({
            (k[0], k[1], k[2], tuple(sorted(k[3])))
            for k in tl.values()
        })
        track_idx = len(face_tracks)
        face_prebuild_reqs.append({
            "track_idx": track_idx,
            "eye_color": eye_color,
            "hair_rgb": list(hair_rgb),
            "keys": [list(k) for k in unique_keys],
        })
        fmat = face_obj.data.materials[0] if getattr(face_obj.data, "materials", None) else None
        if fmat is not None:
            _configure_face_material(fmat, mood)
        tex_node = _get_face_tex_node(fmat) if fmat is not None else None
        face_tracks.append({
            "char_id": cid,
            "face_obj": face_obj,
            "mat": fmat,
            "tex_node": tex_node,
            "eye_color": eye_color,
            "hair_rgb": hair_rgb,
            "tl": tl,
            "prebuilt": {},
            "last_path": None,
        })

    if face_prebuild_reqs:
        built = _prebuild_face_maps(face_prebuild_reqs)
        for req in face_prebuild_reqs:
            ti = req["track_idx"]
            face_tracks[ti]["prebuilt"] = built.get(ti, {})

    def _apply_face_track_at(track, frame: int):
        tl = track["tl"]
        fk = tl.get(frame)
        if fk is None and tl:
            nearest = min(tl.keys(), key=lambda k: abs(k - frame))
            fk = tl.get(nearest)
        if fk is None:
            return
        norm = (fk[0], fk[1], fk[2], tuple(sorted(fk[3])))
        path = track["prebuilt"].get(norm)
        if not path:
            path = str(_flat_face_path(track["eye_color"], norm))
        if path == track["last_path"]:
            return
        img = _load_cached_image(path)
        if img is not None and track["tex_node"] is not None:
            track["tex_node"].image = img
            track["last_path"] = path

    if face_tracks:
        init_frame = (f_start + f_end) // 2 if stills_only else f_start
        for tr in face_tracks:
            _apply_face_track_at(tr, init_frame)

        def _update_faces(scn, *_args):
            fr = scn.frame_current
            for tr in face_tracks:
                _apply_face_track_at(tr, fr)

        bpy.app.handlers.frame_change_pre.append(_update_faces)

    # Static VFX props (visible_shadow=False + tinted point light)
    for vfx in shot.get("vfx", []):
        asset_name = vfx["asset"]
        src = ASSETS / ("world.blend" if asset_name.startswith("env_") else "vfx.blend")
        obj = append_object(src, asset_name, scene)
        obj.location = Vector(vfx.get("pos", [0, 0, 2]))
        if "yaw" in vfx:
            obj.rotation_euler = Euler((0, 0, math.radians(vfx["yaw"])), "XYZ")
        if "scale" in vfx:
            s = vfx["scale"]
            obj.scale = (float(s), float(s), float(s)) if isinstance(s, (int, float)) else tuple(float(x) for x in s)
        if asset_name.startswith("vfx_"):
            obj.visible_shadow = False
            if "color" in vfx:
                _tint_vfx_object(obj, vfx["color"])
            _attach_vfx_light(scene, obj, asset_name, color=vfx.get("color"))
        spawned_objs.append(obj)

    # Auto practical lights from light_socket / spotlight_sockets in night/indoor moods
    if spawned_objs:
        try:
            bpy.context.view_layer.update()
        except Exception:
            pass
        attach_practical_lights(scene, spawned_objs, mood)

    # Camera setup
    cam_data = bpy.data.cameras.new("MainCam")
    cam = bpy.data.objects.new("MainCam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    c0 = shot.get("cam_start", {"pos": [0, -10, 4.0], "look": [0, 0, 3.4], "lens": 45, "fstop": 2.4})
    if "cam_move" in shot and "cam_end" not in shot:
        anim_lib.apply_camera_preset(cam, c0, shot["cam_move"], f_start, f_end, aim_camera)
    else:
        c1 = shot.get("cam_end", c0)
        aim_camera(cam, c0["pos"], c0["look"], c0.get("lens", 45), c0.get("fstop", 2.4), frame=f_start)
        aim_camera(
            cam,
            c1["pos"],
            c1["look"],
            c1.get("lens", c0.get("lens", 45)),
            c1.get("fstop", c0.get("fstop", 2.4)),
            frame=f_end,
        )

    if out_dir is not None:
        base_out = pathlib.Path(out_dir)
    else:
        base_out = work / ("stills" if stills_only else "frames")
    base_out.mkdir(parents=True, exist_ok=True)

    if stills_only:
        mid = (f_start + f_end) // 2
        scene.frame_set(mid)
        scene.render.filepath = str(base_out / f"{shot['id']}.jpg")
        bpy.ops.render.render(write_still=True)
    else:
        scene.frame_start = f_start
        scene.frame_end = f_end
        scene.render.filepath = str(base_out / "######.jpg")
        bpy.ops.render.render(animation=True)


def main():
    args = parse_args()
    work = pathlib.Path(args.work)
    if not work.is_absolute():
        work = (ROOT / work).resolve()
    cfg = json.loads((work / "episode.json").read_text(encoding="utf-8"))
    bcfg = cfg.get("blender", {})
    fps = int(cfg.get("fps", 30))
    aspect = args.aspect or bcfg.get("aspect", "9:16")
    width, height = (1920, 1080) if aspect == "16:9" else (1080, 1920)

    out_dir = None
    if args.out_dir:
        out_dir = pathlib.Path(args.out_dir)
        if not out_dir.is_absolute():
            out_dir = (ROOT / out_dir).resolve()

    wanted = set(args.scenes.split(",")) if args.scenes else None
    shots = bcfg.get("shots", [])
    if not shots:
        raise ValueError(f"No blender.shots defined in {work / 'episode.json'}")

    plan_path = work / "plan.json"
    plan_scenes = {}
    if plan_path.exists():
        plan = json.loads(plan_path.read_text(encoding="utf-8"))
        plan_scenes = {
            str(s["id"]): (math.floor(s["g0"] * fps), math.ceil(s["g1"] * fps))
            for s in plan.get("scenes", [])
        }

    cursor = 0
    for shot in shots:
        sid = str(shot["id"])
        if sid in plan_scenes:
            f0, f1 = plan_scenes[sid]
        else:
            dur = float(shot.get("duration", 2.0))
            f0, f1 = cursor, cursor + max(1, int(dur * fps)) - 1
            cursor = f1 + 1
        if wanted and sid not in wanted:
            continue
        print(f"Rendering shot {sid} ({f0}..{f1}, {width}x{height})...")
        render_shot(
            work,
            cfg,
            shot,
            f0,
            f1,
            width,
            height,
            fps,
            args.samples,
            args.stills_only,
            out_dir=out_dir,
        )
    print("Blender render complete.")


if __name__ == "__main__":
    main()
