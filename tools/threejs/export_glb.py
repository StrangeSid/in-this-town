#!/usr/bin/env python3
"""Headless Blender 5.3.1 -> glTF (.glb) exporter for In This Town v2 assets.

Single source of truth: exports directly from assets/blender/{rigs,sets,world,vfx}.blend
into standalone .glb packs without modifying any existing .blend files.

Usage:
  blender --background --python tools/threejs/export_glb.py -- --out /tmp/itt_threejs_env/glb
"""
from __future__ import annotations

import argparse
import json
import pathlib
import sys
import time

import bpy
from mathutils import Vector

ROOT = pathlib.Path(__file__).resolve().parents[2]
ASSETS = ROOT / "assets" / "blender"

WORLD_PROPS = [
    "env_house_small", "env_house_two_story", "env_shopfront",
    "env_tree_oak", "env_tree_pine", "env_bush",
    "env_mailbox", "env_dog", "env_bench", "env_streetlamp", "env_cloud",
    "env_sofa", "env_table", "env_tv_stand", "env_car",
    "env_fence", "env_flower_patch", "env_rock_cluster",
]

VFX_PROPS = [
    "vfx_fireball", "vfx_heal_ring", "vfx_lightning",
    "vfx_beam", "vfx_impact_burst", "vfx_smoke_puff",
]

SETS = [
    "set_grass_stage",
    "set_living_room",
    "set_arena",
]

HAIRS = [
    "hair_spiky", "hair_swept", "hair_long_wave", "hair_bob",
    "hair_ponytail", "hair_messy", "hair_slick", "hair_bun",
]

ACCESSORIES = [
    "acc_glasses", "acc_mustache", "acc_beard", "acc_cap", "acc_crown",
    "acc_pacifier", "acc_tie", "acc_backpack", "acc_skirt", "acc_cane",
]

# Exact authored sRGB base colors from tools/blender/build_assets.py for procedural materials
# that Blender's glTF exporter otherwise emits as flat white [1,1,1,1].
MATERIAL_SRGB_COLORS = {
    "Mat_RoofRed": (0.62, 0.22, 0.18),
    "Mat_RoofSlate": (0.24, 0.30, 0.42),
    "Mat_Wood": (0.50, 0.30, 0.16),
    "Mat_WoodDark": (0.30, 0.17, 0.09),
    "Mat_StoneFound": (0.50, 0.50, 0.52),
    "Mat_BrickWall": (0.72, 0.36, 0.28),
    "Mat_ShopBrick": (0.74, 0.46, 0.34),
    "Mat_AwningStripe": (0.72, 0.22, 0.20),
    "Mat_SetRoofRed": (0.62, 0.22, 0.18),
    "Mat_SetRoofSlate": (0.24, 0.30, 0.42),
    "Mat_SetFound": (0.50, 0.50, 0.52),
    "Mat_SetWood": (0.50, 0.30, 0.16),
    "Mat_SetWoodDark": (0.30, 0.17, 0.09),
    "Mat_SetAwningStripe": (0.72, 0.22, 0.20),
    "Mat_TileFloor": (0.76, 0.72, 0.64),
    "Mat_StoneWall": (0.84, 0.81, 0.75),
    "Mat_WoodFloor": (0.62, 0.42, 0.24),
    "Mat_Wainscot": (0.74, 0.64, 0.50),
    "Mat_ArenaFloor": (0.44, 0.48, 0.56),
    "Mat_HallFloor": (0.62, 0.58, 0.52),
    "Mat_HallWall": (0.78, 0.74, 0.68),
    "Mat_GrandDoor": (0.32, 0.18, 0.10),
    "Mat_AccWood": (0.42, 0.24, 0.12),
    "Mat_BedWood": (0.44, 0.25, 0.13),
    "Mat_BedWoodDark": (0.28, 0.16, 0.08),
    "Mat_SignWood": (0.44, 0.25, 0.13),
    "Mat_StatueStone": (0.62, 0.62, 0.60),
    "Mat_Bark": (0.37, 0.22, 0.13),
}


def _srgb_to_lin(rgb):
    out = []
    for c in rgb:
        c = max(0.0, min(1.0, float(c)))
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return tuple(out)


