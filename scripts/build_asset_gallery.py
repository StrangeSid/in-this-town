#!/usr/bin/env python3
"""Build a bulletproof self-contained HTML asset preview gallery (WP7a).

Design guarantees:
- Single self-contained HTML file: every <img> uses a base64 data: URI.
  Zero relative image links, zero file:// URLs, zero sibling-dir assumptions.
- Zero loading="lazy" attributes (all images decode eagerly even in hidden tabs
  and sandboxed webviews/iframes).
- Resized/compressed JPEGs (worksheets max 1400px q80; thumbs max 380x380 q78;
  sets max 560x315 q78; anime faces uniform crop (92,190,932,900) -> 192x192
  q80 on #2A2E36; legacy faces 192x192 q80; overlays 360x640 q82 on dark checker).
- Inline Scale Ruler SVG comparing BouxR6 guy (5.24u bare / 5.60u w/ hair)
  against catalog scale_table targets and optional measured bboxes (--bboxes).
- Click-to-zoom lightbox with copyable episode.json snippet (clipboard + textarea
  fallback for sandboxed iframes).
- Refuses to write inside the in-this-town repo unless --allow-in-repo is passed.

CLI:
  python3 scripts/build_asset_gallery.py \
      --thumbs-dir /path/to/thumbs \
      --sheets-dir /path/to/sheets \
      --bboxes /path/to/bboxes.json \
      --out /path/to/asset-preview-v2/index.html
"""

from __future__ import annotations

import argparse
import base64
import html
import io
import json
import math
import os
import pathlib
import re
import shutil
import subprocess
import sys
import time
from typing import Any, Optional

REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent
DEFAULT_CATALOG = REPO_ROOT / "assets" / "catalog.json"
DEFAULT_OUT = REPO_ROOT.parent / "asset-preview-v2" / "index.html"

# Canonical constants from WP1 (used when catalog.json has not yet been upgraded to v2).
SCALE_CONSTANTS_FALLBACK: dict[str, float] = {
    "NOMINAL_METERS_PER_UNIT": 0.3435,
    "GUY_HEIGHT": 5.24,
    "GUY_HEIGHT_WITH_HAIR": 5.60,
    "GUY_EYE_Z": 4.58,
    "GUY_HIP_Z": 2.00,
    "GUY_SHOULDER_Z": 3.88,
    "GUY_TORSO_W": 2.00,
    "GUY_TORSO_D": 1.00,
    "GUY_HEAD_DIA": 1.28,
    "GUY_HEAD_H": 1.24,
    "GUY_HEAD_CENTER_Z": 4.62,
    "GUY_LEG_LEN": 2.00,
    "GUY_LEG_D": 0.98,
    "SHOE_HEIGHT": 0.36,
    "SEAT_TOP_Z": 1.25,
    "TABLE_TOP_Z": 2.50,
    "TABLE_SLAB_T": 0.15,
    "TABLE_UNDERSIDE_Z": 2.35,
    "DOOR_RES_W": 3.20,
    "DOOR_RES_H": 6.80,
    "DOOR_HALL_W": 7.00,
    "DOOR_HALL_H": 10.00,
}

# Exact target world bounding boxes (X width, Y depth, Z height) in robux_studs.
TARGET_DIMS_FALLBACK: dict[str, tuple[float, float, float]] = {
    "env_house_small": (14.0, 12.0, 13.2),
    "env_house_two_story": (16.5, 13.5, 17.2),
    "env_shopfront": (16.0, 12.5, 10.5),
    "env_car": (5.2, 11.2, 4.3),
    "env_tree_oak": (10.0, 9.5, 14.5),
    "env_tree_pine": (7.2, 7.2, 15.5),
    "env_bush": (3.8, 2.8, 2.5),
    "env_rock_cluster": (4.2, 2.8, 2.2),
    "env_flower_patch": (2.6, 2.6, 0.85),
    "env_cloud": (8.0, 4.5, 3.8),
    "env_streetlamp": (1.1, 2.4, 13.5),
    "env_fence": (5.6, 0.28, 2.8),
    "env_bench": (5.2, 1.7, 2.85),
    "env_mailbox": (0.9, 1.4, 3.3),
    "env_trashcan": (1.5, 1.5, 2.6),
    "env_chair": (2.1, 1.9, 3.4),
    "env_table": (4.6, 2.8, 2.50),
    "env_desk_pc": (4.6, 2.2, 4.1),
    "env_sofa": (7.2, 2.8, 3.3),
    "env_tv_stand": (5.2, 1.5, 4.2),
    "env_dog": (1.4, 3.1, 2.0),
    "vfx_fireball": (2.8, 3.3, 2.8),
    "vfx_heal_ring": (3.2, 3.2, 1.2),
    "vfx_lightning": (0.9, 0.6, 4.2),
    "vfx_smoke_puff": (2.8, 2.2, 2.0),
    "vfx_beam": (1.2, 12.0, 1.2),
    "vfx_impact_burst": (4.6, 0.6, 4.6),
    "prop_statue": (5.2, 4.0, 10.5),
    "prop_sword": (0.95, 0.22, 3.8),
    "prop_bed": (3.8, 6.8, 3.0),
    "prop_sign": (4.6, 0.40, 5.4),
    # Architectural opening from SCALE_CONSTANTS (DOOR_RES_W x 0.4 x DOOR_RES_H)
    "door_res": (3.20, 0.40, 6.80),
}

DEFAULT_EXPRESSIONS = [
    "neutral", "determined", "smile", "smirk", "grin", "angry", "shout",
    "shocked", "worried", "sad", "cry", "wince", "blink", "talk_a", "talk_b",
]

DEFAULT_HAIRS = [
    "hair_spiky", "hair_swept", "hair_long_wave", "hair_bob",
    "hair_ponytail", "hair_messy", "hair_slick", "hair_bun",
]

DEFAULT_ACCESSORIES = [
    "acc_glasses", "acc_mustache", "acc_beard", "acc_cap", "acc_crown",
    "acc_pacifier", "acc_tie", "acc_backpack", "acc_skirt", "acc_cane",
]

DEFAULT_WORLD_PROPS = [
    "env_tree_oak", "env_tree_pine", "env_bush", "env_rock_cluster",
    "env_flower_patch", "env_cloud", "env_house_small", "env_house_two_story",
    "env_shopfront", "env_streetlamp", "env_bench", "env_fence", "env_car",
    "env_table", "env_sofa", "env_chair", "env_desk_pc", "env_tv_stand",
    "env_mailbox", "env_trashcan", "env_dog",
]

DEFAULT_VFX = [
    "vfx_fireball", "vfx_heal_ring", "vfx_lightning", "vfx_smoke_puff",
    "vfx_beam", "vfx_impact_burst",
]

DEFAULT_PROPS = ["prop_statue", "prop_sword", "prop_bed", "prop_sign"]

DEFAULT_SETS = [
    "set_arena", "set_great_hall", "set_infirmary", "set_town_street",
    "set_grass_stage", "set_living_room", "set_classroom",
]

DEFAULT_POSES = [
    "relaxed", "idle", "hero_stand", "walk_a", "walk_b", "run_a", "run_b",
    "punch", "recoil", "kneel", "point", "shock", "crossed",
]

DEFAULT_OVERLAY_ORDER = [
    "speedlines_radial", "speedlines_horiz", "charge_bar", "hit_counter",
    "ranking_card", "price_badge", "chapter_tag", "impact_flash_sample",
]

INDOOR_SETS = {"set_living_room", "set_classroom", "set_infirmary", "set_great_hall"}

# Curated Scale Ruler rows: (asset_key, short_label, category, subtitle)
RULER_SPECS = [
    ("env_chair", "chair", "Furniture", "seat 1.25u"),
    ("env_table", "table", "Furniture", "top 2.50u · under 2.35u"),
    ("env_sofa", "sofa", "Furniture", "7.2w × 3.3h · seat 1.25u"),
    ("env_dog", "dog", "World", "shoulder 1.45u"),
    ("env_fence", "fence", "World", "5.6w × 2.8h"),
    ("prop_bed", "bed", "Prop", "3.8w × 6.8L × 3.0h · mat 1.25u"),
    ("env_bench", "bench", "World", "seat 1.25u"),
    ("env_car", "car", "World", "5.2w × 11.2L × 4.3h"),
    ("door_res", "door_res", "Architecture", "3.2w × 6.8h"),
    ("prop_statue", "statue", "Prop", "10.5u"),
    ("env_shopfront", "shopfront", "Building", "10.5u"),
    ("env_house_small", "house_sm", "Building", "13.2u"),
    ("env_streetlamp", "lamp", "World", "13.5u"),
    ("env_tree_oak", "tree_oak", "Nature", "14.5u"),
    ("env_tree_pine", "tree_pine", "Nature", "15.5u"),
    ("env_house_two_story", "house_2st", "Building", "17.2u"),
]

CATEGORY_COLORS = {
    "Furniture": "#5ce6a0",
    "World": "#f5c842",
    "Prop": "#b388ff",
    "Architecture": "#f05248",
    "Building": "#fb923c",
    "Nature": "#34d399",
    "Character": "#4cc9f0",
    "Measured": "#ffffff",
}


def parse_args(argv: Optional[list[str]] = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Build a bulletproof self-contained HTML asset preview gallery (WP7a)."
    )
    parser.add_argument(
        "--out",
        type=pathlib.Path,
        default=DEFAULT_OUT,
        help=f"Output HTML path (default: {DEFAULT_OUT}; refuses inside repo unless --allow-in-repo).",
    )
    parser.add_argument(
        "--thumbs-dir",
        type=pathlib.Path,
        default=None,
        help="Directory containing individual asset thumbnail JPG/PNGs (e.g. guy.jpg, env_car.jpg, set_arena.jpg).",
    )
    parser.add_argument(
        "--sheets-dir",
        type=pathlib.Path,
        default=None,
        help="Directory containing contact sheets (sheet_*.png) and/or faces_anime/, faces_legacy/, overlays_src/.",
    )
    parser.add_argument(
        "--bboxes",
        type=pathlib.Path,
        default=None,
        help="Optional JSON file of measured bboxes (supports audit asset_bboxes.json or flat {name: ...} formats).",
    )
    parser.add_argument(
        "--catalog",
        type=pathlib.Path,
        default=DEFAULT_CATALOG,
        help=f"Catalog JSON path (default: {DEFAULT_CATALOG}).",
    )
    parser.add_argument(
        "--quality",
        type=int,
        default=80,
        help="Base JPEG quality 60-95 (default: 80; thumbs/sets use quality-2, overlays quality+2).",
    )
    parser.add_argument(
        "--render-thumbs",
        action="store_true",
        help="Optionally invoke headless Blender preview renderer before building the gallery.",
    )
    parser.add_argument(
        "--render-script",
        type=pathlib.Path,
        default=None,
        help="Explicit path to preview renderer script used with --render-thumbs.",
    )
    parser.add_argument(
        "--allow-in-repo",
        action="store_true",
        help="Explicitly allow writing output HTML inside the in-this-town repository.",
    )
    return parser.parse_args(argv)


def require_pillow():
    try:
        from PIL import Image, ImageDraw, ImageFont, ImageOps  # type: ignore
        return Image, ImageDraw, ImageFont, ImageOps
    except ImportError:
        print(
            "ERROR: Pillow (PIL) is required to build the self-contained asset gallery.\n"
            "Install it with:  python3 -m pip install pillow\n"
            "Or use a Python interpreter that already has Pillow installed.",
            file=sys.stderr,
        )
        raise SystemExit(1)


def fmt_num(val: float, digits: int = 2) -> str:
    s = f"{float(val):.{digits}f}".rstrip("0").rstrip(".")
    return s if s and s != "-0" else "0"


def fmt_dims(dims: tuple[float, float, float]) -> str:
    return f"{fmt_num(dims[0])}×{fmt_num(dims[1])}×{fmt_num(dims[2])} bs"


def is_inside_repo(path: pathlib.Path) -> bool:
    try:
        path.resolve().relative_to(REPO_ROOT.resolve())
        return True
    except ValueError:
        return False


def resolve_out_path(out_arg: pathlib.Path, allow_in_repo: bool) -> pathlib.Path:
    out_path = out_arg.expanduser().resolve()
    if is_inside_repo(out_path) and not allow_in_repo:
        print(
            f"ERROR: Refusing to write gallery HTML inside repository: {out_path}\n"
            "The generated preview gallery must stay outside in-this-town/ to keep git lean.\n"
            "Pass an external --out path (e.g. /path/to/asset-preview-v2/index.html),\n"
            "or pass --allow-in-repo if you explicitly intend to write inside the repo.",
            file=sys.stderr,
        )
        raise SystemExit(2)
    return out_path


def find_preview_render_script(args: argparse.Namespace) -> Optional[pathlib.Path]:
    candidates: list[pathlib.Path] = []
    if args.render_script:
        candidates.append(args.render_script)
    if args.sheets_dir:
        candidates.append(args.sheets_dir / "render_all_previews.py")
    if args.thumbs_dir:
        candidates.append(args.thumbs_dir / "render_all_previews.py")
        candidates.append(args.thumbs_dir.parent / "render_all_previews.py")
    candidates.append(REPO_ROOT / "tools" / "blender" / "render_all_previews.py")
    for c in candidates:
        if c and c.is_file():
            return c
    return None


def maybe_render_thumbs(args: argparse.Namespace) -> None:
    if not args.render_thumbs:
        return
    blender = shutil.which("blender")
    if not blender:
        fallback = pathlib.Path("/opt/homebrew/bin/blender")
        if fallback.is_file():
            blender = str(fallback)
    if not blender:
        print("ERROR: --render-thumbs requested but Blender executable was not found in PATH.", file=sys.stderr)
        raise SystemExit(2)
    script = find_preview_render_script(args)
    if not script:
        print(
            "ERROR: --render-thumbs requested but no preview renderer script was found.\n"
            "Provide --render-script <path> or place render_all_previews.py in --sheets-dir.",
            file=sys.stderr,
        )
        raise SystemExit(2)
    env = os.environ.copy()
    if args.thumbs_dir:
        args.thumbs_dir.mkdir(parents=True, exist_ok=True)
        env["GALLERY_THUMBS_DIR"] = str(args.thumbs_dir.resolve())
    cmd = [blender, "--background", "--python", str(script.resolve())]
    print(f"[render-thumbs] running: {' '.join(cmd)}", flush=True)
    t0 = time.time()
    proc = subprocess.run(cmd, env=env)
    if proc.returncode != 0:
        print(f"ERROR: preview renderer failed with exit code {proc.returncode}.", file=sys.stderr)
        raise SystemExit(proc.returncode)
    print(f"[render-thumbs] completed in {time.time() - t0:.1f}s", flush=True)


