#!/usr/bin/env python3
"""QSBL-001: Quicksilver-inspired 'Speedster Castle Evacuation' (Blender 5.3.1 EEVEE + Wonderhop HUD).

Reproducible build & render script for 300 frames @ 1920x1080 (30fps, 10.0s):
  Scene 1: Hall_Blast_BulletTime (spec frames 0..251, set_great_hall)
  Scene 2: Outside_Payoff         (spec frames 252..299, set_grass_stage)
  Post:    Host-Python HUD overlay compositing + H.264 yuv420p encode + 4x3 contact sheet + timing.json

Usage:
  # Full pipeline (host venv python orchestrates Blender Scene 1 + Scene 2 + HUD + encode + verify)
  /Users/sid/Documents/proj/robux/.venv/bin/python episodes/02-speedster-castle/build_and_render.py --mode all

  # Fast 12-beat preview check (writes raw frames + composited sheet into /tmp/qsbl_check/)
  /Users/sid/Documents/proj/robux/.venv/bin/python episodes/02-speedster-castle/build_and_render.py --mode preview

  # Direct Blender invocation
  blender --background --python episodes/02-speedster-castle/build_and_render.py -- --mode scene1 --raw-dir /tmp/qsbl_raw
  blender --background --python episodes/02-speedster-castle/build_and_render.py -- --mode scene2 --raw-dir /tmp/qsbl_raw
"""
from __future__ import annotations

import argparse
import json
import math
import os
import pathlib
import random
import shutil
import subprocess
import sys
import time

# ---------------------------------------------------------------------------
# Paths & Constants
# ---------------------------------------------------------------------------
HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
TOOLS_BLENDER = ROOT / "tools" / "blender"
ASSETS = ROOT / "assets" / "blender"
OUT_BASE = pathlib.Path(
    "/Users/sid/.gemini/antigravity/brain/b56a8c8b-9b13-4c72-a8ea-ee636f579aa7/speedster-samples/blender"
)
DEFAULT_RAW_DIR = pathlib.Path("/tmp/qsbl_raw")
DEFAULT_CHECK_DIR = pathlib.Path("/tmp/qsbl_check2")
FACE_CACHE_DIR = pathlib.Path("/tmp/qsbl_face_cache")
BLENDER_BIN = "/opt/homebrew/bin/blender"
HOST_PYTHON = "/Users/sid/Documents/proj/robux/.venv/bin/python"

WIDTH = 1920
HEIGHT = 1080
FPS = 30
TOTAL_FRAMES = 300
SCENE1_FRAMES = 252  # spec f=0..251
SCENE2_FRAMES = 48   # spec f=252..299
DEFAULT_SAMPLES = 16

PREVIEW_BEATS = [10, 44, 55, 62, 88, 128, 168, 208, 228, 238, 258, 288]
SHEET_BEATS = [10, 44, 55, 62, 88, 128, 168, 208, 228, 238, 258, 288]

try:
    import bpy  # type: ignore
    from mathutils import Euler, Matrix, Vector  # type: ignore
    IN_BLENDER = True
except Exception:
    bpy = None  # type: ignore
    Euler = Matrix = Vector = None  # type: ignore
    IN_BLENDER = False


# ---------------------------------------------------------------------------
# Pure-Python Math / Easing Helpers
# ---------------------------------------------------------------------------
def clamp01(u: float) -> float:
    return 0.0 if u < 0.0 else (1.0 if u > 1.0 else float(u))


def lerp(a: float, b: float, u: float) -> float:
    return a + (b - a) * u


def lerp3(a, b, u: float):
    return (a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u)


def smoothstep(u: float) -> float:
    u = clamp01(u)
    return u * u * (3.0 - 2.0 * u)


def smootherstep(u: float) -> float:
    u = clamp01(u)
    return u * u * u * (u * (u * 6.0 - 15.0) + 10.0)


def ease_out_cubic(u: float) -> float:
    u = clamp01(u)
    return 1.0 - (1.0 - u) ** 3


def ease_in_cubic(u: float) -> float:
    u = clamp01(u)
    return u ** 3


def ease_in_out(u: float) -> float:
    u = clamp01(u)
    return 0.5 - 0.5 * math.cos(math.pi * u)


def _catmull_rom(p0, p1, p2, p3, t: float):
    t2 = t * t
    t3 = t2 * t
    out = []
    for i in range(3):
        a = p0[i]
        b = p1[i]
        c = p2[i]
        d = p3[i]
        v = 0.5 * (
            (2.0 * b)
            + (-a + c) * t
            + (2.0 * a - 5.0 * b + 4.0 * c - d) * t2
            + (-a + 3.0 * b - 3.0 * c + d) * t3
        )
        out.append(v)
    return tuple(out)


def sample_spline(points, u: float):
    """Evaluate uniform-parameter Catmull-Rom spline through control points at u in [0,1]."""
    u = clamp01(u)
    n = len(points)
    if n == 1:
        return tuple(points[0])
    if n == 2:
        return lerp3(points[0], points[1], u)
    seg_f = u * (n - 1)
    idx = min(n - 2, int(seg_f))
    t = seg_f - idx
    p0 = points[max(0, idx - 1)]
    p1 = points[idx]
    p2 = points[idx + 1]
    p3 = points[min(n - 1, idx + 2)]
    return _catmull_rom(p0, p1, p2, p3, t)


def sample_piecewise_segments(segments, f: float):
    """Evaluate piecewise trajectory list of (f0, f1, pts, ease_name) at spec frame f."""
    for seg in segments:
        f0, f1, pts = seg[0], seg[1], seg[2]
        ease_fn = seg[3] if len(seg) > 3 else "linear"
        if f <= f1:
            if f < f0:
                return tuple(pts[0])
            u = clamp01((f - f0) / max(1e-6, (f1 - f0)))
            if ease_fn == "in_out":
                u = ease_in_out(u)
            elif ease_fn == "smooth":
                u = smoothstep(u)
            elif ease_fn == "out":
                u = ease_out_cubic(u)
            elif ease_fn == "in":
                u = ease_in_cubic(u)
            return sample_spline(pts, u)
    return tuple(segments[-1][2][-1])


def shake_offset(f: int, f0: int, f1: int, amp_pos: float, amp_rot_deg: float, seed: int = 17):
    """Deterministic punchy damped impact shake for f in [f0, f1]."""
    if f < f0 or f > f1:
        return (0.0, 0.0, 0.0), (0.0, 0.0, 0.0)
    t = (f - f0) / max(1.0, float(f1 - f0))
    env = ((1.0 - t) ** 1.75)
    ang = (f * 2.17 + seed) * 1.9
    px = amp_pos * env * (math.sin(ang * 3.1) * 0.65 + math.cos(ang * 5.7) * 0.35)
    py = amp_pos * env * (math.cos(ang * 2.7) * 0.45)
    pz = amp_pos * env * (math.sin(ang * 4.3) * 0.70)
    rx = amp_rot_deg * env * math.sin(ang * 3.9)
    ry = amp_rot_deg * env * math.cos(ang * 4.7)
    rz = amp_rot_deg * 0.85 * env * math.sin(ang * 2.3 + 1.1)
    return (px, py, pz), (rx, ry, rz)


# ---------------------------------------------------------------------------
# Cast Specs (SPEEDSTER_SPEC.md §1)
# ---------------------------------------------------------------------------
CAST_SPECS = {
    "speedster": {
        "archetype": "guy",
        "scale": 1.00,
        "head_scale": 1.00,
        "hair": "hair_spiky",
        "eye_color": "blue",
        "outfit": "hero_emblem",
        "accessories": [],
        "glow_cuff": [0.45, 0.90, 1.0],
        "colors": {
            "skin": [0.86, 0.63, 0.46],
            "hair": [0.84, 0.88, 0.95],
            "torso": [0.13, 0.17, 0.27],
            "sleeve": [0.22, 0.52, 0.84],
            "pants": [0.11, 0.14, 0.21],
            "shoe": [0.10, 0.12, 0.17],
            "collar": [0.45, 0.90, 1.0],
        },
    },
    "kid": {
        "archetype": "kid",
        "scale": 0.74,
        "head_scale": 1.14,
        "hair": "hair_swept",
        "eye_color": "gold",
        "outfit": "hoodie",
        "accessories": ["acc_cap", "acc_backpack"],
        "colors": {
            "skin": [0.88, 0.64, 0.46],
            "hair": [0.28, 0.18, 0.10],
            "torso": [0.96, 0.74, 0.20],
            "sleeve": [0.22, 0.56, 0.86],
            "pants": [0.18, 0.24, 0.42],
            "cap": [0.86, 0.24, 0.20],
            "backpack": [0.88, 0.34, 0.22],
        },
    },
    "girl": {
        "archetype": "girl",
        "scale": 0.94,
        "head_scale": 1.03,
        "hair": "hair_long_wave",
        "eye_color": "blue",
        "outfit": "uniform",
        "accessories": ["acc_skirt"],
        "colors": {
            "skin": [0.90, 0.68, 0.53],
            "hair": [0.46, 0.26, 0.16],
            "torso": [0.95, 0.94, 0.96],
            "sleeve": [0.88, 0.42, 0.58],
            "pants": [0.16, 0.18, 0.26],
            "skirt": [0.22, 0.26, 0.48],
        },
    },
    "dad": {
        "archetype": "dad",
        "scale": 1.08,
        "head_scale": 0.96,
        "hair": "hair_slick",
        "eye_color": "dark",
        "accessories": ["acc_tie", "acc_mustache"],
        "colors": {
            "skin": [0.74, 0.50, 0.35],
            "hair": [0.20, 0.15, 0.12],
            "torso": [0.93, 0.95, 0.97],
            "sleeve": [0.93, 0.95, 0.97],
            "pants": [0.18, 0.20, 0.27],
            "tie": [0.78, 0.16, 0.18],
        },
    },
    "grandma": {
        "archetype": "grandma",
        "scale": 0.90,
        "head_scale": 1.03,
        "hair": "hair_bun",
        "eye_color": "dark",
        "outfit": "cardigan",
        "accessories": ["acc_glasses", "acc_skirt"],
        "colors": {
            "skin": [0.88, 0.66, 0.52],
            "hair": [0.85, 0.86, 0.89],
            "torso": [0.86, 0.76, 0.88],
            "sleeve": [0.64, 0.44, 0.72],
            "pants": [0.26, 0.22, 0.32],
            "skirt": [0.44, 0.30, 0.52],
        },
    },
}

SAFE_ZONE = {
    "dog":     (-9.8, -4.1, 0.0),
    "kid":     (-8.2, -5.5, 0.0),
    "girl":    (-6.2, -4.4, 0.0),
    "dad":     (-9.2, -7.2, 0.0),
    "grandma": (-6.8, -7.0, 0.0),
}