def _fix_procedural_materials():
    """Replace linked procedural Base Color chains with exact authored linear colors for glTF export."""
    for mat in bpy.data.materials:
        if mat is None or mat.node_tree is None:
            continue
        base_name = (mat.name or "").split(".")[0]
        if base_name not in MATERIAL_SRGB_COLORS:
            continue
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        if bsdf is None:
            bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf is None:
            continue
        inp = bsdf.inputs.get("Base Color")
        if inp is None:
            continue
        # Keep packed CC0 image texture links untouched; override only procedural / white links
        if inp.is_linked:
            src = inp.links[0].from_node
            has_image = False
            seen = set()
            stack = [src]
            while stack:
                n = stack.pop()
                if n is None or n.name in seen:
                    continue
                seen.add(n.name)
                if n.type == "TEX_IMAGE" and getattr(n, "image", None) is not None:
                    has_image = True
                    break
                for si in n.inputs:
                    if si.is_linked:
                        stack.append(si.links[0].from_node)
            if has_image:
                continue
            for lnk in list(inp.links):
                mat.node_tree.links.remove(lnk)
        lin = _srgb_to_lin(MATERIAL_SRGB_COLORS[base_name])
        inp.default_value = (*lin, 1.0)


def _export_glb(out_path: pathlib.Path) -> int:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_tangents=False,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_extras=True,
        export_cameras=False,
        export_lights=False,
        export_animations=False,
        export_skins=True,
        export_all_influences=False,
        export_def_bones=False,
        use_selection=True,
    )
    return out_path.stat().st_size


