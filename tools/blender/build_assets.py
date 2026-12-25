#!/usr/bin/env python3
"""Pre-generate reusable Blender 3D asset packs for Boux (consistent stylized R6 + world).

Run once (or after updating assets):
  blender --background --python tools/blender/build_assets.py

Creates:
  assets/blender/rigs.blend   - BouxR6 rig + 8 sculpted ribbon anime hair meshes + 10 wearable accessories
  assets/blender/vfx.blend    - Stylized VFX (fireball, heal ring, lightning, toon smoke) + story props
  assets/blender/world.blend  - Reusable stylized nature, homes, town, vehicle, and interior assets
  assets/blender/sets.blend   - 4 modular reusable sets (set_arena, set_great_hall, set_infirmary, set_town_street)
"""
import math, pathlib
import bpy
from mathutils import Euler, Matrix, Vector

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
OUT_DIR = ROOT / "assets" / "blender"
OUT_DIR.mkdir(parents=True, exist_ok=True)
(OUT_DIR / "hair").mkdir(exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    for eng in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
        try:
            scene.render.engine = eng
            break
        except Exception:
            continue
    return scene


def srgb_to_lin(rgb):
    return tuple(max(0.0, min(1.0, c)) ** 2.2 for c in rgb[:3])


def make_mat(name, color, roughness=0.62, metallic=0.0, emission=0.0, emission_color=None, specular=0.25):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if bsdf:
        lin = srgb_to_lin(color)
        bsdf.inputs["Base Color"].default_value = (*lin, 1.0)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = specular
        if emission > 0:
            ec = srgb_to_lin(emission_color or color)
            if "Emission Color" in bsdf.inputs:
                bsdf.inputs["Emission Color"].default_value = (*ec, 1.0)
            if "Emission Strength" in bsdf.inputs:
                bsdf.inputs["Emission Strength"].default_value = emission
    return mat


def make_face_mat(name="Mat_Face"):
    """Flat-lit alpha-blended material for 2D anime face PNGs (zero face shadows)."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    mix = nt.nodes.new("ShaderNodeMixShader")
    transp = nt.nodes.new("ShaderNodeBsdfTransparent")
    emit = nt.nodes.new("ShaderNodeEmission")
    emit.inputs["Strength"].default_value = 1.0
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.name = "FaceTexture"
    default_face = OUT_DIR / "faces" / "dark_neutral.png"
    if default_face.exists():
        tex.image = bpy.data.images.load(str(default_face), check_existing=True)
    nt.links.new(tex.outputs["Alpha"], mix.inputs["Fac"])
    nt.links.new(transp.outputs["BSDF"], mix.inputs[1])
    nt.links.new(tex.outputs["Color"], emit.inputs["Color"])
    nt.links.new(emit.outputs["Emission"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
    if hasattr(mat, "blend_method"):
        mat.blend_method = "BLEND"
    return mat


def link_to_col(obj, col):
    if col:
        for c in list(obj.users_collection):
            c.objects.unlink(obj)
        col.objects.link(obj)


def join_objects(objs, name, col, mark_asset=True, origin=(0.0, 0.0, 0.0)):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.convert(target="MESH")
    if len(objs) > 1:
        bpy.ops.object.join()
    res = bpy.context.active_object
    res.name = name
    bpy.context.scene.cursor.location = origin
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    bpy.ops.object.shade_smooth()
    link_to_col(res, col)
    if mark_asset:
        res.asset_mark()
    return res


def add_beveled_box(name, size, loc, mat, bevel=0.05, segments=3, col=None, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (size[0], size[1], size[2])
    bpy.ops.object.transform_apply(scale=True)
    bev = obj.modifiers.new("Bevel", "BEVEL")
    bev.width = bevel
    bev.segments = segments
    bev.limit_method = "ANGLE"
    bpy.ops.object.shade_smooth()
    obj.data.materials.append(mat)
    link_to_col(obj, col)
    return obj


def add_r6_head(name, loc, mat, col):
    """Classic Roblox R6 rounded cylinder-pill head (1.28 wide x 1.24 tall)."""
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=0.64, depth=1.24, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    bev = obj.modifiers.new("Bevel", "BEVEL")
    bev.width = 0.24
    bev.segments = 5
    bev.limit_method = "ANGLE"
    bpy.ops.object.shade_smooth()
    obj.data.materials.append(mat)
    link_to_col(obj, col)
    return obj


def make_ribbon_profile(name="HairProfile"):
    """Flat diamond/lens cross-section curve for crisp sculpted anime hair chunks."""
    cdata = bpy.data.curves.new(name, type="CURVE")
    cdata.dimensions = "2D"
    sp = cdata.splines.new("POLY")
    pts = [(-0.25, 0.0), (0.0, 0.09), (0.25, 0.0), (0.0, -0.05)]
    sp.points.add(len(pts) - 1)
    for i, (x, y) in enumerate(pts):
        sp.points[i].co = (x, y, 0.0, 1.0)
    sp.use_cyclic_u = True
    obj = bpy.data.objects.new(name, cdata)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def add_ribbon_strand(name, pts, radii, tilt_deg, profile_obj, mat, col):
    cdata = bpy.data.curves.new(name + "_curve", type="CURVE")
    cdata.dimensions = "3D"
    cdata.bevel_mode = "OBJECT"
    cdata.bevel_object = profile_obj
    cdata.use_fill_caps = True
    cdata.resolution_u = 10
    sp = cdata.splines.new("NURBS")
    sp.points.add(len(pts) - 1)
    for i, (pt, rad) in enumerate(zip(pts, radii)):
        sp.points[i].co = (pt[0], pt[1], pt[2], 1.0)
        sp.points[i].radius = rad
        sp.points[i].tilt = math.radians(tilt_deg)
    sp.use_endpoint_u = True
    obj = bpy.data.objects.new(name, cdata)
    col.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def build_hair_mesh(style_name, mat, col, profile_obj):
    """Build a full volumetric anime wig with dome recessed behind forehead so eyes/brows stay 100% clear."""
    created = []

    # 1. Recessed crown/back dome: front edge stops at y = 0.20 - 0.65 = -0.45 (well behind face at y=-0.648!)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=28, ring_count=16, radius=0.72, location=(0, 0.20, 0.34))
    cap = bpy.context.active_object
    cap.scale = (1.06, 0.90, 0.80)
    bpy.ops.object.transform_apply(scale=True)
    bpy.ops.object.shade_smooth()
    cap.data.materials.append(mat)
    link_to_col(cap, col)
    created.append(cap)

    # 2. Full back & temple coverage ribbons
    back_len = -1.25 if style_name == "hair_long_wave" else (-0.48 if style_name == "hair_bob" else -0.32)
    flare = 0.84 if style_name == "hair_long_wave" else 0.78
    for ang_deg in range(-110, 111, 22):
        a = math.radians(ang_deg)
        sx, sy = math.sin(a), math.cos(a)
        pts = [
            (sx * 0.25, sy * 0.25 + 0.08, 0.78),
            (sx * 0.76, sy * 0.76, 0.44),
            (sx * flare, sy * flare, 0.02),
            (sx * (flare * 0.96), sy * (flare * 0.96), back_len),
        ]
        radii = [0.75, 1.25, 1.15, 0.22]
        created.append(add_ribbon_strand(f"{style_name}_bk{ang_deg}", pts, radii, -ang_deg, profile_obj, mat, col))

    # 3. Forehead bangs (sweep down to z=0.22..0.30, cleanly framing eyebrows without covering eyes!)
    if style_name == "hair_spiky":
        bangs = [
            ([(-0.46, -0.26, 0.74), (-0.60, -0.62, 0.48), (-0.54, -0.68, 0.20)], [0.8, 1.15, 0.12], 24),
            ([(-0.26, -0.28, 0.78), (-0.36, -0.70, 0.50), (-0.28, -0.72, 0.26)], [0.85, 1.2, 0.10], 12),
            ([(-0.06, -0.28, 0.80), (-0.10, -0.72, 0.52), (-0.02, -0.73, 0.28)], [0.9, 1.25, 0.10], 4),
            ([(0.14, -0.28, 0.80),  (0.20, -0.72, 0.52),  (0.14, -0.73, 0.26)],  [0.9, 1.2, 0.10], -6),
            ([(0.34, -0.26, 0.76),  (0.46, -0.66, 0.48),  (0.42, -0.68, 0.22)],  [0.85, 1.15, 0.12], -18),
            ([(0.50, -0.18, 0.70),  (0.66, -0.54, 0.40),  (0.62, -0.58, 0.08)],  [0.8, 1.05, 0.12], -30),
            ([(-0.56, -0.06, 0.58), (-0.74, -0.32, 0.16), (-0.66, -0.44, -0.28)], [0.8, 1.0, 0.12], 55),
            ([(0.56, -0.06, 0.58),  (0.74, -0.32, 0.16),  (0.66, -0.44, -0.28)],  [0.8, 1.0, 0.12], -55),
            ([(0.0, 0.04, 0.78), (-0.34, 0.14, 0.98), (-0.70, 0.22, 0.94)], [0.9, 1.15, 0.10], 15),
            ([(0.0, 0.04, 0.78), (0.34, 0.14, 1.00),  (0.72, 0.22, 0.92)],  [0.9, 1.15, 0.10], -15),
            ([(0.0, 0.14, 0.78), (0.0, 0.48, 1.00),   (0.0, 0.86, 0.84)],   [0.9, 1.2, 0.12], 0),
        ]
    elif style_name == "hair_messy":
        bangs = [
            ([(-0.48, -0.24, 0.74), (-0.64, -0.60, 0.44), (-0.58, -0.68, 0.14)], [0.85, 1.2, 0.10], 24),
            ([(-0.22, -0.28, 0.78), (-0.36, -0.72, 0.50), (-0.42, -0.73, 0.24)], [0.9, 1.25, 0.10], 16),
            ([(0.02, -0.28, 0.80),  (-0.04, -0.74, 0.52), (-0.12, -0.74, 0.26)], [0.95, 1.3, 0.10], 8),
            ([(0.24, -0.28, 0.78),  (0.32, -0.72, 0.50),  (0.22, -0.73, 0.24)],  [0.9, 1.25, 0.10], -10),
            ([(0.44, -0.24, 0.74),  (0.62, -0.58, 0.42),  (0.58, -0.66, 0.12)],  [0.85, 1.15, 0.10], -24),
            ([(-0.58, -0.04, 0.58), (-0.78, -0.28, 0.12), (-0.72, -0.40, -0.36)], [0.85, 1.05, 0.12], 58),
            ([(0.58, -0.04, 0.58),  (0.78, -0.28, 0.12),  (0.72, -0.40, -0.36)],  [0.85, 1.05, 0.12], -58),
            ([(-0.14, 0.04, 0.80), (-0.50, 0.12, 1.04), (-0.86, 0.18, 0.88)], [0.95, 1.2, 0.10], 20),
            ([(0.14, 0.04, 0.80),  (0.52, 0.12, 1.06),  (0.88, 0.18, 0.86)],  [0.95, 1.2, 0.10], -20),
            ([(0.0, 0.10, 0.82),   (0.10, 0.38, 1.10),  (0.24, 0.68, 0.98)],  [0.9, 1.2, 0.10], -8),
        ]
    elif style_name == "hair_long_wave":
        bangs = [
            ([(-0.10, -0.26, 0.80), (-0.42, -0.68, 0.48), (-0.66, -0.56, -0.10), (-0.68, -0.42, -0.92)], [0.95, 1.3, 1.15, 0.22], 24),
            ([(0.10, -0.26, 0.80),  (0.42, -0.68, 0.48),  (0.66, -0.56, -0.10),  (0.68, -0.42, -0.92)],  [0.95, 1.3, 1.15, 0.22], -24),
            ([(-0.28, -0.28, 0.78), (-0.36, -0.71, 0.50), (-0.34, -0.72, 0.26)], [0.85, 1.15, 0.12], 12),
            ([(-0.04, -0.28, 0.80), (-0.06, -0.72, 0.52), (-0.02, -0.73, 0.28)], [0.9, 1.2, 0.12], 2),
            ([(0.22, -0.28, 0.78),  (0.30, -0.71, 0.50),  (0.28, -0.72, 0.26)],  [0.85, 1.15, 0.12], -10),
        ]
    elif style_name == "hair_swept":
        bangs = [
            ([(-0.44, -0.24, 0.76), (-0.14, -0.70, 0.54), (0.34, -0.70, 0.34), (0.62, -0.52, 0.14)], [0.9, 1.3, 1.15, 0.12], -12),
            ([(-0.46, -0.18, 0.68), (-0.22, -0.68, 0.42), (0.12, -0.70, 0.26)], [0.85, 1.15, 0.10], -8),
            ([(0.34, -0.24, 0.76),  (0.58, -0.56, 0.44),  (0.66, -0.52, 0.12)], [0.85, 1.1, 0.12], -26),
            ([(-0.56, -0.06, 0.58), (-0.74, -0.30, 0.14), (-0.66, -0.40, -0.26)], [0.8, 1.0, 0.12], 55),
            ([(0.56, -0.06, 0.58),  (0.74, -0.30, 0.14),  (0.66, -0.40, -0.26)],  [0.8, 1.0, 0.12], -55),
        ]
    elif style_name == "hair_ponytail":
        bangs = [
            ([(-0.34, -0.28, 0.76), (-0.48, -0.66, 0.48), (-0.42, -0.70, 0.24)], [0.85, 1.15, 0.10], 16),
            ([(0.0, -0.28, 0.80),   (0.0, -0.72, 0.52),   (0.04, -0.73, 0.28)],  [0.9, 1.2, 0.10], 0),
            ([(0.34, -0.28, 0.76),  (0.48, -0.66, 0.48),  (0.42, -0.70, 0.24)],  [0.85, 1.15, 0.10], -16),
            ([(0.0, 0.50, 0.54), (0.0, 1.06, 0.36), (0.0, 1.25, -0.35), (0.0, 1.08, -1.05)], [1.1, 1.6, 1.3, 0.2], 0),
            ([(-0.18, 0.50, 0.52), (-0.34, 1.00, 0.28), (-0.38, 1.14, -0.52)], [0.9, 1.25, 0.18], 18),
            ([(0.18, 0.50, 0.52),  (0.34, 1.00, 0.28),  (0.38, 1.14, -0.52)],  [0.9, 1.25, 0.18], -18),
        ]
    elif style_name == "hair_slick":
        bangs = [
            ([(-0.34, -0.32, 0.74), (-0.34, 0.08, 0.94), (-0.34, 0.68, 0.64)], [0.95, 1.35, 0.5], 0),
            ([(0.0, -0.36, 0.76),   (0.0, 0.10, 0.98),   (0.0, 0.72, 0.66)],   [1.0, 1.45, 0.5], 0),
            ([(0.34, -0.32, 0.74),  (0.34, 0.08, 0.94),  (0.34, 0.68, 0.64)],  [0.95, 1.35, 0.5], 0),
        ]
    elif style_name == "hair_bun":
        bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, radius=0.40, location=(0, 0.74, 0.66))
        bun = bpy.context.active_object
        bpy.ops.object.shade_smooth()
        bun.data.materials.append(mat)
        link_to_col(bun, col)
        created.append(bun)
        bangs = [
            ([(-0.34, -0.28, 0.76), (-0.48, -0.66, 0.48), (-0.44, -0.70, 0.24)], [0.85, 1.15, 0.10], 18),
            ([(0.0, -0.28, 0.80),   (0.0, -0.72, 0.52),   (0.0, -0.73, 0.28)],   [0.9, 1.2, 0.10], 0),
            ([(0.34, -0.28, 0.76),  (0.48, -0.66, 0.48),  (0.44, -0.70, 0.24)],  [0.85, 1.15, 0.10], -18),
        ]
    else:  # hair_bob
        bangs = [
            ([(-0.40, -0.28, 0.76), (-0.52, -0.68, 0.48), (-0.46, -0.72, 0.26)], [0.85, 1.2, 0.15], 14),
            ([(-0.14, -0.28, 0.80), (-0.18, -0.72, 0.50), (-0.14, -0.73, 0.28)], [0.9, 1.25, 0.15], 4),
            ([(0.14, -0.28, 0.80),  (0.18, -0.72, 0.50),  (0.14, -0.73, 0.28)],  [0.9, 1.25, 0.15], -4),
            ([(0.40, -0.28, 0.76),  (0.52, -0.68, 0.48),  (0.46, -0.72, 0.26)],  [0.85, 1.2, 0.15], -14),
        ]

    for idx, (pts, radii, tilt) in enumerate(bangs):
        created.append(add_ribbon_strand(f"{style_name}_b{idx}", pts, radii, tilt, profile_obj, mat, col))

    return join_objects(created, style_name, col, mark_asset=True)


def build_accessories(scene):
    """Build 10 reusable wearable accessories centered at their bone anchor origin."""
    col = bpy.data.collections.new("AccessoryLibrary")
    scene.collection.children.link(col)

    m_frame = make_mat("Mat_AccFrame", (0.10, 0.10, 0.12), roughness=0.3, metallic=0.4)
    m_hair = make_mat("Mat_AccFacialHair", (0.28, 0.20, 0.15), roughness=0.6)
    m_cap = make_mat("Mat_AccCap", (0.18, 0.36, 0.78), roughness=0.55)
    m_gold = make_mat("Mat_AccGold", (0.94, 0.74, 0.20), roughness=0.25, metallic=0.8)
    m_pac = make_mat("Mat_AccPacifier", (0.35, 0.78, 0.98), roughness=0.35)
    m_tie = make_mat("Mat_AccTie", (0.72, 0.12, 0.16), roughness=0.5)
    m_skirt = make_mat("Mat_AccSkirt", (0.22, 0.28, 0.54), roughness=0.6)
    m_wood = make_mat("Mat_AccWood", (0.42, 0.24, 0.12), roughness=0.65)
    m_bag = make_mat("Mat_AccBag", (0.82, 0.32, 0.18), roughness=0.6)

    # 1. acc_glasses (Head origin)
    parts = []
    for sx in (-0.25, 0.25):
        bpy.ops.mesh.primitive_torus_add(major_radius=0.20, minor_radius=0.028, location=(sx, -0.68, 0.02), rotation=(math.radians(90), 0, 0))
        parts.append(bpy.context.active_object)
        parts[-1].data.materials.append(m_frame)
    parts.append(add_beveled_box("gl_bridge", (0.12, 0.04, 0.04), (0, -0.68, 0.04), m_frame, 0.01, 2))
    join_objects(parts, "acc_glasses", col).location = (-10, 8, 4.6)

    # 2. acc_mustache (Head origin)
    m_parts = [
        add_beveled_box("ms_l", (0.26, 0.10, 0.10), (-0.12, -0.67, -0.18), m_hair, 0.04, 2, rot=(0, math.radians(-12), 0)),
        add_beveled_box("ms_r", (0.26, 0.10, 0.10), (0.12, -0.67, -0.18), m_hair, 0.04, 2, rot=(0, math.radians(12), 0)),
    ]
    join_objects(m_parts, "acc_mustache", col).location = (-8, 8, 4.6)

    # 3. acc_beard (Head origin)
    b_parts = [
        add_beveled_box("bd_main", (0.82, 0.26, 0.52), (0, -0.56, -0.46), m_hair, 0.10, 3),
        add_beveled_box("bd_tip", (0.48, 0.22, 0.28), (0, -0.58, -0.72), m_hair, 0.08, 3),
    ]
    join_objects(b_parts, "acc_beard", col).location = (-6, 8, 4.6)

    # 4. acc_cap (Head origin — sits cleanly above forehead & bangs)
    c_parts = [
        add_beveled_box("cap_top", (1.44, 1.42, 0.44), (0, 0.06, 0.72), m_cap, 0.18, 3),
        add_beveled_box("cap_brim", (1.34, 0.72, 0.08), (0, -0.80, 0.56), m_cap, 0.03, 2),
    ]
    join_objects(c_parts, "acc_cap", col).location = (-4, 8, 4.6)

    # 5. acc_crown (Head origin)
    cr_parts = [add_beveled_box("cr_base", (0.96, 0.96, 0.22), (0, 0, 0.76), m_gold, 0.03, 2)]
    for x, y in ((-0.4, -0.4), (0, -0.42), (0.4, -0.4), (-0.4, 0.4), (0.4, 0.4)):
        cr_parts.append(add_beveled_box("cr_pt", (0.16, 0.16, 0.30), (x, y, 0.98), m_gold, 0.02, 2))
    join_objects(cr_parts, "acc_crown", col).location = (-2, 8, 4.6)

    # 6. acc_pacifier (Head origin)
    p_parts = [add_beveled_box("pac_shield", (0.36, 0.08, 0.24), (0, -0.68, -0.26), m_pac, 0.06, 2)]
    bpy.ops.mesh.primitive_torus_add(major_radius=0.12, minor_radius=0.035, location=(0, -0.76, -0.30))
    ring = bpy.context.active_object
    ring.data.materials.append(m_pac)
    p_parts.append(ring)
    join_objects(p_parts, "acc_pacifier", col).location = (0, 8, 4.6)

    # 7. acc_tie (Torso origin)
    t_parts = [
        add_beveled_box("tie_knot", (0.26, 0.12, 0.22), (0, -0.54, 0.78), m_tie, 0.03, 2),
        add_beveled_box("tie_body", (0.22, 0.08, 1.15), (0, -0.54, 0.12), m_tie, 0.03, 2),
    ]
    join_objects(t_parts, "acc_tie", col).location = (2, 8, 3.0)

    # 8. acc_skirt (Root origin — crisp R6-matched flared A-line skirt + waistband)
    sk_parts = [
        add_beveled_box("sk_waist", (2.06, 1.06, 0.18), (0, 0, -0.02), m_skirt, 0.04, 2),
        add_beveled_box("sk_body",  (2.18, 1.14, 0.84), (0, 0, -0.46), m_skirt, 0.08, 3),
    ]
    join_objects(sk_parts, "acc_skirt", col).location = (4, 8, 2.0)

    # 9. acc_backpack (Torso origin)
    bg_parts = [
        add_beveled_box("bg_main", (1.42, 0.68, 1.55), (0, 0.82, 0.0), m_bag, 0.14, 3),
        add_beveled_box("bg_pkt", (1.08, 0.28, 0.68), (0, 1.22, -0.32), m_bag, 0.08, 2),
    ]
    join_objects(bg_parts, "acc_backpack", col).location = (6, 8, 3.0)

    # 10. acc_cane (Arm.R hand origin at bottom of arm)
    cn_parts = [
        add_beveled_box("cn_shaft", (0.12, 0.12, 2.15), (0, -0.48, -0.92), m_wood, 0.04, 2),
        add_beveled_box("cn_handle", (0.12, 0.44, 0.12), (0, -0.32, 0.16), m_wood, 0.04, 2),
    ]
    join_objects(cn_parts, "acc_cane", col).location = (8, 8, 2.0)


def build_rigs_blend():
    scene = reset_scene()
    col_rig = bpy.data.collections.new("BouxR6")
    scene.collection.children.link(col_rig)

    mat_skin = make_mat("Mat_Skin", (0.94, 0.79, 0.67), roughness=0.72, specular=0.18)
    mat_torso = make_mat("Mat_Torso", (0.10, 0.10, 0.14), roughness=0.62)
    mat_sleeve = make_mat("Mat_Sleeve", (0.42, 0.08, 0.68), roughness=0.58)
    mat_pants = make_mat("Mat_Pants", (0.09, 0.10, 0.14), roughness=0.68)
    mat_cuff = make_mat("Mat_GlowCuff", (0.15, 0.98, 0.55), roughness=0.2, emission=5.5)
    mat_face = make_face_mat("Mat_Face")

    arm_data = bpy.data.armatures.new("BouxR6_Armature")
    arm = bpy.data.objects.new("BouxR6_Rig", arm_data)
    col_rig.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")

    eb = arm_data.edit_bones
    def bone(name, head, tail, parent=None):
        b = eb.new(name)
        b.head = Vector(head)
        b.tail = Vector(tail)
        if parent:
            b.parent = parent
        return b

    b_root = bone("Root", (0, 0, 2.0), (0, 0, 2.5))
    b_torso = bone("Torso", (0, 0, 2.0), (0, 0, 4.0), b_root)
    b_head = bone("Head", (0, 0, 4.0), (0, 0, 5.2), b_torso)
    b_arm_l = bone("Arm.L", (1.48, 0, 3.88), (1.48, 0, 2.0), b_torso)
    b_arm_r = bone("Arm.R", (-1.48, 0, 3.88), (-1.48, 0, 2.0), b_torso)
    b_leg_l = bone("Leg.L", (0.50, 0, 2.0), (0.50, 0, 0.0), b_root)
    b_leg_r = bone("Leg.R", (-0.50, 0, 2.0), (-0.50, 0, 0.0), b_root)
    bpy.ops.object.mode_set(mode="OBJECT")

    def attach_to_bone(obj, bone_name):
        obj.parent = arm
        obj.parent_type = "BONE"
        obj.parent_bone = bone_name
        b = arm.data.bones[bone_name]
        obj.matrix_parent_inverse = (arm.matrix_world @ b.matrix_local @ Matrix.Translation((0, b.length, 0))).inverted()

    torso = add_beveled_box("BouxR6_Torso", (2.0, 1.0, 2.0), (0, 0, 3.0), mat_torso, 0.05, 3, col_rig)
    lapel_l = add_beveled_box("BouxR6_LapelL", (0.58, 1.05, 2.02), (0.71, 0, 3.0), mat_sleeve, 0.04, 2, col_rig)
    lapel_r = add_beveled_box("BouxR6_LapelR", (0.58, 1.05, 2.02), (-0.71, 0, 3.0), mat_sleeve, 0.04, 2, col_rig)
    collar = add_beveled_box("BouxR6_Collar", (1.45, 1.08, 0.14), (0, 0, 3.98), mat_cuff, 0.04, 2, col_rig)

    head = add_r6_head("BouxR6_Head", (0, 0, 4.62), mat_skin, col_rig)
    arm_l = add_beveled_box("BouxR6_ArmL", (0.98, 0.98, 1.98), (1.49, 0, 3.0), mat_sleeve, 0.05, 3, col_rig)
    arm_r = add_beveled_box("BouxR6_ArmR", (0.98, 0.98, 1.98), (-1.49, 0, 3.0), mat_sleeve, 0.05, 3, col_rig)
    leg_l = add_beveled_box("BouxR6_LegL", (0.98, 0.98, 1.98), (0.50, 0, 1.0), mat_pants, 0.05, 3, col_rig)
    leg_r = add_beveled_box("BouxR6_LegR", (0.98, 0.98, 1.98), (-0.50, 0, 1.0), mat_pants, 0.05, 3, col_rig)
    cuff = add_beveled_box("BouxR6_GlowCuff", (1.06, 1.06, 0.14), (-1.49, 0, 2.38), mat_cuff, 0.03, 2, col_rig)

    bpy.ops.mesh.primitive_plane_add(size=1.18, location=(0, -0.648, 4.58), rotation=(math.radians(90), 0, 0))
    face = bpy.context.active_object
    face.name = "BouxR6_Face"
    face.data.materials.append(mat_face)
    if hasattr(face, "visible_shadow"):
        face.visible_shadow = False
    link_to_col(face, col_rig)

    for obj, bn in (
        (torso, "Torso"), (lapel_l, "Torso"), (lapel_r, "Torso"), (collar, "Torso"),
        (head, "Head"), (face, "Head"),
        (arm_l, "Arm.L"), (arm_r, "Arm.R"), (cuff, "Arm.R"),
        (leg_l, "Leg.L"), (leg_r, "Leg.R"),
    ):
        attach_to_bone(obj, bn)

    col_rig.asset_mark()

    col_hair = bpy.data.collections.new("HairLibrary")
    scene.collection.children.link(col_hair)
    mat_hair = make_mat("Mat_Hair", (0.88, 0.89, 0.92), roughness=0.45, specular=0.35)
    profile = make_ribbon_profile()
    styles = ["hair_spiky", "hair_swept", "hair_long_wave", "hair_bob", "hair_ponytail", "hair_messy", "hair_slick", "hair_bun"]
    for i, st in enumerate(styles):
        h = build_hair_mesh(st, mat_hair, col_hair, profile)
        h.location = ((i - 3.5) * 2.6, 4.0, 4.62)
    bpy.data.objects.remove(profile, do_unlink=True)

    build_accessories(scene)

    bpy.ops.wm.save_as_mainfile(filepath=str(OUT_DIR / "rigs.blend"))
    print("Saved ->", OUT_DIR / "rigs.blend")


def build_world_blend():
    """Pre-generate consistent stylized nature, homes, town props, car, and furniture."""
    scene = reset_scene()
    col_nat = bpy.data.collections.new("NatureLibrary")
    col_bld = bpy.data.collections.new("BuildingLibrary")
    col_prp = bpy.data.collections.new("PropLibrary")
    for c in (col_nat, col_bld, col_prp):
        scene.collection.children.link(c)

    m_bark = make_mat("Mat_Bark", (0.38, 0.23, 0.13), roughness=0.82)
    m_leaf_a = make_mat("Mat_LeafBright", (0.24, 0.64, 0.26), roughness=0.72)
    m_leaf_b = make_mat("Mat_LeafDeep", (0.16, 0.46, 0.22), roughness=0.74)
    m_rock = make_mat("Mat_Rock", (0.52, 0.53, 0.56), roughness=0.84)
    m_flower = make_mat("Mat_Flower", (0.96, 0.42, 0.58), roughness=0.55)
    m_cloud = make_mat("Mat_Cloud", (0.97, 0.98, 1.0), roughness=0.88)

    m_cream = make_mat("Mat_HouseCream", (0.94, 0.90, 0.82), roughness=0.72)
    m_trim = make_mat("Mat_WhiteTrim", (0.97, 0.97, 0.98), roughness=0.55)
    m_blue = make_mat("Mat_HouseBlue", (0.48, 0.66, 0.84), roughness=0.68)
    m_roof_r = make_mat("Mat_RoofRed", (0.68, 0.24, 0.20), roughness=0.66)
    m_roof_b = make_mat("Mat_RoofSlate", (0.24, 0.30, 0.42), roughness=0.66)
    m_wood = make_mat("Mat_Wood", (0.50, 0.30, 0.16), roughness=0.70)
    m_knob = make_mat("Mat_Brass", (0.90, 0.72, 0.24), roughness=0.28, metallic=0.8)
    m_win = make_mat("Mat_WindowGlass", (0.58, 0.82, 0.98), roughness=0.14, specular=0.6, emission=0.25)
    m_carglass = make_mat("Mat_CarGlass", (0.16, 0.24, 0.34), roughness=0.12, specular=0.7)
    m_metal = make_mat("Mat_DarkMetal", (0.18, 0.20, 0.24), roughness=0.4, metallic=0.6)
    m_silver = make_mat("Mat_Silver", (0.78, 0.80, 0.84), roughness=0.28, metallic=0.7)
    m_lamp = make_mat("Mat_LampGlow", (1.0, 0.90, 0.62), emission=7.0)
    m_tail = make_mat("Mat_TailLight", (0.96, 0.14, 0.12), emission=3.5)
    m_car = make_mat("Mat_CarPaint", (0.86, 0.22, 0.20), roughness=0.28, specular=0.5)
    m_tire = make_mat("Mat_Tire", (0.10, 0.10, 0.12), roughness=0.85)
    m_sofa = make_mat("Mat_Sofa", (0.28, 0.48, 0.72), roughness=0.78)

    def add_framed_window(prefix, loc, w=1.6, h=1.6):
        x, y, z = loc
        return [
            add_beveled_box(f"{prefix}_fr", (w + 0.24, 0.22, h + 0.24), (x, y, z), m_trim, 0.03, 2),
            add_beveled_box(f"{prefix}_gl", (w - 0.04, 0.26, h - 0.04), (x, y - 0.02, z), m_win, 0.02, 2),
            add_beveled_box(f"{prefix}_mv", (0.10, 0.30, h), (x, y - 0.03, z), m_trim, 0.01, 1),
            add_beveled_box(f"{prefix}_mh", (w, 0.30, 0.10), (x, y - 0.03, z), m_trim, 0.01, 1),
            add_beveled_box(f"{prefix}_sl", (w + 0.36, 0.36, 0.14), (x, y - 0.08, z - h * 0.5 - 0.08), m_trim, 0.02, 2),
        ]

    def add_framed_door(prefix, loc, w=1.65, h=3.05):
        x, y, z = loc
        return [
            add_beveled_box(f"{prefix}_fr", (w + 0.26, 0.24, h + 0.14), (x, y, z + 0.07), m_trim, 0.03, 2),
            add_beveled_box(f"{prefix}_dr", (w, 0.28, h), (x, y - 0.02, z), m_wood, 0.04, 2),
            add_beveled_box(f"{prefix}_kb", (0.16, 0.16, 0.16), (x + w * 0.32, y - 0.18, z - 0.05), m_knob, 0.05, 2),
        ]

    # --- NATURE ---
    # 1. env_tree_oak (origin at base Z=0)
    parts = [add_beveled_box("tr_trunk", (1.0, 1.0, 4.6), (0, 0, 2.3), m_bark, 0.18, 3)]
    for dx, dy, dz, r in ((0, 0, 5.6, 2.2), (-1.4, 0.5, 4.9, 1.5), (1.4, -0.4, 5.0, 1.6), (0.2, 1.2, 5.2, 1.4), (-0.4, -1.2, 4.8, 1.4)):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=r, location=(dx, dy, dz))
        sp = bpy.context.active_object
        sp.data.materials.append(m_leaf_a)
        parts.append(sp)
    join_objects(parts, "env_tree_oak", col_nat).location = (0, 0, 0)

    # 2. env_tree_pine
    parts = [add_beveled_box("pn_trunk", (0.8, 0.8, 2.4), (0, 0, 1.2), m_bark, 0.12, 2)]
    for dz, r1, h in ((3.2, 2.3, 3.0), (5.0, 1.8, 2.6), (6.6, 1.2, 2.2)):
        bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=r1, radius2=0.1, depth=h, location=(0, 0, dz))
        cn = bpy.context.active_object
        cn.data.materials.append(m_leaf_b)
        parts.append(cn)
    join_objects(parts, "env_tree_pine", col_nat).location = (7, 0, 0)

    # 3. env_bush
    parts = []
    for dx, dy, dz, r in ((0, 0, 0.8, 0.95), (-0.75, 0.2, 0.65, 0.72), (0.75, -0.15, 0.65, 0.75)):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=r, location=(dx, dy, dz))
        sp = bpy.context.active_object
        sp.data.materials.append(m_leaf_a)
        parts.append(sp)
    join_objects(parts, "env_bush", col_nat).location = (13, 0, 0)

    # 4. env_rock_cluster
    parts = []
    for dx, dy, dz, sx, sy, sz in ((0, 0, 0.65, 1.5, 1.2, 0.9), (1.1, 0.3, 0.42, 0.9, 0.8, 0.6), (-0.9, -0.4, 0.35, 0.75, 0.7, 0.5)):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=1.0, location=(dx, dy, dz))
        rk = bpy.context.active_object
        rk.scale = (sx, sy, sz)
        bpy.ops.object.transform_apply(scale=True)
        rk.data.materials.append(m_rock)
        parts.append(rk)
    join_objects(parts, "env_rock_cluster", col_nat).location = (18, 0, 0)

    # 5. env_flower_patch
    parts = [add_beveled_box("fl_base", (1.6, 1.6, 0.16), (0, 0, 0.08), m_leaf_a, 0.06, 2)]
    for fx, fy in ((-0.45, -0.35), (0.4, -0.4), (0.0, 0.1), (-0.35, 0.45), (0.45, 0.35)):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.18, location=(fx, fy, 0.30))
        fl = bpy.context.active_object
        fl.data.materials.append(m_flower)
        parts.append(fl)
    join_objects(parts, "env_flower_patch", col_nat).location = (23, 0, 0)

    # 6. env_cloud
    parts = []
    for dx, dy, dz, r in ((0, 0, 0.2, 1.4), (-1.4, 0, -0.1, 1.05), (1.4, 0.1, -0.1, 1.1), (0.5, 0.4, 0.5, 0.95)):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=(dx, dy, dz))
        cl = bpy.context.active_object
        cl.data.materials.append(m_cloud)
        parts.append(cl)
    join_objects(parts, "env_cloud", col_nat).location = (28, 0, 6)

    # --- HOMES & TOWN BUILDINGS ---
    # 7. env_house_small (8x7 base, pitched roof, chimney, framed door & windows)
    parts = [
        add_beveled_box("hs_body", (8.0, 7.0, 5.2), (0, 0, 2.6), m_cream, 0.12, 3),
        add_beveled_box("hs_step", (2.2, 0.9, 0.26), (0, -3.85, 0.13), m_rock, 0.04, 2),
        add_beveled_box("hs_chim", (1.0, 1.0, 2.6), (2.4, 1.2, 6.8), m_roof_r, 0.06, 2),
    ]
    parts += add_framed_door("hs_door", (0, -3.52, 1.55), 1.6, 3.0)
    parts += add_framed_window("hs_wl", (-2.3, -3.52, 2.8), 1.5, 1.5)
    parts += add_framed_window("hs_wr", (2.3, -3.52, 2.8), 1.5, 1.5)
    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=6.3, radius2=0.1, depth=3.4, location=(0, 0, 6.9), rotation=(0, 0, math.radians(45)))
    roof = bpy.context.active_object
    roof.data.materials.append(m_roof_r)
    parts.append(roof)
    join_objects(parts, "env_house_small", col_bld).location = (0, 14, 0)

    # 8. env_house_two_story (cornice trim + framed windows + awning)
    parts = [
        add_beveled_box("h2_body", (9.2, 7.8, 9.0), (0, 0, 4.5), m_blue, 0.12, 3),
        add_beveled_box("h2_band", (9.5, 8.1, 0.34), (0, 0, 4.75), m_trim, 0.05, 2),
        add_beveled_box("h2_roof", (10.0, 8.6, 1.2), (0, 0, 9.5), m_roof_b, 0.15, 3),
        add_beveled_box("h2_porch", (2.6, 1.1, 0.28), (0, -4.4, 3.45), m_roof_b, 0.05, 2),
    ]
    parts += add_framed_door("h2_door", (0, -3.92, 1.55), 1.75, 3.1)
    for wz in (2.7, 6.7):
        for wx in (-2.7, 2.7):
            parts += add_framed_window(f"h2_w_{wx}_{wz}", (wx, -3.92, wz), 1.55, 1.65)
    parts += add_framed_window("h2_w_mid", (0, -3.92, 6.7), 1.55, 1.65)
    join_objects(parts, "env_house_two_story", col_bld).location = (12, 14, 0)

    # 9. env_shopfront (town store with awning + framed display window + sign)
    parts = [
        add_beveled_box("sh_body", (8.6, 7.2, 6.4), (0, 0, 3.2), m_cream, 0.12, 3),
        add_beveled_box("sh_trim", (8.9, 7.5, 0.35), (0, 0, 6.45), m_roof_b, 0.05, 2),
        add_beveled_box("sh_awning", (8.8, 2.0, 0.42), (0, -4.4, 3.9), m_roof_r, 0.08, 2, rot=(math.radians(16), 0, 0)),
        add_beveled_box("sh_sign", (5.8, 0.30, 1.35), (0, -3.72, 5.35), m_roof_b, 0.06, 2),
        add_beveled_box("sh_sign_in", (5.2, 0.34, 0.88), (0, -3.74, 5.35), m_trim, 0.04, 2),
    ]
    parts += add_framed_window("sh_win", (-1.4, -3.62, 2.0), 4.0, 2.2)
    parts += add_framed_door("sh_door", (2.4, -3.62, 1.55), 1.7, 3.1)
    join_objects(parts, "env_shopfront", col_bld).location = (24, 14, 0)

    # --- TOWN PROPS, VEHICLE & FURNITURE ---
    # 10. env_streetlamp
    parts = [
        add_beveled_box("sl_base", (0.65, 0.65, 0.5), (0, 0, 0.25), m_metal, 0.06, 2),
        add_beveled_box("sl_pole", (0.24, 0.24, 6.2), (0, 0, 3.3), m_metal, 0.04, 2),
        add_beveled_box("sl_arm", (0.20, 1.2, 0.20), (0, -0.55, 6.3), m_metal, 0.04, 2),
        add_beveled_box("sl_bulb", (0.55, 0.55, 0.65), (0, -1.05, 5.9), m_lamp, 0.08, 2),
    ]
    join_objects(parts, "env_streetlamp", col_prp).location = (0, -10, 0)

    # 11. env_bench
    parts = [
        add_beveled_box("bn_seat", (3.2, 1.1, 0.20), (0, 0, 0.95), m_wood, 0.04, 2),
        add_beveled_box("bn_back", (3.2, 0.18, 0.95), (0, 0.48, 1.55), m_wood, 0.04, 2),
        add_beveled_box("bn_leg_l", (0.22, 1.0, 0.95), (-1.35, 0, 0.48), m_metal, 0.03, 2),
        add_beveled_box("bn_leg_r", (0.22, 1.0, 0.95), (1.35, 0, 0.48), m_metal, 0.03, 2),
    ]
    join_objects(parts, "env_bench", col_prp).location = (5, -10, 0)

    # 12. env_fence
    parts = [add_beveled_box("fn_rail1", (4.0, 0.14, 0.18), (0, 0, 1.35), m_cream, 0.02, 2),
             add_beveled_box("fn_rail2", (4.0, 0.14, 0.18), (0, 0, 0.55), m_cream, 0.02, 2)]
    for x in (-1.6, -0.8, 0.0, 0.8, 1.6):
        parts.append(add_beveled_box(f"fn_p_{x}", (0.26, 0.16, 1.85), (x, 0, 0.92), m_cream, 0.04, 2))
    join_objects(parts, "env_fence", col_prp).location = (11, -10, 0)

    # 13. env_car (stylized beveled compact car with tinted glass, bumpers, taillights & hubcaps)
    parts = [
        add_beveled_box("car_body", (3.2, 6.2, 1.38), (0, 0, 1.15), m_car, 0.20, 3),
        add_beveled_box("car_cab", (2.75, 3.15, 1.22), (0, 0.25, 2.32), m_car, 0.20, 3),
        add_beveled_box("car_win_fb", (2.35, 3.24, 0.84), (0, 0.25, 2.34), m_carglass, 0.08, 2),
        add_beveled_box("car_win_lr", (2.84, 2.55, 0.82), (0, 0.25, 2.34), m_carglass, 0.08, 2),
        add_beveled_box("car_bump_f", (3.32, 0.30, 0.34), (0, -3.14, 0.68), m_silver, 0.06, 2),
        add_beveled_box("car_bump_r", (3.32, 0.30, 0.34), (0, 3.14, 0.68), m_silver, 0.06, 2),
        add_beveled_box("car_grill", (1.20, 0.16, 0.36), (0, -3.12, 1.18), m_metal, 0.04, 2),
        add_beveled_box("car_hl_l", (0.55, 0.18, 0.36), (-1.05, -3.12, 1.25), m_lamp, 0.04, 2),
        add_beveled_box("car_hl_r", (0.55, 0.18, 0.36), (1.05, -3.12, 1.25), m_lamp, 0.04, 2),
        add_beveled_box("car_tl_l", (0.55, 0.18, 0.32), (-1.05, 3.12, 1.25), m_tail, 0.04, 2),
        add_beveled_box("car_tl_r", (0.55, 0.18, 0.32), (1.05, 3.12, 1.25), m_tail, 0.04, 2),
    ]
    for wx in (-1.56, 1.56):
        for wy in (-1.85, 1.85):
            bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.64, depth=0.44, location=(wx, wy, 0.64), rotation=(0, math.radians(90), 0))
            wh = bpy.context.active_object
            wh.data.materials.append(m_tire)
            parts.append(wh)
            bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.34, depth=0.48, location=(wx, wy, 0.64), rotation=(0, math.radians(90), 0))
            hub = bpy.context.active_object
            hub.data.materials.append(m_silver)
            parts.append(hub)
    join_objects(parts, "env_car", col_prp).location = (18, -10, 0)

    # 14. env_table, env_chair, env_sofa
    t_parts = [add_beveled_box("tb_top", (3.2, 2.0, 0.22), (0, 0, 1.65), m_wood, 0.05, 2)]
    for lx in (-1.35, 1.35):
        for ly in (-0.78, 0.78):
            t_parts.append(add_beveled_box("tb_leg", (0.20, 0.20, 1.6), (lx, ly, 0.8), m_wood, 0.03, 2))
    join_objects(t_parts, "env_table", col_prp).location = (25, -10, 0)

    s_parts = [
        add_beveled_box("sf_base", (4.2, 1.9, 0.85), (0, 0, 0.45), m_sofa, 0.14, 3),
        add_beveled_box("sf_back", (4.2, 0.55, 1.35), (0, 0.72, 1.35), m_sofa, 0.14, 3),
        add_beveled_box("sf_arm_l", (0.55, 1.9, 1.25), (-1.95, 0, 0.85), m_sofa, 0.14, 3),
        add_beveled_box("sf_arm_r", (0.55, 1.9, 1.25), (1.95, 0, 0.85), m_sofa, 0.14, 3),
    ]
    join_objects(s_parts, "env_sofa", col_prp).location = (31, -10, 0)

    # 15. env_chair (matches env_table)
    ch_parts = [
        add_beveled_box("ch_seat", (1.2, 1.2, 0.16), (0, 0, 0.95), m_wood, 0.04, 2),
        add_beveled_box("ch_back", (1.2, 0.16, 1.15), (0, 0.52, 1.58), m_wood, 0.04, 2),
    ]
    for lx in (-0.48, 0.48):
        for ly in (-0.48, 0.48):
            ch_parts.append(add_beveled_box("ch_leg", (0.14, 0.14, 0.95), (lx, ly, 0.48), m_wood, 0.02, 2))
    join_objects(ch_parts, "env_chair", col_prp).location = (36, -10, 0)

    # 16. env_desk_pc (office/bedroom desk with glowing monitor & keyboard)
    m_screen = make_mat("Mat_ScreenGlow", (0.36, 0.72, 1.0), roughness=0.15, emission=2.2)
    dk_parts = [
        add_beveled_box("dk_top", (3.4, 1.7, 0.18), (0, 0, 1.65), m_wood, 0.04, 2),
        add_beveled_box("dk_leg_l", (0.18, 1.55, 1.6), (-1.52, 0, 0.8), m_metal, 0.03, 2),
        add_beveled_box("dk_leg_r", (0.18, 1.55, 1.6), (1.52, 0, 0.8), m_metal, 0.03, 2),
        add_beveled_box("dk_mon_st", (0.28, 0.28, 0.45), (0, 0.35, 1.95), m_metal, 0.03, 2),
        add_beveled_box("dk_mon_fr", (1.85, 0.14, 1.12), (0, 0.35, 2.55), m_metal, 0.04, 2),
        add_beveled_box("dk_mon_sc", (1.68, 0.16, 0.96), (0, 0.32, 2.55), m_screen, 0.02, 2),
        add_beveled_box("dk_kb", (1.05, 0.38, 0.08), (0, -0.25, 1.78), m_metal, 0.02, 2),
    ]
    join_objects(dk_parts, "env_desk_pc", col_prp).location = (42, -10, 0)

    # 17. env_tv_stand (living room console + flatscreen TV)
    tv_parts = [
        add_beveled_box("tv_cab", (4.2, 1.2, 1.1), (0, 0, 0.55), m_wood, 0.06, 2),
        add_beveled_box("tv_st", (0.65, 0.35, 0.35), (0, 0.1, 1.25), m_metal, 0.03, 2),
        add_beveled_box("tv_fr", (3.5, 0.18, 2.05), (0, 0.1, 2.35), m_metal, 0.05, 2),
        add_beveled_box("tv_sc", (3.25, 0.20, 1.82), (0, 0.06, 2.35), m_screen, 0.02, 2),
    ]
    join_objects(tv_parts, "env_tv_stand", col_prp).location = (48, -10, 0)

    # 18. env_mailbox (street prop)
    mb_parts = [
        add_beveled_box("mb_post", (0.24, 0.24, 2.2), (0, 0, 1.1), m_wood, 0.03, 2),
        add_beveled_box("mb_box", (0.65, 1.15, 0.62), (0, 0, 2.35), m_blue, 0.12, 3),
        add_beveled_box("mb_flag", (0.08, 0.28, 0.42), (0.36, -0.15, 2.52), m_car, 0.02, 2),
    ]
    join_objects(mb_parts, "env_mailbox", col_prp).location = (54, -10, 0)

    # 19. env_trashcan (street prop)
    tc_parts = [
        add_beveled_box("tc_body", (1.05, 1.05, 1.65), (0, 0, 0.82), m_metal, 0.12, 3),
        add_beveled_box("tc_lid", (1.18, 1.18, 0.22), (0, 0, 1.72), m_silver, 0.08, 2),
    ]
    join_objects(tc_parts, "env_trashcan", col_prp).location = (58, -10, 0)

    # 20. env_dog (stylized cute beveled R6 pet dog)
    m_fur = make_mat("Mat_DogFur", (0.82, 0.56, 0.28), roughness=0.72)
    m_ear = make_mat("Mat_DogEar", (0.48, 0.28, 0.14), roughness=0.74)
    m_collar = make_mat("Mat_DogCollar", (0.86, 0.18, 0.18), roughness=0.45)
    dg_parts = [
        add_beveled_box("dg_body", (0.95, 1.65, 0.82), (0, 0, 0.88), m_fur, 0.14, 3),
        add_beveled_box("dg_head", (0.88, 0.86, 0.82), (0, -0.95, 1.38), m_fur, 0.16, 3),
        add_beveled_box("dg_snout", (0.46, 0.40, 0.34), (0, -1.42, 1.24), m_cream, 0.08, 2),
        add_beveled_box("dg_nose", (0.18, 0.14, 0.12), (0, -1.62, 1.34), m_tire, 0.04, 2),
        add_beveled_box("dg_eye_l", (0.12, 0.10, 0.14), (-0.22, -1.36, 1.52), m_tire, 0.03, 2),
        add_beveled_box("dg_eye_r", (0.12, 0.10, 0.14), (0.22, -1.36, 1.52), m_tire, 0.03, 2),
        add_beveled_box("dg_ear_l", (0.22, 0.32, 0.52), (-0.48, -0.92, 1.48), m_ear, 0.06, 2, rot=(0, math.radians(14), 0)),
        add_beveled_box("dg_ear_r", (0.22, 0.32, 0.52), (0.48, -0.92, 1.48), m_ear, 0.06, 2, rot=(0, math.radians(-14), 0)),
        add_beveled_box("dg_collar", (0.94, 0.24, 0.20), (0, -0.62, 1.10), m_collar, 0.05, 2),
        add_beveled_box("dg_tail", (0.20, 0.58, 0.20), (0, 0.96, 1.26), m_fur, 0.06, 2, rot=(math.radians(38), 0, 0)),
    ]
    for lx in (-0.30, 0.30):
        for ly in (-0.52, 0.52):
            dg_parts.append(add_beveled_box("dg_leg", (0.26, 0.26, 0.62), (lx, ly, 0.31), m_fur, 0.06, 2))
    join_objects(dg_parts, "env_dog", col_prp).location = (63, -10, 0)

    bpy.ops.wm.save_as_mainfile(filepath=str(OUT_DIR / "world.blend"))
    print("Saved ->", OUT_DIR / "world.blend")


def build_vfx_blend():
    scene = reset_scene()
    col_vfx = bpy.data.collections.new("VFXLibrary")
    scene.collection.children.link(col_vfx)

    m_core = make_mat("Mat_FireCore", (1.0, 0.94, 0.65), emission=12.0)
    m_outer = make_mat("Mat_FireOuter", (1.0, 0.34, 0.05), emission=5.0)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.8, location=(0, 0, 1.5))
    fb_core = bpy.context.active_object
    fb_core.name = "vfx_fireball_core"
    bpy.ops.object.shade_smooth()
    fb_core.data.materials.append(m_core)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=1.05, location=(0, 0.15, 1.5))
    fb_out = bpy.context.active_object
    fb_out.name = "vfx_fireball"
    fb_out.scale = (1.0, 1.25, 1.0)
    bpy.ops.object.transform_apply(scale=True)
    bpy.ops.object.shade_smooth()
    fb_out.data.materials.append(m_outer)
    fb_core.parent = fb_out
    for o in (fb_core, fb_out):
        link_to_col(o, col_vfx)
    fb_out.asset_mark()

    m_heal = make_mat("Mat_HealGlow", (0.2, 1.0, 0.58), emission=9.0)
    bpy.ops.mesh.primitive_torus_add(major_radius=1.45, minor_radius=0.07, location=(4, 0, 2.5))
    ring = bpy.context.active_object
    ring.name = "vfx_heal_ring"
    bpy.ops.object.shade_smooth()
    ring.data.materials.append(m_heal)
    link_to_col(ring, col_vfx)
    ring.asset_mark()

    m_smoke = make_mat("Mat_ToonSmoke", (0.92, 0.90, 0.87), roughness=0.85)
    puffs = []
    for dx, dy, dz, r in [(0, 0, 0, 0.55), (0.42, 0.12, 0.18, 0.42), (-0.38, -0.10, 0.22, 0.38), (0.12, -0.32, -0.15, 0.36)]:
        bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=(8 + dx, dy, 1.0 + dz))
        p = bpy.context.active_object
        p.data.materials.append(m_smoke)
        puffs.append(p)
    join_objects(puffs, "vfx_smoke_puff", col_vfx)

    m_bolt = make_mat("Mat_Lightning", (0.45, 0.85, 1.0), emission=14.0)
    prof = make_ribbon_profile("BoltProfile")
    bolt = add_ribbon_strand(
        "vfx_lightning",
        [(12, 0, 0), (12.35, 0, 0.9), (11.75, 0, 1.7), (12.45, 0, 2.6), (11.9, 0, 3.6)],
        [0.5, 0.7, 0.6, 0.5, 0.2],
        0,
        prof,
        m_bolt,
        col_vfx,
    )
    join_objects([bolt], "vfx_lightning", col_vfx)
    bpy.data.objects.remove(prof, do_unlink=True)

    m_stone = make_mat("Mat_Stone", (0.72, 0.70, 0.65), roughness=0.78)
    add_beveled_box("prop_statue", (3.2, 1.8, 6.4), (-6, 0, 3.2), m_stone, 0.12, 3, col_vfx).asset_mark()
    m_blade = make_mat("Mat_Blade", (0.82, 0.85, 0.90), roughness=0.22, metallic=0.85)
    add_beveled_box("prop_sword", (0.16, 0.06, 2.4), (-10, 0, 1.2), m_blade, 0.02, 2, col_vfx).asset_mark()
    m_bed = make_mat("Mat_Bed", (0.94, 0.95, 0.97), roughness=0.7)
    add_beveled_box("prop_bed", (2.4, 4.4, 1.1), (-14, 0, 0.55), m_bed, 0.08, 3, col_vfx).asset_mark()
    m_sign = make_mat("Mat_SignBoard", (0.16, 0.18, 0.24), roughness=0.5)
    add_beveled_box("prop_sign", (3.6, 0.25, 1.8), (-18, 0, 3.5), m_sign, 0.04, 2, col_vfx).asset_mark()

    bpy.ops.wm.save_as_mainfile(filepath=str(OUT_DIR / "vfx.blend"))
    print("Saved ->", OUT_DIR / "vfx.blend")


def build_sets_blend():
    scene = reset_scene()

    m_floor = make_mat("Mat_TileFloor", (0.76, 0.72, 0.64), roughness=0.72)
    m_grass = make_mat("Mat_Grass", (0.34, 0.64, 0.30), roughness=0.82)
    m_wall = make_mat("Mat_StoneWall", (0.84, 0.81, 0.75), roughness=0.78)
    m_pillar = make_mat("Mat_MarblePillar", (0.90, 0.88, 0.84), roughness=0.52)
    m_banner = make_mat("Mat_RoyalBanner", (0.12, 0.24, 0.62), roughness=0.65)
    m_gold = make_mat("Mat_GoldTrim", (0.84, 0.64, 0.20), roughness=0.35, metallic=0.75)
    m_road = make_mat("Mat_Asphalt", (0.20, 0.21, 0.24), roughness=0.82)
    m_sidewalk = make_mat("Mat_Sidewalk", (0.72, 0.72, 0.70), roughness=0.75)
    m_shop_a = make_mat("Mat_ShopBlue", (0.28, 0.50, 0.74), roughness=0.58)
    m_shop_b = make_mat("Mat_ShopWarm", (0.82, 0.56, 0.34), roughness=0.58)
    m_crowd_dark = make_mat("Mat_CrowdDark", (0.16, 0.16, 0.22), roughness=0.7)
    m_crowd_skin = make_mat("Mat_CrowdSkin", (0.92, 0.78, 0.66), roughness=0.75)
    crowd_hair_mats = [
        make_mat("Mat_CrowdHair0", (0.22, 0.14, 0.10)),
        make_mat("Mat_CrowdHair1", (0.88, 0.45, 0.68)),
        make_mat("Mat_CrowdHair2", (0.86, 0.72, 0.34)),
        make_mat("Mat_CrowdHair3", (0.28, 0.54, 0.88)),
    ]

    # Set 1: set_arena
    col_arena = bpy.data.collections.new("set_arena")
    scene.collection.children.link(col_arena)
    add_beveled_box("arena_floor", (36, 36, 0.5), (0, 0, -0.25), m_floor, 0.04, 2, col_arena)
    add_beveled_box("arena_wall_n", (36, 1.2, 11), (0, 18, 5.5), m_wall, 0.06, 2, col_arena)
    for x in (-12, -6, 0, 6, 12):
        add_beveled_box(f"arena_pillar_{x}", (1.5, 1.5, 11.5), (x, 16.8, 5.75), m_pillar, 0.1, 3, col_arena)
    for tier in range(3):
        by = 10.5 + tier * 2.2
        bz = 0.6 + tier * 1.2
        add_beveled_box(f"arena_bleacher_{tier}", (28, 2.2, 1.2), (0, by, bz), m_wall, 0.05, 2, col_arena)
        for ci, cx in enumerate(range(-10, 11, 3)):
            ox = cx + (tier % 2) * 1.1
            add_beveled_box(f"crowd_t{tier}_{ci}_body", (1.6, 0.9, 1.8), (ox, by, bz + 1.5), m_crowd_dark, 0.08, 2, col_arena)
            add_r6_head(f"crowd_t{tier}_{ci}_head", (ox, by, bz + 2.9), m_crowd_skin, col_arena)
            add_beveled_box(f"crowd_t{tier}_{ci}_hair", (1.35, 1.30, 0.72), (ox, by + 0.08, bz + 3.35), crowd_hair_mats[(ci + tier) % len(crowd_hair_mats)], 0.25, 3, col_arena)
    for x in (-9, -3, 3, 9):
        add_beveled_box(f"arena_banner_{x}", (2.2, 0.15, 5.5), (x, 16.2, 7.6), m_banner, 0.02, 2, col_arena)
        add_beveled_box(f"arena_trim_{x}", (2.3, 0.18, 0.22), (x, 16.15, 4.9), m_gold, 0.02, 2, col_arena)
    col_arena.asset_mark()

    # Set 2: set_great_hall
    col_hall = bpy.data.collections.new("set_great_hall")
    scene.collection.children.link(col_hall)
    add_beveled_box("hall_floor", (28, 42, 0.5), (0, 0, -0.25), m_floor, 0.04, 2, col_hall)
    add_beveled_box("hall_back", (28, 1.2, 16), (0, 20, 8), m_wall, 0.06, 2, col_hall)
    add_beveled_box("hall_door", (6.5, 0.4, 9.0), (0, 19.2, 4.5), m_gold, 0.08, 2, col_hall)
    for x in (-7.5, 7.5):
        add_beveled_box(f"hall_banner_{x}", (2.4, 0.15, 7.5), (x, 19.2, 8.2), m_banner, 0.02, 2, col_hall)
    for x in (-10, 10):
        for y in (-8, 0, 8, 16):
            add_beveled_box(f"hall_col_{x}_{y}", (1.6, 1.6, 15.5), (x, y, 7.75), m_pillar, 0.1, 3, col_hall)
    col_hall.asset_mark()

    # Set 3: set_infirmary
    col_inf = bpy.data.collections.new("set_infirmary")
    scene.collection.children.link(col_inf)
    add_beveled_box("inf_floor", (18, 16, 0.5), (0, 0, -0.25), m_floor, 0.04, 2, col_inf)
    add_beveled_box("inf_back", (18, 0.8, 9), (0, 8, 4.5), m_wall, 0.05, 2, col_inf)
    add_beveled_box("inf_left", (0.8, 16, 9), (-9, 0, 4.5), m_wall, 0.05, 2, col_inf)
    add_beveled_box("inf_right", (0.8, 16, 9), (9, 0, 4.5), m_wall, 0.05, 2, col_inf)
    col_inf.asset_mark()

    # Set 4: set_town_street
    col_town = bpy.data.collections.new("set_town_street")
    scene.collection.children.link(col_town)
    add_beveled_box("town_road", (44, 14, 0.4), (0, 0, -0.2), m_road, 0.02, 2, col_town)
    add_beveled_box("town_sw_n", (44, 6, 0.6), (0, 10, -0.1), m_sidewalk, 0.05, 2, col_town)
    add_beveled_box("town_sw_s", (44, 6, 0.6), (0, -10, -0.1), m_sidewalk, 0.05, 2, col_town)
    for i, x in enumerate((-14, -4, 6, 16)):
        mat = m_shop_a if i % 2 == 0 else m_shop_b
        add_beveled_box(f"town_bldg_{i}", (8.5, 7.0, 9.5 + (i % 2) * 2.5), (x, 16.5, 4.75), mat, 0.1, 2, col_town)
    col_town.asset_mark()

    # Set 5: set_grass_stage (clean sunny lawn + road/sidewalk curbs for world.blend layouts & family lineups)
    col_grass = bpy.data.collections.new("set_grass_stage")
    scene.collection.children.link(col_grass)
    add_beveled_box("grass_ground", (90, 90, 0.5), (0, 0, -0.25), m_grass, 0.04, 2, col_grass)
    add_beveled_box("grass_path", (70, 7.2, 0.54), (0, -2.5, -0.24), m_sidewalk, 0.04, 2, col_grass)
    add_beveled_box("grass_curb_n", (70, 0.36, 0.62), (0, 1.15, -0.22), m_wall, 0.04, 2, col_grass)
    add_beveled_box("grass_curb_s", (70, 0.36, 0.62), (0, -6.15, -0.22), m_wall, 0.04, 2, col_grass)
    col_grass.asset_mark()

    # Set 6: set_living_room (warm home interior with wood floor, cream walls, rug & baseboard)
    m_wood_fl = make_mat("Mat_WoodFloor", (0.62, 0.42, 0.24), roughness=0.62)
    m_cream_w = make_mat("Mat_WarmWall", (0.94, 0.90, 0.82), roughness=0.76)
    m_rug = make_mat("Mat_Rug", (0.76, 0.34, 0.28), roughness=0.88)
    m_win_gl = make_mat("Mat_RoomWindow", (0.66, 0.86, 1.0), roughness=0.14, emission=0.9)
    col_lr = bpy.data.collections.new("set_living_room")
    scene.collection.children.link(col_lr)
    add_beveled_box("lr_floor", (22, 18, 0.5), (0, 0, -0.25), m_wood_fl, 0.04, 2, col_lr)
    add_beveled_box("lr_rug", (10.5, 6.8, 0.08), (0, -0.5, 0.04), m_rug, 0.03, 2, col_lr)
    add_beveled_box("lr_back", (22, 0.8, 10), (0, 8.5, 5.0), m_cream_w, 0.05, 2, col_lr)
    add_beveled_box("lr_left", (0.8, 18, 10), (-11, 0, 5.0), m_cream_w, 0.05, 2, col_lr)
    add_beveled_box("lr_right", (0.8, 18, 10), (11, 0, 5.0), m_cream_w, 0.05, 2, col_lr)
    add_beveled_box("lr_base_b", (22, 0.18, 0.55), (0, 8.05, 0.28), m_pillar, 0.02, 2, col_lr)
    add_beveled_box("lr_win_fr", (5.4, 0.22, 3.8), (0, 8.05, 5.2), m_pillar, 0.04, 2, col_lr)
    add_beveled_box("lr_win_gl", (4.9, 0.26, 3.3), (0, 8.02, 5.2), m_win_gl, 0.02, 2, col_lr)
    add_beveled_box("lr_win_mv", (0.14, 0.30, 3.4), (0, 8.00, 5.2), m_pillar, 0.01, 1, col_lr)
    add_beveled_box("lr_win_mh", (5.0, 0.30, 0.14), (0, 8.00, 5.2), m_pillar, 0.01, 1, col_lr)
    col_lr.asset_mark()

    # Set 7: set_classroom (school / office interior with chalkboard)
    m_chalk = make_mat("Mat_Chalkboard", (0.12, 0.28, 0.18), roughness=0.78)
    col_cl = bpy.data.collections.new("set_classroom")
    scene.collection.children.link(col_cl)
    add_beveled_box("cl_floor", (24, 20, 0.5), (0, 0, -0.25), m_wood_fl, 0.04, 2, col_cl)
    add_beveled_box("cl_back", (24, 0.8, 10), (0, 9.5, 5.0), m_cream_w, 0.05, 2, col_cl)
    add_beveled_box("cl_left", (0.8, 20, 10), (-12, 0, 5.0), m_cream_w, 0.05, 2, col_cl)
    add_beveled_box("cl_right", (0.8, 20, 10), (12, 0, 5.0), m_cream_w, 0.05, 2, col_cl)
    add_beveled_box("cl_board_fr", (9.6, 0.22, 3.8), (0, 9.05, 4.6), m_wood_fl, 0.04, 2, col_cl)
    add_beveled_box("cl_board", (9.1, 0.26, 3.3), (0, 9.02, 4.6), m_chalk, 0.02, 2, col_cl)
    col_cl.asset_mark()

    bpy.ops.wm.save_as_mainfile(filepath=str(OUT_DIR / "sets.blend"))
    print("Saved ->", OUT_DIR / "sets.blend")


def main():
    build_rigs_blend()
    build_world_blend()
    build_vfx_blend()
    build_sets_blend()
    print("All reusable Blender asset packs generated in:", OUT_DIR)


if __name__ == "__main__":
    main()