# ===========================================================================
# BLENDER SCENE BUILDERS
# ===========================================================================
if IN_BLENDER:
    if str(TOOLS_BLENDER) not in sys.path:
        sys.path.insert(0, str(TOOLS_BLENDER))
    import animations as anim_lib  # noqa: E402
    import render_blender as rb  # noqa: E402

    def bf(f_spec: int) -> int:
        """Convert spec frame f (Scene 1: 0..251) to 1-based Blender frame."""
        return int(f_spec) + 1

    def make_emissive_mat(name: str, srgb_rgb, strength: float = 6.0, alpha: float = 1.0, keyable_fade: bool = False):
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        nt = mat.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        lin = rb.exact_srgb_to_lin(srgb_rgb)
        bsdf.inputs["Base Color"].default_value = (*lin, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.35
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = (*lin, 1.0)
        if keyable_fade and "Emission Strength" in bsdf.inputs:
            val = nt.nodes.new("ShaderNodeValue")
            val.name = "GlobalFade"
            val.outputs[0].default_value = float(strength)
            nt.links.new(val.outputs[0], bsdf.inputs["Emission Strength"])
        elif "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = float(strength)
        if "Alpha" in bsdf.inputs:
            bsdf.inputs["Alpha"].default_value = float(alpha)
        if alpha < 0.99 and hasattr(mat, "surface_render_method"):
            mat.surface_render_method = "BLENDED"
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
        return mat

    def make_pbr_mat(name: str, srgb_rgb, roughness: float = 0.55, metallic: float = 0.0,
                     emission_rgb=None, emission_strength: float = 0.0):
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        nt = mat.node_tree
        bsdf = rb._get_bsdf(mat)
        lin = rb.exact_srgb_to_lin(srgb_rgb)
        if bsdf:
            bsdf.inputs["Base Color"].default_value = (*lin, 1.0)
            bsdf.inputs["Roughness"].default_value = float(roughness)
            bsdf.inputs["Metallic"].default_value = float(metallic)
            if emission_rgb is not None:
                elin = rb.exact_srgb_to_lin(emission_rgb)
                if "Emission Color" in bsdf.inputs:
                    bsdf.inputs["Emission Color"].default_value = (*elin, 1.0)
                if "Emission Strength" in bsdf.inputs:
                    bsdf.inputs["Emission Strength"].default_value = float(emission_strength)
        return mat

    def make_ribbon_mat(name: str, srgb_core, srgb_edge, base_strength: float = 11.0, max_alpha: float = 0.78):
        """Slim translucent glowing silver-cyan ribbon shader: UV.x = 0 tail -> 1 head, animated GlobalFade."""
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        if hasattr(mat, "surface_render_method"):
            mat.surface_render_method = "BLENDED"
        if hasattr(mat, "use_backface_culling"):
            mat.use_backface_culling = False
        nt = mat.node_tree
        nt.nodes.clear()

        out = nt.nodes.new("ShaderNodeOutputMaterial")
        mix_sh = nt.nodes.new("ShaderNodeMixShader")
        transp = nt.nodes.new("ShaderNodeBsdfTransparent")
        emis = nt.nodes.new("ShaderNodeEmission")

        tc = nt.nodes.new("ShaderNodeTexCoord")
        sep = nt.nodes.new("ShaderNodeSeparateXYZ")
        nt.links.new(tc.outputs["UV"], sep.inputs["Vector"])

        # Tail-to-head ramp: bright sleek head -> smooth long tapered tail
        cr_fade = nt.nodes.new("ShaderNodeValToRGB")
        cr_fade.color_ramp.elements[0].position = 0.0
        cr_fade.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
        cr_fade.color_ramp.elements[1].position = 0.76
        cr_fade.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
        el_mid = cr_fade.color_ramp.elements.new(0.32)
        el_mid.color = (0.55, 0.55, 0.55, 1.0)
        nt.links.new(sep.outputs["X"], cr_fade.inputs["Fac"])

        # Narrow white-cyan core (center 36%) + vivid electric cyan edges
        cr_col = nt.nodes.new("ShaderNodeValToRGB")
        c_core = rb.exact_srgb_to_lin(srgb_core)
        c_edge = rb.exact_srgb_to_lin(srgb_edge)
        cr_col.color_ramp.elements[0].position = 0.0
        cr_col.color_ramp.elements[0].color = (*c_edge, 1.0)
        cr_col.color_ramp.elements[1].position = 1.0
        cr_col.color_ramp.elements[1].color = (*c_edge, 1.0)
        e_l = cr_col.color_ramp.elements.new(0.40)
        e_l.color = (*c_edge, 1.0)
        e_c = cr_col.color_ramp.elements.new(0.50)
        e_c.color = (*c_core, 1.0)
        e_r = cr_col.color_ramp.elements.new(0.60)
        e_r.color = (*c_edge, 1.0)
        nt.links.new(sep.outputs["Y"], cr_col.inputs["Fac"])

        # Animated GlobalFade value node
        val_fade = nt.nodes.new("ShaderNodeValue")
        val_fade.name = "GlobalFade"
        val_fade.outputs[0].default_value = 0.0

        # Alpha = cr_fade * GlobalFade * max_alpha
        m1 = nt.nodes.new("ShaderNodeMath")
        m1.operation = "MULTIPLY"
        nt.links.new(cr_fade.outputs["Color"], m1.inputs[0])
        nt.links.new(val_fade.outputs[0], m1.inputs[1])

        m2 = nt.nodes.new("ShaderNodeMath")
        m2.operation = "MULTIPLY"
        m2.use_clamp = True
        nt.links.new(m1.outputs["Value"], m2.inputs[0])
        m2.inputs[1].default_value = float(max_alpha)

        # Emission strength modulated by GlobalFade
        m_str = nt.nodes.new("ShaderNodeMath")
        m_str.operation = "MULTIPLY"
        nt.links.new(val_fade.outputs[0], m_str.inputs[0])
        m_str.inputs[1].default_value = float(base_strength)

        nt.links.new(cr_col.outputs["Color"], emis.inputs["Color"])
        nt.links.new(m_str.outputs["Value"], emis.inputs["Strength"])

        nt.links.new(m2.outputs["Value"], mix_sh.inputs["Fac"])
        nt.links.new(transp.outputs["BSDF"], mix_sh.inputs[1])
        nt.links.new(emis.outputs["Emission"], mix_sh.inputs[2])
        nt.links.new(mix_sh.outputs["Shader"], out.inputs["Surface"])
        return mat

    def make_fresnel_dome_mat(name: str, srgb_inner, srgb_rim, strength: float = 4.5):
        """Translucent shockwave dome: clear center, crisp glowing rim via Layer Weight Facing."""
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        if hasattr(mat, "surface_render_method"):
            mat.surface_render_method = "BLENDED"
        if hasattr(mat, "use_backface_culling"):
            mat.use_backface_culling = False
        nt = mat.node_tree
        nt.nodes.clear()

        out = nt.nodes.new("ShaderNodeOutputMaterial")
        mix_sh = nt.nodes.new("ShaderNodeMixShader")
        transp = nt.nodes.new("ShaderNodeBsdfTransparent")
        emis = nt.nodes.new("ShaderNodeEmission")

        lw = nt.nodes.new("ShaderNodeLayerWeight")
        lw.inputs["Blend"].default_value = 0.34

        # Rim intensity: broad crisp Fresnel shell pow(Facing, 1.42)
        pwr = nt.nodes.new("ShaderNodeMath")
        pwr.operation = "POWER"
        pwr.inputs[1].default_value = 1.42
        nt.links.new(lw.outputs["Facing"], pwr.inputs[0])

        val_fade = nt.nodes.new("ShaderNodeValue")
        val_fade.name = "GlobalFade"
        val_fade.outputs[0].default_value = 0.85

        a_mul = nt.nodes.new("ShaderNodeMath")
        a_mul.operation = "MULTIPLY"
        nt.links.new(pwr.outputs["Value"], a_mul.inputs[0])
        a_mul.inputs[1].default_value = 1.15

        alpha_mul = nt.nodes.new("ShaderNodeMath")
        alpha_mul.operation = "MULTIPLY"
        alpha_mul.use_clamp = True
        nt.links.new(a_mul.outputs["Value"], alpha_mul.inputs[0])
        nt.links.new(val_fade.outputs[0], alpha_mul.inputs[1])

        # Rim color ramp: inner warm orange -> outer cyan-ice rim
        cr = nt.nodes.new("ShaderNodeValToRGB")
        cr.color_ramp.elements[0].position = 0.12
        cr.color_ramp.elements[0].color = (*rb.exact_srgb_to_lin(srgb_inner), 1.0)
        cr.color_ramp.elements[1].position = 0.72
        cr.color_ramp.elements[1].color = (*rb.exact_srgb_to_lin(srgb_rim), 1.0)
        nt.links.new(lw.outputs["Facing"], cr.inputs["Fac"])

        str_mul = nt.nodes.new("ShaderNodeMath")
        str_mul.operation = "MULTIPLY"
        nt.links.new(val_fade.outputs[0], str_mul.inputs[0])
        str_mul.inputs[1].default_value = float(strength)

        nt.links.new(cr.outputs["Color"], emis.inputs["Color"])
        nt.links.new(str_mul.outputs["Value"], emis.inputs["Strength"])

        nt.links.new(alpha_mul.outputs["Value"], mix_sh.inputs["Fac"])
        nt.links.new(transp.outputs["BSDF"], mix_sh.inputs[1])
        nt.links.new(emis.outputs["Emission"], mix_sh.inputs[2])
        nt.links.new(mix_sh.outputs["Shader"], out.inputs["Surface"])
        return mat

    def make_firewall_mat(name: str = "Mat_FireWall"):
        """Incandescent amber-orange stylized fire wall shader (hot yellow core -> fiery orange)."""
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        if hasattr(mat, "surface_render_method"):
            mat.surface_render_method = "BLENDED"
        nt = mat.node_tree
        nt.nodes.clear()

        out = nt.nodes.new("ShaderNodeOutputMaterial")
        mix_sh = nt.nodes.new("ShaderNodeMixShader")
        transp = nt.nodes.new("ShaderNodeBsdfTransparent")
        emis = nt.nodes.new("ShaderNodeEmission")

        tc = nt.nodes.new("ShaderNodeTexCoord")
        sep = nt.nodes.new("ShaderNodeSeparateXYZ")
        nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])

        cr = nt.nodes.new("ShaderNodeValToRGB")
        cr.color_ramp.elements[0].position = 0.02
        cr.color_ramp.elements[0].color = (*rb.exact_srgb_to_lin((1.0, 0.66, 0.08)), 1.0)  # deeper rich fiery gold core
        cr.color_ramp.elements[1].position = 0.95
        cr.color_ramp.elements[1].color = (*rb.exact_srgb_to_lin((0.58, 0.07, 0.00)), 1.0)  # deep charred red-orange edge
        em = cr.color_ramp.elements.new(0.42)
        em.color = (*rb.exact_srgb_to_lin((1.0, 0.36, 0.00)), 1.0)  # rich amber-orange #FF5C00
        nt.links.new(sep.outputs["Z"], cr.inputs["Fac"])

        # Soft fire silhouette via Layer Weight so it feels volumetric & incandescent
        lw = nt.nodes.new("ShaderNodeLayerWeight")
        lw.inputs["Blend"].default_value = 0.42
        pwr = nt.nodes.new("ShaderNodeMath")
        pwr.operation = "POWER"
        pwr.inputs[1].default_value = 1.12
        nt.links.new(lw.outputs["Facing"], pwr.inputs[0])

        val_fade = nt.nodes.new("ShaderNodeValue")
        val_fade.name = "GlobalFade"
        val_fade.outputs[0].default_value = 1.0

        alpha_f = nt.nodes.new("ShaderNodeMath")
        alpha_f.operation = "MULTIPLY"
        alpha_f.use_clamp = True
        nt.links.new(pwr.outputs["Value"], alpha_f.inputs[0])
        nt.links.new(val_fade.outputs[0], alpha_f.inputs[1])

        str_f = nt.nodes.new("ShaderNodeMath")
        str_f.operation = "MULTIPLY"
        nt.links.new(val_fade.outputs[0], str_f.inputs[0])
        str_f.inputs[1].default_value = 4.4

        nt.links.new(cr.outputs["Color"], emis.inputs["Color"])
        nt.links.new(str_f.outputs["Value"], emis.inputs["Strength"])
        nt.links.new(alpha_f.outputs["Value"], mix_sh.inputs["Fac"])
        nt.links.new(transp.outputs["BSDF"], mix_sh.inputs[1])
        nt.links.new(emis.outputs["Emission"], mix_sh.inputs[2])
        nt.links.new(mix_sh.outputs["Shader"], out.inputs["Surface"])
        return mat

    def make_flat_emissive_ring_mat(name: str, srgb_rgb, strength: float = 6.0):
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        if hasattr(mat, "surface_render_method"):
            mat.surface_render_method = "BLENDED"
        nt = mat.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        mix_sh = nt.nodes.new("ShaderNodeMixShader")
        transp = nt.nodes.new("ShaderNodeBsdfTransparent")
        emis = nt.nodes.new("ShaderNodeEmission")
        emis.inputs["Color"].default_value = (*rb.exact_srgb_to_lin(srgb_rgb), 1.0)
        val_fade = nt.nodes.new("ShaderNodeValue")
        val_fade.name = "GlobalFade"
        val_fade.outputs[0].default_value = 0.8
        nt.links.new(val_fade.outputs[0], emis.inputs["Strength"])
        nt.links.new(val_fade.outputs[0], mix_sh.inputs["Fac"])
        nt.links.new(transp.outputs["BSDF"], mix_sh.inputs[1])
        nt.links.new(emis.outputs["Emission"], mix_sh.inputs[2])
        nt.links.new(mix_sh.outputs["Shader"], out.inputs["Surface"])
        return mat

    def create_ribbon_strip(name: str, pts_ctrl, width_head: float = 0.42, width_tail: float = 0.03,
                            mat=None, scene=None, segments: int = 34, twist_end: float = 0.55,
                            normal_bias=(0.0, -0.65, 0.76), double_layered: bool = True):
        """Create sculpted curved tapered beveled ribbon along spline pts_ctrl with UV (u=0 tail -> 1 head)."""
        import bmesh
        bm = bmesh.new()
        uv_layer = bm.loops.layers.uv.new("UVMap")

        samples = [sample_spline(pts_ctrl, i / segments) for i in range(segments + 1)]
        frames = []
        bias = Vector(normal_bias).normalized()
        for i, p in enumerate(samples):
            pv = Vector(p)
            if i == 0:
                tang = Vector(samples[1]) - pv
            elif i == segments:
                tang = pv - Vector(samples[i - 1])
            else:
                tang = Vector(samples[i + 1]) - Vector(samples[i - 1])
            if tang.length < 1e-6:
                tang = Vector((0, 1, 0))
            tang.normalize()
            # Orthonormal side vector blended with bias, slight helical twist for 3D readability
            nrm = bias - tang * bias.dot(tang)
            if nrm.length < 1e-4:
                nrm = Vector((0, 0, 1)).cross(tang)
            nrm.normalize()
            side = tang.cross(nrm).normalized()
            # Rotate side/nrm around tang by helical twist
            u = i / segments
            ang = twist_end * math.sin(u * math.pi * 1.15) + (u - 0.5) * 0.55
            ca, sa = math.cos(ang), math.sin(ang)
            s2 = side * ca + nrm * sa
            frames.append((pv, s2, nrm))

        # Build 2-layer ribbon: wide cyan outer + narrow white-hot core slightly offset forward
        layers = [
            (0, 1.0, 1.0),
            (1, 0.42, 1.045 if double_layered else 0.0),
        ]
        for layer_idx, width_mul, offset_mul in layers:
            if offset_mul <= 0.0:
                continue
            left_verts = []
            right_verts = []
            for i, (pv, side, nrm) in enumerate(frames):
                u = i / segments
                # Smooth taper: needle tail -> plump sweeping ribbon -> sharp sleek head
                taper = (width_tail + (width_head - width_tail) * math.sin(u * math.pi * 0.88) ** 0.72)
                if i == segments:
                    taper = width_head * 0.22
                hw = 0.5 * taper * width_mul
                off = nrm * (offset_mul * 0.025) if layer_idx == 1 else Vector((0, 0, 0))
                vl = bm.verts.new(pv + side * hw + off)
                vr = bm.verts.new(pv - side * hw + off)
                left_verts.append(vl)
                right_verts.append(vr)

            for i in range(segments):
                u0 = i / segments
                u1 = (i + 1) / segments
                f = bm.faces.new((left_verts[i], right_verts[i], right_verts[i + 1], left_verts[i + 1]))
                f.smooth = True
                uvs = [(u0, 1.0), (u0, 0.0), (u1, 0.0), (u1, 1.0)]
                for lp, uv in zip(f.loops, uvs):
                    lp[uv_layer].uv = uv

        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        obj = bpy.data.objects.new(name, me)
        if scene is not None:
            scene.collection.objects.link(obj)
        obj.visible_shadow = False
        if mat is not None:
            me.materials.append(mat)
        return obj

    def create_prop_mug(name, scene, mat_body, mat_gold, mat_drink=None, scale=1.0):
        import bmesh
        bm = bmesh.new()
        # Main mug body
        ret = bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False, segments=14,
            radius1=0.28 * scale, radius2=0.32 * scale, depth=0.62 * scale,
        )
        for v in ret["verts"]:
            v.co.z += 0.31 * scale
        for f in bm.faces:
            f.smooth = True
        # Handle (curved torus arc on +X)
        segs = 10
        r_tube = 0.055 * scale
        r_ring = 0.18 * scale
        cx = 0.29 * scale
        cz = 0.32 * scale
        rings = []
        for i in range(segs):
            th = -math.pi * 0.52 + (math.pi * 1.04) * (i / (segs - 1))
            px = cx + math.cos(th) * r_ring
            pz = cz + math.sin(th) * r_ring
            ring = []
            for j in range(5):
                ph = 2.0 * math.pi * j / 5
                ny = math.cos(ph) * r_tube
                nr = math.sin(ph) * r_tube
                ring.append(bm.verts.new((px + math.cos(th) * nr, ny, pz + math.sin(th) * nr)))
            rings.append(ring)
        for i in range(segs - 1):
            for j in range(5):
                jn = (j + 1) % 5
                bm.faces.new((rings[i][j], rings[i + 1][j], rings[i + 1][jn], rings[i][jn]))
        # Rim band material slot 1 (gold)
        for f in bm.faces:
            c = f.calc_center_median()
            if c.x > 0.30 * scale or (c.z > 0.58 * scale):
                f.material_index = 1
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        obj = bpy.data.objects.new(name, me)
        scene.collection.objects.link(obj)
        me.materials.append(mat_body)
        me.materials.append(mat_gold)
        return obj

    def create_book(name, scene, cover_mat, page_mat, scale=1.0):
        import bmesh
        bm = bmesh.new()
        # Cover block
        bmesh.ops.create_cube(bm, size=1.0)
        for v in bm.verts:
            v.co.x *= 0.88 * scale
            v.co.y *= 0.62 * scale
            v.co.z *= 0.16 * scale
        # Slightly inset page block on +X and -X faces
        for f in bm.faces:
            if abs(f.normal.x) > 0.7:
                f.material_index = 1
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        obj = bpy.data.objects.new(name, me)
        scene.collection.objects.link(obj)
        me.materials.append(cover_mat)
        me.materials.append(page_mat)
        return obj

    def create_stone_chunk(name, scene, mat_stone, seed=1, scale=1.0):
        import bmesh
        rng = random.Random(seed)
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.48 * scale)
        for v in bm.verts:
            v.co.x *= rng.uniform(0.72, 1.32)
            v.co.y *= rng.uniform(0.68, 1.28)
            v.co.z *= rng.uniform(0.58, 1.18)
            v.co += Vector((rng.uniform(-0.07, 0.07), rng.uniform(-0.07, 0.07), rng.uniform(-0.07, 0.07))) * scale
        for f in bm.faces:
            f.smooth = False
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        obj = bpy.data.objects.new(name, me)
        scene.collection.objects.link(obj)
        me.materials.append(mat_stone)
        return obj

    def create_wood_plank(name, scene, mat_wood, mat_trim, length=2.0, width=0.28, thick=0.14):
        import bmesh
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        for v in bm.verts:
            v.co.x *= length
            v.co.y *= width
            v.co.z *= thick
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=0.025, segments=1, affect="EDGES")
        for f in bm.faces:
            if abs(f.normal.x) > 0.8:
                f.material_index = 1
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        obj = bpy.data.objects.new(name, me)
        scene.collection.objects.link(obj)
        me.materials.append(mat_wood)
        me.materials.append(mat_trim)
        return obj

    def create_flame_plume_mesh(name, scene, mat, rx=1.5, ry=1.1, rz=3.4, seed=0):
        import bmesh
        rng = random.Random(seed)
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=12, radius=1.0)
        for v in bm.verts:
            z = v.co.z  # -1..1
            u = (z + 1.0) * 0.5
            # Teardrop flame profile: round base, tapering flickering tip
            prof = math.sin(u * math.pi) ** 0.65 * (1.0 - 0.35 * u)
            wob = 1.0 + 0.14 * math.sin(math.atan2(v.co.y, v.co.x) * 3.0 + seed * 1.7)
            v.co.x *= rx * max(0.08, prof) * wob
            v.co.y *= ry * max(0.08, prof) * wob
            v.co.z = (u * 2.0 - 0.25) * rz * 0.5
        for f in bm.faces:
            f.smooth = True
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        obj = bpy.data.objects.new(name, me)
        scene.collection.objects.link(obj)
        me.materials.append(mat)
        obj.visible_shadow = False
        return obj

    def create_shockwave_ring_mesh(name, scene, mat, radius=1.0, tube_w=0.24, tilt_x=0.0, tilt_y=0.0):
        import bmesh
        bm = bmesh.new()
        segs = 64
        prev_ring = None
        for i in range(segs + 1):
            th = 2.0 * math.pi * i / segs
            ct, st = math.cos(th), math.sin(th)
            # Robust glowing ribbon band in radial-Z plane (wide enough to read clearly in wide shots)
            prof = [
                (radius - tube_w, -tube_w * 0.22),
                (radius - tube_w * 0.35, tube_w * 0.55),
                (radius + tube_w * 0.35, tube_w * 0.55),
                (radius + tube_w, -tube_w * 0.22),
            ]
            ring = [bm.verts.new((ct * r_px, st * r_px, pz)) for (r_px, pz) in prof]
            if prev_ring is not None:
                for j in range(3):
                    jn = j + 1
                    bm.faces.new((prev_ring[j], ring[j], ring[jn], prev_ring[jn]))
            prev_ring = ring
        for f in bm.faces:
            f.smooth = True
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        obj = bpy.data.objects.new(name, me)
        scene.collection.objects.link(obj)
        obj.visible_shadow = False
        obj.rotation_euler = Euler((tilt_x, tilt_y, 0.0), "XYZ")
        me.materials.append(mat)
        return obj

    def create_floor_blast_cracks(scene, center_xy=(0.0, 14.5), z=0.025):
        """Crisp scorched + orange glowing radial floor blast-crack ring decal (ZERO z-fighting)."""
        import bmesh
        rng = random.Random(42)
        cx, cy = center_xy

        mat_dark = make_pbr_mat("Mat_BlastScorch", (0.05, 0.03, 0.02), roughness=0.92)
        mat_glow = make_emissive_mat("Mat_BlastCrackGlow", (1.0, 0.40, 0.05), strength=9.0, keyable_fade=True)

        # 1. Scorched jagged disc at z
        bm = bmesh.new()
        segs = 32
        center_v = bm.verts.new((cx, cy, z))
        ring_inner = []
        for i in range(segs):
            th = 2.0 * math.pi * i / segs
            r = rng.uniform(1.45, 2.35)
            ring_inner.append(bm.verts.new((cx + math.cos(th) * r, cy + math.sin(th) * r, z)))
        for i in range(segs):
            inext = (i + 1) % segs
            bm.faces.new((center_v, ring_inner[i], ring_inner[inext]))
        me = bpy.data.meshes.new("FloorScorch")
        bm.to_mesh(me)
        bm.free()
        scorch = bpy.data.objects.new("FloorScorch", me)
        scene.collection.objects.link(scorch)
        scorch.visible_shadow = False
        me.materials.append(mat_dark)

        # 2. Jagged glowing molten ring + 16 bold radial cracks at z + 0.004
        bm2 = bmesh.new()
        z2 = z + 0.004
        r_outer_base = 2.65
        r_inner_base = 1.90
        band_out = []
        band_in = []
        for i in range(segs):
            th = 2.0 * math.pi * i / segs
            wob = rng.uniform(0.86, 1.18)
            band_out.append(bm2.verts.new((cx + math.cos(th) * r_outer_base * wob, cy + math.sin(th) * r_outer_base * wob, z2)))
            band_in.append(bm2.verts.new((cx + math.cos(th) * r_inner_base * (1.0 / max(0.82, wob)), cy + math.sin(th) * r_inner_base * (1.0 / max(0.82, wob)), z2)))
        for i in range(segs):
            inext = (i + 1) % segs
            bm2.faces.new((band_in[i], band_out[i], band_out[inext], band_in[inext]))

        n_cracks = 16
        for ci in range(n_cracks):
            th = 2.0 * math.pi * ci / n_cracks + rng.uniform(-0.14, 0.14)
            length = rng.uniform(4.2, 7.2)
            w0 = rng.uniform(0.32, 0.54)
            steps = 6
            prev_l = prev_r = None
            for si in range(steps + 1):
                u = si / steps
                rad = 2.25 + length * u
                ang = th + math.sin(u * 5.0 + ci) * 0.08
                cw = w0 * (1.0 - 0.78 * u)
                px, py = cx + math.cos(ang) * rad, cy + math.sin(ang) * rad
                nx, ny = -math.sin(ang), math.cos(ang)
                vl = bm2.verts.new((px + nx * cw, py + ny * cw, z2))
                vr = bm2.verts.new((px - nx * cw, py - ny * cw, z2))
                if prev_l is not None:
                    bm2.faces.new((prev_l, vl, vr, prev_r))
                prev_l, prev_r = vl, vr
        me2 = bpy.data.meshes.new("FloorCrackGlow")
        bm2.to_mesh(me2)
        bm2.free()
        cracks = bpy.data.objects.new("FloorCrackGlow", me2)
        scene.collection.objects.link(cracks)
        cracks.visible_shadow = False
        me2.materials.append(mat_glow)
        return scorch, cracks, mat_glow

    def spawn_cast(scene, mood: str):
        """Spawn all 6 cast members using render_blender.spawn_character + WP2 face prebuild."""
        # Prebuild WP2 layered faces via host venv python into /tmp/qsbl_face_cache (never writes repo assets/)
        FACE_CACHE_DIR.mkdir(parents=True, exist_ok=True)
        face_keys = {
            "blue": [
                ("side_smug", "smirk_asym", "smirk_asym", ()),        # smirk
                ("glow_power", "determined", "grin_open", ()),       # power (glowing blue eyes!)
                ("closed_happy", "relaxed", "grin_open", ("blush",)),# grin
                ("wide_shock", "raised_shock", "shock_o", ("sweat_drop",)), # shocked
                ("open", "relaxed", "neutral_line", ()),             # neutral
            ],
            "dark": [
                ("side_smug", "smirk_asym", "smirk_asym", ()),
                ("wide_shock", "raised_shock", "shock_o", ("sweat_drop",)),
                ("open", "relaxed", "smile_curve", ("blush",)),
                ("blink", "relaxed", "neutral_line", ()),
                ("open", "worried", "frown_curve", ("sweat_drop",)),
                ("open", "relaxed", "neutral_line", ()),
            ],
            "gold": [
                ("closed_happy", "relaxed", "grin_open", ("blush",)),
                ("wide_shock", "raised_shock", "shock_o", ("sweat_drop",)),
                ("blink", "relaxed", "neutral_line", ()),
                ("open", "relaxed", "smile_curve", ("blush",)),
            ],
        }
        prebuilt_full: dict[str, dict] = {"blue": {}, "dark": {}, "gold": {}}
        sub = r"""
import json, sys
sys.path.insert(0, sys.argv[1])
import face_compositor as fc
from pathlib import Path
cache_dir = Path(sys.argv[2])
cache_dir.mkdir(parents=True, exist_ok=True)
payload = json.loads(sys.stdin.read())
out = {}
for eye_col, keys in payload.items():
    tl = {}
    for i, k in enumerate(keys):
        tl[i] = (str(k[0]), str(k[1]), str(k[2]), tuple(str(x) for x in k[3]))
    try:
        mp = fc.prebuild_shot_cache(eye_col, tl, cache_dir=cache_dir)
        out[eye_col] = {f"{k[0]}|{k[1]}|{k[2]}|{','.join(k[3])}": str(p) for k, p in mp.items()}
    except Exception:
        out[eye_col] = {}
print(json.dumps(out))
"""
        try:
            proc = subprocess.run(
                [HOST_PYTHON, "-c", sub, str(TOOLS_BLENDER), str(FACE_CACHE_DIR)],
                input=json.dumps(face_keys),
                text=True, capture_output=True, timeout=30,
            )
            if proc.returncode == 0 and proc.stdout.strip():
                raw = json.loads(proc.stdout.strip().splitlines()[-1])
                for eye_col, mp in raw.items():
                    for ks, pstr in mp.items():
                        parts = ks.split("|", 3)
                        fx = tuple(sorted(x for x in parts[3].split(",") if x)) if parts[3] else ()
                        fk = (parts[0], parts[1], parts[2], fx)
                        if pathlib.Path(pstr).exists():
                            prebuilt_full.setdefault(eye_col, {})[fk] = pstr
        except Exception as exc:
            print(f"[QSBL] WP2 face prebuild fallback: {exc}")

        # Speedster sleeve & collar/cuff glow tuning BEFORE spawn_character applies colors (we override after spawn)
        actors = {}
        for cid, spec in CAST_SPECS.items():
            sp_spec = dict(spec)
            if cid == "speedster":
                sp_spec["glow_cuff"] = [0.28, 0.78, 0.96]  # subtle electric cyan trim (no pure white blowout)
            arm, face_obj, resolved = rb.spawn_character(cid, sp_spec, scene, mood=mood)
            eye_col = resolved.get("eye_color", "dark")
            if face_obj is not None and getattr(face_obj.data, "materials", None) and face_obj.data.materials:
                fmat = face_obj.data.materials[0]
                rb._configure_face_material(fmat, mood)
                if stream := fmat.node_tree:
                    bsdf = stream.nodes.get("FaceBSDF") or rb._get_bsdf(fmat)
                    if bsdf and "Emission Strength" in bsdf.inputs:
                        # Keep faces bright & readable without blowing out highlights
                        bsdf.inputs["Emission Strength"].default_value = 0.24 if mood == "indoor" else 0.24
            # Customize speedster: remove wire glasses, build ONLY sleek curved dark-cyan tinted visor bar + subtle collar glow
            if cid == "speedster":
                import bmesh
                for o in scene.objects:
                    if o.name.startswith("acc_glasses_speedster"):
                        o.hide_render = True
                        o.hide_viewport = True
                    elif o.name in ("BouxR6_GlowCuff", "BouxR6_Collar") and getattr(o.data, "materials", None):
                        for m in o.data.materials:
                            if m and m.node_tree:
                                bs = rb._get_bsdf(m)
                                if bs and "Emission Strength" in bs.inputs:
                                    bs.inputs["Emission Strength"].default_value = 1.6

                # Build sleek curved beveled wrap-around dark-cyan visor bar (NO round wire frames!)
                m_visor_frame = make_pbr_mat("Mat_SleekVisorFrame", (0.12, 0.20, 0.30), roughness=0.22, metallic=0.86)
                m_visor_lens = make_pbr_mat(
                    "Mat_SleekVisorLens", (0.03, 0.14, 0.26), roughness=0.06, metallic=0.32,
                    emission_rgb=(0.18, 0.78, 1.0), emission_strength=0.85,
                )
                if hasattr(m_visor_lens, "surface_render_method"):
                    m_visor_lens.surface_render_method = "BLENDED"
                bs_vl = rb._get_bsdf(m_visor_lens)
                if bs_vl and "Alpha" in bs_vl.inputs:
                    bs_vl.inputs["Alpha"].default_value = 0.58

                def make_visor_piece(pname, mat, is_lens=True):
                    bm = bmesh.new()
                    if is_lens:
                        # Curved horizontal visor shield band hugging eyes: x in [-0.78, 0.78], height z ~0.36, curved in Y
                        n_seg = 14
                        rows = []
                        for ix in range(n_seg + 1):
                            u = -1.0 + 2.0 * ix / n_seg  # -1..1
                            px = u * 0.80
                            # Wraparound curve hugging face toward temples
                            py = -0.68 + 0.36 * (u * u)
                            # Sleek visor profile: slightly taller in center, tapering smoothly to sleek tips at temples
                            hh = 0.20 * (1.0 - 0.32 * abs(u) ** 1.8)
                            row_v = [
                                bm.verts.new((px, py - 0.02, 4.60 - hh)),
                                bm.verts.new((px, py - 0.04, 4.60 + hh)),
                                bm.verts.new((px, py + 0.05, 4.60 + hh * 0.92)),
                                bm.verts.new((px, py + 0.07, 4.60 - hh * 0.92)),
                            ]
                            rows.append(row_v)
                        for ix in range(n_seg):
                            for j in range(4):
                                jn = (j + 1) % 4
                                bm.faces.new((rows[ix][j], rows[ix + 1][j], rows[ix + 1][jn], rows[ix][jn]))
                        # End caps
                        bm.faces.new(rows[0])
                        bm.faces.new(list(reversed(rows[-1])))
                    else:
                        # Sleek top brow bar + side temple arms
                        # Top brow trim
                        n_seg = 12
                        for seg_box in [
                            ((0.0, -0.70, 4.81), (1.48, 0.08, 0.055), (0, 0, 0)),
                            ((-0.78, -0.38, 4.64), (0.06, 0.52, 0.13), (0, 0, -22)),
                            ((0.78, -0.38, 4.64), (0.06, 0.52, 0.13), (0, 0, 22)),
                        ]:
                            c, sz, rot = seg_box
                            sub = bmesh.new()
                            bmesh.ops.create_cube(sub, size=1.0)
                            for v in sub.verts:
                                v.co.x *= sz[0]; v.co.y *= sz[1]; v.co.z *= sz[2]
                            if rot[2] != 0:
                                bmesh.ops.rotate(sub, verts=sub.verts, cent=(0, 0, 0),
                                                 matrix=Matrix.Rotation(math.radians(rot[2]), 3, "Z"))
                            for v in sub.verts:
                                v.co += Vector(c)
                            # Merge into bm
                            vmap = {}
                            for v in sub.verts:
                                vmap[v] = bm.verts.new(v.co)
                            for f in sub.faces:
                                bm.faces.new([vmap[v] for v in f.verts])
                            sub.free()
                    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=0.015, segments=1, affect="EDGES")
                    for f in bm.faces:
                        f.smooth = True
                    me = bpy.data.meshes.new(pname)
                    bm.to_mesh(me)
                    bm.free()
                    vo = bpy.data.objects.new(pname, me)
                    scene.collection.objects.link(vo)
                    me.materials.append(mat)
                    vo.visible_shadow = False
                    return vo

                v_lens = make_visor_piece("SpeedsterVisor_Lens", m_visor_lens, is_lens=True)
                v_frame = make_visor_piece("SpeedsterVisor_Frame", m_visor_frame, is_lens=False)
                for vo in (v_lens, v_frame):
                    rb.parent_to_bone(vo, arm, "Head")
            actors[cid] = {
                "arm": arm,
                "face": face_obj,
                "spec": resolved,
                "eye_color": eye_col,
                "prebuilt": prebuilt_full.get(eye_col, {}),
            }
        return actors

    def set_char_face(actor, preset: str):
        rb.set_face(actor["face"], actor["eye_color"], preset, prebuilt_map=actor["prebuilt"])

    def set_char_pose(actor, pose: str | dict, frame: int, auto_ground: bool = True):
        arm = actor["arm"]
        if isinstance(pose, str):
            rb.apply_pose(arm, pose, frame, auto_ground=auto_ground)
        else:
            # Custom pose dict extending base preset or full bone dict
            base_name = pose.get("_base", "idle")
            preset = dict(rb.POSE_PRESETS.get(base_name, rb.POSE_PRESETS["idle"]))
            for k, v in pose.items():
                if k != "_base":
                    preset[k] = v
            for pb in arm.pose.bones:
                pb.rotation_mode = "XYZ"
                deg = list(preset.get(pb.name, (0, 0, 0)))
                pb.rotation_euler = Euler(tuple(math.radians(float(a)) for a in deg), "XYZ")
                pb.keyframe_insert(data_path="rotation_euler", frame=frame)
            if "Root" in arm.pose.bones:
                rz = anim_lib.solve_ground_root_z(preset) if auto_ground else 0.0
                root_pb = arm.pose.bones["Root"]
                root_pb.location = Vector((0.0, float(rz), 0.0))
                root_pb.keyframe_insert(data_path="location", frame=frame)

    def set_obj_loc_rot_scale(obj, loc, rot_deg, scale, frame: int):
        obj.location = Vector(loc)
        obj.rotation_euler = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ")
        if isinstance(scale, (int, float)):
            obj.scale = (float(scale), float(scale), float(scale))
        else:
            obj.scale = (float(scale[0]), float(scale[1]), float(scale[2]))
        obj.keyframe_insert(data_path="location", frame=frame)
        obj.keyframe_insert(data_path="rotation_euler", frame=frame)
        obj.keyframe_insert(data_path="scale", frame=frame)

    def key_node_val(mat, node_name: str, val: float, frame: int):
        node = mat.node_tree.nodes.get(node_name)
        if node is not None:
            node.outputs[0].default_value = float(val)
            node.outputs[0].keyframe_insert("default_value", frame=frame)

    def configure_bloom(scene, threshold=1.15, strength=0.44, size=0.62):
        """Enhance EEVEE 5.3.1 Bloom Glare created by rb.configure_eevee."""
        nt = getattr(scene, "compositing_node_group", None)
        if nt is None:
            return
        for node in nt.nodes:
            if node.type == "GLARE":
                for sock, val in (("Threshold", threshold), ("Strength", strength), ("Size", size)):
                    if sock in node.inputs:
                        try:
                            node.inputs[sock].default_value = val
                        except Exception:
                            pass

    # ===========================================================================
    # SCENE 1: Hall_Blast_BulletTime (f=0..251, set_great_hall)
    # ===========================================================================
    def build_scene1(samples: int = DEFAULT_SAMPLES):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        scene = bpy.context.scene
        rb._FACE_IMG_CACHE.clear()

        rb.configure_eevee(scene, WIDTH, HEIGHT, FPS, samples=samples)
        configure_bloom(scene, threshold=1.32, strength=0.32, size=0.56)
        rb.setup_world_and_sun(scene, mood="indoor")

        # Load set_great_hall
        set_col = rb.append_collection(ASSETS / "sets.blend", "set_great_hall", scene)
        set_objs = list(set_col.all_objects)

        # Dedicated practical lights at the 4 braziers (no shadow cube cost; keeps EEVEE shadow pool crisp!)
        brazier_lights = []
        for idx, cx in enumerate((-6.6, 6.6)):
            for cy in (-8.2, 6.4):
                ldata = bpy.data.lights.new(f"BrazierLight_{idx}", type="POINT")
                ldata.color = (1.0, 0.78, 0.42)
                ldata.energy = 680.0
                ldata.use_shadow = False
                lo = bpy.data.objects.new(f"BrazierLight_{idx}", ldata)
                scene.collection.objects.link(lo)
                lo.location = Vector((cx, cy, 4.3))
                brazier_lights.append(ldata)

        # Extra hall fill / hero rim / exit-zone fill lights (animated across phases)
        def make_area_light(name, energy, color, pos, target, size=6.5, use_shadow=True):
            ld = bpy.data.lights.new(name, type="AREA")
            ld.energy = float(energy)
            ld.color = tuple(color)
            ld.size = float(size)
            ld.use_shadow = bool(use_shadow)
            lo = bpy.data.objects.new(name, ld)
            scene.collection.objects.link(lo)
            lo.location = Vector(pos)
            d = Vector(target) - Vector(pos)
            if d.length > 1e-6:
                lo.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
            return lo, ld

        def make_point_light(name, energy, color, pos, radius=1.2, use_shadow=False):
            ld = bpy.data.lights.new(name, type="POINT")
            ld.energy = float(energy)
            ld.color = tuple(color)
            ld.shadow_soft_size = float(radius)
            ld.use_shadow = bool(use_shadow)
            lo = bpy.data.objects.new(name, ld)
            scene.collection.objects.link(lo)
            lo.location = Vector(pos)
            return lo, ld

        # Front fill & cyan rim lights
        front_fill_o, front_fill_d = make_area_light(
            "FrontFaceFill", 950, (1.0, 0.94, 0.82), (0, -12.5, 6.4), (0, 2.0, 3.8), size=9.0, use_shadow=False
        )
        hero_rim_o, hero_rim_d = make_area_light(
            "HeroCyanRim", 950, (0.38, 0.80, 1.0), (-2.0, 3.5, 8.2), (-2.0, -3.0, 4.0), size=7.0, use_shadow=True
        )
        # Dedicated tracking face/key light for speedster during bullet time
        spd_fill_o, spd_fill_d = make_point_light(
            "SpeedsterTrackFill", 0.0, (0.82, 0.96, 1.0), (-2.0, -7.5, 5.4), radius=1.8, use_shadow=False
        )
        # Exit safe-zone fill so rescued characters' faces stay crisp and readable
        safe_fill_o, safe_fill_d = make_area_light(
            "SafeZoneFill", 0.0, (0.80, 0.95, 1.0), (-5.5, -11.0, 6.0), (-7.8, -5.4, 3.6), size=7.0, use_shadow=False
        )
        # Blazing orange fireball core light (stays warm amber-orange throughout bullet-time!)
        fire_l_o, fire_l_d = make_point_light(
            "FireballCoreLight", 0.0, (1.0, 0.42, 0.08), (0.0, 14.8, 4.8), radius=1.8, use_shadow=False
        )
        # Secondary warm backlight behind fire wall for silhouette rimging
        fire_back_o, fire_back_d = make_point_light(
            "FireWallBackLight", 0.0, (1.0, 0.38, 0.06), (0.0, 16.8, 5.8), radius=2.2, use_shadow=False
        )

        # World node references so we can keyframe ambient/sky colors live
        w_nt = scene.world.node_tree
        bg_amb_node = next((n for n in w_nt.nodes if n.type == "BACKGROUND" and not n.inputs["Color"].is_linked), None)
        bg_cam_node = next((n for n in w_nt.nodes if n.type == "BACKGROUND" and n.inputs["Color"].is_linked), None)
        ramp_knots = []
        if bg_cam_node is not None:
            for n in w_nt.nodes:
                if n.type == "VALTORGB":
                    ramp_knots = sorted(n.color_ramp.elements, key=lambda e: e.position)

        # Spawn characters
        actors = spawn_cast(scene, mood="indoor")

        # Spawn flying prop dog (Save 1)
        dog_obj = rb.append_object(ASSETS / "world.blend", "env_dog", scene)
        dog_obj.location = Vector((-0.8, -3.2, 0.15))
        dog_obj.scale = (0.70, 0.70, 0.70)
        rb.set_prop_color(dog_obj, (0.82, 0.56, 0.26))

        # -------------------------------------------------------------------
        # Spawn & animate VFX: fireball, fire wall plumes, floor blast cracks, dome, rings, embers
        # -------------------------------------------------------------------
        fireball = rb.append_object(ASSETS / "vfx.blend", "vfx_fireball", scene)
        fireball.visible_shadow = False
        rb._tint_vfx_object(fireball, (1.0, 0.32, 0.01))
        # Rich deep amber-orange #FF6A00 core + fiery gold #FFC233 rim (never pale salmon/peach!)
        for mt in fireball.data.materials:
            if mt and mt.node_tree and ("core" in mt.name.lower() or "outer" in mt.name.lower()):
                bs = rb._get_bsdf(mt)
                if bs and "Emission Color" in bs.inputs and "Emission Strength" in bs.inputs:
                    if "core" in mt.name.lower():
                        bs.inputs["Emission Color"].default_value = (*rb.exact_srgb_to_lin((1.0, 0.64, 0.08)), 1.0)
                        bs.inputs["Emission Strength"].default_value = 5.2
                    else:
                        bs.inputs["Emission Color"].default_value = (*rb.exact_srgb_to_lin((1.0, 0.32, 0.00)), 1.0)
                        bs.inputs["Emission Strength"].default_value = 4.4
                    if "Base Color" in bs.inputs:
                        bs.inputs["Base Color"].default_value = (*rb.exact_srgb_to_lin((1.0, 0.34, 0.00)), 1.0)

        # Custom radial amber-orange core (#FF5C00) -> deep fiery gold rim (#FFA81A) fireball shell
        fb_gold_mat = make_fresnel_dome_mat("Mat_FireballGoldRim", (1.0, 0.32, 0.00), (1.0, 0.68, 0.10), strength=6.5)
        fb_gold_mat.node_tree.nodes["GlobalFade"].outputs[0].default_value = 1.0
        bpy.ops.mesh.primitive_uv_sphere_add(segments=28, ring_count=16, radius=1.46, location=(0.0, 14.5, 4.5))
        fb_gold = bpy.context.active_object
        fb_gold.name = "FireballGoldRim"
        for poly in fb_gold.data.polygons:
            poly.use_smooth = True
        fb_gold.data.materials.append(fb_gold_mat)
        fb_gold.visible_shadow = False
        fb_gold.location = Vector((0, 0, -50))
        fb_gold.scale = (0.001, 0.001, 0.001)

        impact_burst = rb.append_object(ASSETS / "vfx.blend", "vfx_impact_burst", scene)
        impact_burst.visible_shadow = False
        rb._tint_vfx_object(impact_burst, (1.0, 0.40, 0.02))

        # Stylized Blazing Fire Wall Plumes arrayed across archway behind fireball
        fw_mat = make_firewall_mat("Mat_FireWallMain")
        firewall_plumes = []
        fw_specs = [
            ((-2.6, 15.2, 4.2), 2.25, 1.45, 5.8, 0.15, 1),
            ((0.0, 15.6, 4.8), 2.75, 1.60, 6.8, 0.0, 2),
            ((2.6, 15.2, 4.2), 2.25, 1.45, 5.8, -0.15, 3),
            ((-1.3, 16.2, 5.4), 2.00, 1.25, 6.0, 0.08, 4),
            ((1.3, 16.2, 5.4), 2.00, 1.25, 6.0, -0.08, 5),
        ]
        for i, (fpos, rx, ry, rz, ryaw, sd) in enumerate(fw_specs):
            pl = create_flame_plume_mesh(f"FireWallPlume_{i}", scene, fw_mat, rx, ry, rz, seed=sd)
            pl.location = Vector(fpos)
            pl.rotation_euler = Euler((0.0, 0.0, ryaw), "XYZ")
            firewall_plumes.append((pl, fpos, ryaw))

        # Expanding translucent shockwave dome (double concentric Fresnel shells!)
        dome_mat = make_fresnel_dome_mat("Mat_ShockwaveDome", (1.0, 0.42, 0.06), (0.34, 0.88, 1.0), strength=7.2)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=36, ring_count=18, radius=1.0, location=(0.0, 14.5, 4.5))
        dome = bpy.context.active_object
        dome.name = "ShockwaveDome"
        for poly in dome.data.polygons:
            poly.use_smooth = True
        dome.data.materials.append(dome_mat)
        dome.visible_shadow = False

        dome_mat_in = make_fresnel_dome_mat("Mat_ShockwaveDomeInner", (0.45, 0.90, 1.0), (1.0, 0.55, 0.12), strength=5.5)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=0.74, location=(0.0, 14.5, 4.5))
        dome_in = bpy.context.active_object
        dome_in.name = "ShockwaveDomeInner"
        for poly in dome_in.data.polygons:
            poly.use_smooth = True
        dome_in.data.materials.append(dome_mat_in)
        dome_in.visible_shadow = False

        # 3 Concentric bold additive shockwave rings around fireball base / mid / high
        ring_mat_1 = make_flat_emissive_ring_mat("Mat_ShockRing1", (1.0, 0.44, 0.02), strength=10.5)
        ring_mat_2 = make_flat_emissive_ring_mat("Mat_ShockRing2", (0.37, 0.91, 1.0), strength=9.5)
        ring_mat_3 = make_flat_emissive_ring_mat("Mat_ShockRing3", (1.0, 0.68, 0.14), strength=10.0)
        ring1 = create_shockwave_ring_mesh("ShockRing_Ground", scene, ring_mat_1, radius=1.0, tube_w=0.22, tilt_x=0.0, tilt_y=0.0)
        ring1.location = Vector((0.0, 14.5, 0.24))
        ring2 = create_shockwave_ring_mesh("ShockRing_Mid", scene, ring_mat_2, radius=1.0, tube_w=0.24, tilt_x=math.radians(78), tilt_y=math.radians(8))
        ring2.location = Vector((0.0, 14.0, 3.6))
        ring3 = create_shockwave_ring_mesh("ShockRing_High", scene, ring_mat_3, radius=1.0, tube_w=0.22, tilt_x=math.radians(72), tilt_y=math.radians(-10))
        ring3.location = Vector((0.0, 13.2, 6.3))

        # Emissive floor blast-crack decal at z=0.025 above hall_floor
        _scorch, floor_cracks, mat_crack_glow = create_floor_blast_cracks(scene, center_xy=(0.0, 14.5), z=0.025)

        # -------------------------------------------------------------------
        # Procedural Debris Library (26+ mid-air frozen objects)
        # -------------------------------------------------------------------
        mat_chair = rb.append_object(ASSETS / "world.blend", "env_chair", scene)
        scene.collection.objects.unlink(mat_chair)
        chair_mesh = mat_chair.data

        def make_chair_copy(name, scale=0.48):
            o = bpy.data.objects.new(name, chair_mesh)
            scene.collection.objects.link(o)
            o.scale = (scale, scale, scale)
            return o

        # Materials for procedural props
        m_wood = make_pbr_mat("Mat_DebrisWood", (0.64, 0.42, 0.22), roughness=0.58)
        m_wood_dk = make_pbr_mat("Mat_DebrisWoodDark", (0.34, 0.20, 0.10), roughness=0.68)
        m_stone = make_pbr_mat("Mat_DebrisStone", (0.88, 0.82, 0.72), roughness=0.76)
        m_gold = make_pbr_mat("Mat_DebrisGold", (0.98, 0.78, 0.20), roughness=0.18, metallic=0.94)
        m_goblet_gold = make_pbr_mat("Mat_BurnishedGoblet", (0.94, 0.66, 0.12), roughness=0.22, metallic=0.92)
        m_goblet_trim = make_pbr_mat("Mat_BurnishedGobletTrim", (0.72, 0.42, 0.06), roughness=0.26, metallic=0.92)
        m_ceramic = make_pbr_mat("Mat_DebrisCeramic", (0.96, 0.93, 0.86), roughness=0.26)
        m_amber = make_pbr_mat("Mat_AmberDroplet", (1.0, 0.56, 0.04), roughness=0.08, metallic=0.05,
                               emission_rgb=(1.0, 0.48, 0.03), emission_strength=2.4)
        m_ember = make_emissive_mat("Mat_EmberGlow", (1.0, 0.44, 0.03), strength=10.5)
        m_page = make_pbr_mat("Mat_BookPages", (0.94, 0.90, 0.78), roughness=0.80)
        book_covers = [
            make_pbr_mat("Mat_BookCrimson", (0.68, 0.12, 0.16), roughness=0.55),
            make_pbr_mat("Mat_BookRoyal", (0.14, 0.30, 0.68), roughness=0.55),
            make_pbr_mat("Mat_BookEmerald", (0.12, 0.48, 0.28), roughness=0.55),
            make_pbr_mat("Mat_BookGold", (0.86, 0.66, 0.18), roughness=0.45),
        ]

        # Build 26 debris entries: dict {obj, p0, p1 (f=53 freeze), r0, r1 (freeze rot deg), drift, spin, p_resume, r_resume, scale, special}
        debris = []

        # 1. Four chairs (clean moderate scales, parked in clear background/corner zones — zero head occlusion!):
        c1 = make_chair_copy("Debris_Chair_Save1", scale=0.40)
        debris.append({
            "obj": c1, "p0": (-1.4, 1.2, 0.2), "p1": (-6.8, 5.2, 5.5),
            "r0": (0, 0, 15), "r1": (35, -25, 50), "drift": (0.15, 0.10, 0.08), "spin": (5, -4, 6),
            "p_resume": (-5.5, -4.5, 6.5), "r_resume": (190, -140, 130),
        })
        c_fg = make_chair_copy("Debris_Chair_DepthCorner", scale=0.38)
        debris.append({
            "obj": c_fg, "p0": (0.8, 2.8, 0.2), "p1": (-8.4, 5.2, 7.2),
            "r0": (0, 0, -20), "r1": (-14, 18, 34), "drift": (-0.06, 0.06, 0.10), "spin": (-3, 4, 3),
            "p_resume": (-2.0, -4.0, 7.8), "r_resume": (160, 175, 115),
        })
        c_high = make_chair_copy("Debris_Chair_High", scale=0.42)
        debris.append({
            "obj": c_high, "p0": (2.4, 2.4, 0.3), "p1": (-7.8, 8.8, 8.6),
            "r0": (10, 20, -10), "r1": (42, -30, 36), "drift": (-0.12, 0.09, 0.14), "spin": (4, 4, -5),
            "p_resume": (5.5, -4.5, 10.5), "r_resume": (210, 150, -110),
        })
        c_mid = make_chair_copy("Debris_Chair_Mid", scale=0.38)
        debris.append({
            "obj": c_mid, "p0": (-3.2, 2.2, 0.2), "p1": (-7.8, 6.4, 5.6),
            "r0": (-10, 0, 25), "r1": (28, 40, -20), "drift": (0.10, -0.07, 0.10), "spin": (-4, 5, 4),
            "p_resume": (-8.2, -2.5, 8.2), "r_resume": (-150, 145, 130),
        })

        # 2. Five books (kept in mid/back/upper clear zones)
        book_defs = [
            ((0.8, 2.0, 0.2), (-1.6, 2.6, 5.0), (0.68, 0.12, 0.16)),
            ((-1.4, 2.4, 0.2), (2.4, 2.8, 5.3), (0.14, 0.30, 0.68)),
            ((3.4, 2.2, 0.2), (3.6, 3.2, 5.4), (0.12, 0.48, 0.28)),
            ((-4.2, 2.8, 0.2), (-4.5, 4.4, 5.2), (0.86, 0.66, 0.18)),
            ((0.2, 3.4, 0.2), (-0.2, 4.6, 4.7), (0.68, 0.12, 0.16)),
        ]
        for i, (p0, p1, col) in enumerate(book_defs):
            bk = create_book(f"Debris_Book_{i}", scene, book_covers[i % len(book_covers)], m_page, scale=0.72)
            debris.append({
                "obj": bk, "p0": p0, "p1": p1,
                "r0": (0, 0, i * 35), "r1": (25 + i * 18, -32 + i * 22, 40 * i),
                "drift": (0.12 * (-1) ** i, 0.09, 0.11), "spin": (6, -5, 7),
                "p_resume": (p1[0] * 1.9, p1[1] - 6.5, p1[2] + 3.6),
                "r_resume": (220, -190, 240 * (i + 1)),
            })

        # 3. Wooden planks / timbers (high z=4.7..5.6 overhead for Beat 6B ultra-low sweep, clear of camera corridor!)
        plank_defs = [
            ((-1.2, 2.2, 0.4), (-1.2, 2.2, 4.9), 2.2, 0.30, -18),
            ((1.4, 2.4, 0.4), (1.3, 2.4, 5.2), 2.1, 0.46, 14),
            ((2.6, 2.8, 0.4), (2.4, 2.8, 4.8), 2.0, -0.26, 28),
            ((-3.4, 2.8, 0.4), (-3.0, 3.0, 5.4), 2.3, 0.24, -10),
        ]
        for i, (p0, p1, ln, yaw1, roll1) in enumerate(plank_defs):
            pl = create_wood_plank(f"Debris_Plank_{i}", scene, m_wood, m_wood_dk, length=ln, width=0.24, thick=0.12)
            debris.append({
                "obj": pl, "p0": p0, "p1": p1,
                "r0": (0, 0, yaw1), "r1": (18 * (-1) ** i, roll1, yaw1 + 25),
                "drift": (0.14, 0.07, 0.10), "spin": (5, -4, 4),
                "p_resume": (p1[0] + (3.5 if p1[0] >= 0 else -3.5), p1[1] - 7.5, p1[2] + 4.5),
                "r_resume": (200, roll1 + 180, yaw1 + 190),
            })

        # 4. Five stone chunks & pillar slabs (medium scale)
        stone_defs = [
            ((0.4, 1.8, 0.2), (0.8, 2.8, 4.0), 0.62, 101),
            ((-2.8, 2.0, 0.2), (-2.0, 3.6, 4.6), 0.56, 102),
            ((3.2, 1.8, 0.2), (4.0, 2.6, 4.8), 0.54, 103),
            ((-0.2, 2.4, 0.2), (-5.2, 3.8, 5.4), 0.58, 104),
            ((1.2, 3.8, 0.2), (0.8, 5.2, 5.2), 0.52, 105),
        ]
        for i, (p0, p1, sc, sd) in enumerate(stone_defs):
            st = create_stone_chunk(f"Debris_Stone_{i}", scene, m_stone, seed=sd, scale=sc)
            debris.append({
                "obj": st, "p0": p0, "p1": p1,
                "r0": (i * 20, 0, i * 30), "r1": (45 + i * 14, -35, 60 + i * 20),
                "drift": (0.10 * (-1) ** i, 0.08, 0.09), "spin": (-5, 6, 4),
                "p_resume": (p1[0] + (4.2 if p1[0] >= 0 else -4.2), p1[1] - 5.5, p1[2] + 4.0),
                "r_resume": (210, -160, 195),
            })

        # 5. Four floating mugs / goblets (moderate scale, clear of camera faces)
        mug_defs = [
            ((0.8, 2.0, 0.2), (3.8, 2.2, 5.1), 0.72),
            ((-1.8, 2.2, 0.2), (-2.2, 2.8, 5.0), 0.68),
            ((3.8, 2.4, 0.2), (4.5, 3.0, 4.4), 0.68),
            ((-3.6, 2.4, 0.2), (-4.1, 3.6, 4.8), 0.66),
        ]
        for i, (p0, p1, sc) in enumerate(mug_defs):
            mg = create_prop_mug(f"Debris_Mug_{i}", scene, m_goblet_gold, m_gold, scale=sc)
            debris.append({
                "obj": mg, "p0": p0, "p1": p1,
                "r0": (0, 0, i * 50), "r1": (28 * (-1) ** i, 185, 90 * i),
                "drift": (0.08, 0.06, 0.09), "spin": (6, 5, 4),
                "p_resume": (p1[0] * 2.0 + 1.5, p1[1] - 5.0, p1[2] + 3.5),
                "r_resume": (240, 420, 180),
            })

        # 6. Six glowing amber ember spheres floating around fireball & hall
        rng_emb = random.Random(777)
        ember_specs = [
            ((-3.4, 9.2, 5.2), 0.22), ((3.8, 8.8, 5.8), 0.20), ((-1.8, 7.6, 6.6), 0.18),
            ((2.4, 7.2, 6.4), 0.24), ((-4.8, 10.5, 3.8), 0.26), ((4.9, 10.2, 4.2), 0.23),
            ((-0.8, 11.4, 7.4), 0.20), ((1.5, 11.2, 3.2), 0.17), ((-3.2, 12.2, 2.4), 0.21),
            ((3.2, 12.4, 6.8), 0.19), ((0.2, 6.2, 5.6), 0.15), ((-2.2, 4.4, 5.8), 0.16),
            ((3.6, 4.8, 5.6), 0.17), ((5.2, 5.4, 4.4), 0.18), ((-4.6, 4.6, 4.9), 0.16),
            ((0.6, 3.4, 5.1), 0.14), ((-5.8, 7.4, 6.4), 0.20), ((5.8, 7.6, 6.2), 0.19),
            ((1.2, 9.8, 2.1), 0.18), ((-1.4, 10.6, 2.8), 0.17),
        ]
        for i, (p1, rad) in enumerate(ember_specs):
            import bmesh
            bm_e = bmesh.new()
            bmesh.ops.create_uvsphere(bm_e, u_segments=10, v_segments=8, radius=rad)
            for f in bm_e.faces:
                f.smooth = True
            me_e = bpy.data.meshes.new(f"Ember_{i}")
            bm_e.to_mesh(me_e)
            bm_e.free()
            em_o = bpy.data.objects.new(f"Ember_{i}", me_e)
            scene.collection.objects.link(em_o)
            em_o.visible_shadow = False
            me_e.materials.append(m_ember)
            # Start far in blast center, expand to p1 at f=53
            p0 = (p1[0] * 0.25, 12.5 + (p1[1] - 12.5) * 0.35, 4.5 + (p1[2] - 4.5) * 0.35)
            debris.append({
                "obj": em_o, "p0": p0, "p1": p1,
                "r0": (0, 0, 0), "r1": (0, 0, 0),
                "drift": (rng_emb.uniform(-0.18, 0.18), rng_emb.uniform(0.05, 0.22), rng_emb.uniform(0.08, 0.22)),
                "spin": (0, 0, 0),
                "p_resume": (p1[0] * 2.4, p1[1] - 6.0, p1[2] + rng_emb.uniform(1.5, 4.0)),
                "r_resume": (0, 0, 0),
            })

        # 7. Girl's hovering chair (Save 3 special: cleanly RIGHT (+X) & higher of girl, ZERO face overlap!)
        chair_girl = make_chair_copy("Debris_Chair_GirlThreat", scale=0.38)

        # 8. Dad's burnished GOLD goblet + 10 crisp frozen amber drink droplets (comedy gag near dad!)
        dad_mug = create_prop_mug("Dad_FloatingMug", scene, m_goblet_gold, m_goblet_trim, scale=1.10)
        amber_droplets = []
        drop_offsets = [
            (-0.42, -0.32, 0.76, 0.13), (-0.18, -0.46, 0.96, 0.11), (0.14, -0.42, 1.08, 0.13),
            (0.42, -0.28, 0.86, 0.10), (-0.30, -0.58, 0.50, 0.09), (0.28, -0.54, 0.62, 0.11),
            (0.02, -0.68, 0.84, 0.08), (-0.54, -0.18, 0.92, 0.09), (0.52, -0.12, 1.02, 0.10),
            (-0.06, -0.30, 1.22, 0.09),
        ]
        for i, (dx, dy, dz, rad) in enumerate(drop_offsets):
            import bmesh
            bm_d = bmesh.new()
            bmesh.ops.create_uvsphere(bm_d, u_segments=10, v_segments=8, radius=rad)
            for v in bm_d.verts:
                v.co.z *= 1.28  # tear-drop stretch
                if v.co.z > 0:
                    v.co.x *= 0.72
                    v.co.y *= 0.72
            for f in bm_d.faces:
                f.smooth = True
            me_d = bpy.data.meshes.new(f"AmberDroplet_{i}")
            bm_d.to_mesh(me_d)
            bm_d.free()
            dr_o = bpy.data.objects.new(f"AmberDroplet_{i}", me_d)
            scene.collection.objects.link(dr_o)
            dr_o.visible_shadow = False
            me_d.materials.append(m_amber)
            amber_droplets.append((dr_o, dx, dy, dz, i))

        # -------------------------------------------------------------------
        # Silver-Cyan Ribbon Motion Trails (Sculpted tapered ribbons along speedster's exact paths)
        # -------------------------------------------------------------------
        ribbon_specs = [
            # (name, segments [(f0, f1, pts_ctrl, ease)], appear_f, linger_end_f, width_head)
            (
                "Trail_Save1_Zip",
                [(70, 80, [(-2.0, -3.8, 0.3), (-1.3, -0.8, 2.4), (-2.5, 2.5, 3.8)], "in_out")],
                72, 102, 1.05,
            ),
            (
                "Trail_Save1_CatchLoop",
                [(80, 88, [(-2.5, 2.5, 3.8), (-5.0, 2.3, 4.6), (-3.4, 1.1, 4.9), (-2.5, 2.5, 3.8)], "in_out")],
                81, 112, 1.00,
            ),
            (
                "Trail_Save1_Deliver",
                [(88, 102, [(-2.5, 2.5, 3.8), (-5.4, -0.3, 3.8), (-8.2, -3.2, 2.0), (-9.2, -4.2, 0.6)], "in_out")],
                90, 120, 1.05,
            ),
            (
                "Trail_Save1_Return",
                [(102, 109, [(-9.2, -4.2, 0.6), (-5.2, -3.0, 1.8), (-1.0, -1.5, 0.6)], "in_out")],
                103, 128, 0.95,
            ),
            (
                "Trail_Save2_FireballZip",
                [(110, 123, [(-1.0, -1.5, 0.6), (0.5, 1.4, 3.4), (1.6, 3.8, 4.8), (2.0, 5.5, 4.4)], "in_out")],
                112, 142, 1.10,
            ),
            (
                "Trail_Save2_CatchLoop",
                [(123, 130, [(2.0, 5.5, 4.4), (3.8, 6.2, 5.5), (2.9, 4.7, 5.4), (2.0, 5.5, 4.4)], "in_out")],
                124, 150, 1.00,
            ),
            (
                "Trail_Save2_Deliver",
                [(130, 143, [(2.0, 5.5, 4.4), (-2.4, 0.6, 3.5), (-7.2, -4.0, 1.6), (-8.2, -5.5, 0.6)], "in_out")],
                132, 160, 1.05,
            ),
            (
                "Trail_Save2_Return",
                [(143, 149, [(-8.2, -5.5, 0.6), (-2.5, -2.0, 1.8), (2.8, 1.4, 2.3)], "in_out")],
                144, 168, 0.95,
            ),
            (
                "Trail_Save3_Approach",
                [(150, 160, [(2.8, 1.4, 2.3), (4.4, 2.8, 2.7), (4.95, 3.15, 2.3)], "in_out")],
                152, 178, 1.00,
            ),
            (
                "Trail_Save3_GuideGirl",
                [(172, 184, [(6.6, 3.5, 2.4), (3.2, 0.8, 2.5), (-1.8, -2.6, 1.8), (-6.2, -4.1, 0.5)], "in_out")],
                174, 210, 1.10,
            ),
            (
                "Trail_Save3_Return",
                [(184, 189, [(-6.2, -4.1, 0.5), (-4.2, -1.0, 1.8), (-2.4, 1.8, 2.1)], "in_out")],
                185, 214, 0.95,
            ),
            (
                "Trail_Save4_DadLoop1",
                [(190, 201, [(-2.4, 1.8, 2.1), (-2.4, 5.4, 4.4), (-4.6, 6.8, 3.9), (-5.5, 6.2, 3.1)], "in_out")],
                192, 240, 1.12,
            ),
            (
                "Trail_Save4_DadDeliver",
                [(201, 212, [(-5.5, 6.2, 3.1), (-2.6, 5.0, 3.8), (-5.8, 0.8, 2.8), (-9.0, -6.2, 0.6)], "in_out")],
                203, 244, 1.12,
            ),
            (
                "Trail_Save5_GrandmaLoop2",
                [(212, 222, [(-9.0, -6.2, 0.6), (-3.4, -1.0, 2.9), (-9.4, 3.8, 3.6), (-7.2, 5.0, 2.4)], "in_out")],
                213, 245, 1.15,
            ),
            (
                "Trail_Save5_GrandmaDeliver",
                [(222, 231, [(-7.2, 5.0, 2.4), (-4.8, 2.4, 3.2), (-7.2, -2.8, 2.4), (-7.0, -6.3, 0.6)], "in_out")],
                223, 248, 1.18,
            ),
            (
                "Trail_FinishZip",
                [(231, 233, [(-7.0, -6.3, 0.6), (-5.4, -6.8, 1.5), (-4.2, -7.2, 0.9)], "in_out")],
                231, 247, 1.05,
            ),
        ]
        ribbons = []
        mat_rib_hero = make_ribbon_mat("Mat_CyanRibbonHero", (0.88, 0.98, 1.0), (0.18, 0.84, 1.0), base_strength=11.5, max_alpha=0.80)
        for rname, segs, f_app, f_end, w_head in ribbon_specs:
            main_pts = max(segs, key=lambda s: len(s[2]))[2]
            rmat = mat_rib_hero.copy()
            rmat.name = f"Mat_{rname}"
            robj = create_ribbon_strip(
                rname, main_pts, width_head=w_head * 0.34, width_tail=0.025,
                mat=rmat, scene=scene, segments=44, twist_end=0.75,
            )
            ribbons.append((robj, rmat, f_app, f_end))

        # -------------------------------------------------------------------
        # Speedster 3D Trajectory + Pose + Face Schedule (exact frame-by-frame)
        # -------------------------------------------------------------------
        spd_segments = [
            (0, 53, [(-3.8, -5.6, 0.0)], "linear"),
            (53, 54, [(-3.8, -5.6, 0.0), (-2.0, -3.8, 0.0)], "linear"),
            (54, 69, [(-2.0, -3.8, 0.0)], "linear"),
            # Save 1: Dog
            (70, 80, [(-2.0, -3.8, 0.1), (-1.2, -0.8, 2.4), (-2.5, 2.5, 3.8)], "in_out"),
            (80, 85, [(-2.5, 2.5, 3.8), (-4.2, 2.4, 4.1), (-3.2, 1.4, 4.2), (-2.5, 2.5, 3.6)], "in_out"),
            (85, 102, [(-2.5, 2.5, 3.6), (-5.4, -0.3, 3.6), (-8.2, -3.2, 2.0), (-9.6, -4.1, 0.3)], "in_out"),
            (102, 109, [(-9.6, -4.1, 0.3), (-5.2, -2.8, 1.6), (-1.0, -1.5, 0.2)], "in_out"),
            # Save 2: Kid (speedster zips across fireball plume to LEFT of airborne kid so kid is 100% visible beside/in front!)
            (110, 123, [(-1.0, -1.5, 0.2), (0.6, 1.4, 2.8), (0.2, 3.4, 4.1), (-0.8, 4.8, 4.2)], "in_out"),
            (123, 130, [(-0.8, 4.8, 4.2), (-1.4, 5.4, 4.6), (-0.6, 4.6, 4.5), (-0.8, 4.8, 4.2)], "in_out"),
            (130, 143, [(1.6, 4.8, 4.2), (-2.4, 0.6, 3.5), (-7.2, -4.0, 1.6), (-8.2, -5.5, 0.25)], "in_out"),
            (143, 149, [(-8.2, -5.5, 0.25), (-2.5, -2.0, 1.5), (2.4, 2.0, 1.9)], "in_out"),
            # Save 3: Girl (stand full-body left of girl & hovering chair, punch tap east, guide out)
            (150, 160, [(2.4, 2.0, 1.9), (3.0, 3.4, 2.0), (3.4, 4.4, 1.8)], "in_out"),
            (160, 170, [(3.4, 4.4, 1.8), (3.45, 4.38, 1.85), (3.4, 4.4, 1.8)], "linear"),
            (170, 172, [(3.4, 4.4, 1.8), (3.7, 4.2, 1.9)], "linear"),
            (172, 185, [(6.6, 3.5, 1.9), (3.2, 0.8, 2.1), (-1.8, -2.6, 1.6), (-6.2, -4.2, 0.25)], "in_out"),
            (185, 189, [(-6.2, -4.2, 0.25), (-4.2, -1.0, 1.7), (-2.6, 2.2, 1.9)], "in_out"),
            # Save 4+5: Dad & Grandma figure-8 (at f=208: grandma left, dad center, speedster right — clean separation!)
            (190, 201, [(-2.6, 2.2, 1.9), (-1.6, 5.4, 4.0), (-3.0, 6.8, 3.6), (-4.4, 6.2, 2.8)], "in_out"),
            (201, 207, [(-4.4, 6.2, 2.8), (-2.4, 5.4, 3.9), (-2.2, 4.4, 3.8)], "in_out"),
            (207, 209, [(-2.2, 4.4, 3.8), (-2.0, 4.2, 3.8)], "linear"),
            (209, 219, [(-2.0, 4.2, 3.8), (-4.8, 5.4, 3.4), (-6.2, 0.8, 2.5), (-9.0, -6.2, 0.25)], "in_out"),
            (219, 223, [(-9.0, -6.2, 0.25), (-3.6, -1.0, 2.5), (-9.6, 3.4, 3.2), (-7.6, 4.8, 1.9)], "in_out"),
            (223, 226, [(-7.6, 4.8, 1.9), (-5.4, 2.2, 2.7), (-7.4, -2.8, 1.9), (-7.2, -6.3, 0.25)], "in_out"),
            (226, 251, [(-7.2, -6.3, 0.25)], "linear"),
        ]

        # Speedster discrete poses & faces
        spd_poses = [
            (0, "hero_stand"), (42, {"_base": "hero_stand", "Torso": (-8, -14, 0), "Head": (-4, -18, 0)}),
            (54, {"_base": "hero_stand", "Torso": (-3, -4, 0), "Head": (-4, 4, 0)}),
            (59, "run_a"), (65, "run_b"), (70, "run_a"), (74, "run_b"), (78, "run_a"),
            (82, "hero_stand"), (86, "run_b"), (90, "run_a"), (94, "run_b"), (98, "run_a"),
            (102, "run_b"), (106, "run_a"), (110, "run_b"), (114, "run_a"), (118, "run_b"),
            (122, "hero_stand"), (126, "run_a"), (130, "run_b"), (134, "run_a"), (138, "run_b"),
            (142, "run_a"), (146, "run_b"), (150, "run_a"), (154, "run_b"), (158, "hero_stand"),
            (162, "punch"), (166, "punch"), (170, "run_a"), (174, "run_b"), (178, "run_a"),
            (182, "run_b"), (185, "run_a"), (190, "run_a"), (194, "run_b"), (198, "run_a"),
            (202, "run_b"), (206, "run_a"), (210, "run_b"), (213, "run_a"), (217, "run_b"),
            (221, "run_a"), (224, "run_b"), (228, "run_a"), (231, "crossed"), (234, "crossed"),
        ]
        spd_faces = [
            (0, "smirk"), (42, "shocked"), (54, "smirk"), (59, "power"), (69, "grin"),
            (85, "grin"), (104, "smirk"), (128, "grin"), (146, "smirk"), (160, "determined"),
            (164, "smirk"), (186, "grin"), (206, "smirk"), (226, "grin"), (231, "smirk"),
        ]

        # Victim trajectories: floor Beat 1 -> blast launch Beat 2 (f=42..53) -> frozen f=54..grab -> carried out (hidden after exit!)
        dog_segments = [
            (0, 41, [(-0.4, -2.8, 0.12)], "linear"),
            (42, 53, [(-0.4, -2.8, 0.12), (-1.4, -0.6, 2.0), (-2.5, 2.5, 3.8)], "in"),
            (54, 84, [(-2.5, 2.5, 3.8)], "linear"),
            (85, 102, [(-2.5, 2.5, 4.05), (-5.4, -0.3, 3.95), (-8.2, -3.2, 2.15), (-9.1, -4.0, 0.45)], "in_out"),
            (102, 104, [(-9.1, -4.0, 0.45), (-9.8, -4.1, 0.0)], "smooth"),
            (104, 251, [(-9.8, -4.1, 0.0)], "linear"),
        ]
        kid_segments = [
            (0, 41, [(1.2, -2.2, 0.0)], "linear"),
            (42, 53, [(1.2, -2.2, 0.0), (1.4, 1.4, 2.1), (1.6, 4.8, 4.2)], "in"),
            (54, 129, [(1.6, 4.8, 4.2)], "linear"),
            (130, 143, [(1.6, 4.8, 4.35), (-2.4, 0.6, 3.55), (-7.2, -4.0, 1.65), (-8.1, -5.4, 0.25)], "in_out"),
            (143, 145, [(-8.1, -5.4, 0.25), (-8.2, -5.5, 0.0)], "smooth"),
            (145, 251, [(-8.2, -5.5, 0.0)], "linear"),
        ]
        girl_segments = [
            (0, 41, [(6.6, 3.5, 0.0)], "linear"),
            (42, 53, [(6.6, 3.5, 0.0), (6.6, 3.5, 0.9), (6.6, 3.5, 1.8)], "in"),
            (54, 171, [(6.6, 3.5, 1.8)], "linear"),
            (172, 185, [(6.6, 3.5, 1.9), (3.2, 0.8, 2.2), (-1.8, -2.6, 1.65), (-6.1, -4.3, 0.25)], "in_out"),
            (185, 187, [(-6.1, -4.3, 0.25), (-6.2, -4.4, 0.0)], "smooth"),
            (187, 251, [(-6.2, -4.4, 0.0)], "linear"),
        ]
        dad_segments = [
            (0, 41, [(-4.8, 2.2, 0.0)], "linear"),
            (42, 53, [(-4.8, 2.2, 0.0), (-5.0, 4.1, 1.1), (-5.2, 6.2, 2.2)], "in"),
            (54, 208, [(-5.2, 6.2, 2.2)], "linear"),
            (209, 219, [(-5.2, 6.2, 2.3), (-4.8, 5.4, 3.2), (-6.2, 0.8, 2.4), (-9.0, -6.4, 0.25)], "in_out"),
            (219, 220, [(-9.0, -6.4, 0.25), (-9.2, -7.2, 0.0)], "smooth"),
            (220, 251, [(-9.2, -7.2, 0.0)], "linear"),
        ]
        gran_segments = [
            (0, 41, [(-7.4, 1.2, 0.0)], "linear"),
            (42, 53, [(-7.4, 1.2, 0.0), (-7.5, 3.0, 0.9), (-7.6, 4.8, 1.8)], "in"),
            (54, 223, [(-7.6, 4.8, 1.8)], "linear"),
            (224, 226, [(-7.6, 4.8, 1.95), (-5.4, 2.2, 2.75), (-7.4, -2.8, 1.95), (-7.2, -6.3, 0.25)], "in_out"),
            (226, 251, [(-7.2, -6.3, 0.25)], "linear"),
        ]

        # Initial / shock / frozen rotations (deg) for victims (clear upright-readable mid-air silhouettes)
        victim_rot_defs = {
            "dog":     ((0, 0, -22), (12, -18, 16), (0, 0, 16)),
            "kid":     ((0, 0, -14), (-18, 14, -8), (0, 0, -8)),
            "girl":    ((0, 0, -22), (-10, -14, -16), (0, 0, 8)),
            "dad":     ((0, 0, 26), (-16, 14, 12), (0, 0, 12)),
            "grandma": ((0, 0, -35), (-14, -16, -10), (0, 0, -8)),
        }

        # Victim face timelines (Hall scenes)
        victim_faces = {
            "kid":     [(0, "grin"), (42, "shocked"), (146, "smirk"), (160, "shocked")],
            "girl":    [(0, "smile"), (42, "shocked"), (168, "worried"), (176, "shocked"), (188, "smile")],
            "dad":     [(0, "smirk"), (42, "shocked"), (200, "smirk"), (214, "smile")],
            "grandma": [(0, "smile"), (42, "shocked"), (220, "smirk"), (233, "smile")],
        }

        # Pose schedules for victims
        victim_poses = {
            "kid":     [(0, "idle"), (22, "idle"), (42, "shock"), (145, "shock"), (148, "idle")],
            "girl":    [(0, "idle"), (42, "shock"), (175, "shock"), (180, "idle")],
            "dad":     [(0, "idle"), (42, "shock"), (211, "shock"), (216, "idle")],
            "grandma": [(0, "idle"), (42, "shock"), (230, "shock"), (232, "idle")],
        }

        # Camera trajectory: piecewise segments (f0, f1, pos, look, lens, fstop, pos_end, look_end, lens_end)
        cam_keys = [
            # Beat 1: Calm Hall slow push-in
            (0, 41, (0.0, -24.0, 6.2), (0.0, 6.0, 4.0), 32.0, 6.0,
                    (0.0, -20.0, 5.8), (0.0, 6.2, 4.1), 32.0),
            # Beat 2: BOOM! tight punch-in
            (41, 42, (0.0, -20.0, 5.8), (0.0, 6.2, 4.1), 32.0, 6.0,
                    (0.0, -18.0, 5.2), (0.0, 8.5, 4.2), 34.0),
            (42, 53, (0.0, -18.0, 5.2), (0.0, 8.5, 4.2), 34.0, 6.0,
                    (0.0, -17.6, 5.1), (0.0, 8.8, 4.2), 34.0),
            # Beat 3A: TIME FREEZE snap (f=54..55) -> bold medium angle seeing speedster + frozen hall + fireball!
            (53, 55, (0.0, -17.6, 5.1), (0.0, 8.8, 4.2), 34.0, 6.0,
                    (-3.2, -10.6, 4.75), (-1.7, -2.2, 4.35), 35.0),
            # Beat 3B: Glide into DEAD-CENTER frontal cool hero portrait (f=60..69) w/ blazing fire wall behind!
            (55, 60, (-3.2, -10.6, 4.75), (-1.7, -2.2, 4.35), 35.0, 5.6,
                    (-2.0, -8.8, 4.25), (-2.0, -3.8, 4.15), 40.0),
            (60, 69, (-2.0, -8.8, 4.25), (-2.0, -3.8, 4.15), 40.0, 5.6,
                    (-1.9, -8.6, 4.22), (-1.9, -3.7, 4.15), 40.0),
            # Beat 4: Save 1 Dog - clean medium-wide tracking so speedster full head+body & dog 100% inside frame!
            (69, 109, (-5.2, -12.2, 5.4), (-2.4, 1.8, 5.4), 31.0, 5.6,
                     (0.8, -12.2, 5.3), (-1.6, 1.8, 5.4), 31.0),
            # Beat 5: Save 2 Kid - clean push across frozen fireball plume (speedster & kid 100% inside!)
            (109, 128, (3.8, -10.2, 5.5), (1.6, 5.3, 5.6), 33.0, 5.6,
                      (2.0, -10.0, 5.4), (1.8, 5.3, 5.6), 33.0),
            (128, 149, (2.0, -10.0, 5.4), (1.8, 5.3, 5.6), 33.0, 5.6,
                      (1.8, -8.8, 5.0), (0.2, 3.2, 4.8), 33.0),
            # Beat 6A: Save 3 Girl - WIDE-MEDIUM (~10.5u) so BOTH full-body speedster AND girl + chair read side-by-side!
            (149, 160, (1.8, -5.8, 4.7), (0.2, 3.2, 4.3), 34.0, 5.6,
                      (1.2, -6.8, 4.65), (4.5, 3.6, 4.45), 32.0),
            (160, 172, (1.2, -6.8, 4.65), (4.5, 3.6, 4.45), 32.0, 5.6,
                      (1.0, -7.0, 4.55), (4.6, 3.6, 4.40), 32.0),
            # Beat 6B: Whip drop -> ULTRA-LOW UNDER-DEBRIS SWEEP (z~1.6..1.8) under flying timber/books!
            (172, 176, (1.0, -7.0, 4.55), (4.6, 3.6, 4.40), 32.0, 5.6,
                      (2.0, -4.8, 1.68), (1.4, 2.2, 2.75), 31.0),
            (176, 189, (2.0, -4.8, 1.68), (1.4, 2.2, 2.75), 31.0, 5.6,
                      (-1.8, -5.4, 1.82), (-1.4, 2.6, 2.85), 31.0),
            # Beat 7A: Save 4+5 Dad & Grandma - straight down left aisle so grandma, dad, speedster separate cleanly!
            (189, 212, (-3.6, -10.6, 4.8), (-4.8, 5.8, 4.8), 32.0, 5.6,
                      (-3.8, -11.8, 5.2), (-4.9, 6.0, 4.7), 32.0),
            # Beat 7B: Empty hall crane pull-back (0 characters visible by f=227!)
            (212, 229, (-3.8, -11.8, 5.2), (-4.9, 6.0, 4.7), 32.0, 5.6,
                      (0.0, -23.4, 8.6), (-0.2, 9.2, 3.8), 31.0),
            (229, 233, (0.0, -23.4, 8.6), (-0.2, 9.2, 3.8), 31.0, 5.6,
                      (0.0, -23.8, 8.8), (0.0, 9.4, 3.7), 31.0),
            # Beat 8: Time Resumes - high-angle crane pullback + punchy shake (0 characters in hall!)
            (233, 251, (0.0, -19.2, 12.2), (0.0, 9.2, 2.6), 30.0, 6.0,
                      (0.0, -24.4, 14.2), (0.0, 10.5, 2.5), 30.0),
        ]

        def eval_cam(f: int):
            f = max(0, min(251, int(f)))
            for seg in cam_keys:
                f0, f1, p0, l0, lens0, fs0, p1, l1, lens1 = seg
                if f <= f1:
                    u = smootherstep((f - f0) / max(1e-6, float(f1 - f0)))
                    pos = lerp3(p0, p1, u)
                    look = lerp3(l0, l1, u)
                    lens = lerp(lens0, lens1, u)
                    fstop = fs0
                    if 42 <= f <= 50:
                        dp, dr = shake_offset(f, 42, 50, 0.55, 2.1, seed=11)
                        pos = (pos[0] + dp[0], pos[1] + dp[1], pos[2] + dp[2])
                        look = (look[0] + dp[0] * 0.4, look[1], look[2] + dp[2] * 0.4)
                    elif 234 <= f <= 248:
                        dp, dr = shake_offset(f, 234, 248, 0.72, 2.5, seed=29)
                        pos = (pos[0] + dp[0], pos[1] + dp[1], pos[2] + dp[2])
                        look = (look[0] + dp[0] * 0.5, look[1], look[2] + dp[2] * 0.5)
                    return pos, look, lens, fstop
            return cam_keys[-1][6], cam_keys[-1][7], cam_keys[-1][8], cam_keys[-1][5]

        # Camera object
        cam_data = bpy.data.cameras.new("MainCam")
        cam_data.dof.use_dof = True
        cam = bpy.data.objects.new("MainCam", cam_data)
        scene.collection.objects.link(cam)
        scene.camera = cam

        # -------------------------------------------------------------------
        # Frame-by-frame Animation Bake (f=0..251 -> Blender b=1..252)
        # -------------------------------------------------------------------
        def eval_mood(f: int):
            """Return lighting palette & intensities for spec frame f."""
            if f < 42:
                # Phase A: Warm royal golden pre-blast (bright & welcoming!)
                return {
                    "amb_col": (0.48, 0.36, 0.22), "amb_str": 0.84,
                    "sky_col": (0.52, 0.40, 0.24), "sky_str": 0.82,
                    "win_col": (1.0, 0.85, 0.56), "win_en": 2350.0,
                    "ceil_col": (1.0, 0.89, 0.68), "ceil_en": 2250.0,
                    "cool_col": (0.88, 0.88, 0.98), "cool_en": 480.0,
                    "front_col": (1.0, 0.95, 0.86), "front_en": 1600.0,
                    "rim_col": (1.0, 0.85, 0.58), "rim_en": 850.0,
                    "braz_col": (1.0, 0.76, 0.38), "braz_en": 820.0,
                    "fire_en": 0.0, "back_en": 0.0,
                    "spd_fill_en": 0.0, "safe_fill_en": 0.0,
                    "fire_s": 0.001, "dome_fade": 0.0,
                }
            if f <= 53:
                # Phase B: Rich deeper amber-orange explosion flash #FF5C00 (less salmon/peach!)
                peak = 1.0 if 43 <= f <= 48 else 0.74
                return {
                    "amb_col": (0.44, 0.18, 0.02), "amb_str": 0.68 * peak,
                    "sky_col": (0.56, 0.20, 0.01), "sky_str": 0.74 * peak,
                    "win_col": (1.0, 0.38, 0.02), "win_en": 2100.0 * peak,
                    "ceil_col": (1.0, 0.44, 0.04), "ceil_en": 1850.0 * peak,
                    "cool_col": (0.96, 0.54, 0.18), "cool_en": 540.0 * peak,
                    "front_col": (1.0, 0.64, 0.26), "front_en": 1100.0 * peak,
                    "rim_col": (1.0, 0.34, 0.01), "rim_en": 2000.0 * peak,
                    "braz_col": (1.0, 0.46, 0.06), "braz_en": 850.0 * peak,
                    "fire_en": 17500.0 * peak, "back_en": 12000.0 * peak,
                    "spd_fill_en": 380.0 * peak, "safe_fill_en": 320.0 * peak,
                    "fire_s": lerp(0.35, 2.02, ease_out_cubic(clamp01((f - 42) / 11.0))),
                    "dome_fade": 0.90 * peak,
                }
            if f <= 233:
                # Phase C: TIME FREEZE BULLET-TIME -> deep slate-cyan #1E4D6B hall + #5EE8FF rim vs blazing #FF5C00 fire!
                pulse = 1.0 + 0.07 * math.sin((f - 54) * 0.11)
                beat3 = (54 <= f <= 69)
                return {
                    "amb_col": (0.11, 0.30, 0.44), "amb_str": 1.02,
                    "sky_col": (0.12, 0.32, 0.48), "sky_str": 1.00,
                    "win_col": (0.30, 0.78, 1.0), "win_en": 1950.0 if beat3 else 2150.0,
                    "ceil_col": (0.36, 0.82, 1.0), "ceil_en": 1600.0,
                    "cool_col": (0.24, 0.68, 0.96), "cool_en": 1050.0 if beat3 else 1350.0,
                    "front_col": (0.68, 0.88, 1.0), "front_en": 460.0 if beat3 else 980.0,
                    "rim_col": (0.37, 0.91, 1.0), "rim_en": 1400.0 if beat3 else 2200.0,
                    "braz_col": (0.24, 0.72, 0.96), "braz_en": 220.0,
                    "fire_en": 4800.0 * pulse, "back_en": 3800.0 * pulse,
                    "spd_fill_en": 220.0 if beat3 else 520.0, "safe_fill_en": 850.0,
                    "fire_s": lerp(2.02, 2.22, (f - 54) / 179.0),
                    "dome_fade": 0.84,
                }
            # Phase D: Time Resumes (f=234..251) rich deep amber-orange blast rips IMMEDIATELY through EMPTY hall!
            surge = 1.0 + 0.22 * math.sin((f - 234) * 0.75) ** 2
            return {
                "amb_col": (0.48, 0.20, 0.02), "amb_str": 0.76 * surge,
                "sky_col": (0.62, 0.22, 0.01), "sky_str": 0.80 * surge,
                "win_col": (1.0, 0.38, 0.02), "win_en": 2200.0 * surge,
                "ceil_col": (1.0, 0.42, 0.04), "ceil_en": 1900.0 * surge,
                "cool_col": (0.96, 0.54, 0.18), "cool_en": 600.0 * surge,
                "front_col": (1.0, 0.64, 0.26), "front_en": 1000.0 * surge,
                "rim_col": (1.0, 0.34, 0.01), "rim_en": 2100.0 * surge,
                "braz_col": (1.0, 0.42, 0.05), "braz_en": 850.0,
                "fire_en": 20500.0 * surge, "back_en": 14000.0 * surge,
                "spd_fill_en": 220.0, "safe_fill_en": 160.0,
                "fire_s": lerp(2.22, 7.8, ease_out_cubic(clamp01((f - 234) / 17.0))),
                "dome_fade": 0.98 * (1.0 - 0.14 * (f - 234) / 17.0),
            }

        # Also create 6 billowing smoke puffs for Beat 8 Time-Resume
        smoke_puffs = []
        smoke_specs = [
            ((-5.2, 12.4, 3.2), 4.8), ((5.2, 12.4, 3.5), 4.6),
            ((0.0, 13.4, 8.6), 5.2), ((-3.2, 11.8, 7.4), 4.0),
            ((3.4, 12.0, 7.2), 4.2), ((0.0, 13.8, 2.2), 4.6),
        ]
        # Clone vfx_smoke_puff meshes so each can be independently keyed
        src_smoke = rb.append_object(ASSETS / "vfx.blend", "vfx_smoke_puff", scene)
        scene.collection.objects.unlink(src_smoke)
        smoke_mesh = src_smoke.data
        for i, (sp, smax) in enumerate(smoke_specs):
            so = bpy.data.objects.new(f"ResumeSmoke_{i}", smoke_mesh)
            scene.collection.objects.link(so)
            # Dark charred + mid-grey smoke contrast around blazing #FF6A00 fireball
            rb.set_prop_color(so, (0.24, 0.20, 0.19) if i % 2 == 0 else (0.58, 0.54, 0.50))
            smoke_puffs.append((so, sp, smax))

        # Create speedster arrival ring on safe drop at f=232
        safe_ring = create_shockwave_ring_mesh("SafeArrivalRing", scene, ring_mat_2, radius=1.0, tube_w=0.08, tilt_x=0.0, tilt_y=0.0)
        safe_ring.location = Vector((-6.8, -5.5, 0.25))

        # Reference created lights from rb.setup_world_and_sun(scene, "indoor")
        l_win = bpy.data.lights.get("WindowSun")
        l_ceil = bpy.data.lights.get("CeilingBounce")
        l_cool = bpy.data.lights.get("CoolFill")
        if l_cool is not None:
            l_cool.use_shadow = False
        # Keep only 3 shadow-casting lights (WindowSun SPOT + CeilingBounce AREA + HeroCyanRim AREA) -> zero EEVEE shadow pool overflow!
        if l_win is not None:
            l_win.use_shadow = True
        if l_ceil is not None:
            l_ceil.use_shadow = True

        # Helper for pose timelines
        def eval_pose_at(schedule, f: int):
            cur = schedule[0][1]
            for pf, pval in schedule:
                if f >= pf:
                    cur = pval
                else:
                    break
            return cur

        # Pre-set poses (only insert keyframe when changed!)
        last_pose = {cid: None for cid in ("speedster", "kid", "girl", "dad", "grandma")}
        last_face = {cid: None for cid in ("speedster", "kid", "girl", "dad", "grandma")}

        # Keyframe everything across f=0..251
        for f in range(252):
            b = bf(f)

            # --- Lighting & Mood ---
            md = eval_mood(f)
            if bg_amb_node is not None:
                bg_amb_node.inputs["Color"].default_value = (*rb.exact_srgb_to_lin(md["amb_col"]), 1.0)
                bg_amb_node.inputs["Strength"].default_value = float(md["amb_str"])
                bg_amb_node.inputs["Color"].keyframe_insert("default_value", frame=b)
                bg_amb_node.inputs["Strength"].keyframe_insert("default_value", frame=b)
            if bg_cam_node is not None:
                bg_cam_node.inputs["Color"].default_value = (*rb.exact_srgb_to_lin(md["sky_col"]), 1.0)
                bg_cam_node.inputs["Strength"].default_value = float(md["sky_str"])
                bg_cam_node.inputs["Color"].keyframe_insert("default_value", frame=b)
                bg_cam_node.inputs["Strength"].keyframe_insert("default_value", frame=b)
            if ramp_knots:
                for rk in ramp_knots:
                    rk.color = (*rb.exact_srgb_to_lin(md["sky_col"]), 1.0)
                    rk.keyframe_insert("color", frame=b)

            if l_win:
                l_win.color = tuple(md["win_col"])
                l_win.energy = float(md["win_en"])
                l_win.keyframe_insert("color", frame=b)
                l_win.keyframe_insert("energy", frame=b)
            if l_ceil:
                l_ceil.color = tuple(md["ceil_col"])
                l_ceil.energy = float(md["ceil_en"])
                l_ceil.keyframe_insert("color", frame=b)
                l_ceil.keyframe_insert("energy", frame=b)
            if l_cool:
                l_cool.color = tuple(md["cool_col"])
                l_cool.energy = float(md["cool_en"])
                l_cool.keyframe_insert("color", frame=b)
                l_cool.keyframe_insert("energy", frame=b)
            for bd in brazier_lights:
                bd.color = tuple(md["braz_col"])
                bd.energy = float(md["braz_en"])
                bd.keyframe_insert("color", frame=b)
                bd.keyframe_insert("energy", frame=b)

            front_fill_d.color = tuple(md["front_col"])
            front_fill_d.energy = float(md["front_en"])
            front_fill_d.keyframe_insert("color", frame=b)
            front_fill_d.keyframe_insert("energy", frame=b)

            hero_rim_d.color = tuple(md["rim_col"])
            hero_rim_d.energy = float(md["rim_en"])
            hero_rim_d.keyframe_insert("color", frame=b)
            hero_rim_d.keyframe_insert("energy", frame=b)

            spd_fill_d.color = (0.82, 0.96, 1.0) if 54 <= f <= 233 else tuple(md["front_col"])
            spd_fill_d.energy = float(md["spd_fill_en"])
            spd_fill_d.keyframe_insert("energy", frame=b)

            safe_fill_d.energy = float(md["safe_fill_en"])
            safe_fill_d.keyframe_insert("energy", frame=b)

            fire_l_d.energy = float(md["fire_en"])
            fire_l_d.keyframe_insert("energy", frame=b)
            fire_back_d.energy = float(md["back_en"])
            fire_back_d.keyframe_insert("energy", frame=b)

            # --- Fireball, Gold Rim, Impact Burst, Fire Wall ---
            fs = md["fire_s"]
            fireball.location = Vector((0.0, 14.5, 4.5))
            fireball.scale = (fs, fs, fs)
            fireball.keyframe_insert("location", frame=b)
            fireball.keyframe_insert("scale", frame=b)
            fireball.rotation_euler = Euler((0.0, 0.0, f * 0.025 if 54 <= f <= 233 else f * 0.14), "XYZ")
            fireball.keyframe_insert("rotation_euler", frame=b)

            fb_gold.location = Vector((0.0, 14.5, 4.5))
            fb_gold.scale = (fs * 0.96, fs * 0.96, fs * 0.96)
            fb_gold.rotation_euler = Euler((0.0, 0.0, -f * 0.04), "XYZ")
            fb_gold.keyframe_insert("location", frame=b)
            fb_gold.keyframe_insert("scale", frame=b)
            fb_gold.keyframe_insert("rotation_euler", frame=b)
            key_node_val(fb_gold_mat, "GlobalFade", 0.0 if f < 42 else 0.92, b)

            if f < 42:
                ib_s = 0.001
            elif f <= 53:
                ib_s = lerp(0.25, 2.6, ease_out_cubic((f - 42) / 11.0))
            elif f <= 233:
                ib_s = 2.6 + 0.22 * ((f - 54) / 179.0)
            else:
                ib_s = lerp(2.6, 6.8, ease_out_cubic((f - 234) / 17.0))
            impact_burst.location = Vector((0.0, 14.0, 1.2))
            impact_burst.scale = (ib_s, ib_s, ib_s)
            impact_burst.rotation_euler = Euler((0.0, 0.0, f * 0.08), "XYZ")
            impact_burst.keyframe_insert("location", frame=b)
            impact_burst.keyframe_insert("scale", frame=b)
            impact_burst.keyframe_insert("rotation_euler", frame=b)

            # Fire wall fade & subtle breathing (rich wide orange backdrop behind frozen silhouettes!)
            fw_vis = 0.0 if f < 42 else (0.95 if f <= 53 else (0.88 + 0.07 * math.sin((f - 54) * 0.13) if f <= 233 else 1.0))
            key_node_val(fw_mat, "GlobalFade", fw_vis, b)
            for i, (pl, fpos, ryaw) in enumerate(firewall_plumes):
                if f < 42:
                    pl.scale = (0.001, 0.001, 0.001)
                    pl.location = Vector(fpos)
                elif f <= 53:
                    sc = lerp(0.40, 1.25, ease_out_cubic((f - 42) / 11.0))
                    pl.location = Vector(fpos)
                    pl.scale = (sc, sc, sc * 1.05)
                elif f <= 233:
                    sc = lerp(1.25, 1.62, (f - 54) / 179.0)
                    sway = 0.10 * math.sin((f - 54) * 0.08 + i * 1.3)
                    pl.location = Vector((fpos[0] + sway * math.cos(ryaw), fpos[1], fpos[2]))
                    pl.scale = (sc, sc, sc * 1.06)
                else:
                    sc = lerp(1.62, 3.15, ease_out_cubic((f - 234) / 17.0))
                    pl.location = Vector((fpos[0] * 1.15, fpos[1] + 0.8, fpos[2] + 0.8))
                    pl.scale = (sc, sc, sc * 1.15)
                pl.keyframe_insert("location", frame=b)
                pl.keyframe_insert("scale", frame=b)

            # --- Shockwave Dome (double concentric shells) & 3 Concentric Rings ---
            if f < 42:
                dome_r = 0.001
            elif f <= 53:
                dome_r = lerp(1.5, 4.5, ease_out_cubic((f - 42) / 11.0))
            elif f <= 233:
                dome_r = lerp(4.5, 9.5, (f - 54) / 179.0)
            else:
                dome_r = lerp(9.5, 26.5, ease_out_cubic((f - 234) / 17.0))
            dome.location = Vector((0.0, 14.5, 4.5))
            dome.scale = (dome_r, dome_r, dome_r * 0.84)
            dome.keyframe_insert("location", frame=b)
            dome.keyframe_insert("scale", frame=b)
            key_node_val(dome_mat, "GlobalFade", md["dome_fade"], b)
            dome_in.location = Vector((0.0, 14.5, 4.5))
            dome_in.scale = (dome_r * 0.72, dome_r * 0.72, dome_r * 0.72 * 0.84)
            dome_in.keyframe_insert("location", frame=b)
            dome_in.keyframe_insert("scale", frame=b)
            key_node_val(dome_mat_in, "GlobalFade", md["dome_fade"] * 0.72, b)

            # Ring 1 (ground ripple)
            if f < 42:
                r1_s, r1_f = 0.001, 0.0
            elif f <= 53:
                r1_s = lerp(1.2, 4.6, ease_out_cubic((f - 42) / 11.0))
                r1_f = 0.90
            elif f <= 233:
                r1_s = lerp(4.6, 8.4, (f - 54) / 179.0)
                r1_f = 0.64 + 0.22 * math.sin((f - 54) * 0.14) ** 2
            else:
                r1_s = lerp(8.4, 23.5, ease_out_cubic((f - 234) / 17.0))
                r1_f = 0.95
            ring1.scale = (r1_s, r1_s, max(1.0, r1_s * 0.35))
            ring1.keyframe_insert("scale", frame=b)
            key_node_val(ring_mat_1, "GlobalFade", r1_f, b)

            # Ring 2 (mid wall ring)
            if f < 43:
                r2_s, r2_f = 0.001, 0.0
            elif f <= 53:
                r2_s = lerp(1.8, 4.4, ease_out_cubic((f - 43) / 10.0))
                r2_f = 0.86
            elif f <= 233:
                r2_s = lerp(4.4, 8.2, (f - 54) / 179.0)
                phase = ((f - 54) * 0.022) % 1.0
                r2_f = 0.52 + 0.38 * (0.5 + 0.5 * math.sin(phase * 2.0 * math.pi))
            else:
                r2_s = lerp(8.2, 24.5, ease_out_cubic((f - 234) / 17.0))
                r2_f = 0.92
            ring2.scale = (r2_s, r2_s, r2_s * 0.72)
            ring2.keyframe_insert("scale", frame=b)
            key_node_val(ring_mat_2, "GlobalFade", r2_f, b)

            # Ring 3 (high halo ring)
            if f < 45:
                r3_s, r3_f = 0.001, 0.0
            elif f <= 53:
                r3_s = lerp(1.5, 3.9, ease_out_cubic((f - 45) / 8.0))
                r3_f = 0.82
            elif f <= 233:
                r3_s = lerp(3.9, 7.4, (f - 54) / 179.0)
                phase3 = (((f - 54) * 0.022) + 0.45) % 1.0
                r3_f = 0.48 + 0.36 * (0.5 + 0.5 * math.sin(phase3 * 2.0 * math.pi))
            else:
                r3_s = lerp(7.4, 23.0, ease_out_cubic((f - 234) / 17.0))
                r3_f = 0.88
            ring3.scale = (r3_s, r3_s, r3_s * 0.72)
            ring3.keyframe_insert("scale", frame=b)
            key_node_val(ring_mat_3, "GlobalFade", r3_f, b)

            # Floor cracks intensity (now drives real GlobalFade node!)
            crack_str = 0.0 if f < 42 else (10.5 if f <= 53 else (8.8 + 1.8 * math.sin(f * 0.12) ** 2 if f <= 233 else 14.5))
            key_node_val(mat_crack_glow, "GlobalFade", crack_str, b)

            # Resume smoke puffs (only f=234..251)
            for si, (so, sp, smax) in enumerate(smoke_puffs):
                if f < 234:
                    so.scale = (0.001, 0.001, 0.001)
                    so.location = Vector(sp)
                else:
                    u = ease_out_cubic((f - 234) / 17.0)
                    # Position stays fixed!
                    sc = lerp(0.45, smax, u)
                    so.location = Vector((sp[0] + math.sin(f * 0.3 + si) * 0.15 * u, sp[1], sp[2] + 0.55 * u))
                    so.scale = (sc, sc, sc)
                    so.rotation_euler = Euler((0, 0, f * 0.09 + si), "XYZ")
                so.keyframe_insert("location", frame=b)
                so.keyframe_insert("scale", frame=b)

            # Safe arrival ring around rescued characters at f=231..240
            if 231 <= f <= 233:
                sr = lerp(1.6, 3.2, (f - 231) / 2.0)
                safe_ring.scale = (sr, sr, 1.0)
                key_node_val(ring_mat_2, "GlobalFade", 0.78, b)
            elif 234 <= f <= 242:
                sr = lerp(3.2, 6.8, (f - 234) / 8.0)
                safe_ring.scale = (sr, sr, 1.0)
                key_node_val(ring_mat_2, "GlobalFade", 0.55 * (1.0 - (f - 234) / 8.0), b)
            else:
                safe_ring.scale = (0.001, 0.001, 0.001)
            safe_ring.keyframe_insert("scale", frame=b)

            # --- Debris Motion (26+ objects) ---
            # Phase 1 (f<42): resting/scattered near floor
            # Phase 2 (f=42..53): blast outward to p1
            # Phase 3 (f=54..233): 0.05x slow drift + subtle spin
            # Phase 4 (f=234..251): explosive tear outward to p_resume
            for d in debris:
                o = d["obj"]
                if f < 42:
                    loc = d["p0"]
                    rot = d["r0"]
                    sc = 0.001 if f == 0 else 1.0
                    # Actually keep resting debris visible subtly or hidden until blast? Hide before blast so clean calm hall!
                    sc = 0.001
                elif f <= 53:
                    u = ease_in_cubic((f - 42) / 11.0)
                    loc = lerp3(d["p0"], d["p1"], u)
                    rot = lerp3(d["r0"], d["r1"], u)
                    sc = 1.0
                elif f <= 233:
                    u = (f - 54) / 179.0
                    dr = d["drift"]
                    loc = (d["p1"][0] + dr[0] * u, d["p1"][1] + dr[1] * u, d["p1"][2] + dr[2] * u)
                    sp = d["spin"]
                    rot = (d["r1"][0] + sp[0] * u, d["r1"][1] + sp[1] * u, d["r1"][2] + sp[2] * u)
                    sc = 1.0
                else:
                    # Blast away fast (immediate explosive acceleration via ease_out_cubic!)
                    u = ease_out_cubic((f - 234) / 17.0)
                    p_start = (d["p1"][0] + d["drift"][0], d["p1"][1] + d["drift"][1], d["p1"][2] + d["drift"][2])
                    r_start = (d["r1"][0] + d["spin"][0], d["r1"][1] + d["spin"][1], d["r1"][2] + d["spin"][2])
                    loc = lerp3(p_start, d["p_resume"], u)
                    rot = lerp3(r_start, d["r_resume"], u)
                    sc = 1.0
                o.location = Vector(loc)
                o.rotation_euler = Euler(tuple(math.radians(a) for a in rot), "XYZ")
                o.scale = (sc, sc, sc) if isinstance(sc, (int, float)) else sc
                o.keyframe_insert("location", frame=b)
                o.keyframe_insert("rotation_euler", frame=b)
                o.keyframe_insert("scale", frame=b)

            # --- Girl's Threat Chair (Save 3: cleanly RIGHT (+X) & higher of girl, ZERO overlap over girl/speedster faces!) ---
            if f < 42:
                cg_loc, cg_rot, cg_sc = (6.4, 3.2, 0.4), (0, 0, 0), 0.001
            elif f <= 53:
                cg_loc = lerp3((6.4, 2.8, 0.6), (8.15, 3.15, 5.38), ease_in_cubic((f - 42) / 11.0))
                cg_rot = lerp3((0, 0, -15), (8, -12, 14), ease_in_cubic((f - 42) / 11.0))
                cg_sc = 1.0
            elif f <= 162:
                # Frozen hovering cleanly right & slightly higher of girl (threat flying toward her, clear of faces!)
                u = (f - 54) / 108.0
                cg_loc = (8.15 + 0.04 * u, 3.15, 5.38 + 0.04 * u)
                cg_rot = (8, -14, 16)
                cg_sc = 1.0
            elif f <= 172:
                # Speedster punches chair away further right/up!
                u = ease_out_cubic((f - 162) / 10.0)
                cg_loc = lerp3((8.19, 3.15, 5.42), (9.05, 2.2, 6.45), u)
                cg_rot = lerp3((8, -14, 16), (110, -85, 155), u)
                cg_sc = 1.0
            elif f <= 233:
                u = (f - 172) / 61.0
                cg_loc = (9.05 - 0.08 * u, 2.2 + 0.06 * u, 6.45 + 0.06 * u)
                cg_rot = (110 + 5 * u, -85 + 4 * u, 155 + 6 * u)
                cg_sc = 1.0
            else:
                u = ease_out_cubic((f - 234) / 17.0)
                cg_loc = lerp3((8.97, 2.26, 6.51), (2.5, -7.5, 10.5), u)
                cg_rot = (225, -170, 260)
                cg_sc = 1.0
            chair_girl.location = Vector(cg_loc)
            chair_girl.rotation_euler = Euler(tuple(math.radians(a) for a in cg_rot), "XYZ")
            chair_girl.scale = (cg_sc, cg_sc, cg_sc)
            chair_girl.keyframe_insert("location", frame=b)
            chair_girl.keyframe_insert("rotation_euler", frame=b)
            chair_girl.keyframe_insert("scale", frame=b)

            # --- Dad's Burnished Gold Goblet & Frozen Amber Droplets (near dad at -5.2, 6.2, 2.2 -> chest z~5.4) ---
            if f < 42:
                dm_loc, dm_rot, dm_sc = (-4.2, 3.2, 0.6), (0, 0, 0), 0.001
            elif f <= 53:
                dm_loc = lerp3((-4.2, 3.2, 0.6), (-4.45, 5.20, 5.15), ease_in_cubic((f - 42) / 11.0))
                dm_rot = lerp3((0, 0, 0), (28, 185, 20), ease_in_cubic((f - 42) / 11.0))
                dm_sc = 1.0
            elif f <= 198:
                dm_loc = (-4.45, 5.20, 5.15)
                dm_rot = (28, 185, 20)
                dm_sc = 1.0
            elif f <= 204:
                u = ease_out_cubic((f - 198) / 6.0)
                dm_loc = (-4.45 + 0.18 * u, 5.20 - 0.10 * u, 5.15 + 0.14 * u)
                dm_rot = (28 * (1 - u) + 4 * u, 185 * (1 - u) + 360 * u, 20 * (1 - u) + 35 * u)
                dm_sc = 1.0
            elif f <= 233:
                u = (f - 204) / 29.0
                dm_loc = (-4.27, 5.10, 5.29 + 0.03 * u)
                dm_rot = (4, 360, 35)
                dm_sc = 1.0
            else:
                u = ease_out_cubic((f - 234) / 17.0)
                dm_loc = lerp3((-4.27, 5.10, 5.32), (3.8, -3.5, 9.8), u)
                dm_rot = (180, 720, 190)
                dm_sc = 1.0
            dad_mug.location = Vector(dm_loc)
            dad_mug.rotation_euler = Euler(tuple(math.radians(a) for a in dm_rot), "XYZ")
            dad_mug.scale = (dm_sc, dm_sc, dm_sc)
            dad_mug.keyframe_insert("location", frame=b)
            dad_mug.keyframe_insert("rotation_euler", frame=b)
            dad_mug.keyframe_insert("scale", frame=b)

            # Frozen amber liquid droplets splash around dad's gold goblet
            for dr_o, dx, dy, dz, di in amber_droplets:
                if f < 42:
                    d_loc, d_sc = (-4.95 + dx, 5.65 + dy, 5.25 + dz), 0.001
                elif f <= 53:
                    u = ease_in_cubic((f - 42) / 11.0)
                    d_loc = lerp3((-4.95 + dx * 0.4, 5.65 + dy * 0.4, 2.8 + dz * 0.5),
                                  (-4.95 + dx, 5.65 + dy, 5.25 + dz), u)
                    d_sc = 1.0
                elif f <= 197:
                    u = (f - 54) / 143.0
                    d_loc = (-4.95 + dx + 0.04 * math.sin(di) * u, 5.65 + dy, 5.25 + dz + 0.03 * math.cos(di) * u)
                    d_sc = 1.0
                elif f <= 233:
                    u = ease_out_cubic(clamp01((f - 197) / 10.0))
                    d_loc = (-4.95 + dx + 0.16 * u, 5.65 + dy - 0.08 * u, 5.25 + dz + 0.12 * u)
                    d_sc = 1.0
                else:
                    u = ease_out_cubic((f - 234) / 17.0)
                    d_loc = (-4.95 + dx + 0.16 + 3.2 * u, 5.65 + dy - 0.08 - 3.8 * u, 5.25 + dz + 0.12 + 2.5 * u)
                    d_sc = 1.0
                dr_o.location = Vector(d_loc)
                dr_o.scale = (d_sc, d_sc, d_sc)
                dr_o.keyframe_insert("location", frame=b)
                dr_o.keyframe_insert("scale", frame=b)

            # --- Speedster Motion / Pose / Face ---
            spd_pos = sample_piecewise_segments(spd_segments, f)
            spd_arm = actors["speedster"]["arm"]
            spd_hidden = (f >= 227)
            if spd_hidden:
                spd_pos = (spd_pos[0], spd_pos[1], -100.0)
            spd_arm.location = Vector(spd_pos)
            spd_scale = 0.001 if spd_hidden else 1.0
            spd_arm.scale = (spd_scale, spd_scale, spd_scale)
            # Face direction / yaw
            if f < 42:
                spd_yaw = -14.0
            elif f < 54:
                spd_yaw = lerp(-14.0, 16.0, (f - 42) / 11.0)
            elif f <= 69:
                spd_yaw = lerp(0.0, -6.0, (f - 54) / 15.0)
            elif 156 <= f <= 172:
                # Face east-right directly toward girl & hovering chair for punch tap!
                spd_yaw = 58.0
            else:
                spd_yaw = -12.0
            spd_arm.rotation_euler = Euler((0.0, 0.0, math.radians(spd_yaw)), "XYZ")
            spd_arm.keyframe_insert(data_path="location", frame=b)
            spd_arm.keyframe_insert(data_path="rotation_euler", frame=b)
            spd_arm.keyframe_insert(data_path="scale", frame=b)

            # Track face fill light to speedster smoothly during bullet-time
            if 54 <= f <= 226:
                cam_pos, cam_look, _, _ = eval_cam(f)
                lx = spd_pos[0] * 0.45 + cam_pos[0] * 0.55
                ly = spd_pos[1] * 0.45 + cam_pos[1] * 0.55
                lz = max(4.2, spd_pos[2] + 4.5)
                spd_fill_o.location = Vector((lx, ly, lz))
                spd_fill_o.keyframe_insert("location", frame=b)

            # Pose & face keys
            for cid, sched in (("speedster", spd_poses), ("kid", victim_poses["kid"]),
                               ("girl", victim_poses["girl"]), ("dad", victim_poses["dad"]),
                               ("grandma", victim_poses["grandma"])):
                want_p = eval_pose_at(sched, f)
                if want_p != last_pose[cid]:
                    # Compare dict/str deterministically
                    if isinstance(want_p, dict):
                        changed = (not isinstance(last_pose[cid], dict)) or (want_p != last_pose[cid])
                    else:
                        changed = (want_p != last_pose[cid])
                    if changed:
                        set_char_pose(actors[cid], want_p, b, auto_ground=True)
                        last_pose[cid] = want_p
            for cid, sched in (("speedster", spd_faces), ("kid", victim_faces["kid"]),
                               ("girl", victim_faces["girl"]), ("dad", victim_faces["dad"]),
                               ("grandma", victim_faces["grandma"])):
                want_f = eval_pose_at(sched, f)
                if want_f != last_face[cid]:
                    set_char_face(actors[cid], want_f)
                    last_face[cid] = want_f

            # --- Victim Locations & Rotations (hide COMPLETELY once rescued & exited hall!) ---
            def key_victim(cid, segs, rot_def, hide_from: int, frozen_until: int):
                arm = actors[cid]["arm"]
                pos = sample_piecewise_segments(segs, f)
                hidden = (f >= hide_from)
                if hidden:
                    pos = (pos[0], pos[1], -100.0)
                arm.location = Vector(pos)
                sc_v = 0.001 if hidden else 1.0
                arm.scale = (sc_v, sc_v, sc_v)
                if f < 42:
                    rot = rot_def[0]
                elif f <= 53:
                    u = ease_in_cubic((f - 42) / 11.0)
                    rot = lerp3(rot_def[0], rot_def[1], u)
                elif f <= frozen_until:
                    wob = 1.0 * math.sin((f - 54) * 0.04)
                    rot = (rot_def[1][0] + wob, rot_def[1][1] - wob * 0.6, rot_def[1][2])
                else:
                    wob = 0.8 * math.sin((f - 54) * 0.04)
                    rot = (rot_def[2][0] + wob * 0.3, rot_def[2][1], rot_def[2][2])
                arm.rotation_euler = Euler(tuple(math.radians(a) for a in rot), "XYZ")
                arm.keyframe_insert(data_path="location", frame=b)
                arm.keyframe_insert(data_path="rotation_euler", frame=b)
                arm.keyframe_insert(data_path="scale", frame=b)

            key_victim("kid", kid_segments, victim_rot_defs["kid"], hide_from=144, frozen_until=129)
            key_victim("girl", girl_segments, victim_rot_defs["girl"], hide_from=186, frozen_until=171)
            key_victim("dad", dad_segments, victim_rot_defs["dad"], hide_from=220, frozen_until=208)
            key_victim("grandma", gran_segments, victim_rot_defs["grandma"], hide_from=227, frozen_until=223)

            # Dog prop motion (hidden COMPLETELY once saved at f=103!)
            dog_pos = sample_piecewise_segments(dog_segments, f)
            dog_hidden = (f >= 103)
            if dog_hidden:
                dog_pos = (dog_pos[0], dog_pos[1], -100.0)
            dog_obj.location = Vector(dog_pos)
            if dog_hidden:
                drot = (0, 0, 0)
                dsc = 0.001
            elif f < 42:
                hop = 0.28 * abs(math.sin(f * 0.24))
                dog_obj.location = Vector((dog_pos[0] + 0.15 * math.sin(f * 0.2), dog_pos[1], dog_pos[2] + hop))
                drot = (0, 4.0 * math.sin(f * 0.22), -24.0)
                dsc = 0.64
            elif f <= 53:
                u = ease_in_cubic((f - 42) / 11.0)
                drot = lerp3((0, 0, -24), (14, -18, 16), u)
                dsc = 0.64
            else:
                wob = 1.4 * math.sin((f - 54) * 0.05)
                drot = (12 + wob, -12 - wob, 16)
                dsc = 0.64
            dog_obj.rotation_euler = Euler(tuple(math.radians(a) for a in drot), "XYZ")
            dog_obj.scale = (dsc, dsc, dsc)
            dog_obj.keyframe_insert(data_path="location", frame=b)
            dog_obj.keyframe_insert(data_path="rotation_euler", frame=b)
            dog_obj.keyframe_insert(data_path="scale", frame=b)

            # --- Ribbon Trails GlobalFade ---
            for robj, rmat, f_app, f_end in ribbons:
                if f < f_app or f > f_end:
                    fade = 0.0
                else:
                    fade_in = clamp01((f - f_app + 1) / 3.0)
                    fade_out = 1.0 - smootherstep(clamp01((f - (f_end - 8)) / 8.0))
                    # Linger clearly during Beat 8 resume before dissipating
                    if f >= 234:
                        fade_out *= 0.78
                    fade = fade_in * fade_out
                key_node_val(rmat, "GlobalFade", fade, b)

            # --- Camera ---
            cpos, clook, clens, cfstop = eval_cam(f)
            cam.location = Vector(cpos)
            direction = Vector(clook) - Vector(cpos)
            cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
            cam.data.lens = float(clens)
            cam.data.dof.use_dof = True
            cam.data.dof.focus_distance = max(1.0, direction.length)
            cam.data.dof.aperture_fstop = float(cfstop)
            cam.keyframe_insert("location", frame=b)
            cam.keyframe_insert("rotation_euler", frame=b)
            cam.data.keyframe_insert("lens", frame=b)
            cam.data.dof.keyframe_insert("focus_distance", frame=b)
            cam.data.dof.keyframe_insert("aperture_fstop", frame=b)

        # Set linear interpolation on all animation fcurves so our frame-exact math has zero overshoot!
        try:
            for action in bpy.data.actions:
                fcurves = []
                if hasattr(action, "fcurves") and action.fcurves:
                    fcurves = list(action.fcurves)
                elif hasattr(action, "layers"):
                    for lay in action.layers:
                        for strip in lay.strips:
                            for cbag in getattr(strip, "channelbags", []):
                                fcurves.extend(list(cbag.fcurves))
                for fc in fcurves:
                    for kp in fc.keyframe_points:
                        kp.interpolation = "LINEAR"
        except Exception:
            pass

        return scene, cam, actors, dog_obj

    # ===========================================================================
    # SCENE 2: Outside_Payoff (f=252..299, set_grass_stage)
    # ===========================================================================
    def build_scene2(samples: int = DEFAULT_SAMPLES):
        import bmesh
        bpy.ops.wm.read_factory_settings(use_empty=True)
        scene = bpy.context.scene
        rb._FACE_IMG_CACHE.clear()

        rb.configure_eevee(scene, WIDTH, HEIGHT, FPS, samples=samples)
        configure_bloom(scene, threshold=1.28, strength=0.32, size=0.56)
        rb.setup_world_and_sun(scene, mood="day")

        set_col = rb.append_collection(ASSETS / "sets.blend", "set_grass_stage", scene)

        def add_world_prop(asset, pos, scale=1.0, yaw=0.0):
            o = rb.append_object(ASSETS / "world.blend", asset, scene)
            o.location = Vector(pos)
            o.scale = (scale, scale, scale) if isinstance(scale, (int, float)) else scale
            o.rotation_euler = Euler((0.0, 0.0, math.radians(yaw)), "XYZ")
            return o

        add_world_prop("env_tree_oak", (-15.8, 7.2, 0.0), 0.85, 12)
        add_world_prop("env_tree_pine", (15.6, 9.0, 0.0), 0.85, -15)
        add_world_prop("env_cloud", (-11.0, 30.0, 18.5), 1.4, 0)
        add_world_prop("env_cloud", (12.0, 32.0, 19.5), 1.5, 15)
        add_world_prop("env_flower_patch", (-8.4, -3.4, 0.0), 1.0, 12)
        add_world_prop("env_flower_patch", (8.8, -2.2, 0.0), 1.0, -18)

        # -------------------------------------------------------------------
        # Procedural STONE CASTLE HALL FACADE + TWIN TOWERS + BATTLEMENTS + BANNERS + SMOKING RUINS
        # (Replaces suburban house completely — cohesive with set_great_hall!)
        # -------------------------------------------------------------------
        m_castle_stone = make_pbr_mat("Mat_CastleStone", (0.74, 0.67, 0.56), roughness=0.82)
        m_castle_dark = make_pbr_mat("Mat_CastleStoneDark", (0.42, 0.37, 0.31), roughness=0.86)
        m_castle_slate = make_pbr_mat("Mat_CastleRoofSlate", (0.14, 0.24, 0.44), roughness=0.52)
        m_castle_gold = make_pbr_mat("Mat_CastleGold", (0.95, 0.74, 0.20), roughness=0.24, metallic=0.90)
        m_banner_red = make_pbr_mat("Mat_CastleBannerRed", (0.62, 0.10, 0.12), roughness=0.72)
        m_timber = make_pbr_mat("Mat_CastleTimber", (0.32, 0.18, 0.08), roughness=0.72)

        def add_box(name, size, loc, mat, rot_deg=(0, 0, 0), bevel=0.04):
            bm = bmesh.new()
            bmesh.ops.create_cube(bm, size=1.0)
            for v in bm.verts:
                v.co.x *= size[0]
                v.co.y *= size[1]
                v.co.z *= size[2]
            if bevel > 0:
                bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=1, affect="EDGES")
            me = bpy.data.meshes.new(name)
            bm.to_mesh(me)
            bm.free()
            o = bpy.data.objects.new(name, me)
            scene.collection.objects.link(o)
            o.location = Vector(loc)
            o.rotation_euler = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ")
            me.materials.append(mat)
            return o

        # Main castle hall curtain wall (with ruined breach notch on right x=4.0..9.2)
        add_box("CastleWall_Left", (18.8, 1.6, 11.0), (-5.2, 17.6, 5.5), m_castle_stone, bevel=0.06)
        add_box("CastleWall_RightLow", (7.2, 1.6, 5.6), (8.4, 17.6, 2.8), m_castle_stone, bevel=0.06)
        # Stone base plinth & horizontal molding bands
        add_box("CastlePlinth", (30.0, 2.0, 1.1), (0.0, 17.4, 0.55), m_castle_dark, bevel=0.05)
        add_box("CastleCorniceL", (18.8, 1.85, 0.55), (-5.2, 17.55, 10.65), m_castle_dark, bevel=0.04)
        # Crenellated battlements along left wall & low right wall (broken gap over breach)
        for i in range(11):
            mx = -13.8 + i * 1.78
            add_box(f"Merlon_L{i}", (1.05, 1.9, 1.45), (mx, 17.55, 11.85), m_castle_stone, bevel=0.05)
        for i in range(3):
            add_box(f"Merlon_R{i}", (1.05, 1.9, 1.1), (6.2 + i * 1.85, 17.55, 6.05), m_castle_stone, bevel=0.05)
        # Central grand stone archway portal + glowing fiery interior + open ruined timber doors
        add_box("PortalFrameL", (0.85, 2.0, 7.8), (-3.1, 17.2, 3.9), m_castle_dark, bevel=0.05)
        add_box("PortalFrameR", (0.85, 2.0, 7.8), (3.1, 17.2, 3.9), m_castle_dark, bevel=0.05)
        add_box("PortalArchTop", (7.6, 2.1, 1.3), (0.0, 17.2, 7.8), m_castle_stone, bevel=0.08)
        add_box("PortalKeystone", (1.2, 2.2, 1.5), (0.0, 17.1, 8.35), m_castle_gold, bevel=0.06)
        add_box("PortalInteriorDark", (5.6, 0.4, 7.2), (0.0, 17.65, 3.6), m_castle_dark, bevel=0.0)
        add_box("PortalDoorTiltedL", (2.5, 0.35, 6.6), (-1.65, 16.6, 3.0), m_timber, rot_deg=(0, 0, 16), bevel=0.04)
        add_box("PortalDoorTiltedR", (2.5, 0.35, 6.6), (1.9, 16.9, 2.8), m_timber, rot_deg=(-12, 0, -22), bevel=0.04)
        # Glowing fiery interior plane inside castle doorway
        portal_glow_mat = make_emissive_mat("Mat_CastlePortalGlow", (1.0, 0.46, 0.02), strength=6.2)
        add_box("PortalFireGlow", (4.6, 0.18, 6.2), (0.0, 17.35, 3.2), portal_glow_mat, bevel=0.0)

        # Twin octagonal/cylindrical stone castle towers with battlements & blue conical roofs!
        def add_tower(name, tx, ty, radius=2.55, height=15.2, roof_h=4.6):
            bm = bmesh.new()
            bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=10, radius1=radius, radius2=radius * 0.94, depth=height)
            for v in bm.verts:
                v.co.z += height * 0.5
            me = bpy.data.meshes.new(f"{name}_Shaft")
            bm.to_mesh(me)
            bm.free()
            o = bpy.data.objects.new(f"{name}_Shaft", me)
            scene.collection.objects.link(o)
            o.location = Vector((tx, ty, 0.0))
            me.materials.append(m_castle_stone)
            # Battlement ring
            for k in range(8):
                ang = 2 * math.pi * k / 8
                mx = tx + math.cos(ang) * (radius * 0.88)
                my = ty + math.sin(ang) * (radius * 0.88)
                add_box(f"{name}_Merlon_{k}", (1.05, 0.72, 1.35), (mx, my, height + 0.62), m_castle_stone,
                        rot_deg=(0, 0, math.degrees(ang) + 90), bevel=0.04)
            # Conical roof + gold finial
            bm2 = bmesh.new()
            bmesh.ops.create_cone(bm2, cap_ends=True, cap_tris=False, segments=12, radius1=radius * 1.05, radius2=0.08, depth=roof_h)
            for v in bm2.verts:
                v.co.z += height + 1.15 + roof_h * 0.5
            me2 = bpy.data.meshes.new(f"{name}_Roof")
            bm2.to_mesh(me2)
            bm2.free()
            o2 = bpy.data.objects.new(f"{name}_Roof", me2)
            scene.collection.objects.link(o2)
            o2.location = Vector((tx, ty, 0.0))
            me2.materials.append(m_castle_slate)
            # Gold spire finial
            add_box(f"{name}_Finial", (0.28, 0.28, 1.4), (tx, ty, height + 1.4 + roof_h), m_castle_gold, bevel=0.02)
            # Glowing lancet window slits on tower front
            for wz in (6.2, 10.2):
                add_box(f"{name}_Win_{int(wz)}", (0.65, 0.25, 1.7), (tx, ty - radius * 0.96, wz), portal_glow_mat, bevel=0.0)

        add_tower("CastleTower_L", -10.8, 16.4, radius=2.55, height=14.8, roof_h=4.4)
        add_tower("CastleTower_R", 10.8, 16.6, radius=2.55, height=14.2, roof_h=4.2)

        # Royal crimson/gold hanging banners on castle facade & left tower
        def add_banner(name, pos, w=2.1, h=3.6):
            add_box(f"{name}_Cloth", (w, 0.16, h), pos, m_banner_red, bevel=0.03)
            add_box(f"{name}_GoldTop", (w + 0.24, 0.22, 0.34), (pos[0], pos[1] - 0.03, pos[2] + h * 0.5), m_castle_gold, bevel=0.03)
            # Gold diamond crest emblem
            add_box(f"{name}_Crest", (0.58, 0.18, 0.58), (pos[0], pos[1] - 0.08, pos[2]),
                    m_castle_gold, rot_deg=(0, 45, 0), bevel=0.02)

        add_banner("Banner_WallL", (-6.4, 16.66, 7.6), 2.2, 3.8)
        add_banner("Banner_WallR", (1.4, 16.66, 7.6), 2.2, 3.8)
        add_banner("Banner_TowerL", (-10.8, 13.62, 10.6), 1.8, 3.2)

        # Fallen tumbled stone rubble around smoking breach on right
        for ri, (rx, ry, rz, rsc, rrot) in enumerate([
            (5.0, 13.6, 0.45, 0.95, 18), (6.4, 14.2, 0.55, 1.05, 52),
            (4.2, 14.8, 0.50, 0.85, -24), (7.6, 14.6, 0.48, 0.90, 74),
            (6.0, 15.2, 0.90, 0.80, 30), (8.8, 14.4, 0.50, 0.88, -12),
        ]):
            st = create_stone_chunk(f"CastleRubble_{ri}", scene, m_castle_dark, seed=400 + ri, scale=rsc)
            st.location = Vector((rx, ry, rz))
            st.rotation_euler = Euler((0.3, 0.2, math.radians(rrot)), "XYZ")

        # Massive deep amber-orange fireball (#FF6A00 core + #FFC233 gold rim) erupting through breach!
        fireball = rb.append_object(ASSETS / "vfx.blend", "vfx_fireball", scene)
        fireball.visible_shadow = False
        rb._tint_vfx_object(fireball, (1.0, 0.32, 0.01))
        for mt in fireball.data.materials:
            if mt and mt.node_tree and ("core" in mt.name.lower() or "outer" in mt.name.lower()):
                bs = rb._get_bsdf(mt)
                if bs and "Emission Color" in bs.inputs and "Emission Strength" in bs.inputs:
                    if "core" in mt.name.lower():
                        bs.inputs["Emission Color"].default_value = (*rb.exact_srgb_to_lin((1.0, 0.64, 0.08)), 1.0)
                        bs.inputs["Emission Strength"].default_value = 5.2
                    else:
                        bs.inputs["Emission Color"].default_value = (*rb.exact_srgb_to_lin((1.0, 0.32, 0.00)), 1.0)
                        bs.inputs["Emission Strength"].default_value = 4.4

        fb_gold_mat = make_fresnel_dome_mat("Mat_ExtFireballGoldRim", (1.0, 0.32, 0.00), (1.0, 0.68, 0.10), strength=6.5)
        fb_gold_mat.node_tree.nodes["GlobalFade"].outputs[0].default_value = 0.95
        bpy.ops.mesh.primitive_uv_sphere_add(segments=28, ring_count=16, radius=1.42, location=(5.2, 17.6, 9.6))
        fb_gold = bpy.context.active_object
        fb_gold.name = "ExtFireballGoldRim"
        for poly in fb_gold.data.polygons:
            poly.use_smooth = True
        fb_gold.data.materials.append(fb_gold_mat)
        fb_gold.visible_shadow = False

        # Warm orange fire glow point light behind/at breach
        fl_d = bpy.data.lights.new("ExteriorFireLight", type="POINT")
        fl_d.energy = 7500.0
        fl_d.color = (1.0, 0.42, 0.05)
        fl_d.shadow_soft_size = 2.0
        fl_d.use_shadow = False
        fl_o = bpy.data.objects.new("ExteriorFireLight", fl_d)
        scene.collection.objects.link(fl_o)
        fl_o.location = Vector((4.8, 15.4, 10.2))

        # Deep amber-orange fire wall plumes erupting from breach & doorway roof
        fw_mat = make_firewall_mat("Mat_ExtFireWall")
        ext_plumes = []
        for i, (fpos, rx, ry, rz, sd) in enumerate([
            ((5.2, 18.2, 10.4), 2.8, 1.6, 7.4, 11),
            ((7.4, 18.6, 9.2), 2.1, 1.4, 5.8, 12),
            ((3.4, 18.0, 9.8), 2.2, 1.4, 6.0, 13),
            ((0.0, 17.8, 6.2), 1.7, 1.1, 3.8, 14),
        ]):
            pl = create_flame_plume_mesh(f"ExtFirePlume_{i}", scene, fw_mat, rx, ry, rz, seed=sd)
            pl.location = Vector(fpos)
            ext_plumes.append((pl, fpos, i))

        # Billowing dark-charcoal + grey stylized smoke puffs rising dynamically upward/left!
        src_smoke = rb.append_object(ASSETS / "vfx.blend", "vfx_smoke_puff", scene)
        scene.collection.objects.unlink(src_smoke)
        smoke_mesh = src_smoke.data
        smoke_puffs = []
        smoke_specs = [
            # (start_pos, base_scale, tint_srgb)
            ((5.2, 16.8, 11.2), 2.8, (0.20, 0.18, 0.18)),
            ((3.4, 17.6, 13.4), 3.2, (0.34, 0.31, 0.30)),
            ((1.2, 18.2, 14.8), 3.0, (0.62, 0.58, 0.55)),
            ((7.2, 17.0, 12.8), 2.8, (0.28, 0.25, 0.25)),
            ((-1.8, 17.6, 13.8), 2.6, (0.68, 0.64, 0.61)),
            ((4.8, 17.4, 10.0), 2.4, (0.24, 0.21, 0.20)),
            ((-4.2, 17.2, 12.2), 2.2, (0.74, 0.70, 0.67)),
            ((6.4, 17.8, 15.2), 2.6, (0.46, 0.43, 0.42)),
        ]
        for i, (sp, sbase, sp_tint) in enumerate(smoke_specs):
            so = bpy.data.objects.new(f"ExtSmokePuff_{i}", smoke_mesh)
            scene.collection.objects.link(so)
            rb.set_prop_color(so, sp_tint)
            smoke_puffs.append((so, sp, sbase))

        # Drifting warm amber embers rising over ruins & lawn
        m_ember = make_emissive_mat("Mat_ExtEmber", (1.0, 0.44, 0.03), strength=9.0)
        embers = []
        rng_e = random.Random(2026)
        for i in range(14):
            bm = bmesh.new()
            bmesh.ops.create_uvsphere(bm, u_segments=8, v_segments=6, radius=rng_e.uniform(0.13, 0.22))
            for f in bm.faces:
                f.smooth = True
            me = bpy.data.meshes.new(f"ExtEmber_{i}")
            bm.to_mesh(me)
            bm.free()
            eo = bpy.data.objects.new(f"ExtEmber_{i}", me)
            scene.collection.objects.link(eo)
            eo.visible_shadow = False
            me.materials.append(m_ember)
            embers.append((
                eo,
                (rng_e.uniform(-4.0, 9.5), rng_e.uniform(8.0, 14.0), rng_e.uniform(6.5, 15.0)),
                rng_e.uniform(0.5, 1.2),
            ))

        # Spawn cast
        actors = spawn_cast(scene, mood="day")

        # Dad's burnished GOLD mug held safely outside!
        m_goblet_gold = make_pbr_mat("Mat_ExtBurnishedGold", (0.94, 0.66, 0.12), roughness=0.22, metallic=0.92)
        m_goblet_trim = make_pbr_mat("Mat_ExtBurnishedTrim", (0.72, 0.42, 0.06), roughness=0.26, metallic=0.92)
        dad_mug = create_prop_mug("DadSafeMug", scene, m_goblet_gold, m_goblet_trim, scale=0.94)

        # Dog on lawn near speedster/kid
        dog_obj = rb.append_object(ASSETS / "world.blend", "env_dog", scene)
        dog_obj.location = Vector((-3.1, -0.2, 0.0))
        dog_obj.scale = (0.66, 0.66, 0.66)
        dog_obj.rotation_euler = Euler((0.0, 0.0, math.radians(24.0)), "XYZ")
        rb.set_prop_color(dog_obj, (0.82, 0.56, 0.26))

        # Character staging on sunny lawn in front of stone castle hall facade!
        scn_pos = {
            "speedster": (-5.0, 1.6, 0.0),
            "kid":       (-1.8, 3.8, 0.0),
            "girl":      (0.6, 2.9, 0.0),
            "dad":       (3.2, 4.0, 0.0),
            "grandma":   (6.0, 3.5, 0.0),
        }
        scn_yaw = {
            "speedster": 8.0,
            "kid":       -8.0,
            "girl":      6.0,
            "dad":       -9.0,
            "grandma":   14.0,
        }

        # Unobstructed confident Quicksilver HERO_STAND pose (head, smirk, chest hero_emblem 100% clear!)
        cool_hero = {
            "_base": "hero_stand",
            "Torso": (-3.0, -6.0, 0.0),
            "Head": (-4.0, 6.0, 2.0),
            "Arm.L": (10.0, 0.0, -8.0),
            "Arm.R": (-22.0, 6.0, 8.0),
            "Leg.L": (-8.0, 0.0, 0.0),
            "Leg.R": (8.0, 0.0, 0.0),
        }
        cool_hero_alt = {
            "_base": "hero_stand",
            "Torso": (-2.0, -4.0, 0.0),
            "Head": (-2.0, 2.0, 0.0),
            "Arm.L": (6.0, 0.0, -14.0),
            "Arm.R": (-14.0, 4.0, 14.0),
            "Leg.L": (-6.0, 0.0, 0.0),
            "Leg.R": (10.0, 0.0, 0.0),
        }

        # Faces & poses for Scene 2 (b=1..48 -> f=252..299; f258=b7, f288=b37)
        s2_faces = {
            "speedster": [(1, "smirk")],
            "kid":       [(1, "blink"), (10, "shocked"), (22, "blink"), (34, "grin")],
            "girl":      [(1, "worried"), (14, "shocked"), (28, "worried"), (38, "smile")],
            "dad":       [(1, "shocked"), (10, "worried"), (22, "blink"), (32, "worried")],
            "grandma":   [(1, "shocked"), (9, "smile")],
        }
        s2_poses = {
            "speedster": [(1, cool_hero), (34, cool_hero_alt)],
            "kid":       [(1, "idle"), (34, "jump_joy")],
            "girl":      [(1, "idle")],
            "dad":       [(1, "shock"), (12, "shock"), (20, "idle")],
            "grandma":   [(1, "shock"), (9, "shock"), (17, "idle"), (28, {"_base": "idle", "Torso": (-4, -6, 0), "Head": (-4, -8, 0)})],
        }

        # Place static locations and yaws
        for cid, actor in actors.items():
            arm = actor["arm"]
            arm.location = Vector(scn_pos[cid])
            arm.rotation_euler = Euler((0.0, 0.0, math.radians(scn_yaw[cid])), "XYZ")
            arm.keyframe_insert(data_path="location", frame=1)
            arm.keyframe_insert(data_path="rotation_euler", frame=1)
            arm.keyframe_insert(data_path="location", frame=48)
            arm.keyframe_insert(data_path="rotation_euler", frame=48)
            if actor["face"] and actor["face"].data.materials:
                fm = actor["face"].data.materials[0]
                bs = fm.node_tree.nodes.get("FaceBSDF") or rb._get_bsdf(fm)
                if bs and "Emission Strength" in bs.inputs:
                    bs.inputs["Emission Strength"].default_value = 0.34 if cid == "speedster" else 0.24

        # Camera setup
        cam_data = bpy.data.cameras.new("MainCam")
        cam_data.dof.use_dof = True
        cam = bpy.data.objects.new("MainCam", cam_data)
        scene.collection.objects.link(cam)
        scene.camera = cam

        last_p = {}
        last_f = {}

        for b in range(1, 49):
            # Dynamic camera: Wide lawn establishing (b=1..8, f258=b7) -> smooth push-in to TIGHT MEDIUM on speedster (b=8..48, f288=b37)!
            if b <= 8:
                cu = smootherstep((b - 1) / 7.0)
                cpos = lerp3((0.2, -23.2, 5.25), (0.0, -22.6, 5.15), cu)
                clook = lerp3((0.0, 4.2, 4.5), (-0.2, 4.2, 4.45), cu)
                clens = 32.0
            elif b <= 40:
                cu = ease_in_out((b - 8) / 32.0)
                cpos = lerp3((0.0, -22.6, 5.15), (-4.1, -11.9, 4.85), cu)
                clook = lerp3((-0.2, 4.2, 4.45), (-5.0, 1.6, 3.65), cu)
                clens = lerp(32.0, 36.0, cu)
            else:
                cu = smootherstep((b - 40) / 8.0)
                cpos = lerp3((-4.1, -11.9, 4.85), (-4.2, -11.4, 4.80), cu)
                clook = lerp3((-5.0, 1.6, 3.65), (-5.0, 1.6, 3.70), cu)
                clens = lerp(36.0, 37.0, cu)

            cam.location = Vector(cpos)
            d = Vector(clook) - Vector(cpos)
            cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
            cam.data.lens = float(clens)
            cam.data.dof.use_dof = True
            cam.data.dof.focus_distance = max(1.0, d.length)
            cam.data.dof.aperture_fstop = 6.3
            cam.keyframe_insert("location", frame=b)
            cam.keyframe_insert("rotation_euler", frame=b)
            cam.data.keyframe_insert("lens", frame=b)
            cam.data.dof.keyframe_insert("focus_distance", frame=b)
            cam.data.dof.keyframe_insert("aperture_fstop", frame=b)

            # Rich deep amber-orange fireball + gold rim swell through breach
            fb_s = 2.8 + 0.85 * (b / 48.0) + 0.14 * math.sin(b * 0.45)
            fb_loc = Vector((5.2, 17.6, 9.8 + 0.45 * (b / 48.0)))
            fireball.location = fb_loc
            fireball.scale = (fb_s, fb_s, fb_s * 1.08)
            fireball.rotation_euler = Euler((0.0, 0.0, b * 0.07), "XYZ")
            fireball.keyframe_insert("location", frame=b)
            fireball.keyframe_insert("scale", frame=b)
            fireball.keyframe_insert("rotation_euler", frame=b)
            fb_gold.location = fb_loc
            fb_gold.scale = (fb_s * 0.96, fb_s * 0.96, fb_s * 0.96 * 1.06)
            fb_gold.keyframe_insert("location", frame=b)
            fb_gold.keyframe_insert("scale", frame=b)

            fl_d.energy = 7500.0 + 950.0 * math.sin(b * 0.55)
            fl_d.keyframe_insert("energy", frame=b)

            key_node_val(fw_mat, "GlobalFade", 0.92 + 0.08 * math.sin(b * 0.42), b)
            for pl, fpos, idx in ext_plumes:
                sc = 1.10 + 0.30 * (b / 48.0) + 0.06 * math.sin(b * 0.42 + idx)
                pl.location = Vector((fpos[0] - 0.45 * (b / 48.0), fpos[1], fpos[2] + 0.45 * (b / 48.0)))
                pl.scale = (sc, sc, sc * 1.10)
                pl.keyframe_insert("location", frame=b)
                pl.keyframe_insert("scale", frame=b)

            # Billowing smoke puffs rise clearly upward & drift left expanding strongly
            for si, (so, sp, sbase) in enumerate(smoke_puffs):
                u_b = b / 48.0
                sc = sbase * (1.0 + 0.42 * u_b + 0.06 * math.sin(b * 0.38 + si * 1.4))
                so.location = Vector((
                    sp[0] - 1.35 * u_b + 0.14 * math.sin(b * 0.28 + si),
                    sp[1] + 0.25 * math.sin(b * 0.22 + si * 0.7),
                    sp[2] + 2.25 * u_b,
                ))
                so.scale = (sc, sc, sc)
                so.rotation_euler = Euler((0.0, 0.0, b * 0.055 + si), "XYZ")
                so.keyframe_insert("location", frame=b)
                so.keyframe_insert("scale", frame=b)
                so.keyframe_insert("rotation_euler", frame=b)

            for eo, epos, espd in embers:
                u_b = b / 48.0
                eo.location = Vector((
                    epos[0] - 1.5 * u_b * espd + 0.15 * math.sin(b * 0.31 + epos[0]),
                    epos[1],
                    epos[2] + 2.2 * u_b * espd,
                ))
                eo.keyframe_insert("location", frame=b)

            # Speedster alive subtle breathing/wind sway
            spd_arm = actors["speedster"]["arm"]
            breath = 0.5 * math.sin(b * 0.24)
            spd_arm.rotation_euler = Euler((0.0, math.radians(-0.8 + breath * 0.4), math.radians(scn_yaw["speedster"] + breath * 0.3)), "XYZ")
            spd_arm.keyframe_insert("rotation_euler", frame=b)

            # Dad's burnished gold mug held safely in right hand near chest (gentle worried wobble)
            dad_pos = Vector(scn_pos["dad"])
            mag = 0.92
            mug_loc = dad_pos + Vector((-0.82, -0.62, 2.66 + 0.06 * math.sin(b * 0.32)))
            dad_mug.location = mug_loc
            dad_mug.rotation_euler = Euler((math.radians(6 * math.sin(b * 0.25)), 0.0, math.radians(-14 + 4 * math.sin(b * 0.28))), "XYZ")
            dad_mug.scale = (mag, mag, mag)
            dad_mug.keyframe_insert("location", frame=b)
            dad_mug.keyframe_insert("rotation_euler", frame=b)
            dad_mug.keyframe_insert("scale", frame=b)

            # Dog playful bounce near speedster/kid
            hop = 0.36 * abs(math.sin((b - 1) * 0.22 + 0.6))
            dog_obj.location = Vector((-3.0 + 0.15 * math.sin((b - 1) * 0.15), -0.2, hop))
            dog_obj.rotation_euler = Euler((math.radians(5 * math.sin((b - 1) * 0.22)), 0.0, math.radians(24.0)), "XYZ")
            dog_obj.keyframe_insert("location", frame=b)
            dog_obj.keyframe_insert("rotation_euler", frame=b)

            # Faces & poses
            for cid, sched in s2_faces.items():
                cur_f = sched[0][1]
                for pf, pv in sched:
                    if b >= pf:
                        cur_f = pv
                if last_f.get(cid) != cur_f:
                    set_char_face(actors[cid], cur_f)
                    last_f[cid] = cur_f
            for cid, sched in s2_poses.items():
                cur_p = sched[0][1]
                for pf, pv in sched:
                    if b >= pf:
                        cur_p = pv
                if last_p.get(cid) != cur_p:
                    set_char_pose(actors[cid], cur_p, b, auto_ground=True)
                    last_p[cid] = cur_p

        # Extra sunny warm-golden face fills so all faces pop warm & crisp (especially speedster at f288!)
        fd = bpy.data.lights.new("DayFaceKick", type="AREA")
        fd.energy = 1050.0
        fd.color = (1.0, 0.92, 0.76)
        fd.size = 10.0
        fd.use_shadow = False
        fo = bpy.data.objects.new("DayFaceKick", fd)
        scene.collection.objects.link(fo)
        fo.location = Vector((0.6, -12.0, 6.2))
        dd = Vector((1.0, 3.5, 4.2)) - fo.location
        fo.rotation_euler = dd.to_track_quat("-Z", "Y").to_euler()

        # Dedicated warm golden sun fill for speedster's face & silver hair at f258/f288!
        fsd = bpy.data.lights.new("SunFaceGoldSpeedster", type="AREA")
        fsd.energy = 1750.0
        fsd.color = (1.0, 0.86, 0.56)
        fsd.size = 5.5
        fsd.use_shadow = False
        fso = bpy.data.objects.new("SunFaceGoldSpeedster", fsd)
        scene.collection.objects.link(fso)
        fso.location = Vector((-2.0, -4.8, 5.8))
        fdd = Vector((-5.0, 1.6, 4.35)) - fso.location
        fso.rotation_euler = fdd.to_track_quat("-Z", "Y").to_euler()

        try:
            for action in bpy.data.actions:
                fcurves = []
                if hasattr(action, "fcurves") and action.fcurves:
                    fcurves = list(action.fcurves)
                elif hasattr(action, "layers"):
                    for lay in action.layers:
                        for strip in lay.strips:
                            for cbag in getattr(strip, "channelbags", []):
                                fcurves.extend(list(cbag.fcurves))
                for fc in fcurves:
                    for kp in fc.keyframe_points:
                        kp.interpolation = "LINEAR"
        except Exception:
            pass

        return scene, cam, actors

    # ===========================================================================
    # BLENDER RENDER ENTRYPOINT
    # ===========================================================================
    def _project_actor_bounds(scene, cam, arm, extra_z=None):
        """Return dict with visible flag and exact 2D pixel bbox (x0,y0,x1,y1) using world_to_camera_view."""
        from bpy_extras.object_utils import world_to_camera_view
        sc = max(float(abs(arm.scale.x)), float(abs(arm.scale.y)), float(abs(arm.scale.z)))
        if sc < 0.05:
            return {"visible": False, "hidden": True, "bbox": None, "head_px": None, "scale": sc}
        mw = arm.matrix_world
        hmax = 5.24 if extra_z is None else extra_z
        local_pts = [
            (0.0, 0.0, hmax * 0.96),    # head top
            (0.0, 0.0, hmax * 0.84),    # head center
            (0.0, 0.0, hmax * 0.56),    # torso
            (-0.85, 0.0, 0.08),         # foot L
            (0.85, 0.0, 0.08),          # foot R
            (-1.45, 0.0, hmax * 0.62),  # arm L
            (1.45, 0.0, hmax * 0.62),   # arm R
        ]
        xs, ys = [], []
        head_px = None
        in_front = 0
        for i, lp in enumerate(local_pts):
            wp = mw @ Vector(lp)
            ndc = world_to_camera_view(scene, cam, wp)
            if ndc.z > 0.1:
                in_front += 1
                px = float(ndc.x) * WIDTH
                py = (1.0 - float(ndc.y)) * HEIGHT
                xs.append(px)
                ys.append(py)
                if i == 1:
                    head_px = [round(px, 1), round(py, 1)]
        if in_front < 4 or not xs:
            return {"visible": False, "hidden": False, "bbox": None, "head_px": None, "scale": round(sc, 3)}
        bbox = [round(min(xs), 1), round(min(ys), 1), round(max(xs), 1), round(max(ys), 1)]
        cx = 0.5 * (bbox[0] + bbox[2])
        cy = 0.5 * (bbox[1] + bbox[3])
        inside_any = (-60 <= cx <= WIDTH + 60) and (-60 <= cy <= HEIGHT + 60)
        fully_inside = (bbox[0] >= -2.0 and bbox[1] >= -2.0 and bbox[2] <= WIDTH + 2.0 and bbox[3] <= HEIGHT + 2.0)
        return {
            "visible": bool(inside_any),
            "hidden": False,
            "fully_inside": bool(fully_inside),
            "bbox": bbox,
            "head_px": head_px,
            "height_frac": round((bbox[3] - bbox[1]) / float(HEIGHT), 3),
            "scale": round(sc, 3),
        }

    def _project_obj_bounds(scene, cam, obj):
        from bpy_extras.object_utils import world_to_camera_view
        sc = max(float(abs(obj.scale.x)), float(abs(obj.scale.y)), float(abs(obj.scale.z)))
        if sc < 0.05:
            return {"visible": False, "hidden": True, "bbox": None, "scale": sc}
        mw = obj.matrix_world
        local_pts = [
            (-0.7, -1.55, 0.1), (0.7, -1.55, 0.1), (-0.7, 1.55, 0.1), (0.7, 1.55, 0.1),
            (-0.7, 0.0, 2.0), (0.7, 0.0, 2.0), (0.0, 0.0, 1.0),
        ]
        xs, ys = [], []
        in_front = 0
        for lp in local_pts:
            ndc = world_to_camera_view(scene, cam, mw @ Vector(lp))
            if ndc.z > 0.1:
                in_front += 1
                xs.append(float(ndc.x) * WIDTH)
                ys.append((1.0 - float(ndc.y)) * HEIGHT)
        if in_front < 4 or not xs:
            return {"visible": False, "hidden": False, "bbox": None, "scale": round(sc, 3)}
        bbox = [round(min(xs), 1), round(min(ys), 1), round(max(xs), 1), round(max(ys), 1)]
        fully_inside = (bbox[0] >= -2.0 and bbox[1] >= -2.0 and bbox[2] <= WIDTH + 2.0 and bbox[3] <= HEIGHT + 2.0)
        cx, cy = 0.5 * (bbox[0] + bbox[2]), 0.5 * (bbox[1] + bbox[3])
        inside_any = (-60 <= cx <= WIDTH + 60) and (-60 <= cy <= HEIGHT + 60)
        return {"visible": bool(inside_any), "hidden": False, "fully_inside": bool(fully_inside), "bbox": bbox, "scale": round(sc, 3)}

    def _project_head_bbox(scene, cam, arm, head_z=4.62):
        """Project 8 corners of character head region to exact 2D pixel AABB [x0,y0,x1,y1]."""
        from bpy_extras.object_utils import world_to_camera_view
        mw = arm.matrix_world
        sc = float(abs(arm.scale.x))
        if sc < 0.05:
            return None
        xs, ys = [], []
        for sx in (-0.58, 0.58):
            for sy in (-0.62, 0.48):
                for sz in (head_z - 0.54, head_z + 0.58):
                    ndc = world_to_camera_view(scene, cam, mw @ Vector((sx, sy, sz)))
                    if ndc.z > 0.1:
                        xs.append(float(ndc.x) * WIDTH)
                        ys.append((1.0 - float(ndc.y)) * HEIGHT)
        if len(xs) < 4:
            return None
        return [round(min(xs), 1), round(min(ys), 1), round(max(xs), 1), round(max(ys), 1)]

    def _project_mesh_bbox(scene, cam, obj):
        """Project 8 corners of object's bound_box to exact 2D pixel AABB [x0,y0,x1,y1]."""
        from bpy_extras.object_utils import world_to_camera_view
        if obj is None or obj.scale.x < 0.05:
            return None
        mw = obj.matrix_world
        xs, ys = [], []
        for corner in obj.bound_box:
            ndc = world_to_camera_view(scene, cam, mw @ Vector(corner))
            if ndc.z > 0.1:
                xs.append(float(ndc.x) * WIDTH)
                ys.append((1.0 - float(ndc.y)) * HEIGHT)
        if len(xs) < 4:
            return None
        return [round(min(xs), 1), round(min(ys), 1), round(max(xs), 1), round(max(ys), 1)]

    def _aabb_overlap(a, b, margin=0.0):
        if a is None or b is None:
            return False
        return not (a[2] <= b[0] + margin or a[0] >= b[2] - margin or a[3] <= b[1] + margin or a[1] >= b[3] - margin)

    def run_programmatic_gate(phase: str, scene, cam, actors, dog_obj, check_dir: pathlib.Path):
        """Mandatory programmatic screen-bounds + head-bbox chair-occlusion gate; accumulates into gate_report.json."""
        gate_path = check_dir / "gate_report.json"
        if phase == "scene1" or not gate_path.exists():
            report = {"scene1": {}, "scene2": {}, "failures": []}
        else:
            report = json.loads(gate_path.read_text(encoding="utf-8"))

        def rec(frame_key, subject, info, need_inside=False, need_hidden=False):
            report[phase][frame_key][subject] = info
            if need_inside and not (info.get("visible") and info.get("fully_inside")):
                report["failures"].append(f"{frame_key}:{subject} NOT fully inside frame -> {info}")
            if need_hidden and info.get("visible"):
                report["failures"].append(f"{frame_key}:{subject} SHOULD BE HIDDEN/OUT but visible -> {info}")

        chair_names = (
            "Debris_Chair_Save1", "Debris_Chair_DepthCorner", "Debris_Chair_High",
            "Debris_Chair_Mid", "Debris_Chair_GirlThreat",
        )

        if phase == "scene1":
            for f in (88, 128, 168, 208, 228, 238):
                scene.frame_set(bf(f))
                bpy.context.view_layer.update()
                fk = f"f{f:03d}"
                report["scene1"][fk] = {}
                if f == 88:
                    sp_i = _project_actor_bounds(scene, cam, actors["speedster"]["arm"])
                    dg_i = _project_obj_bounds(scene, cam, dog_obj)
                    gl_i = _project_actor_bounds(scene, cam, actors["girl"]["arm"])
                    rec(fk, "speedster", sp_i, need_inside=True)
                    rec(fk, "dog", dg_i, need_inside=True)
                    rec(fk, "girl", gl_i, need_inside=False)
                    # Chair-occlusion check vs speedster head, dog, girl head
                    targets = {
                        "speedster_head": _project_head_bbox(scene, cam, actors["speedster"]["arm"]),
                        "dog_bbox": dg_i.get("bbox"),
                        "girl_head": _project_head_bbox(scene, cam, actors["girl"]["arm"]),
                    }
                    ch_rects = {}
                    for cn in chair_names:
                        ob = scene.objects.get(cn)
                        if ob is not None and ob.scale.x > 0.05:
                            cr = _project_mesh_bbox(scene, cam, ob)
                            ch_rects[cn] = cr
                            for tn, tr in targets.items():
                                if _aabb_overlap(cr, tr, margin=6.0):
                                    report["failures"].append(f"f088: chair {cn} bbox {cr} overlaps {tn} {tr}")
                    report["scene1"][fk]["chair_bboxes"] = ch_rects
                elif f == 128:
                    sp_i = _project_actor_bounds(scene, cam, actors["speedster"]["arm"])
                    ki_i = _project_actor_bounds(scene, cam, actors["kid"]["arm"], extra_z=5.24 * 0.74)
                    gl_i = _project_actor_bounds(scene, cam, actors["girl"]["arm"])
                    rec(fk, "speedster", sp_i, need_inside=True)
                    rec(fk, "kid", ki_i, need_inside=True)
                    rec(fk, "girl", gl_i, need_inside=False)
                    if sp_i.get("head_px") and ki_i.get("head_px"):
                        sep = abs(sp_i["head_px"][0] - ki_i["head_px"][0])
                        report["scene1"][fk]["speedster_kid_head_x_sep_px"] = round(sep, 1)
                        if sep < 120.0:
                            report["failures"].append(f"f128: speedster & kid heads too close/overlapping horizontally ({sep:.1f}px < 120px)")
                    targets = {
                        "speedster_head": _project_head_bbox(scene, cam, actors["speedster"]["arm"]),
                        "kid_head": _project_head_bbox(scene, cam, actors["kid"]["arm"], head_z=4.62 * 1.14 * 0.74),
                        "kid_bbox": ki_i.get("bbox"),
                        "girl_head": _project_head_bbox(scene, cam, actors["girl"]["arm"]),
                    }
                    ch_rects = {}
                    for cn in chair_names:
                        ob = scene.objects.get(cn)
                        if ob is not None and ob.scale.x > 0.05:
                            cr = _project_mesh_bbox(scene, cam, ob)
                            ch_rects[cn] = cr
                            for tn, tr in targets.items():
                                if _aabb_overlap(cr, tr, margin=6.0):
                                    report["failures"].append(f"f128: chair {cn} bbox {cr} overlaps {tn} {tr}")
                    report["scene1"][fk]["chair_bboxes"] = ch_rects
                elif f == 168:
                    sp_i = _project_actor_bounds(scene, cam, actors["speedster"]["arm"])
                    gi_i = _project_actor_bounds(scene, cam, actors["girl"]["arm"], extra_z=5.24 * 0.94)
                    rec(fk, "speedster", sp_i, need_inside=True)
                    rec(fk, "girl", gi_i, need_inside=True)
                    sp_hd = _project_head_bbox(scene, cam, actors["speedster"]["arm"])
                    gi_hd = _project_head_bbox(scene, cam, actors["girl"]["arm"], head_z=4.62 * 1.03 * 0.94)
                    ch = scene.objects.get("Debris_Chair_GirlThreat")
                    cg_rect = _project_mesh_bbox(scene, cam, ch)
                    ch_info = {
                        "visible": cg_rect is not None,
                        "fully_inside": (cg_rect is not None and cg_rect[0] >= 0 and cg_rect[1] >= 0 and cg_rect[2] <= WIDTH and cg_rect[3] <= HEIGHT),
                        "bbox": cg_rect,
                    }
                    rec(fk, "chair_girl", ch_info, need_inside=True)
                    ch_rects = {}
                    for cn in chair_names:
                        ob = scene.objects.get(cn)
                        if ob is not None and ob.scale.x > 0.05:
                            cr = _project_mesh_bbox(scene, cam, ob)
                            ch_rects[cn] = cr
                            for tn, tr in (("speedster_head", sp_hd), ("girl_head", gi_hd)):
                                if _aabb_overlap(cr, tr, margin=8.0):
                                    report["failures"].append(f"f168: chair {cn} bbox {cr} overlaps {tn} {tr}")
                    report["scene1"][fk]["chair_bboxes"] = ch_rects
                    report["scene1"][fk]["speedster_head_bbox"] = sp_hd
                    report["scene1"][fk]["girl_head_bbox"] = gi_hd
                    if sp_i.get("bbox") and gi_i.get("bbox"):
                        sep = abs((sp_i["bbox"][0] + sp_i["bbox"][2]) * 0.5 - (gi_i["bbox"][0] + gi_i["bbox"][2]) * 0.5)
                        report["scene1"][fk]["speedster_girl_x_sep_px"] = round(sep, 1)
                        if sep < 150.0:
                            report["failures"].append(f"{fk}: speedster & girl too close horizontally ({sep:.1f}px < 150px)")
                elif f == 208:
                    sp_i = _project_actor_bounds(scene, cam, actors["speedster"]["arm"])
                    da_i = _project_actor_bounds(scene, cam, actors["dad"]["arm"], extra_z=5.24 * 1.08)
                    gr_i = _project_actor_bounds(scene, cam, actors["grandma"]["arm"], extra_z=5.24 * 0.90)
                    rec(fk, "speedster", sp_i, need_inside=True)
                    rec(fk, "dad", da_i, need_inside=True)
                    rec(fk, "grandma", gr_i, need_inside=True)
                    rec(fk, "girl", _project_actor_bounds(scene, cam, actors["girl"]["arm"]), need_hidden=True)
                    rec(fk, "kid", _project_actor_bounds(scene, cam, actors["kid"]["arm"]), need_hidden=True)
                    rec(fk, "dog", _project_obj_bounds(scene, cam, dog_obj), need_hidden=True)
                    if sp_i.get("head_px") and da_i.get("head_px") and gr_i.get("head_px"):
                        xs_sp, xs_da, xs_gr = sp_i["head_px"][0], da_i["head_px"][0], gr_i["head_px"][0]
                        if abs(xs_sp - xs_da) < 110.0:
                            report["failures"].append(f"{fk}: speedster & dad too close horizontally ({abs(xs_sp - xs_da):.1f}px < 110px)")
                        if abs(xs_da - xs_gr) < 110.0:
                            report["failures"].append(f"{fk}: dad & grandma too close horizontally ({abs(xs_da - xs_gr):.1f}px < 110px)")
                elif f in (228, 238):
                    for cid, actor in actors.items():
                        rec(fk, cid, _project_actor_bounds(scene, cam, actor["arm"]), need_hidden=True)
                    rec(fk, "dog", _project_obj_bounds(scene, cam, dog_obj), need_hidden=True)
        else:
            for f in (258, 288):
                scene.frame_set(f - 251)
                bpy.context.view_layer.update()
                fk = f"f{f:03d}"
                report["scene2"][fk] = {}
                sp2 = _project_actor_bounds(scene, cam, actors["speedster"]["arm"])
                rec(fk, "speedster", sp2, need_inside=True)
                if f == 288:
                    if sp2.get("height_frac", 0.0) < 0.30:
                        report["failures"].append(f"{fk}: speedster too small for tight medium punchline (height_frac={sp2.get('height_frac')} < 0.30)")

        gate_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
        print(f"[GATE REPORT {phase}]", json.dumps(report, indent=2))
        if report["failures"]:
            raise RuntimeError("PROGRAMMATIC GATE FAILED:\n" + "\n".join(report["failures"]))
        if phase == "scene2":
            print("[GATE] ALL SCREEN-BOUNDS CHECKS PASSED!")

    def render_blender_mode(mode: str, raw_dir: pathlib.Path, samples: int, width: int, height: int):
        global WIDTH, HEIGHT
        WIDTH, HEIGHT = int(width), int(height)
        raw_dir.mkdir(parents=True, exist_ok=True)
        timing_path = raw_dir / f"timing_{mode}.json"

        t0 = time.perf_counter()
        if mode == "preview":
            # Render 12 key beats into raw_dir/preview_XXXX.jpg
            beats_s1 = [f for f in PREVIEW_BEATS if f < 252]
            beats_s2 = [f for f in PREVIEW_BEATS if f >= 252]

            s1_frames_times = []
            scene, cam, actors1, dog1 = build_scene1(samples=samples)
            run_programmatic_gate("scene1", scene, cam, actors1, dog1, raw_dir)

            scene.render.image_settings.file_format = "JPEG"
            scene.render.image_settings.quality = 95
            for f in beats_s1:
                scene.frame_set(bf(f))
                out_p = raw_dir / f"preview_{f:04d}.jpg"
                scene.render.filepath = str(out_p)
                ft0 = time.perf_counter()
                bpy.ops.render.render(write_still=True)
                s1_frames_times.append(time.perf_counter() - ft0)
                print(f"[PREVIEW S1] f={f:04d} ({time.perf_counter() - ft0:.2f}s)")

            s2_frames_times = []
            scene2, cam2, actors2 = build_scene2(samples=samples)
            run_programmatic_gate("scene2", scene2, cam2, actors2, None, raw_dir)
            scene2.render.image_settings.file_format = "JPEG"
            scene2.render.image_settings.quality = 95
            for f in beats_s2:
                b = f - 251
                scene2.frame_set(b)
                out_p = raw_dir / f"preview_{f:04d}.jpg"
                scene2.render.filepath = str(out_p)
                ft0 = time.perf_counter()
                bpy.ops.render.render(write_still=True)
                s2_frames_times.append(time.perf_counter() - ft0)
                print(f"[PREVIEW S2] f={f:04d} ({time.perf_counter() - ft0:.2f}s)")

            total_t = time.perf_counter() - t0
            meta = {
                "mode": "preview",
                "resolution": [WIDTH, HEIGHT],
                "fps": FPS,
                "samples": samples,
                "beats": PREVIEW_BEATS,
                "scene1_sec": round(sum(s1_frames_times), 3),
                "scene2_sec": round(sum(s2_frames_times), 3),
                "avg_sec_per_frame_s1": round(sum(s1_frames_times) / max(1, len(s1_frames_times)), 3),
                "avg_sec_per_frame_s2": round(sum(s2_frames_times) / max(1, len(s2_frames_times)), 3),
                "wall_sec": round(total_t, 3),
            }
            timing_path.write_text(json.dumps(meta, indent=2), encoding="utf-8")
            print(f"[PREVIEW DONE] {json.dumps(meta)}")

        elif mode == "scene1":
            scene, _cam, _actors1, _dog1 = build_scene1(samples=samples)
            scene.render.image_settings.file_format = "JPEG"
            scene.render.image_settings.quality = 95
            scene.frame_start = 1
            scene.frame_end = SCENE1_FRAMES
            # Render frame-by-frame to collect accurate wall-clock timing & allow quick resume
            frame_times = []
            for b in range(1, SCENE1_FRAMES + 1):
                out_p = raw_dir / f"{b - 1:04d}.jpg"  # f = 0..251
                if out_p.exists() and out_p.stat().st_size > 1000:
                    continue
                scene.frame_set(b)
                scene.render.filepath = str(out_p)
                ft0 = time.perf_counter()
                bpy.ops.render.render(write_still=True)
                dt = time.perf_counter() - ft0
                frame_times.append(dt)
                if b == 1 or b % 20 == 0 or b == SCENE1_FRAMES:
                    print(f"[S1] f={b - 1:03d}/{SCENE1_FRAMES - 1} ({dt:.2f}s)", flush=True)

            total_t = time.perf_counter() - t0
            meta = {
                "scene": "Hall_Blast_BulletTime",
                "frames_rendered_this_run": len(frame_times),
                "total_frames": SCENE1_FRAMES,
                "render_wall_sec_this_run": round(sum(frame_times), 3),
                "total_wall_sec": round(total_t, 3),
                "avg_sec_per_frame": round(sum(frame_times) / max(1, len(frame_times)), 3),
                "resolution": [WIDTH, HEIGHT],
                "fps": FPS,
                "samples": samples,
            }
            timing_path.write_text(json.dumps(meta, indent=2), encoding="utf-8")
            print(f"[S1 DONE] {json.dumps(meta)}")

        elif mode == "scene2":
            scene, _cam, _actors2 = build_scene2(samples=samples)
            scene.render.image_settings.file_format = "JPEG"
            scene.render.image_settings.quality = 95
            scene.frame_start = 1
            scene.frame_end = SCENE2_FRAMES
            frame_times = []
            for b in range(1, SCENE2_FRAMES + 1):
                f_spec = 251 + b  # 252..299
                out_p = raw_dir / f"{f_spec:04d}.jpg"
                if out_p.exists() and out_p.stat().st_size > 1000:
                    continue
                scene.frame_set(b)
                scene.render.filepath = str(out_p)
                ft0 = time.perf_counter()
                bpy.ops.render.render(write_still=True)
                dt = time.perf_counter() - ft0
                frame_times.append(dt)
                if b == 1 or b % 10 == 0 or b == SCENE2_FRAMES:
                    print(f"[S2] f={f_spec:03d} ({dt:.2f}s)", flush=True)

            total_t = time.perf_counter() - t0
            meta = {
                "scene": "Outside_Payoff",
                "frames_rendered_this_run": len(frame_times),
                "total_frames": SCENE2_FRAMES,
                "render_wall_sec_this_run": round(sum(frame_times), 3),
                "total_wall_sec": round(total_t, 3),
                "avg_sec_per_frame": round(sum(frame_times) / max(1, len(frame_times)), 3),
                "resolution": [WIDTH, HEIGHT],
                "fps": FPS,
                "samples": samples,
            }
            timing_path.write_text(json.dumps(meta, indent=2), encoding="utf-8")
            print(f"[S2 DONE] {json.dumps(meta)}")
        else:
            raise ValueError(f"Unknown Blender mode: {mode}")