def _reset_scene(blend_file: pathlib.Path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    with bpy.data.libraries.load(str(blend_file), link=False) as (data_from, data_to):
        data_to.objects = list(data_from.objects)
        data_to.collections = list(data_from.collections)
        data_to.materials = list(data_from.materials)
        data_to.images = list(data_from.images)
        data_to.meshes = list(data_from.meshes)
        data_to.armatures = list(data_from.armatures)
    # Keep collections unlinked from scene until selectively linked; objects remain accessibile via bpy.data.objects


def _select_only(objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        if o is not None and o.name in bpy.data.objects:
            o.hide_viewport = False
            o.hide_render = False
            o.hide_set(False)
            o.select_set(True)
    if objs:
        bpy.context.view_layer.objects.active = objs[0]


def _ensure_linked(objs):
    col = bpy.context.scene.collection
    for o in objs:
        if o is None:
            continue
        if o.name not in col.objects:
            try:
                col.objects.link(o)
            except Exception:
                pass


def _collect_hierarchy(roots):
    seen = set()
    out = []

    def visit(o):
        if o is None or o.name in seen:
            return
        seen.add(o.name)
        out.append(o)
        for ch in o.children:
            visit(ch)

    for r in roots:
        visit(r)
    return out


def export_rigs(out_dir: pathlib.Path) -> dict:
    """Export BouxR6_Rig + meshes + 8 hairs + 10 accessories."""
    t0 = time.perf_counter()
    _reset_scene(ASSETS / "rigs.blend")
    scene = bpy.context.scene
    col_root = scene.collection

    # Link BouxR6 collection objects (Rig + all BouxR6_* meshes bone-parented to it)
    robux_col = bpy.data.collections.get("BouxR6")
    rig = bpy.data.objects.get("BouxR6_Rig")
    body_objs = []
    if robux_col is not None:
        for o in robux_col.objects:
            col_root.objects.link(o)
            body_objs.append(o)
    if rig is not None and rig not in body_objs:
        col_root.objects.link(rig)
        body_objs.append(rig)

    # Link HairLibrary & AccessoryLibrary meshes, normalized to local origin offset
    hair_objs = []
    for name in HAIRS:
        o = bpy.data.objects.get(name)
        if o is not None:
            col_root.objects.link(o)
            # Mesh data is authored around local origin (head center z=4.62, etc.).
            # Move object to exact character attach point so local mesh space == rest world attach.
            if "bun" in name or "ponytail" in name:
                o.location = (0.0, 0.0, 4.62)
            elif "long_wave" in name or "bob" in name:
                o.location = (0.0, 0.0, 4.62)
            else:
                o.location = (0.0, 0.0, 4.62)
            o.rotation_euler = (0.0, 0.0, 0.0)
            o.scale = (1.0, 1.0, 1.0)
            hair_objs.append(o)

    acc_objs = []
    acc_anchors = {
        "acc_glasses": (0.0, 0.0, 4.62),
        "acc_mustache": (0.0, 0.0, 4.62),
        "acc_beard": (0.0, 0.0, 4.62),
        "acc_cap": (0.0, 0.0, 4.62),
        "acc_crown": (0.0, 0.0, 4.62),
        "acc_pacifier": (0.0, 0.0, 4.62),
        "acc_tie": (0.0, 0.0, 3.00),
        "acc_backpack": (0.0, 0.0, 3.00),
        "acc_skirt": (0.0, 0.0, 2.00),
        "acc_cane": (-1.49, 0.0, 2.00),
    }
    for name in ACCESSORIES:
        o = bpy.data.objects.get(name)
        if o is not None:
            col_root.objects.link(o)
            o.location = acc_anchors.get(name, (0.0, 0.0, 0.0))
            o.rotation_euler = (0.0, 0.0, 0.0)
            o.scale = (1.0, 1.0, 1.0)
            acc_objs.append(o)

    # Store clean metadata on rig custom props for manifest
    _fix_procedural_materials()
    all_objs = body_objs + hair_objs + acc_objs
    bpy.context.view_layer.update()
    _select_only(all_objs)
    size = _export_glb(out_dir / "rigs.glb")
    dt = time.perf_counter() - t0
    print(f"[export] rigs.glb {size:,} bytes in {dt:.2f}s ({len(all_objs)} objects)", flush=True)
    return {"file": "rigs.glb", "bytes": size, "seconds": round(dt, 3), "objects": len(all_objs)}


def export_sets(out_dir: pathlib.Path) -> list[dict]:
    """Export each requested set collection as its own .glb, preserving packed CC0 textures."""
    results = []
    for set_name in SETS:
        t0 = time.perf_counter()
        _reset_scene(ASSETS / "sets.blend")
        col_root = bpy.context.scene.collection
        col = bpy.data.collections.get(set_name)
        if col is None:
            raise KeyError(f"Set collection {set_name!r} not found in sets.blend")
        objs = list(col.all_objects)
        meta_lights = {}
        for o in objs:
            if o.name not in col_root.objects:
                col_root.objects.link(o)
            # Capture light sockets for metadata
            if "light_socket" in o:
                meta_lights[o.name] = {"light_socket": [float(v) for v in o["light_socket"]]}
            if "spotlight_sockets" in o:
                meta_lights[o.name] = {
                    "spotlight_sockets": [[float(v) for v in pt] for pt in o["spotlight_sockets"]]
                }
        bpy.context.view_layer.update()
        _fix_procedural_materials()
        _select_only(objs)
        fname = f"{set_name}.glb"
        size = _export_glb(out_dir / fname)
        dt = time.perf_counter() - t0
        print(f"[export] {fname} {size:,} bytes in {dt:.2f}s ({len(objs)} objects)", flush=True)
        results.append({
            "file": fname, "bytes": size, "seconds": round(dt, 3),
            "objects": len(objs), "light_sockets": meta_lights,
        })
    return results


def export_props(blend_file: pathlib.Path, names: list[str], out_name: str, out_dir: pathlib.Path) -> dict:
    t0 = time.perf_counter()
    _reset_scene(blend_file)
    col_root = bpy.context.scene.collection
    objs = []
    for name in names:
        o = bpy.data.objects.get(name)
        if o is None:
            print(f"[export] WARN missing object {name} in {blend_file.name}", flush=True)
            continue
        col_root.objects.link(o)
        # Keep authored origin (all library props are centered at local origin)
        o.location = (0.0, 0.0, 0.0)
        o.rotation_euler = (0.0, 0.0, 0.0)
        o.scale = (1.0, 1.0, 1.0)
        objs.append(o)
    bpy.context.view_layer.update()
    _fix_procedural_materials()
    _select_only(objs)
    size = _export_glb(out_dir / out_name)
    dt = time.perf_counter() - t0
    print(f"[export] {out_name} {size:,} bytes in {dt:.2f}s ({len(objs)} objects)", flush=True)
    return {"file": out_name, "bytes": size, "seconds": round(dt, 3), "objects": len(objs), "names": names}


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="/tmp/itt_threejs_env/glb")
    args = ap.parse_args(argv)
    out_dir = pathlib.Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)

    t_all = time.perf_counter()
    manifest = {"packs": [], "total_seconds": 0.0, "total_bytes": 0}
    manifest["packs"].append(export_rigs(out_dir))
    manifest["packs"].extend(export_sets(out_dir))
    manifest["packs"].append(export_props(ASSETS / "world.blend", WORLD_PROPS, "world_props.glb", out_dir))
    manifest["packs"].append(export_props(ASSETS / "vfx.blend", VFX_PROPS, "vfx_props.glb", out_dir))
    manifest["total_seconds"] = round(time.perf_counter() - t_all, 3)
    manifest["total_bytes"] = sum(p["bytes"] for p in manifest["packs"])
    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"[export] ALL DONE in {manifest['total_seconds']}s total_bytes={manifest['total_bytes']:,}", flush=True)


if __name__ == "__main__":
    main()