def load_catalog(path: pathlib.Path) -> dict[str, Any]:
    if path.is_file():
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except Exception as exc:
            print(f"WARNING: could not parse catalog {path}: {exc}", file=sys.stderr)
    return {}


def parse_dims_value(val: Any) -> Optional[tuple[float, float, float]]:
    """Parse a bbox/dim value into (w, d, h) floats."""
    if val is None:
        return None
    if isinstance(val, (list, tuple)) and len(val) == 3:
        try:
            return (float(val[0]), float(val[1]), float(val[2]))
        except (TypeError, ValueError):
            return None
    if isinstance(val, dict):
        for key in ("size_xyz", "dims", "size", "bbox", "dimensions", "w", "W", "width"):
            if key in val:
                parsed = parse_dims_value(val[key])
                if parsed is not None:
                    return parsed
        if all(k in val for k in ("min_xyz", "max_xyz")):
            return parse_dims_value(
                [
                    val["max_xyz"][0] - val["min_xyz"][0],
                    val["max_xyz"][1] - val["min_xyz"][1],
                    val["max_xyz"][2] - val["min_xyz"][2],
                ]
            )
        if all(k in val for k in ("min", "max")):
            return parse_dims_value(
                [
                    val["max"][0] - val["min"][0],
                    val["max"][1] - val["min"][1],
                    val["max"][2] - val["min"][2],
                ]
            )
        lower_map = {str(k).lower(): v for k, v in val.items()}
        if all(k in lower_map for k in ("w", "d", "h")):
            try:
                return (float(lower_map["w"]), float(lower_map["d"]), float(lower_map["h"]))
            except (TypeError, ValueError):
                return None
        if all(k in lower_map for k in ("width", "depth", "height")):
            try:
                return (float(lower_map["width"]), float(lower_map["depth"]), float(lower_map["height"]))
            except (TypeError, ValueError):
                return None
        if "xs" in lower_map and "ys" in lower_map and "zs" in lower_map:
            try:
                return (
                    float(lower_map["xs"][1]) - float(lower_map["xs"][0]),
                    float(lower_map["ys"][1]) - float(lower_map["ys"][0]),
                    float(lower_map["zs"][1]) - float(lower_map["zs"][0]),
                )
            except (TypeError, ValueError, IndexError):
                return None
    return None


def load_bboxes(path: Optional[pathlib.Path]) -> dict[str, tuple[float, float, float]]:
    """Load measured bboxes from several JSON layouts into name -> (w, d, h)."""
    if not path or not path.is_file():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:
        print(f"WARNING: could not parse --bboxes {path}: {exc}", file=sys.stderr)
        return {}
    if not isinstance(data, dict):
        return {}

    out: dict[str, tuple[float, float, float]] = {}

    def put(name: str, val: Any) -> None:
        dims = parse_dims_value(val)
        if dims is not None and dims[2] > 0:
            out[name] = (round(dims[0], 3), round(dims[1], 3), round(dims[2], 3))

    structural_keys = {
        "size_xyz", "min_xyz", "max_xyz", "min", "max", "center_xyz", "center",
        "head", "tail", "anchor", "colors", "scale", "pos", "authored_location",
        "authored_rotation", "bones", "collections", "size", "dims", "bbox", "dimensions",
        "subobjects", "mat_names", "api_probe", "summary", "file", "assets_root",
        "base_rig_bbox", "spawn_bbox", "saved_world_bbox",
    }

    def has_direct_dims(v: dict[str, Any]) -> bool:
        if any(mk in v for mk in ("size_xyz", "dims", "size", "bbox", "dimensions")):
            return True
        low = {str(k).lower() for k in v.keys()}
        if all(k in low for k in ("w", "d", "h")) or all(k in low for k in ("width", "depth", "height")):
            return True
        if all(k in low for k in ("min_xyz", "max_xyz")) or all(k in low for k in ("min", "max")):
            return True
        if all(k in low for k in ("xs", "ys", "zs")):
            return True
        return False

    # 1. Direct flat entries and known nested containers
    def walk_dict(d: Any, depth: int = 0) -> None:
        if not isinstance(d, dict) or depth > 4:
            return
        for k, v in d.items():
            if not isinstance(k, str) or k.startswith("_") or k in structural_keys:
                continue
            if isinstance(v, dict):
                if has_direct_dims(v):
                    put(k, v)
                else:
                    walk_dict(v, depth + 1)
            elif isinstance(v, (list, tuple)) and len(v) == 3 and all(isinstance(x, (int, float)) for x in v):
                if len(k) > 3:
                    put(k, v)

    walk_dict(data)

    # 2. Audit asset_bboxes.json style explicit mappings
    if isinstance(data.get("rigs"), dict):
        rigs = data["rigs"]
        if isinstance(rigs.get("base_rig_bbox"), dict):
            put("guy", rigs["base_rig_bbox"])
        for sub in ("archetypes", "hairs", "accessories", "objects"):
            sec = rigs.get(sub)
            if isinstance(sec, dict):
                for k, v in sec.items():
                    put(k, v)
    if isinstance(data.get("sets"), dict):
        sets_sec = data["sets"].get("sets")
        if isinstance(sets_sec, dict):
            for k, v in sets_sec.items():
                put(k, v)

    # 3. Alias normalization for doors
    for alias in ("door", "env_door", "door_small", "door_res_block"):
        if alias in out and "door_res" not in out:
            out["door_res"] = out[alias]

    # 4. Also check top-level "guy" from rigs or reference
    if "guy" not in out and "BouxR6" in out:
        out["guy"] = out["BouxR6"]

    return out


def make_placeholder_data_uri(label: str) -> str:
    safe = html.escape(label[:28])
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 320 320">'
        '<rect width="320" height="320" fill="#1b202a"/>'
        '<rect x="8" y="8" width="304" height="304" rx="12" fill="none" stroke="#343c4e" '
        'stroke-width="2" stroke-dasharray="7 6"/>'
        '<text x="160" y="150" text-anchor="middle" fill="#7f8ba3" '
        'font-family="system-ui,-apple-system,sans-serif" font-size="16">Preview not rendered</text>'
        f'<text x="160" y="180" text-anchor="middle" fill="#cfd8e8" '
        f'font-family="ui-monospace,Menlo,monospace" font-size="14">{safe}</text>'
        "</svg>"
    )
    return "data:image/svg+xml;base64," + base64.b64encode(svg.encode("utf-8")).decode("ascii")