# ===========================================================================
# HOST-PYTHON HUD COMPOSITING, SHEET BUILDER & ENCODE PIPELINE
# ===========================================================================
def _load_overlays_module():
    if str(ROOT / "tools") not in sys.path:
        sys.path.insert(0, str(ROOT / "tools"))
    import overlays as ov  # type: ignore
    return ov


def _apply_hud_to_frame(src_path: pathlib.Path, f: int, ov, speedlines_cache: dict):
    """Apply Wonderhop x N.SEKAI crisp 16:9 HUD overlays at spec frame f (0..299)."""
    import numpy as np
    from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter

    w, h = WIDTH, HEIGHT
    base = Image.open(src_path).convert("RGB")
    if base.size != (w, h):
        base = base.resize((w, h), Image.LANCZOS)

    # ---------------------------------------------------------------
    # 1. Camera impact micro-shake / crisp 2-frame snap flashes
    # ---------------------------------------------------------------
    if 42 <= f <= 49:
        # Subtle post micro-shake + orange peak glow at f=44..45
        dx = int(round(7.0 * (1.0 - (f - 42) / 8.0) * math.sin(f * 7.1)))
        dy = int(round(5.0 * (1.0 - (f - 42) / 8.0) * math.cos(f * 5.7)))
        crop = base.crop((dx, dy, dx + w, dy + h)) if (dx or dy) else base
        base = crop
        if f in (44, 45):
            # Deeper amber-orange flash peak f=45 (readable warm amber, less salmon)
            arr = np.asarray(base, dtype=np.float32)
            tint = np.array([255.0, 112.0, 14.0], dtype=np.float32)
            alpha = 0.26 if f == 44 else 0.34
            arr = arr * (1.0 - alpha) + (arr * 0.35 + tint * 0.65) * alpha
            base = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB")

    if f in (234, 235):
        # 2-frame warm snap flash on Time Resume (~40% readable edges!)
        arr = np.asarray(base, dtype=np.float32)
        tint = np.array([255.0, 218.0, 160.0], dtype=np.float32) if f == 234 else np.array([255.0, 175.0, 80.0], dtype=np.float32)
        alpha = 0.44 if f == 234 else 0.28
        arr = arr * (1.0 - alpha) + tint * alpha
        base = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB")

    if f in (54, 55):
        # Crisp 2-frame cyan-white snap flash (readable contrast edges, NOT blind wash!)
        arr = np.asarray(base, dtype=np.float32)
        tint = np.array([218.0, 248.0, 255.0], dtype=np.float32) if f == 54 else np.array([175.0, 238.0, 255.0], dtype=np.float32)
        alpha = 0.42 if f == 54 else 0.24
        arr = arr * (1.0 - alpha) + tint * alpha
        base = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB")

    if 234 <= f <= 247:
        # Punchy resume camera shake
        t = (f - 234) / 13.0
        env = (1.0 - t) ** 1.7
        dx = int(round(16.0 * env * math.sin(f * 6.7 + 0.5)))
        dy = int(round(11.0 * env * math.cos(f * 8.3)))
        if dx or dy:
            canvas = Image.new("RGB", (w, h), (18, 12, 10))
            canvas.paste(base, (dx, dy))
            base = canvas

    base_rgba = base.convert("RGBA")
    overlay_layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))

    # ---------------------------------------------------------------
    # 2. Beat 1 (f=0..41): Top-left chapter_tag "CASTLE HALL | 00.00s"
    # ---------------------------------------------------------------
    if 0 <= f <= 41:
        rel = f
        out_u = clamp01((f - 35) / 6.0)
        # Build crisp Wonderhop dark-slate / gold chapter card at 2x
        cw2, ch2 = 1120, 146
        card2 = ov._card_layer_2x(
            cw2, ch2, ov.INK_SURFACE, border=ov.INK_OUTLINE, bevel=None,
            radius2=ov.RADIUS * 2, border_w2=ov.BORDER_W * 2, bevel_h2=0,
            shadow_y2=ov.HARD_SHADOW_Y * 2,
        )
        # Gold bottom lip
        lip_h2 = 12
        b2 = ov.BORDER_W * 2
        inner_mask = Image.new("L", (cw2, ch2), 0)
        ImageDraw.Draw(inner_mask).rounded_rectangle(
            [b2, b2, cw2 - 1 - b2, ch2 - 1 - b2], radius=max(2, ov.RADIUS * 2 - b2), fill=255
        )
        lip = Image.new("RGBA", (cw2, ch2), (0, 0, 0, 0))
        ImageDraw.Draw(lip).rectangle([b2, ch2 - b2 - lip_h2, cw2 - b2, ch2 - b2 - 1], fill=ov.GOLD_PRESTIGE)
        lip.putalpha(ImageChops.multiply(lip.getchannel("A"), inner_mask))
        card2.alpha_composite(lip)
        d2 = ImageDraw.Draw(card2)
        f_small = ov.load_font("mono", 34)
        f_big = ov.load_font("display", 72)
        d2.text((64, 44), "IN THIS TOWN  //  QUICKSILVER", font=f_small, fill=ov.POWER_CYAN, anchor="lm")
        d2.text((64, 100), "CASTLE HALL | 00.00s", font=f_big, fill=ov.TEXT_CREAM, anchor="lm")
        if 8 <= f < 20:
            card2 = ov._apply_shine_sweep_2x(card2, (f - 8 + 1) / 12.0)
        if out_u > 0:
            card2.putalpha(card2.getchannel("A").point(lambda v: int(v * (1.0 - out_u))))
        ribbon = card2.resize((cw2 // 2, (ch2 + ov.HARD_SHADOW_Y * 2) // 2), Image.LANCZOS)
        # Slide in / out
        slide_x = -60.0 * (1.0 - ov.ease_settle(min(1.0, rel / 8.0))) - 90.0 * out_u
        overlay_layer.alpha_composite(ribbon, dest=(int(round(48 + slide_x)), 42))

    # ---------------------------------------------------------------
    # 3. Beat 3 snap: speedlines_radial (f=54..68)
    # ---------------------------------------------------------------
    if 54 <= f <= 68:
        if "sl0" not in speedlines_cache:
            speedlines_cache["sl0"] = ov.speedlines_radial(size=(w, h), count=48, inner_frac=0.52, seed=7, alpha=190)
            speedlines_cache["sl1"] = ov.speedlines_radial(size=(w, h), count=48, inner_frac=0.48, seed=19, alpha=190)
        sl = speedlines_cache["sl1"] if (f % 2 == 1) else speedlines_cache["sl0"]
        fade = 1.0 if f <= 58 else max(0.0, 1.0 - (f - 58) / 10.0)
        sl_f = sl.copy()
        sl_f.putalpha(sl_f.getchannel("A").point(lambda v: int(v * fade)))
        overlay_layer.alpha_composite(sl_f)

    # ---------------------------------------------------------------
    # 4. Bullet-Time Wonderhop Corner HUD (f=56..233):
    #    "SPEED: 1,000x | SAVED 0/5 -> 5/5" dark-slate/gold card + 5 pips
    # ---------------------------------------------------------------
    if 56 <= f <= 233:
        saved = 0
        pop_age = 99
        for thresh, cnt in ((104, 1), (144, 2), (184, 3), (212, 4), (228, 5)):
            if f >= thresh:
                saved = cnt
                pop_age = f - thresh
        # Build crisp 2x supersampled card (slightly more compact, nudged left/down to clear yellow dot edge!)
        hw2, hh2 = 1140, 180
        card2 = ov._card_layer_2x(
            hw2, hh2, ov.INK_SURFACE, border=ov.INK_OUTLINE, bevel=None,
            radius2=ov.RADIUS * 2, border_w2=ov.BORDER_W * 2, bevel_h2=0,
            shadow_y2=ov.HARD_SHADOW_Y * 2,
        )
        b2 = ov.BORDER_W * 2
        inner_mask = Image.new("L", (hw2, hh2), 0)
        ImageDraw.Draw(inner_mask).rounded_rectangle(
            [b2, b2, hw2 - 1 - b2, hh2 - 1 - b2], radius=max(2, ov.RADIUS * 2 - b2), fill=255
        )
        lip = Image.new("RGBA", (hw2, hh2), (0, 0, 0, 0))
        ImageDraw.Draw(lip).rectangle([b2, hh2 - b2 - 14, hw2 - b2, hh2 - b2 - 1], fill=ov.GOLD_PRESTIGE)
        from PIL import ImageChops
        lip.putalpha(ImageChops.multiply(lip.getchannel("A"), inner_mask))
        card2.alpha_composite(lip)

        d2 = ImageDraw.Draw(card2)
        f_lbl = ov.load_font("condensed", 32)
        f_val = ov.load_font("display", 58)
        # Eyebrow row
        d2.text((54, 38), "TIME DILATION ACTIVE", font=f_lbl, fill=ov.POWER_CYAN, anchor="lm")
        # 5 save pips on top right of card
        pip_x0 = 804
        pip_col = ov.HEAL_MINT if saved >= 5 else ov.POWER_CYAN
        for pi in range(5):
            px = pip_x0 + pi * 62
            py = 20
            filled = pi < saved
            col = ov.GOLD_PRESTIGE if (filled and pi >= 3) else (pip_col if filled else ov.MUTED_SPENT)
            d2.rounded_rectangle([px, py, px + 46, py + 34], radius=7, fill=col, outline=ov.INK_OUTLINE, width=4)
        # Main readout (ASCII pipe — zero tofu boxes!)
        d2.text((54, 112), "SPEED: 1,000x | SAVED", font=f_val, fill=ov.TEXT_CREAM, anchor="lm")
        spd_txt = f" {saved}/5"
        d2.text((54 + 766, 112), spd_txt, font=f_val, fill=(ov.GOLD_PRESTIGE if saved >= 5 else ov.POWER_CYAN), anchor="lm")
        # Shine sweep on tick or intro
        sweep_u = None
        if 56 <= f < 70:
            sweep_u = (f - 56 + 1) / 14.0
        elif pop_age < 10:
            sweep_u = (pop_age + 1) / 10.0
        if sweep_u is not None:
            card2 = ov._apply_shine_sweep_2x(card2, clamp01(sweep_u))

        hud_card = card2.resize((hw2 // 2, (hh2 + ov.HARD_SHADOW_Y * 2) // 2), Image.LANCZOS)
        # Pop overshoot on intro and on each save tick!
        sc = 1.0
        if 56 <= f <= 64:
            sc = 0.85 + 0.18 * ov.ease_pop((f - 56 + 1) / 9.0)
        elif pop_age < 8:
            sc = 1.0 + 0.10 * ov.ease_pop((pop_age + 1) / 8.0)
        if abs(sc - 1.0) > 0.01:
            nw, nh = max(1, int(round(hud_card.width * sc))), max(1, int(round(hud_card.height * sc)))
            hud_card = hud_card.resize((nw, nh), Image.LANCZOS)
        # Positioned TOP-LEFT slightly lower/compact to clear yellow dot edge cleanly!
        hx = 26
        hy = 46
        overlay_layer.alpha_composite(hud_card, dest=(int(round(hx)), int(round(hy))))

        # Tiny gold/cyan tick spark on save frames
        if pop_age < 4:
            d_ov = ImageDraw.Draw(overlay_layer)
            cx_s, cy_s = hx + hud_card.width - 80, hy + 44
            r_sp = 24 + pop_age * 22
            d_ov.ellipse([cx_s - r_sp, cy_s - r_sp, cx_s + r_sp, cy_s + r_sp],
                         outline=(255, 224, 110, max(0, 220 - pop_age * 55)), width=5)

    # ---------------------------------------------------------------
    # 5. Beat 8 Time Resume caption "TIME." (f=236..250)
    # ---------------------------------------------------------------
    if 236 <= f <= 250:
        rel = f - 236
        out_u = clamp01((f - 246) / 4.0)
        # Big bold Wonderhop caption "TIME." centered slightly upper-mid
        txt = "TIME."
        font_big = ov.load_font("display", 152)
        cw2, ch2 = 660, 210
        cap2 = ov._card_layer_2x(
            cw2, ch2, (14, 21, 37, 236), border=ov.INK_OUTLINE, bevel=None,
            radius2=ov.RADIUS * 2, border_w2=ov.BORDER_W * 2, bevel_h2=0,
            shadow_y2=ov.HARD_SHADOW_Y * 2,
        )
        d2 = ImageDraw.Draw(cap2)
        b2 = ov.BORDER_W * 2
        inner_mask = Image.new("L", (cw2, ch2), 0)
        ImageDraw.Draw(inner_mask).rounded_rectangle(
            [b2, b2, cw2 - 1 - b2, ch2 - 1 - b2], radius=max(2, ov.RADIUS * 2 - b2), fill=255
        )
        lip = Image.new("RGBA", (cw2, ch2), (0, 0, 0, 0))
        ImageDraw.Draw(lip).rectangle([b2, ch2 - b2 - 14, cw2 - b2, ch2 - b2 - 1], fill=ov.ALERT_CORAL)
        from PIL import ImageChops
        lip.putalpha(ImageChops.multiply(lip.getchannel("A"), inner_mask))
        cap2.alpha_composite(lip)
        d2.text((cw2 // 2, ch2 // 2 - 8), txt, font=font_big, fill=ov.TEXT_CREAM, anchor="mm",
                stroke_width=5, stroke_fill=ov.GOLD_PRESTIGE)
        cap_x = cap2.resize((cw2 // 2, (ch2 + ov.HARD_SHADOW_Y * 2) // 2), Image.LANCZOS)
        sc = 0.62 + 0.42 * ov.ease_pop(min(1.0, (rel + 1) / 6.0))
        if out_u > 0:
            sc *= max(0.2, 1.0 - 0.25 * out_u)
        nw, nh = max(1, int(round(cap_x.width * sc))), max(1, int(round(cap_x.height * sc)))
        cap_x = cap_x.resize((nw, nh), Image.LANCZOS)
        if out_u > 0:
            cap_x.putalpha(cap_x.getchannel("A").point(lambda v: int(v * (1.0 - out_u))))
        overlay_layer.alpha_composite(cap_x, dest=(max(32, int(w * 0.5 - nw * 0.5)), max(24, int(h * 0.08 - nh * 0.35))))

    # ---------------------------------------------------------------
    # 6. Beat 9 Outside Payoff (f=252..299): Wonderhop Badge
    #    "SAVED: 5/5 | 0.004s" + crisp punchline pop!
    # ---------------------------------------------------------------
    if 252 <= f <= 299:
        rel = f - 252
        hw2, hh2 = 1340, 214
        card2 = ov._card_layer_2x(
            hw2, hh2, ov.INK_SURFACE, border=ov.INK_OUTLINE, bevel=None,
            radius2=ov.RADIUS * 2, border_w2=ov.BORDER_W * 2, bevel_h2=0,
            shadow_y2=ov.HARD_SHADOW_Y * 2,
        )
        b2 = ov.BORDER_W * 2
        inner_mask = Image.new("L", (hw2, hh2), 0)
        ImageDraw.Draw(inner_mask).rounded_rectangle(
            [b2, b2, hw2 - 1 - b2, hh2 - 1 - b2], radius=max(2, ov.RADIUS * 2 - b2), fill=255
        )
        lip = Image.new("RGBA", (hw2, hh2), (0, 0, 0, 0))
        ImageDraw.Draw(lip).rectangle([b2, hh2 - b2 - 16, hw2 - b2, hh2 - b2 - 1], fill=ov.GOLD_PRESTIGE)
        from PIL import ImageChops
        lip.putalpha(ImageChops.multiply(lip.getchannel("A"), inner_mask))
        card2.alpha_composite(lip)
        d2 = ImageDraw.Draw(card2)
        f_sub = ov.load_font("condensed", 36)
        f_main = ov.load_font("display", 76)
        d2.text((66, 44), "SPEEDSTER RESCUE COMPLETE", font=f_sub, fill=ov.POWER_CYAN, anchor="lm")
        d2.text((66, 128), "SAVED: 5/5 | 0.004s", font=f_main, fill=ov.GOLD_PRESTIGE, anchor="lm")
        sweep_u = None
        if 3 <= rel < 18:
            sweep_u = (rel - 3 + 1) / 15.0
        elif 30 <= rel < 45:
            sweep_u = (rel - 30 + 1) / 15.0
        if sweep_u is not None:
            card2 = ov._apply_shine_sweep_2x(card2, clamp01(sweep_u))
        badge = card2.resize((hw2 // 2, (hh2 + ov.HARD_SHADOW_Y * 2) // 2), Image.LANCZOS)
        # Pop overshoot at f=253..261
        sc = 0.80 + 0.22 * ov.ease_pop(min(1.0, (rel + 1) / 9.0))
        nw, nh = max(1, int(round(badge.width * sc))), max(1, int(round(badge.height * sc)))
        badge = badge.resize((nw, nh), Image.LANCZOS)
        bx = w - nw - 48
        by = 36
        overlay_layer.alpha_composite(badge, dest=(int(bx), int(by)))

        # Small bottom-left crisp location tag with LIVE running timestamp (08.40s -> 09.60s+)
        f_loc = ov.load_font("mono", 36)
        live_sec = 8.40 + (f - 252) / 30.0
        loc_txt = f"CASTLE LAWN | {live_sec:05.2f}s"
        d_ov = ImageDraw.Draw(overlay_layer)
        d_ov.rounded_rectangle([46, h - 96, 520, h - 34], radius=10, fill=(14, 21, 37, 225), outline=ov.INK_OUTLINE, width=4)
        d_ov.rounded_rectangle([46, h - 42, 520, h - 34], radius=4, fill=ov.GOLD_PRESTIGE)
        d_ov.text((70, h - 67), loc_txt, font=f_loc, fill=ov.TEXT_CREAM, anchor="lm")

    out_img = Image.alpha_composite(base_rgba, overlay_layer).convert("RGB")
    return out_img


def build_contact_sheet(frame_dir: pathlib.Path, out_path: pathlib.Path, beats, prefix: str = "hud_"):
    """Build 4x3 contact sheet of 12 key beats with crisp Wonderhop labels."""
    from PIL import Image, ImageDraw
    ov = _load_overlays_module()
    cols, rows = 4, 3
    cell_w, cell_h = 960, 540
    pad = 14
    header_h = 56
    footer_h = 44
    sheet_w = cols * cell_w + (cols + 1) * pad
    sheet_h = rows * (cell_h + footer_h) + (rows + 1) * pad + header_h

    sheet = Image.new("RGB", (sheet_w, sheet_h), (10, 14, 24))
    draw = ImageDraw.Draw(sheet)
    f_title = ov.load_font("display", 34)
    f_sub = ov.load_font("mono", 24)
    f_lbl = ov.load_font("condensed", 26)

    draw.text((pad + 10, 28), "QSBL-001 | QUICKSILVER CASTLE EVACUATION | BLENDER 5.3.1 EEVEE", font=f_title, fill=(244, 239, 230), anchor="lm")
    draw.text((sheet_w - pad - 10, 28), "1920x1080 | 30 FPS | 300F (10.0s)", font=f_sub, fill=(76, 201, 240), anchor="rm")

    beat_labels = {
        10: "BEAT 1 | CALM HALL (f010)",
        44: "BEAT 2 | BOOM! (f044)",
        55: "BEAT 3 | FREEZE SNAP (f055)",
        62: "BEAT 3 | HERO SMIRK (f062)",
        88: "BEAT 4 | SAVE 1: DOG (f088)",
        128: "BEAT 5 | SAVE 2: KID (f128)",
        168: "BEAT 6 | SAVE 3: GIRL (f168)",
        208: "BEAT 7 | DAD & GRANDMA (f208)",
        228: "BEAT 7 | EMPTY HALL 5/5 (f228)",
        238: "BEAT 8 | TIME RESUMES! (f238)",
        258: "BEAT 9 | OUTSIDE PAYOFF (f258)",
        288: "BEAT 9 | SMIRK PUNCHLINE (f288)",
    }

    for idx, f in enumerate(beats):
        r, c = divmod(idx, cols)
        x0 = pad + c * (cell_w + pad)
        y0 = header_h + pad + r * (cell_h + footer_h + pad)
        # Find image (composited or raw)
        cand = frame_dir / f"{prefix}{f:04d}.jpg"
        if not cand.exists():
            cand = frame_dir / f"{prefix}{f:04d}.png"
        if not cand.exists():
            cand = frame_dir / f"{f:04d}.jpg"
        if cand.exists():
            im = Image.open(cand).convert("RGB").resize((cell_w, cell_h), Image.LANCZOS)
            sheet.paste(im, (x0, y0))
        # Label bar
        draw.rectangle([x0, y0 + cell_h, x0 + cell_w, y0 + cell_h + footer_h], fill=(14, 21, 37))
        draw.rectangle([x0, y0 + cell_h + footer_h - 5, x0 + cell_w, y0 + cell_h + footer_h], fill=(245, 200, 66))
        lbl = beat_labels.get(f, f"FRAME f{f:03d}")
        draw.text((x0 + 16, y0 + cell_h + footer_h // 2 - 2), lbl, font=f_lbl, fill=(244, 239, 230), anchor="lm")

    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path, quality=95)
    print(f"[SHEET] Saved {out_path} ({sheet.size[0]}x{sheet.size[1]})")


def compose_mode(raw_dir: pathlib.Path, out_dir: pathlib.Path, sheet_beats=None, cleanup: bool = False,
                 preview_dir: pathlib.Path | None = None):
    """Composite HUD overlays for frames 0..299, encode MP4, build 4x3 sheet, write timing.json."""
    import shutil
    ov = _load_overlays_module()
    out_dir.mkdir(parents=True, exist_ok=True)
    hud_dir = raw_dir / "hud"
    hud_dir.mkdir(parents=True, exist_ok=True)
    sl_cache: dict = {}

    width = WIDTH
    height = HEIGHT
    # Determine which raw frames exist
    if preview_dir is not None:
        hud_prev = preview_dir / "hud"
        hud_prev.mkdir(parents=True, exist_ok=True)
        sl_cache = {}
        for f in PREVIEW_BEATS:
            raw_p = preview_dir / f"preview_{f:04d}.jpg"
            if raw_p.exists():
                im = _apply_hud_to_frame(raw_p, f, ov, sl_cache)
                im.save(hud_prev / f"hud_{f:04d}.jpg", quality=95)
        # Pixel-diff gate: f258 vs f288 MUST be visibly different framing/pose (mean abs diff > 15.0)!
        import numpy as np
        from PIL import Image
        p258 = hud_prev / "hud_0258.jpg"
        p288 = hud_prev / "hud_0288.jpg"
        if p258.exists() and p288.exists():
            a258 = np.asarray(Image.open(p258).convert("RGB"), dtype=np.float32)
            a288 = np.asarray(Image.open(p288).convert("RGB"), dtype=np.float32)
            mad = float(np.mean(np.abs(a258 - a288)))
            print(f"[GATE PIXEL-DIFF] mean_abs_diff(f258, f288) = {mad:.2f} (threshold > 15.0)")
            if mad <= 15.0:
                raise RuntimeError(f"GATE FAILED: f258 vs f288 mean_abs_diff={mad:.2f} <= 15.0 (duplicate framing!)")
        sheet_out = preview_dir / "sheet_check.png"
        build_contact_sheet(hud_prev, sheet_out, PREVIEW_BEATS, prefix="hud_")
        print(f"[PREVIEW SHEET READY] {sheet_out}")
        return

    # Full 300-frame compositing
    t_comp0 = time.perf_counter()
    missing = []
    for f in range(TOTAL_FRAMES):
        src = raw_dir / f"{f:04d}.jpg"
        if not src.exists():
            missing.append(f)
            continue
        im = _apply_hud_to_frame(src, f, ov, sl_cache)
        im.save(hud_dir / f"{f:04d}.jpg", quality=95)
    if missing:
        raise RuntimeError(f"Missing {len(missing)} raw frames (first few: {missing[:10]})")
    comp_sec = time.perf_counter() - t_comp0
    print(f"[COMPOSE] Composited {TOTAL_FRAMES} HUD frames in {comp_sec:.2f}s")

    # Build 4x3 contact sheet
    beats = sheet_beats or SHEET_BEATS
    sheet_path = out_dir / "sheet_speedster_blender.png"
    build_contact_sheet(hud_dir, sheet_path, beats, prefix="")

    # Encode H.264 yuv420p 30fps 1920x1080 MP4 (convert full-range JPEG input cleanly to TV-range yuv420p)
    mp4_path = out_dir / "speedster_blender.mp4"
    cmd = [
        "ffmpeg", "-y",
        "-framerate", str(FPS),
        "-i", str(hud_dir / "%04d.jpg"),
        "-vf", "scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p",
        "-c:v", "libx264",
        "-pix_fmt", "yuv420p",
        "-color_range", "tv",
        "-colorspace", "bt709",
        "-color_primaries", "bt709",
        "-color_trc", "bt709",
        "-r", str(FPS),
        "-preset", "medium",
        "-crf", "17",
        "-movflags", "+faststart",
        str(mp4_path),
    ]
    print("[ENCODE]", " ".join(cmd))
    subprocess.run(cmd, check=True)

    # ffprobe verification
    probe = subprocess.run(
        [
            "ffprobe", "-v", "error", "-select_streams", "v:0",
            "-count_frames",
            "-show_entries", "stream=codec_name,pix_fmt,width,height,r_frame_rate,nb_read_frames,duration",
            "-of", "json", str(mp4_path),
        ],
        capture_output=True, text=True, check=True,
    )
    probe_json = json.loads(probe.stdout)
    stream = (probe_json.get("streams") or [{}])[0]
    print("[FFPROBE]", json.dumps(stream))

    # Merge timing.json
    t1 = raw_dir / "timing_scene1.json"
    t2 = raw_dir / "timing_scene2.json"
    s1_meta = json.loads(t1.read_text(encoding="utf-8")) if t1.exists() else {}
    s2_meta = json.loads(t2.read_text(encoding="utf-8")) if t2.exists() else {}
    sec1 = float(s1_meta.get("render_wall_sec_this_run", s1_meta.get("total_wall_sec", 0.0)))
    sec2 = float(s2_meta.get("render_wall_sec_this_run", s2_meta.get("total_wall_sec", 0.0)))
    total_blender_sec = sec1 + sec2

    timing = {
        "task": "QSBL-001",
        "engine": "Blender 5.3.1 EEVEE (Metal GPU)",
        "render_resolution": [WIDTH, HEIGHT],
        "fps": FPS,
        "total_frames": TOTAL_FRAMES,
        "duration_sec": TOTAL_FRAMES / FPS,
        "eevee_samples": DEFAULT_SAMPLES,
        "view_transform": "AgX - Punchy",
        "bloom_glare": "EEVEE 5.3.1 CompositorNodeTree Bloom Glare (Scene1 Threshold 1.32/Strength 0.32/Size 0.56; Scene2 Threshold 1.28/Strength 0.32/Size 0.56)",
        "blender_render_wall_sec": round(total_blender_sec, 3),
        "blender_sec_per_frame": round(total_blender_sec / max(1, TOTAL_FRAMES), 3),
        "scenes": {
            "scene1_hall": s1_meta,
            "scene2_outside": s2_meta,
        },
        "host_hud_composite_sec": round(comp_sec, 3),
        "outputs": {
            "video": str(mp4_path),
            "sheet": str(sheet_path),
            "timing": str(out_dir / "timing.json"),
        },
        "ffprobe_verification": stream,
    }
    timing_path = out_dir / "timing.json"
    timing_path.write_text(json.dumps(timing, indent=2), encoding="utf-8")
    print(f"[TIMING] Wrote {timing_path}")

    if cleanup:
        # Remove temporary raw/HUD frames after successful MP4 + sheet + timing verification
        for p in (raw_dir, DEFAULT_CHECK_DIR):
            if p.exists():
                shutil.rmtree(p, ignore_errors=True)
        if FACE_CACHE_DIR.exists():
            shutil.rmtree(FACE_CACHE_DIR, ignore_errors=True)
        print("[CLEANUP] Removed temporary raw frames & preview cache.")


def run_all_mode(raw_dir: pathlib.Path, out_dir: pathlib.Path, samples: int, width: int, height: int, cleanup: bool):
    """Orchestrate Blender Scene 1 -> Blender Scene 2 -> Host compose -> verify -> optional cleanup."""
    raw_dir.mkdir(parents=True, exist_ok=True)
    # Scene 1
    print("[ORCHESTRATOR] Rendering Scene 1 (Hall_Blast_BulletTime, 252f)...")
    cmd1 = [
        BLENDER_BIN, "--background", "--python-exit-code", "1", "--python", str(pathlib.Path(__file__).resolve()),
        "--", "--mode", "scene1", "--raw-dir", str(raw_dir),
        "--samples", str(samples), "--width", str(width), "--height", str(height),
    ]
    subprocess.run(cmd1, check=True)
    # Scene 2
    print("[ORCHESTRATOR] Rendering Scene 2 (Outside_Payoff, 48f)...")
    cmd2 = [
        BLENDER_BIN, "--background", "--python-exit-code", "1", "--python", str(pathlib.Path(__file__).resolve()),
        "--", "--mode", "scene2", "--raw-dir", str(raw_dir),
        "--samples", str(samples), "--width", str(width), "--height", str(height),
    ]
    subprocess.run(cmd2, check=True)
    # Host HUD composite + encode + sheet + timing.json
    compose_mode(raw_dir=raw_dir, out_dir=out_dir, cleanup=cleanup)


def parse_cli():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser(description="QSBL-001 Speedster Castle Evacuation builder")
    ap.add_argument("--mode", default="all", choices=["preview", "scene1", "scene2", "compose", "preview-compose", "all"])
    ap.add_argument("--raw-dir", default=str(DEFAULT_RAW_DIR))
    ap.add_argument("--check-dir", default=str(DEFAULT_CHECK_DIR))
    ap.add_argument("--out-dir", default=str(OUT_BASE))
    ap.add_argument("--samples", type=int, default=DEFAULT_SAMPLES)
    ap.add_argument("--width", type=int, default=WIDTH)
    ap.add_argument("--height", type=int, default=HEIGHT)
    ap.add_argument("--cleanup", action="store_true", help="Delete temporary raw frames after verification")
    return ap.parse_args(argv)


def main():
    args = parse_cli()
    raw_dir = pathlib.Path(args.raw_dir)
    check_dir = pathlib.Path(args.check_dir)
    out_dir = pathlib.Path(args.out_dir)

    if IN_BLENDER:
        if args.mode == "preview":
            render_blender_mode("preview", check_dir, args.samples, args.width, args.height)
        elif args.mode == "scene1":
            render_blender_mode("scene1", raw_dir, args.samples, args.width, args.height)
        elif args.mode == "scene2":
            render_blender_mode("scene2", raw_dir, args.samples, args.width, args.height)
        else:
            raise SystemExit(f"Unsupported Blender mode: {args.mode}")
        return

    # Host Python modes
    if args.mode == "preview-compose":
        compose_mode(raw_dir=raw_dir, out_dir=out_dir, preview_dir=check_dir)
    elif args.mode == "compose":
        compose_mode(raw_dir=raw_dir, out_dir=out_dir, cleanup=args.cleanup)
    elif args.mode == "preview":
        # Run Blender preview then host compose
        cmd = [
            BLENDER_BIN, "--background", "--python-exit-code", "1", "--python", str(pathlib.Path(__file__).resolve()),
            "--", "--mode", "preview", "--check-dir", str(check_dir),
            "--samples", str(args.samples), "--width", str(args.width), "--height", str(args.height),
        ]
        subprocess.run(cmd, check=True)
        compose_mode(raw_dir=raw_dir, out_dir=out_dir, preview_dir=check_dir)
    elif args.mode == "all":
        run_all_mode(raw_dir, out_dir, args.samples, args.width, args.height, args.cleanup)
    else:
        raise SystemExit(f"Mode {args.mode} requires Blender; run via blender --background --python ... -- --mode {args.mode}")


if __name__ == "__main__":
    main()
