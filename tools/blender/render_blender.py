#!/usr/bin/env python3
"""Manifest-driven Blender EEVEE renderer for Boux (9:16 Shorts & 16:9 long-form).

Supports built-in character archetypes (guy, girl, dad, mom, grandpa, grandma, kid, baby),
wearable accessories, drop-in UGC hair meshes, and reusable world.blend props/buildings.

Usage:
  blender --background --python tools/blender/render_blender.py -- --work episodes/00-asset-catalog --stills-only
  blender --background --python tools/blender/render_blender.py -- --work episodes/02-<slug> --aspect 9:16
"""
import argparse, json, math, pathlib, sys
import bpy
from mathutils import Euler, Matrix, Vector

HERE = pathlib.Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))
import animations as anim_lib

ROOT = HERE.parent.parent
ASSETS = ROOT / "assets" / "blender"

# Reusable character archetypes (all share BouxR6 style; override any field in episode.json)
ARCHETYPES = {
    "guy": {
        "scale": [1.0, 1.0, 1.0], "head_scale": 1.0, "hair": "hair_spiky", "eye_color": "dark",
        "accessories": [],
        "colors": {"skin": [0.94, 0.79, 0.67], "hair": [0.22, 0.16, 0.12], "torso": [0.14, 0.16, 0.22], "sleeve": [0.26, 0.44, 0.76], "pants": [0.14, 0.15, 0.20]},
    },
    "girl": {
        "scale": [0.93, 0.93, 0.96], "head_scale": 1.03, "hair": "hair_long_wave", "eye_color": "blue",
        "accessories": ["acc_skirt"],
        "colors": {"skin": [0.96, 0.82, 0.72], "hair": [0.46, 0.26, 0.16], "torso": [0.95, 0.94, 0.96], "sleeve": [0.88, 0.42, 0.58], "pants": [0.16, 0.18, 0.26], "skirt": [0.22, 0.26, 0.48]},
    },
    "dad": {
        "scale": [1.10, 1.08, 1.08], "head_scale": 0.96, "hair": "hair_slick", "eye_color": "dark",
        "accessories": ["acc_tie", "acc_mustache"],
        "colors": {"skin": [0.91, 0.75, 0.62], "hair": [0.20, 0.15, 0.12], "torso": [0.92, 0.94, 0.96], "sleeve": [0.20, 0.26, 0.36], "pants": [0.16, 0.18, 0.24]},
    },
    "mom": {
        "scale": [0.96, 0.96, 1.02], "head_scale": 1.0, "hair": "hair_bun", "eye_color": "green",
        "accessories": ["acc_skirt"],
        "colors": {"skin": [0.95, 0.80, 0.69], "hair": [0.36, 0.20, 0.12], "torso": [0.96, 0.92, 0.86], "sleeve": [0.26, 0.58, 0.52], "pants": [0.18, 0.22, 0.28], "skirt": [0.18, 0.42, 0.40]},
    },
    "grandpa": {
        "scale": [0.96, 0.96, 0.94], "head_scale": 1.02, "hair": "hair_slick", "eye_color": "dark",
        "accessories": ["acc_glasses", "acc_beard", "acc_cane"],
        "colors": {"skin": [0.92, 0.78, 0.68], "hair": [0.82, 0.83, 0.86], "torso": [0.48, 0.36, 0.26], "sleeve": [0.44, 0.32, 0.22], "pants": [0.24, 0.22, 0.20]},
    },
    "grandma": {
        "scale": [0.92, 0.92, 0.90], "head_scale": 1.03, "hair": "hair_bun", "eye_color": "dark",
        "accessories": ["acc_glasses", "acc_skirt"],
        "colors": {"skin": [0.94, 0.80, 0.70], "hair": [0.85, 0.86, 0.89], "torso": [0.86, 0.76, 0.88], "sleeve": [0.64, 0.44, 0.72], "pants": [0.26, 0.22, 0.32], "skirt": [0.44, 0.30, 0.52]},
    },
    "kid": {
        "scale": [0.74, 0.74, 0.72], "head_scale": 1.16, "hair": "hair_swept", "eye_color": "gold",
        "accessories": ["acc_cap", "acc_backpack"],
        "colors": {"skin": [0.95, 0.80, 0.68], "hair": [0.28, 0.18, 0.10], "torso": [0.96, 0.74, 0.20], "sleeve": [0.22, 0.56, 0.86], "pants": [0.18, 0.24, 0.42], "cap": [0.86, 0.24, 0.20]},
    },
    "baby": {
        "scale": [0.48, 0.48, 0.44], "head_scale": 1.40, "hair": "hair_swept", "eye_color": "blue",
        "accessories": ["acc_pacifier"], "hide_lapels": True,
        "colors": {"skin": [0.97, 0.84, 0.75], "hair": [0.58, 0.40, 0.22], "torso": [0.56, 0.84, 0.98], "sleeve": [0.56, 0.84, 0.98], "pants": [0.56, 0.84, 0.98]},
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

POSE_PRESETS = {
    "relaxed":    {"Arm.L": (4, 0, -4),   "Arm.R": (4, 0, 4),    "Head": (0, 0, 0)},
    "idle":       {"Arm.L": (5, 0, -6),   "Arm.R": (5, 0, 6),    "Head": (0, 0, 0)},
    "hero_stand": {"Arm.L": (10, 0, -14), "Arm.R": (-28, 0, 12), "Head": (-4, 0, 4)},
    "walk_a":     {"Arm.L": (28, 0, -6),  "Arm.R": (-28, 0, 6),  "Leg.L": (-26, 0, 0), "Leg.R": (26, 0, 0)},
    "walk_b":     {"Arm.L": (-28, 0, -6), "Arm.R": (28, 0, 6),   "Leg.L": (26, 0, 0),  "Leg.R": (-26, 0, 0)},
    "run_a":      {"Torso": (14, 0, 0),   "Arm.L": (55, 0, -8),  "Arm.R": (-55, 0, 8), "Leg.L": (-48, 0, 0), "Leg.R": (48, 0, 0)},
    "run_b":      {"Torso": (14, 0, 0),   "Arm.L": (-55, 0, -8), "Arm.R": (55, 0, 8),  "Leg.L": (48, 0, 0),  "Leg.R": (-48, 0, 0)},
    "punch":      {"Torso": (12, 0, -25), "Arm.R": (-92, 0, 8),  "Arm.L": (35, 0, -18)},
    "recoil":     {"Torso": (-24, 0, 0),  "Head": (-18, 0, 0),   "Arm.L": (-35, 0, -35), "Arm.R": (-35, 0, 35)},
    "kneel":      {"Torso": (18, 0, 0),   "Head": (24, 0, 0),    "Leg.L": (-75, 0, 0), "Leg.R": (40, 0, 0)},
    "point":      {"Arm.R": (-88, 0, 4),  "Arm.L": (10, 0, -10), "Head": (-4, 0, -8)},
    "shock":      {"Torso": (-10, 0, 0),  "Arm.L": (-65, 0, -32),"Arm.R": (-65, 0, 32)},
    "crossed":    {"Arm.L": (-38, 0, -22), "Arm.R": (-38, 0, 22)},
}


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", required=True, help="Episode directory (e.g. episodes/02-slug)")
    ap.add_argument("--aspect", default=None, choices=["9:16", "16:9"], help="Override aspect ratio")
    ap.add_argument("--scenes", default=None, help="Comma-separated scene IDs to render")
    ap.add_argument("--stills-only", action="store_true", help="Render 1 preview still per scene into stills/")
    ap.add_argument("--samples", type=int, default=24, help="EEVEE samples")
    return ap.parse_args(argv)


def configure_eevee(scene, width, height, fps, samples=24):
    for eng in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
        try:
            scene.render.engine = eng
            break
        except Exception:
            continue
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.render.fps = fps
    scene.render.image_settings.file_format = "JPEG"
    scene.render.image_settings.quality = 92
    if hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = samples
    try:
        scene.view_settings.view_transform = "AgX"
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        scene.view_settings.view_transform = "Filmic"
    if hasattr(scene.render, "compositor_device"):
        try:
            scene.render.compositor_device = "CPU"
        except Exception:
            pass
    if bpy.app.version >= (5, 0, 0):
        nt = bpy.data.node_groups.new("BouxComp", "CompositorNodeTree")
        scene.compositing_node_group = nt
        nt.interface.new_socket(name="Image", in_out="OUTPUT", socket_type="NodeSocketColor")
        rl = nt.nodes.new("CompositorNodeRLayers")
        glare = nt.nodes.new("CompositorNodeGlare")
        for sock, val in (("Type", "Bloom"), ("Quality", "Medium"), ("Threshold", 2.5), ("Size", 0.55), ("Strength", 0.35), ("Mix", -0.5)):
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
        glare.threshold = 2.5
        glare.size = 7
        comp = nt.nodes.new("CompositorNodeComposite")
        nt.links.new(rl.outputs["Image"], glare.inputs["Image"])
        nt.links.new(glare.outputs["Image"], comp.inputs["Image"])


def setup_world_and_sun(scene, mood="day"):
    world = bpy.data.worlds.new("BouxWorld")
    scene.world = world
    if hasattr(world, "use_nodes"):
        world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        if mood == "night":
            bg.inputs["Color"].default_value = (0.02, 0.03, 0.08, 1.0)
            bg.inputs["Strength"].default_value = 0.25
        elif mood == "sunset":
            bg.inputs["Color"].default_value = (0.65, 0.28, 0.14, 1.0)
            bg.inputs["Strength"].default_value = 0.40
        else:
            bg.inputs["Color"].default_value = (0.32, 0.54, 0.88, 1.0)
            bg.inputs["Strength"].default_value = 0.38

    def add_light(name, ltype, energy, color, loc, rot_deg, size=None):
        ldata = bpy.data.lights.new(name, type=ltype)
        ldata.energy = energy
        ldata.color = color
        if size is not None and hasattr(ldata, "size"):
            ldata.size = size
        lobj = bpy.data.objects.new(name, ldata)
        scene.collection.objects.link(lobj)
        lobj.location = loc
        lobj.rotation_euler = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ")
        return lobj

    if mood == "indoor":
        add_light("KeyIndoor", "AREA", 380, (1.0, 0.94, 0.84), (4, -8, 8.5), (52, 0, -24), size=6.0)
        add_light("FillIndoor", "AREA", 160, (0.86, 0.92, 1.0), (-6, -6, 6.5), (60, 0, 35), size=7.0)
    else:
        add_light("KeySun", "SUN", 2.1 if mood != "night" else 0.9, (1.0, 0.95, 0.88), (8, -10, 14), (48, 0, -32))
        add_light("RimLight", "AREA", 120, (0.65, 0.82, 1.0), (-6, 8, 8), (115, 0, 28), size=4.0)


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


def set_bsdf_color(obj, color_rgb, emission=None):
    if not obj or not obj.data or not obj.data.materials:
        return
    mat = obj.data.materials[0].copy()
    obj.data.materials[0] = mat
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        lin = tuple(max(0.0, min(1.0, c)) ** 2.2 for c in color_rgb[:3])
        bsdf.inputs["Base Color"].default_value = (*lin, 1.0)
        if emission is not None and "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = (*lin, 1.0)
            bsdf.inputs["Emission Strength"].default_value = emission


def parent_to_bone(obj, arm, bone_name):
    obj.parent = arm
    obj.parent_type = "BONE"
    obj.parent_bone = bone_name
    b = arm.data.bones[bone_name]
    obj.matrix_parent_inverse = (arm.matrix_world @ b.matrix_local @ Matrix.Translation((0, b.length, 0))).inverted()


def resolve_char_spec(spec: dict) -> dict:
    """Merge archetype defaults with per-character overrides from episode.json."""
    arch_name = spec.get("archetype")
    base = dict(ARCHETYPES.get(arch_name, {})) if arch_name else {}
    merged = {**base, **{k: v for k, v in spec.items() if k != "colors"}}
    merged["colors"] = {**base.get("colors", {}), **spec.get("colors", {})}
    return merged


def spawn_character(char_id: str, raw_spec: dict, scene):
    spec = resolve_char_spec(raw_spec)
    col = append_collection(ASSETS / "rigs.blend", "BouxR6", scene)
    col.name = f"Char_{char_id}"
    arm = next(o for o in col.objects if o.type == "ARMATURE")
    arm.name = f"Rig_{char_id}"

    by_suffix = {o.name.split("_")[-1].split(".")[0]: o for o in col.objects if o.type == "MESH"}
    colors = spec.get("colors", {})
    if "skin" in colors:
        set_bsdf_color(by_suffix.get("Head"), colors["skin"])
    if "torso" in colors:
        set_bsdf_color(by_suffix.get("Torso"), colors["torso"])
    if "sleeve" in colors:
        for part in ("ArmL", "ArmR", "LapelL", "LapelR"):
            set_bsdf_color(by_suffix.get(part), colors["sleeve"])
    if "pants" in colors:
        set_bsdf_color(by_suffix.get("LegL"), colors["pants"])
        set_bsdf_color(by_suffix.get("LegR"), colors["pants"])

    if spec.get("hide_lapels"):
        for lp in ("LapelL", "LapelR"):
            if by_suffix.get(lp):
                by_suffix[lp].hide_render = True
                by_suffix[lp].hide_viewport = True

    for glow_part in ("GlowCuff", "Collar"):
        obj = by_suffix.get(glow_part)
        if obj:
            if "glow_cuff" in colors:
                set_bsdf_color(obj, colors["glow_cuff"], emission=5.5)
            else:
                obj.hide_render = True
                obj.hide_viewport = True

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
            set_bsdf_color(hair, colors["hair"])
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
            set_bsdf_color(acc, colors["hair"])
        elif acc_name == "acc_skirt" and "skirt" in colors:
            set_bsdf_color(acc, colors["skirt"])
        elif acc_name == "acc_cap" and "cap" in colors:
            set_bsdf_color(acc, colors["cap"])
        parent_to_bone(acc, arm, bone_name)

    # Apply archetype body scale & head scale (for kid/baby/dad/grandma variety)
    if "scale" in spec:
        arm.scale = tuple(spec["scale"])
    if "head_scale" in spec and spec["head_scale"] != 1.0:
        hs = float(spec["head_scale"])
        arm.pose.bones["Head"].scale = (hs, hs, hs)

    return arm, by_suffix.get("Face"), spec


def set_face(face_obj, eye_color: str, expr: str, bandage: bool = False):
    if not face_obj or not face_obj.data.materials:
        return
    suffix = "_bandage" if bandage else ""
    img_path = ASSETS / "faces" / f"{eye_color}_{expr}{suffix}.png"
    if not img_path.exists():
        img_path = ASSETS / "faces" / f"dark_{expr}.png"
    if not img_path.exists():
        return
    mat = face_obj.data.materials[0].copy()
    face_obj.data.materials[0] = mat
    tex = mat.node_tree.nodes.get("FaceTexture")
    if tex:
        tex.image = bpy.data.images.load(str(img_path), check_existing=True)


def apply_pose(arm, pose_name: str, frame: int):
    preset = POSE_PRESETS.get(pose_name, POSE_PRESETS["idle"])
    for pb in arm.pose.bones:
        pb.rotation_mode = "XYZ"
        deg = preset.get(pb.name, (0, 0, 0))
        pb.rotation_euler = Euler(tuple(math.radians(a) for a in deg), "XYZ")
        pb.keyframe_insert(data_path="rotation_euler", frame=frame)


def aim_camera(cam, pos, target, lens=45.0, fstop=2.2, frame=1):
    cam.location = Vector(pos)
    direction = Vector(target) - Vector(pos)
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = lens
    cam.data.dof.use_dof = fstop is not None and fstop > 0
    if cam.data.dof.use_dof:
        cam.data.dof.focus_distance = max(0.5, direction.length)
        cam.data.dof.aperture_fstop = fstop
    cam.keyframe_insert(data_path="location", frame=frame)
    cam.keyframe_insert(data_path="rotation_euler", frame=frame)
    cam.data.keyframe_insert(data_path="lens", frame=frame)
    if cam.data.dof.use_dof:
        cam.data.dof.keyframe_insert(data_path="focus_distance", frame=frame)


def render_shot(work: pathlib.Path, cfg: dict, shot: dict, f_start: int, f_end: int, width: int, height: int, fps: int, samples: int, stills_only: bool):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.app.handlers.frame_change_pre.clear()
    scene = bpy.context.scene
    configure_eevee(scene, width, height, fps, samples=samples)
    setup_world_and_sun(scene, mood=shot.get("mood", "day"))

    set_name = shot.get("set", "set_town_street")
    append_collection(ASSETS / "sets.blend", set_name, scene)

    # Spawn reusable world.blend props/buildings/trees/rocks/cars
    for prop in shot.get("props", []):
        src = ASSETS / ("world.blend" if prop["asset"].startswith("env_") else "vfx.blend")
        obj = append_object(src, prop["asset"], scene)
        obj.location = Vector(prop.get("pos", [0, 0, 0]))
        if "yaw" in prop:
            obj.rotation_euler = Euler((0, 0, math.radians(prop["yaw"])), "XYZ")
        if "scale" in prop:
            s = prop["scale"]
            obj.scale = (s, s, s) if isinstance(s, (int, float)) else tuple(s)
        if "color" in prop:
            set_bsdf_color(obj, prop["color"])

    char_defs = cfg.get("blender", {}).get("characters", {})
    face_tracks = []  # [(face_obj, eye_color, bandage, {frame: expr})]
    for idx, c_act in enumerate(shot.get("characters", [])):
        cid = c_act["id"]
        raw_spec = {**char_defs.get(cid, {})}
        if "archetype" in c_act:
            raw_spec["archetype"] = c_act["archetype"]
        arm, face_obj, spec = spawn_character(cid, raw_spec, scene)
        arm.location = Vector(c_act.get("pos", [0, 0, 0]))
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
        set_face(face_obj, eye_color, base_expr, bandage)

        # Standardized animation clip OR static pose / pose-to-pose
        anim_name = c_act.get("anim")
        if anim_name and anim_lib.apply_animation(arm, anim_name, f_start, f_end, speed=float(c_act.get("anim_speed", 1.0))):
            pass
        else:
            apply_pose(arm, c_act.get("pose", "idle"), f_start)
            if "pose_end" in c_act:
                apply_pose(arm, c_act["pose_end"], f_end)

        # Auto lip-sync + natural blinking on multi-frame renders
        is_talking = bool(c_act.get("talking", anim_name in ("talk", "talk_excited", "argue")))
        auto_blink = bool(c_act.get("auto_blink", not stills_only))
        if (is_talking or auto_blink) and face_obj and f_end > f_start:
            tl = anim_lib.build_face_timeline(base_expr, f_start, f_end, talking=is_talking, auto_blink=auto_blink, seed=idx + 1)
            face_tracks.append((face_obj, eye_color, bandage, tl))

    if face_tracks:
        def _update_faces(scn, *_args):
            fr = scn.frame_current
            for fobj, ecol, bnd, tl in face_tracks:
                expr = tl.get(fr)
                if expr:
                    set_face(fobj, ecol, expr, bnd)
        bpy.app.handlers.frame_change_pre.append(_update_faces)

    for vfx in shot.get("vfx", []):
        obj = append_object(ASSETS / "vfx.blend", vfx["asset"], scene)
        obj.location = Vector(vfx.get("pos", [0, 0, 2]))
        if "scale" in vfx:
            s = vfx["scale"]
            obj.scale = (s, s, s) if isinstance(s, (int, float)) else tuple(s)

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
        aim_camera(cam, c1["pos"], c1["look"], c1.get("lens", c0.get("lens", 45)), c1.get("fstop", c0.get("fstop", 2.4)), frame=f_end)

    if stills_only:
        out_dir = work / "stills"
        out_dir.mkdir(exist_ok=True)
        mid = (f_start + f_end) // 2
        scene.frame_set(mid)
        scene.render.filepath = str(out_dir / f"{shot['id']}.jpg")
        bpy.ops.render.render(write_still=True)
    else:
        out_dir = work / "frames"
        out_dir.mkdir(exist_ok=True)
        scene.frame_start = f_start
        scene.frame_end = f_end
        scene.render.filepath = str(out_dir / "######.jpg")
        bpy.ops.render.render(animation=True)


def main():
    args = parse_args()
    work = pathlib.Path(args.work)
    if not work.is_absolute():
        work = (ROOT / work).resolve()
    cfg = json.loads((work / "episode.json").read_text())
    bcfg = cfg.get("blender", {})
    fps = int(cfg.get("fps", 30))
    aspect = args.aspect or bcfg.get("aspect", "9:16")
    width, height = (1920, 1080) if aspect == "16:9" else (1080, 1920)

    wanted = set(args.scenes.split(",")) if args.scenes else None
    shots = bcfg.get("shots", [])
    if not shots:
        raise ValueError(f"No blender.shots defined in {work / 'episode.json'}")

    plan_path = work / "plan.json"
    plan_scenes = {}
    if plan_path.exists():
        plan = json.loads(plan_path.read_text())
        plan_scenes = {str(s["id"]): (math.floor(s["g0"] * fps), math.ceil(s["g1"] * fps)) for s in plan.get("scenes", [])}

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
        render_shot(work, cfg, shot, f0, f1, width, height, fps, args.samples, args.stills_only)
    print("Blender render complete.")


if __name__ == "__main__":
    main()
