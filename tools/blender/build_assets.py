#!/usr/bin/env python3
"""Pre-generate reusable Blender 3D asset packs for Robux (Stylized Hybrid PBR v2).

Run once (or after updating assets):
  blender --background --python tools/blender/build_assets.py

Creates:
  assets/blender/rigs.blend   - BouxR6 v2 rig + BouxR6_Crowd + 8 faceted anime hair + 10 accessories
  assets/blender/vfx.blend    - 6 stylized VFX (fireball, heal ring, lightning, smoke, beam, impact burst) + 4 story props
  assets/blender/world.blend  - 21 reusable stylized nature, homes, town, vehicle, and interior assets
  assets/blender/sets.blend   - 7 modular reusable sets (arena, great hall, infirmary, town street, grass stage, living room, classroom)
  assets/blender/outfits/*.png - 8 crisp 512x512 RGBA clothing print templates
"""
import math
import pathlib
import random
import struct
import zlib

import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
OUT_DIR = ROOT / "assets" / "blender"
TEXTURES_DIR = OUT_DIR / "textures"
OUTFITS_DIR = OUT_DIR / "outfits"
OUT_DIR.mkdir(parents=True, exist_ok=True)
(OUT_DIR / "hair").mkdir(exist_ok=True)
OUTFITS_DIR.mkdir(parents=True, exist_ok=True)

# -----------------------------------------------------------------------------
# 2.1 Canonical Scale Constants Dict & Target Dimensions
# -----------------------------------------------------------------------------
SCALE_CONSTANTS = {
    "UNIT": "robux_stud",
    "NOMINAL_METERS_PER_UNIT": 0.3435,
    "GUY_HEIGHT": 5.24,          # bare skin top (legs+torso+head)
    "GUY_HEIGHT_WITH_HAIR": 5.60,
    "GUY_EYE_Z": 4.58,
    "GUY_HIP_Z": 2.00,
    "GUY_SHOULDER_Z": 3.88,
    "GUY_TORSO_W": 2.00,
    "GUY_TORSO_D": 1.00,
    "GUY_HEAD_DIA": 1.28,
    "GUY_HEAD_H": 1.24,
    "GUY_HEAD_CENTER_Z": 4.62,
    "GUY_LEG_LEN": 2.00,         # bone length; mesh spans z=0.00..1.99 with shoe
    "GUY_LEG_D": 0.98,
    "SHOE_HEIGHT": 0.36,
    "SHOE_TOE_EXTEND": 0.14,     # forward -Y protrusion beyond 0.49
    "SEAT_TOP_Z": 1.25,          # chair, sofa, bench, bed mattress
    "TABLE_TOP_Z": 2.50,         # dining table, PC desk, classroom desk
    "TABLE_SLAB_T": 0.15,        # underside = 2.35 (>= 2.23 seated thigh top + 0.12 clearance)
    "DOOR_RES_W": 3.20,
    "DOOR_RES_H": 6.80,
    "DOOR_HALL_W": 7.00,
    "DOOR_HALL_H": 10.00,
    "WIN_RES_W": 2.60,
    "WIN_RES_H": 2.80,
    "WIN_RES_SILL_Z": 2.60,
    "WIN_SHOP_W": 7.20,
    "WIN_SHOP_H": 4.80,
    "WIN_SHOP_SILL_Z": 1.60,
}

# Exact target world bounding boxes (X width, Y depth, Z height) in robux_studs
TARGET_DIMS = {
    # 21 world.blend assets
    "env_house_small":     (14.0, 12.0, 13.2),
    "env_house_two_story": (16.5, 13.5, 17.2),
    "env_shopfront":       (16.0, 12.5, 10.5),
    "env_car":             (5.2,  11.2, 4.3),
    "env_tree_oak":        (10.0, 9.5,  14.5),
    "env_tree_pine":       (7.2,  7.2,  15.5),
    "env_bush":            (3.8,  2.8,  2.5),
    "env_rock_cluster":    (4.2,  2.8,  2.2),
    "env_flower_patch":    (2.6,  2.6,  0.85),
    "env_cloud":           (8.0,  4.5,  3.8),   # origin bottom-center z=0 (sky-flagged!)
    "env_streetlamp":      (1.1,  2.4,  13.5),
    "env_fence":           (5.6,  0.28, 2.8),
    "env_bench":           (5.2,  1.7,  2.85),  # seat top 1.25
    "env_mailbox":         (0.9,  1.4,  3.3),
    "env_trashcan":        (1.5,  1.5,  2.6),
    "env_chair":           (2.1,  1.9,  3.4),   # seat top 1.25
    "env_table":           (4.6,  2.8,  2.50),  # underside 2.35
    "env_desk_pc":         (4.6,  2.2,  4.1),   # desk top 2.50, underside 2.35
    "env_sofa":            (7.2,  2.8,  3.3),   # seat top 1.25, arm 2.3
    "env_tv_stand":        (5.2,  1.5,  4.2),   # cabinet top 1.7, screen 1.9..4.2
    "env_dog":             (1.4,  3.1,  2.0),   # shoulder 1.45
    # 4 existing + 2 additive vfx.blend VFX
    "vfx_fireball":        (2.8,  3.3,  2.8),   # origin volumetric center (0,0,0), core merged
    "vfx_heal_ring":       (3.2,  3.2,  1.2),   # origin volumetric center (0,0,0), double rings + motes
    "vfx_lightning":       (0.9,  0.6,  4.2),   # origin volumetric center (0,0,0)
    "vfx_smoke_puff":      (2.8,  2.2,  2.0),   # origin volumetric center (0,0,0)
    "vfx_beam":            (1.2, 12.0,  1.2),   # NEW: extends along -Y from emitter origin (0,0,0) to (0,-12,0)
    "vfx_impact_burst":    (4.6,  0.6,  4.6),   # NEW: origin volumetric center (0,0,0), 3D comic starburst facing -Y
    # 4 vfx.blend story props
    "prop_statue":         (5.2,  4.0,  10.5),  # origin ground-center z=0
    "prop_sword":          (0.95, 0.22, 3.8),   # origin grip-center (0,0,0)!
    "prop_bed":            (3.8,  6.8,  3.0),   # origin ground-center z=0, mattress top 1.25
    "prop_sign":           (4.6,  0.40, 5.4),   # origin ground-center z=0, 2 posts z=0..4.8, board z=3.2..5.4
}

# -----------------------------------------------------------------------------
# 2.2 Stylized Hybrid PBR Material Presets
# -----------------------------------------------------------------------------
MATERIAL_PRESETS = {
    # role: (roughness, metallic, specular, sss_weight, sss_scale, coat_weight, coat_rough, sheen_weight, sheen_rough)
    "skin":    (0.58, 0.00, 0.22, 0.04, 0.06, 0.00, 0.00, 0.00, 0.00),
    "hair":    (0.54, 0.00, 0.32, 0.00, 0.00, 0.04, 0.38, 0.00, 0.00),
    "cloth":   (0.68, 0.00, 0.22, 0.00, 0.00, 0.00, 0.00, 0.25, 0.60),
    "shoe":    (0.42, 0.00, 0.35, 0.00, 0.00, 0.10, 0.30, 0.00, 0.00),
    "metal":   (0.24, 0.85, 0.50, 0.00, 0.00, 0.00, 0.00, 0.00, 0.00),
    "gold":    (0.22, 0.88, 0.55, 0.00, 0.00, 0.00, 0.00, 0.00, 0.00),
    "glass":   (0.06, 0.00, 0.80, 0.00, 0.00, 0.35, 0.05, 0.00, 0.00),
    "wood":    (0.48, 0.00, 0.30, 0.00, 0.00, 0.05, 0.35, 0.00, 0.00),
    "stone":   (0.76, 0.00, 0.20, 0.00, 0.00, 0.00, 0.00, 0.00, 0.00),
    "brick":   (0.78, 0.00, 0.20, 0.00, 0.00, 0.00, 0.00, 0.00, 0.00),
    "plaster": (0.72, 0.00, 0.20, 0.00, 0.00, 0.00, 0.00, 0.00, 0.00),
    "paint":   (0.26, 0.15, 0.55, 0.00, 0.00, 0.55, 0.12, 0.00, 0.00),  # car body
    "tire":    (0.84, 0.00, 0.15, 0.00, 0.00, 0.00, 0.00, 0.00, 0.00),
    "foliage": (0.64, 0.00, 0.22, 0.08, 0.05, 0.00, 0.00, 0.00, 0.00),
}


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    try:
        scene.render.engine = "BLENDER_EEVEE"
    except Exception:
        pass
    try:
        scene.view_settings.view_transform = "AgX"
        scene.view_settings.look = "AgX - Punchy"
    except Exception:
        try:
            scene.view_settings.look = "AgX - Medium High Contrast"
        except Exception:
            try:
                scene.view_settings.view_transform = "Filmic"
            except Exception:
                pass
    if hasattr(scene.eevee, "use_raytracing"):
        try:
            scene.eevee.use_raytracing = True
        except Exception:
            pass
    return scene


# -----------------------------------------------------------------------------
# Exact Color + Transform / Origin Normalization Helpers
# -----------------------------------------------------------------------------
def exact_srgb_to_lin(rgb):
    """Piecewise IEC 61966-2-1 sRGB -> Linear (replaces c**2.2)."""
    out = []
    for c in rgb[:3]:
        v = max(0.0, min(1.0, float(c)))
        out.append(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4)
    return tuple(out)


# Backwards-compatible alias
srgb_to_lin = exact_srgb_to_lin


def _lin_scale(rgb, factor):
    return tuple(max(0.0, min(1.0, float(c) * factor)) for c in rgb[:3])


def apply_scale_only(obj):
    """Apply scale ONLY — NEVER bake location or rotation in Blender 5.3.1."""
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)


def normalize_origin(obj, mode="ground_center"):
    """Shift mesh vertices so obj origin aligns strictly with local bbox reference.

    modes:
      - 'ground_center': bbox XY center at (0,0), min_z at 0.0
      - 'center':        bbox XYZ center at (0,0,0)
      - 'keep':          leave authored bone-relative pivot untouched
    """
    if mode == "keep":
        return
    bpy.context.view_layer.update()
    me = obj.data
    mw = obj.matrix_world
    world_pts = [mw @ v.co for v in me.vertices]
    xs = [p.x for p in world_pts]
    ys = [p.y for p in world_pts]
    zs = [p.z for p in world_pts]
    cx, cy = 0.5 * (min(xs) + max(xs)), 0.5 * (min(ys) + max(ys))
    cz = min(zs) if mode == "ground_center" else 0.5 * (min(zs) + max(zs))
    target_origin = Vector((cx, cy, cz))
    inv = mw.inverted()
    local_delta = inv.to_3x3() @ (obj.location - target_origin)
    for v in me.vertices:
        v.co += local_delta
    me.update()
    obj.location = Vector((0.0, 0.0, 0.0))


def apply_hard_surface_normals(obj, bevel_width=0.04, segments=2, angle_deg=35.0):
    """Eliminate pillowy smooth shading on beveled boxes (Blender 5.3.1 safe)."""
    bev = obj.modifiers.get("Bevel") or obj.modifiers.new("Bevel", "BEVEL")
    bev.width = bevel_width
    bev.segments = segments
    bev.limit_method = "ANGLE"
    bev.angle_limit = math.radians(angle_deg)
    bev.harden_normals = True
    wn = obj.modifiers.get("WeightedNormal") or obj.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL")
    wn.keep_sharp = True
    wn.weight = 50
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    try:
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(angle_deg))
    except Exception:
        bpy.ops.object.shade_smooth()


def link_to_col(obj, col):
    if col:
        for c in list(obj.users_collection):
            c.objects.unlink(obj)
        col.objects.link(obj)


def fit_dims(obj, target, mode="ground_center"):
    """Snap mesh local bbox to exact target dims (small corrective scale, preserves landmarks)."""
    me = obj.data
    if mode == "ground_center":
        normalize_origin(obj, "ground_center")
        xs = [v.co.x for v in me.vertices]
        ys = [v.co.y for v in me.vertices]
        zs = [v.co.z for v in me.vertices]
        dx = max(xs) - min(xs)
        dy = max(ys) - min(ys)
        dz = max(zs) - min(zs)
        sx = target[0] / dx if dx > 1e-6 else 1.0
        sy = target[1] / dy if dy > 1e-6 else 1.0
        sz = target[2] / dz if dz > 1e-6 else 1.0
        cx = 0.5 * (min(xs) + max(xs))
        cy = 0.5 * (min(ys) + max(ys))
        z0 = min(zs)
        for v in me.vertices:
            v.co.x = cx + (v.co.x - cx) * sx
            v.co.y = cy + (v.co.y - cy) * sy
            v.co.z = z0 + (v.co.z - z0) * sz
        me.update()
        normalize_origin(obj, "ground_center")
    elif mode == "center":
        normalize_origin(obj, "center")
        xs = [v.co.x for v in me.vertices]
        ys = [v.co.y for v in me.vertices]
        zs = [v.co.z for v in me.vertices]
        dx = max(xs) - min(xs)
        dy = max(ys) - min(ys)
        dz = max(zs) - min(zs)
        sx = target[0] / dx if dx > 1e-6 else 1.0
        sy = target[1] / dy if dy > 1e-6 else 1.0
        sz = target[2] / dz if dz > 1e-6 else 1.0
        for v in me.vertices:
            v.co.x *= sx
            v.co.y *= sy
            v.co.z *= sz
        me.update()
        normalize_origin(obj, "center")


# -----------------------------------------------------------------------------
# 2.2 Stylized Hybrid PBR Material Helper (NO cel-ramps, NO outlines)
# -----------------------------------------------------------------------------
def _apply_procedural(mat, nt, bsdf, lin, procedural):
    tc = nt.nodes.new("ShaderNodeTexCoord")
    if procedural == "wood_plank":
        wave = nt.nodes.new("ShaderNodeTexWave")
        wave.wave_type = "BANDS"
        wave.bands_direction = "X"
        wave.inputs["Scale"].default_value = 6.0
        wave.inputs["Distortion"].default_value = 1.2
        nt.links.new(tc.outputs["Object"], wave.inputs["Vector"])
        noise = nt.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 4.0
        nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
        mix = nt.nodes.new("ShaderNodeMixRGB")
        mix.inputs["Color1"].default_value = (*_lin_scale(lin, 0.92), 1.0)
        mix.inputs["Color2"].default_value = (*_lin_scale(lin, 1.08), 1.0)
        nt.links.new(wave.outputs["Factor"], mix.inputs["Factor"])
        nt.links.new(mix.outputs["Color"], bsdf.inputs["Base Color"])
        mr = nt.nodes.new("ShaderNodeMapRange")
        mr.inputs["To Min"].default_value = 0.35
        mr.inputs["To Max"].default_value = 0.52
        nt.links.new(noise.outputs["Factor"], mr.inputs["Value"])
        nt.links.new(mr.outputs["Result"], bsdf.inputs["Roughness"])
        bump = nt.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.06
        nt.links.new(wave.outputs["Factor"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    elif procedural == "stone_tile":
        brick = nt.nodes.new("ShaderNodeTexBrick")
        brick.offset = 0.5
        brick.offset_frequency = 2
        brick.inputs["Scale"].default_value = 3.2
        brick.inputs["Mortar Size"].default_value = 0.025
        brick.inputs["Brick Width"].default_value = 0.5
        brick.inputs["Row Height"].default_value = 0.25
        brick.inputs["Color1"].default_value = (*lin, 1.0)
        brick.inputs["Color2"].default_value = (*_lin_scale(lin, 0.93), 1.0)
        brick.inputs["Mortar"].default_value = (*_lin_scale(lin, 0.78), 1.0)
        nt.links.new(tc.outputs["Object"], brick.inputs["Vector"])
        nt.links.new(brick.outputs["Color"], bsdf.inputs["Base Color"])
        bump = nt.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.08
        nt.links.new(brick.outputs["Factor"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    elif procedural == "brick":
        brick = nt.nodes.new("ShaderNodeTexBrick")
        brick.offset = 0.5
        brick.offset_frequency = 2
        brick.inputs["Scale"].default_value = 5.5
        brick.inputs["Mortar Size"].default_value = 0.03
        brick.inputs["Color1"].default_value = (*lin, 1.0)
        warm = (min(1.0, lin[0] * 1.06), likely_clamp(lin[1] * 0.98), likely_clamp(lin[2] * 0.93))
        brick.inputs["Color2"].default_value = (*warm, 1.0)
        brick.inputs["Mortar"].default_value = (*_lin_scale(lin, 0.80), 1.0)
        nt.links.new(tc.outputs["Object"], brick.inputs["Vector"])
        nt.links.new(brick.outputs["Color"], bsdf.inputs["Base Color"])
        bump = nt.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.09
        nt.links.new(brick.outputs["Factor"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    elif procedural == "metal_brushed":
        mapping = nt.nodes.new("ShaderNodeMapping")
        mapping.inputs["Scale"].default_value = (2.0, 24.0, 2.0)
        nt.links.new(tc.outputs["Object"], mapping.inputs["Vector"])
        noise = nt.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 3.0
        nt.links.new(mapping.outputs["Vector"], noise.inputs["Vector"])
        mr = nt.nodes.new("ShaderNodeMapRange")
        mr.inputs["To Min"].default_value = 0.18
        mr.inputs["To Max"].default_value = 0.32
        nt.links.new(noise.outputs["Factor"], mr.inputs["Value"])
        nt.links.new(mr.outputs["Result"], bsdf.inputs["Roughness"])
    elif procedural == "tent_stripe":
        wave = nt.nodes.new("ShaderNodeTexWave")
        wave.wave_type = "BANDS"
        wave.bands_direction = "X"
        wave.inputs["Scale"].default_value = 6.0
        nt.links.new(tc.outputs["Object"], wave.inputs["Vector"])
        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.interpolation = "CONSTANT"
        els = ramp.color_ramp.elements
        els[0].position = 0.0
        els[0].color = (*exact_srgb_to_lin((0.58, 0.12, 0.14)), 1.0)
        els[1].position = 0.5
        els[1].color = (*exact_srgb_to_lin((0.92, 0.84, 0.72)), 1.0)
        nt.links.new(wave.outputs["Factor"], ramp.inputs["Factor"])
        nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    elif procedural == "asphalt":
        noise = nt.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 42.0
        noise.inputs["Detail"].default_value = 6.0
        nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
        mix = nt.nodes.new("ShaderNodeMixRGB")
        mix.inputs["Color1"].default_value = (*_lin_scale(lin, 0.90), 1.0)
        mix.inputs["Color2"].default_value = (*_lin_scale(lin, 1.10), 1.0)
        nt.links.new(noise.outputs["Factor"], mix.inputs["Factor"])
        nt.links.new(mix.outputs["Color"], bsdf.inputs["Base Color"])
        mr = nt.nodes.new("ShaderNodeMapRange")
        mr.inputs["To Min"].default_value = 0.78
        mr.inputs["To Max"].default_value = 0.90
        nt.links.new(noise.outputs["Factor"], mr.inputs["Value"])
        nt.links.new(mr.outputs["Result"], bsdf.inputs["Roughness"])
        bump = nt.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.05
        nt.links.new(noise.outputs["Factor"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    elif procedural == "grass":
        noise = nt.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 6.5
        noise.inputs["Detail"].default_value = 4.0
        nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
        mix = nt.nodes.new("ShaderNodeMixRGB")
        mix.inputs["Color1"].default_value = (*exact_srgb_to_lin((0.26, 0.56, 0.22)), 1.0)
        mix.inputs["Color2"].default_value = (*exact_srgb_to_lin((0.36, 0.68, 0.28)), 1.0)
        nt.links.new(noise.outputs["Factor"], mix.inputs["Factor"])
        nt.links.new(mix.outputs["Color"], bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = 0.72


def likely_clamp(v):
    return max(0.0, min(1.0, float(v)))


TEXTURE_MEAN_SRGB = {
    "grass_col.jpg":    (0.378, 0.426, 0.190),
    "concrete_col.jpg": (0.722, 0.722, 0.722),
    "asphalt_col.jpg":  (0.256, 0.260, 0.279),
}


def _apply_cc0_texture(mat, nt, bsdf, col_file, nrm_file, tint_srgb=None,
                       scale=0.08, nrm_strength=0.35, rough_val=0.78):
    """Wire packed CC0 ambientCG PBR ground textures via BOX projection (no UV unwrap needed).

    Keeps real CC0 tactile surface detail while softly tinting/mixing toward the stylized
    palette color so ground reads clean and cohesive with chunky R6 characters.
    """
    col_path = TEXTURES_DIR / col_file
    nrm_path = TEXTURES_DIR / nrm_file
    if not (col_path.exists() and nrm_path.exists()):
        return False

    for sock_name in ("Base Color", "Normal"):
        inp = bsdf.inputs.get(sock_name)
        if inp is not None and inp.is_linked:
            for link in list(inp.links):
                nt.links.remove(link)

    tc = nt.nodes.new("ShaderNodeTexCoord")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (scale, scale, scale)
    nt.links.new(tc.outputs["Object"], mapping.inputs["Vector"])

    img_col = bpy.data.images.load(str(col_path), check_existing=True)
    img_col.colorspace_settings.name = "sRGB"
    img_col.pack()
    tex_col = nt.nodes.new("ShaderNodeTexImage")
    tex_col.name = "CC0_Color"
    tex_col.image = img_col
    tex_col.projection = "BOX"
    tex_col.projection_blend = 0.25
    nt.links.new(mapping.outputs["Vector"], tex_col.inputs["Vector"])

    img_nrm = bpy.data.images.load(str(nrm_path), check_existing=True)
    img_nrm.colorspace_settings.name = "Non-Color"
    img_nrm.pack()
    tex_nrm = nt.nodes.new("ShaderNodeTexImage")
    tex_nrm.name = "CC0_Normal"
    tex_nrm.image = img_nrm
    tex_nrm.projection = "BOX"
    tex_nrm.projection_blend = 0.25
    nt.links.new(mapping.outputs["Vector"], tex_nrm.inputs["Vector"])

    if tint_srgb is not None:
        tgt_lin = exact_srgb_to_lin(tint_srgb)
        mean_lin = exact_srgb_to_lin(TEXTURE_MEAN_SRGB.get(col_file, (0.5, 0.5, 0.5)))
        mul_lin = tuple(tgt_lin[k] / max(mean_lin[k], 0.02) for k in range(3))
        mul = nt.nodes.new("ShaderNodeMixRGB")
        mul.blend_type = "MULTIPLY"
        mul.inputs["Fac"].default_value = 1.0
        mul.inputs["Color2"].default_value = (*mul_lin, 1.0)
        nt.links.new(tex_col.outputs["Color"], mul.inputs["Color1"])
        # Gentle stylized softening toward the clean target tone (keeps ~76% CC0 detail)
        soft = nt.nodes.new("ShaderNodeMixRGB")
        soft.blend_type = "MIX"
        soft.inputs["Fac"].default_value = 0.24
        soft.inputs["Color2"].default_value = (*tgt_lin, 1.0)
        nt.links.new(mul.outputs["Color"], soft.inputs["Color1"])
        nt.links.new(soft.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        nt.links.new(tex_col.outputs["Color"], bsdf.inputs["Base Color"])

    nrm_map = nt.nodes.new("ShaderNodeNormalMap")
    nrm_map.space = "TANGENT"
    nrm_map.inputs["Strength"].default_value = nrm_strength
    nt.links.new(tex_nrm.outputs["Color"], nrm_map.inputs["Color"])
    nt.links.new(nrm_map.outputs["Normal"], bsdf.inputs["Normal"])

    bsdf.inputs["Roughness"].default_value = rough_val
    mat["cc0_color_file"] = col_file
    mat["cc0_nrm_file"] = nrm_file
    mat["cc0_box_projection"] = True
    return True


def make_pbr_mat(name, color, preset=None, roughness=0.62, metallic=0.0,
                 emission=0.0, emission_color=None, specular=0.25,
                 procedural=None, alpha=1.0):
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    if nt is None:
        mat.use_nodes = True
        nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if bsdf is None:
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        out = nt.nodes.get("Material Output") or nt.nodes.new("ShaderNodeOutputMaterial")
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    lin = exact_srgb_to_lin(color)
    bsdf.inputs["Base Color"].default_value = (*lin, 1.0)

    if preset and preset in MATERIAL_PRESETS:
        r, m, sp, sss_w, sss_s, cw, cr, sw, sr = MATERIAL_PRESETS[preset]
    else:
        r, m, sp = roughness, metallic, specular
        sss_w = sss_s = cw = cr = sw = sr = 0.0

    bsdf.inputs["Roughness"].default_value = r
    bsdf.inputs["Metallic"].default_value = m
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = sp
    if "Subsurface Weight" in bsdf.inputs:
        bsdf.inputs["Subsurface Weight"].default_value = sss_w
    if "Subsurface Scale" in bsdf.inputs:
        bsdf.inputs["Subsurface Scale"].default_value = sss_s
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = cw
    if "Coat Roughness" in bsdf.inputs:
        bsdf.inputs["Coat Roughness"].default_value = cr
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = sw
    if "Sheen Roughness" in bsdf.inputs:
        bsdf.inputs["Sheen Roughness"].default_value = sr

    if emission > 0:
        ec = exact_srgb_to_lin(emission_color or color)
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = (*ec, 1.0)
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = emission

    if procedural:
        _apply_procedural(mat, nt, bsdf, lin, procedural)

    if alpha < 1.0:
        if "Alpha" in bsdf.inputs:
            bsdf.inputs["Alpha"].default_value = alpha
        mat.surface_render_method = "BLENDED"

    return mat


def make_mat(name, color, roughness=0.62, metallic=0.0, emission=0.0,
             emission_color=None, specular=0.25):
    """Backwards-compatible thin alias forwarding to make_pbr_mat."""
    return make_pbr_mat(name, color, roughness=roughness, metallic=metallic,
                        emission=emission, emission_color=emission_color,
                        specular=specular)


def make_hair_mat(name="Mat_Hair", color=(0.88, 0.89, 0.92)):
    """Mat_Hair 4-node gradient chain: Generated.Z -> ColorRamp -> Base Color."""
    mat = make_pbr_mat(name, color, preset="hair")
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], ramp.inputs["Factor"])
    lin = exact_srgb_to_lin(color)
    els = ramp.color_ramp.elements
    els[0].position = 0.0
    els[0].color = (*_lin_scale(lin, 0.82), 1.0)
    els[1].position = 1.0
    els[1].color = (*_lin_scale(lin, 1.10), 1.0)
    mid = els.new(0.55)
    mid.color = (*lin, 1.0)
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def make_face_mat(name="Mat_Face"):
    """Lit Hybrid Face (replaces flat Emission=1.0): FaceTexture -> Principled BSDF + Transparent Mix."""
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    if nt is None:
        mat.use_nodes = True
        nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    mix = nt.nodes.new("ShaderNodeMixShader")
    transp = nt.nodes.new("ShaderNodeBsdfTransparent")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.name = "FaceBSDF"
    bsdf.inputs["Roughness"].default_value = 0.55
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.12
    if "Emission Strength" in bsdf.inputs:
        bsdf.inputs["Emission Strength"].default_value = 0.22
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.name = "FaceTexture"
    default_face = OUT_DIR / "faces" / "dark_neutral.png"
    if default_face.exists():
        tex.image = bpy.data.images.load(str(default_face), check_existing=True)
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if "Emission Color" in bsdf.inputs:
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
    nt.links.new(tex.outputs["Alpha"], mix.inputs[0])
    nt.links.new(transp.outputs["BSDF"], mix.inputs[1])
    nt.links.new(bsdf.outputs["BSDF"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
    mat.surface_render_method = "BLENDED"
    return mat


def make_torso_print_mat(name="Mat_TorsoPrint", base_color=(0.10, 0.10, 0.14)):
    """2D clothing print slot mixing base cloth color with optional TorsoPrintTex via Tex.Alpha."""
    mat = make_pbr_mat(name, base_color, preset="cloth")
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    lin = exact_srgb_to_lin(base_color)
    tc = nt.nodes.new("ShaderNodeTexCoord")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.name = "TorsoPrintTex"
    blank = bpy.data.images.new("TorsoPrintBlank", 4, 4, alpha=True)
    blank.pixels = [0.0] * (4 * 4 * 4)
    blank.update()
    blank.pack()
    tex.image = blank
    nt.links.new(tc.outputs["UV"], tex.inputs["Vector"])
    mix = nt.nodes.new("ShaderNodeMixRGB")
    mix.inputs["Color1"].default_value = (*lin, 1.0)
    nt.links.new(tex.outputs["Alpha"], mix.inputs["Factor"])
    nt.links.new(tex.outputs["Color"], mix.inputs["Color2"])
    nt.links.new(mix.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


# -----------------------------------------------------------------------------
# 2.2 Outfit Print PNG Templates (pure-stdlib PNG writer fallback when no PIL)
# -----------------------------------------------------------------------------
class PixelCanvas:
    """Tiny RGBA raster canvas with pure-stdlib PNG export (512x512 clothing prints)."""

    def __init__(self, w=512, h=512):
        self.w = w
        self.h = h
        self.buf = bytearray(w * h * 4)

    def _blend_px(self, x, y, rgba):
        if x < 0 or y < 0 or x >= self.w or y >= self.h:
            return
        r, g, b, a = rgba
        if a <= 0:
            return
        i = (y * self.w + x) * 4
        if a >= 255:
            self.buf[i] = r
            self.buf[i + 1] = g
            self.buf[i + 2] = b
            self.buf[i + 3] = 255
            return
        da = self.buf[i + 3]
        if da == 0:
            self.buf[i] = r
            self.buf[i + 1] = g
            self.buf[i + 2] = b
            self.buf[i + 3] = a
            return
        sa = a / 255.0
        daf = da / 255.0
        oa = sa + daf * (1.0 - sa)
        if oa <= 0:
            return
        self.buf[i] = int(max(0, min(255, (r * sa + self.buf[i] * daf * (1.0 - sa)) / oa)))
        self.buf[i + 1] = int(max(0, min(255, (g * sa + self.buf[i + 1] * daf * (1.0 - sa)) / oa)))
        self.buf[i + 2] = int(max(0, min(255, (b * sa + self.buf[i + 2] * daf * (1.0 - sa)) / oa)))
        self.buf[i + 3] = int(max(0, min(255, oa * 255)))

    def rect(self, x0, y0, x1, y1, rgba):
        x0, x1 = max(0, int(min(x0, x1))), min(self.w, int(max(x0, x1)))
        y0, y1 = max(0, int(min(y0, y1))), min(self.h, int(max(y0, y1)))
        for y in range(y0, y1):
            for x in range(x0, x1):
                self._blend_px(x, y, rgba)

    def circle(self, cx, cy, r, rgba):
        r2 = r * r
        x0, x1 = max(0, int(cx - r)), min(self.w, int(cx + r) + 1)
        y0, y1 = max(0, int(cy - r)), min(self.h, int(cy + r) + 1)
        for y in range(y0, y1):
            for x in range(x0, x1):
                if (x - cx) ** 2 + (y - cy) ** 2 <= r2:
                    self._blend_px(x, y, rgba)

    def ellipse(self, cx, cy, rx, ry, rgba):
        x0, x1 = max(0, int(cx - rx)), min(self.w, int(cx + rx) + 1)
        y0, y1 = max(0, int(cy - ry)), min(self.h, int(cy + ry) + 1)
        for y in range(y0, y1):
            for x in range(x0, x1):
                if ((x - cx) / max(rx, 1e-3)) ** 2 + ((y - cy) / max(ry, 1e-3)) ** 2 <= 1.0:
                    self._blend_px(x, y, rgba)

    def poly(self, pts, rgba):
        """Scanline fill for simple polygon (list of (x,y))."""
        if not pts:
            return
        ys = [p[1] for p in pts]
        y_min = max(0, int(math.floor(min(ys))))
        y_max = min(self.h - 1, int(math.ceil(max(ys))))
        n = len(pts)
        for y in range(y_min, y_max + 1):
            xs = []
            for i in range(n):
                x0, y0 = pts[i]
                x1, y1 = pts[(i + 1) % n]
                if y0 == y1:
                    continue
                if (y0 <= y < y1) or (y1 <= y < y0):
                    t = (y - y0) / (y1 - y0)
                    xs.append(x0 + t * (x1 - x0))
            xs.sort()
            for i in range(0, len(xs) - 1, 2):
                for x in range(max(0, int(round(xs[i]))), min(self.w, int(round(xs[i + 1])) + 1)):
                    self._blend_px(x, y, rgba)

    def line(self, x0, y0, x1, y1, width, rgba):
        dist = math.hypot(x1 - x0, y1 - y0)
        steps = max(1, int(dist))
        for i in range(steps + 1):
            t = i / steps
            self.circle(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, width * 0.5, rgba)

    def save(self, path: pathlib.Path):
        def chunk(tag, data):
            c = struct.pack(">I", len(data)) + tag + data
            return c + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

        raw = bytearray()
        stride = self.w * 4
        for y in range(self.h):
            raw.append(0)
            raw.extend(self.buf[y * stride:(y + 1) * stride])
        png = b"\x89PNG\r\n\x1a\n"
        png += chunk(b"IHDR", struct.pack(">IIBBBBB", self.w, self.h, 8, 6, 0, 0, 0))
        png += chunk(b"IDAT", zlib.compress(bytes(raw), 9))
        png += chunk(b"IEND", b"")
        path.write_bytes(png)


def generate_outfit_prints(out_dir=None):
    """Generate 8 crisp 512x512 RGBA clothing print templates into assets/blender/outfits/."""
    out_dir = pathlib.Path(out_dir or OUTFITS_DIR)
    out_dir.mkdir(parents=True, exist_ok=True)
    paths = {}

    def C(r, g, b, a=255):
        return (r, g, b, a)

    # 1. tee
    cv = PixelCanvas()
    ink = C(26, 26, 34, 235)
    accent = C(255, 255, 255, 220)
    soft = C(255, 255, 255, 60)
    cv.poly([(70, 80), (190, 70), (322, 70), (442, 80), (460, 160), (430, 168), (410, 120), (410, 490), (102, 490), (102, 120), (82, 168), (52, 160)], soft)
    # crew neck rib
    cv.ellipse(256, 66, 88, 36, ink)
    cv.ellipse(256, 66, 62, 24, C(0, 0, 0, 0))
    # pocket + stitch
    cv.rect(322, 180, 392, 262, accent)
    cv.rect(328, 186, 386, 256, C(0, 0, 0, 0))
    cv.rect(322, 180, 392, 186, ink)
    cv.rect(322, 256, 392, 262, ink)
    cv.rect(322, 180, 328, 262, ink)
    cv.rect(386, 180, 392, 262, ink)
    # chest badge
    cv.circle(176, 212, 30, accent)
    cv.circle(176, 212, 18, accent)
    # hem + sleeve seams
    cv.rect(100, 476, 412, 486, ink)
    cv.rect(98, 112, 108, 490, C(26, 26, 34, 90))
    cv.rect(404, 112, 414, 490, C(26, 26, 34, 90))
    paths["tee"] = out_dir / "tee.png"
    cv.save(paths["tee"])

    # 2. jacket_open
    cv = PixelCanvas()
    dark = C(34, 42, 68, 235)
    mid = C(48, 60, 96, 240)
    trim = C(226, 196, 118, 240)
    cv.poly([(70, 70), (204, 86), (188, 492), (54, 470)], dark)
    cv.poly([(442, 70), (308, 86), (324, 492), (458, 470)], dark)
    cv.poly([(92, 92), (196, 104), (184, 476), (76, 460)], mid)
    cv.poly([(420, 92), (316, 104), (328, 476), (436, 460)], mid)
    # lapels
    cv.poly([(204, 86), (274, 160), (238, 244), (188, 232)], mid)
    cv.poly([(308, 86), (238, 160), (274, 244), (324, 232)], mid)
    cv.line(204, 86, 274, 160, 6, trim)
    cv.line(308, 86, 238, 160, 6, trim)
    # buttons / zipper edge
    cv.line(196, 240, 184, 470, 5, trim)
    cv.line(316, 240, 328, 470, 5, trim)
    for by in (260, 330, 400):
        cv.circle(212, by, 8, trim)
    # pocket welts
    for px in (96, 384):
        cv.rect(px, 382, px + 54, 394, trim)
    paths["jacket_open"] = out_dir / "jacket_open.png"
    cv.save(paths["jacket_open"])

    # 3. blazer_tie
    cv = PixelCanvas()
    navy = C(24, 32, 58, 240)
    navy_l = C(38, 50, 86, 240)
    shirt = C(242, 242, 246, 245)
    tie = C(190, 34, 44, 250)
    gold = C(230, 198, 112, 245)
    cv.poly([(60, 66), (216, 72), (256, 250), (196, 492), (48, 472)], navy)
    cv.poly([(452, 66), (296, 72), (256, 250), (316, 492), (464, 472)], navy)
    cv.poly([(196, 72), (316, 72), (256, 250)], shirt)
    cv.poly([(84, 92), (210, 86), (196, 236), (72, 210)], navy_l)
    cv.poly([(428, 92), (302, 86), (316, 236), (440, 210)], navy_l)
    cv.line(210, 86, 256, 250, 6, gold)
    cv.line(302, 86, 256, 250, 6, gold)
    # tie knot + blade
    cv.poly([(232, 86), (280, 86), (272, 136), (240, 136)], tie)
    cv.poly([(242, 136), (270, 136), (288, 330), (256, 388), (224, 330)], tie)
    for i in range(4):
        cv.line(240, 180 + i * 42, 272, 164 + i * 42, 5, C(230, 70, 78, 240))
    # pocket square
    cv.poly([(360, 196), (410, 196), (398, 176), (370, 176)], shirt)
    paths["blazer_tie"] = out_dir / "blazer_tie.png"
    cv.save(paths["blazer_tie"])

    # 4. hoodie
    cv = PixelCanvas()
    fab = C(242, 124, 48, 238)
    fab_d = C(204, 92, 30, 240)
    fab_l = C(255, 160, 84, 240)
    white = C(246, 242, 234, 235)
    # hood shape around neck
    cv.poly([(110, 40), (226, 108), (286, 108), (402, 40), (442, 96), (316, 186), (256, 162), (196, 186), (70, 96)], fab)
    cv.poly([(148, 66), (232, 130), (280, 130), (364, 66), (386, 100), (300, 160), (256, 140), (212, 160), (126, 100)], fab_d)
    cv.ellipse(256, 92, 64, 28, C(0, 0, 0, 0))
    # drawstrings
    cv.line(226, 130, 212, 262, 9, white)
    cv.line(286, 130, 300, 278, 9, white)
    cv.circle(212, 266, 9, white)
    cv.circle(300, 282, 9, white)
    # kangaroo pocket
    cv.poly([(140, 348), (372, 348), (404, 462), (108, 462)], fab_d)
    cv.poly([(156, 360), (356, 360), (382, 450), (130, 450)], fab_l)
    cv.poly([(146, 352), (366, 352), (396, 456), (116, 456)], C(0, 0, 0, 0))
    cv.poly([(146, 352), (366, 352), (396, 456), (116, 456)], fab_d)
    cv.poly([(160, 366), (352, 366), (376, 442), (136, 442)], fab)
    # ribbed hem
    cv.rect(70, 470, 442, 496, fab_d)
    for x in range(82, 438, 22):
        cv.rect(x, 472, x + 6, 494, fab_l)
    # chest emblem
    cv.circle(256, 250, 46, white)
    cv.circle(256, 250, 30, fab_d)
    paths["hoodie"] = out_dir / "hoodie.png"
    cv.save(paths["hoodie"])

    # 5. uniform
    cv = PixelCanvas()
    base = C(58, 112, 182, 235)
    dark = C(36, 76, 134, 245)
    white = C(244, 244, 246, 245)
    gold = C(238, 202, 92, 245)
    # shirt base + collar
    cv.poly([(88, 76), (256, 112), (424, 76), (452, 168), (424, 184), (412, 492), (100, 492), (88, 184), (60, 168)], base)
    cv.poly([(86, 70), (226, 104), (206, 172), (78, 136)], dark)
    cv.poly([(426, 70), (286, 104), (306, 172), (434, 136)], dark)
    cv.poly([(196, 104), (256, 148), (316, 104), (294, 174), (256, 160), (218, 174)], white)
    # button placket
    cv.rect(246, 150, 266, 488, dark)
    for by in (186, 262, 338, 414):
        cv.circle(256, by, 9, gold)
    # chest pocket + pen
    cv.rect(336, 214, 408, 286, dark)
    cv.rect(342, 220, 402, 280, base)
    cv.rect(356, 200, 366, 236, white)
    cv.rect(374, 200, 384, 236, gold)
    # epaulets
    cv.poly([(92, 96), (176, 84), (180, 104), (96, 122)], dark)
    cv.poly([(420, 96), (336, 84), (332, 104), (416, 122)], dark)
    cv.line(104, 106, 132, 100, 6, gold)
    cv.line(408, 106, 380, 100, 6, gold)
    cv.line(138, 100, 162, 94, 6, white)
    cv.line(374, 100, 350, 94, 6, white)
    # hem
    cv.rect(100, 478, 412, 490, dark)
    paths["uniform"] = out_dir / "uniform.png"
    cv.save(paths["uniform"])

    # 6. cardigan
    cv = PixelCanvas()
    knit = C(206, 168, 118, 232)
    knit_d = C(166, 128, 84, 240)
    knit_l = C(232, 202, 158, 238)
    btn = C(92, 58, 32, 245)
    cv.poly([(66, 72), (214, 92), (196, 492), (48, 470)], knit)
    cv.poly([(446, 72), (298, 92), (316, 492), (464, 470)], knit)
    # vertical knit ribs
    for x in (76, 106, 136, 166, 346, 376, 406, 436):
        cv.rect(x, 90 if x < 256 else 90, x + 8, 474, knit_d if x % 4 == 0 else knit_l)
    # neckline rib + placket
    cv.poly([(214, 92), (256, 170), (298, 92), (284, 86), (256, 140), (228, 86)], knit_d)
    cv.rect(200, 150, 224, 488, knit_d)
    cv.rect(288, 150, 312, 488, knit_d)
    # buttons
    for by in (196, 276, 356, 436):
        cv.circle(318, by, 10, btn)
        cv.circle(314, by - 3, 3, C(210, 180, 140, 220))
    # patch pockets
    cv.rect(92, 366, 176, 448, knit_d)
    cv.rect(104, 378, 164, 436, knit_l)
    cv.rect(336, 366, 420, 448, knit_d)
    cv.rect(348, 378, 408, 436, knit_l)
    # ribbed hem
    cv.rect(50, 462, 462, 494, knit_d)
    for x in range(62, 456, 16):
        cv.rect(x, 466, x + 5, 490, knit)
    paths["cardigan"] = out_dir / "cardigan.png"
    cv.save(paths["cardigan"])

    # 7. onesie
    cv = PixelCanvas()
    pastel = C(146, 208, 232, 232)
    pastel_d = C(104, 172, 204, 240)
    cream = C(250, 238, 184, 242)
    peach = C(248, 160, 150, 238)
    # soft rounded belly suit
    cv.poly([(152, 34), (360, 34), (392, 114), (436, 228), (408, 258), (386, 218), (388, 490), (124, 490), (126, 218), (104, 258), (76, 228), (120, 114)], pastel)
    # neckline + snap placket
    cv.ellipse(256, 44, 74, 30, C(0, 0, 0, 0))
    cv.poly([(154, 36), (256, 108), (358, 36), (336, 30), (256, 84), (176, 30)], pastel_d)
    cv.rect(246, 100, 266, 486, pastel_d)
    for by in (138, 236, 334, 432):
        cv.circle(256, by, 9, cream)
    # star belly motif
    pts = []
    for i in range(10):
        ang = -math.pi / 2 + i * math.pi / 5
        rad = 66 if i % 2 == 0 else 28
        pts.append((256 + math.cos(ang) * rad, 276 + math.sin(ang) * rad))
    cv.poly(pts, cream)
    cv.circle(256, 276, 16, peach)
    # bottom snap gusset tabs
    cv.rect(124, 462, 194, 494, pastel_d)
    cv.rect(318, 462, 388, 494, pastel_d)
    for x in (146, 172, 340, 366):
        cv.circle(x, 478, 8, cream)
    # leg cuff stripes
    cv.rect(124, 446, 388, 460, cream)
    paths["onesie"] = out_dir / "onesie.png"
    cv.save(paths["onesie"])

    # 8. hero_emblem
    cv = PixelCanvas()
    gold = C(246, 198, 62, 248)
    gold_d = C(196, 146, 30, 248)
    red = C(214, 46, 46, 248)
    blue = C(42, 132, 224, 248)
    white = C(250, 250, 250, 248)
    # shoulder wing stripes
    for sx in (-1, 1):
        base_x = 256 + sx * 190
        for k in range(3):
            y = 120 + k * 44
            pts = [
                (base_x, y - 14),
                (base_x + sx * 74, y - 46),
                (base_x + sx * 74, y - 16),
                (base_x, y + 12),
            ]
            cv.poly(pts, gold if k % 2 == 0 else red)
    # central shield crest
    shield = [(256, 92), (366, 128), (354, 286), (256, 414), (158, 286), (146, 128)]
    cv.poly(shield, gold_d)
    shield_in = [(256, 110), (346, 140), (336, 278), (256, 386), (176, 278), (166, 140)]
    cv.poly(shield_in, blue)
    # lightning bolt
    bolt = [(282, 142), (208, 270), (252, 270), (224, 358), (312, 232), (264, 232), (300, 142)]
    cv.poly(bolt, gold)
    cv.poly([(266, 160), (232, 250), (260, 250), (238, 322), (288, 244), (258, 244), (282, 160)], white)
    # rim circle emblem
    cv.circle(256, 278, 26, red)
    cv.circle(256, 278, 14, gold)
    paths["hero_emblem"] = out_dir / "hero_emblem.png"
    cv.save(paths["hero_emblem"])

    return paths


# -----------------------------------------------------------------------------
# Geometry Helpers
# -----------------------------------------------------------------------------
def add_from_pydata(name, verts, faces, mat, col=None, loc=(0, 0, 0), rot=(0, 0, 0),
                    mats=None, face_mats=None, smooth_angle=None, recalc=True):
    me = bpy.data.meshes.new(name + "_Mesh")
    me.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    me.update()
    if recalc:
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = Vector(loc)
    obj.rotation_euler = Euler(rot, "XYZ")
    if mats:
        for m in mats:
            me.materials.append(m)
        if face_mats:
            for i, p in enumerate(me.polygons):
                if i < len(face_mats):
                    p.material_index = face_mats[i]
    elif mat:
        me.materials.append(mat)
    if smooth_angle is not None:
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        try:
            bpy.ops.object.shade_smooth_by_angle(angle=math.radians(smooth_angle))
        except Exception:
            bpy.ops.object.shade_smooth()
    link_to_col(obj, col)
    return obj


def add_beveled_box(name, size, loc, mat, bevel=0.04, segments=2, col=None,
                    rot=(0, 0, 0), hard_surface=True):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (size[0], size[1], size[2])
    apply_scale_only(obj)
    if hard_surface:
        apply_hard_surface_normals(obj, bevel_width=bevel, segments=segments, angle_deg=35.0)
    else:
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        try:
            bpy.ops.object.shade_smooth_by_angle(angle=math.radians(35.0))
        except Exception:
            pass
    if mat:
        obj.data.materials.append(mat)
    link_to_col(obj, col)
    return obj


def add_cylinder(name, radius, depth, loc, mat, col=None, rot=(0, 0, 0), vertices=16,
                 smooth=True, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth,
                                        location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    if scale != (1, 1, 1):
        obj.scale = scale
        apply_scale_only(obj)
    if smooth:
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        try:
            bpy.ops.object.shade_smooth_by_angle(angle=math.radians(38.0))
        except Exception:
            pass
    if mat:
        obj.data.materials.append(mat)
    link_to_col(obj, col)
    return obj


def add_cone(name, radius1, radius2, depth, loc, mat, col=None, vertices=12,
             rot=(0, 0, 0), smooth=True):
    bpy.ops.mesh.primitive_cone_add(vertices=vertices, radius1=radius1, radius2=radius2,
                                    depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    if smooth:
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        try:
            bpy.ops.object.shade_smooth_by_angle(angle=math.radians(35.0))
        except Exception:
            pass
    if mat:
        obj.data.materials.append(mat)
    link_to_col(obj, col)
    return obj


def add_uv_sphere(name, radius, loc, mat, col=None, segments=16, rings=10,
                  scale=(1, 1, 1), rot=(0, 0, 0), smooth=True):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, radius=radius,
                                         location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    if scale != (1, 1, 1):
        obj.scale = scale
        apply_scale_only(obj)
    if smooth:
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        try:
            bpy.ops.object.shade_smooth()
        except Exception:
            pass
    if mat:
        obj.data.materials.append(mat)
    link_to_col(obj, col)
    return obj


def add_ico_sphere(name, radius, loc, mat, col=None, subdivisions=2, scale=(1, 1, 1),
                   rot=(0, 0, 0), smooth=True, jitter=0.0, seed=0):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdivisions, radius=radius,
                                          location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    if jitter > 0.0:
        rng = random.Random(seed)
        for v in obj.data.vertices:
            f = 1.0 + rng.uniform(-jitter, jitter)
            v.co = v.co * f
        obj.data.update()
    if scale != (1, 1, 1):
        obj.scale = scale
        apply_scale_only(obj)
    if smooth:
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        try:
            bpy.ops.object.shade_smooth()
        except Exception:
            pass
    if mat:
        obj.data.materials.append(mat)
    link_to_col(obj, col)
    return obj


def add_torus(name, major_radius, minor_radius, loc, mat, col=None,
              rot=(0, 0, 0), major_segments=24, minor_segments=10):
    bpy.ops.mesh.primitive_torus_add(major_radius=major_radius, minor_radius=minor_radius,
                                     major_segments=major_segments, minor_segments=minor_segments,
                                     location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    try:
        bpy.ops.object.shade_smooth()
    except Exception:
        pass
    if mat:
        obj.data.materials.append(mat)
    link_to_col(obj, col)
    return obj


def add_ring_band(name, r_outer, r_inner, z0, z1, mat, col=None, segments=32, loc=(0, 0, 0)):
    """Hollow circular band (annular cylinder) from z0..z1."""
    verts = []
    for i in range(segments):
        a = 2 * math.pi * i / segments
        x, y = math.cos(a), math.sin(a)
        verts.append((x * r_outer, y * r_outer, z0))
        verts.append((x * r_outer, y * r_outer, z1))
        verts.append((x * r_inner, y * r_inner, z0))
        verts.append((x * r_inner, y * r_inner, z1))
    faces = []
    for i in range(segments):
        j = (i + 1) % segments
        a = i * 4
        b = j * 4
        # outer wall
        faces.append((a + 0, b + 0, b + 1, a + 1))
        # inner wall
        faces.append((a + 2, a + 3, b + 3, b + 2))
        # top
        faces.append((a + 1, b + 1, b + 3, a + 3))
        # bottom
        faces.append((a + 0, a + 2, b + 2, b + 0))
    return add_from_pydata(name, verts, faces, mat, col, loc=loc, smooth_angle=35.0)


def add_annular_decal(name, r_outer, r_inner, z, mat, col=None, segments=48, loc=(0, 0, 0)):
    """Flat painted ring decal on floor (no thickness, facing +Z)."""
    verts = []
    for i in range(segments):
        a = 2 * math.pi * i / segments
        verts.append((math.cos(a) * r_outer, math.sin(a) * r_outer, 0.0))
        verts.append((math.cos(a) * r_inner, math.sin(a) * r_inner, 0.0))
    faces = []
    for i in range(segments):
        j = (i + 1) % segments
        a, b = i * 2, j * 2
        faces.append((a, b, b + 1, a + 1))
    return add_from_pydata(name, verts, faces, mat, col, loc=(loc[0], loc[1], z), recalc=False)


def join_objects(objs, name, col, mark_asset=True, origin=(0.0, 0.0, 0.0),
                 origin_mode="ground_center", smooth_angle_deg=38.0, is_vfx=False):
    objs = [o for o in objs if o is not None]
    if not objs:
        raise ValueError(f"No objects to join for {name}")
    # Convert ONLY non-mesh objects (curves/text) so mesh bevel modifiers are NOT baked early
    mesh_objs = []
    for o in objs:
        if o.type != "MESH":
            bpy.ops.object.select_all(action="DESELECT")
            o.select_set(True)
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.convert(target="MESH")
            o = bpy.context.active_object
        mesh_objs.append(o)
    objs = mesh_objs
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    res = bpy.context.active_object
    res.name = name
    res.data.name = name + "_Mesh"
    apply_scale_only(res)
    # Bake current world transform into vertices so local mesh coords match authored world coords
    mw = res.matrix_world.copy()
    me = res.data
    for v in me.vertices:
        v.co = mw @ v.co
    me.update()
    res.matrix_world = Matrix.Identity(4)
    if origin_mode != "keep":
        normalize_origin(res, origin_mode)
    bpy.ops.object.select_all(action="DESELECT")
    res.select_set(True)
    bpy.context.view_layer.objects.active = res
    try:
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(smooth_angle_deg))
    except Exception:
        bpy.ops.object.shade_smooth()
    if is_vfx:
        try:
            res.visible_shadow = False
        except Exception:
            pass
    link_to_col(res, col)
    if mark_asset:
        res.asset_mark()
    return res


def add_hair_blade(name, spine_pts, widths, thicknesses, mat, col, sharp_ridges=True):
    """Sharp faceted diamond-section hair blade hugging the skull (radial thickness axis)."""
    # Densify spine by inserting midpoints (keeps exact endpoints/dims, raises poly detail)
    raw_pts = [Vector(p) for p in spine_pts]
    raw_w = list(widths)
    raw_t = list(thicknesses)
    pts, widths, thicknesses = [], [], []
    for i in range(len(raw_pts)):
        pts.append(raw_pts[i])
        widths.append(raw_w[i] if i < len(raw_w) else raw_w[-1])
        thicknesses.append(raw_t[i] if i < len(raw_t) else raw_t[-1])
        if i < len(raw_pts) - 1:
            pts.append((raw_pts[i] + raw_pts[i + 1]) * 0.5)
            widths.append(0.5 * (raw_w[min(i, len(raw_w) - 1)] + raw_w[min(i + 1, len(raw_w) - 1)]))
            thicknesses.append(0.5 * (raw_t[min(i, len(raw_t) - 1)] + raw_t[min(i + 1, len(raw_t) - 1)]))
    n = len(pts)
    bm = bmesh.new()
    rings = []
    v_corner = {}
    for i, p in enumerate(pts):
        if i == 0:
            t = pts[1] - pts[0]
        elif i == n - 1:
            t = pts[-1] - pts[-2]
        else:
            t = pts[i + 1] - pts[i - 1]
        if t.length < 1e-5:
            t = Vector((0, 0, -1))
        t.normalize()
        radial = p.normalized() if p.length > 1e-4 else Vector((0, 0, 1))
        n_axis = radial - t * radial.dot(t)
        if n_axis.length < 1e-4:
            n_axis = Vector((0, 0, 1)) - t * t.z
            if n_axis.length < 1e-4:
                n_axis = Vector((1, 0, 0))
        n_axis.normalize()
        s_axis = t.cross(n_axis)
        s_axis.normalize()
        w = widths[i] if i < len(widths) else widths[-1]
        th = thicknesses[i] if i < len(thicknesses) else thicknesses[-1]
        v0 = bm.verts.new(p + s_axis * (w * 0.5))
        v1 = bm.verts.new(p + n_axis * (th * 0.5))
        v2 = bm.verts.new(p - s_axis * (w * 0.5))
        v3 = bm.verts.new(p - n_axis * (th * 0.5))
        v_corner[v0] = 0
        v_corner[v1] = 1
        v_corner[v2] = 2
        v_corner[v3] = 3
        rings.append((v0, v1, v2, v3))
    ring_idx = []
    for i in range(n - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(4):
            f = bm.faces.new((r0[k], r0[(k + 1) % 4], r1[(k + 1) % 4], r1[k]))
            ring_idx.append((f, i))
    bm.faces.new(tuple(reversed(rings[0])))
    # razor tip
    tip_dir = (pts[-1] - pts[-2])
    if tip_dir.length < 1e-5:
        tip_dir = Vector((0, 0, -1))
    tip = bm.verts.new(pts[-1] + tip_dir.normalized() * 0.02)
    rlast = rings[-1]
    for k in range(4):
        bm.faces.new((rlast[k], rlast[(k + 1) % 4], tip))
    # mark side/longitudinal ridge edges sharp
    if sharp_ridges:
        bm.edges.ensure_lookup_table()
        for e in bm.edges:
            a, b = e.verts
            if a in v_corner and b in v_corner and v_corner[a] == v_corner[b]:
                # same corner index => longitudinal ridge (only if consecutive rings; approximate by both in corner map)
                e.smooth = False
    me = bpy.data.meshes.new(name + "_Mesh")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    if mat:
        me.materials.append(mat)
    link_to_col(obj, col)
    return obj


def add_poly_tube(name, pts, widths, thicknesses, mat, col=None, ref_up=(0, 0, 1),
                  sides=4, sharp_ridges=True, tip=True, tip_len=0.03):
    """Generic tapered faceted polyline tube (lightning bolts, flame tongues, ridges)."""
    pts = [Vector(p) for p in pts]
    n = len(pts)
    bm = bmesh.new()
    rings = []
    corner_tags = {}
    for i, p in enumerate(pts):
        if i == 0:
            t = pts[1] - pts[0]
        elif i == n - 1:
            t = pts[-1] - pts[-2]
        else:
            t = pts[i + 1] - pts[i - 1]
        if t.length < 1e-5:
            t = Vector((0, 0, 1))
        t.normalize()
        up = Vector(ref_up)
        if abs(up.dot(t)) > 0.9:
            up = Vector((1, 0, 0)) if abs(t.x) < 0.8 else Vector((0, 1, 0))
        n_axis = up - t * up.dot(t)
        if n_axis.length < 1e-4:
            n_axis = Vector((1, 0, 0))
        n_axis.normalize()
        s_axis = t.cross(n_axis)
        s_axis.normalize()
        w = widths[i] if i < len(widths) else widths[-1]
        th = thicknesses[i] if i < len(thicknesses) else thicknesses[-1]
        if sides == 4:
            local = [s_axis * (w * 0.5), n_axis * (th * 0.5), -s_axis * (w * 0.5), -n_axis * (th * 0.5)]
        else:
            local = []
            for k in range(sides):
                ang = 2 * math.pi * k / sides
                local.append(s_axis * (math.cos(ang) * w * 0.5) + n_axis * (math.sin(ang) * th * 0.5))
        ring = []
        for k, off in enumerate(local):
            v = bm.verts.new(p + off)
            corner_tags[v] = k
            ring.append(v)
        rings.append(ring)
    for i in range(n - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(sides):
            bm.faces.new((r0[k], r0[(k + 1) % sides], r1[(k + 1) % sides], r1[k]))
    bm.faces.new(tuple(reversed(rings[0])))
    if tip:
        td = pts[-1] - pts[-2] if n > 1 else Vector((0, 0, 1))
        if td.length < 1e-5:
            td = Vector((0, 0, 1))
        tip_v = bm.verts.new(pts[-1] + td.normalized() * tip_len)
        rlast = rings[-1]
        for k in range(sides):
            bm.faces.new((rlast[k], rlast[(k + 1) % sides], tip_v))
    else:
        bm.faces.new(tuple(rings[-1]))
    if sharp_ridges:
        for e in bm.edges:
            a, b = e.verts
            if a in corner_tags and b in corner_tags and corner_tags[a] == corner_tags[b]:
                e.smooth = False
    me = bpy.data.meshes.new(name + "_Mesh")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    if mat:
        me.materials.append(mat)
    link_to_col(obj, col)
    return obj


def add_text_mesh(name, text, size, loc, mat, col=None, rot=(math.radians(90), 0, 0),
                  extrude=0.02, align_x="CENTER", align_y="CENTER"):
    cu = bpy.data.curves.new(name + "_curve", type="FONT")
    cu.body = text
    cu.size = size
    cu.extrude = extrude
    cu.resolution_u = 2
    cu.align_x = align_x
    cu.align_y = align_y
    obj = bpy.data.objects.new(name, cu)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = Vector(loc)
    obj.rotation_euler = Euler(rot, "XYZ")
    if mat:
        cu.materials.append(mat)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.convert(target="MESH")
    obj = bpy.context.active_object
    obj.name = name
    link_to_col(obj, col)
    return obj


# =============================================================================
# 2.3 BouxR6 Rig v2 Geometry + BouxR6_Crowd
# =============================================================================
def add_r6_head(name, loc, mat, col, segments=32, bevel_width=0.24, bevel_segments=4):
    """Classic Roblox R6 rounded cylinder-pill head (1.28 wide x 1.24 tall)."""
    bpy.ops.mesh.primitive_cylinder_add(vertices=segments, radius=0.64, depth=1.24, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    bev = obj.modifiers.new("Bevel", "BEVEL")
    bev.width = bevel_width
    bev.segments = bevel_segments
    bev.limit_method = "ANGLE"
    bev.harden_normals = True
    wn = obj.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL")
    wn.keep_sharp = True
    wn.weight = 50
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    try:
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(38.0))
    except Exception:
        bpy.ops.object.shade_smooth()
    obj.data.materials.append(mat)
    link_to_col(obj, col)
    return obj


def add_curved_face_card(name, mat_face, col, radius=0.646, half_angle_deg=44.0,
                         z_bottom=4.03, z_top=5.17, segs=12, rows=4,
                         z_offset=0.0, small=False):
    """Curved cylindrical arc face card: u=0 at viewer-left (-X), v=0 bottom."""
    verts = []
    uvs = []
    ha = math.radians(half_angle_deg)
    for j in range(rows + 1):
        t_z = j / rows
        z = (z_bottom + z_offset) + (z_top - z_bottom) * t_z
        for i in range(segs + 1):
            t = i / segs
            ang = -ha + 2.0 * ha * t  # -44deg (x<0, viewer left) -> +44deg (x>0)
            x = radius * math.sin(ang)
            y = -radius * math.cos(ang)
            verts.append((x, y, z))
            uvs.append((t, t_z))
    faces = []
    for j in range(rows):
        for i in range(segs):
            a = j * (segs + 1) + i
            b = a + 1
            c = (j + 1) * (segs + 1) + i + 1
            d = (j + 1) * (segs + 1) + i
            faces.append((a, b, c, d))
    me = bpy.data.meshes.new(name + "_Mesh")
    me.from_pydata(verts, [], faces)
    me.update()
    uv_layer = me.uv_layers.new(name="UVMap")
    for poly in me.polygons:
        for li in poly.loop_indices:
            vi = me.loops[li].vertex_index
            uv_layer.data[li].uv = uvs[vi]
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    me.materials.append(mat_face)
    try:
        obj.visible_shadow = False
    except Exception:
        pass
    link_to_col(obj, col)
    return obj


def setup_torso_print_slot(obj, mat_print):
    """Assign slot 1 print material to front -Y face with planar UV [0..1]x[0..1]."""
    me = obj.data
    me.materials.append(mat_print)
    uv_layer = me.uv_layers.active or me.uv_layers.new(name="UVMap")
    for poly in me.polygons:
        c = poly.center
        if poly.normal.y < -0.9 and abs(c.x) < 0.1 and abs(c.z) < 0.1:
            poly.material_index = 1
            for li in poly.loop_indices:
                vi = me.loops[li].vertex_index
                co = me.vertices[vi].co
                u = (co.x + 1.0) * 0.5
                v = (co.z + 1.0) * 0.5
                uv_layer.data[li].uv = (u, v)
    me.update()


def create_armature(name, data_name, col):
    arm_data = bpy.data.armatures.new(data_name)
    arm = bpy.data.objects.new(name, arm_data)
    col.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    def bone(bname, head, tail, parent=None):
        b = eb.new(bname)
        b.head = Vector(head)
        b.tail = Vector(tail)
        if parent:
            b.parent = parent
        return b

    b_root = bone("Root", (0, 0, 2.0), (0, 0, 2.5))
    b_torso = bone("Torso", (0, 0, 2.0), (0, 0, 4.0), b_root)
    bone("Head", (0, 0, 4.0), (0, 0, 5.2), b_torso)
    bone("Arm.L", (1.48, 0, 3.88), (1.48, 0, 2.0), b_torso)
    bone("Arm.R", (-1.48, 0, 3.88), (-1.48, 0, 2.0), b_torso)
    bone("Leg.L", (0.50, 0, 2.0), (0.50, 0, 0.0), b_root)
    bone("Leg.R", (-0.50, 0, 2.0), (-0.50, 0, 0.0), b_root)
    bpy.ops.object.mode_set(mode="OBJECT")
    return arm


def attach_to_bone(obj, arm, bone_name):
    obj.parent = arm
    obj.parent_type = "BONE"
    obj.parent_bone = bone_name
    b = arm.data.bones[bone_name]
    obj.matrix_parent_inverse = (
        arm.matrix_world @ b.matrix_local @ Matrix.Translation((0, b.length, 0))
    ).inverted()


def build_bouxr6_v2(scene, col_rig):
    mat_skin = make_pbr_mat("Mat_Skin", (0.94, 0.79, 0.67), preset="skin")
    mat_torso = make_pbr_mat("Mat_Torso", (0.10, 0.10, 0.14), preset="cloth")
    mat_torso_print = make_torso_print_mat("Mat_TorsoPrint", base_color=(0.10, 0.10, 0.14))
    mat_sleeve = make_pbr_mat("Mat_Sleeve", (0.42, 0.08, 0.68), preset="cloth")
    mat_pants = make_pbr_mat("Mat_Pants", (0.09, 0.10, 0.14), preset="cloth")
    mat_shoe = make_pbr_mat("Mat_Shoe", (0.10, 0.11, 0.16), preset="shoe")
    mat_trim = make_pbr_mat("Mat_Trim", (0.929, 0.922, 0.902), preset="cloth")
    mat_belt = make_pbr_mat("Mat_Belt", (0.14, 0.09, 0.06), preset="shoe")
    mat_belt.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.45
    mat_gold = make_pbr_mat("Mat_Gold", (0.94, 0.74, 0.20), preset="gold")
    mat_glowcuff = make_pbr_mat("Mat_GlowCuff", (0.15, 0.98, 0.55), roughness=0.2,
                                emission=5.5, specular=0.3)
    mat_face = make_face_mat("Mat_Face")

    arm = create_armature("BouxR6_Rig", "BouxR6_Armature", col_rig)

    # Torso with print slot
    torso = add_beveled_box("BouxR6_Torso", (2.0, 1.0, 2.0), (0, 0, 3.0), mat_torso,
                            bevel=0.05, segments=2, col=col_rig)
    setup_torso_print_slot(torso, mat_torso_print)

    # Neck cylinder Ø0.56 x 0.24 at z=4.02
    neck = add_cylinder("BouxR6_Neck", 0.28, 0.24, (0, 0, 4.02), mat_skin, col_rig,
                        vertices=20)

    # Belt + gold buckle joined into one multi-material mesh
    belt_parts = [
        add_beveled_box("BouxR6_BeltBand", (2.06, 1.06, 0.16), (0, 0, 2.08), mat_belt,
                        bevel=0.03, segments=1, col=None),
        add_beveled_box("BouxR6_Buckle", (0.34, 0.10, 0.22), (0, -0.52, 2.08), mat_gold,
                        bevel=0.02, segments=1, col=None),
    ]
    belt = join_objects(belt_parts, "BouxR6_Belt", col_rig, mark_asset=False,
                        origin_mode="keep", smooth_angle_deg=40.0)

    lapel_l = add_beveled_box("BouxR6_LapelL", (0.58, 1.05, 2.02), (0.71, 0, 3.00), mat_sleeve,
                              bevel=0.04, segments=1, col=col_rig)
    lapel_r = add_beveled_box("BouxR6_LapelR", (0.58, 1.05, 2.02), (-0.71, 0, 3.00), mat_sleeve,
                              bevel=0.04, segments=1, col=col_rig)
    collar = add_beveled_box("BouxR6_Collar", (1.45, 1.08, 0.14), (0, 0, 3.96), mat_trim,
                             bevel=0.04, segments=1, col=col_rig)

    head = add_r6_head("BouxR6_Head", (0, 0, 4.62), mat_skin, col_rig)
    face = add_curved_face_card("BouxR6_Face", mat_face, col_rig, radius=0.646,
                                half_angle_deg=53.5, z_bottom=4.03, z_top=5.17,
                                segs=16, rows=4)

    # Arms: split sleeve + slim cuff + skin hand
    arm_l = add_beveled_box("BouxR6_ArmL", (0.98, 0.98, 1.58), (1.49, 0, 3.20), mat_sleeve,
                            bevel=0.05, segments=1, col=col_rig)
    arm_r = add_beveled_box("BouxR6_ArmR", (0.98, 0.98, 1.58), (-1.49, 0, 3.20), mat_sleeve,
                            bevel=0.05, segments=1, col=col_rig)
    cuff_l = add_beveled_box("BouxR6_CuffL", (1.00, 1.00, 0.08), (1.49, 0, 2.37), mat_trim,
                             bevel=0.018, segments=1, col=col_rig)
    cuff_r = add_beveled_box("BouxR6_CuffR", (1.00, 1.00, 0.08), (-1.49, 0, 2.37), mat_trim,
                             bevel=0.018, segments=1, col=col_rig)
    hand_l = add_beveled_box("BouxR6_HandL", (0.90, 0.90, 0.36), (1.49, 0, 2.16), mat_skin,
                             bevel=0.06, segments=1, col=col_rig)
    hand_r = add_beveled_box("BouxR6_HandR", (0.90, 0.90, 0.36), (-1.49, 0, 2.16), mat_skin,
                             bevel=0.06, segments=1, col=col_rig)
    glow_cuff = add_beveled_box("BouxR6_GlowCuff", (1.04, 1.04, 0.10), (-1.49, 0, 2.37), mat_glowcuff,
                                bevel=0.02, segments=1, col=col_rig)
    glow_cuff.hide_render = True
    glow_cuff.hide_viewport = True

    # Legs: split pants + two-tone shoe + sole
    leg_l = add_beveled_box("BouxR6_LegL", (0.98, 0.98, 1.62), (0.50, 0, 1.17), mat_pants,
                            bevel=0.05, segments=1, col=col_rig)
    leg_r = add_beveled_box("BouxR6_LegR", (0.98, 0.98, 1.62), (-0.50, 0, 1.17), mat_pants,
                            bevel=0.05, segments=1, col=col_rig)
    shoe_l = add_beveled_box("BouxR6_ShoeL", (0.98, 1.12, 0.28), (0.50, -0.07, 0.22), mat_shoe,
                             bevel=0.05, segments=1, col=col_rig)
    shoe_r = add_beveled_box("BouxR6_ShoeR", (0.98, 1.12, 0.28), (-0.50, -0.07, 0.22), mat_shoe,
                             bevel=0.05, segments=1, col=col_rig)
    sole_l = add_beveled_box("BouxR6_SoleL", (1.00, 1.14, 0.08), (0.50, -0.07, 0.04), mat_trim,
                             bevel=0.02, segments=1, col=col_rig)
    sole_r = add_beveled_box("BouxR6_SoleR", (1.00, 1.14, 0.08), (-0.50, -0.07, 0.04), mat_trim,
                             bevel=0.02, segments=1, col=col_rig)

    pairs = [
        (torso, "Torso"), (neck, "Head"), (belt, "Torso"),
        (lapel_l, "Torso"), (lapel_r, "Torso"), (collar, "Torso"),
        (head, "Head"), (face, "Head"),
        (arm_l, "Arm.L"), (arm_r, "Arm.R"),
        (cuff_l, "Arm.L"), (cuff_r, "Arm.R"),
        (hand_l, "Arm.L"), (hand_r, "Arm.R"),
        (glow_cuff, "Arm.R"),
        (leg_l, "Leg.L"), (leg_r, "Leg.R"),
        (shoe_l, "Leg.L"), (shoe_r, "Leg.R"),
        (sole_l, "Leg.L"), (sole_r, "Leg.R"),
    ]
    for obj, bn in pairs:
        attach_to_bone(obj, arm, bn)
    col_rig.asset_mark()
    return arm


def build_crowd_rig(scene, col_crowd):
    """Simplified ~350-poly crowd R6 rig (BouxR6_Crowd): same 7 bones, muted palette."""
    mat_crowd_skin = make_pbr_mat("Mat_CrowdSkin", (0.74, 0.63, 0.54), roughness=0.72, specular=0.15)
    mat_crowd_torso = make_pbr_mat("Mat_CrowdTorso", (0.33, 0.37, 0.45), roughness=0.72, specular=0.15)
    mat_crowd_pants = make_pbr_mat("Mat_CrowdPants", (0.24, 0.26, 0.32), roughness=0.72, specular=0.15)
    mat_crowd_shoe = make_pbr_mat("Mat_CrowdShoe", (0.16, 0.16, 0.19), roughness=0.72, specular=0.15)
    for m in (mat_crowd_skin, mat_crowd_torso, mat_crowd_pants, mat_crowd_shoe):
        bsdf = m.node_tree.nodes["Principled BSDF"]
        if "Sheen Weight" in bsdf.inputs:
            bsdf.inputs["Sheen Weight"].default_value = 0.0
    mat_face = bpy.data.materials.get("Mat_Face")
    if mat_face is None:
        mat_face = make_face_mat("Mat_CrowdFace")

    arm = create_armature("BouxR6_Crowd_Rig", "BouxR6_Crowd_Armature", col_crowd)

    torso = add_beveled_box("CrowdR6_Torso", (2.0, 1.0, 2.0), (0, 0, 3.0), mat_crowd_torso,
                            bevel=0.06, segments=1, col=col_crowd, hard_surface=True)
    head = add_r6_head("CrowdR6_Head", (0, 0, 4.62), mat_crowd_skin, col_crowd,
                       segments=16, bevel_width=0.24, bevel_segments=1)
    face = add_curved_face_card("CrowdR6_Face", mat_face, col_crowd,
                                radius=0.647, half_angle_deg=28.0,
                                z_bottom=4.34, z_top=4.96, segs=4, rows=2)
    parts = [torso, head, face]

    # Clean beveled R6 blocks matching BouxR6 arm + cuff + hand silhouette
    for sx, suffix, bone_name in ((1.0, "L", "Arm.L"), (-1.0, "R", "Arm.R")):
        x = 1.49 * sx
        arm_obj = add_beveled_box(f"CrowdR6_Arm{suffix}", (0.98, 0.98, 1.56), (x, 0, 3.21),
                                  mat_crowd_torso, bevel=0.05, segments=1,
                                  col=col_crowd, hard_surface=True)
        cuff_obj = add_beveled_box(f"CrowdR6_Cuff{suffix}", (1.02, 1.02, 0.12), (x, 0, 2.37),
                                   mat_crowd_torso, bevel=0.03, segments=1,
                                   col=col_crowd, hard_surface=True)
        hand_obj = add_beveled_box(f"CrowdR6_Hand{suffix}", (0.90, 0.90, 0.30), (x, 0, 2.16),
                                   mat_crowd_skin, bevel=0.06, segments=1,
                                   col=col_crowd, hard_surface=True)
        for part in (arm_obj, cuff_obj, hand_obj):
            attach_to_bone(part, arm, bone_name)
            parts.append(part)

    # Single leg block + flat sole
    leg_l = add_beveled_box("CrowdR6_LegL", (0.98, 0.98, 1.92), (0.50, 0, 1.0), mat_crowd_pants,
                            bevel=0.05, segments=1, col=col_crowd, hard_surface=True)
    leg_r = add_beveled_box("CrowdR6_LegR", (0.98, 0.98, 1.92), (-0.50, 0, 1.0), mat_crowd_pants,
                            bevel=0.05, segments=1, col=col_crowd, hard_surface=True)
    sole_l = add_beveled_box("CrowdR6_SoleL", (1.00, 1.14, 0.08), (0.50, -0.07, 0.04), mat_crowd_shoe,
                             bevel=0.02, segments=1, col=col_crowd, hard_surface=True)
    sole_r = add_beveled_box("CrowdR6_SoleR", (1.00, 1.14, 0.08), (-0.50, -0.07, 0.04), mat_crowd_shoe,
                             bevel=0.02, segments=1, col=col_crowd, hard_surface=True)

    for obj, bn in ((torso, "Torso"), (head, "Head"), (face, "Head"),
                    (leg_l, "Leg.L"), (leg_r, "Leg.R"),
                    (sole_l, "Leg.L"), (sole_r, "Leg.R")):
        attach_to_bone(obj, arm, bn)
    col_crowd.asset_mark()
    return arm


# =============================================================================
# 2.4 Hair Library — 8 Faceted Anime Hair Styles
# =============================================================================
def _mirror_pts(pts):
    return [(-p[0], p[1], p[2]) for p in pts]


def make_skull_cap(mat, col, radius=0.675, center=(0.0, 0.0, 0.0),
                   hairline_z=0.36, front_cut_y=None, bottom_z=-0.55):
    """Full snug rounded-cylinder scalp cap covering the entire upper hemisphere of the
    R6 cylinder head (top + upper sides + back down to neck), with a clean front hairline
    over the upper forehead (above brows/eyes) and temple curves flowing into sides/back."""
    cx, cy, cz = center
    R = radius
    # R6 head: radius 0.64, top bevel r=0.24 around (r=0.40, z=0.38), flat top z=0.62.
    # Cap: outer R=0.675, bevel r=0.275 around (r=0.40, z=0.385), top z=0.66 (~0.035 clearance)
    r0 = 0.40
    z_bev = 0.385
    R_bev = R - r0
    z_top = z_bev + R_bev
    rim_lip = 0.038  # inward rim lip tucks flush into head (R - lip = 0.637 < 0.64)
    z_wall_top = 0.40
    ang_start = math.asin(max(-1.0, min(1.0, (z_wall_top - z_bev) / R_bev)))
    n_phi = 32
    n_wall = 3
    n_bev = 5

    def rim_z(abs_phi):
        a = math.degrees(abs_phi)
        if a <= 42.0:
            return hairline_z
        if a >= 70.0:
            return bottom_z
        t = (a - 42.0) / 28.0
        t = t * t * (3.0 - 2.0 * t)
        return hairline_z * (1.0 - t) + bottom_z * t

    phis = [2.0 * math.pi * i / n_phi for i in range(n_phi)]
    signed_phis = [p if p <= math.pi else p - 2.0 * math.pi for p in phis]

    bm = bmesh.new()
    rings = []

    def add_ring(pts):
        ring = [bm.verts.new((cx + x, cy + y, cz + z)) for (x, y, z) in pts]
        rings.append(ring)
        return ring

    # Vertical wall rings from style rim up to wall top
    for wi in range(n_wall + 1):
        s = wi / n_wall
        pts = []
        for phi, sphi in zip(phis, signed_phis):
            zb = rim_z(abs(sphi))
            z = zb + s * (z_wall_top - zb)
            pts.append((R * math.sin(phi), -R * math.cos(phi), z))
        add_ring(pts)

    # Rounded top bevel rings
    for bi in range(1, n_bev + 1):
        a = ang_start + (math.pi * 0.5 - ang_start) * (bi / n_bev)
        r = r0 + R_bev * math.cos(a)
        z = z_bev + R_bev * math.sin(a)
        add_ring([(r * math.sin(phi), -r * math.cos(phi), z) for phi in phis])

    # Top crown ring + slightly domed center vertex
    r_top_ring = 0.16
    add_ring([(r_top_ring * math.sin(phi), -r_top_ring * math.cos(phi), z_top + 0.008)
              for phi in phis])
    v_top = bm.verts.new((cx, cy, cz + z_top + 0.012))

    # Inward rim lip ring tucked flush against head
    lip_verts = []
    for phi, sphi in zip(phis, signed_phis):
        zb = rim_z(abs(sphi))
        r_in = R - rim_lip
        lip_verts.append(bm.verts.new((cx + r_in * math.sin(phi),
                                       cy - r_in * math.cos(phi),
                                       cz + zb + 0.015)))

    # Outer surface quads
    for ri in range(len(rings) - 1):
        r_a = rings[ri]
        r_b = rings[ri + 1]
        for i in range(n_phi):
            j = (i + 1) % n_phi
            bm.faces.new((r_a[i], r_a[j], r_b[j], r_b[i]))
    # Top fan
    r_last = rings[-1]
    for i in range(n_phi):
        j = (i + 1) % n_phi
        bm.faces.new((r_last[i], r_last[j], v_top))
    # Bottom rim lip strip
    r_rim = rings[0]
    for i in range(n_phi):
        j = (i + 1) % n_phi
        bm.faces.new((r_rim[i], r_rim[j], lip_verts[j], lip_verts[i]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new("hair_cap_Mesh")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new("hair_cap", me)
    bpy.context.scene.collection.objects.link(obj)
    if mat:
        me.materials.append(mat)
    link_to_col(obj, col)
    return obj


def make_bang_spine(x_root, x_mid, x_tip, z_bottom, z_root=0.63, y_root=-0.26,
                    y_mid=-0.52, y_face=-0.68, y_tip=-0.71):
    # Full sculpted chunky anime base taper; keeps exact root/mid/tip landmarks
    p_face = ((x_mid + x_tip) * 0.52, y_face, 0.56)
    p_tip = (x_tip, y_tip, z_bottom + 0.02)
    p_upper = (
        p_face[0] + (p_tip[0] - p_face[0]) * 0.58,
        p_face[1] + (p_tip[1] - p_face[1]) * 0.58,
        p_face[2] + (p_tip[2] - p_face[2]) * 0.58,
    )
    return [
        (x_root, y_root, z_root),
        (x_mid, y_mid, 0.60),
        p_face,
        p_upper,
        p_tip,
    ], [0.24, 0.30, 0.28, 0.15, 0.035], [0.11, 0.135, 0.125, 0.065, 0.02]


def make_back_blade(x_root, x_mid, x_low, x_tip, y_root, y_mid, y_low, y_tip,
                    z_root, z_mid, z_low, z_tip, widths=None, thicknesses=None):
    pts = [
        (x_root, y_root, z_root),
        (x_mid, y_mid, z_mid),
        (x_low, y_low, z_low),
        (x_tip, y_tip, z_tip),
    ]
    ws = widths or [0.28, 0.34, 0.28, 0.02]
    ts = thicknesses or [0.11, 0.13, 0.11, 0.01]
    return pts, ws, ts


def build_hair_style(style_name, mat_hair, mat_gold, col_hair):
    cap_bottom = -0.55
    if style_name == "hair_bob":
        cap_bottom = -0.40
    elif style_name in ("hair_ponytail", "hair_bun"):
        cap_bottom = -0.30
    parts = [make_skull_cap(mat_hair, col_hair, bottom_z=cap_bottom)]
    blades = []  # list of (spine, widths, thicknesses)

    def add(spine, widths, thicknesses, sharp=True):
        blades.append((spine, widths, thicknesses, sharp))

    def full_spike(p0, p1, p2, w=(0.30, 0.26, 0.14, 0.035), t=(0.12, 0.105, 0.06, 0.02)):
        """Chunky sculpted anime spike with smooth full-taper profile (exact endpoints)."""
        p0v, p1v, p2v = Vector(p0), Vector(p1), Vector(p2)
        pm = p1v.lerp(p2v, 0.62)
        return [tuple(p0v), tuple(p1v), tuple(pm), tuple(p2v)], list(w), list(t)

    if style_name == "hair_spiky":
        for xr, xm, xt, zb in (
            (-0.28, -0.42, -0.52, 0.28),
            (-0.14, -0.24, -0.31, 0.32),
            (0.02, 0.04, 0.08, 0.34),
            (0.16, 0.26, 0.30, 0.31),
            (0.30, 0.44, 0.53, 0.28),
        ):
            y_root = -0.24 if abs(xr) > 0.25 else -0.30
            sp, ws, ts = make_bang_spine(xr, xm, xt, zb, y_root=y_root)
            add(sp, ws, ts)
        # 4 crown flared spikes (z_max <= 0.96 local) — fuller sculpted base taper
        for sp, ws, ts in (
            full_spike((-0.06, 0.02, 0.60), (-0.26, 0.14, 0.76), (-0.50, 0.24, 0.90),
                       (0.34, 0.30, 0.16, 0.038), (0.14, 0.12, 0.062, 0.02)),
            full_spike((0.06, 0.02, 0.60), (0.26, 0.14, 0.76), (0.50, 0.24, 0.90),
                       (0.34, 0.30, 0.16, 0.038), (0.14, 0.12, 0.062, 0.02)),
            full_spike((0.0, 0.14, 0.62), (0.0, 0.46, 0.80), (0.0, 0.76, 0.92),
                       (0.36, 0.30, 0.16, 0.038), (0.14, 0.125, 0.064, 0.02)),
            full_spike((-0.04, 0.22, 0.60), (0.16, 0.44, 0.78), (0.34, 0.62, 0.90),
                       (0.32, 0.27, 0.15, 0.036), (0.13, 0.115, 0.06, 0.02)),
        ):
            add(sp, ws, ts)
        # temple locks -> overall width ~1.58
        for s in (-1, 1):
            sp, ws, ts = full_spike((0.34 * s, -0.06, 0.55), (0.64 * s, -0.10, 0.22), (0.78 * s, -0.06, -0.18),
                                    (0.28, 0.32, 0.17, 0.038), (0.13, 0.145, 0.065, 0.02))
            add(sp, ws, ts)
        # layered back blades
        add([(0.0, 0.56, 0.48), (0.0, 0.66, 0.16), (0.0, 0.68, -0.22), (0.0, 0.67, -0.34), (0.0, 0.64, -0.44)],
            [0.32, 0.38, 0.36, 0.20, 0.036], [0.13, 0.15, 0.14, 0.075, 0.02])
        for s in (-1, 1):
            for x1, x2, ylow in ((0.24, 0.32, 0.58), (0.46, 0.60, 0.42), (0.62, 0.72, 0.24)):
                add([(0.26 * s, 0.44, 0.50), (0.40 * s, 0.46, 0.16),
                     (x1 * s, ylow, -0.22), (x1 * 1.06 * s, ylow - 0.02, -0.34), (x2 * s, ylow - 0.05, -0.40)],
                    [0.32, 0.38, 0.36, 0.20, 0.036], [0.13, 0.15, 0.14, 0.075, 0.02])

    elif style_name == "hair_swept":
        # Wide asymmetric left-to-right fringe clearing brow
        add([(-0.34, -0.26, 0.62), (-0.18, -0.54, 0.58), (0.10, -0.70, 0.48), (0.56, -0.68, 0.30)],
            [0.24, 0.28, 0.24, 0.02], [0.09, 0.11, 0.10, 0.01])
        add([(-0.30, -0.24, 0.60), (-0.08, -0.52, 0.58), (0.20, -0.70, 0.50), (0.62, -0.62, 0.30)],
            [0.20, 0.24, 0.20, 0.02], [0.08, 0.10, 0.09, 0.01])
        add([(-0.16, -0.28, 0.62), (0.06, -0.54, 0.58), (0.34, -0.71, 0.52), (0.52, -0.70, 0.34)],
            [0.18, 0.22, 0.18, 0.02], [0.08, 0.10, 0.09, 0.01])
        add([(-0.36, -0.18, 0.58), (-0.52, -0.52, 0.52), (-0.30, -0.70, 0.44), (0.06, -0.71, 0.32)],
            [0.18, 0.22, 0.18, 0.02], [0.08, 0.10, 0.09, 0.01])
        # right side tapered lock & temple locks
        add([(0.38, -0.14, 0.54), (0.66, -0.32, 0.26), (0.78, -0.22, -0.22)],
            [0.22, 0.26, 0.02], [0.10, 0.11, 0.01])
        add([(-0.38, -0.06, 0.54), (-0.66, -0.14, 0.20), (-0.79, -0.08, -0.24)],
            [0.22, 0.26, 0.02], [0.10, 0.11, 0.01])
        # crown sweep ridge from left to right
        add([(-0.30, -0.12, 0.64), (-0.06, 0.10, 0.72), (0.26, 0.20, 0.66), (0.54, 0.12, 0.50)],
            [0.20, 0.26, 0.22, 0.02], [0.08, 0.10, 0.09, 0.01])
        add([(-0.28, 0.10, 0.62), (-0.04, 0.36, 0.68), (0.30, 0.42, 0.56), (0.56, 0.28, 0.36)],
            [0.20, 0.26, 0.22, 0.02], [0.08, 0.10, 0.09, 0.01])
        # side-tapered back
        add([(0.0, 0.56, 0.48), (0.02, 0.68, 0.16), (0.0, 0.68, -0.20), (0.0, 0.62, -0.44)],
            [0.28, 0.34, 0.30, 0.02], [0.11, 0.13, 0.11, 0.01])
        for s in (-1, 1):
            for x1, x2, ylow in ((0.26, 0.36, 0.58), (0.48, 0.62, 0.40), (0.64, 0.74, 0.24)):
                add([(0.26 * s, 0.44, 0.50), (0.42 * s, 0.46, 0.14),
                     (x1 * s, ylow, -0.20), (x2 * s, ylow - 0.06, -0.42)],
                    [0.28, 0.34, 0.30, 0.02], [0.11, 0.13, 0.11, 0.01])

    elif style_name == "hair_long_wave":
        # bang trio
        for xr, xm, xt, zb in ((-0.22, -0.32, -0.36, 0.31), (0.0, 0.0, 0.02, 0.32), (0.22, 0.32, 0.36, 0.30)):
            sp, ws, ts = make_bang_spine(xr, xm, xt, zb, y_root=-0.28)
            add(sp, ws, ts)
        # sculpted side framing locks (lower tips flare |x|>=0.74, y<=0.48)
        for s in (-1, 1):
            add([(0.38 * s, -0.26, 0.56), (0.58 * s, -0.42, 0.16), (0.68 * s, -0.34, -0.34),
                 (0.72 * s, -0.26, -0.82), (0.74 * s, -0.16, -1.06)],
                [0.22, 0.26, 0.22, 0.14, 0.02], [0.10, 0.12, 0.12, 0.09, 0.01])
            # outer back flowing locks -> z=-1.18, |x|>=0.74, y<=0.48
            add([(0.40 * s, 0.46, 0.48), (0.58 * s, 0.46, 0.05), (0.68 * s, 0.44, -0.42),
                 (0.73 * s, 0.42, -0.92), (0.76 * s, 0.40, -1.16)],
                [0.24, 0.28, 0.24, 0.16, 0.02], [0.10, 0.12, 0.11, 0.09, 0.01])
            add([(0.26 * s, 0.50, 0.48), (0.44 * s, 0.52, 0.08), (0.56 * s, 0.46, -0.40),
                 (0.66 * s, 0.42, -0.80), (0.74 * s, 0.40, -1.00)],
                [0.22, 0.26, 0.22, 0.15, 0.02], [0.10, 0.12, 0.11, 0.09, 0.01])
        # layered back locks
        add([(0.0, 0.56, 0.46), (0.0, 0.64, 0.02), (0.0, 0.58, -0.42), (0.0, 0.52, -0.78)],
            [0.28, 0.34, 0.30, 0.02], [0.11, 0.13, 0.11, 0.01])
        for s in (-1, 1):
            add([(0.16 * s, 0.54, 0.46), (0.32 * s, 0.60, 0.04), (0.46 * s, 0.52, -0.40),
                 (0.60 * s, 0.46, -0.80), (0.66 * s, 0.44, -1.02)],
                [0.26, 0.32, 0.30, 0.22, 0.02], [0.10, 0.12, 0.12, 0.10, 0.01])

    elif style_name == "hair_bob":
        # straight blunt bangs
        for i, x in enumerate((-0.44, -0.22, 0.0, 0.22, 0.44)):
            xr = x * 0.55
            sp, ws, ts = make_bang_spine(xr, x * 0.9, x, 0.29 + (0.02 if i in (0, 4) else 0.0),
                                         y_root=-0.26 if abs(x) > 0.35 else -0.30)
            add(sp, ws, ts)
        # inward-curled faceted shells (chin-length z=-0.46)
        for s in (-1, 1):
            add([(0.42 * s, -0.26, 0.54), (0.63 * s, -0.42, 0.18), (0.73 * s, -0.34, -0.20),
                 (0.73 * s, -0.26, -0.42), (0.67 * s, -0.18, -0.44)],
                [0.24, 0.28, 0.26, 0.22, 0.02], [0.10, 0.12, 0.12, 0.10, 0.01])
        # back shells around skull curling inward
        for ang_deg in range(-120, 121, 30):
            a = math.radians(ang_deg)
            sx, sy = math.sin(a), math.cos(a)
            if sy < -0.1:
                continue
            add([(sx * 0.30, sy * 0.30, 0.56), (sx * 0.64, sy * 0.64, 0.18),
                 (sx * 0.68, sy * 0.68, -0.22), (sx * 0.66, sy * 0.66, -0.42),
                 (sx * 0.60, sy * 0.60, -0.44)],
                [0.24, 0.28, 0.28, 0.22, 0.02], [0.10, 0.12, 0.12, 0.10, 0.01])

    elif style_name == "hair_ponytail":
        for xr, xm, xt, zb in ((-0.22, -0.34, -0.40, 0.31), (0.0, 0.0, 0.02, 0.32), (0.22, 0.34, 0.40, 0.30)):
            sp, ws, ts = make_bang_spine(xr, xm, xt, zb, y_root=-0.28)
            add(sp, ws, ts)
        # temple locks -> width ~1.58
        for s in (-1, 1):
            add([(0.36 * s, -0.10, 0.54), (0.66 * s, -0.16, 0.20), (0.79 * s, -0.10, -0.20)],
                [0.22, 0.26, 0.02], [0.10, 0.11, 0.01])
        # hair tie band at (0, 0.72, 0.46)
        tie = add_torus("hair_tie_band", 0.15, 0.055, (0, 0.72, 0.46), mat_gold,
                        col=None, rot=(math.radians(90), 0, 0), major_segments=18, minor_segments=8)
        parts.append(tie)
        # swept tail arching y=0.72..1.18, min_z_tail >= -0.80 local
        add([(0.0, 0.64, 0.48), (0.0, 0.88, 0.52), (0.0, 1.04, 0.36),
             (0.0, 1.09, 0.00), (0.0, 1.04, -0.42), (0.0, 0.92, -0.74)],
            [0.24, 0.40, 0.42, 0.36, 0.28, 0.02], [0.15, 0.19, 0.19, 0.17, 0.13, 0.01])
        for s in (-1, 1):
            add([(0.14 * s, 0.68, 0.46), (0.28 * s, 0.86, 0.42), (0.32 * s, 0.98, 0.04),
                 (0.26 * s, 0.96, -0.48), (0.18 * s, 0.86, -0.72)],
                [0.16, 0.22, 0.22, 0.18, 0.02], [0.11, 0.13, 0.13, 0.11, 0.01])
            add([(0.30 * s, 0.40, 0.50), (0.46 * s, 0.46, 0.20),
                 (0.52 * s, 0.44, -0.15), (0.50 * s, 0.42, -0.42)],
                [0.20, 0.26, 0.22, 0.02], [0.09, 0.11, 0.09, 0.01])

    elif style_name == "hair_messy":
        for xr, xm, xt, zb, yr in (
            (-0.30, -0.44, -0.54, 0.29, -0.24),
            (-0.14, -0.26, -0.34, 0.33, -0.30),
            (0.02, 0.06, 0.12, 0.31, -0.28),
            (0.18, 0.28, 0.34, 0.34, -0.30),
            (0.32, 0.46, 0.55, 0.28, -0.24),
        ):
            sp, ws, ts = make_bang_spine(xr, xm, xt, zb, y_root=yr)
            add(sp, ws, ts)
        # distinct cowlick tuft (z_max=1.02) and asymmetric crossed crown tips — fuller sculpted base
        for sp, ws, ts in (
            full_spike((0.04, 0.02, 0.62), (0.14, 0.10, 0.82), (0.12, 0.24, 0.99),
                       (0.32, 0.27, 0.15, 0.038), (0.13, 0.115, 0.06, 0.02)),
            full_spike((-0.08, 0.14, 0.60), (-0.34, 0.24, 0.78), (-0.58, 0.30, 0.88),
                       (0.32, 0.27, 0.15, 0.036), (0.13, 0.11, 0.058, 0.02)),
            full_spike((0.10, 0.14, 0.60), (0.36, 0.28, 0.76), (0.60, 0.36, 0.84),
                       (0.32, 0.27, 0.15, 0.036), (0.13, 0.11, 0.058, 0.02)),
            full_spike((-0.06, 0.30, 0.56), (0.02, 0.56, 0.72), (0.12, 0.80, 0.78),
                       (0.32, 0.28, 0.16, 0.036), (0.13, 0.115, 0.06, 0.02)),
        ):
            add(sp, ws, ts)
        for s in (-1, 1):
            sp, ws, ts = full_spike((0.36 * s, -0.06, 0.54), (0.66 * s, -0.12, 0.20), (0.79 * s, -0.06, -0.26),
                                    (0.28, 0.32, 0.18, 0.038), (0.13, 0.145, 0.068, 0.02))
            add(sp, ws, ts)
        # medium nape back blades
        add([(0.0, 0.56, 0.48), (0.0, 0.68, 0.12), (0.0, 0.68, -0.26), (0.0, 0.65, -0.40), (0.0, 0.62, -0.48)],
            [0.32, 0.38, 0.36, 0.20, 0.036], [0.13, 0.15, 0.14, 0.075, 0.02])
        for s in (-1, 1):
            for x1, x2, ylow in ((0.24, 0.34, 0.58), (0.48, 0.62, 0.40), (0.64, 0.74, 0.24)):
                add([(0.26 * s, 0.44, 0.50), (0.40 * s, 0.46, 0.14),
                     (x1 * s, ylow, -0.24), (x1 * 1.06 * s, ylow - 0.03, -0.38), (x2 * s, ylow - 0.06, -0.46)],
                    [0.32, 0.38, 0.36, 0.20, 0.036], [0.13, 0.15, 0.14, 0.075, 0.02])

    elif style_name == "hair_slick":
        # Soft combed waves hugging the rounded scalp cap (subtle sculpt, no corrugated pipe ridges)
        R_cap = 0.678
        r_flat = 0.40
        z_bev = 0.385
        R_bev = 0.278
        z_top = z_bev + R_bev
        n_step = 4
        for x in (-0.42, -0.25, -0.085, 0.085, 0.25, 0.42):
            ax = abs(x)
            pts = []
            ws = []
            ts = []
            # Front hairline wall up to wall top
            y_wall = -math.sqrt(max(0.001, R_cap * R_cap - x * x))
            pts.append((x, y_wall, 0.37))
            pts.append((x, y_wall, 0.40))
            ws.extend([0.155, 0.175])
            ts.extend([0.036, 0.044])
            if ax <= r_flat:
                ang_max = math.pi * 0.5
            else:
                cos_am = max(-1.0, min(1.0, (ax - r_flat) / R_bev))
                ang_max = math.acos(cos_am)
            # Front bevel up to crown/top (gentle wave swell, smooth-shaded)
            for k in range(1, n_step + 1):
                a = ang_max * (k / n_step)
                r = r_flat + R_bev * math.cos(a)
                z = z_bev + R_bev * math.sin(a)
                yf = -math.sqrt(r * r - x * x) if r * r > x * x else 0.0
                pts.append((x, yf, z))
                bump = math.sin(math.pi * (k / n_step))
                ws.append(0.175 + 0.02 * bump)
                ts.append(0.042 + 0.008 * bump)
            # Flat top crossing when plane x intersects flat crown disk
            if ax < r_flat - 1e-3:
                y_top = math.sqrt(r_flat * r_flat - x * x)
                pts.append((x, y_top, z_top + 0.004))
                ws.append(0.18)
                ts.append(0.048)
            # Back bevel down to wall top
            for k in range(n_step + 1):
                a = ang_max * (1.0 - k / n_step)
                r = r_flat + R_bev * math.cos(a)
                z = z_bev + R_bev * math.sin(a)
                yb = math.sqrt(r * r - x * x) if r * r > x * x else 0.0
                pts.append((x, yb, z))
                bump = math.sin(math.pi * (k / n_step))
                ws.append(0.175 + 0.02 * bump)
                ts.append(0.042 + 0.008 * bump)
            # Back wall down to nape
            y_bwall = math.sqrt(max(0.001, R_cap * R_cap - x * x))
            pts.append((x, y_bwall, 0.15))
            pts.append((x, y_bwall, -0.12))
            pts.append((x, y_bwall, -0.34))
            ws.extend([0.16, 0.14, 0.03])
            ts.extend([0.044, 0.036, 0.016])
            blades.append((pts, ws, ts, False))
        # side sweep locks for width
        for s in (-1, 1):
            sp, ws, ts = full_spike((0.40 * s, -0.12, 0.54), (0.66 * s, -0.18, 0.20), (0.79 * s, -0.10, -0.24),
                                    (0.25, 0.30, 0.17, 0.036), (0.12, 0.135, 0.062, 0.02))
            add(sp, ws, ts)
            # lower back fill blades under comb ridges
            add([(0.34 * s, 0.58, 0.36), (0.50 * s, 0.60, 0.04), (0.58 * s, 0.56, -0.28),
                 (0.54 * s, 0.52, -0.48)],
                [0.28, 0.32, 0.28, 0.035], [0.11, 0.13, 0.115, 0.02])
            add([(0.18 * s, 0.66, 0.40), (0.30 * s, 0.70, 0.04), (0.34 * s, 0.68, -0.30),
                 (0.30 * s, 0.64, -0.48)],
                [0.28, 0.32, 0.28, 0.035], [0.11, 0.13, 0.115, 0.02])
        add([(0.0, 0.67, 0.44), (0.0, 0.70, 0.08), (0.0, 0.68, -0.28), (0.0, 0.62, -0.48)],
            [0.30, 0.34, 0.30, 0.035], [0.11, 0.13, 0.115, 0.02])

    elif style_name == "hair_bun":
        for xr, xm, xt, zb in ((-0.24, -0.36, -0.42, 0.31), (0.0, 0.0, 0.02, 0.32), (0.24, 0.36, 0.42, 0.30)):
            sp, ws, ts = make_bang_spine(xr, xm, xt, zb, y_root=-0.28)
            add(sp, ws, ts)
        for s in (-1, 1):
            add([(0.36 * s, -0.10, 0.54), (0.66 * s, -0.16, 0.20), (0.79 * s, -0.10, -0.22)],
                [0.22, 0.26, 0.02], [0.10, 0.11, 0.01])
        # sleek back hairline blades
        add([(0.0, 0.56, 0.46), (0.0, 0.66, 0.16), (0.0, 0.64, -0.22), (0.0, 0.58, -0.42)],
            [0.28, 0.32, 0.28, 0.02], [0.10, 0.12, 0.10, 0.01])
        for s in (-1, 1):
            add([(0.30 * s, 0.46, 0.46), (0.46 * s, 0.48, 0.12), (0.56 * s, 0.44, -0.22),
                 (0.54 * s, 0.40, -0.42)],
                [0.26, 0.32, 0.28, 0.02], [0.10, 0.12, 0.10, 0.01])
        # hair tie band between cap and bun
        tie = add_torus("hair_bun_tie", 0.19, 0.05, (0, 0.62, 0.54), mat_gold, col=None,
                        rot=(math.radians(90), 0, 0), major_segments=18, minor_segments=8)
        parts.append(tie)
        # bun core (low-poly faceted ico base, not raw UV sphere)
        bun_core = add_ico_sphere("hair_bun_core", 0.30, (0, 0.70, 0.60), mat_hair, col=None,
                                  subdivisions=2, scale=(1.0, 0.95, 0.92), smooth=False)
        parts.append(bun_core)
        # subtle swirled faceted ridges wrapping bun
        center = Vector((0, 0.70, 0.60))
        for k in range(5):
            pts = []
            ws = []
            ts = []
            n_s = 5
            for j in range(n_s):
                t = j / (n_s - 1)
                lat = -1.05 + 2.05 * t
                az = k * (2 * math.pi / 5) + lat * 1.35
                rx = 0.33 * math.cos(lat)
                x = center.x + rx * math.cos(az)
                y = center.y + 0.31 * math.sin(lat) * 1.0 + rx * math.sin(az) * 0.9
                z = center.z + 0.31 * math.sin(lat) * 0.92 + rx * math.sin(az) * 0.15
                pts.append((x, y, z))
                ws.append(0.16 * math.sin(math.pi * (0.15 + 0.85 * t)) + 0.02)
                ts.append(0.09 * math.sin(math.pi * (0.15 + 0.85 * t)) + 0.01)
            ws[-1] = 0.02
            ts[-1] = 0.01
            blades.append((pts, ws, ts))

    for idx, entry in enumerate(blades):
        if len(entry) == 4:
            spine, ws, ts, sharp = entry
        else:
            spine, ws, ts = entry
            sharp = True
        bl = add_hair_blade(f"{style_name}_blade{idx}", spine, ws, ts, mat_hair, col_hair,
                            sharp_ridges=sharp)
        parts.append(bl)

    return join_objects(parts, style_name, col_hair, mark_asset=True, origin_mode="keep",
                        smooth_angle_deg=42.0)


def build_hair_library(scene):
    col_hair = bpy.data.collections.new("HairLibrary")
    scene.collection.children.link(col_hair)
    mat_hair = bpy.data.materials.get("Mat_Hair")
    if mat_hair is None:
        mat_hair = make_hair_mat("Mat_Hair", (0.88, 0.89, 0.92))
    mat_gold = bpy.data.materials.get("Mat_Gold")
    if mat_gold is None:
        mat_gold = make_pbr_mat("Mat_Gold", (0.94, 0.74, 0.20), preset="gold")
    styles = ["hair_spiky", "hair_swept", "hair_long_wave", "hair_bob",
              "hair_ponytail", "hair_messy", "hair_slick", "hair_bun"]
    for i, st in enumerate(styles):
        h = build_hair_style(st, mat_hair, mat_gold, col_hair)
        h.location = ((i - 3.5) * 2.6, 4.0, 4.62)
    return col_hair


# =============================================================================
# 2.5 Accessories (10) — Exact Fixes
# =============================================================================
def _accessory_mats():
    m_frame = make_pbr_mat("Mat_AccFrame", (0.10, 0.10, 0.12), preset="metal")
    m_lens = make_pbr_mat("Mat_Glass", (0.12, 0.20, 0.30), preset="glass", alpha=0.22)
    m_hair = make_pbr_mat("Mat_AccFacialHair", (0.42, 0.27, 0.17), preset="hair")
    _bh = m_hair.node_tree.nodes.get("Principled BSDF")
    if _bh is not None:
        _bh.inputs["Roughness"].default_value = 0.86
        if "Specular IOR Level" in _bh.inputs:
            _bh.inputs["Specular IOR Level"].default_value = 0.14
        if "Coat Weight" in _bh.inputs:
            _bh.inputs["Coat Weight"].default_value = 0.0
        if "Sheen Weight" in _bh.inputs:
            _bh.inputs["Sheen Weight"].default_value = 0.30
        if "Sheen Roughness" in _bh.inputs:
            _bh.inputs["Sheen Roughness"].default_value = 0.65
    m_cap = make_pbr_mat("Mat_AccCap", (0.18, 0.36, 0.78), preset="cloth")
    m_cap_seam = make_pbr_mat("Mat_AccCapSeam", (0.11, 0.24, 0.54), preset="cloth")
    m_gold = make_pbr_mat("Mat_AccGold", (0.94, 0.74, 0.20), preset="gold")
    m_gem = make_pbr_mat("Mat_Gem", (0.86, 0.10, 0.14), preset="glass", emission=0.8)
    m_gem_cyan = make_pbr_mat("Mat_GemCyan", (0.12, 0.78, 0.92), preset="glass", emission=0.8)
    m_pac = make_pbr_mat("Mat_AccPacifier", (0.35, 0.78, 0.98), preset="glass")
    m_pac_solid = make_pbr_mat("Mat_AccPacifierSolid", (0.35, 0.78, 0.98), preset="cloth")
    m_tie = make_pbr_mat("Mat_AccTie", (0.72, 0.12, 0.16), preset="cloth")
    m_skirt = make_pbr_mat("Mat_AccSkirt", (0.22, 0.28, 0.54), preset="cloth")
    m_wood = make_pbr_mat("Mat_AccWood", (0.42, 0.24, 0.12), preset="wood", procedural="wood_plank")
    m_bag = make_pbr_mat("Mat_AccBag", (0.82, 0.32, 0.18), preset="cloth")
    m_bag_dark = make_pbr_mat("Mat_AccBagStrap", (0.42, 0.16, 0.10), preset="cloth")
    return {
        "frame": m_frame, "lens": m_lens, "hair": m_hair, "cap": m_cap, "cap_seam": m_cap_seam,
        "gold": m_gold, "gem": m_gem, "gem_cyan": m_gem_cyan, "pac": m_pac,
        "pac_solid": m_pac_solid, "tie": m_tie, "skirt": m_skirt, "wood": m_wood,
        "bag": m_bag, "bag_dark": m_bag_dark,
    }


def _build_accessory_glasses(mats, col):
    parts = []
    for sx in (-0.25, 0.25):
        parts.append(add_torus("gl_rim", 0.20, 0.028, (sx, -0.68, -0.04), mats["frame"],
                               col=None, rot=(math.radians(90), 0, 0),
                               major_segments=14, minor_segments=5))
        parts.append(add_cylinder("gl_lens", 0.185, 0.02, (sx, -0.68, -0.04), mats["lens"],
                                  col=None, rot=(math.radians(90), 0, 0), vertices=12))
    parts.append(add_beveled_box("gl_bridge", (0.14, 0.04, 0.04), (0, -0.68, -0.02),
                                 mats["frame"], bevel=0.01, segments=1, col=None))
    for sx in (-1.0, 1.0):
        # hinge connector from rim to temple
        parts.append(add_beveled_box("gl_hinge", (0.16, 0.05, 0.05),
                                     (0.46 * sx, -0.66, -0.04), mats["frame"],
                                     bevel=0.01, segments=1, col=None))
        # temple arm extends +Y (y=-0.68..+0.12) wrapping head sides x=+-0.655
        parts.append(add_beveled_box("gl_arm", (0.045, 0.80, 0.055),
                                     (0.655 * sx, -0.28, -0.04), mats["frame"],
                                     bevel=0.012, segments=1, col=None))
    return parts


def _build_accessory_mustache(mats, col):
    parts = []
    for sx in (-1.0, 1.0):
        # 12-step handlebar curve hugging upper lip y~-0.66, z~-0.18
        pts = []
        ws = []
        ts = []
        n = 10
        for i in range(n):
            t = i / (n - 1)
            x = sx * (0.02 + 0.46 * t)
            y = -0.665 + 0.085 * (t ** 2)
            z = -0.18 + 0.14 * (t ** 2.4) - 0.015 * math.sin(math.pi * t)
            pts.append((x, y, z))
            ws.append(0.20 * math.sin(math.pi * (0.12 + 0.82 * t)) + 0.025)
            ts.append(0.14 * math.sin(math.pi * (0.12 + 0.82 * t)) + 0.02)
        ws[-1] = 0.02
        ts[-1] = 0.01
        parts.append(add_poly_tube(f"ms_half_{sx}", pts, ws, ts, mats["hair"], col=None,
                                   ref_up=(0, 0, 1), sides=4, sharp_ridges=False, tip=True,
                                   tip_len=0.02))
    return parts


def _smoothstep(edge0, edge1, x):
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


def _build_accessory_beard(mats, col):
    """Sculpted, rounded, cozy chin/jaw/sideburn beard shell hugging BouxR6_Head.

    Head-local coords: head cylinder r=0.64, z in [-0.62, +0.62], face card r=0.646.
    Wraps front jaw/chin/sideburns from chin z~-0.68 up to cheeks z=-0.05, with clean
    rounded mouth opening at center (z>=-0.38) and subtle rounded beard lobes.
    """
    parts = []
    n_phi = 44
    n_v = 12
    phi_max = math.radians(94.0)

    def z_top_at(phi):
        ap = abs(phi)
        t = _smoothstep(math.radians(17.0), math.radians(64.0), ap)
        return -0.385 * (1.0 - t) + (-0.050) * t

    def z_bot_at(phi):
        ap = abs(phi)
        t = _smoothstep(math.radians(14.0), math.radians(88.0), ap)
        return -0.675 * (1.0 - t) + (-0.445) * t

    def outer_radius(phi, v, z):
        chin_lobe = math.exp(-((phi / 0.44) ** 2))
        jaw_lobe = math.exp(-(((abs(phi) - 0.66) / 0.34) ** 2))
        v_swell = math.sin(math.pi * (0.16 + 0.72 * v)) ** 0.85
        r = 0.676 + (0.040 * chin_lobe + 0.026 * jaw_lobe + 0.010) * v_swell
        r += 0.015 * math.exp(-((phi / 0.52) ** 2)) * (v ** 1.3)
        return r

    def inner_radius(phi, v, r_out):
        thick = 0.036 + 0.016 * math.exp(-((phi / 0.52) ** 2)) * (v ** 0.8)
        r = r_out - thick
        tuck = 1.0 - _smoothstep(0.0, 0.22, v)
        r = r * (1.0 - tuck) + min(r, 0.638) * tuck
        return max(0.628, r)

    verts = []
    faces = []
    outer_idx = []
    inner_idx = []
    for v_i in range(n_v + 1):
        v = v_i / n_v
        row_out = []
        row_in = []
        for i in range(n_phi + 1):
            phi = -phi_max + 2.0 * phi_max * (i / n_phi)
            zt = z_top_at(phi)
            zb = z_bot_at(phi)
            z = zt + (zb - zt) * v
            ro = outer_radius(phi, v, z)
            ri = inner_radius(phi, v, ro)
            row_out.append(len(verts))
            verts.append((ro * math.sin(phi), -ro * math.cos(phi), z))
            row_in.append(len(verts))
            verts.append((ri * math.sin(phi), -ri * math.cos(phi), z))
        outer_idx.append(row_out)
        inner_idx.append(row_in)

    for j in range(n_v):
        for i in range(n_phi):
            faces.append((outer_idx[j][i], outer_idx[j][i + 1],
                          outer_idx[j + 1][i + 1], outer_idx[j + 1][i]))
            faces.append((inner_idx[j][i], inner_idx[j + 1][i],
                          inner_idx[j + 1][i + 1], inner_idx[j][i + 1]))
    for i in range(n_phi):
        faces.append((outer_idx[0][i], inner_idx[0][i],
                      inner_idx[0][i + 1], outer_idx[0][i + 1]))
        faces.append((outer_idx[n_v][i], outer_idx[n_v][i + 1],
                      inner_idx[n_v][i + 1], inner_idx[n_v][i]))
    for j in range(n_v):
        faces.append((outer_idx[j][0], outer_idx[j + 1][0],
                      inner_idx[j + 1][0], inner_idx[j][0]))
        faces.append((outer_idx[j][n_phi], inner_idx[j][n_phi],
                      inner_idx[j + 1][n_phi], outer_idx[j + 1][n_phi]))

    shell = add_from_pydata("bd_shell", verts, faces, mats["hair"], col=None, recalc=True)
    for poly in shell.data.polygons:
        poly.use_smooth = True
    shell.data.update()
    parts.append(shell)

    # Subtle rounded sculpted lobes embedded flush into chin/jaw volume (no floating shards)
    parts.append(add_ico_sphere("bd_chin_lobe", 1.0, (0.0, -0.720, -0.560),
                                mats["hair"], col=None, subdivisions=2,
                                scale=(0.19, 0.075, 0.125), smooth=True))
    for sx in (-1.0, 1.0):
        ang = math.radians(36.0 * sx)
        r_pos = 0.698
        lobe = add_ico_sphere(
            f"bd_jaw_lobe_{sx}", 1.0,
            (r_pos * math.sin(ang), -r_pos * math.cos(ang), -0.530),
            mats["hair"], col=None, subdivisions=2,
            scale=(0.095, 0.060, 0.115), smooth=True,
        )
        lobe.rotation_euler = Euler((0, 0, ang), "XYZ")
        parts.append(lobe)
    return parts


def _build_accessory_cap(mats, col):
    parts = []
    # Rounded 6-panel dome seated at local z=+0.70 (world 5.32)
    dome = add_uv_sphere("cap_dome", 0.74, (0, 0, 0.70), mats["cap"], col=None,
                         segments=12, rings=6, scale=(1.0, 1.0, 0.60))
    # cut lower half (keep ring band down to z~0.32 so dome surface intersects head bevel
    # flush at z~0.462 with zero air gap, hidden interior inside head)
    bm = bmesh.new()
    bm.from_mesh(dome.data)
    mw = dome.matrix_world
    to_del = []
    for f in bm.faces:
        p = mw @ f.calc_center_median()
        if p.z < 0.34:
            to_del.append(f)
    if to_del:
        bmesh.ops.delete(bm, geom=to_del, context="FACES")
    bm.to_mesh(dome.data)
    bm.free()
    dome.data.update()
    parts.append(dome)
    # top button
    parts.append(add_ico_sphere("cap_button", 0.065, (0, 0, 1.155), mats["cap_seam"],
                                col=None, subdivisions=1, smooth=True))
    # 6-panel seam ridges (meridians every 60 degrees)
    for k in range(6):
        az = k * math.pi / 3.0 + math.pi / 6.0
        dx, dy = math.cos(az), math.sin(az)
        pts = []
        ws = []
        ts = []
        for j in range(5):
            t = j / 4.0
            lat = t * (math.pi * 0.48)
            rad = 0.745 * math.cos(lat)
            z = 0.70 + 0.60 * 0.74 * math.sin(lat)
            pts.append((dx * rad, dy * rad, z))
            ws.append(0.05)
            ts.append(0.035)
        parts.append(add_poly_tube(f"cap_seam{k}", pts, ws, ts, mats["cap_seam"], col=None,
                                   ref_up=(0, 0, 1), sides=4, sharp_ridges=False, tip=False))
    # curved brim y=-0.62..-1.12
    nx = 8
    ny = 4
    brim_v = []
    brim_f = []
    thick = 0.055
    for side in range(2):
        zoff = 0.0 if side == 0 else -thick
        base = side * (nx + 1) * (ny + 1)
        for j in range(ny + 1):
            ty = j / ny
            y = -0.62 - 0.50 * ty
            half_w = 0.70 - 0.17 * (ty ** 1.5)
            for i in range(nx + 1):
                tx = -1.0 + 2.0 * i / nx
                x = tx * half_w
                z = 0.72 + zoff - 0.06 * (ty ** 1.3) - 0.055 * (abs(tx) ** 1.8) * (0.5 + 0.5 * ty)
                brim_v.append((x, y, z))
    def bidx(side, i, j):
        return side * (nx + 1) * (ny + 1) + j * (nx + 1) + i
    for j in range(ny):
        for i in range(nx):
            # top surface
            brim_f.append((bidx(0, i, j), bidx(0, i + 1, j), bidx(0, i + 1, j + 1), bidx(0, i, j + 1)))
            # bottom surface
            brim_f.append((bidx(1, i, j), bidx(1, i, j + 1), bidx(1, i + 1, j + 1), bidx(1, i + 1, j)))
    # rim edges
    for i in range(nx):
        brim_f.append((bidx(0, i, ny), bidx(0, i + 1, ny), bidx(1, i + 1, ny), bidx(1, i, ny)))
        brim_f.append((bidx(0, i, 0), bidx(1, i, 0), bidx(1, i + 1, 0), bidx(0, i + 1, 0)))
        for j in range(ny):
            pass
    for j in range(ny):
        brim_f.append((bidx(0, 0, j), bidx(0, 0, j + 1), bidx(1, 0, j + 1), bidx(1, 0, j)))
        brim_f.append((bidx(0, nx, j), bidx(1, nx, j), bidx(1, nx, j + 1), bidx(0, nx, j + 1)))
    parts.append(add_from_pydata("cap_brim", brim_v, brim_f, mats["cap"], col=None, smooth_angle=35.0))
    return parts


def _build_accessory_crown(mats, col):
    parts = []
    dz = -0.08  # seat crown firmly on bare heads and snug hair domes
    # Circular base band outer Dia 1.38 (r=0.69), z=0.58..0.78
    band = add_ring_band("cr_band", 0.69, 0.62, 0.66 + dz, 0.86 + dz, mats["gold"], col=None, segments=18)
    parts.append(band)
    # 6 symmetric faceted points (60 deg spacing including back-center)
    for k in range(6):
        ang = math.radians(k * 60.0)  # 0=front (-Y), 180=back (+Y)
        dx, dy = math.sin(ang), -math.cos(ang)
        tx, ty = math.cos(ang), math.sin(ang)  # tangential
        r0 = 0.665
        c0 = (dx * r0, dy * r0, 0.86 + dz)
        c1 = (dx * (r0 + 0.01), dy * (r0 + 0.01), 1.04 + dz)
        tip = (dx * (r0 + 0.015), dy * (r0 + 0.015), 1.20 + dz)
        base_w = 0.145
        base_r = 0.055
        verts = []
        # base ring 4 pts
        for sw, sr in ((base_w, 0), (-base_w, 0), (0, base_r), (0, -base_r)):
            verts.append((c0[0] + tx * sw + dx * sr, c0[1] + ty * sw + dy * sr, c0[2]))
        # mid ring 4 pts
        mw, mr = base_w * 0.62, base_r * 0.55
        for sw, sr in ((mw, 0), (-mw, 0), (0, mr), (0, -mr)):
            verts.append((c1[0] + tx * sw + dx * sr, c1[1] + ty * sw + dy * sr, c1[2]))
        verts.append(tip)
        faces = []
        for side_i in range(4):
            j = (side_i + 1) % 4
            faces.append((side_i, j, 4 + j, 4 + side_i))
            faces.append((4 + side_i, 4 + j, 8))
        faces.append((0, 1, 2, 3))
        faces.append((3, 2, 1, 0))
        parts.append(add_from_pydata(f"cr_pt_{k}", verts, faces, mats["gold"], col=None,
                                     smooth_angle=35.0))
    # 6 gem cabochons between/at band front (3 red, 3 cyan)
    for k in range(6):
        ang = math.radians(k * 60.0 + 30.0)
        dx, dy = math.sin(ang), -math.cos(ang)
        r = 0.704
        gm = mats["gem"] if k % 2 == 0 else mats["gem_cyan"]
        gem = add_ico_sphere(f"cr_gem_{k}", 0.075, (dx * r, dy * r, 0.755 + dz), gm, col=None,
                             subdivisions=1, scale=(1.0, 1.0, 1.0), smooth=False)
        gem.rotation_euler = Euler((0, 0, ang), "XYZ")
        parts.append(gem)
    return parts


def _build_accessory_pacifier(mats, col):
    parts = []
    # curved oval shield
    shield = add_uv_sphere("pac_shield", 1.0, (0, -0.69, -0.28), mats["pac_solid"], col=None,
                           segments=12, rings=6, scale=(0.21, 0.045, 0.26))
    parts.append(shield)
    # torus ring rotated 90 deg around X (vertical in XZ plane)
    ring = add_torus("pac_ring", 0.135, 0.035, (0, -0.78, -0.28), mats["pac"], col=None,
                     rot=(math.radians(90), 0, 0), major_segments=12, minor_segments=6)
    parts.append(ring)
    # inner button knob
    parts.append(add_cylinder("pac_knob", 0.065, 0.07, (0, -0.78, -0.28), mats["pac_solid"],
                              col=None, rot=(math.radians(90), 0, 0), vertices=8))
    parts.append(add_uv_sphere("pac_cap", 0.055, (0, -0.835, -0.28), mats["pac_solid"], col=None,
                               segments=8, rings=5))
    # two vent holes on shield sides (dark dots)
    for sx in (-0.11, 0.11):
        parts.append(add_beveled_box("pac_vent", (0.032, 0.03, 0.032), (sx, -0.73, -0.16),
                                     mats["frame"], bevel=0.008, segments=1, col=None))
    return parts


def _build_accessory_tie(mats, col):
    parts = []
    # collar tab strip flush at y=-0.52
    parts.append(add_beveled_box("tie_collar", (0.58, 0.05, 0.12), (0, -0.515, 0.93), mats["tie"],
                                 bevel=0.015, segments=1, col=None))
    for sx in (-1.0, 1.0):
        parts.append(add_beveled_box("tie_tab", (0.24, 0.05, 0.10),
                                     (0.20 * sx, -0.525, 0.90), mats["tie"],
                                     bevel=0.015, segments=1, col=None,
                                     rot=(0, math.radians(-14 * sx), 0)))
    # triangular/polygonal knot
    parts.append(add_beveled_box("tie_knot", (0.30, 0.10, 0.20), (0, -0.55, 0.82), mats["tie"],
                                 bevel=0.03, segments=2, col=None))
    # tapered polygonal diamond blade
    pts = [(0, -0.55, 0.73), (0, -0.56, 0.30), (0, -0.56, -0.18), (0, -0.55, -0.58)]
    parts.append(add_poly_tube("tie_blade", pts, [0.24, 0.32, 0.28, 0.02],
                               [0.085, 0.095, 0.085, 0.01], mats["tie"], col=None,
                               ref_up=(0, 1, 0), sides=4, sharp_ridges=True, tip=True,
                               tip_len=0.03))
    return parts


def _build_accessory_backpack(mats, col):
    parts = []
    # main bag behind torso (torso back y=+0.50)
    parts.append(add_beveled_box("bg_main", (1.42, 0.68, 1.55), (0, 0.82, 0.0), mats["bag"],
                                 bevel=0.10, segments=1, col=None))
    # rounded top flap
    parts.append(add_beveled_box("bg_flap", (1.40, 0.76, 0.42), (0, 0.83, 0.60), mats["bag"],
                                 bevel=0.10, segments=1, col=None))
    # front zip pocket
    parts.append(add_beveled_box("bg_pkt", (1.08, 0.28, 0.68), (0, 1.22, -0.32), mats["bag"],
                                 bevel=0.06, segments=1, col=None))
    # zipper strip on pocket
    # buckle on flap
    parts.append(add_beveled_box("bg_buckle", (0.22, 0.09, 0.18), (0, 1.23, 0.46), mats["gold"],
                                 bevel=0.02, segments=1, col=None))
    # 2 front shoulder straps wrapping over shoulders x=+-0.62, y=-0.52..+0.52, z=+0.05..+1.03
    for sx in (-1.0, 1.0):
        x = 0.62 * sx
        parts.append(add_beveled_box("bg_strap_f", (0.16, 0.07, 0.94), (x, -0.525, 0.52),
                                     mats["bag_dark"], bevel=0.02, segments=1, col=None))
        parts.append(add_beveled_box("bg_strap_top", (0.16, 1.06, 0.08), (x, -0.02, 0.99),
                                     mats["bag_dark"], bevel=0.02, segments=1, col=None))
        parts.append(add_beveled_box("bg_strap_b", (0.16, 0.07, 0.36), (x, 0.53, 0.80),
                                     mats["bag_dark"], bevel=0.02, segments=1, col=None))
    # top grab loop
    loop_pts = [(-0.26, 0.82, 0.74), (-0.24, 0.82, 0.92), (0.0, 0.82, 1.0),
                (0.24, 0.82, 0.92), (0.26, 0.82, 0.74)]
    parts.append(add_poly_tube("bg_loop", loop_pts, [0.09] * 5, [0.06] * 5,
                               mats["bag_dark"], col=None, ref_up=(0, 1, 0), sides=4,
                               sharp_ridges=False, tip=False))
    return parts


def _build_accessory_skirt(mats, col):
    parts = []
    # waistband 2.08x1.08 top edge at z=-0.02
    parts.append(add_beveled_box("sk_waist", (2.08, 1.08, 0.16), (0, 0, -0.10), mats["skirt"],
                                 bevel=0.03, segments=2, col=None))
    # flared A-line pleated skirt frustum with 10 vertical pleat ridges
    N = 40
    rings_def = [
        (0.0, 1.04, 0.56, -0.14, 0.018),
        (0.5, 1.14, 0.69, -0.53, 0.034),
        (1.0, 1.22, 0.78, -0.92, 0.024),
    ]
    verts = []
    for t, a, b, z, amp in rings_def:
        for i in range(N):
            ang = 2 * math.pi * i / N
            # rounded-rect superellipse p=4
            cx, sy = math.cos(ang), math.sin(ang)
            px = a * (abs(cx) ** 0.5) * (1 if cx >= 0 else -1)
            py = b * (abs(sy) ** 0.5) * (1 if sy >= 0 else -1)
            mod = 1.0 + amp * math.cos(10 * ang)
            # keep max extent near 1.25/0.775 at t=1
            verts.append((px * mod, py * mod, z))
    faces = []
    for r in range(len(rings_def) - 1):
        for i in range(N):
            j = (i + 1) % N
            a = r * N + i
            b = r * N + j
            c = (r + 1) * N + j
            d = (r + 1) * N + i
            faces.append((a, b, c, d))
    # top close cap (hidden under torso/belt)
    faces.append(tuple(reversed(range(N))))
    parts.append(add_from_pydata("sk_body", verts, faces, mats["skirt"], col=None,
                                 smooth_angle=38.0, recalc=False))
    return parts


def _build_accessory_cane(mats, col):
    parts = []
    # shaft local x=0, y=-0.08, bottom tip z=-2.00 (world ground flush)
    parts.append(add_cylinder("cn_shaft", 0.055, 2.04, (0.0, -0.08, -0.98), mats["wood"],
                              col=None, vertices=12))
    # bottom ferrule cap z -2.00..-1.84
    parts.append(add_cylinder("cn_tip", 0.068, 0.16, (0.0, -0.08, -1.92), mats["frame"],
                              col=None, vertices=12))
    # decorative ring near handle
    parts.append(add_torus("cn_ring", 0.07, 0.025, (0.0, -0.08, 0.0), mats["gold"],
                           col=None, rot=(0, 0, 0), major_segments=16, minor_segments=6))
    # J-hook curved handle wrapping (0, -0.08..+0.12, +0.08)
    hook_pts = [
        (0.0, -0.08, 0.02),
        (0.0, -0.075, 0.10),
        (0.0, -0.02, 0.155),
        (0.0, 0.06, 0.145),
        (0.0, 0.11, 0.09),
        (0.0, 0.12, 0.02),
    ]
    parts.append(add_poly_tube("cn_hook", hook_pts, [0.115, 0.13, 0.14, 0.135, 0.12, 0.10],
                               [0.115, 0.13, 0.14, 0.135, 0.12, 0.10], mats["wood"], col=None,
                               ref_up=(0, 1, 0), sides=8, sharp_ridges=False, tip=False))
    return parts


def build_accessories(scene):
    col = bpy.data.collections.new("AccessoryLibrary")
    scene.collection.children.link(col)
    mats = _accessory_mats()

    builders = [
        ("acc_glasses", _build_accessory_glasses, (-10, 8, 4.6)),
        ("acc_mustache", _build_accessory_mustache, (-8, 8, 4.6)),
        ("acc_beard", _build_accessory_beard, (-6, 8, 4.6)),
        ("acc_cap", _build_accessory_cap, (-4, 8, 4.6)),
        ("acc_crown", _build_accessory_crown, (-2, 8, 4.6)),
        ("acc_pacifier", _build_accessory_pacifier, (0, 8, 4.6)),
        ("acc_tie", _build_accessory_tie, (2, 8, 3.0)),
        ("acc_skirt", _build_accessory_skirt, (4, 8, 2.0)),
        ("acc_backpack", _build_accessory_backpack, (6, 8, 3.0)),
        ("acc_cane", _build_accessory_cane, (8, 8, 2.0)),
    ]
    built = {}
    for name, fn, rack in builders:
        parts = fn(mats, col)
        obj = join_objects(parts, name, col, mark_asset=True, origin_mode="keep",
                           smooth_angle_deg=40.0)
        obj.location = Vector(rack)
        built[name] = obj
    return col, built


def build_rigs_blend():
    scene = reset_scene()
    col_rig = bpy.data.collections.new("BouxR6")
    scene.collection.children.link(col_rig)
    build_bouxr6_v2(scene, col_rig)

    col_crowd = bpy.data.collections.new("BouxR6_Crowd")
    scene.collection.children.link(col_crowd)
    build_crowd_rig(scene, col_crowd)

    build_hair_library(scene)
    build_accessories(scene)

    bpy.ops.wm.save_as_mainfile(filepath=str(OUT_DIR / "rigs.blend"))
    print("Saved ->", OUT_DIR / "rigs.blend")


# =============================================================================
# Shared Architectural / Prop Helpers
# =============================================================================
def add_quad_slab(name, top_quad, thickness_vec, mat, col=None):
    v = [Vector(p) for p in top_quad]
    tv = Vector(thickness_vec)
    verts = [tuple(p) for p in v] + [tuple(p + tv) for p in v]
    faces = [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
    return add_from_pydata(name, verts, faces, mat, col)


def add_gable_roof(prefix, width_x, depth_y, z_eave, z_ridge, thickness, mat, col=None):
    parts = []
    hw = width_x * 0.5
    hd = depth_y * 0.5
    # Front slope (-Y)
    s = Vector((0, -hd, z_eave - z_ridge))
    n = s.cross(Vector((1, 0, 0))).normalized()  # points -Y, +Z
    if n.z < 0:
        n = -n
    top_f = [(-hw, 0.0, z_ridge), (hw, 0.0, z_ridge), (hw, -hd, z_eave), (-hw, -hd, z_eave)]
    parts.append(add_quad_slab(prefix + "_roof_f", top_f, -n * thickness, mat, col))
    # Back slope (+Y)
    top_b = [(-hw, 0.0, z_ridge), (hw, 0.0, z_ridge), (hw, hd, z_eave), (-hw, hd, z_eave)]
    n_b = Vector((n.x, -n.y, n.z))
    parts.append(add_quad_slab(prefix + "_roof_b", top_b, -n_b * thickness, mat, col))
    return parts


def add_window_unit(prefix, center, w, h, m_glass, m_trim, normal=(0, -1, 0), col=None,
                    frame_w=0.16, sill=True, extra_v=0, extra_h=0, glass_depth=0.05):
    """Recessed-look window assembly on an axis-aligned wall (center = wall point at window center)."""
    N = Vector(normal).normalized()
    T = Vector((-N.y, N.x, 0.0))
    rot_z = math.atan2(T.y, T.x)
    c = Vector(center)
    out = []

    def ob(suffix, t_off, n_off, z_off, st, sn, sz, mat, bevel=0.02):
        wc = c + T * t_off + N * n_off + Vector((0, 0, z_off))
        obj = add_beveled_box(prefix + suffix, (st, sn, sz), wc, mat, bevel=bevel,
                              segments=1, col=col, rot=(0, 0, rot_z))
        out.append(obj)
        return obj

    # glass pane slightly proud of wall surface
    ob("_gl", 0.0, 0.02, 0.0, w, glass_depth, h, m_glass, bevel=0.01)
    # frame jambs & lintel protruding outward for recess look
    ob("_fl", -(w * 0.5 + frame_w * 0.5), 0.02, 0.0, frame_w, 0.26, h + 2 * frame_w, m_trim, 0.025)
    ob("_fr", (w * 0.5 + frame_w * 0.5), 0.02, 0.0, frame_w, 0.26, h + 2 * frame_w, m_trim, 0.025)
    ob("_ft", 0.0, 0.02, h * 0.5 + frame_w * 0.5, w + 2 * frame_w, 0.26, frame_w, m_trim, 0.025)
    if sill:
        ob("_sill", 0.0, 0.07, -(h * 0.5 + 0.09), w + 2 * frame_w + 0.24, 0.38, 0.16, m_trim, 0.025)
    # mullions
    ob("_mv", 0.0, 0.055, 0.0, 0.09, 0.12, h, m_trim, 0.015)
    ob("_mh", 0.0, 0.055, 0.0, w, 0.12, 0.09, m_trim, 0.015)
    for k in range(extra_v):
        t_off = -w * 0.5 + w * (k + 1) / (extra_v + 1)
        ob(f"_mv{k}", t_off, 0.055, 0.0, 0.08, 0.12, h, m_trim, 0.015)
    for k in range(extra_h):
        z_off = -h * 0.5 + h * (k + 1) / (extra_h + 1)
        ob(f"_mh{k}", 0.0, 0.055, z_off, w, 0.12, 0.08, m_trim, 0.015)
    return out


def add_door_unit(prefix, wall_pt, w, h, m_door, m_trim, m_knob, m_panel=None,
                  normal=(0, -1, 0), col=None, knob_z=2.8, knob_side=1, step=True,
                  m_step=None):
    """Paneled door with frame, knob, and optional step. wall_pt = bottom-center on wall surface."""
    N = Vector(normal).normalized()
    T = Vector((-N.y, N.x, 0.0))
    rot_z = math.atan2(T.y, T.x)
    c = Vector(wall_pt)
    out = []

    def ob(suffix, t_off, n_off, z_off, st, sn, sz, mat, bevel=0.02):
        wc = c + T * t_off + N * n_off + Vector((0, 0, z_off))
        obj = add_beveled_box(prefix + suffix, (st, sn, sz), wc, mat, bevel=bevel,
                              segments=1, col=col, rot=(0, 0, rot_z))
        out.append(obj)
        return obj

    # door slab recessed slightly inside frame
    ob("_door", 0.0, 0.02, h * 0.5, w, 0.16, h, m_door, 0.03)
    ob("_fl", -(w * 0.5 + 0.12), 0.04, h * 0.5 + 0.06, 0.24, 0.24, h + 0.24, m_trim, 0.03)
    ob("_fr", (w * 0.5 + 0.12), 0.04, h * 0.5 + 0.06, 0.24, 0.24, h + 0.24, m_trim, 0.03)
    ob("_ft", 0.0, 0.04, h + 0.12, w + 0.48, 0.24, 0.24, m_trim, 0.03)
    # inset panels on door front (door front at n_off=0.10)
    if m_panel is not None:
        ob("_p_up", 0.0, 0.095, h * 0.68, w * 0.68, 0.05, h * 0.40, m_panel, 0.02)
        ob("_p_lo", 0.0, 0.095, h * 0.26, w * 0.68, 0.05, h * 0.34, m_panel, 0.02)
    # knob
    kz = knob_z - c.z
    knob = add_uv_sphere(prefix + "_knob", 0.10, c + T * (knob_side * (w * 0.5 - 0.34)) + N * 0.16 + Vector((0, 0, kz)),
                         m_knob, col=col, segments=12, rings=8)
    out.append(knob)
    # step
    if step:
        ms = m_step or m_trim
        ob("_step", 0.0, 0.20, -0.10, w + 0.9, 0.46, 0.20, ms, 0.03)
    return out


def finalize_env(obj, name, col, target_key=None, bevel_width=0.04, segments=1, angle_deg=35.0):
    obj.name = name
    obj.data.name = name + "_Mesh"
    if target_key and target_key in TARGET_DIMS:
        fit_dims(obj, TARGET_DIMS[target_key], "ground_center")
    else:
        normalize_origin(obj, "ground_center")
    apply_hard_surface_normals(obj, bevel_width=bevel_width, segments=segments, angle_deg=angle_deg)
    obj.location = Vector((0.0, 0.0, 0.0))
    obj.rotation_euler = Euler((0, 0, 0), "XYZ")
    link_to_col(obj, col)
    try:
        obj.asset_mark()
    except Exception:
        pass
    return obj


# =============================================================================
# 2.6 world.blend — 21 Scale-Corrected Assets
# =============================================================================
def build_world_blend():
    scene = reset_scene()
    col_nat = bpy.data.collections.new("NatureLibrary")
    col_bld = bpy.data.collections.new("BuildingLibrary")
    col_prp = bpy.data.collections.new("PropLibrary")
    for c in (col_nat, col_bld, col_prp):
        scene.collection.children.link(c)

    # --- Materials ---
    m_bark = make_pbr_mat("Mat_Bark", (0.38, 0.23, 0.13), preset="wood", procedural="wood_plank")
    m_leaf_a = make_pbr_mat("Mat_LeafBright", (0.24, 0.64, 0.26), preset="foliage")
    m_leaf_b = make_pbr_mat("Mat_LeafDeep", (0.16, 0.46, 0.22), preset="foliage")
    m_pine_a = make_pbr_mat("Mat_PineDeep", (0.12, 0.38, 0.20), preset="foliage")
    m_pine_b = make_pbr_mat("Mat_PineLight", (0.20, 0.50, 0.26), preset="foliage")
    m_rock = make_pbr_mat("Mat_Rock", (0.52, 0.53, 0.56), preset="stone")
    m_rock_d = make_pbr_mat("Mat_RockDark", (0.40, 0.41, 0.45), preset="stone")
    m_flower_pink = make_pbr_mat("Mat_FlowerPink", (0.96, 0.42, 0.58), preset="cloth")
    m_flower_yel = make_pbr_mat("Mat_FlowerYellow", (0.98, 0.82, 0.26), preset="cloth")
    m_flower_white = make_pbr_mat("Mat_FlowerWhite", (0.97, 0.96, 0.92), preset="cloth")
    m_flower_blue = make_pbr_mat("Mat_FlowerBlue", (0.46, 0.56, 0.96), preset="cloth")
    m_flower_center = make_pbr_mat("Mat_FlowerCenter", (0.96, 0.70, 0.14), preset="cloth")
    m_stem = make_pbr_mat("Mat_StemGreen", (0.22, 0.52, 0.20), preset="foliage")
    m_cloud = make_pbr_mat("Mat_Cloud", (0.97, 0.98, 1.0), preset=None, roughness=0.88)

    m_cream = make_pbr_mat("Mat_HouseCream", (0.94, 0.90, 0.82), preset="plaster")
    m_blue = make_pbr_mat("Mat_HouseBlue", (0.48, 0.66, 0.84), preset="plaster")
    m_trim = make_pbr_mat("Mat_WhiteTrim", (0.97, 0.97, 0.98), preset="wood")
    m_roof_r = make_pbr_mat("Mat_RoofRed", (0.62, 0.22, 0.18), preset="brick", procedural="stone_tile")
    m_roof_b = make_pbr_mat("Mat_RoofSlate", (0.24, 0.30, 0.42), preset="brick", procedural="stone_tile")
    m_wood = make_pbr_mat("Mat_Wood", (0.50, 0.30, 0.16), preset="wood", procedural="wood_plank")
    m_wood_d = make_pbr_mat("Mat_WoodDark", (0.30, 0.17, 0.09), preset="wood", procedural="wood_plank")
    m_found = make_pbr_mat("Mat_StoneFound", (0.50, 0.50, 0.52), preset="stone", procedural="stone_tile")
    m_brick = make_pbr_mat("Mat_BrickWall", (0.72, 0.36, 0.28), preset="brick", procedural="brick")
    m_shop_brick = make_pbr_mat("Mat_ShopBrick", (0.74, 0.46, 0.34), preset="brick", procedural="brick")
    m_knob = make_pbr_mat("Mat_Brass", (0.90, 0.72, 0.24), preset="gold")
    m_glass = make_pbr_mat("Mat_Glass", (0.12, 0.20, 0.30), preset="glass", emission=0.0)
    m_glass_car = make_pbr_mat("Mat_CarGlass", (0.10, 0.16, 0.24), preset="glass", emission=0.0)
    m_win_lit = make_pbr_mat("Mat_WindowLit", (1.0, 0.84, 0.52), preset="glass",
                             emission=0.6, emission_color=(1.0, 0.84, 0.52))
    m_metal = make_pbr_mat("Mat_DarkMetal", (0.18, 0.20, 0.24), preset="metal")
    m_silver = make_pbr_mat("Mat_Silver", (0.78, 0.80, 0.84), preset="metal")
    m_metal_br = make_pbr_mat("Mat_BrushedSteel", (0.66, 0.68, 0.72), preset="metal",
                              procedural="metal_brushed")
    m_lamp = make_pbr_mat("Mat_LampGlow", (1.0, 0.90, 0.62), preset="glass", emission=7.0)
    m_tail = make_pbr_mat("Mat_TailLight", (0.96, 0.14, 0.12), preset="glass", emission=3.5)
    m_car = make_pbr_mat("Mat_CarPaint", (0.86, 0.22, 0.20), preset="paint")
    m_tire = make_pbr_mat("Mat_Tire", (0.10, 0.10, 0.12), preset="tire")
    m_sofa = make_pbr_mat("Mat_Sofa", (0.28, 0.48, 0.72), preset="cloth")
    m_sofa_accent = make_pbr_mat("Mat_SofaAccent", (0.96, 0.78, 0.36), preset="cloth")
    m_screen = make_pbr_mat("Mat_ScreenGlow", (0.36, 0.72, 1.0), preset="glass", emission=2.0)
    m_dark_int = make_pbr_mat("Mat_DarkInterior", (0.04, 0.05, 0.07), preset=None, roughness=0.9)
    m_awning_stripe = make_pbr_mat("Mat_AwningStripe", (0.72, 0.22, 0.20), preset="cloth",
                                   procedural="tent_stripe")
    m_awning_red = make_pbr_mat("Mat_AwningRed", (0.58, 0.12, 0.14), preset="cloth")
    m_awning_cream = make_pbr_mat("Mat_AwningCream", (0.92, 0.84, 0.72), preset="cloth")
    m_sign = make_pbr_mat("Mat_SignBoard", (0.14, 0.18, 0.28), preset="wood")
    m_fur = make_pbr_mat("Mat_DogFur", (0.82, 0.56, 0.28), preset=None, roughness=0.72)
    m_ear = make_pbr_mat("Mat_DogEar", (0.48, 0.28, 0.14), preset=None, roughness=0.74)
    m_dog_cream = make_pbr_mat("Mat_DogCream", (0.94, 0.90, 0.82), preset=None, roughness=0.72)
    m_dog_collar = make_pbr_mat("Mat_DogCollar", (0.86, 0.18, 0.18), preset="shoe")

    # ------------------------------------------------------------------ NATURE
    # 1. env_tree_oak (10.0, 9.5, 14.5)
    parts = [add_cone("tr_trunk", 0.75, 0.50, 6.8, (0, 0, 3.4), m_bark, vertices=8, smooth=False)]
    for k in range(4):
        ang = k * math.pi * 0.5 + 0.4
        parts.append(add_ico_sphere(f"tr_root{k}", 0.52,
                                    (math.cos(ang) * 0.45, math.sin(ang) * 0.45, 0.22),
                                    m_bark, subdivisions=1, scale=(1.4, 0.7, 0.45),
                                    rot=(0, 0, ang), smooth=False))
    oak_lobes = [
        ((0.0, 0.0, 11.2), 3.0, (1.05, 1.00, 1.10), m_leaf_a, 11),
        ((-2.4, 0.4, 9.9), 2.3, (1.10, 1.00, 0.95), m_leaf_b, 12),
        ((2.4, -0.3, 10.0), 2.4, (1.05, 1.00, 1.00), m_leaf_a, 13),
        ((0.0, 2.6, 10.2), 2.0, (1.10, 1.10, 0.95), m_leaf_b, 14),
        ((0.0, -2.5, 9.8), 2.2, (1.10, 1.05, 0.95), m_leaf_a, 15),
        ((-1.5, -1.0, 8.2), 2.2, (1.05, 1.00, 0.95), m_leaf_b, 16),
        ((1.5, 0.8, 8.3), 2.2, (1.05, 1.00, 0.95), m_leaf_a, 17),
    ]
    for k, (loc, r, sc, mat, seed) in enumerate(oak_lobes):
        parts.append(add_ico_sphere(f"tr_lobe{k}", r, loc, mat, subdivisions=2,
                                    scale=sc, jitter=0.07, seed=seed, smooth=False))
    oak = join_objects(parts, "env_tree_oak", col_nat, mark_asset=False,
                       origin_mode="ground_center", smooth_angle_deg=32.0)
    finalize_env(oak, "env_tree_oak", col_nat, "env_tree_oak", bevel_width=0.02, segments=1, angle_deg=28.0)

    # 2. env_tree_pine (7.2, 7.2, 15.5)
    parts = [add_cone("pn_trunk", 0.42, 0.30, 3.2, (0, 0, 1.6), m_bark, vertices=8, smooth=False)]
    pine_tiers = [
        (3.80, 3.60, 3.60, 0.0, m_pine_a),
        (6.20, 3.05, 3.60, 18.0, m_pine_b),
        (8.60, 2.50, 3.60, 0.0, m_pine_a),
        (11.00, 1.85, 3.60, 18.0, m_pine_b),
        (13.55, 1.25, 3.90, 0.0, m_pine_a),
    ]
    for k, (zc, r, d, yaw, mat) in enumerate(pine_tiers):
        parts.append(add_cone(f"pn_tier{k}", r, 0.04, d, (0, 0, zc), mat, vertices=10,
                              rot=(0, 0, math.radians(yaw)), smooth=False))
    pine = join_objects(parts, "env_tree_pine", col_nat, mark_asset=False,
                        origin_mode="ground_center", smooth_angle_deg=28.0)
    finalize_env(pine, "env_tree_pine", col_nat, "env_tree_pine", bevel_width=0.03, segments=1, angle_deg=24.0)

    # 3. env_bush (3.8, 2.8, 2.5)
    bush_lobes = [
        ((0, 0, 1.25), 1.0, (1.15, 0.95, 1.25), m_leaf_a, 21),
        ((-1.15, 0.25, 0.95), 1.0, (0.85, 0.80, 0.95), m_leaf_b, 22),
        ((1.15, -0.2, 0.95), 1.0, (0.85, 0.80, 0.95), m_leaf_a, 23),
        ((-0.55, -0.65, 0.85), 1.0, (0.80, 0.75, 0.85), m_leaf_b, 24),
        ((0.55, 0.65, 0.90), 1.0, (0.80, 0.75, 0.90), m_leaf_a, 25),
        ((0.75, 0.25, 1.50), 1.0, (0.75, 0.70, 0.75), m_leaf_b, 26),
        ((-0.75, -0.15, 1.45), 1.0, (0.70, 0.70, 0.72), m_leaf_a, 27),
        ((0.05, -0.45, 1.70), 1.0, (0.65, 0.62, 0.68), m_leaf_b, 28),
    ]
    parts = [add_ico_sphere(f"bh_lobe{k}", r, loc, mat, subdivisions=2, scale=sc,
                            jitter=0.08, seed=seed, smooth=False)
             for k, (loc, r, sc, mat, seed) in enumerate(bush_lobes)]
    bush = join_objects(parts, "env_bush", col_nat, mark_asset=False,
                        origin_mode="ground_center", smooth_angle_deg=28.0)
    finalize_env(bush, "env_bush", col_nat, "env_bush", bevel_width=0.02, segments=1, angle_deg=25.0)

    # 4. env_rock_cluster (4.2, 2.8, 2.2)
    rocks = [
        ((0.0, 0.0, 1.10), (1.30, 1.00, 1.10), 0.3, m_rock, 31),
        ((1.25, 0.22, 0.70), (0.85, 0.80, 0.70), -0.4, m_rock_d, 32),
        ((-1.25, -0.20, 0.62), (0.85, 0.85, 0.62), 0.7, m_rock, 33),
        ((0.20, -0.72, 0.55), (0.85, 0.68, 0.55), 1.1, m_rock_d, 34),
        ((-0.10, 0.72, 0.58), (0.80, 0.68, 0.58), -0.8, m_rock, 35),
        ((0.60, 0.35, 1.35), (0.55, 0.55, 0.55), 0.5, m_rock_d, 36),
    ]
    parts = []
    for k, (loc, sc, rz, mat, seed) in enumerate(rocks):
        parts.append(add_ico_sphere(f"rk_{k}", 1.0, loc, mat, subdivisions=1, scale=sc,
                                    rot=(0.15, 0.1, rz), jitter=0.16, seed=seed, smooth=False))
    rock = join_objects(parts, "env_rock_cluster", col_nat, mark_asset=False,
                        origin_mode="ground_center", smooth_angle_deg=18.0)
    finalize_env(rock, "env_rock_cluster", col_nat, "env_rock_cluster",
                 bevel_width=0.07, segments=1, angle_deg=20.0)

    # 5. env_flower_patch (2.6, 2.6, 0.85)
    parts = []
    for k, (loc, sc) in enumerate((
        ((0.0, 0.0, 0.20), (0.62, 0.62, 0.24)),
        ((-0.55, 0.35, 0.18), (0.52, 0.50, 0.22)),
        ((0.55, -0.30, 0.18), (0.52, 0.50, 0.22)),
        ((0.10, 0.62, 0.17), (0.48, 0.48, 0.20)),
        ((-0.15, -0.60, 0.17), (0.48, 0.48, 0.20)),
    )):
        parts.append(add_ico_sphere(f"fh_tuft{k}", 1.0, loc, m_leaf_b if k % 2 else m_leaf_a,
                                    subdivisions=2, scale=sc, jitter=0.12, seed=40 + k, smooth=False))
    flower_defs = [
        ((0.0, 0.02), 0.50, m_flower_pink),
        ((-0.62, 0.58), 0.40, m_flower_yel),
        ((0.66, 0.55), 0.44, m_flower_white),
        ((0.64, -0.60), 0.38, m_flower_blue),
        ((-0.66, -0.58), 0.42, m_flower_pink),
        ((0.06, 1.13), 0.34, m_flower_white),
        ((-0.08, -1.14), 0.36, m_flower_yel),
        ((1.15, -0.05), 0.33, m_flower_pink),
        ((-1.16, 0.04), 0.35, m_flower_blue),
    ]
    # flower helper local
    tilt_rad = math.radians(53.0)
    rot_x_mat = Matrix.Rotation(tilt_rad, 4, "X")
    for fi, ((fx, fy), stem_h, pmat) in enumerate(flower_defs):
        z_head = min(0.64, 0.18 + stem_h)
        # stem
        parts.append(add_cylinder(f"fl_stem{fi}", 0.028, stem_h, (fx, fy, stem_h * 0.5 + 0.05),
                                  m_stem, vertices=6))
        # two small leaves
        for li, sign in enumerate((-1, 1)):
            lf = add_ico_sphere(f"fl_leaf{fi}_{li}", 1.0,
                                (fx + 0.10 * sign, fy + 0.02 * li, stem_h * (0.45 + 0.1 * li)),
                                m_leaf_a, subdivisions=1, smooth=True)
            lf.scale = (0.13, 0.24, 0.035)
            lf.rotation_euler = Euler((0.2, 0.0, math.radians(35 * sign + li * 20)), "XYZ")
            parts.append(lf)
        # flower head center
        head_c = Vector((fx, fy, stem_h + 0.13))
        parts.append(add_ico_sphere(f"fl_core{fi}", 0.065, head_c, m_flower_center,
                                    subdivisions=1, smooth=True, scale=(1.0, 1.0, 0.6)))
        for pi in range(5):
            a = pi * 2 * math.pi / 5
            # petal radial direction in tilted plane
            dir_v = (Matrix.Rotation(math.radians(53.0), 3, "X") @ Matrix.Rotation(a, 3, "Z")) @ Vector((0, 1, 0))
            petal_pos = head_c + dir_v * 0.115
            pet = add_ico_sphere(f"fl_pet{fi}_{pi}", 1.0, petal_pos, pmat, subdivisions=1, smooth=True)
            pet.matrix_world = (Matrix.Translation(petal_pos)
                                @ (Matrix.Rotation(tilt_rad, 4, "X") @ Matrix.Rotation(a, 4, "Z"))
                                @ Matrix.Diagonal((0.085, 0.135, 0.038, 1.0)))
        # tallest center flower reaches z~0.85
        if fi == 0:
            # raise center flower head slightly for exact 0.85 top
            pass
    flower = join_objects(parts, "env_flower_patch", col_nat, mark_asset=False,
                          origin_mode="ground_center", smooth_angle_deg=38.0)
    finalize_env(flower, "env_flower_patch", col_nat, "env_flower_patch",
                 bevel_width=0.015, segments=1, angle_deg=42.0)

    # 6. env_cloud (8.0, 4.5, 3.8) origin bottom-center z=0
    cloud_lobes = [
        ((0.0, 0.0, 2.10), 1.70, (1.30, 1.08, 1.00), 1),
        ((-2.20, 0.50, 1.70), 1.30, (1.15, 1.20, 1.00), 2),
        ((2.20, -0.50, 1.65), 1.30, (1.20, 1.20, 1.00), 3),
        ((-1.10, -0.50, 1.25), 1.20, (1.05, 1.00, 1.02), 4),
        ((1.10, 0.50, 1.20), 1.20, (1.05, 1.00, 0.98), 5),
        ((0.0, -1.00, 1.50), 1.15, (1.10, 1.10, 1.00), 6),
        ((0.0, 1.00, 1.50), 1.15, (1.10, 1.10, 1.00), 7),
        ((-0.80, 0.20, 2.90), 0.90, (1.15, 0.95, 1.00), 8),
        ((0.90, -0.20, 2.90), 0.90, (1.15, 0.95, 1.00), 9),
    ]
    parts = [add_ico_sphere(f"cl_lobe{k}", r, loc, m_cloud, subdivisions=2, scale=sc,
                            jitter=0.05, seed=50 + seed, smooth=True)
             for k, (loc, r, sc, seed) in enumerate(cloud_lobes)]
    cloud = join_objects(parts, "env_cloud", col_nat, mark_asset=False,
                         origin_mode="ground_center", smooth_angle_deg=70.0)
    finalize_env(cloud, "env_cloud", col_nat, "env_cloud", bevel_width=0.02, segments=1, angle_deg=70.0)
    cloud["sky_asset"] = True

    # ------------------------------------------------------- HOMES & BUILDINGS
    # 7. env_house_small (14.0, 12.0, 13.2)
    parts = [
        add_beveled_box("hs_found", (13.0, 11.0, 0.50), (0, 0, 0.25), m_found, 0.06, 1),
        add_beveled_box("hs_body", (12.8, 10.8, 7.70), (0, 0, 4.35), m_cream, 0.08, 1),
        add_beveled_box("hs_band", (13.0, 11.0, 0.22), (0, 0, 7.95), m_trim, 0.03, 1),
    ]
    # Roof (eaves +0.6 overhang: 14.0 x 12.0; top 13.2)
    # Seated flush onto wall top (z=8.20): at wall y=+-5.4 roof underside z~8.126, top z~8.574
    parts += add_gable_roof("hs", 14.0, 12.0, 8.06, 13.20, 0.34, m_roof_r)
    # ridge cap
    parts.append(add_beveled_box("hs_ridge", (14.0, 0.40, 0.20), (0, 0, 13.10), m_roof_r, 0.04, 1))
    # eaves fascia strips aligned to seated eave underside (y=+-5.89 roof underside z~7.71, top z~8.15)
    parts.append(add_beveled_box("hs_fascia_f", (14.0, 0.22, 0.26), (0, -5.89, 7.76), m_trim, 0.03, 1))
    parts.append(add_beveled_box("hs_fascia_b", (14.0, 0.22, 0.26), (0, 5.89, 7.76), m_trim, 0.03, 1))
    # left/right triangular gable walls closing the pitched attic ends (z_top follows
    # roof underside plus slight embed into roof slab -> zero daylight through attic)
    half_d = 5.40
    g_z_bot = 8.20
    g_z_peak = 12.83
    for sx in (-1.0, 1.0):
        xa, xb = sorted((sx * 6.40, sx * 6.18))
        g_verts = [
            (xa, -half_d, g_z_bot), (xa, half_d, g_z_bot), (xa, 0.0, g_z_peak),
            (xb, -half_d, g_z_bot), (xb, half_d, g_z_bot), (xb, 0.0, g_z_peak),
        ]
        g_faces = [
            (0, 1, 2), (3, 5, 4),
            (0, 3, 4, 1),
            (0, 2, 5, 3),
            (1, 4, 5, 2),
        ]
        g_obj = add_from_pydata(f"hs_gable_{'l' if sx < 0 else 'r'}", g_verts, g_faces, m_cream)
        gb = bmesh.new()
        gb.from_mesh(g_obj.data)
        bmesh.ops.recalc_face_normals(gb, faces=gb.faces[:])
        gb.to_mesh(g_obj.data)
        gb.free()
        parts.append(g_obj)
    # chimney (top 12.75 < 13.2)
    parts.append(add_beveled_box("hs_chim", (1.10, 1.10, 4.30), (3.6, 1.8, 10.55), m_brick, 0.04, 1))
    parts.append(add_beveled_box("hs_chimcap", (1.30, 1.30, 0.18), (3.6, 1.8, 12.81), m_found, 0.03, 1))
    # front wall front face at y = -5.40
    parts += add_door_unit("hs_door", (0, -5.40, 0.22), 3.2, 6.8, m_wood_d, m_trim, m_knob,
                           m_panel=m_wood, normal=(0, -1, 0), knob_z=2.8, step=True, m_step=m_found)
    # recessed windows: 2.6 x 2.8, sill 2.6 -> center z=4.0
    parts += add_window_unit("hs_wl", (-4.2, -5.40, 4.0), 2.6, 2.8, m_glass, m_trim)
    parts += add_window_unit("hs_wr", (4.2, -5.40, 4.0), 2.6, 2.8, m_glass, m_trim)
    # side windows
    parts += add_window_unit("hs_ws_l", (-6.40, 0.0, 4.2), 2.6, 2.8, m_glass, m_trim, normal=(-1, 0, 0))
    parts += add_window_unit("hs_ws_r", (6.40, 0.0, 4.2), 2.6, 2.8, m_glass, m_trim, normal=(1, 0, 0))
    hs = join_objects(parts, "env_house_small", col_bld, mark_asset=False,
                      origin_mode="ground_center", smooth_angle_deg=35.0)
    finalize_env(hs, "env_house_small", col_bld, "env_house_small", bevel_width=0.035, segments=1, angle_deg=35.0)

    # 8. env_house_two_story (16.5, 13.5, 17.2)
    parts = [
        add_beveled_box("h2_found", (15.5, 12.5, 0.50), (0, 0, 0.25), m_found, 0.06, 1),
        add_beveled_box("h2_body", (15.3, 12.3, 15.60), (0, 0, 7.80), m_blue, 0.08, 1),
        add_beveled_box("h2_belt", (15.5, 12.5, 0.34), (0, 0, 7.80), m_trim, 0.03, 1),
        add_beveled_box("h2_cornice", (16.5, 13.5, 0.42), (0, 0, 15.81), m_trim, 0.05, 1),
        add_beveled_box("h2_parapet", (15.7, 12.7, 1.18), (0, 0, 16.61), m_roof_b, 0.05, 1),
        add_beveled_box("h2_roofcap", (16.5, 13.5, 0.18), (0, 0, 17.11), m_trim, 0.03, 1),
        add_beveled_box("h2_chim", (1.0, 1.0, 2.6), (5.4, 2.4, 16.0), m_brick, 0.04, 1),
    ]
    # front wall front face at y = -6.15
    parts += add_door_unit("h2_door", (0, -6.15, 0.20), 3.2, 6.8, m_wood_d, m_trim, m_knob,
                           m_panel=m_wood, normal=(0, -1, 0), knob_z=2.8, step=True, m_step=m_found)
    # porch canopy + grounded columns z=0
    parts.append(add_beveled_box("h2_porch_roof", (6.6, 0.55, 0.26), (0, -6.38, 7.55), m_roof_b, 0.05, 1))
    for sx in (-1.0, 1.0):
        parts.append(add_cylinder(f"h2_col_{sx}", 0.19, 7.42, (2.85 * sx, -6.42, 3.71), m_trim, vertices=10))
        parts.append(add_beveled_box(f"h2_colcap_{sx}", (0.52, 0.52, 0.18), (2.85 * sx, -6.42, 0.09), m_found, 0.02, 1))
        parts.append(add_beveled_box(f"h2_coltop_{sx}", (0.56, 0.56, 0.20), (2.85 * sx, -6.42, 7.36), m_trim, 0.02, 1))
    # windows: ground floor left/right, second floor 3
    for wx in (-4.8, 4.8):
        parts += add_window_unit(f"h2_gw_{wx}", (wx, -6.15, 4.0), 2.6, 2.8, m_glass, m_trim)
    for wx in (-4.8, 0.0, 4.8):
        parts += add_window_unit(f"h2_uw_{wx}", (wx, -6.15, 11.6), 2.6, 2.8, m_glass, m_trim)
    h2 = join_objects(parts, "env_house_two_story", col_bld, mark_asset=False,
                      origin_mode="ground_center", smooth_angle_deg=35.0)
    finalize_env(h2, "env_house_two_story", col_bld, "env_house_two_story", bevel_width=0.035, segments=1, angle_deg=35.0)

    # 9. env_shopfront (16.0, 12.5, 10.5)
    parts = [
        add_beveled_box("sh_found", (15.4, 11.9, 0.45), (0, 0, 0.225), m_found, 0.06, 1),
        add_beveled_box("sh_body", (15.2, 11.7, 10.20), (0, 0, 5.10), m_shop_brick, 0.08, 1),
        add_beveled_box("sh_belt", (15.4, 11.9, 0.30), (0, 0, 7.55), m_trim, 0.03, 1),
        add_beveled_box("sh_cornice", (16.0, 12.5, 0.30), (0, 0, 10.35), m_roof_b, 0.05, 1),
        add_beveled_box("sh_parapet", (15.6, 12.1, 0.28), (0, 0, 10.06), m_trim, 0.04, 1),
    ]
    # front wall front face y = -5.85
    # shop display window 7.2 x 4.8, sill 1.6 -> z 1.6..6.4, center 4.0, centered x=-2.4
    parts.append(add_beveled_box("sh_win_backing", (7.10, 0.04, 4.70), (-2.4, -5.865, 4.0), m_dark_int, 0.01, 1))
    parts += add_window_unit("sh_win", (-2.4, -5.85, 4.0), 7.2, 4.8, m_glass, m_trim,
                             frame_w=0.20, extra_v=2, extra_h=1)
    # door 3.2 x 6.8 at x=+4.3
    parts += add_door_unit("sh_door", (4.30, -5.85, 0.18), 3.2, 6.8, m_glass, m_trim, m_knob,
                           m_panel=m_wood_d, normal=(0, -1, 0), knob_z=2.8, step=True, m_step=m_found)
    # scalloped red/cream awning at z=7.2 across front
    aw_w = 12.6
    ax0, ax1 = -6.4, 6.2
    # sloped slab (from wall y=-5.86, z=7.34 to front y=-6.23, z=7.06), thickness 0.10
    parts.append(add_quad_slab("sh_awning",
                               [(ax0, -5.86, 7.34), (ax1, -5.86, 7.34), (ax1, -6.23, 7.06), (ax0, -6.23, 7.06)],
                               (0, 0, -0.10), m_awning_stripe))
    # valance scallops along front edge
    n_sc = 12
    for i in range(n_sc):
        sx = ax0 + (i + 0.5) * (ax1 - ax0) / n_sc
        mat = m_awning_red if i % 2 == 0 else m_awning_cream
        parts.append(add_cylinder(f"sh_sc{i}", 0.26, 0.08, (sx, -6.21, 6.94), mat,
                                  rot=(math.radians(90), 0, 0), vertices=10))
    # sign 10.0 x 2.2 at z=7.8..10.0
    parts.append(add_beveled_box("sh_sign_frame", (10.0, 0.24, 2.2), (0, -5.90, 8.90), m_wood_d, 0.04, 1))
    parts.append(add_beveled_box("sh_sign_panel", (9.4, 0.28, 1.62), (0, -5.94, 8.90), m_sign, 0.03, 1))
    sign_text = add_text_mesh("sh_sign_text", "TOWN SHOP", 1.05, (0, -6.10, 8.88), m_knob,
                              col=None, rot=(math.radians(90), 0, 0), extrude=0.03)
    parts.append(sign_text)
    # side windows
    for wy in (0.5,):
        parts += add_window_unit(f"sh_sw_l_{wy}", (-7.60, wy, 4.2), 2.4, 3.4, m_glass, m_trim, normal=(-1, 0, 0))
        parts += add_window_unit(f"sh_sw_r_{wy}", (7.60, wy, 4.2), 2.4, 3.4, m_glass, m_trim, normal=(1, 0, 0))
    # flower boxes under shop display window
    for fx in (-4.5, -0.3):
        parts.append(add_beveled_box(f"sh_fbox_{fx}", (1.4, 0.34, 0.30), (fx, -5.98, 1.28), m_wood_d, 0.03, 1))
        parts.append(add_ico_sphere(f"sh_fgreen_{fx}", 0.28, (fx, -5.98, 1.52), m_leaf_a,
                                    subdivisions=1, scale=(1.4, 0.45, 0.55), jitter=0.12, seed=int(fx * 10) + 100))
    shop = join_objects(parts, "env_shopfront", col_bld, mark_asset=False,
                        origin_mode="ground_center", smooth_angle_deg=35.0)
    finalize_env(shop, "env_shopfront", col_bld, "env_shopfront", bevel_width=0.035, segments=1, angle_deg=35.0)

    # ---------------------------------------------- TOWN PROPS, CAR, FURNITURE
    # 10. env_streetlamp (1.1, 2.4, 13.5)
    parts = [
        add_beveled_box("sl_base", (1.1, 1.1, 0.22), (0, 0.65, 0.11), m_metal, 0.05, 1),
        add_beveled_box("sl_base2", (0.72, 0.72, 0.42), (0, 0.65, 0.43), m_metal, 0.06, 1),
        add_beveled_box("sl_base3", (0.50, 0.50, 0.30), (0, 0.65, 0.79), m_metal, 0.05, 1),
        add_cylinder("sl_pole", 0.18, 11.10, (0, 0.65, 6.65), m_metal, vertices=8, smooth=False),
        add_torus("sl_ring1", 0.21, 0.05, (0, 0.65, 2.1), m_knob, rot=(0, 0, 0), major_segments=16, minor_segments=6),
        add_torus("sl_ring2", 0.21, 0.05, (0, 0.65, 11.4), m_knob, rot=(0, 0, 0), major_segments=16, minor_segments=6),
    ]
    # curved arm from pole top to lantern
    arm_pts = [(0, 0.65, 11.75), (0, 0.30, 12.32), (0, -0.30, 12.62), (0, -0.75, 12.66)]
    parts.append(add_poly_tube("sl_arm", arm_pts, [0.20] * 4, [0.20] * 4, m_metal,
                               ref_up=(1, 0, 0), sides=6, sharp_ridges=False, tip=False))
    # brace
    brace = add_poly_tube("sl_brace", [(0, 0.65, 11.0), (0, 0.05, 11.95), (0, -0.45, 12.45)],
                          [0.09, 0.08, 0.07], [0.09, 0.08, 0.07], m_metal,
                          ref_up=(1, 0, 0), sides=4, sharp_ridges=False, tip=False)
    parts.append(brace)
    # lantern head z 12.2..13.2, top finial to 13.5
    parts.append(add_beveled_box("sl_lantern_glass", (0.55, 0.55, 0.84), (0, -0.75, 12.72), m_lamp, 0.04, 1))
    parts.append(add_beveled_box("sl_lantern_top", (0.74, 0.74, 0.10), (0, -0.75, 13.14), m_metal, 0.03, 1))
    parts.append(add_beveled_box("sl_lantern_bot", (0.68, 0.68, 0.10), (0, -0.75, 12.26), m_metal, 0.03, 1))
    parts.append(add_cone("sl_roof", 0.64, 0.05, 0.30, (0, -0.75, 13.34), m_metal, vertices=4,
                          rot=(0, 0, math.radians(45)), smooth=False))
    # 4 corner ribs of lantern
    for sx in (-1, 1):
        for sy in (-1, 1):
            parts.append(add_beveled_box(f"sl_rib_{sx}_{sy}", (0.06, 0.06, 0.88),
                                         (0.30 * sx, -0.75 + 0.30 * sy, 12.72), m_metal, 0.015, 1))
    lamp = join_objects(parts, "env_streetlamp", col_prp, mark_asset=False,
                        origin_mode="ground_center", smooth_angle_deg=35.0)
    finalize_env(lamp, "env_streetlamp", col_prp, "env_streetlamp", bevel_width=0.03, segments=1, angle_deg=35.0)
    lamp["light_socket"] = [0.0, -1.8, 12.6]

    # 11. env_bench (5.2, 1.7, 2.85), seat top 1.25
    parts = []
    # seat slats top strictly 1.25 (z 1.09..1.25)
    for sy in (-0.62, -0.28, 0.06, 0.40):
        parts.append(add_beveled_box("bn_slat", (4.86, 0.30, 0.16), (0, sy, 1.17), m_wood, 0.03, 1))
    # front seat edge / apron
    parts.append(add_beveled_box("bn_apron_f", (4.90, 0.12, 0.16), (0, -0.79, 1.16), m_wood_d, 0.02, 1))
    # backrest slats (y back face <= 0.85)
    for bz in (1.72, 2.12, 2.50):
        parts.append(add_beveled_box(f"bn_back_{bz}", (4.86, 0.12, 0.28), (0, 0.72, bz), m_wood, 0.03, 1))
    parts.append(add_beveled_box("bn_toprail", (5.0, 0.16, 0.20), (0, 0.75, 2.75), m_wood, 0.03, 1))
    # cast iron side frames at x=+-2.48, outer armrest to +-2.60
    for sx in (-1.0, 1.0):
        x = 2.48 * sx
        parts.append(add_beveled_box("bn_leg_f", (0.18, 0.18, 1.07), (x, -0.70, 0.535), m_metal, 0.03, 1))
        parts.append(add_beveled_box("bn_leg_r", (0.18, 0.18, 1.07), (x, 0.68, 0.535), m_metal, 0.03, 1))
        parts.append(add_beveled_box("bn_post_b", (0.20, 0.20, 2.85), (x, 0.75, 1.425), m_metal, 0.03, 1))
        parts.append(add_beveled_box("bn_side_rail", (0.14, 1.42, 0.14), (x, -0.02, 1.02), m_metal, 0.025, 1))
        parts.append(add_beveled_box("bn_arm", (0.24, 1.50, 0.10), (x, -0.08, 1.86), m_metal, 0.03, 1))
        parts.append(add_beveled_box("bn_arm_sup", (0.14, 0.14, 0.72), (x, -0.70, 1.48), m_metal, 0.025, 1))
    bench = join_objects(parts, "env_bench", col_prp, mark_asset=False,
                         origin_mode="ground_center", smooth_angle_deg=35.0)
    finalize_env(bench, "env_bench", col_prp, "env_bench", bevel_width=0.03, segments=1, angle_deg=35.0)

    # 12. env_fence (5.6, 0.28, 2.8)
    parts = [
        add_beveled_box("fn_rail1", (5.24, 0.28, 0.16), (0, 0, 0.85), m_trim, 0.025, 1),
        add_beveled_box("fn_rail2", (5.24, 0.28, 0.16), (0, 0, 1.85), m_trim, 0.025, 1),
    ]
    n_pickets = 9
    for i in range(n_pickets):
        x = -2.63 + i * (5.26 / (n_pickets - 1))
        parts.append(add_beveled_box(f"fn_p{i}", (0.34, 0.14, 2.44), (x, 0, 1.22), m_trim, 0.03, 1))
        # pointed picket cap (z 2.44..2.80)
        w2, t2 = 0.17, 0.07
        verts = [(x - w2, -t2, 2.44), (x + w2, -t2, 2.44), (x + w2, t2, 2.44), (x - w2, t2, 2.44),
                 (x, 0.0, 2.80)]
        faces = [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4), (3, 2, 1, 0)]
        parts.append(add_from_pydata(f"fn_pcap{i}", verts, faces, m_trim))
    fence = join_objects(parts, "env_fence", col_prp, mark_asset=False,
                         origin_mode="ground_center", smooth_angle_deg=35.0)
    finalize_env(fence, "env_fence", col_prp, "env_fence", bevel_width=0.025, segments=1, angle_deg=35.0)

    # 13. env_car (5.2, 11.2, 4.3)
    parts = []
    # lower body / chassis
    parts.append(add_beveled_box("car_lower", (4.86, 10.40, 1.44), (0, 0, 1.58), m_car, 0.18, 2))
    parts.append(add_beveled_box("car_skirt", (4.30, 10.20, 0.40), (0, 0, 0.72), m_metal, 0.08, 1))
    # hood + trunk crease accents
    parts.append(add_beveled_box("car_hood", (4.30, 2.80, 0.10), (0, -3.75, 2.28), m_car, 0.05, 1))
    # roof
    parts.append(add_beveled_box("car_roof", (3.30, 3.00, 0.24), (0, 0.45, 4.18), m_car, 0.10, 2))
    # pillars
    for sx in (-1.0, 1.0):
        # A pillars slanted forward/back
        parts.append(add_beveled_box(f"car_pa_{sx}", (0.22, 0.20, 2.04),
                                     (1.80 * sx, -1.525, 3.20), m_car, 0.04, 1,
                                     rot=(math.radians(-27.8), 0, 0)))
        # B pillars vertical
        parts.append(add_beveled_box(f"car_pb_{sx}", (0.16, 0.22, 1.80),
                                     (1.86 * sx, 0.35, 3.20), m_car, 0.035, 1))
        # C pillars slanted rear
        parts.append(add_beveled_box(f"car_pc_{sx}", (0.24, 0.24, 1.93),
                                     (1.80 * sx, 2.30, 3.20), m_car, 0.04, 1,
                                     rot=(math.radians(21.2), 0, 0)))
        # roof side rails
        parts.append(add_beveled_box(f"car_rail_{sx}", (0.12, 3.00, 0.12),
                                     (1.72 * sx, 0.45, 4.04), m_car, 0.03, 1))
        # side glass quads (recessed inside pillars x=+-1.78)
        gx = 1.78 * sx
        for gi, (yb0, yb1, yt0, yt1) in enumerate(((-1.72, 0.14, -1.02, 0.14),
                                                   (0.56, 2.42, 0.56, 1.94))):
            verts = []
            for xoff in (-0.025, 0.025):
                xx = gx + xoff
                verts += [(xx, yb0, 2.42), (xx, yb1, 2.42), (xx, yt1, 3.96), (xx, yt0, 3.96)]
            faces = [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
            parts.append(add_from_pydata(f"car_sg_{sx}_{gi}", verts, faces, m_glass_car))
    # windshield (front sloped glass)
    ws_v = [(-1.82, -1.98, 2.34), (1.82, -1.98, 2.34), (1.52, -1.08, 4.04), (-1.52, -1.08, 4.04)]
    parts.append(add_quad_slab("car_windshield", ws_v, (0, 0.045, 0.02), m_glass_car))
    # rear glass
    rw_v = [(-1.78, 2.60, 2.36), (1.78, 2.60, 2.36), (1.50, 1.98, 4.02), (-1.50, 1.98, 4.02)]
    parts.append(add_quad_slab("car_rearglass", rw_v, (0, -0.045, 0.02), m_glass_car))
    # bumpers, grille, headlights, taillights (front y=-5.60, rear y=+5.60)
    parts.append(add_beveled_box("car_bump_f", (4.94, 0.24, 0.42), (0, -5.42, 1.02), m_metal, 0.06, 1))
    parts.append(add_beveled_box("car_bump_r", (4.94, 0.24, 0.42), (0, 5.42, 1.02), m_metal, 0.06, 1))
    parts.append(add_beveled_box("car_grille", (1.70, 0.20, 0.40), (0, -5.40, 1.28), m_metal, 0.04, 1))
    for gz in (1.18, 1.28, 1.38):
        parts.append(add_beveled_box(f"car_grille_s_{gz}", (1.50, 0.05, 0.05), (0, -5.50, gz), m_silver, 0.01, 1))
    for sx in (-1.0, 1.0):
        parts.append(add_beveled_box(f"car_hl_{sx}", (0.72, 0.16, 0.38),
                                     (1.72 * sx, -5.52, 1.28), m_lamp, 0.05, 1))
        parts.append(add_beveled_box(f"car_tl_{sx}", (0.72, 0.12, 0.36),
                                     (1.72 * sx, 5.54, 1.32), m_tail, 0.05, 1))
        # side mirrors: outer x reach +-2.60
        parts.append(add_beveled_box(f"car_mirror_{sx}", (0.30, 0.40, 0.24),
                                     (2.45 * sx, -1.85, 2.55), m_car, 0.06, 1))
        parts.append(add_beveled_box(f"car_mirror_arm_{sx}", (0.20, 0.10, 0.08),
                                     (2.32 * sx, -1.85, 2.48), m_metal, 0.02, 1))
        parts.append(add_beveled_box(f"car_mirror_gl_{sx}", (0.24, 0.035, 0.18),
                                     (2.45 * sx, -1.635, 2.55), m_glass_car, 0.01, 1))
    # wheels: Dia 1.85, alloy rims, wheel arches
    for sx in (-1.0, 1.0):
        for wy in (-3.55, 3.55):
            wx = 2.28 * sx
            parts.append(add_cylinder(f"car_tire_{sx}_{wy}", 0.925, 0.50, (wx, wy, 0.925), m_tire,
                                      rot=(0, math.radians(90), 0), vertices=16))
            parts.append(add_cylinder(f"car_rim_{sx}_{wy}", 0.58, 0.54, (wx, wy, 0.925), m_silver,
                                      rot=(0, math.radians(90), 0), vertices=12))
            ox = (2.28 + 0.275) * sx
            for sp in range(5):
                parts.append(add_beveled_box(f"car_spoke_{sx}_{wy}_{sp}", (0.05, 0.13, 0.95),
                                             (ox, wy, 0.925), m_metal, 0.015, 1,
                                             rot=(math.radians(sp * 36), 0, 0)))
            parts.append(add_cylinder(f"car_hub_{sx}_{wy}", 0.16, 0.07, (ox, wy, 0.925), m_metal,
                                      rot=(0, math.radians(90), 0), vertices=12))
            # wheel arch ring (bottom stays at ground z=0: center z=1.02, major 0.95, minor 0.07)
            parts.append(add_torus(f"car_arch_{sx}_{wy}", 0.95, 0.07, (2.42 * sx, wy, 1.02), m_metal,
                                   rot=(0, math.radians(90), 0), major_segments=14, minor_segments=5))
    car = join_objects(parts, "env_car", col_prp, mark_asset=False,
                       origin_mode="ground_center", smooth_angle_deg=35.0)
    finalize_env(car, "env_car", col_prp, "env_car", bevel_width=0.03, segments=1, angle_deg=35.0)

    # 14. env_table (4.6, 2.8, 2.50), slab underside 2.35
    parts = [
        add_beveled_box("tb_top", (4.60, 2.80, 0.15), (0, 0, 2.425), m_wood, 0.03, 1),
        add_beveled_box("tb_apron_f", (4.16, 0.16, 0.22), (0, -1.16, 2.24), m_wood_d, 0.025, 1),
        add_beveled_box("tb_apron_b", (4.16, 0.16, 0.22), (0, 1.16, 2.24), m_wood_d, 0.025, 1),
        add_beveled_box("tb_apron_l", (0.16, 2.16, 0.22), (-2.06, 0, 2.24), m_wood_d, 0.025, 1),
        add_beveled_box("tb_apron_r", (0.16, 2.16, 0.22), (2.06, 0, 2.24), m_wood_d, 0.025, 1),
    ]
    for lx in (-2.08, 2.08):
        for ly in (-1.16, 1.16):
            parts.append(add_beveled_box(f"tb_leg_{lx}_{ly}", (0.24, 0.24, 2.35),
                                         (lx, ly, 1.175), m_wood_d, 0.035, 1))
    for lx in (-2.08, 2.08):
        parts.append(add_beveled_box(f"tb_stretch_x_{lx}", (0.12, 2.08, 0.12), (lx, 0, 0.48), m_wood_d, 0.02, 1))
    for ly in (-1.16, 1.16):
        parts.append(add_beveled_box(f"tb_stretch_y_{ly}", (3.92, 0.12, 0.12), (0, ly, 0.48), m_wood_d, 0.02, 1))
    table = join_objects(parts, "env_table", col_prp, mark_asset=False,
                         origin_mode="ground_center", smooth_angle_deg=35.0)
    finalize_env(table, "env_table", col_prp, "env_table", bevel_width=0.03, segments=1, angle_deg=35.0)

    # 15. env_chair (2.1, 1.9, 3.4), seat top 1.25
    parts = [
        add_beveled_box("ch_seat", (2.00, 1.78, 0.16), (0, -0.04, 1.17), m_wood, 0.04, 1),
        add_beveled_box("ch_seat_cush", (1.80, 1.56, 0.05), (0, -0.04, 1.225), m_sofa, 0.015, 1),
    ]
    # NOTE seat cushion top would be 1.25: cushion top 1.25 exactly (1.225+0.025)
    for sx in (-0.99, 0.99):
        # back posts z 0..3.40
        parts.append(add_beveled_box(f"ch_post_{sx}", (0.12, 0.16, 3.40), (sx, 0.87, 1.70), m_wood_d, 0.025, 1))
        for ly in (-0.72, 0.72):
            parts.append(add_beveled_box(f"ch_leg_{sx}_{ly}", (0.14, 0.14, 1.09),
                                         (sx, ly, 0.545), m_wood_d, 0.025, 1))
        parts.append(add_beveled_box(f"ch_stretch_s_{sx}", (0.10, 1.36, 0.10), (sx, 0, 0.40), m_wood_d, 0.02, 1))
    parts.append(add_beveled_box("ch_stretch_f", (1.84, 0.10, 0.10), (0, -0.72, 0.40), m_wood_d, 0.02, 1))
    parts.append(add_beveled_box("ch_stretch_b", (1.84, 0.10, 0.10), (0, 0.72, 0.40), m_wood_d, 0.02, 1))
    # backrest top rail + slats
    parts.append(add_beveled_box("ch_toprail", (2.10, 0.16, 0.24), (0, 0.87, 3.28), m_wood, 0.035, 1))
    for bx in (-0.44, 0.0, 0.44):
        parts.append(add_beveled_box(f"ch_slat_{bx}", (0.22, 0.10, 1.62), (bx, 0.87, 2.32), m_wood, 0.025, 1))
    chair = join_objects(parts, "env_chair", col_prp, mark_asset=False,
                         origin_mode="ground_center", smooth_angle_deg=35.0)
    finalize_env(chair, "env_chair", col_prp, "env_chair", bevel_width=0.03, segments=1, angle_deg=35.0)

    # 16. env_desk_pc (4.6, 2.2, 4.1), desk top 2.50 underside 2.35
    parts = [
        add_beveled_box("dk_top", (4.60, 2.20, 0.15), (0, 0, 2.425), m_wood, 0.03, 1),
        add_beveled_box("dk_leg_l", (0.20, 2.00, 2.35), (-2.10, 0, 1.175), m_wood_d, 0.03, 1),
        add_beveled_box("dk_leg_r", (0.20, 2.00, 2.35), (2.10, 0, 1.175), m_wood_d, 0.03, 1),
        add_beveled_box("dk_back", (4.00, 0.12, 0.85), (0, 0.92, 1.75), m_wood_d, 0.02, 1),
        # drawer pedestal under right side
        add_beveled_box("dk_ped", (1.25, 1.80, 2.00), (1.38, 0.02, 1.10), m_wood_d, 0.04, 1),
        # monitor stand + bezel + screen (top 4.10)
        add_beveled_box("dk_mon_base", (0.95, 0.62, 0.08), (0, 0.45, 2.54), m_metal, 0.03, 1),
        add_beveled_box("dk_mon_neck", (0.22, 0.18, 0.52), (0, 0.55, 2.86), m_metal, 0.03, 1),
        add_beveled_box("dk_mon_frame", (2.10, 0.18, 1.30), (0, 0.62, 3.45), m_metal, 0.04, 1),
        add_beveled_box("dk_mon_screen", (1.92, 0.20, 1.12), (0, 0.56, 3.45), m_screen, 0.02, 1),
        # keyboard + mouse
        add_beveled_box("dk_kb", (1.55, 0.50, 0.07), (-0.25, -0.55, 2.535), m_metal, 0.02, 1),
        add_beveled_box("dk_kb_keys", (1.36, 0.36, 0.035), (-0.25, -0.55, 2.578), m_silver, 0.01, 1),
    ]
    for i, dz in enumerate((0.52, 1.12, 1.72)):
        parts.append(add_beveled_box(f"dk_drawer{i}", (1.10, 0.06, 0.52), (1.38, -0.91, dz), m_wood, 0.02, 1))
        parts.append(add_beveled_box(f"dk_handle{i}", (0.42, 0.06, 0.06), (1.38, -0.96, dz), m_knob, 0.015, 1))
    parts.append(add_uv_sphere("dk_mouse", 1.0, (0.98, -0.55, 2.54), m_metal,
                               segments=10, rings=6, scale=(0.16, 0.24, 0.07)))
    desk = join_objects(parts, "env_desk_pc", col_prp, mark_asset=False,
                        origin_mode="ground_center", smooth_angle_deg=35.0)
    finalize_env(desk, "env_desk_pc", col_prp, "env_desk_pc", bevel_width=0.03, segments=1, angle_deg=35.0)

    # 17. env_sofa (7.2, 2.8, 3.3), seat top 1.25, arm top 2.3
    parts = [
        add_beveled_box("sf_base", (6.00, 2.70, 0.50), (0, 0, 0.60), m_sofa, 0.10, 1),
        add_beveled_box("sf_back_frame", (6.00, 0.55, 2.50), (0, 1.125, 2.05), m_sofa, 0.12, 1),
    ]
    # back frame: z 0.80..3.30 top 3.30 exact
    # arms: outer width +-3.60, top 2.30 exact
    for sx in (-1.0, 1.0):
        parts.append(add_beveled_box(f"sf_arm_{sx}", (0.60, 2.78, 2.30), (3.30 * sx, 0, 1.15), m_sofa, 0.12, 2))
    # feet
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            parts.append(add_beveled_box(f"sf_foot_{sx}_{sy}", (0.28, 0.28, 0.35),
                                         (2.85 * sx, 1.05 * sy, 0.175), m_wood_d, 0.03, 1))
    # 3 seat cushions top strictly 1.25 (0.83..1.25)
    for i, cx in enumerate((-1.98, 0.0, 1.98)):
        parts.append(add_beveled_box(f"sf_seat{i}", (1.92, 1.76, 0.42), (cx, -0.45, 1.04), m_sofa, 0.10, 2))
    # back cushions
    for i, cx in enumerate((-1.98, 0.0, 1.98)):
        parts.append(add_beveled_box(f"sf_bcush{i}", (1.88, 0.42, 1.72), (cx, 0.78, 2.06), m_sofa, 0.10, 2,
                                     rot=(math.radians(-8), 0, 0)))
    # throw pillows
    parts.append(add_beveled_box("sf_pillow_l", (0.92, 0.28, 0.92), (-2.45, -0.15, 1.72), m_sofa_accent,
                                 0.10, 2, rot=(math.radians(-14), math.radians(8), math.radians(14))))
    parts.append(add_beveled_box("sf_pillow_r", (0.92, 0.28, 0.92), (2.45, -0.15, 1.72), m_sofa_accent,
                                 0.10, 2, rot=(math.radians(-14), math.radians(-8), math.radians(-14))))
    sofa = join_objects(parts, "env_sofa", col_prp, mark_asset=False,
                        origin_mode="ground_center", smooth_angle_deg=38.0)
    finalize_env(sofa, "env_sofa", col_prp, "env_sofa", bevel_width=0.04, segments=1, angle_deg=35.0)

    # 18. env_tv_stand (5.2, 1.5, 4.2), cabinet top 1.7, screen 1.9..4.2
    parts = [
        add_beveled_box("tv_top", (5.20, 1.50, 0.14), (0, 0, 1.63), m_wood, 0.03, 1),
        add_beveled_box("tv_body", (5.00, 1.36, 1.30), (0, 0, 0.95), m_wood_d, 0.05, 1),
        # TV stand + bezel + screen (screen 1.9..4.2, top 4.2 exact)
        add_beveled_box("tv_stand_base", (1.60, 0.55, 0.08), (0, 0.05, 1.74), m_metal, 0.025, 1),
        add_beveled_box("tv_stand_neck", (0.30, 0.18, 0.22), (0, 0.15, 1.86), m_metal, 0.025, 1),
        add_beveled_box("tv_bezel", (4.40, 0.22, 2.30), (0, 0.10, 3.05), m_metal, 0.05, 1),
        add_beveled_box("tv_screen", (4.10, 0.24, 2.00), (0, 0.06, 3.05), m_screen, 0.02, 1),
    ]
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            parts.append(add_beveled_box(f"tv_foot_{sx}_{sy}", (0.22, 0.22, 0.30),
                                         (2.30 * sx, 0.55 * sy, 0.15), m_wood_d, 0.03, 1))
        parts.append(add_beveled_box(f"tv_door_{sx}", (2.25, 0.07, 1.10),
                                     (1.20 * sx, -0.705, 0.94), m_wood, 0.025, 1))
        parts.append(add_beveled_box(f"tv_handle_{sx}", (0.06, 0.05, 0.34),
                                     (0.18 * sx, -0.745, 0.94), m_knob, 0.015, 1))
    tv = join_objects(parts, "env_tv_stand", col_prp, mark_asset=False,
                      origin_mode="ground_center", smooth_angle_deg=35.0)
    finalize_env(tv, "env_tv_stand", col_prp, "env_tv_stand", bevel_width=0.03, segments=1, angle_deg=35.0)

    # 19. env_mailbox (0.9, 1.4, 3.3)
    parts = [
        add_beveled_box("mb_base", (0.48, 0.48, 0.16), (0, 0, 0.08), m_found, 0.03, 1),
        add_beveled_box("mb_post", (0.22, 0.22, 2.44), (0, 0, 1.38), m_wood_d, 0.03, 1),
        # box z 2.52..2.95, rounded roof half-cylinder r=0.35 to top 3.30
        add_beveled_box("mb_box", (0.74, 1.18, 0.46), (0, 0, 2.73), m_blue, 0.08, 1),
        add_cylinder("mb_roof", 0.37, 1.18, (0, 0, 2.95), m_blue, rot=(math.radians(90), 0, 0), vertices=16),
        # front visor/slot frame + rear hinge (depth 1.4)
        add_beveled_box("mb_visor", (0.78, 0.12, 0.10), (0, -0.64, 2.94), m_blue, 0.03, 1),
        add_beveled_box("mb_slot", (0.46, 0.06, 0.08), (0, -0.63, 2.86), m_dark_int, 0.015, 1),
        add_beveled_box("mb_latch", (0.14, 0.06, 0.14), (0, -0.62, 2.74), m_knob, 0.02, 1),
        add_beveled_box("mb_hinge", (0.20, 0.12, 0.18), (0, 0.64, 2.68), m_metal, 0.02, 1),
        # flag arm + pennant (x outer ~0.45 -> total width ~0.9)
        add_beveled_box("mb_flag_post", (0.07, 0.12, 0.66), (0.43, -0.05, 2.92), m_car, 0.02, 1),
        add_beveled_box("mb_flag", (0.06, 0.42, 0.28), (0.43, 0.16, 3.16), m_car, 0.02, 1),
    ]
    mailbox = join_objects(parts, "env_mailbox", col_prp, mark_asset=False,
                           origin_mode="ground_center", smooth_angle_deg=35.0)
    finalize_env(mailbox, "env_mailbox", col_prp, "env_mailbox", bevel_width=0.025, segments=1, angle_deg=35.0)

    # 20. env_trashcan (1.5, 1.5, 2.6)
    parts = [
        add_cylinder("tc_base", 0.70, 0.12, (0, 0, 0.06), m_metal, vertices=24),
        add_cylinder("tc_body", 0.64, 1.95, (0, 0, 1.05), m_metal_br, vertices=24),
        add_cylinder("tc_rim", 0.70, 0.14, (0, 0, 2.06), m_metal, vertices=24),
        add_cylinder("tc_lid1", 0.75, 0.16, (0, 0, 2.17), m_metal, vertices=24),
        add_cone("tc_lid2", 0.68, 0.26, 0.20, (0, 0, 2.35), m_metal, vertices=24, smooth=True),
    ]
    for i in range(16):
        a = 2 * math.pi * i / 16.0
        parts.append(add_beveled_box(f"tc_rib{i}", (0.08, 0.06, 1.82),
                                     (math.cos(a) * 0.655, math.sin(a) * 0.655, 1.05),
                                     m_metal, 0.015, 1, rot=(0, 0, a)))
    # top handle arc reaching z=2.60
    handle_pts = [(-0.28, 0, 2.42), (-0.18, 0, 2.54), (0.0, 0, 2.60), (0.18, 0, 2.54), (0.28, 0, 2.42)]
    parts.append(add_poly_tube("tc_handle", handle_pts, [0.075] * 5, [0.075] * 5, m_metal,
                               ref_up=(0, 1, 0), sides=6, sharp_ridges=False, tip=False))
    trash = join_objects(parts, "env_trashcan", col_prp, mark_asset=False,
                         origin_mode="ground_center", smooth_angle_deg=35.0)
    finalize_env(trash, "env_trashcan", col_prp, "env_trashcan", bevel_width=0.025, segments=1, angle_deg=35.0)

    # 21. env_dog (1.4, 3.1, 2.0), shoulder 1.45
    parts = [
        add_beveled_box("dg_body", (1.20, 1.55, 0.85), (0, 0.25, 1.025), m_fur, 0.14, 2),
        add_beveled_box("dg_chest", (0.78, 0.40, 0.62), (0, -0.42, 1.06), m_dog_cream, 0.12, 2),
        add_beveled_box("dg_neck", (0.56, 0.46, 0.50), (0, -0.55, 1.32), m_fur, 0.10, 2),
        add_beveled_box("dg_head", (1.02, 0.78, 0.76), (0, -0.86, 1.46), m_fur, 0.16, 2),
        add_beveled_box("dg_snout", (0.46, 0.42, 0.34), (0, -1.27, 1.32), m_dog_cream, 0.08, 2),
        add_beveled_box("dg_nose", (0.20, 0.12, 0.15), (0, -1.49, 1.40), m_tire, 0.04, 2),
        add_beveled_box("dg_jowl_l", (0.26, 0.22, 0.24), (-0.20, -1.22, 1.24), m_dog_cream, 0.06, 1),
        add_beveled_box("dg_jowl_r", (0.26, 0.22, 0.24), (0.20, -1.22, 1.24), m_dog_cream, 0.06, 1),
        # collar + gold tag
        add_beveled_box("dg_collar", (0.78, 0.30, 0.22), (0, -0.54, 1.38), m_dog_collar, 0.06, 1),
        add_beveled_box("dg_tag", (0.16, 0.08, 0.18), (0, -0.70, 1.24), m_knob, 0.03, 1),
        # brow tufts
        add_beveled_box("dg_brow_l", (0.22, 0.16, 0.12), (-0.22, -1.22, 1.64), m_ear, 0.04, 1,
                        rot=(0, math.radians(-14), 0)),
        add_beveled_box("dg_brow_r", (0.22, 0.16, 0.12), (0.22, -1.22, 1.64), m_ear, 0.04, 1,
                        rot=(0, math.radians(14), 0)),
    ]
    for sx in (-1.0, 1.0):
        # eyes + highlights
        parts.append(add_uv_sphere(f"dg_eye_{sx}", 0.09, (0.26 * sx, -1.225, 1.54), m_tire,
                                   segments=10, rings=6, scale=(1.0, 0.7, 1.15)))
        parts.append(add_uv_sphere(f"dg_eyehl_{sx}", 0.032, (0.24 * sx, -1.28, 1.575), m_trim,
                                   segments=6, rings=4))
        # ears (top to 2.0)
        parts.append(add_beveled_box(f"dg_ear_{sx}", (0.30, 0.32, 0.40), (0.48 * sx, -0.78, 1.742),
                                     m_ear, 0.08, 2, rot=(math.radians(-8), math.radians(20 * sx), 0)))
        # legs + paws
        for ly, lname in ((-0.42, "f"), (0.84, "r")):
            parts.append(add_beveled_box(f"dg_leg_{lname}_{sx}", (0.30, 0.30, 0.64),
                                         (0.42 * sx, ly, 0.32), m_fur, 0.08, 2))
            parts.append(add_beveled_box(f"dg_paw_{lname}_{sx}", (0.34, 0.42, 0.18),
                                         (0.42 * sx, ly - 0.05, 0.09), m_dog_cream, 0.06, 2))
    # tail curving up at rear (+Y to +1.55)
    tail_pts = [(0, 0.98, 1.15), (0, 1.18, 1.34), (0, 1.34, 1.62), (0, 1.42, 1.86)]
    parts.append(add_poly_tube("dg_tail", tail_pts, [0.30, 0.26, 0.20, 0.08],
                               [0.30, 0.26, 0.20, 0.08], m_fur,
                               ref_up=(0, 1, 0), sides=6, sharp_ridges=False, tip=True, tip_len=0.02))
    dog = join_objects(parts, "env_dog", col_prp, mark_asset=False,
                       origin_mode="ground_center", smooth_angle_deg=38.0)
    finalize_env(dog, "env_dog", col_prp, "env_dog", bevel_width=0.035, segments=1, angle_deg=35.0)

    bpy.ops.wm.save_as_mainfile(filepath=str(OUT_DIR / "world.blend"))
    print("Saved ->", OUT_DIR / "world.blend")


# =============================================================================
# 2.6 vfx.blend — 6 VFX + 4 Story Props
# =============================================================================
def _vfx_mat(name, color, emission, emission_color=None, preset="glass", alpha=1.0, roughness=0.3):
    mat = make_pbr_mat(name, color, preset=preset, emission=emission,
                       emission_color=emission_color or color, alpha=alpha, roughness=roughness)
    mat.surface_render_method = "BLENDED"
    return mat


def add_star_prism(name, n_spikes, r_out_list, r_in, thickness, mat, col=None, angle_offset=0.0):
    """Layered comic starburst prism in XZ plane facing -Y, centered (0,0,0)."""
    verts = []
    half_t = thickness * 0.5
    n_pts = n_spikes * 2
    for i in range(n_pts):
        a = angle_offset + 2 * math.pi * i / n_pts
        r = r_out_list[i // 2] if i % 2 == 0 else r_in
        x = math.cos(a) * r
        z = math.sin(a) * r
        verts.append((x, -half_t, z))
        verts.append((x, half_t, z))
    front_c = len(verts)
    verts.append((0.0, -half_t * 1.05, 0.0))
    back_c = len(verts)
    verts.append((0.0, half_t * 1.05, 0.0))
    faces = []
    for i in range(n_pts):
        a0 = i * 2
        a1 = ((i + 1) % n_pts) * 2
        # side quad
        faces.append((a0, a1, a1 + 1, a0 + 1))
        # front & back
        faces.append((front_c, a1, a0))
        faces.append((back_c, a0 + 1, a1 + 1))
    return add_from_pydata(name, verts, faces, mat, col)


def build_vfx_blend():
    scene = reset_scene()
    col_vfx = bpy.data.collections.new("VFXLibrary")
    scene.collection.children.link(col_vfx)

    m_core = _vfx_mat("Mat_FireCore", (1.0, 0.94, 0.65), 14.0, (1.0, 0.96, 0.72))
    m_outer = _vfx_mat("Mat_FireOuter", (1.0, 0.34, 0.05), 6.0, (1.0, 0.38, 0.06))
    m_shock = _vfx_mat("Mat_Shockwave", (1.0, 0.72, 0.30), 4.5, (1.0, 0.74, 0.32))
    m_heal = _vfx_mat("Mat_HealGlow", (0.2, 1.0, 0.58), 9.0, (0.25, 1.0, 0.62))
    m_heal_mote = _vfx_mat("Mat_HealMote", (0.72, 1.0, 0.82), 12.0, (0.78, 1.0, 0.86))
    m_light = _vfx_mat("Mat_Lightning", (0.45, 0.85, 1.0), 9.0, (0.45, 0.85, 1.0))
    m_light_core = _vfx_mat("Mat_LightningCore", (1.0, 1.0, 1.0), 16.0, (1.0, 1.0, 1.0))
    m_smoke = make_pbr_mat("Mat_ToonSmoke", (0.92, 0.90, 0.87), preset=None, roughness=0.85)
    m_plasma = _vfx_mat("Mat_BeamPlasma", (0.35, 0.85, 1.0), 8.0, (0.35, 0.85, 1.0), alpha=0.55)
    m_beam_core = _vfx_mat("Mat_BeamCore", (1.0, 1.0, 1.0), 18.0, (1.0, 1.0, 1.0), alpha=0.95)
    m_burst_y = _vfx_mat("Mat_BurstAmber", (1.0, 0.72, 0.18), 7.0, (1.0, 0.72, 0.18))
    m_burst_w = _vfx_mat("Mat_BurstWhite", (1.0, 0.98, 0.88), 14.0, (1.0, 0.98, 0.88))

    m_stone = make_pbr_mat("Mat_StatueStone", (0.66, 0.65, 0.60), preset="stone", procedural="stone_tile")
    m_stone_d = make_pbr_mat("Mat_StatueDark", (0.44, 0.43, 0.41), preset="stone")
    m_stone_h = make_pbr_mat("Mat_StatueHighlight", (0.78, 0.77, 0.72), preset="stone")
    m_blade = make_pbr_mat("Mat_Blade", (0.82, 0.85, 0.90), preset="metal", procedural="metal_brushed")
    m_guard = make_pbr_mat("Mat_GuardGold", (0.94, 0.74, 0.20), preset="gold")
    m_grip = make_pbr_mat("Mat_GripLeather", (0.16, 0.10, 0.08), preset="shoe")
    m_bedwood = make_pbr_mat("Mat_BedWood", (0.46, 0.28, 0.16), preset="wood", procedural="wood_plank")
    m_bedwood_d = make_pbr_mat("Mat_BedWoodDark", (0.30, 0.17, 0.10), preset="wood", procedural="wood_plank")
    m_sheet = make_pbr_mat("Mat_BedSheet", (0.93, 0.92, 0.88), preset="cloth")
    m_blanket = make_pbr_mat("Mat_Blanket", (0.24, 0.48, 0.62), preset="cloth")
    m_blanket_l = make_pbr_mat("Mat_BlanketStripe", (0.84, 0.90, 0.94), preset="cloth")
    m_pillow = make_pbr_mat("Mat_Pillow", (0.96, 0.94, 0.88), preset="cloth")
    m_signwood = make_pbr_mat("Mat_SignWood", (0.46, 0.28, 0.15), preset="wood", procedural="wood_plank")
    m_signboard = make_pbr_mat("Mat_SignBoard", (0.14, 0.18, 0.22), preset="wood")
    m_chalk = make_pbr_mat("Mat_ChalkWhite", (0.92, 0.92, 0.88), preset=None, roughness=0.8)
    m_brass = make_pbr_mat("Mat_Brass", (0.90, 0.72, 0.24), preset="gold")

    # --- 1. vfx_fireball (2.8, 3.3, 2.8) — merged single mesh, NO orphan core object ---
    parts = [add_ico_sphere("fb_core_part", 0.72, (0, -0.15, 0), m_core, subdivisions=2,
                            scale=(1.0, 1.10, 1.0), smooth=True)]
    # swept flame tongues spiraling back +Y
    for k in range(8):
        a0 = k * math.pi / 4.0
        pts = []
        for (r, y, dphi) in ((0.55, -1.00, 0.0), (0.95, -0.10, 0.45), (0.82, 0.85, 0.90), (0.36, 1.65, 1.25)):
            a = a0 + dphi
            pts.append((math.cos(a) * r, y, math.sin(a) * r))
        parts.append(add_poly_tube(f"fb_tongue{k}", pts, [0.58, 0.86, 0.58, 0.02],
                                   [0.52, 0.76, 0.52, 0.01], m_outer, ref_up=(0, 0, 1),
                                   sides=4, sharp_ridges=False, tip=True, tip_len=0.06))
    # inner secondary flame swirl (6 shorter)
    for k in range(6):
        a0 = k * math.pi / 3.0 + 0.3
        pts = [(math.cos(a0) * 0.35, -0.85, math.sin(a0) * 0.35),
               (math.cos(a0 + 0.3) * 0.62, -0.05, math.sin(a0 + 0.3) * 0.62),
               (math.cos(a0 + 0.55) * 0.42, 0.78, math.sin(a0 + 0.55) * 0.42)]
        parts.append(add_poly_tube(f"fb_flame_s{k}", pts, [0.38, 0.50, 0.02],
                                   [0.34, 0.44, 0.01], m_outer, ref_up=(0, 0, 1),
                                   sides=4, sharp_ridges=False, tip=True, tip_len=0.05))
    # equatorial shockwave ring (perpendicular to +Y travel axis)
    parts.append(add_torus("fb_shock", 1.15, 0.07, (0, -0.55, 0), m_shock,
                           rot=(math.radians(90), 0, 0), major_segments=24, minor_segments=8))
    fireball = join_objects(parts, "vfx_fireball", col_vfx, mark_asset=True, origin_mode="center",
                            smooth_angle_deg=45.0, is_vfx=True)
    fit_dims(fireball, TARGET_DIMS["vfx_fireball"], "center")
    fireball.visible_shadow = False
    # ensure no orphaned core object exists
    orphan = bpy.data.objects.get("vfx_fireball_core")
    if orphan is not None:
        bpy.data.objects.remove(orphan, do_unlink=True)

    # --- 2. vfx_heal_ring (3.2, 3.2, 1.2) ---
    parts = [
        add_torus("hr_outer", 1.52, 0.06, (0, 0, 0.12), m_heal,
                  rot=(0, 0, 0), major_segments=28, minor_segments=8),
        add_torus("hr_inner", 1.06, 0.05, (0, 0, -0.12), m_heal,
                  rot=(0, 0, 0), major_segments=24, minor_segments=8),
    ]
    for k in range(6):
        a = k * math.pi / 3.0
        mx, my = math.cos(a) * 1.24, math.sin(a) * 1.24
        mz = 0.46 if k % 2 == 0 else -0.46
        parts.append(add_beveled_box(f"hr_mote_h{k}", (0.30, 0.07, 0.075), (mx, my, mz),
                                     m_heal_mote, 0.02, 1))
        parts.append(add_beveled_box(f"hr_mote_v{k}", (0.075, 0.07, 0.30), (mx, my, mz),
                                     m_heal_mote, 0.02, 1))
    heal = join_objects(parts, "vfx_heal_ring", col_vfx, mark_asset=True, origin_mode="center",
                        smooth_angle_deg=42.0, is_vfx=True)
    fit_dims(heal, TARGET_DIMS["vfx_heal_ring"], "center")
    heal.visible_shadow = False

    # --- 3. vfx_lightning (0.9, 0.6, 4.2) ---
    main_pts = [(0.08, -0.08, -2.10), (0.22, 0.10, -1.60), (-0.12, -0.08, -1.10),
                (-0.24, 0.12, -0.60), (0.10, 0.0, -0.10), (0.26, -0.12, 0.40),
                (-0.08, 0.08, 0.90), (-0.22, -0.10, 1.40), (0.06, 0.04, 1.80),
                (0.0, 0.0, 2.08)]
    main_w = [0.10, 0.22, 0.26, 0.24, 0.26, 0.24, 0.22, 0.20, 0.14, 0.02]
    main_t = [0.08, 0.18, 0.20, 0.18, 0.20, 0.18, 0.18, 0.16, 0.10, 0.01]
    parts = [
        add_poly_tube("lt_main_outer", main_pts, main_w, main_t, m_light,
                      ref_up=(0, 1, 0), sides=4, sharp_ridges=True, tip=True, tip_len=0.04),
        add_poly_tube("lt_main_core", main_pts, [w * 0.44 for w in main_w],
                      [t * 0.44 for t in main_t], m_light_core,
                      ref_up=(0, 1, 0), sides=4, sharp_ridges=True, tip=True, tip_len=0.04),
    ]
    forks = [
        [(-0.20, 0.08, -0.68), (-0.34, 0.14, -0.95), (-0.44, 0.04, -1.28)],
        [(0.24, -0.08, 0.34), (0.36, -0.14, 0.58), (0.44, -0.04, 0.88)],
        [(-0.16, 0.06, 1.28), (-0.30, 0.12, 1.48), (-0.36, 0.02, 1.78)],
        [(0.12, -0.06, -1.48), (0.30, -0.10, -1.66), (0.40, -0.02, -1.90)],
    ]
    for fi, fpts in enumerate(forks):
        fw = [0.14, 0.10, 0.02]
        ft = [0.11, 0.08, 0.01]
        parts.append(add_poly_tube(f"lt_fork_o{fi}", fpts, fw, ft, m_light,
                                   ref_up=(0, 1, 0), sides=4, sharp_ridges=True, tip=True, tip_len=0.03))
        parts.append(add_poly_tube(f"lt_fork_c{fi}", fpts, [w * 0.44 for w in fw],
                                   [t * 0.44 for t in ft], m_light_core,
                                   ref_up=(0, 1, 0), sides=4, sharp_ridges=True, tip=True, tip_len=0.03))
    lightning = join_objects(parts, "vfx_lightning", col_vfx, mark_asset=True, origin_mode="center",
                             smooth_angle_deg=42.0, is_vfx=True)
    fit_dims(lightning, TARGET_DIMS["vfx_lightning"], "center")
    lightning.visible_shadow = False

    # --- 4. vfx_smoke_puff (2.8, 2.2, 2.0) ---
    smoke_lobes = [
        ((0.0, 0.0, 0.0), 0.95, 101),
        ((-0.70, -0.55, 0.10), 0.70, 102),
        ((0.75, 0.55, 0.15), 0.68, 103),
        ((0.25, 0.20, 0.62), 0.55, 104),
        ((-0.40, 0.15, -0.52), 0.55, 105),
        ((0.55, -0.45, -0.35), 0.42, 106),
        ((-0.50, -0.35, 0.58), 0.40, 107),
    ]
    parts = []
    for k, (loc, r, seed) in enumerate(smoke_lobes):
        parts.append(add_ico_sphere(f"sm_lobe{k}", r, loc, m_smoke, subdivisions=2,
                                    jitter=0.10, seed=seed, smooth=False))
    smoke = join_objects(parts, "vfx_smoke_puff", col_vfx, mark_asset=True, origin_mode="center",
                         smooth_angle_deg=24.0, is_vfx=True)
    fit_dims(smoke, TARGET_DIMS["vfx_smoke_puff"], "center")
    smoke.visible_shadow = False

    # --- 5. vfx_beam (1.2, 12.0, 1.2) emitter at origin extending -Y ---
    parts = [
        add_cylinder("bm_outer", 0.60, 12.0, (0, -6.0, 0), m_plasma,
                     rot=(math.radians(90), 0, 0), vertices=20),
        add_cylinder("bm_core", 0.26, 11.6, (0, -6.0, 0), m_beam_core,
                     rot=(math.radians(90), 0, 0), vertices=16),
        add_ico_sphere("bm_flare_outer", 0.60, (0, -0.60, 0), m_plasma, subdivisions=2, smooth=True),
        add_ico_sphere("bm_flare_core", 0.30, (0, -0.30, 0), m_beam_core, subdivisions=2, smooth=True),
        add_torus("bm_ring", 0.34, 0.045, (0, -0.14, 0), m_plasma,
                  rot=(math.radians(90), 0, 0), major_segments=14, minor_segments=5),
    ]
    beam = join_objects(parts, "vfx_beam", col_vfx, mark_asset=True, origin_mode="keep",
                        smooth_angle_deg=45.0, is_vfx=True)
    beam.visible_shadow = False

    # --- 6. vfx_impact_burst (4.6, 0.6, 4.6) ---
    r_amber = [2.30, 1.76, 2.20, 1.68, 2.28, 1.82, 2.18, 1.74, 2.26, 1.80, 2.16, 1.72]
    r_white = [1.48, 1.08, 1.40, 1.02, 1.45, 1.12, 1.38, 1.06, 1.42, 1.10, 1.36, 1.04]
    parts = [
        add_star_prism("ib_outer", 12, r_amber, 0.86, 0.28, m_burst_y, angle_offset=0.08),
        add_star_prism("ib_inner", 12, r_white, 0.56, 0.60, m_burst_w, angle_offset=0.08),
        add_star_prism("ib_mid", 8, [1.82, 1.42, 1.78, 1.38, 1.85, 1.44, 1.76, 1.40], 0.60, 0.50,
                       m_burst_w, angle_offset=0.25),
        add_ico_sphere("ib_hub", 0.44, (0, 0, 0), m_burst_w, subdivisions=2,
                       scale=(1.0, 0.68, 1.0), smooth=False),
    ]
    burst = join_objects(parts, "vfx_impact_burst", col_vfx, mark_asset=True, origin_mode="center",
                         smooth_angle_deg=35.0, is_vfx=True)
    fit_dims(burst, TARGET_DIMS["vfx_impact_burst"], "center")
    burst.visible_shadow = False

    # --- STORY PROP 1: prop_statue (5.2, 4.0, 10.5) ground_center ---
    parts = [
        # stepped stone plinth z 0..2.2
        add_beveled_box("st_step1", (5.20, 4.00, 0.50), (0, 0, 0.25), m_stone_d, 0.05, 1),
        add_beveled_box("st_step2", (4.60, 3.40, 0.50), (0, 0, 0.75), m_stone, 0.05, 1),
        add_beveled_box("st_pedestal", (3.80, 2.80, 1.06), (0, 0, 1.53), m_stone, 0.06, 1),
        add_beveled_box("st_cornice", (4.10, 3.10, 0.14), (0, 0, 2.13), m_stone_h, 0.04, 1),
        add_beveled_box("st_plaque", (1.60, 0.07, 0.66), (0, -1.43, 1.62), m_stone_d, 0.03, 1),
        # colossus legs (z 2.2..4.2) + feet
        add_beveled_box("st_leg_l", (1.22, 1.22, 2.00), (0.64, 0, 3.20), m_stone, 0.08, 1),
        add_beveled_box("st_leg_r", (1.22, 1.22, 2.00), (-0.64, 0, 3.20), m_stone, 0.08, 1),
        add_beveled_box("st_foot_l", (1.28, 1.45, 0.34), (0.64, -0.12, 2.37), m_stone_h, 0.06, 1),
        add_beveled_box("st_foot_r", (1.28, 1.45, 0.34), (-0.64, -0.12, 2.37), m_stone_h, 0.06, 1),
        # torso (z 4.2..7.1)
        add_beveled_box("st_torso", (3.20, 1.60, 2.90), (0, 0, 5.65), m_stone, 0.10, 1),
        add_beveled_box("st_belt", (3.30, 1.70, 0.34), (0, 0, 4.40), m_stone_d, 0.05, 1),
        add_beveled_box("st_buckle", (0.56, 0.14, 0.44), (0, -0.88, 4.40), m_stone_h, 0.04, 1),
        # chest emblem diamond
        add_beveled_box("st_emblem", (0.86, 0.12, 0.86), (0, -0.83, 6.12), m_stone_h, 0.04, 1,
                        rot=(0, math.radians(45), 0)),
        # arms + pauldrons
        add_beveled_box("st_arm_l", (1.10, 1.15, 2.40), (2.02, 0, 5.85), m_stone, 0.08, 1),
        add_beveled_box("st_arm_r", (1.10, 1.15, 2.40), (-2.02, 0, 5.85), m_stone, 0.08, 1),
        add_beveled_box("st_pauld_l", (1.25, 1.40, 0.90), (1.94, 0, 7.10), m_stone_h, 0.10, 1),
        add_beveled_box("st_pauld_r", (1.25, 1.40, 0.90), (-1.94, 0, 7.10), m_stone_h, 0.10, 1),
        add_beveled_box("st_hand_l", (1.00, 1.05, 0.62), (2.02, 0, 4.72), m_stone_h, 0.07, 1),
        add_beveled_box("st_hand_r", (1.00, 1.05, 0.62), (-2.02, -0.55, 5.02), m_stone_h, 0.07, 1),
        # sword held in right hand, grounded toward plinth
        add_beveled_box("st_sword_blade", (0.46, 0.18, 2.10), (-2.02, -0.98, 3.42), m_stone_h, 0.04, 1),
        add_beveled_box("st_sword_guard", (1.10, 0.24, 0.20), (-2.02, -0.98, 4.56), m_stone_d, 0.04, 1),
        add_beveled_box("st_sword_grip", (0.22, 0.22, 0.86), (-2.02, -0.98, 5.08), m_stone_d, 0.04, 1),
        add_beveled_box("st_sword_pommel", (0.40, 0.40, 0.26), (-2.02, -0.98, 5.62), m_stone_h, 0.05, 1),
        # cape / cloak behind
        add_beveled_box("st_cape", (2.60, 0.42, 2.80), (0.0, 0.92, 5.62), m_stone_d, 0.08, 1),
        # neck + head + stone face + helmet crest (top 10.5)
        add_beveled_box("st_neck", (1.05, 1.00, 0.38), (0, 0, 7.27), m_stone_d, 0.05, 1),
        add_beveled_box("st_head", (2.05, 1.85, 1.95), (0, 0, 8.40), m_stone, 0.10, 1),
        add_beveled_box("st_brow", (1.62, 0.18, 0.24), (0, -0.92, 8.86), m_stone_h, 0.04, 1),
        add_beveled_box("st_eye_l", (0.38, 0.10, 0.16), (-0.45, -0.93, 8.62), m_stone_d, 0.02, 1),
        add_beveled_box("st_eye_r", (0.38, 0.10, 0.16), (0.45, -0.93, 8.62), m_stone_d, 0.02, 1),
        add_beveled_box("st_nose", (0.24, 0.26, 0.48), (0, -0.94, 8.40), m_stone_h, 0.04, 1),
        add_beveled_box("st_chin", (1.10, 0.22, 0.42), (0, -0.89, 7.82), m_stone_h, 0.05, 1),
        add_beveled_box("st_helmet", (2.18, 1.98, 0.55), (0, 0, 9.56), m_stone_h, 0.09, 1),
        add_beveled_box("st_crest", (0.42, 1.92, 0.55), (0, 0, 10.225), m_stone_d, 0.05, 1),
        add_beveled_box("st_crest_f", (0.30, 0.42, 0.46), (0, -0.92, 10.18), m_stone_h, 0.04, 1),
    ]
    statue = join_objects(parts, "prop_statue", col_vfx, mark_asset=True, origin_mode="ground_center",
                          smooth_angle_deg=35.0)
    fit_dims(statue, TARGET_DIMS["prop_statue"], "ground_center")
    apply_hard_surface_normals(statue, bevel_width=0.03, segments=1, angle_deg=35.0)
    statue.location = Vector((0, 0, 0))

    # --- STORY PROP 2: prop_sword (0.95, 0.22, 3.8) origin grip-center ---
    parts = []
    # pommel faceted bipyramid z -0.80..-0.44
    pom_verts = [(0, 0, -0.44), (0, 0, -0.80),
                 (0.11, 0, -0.60), (0, 0.11, -0.60), (-0.11, 0, -0.60), (0, -0.11, -0.60)]
    pom_faces = [(0, 2, 3), (0, 3, 4), (0, 4, 5), (0, 5, 2),
                 (1, 3, 2), (1, 4, 3), (1, 5, 4), (1, 2, 5)]
    parts.append(add_from_pydata("sw_pommel", pom_verts, pom_faces, m_guard))
    # wrapped grip centered (0,0,0), z -0.43..+0.43
    parts.append(add_cylinder("sw_grip", 0.085, 0.86, (0, 0, 0), m_grip, vertices=12))
    for gz in (-0.30, -0.10, 0.10, 0.30):
        parts.append(add_torus(f"sw_wrap_{gz}", 0.092, 0.02, (0, 0, gz), m_guard,
                               rot=(0, 0, 0), major_segments=12, minor_segments=6))
    # sculpted crossguard total width 0.95, depth Y 0.22, z 0.42..0.58
    parts.append(add_beveled_box("sw_guard_c", (0.32, 0.22, 0.18), (0, 0, 0.50), m_guard, 0.03, 2))
    for sx in (-1.0, 1.0):
        wpts = [(0.08 * sx, 0, 0.50), (0.26 * sx, 0, 0.545), (0.4675 * sx, 0, 0.585)]
        parts.append(add_poly_tube(f"sw_wing_{sx}", wpts, [0.22, 0.19, 0.08],
                                   [0.18, 0.15, 0.07], m_guard, ref_up=(0, 0, 1),
                                   sides=4, sharp_ridges=True, tip=False))
    # tapered double-edged blade with central ridge z 0.58..3.00
    bpts = [(0, 0, 0.58), (0, 0, 1.40), (0, 0, 2.35), (0, 0, 2.97)]
    bws = [0.34, 0.32, 0.24, 0.04]
    bts = [0.11, 0.10, 0.08, 0.03]
    parts.append(add_poly_tube("sw_blade", bpts, bws, bts, m_blade, ref_up=(0, 1, 0),
                               sides=4, sharp_ridges=True, tip=True, tip_len=0.03))
    # central fuller bevel strips
    parts.append(add_beveled_box("sw_fuller", (0.045, 0.116, 1.35), (0, 0, 1.38), m_guard, 0.012, 1))
    sword = join_objects(parts, "prop_sword", col_vfx, mark_asset=True, origin_mode="keep",
                         smooth_angle_deg=35.0)
    sword.location = Vector((0, 0, 0))

    # --- STORY PROP 3: prop_bed (3.8, 6.8, 3.0) ground_center, mattress top 1.25 ---
    parts = [
        add_beveled_box("bd_base", (3.50, 6.20, 0.25), (0, 0, 0.60), m_bedwood_d, 0.04, 1),
        # frame side rails
        add_beveled_box("bd_rail_l", (0.18, 6.30, 0.46), (1.75, 0, 0.62), m_bedwood, 0.04, 1),
        add_beveled_box("bd_rail_r", (0.18, 6.30, 0.46), (-1.75, 0, 0.62), m_bedwood, 0.04, 1),
        # headboard panel + rail + inset panels
        add_beveled_box("bd_head_panel", (3.30, 0.16, 1.85), (0, 3.25, 1.925), m_bedwood, 0.04, 1),
        add_beveled_box("bd_head_rail", (3.50, 0.22, 0.18), (0, 3.25, 2.88), m_bedwood, 0.04, 1),
        add_beveled_box("bd_head_in1", (0.95, 0.08, 1.42), (-0.95, 3.15, 1.92), m_bedwood_d, 0.03, 1),
        add_beveled_box("bd_head_in2", (0.95, 0.08, 1.42), (0.0, 3.15, 1.92), m_bedwood_d, 0.03, 1),
        add_beveled_box("bd_head_in3", (0.95, 0.08, 1.42), (0.95, 3.15, 1.92), m_bedwood_d, 0.03, 1),
        # footboard panel + rail
        add_beveled_box("bd_foot_panel", (3.30, 0.16, 0.75), (0, -3.25, 0.95), m_bedwood, 0.04, 1),
        add_beveled_box("bd_foot_rail", (3.50, 0.20, 0.16), (0, -3.25, 1.35), m_bedwood, 0.04, 1),
        # mattress top strictly 1.25 (0.70..1.25)
        add_beveled_box("bd_mattress", (3.30, 6.10, 0.55), (0, 0, 0.975), m_sheet, 0.10, 2),
        # pillow
        add_beveled_box("bd_pillow", (2.20, 1.15, 0.38), (0, 2.35, 1.42), m_pillow, 0.14, 2),
        # draped blanket top + sides + foot drape
        add_beveled_box("bd_blanket_top", (3.46, 3.40, 0.09), (0, -1.15, 1.295), m_blanket, 0.03, 1),
        add_beveled_box("bd_blanket_l", (0.10, 3.40, 0.92), (1.70, -1.15, 0.87), m_blanket, 0.03, 1),
        add_beveled_box("bd_blanket_r", (0.10, 3.40, 0.92), (-1.70, -1.15, 0.87), m_blanket, 0.03, 1),
        add_beveled_box("bd_blanket_f", (3.46, 0.10, 0.92), (0, -3.04, 0.87), m_blanket, 0.03, 1),
    ]
    for bi, by in enumerate((-2.55, -1.80, -1.05, -0.30, 0.45)):
        parts.append(add_beveled_box(f"bd_bstripe{bi}", (3.44, 0.16, 0.035), (0, by, 1.355), m_blanket_l, 0.012, 1))
    # corner posts + finials (head top exactly 3.0, foot 1.5)
    for sx in (-1.0, 1.0):
        x = 1.75 * sx
        parts.append(add_beveled_box(f"bd_hpost_{sx}", (0.26, 0.26, 2.86), (x, 3.25, 1.43), m_bedwood_d, 0.04, 1))
        parts.append(add_uv_sphere(f"bd_hfin_{sx}", 0.15, (x, 3.25, 2.85), m_bedwood_d,
                                   segments=10, rings=6))
        parts.append(add_beveled_box(f"bd_fpost_{sx}", (0.26, 0.26, 1.20), (x, -3.25, 0.60), m_bedwood_d, 0.04, 1))
        parts.append(add_uv_sphere(f"bd_ffin_{sx}", 0.15, (x, -3.25, 1.35), m_bedwood_d,
                                   segments=10, rings=6))
    bed = join_objects(parts, "prop_bed", col_vfx, mark_asset=True, origin_mode="ground_center",
                       smooth_angle_deg=35.0)
    fit_dims(bed, TARGET_DIMS["prop_bed"], "ground_center")
    apply_hard_surface_normals(bed, bevel_width=0.03, segments=1, angle_deg=35.0)
    bed.location = Vector((0, 0, 0))

    # --- STORY PROP 4: prop_sign (4.6, 0.40, 5.4) ground_center ---
    parts = [
        # grounded posts z=0..4.8
        add_beveled_box("sg_post_l", (0.24, 0.24, 4.80), (-1.75, 0, 2.40), m_signwood, 0.04, 1),
        add_beveled_box("sg_post_r", (0.24, 0.24, 4.80), (1.75, 0, 2.40), m_signwood, 0.04, 1),
        # base feet z 0..0.16, depth 0.40
        add_beveled_box("sg_foot_l", (0.86, 0.40, 0.16), (-1.75, 0, 0.08), m_signwood, 0.03, 1),
        add_beveled_box("sg_foot_r", (0.86, 0.40, 0.16), (1.75, 0, 0.08), m_signwood, 0.03, 1),
        # framed sign board 4.6 x 2.2 at z 3.2..5.4
        add_beveled_box("sg_frame", (4.60, 0.24, 2.20), (0, 0, 4.30), m_signwood, 0.05, 1),
        add_beveled_box("sg_board", (4.12, 0.28, 1.72), (0, -0.01, 4.30), m_signboard, 0.02, 1),
        # chalk relief lines
        add_beveled_box("sg_chalk_h", (2.30, 0.03, 0.22), (0, -0.155, 4.86), m_chalk, 0.01, 1),
        add_beveled_box("sg_chalk_1", (2.80, 0.03, 0.10), (0, -0.155, 4.40), m_chalk, 0.01, 1),
        add_beveled_box("sg_chalk_2", (2.40, 0.03, 0.10), (0.15, -0.155, 4.10), m_chalk, 0.01, 1),
    ]
    # corner brackets & bolts (front within y=-0.20)
    for sx in (-1.0, 1.0):
        for sz in (3.44, 5.16):
            parts.append(add_uv_sphere(f"sg_bolt_{sx}_{sz}", 0.05, (2.10 * sx, -0.145, sz),
                                       m_brass, segments=8, rings=5))
    sign = join_objects(parts, "prop_sign", col_vfx, mark_asset=True, origin_mode="ground_center",
                        smooth_angle_deg=35.0)
    fit_dims(sign, TARGET_DIMS["prop_sign"], "ground_center")
    apply_hard_surface_normals(sign, bevel_width=0.025, segments=1, angle_deg=35.0)
    sign.location = Vector((0, 0, 0))

    bpy.ops.wm.save_as_mainfile(filepath=str(OUT_DIR / "vfx.blend"))
    print("Saved ->", OUT_DIR / "vfx.blend")


# =============================================================================
# 2.7 sets.blend — 7 Modular Reusable Sets
# =============================================================================
def build_bed_mesh(name, col, mats, join_keep=False):
    """Compact dressed bed: mattress top strictly 1.25, dims 3.8 x 6.8 x 3.0."""
    m_w, m_wd, m_sheet, m_blanket, m_pillow = mats
    parts = [
        add_beveled_box(f"{name}_base", (3.50, 6.20, 0.25), (0, 0, 0.60), m_wd, 0.04, 1, col=None),
        add_beveled_box(f"{name}_rl", (0.18, 6.30, 0.46), (1.75, 0, 0.62), m_w, 0.04, 1, col=None),
        add_beveled_box(f"{name}_rr", (0.18, 6.30, 0.46), (-1.75, 0, 0.62), m_w, 0.04, 1, col=None),
        add_beveled_box(f"{name}_hp", (3.30, 0.16, 1.85), (0, 3.25, 1.925), m_w, 0.04, 1, col=None),
        add_beveled_box(f"{name}_hr", (3.50, 0.22, 0.18), (0, 3.25, 2.88), m_w, 0.04, 1, col=None),
        add_beveled_box(f"{name}_fp", (3.30, 0.16, 0.75), (0, -3.25, 0.95), m_w, 0.04, 1, col=None),
        add_beveled_box(f"{name}_fr", (3.50, 0.20, 0.16), (0, -3.25, 1.35), m_w, 0.04, 1, col=None),
        add_beveled_box(f"{name}_mattress", (3.30, 6.10, 0.55), (0, 0, 0.975), m_sheet, 0.10, 2, col=None),
        add_beveled_box(f"{name}_pillow", (2.20, 1.15, 0.38), (0, 2.35, 1.42), m_pillow, 0.14, 2, col=None),
        add_beveled_box(f"{name}_bl_top", (3.46, 3.40, 0.09), (0, -1.15, 1.295), m_blanket, 0.03, 1, col=None),
        add_beveled_box(f"{name}_bl_l", (0.10, 3.40, 0.92), (1.70, -1.15, 0.87), m_blanket, 0.03, 1, col=None),
        add_beveled_box(f"{name}_bl_r", (0.10, 3.40, 0.92), (-1.70, -1.15, 0.87), m_blanket, 0.03, 1, col=None),
        add_beveled_box(f"{name}_bl_f", (3.46, 0.10, 0.92), (0, -3.04, 0.87), m_blanket, 0.03, 1, col=None),
    ]
    for sx in (-1.0, 1.0):
        x = 1.75 * sx
        parts.append(add_beveled_box(f"{name}_hp_{sx}", (0.26, 0.26, 2.86), (x, 3.25, 1.43), m_wd, 0.04, 1, col=None))
        parts.append(add_ico_sphere(f"{name}_hf_{sx}", 0.15, (x, 3.25, 2.85), m_wd, col=None, subdivisions=1, smooth=True))
        parts.append(add_beveled_box(f"{name}_fp_{sx}", (0.26, 0.26, 1.20), (x, -3.25, 0.60), m_wd, 0.04, 1, col=None))
        parts.append(add_ico_sphere(f"{name}_ff_{sx}", 0.15, (x, -3.25, 1.35), m_wd, col=None, subdivisions=1, smooth=True))
    return join_objects(parts, name, col, mark_asset=False,
                        origin_mode="keep" if join_keep else "ground_center", smooth_angle_deg=35.0)


SET_COLLECTION_NAMES = (
    "set_town_street", "set_infirmary", "set_classroom", "set_arena",
    "set_living_room", "set_great_hall", "set_grass_stage",
)


def _min_dist_origin_to_rect(x0, x1, y0, y1):
    dx = 0.0 if x0 <= 0.0 <= x1 else min(abs(x0), abs(x1))
    dy = 0.0 if y0 <= 0.0 <= y1 else min(abs(y0), abs(y1))
    return math.hypot(dx, dy)


def _max_dist_origin_to_rect(x0, x1, y0, y1):
    return math.hypot(max(abs(x0), abs(x1)), max(abs(y0), abs(y1)))


def audit_sets_coplanar(scene):
    """Automated coplanar z-fighting audit across all 7 sets.

    Checks all floor-level meshes (floors, rugs, paths, curbs, crosswalks, dashes,
    arena rings/discs/ticks, rug borders) for overlapping XY footprints with
    coplanar or buried tops. Raises RuntimeError on any violation.
    """
    deps = bpy.context.evaluated_depsgraph_get()
    total_checked = 0
    total_failures = 0
    for cname in SET_COLLECTION_NAMES:
        col = bpy.data.collections.get(cname)
        if col is None:
            raise RuntimeError(f"Missing set collection: {cname}")
        surfaces = []
        for obj in col.objects:
            if obj.type != "MESH":
                continue
            ev = obj.evaluated_get(deps)
            me = ev.to_mesh()
            if not me.vertices:
                ev.to_mesh_clear()
                continue
            mw = ev.matrix_world
            pts = [mw @ v.co for v in me.vertices]
            ev.to_mesh_clear()
            xs = [p.x for p in pts]
            ys = [p.y for p in pts]
            zs = [p.z for p in pts]
            x0, x1 = min(xs), max(xs)
            y0, y1 = min(ys), max(ys)
            z0, z1 = min(zs), max(zs)
            if z1 <= 0.125 and (z1 - z0) <= 0.72:
                is_circ = obj.name.startswith("arena_ring_") or obj.name == "arena_center_disc"
                r_in, r_out = 0.0, 0.0
                if is_circ:
                    rs = [math.hypot(p.x, p.y) for p in pts]
                    r_in, r_out = min(rs), max(rs)
                is_base_floor = (
                    obj.name.endswith("_floor") or obj.name == "grass_ground"
                    or obj.name in ("town_road", "town_sw_n", "town_sw_s")
                )
                surfaces.append({
                    "name": obj.name, "x0": x0, "x1": x1, "y0": y0, "y1": y1,
                    "z0": z0, "z1": z1, "circ": is_circ, "r_in": r_in, "r_out": r_out,
                    "base": is_base_floor,
                })

        def xy_owns_overlap(a, b):
            ox = min(a["x1"], b["x1"]) - max(a["x0"], b["x0"])
            oy = min(a["y1"], b["y1"]) - max(a["y0"], b["y0"])
            if ox <= 0.002 or oy <= 0.002:
                return False
            if a["circ"] and b["circ"]:
                return (min(a["r_out"], b["r_out"]) - max(a["r_in"], b["r_in"])) > 0.002
            if a["circ"] and not b["circ"]:
                return (_max_dist_origin_to_rect(b["x0"], b["x1"], b["y0"], b["y1"]) > a["r_in"]
                        and _min_dist_origin_to_rect(b["x0"], b["x1"], b["y0"], b["y1"]) < a["r_out"])
            if b["circ"] and not a["circ"]:
                return (_max_dist_origin_to_rect(a["x0"], a["x1"], a["y0"], a["y1"]) > b["r_in"]
                        and _min_dist_origin_to_rect(a["x0"], a["x1"], a["y0"], a["y1"]) < b["r_out"])
            return True

        checked = 0
        failures = []
        min_overlay_dz = None
        min_pair_dz = None
        for i in range(len(surfaces)):
            for j in range(i + 1, len(surfaces)):
                a, b = surfaces[i], surfaces[j]
                if not xy_owns_overlap(a, b):
                    continue
                checked += 1
                dz_top = abs(a["z1"] - b["z1"])
                min_pair_dz = dz_top if min_pair_dz is None else min(min_pair_dz, dz_top)
                if a["base"] and not b["base"]:
                    fl, ov = a, b
                elif b["base"] and not a["base"]:
                    fl, ov = b, a
                else:
                    fl, ov = None, None
                if fl is not None:
                    dz = ov["z1"] - fl["z1"]
                    min_overlay_dz = dz if min_overlay_dz is None else min(min_overlay_dz, dz)
                    is_rug = "rug" in ov["name"] and "border" not in ov["name"]
                    min_req = 0.018 if is_rug else 0.020
                    if dz < min_req - 1e-4:
                        failures.append((a["name"], b["name"], f"overlay_top_dz={dz:.4f} < {min_req:.3f}"))
                    # Border stacked on rug must sit strictly above rug top
                    if "border" in ov["name"] and fl["z1"] > 0.005:
                        if ov["z0"] < fl["z1"] + 0.002 - 1e-4:
                            failures.append((a["name"], b["name"], f"border_zmin={ov['z0']:.4f} <= rug_top={fl['z1']:.4f}"))
                else:
                    # Two non-base floor-level surfaces overlapping in XY
                    flat_a = (a["z1"] - a["z0"]) < 0.002
                    flat_b = (b["z1"] - b["z0"]) < 0.002
                    if flat_a and flat_b:
                        if dz_top < 0.015 - 1e-4:
                            failures.append((a["name"], b["name"], f"coplanar_decals_dZ={dz_top:.4f} < 0.015"))
                    else:
                        # Thick stacked boxes: either Z intervals disjoint by >=0.002 or tops separated >=0.015
                        disjoint = (a["z0"] >= b["z1"] + 0.002 - 1e-4) or (b["z0"] >= a["z1"] + 0.002 - 1e-4)
                        if not disjoint and dz_top < 0.015 - 1e-4:
                            failures.append((a["name"], b["name"], f"overlapping_tops_dZ={dz_top:.4f} < 0.015"))
        total_checked += checked
        total_failures += len(failures)
        print(f"[COPLANAR AUDIT] {cname:17s}: surfaces={len(surfaces):2d} pairs={checked:3d} "
              f"min_overlay_dZ={min_overlay_dz if min_overlay_dz is not None else 0.0:+.4f} "
              f"failures={len(failures)}")
        for fa, fb, msg in failures:
            print(f"  [FAIL] {fa} vs {fb}: {msg}")
    if total_failures:
        raise RuntimeError(f"Coplanar audit FAILED with {total_failures} violation(s)!")
    print(f"[COPLANAR AUDIT] ALL 7 SETS PASSED: {total_checked} overlapping XY floor/overlay pairs, 0 failures")
    return total_checked


def verify_cc0_textures():
    """Verify all 6 CC0 ambientCG ground textures are packed and wired via BOX projection."""
    req_files = (
        "grass_col.jpg", "grass_nrm.jpg",
        "concrete_col.jpg", "concrete_nrm.jpg",
        "asphalt_col.jpg", "asphalt_nrm.jpg",
    )
    total_bytes = 0
    for fname in req_files:
        img = bpy.data.images.get(fname)
        if img is None:
            raise RuntimeError(f"Missing CC0 image: {fname}")
        if img.packed_file is None:
            raise RuntimeError(f"CC0 image not packed: {fname}")
        sz = int(img.packed_file.size)
        total_bytes += sz
        expected_cs = "Non-Color" if "_nrm" in fname else "sRGB"
        if img.colorspace_settings.name != expected_cs:
            raise RuntimeError(f"{fname} colorspace={img.colorspace_settings.name} != {expected_cs}")
        print(f"[CC0 PACK] {fname:18s}: {img.size[0]}x{img.size[1]} packed={sz:7d}B colorspace={img.colorspace_settings.name}")
    check_mats = ("Mat_Grass", "Mat_Sidewalk", "Mat_GrassPath", "Mat_Asphalt")
    for mname in check_mats:
        mat = bpy.data.materials.get(mname)
        if mat is None or mat.node_tree is None:
            raise RuntimeError(f"Missing CC0 material: {mname}")
        nodes = mat.node_tree.nodes
        tc_node = nodes.get("CC0_Color")
        tn_node = nodes.get("CC0_Normal")
        if tc_node is None or tn_node is None:
            raise RuntimeError(f"Material {mname} missing CC0 texture nodes")
        for nd in (tc_node, tn_node):
            if nd.projection != "BOX" or abs(nd.projection_blend - 0.25) > 1e-4:
                raise RuntimeError(f"Material {mname} node {nd.name} BOX projection misconfigured")
    print(f"[CC0 PACK] 6/6 textures packed ({total_bytes}B total), 4 ground materials wired with BOX projection")
    return total_bytes


def build_sets_blend():
    scene = reset_scene()

    def _make_ground_mat(name, color, base_preset, fallback_proc, col_file, nrm_file,
                         tint_srgb=None, scale=0.08, nrm_strength=0.22, rough_val=0.80):
        mat = make_pbr_mat(name, color, preset=base_preset)
        nt = mat.node_tree
        bsdf = nt.nodes.get("Principled BSDF")
        if bsdf is None:
            bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        if not _apply_cc0_texture(mat, nt, bsdf, col_file, nrm_file,
                                  tint_srgb=tint_srgb, scale=scale,
                                  nrm_strength=nrm_strength, rough_val=rough_val):
            if fallback_proc:
                _apply_procedural(mat, nt, bsdf, exact_srgb_to_lin(color), fallback_proc)
        return mat

    # -------- Shared set materials (Stylized Hybrid PBR, zero flat stages) --------
    m_floor = make_pbr_mat("Mat_TileFloor", (0.76, 0.72, 0.64), preset="stone", procedural="stone_tile")
    m_grass = _make_ground_mat(
        "Mat_Grass", (0.34, 0.64, 0.30), None, "grass",
        "grass_col.jpg", "grass_nrm.jpg",
        tint_srgb=(0.46, 0.84, 0.34), scale=0.09, nrm_strength=0.22, rough_val=0.80,
    )
    m_wall = make_pbr_mat("Mat_StoneWall", (0.84, 0.81, 0.75), preset="stone", procedural="stone_tile")
    m_pillar = make_pbr_mat("Mat_MarblePillar", (0.90, 0.88, 0.84), preset="stone")
    m_pillar.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.42
    m_banner = make_pbr_mat("Mat_RoyalBanner", (0.12, 0.24, 0.62), preset="cloth")
    m_gold = make_pbr_mat("Mat_GoldTrim", (0.84, 0.64, 0.20), preset="gold")
    m_road = _make_ground_mat(
        "Mat_Asphalt", (0.20, 0.21, 0.24), None, "asphalt",
        "asphalt_col.jpg", "asphalt_nrm.jpg",
        tint_srgb=(0.32, 0.35, 0.42), scale=0.15, nrm_strength=0.22, rough_val=0.80,
    )
    m_sidewalk = _make_ground_mat(
        "Mat_Sidewalk", (0.72, 0.72, 0.70), "stone", "stone_tile",
        "concrete_col.jpg", "concrete_nrm.jpg",
        tint_srgb=(0.88, 0.84, 0.76), scale=0.14, nrm_strength=0.20, rough_val=0.82,
    )
    m_shop_a = make_pbr_mat("Mat_ShopBlue", (0.28, 0.50, 0.74), preset="plaster")
    m_shop_b = make_pbr_mat("Mat_ShopWarm", (0.82, 0.56, 0.34), preset="plaster")
    m_shop_c = make_pbr_mat("Mat_ShopMint", (0.56, 0.78, 0.68), preset="plaster")
    m_shop_d = make_pbr_mat("Mat_ShopRose", (0.86, 0.62, 0.62), preset="plaster")
    m_shop_e = make_pbr_mat("Mat_ShopCream", (0.94, 0.90, 0.80), preset="plaster")
    m_shop_f = make_pbr_mat("Mat_ShopSlate", (0.44, 0.52, 0.66), preset="plaster")
    m_crowd_dark = make_pbr_mat("Mat_CrowdDark", (0.16, 0.16, 0.22), preset=None, roughness=0.72, specular=0.15)
    m_crowd_skin = make_pbr_mat("Mat_CrowdSkin", (0.74, 0.63, 0.54), preset=None, roughness=0.72, specular=0.15)
    m_wood_fl = make_pbr_mat("Mat_WoodFloor", (0.62, 0.42, 0.24), preset="wood", procedural="wood_plank")
    m_wood_d = make_pbr_mat("Mat_SetWoodDark", (0.30, 0.17, 0.09), preset="wood", procedural="wood_plank")
    m_cream_w = make_pbr_mat("Mat_WarmWall", (0.94, 0.90, 0.82), preset="plaster")
    m_wainscot = make_pbr_mat("Mat_Wainscot", (0.74, 0.64, 0.50), preset="wood", procedural="wood_plank")
    m_trim_w = make_pbr_mat("Mat_SetTrimWhite", (0.96, 0.95, 0.92), preset="wood")
    m_rug = make_pbr_mat("Mat_Rug", (0.76, 0.34, 0.28), preset="cloth")
    m_rug_b = make_pbr_mat("Mat_RugBorder", (0.92, 0.80, 0.52), preset="cloth")
    m_curtain = make_pbr_mat("Mat_Curtain", (0.68, 0.86, 0.84), preset="cloth")
    m_curtain_rose = make_pbr_mat("Mat_CurtainRose", (0.82, 0.48, 0.44), preset="cloth")
    m_win_sun = make_pbr_mat("Mat_RoomWindow", (1.0, 0.90, 0.68), preset="glass",
                             emission=1.0, emission_color=(1.0, 0.88, 0.64))
    m_win_frost = make_pbr_mat("Mat_WindowGlassDark", (0.12, 0.20, 0.30), preset="glass", emission=0.0)
    m_chalk = make_pbr_mat("Mat_Chalkboard", (0.12, 0.28, 0.18), preset=None, roughness=0.78)
    m_chalk_white = make_pbr_mat("Mat_ChalkMark", (0.90, 0.92, 0.88), preset=None, roughness=0.8)
    m_cork = make_pbr_mat("Mat_Cork", (0.76, 0.58, 0.38), preset=None, roughness=0.86)
    m_metal_set = make_pbr_mat("Mat_SetMetal", (0.24, 0.26, 0.30), preset="metal")
    m_brass = make_pbr_mat("Mat_SetBrass", (0.90, 0.72, 0.24), preset="gold")
    m_green = make_pbr_mat("Mat_SetGreen", (0.24, 0.64, 0.26), preset="foliage")
    m_found = make_pbr_mat("Mat_SetFound", (0.50, 0.50, 0.52), preset="stone", procedural="stone_tile")
    m_wood = make_pbr_mat("Mat_SetWood", (0.50, 0.30, 0.16), preset="wood", procedural="wood_plank")
    m_glass = make_pbr_mat("Mat_SetGlass", (0.12, 0.20, 0.30), preset="glass", emission=0.0)
    m_roof_r = make_pbr_mat("Mat_SetRoofRed", (0.62, 0.22, 0.18), preset="brick", procedural="stone_tile")
    m_roof_b = make_pbr_mat("Mat_SetRoofSlate", (0.24, 0.30, 0.42), preset="brick", procedural="stone_tile")
    m_awning_stripe = make_pbr_mat("Mat_SetAwningStripe", (0.72, 0.22, 0.20), preset="cloth", procedural="tent_stripe")
    m_awning_red = make_pbr_mat("Mat_SetAwningRed", (0.58, 0.12, 0.14), preset="cloth")
    m_awning_cream = make_pbr_mat("Mat_SetAwningCream", (0.92, 0.84, 0.72), preset="cloth")
    m_sign = make_pbr_mat("Mat_SetSign", (0.14, 0.18, 0.28), preset="wood")
    m_silver = make_pbr_mat("Mat_SetSilver", (0.78, 0.80, 0.84), preset="metal")
    m_lamp = make_pbr_mat("Mat_SetLampGlow", (1.0, 0.90, 0.62), preset="glass", emission=7.0)
    m_pillow = make_pbr_mat("Mat_SetPaper", (0.96, 0.94, 0.88), preset="cloth")
    m_sheet = make_pbr_mat("Mat_SetBedSheet", (0.92, 0.92, 0.90), preset="cloth")
    m_blanket = make_pbr_mat("Mat_SetBlanket", (0.44, 0.72, 0.76), preset="cloth")

    # ===================================================== SET 1: set_town_street
    col_town = bpy.data.collections.new("set_town_street")
    scene.collection.children.link(col_town)

    def town_box(name, size, loc, mat, bevel=0.04, seg=1, col=col_town, rot=(0, 0, 0), hard=True):
        return add_beveled_box(name, size, loc, mat, bevel, seg, col=col, rot=rot, hard_surface=hard)

    # Road top z=-0.16, sidewalks top z=0.00
    town_box("town_road", (60.0, 10.0, 0.40), (0, 0, -0.36), m_road, 0.03, 1)
    town_box("town_sw_n", (60.0, 6.0, 0.60), (0, 8.0, -0.30), m_sidewalk, 0.04, 1)
    town_box("town_sw_s", (60.0, 5.0, 0.60), (0, -7.5, -0.30), m_sidewalk, 0.04, 1)
    # curb edge trims seated slightly proud of sidewalk (top z=+0.04, no coplanar overlap)
    town_box("town_curb_n", (60.0, 0.24, 0.20), (0, 5.12, -0.06), m_trim_w, 0.02, 1)
    town_box("town_curb_s", (60.0, 0.24, 0.20), (0, -5.12, -0.06), m_trim_w, 0.02, 1)
    # crosswalk stripes (top on road z=-0.132, +0.028 above road -0.16)
    for cx in (-9.0, 10.5):
        for i in range(7):
            yy = -3.9 + i * 1.3
            town_box(f"town_cw_{cx}_{i}", (2.6, 0.55, 0.028), (cx, yy, -0.146), m_trim_w, 0.008, 1, hard=False)
    # lane dashes
    for i, lx in enumerate(range(-27, 28, 4)):
        if abs(lx - (-9)) < 2.5 or abs(lx - 10.5) < 2.5:
            continue
        town_box(f"town_dash_{i}", (1.8, 0.18, 0.028), (lx, 0, -0.146), m_gold, 0.008, 1, hard=False)

    # 6 detailed facades (13-17u tall, zero sinking: bottom z=0, top z=h)
    bldg_mat_list = [m_shop_a, m_shop_b, m_shop_e, m_shop_c, m_shop_d, m_shop_f]
    bldg_specs = [
        (-23.5, 8.6, 13.2, True),
        (-14.0, 8.4, 14.8, False),
        (-4.5, 8.6, 13.8, True),
        (4.6, 8.6, 16.2, True),
        (14.0, 8.4, 15.2, False),
        (23.5, 8.6, 17.0, True),
    ]

    def build_town_building(name, width, depth, height, mat, has_awning, idx):
        parts = [
            add_beveled_box(f"{name}_body", (width, depth, height - 0.45), (0, 0, (height - 0.45) * 0.5),
                            mat, 0.06, 1, col=None, hard_surface=False),
            add_beveled_box(f"{name}_plinth", (width + 0.12, depth + 0.12, 0.42), (0, 0, 0.21),
                            m_found, 0.04, 1, col=None),
            add_beveled_box(f"{name}_cornice", (width + 0.45, depth + 0.45, 0.45), (0, 0, height - 0.225),
                            m_trim_w, 0.05, 1, col=None),
            add_beveled_box(f"{name}_roof", (width + 0.15, depth + 0.15, 0.60), (0, 0, height - 0.55),
                            m_roof_b if idx % 2 else m_roof_r, 0.04, 1, col=None),
        ]
        front_y = -depth * 0.5
        door_x = 0.9 if width < 8.5 else 0.0
        door_w = 3.2
        parts += add_door_unit(f"{name}_door", (door_x, front_y, 0.20), door_w, 6.8, m_wood_d,
                               m_trim_w, m_brass, m_panel=m_wood, normal=(0, -1, 0),
                               knob_z=2.8, step=True, m_step=m_found)
        # ground floor windows (2.6 x 2.8)
        if door_x == 0.0:
            for gx in (-(width * 0.5 - 1.85), (width * 0.5 - 1.85)):
                parts += add_window_unit(f"{name}_gw_{gx}", (gx, front_y, 4.0), 2.6, 2.8, m_glass, m_trim_w)
        else:
            parts += add_window_unit(f"{name}_gwL", (-(width * 0.5 - 1.85), front_y, 4.0), 2.6, 2.8, m_glass, m_trim_w)
        # second floor windows
        rows = [9.6]
        if height >= 16.0:
            rows.append(13.2)
        for r_i, rz in enumerate(rows):
            if door_x == 0.0:
                for wx in (-(width * 0.5 - 1.85), 0.0, (width * 0.5 - 1.85)):
                    parts += add_window_unit(f"{name}_w{r_i}_{wx}", (wx, front_y, rz), 2.6, 2.8, m_glass, m_trim_w)
            else:
                for wx in (-(width * 0.5 - 1.85), (width * 0.5 - 1.85)):
                    parts += add_window_unit(f"{name}_w{r_i}_{wx}", (wx, front_y, rz), 2.6, 2.8, m_glass, m_trim_w)
        # awning + shop sign on storefronts
        if has_awning:
            ax0 = -width * 0.5 + 0.45
            ax1 = width * 0.5 - 0.45
            aw_z_back = 7.38
            aw_z_front = 7.05
            parts.append(add_quad_slab(f"{name}_awning",
                                       [(ax0, front_y - 0.02, aw_z_back), (ax1, front_y - 0.02, aw_z_back),
                                        (ax1, front_y - 0.46, aw_z_front), (ax0, front_y - 0.46, aw_z_front)],
                                       (0, 0, -0.09), m_awning_stripe))
            for si in range(8):
                sx = ax0 + (si + 0.5) * (ax1 - ax0) / 8.0
                parts.append(add_cylinder(f"{name}_sc{si}", 0.22, 0.07, (sx, front_y - 0.45, aw_z_front - 0.12),
                                          m_awning_red if si % 2 == 0 else m_awning_cream,
                                          rot=(math.radians(90), 0, 0), vertices=8))
            if height >= 13.2:
                parts.append(add_beveled_box(f"{name}_sign_f", (min(5.6, width - 1.4), 0.20, 1.25),
                                             (door_x * 0.5, front_y - 0.10, 8.45), m_wood_d, 0.03, 1, col=None))
                parts.append(add_beveled_box(f"{name}_sign_p", (min(5.0, width - 2.0), 0.24, 0.86),
                                             (door_x * 0.5, front_y - 0.12, 8.45), m_sign, 0.02, 1, col=None))
        # side trim pilasters
        for sx in (-1.0, 1.0):
            parts.append(add_beveled_box(f"{name}_pil_{sx}", (0.28, 0.22, height - 0.6),
                                         (sx * (width * 0.5 - 0.14), front_y - 0.07, (height - 0.6) * 0.5),
                                         m_trim_w, 0.03, 1, col=None))
        bldg = join_objects(parts, name, col_town, mark_asset=False, origin_mode="ground_center",
                            smooth_angle_deg=35.0)
        bldg.location = Vector((0, 0, 0))
        return bldg

    for bi, (bx, bw, bh, awn) in enumerate(bldg_specs):
        bldg = build_town_building(f"town_bldg_{bi}", bw, 5.6, bh, bldg_mat_list[bi], awn, bi)
        bldg.location = Vector((bx, 8.15, 0.0))

    # helper for compact set streetlamp / bench / trashcan
    def make_set_streetlamp(name, x, y, col):
        parts = [
            add_beveled_box(f"{name}_base", (1.1, 1.1, 0.22), (0, 0.65, 0.11), m_metal_set, 0.04, 1, col=None),
            add_beveled_box(f"{name}_base2", (0.72, 0.72, 0.42), (0, 0.65, 0.43), m_metal_set, 0.05, 1, col=None),
            add_cylinder(f"{name}_pole", 0.17, 11.1, (0, 0.65, 6.55), m_metal_set, vertices=8, smooth=False),
            add_poly_tube(f"{name}_arm", [(0, 0.65, 11.8), (0, 0.25, 12.30), (0, -0.30, 12.60), (0, -0.75, 12.64)],
                          [0.18] * 4, [0.18] * 4, m_metal_set, ref_up=(1, 0, 0), sides=6, sharp_ridges=False, tip=False),
            add_beveled_box(f"{name}_glass", (0.55, 0.55, 0.84), (0, -0.75, 12.70), m_lamp, 0.04, 1, col=None),
            add_beveled_box(f"{name}_ltop", (0.74, 0.74, 0.10), (0, -0.75, 13.12), m_metal_set, 0.03, 1, col=None),
            add_beveled_box(f"{name}_lbot", (0.68, 0.68, 0.10), (0, -0.75, 12.24), m_metal_set, 0.03, 1, col=None),
            add_cone(f"{name}_roof", 0.64, 0.05, 0.30, (0, -0.75, 13.32), m_metal_set, vertices=4,
                     rot=(0, 0, math.radians(45)), smooth=False),
        ]
        lamp = join_objects(parts, name, col, mark_asset=False, origin_mode="ground_center",
                            smooth_angle_deg=35.0)
        apply_hard_surface_normals(lamp, bevel_width=0.03, segments=1, angle_deg=35.0)
        lamp.location = Vector((x, y, 0.0))
        lamp["light_socket"] = [0.0, -1.8, 12.6]
        return lamp

    for li, (lx, ly) in enumerate(((-20.0, 5.9), (-5.5, 5.9), (8.5, 5.9), (23.0, 5.9))):
        make_set_streetlamp(f"town_lamp_{li}", lx, ly, col_town)

    # 2 benches + 2 trashcans (south sidewalk top z=0)
    def make_set_bench(name, x, y, col):
        parts = [
            add_beveled_box(f"{name}_seat", (4.86, 1.35, 0.16), (0, 0, 1.17), m_wood, 0.04, 1, col=None),
            add_beveled_box(f"{name}_back1", (4.86, 0.16, 0.34), (0, 0.78, 1.85), m_wood, 0.03, 1, col=None),
            add_beveled_box(f"{name}_back2", (4.86, 0.16, 0.34), (0, 0.78, 2.35), m_wood, 0.03, 1, col=None),
            add_beveled_box(f"{name}_top", (5.0, 0.20, 0.18), (0, 0.78, 2.76), m_wood, 0.03, 1, col=None),
        ]
        for sx in (-1.0, 1.0):
            xx = 2.48 * sx
            parts.append(add_beveled_box(f"{name}_lf_{sx}", (0.20, 0.20, 1.07), (xx, -0.62, 0.535), m_metal_set, 0.03, 1, col=None))
            parts.append(add_beveled_box(f"{name}_lb_{sx}", (0.20, 0.20, 2.85), (xx, 0.78, 1.425), m_metal_set, 0.03, 1, col=None))
            parts.append(add_beveled_box(f"{name}_arm_{sx}", (0.24, 1.50, 0.10), (xx, 0.05, 1.86), m_metal_set, 0.03, 1, col=None))
        b = join_objects(parts, name, col, mark_asset=False, origin_mode="ground_center", smooth_angle_deg=35.0)
        apply_hard_surface_normals(b, bevel_width=0.03, segments=1, angle_deg=35.0)
        b.location = Vector((x, y, 0.0))
        b.rotation_euler = Euler((0, 0, math.pi), "XYZ")
        return b

    make_set_bench("town_bench_0", -12.5, -6.6, col_town)
    make_set_bench("town_bench_1", 7.5, -6.6, col_town)

    def make_set_trash(name, x, y, col):
        parts = [
            add_cylinder(f"{name}_body", 0.62, 1.90, (0, 0, 1.07), m_silver, vertices=14),
            add_cylinder(f"{name}_base", 0.68, 0.12, (0, 0, 0.06), m_metal_set, vertices=14),
            add_cylinder(f"{name}_lid", 0.73, 0.14, (0, 0, 2.09), m_metal_set, vertices=14),
            add_cone(f"{name}_dome", 0.64, 0.28, 0.18, (0, 0, 2.25), m_metal_set, vertices=14),
        ]
        for i in range(6):
            a = 2 * math.pi * i / 6
            parts.append(add_beveled_box(f"{name}_rib{i}", (0.08, 0.06, 1.72),
                                         (math.cos(a) * 0.63, math.sin(a) * 0.63, 1.07), m_metal_set,
                                         0.015, 1, col=None, rot=(0, 0, a)))
        parts.append(add_poly_tube(f"{name}_h", [(-0.25, 0, 2.34), (0, 0, 2.52), (0.25, 0, 2.34)],
                                   [0.07] * 3, [0.07] * 3, m_metal_set, ref_up=(0, 1, 0), sides=6,
                                   sharp_ridges=False, tip=False))
        t = join_objects(parts, name, col, mark_asset=False, origin_mode="ground_center", smooth_angle_deg=35.0)
        apply_hard_surface_normals(t, bevel_width=0.02, segments=1, angle_deg=35.0)
        t.location = Vector((x, y, 0.0))
        return t

    make_set_trash("town_trash_0", -9.8, 5.95, col_town)
    make_set_trash("town_trash_1", 15.2, 5.95, col_town)
    col_town.asset_mark()

    # ======================================================== SET 2: set_infirmary
    col_inf = bpy.data.collections.new("set_infirmary")
    scene.collection.children.link(col_inf)

    def set_box(name, size, loc, mat, bevel=0.04, seg=1, col=col_inf, rot=(0, 0, 0), hard=True):
        return add_beveled_box(name, size, loc, mat, bevel, seg, col=col, rot=rot, hard_surface=hard)

    # Floor top z=0.00
    set_box("inf_floor", (18.0, 16.0, 0.50), (0, 0, -0.25), m_wood_fl, 0.03, 1)
    set_box("inf_back", (18.0, 0.50, 9.0), (0, 8.25, 4.5), m_cream_w, 0.04, 1)
    set_box("inf_right", (0.50, 16.0, 9.0), (9.25, 0, 4.5), m_cream_w, 0.04, 1)
    # left wall split around sunlit window (opening y -1.3..1.3, z 2.6..5.4)
    set_box("inf_left_below", (0.50, 16.0, 2.60), (-9.25, 0, 1.30), m_cream_w, 0.03, 1)
    set_box("inf_left_above", (0.50, 16.0, 3.60), (-9.25, 0, 7.20), m_cream_w, 0.03, 1)
    set_box("inf_left_front", (0.50, 6.70, 2.80), (-9.25, -4.65, 4.0), m_cream_w, 0.03, 1)
    set_box("inf_left_back", (0.50, 6.70, 2.80), (-9.25, 4.65, 4.0), m_cream_w, 0.03, 1)
    # ceiling + wood beams (closed room, no sky leak)
    set_box("inf_ceiling", (18.0, 16.0, 0.40), (0, 0, 9.20), m_cream_w, 0.03, 1)
    for by in (-4.0, 0.0, 4.0):
        set_box(f"inf_beam_{by}", (18.0, 0.35, 0.35), (0, by, 8.82), m_wood_d, 0.03, 1)
    # window unit on left (2.6 x 2.8, sill 2.6 -> center z 4.0)
    for o in add_window_unit("inf_window", (-9.0, 0.0, 4.0), 2.6, 2.8, m_win_sun, m_trim_w,
                             normal=(-1, 0, 0), col=col_inf):
        pass
    # wainscoting + rail + baseboard
    for nm, size, loc in (
        ("inf_wains_back", (17.6, 0.10, 2.0), (0, 7.95, 1.15)),
        ("inf_wains_left", (0.10, 15.6, 2.0), (-8.95, 0, 1.15)),
        ("inf_wains_right", (0.10, 15.6, 2.0), (8.95, 0, 1.15)),
        ("inf_rail_back", (17.8, 0.16, 0.14), (0, 7.93, 2.22)),
        ("inf_rail_left", (0.16, 15.8, 0.14), (-8.93, 0, 2.22)),
        ("inf_rail_right", (0.16, 15.8, 0.14), (8.93, 0, 2.22)),
        ("inf_base_back", (17.8, 0.14, 0.24), (0, 7.94, 0.12)),
        ("inf_base_left", (0.14, 15.8, 0.24), (-8.94, 0, 0.12)),
        ("inf_base_right", (0.14, 15.8, 0.24), (8.94, 0, 0.12)),
    ):
        set_box(nm, size, loc, m_wainscot if "wains" in nm else m_trim_w, 0.025, 1)
    # crisp layered rug: base 0..0.018, borders stacked cleanly at 0.020..0.032
    set_box("inf_rug", (3.8, 9.6, 0.018), (0, 0.0, 0.009), m_rug, 0.004, 1)
    for ry in (-4.65, 4.65):
        set_box(f"inf_rug_border_{ry}", (3.5, 0.22, 0.012), (0, ry, 0.026), m_rug_b, 0.003, 1)
    # 6 dressed beds (3 per side) facing aisle
    bed_mats = (m_wood, m_wood_d, m_sheet, m_blanket, m_pillow)
    row_ys = (-4.6, 0.0, 4.6)
    bed_idx = 0
    for side, x_pos, rz in ((-1.0, -5.35, math.radians(90)), (1.0, 5.35, math.radians(-90))):
        for ry in row_ys:
            bed = build_bed_mesh(f"inf_bed_{bed_idx}", col_inf, bed_mats)
            bed.location = Vector((x_pos, ry, 0.0))
            bed.rotation_euler = Euler((0, 0, rz), "XYZ")
            bed_idx += 1
    # privacy curtain rails + drawn panels
    for side, xr in ((-1.0, -2.28), (1.0, 2.28)):
        rail = add_cylinder(f"inf_track_{side}", 0.06, 13.0, (xr, 0, 7.55), m_metal_set,
                            col=col_inf, rot=(math.radians(90), 0, 0), vertices=8)
        for ci, (cy, cw) in enumerate(((-5.4, 2.8), (5.4, 2.8))):
            for pi in range(4):
                px = xr + (pi - 1.5) * 0.055
                py = cy + (pi - 1.5) * (cw * 0.16)
                set_box(f"inf_curtain_{side}_{ci}_{pi}", (0.07, cw / 4.0 + 0.12, 5.0),
                        (px, py, 4.98), m_curtain, 0.015, 1)
            for ri in range(3):
                ring = add_torus(f"inf_cring_{side}_{ci}_{ri}", 0.08, 0.02,
                                 (xr, cy + (ri - 1) * (cw * 0.30), 7.48), m_brass,
                                 col=col_inf, rot=(0, math.radians(90), 0),
                                 major_segments=8, minor_segments=4)
    # 6 bedside tables (3 per side near bed foot corners in aisle edge)
    table_ys = (-2.55, 2.05, 6.60)
    for side, xt in ((-1.0, -1.45), (1.0, 1.45)):
        for ti, ty in enumerate(table_ys):
            parts = [
                add_beveled_box(f"inf_tb_{side}_{ti}_top", (0.95, 0.95, 0.10), (0, 0, 1.70), m_wood, 0.03, 1, col=None),
                add_beveled_box(f"inf_tb_{side}_{ti}_body", (0.82, 0.82, 1.25), (0, 0, 1.05), m_trim_w, 0.04, 1, col=None),
                add_beveled_box(f"inf_tb_{side}_{ti}_drawer", (0.70, 0.05, 0.42), (0, -0.42, 1.32), m_wainscot, 0.02, 1, col=None),
                add_beveled_box(f"inf_tb_{side}_{ti}_knob", (0.14, 0.05, 0.08), (0, -0.46, 1.32), m_brass, 0.015, 1, col=None),
                add_beveled_box(f"inf_tb_{side}_{ti}_legs", (0.78, 0.78, 0.42), (0, 0, 0.21), m_wood_d, 0.03, 1, col=None),
            ]
            tb = join_objects(parts, f"inf_table_{side}_{ti}", col_inf, mark_asset=False,
                              origin_mode="ground_center", smooth_angle_deg=35.0)
            apply_hard_surface_normals(tb, bevel_width=0.025, segments=1, angle_deg=35.0)
            tb.location = Vector((xt, ty, 0.0))
    # medical cabinet on back wall + red cross
    set_box("inf_cabinet", (3.2, 1.0, 5.6), (0, 7.45, 2.8), m_trim_w, 0.05, 1)
    set_box("inf_cab_top", (3.4, 1.15, 0.16), (0, 7.42, 5.68), m_wood_d, 0.03, 1)
    set_box("inf_cab_glass_l", (1.25, 0.06, 2.4), (-0.72, 6.93, 3.9), m_win_frost, 0.02, 1)
    set_box("inf_cab_glass_r", (1.25, 0.06, 2.4), (0.72, 6.93, 3.9), m_win_frost, 0.02, 1)
    m_red = make_pbr_mat("Mat_MedRed", (0.82, 0.12, 0.14), preset="shoe")
    set_box("inf_cross_v", (0.26, 0.08, 0.85), (0, 6.92, 4.7), m_red, 0.02, 1)
    set_box("inf_cross_h", (0.85, 0.08, 0.26), (0, 6.92, 4.7), m_red, 0.02, 1)
    for si, sz in enumerate((1.2, 2.05)):
        set_box(f"inf_cab_drawer{si}", (2.55, 0.07, 0.62), (0, 6.93, sz), m_wainscot, 0.025, 1)
        set_box(f"inf_cab_handle{si}", (0.42, 0.06, 0.07), (0, 6.88, sz), m_brass, 0.015, 1)
    for shz in (3.1, 3.9, 4.7):
        set_box(f"inf_cab_shelf_{shz}", (2.55, 0.10, 0.07), (0, 6.95, shz), m_trim_w, 0.015, 1)
    # supply crates next to cabinet
    for ci, (cx, cz, cw) in enumerate(((-2.55, 0.45, 1.2), (2.55, 0.45, 1.2), (-2.55, 1.25, 0.95))):
        set_box(f"inf_crate_{ci}", (cw, 1.0, 0.75), (cx, 7.2, cz), m_wood, 0.03, 1)
    # diegetic "REST / NURSE" framed wall poster (back wall left)
    poster_parts = [
        add_beveled_box("inf_poster_frame", (3.2, 0.10, 2.8), (-5.8, 7.95, 4.5), m_wood_d, 0.04, 1, col=None, hard_surface=False),
        add_beveled_box("inf_poster_board", (2.96, 0.12, 2.56), (-5.8, 7.92, 4.5), m_pillow, 0.03, 1, col=None, hard_surface=False),
        add_beveled_box("inf_poster_hdr", (2.70, 0.05, 0.62), (-5.8, 7.85, 5.50), m_red, 0.02, 1, col=None, hard_surface=False),
        add_beveled_box("inf_poster_div", (2.70, 0.05, 0.07), (-5.8, 7.85, 3.65), m_win_frost, 0.01, 1, col=None, hard_surface=False),
        # medical cross icon
        add_beveled_box("inf_poster_cv", (0.30, 0.05, 0.85), (-6.75, 7.85, 4.55), m_red, 0.01, 1, col=None, hard_surface=False),
        add_beveled_box("inf_poster_ch", (0.85, 0.05, 0.30), (-6.75, 7.85, 4.55), m_red, 0.01, 1, col=None, hard_surface=False),
    ]
    t1 = add_text_mesh("inf_poster_t1", "REST / NURSE", 0.44, (-5.55, 7.83, 4.52), m_metal_set,
                       col=None, rot=(math.radians(90), 0, 0), extrude=0.025)
    t2 = add_text_mesh("inf_poster_t2", "RING FOR HELP", 0.20, (-5.6, 7.83, 3.95), m_red,
                       col=None, rot=(math.radians(90), 0, 0), extrude=0.02)
    t3 = add_text_mesh("inf_poster_t3", "REST  +  RECOVER", 0.17, (-5.8, 7.83, 5.50), m_pillow,
                       col=None, rot=(math.radians(90), 0, 0), extrude=0.02)
    poster_parts += [t1, t2, t3]
    poster = join_objects(poster_parts, "inf_poster", col_inf, mark_asset=False,
                          origin_mode="keep", smooth_angle_deg=35.0)
    # right wall second framed chart (health poster)
    chart_parts = [
        add_beveled_box("inf_chart_frame", (0.10, 2.6, 3.2), (8.95, -3.2, 4.6), m_wood_d, 0.04, 1, col=None),
        add_beveled_box("inf_chart_board", (0.12, 2.36, 2.96), (8.92, -3.2, 4.6), m_pillow, 0.03, 1, col=None),
        add_beveled_box("inf_chart_bar", (0.05, 2.1, 0.42), (8.85, -3.2, 5.75), m_curtain, 0.02, 1, col=None),
        add_beveled_box("inf_chart_line1", (0.05, 1.9, 0.12), (8.85, -3.2, 5.0), m_metal_set, 0.01, 1, col=None),
        add_beveled_box("inf_chart_line2", (0.05, 1.5, 0.12), (8.85, -3.2, 4.55), m_metal_set, 0.01, 1, col=None),
        add_beveled_box("inf_chart_line3", (0.05, 1.7, 0.12), (8.85, -3.2, 4.1), m_metal_set, 0.01, 1, col=None),
    ]
    chart = join_objects(chart_parts, "inf_chart", col_inf, mark_asset=False,
                         origin_mode="keep", smooth_angle_deg=35.0)
    col_inf.asset_mark()

    # ======================================================== SET 3: set_classroom
    col_cl = bpy.data.collections.new("set_classroom")
    scene.collection.children.link(col_cl)

    def cl_box(name, size, loc, mat, bevel=0.04, seg=1, rot=(0, 0, 0), hard=True):
        return add_beveled_box(name, size, loc, mat, bevel, seg, col=col_cl, rot=rot, hard_surface=hard)

    cl_box("cl_floor", (24.0, 20.0, 0.50), (0, 0, -0.25), m_wood_fl, 0.03, 1)
    cl_box("cl_back", (24.0, 0.50, 10.0), (0, 10.25, 5.0), m_cream_w, 0.04, 1)
    cl_box("cl_right", (0.50, 20.0, 10.0), (12.25, 0, 5.0), m_cream_w, 0.04, 1)
    # left wall split around 3 sunlit windows at y=-6, 0, +6 (width 2.6, z 2.6..5.4)
    cl_box("cl_left_below", (0.50, 20.0, 2.60), (-12.25, 0, 1.30), m_cream_w, 0.03, 1)
    cl_box("cl_left_above", (0.50, 20.0, 4.60), (-12.25, 0, 7.70), m_cream_w, 0.03, 1)
    for pi, (pyc, plen) in enumerate(((-8.65, 2.70), (-3.0, 3.40), (3.0, 3.40), (8.65, 2.70))):
        cl_box(f"cl_left_pier{pi}", (0.50, plen, 2.80), (-12.25, pyc, 4.0), m_cream_w, 0.03, 1)
    cl_box("cl_ceiling", (24.0, 20.0, 0.40), (0, 0, 10.20), m_cream_w, 0.03, 1)
    for by in (-7.5, -2.5, 2.5, 7.5):
        cl_box(f"cl_beam_{by}", (24.0, 0.35, 0.35), (0, by, 9.82), m_wood_d, 0.03, 1)
    # 3 sunlit windows left wall
    for wi, wy in enumerate((-6.0, 0.0, 6.0)):
        add_window_unit(f"cl_window_{wi}", (-12.0, wy, 4.0), 2.6, 2.8, m_win_sun, m_trim_w,
                        normal=(-1, 0, 0), col=col_cl)
    # baseboard trims
    cl_box("cl_base_back", (23.6, 0.14, 0.26), (0, 9.94, 0.13), m_trim_w, 0.02, 1)
    cl_box("cl_base_right", (0.14, 19.6, 0.26), (11.94, 0, 0.13), m_trim_w, 0.02, 1)
    # large framed chalkboard + tray + chalk + eraser + chalk marks
    cl_box("cl_board_frame", (9.80, 0.22, 3.90), (0, 9.88, 4.75), m_wood_d, 0.04, 1)
    cl_box("cl_board", (9.10, 0.26, 3.30), (0, 9.84, 4.75), m_chalk, 0.02, 1)
    cl_box("cl_chalk_tray", (9.60, 0.36, 0.12), (0, 9.70, 2.72), m_wood_d, 0.025, 1)
    for ci, (cx, cmat) in enumerate(((-1.6, m_trim_w), (0.2, m_trim_w), (0.85, m_rug_b), (1.5, m_rug))):
        cl_box(f"cl_chalk_{ci}", (0.36, 0.07, 0.07), (cx, 9.66, 2.82), cmat, 0.02, 1, rot=(0, 0, 0.2 * (ci - 1.5)))
    cl_box("cl_eraser", (0.55, 0.22, 0.15), (2.85, 9.64, 2.86), m_wood, 0.02, 1)
    cl_box("cl_eraser_felt", (0.55, 0.22, 0.04), (2.85, 9.64, 2.76), m_metal_set, 0.01, 1)
    for mi, (mx, mw, mz) in enumerate(((-1.5, 2.8, 5.75), (1.1, 2.2, 5.75), (-2.1, 1.6, 5.25), (0.4, 3.2, 4.75),
                                       (-1.2, 1.3, 4.25), (1.6, 1.9, 3.75))):
        cl_box(f"cl_chalkmark_{mi}", (mw, 0.025, 0.08), (mx, 9.70, mz), m_chalk_white, 0.01, 1, hard=False)
    # wall clock above chalkboard
    clock_parts = [
        add_cylinder("cl_clock_rim", 0.88, 0.12, (0, 9.84, 8.25), m_wood_d, rot=(math.radians(90), 0, 0), vertices=24),
        add_cylinder("cl_clock_face", 0.73, 0.14, (0, 9.80, 8.25), m_trim_w, rot=(math.radians(90), 0, 0), vertices=24),
        add_beveled_box("cl_clock_h", (0.075, 0.04, 0.44), (0.0, 9.70, 8.44), m_metal_set, 0.01, 1, col=None),
        add_beveled_box("cl_clock_m", (0.58, 0.04, 0.075), (0.22, 9.69, 8.25), m_metal_set, 0.01, 1, col=None),
        add_cylinder("cl_clock_pin", 0.06, 0.06, (0, 9.67, 8.25), m_rug, rot=(math.radians(90), 0, 0), vertices=8),
    ]
    clock = join_objects(clock_parts, "cl_clock", col_cl, mark_asset=False, origin_mode="keep", smooth_angle_deg=35.0)
    # bulletin board + poster flanking chalkboard
    bb_parts = [
        add_beveled_box("cl_bb_frame", (2.7, 0.12, 3.0), (-7.9, 9.90, 4.75), m_wood_d, 0.03, 1, col=None),
        add_beveled_box("cl_bb_cork", (2.42, 0.14, 2.72), (-7.9, 9.88, 4.75), m_cork, 0.02, 1, col=None),
    ]
    notes = [(-0.75, 1.55, m_rug_b), (0.05, 1.7, m_trim_w), (0.80, 1.35, m_curtain),
             (-0.3, 0.65, m_rug), (0.62, 0.4, m_rug_b), (-0.82, -0.45, m_trim_w), (0.15, -0.55, m_curtain)]
    for ni, (nx, nz, nmat) in enumerate(notes):
        bb_parts.append(add_beveled_box(f"cl_bb_note{ni}", (0.52, 0.05, 0.62), (-7.9 + nx, 9.78, 4.75 + nz),
                                        nmat, 0.01, 1, col=None, rot=(0, 0.08 * (ni - 3), 0)))
    bb = join_objects(bb_parts, "cl_bulletin", col_cl, mark_asset=False, origin_mode="keep", smooth_angle_deg=35.0)
    po_parts = [
        add_beveled_box("cl_po_frame", (2.5, 0.12, 3.0), (7.9, 9.90, 4.75), m_wood_d, 0.03, 1, col=None),
        add_beveled_box("cl_po_paper", (2.26, 0.14, 2.76), (7.9, 9.88, 4.75), m_trim_w, 0.02, 1, col=None),
        add_beveled_box("cl_po_hdr", (2.0, 0.05, 0.5), (7.9, 9.79, 5.75), m_shop_a, 0.015, 1, col=None),
    ]
    for bi, (bx, bz, bm) in enumerate(((-0.65, 4.85, m_rug), (0.0, 4.85, m_rug_b), (0.65, 4.85, m_shop_c),
                                        (-0.65, 4.0, m_shop_a), (0.0, 4.0, m_rug), (0.65, 4.0, m_shop_d))):
        po_parts.append(add_beveled_box(f"cl_po_block{bi}", (0.46, 0.05, 0.48), (7.9 + bx, 9.79, bz), bm, 0.01, 1, col=None))
    poster = join_objects(po_parts, "cl_poster", col_cl, mark_asset=False, origin_mode="keep", smooth_angle_deg=35.0)
    # teacher lectern
    lec_parts = [
        add_beveled_box("cl_lec_body", (2.0, 1.55, 3.10), (-3.6, 6.8, 1.55), m_wood_d, 0.05, 1, col=None),
        add_beveled_box("cl_lec_top", (2.35, 1.75, 0.16), (-3.6, 6.72, 3.20), m_wood, 0.04, 1, col=None,
                        rot=(math.radians(10), 0, 0)),
        add_beveled_box("cl_lec_front", (1.7, 0.08, 2.2), (-3.6, 6.0, 1.6), m_wood, 0.03, 1, col=None),
        add_beveled_box("cl_lec_book1", (0.55, 0.40, 0.14), (-3.85, 6.72, 3.36), m_rug, 0.02, 1, col=None,
                        rot=(math.radians(10), 0, 0.2)),
        add_beveled_box("cl_lec_book2", (0.50, 0.38, 0.12), (-3.25, 6.72, 3.36), m_shop_a, 0.02, 1, col=None,
                        rot=(math.radians(10), 0, -0.15)),
    ]
    lectern = join_objects(lec_parts, "cl_lectern", col_cl, mark_asset=False, origin_mode="keep", smooth_angle_deg=35.0)
    # 3x3 student desks (top 2.50, underside 2.35) + chairs (seat top 1.25)
    def build_student_desk(name):
        dparts = [
            add_beveled_box(f"{name}_top", (3.30, 1.90, 0.15), (0, 0, 2.425), m_wood, 0.03, 1, col=None),
            add_beveled_box(f"{name}_cubby_b", (2.50, 0.08, 0.34), (0, -0.72, 2.02), m_wood_d, 0.02, 1, col=None),
            add_beveled_box(f"{name}_cubby_fr", (2.50, 0.08, 0.34), (0, 0.72, 2.02), m_wood_d, 0.02, 1, col=None),
            add_beveled_box(f"{name}_cubby_bot", (2.50, 1.50, 0.08), (0, 0, 1.86), m_wood_d, 0.02, 1, col=None),
        ]
        for sx in (-1.42, 1.42):
            for sy in (-0.75, 0.75):
                dparts.append(add_beveled_box(f"{name}_leg_{sx}_{sy}", (0.16, 0.16, 2.35),
                                              (sx, sy, 1.175), m_metal_set, 0.025, 1, col=None))
        dparts.append(add_beveled_box(f"{name}_bar", (2.80, 0.10, 0.10), (0, -0.75, 0.55), m_metal_set, 0.02, 1, col=None))
        return join_objects(dparts, name, col_cl, mark_asset=False, origin_mode="ground_center", smooth_angle_deg=35.0)

    def build_student_chair(name):
        cparts = [
            add_beveled_box(f"{name}_seat", (1.75, 1.65, 0.16), (0, 0, 1.17), m_wood, 0.04, 1, col=None),
            add_beveled_box(f"{name}_back", (1.70, 0.14, 1.35), (0, 0.74, 2.20), m_wood, 0.04, 1, col=None),
            add_beveled_box(f"{name}_backtop", (1.85, 0.18, 0.18), (0, 0.74, 2.92), m_wood_d, 0.03, 1, col=None),
        ]
        for sx in (-0.78, 0.78):
            for sy in (-0.68, -0.68):
                pass
            cparts.append(add_beveled_box(f"{name}_lf_{sx}", (0.14, 0.14, 1.09), (sx, -0.66, 0.545), m_metal_set, 0.02, 1, col=None))
            cparts.append(add_beveled_box(f"{name}_lb_{sx}", (0.14, 0.14, 1.09), (sx, 0.68, 0.545), m_metal_set, 0.02, 1, col=None))
            cparts.append(add_beveled_box(f"{name}_backpost_{sx}", (0.14, 0.14, 1.80), (sx, 0.70, 2.10), m_metal_set, 0.02, 1, col=None))
        cparts.append(add_beveled_box(f"{name}_stretch", (1.60, 0.08, 0.08), (0, -0.66, 0.35), m_metal_set, 0.015, 1, col=None))
        return join_objects(cparts, name, col_cl, mark_asset=False, origin_mode="ground_center", smooth_angle_deg=35.0)

    idx = 0
    for row_i, y_desk in enumerate((3.4, -0.6, -4.6)):
        for col_i, x_col in enumerate((-6.0, 0.0, 6.0)):
            desk = build_student_desk(f"cl_desk_{idx}")
            desk.location = Vector((x_col, y_desk, 0.0))
            chair = build_student_chair(f"cl_chair_{idx}")
            chair.location = Vector((x_col, y_desk - 2.0, 0.0))
            chair.rotation_euler = Euler((0, 0, math.pi), "XYZ")
            idx += 1
    col_cl.asset_mark()


    # ============================================================ SET 4: set_arena
    col_arena = bpy.data.collections.new("set_arena")
    scene.collection.children.link(col_arena)

    m_arena_floor = make_pbr_mat("Mat_ArenaFloor", (0.44, 0.48, 0.56), preset="stone", procedural="stone_tile")
    m_decal_w = make_pbr_mat("Mat_DecalWhite", (0.94, 0.95, 0.96), preset=None, roughness=0.6)
    m_decal_c = make_pbr_mat("Mat_DecalCyan", (0.22, 0.76, 0.94), preset=None, roughness=0.6)
    m_decal_r = make_pbr_mat("Mat_DecalCrimson", (0.86, 0.20, 0.24), preset=None, roughness=0.6)
    m_decal_g = make_pbr_mat("Mat_DecalGold", (0.94, 0.76, 0.24), preset=None, roughness=0.6)
    m_bleacher = make_pbr_mat("Mat_Bleacher", (0.52, 0.54, 0.58), preset="stone")
    m_arena_wall = make_pbr_mat("Mat_ArenaWall", (0.20, 0.24, 0.32), preset="plaster")
    m_truss = make_pbr_mat("Mat_Truss", (0.16, 0.18, 0.22), preset="metal")
    m_spot_lens = make_pbr_mat("Mat_SpotLens", (1.0, 0.92, 0.72), preset="glass", emission=10.0)
    m_banner_c = make_pbr_mat("Mat_ArenaBannerCrimson", (0.62, 0.12, 0.16), preset="cloth")
    m_banner_b = make_pbr_mat("Mat_ArenaBannerBlue", (0.14, 0.28, 0.62), preset="cloth")
    m_score = make_pbr_mat("Mat_ScoreBoard", (0.05, 0.07, 0.10), preset=None, roughness=0.6)
    crowd_outfit_mats = [
        make_pbr_mat(f"Mat_CrowdOutfit{i}", c, preset=None, roughness=0.72, specular=0.15)
        for i, c in enumerate(((0.26, 0.30, 0.38), (0.32, 0.35, 0.40), (0.34, 0.37, 0.30),
                               (0.38, 0.30, 0.36), (0.26, 0.36, 0.38), (0.44, 0.40, 0.34)))
    ]
    crowd_skin_m = make_pbr_mat("Mat_CrowdSkinArena", (0.72, 0.62, 0.54), preset=None, roughness=0.72, specular=0.15)
    crowd_hair_mats = [
        make_pbr_mat(f"Mat_CrowdHairArena{i}", c, preset=None, roughness=0.72, specular=0.15)
        for i, c in enumerate(((0.16, 0.15, 0.15), (0.26, 0.20, 0.16), (0.36, 0.34, 0.34), (0.30, 0.24, 0.20)))
    ]
    m_crowd_eye = make_pbr_mat("Mat_CrowdEye", (0.05, 0.05, 0.07), preset=None, roughness=0.4)

    # 56x56 graphic stone floor with painted ring decals
    add_beveled_box("arena_floor", (56.0, 56.0, 0.50), (0, 0, -0.25), m_arena_floor, 0.03, 1, col=col_arena)
    for nm, ro, ri, mat, rz in (
        ("arena_ring_crimson", 27.0, 26.4, m_decal_r, 0.020),
        ("arena_ring_white", 23.6, 23.0, m_decal_w, 0.024),
        ("arena_ring_cyan", 17.8, 17.2, m_decal_c, 0.028),
        ("arena_ring_gold", 6.2, 5.6, m_decal_g, 0.032),
        ("arena_ring_inner", 3.0, 2.7, m_decal_w, 0.036),
    ):
        add_annular_decal(nm, ro, ri, rz, mat, col=col_arena, segments=64)
    # center disc + 4 tick marks (stepped cleanly above floor)
    disc_v = [(0, 0, 0.0)]
    for i in range(32):
        a = 2 * math.pi * i / 32
        disc_v.append((math.cos(a) * 1.1, math.sin(a) * 1.1, 0.0))
    disc_f = [(0, 1 + i, 1 + (i + 1) % 32) for i in range(32)]
    add_from_pydata("arena_center_disc", disc_v, disc_f, m_decal_r, col=col_arena, loc=(0, 0, 0.040), recalc=False)
    for tx, ty in ((-12.5, 0), (12.5, 0), (0, -12.5), (0, 12.5)):
        add_beveled_box(f"arena_tick_{tx}_{ty}", (1.6, 0.35, 0.020), (tx, ty, 0.020), m_decal_w,
                        0.002, 1, col=col_arena, hard_surface=False, rot=(0, 0, 0.785 if tx == ty else (1.57 if tx == 0 else 0)))

    # 5 bleacher tiers along back (+Y)
    tier_tops = []
    for tier in range(5):
        top_z = 1.6 * (tier + 1)
        cy = 11.0 + tier * 2.0
        tier_tops.append((cy, top_z))
        add_beveled_box(f"arena_bleacher_{tier}", (44.0, 2.0, top_z), (0, cy, top_z * 0.5),
                        m_bleacher, 0.04, 1, col=col_arena)

    # R6-scale crowd figures: seated 3.4H above seat top / standing 4.5H
    def add_crowd_part(parts, nm, size, loc, mat, rot=(0, 0, 0)):
        parts.append(add_beveled_box(nm, size, loc, mat, 0.04, 1, col=None, rot=rot, hard_surface=False))

    def seated_figure_parts(tag, x, y, seat_z, outfit, hair, yaw_jitter=0.0):
        prts = []
        add_crowd_part(prts, tag + "_thigh", (1.32, 0.94, 0.42), (x, y - 0.34, seat_z + 0.21), outfit)
        add_crowd_part(prts, tag + "_torso", (1.42, 0.78, 1.55), (x, y + 0.10, seat_z + 1.20), outfit)
        h = add_cylinder(tag + "_head", 0.50, 1.05, (x, y + 0.06, seat_z + 2.50), crowd_skin_m, col=None, vertices=8)
        prts.append(h)
        add_crowd_part(prts, tag + "_hair", (1.08, 1.04, 0.40), (x, y + 0.08, seat_z + 3.20), hair)
        for sx in (-1.0, 1.0):
            a = add_cylinder(tag + f"_arm{sx}", 0.21, 1.42, (x + 0.90 * sx, y + 0.06, seat_z + 1.18),
                             outfit, col=None, vertices=6)
            prts.append(a)
            add_crowd_part(prts, tag + f"_eye{sx}", (0.12, 0.04, 0.12), (x + 0.18 * sx, y - 0.45, seat_z + 2.56), m_crowd_eye)
        return prts

    def standing_figure_parts(tag, x, y, outfit, hair):
        prts = []
        add_crowd_part(prts, tag + "_legs", (1.30, 0.85, 1.75), (x, y, 0.875), outfit)
        add_crowd_part(prts, tag + "_torso", (1.42, 0.78, 1.55), (x, y, 2.525), outfit)
        h = add_cylinder(tag + "_head", 0.50, 1.00, (x, y, 3.80), crowd_skin_m, col=None, vertices=8)
        prts.append(h)
        add_crowd_part(prts, tag + "_hair", (1.06, 1.00, 0.22), (x, y, 4.39), hair)
        for sx in (-1.0, 1.0):
            a = add_cylinder(tag + f"_arm{sx}", 0.21, 1.45, (x + 0.90 * sx, y, 2.50), outfit, col=None, vertices=6)
            prts.append(a)
            add_crowd_part(prts, tag + f"_eye{sx}", (0.12, 0.04, 0.12), (x + 0.18 * sx, y - 0.51, 3.86), m_crowd_eye)
        return prts

    rng = random.Random(20261226)
    for tier, (cy, top_z) in enumerate(tier_tops):
        parts = []
        n_figs = 9
        for i in range(n_figs):
            fx = -17.4 + i * (34.8 / (n_figs - 1)) + rng.uniform(-0.35, 0.35)
            fy = cy + 0.05 + rng.uniform(-0.25, 0.25)
            outfit = crowd_outfit_mats[(i * 3 + tier * 2) % len(crowd_outfit_mats)]
            hair = crowd_hair_mats[(i + tier * 2) % len(crowd_hair_mats)]
            parts += seated_figure_parts(f"ar_{tier}_{i}", fx, fy, top_z, outfit, hair)
        crowd_obj = join_objects(parts, f"arena_crowd_t{tier}", col_arena, mark_asset=False,
                                 origin_mode="keep", smooth_angle_deg=35.0)
    stand_parts = []
    for si, (sx, sy) in enumerate(((-15.5, 8.4), (-5.2, 8.8), (5.2, 8.8), (15.5, 8.4))):
        stand_parts += standing_figure_parts(f"ars_{si}", sx, sy,
                                             crowd_outfit_mats[(si + 1) % len(crowd_outfit_mats)],
                                             crowd_hair_mats[si % len(crowd_hair_mats)])
    join_objects(stand_parts, "arena_crowd_standing", col_arena, mark_asset=False,
                 origin_mode="keep", smooth_angle_deg=35.0)

    # stadium back wall + wing walls + scoreboard
    add_beveled_box("arena_back_wall", (48.0, 1.0, 20.0), (0, 23.0, 10.0), m_arena_wall, 0.05, 1, col=col_arena)
    for sx in (-1.0, 1.0):
        add_beveled_box(f"arena_side_wall_{sx}", (1.0, 12.0, 8.0), (22.6 * sx, 15.0, 4.0), m_arena_wall,
                        0.04, 1, col=col_arena)
    add_beveled_box("arena_scoreboard", (12.0, 0.35, 4.0), (0, 22.4, 16.2), m_score, 0.04, 1, col=col_arena)
    add_beveled_box("arena_sb_trim_t", (12.2, 0.40, 0.28), (0, 22.4, 18.32), m_decal_c, 0.03, 1, col=col_arena)
    add_beveled_box("arena_sb_trim_b", (12.2, 0.40, 0.28), (0, 22.4, 14.08), m_decal_g, 0.03, 1, col=col_arena)
    sb_text = add_text_mesh("arena_sb_text", "ARENA", 1.7, (0, 22.18, 16.2), m_decal_c, col=col_arena,
                            rot=(math.radians(90), 0, 0), extrude=0.03)
    # hanging banners
    for bi, bx in enumerate((-15.0, -5.0, 5.0, 15.0)):
        bm = m_banner_c if bi % 2 == 0 else m_banner_b
        add_beveled_box(f"arena_banner_{bi}", (2.8, 0.12, 8.0), (bx, 21.6, 13.5), bm, 0.02, 1,
                        col=col_arena, hard_surface=False)
        add_beveled_box(f"arena_btrim_t{bi}", (2.95, 0.15, 0.28), (bx, 21.58, 17.5), m_decal_g, 0.02, 1,
                        col=col_arena, hard_surface=False)
        add_beveled_box(f"arena_btrim_b{bi}", (2.95, 0.15, 0.28), (bx, 21.58, 9.5), m_decal_g, 0.02, 1,
                        col=col_arena, hard_surface=False)
        add_beveled_box(f"arena_bemblem{bi}", (0.9, 0.16, 0.9), (bx, 21.5, 13.5), m_decal_g, 0.02, 1,
                        col=col_arena, hard_surface=False, rot=(0, math.radians(45), 0))
    # overhead rim trusses (lattice)
    truss_parts = []

    def truss_run_x(x0, x1, y, z):
        L = abs(x1 - x0)
        xc = 0.5 * (x0 + x1)
        depth = 0.90
        truss_parts.append(add_beveled_box("tr_ch_t", (L, 0.24, 0.24), (xc, y, z + depth * 0.5), m_truss, 0.02, 1, col=None, hard_surface=False))
        truss_parts.append(add_beveled_box("tr_ch_b", (L, 0.24, 0.24), (xc, y, z - depth * 0.5), m_truss, 0.02, 1, col=None, hard_surface=False))
        n_seg = max(2, int(round(L / 4.0)))
        step = L / n_seg
        ang = math.atan2(depth, step)
        diag_len = math.hypot(depth, step)
        for i in range(n_seg + 1):
            px = x0 + i * step
            truss_parts.append(add_beveled_box("tr_v", (0.16, 0.16, depth), (px, y, z), m_truss, 0.015, 1, col=None, hard_surface=False))
            if i < n_seg:
                cx = px + step * 0.5
                sgn = 1 if i % 2 == 0 else -1
                truss_parts.append(add_beveled_box("tr_d", (diag_len, 0.14, 0.14), (cx, y, z), m_truss, 0.015, 1,
                                                   col=None, hard_surface=False, rot=(0, sgn * ang, 0)))

    def truss_run_y(y0, y1, x, z):
        L = abs(y1 - y0)
        yc = 0.5 * (y0 + y1)
        depth = 0.90
        truss_parts.append(add_beveled_box("tr_ch_t", (0.24, L, 0.24), (x, yc, z + depth * 0.5), m_truss, 0.02, 1, col=None, hard_surface=False))
        truss_parts.append(add_beveled_box("tr_ch_b", (0.24, L, 0.24), (x, yc, z - depth * 0.5), m_truss, 0.02, 1, col=None, hard_surface=False))
        n_seg = max(2, int(round(L / 4.0)))
        step = L / n_seg
        ang = math.atan2(depth, step)
        diag_len = math.hypot(depth, step)
        for i in range(n_seg + 1):
            py = y0 + i * step
            truss_parts.append(add_beveled_box("tr_v", (0.16, 0.16, depth), (x, py, z), m_truss, 0.015, 1, col=None, hard_surface=False))
            if i < n_seg:
                cy = py + step * 0.5
                sgn = 1 if i % 2 == 0 else -1
                truss_parts.append(add_beveled_box("tr_d", (0.14, diag_len, 0.14), (x, cy, z), m_truss, 0.015, 1,
                                                   col=None, hard_surface=False, rot=(sgn * ang, 0, 0)))

    truss_run_x(-22.0, 22.0, -20.0, 18.6)
    truss_run_x(-22.0, 22.0, 16.0, 18.6)
    truss_run_y(-20.0, 16.0, -22.0, 18.6)
    truss_run_y(-20.0, 16.0, 22.0, 18.6)
    truss = join_objects(truss_parts, "arena_truss_ring", col_arena, mark_asset=False,
                         origin_mode="keep", smooth_angle_deg=35.0)
    spot_world = [[-16.0, 15.3, 18.1], [-5.0, 15.3, 18.1], [5.0, 15.3, 18.1], [16.0, 15.3, 18.1],
                  [-10.0, -19.5, 18.1], [10.0, -19.5, 18.1]]
    truss["spotlight_sockets"] = spot_world
    for si, sp in enumerate(spot_world):
        sparts = [
            add_beveled_box(f"sp{si}_house", (0.72, 1.05, 0.62), (0, 0, 0), m_truss, 0.04, 1, col=None, hard_surface=False),
            add_beveled_box(f"sp{si}_lens", (0.52, 0.08, 0.44), (0, -0.56, 0), m_spot_lens, 0.02, 1, col=None, hard_surface=False),
            add_beveled_box(f"sp{si}_brk", (0.16, 0.16, 0.55), (0, 0.1, 0.50), m_truss, 0.02, 1, col=None, hard_surface=False),
        ]
        sobj = join_objects(sparts, f"arena_spot_{si}", col_arena, mark_asset=False,
                            origin_mode="keep", smooth_angle_deg=35.0)
        sobj.location = Vector(sp)
        sobj.rotation_euler = Euler((math.radians(-35 if sp[1] > 0 else 35), 0, 0), "XYZ")
        sobj["light_socket"] = [0.0, 0.0, -0.5]
    col_arena.asset_mark()

    # ======================================================= SET 5: set_living_room
    col_lr = bpy.data.collections.new("set_living_room")
    scene.collection.children.link(col_lr)

    def lr_box(name, size, loc, mat, bevel=0.04, seg=1, rot=(0, 0, 0), hard=True):
        return add_beveled_box(name, size, loc, mat, bevel, seg, col=col_lr, rot=rot, hard_surface=hard)

    # 22x18 room, ceiling cap + beams (closed, no sky leak)
    lr_box("lr_floor", (22.0, 18.0, 0.50), (0, 0, -0.25), m_wood_fl, 0.03, 1)
    lr_box("lr_left", (0.50, 18.0, 10.0), (-11.25, 0, 5.0), m_cream_w, 0.04, 1)
    lr_box("lr_right", (0.50, 18.0, 10.0), (11.25, 0, 5.0), m_cream_w, 0.04, 1)
    lr_box("lr_ceiling", (22.0, 18.0, 0.40), (0, 0, 10.20), m_cream_w, 0.03, 1)
    for by in (-6.0, -2.0, 2.0, 6.0):
        lr_box(f"lr_beam_{by}", (22.0, 0.36, 0.38), (0, by, 9.81), m_wood_d, 0.03, 1)
    # back wall split around big recessed window (w=4.8 h=4.2 sill 2.2 -> z 2.2..6.4)
    lr_box("lr_back_below", (22.0, 0.50, 2.20), (0, 9.25, 1.10), m_cream_w, 0.03, 1)
    lr_box("lr_back_above", (22.0, 0.50, 3.60), (0, 9.25, 8.20), m_cream_w, 0.03, 1)
    lr_box("lr_back_left", (8.60, 0.50, 4.20), (-6.70, 9.25, 4.30), m_cream_w, 0.03, 1)
    lr_box("lr_back_right", (8.60, 0.50, 4.20), (6.70, 9.25, 4.30), m_cream_w, 0.03, 1)
    # window (facing into room from inner wall y=9.0)
    add_window_unit("lr_window", (0.0, 9.0, 4.30), 4.8, 4.2, m_win_sun, m_trim_w,
                    normal=(0, -1, 0), col=col_lr, frame_w=0.20, sill=True, extra_v=1, extra_h=1)
    # wainscoting, chair rail, baseboard
    for nm, sz, lc in (
        ("lr_wains_bl", (8.4, 0.10, 2.4), (-6.8, 8.95, 1.20)),
        ("lr_wains_br", (8.4, 0.10, 2.4), (6.8, 8.95, 1.20)),
        ("lr_wains_bc", (4.8, 0.10, 2.2), (0, 8.95, 1.10)),
        ("lr_wains_l", (0.10, 17.6, 2.4), (-10.95, 0, 1.20)),
        ("lr_wains_r", (0.10, 17.6, 2.4), (10.95, 0, 1.20)),
        ("lr_rail_bl", (8.5, 0.16, 0.14), (-6.8, 8.93, 2.45)),
        ("lr_rail_br", (8.5, 0.16, 0.14), (6.8, 8.93, 2.45)),
        ("lr_rail_bc", (4.9, 0.16, 0.14), (0, 8.93, 2.25)),
        ("lr_rail_l", (0.16, 17.7, 0.14), (-10.93, 0, 2.45)),
        ("lr_rail_r", (0.16, 17.7, 0.14), (10.93, 0, 2.45)),
        ("lr_base_b", (21.6, 0.14, 0.26), (0, 8.94, 0.13)),
        ("lr_base_l", (0.14, 17.6, 0.26), (-10.94, 0, 0.13)),
        ("lr_base_r", (0.14, 17.6, 0.26), (10.94, 0, 0.13)),
    ):
        lr_box(nm, sz, lc, m_wainscot if "wains" in nm else m_trim_w, 0.025, 1)
    # window curtains + rod + valance
    add_cylinder("lr_curtain_rod", 0.07, 6.8, (0, 8.80, 6.85), m_wood_d, col=col_lr,
                 rot=(0, math.radians(90), 0), vertices=10)
    for sx in (-1.0, 1.0):
        for pi in range(3):
            lr_box(f"lr_curtain_{sx}_{pi}", (0.34, 0.10, 6.25),
                   (2.65 * sx + (pi - 1) * 0.30, 8.78 + (0.04 if pi % 2 else -0.04), 3.65),
                   m_curtain_rose, 0.02, 1)
        lr_box(f"lr_curtain_tie_{sx}", (1.15, 0.14, 0.16), (2.65 * sx, 8.74, 3.4), m_gold, 0.02, 1)
    lr_box("lr_valance", (5.6, 0.16, 0.55), (0, 8.76, 6.55), m_curtain_rose, 0.03, 1)
    # crisp layered rug: base 0..0.018, borders stacked cleanly at 0.020..0.032
    lr_box("lr_rug", (10.0, 6.4, 0.018), (0, -0.8, 0.009), m_rug, 0.004, 1)
    lr_box("lr_rug_border_n", (9.4, 0.20, 0.012), (0, 1.95, 0.026), m_rug_b, 0.003, 1)
    lr_box("lr_rug_border_s", (9.4, 0.20, 0.012), (0, -3.55, 0.026), m_rug_b, 0.003, 1)
    lr_box("lr_rug_border_w", (0.20, 5.3, 0.012), (-4.55, -0.8, 0.026), m_rug_b, 0.003, 1)
    lr_box("lr_rug_border_e", (0.20, 5.3, 0.012), (4.55, -0.8, 0.026), m_rug_b, 0.003, 1)
    # bookshelf against back wall right side
    bsx, bsy = 7.55, 8.55
    bs_parts = [
        add_beveled_box("lr_bs_side_l", (0.16, 0.70, 7.2), (bsx - 1.55, bsy, 3.6), m_wood_d, 0.02, 1, col=None, hard_surface=False),
        add_beveled_box("lr_bs_side_r", (0.16, 0.70, 7.2), (bsx + 1.55, bsy, 3.6), m_wood_d, 0.02, 1, col=None, hard_surface=False),
        add_beveled_box("lr_bs_back", (3.10, 0.10, 7.2), (bsx, bsy + 0.34, 3.6), m_wood_d, 0.02, 1, col=None, hard_surface=False),
        add_beveled_box("lr_bs_top", (3.24, 0.76, 0.18), (bsx, bsy, 7.20), m_wood, 0.02, 1, col=None, hard_surface=False),
        add_beveled_box("lr_bs_bot", (3.24, 0.76, 0.20), (bsx, bsy, 0.10), m_wood_d, 0.02, 1, col=None, hard_surface=False),
    ]
    book_mats = [make_pbr_mat(f"Mat_Book{i}", c, preset=None, roughness=0.68) for i, c in enumerate(
        ((0.56, 0.16, 0.18), (0.18, 0.34, 0.58), (0.20, 0.48, 0.30), (0.78, 0.58, 0.18), (0.42, 0.22, 0.52), (0.76, 0.42, 0.20)))]
    shelf_zs = (0.95, 2.15, 3.35, 4.55, 5.75)
    for si, sz in enumerate(shelf_zs):
        bs_parts.append(add_beveled_box(f"lr_bs_shelf{si}", (3.10, 0.68, 0.10), (bsx, bsy, sz), m_wood, 0.015, 1, col=None, hard_surface=False))
        bx = bsx - 1.35
        bi = 0
        while bx < bsx + 1.35:
            bw = 0.14 + (bi * 7 + si * 3) % 5 * 0.025
            bh = 0.72 + (bi + si * 2) % 4 * 0.08
            bm = book_mats[(bi + si * 3) % len(book_mats)]
            bs_parts.append(add_beveled_box(f"lr_book_{si}_{bi}", (bw, 0.42, bh),
                                            (bx + bw * 0.5, bsy - 0.08, sz + 0.05 + bh * 0.5),
                                            bm, 0.01, 1, col=None, hard_surface=False))
            bx += bw + 0.035
            bi += 1
    # lower closed cabinet doors
    bs_parts.append(add_beveled_box("lr_bs_door_l", (1.44, 0.08, 0.68), (bsx - 0.76, bsy - 0.37, 0.52), m_wood, 0.02, 1, col=None, hard_surface=False))
    bs_parts.append(add_beveled_box("lr_bs_door_r", (1.44, 0.08, 0.68), (bsx + 0.76, bsy - 0.37, 0.52), m_wood, 0.02, 1, col=None, hard_surface=False))
    bs_parts.append(add_beveled_box("lr_bs_knob_l", (0.08, 0.08, 0.08), (bsx - 0.12, bsy - 0.43, 0.52), m_brass, 0.02, 1, col=None, hard_surface=False))
    bs_parts.append(add_beveled_box("lr_bs_knob_r", (0.08, 0.08, 0.08), (bsx + 0.12, bsy - 0.43, 0.52), m_brass, 0.02, 1, col=None, hard_surface=False))
    join_objects(bs_parts, "lr_bookshelf", col_lr, mark_asset=False, origin_mode="keep", smooth_angle_deg=35.0)

    # picture frames
    def add_picture(name, center, normal, w, h, art_mats):
        N = Vector(normal)
        T = Vector((-N.y, N.x, 0.0))
        rot_z = math.atan2(T.y, T.x)
        c = Vector(center)
        fr = [
            add_beveled_box(f"{name}_top", (w + 0.3, 0.12, 0.18), c + T * 0 + N * 0.04 + Vector((0, 0, h * 0.5 + 0.06)), m_wood_d, 0.02, 1, col=None, rot=(0, 0, rot_z), hard_surface=False),
            add_beveled_box(f"{name}_bot", (w + 0.3, 0.12, 0.18), c + N * 0.04 + Vector((0, 0, -h * 0.5 - 0.06)), m_wood_d, 0.02, 1, col=None, rot=(0, 0, rot_z), hard_surface=False),
            add_beveled_box(f"{name}_l", (0.18, 0.12, h), c - T * (w * 0.5 + 0.06) + N * 0.04, m_wood_d, 0.02, 1, col=None, rot=(0, 0, rot_z), hard_surface=False),
            add_beveled_box(f"{name}_r", (0.18, 0.12, h), c + T * (w * 0.5 + 0.06) + N * 0.04, m_wood_d, 0.02, 1, col=None, rot=(0, 0, rot_z), hard_surface=False),
            add_beveled_box(f"{name}_canvas", (w, 0.08, h), c + N * 0.02, art_mats[0], 0.01, 1, col=None, rot=(0, 0, rot_z), hard_surface=False),
        ]
        # abstract art shapes on canvas
        fr.append(add_beveled_box(f"{name}_a1", (w * 0.45, 0.05, h * 0.35), c + T * (-w * 0.16) + N * 0.075 + Vector((0, 0, h * 0.16)), art_mats[1], 0.01, 1, col=None, rot=(0, 0, rot_z), hard_surface=False))
        fr.append(add_beveled_box(f"{name}_a2", (w * 0.35, 0.05, h * 0.30), c + T * (w * 0.18) + N * 0.075 + Vector((0, 0, -h * 0.14)), art_mats[2], 0.01, 1, col=None, rot=(0, 0, rot_z), hard_surface=False))
        fr.append(add_beveled_box(f"{name}_a3", (w * 0.28, 0.05, h * 0.20), c + T * (w * 0.12) + N * 0.075 + Vector((0, 0, h * 0.22)), art_mats[3], 0.01, 1, col=None, rot=(0, 0, rot_z), hard_surface=False))
        return join_objects(fr, name, col_lr, mark_asset=False, origin_mode="keep", smooth_angle_deg=35.0)

    m_art_paper = make_pbr_mat("Mat_ArtPaper", (0.94, 0.90, 0.80), preset=None, roughness=0.7)
    m_art_blue = make_pbr_mat("Mat_ArtBlue", (0.26, 0.50, 0.72), preset=None, roughness=0.65)
    m_art_gold = make_pbr_mat("Mat_ArtGold", (0.90, 0.68, 0.24), preset=None, roughness=0.65)
    m_art_rose = make_pbr_mat("Mat_ArtRose", (0.78, 0.32, 0.34), preset=None, roughness=0.65)
    add_picture("lr_frame_back", (-6.4, 8.92, 4.9), (0, -1, 0), 2.3, 1.9, (m_art_paper, m_art_blue, m_art_gold, m_art_rose))
    add_picture("lr_frame_left", (-10.92, -2.2, 4.9), (1, 0, 0), 2.0, 2.4, (m_art_paper, m_art_rose, m_art_blue, m_art_gold))
    add_picture("lr_frame_right", (10.92, 2.2, 5.0), (-1, 0, 0), 1.9, 2.2, (m_art_paper, m_art_gold, m_art_rose, m_art_blue))

    # floor lamp with light_socket (placed at back-left corner)
    m_lampshade = make_pbr_mat("Mat_LampShade", (1.0, 0.88, 0.62), preset="cloth", emission=2.8, emission_color=(1.0, 0.86, 0.58))
    lamp_parts = [
        add_cylinder("lr_fl_base", 0.52, 0.14, (0, 0, 0.07), m_metal_set, vertices=18),
        add_cylinder("lr_fl_pole", 0.07, 6.45, (0, 0, 3.30), m_metal_set, vertices=10),
        add_cone("lr_fl_shade", 0.72, 0.46, 0.95, (0, 0, 6.95), m_lampshade, vertices=18),
        add_uv_sphere("lr_fl_bulb", 0.22, (0, 0, 6.78), m_spot_lens, segments=10, rings=6),
    ]
    floor_lamp = join_objects(lamp_parts, "lr_floor_lamp", col_lr, mark_asset=False,
                              origin_mode="ground_center", smooth_angle_deg=38.0)
    apply_hard_surface_normals(floor_lamp, bevel_width=0.02, segments=1, angle_deg=45.0)
    floor_lamp.location = Vector((-8.8, 6.4, 0.0))
    floor_lamp["light_socket"] = [0.0, 0.0, 6.75]

    # potted plant in corner
    add_cylinder("lr_pot", 0.50, 1.0, (9.3, 7.0, 0.50), m_rug, col=col_lr, vertices=14)
    add_cylinder("lr_soil", 0.44, 0.10, (9.3, 7.0, 1.0), m_wood_d, col=col_lr, vertices=14)
    for pi, (dx, dy, dz, r) in enumerate(((0, 0, 2.0, 0.78), (-0.5, 0.25, 2.45, 0.62), (0.45, -0.2, 2.5, 0.58), (0.1, 0.35, 3.05, 0.52))):
        add_ico_sphere(f"lr_plant{pi}", r, (9.3 + dx, 7.0 + dy, dz), m_green, col=col_lr,
                       subdivisions=2, jitter=0.1, seed=300 + pi)
    add_cylinder("lr_plant_stem", 0.08, 1.8, (9.3, 7.0, 1.9), m_wood_d, col=col_lr, vertices=8)
    col_lr.asset_mark()

    # ======================================================== SET 6: set_great_hall
    col_hall = bpy.data.collections.new("set_great_hall")
    scene.collection.children.link(col_hall)

    m_hall_floor = make_pbr_mat("Mat_HallFloor", (0.62, 0.58, 0.52), preset="stone", procedural="stone_tile")
    m_hall_wall = make_pbr_mat("Mat_HallWall", (0.78, 0.74, 0.68), preset="stone", procedural="stone_tile")
    m_hall_trim = make_pbr_mat("Mat_HallTrim", (0.88, 0.84, 0.76), preset="stone")
    m_hall_door = make_pbr_mat("Mat_GrandDoor", (0.32, 0.18, 0.10), preset="wood", procedural="wood_plank")
    m_banner_royal = make_pbr_mat("Mat_RoyalBannerCrimson", (0.56, 0.10, 0.14), preset="cloth")
    m_banner_royal2 = make_pbr_mat("Mat_RoyalBannerBlue", (0.14, 0.22, 0.56), preset="cloth")
    m_brazier = make_pbr_mat("Mat_BrazierIron", (0.16, 0.16, 0.18), preset="metal")
    m_flame_o = make_pbr_mat("Mat_FlameOuter", (1.0, 0.42, 0.08), preset="glass", emission=8.0, emission_color=(1.0, 0.45, 0.10))
    m_flame_o.surface_render_method = "BLENDED"
    m_flame_c = make_pbr_mat("Mat_FlameCore", (1.0, 0.88, 0.42), preset="glass", emission=14.0, emission_color=(1.0, 0.9, 0.5))
    m_flame_c.surface_render_method = "BLENDED"
    m_sg_red = make_pbr_mat("Mat_StainedRed", (0.86, 0.14, 0.18), preset="glass", emission=2.4, emission_color=(0.92, 0.18, 0.20))
    m_sg_blue = make_pbr_mat("Mat_StainedBlue", (0.16, 0.40, 0.88), preset="glass", emission=2.4, emission_color=(0.18, 0.44, 0.94))
    m_sg_gold = make_pbr_mat("Mat_StainedGold", (0.96, 0.74, 0.20), preset="glass", emission=2.4, emission_color=(0.98, 0.76, 0.24))
    m_sg_cyan = make_pbr_mat("Mat_StainedCyan", (0.16, 0.78, 0.82), preset="glass", emission=2.4, emission_color=(0.18, 0.82, 0.86))

    def hall_box(name, size, loc, mat, bevel=0.04, seg=1, rot=(0, 0, 0), hard=True):
        return add_beveled_box(name, size, loc, mat, bevel, seg, col=col_hall, rot=rot, hard_surface=hard)

    hall_box("hall_floor", (28.0, 42.0, 0.50), (0, 0, -0.25), m_hall_floor, 0.03, 1)
    hall_box("hall_back", (28.0, 0.80, 16.0), (0, 20.4, 8.0), m_hall_wall, 0.04, 1)
    hall_box("hall_left", (0.80, 42.0, 16.0), (-14.4, 0, 8.0), m_hall_wall, 0.04, 1)
    hall_box("hall_right", (0.80, 42.0, 16.0), (14.4, 0, 8.0), m_hall_wall, 0.04, 1)
    hall_box("hall_ceiling", (29.0, 43.0, 0.50), (0, 0, 16.25), m_hall_wall, 0.03, 1)
    for by in (-12.0, -6.0, 0.0, 6.0, 12.0, 18.0):
        hall_box(f"hall_beam_{by}", (28.0, 0.60, 0.45), (0, by, 15.775), m_wood_d, 0.03, 1)
    # stepped dais z=0.50 / 1.00
    hall_box("hall_dais_low", (12.0, 5.4, 0.50), (0, 17.0, 0.25), m_hall_trim, 0.04, 1)
    hall_box("hall_dais_high", (9.4, 3.4, 0.50), (0, 18.0, 0.75), m_pillar, 0.04, 1)
    hall_box("hall_dais_step", (4.2, 1.1, 0.25), (0, 13.95, 0.125), m_hall_trim, 0.03, 1)
    # grand double-leaf door 7.0 x 10.0 on back wall, bottom at z=1.0 (top 11.0)
    for sx in (-1.0, 1.0):
        hall_box(f"hall_door_leaf_{sx}", (3.5, 0.34, 10.0), (1.76 * sx, 19.80, 6.0), m_hall_door, 0.05, 1)
        hall_box(f"hall_door_pan1_{sx}", (2.4, 0.08, 3.4), (1.76 * sx, 19.60, 8.0), m_wood_d, 0.03, 1)
        hall_box(f"hall_door_pan2_{sx}", (2.4, 0.08, 3.4), (1.76 * sx, 19.60, 4.0), m_wood_d, 0.03, 1)
        hall_box(f"hall_door_trim1_{sx}", (2.6, 0.06, 3.6), (1.76 * sx, 19.57, 8.0), m_gold, 0.02, 1)
        hall_box(f"hall_door_trim2_{sx}", (2.6, 0.06, 3.6), (1.76 * sx, 19.57, 4.0), m_gold, 0.02, 1)
        # brass handles at z=4.4
        ring = add_torus(f"hall_handle_{sx}", 0.24, 0.06, (0.48 * sx, 19.46, 4.4), m_brass,
                         col=col_hall, rot=(math.radians(90), 0, 0), major_segments=14, minor_segments=6)
        hall_box(f"hall_door_jamb_{sx}", (0.56, 0.60, 10.5), (3.82 * sx, 19.78, 6.05), m_hall_trim, 0.05, 1)
    hall_box("hall_door_header", (8.6, 0.62, 0.75), (0, 19.76, 11.35), m_hall_trim, 0.05, 1)
    hall_box("hall_door_key", (0.85, 0.72, 0.85), (0, 19.72, 11.5), m_gold, 0.05, 1)

    # helper: polygon prism & lancet panel
    def add_prism_2d(name, pts2d, thickness, mat, col, origin, T, N, n_off=0.0):
        o = Vector(origin)
        verts = []
        for s in (0.0, thickness):
            for (t, z) in pts2d:
                p = o + T * t + N * (n_off + s) + Vector((0, 0, z))
                verts.append(tuple(p))
        n_pt = len(pts2d)
        faces = [tuple(range(n_pt)), tuple(reversed(range(n_pt, 2 * n_pt)))]
        for i in range(n_pt):
            j = (i + 1) % n_pt
            faces.append((i, j, n_pt + j, n_pt + i))
        return add_from_pydata(name, verts, faces, mat, col)

    def add_lancet_panel(name, center, normal, w, h, col):
        N = Vector(normal).normalized()
        T = Vector((-N.y, N.x, 0.0))
        c = Vector(center)
        frame_pts = [(-(w * 0.5 + 0.16), 0.0), (w * 0.5 + 0.16, 0.0),
                     (w * 0.5 + 0.16, h - 0.85), (0.0, h + 0.12), (-(w * 0.5 + 0.16), h - 0.85)]
        add_prism_2d(name + "_frame", frame_pts, 0.16, m_hall_trim, col, c, T, N, n_off=-0.02)
        # 3 vertical colored stripes + pointed top
        sw = w / 3.0
        stripe_mats = (m_sg_blue, m_sg_red, m_sg_gold)
        for i in range(3):
            x0 = -w * 0.5 + i * sw
            x1 = x0 + sw
            pts = [(x0 + 0.02, 0.10), (x1 - 0.02, 0.10), (x1 - 0.02, h - 0.90), (x0 + 0.02, h - 0.90)]
            add_prism_2d(f"{name}_stripe{i}", pts, 0.05, stripe_mats[i], col, c, T, N, n_off=0.14)
        top_pts = [(-w * 0.5 + 0.04, h - 0.90), (w * 0.5 - 0.04, h - 0.90), (0.0, h - 0.08)]
        add_prism_2d(name + "_top", top_pts, 0.05, m_sg_cyan, col, c, T, N, n_off=0.14)
        # dark mullions
        rot_z = math.atan2(T.y, T.x)
        for mx in (-w / 6.0, w / 6.0):
            hall_box(f"{name}_mv{mx}", (0.08, 0.08, h - 0.92),
                     c + T * mx + N * 0.20 + Vector((0, 0, (h - 0.92) * 0.5 + 0.08)),
                     m_hall_door, 0.01, 1, rot=(0, 0, rot_z), hard=False)
        for mz in (h * 0.36, h * 0.68):
            hall_box(f"{name}_mh{mz}", (w - 0.06, 0.08, 0.08), c + N * 0.20 + Vector((0, 0, mz)),
                     m_hall_door, 0.01, 1, rot=(0, 0, rot_z), hard=False)

    # Rose window above door (center x=0, back wall, z=14.0)
    rose_parts = [
        add_cylinder("rose_back", 1.82, 0.08, (0, 0, 0), m_sg_blue,
                     rot=(math.radians(90), 0, 0), vertices=32),
        add_torus("rose_ring", 1.98, 0.16, (0, 0, 0), m_hall_trim,
                  rot=(math.radians(90), 0, 0), major_segments=32, minor_segments=8),
    ]
    rose_colors_in = [m_sg_gold, m_sg_cyan, m_sg_gold, m_sg_cyan, m_sg_gold, m_sg_cyan, m_sg_gold, m_sg_cyan]
    rose_colors_out = [m_sg_red, m_sg_blue, m_sg_red, m_sg_blue, m_sg_red, m_sg_blue, m_sg_red, m_sg_blue]
    for k in range(8):
        a0 = -math.pi / 2 + k * math.pi / 4 + 0.04
        a1 = -math.pi / 2 + (k + 1) * math.pi / 4 - 0.04
        for r0, r1, mat in ((0.56, 1.15, rose_colors_in[k]), (1.17, 1.78, rose_colors_out[k])):
            pts2d = [(math.cos(a0) * r0, math.sin(a0) * r0), (math.cos(a1) * r0, math.sin(a1) * r0),
                     (math.cos(a1) * r1, math.sin(a1) * r1), (math.cos(a0) * r1, math.sin(a0) * r1)]
            rose_parts.append(add_prism_2d(f"rose_pet{k}_{r0}", pts2d, 0.04, mat, None,
                                           (0, 0, 0), Vector((1, 0, 0)), Vector((0, 1, 0)), n_off=-0.10))
    rose_parts.append(add_cylinder("rose_hub", 0.48, 0.10, (0, 0, 0), m_sg_gold,
                                   rot=(math.radians(90), 0, 0), vertices=20))
    for k in range(8):
        a = k * math.pi / 4
        rose_parts.append(add_beveled_box(f"rose_bar{k}", (0.08, 0.08, 1.34),
                                          (math.sin(a) * 1.14, -0.12, math.cos(a) * 1.14), m_hall_door,
                                          0.01, 1, col=None, rot=(0, a, 0), hard_surface=False))
    rose = join_objects(rose_parts, "hall_rose_window", col_hall, mark_asset=False,
                        origin_mode="keep", smooth_angle_deg=35.0)
    rose.location = Vector((0.0, 19.80, 13.85))

    # stained-glass lancet panels: 4 on back wall + 3 per side wall
    for li, lx in enumerate((-7.2, -10.4, 7.2, 10.4)):
        add_lancet_panel(f"hall_lancet_back_{li}", (lx, 19.98, 4.6), (0, -1, 0), 1.7, 6.4, col_hall)
    for li, ly in enumerate((-6.0, 2.0, 10.0)):
        add_lancet_panel(f"hall_lancet_left_{li}", (-13.98, ly, 4.8), (1, 0, 0), 1.7, 6.6, col_hall)
        add_lancet_panel(f"hall_lancet_right_{li}", (13.98, ly, 4.8), (-1, 0, 0), 1.7, 6.6, col_hall)

    # 8 fluted columns (2 rows of 4) -> to ceiling
    def add_fluted_column(cname, cx, cy):
        n_pts = 24
        verts = []
        for z, rr in ((1.0, 1.0), (14.6, 0.94)):
            for i in range(n_pts):
                a = 2 * math.pi * i / n_pts
                r = (0.80 if i % 2 == 0 else 0.68) * rr
                verts.append((cx + math.cos(a) * r, cy + math.sin(a) * r, z))
        faces = []
        for i in range(n_pts):
            j = (i + 1) % n_pts
            faces.append((i, j, n_pts + j, n_pts + i))
        faces.append(tuple(reversed(range(n_pts))))
        faces.append(tuple(range(n_pts, 2 * n_pts)))
        parts = [
            add_from_pydata(cname + "_shaft", verts, faces, m_pillar, col_hall, smooth_angle=35.0),
            add_beveled_box(cname + "_base1", (2.0, 2.0, 0.45), (cx, cy, 0.225), m_hall_trim, 0.04, 1, col=None),
            add_cylinder(cname + "_base2", 0.98, 0.55, (cx, cy, 0.72), m_pillar, col=None, vertices=24),
            add_cylinder(cname + "_cap1", 0.98, 0.55, (cx, cy, 14.90), m_pillar, col=None, vertices=24),
            add_beveled_box(cname + "_cap2", (2.05, 2.05, 0.42), (cx, cy, 15.38), m_hall_trim, 0.04, 1, col=None),
        ]
        join_objects(parts, cname, col_hall, mark_asset=False, origin_mode="keep", smooth_angle_deg=35.0)

    col_idx = 0
    for cx in (-10.0, 10.0):
        for cy in (-10.0, -2.0, 6.0, 14.0):
            add_fluted_column(f"hall_col_{col_idx}", cx, cy)
            col_idx += 1

    # royal banners hanging between columns (4)
    for bi, (bx, by) in enumerate(((-8.4, -5.0), (8.4, -5.0), (-8.4, 6.0), (8.4, 6.0))):
        bm = m_banner_royal if bi % 2 == 0 else m_banner_royal2
        hall_box(f"hall_banner_{bi}", (2.5, 0.12, 7.4), (bx, by, 11.2), bm, 0.02, 1, hard=False)
        hall_box(f"hall_btrim_t{bi}", (2.7, 0.16, 0.26), (bx, by, 14.9), m_gold, 0.02, 1, hard=False)
        hall_box(f"hall_btrim_b{bi}", (2.7, 0.16, 0.26), (bx, by, 7.5), m_gold, 0.02, 1, hard=False)
        hall_box(f"hall_bemblem{bi}", (0.85, 0.18, 0.85), (bx, by - 0.06, 11.2), m_gold, 0.02, 1, hard=False,
                 rot=(0, math.radians(45), 0))
        hall_box(f"hall_brod{bi}", (2.9, 0.18, 0.18), (bx, by, 15.05), m_wood_d, 0.02, 1, hard=False)

    # 4 flame braziers with light_socket
    for bri, (bx, by) in enumerate(((-6.6, -8.2), (6.6, -8.2), (-6.6, 6.4), (6.6, 6.4))):
        b_parts = [
            add_cylinder(f"hall_br{bri}_base", 0.55, 0.16, (0, 0, 0.08), m_brazier, vertices=12),
            add_cone(f"hall_br{bri}_stem", 0.20, 0.13, 3.10, (0, 0, 1.71), m_brazier, vertices=8),
            add_torus(f"hall_br{bri}_ring", 0.35, 0.05, (0, 0, 1.15), m_gold, rot=(0, 0, 0), major_segments=12, minor_segments=5),
            add_cone(f"hall_br{bri}_bowl", 0.42, 0.78, 0.52, (0, 0, 3.52), m_brazier, vertices=14),
            add_torus(f"hall_br{bri}_rim", 0.78, 0.06, (0, 0, 3.78), m_brazier, rot=(0, 0, 0), major_segments=16, minor_segments=6),
        ]
        bobj = join_objects(b_parts, f"hall_brazier_{bri}", col_hall, mark_asset=False,
                            origin_mode="ground_center", smooth_angle_deg=35.0)
        apply_hard_surface_normals(bobj, bevel_width=0.025, segments=1, angle_deg=35.0)
        bobj.location = Vector((bx, by, 0.0))
        bobj["light_socket"] = [0.0, 0.0, 4.55]
        # flame (separate object, visible_shadow=False)
        f_parts = []
        for fi in range(4):
            a = fi * math.pi * 0.5 + 0.4
            dx, dy = math.cos(a), math.sin(a)
            fpts = [(dx * 0.15, dy * 0.15, 3.78), (dx * 0.30, dy * 0.30, 4.25),
                    (dx * 0.22, dy * 0.22, 4.70), (dx * 0.10, dy * 0.10, 4.98)]
            f_parts.append(add_poly_tube(f"hall_fl{bri}_{fi}", fpts, [0.40, 0.52, 0.30, 0.02],
                                         [0.36, 0.46, 0.26, 0.01], m_flame_o,
                                         ref_up=(0, 0, 1), sides=4, sharp_ridges=False, tip=True, tip_len=0.05))
        f_parts.append(add_poly_tube(f"hall_fl{bri}_core", [(0, 0, 3.82), (0.06, 0.02, 4.25), (0, 0, 4.62)],
                                     [0.26, 0.34, 0.02], [0.26, 0.32, 0.01], m_flame_c,
                                     ref_up=(0, 0, 1), sides=4, sharp_ridges=False, tip=True, tip_len=0.04))
        fobj = join_objects(f_parts, f"hall_flame_{bri}", col_hall, mark_asset=False,
                            origin_mode="keep", smooth_angle_deg=35.0, is_vfx=True)
        fobj.location = Vector((bx, by, 0.0))
    col_hall.asset_mark()

    # ======================================================== SET 7: set_grass_stage
    col_grass = bpy.data.collections.new("set_grass_stage")
    scene.collection.children.link(col_grass)

    m_grass_path = _make_ground_mat(
        "Mat_GrassPath", (0.72, 0.68, 0.62), "stone", "stone_tile",
        "concrete_col.jpg", "concrete_nrm.jpg",
        tint_srgb=(0.90, 0.84, 0.74), scale=0.16, nrm_strength=0.22, rough_val=0.82,
    )
    m_grass_curb = make_pbr_mat("Mat_GrassCurb", (0.84, 0.81, 0.75), preset="stone")
    m_hill_a = make_pbr_mat("Mat_HillGreen", (0.30, 0.56, 0.28), preset="foliage")
    m_hill_b = make_pbr_mat("Mat_HillGreenDark", (0.22, 0.46, 0.24), preset="foliage")
    m_hill_olive = make_pbr_mat("Mat_HillOlive", (0.48, 0.65, 0.25), preset="foliage")
    m_hill_pine = make_pbr_mat("Mat_HillPine", (0.15, 0.38, 0.25), preset="foliage")
    m_ftree = make_pbr_mat("Mat_FarTree", (0.18, 0.42, 0.22), preset="foliage")
    m_ftree_warm = make_pbr_mat("Mat_FarTreeOlive", (0.30, 0.52, 0.21), preset="foliage")
    m_ftree_pine = make_pbr_mat("Mat_FarTreePine", (0.13, 0.35, 0.22), preset="foliage")
    m_ftrunk = make_pbr_mat("Mat_FarTrunk", (0.34, 0.22, 0.14), preset="wood")
    m_flower_yellow = make_pbr_mat("Mat_WildflowerYellow", (1.0, 0.88, 0.26), preset="cloth")
    m_flower_cream = make_pbr_mat("Mat_WildflowerCream", (1.0, 0.97, 0.90), preset="cloth")
    m_flower_coral = make_pbr_mat("Mat_WildflowerCoral", (1.0, 0.64, 0.58), preset="cloth")

    # 90x90 grass lawn top z=0.0
    add_beveled_box("grass_ground", (90.0, 90.0, 0.50), (0, 0, -0.25), m_grass, 0.03, 1, col=col_grass)
    # raised stone path top z=+0.04 (spans y -6.1..+1.1, x -35..+35, no coplanar overlap)
    add_beveled_box("grass_path", (70.0, 7.2, 0.24), (0, -2.5, -0.08), m_grass_path, 0.015, 1, col=col_grass)
    # raised curbs top z=+0.08 outside walkable strip (-6.4..+1.4)
    add_beveled_box("grass_curb_n", (70.0, 0.36, 0.28), (0, 1.32, -0.06), m_grass_curb, 0.02, 1, col=col_grass)
    add_beveled_box("grass_curb_s", (70.0, 0.36, 0.28), (0, -6.32, -0.06), m_grass_curb, 0.02, 1, col=col_grass)
    # distant horizon hills + trees behind y=40 so low camera angles never show void
    hill_specs = [
        ((-58.0, 38.0), (12.6, 9.4, 5.8), m_hill_pine, 401),
        ((-34.0, 43.0), (14.5, 10.2, 7.4), m_hill_olive, 402),
        ((-10.0, 44.0), (15.0, 10.8, 8.4), m_hill_b, 403),
        ((16.0, 44.5), (14.0, 9.8, 7.0), m_hill_a, 404),
        ((40.0, 42.5), (13.4, 9.7, 6.8), m_hill_olive, 405),
        ((60.0, 37.0), (11.5, 9.0, 5.3), m_hill_pine, 406),
    ]
    for k, ((hx, hy), (sx, sy, sz), hm, seed) in enumerate(hill_specs):
        hill = add_ico_sphere(f"grass_hill_{k}", 1.0, (hx, hy, sz * 0.92), hm, col=col_grass,
                              subdivisions=2, scale=(sx, sy, sz), jitter=0.06, seed=seed, smooth=True)
        hill.rotation_euler = Euler((0, 0, 0.35 * k), "XYZ")

    rng_tree = random.Random(3031)
    tree_crown_mats = (m_ftree, m_ftree_warm, m_ftree_pine, m_ftree_warm)

    def add_horizon_tree(prefix, tx, ty, th, k):
        h_var = th * (0.88 + 0.06 * ((k * 5) % 5))  # subtle organic height variation
        xy_s = 0.93 + 0.05 * ((k * 3) % 4)
        rot_z = 0.35 + rng_tree.uniform(0.0, 0.45) * k
        cm = tree_crown_mats[k % len(tree_crown_mats)]
        trunk_h = h_var * (0.26 if k % 2 == 0 else 0.31)
        add_cylinder(f"{prefix}_trunk_{k}", 0.36, trunk_h, (tx, ty, trunk_h * 0.5), m_ftrunk,
                     col=col_grass, vertices=6, smooth=False)
        crown_h = h_var - trunk_h
        add_cone(f"{prefix}_c1_{k}", crown_h * 0.38 * xy_s, 0.05, crown_h,
                 (tx, ty, trunk_h + crown_h * 0.5), cm, col=col_grass, vertices=7,
                 rot=(0, 0, rot_z), smooth=False)
        add_cone(f"{prefix}_c2_{k}", crown_h * 0.30 * xy_s, 0.05, crown_h * 0.72,
                 (tx, ty, trunk_h + crown_h * 0.72), cm, col=col_grass, vertices=7,
                 rot=(0, 0, rot_z + 0.35), smooth=False)
        if k % 3 != 0:
            add_cone(f"{prefix}_c3_{k}", crown_h * 0.22 * xy_s, 0.04, crown_h * 0.48,
                     (tx, ty, trunk_h + crown_h * 0.92), cm, col=col_grass, vertices=7,
                     rot=(0, 0, rot_z + 0.70), smooth=False)

    f_tree_specs = [
        (-48.0, 40.0, 10.5), (-22.0, 41.5, 12.0), (2.0, 41.0, 11.0), (24.0, 41.5, 13.0),
        (48.0, 39.5, 10.0), (-36.0, 38.5, 8.5), (34.0, 39.0, 9.5),
    ]
    for k, (tx, ty, th) in enumerate(f_tree_specs):
        add_horizon_tree("grass_f", tx, ty, th, k)

    # background meadow tufts & boulders (kept outside curb border band)
    rng_g = random.Random(777)
    for ti in range(56):
        gx = rng_g.uniform(-44.0, 44.0)
        gy = rng_g.uniform(3.2, 36.0) if ti % 2 == 0 else rng_g.uniform(-38.0, -8.0)
        h = rng_g.uniform(0.45, 0.95)
        add_ico_sphere(f"grass_tuft_{ti}", 0.55, (gx, gy, h * 0.32), m_hill_a if ti % 3 else m_hill_b,
                       col=col_grass, subdivisions=1, scale=(1.0, 0.9, h), jitter=0.25,
                       seed=800 + ti, smooth=False)
    for ri in range(10):
        gx = rng_g.uniform(-40.0, 40.0)
        gy = rng_g.uniform(3.6, 34.0) if ri % 2 == 0 else rng_g.uniform(-36.0, -8.0)
        add_ico_sphere(f"grass_rock_{ri}", 0.55, (gx, gy, 0.18), m_grass_curb, col=col_grass,
                       subdivisions=1, scale=(1.2, 1.0, 0.55), jitter=0.18,
                       seed=900 + ri, smooth=False)

    # Curated low tuft & wildflower clusters neatly along both curb borders (y~+1.7..+2.8, -7.6..-6.7)
    def add_curb_tuft(idx, gx, gy, h, mat_leaf):
        for bi, (dx, dy, tilt_y, tilt_x) in enumerate(((0.0, 0.0, 0.0, 0.0),
                                                       (0.11, 0.03, 17.0, 8.0),
                                                       (-0.10, 0.04, -18.0, -7.0))):
            bh = h * (1.0 if bi == 0 else 0.76)
            add_cone(f"grass_ctuft_{idx}_{bi}", 0.105 + 0.025 * bh, 0.014, bh,
                     (gx + dx, gy + dy, bh * 0.5 - 0.03), mat_leaf, col=col_grass,
                     vertices=5, rot=(tilt_x, tilt_y, 0.7 * bi + gx), smooth=False)

    def add_curb_wildflowers(idx, gx, gy, mat_petal):
        offsets = ((-0.24, -0.04, 0.30), (0.03, 0.03, 0.38), (0.25, -0.03, 0.27), (-0.06, 0.16, 0.24))
        center_mat = m_flower_cream if mat_petal is m_flower_yellow else m_flower_yellow
        for fi, (ox, oy, sh) in enumerate(offsets):
            fx, fy = gx + ox, gy + oy
            add_cylinder(f"grass_cfl_stem_{idx}_{fi}", 0.026, sh, (fx, fy, sh * 0.5 - 0.02),
                         m_hill_a, col=col_grass, vertices=5, smooth=False)
            add_ico_sphere(f"grass_cfl_head_{idx}_{fi}", 0.115, (fx, fy, sh - 0.01),
                           mat_petal, col=col_grass, subdivisions=1,
                           scale=(1.0, 1.0, 0.60), rot=(0, 0, 0.6 * fi + gx), smooth=False)
            add_ico_sphere(f"grass_cfl_dot_{idx}_{fi}", 0.046, (fx, fy, sh + 0.035),
                           center_mat, col=col_grass, subdivisions=1, smooth=False)

    flower_palette = (m_flower_yellow, m_flower_cream, m_flower_coral)
    north_tufts = [(-28.5, 2.05, 0.34), (-22.0, 1.88, 0.30), (-15.8, 2.25, 0.36), (-8.4, 1.92, 0.32),
                   (-2.6, 2.15, 0.35), (4.2, 1.90, 0.30), (11.0, 2.20, 0.36), (17.8, 1.95, 0.31),
                   (24.5, 2.12, 0.34), (29.2, 1.86, 0.29)]
    for k, (gx, gy, gh) in enumerate(north_tufts):
        add_curb_tuft(k, gx, gy, gh, m_hill_olive if k % 2 == 0 else m_hill_a)
    north_flowers = [(-25.0, 2.35, 0.36), (-18.5, 2.15, 0.32), (-11.2, 2.45, 0.38), (-5.2, 2.10, 0.33),
                     (0.8, 2.40, 0.36), (7.8, 2.15, 0.34), (14.4, 2.40, 0.37), (21.2, 2.18, 0.33),
                     (27.0, 2.32, 0.35)]
    for k, (gx, gy, gh) in enumerate(north_flowers):
        add_curb_wildflowers(k, gx, gy, flower_palette[k % len(flower_palette)])

    south_tufts = [(-27.5, -7.10, 0.33), (-20.8, -6.90, 0.30), (-14.2, -7.28, 0.36), (-7.0, -6.95, 0.31),
                   (-0.6, -7.18, 0.35), (6.0, -6.92, 0.30), (13.2, -7.24, 0.36), (20.4, -6.98, 0.32),
                   (26.8, -7.12, 0.33)]
    for k, (gx, gy, gh) in enumerate(south_tufts):
        add_curb_tuft(100 + k, gx, gy, gh, m_hill_olive if k % 2 else m_hill_a)
    south_flowers = [(-24.0, -7.38, 0.36), (-17.2, -7.12, 0.32), (-10.4, -7.40, 0.37), (-3.8, -7.08, 0.33),
                     (2.8, -7.36, 0.36), (9.6, -7.12, 0.34), (16.8, -7.34, 0.36), (23.5, -7.16, 0.33)]
    for k, (gx, gy, gh) in enumerate(south_flowers):
        add_curb_wildflowers(100 + k, gx, gy, flower_palette[(k + 1) % len(flower_palette)])

    extra_trees = [(-55.0, 36.0, 9.0), (-28.0, 38.5, 10.5), (-14.0, 39.5, 9.5), (8.0, 39.0, 10.0),
                   (18.0, 40.0, 11.0), (32.0, 38.0, 9.0), (54.0, 36.0, 9.5), (-42.0, 37.0, 8.5),
                   (-20.0, 40.0, 10.0), (0.0, 38.0, 8.5), (28.0, 39.5, 10.0), (46.0, 37.5, 9.0)]
    for k, (tx, ty, th) in enumerate(extra_trees):
        add_horizon_tree("grass_f2", tx, ty, th, k + 20)
    col_grass.asset_mark()

    verify_cc0_textures()
    audit_sets_coplanar(scene)
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT_DIR / "sets.blend"))
    print("Saved ->", OUT_DIR / "sets.blend")


# =============================================================================
# Main
# =============================================================================
def main():
    generate_outfit_prints(OUTFITS_DIR)
    build_rigs_blend()
    build_world_blend()
    build_vfx_blend()
    build_sets_blend()
    for p in OUT_DIR.glob("*.blend1"):
        try:
            p.unlink()
        except Exception:
            pass
    print("All reusable Blender asset packs generated in:", OUT_DIR)


if __name__ == "__main__":
    main()