class ImageEncoder:
    """Resize + base64-encode images into self-contained data: URIs."""

    def __init__(self, Image, ImageDraw, ImageFont, ImageOps, quality: int = 80):
        self.Image = Image
        self.ImageDraw = ImageDraw
        self.ImageFont = ImageFont
        self.ImageOps = ImageOps
        self.quality = max(60, min(95, int(quality)))
        self._cache: dict[tuple[str, str], str] = {}
        self._font_cache: dict[int, Any] = {}

    def _get_font(self, size: int):
        if size in self._font_cache:
            return self._font_cache[size]
        candidates = [
            "/System/Library/Fonts/Supplemental/Arial.ttf",
            "/Library/Fonts/Arial.ttf",
            "/System/Library/Fonts/Helvetica.ttc",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        ]
        font = None
        for p in candidates:
            if pathlib.Path(p).is_file():
                try:
                    font = self.ImageFont.truetype(p, size)
                    break
                except Exception:
                    continue
        if font is None:
            try:
                font = self.ImageFont.load_default(size=size)
            except Exception:
                font = self.ImageFont.load_default()
        self._font_cache[size] = font
        return font

    def open_image(self, path: pathlib.Path):
        im = self.Image.open(path)
        im.load()
        if hasattr(self.ImageOps, "exif_transpose"):
            try:
                im = self.ImageOps.exif_transpose(im)
            except Exception:
                pass
        return im

    def encode_pil(self, im, quality: int, bg: tuple[int, int, int] = (42, 46, 54)) -> str:
        if im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info):
            rgba = im.convert("RGBA")
            base = self.Image.new("RGB", rgba.size, bg)
            base.paste(rgba, mask=rgba.getchannel("A"))
            rgb = base
        else:
            rgb = im.convert("RGB")
        buf = io.BytesIO()
        rgb.save(buf, format="JPEG", quality=int(quality), optimize=True)
        return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode("ascii")

    def encode_file_resized(
        self,
        path: pathlib.Path,
        max_w: int,
        max_h: int,
        quality: int,
        mode: str = "fit",
        bg: tuple[int, int, int] = (42, 46, 54),
        crop_box: Optional[tuple[int, int, int, int]] = None,
        fixed_canvas: bool = False,
        cache_key: Optional[str] = None,
    ) -> str:
        ck = (cache_key or str(path), f"{max_w}x{max_h}:{quality}:{mode}:{bg}:{crop_box}:{fixed_canvas}")
        if ck in self._cache:
            return self._cache[ck]
        with self.open_image(path) as im:
            if crop_box is not None:
                w, h = im.size
                sx, sy = w / 1024.0, h / 1024.0
                box = (
                    max(0, int(round(crop_box[0] * sx))),
                    max(0, int(round(crop_box[1] * sy))),
                    min(w, int(round(crop_box[2] * sx))),
                    min(h, int(round(crop_box[3] * sy))),
                )
                if box[2] > box[0] and box[3] > box[1]:
                    im = im.crop(box)
            if mode == "contain":
                rgba = im.convert("RGBA") if im.mode != "RGB" else im
                if fixed_canvas:
                    canvas = self.Image.new("RGB", (max_w, max_h), bg)
                    resized = self.ImageOps.contain(rgba, (max_w, max_h), self.Image.LANCZOS)
                    ox = (max_w - resized.width) // 2
                    oy = (max_h - resized.height) // 2
                    if resized.mode == "RGBA":
                        canvas.paste(resized, (ox, oy), resized)
                    else:
                        canvas.paste(resized, (ox, oy))
                    uri = self.encode_pil(canvas, quality, bg=bg)
                else:
                    resized = self.ImageOps.contain(rgba, (max_w, max_h), self.Image.LANCZOS)
                    if resized.mode == "RGBA":
                        bg_im = self.Image.new("RGB", resized.size, bg)
                        bg_im.paste(resized, (0, 0), resized)
                        uri = self.encode_pil(bg_im, quality, bg=bg)
                    else:
                        uri = self.encode_pil(resized, quality, bg=bg)
            else:
                # fit / cover into max box preserving aspect; thumbnail never upscales
                if im.size[0] > max_w or im.size[1] > max_h:
                    im = im.copy()
                    im.thumbnail((max_w, max_h), self.Image.LANCZOS)
                uri = self.encode_pil(im, quality, bg=bg)
        self._cache[ck] = uri
        return uri

    def encode_overlay_checker(self, path: pathlib.Path, w: int = 360, h: int = 640, quality: int = 82) -> str:
        ck = (str(path), f"ov:{w}x{h}:{quality}")
        if ck in self._cache:
            return self._cache[ck]
        Image = self.Image
        ImageDraw = self.ImageDraw
        cell = 12
        c1, c2 = (48, 52, 62), (34, 38, 48)
        chk = Image.new("RGB", (w, h), c1)
        d = ImageDraw.Draw(chk)
        for y in range(0, h, cell):
            for x in range(0, w, cell):
                if ((x // cell) + (y // cell)) % 2:
                    d.rectangle([x, y, x + cell - 1, y + cell - 1], fill=c2)
        with self.open_image(path) as im:
            rgba = im.convert("RGBA")
            if rgba.size != (w, h):
                rgba = self.ImageOps.contain(rgba, (w, h), Image.LANCZOS)
            ox = (w - rgba.width) // 2
            oy = (h - rgba.height) // 2
            chk.paste(rgba, (ox, oy), rgba)
        uri = self.encode_pil(chk, quality, bg=(34, 38, 48))
        self._cache[ck] = uri
        return uri

    def make_contact_sheet(
        self,
        items: list[tuple[str, pathlib.Path]],
        cols: int,
        tile: int = 260,
        label_h: int = 30,
        checker_bg: bool = False,
        uniform_face_crop: bool = False,
    ) -> Optional[str]:
        if not items:
            return None
        Image = self.Image
        ImageDraw = self.ImageDraw
        rows = (len(items) + cols - 1) // cols
        W, H = cols * tile, rows * (tile + label_h)
        canvas = Image.new("RGB", (W, H), (18, 20, 24))
        draw = ImageDraw.Draw(canvas)
        font = self._get_font(max(12, min(18, tile // 18)))
        cell = 14
        for i, (label, path) in enumerate(items):
            x = (i % cols) * tile
            y = (i // cols) * (tile + label_h)
            if checker_bg:
                c1, c2 = (50, 54, 64), (36, 40, 50)
                draw.rectangle([x, y, x + tile - 1, y + tile - 1], fill=c1)
                for cy in range(0, tile, cell):
                    for cx in range(0, tile, cell):
                        if ((cx // cell) + (cy // cell)) % 2:
                            draw.rectangle(
                                [x + cx, y + cy, x + min(cx + cell - 1, tile - 1), y + min(cy + cell - 1, tile - 1)],
                                fill=c2,
                            )
            try:
                with self.open_image(path) as im:
                    if uniform_face_crop:
                        w, h = im.size
                        sx, sy = w / 1024.0, h / 1024.0
                        box = (int(92 * sx), int(190 * sy), int(932 * sx), int(900 * sy))
                        im = im.crop(box)
                    rgba = im.convert("RGBA")
                    resized = self.ImageOps.contain(rgba, (tile - 8, tile - 8), Image.LANCZOS)
                    ox = x + (tile - resized.width) // 2
                    oy = y + (tile - resized.height) // 2
                    canvas.paste(resized, (ox, oy), resized)
            except Exception:
                draw.text((x + 8, y + tile // 2), "MISSING", fill=(255, 90, 90), font=font)
            draw.rectangle([x, y + tile, x + tile - 1, y + tile + label_h - 1], fill=(11, 13, 17))
            draw.text((x + 6, y + tile + max(5, (label_h - 15) // 2)), label[:28], fill=(232, 236, 245), font=font)
        uri = self.encode_pil(canvas, min(84, self.quality), bg=(18, 20, 24))
        return uri


def find_file(directory: Optional[pathlib.Path], stems: list[str], exts: tuple[str, ...] = (".jpg", ".jpeg", ".png")) -> Optional[pathlib.Path]:
    if not directory or not directory.is_dir():
        return None
    for stem in stems:
        for ext in exts:
            p = directory / f"{stem}{ext}"
            if p.is_file():
                return p
        for ext in exts:
            p = directory / f"{stem}{ext.upper()}"
            if p.is_file():
                return p
    return None


def first_existing_dir(candidates: list[Optional[pathlib.Path]]) -> Optional[pathlib.Path]:
    for c in candidates:
        if c and c.is_dir():
            return c
    return None


def load_catalog_lists(cat: dict[str, Any]) -> dict[str, Any]:
    archetypes = list((cat.get("archetypes") or {}).keys()) or [
        "guy", "girl", "dad", "mom", "grandpa", "grandma", "kid", "baby",
    ]
    hairs = list(cat.get("hairs") or []) or list(DEFAULT_HAIRS)
    accessories = list((cat.get("accessories") or {}).keys()) or list(DEFAULT_ACCESSORIES)
    world_props = list(cat.get("world_props") or []) or list(DEFAULT_WORLD_PROPS)
    vfx = list(cat.get("vfx") or []) or list(DEFAULT_VFX[:4])
    for extra in ("vfx_beam", "vfx_impact_burst"):
        if extra not in vfx:
            vfx.append(extra)
    props = list(cat.get("props") or []) or list(DEFAULT_PROPS)
    sets = list(cat.get("sets") or []) or list(DEFAULT_SETS)
    poses = list(cat.get("poses") or []) or list(DEFAULT_POSES)
    faces = cat.get("faces") or {}
    exprs = list(faces.get("expressions") or []) or list(DEFAULT_EXPRESSIONS)
    colors = list(faces.get("colors") or []) or ["dark", "red", "blue", "green", "gold"]
    anims = cat.get("animations") or {
        "loop": {
            "idle_breathe": 48, "walk": 24, "run": 16, "sneak": 36, "talk": 30,
            "talk_excited": 20, "argue": 18, "wave": 18, "laugh": 14, "cry": 22,
            "nod": 20, "shake_head": 20, "sit_idle": 48,
        },
        "oneshot": ["jump_joy", "shock_jump", "punch", "knockback", "point_dramatic", "power_up", "bow"],
    }
    overlays_previews = list((cat.get("overlays") or {}).get("previews") or [])
    return {
        "archetypes": archetypes,
        "archetype_defs": cat.get("archetypes") or {},
        "hairs": hairs,
        "accessories": accessories,
        "accessory_defs": cat.get("accessories") or {},
        "world_props": world_props,
        "vfx": vfx,
        "props": props,
        "sets": sets,
        "poses": poses,
        "faces": faces,
        "exprs": exprs,
        "colors": colors,
        "animations": anims,
        "camera_moves": list(cat.get("camera_moves") or [
            "static", "push_in", "pull_out", "pan_left", "pan_right",
            "orbit_subtle", "impact_shake", "handheld",
        ]),
        "moods": list(cat.get("moods") or ["day", "sunset", "night", "indoor"]),
        "voice_presets": dict(cat.get("voice_presets") or {
            "narrator": {"voice": "am_adam", "lang": "en-us", "speed": 1.05, "tape": 1.30, "role": "Narrator"},
            "hero": {"voice": "am_puck", "lang": "en-us", "speed": 1.0, "tape": 1.20, "role": "Hero"},
            "friend": {"voice": "af_nicole", "lang": "en-us", "speed": 1.0, "tape": 1.25, "role": "Friend"},
            "authority": {"voice": "bm_george", "lang": "en-gb", "speed": 0.98, "tape": 1.10, "role": "Authority"},
            "elder": {"voice": "am_michael", "lang": "en-us", "speed": 0.98, "tape": 1.05, "role": "Elder"},
        }),
        "sfx": list(cat.get("sfx") or ["boom", "scratch", "ching", "drop", "sniff", "squeak", "puppy", "oof_rev", "dial", "siren", "shatter", "rip", "gasp"]),
        "beds": list(cat.get("beds") or ["bed_numbers", "bed_piano_soft", "bed_ukulele", "bed_violin", "bed_drone", "bed_organ", "bed_club", "bed_riser", "bed_jingle"]),
        "tiers": list(cat.get("tiers") or ["lead", "support", "crowd"]),
        "outfits": list(cat.get("outfits") or ["tee", "jacket_open", "blazer_tie", "hoodie", "uniform", "cardigan", "onesie", "hero_emblem"]),
        "choreography_macros": list(cat.get("choreography_macros") or [
            "power_charge", "beam_cast", "heal_pulse", "impact_double_flash", "price_reveal", "counter_step",
        ]),
        "overlay_types": list(cat.get("overlay_types") or [
            "charge_bar", "hit_counter", "price_badge", "ranking_card",
            "chapter_tag", "speedlines_radial", "speedlines_horiz", "impact_flash",
        ]),
        "faces_v2": cat.get("faces_v2") or {},
        "overlays_previews": overlays_previews,
    }


def merge_scale_table(cat: dict[str, Any]) -> tuple[dict[str, tuple[float, float, float]], dict[str, float]]:
    consts = dict(SCALE_CONSTANTS_FALLBACK)
    conv = cat.get("conventions") or {}
    if isinstance(conv, dict):
        mapping = {
            "reference_guy_height": "GUY_HEIGHT",
            "seat_top_z": "SEAT_TOP_Z",
            "table_top_z": "TABLE_TOP_Z",
            "table_underside_z": "TABLE_UNDERSIDE_Z",
            "nominal_meters_per_unit": "NOMINAL_METERS_PER_UNIT",
        }
        for src, dst in mapping.items():
            if src in conv:
                try:
                    consts[dst] = float(conv[src])
                except (TypeError, ValueError):
                    pass
    table = dict(TARGET_DIMS_FALLBACK)
    cat_table = cat.get("scale_table")
    if isinstance(cat_table, dict):
        for k, v in cat_table.items():
            dims = parse_dims_value(v)
            if dims is not None and dims[2] > 0:
                table[k] = (round(dims[0], 3), round(dims[1], 3), round(dims[2], 3))
    return table, consts


def build_snippet(
    name: str,
    cat_lists: dict[str, Any],
    overlay_type: Optional[str] = None,
    face_meta: Optional[dict[str, str]] = None,
) -> dict[str, Any]:
    archetypes = cat_lists["archetypes"]
    archetype_defs = cat_lists["archetype_defs"]
    hairs = cat_lists["hairs"]
    accessories = cat_lists["accessories"]
    accessory_defs = cat_lists["accessory_defs"]
    world = cat_lists["world_props"]
    vfx = cat_lists["vfx"]
    props = cat_lists["props"]
    sets = cat_lists["sets"]
    poses = cat_lists["poses"]

    if name in ("BouxR6_Crowd", "crowd", "bouxr6_crowd"):
        return {"archetype": "guy", "tier": "crowd"}
    if name in ("BouxR6", "guy"):
        return {"archetype": "guy"}
    if name in archetypes:
        out = {"archetype": name}
        if name in archetype_defs:
            ad = archetype_defs[name]
            for key in ("hair", "accessories", "scale", "head_scale"):
                if key in ad:
                    out[key] = ad[key]
        return out
    if name in hairs:
        return {"archetype": "guy", "hair": name}
    if name in accessories:
        out = {"archetype": "guy", "accessories": [name]}
        if name in accessory_defs and isinstance(accessory_defs[name], dict):
            if "bone" in accessory_defs[name]:
                out["anchor_bone"] = accessory_defs[name]["bone"]
        return out
    if name in world:
        return {"props": [{"asset": name, "pos": [0, 0, 0]}]}
    if name in vfx:
        return {"vfx": [{"asset": name, "pos": [0, 0, 2]}]}
    if name in props:
        return {"props": [{"asset": name, "pos": [0, 0, 0]}]}
    if name in sets:
        return {"set": name, "mood": "indoor" if name in INDOOR_SETS else "day"}
    if name.startswith("pose_"):
        return {"pose": name[5:]}
    if overlay_type:
        return {
            "overlays": [
                {
                    "type": overlay_type,
                    "scene": "S1",
                    "t0": 0.4,
                    "t1": 4.4,
                }
            ]
        }
    if face_meta:
        if face_meta.get("kind") == "layer":
            return {"face_layers": {face_meta.get("layer_group", "eyes"): face_meta.get("layer_name", name)}}
        return {"archetype": "guy", "face": face_meta.get("face_key", name)}
    return {"asset": name}


def make_card(
    img_uri: str,
    name: str,
    kind: str = "asset",
    note: str = "",
    tags: str = "",
    bbox: str = "",
    cat: str = "",
    snip_obj: Optional[dict[str, Any]] = None,
    extra_class: str = "",
) -> str:
    snip_json = json.dumps(snip_obj if snip_obj is not None else {}, separators=(",", ":"), ensure_ascii=False)
    esc_name = html.escape(name, quote=True)
    esc_note = html.escape(note, quote=True)
    esc_tags = html.escape(tags, quote=True)
    esc_bbox = html.escape(bbox, quote=True)
    esc_cat = html.escape(cat, quote=True)
    esc_snip = html.escape(snip_json, quote=True)
    bbox_html = f'<span class="bbox">{html.escape(bbox)}</span>' if bbox else ""
    note_html = f'<div class="note">{html.escape(note)}</div>' if note else ""
    cls = f"card {extra_class}".strip()
    return (
        f'<figure class="{cls}" data-kind="{html.escape(kind, quote=True)}" '
        f'data-name="{esc_name}" data-tags="{esc_tags}" data-cat="{esc_cat}">'
        f'<img src="{img_uri}" alt="{esc_name}" data-name="{esc_name}" '
        f'data-note="{esc_note}" data-bbox="{esc_bbox}" data-cat="{esc_cat}" '
        f'data-snip="{esc_snip}">'
        f'<figcaption><div class="card-head"><span class="card-name">{html.escape(name)}</span>{bbox_html}</div>'
        f"{note_html}</figcaption></figure>"
    )


def build_scale_ruler(
    scale_table: dict[str, tuple[float, float, float]],
    consts: dict[str, float],
    bboxes: dict[str, tuple[float, float, float]],
) -> tuple[str, str]:
    """Return (inline SVG markup, scale comparison HTML table)."""
    guy_h = float(consts.get("GUY_HEIGHT", 5.24))
    guy_hair = float(consts.get("GUY_HEIGHT_WITH_HAIR", 5.60))
    seat_z = float(consts.get("SEAT_TOP_Z", 1.25))
    table_top_z = float(consts.get("TABLE_TOP_Z", 2.50))
    table_under_z = float(consts.get("TABLE_UNDERSIDE_Z", 2.35))

    rows: list[dict[str, Any]] = []
    seen: set[str] = set()
    for key, short_label, category, subtitle in RULER_SPECS:
        dims = scale_table.get(key)
        if not dims:
            continue
        seen.add(key)
        rows.append({
            "key": key,
            "short": short_label,
            "category": category,
            "subtitle": subtitle,
            "target": dims,
            "measured": bboxes.get(key),
        })
    # Append any extra measured bbox keys not in curated specs (skip internal & tiny VFX noise)
    for key, mdims in sorted(bboxes.items()):
        if key in seen or key.startswith("_") or key.startswith("vfx_") or key in ("guy", "BouxR6"):
            continue
        if key.startswith(("env_", "prop_", "door", "set_")):
            seen.add(key)
            rows.append({
                "key": key,
                "short": key.replace("env_", "").replace("prop_", "")[:10],
                "category": "Measured",
                "subtitle": "measured only",
                "target": scale_table.get(key),
                "measured": mdims,
            })

    max_h = max([17.2, guy_hair] + [r["target"][2] for r in rows if r["target"]] + [r["measured"][2] for r in rows if r["measured"]])
    max_h = math.ceil(max_h * 1.05)

    ppm = 32.0
    chart_h = max_h * ppm
    top_y = 48.0
    base_y = top_y + chart_h
    svg_w = 180.0 + len(rows) * 62.0 + 120.0
    svg_h = base_y + 78.0

    def zy(z: float) -> float:
        return base_y - z * ppm

    parts: list[str] = []
    parts.append(
        f'<svg id="scale-ruler-svg" class="scale-svg" viewBox="0 0 {svg_w:.0f} {svg_h:.0f}" '
        f'role="img" aria-label="Scale ruler comparing BouxR6 guy to measured bboxes and catalog targets">'
    )
    parts.append(
        '<defs>'
        '<pattern id="measHatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">'
        '<line x1="0" y1="0" x2="0" y2="8" stroke="#ffffff" stroke-opacity="0.32" stroke-width="2"/>'
        '</pattern>'
        '</defs>'
    )
    # Plot backdrop
    parts.append(
        f'<rect x="168" y="{top_y:.1f}" width="{svg_w - 168 - 108:.1f}" height="{chart_h:.1f}" '
        'rx="8" fill="#141821" stroke="#252d3d" stroke-width="1"/>'
    )
    # Horizontal grid lines every 1u (major every 5u)
    for u in range(0, max_h + 1):
        y = zy(float(u))
        if u == 0:
            continue
        major = (u % 5 == 0)
        stroke = "#2c364b" if major else "#1e2533"
        opacity = "0.9" if major else "0.55"
        parts.append(
            f'<line x1="168" y1="{y:.1f}" x2="{svg_w - 108:.1f}" y2="{y:.1f}" '
            f'stroke="{stroke}" stroke-width="{1.2 if major else 0.8}" opacity="{opacity}"/>'
        )
        if major:
            parts.append(
                f'<text x="160" y="{y + 4:.1f}" text-anchor="end" fill="#8b97ad" '
                f'font-family="ui-monospace,Menlo,monospace" font-size="11">{u}u</text>'
            )
    # Ground line
    parts.append(
        f'<line x1="20" y1="{base_y:.1f}" x2="{svg_w - 108:.1f}" y2="{base_y:.1f}" '
        'stroke="#64748b" stroke-width="2"/>'
    )
    parts.append(
        f'<text x="160" y="{base_y + 4:.1f}" text-anchor="end" fill="#94a3b8" '
        'font-family="ui-monospace,Menlo,monospace" font-size="11">0u</text>'
    )

    # ---- BouxR6 guy silhouette (left side) ----
    gx = 84.0
    guy_meas = bboxes.get("guy") or bboxes.get("BouxR6")
    legs_w = 0.84 * ppm
    leg_h = 1.99 * ppm
    torso_w = 2.00 * ppm
    torso_z0, torso_z1 = 1.99, 3.88
    arm_w = 0.58 * ppm
    arm_x = 1.48 * ppm
    head_rx = (1.28 / 2.0) * ppm
    head_ry = (1.24 / 2.0) * ppm
    head_cz = 4.62
    sil: list[str] = ['<g id="guy-silhouette" class="guy-layer">']
    # Legs
    for sign in (-1, 1):
        lx = gx + sign * 0.48 * ppm
        sil.append(
            f'<rect x="{lx - legs_w / 2:.1f}" y="{zy(1.99):.1f}" width="{legs_w:.1f}" '
            f'height="{leg_h:.1f}" rx="4" fill="#1d5f86" stroke="#4cc9f0" stroke-width="1.5"/>'
        )
        # Shoe
        sil.append(
            f'<rect x="{lx - legs_w / 2 - 2:.1f}" y="{zy(0.36):.1f}" width="{legs_w + 4:.1f}" '
            f'height="{0.36 * ppm:.1f}" rx="4" fill="#0f2e44" stroke="#4cc9f0" stroke-width="1.5"/>'
        )
    # Arms
    for sign in (-1, 1):
        ax = gx + sign * arm_x
        sil.append(
            f'<rect x="{ax - arm_w / 2:.1f}" y="{zy(torso_z1):.1f}" width="{arm_w:.1f}" '
            f'height="{(torso_z1 - torso_z0) * ppm:.1f}" rx="5" fill="#1d5f86" stroke="#4cc9f0" stroke-width="1.5"/>'
        )
    # Torso
    sil.append(
        f'<rect x="{gx - torso_w / 2:.1f}" y="{zy(torso_z1):.1f}" width="{torso_w:.1f}" '
        f'height="{(torso_z1 - torso_z0) * ppm:.1f}" rx="5" fill="#2478a8" stroke="#7dd3fc" stroke-width="1.8"/>'
    )
    # Belt accent at z=2.2
    parts_belt_y = zy(2.25)
    sil.append(
        f'<rect x="{gx - torso_w / 2 + 2:.1f}" y="{parts_belt_y:.1f}" width="{torso_w - 4:.1f}" '
        f'height="5" fill="#0f172a" opacity="0.75"/>'
    )
    # Head (bare skin top at GUY_HEIGHT = 5.24u)
    hcy = zy(head_cz)
    sil.append(
        f'<rect x="{gx - 0.24 * ppm:.1f}" y="{zy(3.96):.1f}" width="{0.48 * ppm:.1f}" '
        f'height="{0.12 * ppm:.1f}" fill="#7dd3fc"/>'
    )
    sil.append(
        f'<ellipse cx="{gx:.1f}" cy="{hcy:.1f}" rx="{head_rx:.1f}" ry="{head_ry:.1f}" '
        'fill="#38bdf8" stroke="#e0f2fe" stroke-width="1.8"/>'
    )
    # Face hint (eyes/smile)
    sil.append(
        f'<circle cx="{gx - 0.22 * ppm:.1f}" cy="{hcy - 1:.1f}" r="3.2" fill="#0b1220"/>'
        f'<circle cx="{gx + 0.22 * ppm:.1f}" cy="{hcy - 1:.1f}" r="3.2" fill="#0b1220"/>'
        f'<path d="M {gx - 8:.1f} {hcy + 8:.1f} Q {gx:.1f} {hcy + 14:.1f} {gx + 8:.1f} {hcy + 8:.1f}" '
        'fill="none" stroke="#0b1220" stroke-width="2.4" stroke-linecap="round"/>'
    )
    # Tight faceted hair blades reaching GUY_HEIGHT_WITH_HAIR (5.60u)
    hair_pts = [
        (gx - head_rx - 2, hcy - 2),
        (gx - head_rx - 5, zy(5.02)),
        (gx - head_rx * 0.62, zy(5.24)),
        (gx - head_rx * 0.35, zy(guy_hair)),
        (gx - 2, zy(5.30)),
        (gx + head_rx * 0.25, zy(guy_hair - 0.05)),
        (gx + head_rx * 0.65, zy(5.22)),
        (gx + head_rx + 4, zy(4.94)),
        (gx + head_rx + 1, hcy - 3),
        (gx + head_rx * 0.55, hcy - head_ry * 0.72),
        (gx, hcy - head_ry * 0.92),
        (gx - head_rx * 0.55, hcy - head_ry * 0.7),
    ]
    pts_str = " ".join(f"{px:.1f},{py:.1f}" for px, py in hair_pts)
    sil.append(
        f'<polygon points="{pts_str}" fill="#f59e0b" stroke="#fde68a" stroke-width="1.5" stroke-linejoin="round"/>'
    )
    # Dimension bracket next to guy
    dim_x = gx + 58.0
    sil.append(
        f'<line x1="{dim_x:.1f}" y1="{zy(guy_hair):.1f}" x2="{dim_x:.1f}" y2="{base_y:.1f}" '
        'stroke="#4cc9f0" stroke-width="1.4"/>'
    )
    for z_mark in (guy_hair, guy_h):
        ym = zy(z_mark)
        sil.append(
            f'<line x1="{dim_x - 5:.1f}" y1="{ym:.1f}" x2="{dim_x + 5:.1f}" y2="{ym:.1f}" '
            'stroke="#4cc9f0" stroke-width="1.8"/>'
        )
    sil.append(
        f'<text x="{gx:.1f}" y="{zy(guy_hair) - 12:.1f}" text-anchor="middle" fill="#e0f2fe" '
        'font-family="ui-monospace,Menlo,monospace" font-size="11.5" font-weight="700">BouxR6 guy</text>'
    )
    sil.append(
        f'<text x="{gx:.1f}" y="{base_y + 18:.1f}" text-anchor="middle" fill="#7dd3fc" '
        'font-family="ui-monospace,Menlo,monospace" font-size="10.5">5.24u · 5.60u</text>'
    )
    if guy_meas:
        dh = guy_meas[2] - guy_h
        sil.append(
            f'<text x="{gx:.1f}" y="{base_y + 32:.1f}" text-anchor="middle" fill="#fbbf24" '
            f'font-family="ui-monospace,Menlo,monospace" font-size="9.5">meas {fmt_num(guy_meas[2])}u</text>'
        )
        if abs(dh) > 0.05:
            sil.append(
                f'<rect x="{gx - 26:.1f}" y="{zy(guy_meas[2]):.1f}" width="52" height="{guy_meas[2] * ppm:.1f}" '
                'fill="url(#measHatch)" stroke="#ffffff" stroke-width="1.2" stroke-dasharray="4 3" opacity="0.55"/>'
            )
    sil.append("</g>")
    parts.extend(sil)

    # ---- Reference lines (Guy / Seat / Table) ----
    plot_x0 = 168.0
    plot_x1 = svg_w - 108.0
    ref_specs = [
        (guy_hair, "#4cc9f0", "3 3", "5.60u +hair", "guy-ref"),
        (guy_h, "#38bdf8", "6 4", "5.24u guy", "guy-ref"),
        (table_top_z, "#5ce6a0", "5 4", "2.50u table top", "seat-table-ref"),
        (table_under_z, "#5ce6a0", "2 3", "2.35u under", "seat-table-ref"),
        (seat_z, "#f59e0b", "4 3", "1.25u seat", "seat-table-ref"),
    ]
    for z_val, color, dash, label, cls in ref_specs:
        y = zy(z_val)
        parts.append(
            f'<g class="ref-line {cls}">'
            f'<line x1="{plot_x0:.1f}" y1="{y:.1f}" x2="{plot_x1:.1f}" y2="{y:.1f}" '
            f'stroke="{color}" stroke-width="1.4" stroke-dasharray="{dash}" opacity="0.72"/>'
            f'<rect x="{plot_x1 + 4:.1f}" y="{y - 9:.1f}" width="98" height="18" rx="4" fill="#101216" opacity="0.9"/>'
            f'<text x="{plot_x1 + 8:.1f}" y="{y + 4:.1f}" fill="{color}" '
            f'font-family="ui-monospace,Menlo,monospace" font-size="10.2" font-weight="600">{label}</text>'
            '</g>'
        )

    # ---- Asset bars ----
    bar_w = 28.0
    for idx, row in enumerate(rows):
        cx = plot_x0 + 18.0 + idx * 62.0 + 14.0
        color = CATEGORY_COLORS.get(row["category"], "#94a3b8")
        target = row["target"]
        measured = row["measured"]
        label_h = target[2] if target else (measured[2] if measured else 0.0)
        bar_h = max(2.0, label_h * ppm)
        by = base_y - bar_h
        full_tip = html.escape(row["key"], quote=True)
        target_str = fmt_dims(target) if target else "—"
        meas_str = fmt_dims(measured) if measured else "not measured"
        tip = f"{row['key']} — target {target_str} · measured {meas_str}"
        parts.append(f'<g class="ruler-item" data-key="{full_tip}"><title>{html.escape(tip)}</title>')
        if target:
            parts.append(
                f'<rect x="{cx - bar_w / 2:.1f}" y="{by:.1f}" width="{bar_w:.1f}" height="{bar_h:.1f}" '
                f'rx="3" fill="{color}" fill-opacity="0.86" stroke="{color}" stroke-width="1.2"/>'
            )
        # measured outline overlay (toggleable via CSS class on svg)
        if measured:
            mh = max(2.0, measured[2] * ppm)
            my = base_y - mh
            if not target:
                parts.append(
                    f'<rect x="{cx - bar_w / 2:.1f}" y="{my:.1f}" width="{bar_w:.1f}" height="{mh:.1f}" '
                    'rx="3" fill="#ffffff" fill-opacity="0.22" stroke="#ffffff" stroke-width="1.3"/>'
                )
            parts.append(
                f'<g class="measured-layer">'
                f'<rect x="{cx - bar_w / 2 - 4:.1f}" y="{my:.1f}" width="{bar_w + 8:.1f}" height="{mh:.1f}" '
                'rx="3" fill="url(#measHatch)" stroke="#ffffff" stroke-width="1.4" stroke-dasharray="4 3"/>'
                f'<circle cx="{cx:.1f}" cy="{my:.1f}" r="3" fill="#ffffff"/>'
                '</g>'
            )
        # Height label above bar
        parts.append(
            f'<text x="{cx:.1f}" y="{by - 6:.1f}" text-anchor="middle" fill="#e8edf6" '
            f'font-family="ui-monospace,Menlo,monospace" font-size="10.2" font-weight="600">'
            f"{fmt_num(label_h, 1)}u</text>"
        )
        # Short label + footprint below axis
        parts.append(
            f'<text x="{cx:.1f}" y="{base_y + 17:.1f}" text-anchor="middle" fill="#d6deeb" '
            f'font-family="ui-monospace,Menlo,monospace" font-size="10.2" font-weight="600">'
            f"{html.escape(row['short'])}</text>"
        )
        if target:
            parts.append(
                f'<text x="{cx:.1f}" y="{base_y + 30:.1f}" text-anchor="middle" fill="#8b97ad" '
                f'font-family="ui-monospace,Menlo,monospace" font-size="8.8">'
                f"{fmt_num(target[0], 1)}×{fmt_num(target[1], 1)}</text>"
            )
        if measured:
            dh = measured[2] - label_h
            sign = "+" if dh >= 0 else ""
            parts.append(
                f'<text x="{cx:.1f}" y="{base_y + 43:.1f}" text-anchor="middle" fill="#fbbf24" '
                f'font-family="ui-monospace,Menlo,monospace" font-size="8.5">'
                f"m:{fmt_num(measured[2], 1)} ({sign}{fmt_num(dh, 1)})</text>"
            )
        parts.append("</g>")

    parts.append("</svg>")
    svg_html = "".join(parts)

    # Legend & comparison table
    table_rows: list[str] = []
    for row in rows:
        target = row["target"]
        measured = row["measured"]
        t_str = fmt_dims(target) if target else "—"
        m_str = fmt_dims(measured) if measured else "—"
        if target and measured:
            dh = measured[2] - target[2]
            dw = measured[0] - target[0]
            dd = measured[1] - target[1]
            status = "FLUSH" if max(abs(dw), abs(dd), abs(dh)) <= 0.15 else f"ΔH {dh:+.2f}u"
            status_cls = "ok" if status == "FLUSH" else "warn"
        else:
            status = "target" if target and not measured else "measured"
            status_cls = "muted"
        table_rows.append(
            "<tr>"
            f'<td class="mono">{html.escape(row["key"])}</td>'
            f'<td><span class="pill" style="border-color:{CATEGORY_COLORS.get(row["category"], "#64748b")}">'
            f'{html.escape(row["category"])}</span></td>'
            f'<td class="mono">{html.escape(t_str)}</td>'
            f'<td class="mono">{html.escape(m_str)}</td>'
            f'<td class="mono">{fmt_num(target[2]) + "u" if target else "—"}</td>'
            f'<td class="mono">{fmt_num(measured[2]) + "u" if measured else "—"}</td>'
            f'<td class="status {status_cls}">{html.escape(status)}</td>'
            f'<td class="muted-cell">{html.escape(row["subtitle"])}</td>'
            "</tr>"
        )
    bbox_source_note = (
        f"Loaded measured bboxes for {len(bboxes)} object(s) from --bboxes."
        if bboxes
        else "No --bboxes JSON provided; showing canonical catalog scale_table targets only."
    )
    table_html = (
        f'<div class="legend-row">'
        f'<span class="leg-item"><span class="swatch" style="background:#4cc9f0"></span>BouxR6 guy: {fmt_num(guy_h)}u bare / {fmt_num(guy_hair)}u +hair (5.60u)</span>'
        f'<span class="leg-item"><span class="swatch dashed" style="border-color:#5ce6a0"></span>Table {fmt_num(table_top_z)}u top / {fmt_num(table_under_z)}u underside</span>'
        f'<span class="leg-item"><span class="swatch dashed" style="border-color:#f59e0b"></span>Seat {fmt_num(seat_z)}u top</span>'
        f'<span class="leg-item"><span class="swatch hatched"></span>Measured bbox overlay</span>'
        f'<span class="leg-meta">{html.escape(bbox_source_note)}</span>'
        f'</div>'
        f'<div class="svg-scroll">{svg_html}</div>'
        f'<div class="table-scroll"><table class="scale-table">'
        f'<thead><tr><th>Asset</th><th>Category</th><th>Target W × D × H</th><th>Measured W × D × H</th>'
        f'<th>Target H</th><th>Measured H</th><th>Δ</th><th>Notes</th></tr></thead>'
        f'<tbody>{"".join(table_rows)}</tbody></table></div>'
    )
    return svg_html, table_html


def build_asset_cards_for_category(
    keys: list[str],
    thumbs_dir: Optional[pathlib.Path],
    encoder: ImageEncoder,
    scale_table: dict[str, tuple[float, float, float]],
    bboxes: dict[str, tuple[float, float, float]],
    cat_lists: dict[str, Any],
    notes_map: dict[str, str],
    is_set: bool = False,
    is_pose: bool = False,
    extra_bbox_dims: Optional[dict[str, tuple[float, float, float]]] = None,
) -> tuple[list[str], int]:
    """Return (list of CARDS: <img>, count) so callers can wrap in the correct grid class."""
    cards: list[str] = []
    embedded_count = 0
    for key in keys:
        stems = [f"pose_{key}", key] if is_pose else [key]
        thumb_path = find_file(thumbs_dir, stems)
        if thumb_path:
            if is_set:
                uri = encoder.encode_file_resized(thumb_path, 560, 315, max(60, encoder.quality - 2))
            else:
                uri = encoder.encode_file_resized(thumb_path, 380, 380, max(60, encoder.quality - 2))
            embedded_count += 1
        else:
            uri = make_placeholder_data_uri(key)

        target = scale_table.get(key) or (extra_bbox_dims or {}).get(key)
        measured = bboxes.get(key)
        if target:
            bbox_text = fmt_dims(target)
            if measured:
                bbox_text += f" · meas {fmt_dims(measured)}"
        elif measured:
            bbox_text = fmt_dims(measured)
        elif is_set:
            bbox_text = f"set · {'indoor' if key in INDOOR_SETS else 'day'}"
        else:
            bbox_text = "add-on"

        note = notes_map.get(key, "")
        snip = build_snippet(key, cat_lists)
        cat_name = "set" if is_set else ("pose" if is_pose else "asset")
        cards.append(
            make_card(
                uri,
                key,
                kind="asset",
                note=note,
                tags=f"{key} {cat_name}",
                bbox=bbox_text,
                cat=cat_name,
                snip_obj=snip,
            )
        )
    return cards, embedded_count


def render_choreo_audio_tab(cat_lists: dict[str, Any]) -> str:
    anims = cat_lists["animations"]
    loops = anims.get("loop") or {}
    oneshots = anims.get("oneshot") or []
    vp = cat_lists["voice_presets"]
    macros = cat_lists["choreography_macros"]
    overlay_types = cat_lists["overlay_types"]

    macro_samples = {
        "power_charge": {"type": "power_charge", "at_frame": 0, "actor": "hero"},
        "beam_cast": {"type": "beam_cast", "at_frame": 12, "actor": "hero", "target": "villain", "color": [0.3, 0.82, 1.0]},
        "heal_pulse": {"type": "heal_pulse", "at_frame": 0, "actor": "hero", "target": "friend"},
        "impact_double_flash": {"type": "impact_double_flash", "at_frame": 18, "actor": "hero", "target": "villain"},
        "price_reveal": {"type": "price_reveal", "at_frame": 6, "label": "TEARS", "text": "$500 / tear"},
        "counter_step": {"type": "counter_step", "at_frame": 8, "values": [12, 18, 24, 30, 36, 60]},
    }

    macro_rows = []
    for m in macros:
        sample = json.dumps(macro_samples.get(m, {"type": m, "at_frame": 0}), separators=(",", ":"))
        macro_rows.append(
            f'<div class="macro-row"><span class="mono macro-name">{html.escape(m)}</span>'
            f'<code class="mono macro-code">{html.escape(sample)}</code></div>'
        )

    loop_lines = [f"{k}: {v}f" for k, v in loops.items()]
    vp_lines = [
        f'{k:10s}  voice={v.get("voice")}  lang={v.get("lang")}  speed={v.get("speed")}  tape={v.get("tape")}  ({v.get("role", "")})'
        for k, v in vp.items()
    ]
    overlay_example = json.dumps(
        {
            "overlays": [
                {
                    "type": overlay_types[2] if len(overlay_types) > 2 else "price_badge",
                    "scene": "S1",
                    "t0": 0.4,
                    "t1": 4.4,
                    "label": "TEARS",
                    "value": "$500 / tear",
                    "accent": "ALERT_CORAL",
                    "snap": True,
                }
            ]
        },
        indent=2,
    )

    def chips(items, cls="", suffix=""):
        out = []
        for item in items:
            body = html.escape(str(item))
            if suffix:
                body += f" {html.escape(str(suffix))}"
            c = f"chip {cls}".strip()
            out.append(f'<span class="{c}">{body}</span>')
        return "".join(out)

    loop_chips = "".join(
        f'<span class="chip">{html.escape(k)} <b>{html.escape(str(v))}f</b></span>'
        for k, v in loops.items()
    )

    return (
        '<div class="two-col">'
        '<section class="panel">'
        "<h3>Animation Loops &amp; One-Shots</h3>"
        f'<div class="chips">{loop_chips}</div>'
        "<h4>One-Shots</h4>"
        f'<div class="chips">{chips(oneshots, "one")}</div>'
        "<h4>Camera Moves &amp; Moods</h4>"
        f'<div class="chips">{chips(cat_lists["camera_moves"], "cam")}{chips(cat_lists["moods"], "mood")}</div>'
        "<h4>Choreography Macros</h4>"
        f'<div class="macro-list">{"".join(macro_rows)}</div>'
        "</section>"
        '<section class="panel">'
        "<h3>Voice Presets, SFX &amp; Beds</h3>"
        f'<pre class="code-block" id="audioCode">{html.escape(chr(10).join(vp_lines))}</pre>'
        "<h4>SFX</h4>"
        f'<div class="chips">{chips(cat_lists["sfx"], "sfx")}</div>'
        "<h4>Music Beds</h4>"
        f'<div class="chips">{chips(cat_lists["beds"], "bed")}</div>'
        "<h4>Overlay Types &amp; Episode Snippet</h4>"
        f'<div class="chips">{chips(overlay_types, "ov")}</div>'
        f'<div class="copy-wrap"><pre class="code-block" id="overlayCode">{html.escape(overlay_example)}</pre>'
        '<button type="button" class="copy-btn" data-copy="overlayCode">Copy overlay JSON</button></div>'
        "<h4>Loop Reference</h4>"
        f'<pre class="code-block">{html.escape(chr(10).join(loop_lines))}</pre>'
        "</section>"
        "</div>"
    )


def build_html(args: argparse.Namespace, encoder: ImageEncoder, cat: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    cat_lists = load_catalog_lists(cat)
    scale_table, consts = merge_scale_table(cat)
    bboxes = load_bboxes(args.bboxes)

    thumbs_dir = args.thumbs_dir
    sheets_dir = args.sheets_dir
    if thumbs_dir and not sheets_dir:
        if (thumbs_dir.parent / "sheet_archetypes.png").is_file() or (thumbs_dir.parent / "faces_anime").is_dir():
            sheets_dir = thumbs_dir.parent
    if sheets_dir and not thumbs_dir:
        if (sheets_dir / "thumbs").is_dir():
            thumbs_dir = sheets_dir / "thumbs"
    if thumbs_dir and not thumbs_dir.is_dir():
        print(f"WARNING: --thumbs-dir does not exist: {thumbs_dir}", file=sys.stderr)
        thumbs_dir = None
    if sheets_dir and not sheets_dir.is_dir():
        print(f"WARNING: --sheets-dir does not exist: {sheets_dir}", file=sys.stderr)
        sheets_dir = None

    # Source directories for faces, layers, overlays
    anime_dir = first_existing_dir([
        sheets_dir / "faces_anime" if sheets_dir else None,
        thumbs_dir / "faces_anime" if thumbs_dir else None,
        REPO_ROOT / "assets" / "blender" / "faces",
    ])
    legacy_dir = first_existing_dir([
        sheets_dir / "faces_legacy" if sheets_dir else None,
        thumbs_dir / "faces_legacy" if thumbs_dir else None,
        REPO_ROOT / "faces",
    ])
    overlays_dir = first_existing_dir([
        sheets_dir / "overlays_src" if sheets_dir else None,
        sheets_dir / "overlays_preview" if sheets_dir else None,
        thumbs_dir / "overlays_src" if thumbs_dir else None,
        REPO_ROOT / "assets" / "blender" / "overlays_preview",
    ])
    layers_dir = first_existing_dir([
        sheets_dir / "faces_layers" if sheets_dir else None,
        REPO_ROOT / "assets" / "blender" / "faces" / "layers",
    ])
    outfits_dir = first_existing_dir([REPO_ROOT / "assets" / "blender" / "outfits"])

    # Archetype notes & add-ons
    arch_keys = list(cat_lists["archetypes"])
    crowd_thumb = find_file(thumbs_dir, ["BouxR6_Crowd", "bouxr6_crowd", "crowd", "guy_crowd"])
    if "BouxR6_Crowd" not in arch_keys:
        arch_keys.append("BouxR6_Crowd")

    hair_users: dict[str, list[str]] = {}
    for aname, adef in cat_lists["archetype_defs"].items():
        if isinstance(adef, dict) and adef.get("hair"):
            hair_users.setdefault(adef["hair"], []).append(aname)

    acc_notes: dict[str, str] = {
        "acc_backpack": "Torso anchor (0,0,3.0) — 3/4 rear view backpack",
        "acc_tie": "Torso anchor (0,0,3.0) — shirt-front tie",
        "acc_skirt": "Root anchor (0,0,2.0)",
        "acc_cane": "Arm.R anchor (-1.49,0,2.0) — whole figure shown",
    }
    for aname, adef in cat_lists["accessory_defs"].items():
        if isinstance(adef, dict) and aname not in acc_notes:
            bone = adef.get("bone", "")
            anchor = adef.get("anchor", "")
            acc_notes[aname] = f"{bone} anchor {anchor}".strip()

    hair_notes = {
        h: (f"on BouxR6 head @ z=4.62 · used by: {', '.join(hair_users[h])}" if h in hair_users else "on BouxR6 head @ z=4.62")
        for h in cat_lists["hairs"]
    }
    world_notes = {
        "env_cloud": "sky-flagged: origin bottom-center z=0 (place at z≈6 in scene)",
        "env_dog": "shoulder 1.45u · 1.4w × 3.1L × 2.0h",
        "env_fence": "5.6w × 0.28d × 2.8h modular fence segment",
        "env_chair": "seat top 1.25u · 3.4h",
        "env_sofa": "seat top 1.25u · 7.2w × 2.8d × 3.3h",
        "env_table": "top 2.50u · underside 2.35u",
        "env_bench": "seat top 1.25u",
    }
    vfx_notes = {
        "vfx_fireball": "volumetric center (0,0,0) · core merged · no shadows",
        "vfx_heal_ring": "volumetric center (0,0,0) · double rings + motes",
        "vfx_lightning": "volumetric center (0,0,0)",
        "vfx_smoke_puff": "volumetric center (0,0,0)",
        "vfx_beam": "emitter origin (0,0,0), extends 12u along -Y",
        "vfx_impact_burst": "volumetric center (0,0,0), 4.6u starburst facing -Y",
        "prop_bed": "ground-center z=0 · mattress top 1.25u · 3.8×6.8×3.0u",
        "prop_statue": "ground-center z=0 · 5.2×4.0×10.5u",
        "prop_sign": "ground-center z=0 · 4.6×0.4×5.4u",
        "prop_sword": "grip-center pivot (0,0,0) · 0.95×0.22×3.8u",
    }
    pose_notes = {p: f"POSE_PRESETS on BouxR6 · pose={p}" for p in cat_lists["poses"]}

    # ---- Build Overview / Sheets ----
    expected_sheets = [
        ("sheet_archetypes", "sheet_archetypes.png", f"{len(arch_keys)} archetypes — click to zoom"),
        ("sheet_hairs", "sheet_hairs.png", f"{len(cat_lists['hairs'])} hairs — click to zoom"),
        ("sheet_accessories", "sheet_accessories.png", f"{len(cat_lists['accessories'])} accessories — click to zoom"),
        ("sheet_world_props", "sheet_world_props.png", f"{len(cat_lists['world_props'])} world props — click to zoom"),
        ("sheet_vfx_props", "sheet_vfx_props.png", f"{len(cat_lists['vfx']) + len(cat_lists['props'])} VFX & props — click to zoom"),
        ("sheet_sets", "sheet_sets.png", f"{len(cat_lists['sets'])} sets — click to zoom"),
        ("sheet_poses", "sheet_poses.png", f"{len(cat_lists['poses'])} poses — click to zoom"),
        ("sheet_anime_faces", "sheet_anime_faces.png", "90 anime faces (uniform crop) — click to zoom"),
        ("sheet_legacy_faces", "sheet_legacy_faces.png", "31 legacy studio faces — click to zoom"),
        ("sheet_overlays", "sheet_overlays.png", f"{len(DEFAULT_OVERLAY_ORDER)} overlay previews — click to zoom"),
    ]
    found_sheets: dict[str, pathlib.Path] = {}
    if sheets_dir:
        for p in sorted(sheets_dir.iterdir()):
            if p.is_file() and p.name.startswith("sheet_") and p.suffix.lower() in (".png", ".jpg", ".jpeg"):
                found_sheets[p.stem] = p

    # Build sheets in memory when missing (makes fresh --thumbs-dir self-sufficient)
    def collect_overlay_files() -> list[pathlib.Path]:
        if not overlays_dir:
            return []
        found: dict[str, pathlib.Path] = {}
        for p in sorted(overlays_dir.iterdir()):
            if p.is_file() and p.suffix.lower() in (".png", ".jpg", ".jpeg"):
                found[p.stem] = p
        ordered: list[pathlib.Path] = []
        for stem in DEFAULT_OVERLAY_ORDER:
            if stem in found:
                ordered.append(found.pop(stem))
        for stem in sorted(found):
            ordered.append(found[stem])
        return ordered

    def collect_thumb_items(keys: list[str], is_pose: bool = False) -> list[tuple[str, pathlib.Path]]:
        items = []
        for k in keys:
            stems = [f"pose_{k}", k] if is_pose else [k]
            tp = find_file(thumbs_dir, stems)
            if tp:
                items.append((f"pose_{k}" if is_pose else k, tp))
        return items

    def get_or_build_sheet(stem: str, fallback_builder) -> Optional[str]:
        p = found_sheets.get(stem)
        if p:
            return encoder.encode_file_resized(p, 1400, 4200, encoder.quality, cache_key=f"sheet:{stem}")
        return fallback_builder()

    def build_sheet_anime():
        if not anime_dir:
            return None
        rows_def = [("dark", ""), ("dark", "_bandage"), ("red", ""), ("blue", ""), ("green", ""), ("gold", "")]
        items = []
        for c, s in rows_def:
            for e in cat_lists["exprs"]:
                fp = anime_dir / f"{c}_{e}{s}.png"
                if fp.is_file():
                    items.append((f"{c}_{e}{s}", fp))
        return encoder.make_contact_sheet(items, cols=15, tile=132, label_h=24, checker_bg=True, uniform_face_crop=True)

    def build_sheet_legacy():
        if not legacy_dir:
            return None
        items = [(p.stem, p) for p in sorted(legacy_dir.glob("*.png"))]
        return encoder.make_contact_sheet(items, cols=6, tile=200, label_h=26, checker_bg=True)

    def build_sheet_overlays():
        if not overlays_dir:
            return None
        files = collect_overlay_files()
        items = [(p.stem, p) for p in files]
        return encoder.make_contact_sheet(items, cols=4, tile=300, label_h=28, checker_bg=True)

    sheet_builders = {
        "sheet_archetypes": lambda: encoder.make_contact_sheet(collect_thumb_items(arch_keys), cols=3, tile=260, label_h=28),
        "sheet_hairs": lambda: encoder.make_contact_sheet(collect_thumb_items(cat_lists["hairs"]), cols=4, tile=240, label_h=28),
        "sheet_accessories": lambda: encoder.make_contact_sheet(collect_thumb_items(cat_lists["accessories"]), cols=5, tile=220, label_h=28),
        "sheet_world_props": lambda: encoder.make_contact_sheet(collect_thumb_items(cat_lists["world_props"]), cols=5, tile=240, label_h=28),
        "sheet_vfx_props": lambda: encoder.make_contact_sheet(collect_thumb_items(cat_lists["vfx"] + cat_lists["props"]), cols=5, tile=240, label_h=28),
        "sheet_sets": lambda: encoder.make_contact_sheet(collect_thumb_items(cat_lists["sets"]), cols=3, tile=400, label_h=30),
        "sheet_poses": lambda: encoder.make_contact_sheet(collect_thumb_items(cat_lists["poses"], is_pose=True), cols=5, tile=240, label_h=28),
        "sheet_anime_faces": build_sheet_anime,
        "sheet_legacy_faces": build_sheet_legacy,
        "sheet_overlays": build_sheet_overlays,
    }

    overview_cards: list[str] = []
    for stem, _fname, desc in expected_sheets:
        uri = get_or_build_sheet(stem, sheet_builders.get(stem, lambda: None))
        if not uri:
            continue
        overview_cards.append(
            make_card(
                uri,
                f"{stem}.jpg",
                kind="sheet",
                note=desc,
                tags=f"{stem} sheet overview",
                bbox="contact sheet",
                cat="sheet",
                snip_obj={"sheet": stem},
            )
        )
    for stem, p in sorted(found_sheets.items()):
        if any(stem == s[0] for s in expected_sheets):
            continue
        uri = encoder.encode_file_resized(p, 1400, 4200, encoder.quality, cache_key=f"sheet:extra:{stem}")
        overview_cards.append(
            make_card(uri, p.name, kind="sheet", note="extra contact sheet — click to zoom", tags=f"{stem} sheet", bbox="contact sheet", cat="sheet", snip_obj={"sheet": stem})
        )

    # Reference stills embedded as data URI (no relative <a href> links!)
    ref_cards: list[str] = []
    for ref_name in ("C1_family.jpg", "C2_world.jpg"):
        ref_path = None
        for cand in [
            sheets_dir / ref_name if sheets_dir else None,
            thumbs_dir / ref_name if thumbs_dir else None,
            REPO_ROOT / "episodes" / "00-asset-catalog" / "stills" / ref_name,
        ]:
            if cand and cand.is_file():
                ref_path = cand
                break
        if ref_path:
            ruri = encoder.encode_file_resized(ref_path, 960, 960, max(78, min(82, encoder.quality)), cache_key=f"ref:{ref_name}")
            ref_cards.append(
                make_card(ruri, ref_name, kind="ref", note="reference still (Roblox Studio / catalog target)", tags=f"{ref_name} reference still", bbox="reference", cat="ref", snip_obj={"ref": ref_name})
            )

    # ---- Build Scale Ruler ----
    _, scale_table_html = build_scale_ruler(scale_table, consts, bboxes)
    scale_pane_inner = (
        '<div class="scale-controls">'
        '<button type="button" class="btn toggle-btn active" id="srToggleMeasured" data-target="measured-layer">Measured BBox Overlay</button>'
        '<button type="button" class="btn toggle-btn active" id="srToggleGuy" data-target="guy-ref">Guy 5.24u / 5.60u Lines</button>'
        '<button type="button" class="btn toggle-btn active" id="srToggleSeatTable" data-target="seat-table-ref">Seat / Table Z Lines</button>'
        '<button type="button" class="btn toggle-btn active" id="srToggleGuySil" data-target="guy-silhouette">Guy Silhouette</button>'
        "</div>"
        + scale_table_html
    )

    # ---- Build asset category sections ----
    # Archetypes (8 + Crowd)
    embedded_total = 0
    arch_cards_cats: list[str] = []
    base_rig = bboxes.get("guy") or (4.0, 1.288, 5.24)
    for aname in arch_keys:
        if aname == "BouxR6_Crowd":
            tp = crowd_thumb or find_file(thumbs_dir, ["BouxR6_Crowd", "crowd"])
            uri = encoder.encode_file_resized(tp, 380, 380, max(60, encoder.quality - 2)) if tp else make_placeholder_data_uri(aname)
            if tp:
                embedded_total += 1
            meas = bboxes.get("BouxR6_Crowd") or bboxes.get("crowd")
            bbox = fmt_dims(meas) if meas else "~350 polys · tier=crowd"
            note = "BouxR6_Crowd simplified crowd rig (tier='crowd', ~350 polys, muted palette)"
            snip = build_snippet(aname, cat_lists)
        else:
            tp = find_file(thumbs_dir, [aname])
            uri = encoder.encode_file_resized(tp, 380, 380, max(60, encoder.quality - 2)) if tp else make_placeholder_data_uri(aname)
            if tp:
                embedded_total += 1
            meas = bboxes.get(aname)
            if aname == "guy":
                bbox = f"{fmt_dims(base_rig)} (5.60u w/ hair)"
                note = "BouxR6 lead rig · 5.24u bare / 5.60u hair · 7-bone rig"
            elif meas:
                bbox = fmt_dims(meas)
                note = "BouxR6 archetype"
            else:
                ad = cat_lists["archetype_defs"].get(aname, {})
                sc = ad.get("scale", [1.0, 1.0, 1.0]) if isinstance(ad, dict) else [1.0, 1.0, 1.0]
                sx = float(sc[0]) if isinstance(sc, (list, tuple)) and sc else 1.0
                sy = float(sc[1]) if isinstance(sc, (list, tuple)) and len(sc) > 1 else sx
                sz = float(sc[2]) if isinstance(sc, (list, tuple)) and len(sc) > 2 else sx
                bbox = fmt_dims((round(base_rig[0] * sx, 2), round(base_rig[1] * sy, 2), round(base_rig[2] * sz, 2)))
                note = "BouxR6 archetype"
            snip = build_snippet(aname, cat_lists)
        arch_cards_cats.append(
            make_card(uri, aname, kind="asset", note=note, tags=f"{aname} archetype character", bbox=bbox, cat="archetype", snip_obj=snip)
        )
    arch_cards_html = f'<div class="grid">{"".join(arch_cards_cats)}</div>'

    # Optional outfits showcase inside Archetypes if generated by WP1
    if outfits_dir:
        outfit_files = sorted(p for p in outfits_dir.glob("*.png"))
        if outfit_files:
            outfit_cards = []
            for op in outfit_files:
                ouri = encoder.encode_file_resized(op, 256, 256, max(68, encoder.quality - 4))
                embedded_total += 1
                outfit_cards.append(
                    make_card(
                        ouri,
                        f"outfit_{op.stem}",
                        kind="asset",
                        note="512×512 RGBA torso print template",
                        tags=f"outfit {op.stem} archetype",
                        bbox="512×512 tex",
                        cat="outfit",
                        snip_obj={"archetype": "guy", "outfit": op.stem},
                    )
                )
            arch_cards_html += f'<h3 class="subhead">Outfits ({len(outfit_cards)})</h3><div class="grid faces">{"".join(outfit_cards)}</div>'

    # Hairs, Accessories, World Props, VFX & Props, Sets, Poses
    hair_cards, n = build_asset_cards_for_category(
        cat_lists["hairs"], thumbs_dir, encoder, scale_table, bboxes, cat_lists, hair_notes
    )
    embedded_total += n
    acc_cards, n = build_asset_cards_for_category(
        cat_lists["accessories"], thumbs_dir, encoder, scale_table, bboxes, cat_lists, acc_notes
    )
    embedded_total += n
    world_cards, n = build_asset_cards_for_category(
        cat_lists["world_props"], thumbs_dir, encoder, scale_table, bboxes, cat_lists, world_notes
    )
    embedded_total += n
    vfx_prop_keys = list(cat_lists["vfx"]) + list(cat_lists["props"])
    vfx_cards, n = build_asset_cards_for_category(
        vfx_prop_keys, thumbs_dir, encoder, scale_table, bboxes, cat_lists, vfx_notes
    )
    embedded_total += n
    set_cards, n = build_asset_cards_for_category(
        cat_lists["sets"], thumbs_dir, encoder, scale_table, bboxes, cat_lists,
        {s: ("indoor mood" if s in INDOOR_SETS else "day mood") for s in cat_lists["sets"]},
        is_set=True,
    )
    embedded_total += n
    pose_cards, n = build_asset_cards_for_category(
        cat_lists["poses"], thumbs_dir, encoder, scale_table, bboxes, cat_lists, pose_notes,
        is_pose=True,
        extra_bbox_dims={p: (base_rig[0], base_rig[1], base_rig[2]) for p in cat_lists["poses"]},
    )
    # Replace pose bbox text with pose ref if no measured
    pose_cards = [
        c if "meas " in c else c.replace(f'<span class="bbox">{fmt_dims(base_rig)}</span>', '<span class="bbox">pose · 5.24u ref</span>')
        for c in pose_cards
    ]
    embedded_total += n

    # ---- Anime Faces v2 (90 + 4-layer showcase row) ----
    anime_cards: list[str] = []
    rows_def = [("dark", ""), ("dark", "_bandage"), ("red", ""), ("blue", ""), ("green", ""), ("gold", "")]
    # Keep only colors present in catalog or default
    seen_colors = set(cat_lists["colors"])
    rows_def = [r for r in rows_def if r[0] in seen_colors]
    for color, suffix in rows_def:
        for expr in cat_lists["exprs"]:
            key = f"{color}_{expr}{suffix}"
            fp = None
            for cand in [
                anime_dir / f"{key}.png" if anime_dir else None,
                anime_dir / f"{key}.jpg" if anime_dir else None,
            ]:
                if cand and cand.is_file():
                    fp = cand
                    break
            if fp:
                uri = encoder.encode_file_resized(
                    fp, 192, 192, encoder.quality,
                    mode="contain", bg=(42, 46, 54), crop_box=(92, 190, 932, 900), fixed_canvas=True,
                )
                embedded_total += 1
            else:
                uri = make_placeholder_data_uri(key)
            snip = build_snippet(key, cat_lists, face_meta={"kind": "face", "face_key": key})
            anime_cards.append(
                make_card(
                    uri,
                    key,
                    kind="asset",
                    note="anime face v2 (1024² uniform crop)",
                    tags=f"{key} face anime {color} {expr} {suffix.strip('_')}",
                    bbox="1024×1024 tex",
                    cat="anime_face",
                    snip_obj=snip,
                )
            )

    # 4-layer showcase row (Brows · Eyes · Mouth · FX) + remaining layer assets
    layer_items: dict[str, list[tuple[str, str, pathlib.Path]]] = {"base_brows": [], "eyes": [], "mouth": [], "fx": []}
    if layers_dir:
        for grp in ("base_brows", "eyes", "mouth", "fx"):
            gdir = layers_dir / grp
            if not gdir.is_dir():
                continue
            for lp in sorted(gdir.glob("*.png")):
                if grp == "eyes" and not lp.stem.startswith("dark_"):
                    continue
                layer_items[grp].append((lp.stem, lp.name, lp))

    showcase_prefs = {
        "base_brows": ("angry", "determined"),
        "eyes": ("dark_narrow_fierce", "dark_open"),
        "mouth": ("shout_wide", "grin_open"),
        "fx": ("bandage", "blush"),
    }
    four_layer_cards: list[str] = []
    layer_cards: list[str] = []
    for grp in ("base_brows", "eyes", "mouth", "fx"):
        items = layer_items[grp]
        if not items:
            continue
        by_stem = {stem: (fname, path) for stem, fname, path in items}
        picked = next((by_stem[p] for p in showcase_prefs[grp] if p in by_stem), (items[0][1], items[0][2]))
        picked_stem = next(stem for stem, fname, _ in items if fname == picked[0])
        for stem, fname, path in items:
            uri = encoder.encode_file_resized(
                path, 192, 192, encoder.quality,
                mode="contain", bg=(42, 46, 54), crop_box=(92, 190, 932, 900), fixed_canvas=True,
            )
            embedded_total += 1
            lname = f"layer_{grp}_{stem}"
            is_pick = (stem == picked_stem)
            note = f"4-layer showcase · faces/layers/{grp}/{path.name}" if is_pick else f"faces/layers/{grp}/{path.name}"
            card_html = make_card(
                uri,
                lname,
                kind="asset",
                note=note,
                tags=f"{lname} face layer {grp} {stem}",
                bbox="1024×1024 mask",
                cat="face_layer",
                snip_obj=build_snippet(lname, cat_lists, face_meta={"kind": "layer", "layer_group": grp, "layer_name": stem}),
            )
            if is_pick:
                four_layer_cards.append(card_html)
            else:
                layer_cards.append(card_html)
    layer_section_html = ""
    if four_layer_cards or layer_cards:
        showcase_html = ""
        if four_layer_cards:
            showcase_html = (
                '<h3 class="subhead">4-Layer Compositor Showcase Row</h3>'
                '<div class="note" style="margin:-4px 0 8px">Z-order: dread_shadow → blush → eyes → brows (tinted) → bandage → mouth → tears_well/tears_stream/sweat_drop</div>'
                f'<div class="grid">{"".join(four_layer_cards)}</div>'
            )
        rest_html = (
            f'<h3 class="subhead">All Layer Assets ({len(layer_cards)})</h3><div class="grid faces">{"".join(layer_cards)}</div>'
            if layer_cards else ""
        )
        layer_section_html = showcase_html + rest_html
    else:
        layer_spec_text = (
            "Compositing Z-order: dread_shadow → blush → eyes → brows (tinted) → bandage → mouth → tears_well/tears_stream/sweat_drop\n"
            "• layers/base_brows/  (7 masks): relaxed, determined, angry, worried, raised_shock, smirk_asym, none\n"
            "• layers/eyes/        (50 PNGs = 5 colors × 10 states): open, half_lid, narrow_fierce, wide_shock, closed_happy, closed_wince, blink, side_smug, ko_cross, glow_power\n"
            "• layers/mouth/       (11 visemes, MY=755): neutral_line, smile_curve, smirk_asym, grin_open, shout_wide, frown_curve, grit_teeth, shock_o, talk_small, talk_mid, talk_open\n"
            "• layers/fx/          (6 flags): dread_shadow, blush, bandage, tears_well, tears_stream, sweat_drop\n"
            "(Layer PNGs not present in repo yet — WP2 generates assets/blender/faces/layers/**.)"
        )
        layer_section_html = (
            '<h3 class="subhead">4-Layer Compositor Spec</h3>'
            f'<pre class="code-block">{html.escape(layer_spec_text)}</pre>'
        )

    # ---- Legacy Faces ----
    legacy_files: list[pathlib.Path] = []
    if legacy_dir:
        legacy_files = sorted(
            p for p in legacy_dir.iterdir()
            if p.is_file() and p.suffix.lower() in (".png", ".jpg", ".jpeg")
        )
    legacy_cards: list[str] = []
    for lp in legacy_files:
        uri = encoder.encode_file_resized(
            lp, 192, 192, encoder.quality,
            mode="contain", bg=(42, 46, 54), fixed_canvas=True,
        )
        embedded_total += 1
        snip = build_snippet(lp.stem, cat_lists)
        legacy_cards.append(
            make_card(
                uri,
                lp.stem,
                kind="asset",
                note="legacy studio face (uniform contain)",
                tags=f"{lp.stem} legacy face",
                bbox="192×192 card",
                cat="legacy_face",
                snip_obj=snip,
            )
        )
    # ---- Overlays v2 ----
    overlay_files = collect_overlay_files()
    overlay_cards: list[str] = []
    for op in overlay_files:
        uri = encoder.encode_overlay_checker(op, w=360, h=640, quality=min(86, encoder.quality + 2))
        embedded_total += 1
        snip = build_snippet(op.stem, cat_lists, overlay_type=op.stem)
        overlay_cards.append(
            make_card(
                uri,
                op.stem,
                kind="asset",
                note="overlay preview · 1080×1920 (9:16) on dark checker",
                tags=f"{op.stem} overlay hud",
                bbox="1080×1920 9:16",
                cat="overlay",
                snip_obj=snip,
            )
        )
    # ---- Build tabs & panes ----
    overview_extra = ""
    if ref_cards:
        overview_extra = f'<h3 class="subhead">Reference Stills</h3><div class="grid wide">{"".join(ref_cards)}</div>'

    sections = [
        ("overview", "Overview / Sheets", f'<div class="grid wide">{"".join(overview_cards)}</div>{overview_extra}'),
        ("scale", "Scale Ruler", scale_pane_inner),
        ("archetypes", "Archetypes (8+Crowd)", arch_cards_html),
        ("hairs", "Hairs (8)", f'<div class="grid">{"".join(hair_cards)}</div>'),
        ("accessories", "Accessories (10)", f'<div class="grid">{"".join(acc_cards)}</div>'),
        ("world", "World Props (21)", f'<div class="grid">{"".join(world_cards)}</div>'),
        ("vfx", "VFX & Props (10)", f'<div class="grid">{"".join(vfx_cards)}</div>'),
        ("sets", "Sets (7)", f'<div class="grid wide">{"".join(set_cards)}</div>'),
        ("anime", "Anime Faces v2 (90 + Layers)", f'<div class="grid faces">{"".join(anime_cards)}</div>{layer_section_html}'),
        ("overlays", "Overlays v2 (8)", f'<div class="grid wide ov-grid">{"".join(overlay_cards)}</div>'),
        ("poses", "Poses (13)", f'<div class="grid">{"".join(pose_cards)}</div>'),
        ("legacy", "Legacy Faces (31)", f'<div class="grid faces">{"".join(legacy_cards)}</div>'),
        ("choreo", "Choreo & Audio", render_choreo_audio_tab(cat_lists)),
    ]

    tabs_html = "".join(
        f'<button type="button" class="tab{" active" if i == 0 else ""}" data-tab="{sid}">'
        f'<span class="tab-label">{html.escape(label)}</span>'
        f'<span class="tab-count" data-pane="{sid}"></span></button>'
        for i, (sid, label, _) in enumerate(sections)
    )
    panes_html = "".join(
        f'<section id="pane-{sid}" class="tabpane{" active" if i == 0 else ""}" data-tab="{sid}">'
        f'<div class="pane-head"><h2>{html.escape(label)}</h2></div>{body}</section>'
        for i, (sid, label, body) in enumerate(sections)
    )

    # Count images actually emitted in HTML
    img_count = 0

    css_js_page = f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>In This Town — Asset Preview Gallery v2</title>
<style>
:root {{
  --bg:#0e1116; --panel:#141821; --card:#171c26; --border:#273042; --border2:#333e54;
  --text:#e9eef7; --muted:#93a0b5; --accent:#3b82f6; --cyan:#4cc9f0; --mint:#5ce6a0;
  --gold:#f5c842; --coral:#f05248; --font:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
  --mono:ui-monospace,"SFMono-Regular",Menlo,Consolas,monospace;
}}
* {{ box-sizing:border-box; }}
body {{ margin:0; font:14px/1.45 var(--font); background:var(--bg); color:var(--text); }}
header {{ position:sticky; top:0; z-index:10; background:rgba(17,21,29,.97); backdrop-filter:blur(8px);
  border-bottom:1px solid var(--border); padding:10px 16px 12px; }}
.top-row {{ display:flex; flex-wrap:wrap; align-items:center; gap:10px; justify-content:space-between; }}
h1 {{ font-size:17px; margin:0; letter-spacing:.2px; }}
.meta-pills {{ display:flex; flex-wrap:wrap; gap:6px; }}
.meta-pill {{ font:11.5px/1.2 var(--mono); background:#1b2230; border:1px solid var(--border2);
  color:#c7d2e5; border-radius:6px; padding:4px 8px; }}
.meta-pill.ok {{ border-color:#1f6f4a; color:#8ff0bf; }}
.meta-pill.warn {{ border-color:#8a5a13; color:#fbd38d; }}
.search-row {{ display:flex; flex-wrap:wrap; align-items:center; gap:8px; margin-top:8px; }}
#q {{ width:min(420px,100%); background:#1b2230; border:1px solid var(--border2); color:#fff;
  border-radius:8px; padding:7px 11px; font-size:13px; outline:none; }}
#q:focus {{ border-color:var(--accent); box-shadow:0 0 0 2px rgba(59,130,246,.25); }}
#searchInfo {{ font:12px/1.2 var(--mono); color:var(--muted); }}
nav#tabs {{ display:flex; flex-wrap:wrap; gap:6px; margin-top:9px; }}
.tab {{ display:inline-flex; align-items:center; gap:6px; background:#1b2230; color:#cfd8e8;
  border:1px solid var(--border2); border-radius:999px; padding:5px 11px; cursor:pointer;
  font:12.5px/1.2 var(--font); transition:background .12s,border-color .12s; }}
.tab:hover {{ background:#232c3f; border-color:#465575; }}
.tab.active {{ background:var(--accent); color:#fff; border-color:var(--accent); font-weight:600; }}
.tab.no-hit {{ opacity:.42; }}
.tab-count {{ font:10.5px/1 var(--mono); opacity:.85; background:rgba(0,0,0,.25);
  border-radius:99px; padding:2px 5px; display:none; }}
.tab-count.show {{ display:inline-block; }}
main {{ padding:16px; max-width:1920px; margin:0 auto; }}
.tabpane {{ display:none; }}
.tabpane.active {{ display:block; }}
.pane-head {{ display:flex; align-items:baseline; gap:10px; margin:0 0 12px; }}
.pane-head h2 {{ font-size:16px; margin:0; color:#f1f5fc; }}
h3.subhead {{ font-size:14px; margin:20px 0 10px; color:#d6e0f0; border-left:3px solid var(--accent); padding-left:8px; }}
h4 {{ font-size:12.5px; margin:14px 0 6px; color:var(--muted); text-transform:uppercase; letter-spacing:.4px; }}
#noResults {{ display:none; background:#1a1f2b; border:1px dashed var(--border2); color:#cbd5e1;
  border-radius:10px; padding:18px; margin-bottom:14px; font:13px/1.4 var(--mono); }}
#noResults.show {{ display:block; }}
.grid {{ display:grid; grid-template-columns:repeat(auto-fill,minmax(205px,1fr)); gap:12px; }}
.grid.wide {{ grid-template-columns:repeat(auto-fill,minmax(330px,1fr)); }}
.grid.ov-grid {{ grid-template-columns:repeat(auto-fill,minmax(240px,1fr)); }}
.grid.faces {{ grid-template-columns:repeat(auto-fill,minmax(132px,1fr)); gap:9px; margin-top:10px; }}
.card {{ margin:0; background:var(--card); border:1px solid var(--border); border-radius:10px;
  overflow:hidden; display:flex; flex-direction:column; }}
.card:hover {{ border-color:#465778; }}
.card img {{ width:100%; height:192px; object-fit:contain; background:#d4d7dd; display:block; cursor:zoom-in; }}
.grid.wide .card img {{ height:232px; }}
.grid.ov-grid .card img {{ height:260px; background:#242a36; }}
.grid.faces .card img {{ height:128px; background:#20242d; }}
.card figcaption {{ padding:7px 9px 8px; flex:1; display:flex; flex-direction:column; gap:4px; }}
.card-head {{ display:flex; align-items:flex-start; justify-content:space-between; gap:6px; }}
.card-name {{ font:12.5px/1.3 var(--mono); font-weight:600; word-break:break-word; color:#eef3fb; }}
.bbox {{ font:10.5px/1.25 var(--mono); color:#a9c4f5; background:#1c2638; border:1px solid #2e4060;
  border-radius:5px; padding:2px 5px; white-space:nowrap; flex-shrink:0; }}
.note {{ font-size:11.5px; color:var(--muted); line-height:1.35; word-break:break-word; }}
pre.list, pre.code-block {{ background:#12161f; border:1px solid var(--border); border-radius:9px;
  padding:12px 14px; overflow:auto; font:12px/1.5 var(--mono); color:#dbe5f4; margin:0 0 12px; }}
.two-col {{ display:grid; grid-template-columns:repeat(auto-fit,minmax(360px,1fr)); gap:14px; }}
.panel {{ background:var(--panel); border:1px solid var(--border); border-radius:10px; padding:14px; }}
.chips {{ display:flex; flex-wrap:wrap; gap:6px; }}
.chip {{ font:11.5px/1.2 var(--mono); background:#1b2230; border:1px solid var(--border2);
  color:#cbd7eb; border-radius:6px; padding:4px 7px; }}
.chip b {{ color:var(--cyan); }}
.chip.one {{ border-color:#5a467a; }}
.chip.cam {{ border-color:#3b5d8a; }}
.chip.mood {{ border-color:#2f6f5b; }}
.chip.sfx {{ border-color:#7a5830; }}
.chip.bed {{ border-color:#3d5f8c; }}
.chip.ov {{ border-color:#784258; }}
.macro-list {{ display:flex; flex-direction:column; gap:7px; }}
.macro-row {{ display:flex; flex-wrap:wrap; align-items:center; gap:8px; background:#111620;
  border:1px solid var(--border); border-radius:7px; padding:6px 8px; }}
.macro-name {{ color:var(--cyan); font-weight:600; min-width:140px; }}
.macro-code {{ color:#cbd7eb; font-size:11.5px; overflow-x:auto; }}
.copy-wrap {{ position:relative; }}
.copy-btn {{ position:absolute; top:7px; right:8px; background:#253147; color:#e6eefc;
  border:1px solid #3d5178; border-radius:6px; padding:4px 9px; cursor:pointer; font:11.5px/1.2 var(--mono); }}
.copy-btn:hover {{ background:#314263; }}
.copy-btn.copied {{ background:#1d6f4a; border-color:#2f9c6a; color:#fff; }}
/* Scale ruler */
.scale-controls {{ display:flex; flex-wrap:wrap; gap:8px; margin-bottom:10px; }}
.btn {{ background:#1c2433; color:#cfd9ec; border:1px solid var(--border2); border-radius:7px;
  padding:6px 11px; cursor:pointer; font:12px/1.2 var(--font); }}
.btn:hover {{ background:#263248; }}
.btn.toggle-btn.active {{ background:#1f3f6e; border-color:#3b82f6; color:#fff; }}
.legend-row {{ display:flex; flex-wrap:wrap; gap:12px; align-items:center; margin-bottom:10px;
  font:12px/1.3 var(--mono); color:#c4d0e4; }}
.leg-item {{ display:inline-flex; align-items:center; gap:6px; }}
.leg-meta {{ color:var(--muted); margin-left:auto; font-size:11.5px; }}
.swatch {{ display:inline-block; width:16px; height:10px; border-radius:2px; }}
.swatch.dashed {{ background:transparent; border-top:2px dashed; height:0; }}
.swatch.hatched {{ background:repeating-linear-gradient(45deg,#fff 0,#fff 2px,transparent 2px,transparent 5px);
  border:1px dashed #fff; opacity:.75; }}
.svg-scroll {{ overflow-x:auto; background:var(--panel); border:1px solid var(--border);
  border-radius:10px; padding:8px; }}
.scale-svg {{ display:block; min-width:960px; width:100%; height:auto; }}
.scale-svg.hide-meas .measured-layer {{ display:none; }}
.scale-svg.hide-guy-ref .guy-ref {{ display:none; }}
.scale-svg.hide-seat-table-ref .seat-table-ref {{ display:none; }}
.scale-svg.hide-guy-silhouette .guy-layer {{ display:none; }}
.table-scroll {{ overflow-x:auto; margin-top:12px; background:var(--panel); border:1px solid var(--border);
  border-radius:10px; }}
.scale-table {{ width:100%; border-collapse:collapse; font-size:12.5px; }}
.scale-table th, .scale-table td {{ padding:7px 10px; border-bottom:1px solid var(--border); text-align:left; white-space:nowrap; }}
.scale-table th {{ background:#111620; color:#aebcd4; font:11.5px/1.2 var(--mono); text-transform:uppercase; letter-spacing:.3px; }}
.scale-table tr:last-child td {{ border-bottom:none; }}
.mono {{ font-family:var(--mono); }}
.pill {{ font:11px/1.2 var(--mono); border:1px solid; border-radius:99px; padding:2px 7px; color:#e6eefc; }}
.status.ok {{ color:#7cf0b4; font-weight:600; }}
.status.warn {{ color:#fbbf24; font-weight:600; }}
.status.muted {{ color:var(--muted); }}
.muted-cell {{ color:var(--muted); font-size:11.5px; white-space:normal !important; }}
/* Lightbox */
#lb {{ position:fixed; inset:0; background:rgba(4,7,12,.93); display:none; align-items:center;
  justify-content:center; z-index:50; padding:18px; }}
#lb.open {{ display:flex; }}
.lb-box {{ max-width:min(1100px,94vw); max-height:92vh; display:flex; flex-direction:column;
  gap:8px; background:#121620; border:1px solid var(--border2); border-radius:12px; padding:14px; }}
.lb-top {{ display:flex; align-items:center; justify-content:space-between; gap:12px; }}
#lbName {{ font:15px/1.3 var(--mono); font-weight:700; color:#f2f6fd; }}
#lbCat {{ font:11px/1.2 var(--mono); color:var(--muted); }}
#lbClose {{ background:#243047; color:#fff; border:1px solid #3d5178; border-radius:7px;
  padding:6px 11px; cursor:pointer; font:12.5px/1.2 var(--font); }}
#lbImg {{ max-width:min(980px,88vw); max-height:54vh; object-fit:contain; border-radius:8px;
  background:#1e232e; align-self:center; }}
.lb-info {{ display:flex; flex-wrap:wrap; align-items:center; gap:8px; margin-top:4px; }}
#lbBbox {{ font:11.5px/1.3 var(--mono); color:#a9c4f5; background:#1c2638;
  border:1px solid #2e4060; border-radius:5px; padding:2px 6px; }}
#lbNote {{ color:var(--muted); font-size:12.5px; margin:0; }}
.lb-snip-wrap {{ position:relative; }}
#lbSnip {{ background:#0c1018; border:1px solid var(--border); border-radius:8px; padding:10px 12px;
  margin:0; font:12px/1.45 var(--mono); color:#d7e3f5; max-height:20vh; overflow:auto; white-space:pre; }}
#lbCopy {{ background:#234f91; color:#fff; border:1px solid #3b82f6; border-radius:6px;
  padding:4px 10px; cursor:pointer; font:11.5px/1.2 var(--mono); margin-left:8px; }}
#lbCopy:hover {{ background:#2f63b3; }}
#lbCopy.copied {{ background:#1d6f4a; border-color:#2f9c6a; }}
.lb-snip-head {{ display:flex; align-items:center; justify-content:space-between; margin-bottom:5px; }}
.lb-snip-title {{ font:11.5px/1.2 var(--mono); color:var(--muted); text-transform:uppercase; letter-spacing:.4px; }}
@media (max-width:640px) {{
  main {{ padding:10px; }}
  .grid {{ grid-template-columns:repeat(auto-fill,minmax(150px,1fr)); gap:9px; }}
  .card img {{ height:150px; }}
  .grid.faces {{ grid-template-columns:repeat(auto-fill,minmax(100px,1fr)); }}
  .grid.faces .card img {{ height:100px; }}
}}
</style>
</head>
<body>
<header>
  <div class="top-row">
    <h1>In This Town — Asset Preview Gallery v2</h1>
    <div class="meta-pills">
      <span class="meta-pill ok">__IMG_COUNT__ embedded data-URI images</span>
      <span class="meta-pill">self-contained HTML · eager decode</span>
      <span class="meta-pill">{html.escape(fmt_num(consts.get('GUY_HEIGHT', 5.24)))}u / {html.escape(fmt_num(consts.get('GUY_HEIGHT_WITH_HAIR', 5.60)))}u guy ref</span>
      <span class="meta-pill">{len(overlay_files)} overlays · {len(anime_cards)} anime faces · {len(legacy_cards)} legacy faces</span>
    </div>
  </div>
  <div class="search-row">
    <input id="q" type="search" placeholder="Search assets… (e.g. crown, env_dog, smile, door_res)" autocomplete="off">
    <span id="searchInfo"></span>
  </div>
  <nav id="tabs" role="tablist">{tabs_html}</nav>
</header>
<main>
  <div id="noResults">No assets matched your search query. Clear the search box to return to your tab.</div>
  {panes_html}
</main>
<div id="lb" role="dialog" aria-modal="true" aria-label="Asset zoom lightbox">
  <div class="lb-box">
    <div class="lb-top">
      <div><div id="lbName"></div><div id="lbCat"></div></div>
      <button type="button" id="lbClose">✕ Close (Esc)</button>
    </div>
    <img id="lbImg" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" alt="">
    <div class="lb-info">
      <span id="lbBbox"></span>
      <p id="lbNote"></p>
    </div>
    <div class="lb-snip-wrap">
      <div class="lb-snip-head">
        <span class="lb-snip-title">episode.json snippet</span>
        <button type="button" id="lbCopy">Copy episode.json</button>
      </div>
      <pre id="lbSnip"></pre>
    </div>
  </div>
</div>
<script>
(function() {{
  const tabs = Array.from(document.querySelectorAll('.tab'));
  const panes = {{}};
  document.querySelectorAll('.tabpane').forEach(p => {{ panes[p.dataset.tab] = p; }});
  const cards = Array.from(document.querySelectorAll('.card'));
  const countEls = {{}};
  document.querySelectorAll('.tab-count').forEach(el => {{ countEls[el.dataset.pane] = el; }});

  // Populate per-tab asset counts
  Object.entries(panes).forEach(([id, pane]) => {{
    const assetCards = pane.querySelectorAll('.card[data-kind="asset"]').length;
    const allCards = pane.querySelectorAll('.card').length;
    const el = countEls[id];
    if (el) {{
      el.textContent = String(assetCards || allCards);
      el.classList.add('show');
    }}
  }});

  let rememberedTab = 'overview';
  let activeTab = 'overview';
  let searching = false;

  function show(id, fromUser) {{
    if (!panes[id]) return;
    if (fromUser) rememberedTab = id;
    activeTab = id;
    tabs.forEach(t => t.classList.toggle('active', t.dataset.tab === id));
    if (!searching) {{
      Object.entries(panes).forEach(([key, p]) => {{
        p.style.display = '';
        p.classList.toggle('active', key === id);
        p.classList.remove('search-hidden');
      }});
    }}
  }}

  tabs.forEach(t => {{
    t.addEventListener('click', () => {{
      const id = t.dataset.tab;
      if (searching) {{
        rememberedTab = id;
        activeTab = id;
        tabs.forEach(x => x.classList.toggle('active', x.dataset.tab === id));
        Object.entries(panes).forEach(([key, p]) => {{
          if (key === id) {{
            p.classList.add('active');
            p.style.display = p.dataset.hasHit === '0' ? 'none' : '';
          }} else {{
            p.classList.remove('active');
            p.style.display = 'none';
          }}
        }});
      }} else {{
        show(id, true);
      }}
    }});
  }});

  // Clear-search restoration: preserve remembered tab, wipe inline display styles
  const q = document.getElementById('q');
  const noRes = document.getElementById('noResults');
  const searchInfo = document.getElementById('searchInfo');
  const totalSearchable = cards.filter(c => c.dataset.kind === 'asset' || c.dataset.kind === 'sheet').length;

  function resetSearch() {{
    searching = false;
    cards.forEach(c => {{ c.style.display = ''; }});
    Object.values(panes).forEach(p => {{
      p.style.display = '';
      p.classList.remove('active', 'search-hidden');
      p.dataset.hasHit = '';
    }});
    tabs.forEach(t => t.classList.remove('no-hit'));
    noRes.classList.remove('show');
    searchInfo.textContent = '';
    show(rememberedTab, false);
  }}

  function runSearch(raw) {{
    const s = raw.toLowerCase().trim();
    if (!s) {{
      resetSearch();
      return;
    }}
    searching = true;
    let totalHits = 0;
    const hitPanes = {{}};

    Object.entries(panes).forEach(([id, pane]) => {{
      let any = false;
      pane.querySelectorAll('.card').forEach(c => {{
        const hay = ((c.dataset.name || '') + ' ' + (c.dataset.tags || '') + ' ' + (c.querySelector('.note')?.textContent || '')).toLowerCase();
        const hit = hay.includes(s);
        c.style.display = hit ? '' : 'none';
        if (hit) {{
          any = true;
          totalHits++;
        }}
      }});
      hitPanes[id] = any;
      pane.dataset.hasHit = any ? '1' : '0';
      pane.classList.remove('active');
      pane.style.display = 'none';
    }});

    tabs.forEach(t => {{
      t.classList.toggle('no-hit', !hitPanes[t.dataset.tab]);
    }});

    if (totalHits === 0) {{
      noRes.classList.add('show');
      searchInfo.textContent = '0 matches';
      return;
    }}
    noRes.classList.remove('show');
    searchInfo.textContent = totalHits + ' of ' + totalSearchable + ' matches';

    let target = activeTab;
    if (!hitPanes[target]) {{
      target = Object.keys(panes).find(id => hitPanes[id]) || rememberedTab;
    }}
    activeTab = target;
    tabs.forEach(t => t.classList.toggle('active', t.dataset.tab === target));
    const pane = panes[target];
    pane.classList.add('active');
    pane.style.display = '';
  }}

  q.addEventListener('input', () => runSearch(q.value));
  q.addEventListener('search', () => {{
    if (!q.value.trim()) resetSearch();
  }});

  // Scale ruler toggles
  const srSvg = document.getElementById('scale-ruler-svg');
  if (srSvg) {{
    const toggles = [
      ['srToggleMeasured', 'hide-meas'],
      ['srToggleGuy', 'hide-guy-ref'],
      ['srToggleSeatTable', 'hide-seat-table-ref'],
      ['srToggleGuySil', 'hide-guy-silhouette'],
    ];
    toggles.forEach(([btnId, cls]) => {{
      const btn = document.getElementById(btnId);
      if (!btn) return;
      btn.addEventListener('click', () => {{
        const active = btn.classList.toggle('active');
        srSvg.classList.toggle(cls, !active);
      }});
    }});
  }}

  // Lightbox
  const lb = document.getElementById('lb');
  const lbImg = document.getElementById('lbImg');
  const lbName = document.getElementById('lbName');
  const lbCat = document.getElementById('lbCat');
  const lbBbox = document.getElementById('lbBbox');
  const lbNote = document.getElementById('lbNote');
  const lbSnip = document.getElementById('lbSnip');
  const lbCopy = document.getElementById('lbCopy');

  function prettySnip(raw) {{
    if (!raw) return '{{}}';
    try {{ return JSON.stringify(JSON.parse(raw), null, 2); }}
    catch (e) {{ return raw; }}
  }}

  document.addEventListener('click', e => {{
    const img = e.target.closest('.card img');
    if (!img) return;
    lbImg.src = img.src;
    lbName.textContent = img.dataset.name || '';
    lbCat.textContent = img.dataset.cat ? ('category: ' + img.dataset.cat) : '';
    lbBbox.textContent = img.dataset.bbox || '';
    lbBbox.style.display = img.dataset.bbox ? '' : 'none';
    lbNote.textContent = img.dataset.note || '';
    lbSnip.textContent = prettySnip(img.dataset.snip);
    lbCopy.textContent = 'Copy episode.json';
    lbCopy.classList.remove('copied');
    lb.classList.add('open');
  }});

  function closeLb() {{ lb.classList.remove('open'); }}
  document.getElementById('lbClose').addEventListener('click', closeLb);
  lb.addEventListener('click', e => {{ if (e.target === lb) closeLb(); }});
  window.addEventListener('keydown', e => {{ if (e.key === 'Escape') closeLb(); }});

  async function copyText(text) {{
    let ok = false;
    try {{
      if (navigator.clipboard && navigator.clipboard.writeText) {{
        await navigator.clipboard.writeText(text);
        ok = true;
      }}
    }} catch (err) {{}}
    if (!ok) {{
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {{ ok = document.execCommand('copy'); }} catch (err) {{}}
      document.body.removeChild(ta);
    }}
    return ok;
  }}

  lbCopy.addEventListener('click', async () => {{
    const ok = await copyText(lbSnip.textContent || '');
    lbCopy.textContent = ok ? '✓ Copied!' : 'Select & Ctrl+C';
    lbCopy.classList.toggle('copied', ok);
    setTimeout(() => {{
      lbCopy.textContent = 'Copy episode.json';
      lbCopy.classList.remove('copied');
    }}, 1600);
  }});

  document.querySelectorAll('.copy-btn[data-copy]').forEach(btn => {{
    btn.addEventListener('click', async () => {{
      const target = document.getElementById(btn.dataset.copy);
      if (!target) return;
      const ok = await copyText(target.textContent || '');
      const orig = btn.dataset.orig || btn.textContent;
      btn.dataset.orig = orig;
      btn.textContent = ok ? '✓ Copied!' : 'Select & Ctrl+C';
      btn.classList.toggle('copied', ok);
      setTimeout(() => {{
        btn.textContent = orig;
        btn.classList.remove('copied');
      }}, 1600);
    }});
  }});

  show('overview', false);
}})();
</script>
</body>
</html>
"""
    page = css_js_page
    img_count = len(re.findall(r'<img\b[^>]*\bsrc="data:image/', page))
    page = page.replace("__IMG_COUNT__", str(img_count))
    stats = {
        "img_count": img_count,
        "embedded_total": embedded_total,
        "anime_faces": len(anime_cards),
        "layer_cards": len(four_layer_cards) + len(layer_cards),
        "legacy_faces": len(legacy_cards),
        "overlay_files": len(overlay_files),
        "scale_rows": len(scale_table),
        "bboxes": len(bboxes),
    }
    return page, stats


def main(argv: Optional[list[str]] = None) -> int:
    args = parse_args(argv)
    out_path = resolve_out_path(args.out, args.allow_in_repo)
    Image, ImageDraw, ImageFont, ImageOps = require_pillow()

    t0 = time.time()
    maybe_render_thumbs(args)
    catalog = load_catalog(args.catalog)
    encoder = ImageEncoder(Image, ImageDraw, ImageFont, ImageOps, quality=args.quality)
    page, stats = build_html(args, encoder, catalog)
    page_bytes = page.encode("utf-8")

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_bytes(page_bytes)
    mb = len(page_bytes) / (1024 * 1024)

    print(
        f"[gallery] wrote {out_path} ({len(page_bytes):,} bytes = {mb:.2f} MB) "
        f"in {time.time() - t0:.1f}s"
    )
    print(
        f"[gallery] embedded data-URI images={stats['img_count']} "
        f"(assets={stats['embedded_total']}, sheets+refs included; "
        f"anime_faces={stats['anime_faces']}, layers={stats['layer_cards']}, "
        f"legacy_faces={stats['legacy_faces']}, overlays={stats['overlay_files']}, "
        f"bboxes_loaded={stats['bboxes']})"
    )
    if mb > 6.0:
        print(
            f"WARNING: gallery is {mb:.2f} MB (> 6.0 MB budget). "
            "Lower --quality or trim oversized source images.",
            file=sys.stderr,
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
