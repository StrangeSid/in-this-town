#!/usr/bin/env python3
"""Build contact sheets and Blender-vs-Three.js comparison board for TJS1-001 deliverables."""
from __future__ import annotations

import argparse
import pathlib
import shutil
import subprocess
import tempfile

from PIL import Image, ImageDraw, ImageFont

ROOT = pathlib.Path("/Users/sid/Documents/proj/robux/in-this-town")
BLENDER_REF = pathlib.Path("/Users/sid/.gemini/antigravity/brain/b56a8c8b-9b13-4c72-a8ea-ee636f579aa7/asset-preview-v2")
DEFAULT_OUT = pathlib.Path("/Users/sid/.gemini/antigravity/brain/b56a8c8b-9b13-4c72-a8ea-ee636f579aa7/threejs-samples")


def font(size: int, bold: bool = False):
    cands = [
        ("/System/Library/Fonts/Avenir Next.ttc", 8 if bold else 0),
        ("/System/Library/Fonts/Supplemental/Arial Bold.ttf" if bold else "/System/Library/Fonts/Supplemental/Arial.ttf", 0),
        ("/System/Library/Fonts/Helvetica.ttc", 1 if bold else 0),
    ]
    for p, idx in cands:
        if pathlib.Path(p).exists():
            try:
                return ImageFont.truetype(p, size, index=idx)
            except Exception:
                try:
                    return ImageFont.truetype(p, size)
                except Exception:
                    pass
    return ImageFont.load_default()


def extract_frame(mp4: pathlib.Path, frame: int, dest: pathlib.Path):
    subprocess.run([
        "ffmpeg", "-y", "-v", "error", "-i", str(mp4),
        "-vf", f"select=eq(n\\,{frame})", "-vframes", "1", "-q:v", "2", str(dest),
    ], check=True)


def make_contact_sheet(mp4: pathlib.Path, picks: list[tuple[int, str]], out_png: pathlib.Path, cols=4, tile_w=480, tile_h=270):
    rows = (len(picks) + cols - 1) // cols
    label_h = 34
    gap = 6
    W = cols * tile_w + (cols + 1) * gap
    H = rows * (tile_h + label_h) + (rows + 1) * gap
    canvas = Image.new("RGB", (W, H), (14, 21, 37))
    draw = ImageDraw.Draw(canvas)
    f = font(15, bold=True)
    with tempfile.TemporaryDirectory(prefix="itt_sheet_") as td:
        td_p = pathlib.Path(td)
        for i, (fr, lbl) in enumerate(picks):
            fp = td_p / f"f{fr:03d}.jpg"
            extract_frame(mp4, fr, fp)
            im = Image.open(fp).convert("RGB").resize((tile_w, tile_h), Image.LANCZOS)
            x = gap + (i % cols) * (tile_w + gap)
            y = gap + (i // cols) * (tile_h + label_h + gap)
            canvas.paste(im, (x, y))
            draw.rectangle([x, y + tile_h, x + tile_w - 1, y + tile_h + label_h - 1], fill=(7, 10, 18))
            draw.rectangle([x + 8, y + tile_h + 6, x + 14, y + tile_h + label_h - 6], fill=(76, 201, 240))
            draw.text((x + 22, y + tile_h + 8), lbl, fill=(244, 239, 230), font=f)
    canvas.save(out_png)
    print(f"[sheet] {out_png.name} {canvas.size}")


def fit_tile(img: Image.Image, w: int, h: int, bg=(10, 13, 22)) -> Image.Image:
    im = img.convert("RGB")
    im.thumbnail((w, h), Image.LANCZOS)
    out = Image.new("RGB", (w, h), bg)
    out.paste(im, ((w - im.width) // 2, (h - im.height) // 2))
    return out


def make_compare_sheet(out_dir: pathlib.Path):
    """Compose high-res Blender vs Three.js side-by-side comparison sheet."""
    tjs_anim = out_dir / "tjs_anim_showcase.mp4"
    tjs_super = out_dir / "tjs_superpower_nsekai.mp4"
    bl_anim = BLENDER_REF / "anim_showcase_v2.mp4"
    bl_super = BLENDER_REF / "superpower_demo_v2.mp4"
    tjs_family = out_dir / "tjs_family_day.png"
    bl_family = BLENDER_REF / "C1_family.jpg"

    with tempfile.TemporaryDirectory(prefix="itt_cmp_") as td:
        td_p = pathlib.Path(td)
        extract_frame(bl_anim, 29, td_p / "bl_a1.jpg")
        extract_frame(bl_anim, 89, td_p / "bl_a2.jpg")
        extract_frame(tjs_anim, 29, td_p / "tjs_a1.jpg")
        extract_frame(tjs_anim, 89, td_p / "tjs_a2.jpg")
        extract_frame(bl_super, 23, td_p / "bl_sp_pwr.jpg")
        extract_frame(bl_super, 55, td_p / "bl_sp_beam.jpg")
        extract_frame(bl_super, 77, td_p / "bl_sp_flash.jpg")
        extract_frame(bl_super, 82, td_p / "bl_sp_price.jpg")
        extract_frame(tjs_super, 28, td_p / "tjs_sp_pwr.jpg")
        extract_frame(tjs_super, 56, td_p / "tjs_sp_beam.jpg")
        extract_frame(tjs_super, 48, td_p / "tjs_sp_flash.jpg")
        extract_frame(tjs_super, 86, td_p / "tjs_sp_price.jpg")

        W = 2320
        pad = 28
        gap = 16
        # Section heights:
        # Header 88
        # Sec 1: label 38 + 2 tiles (1128x635 each)
        # Sec 2: label 38 + 2 rows x 2 tiles (556x313 each)
        # Sec 3: label 38 + 2 rows x 4 portrait tiles (274x488 each) paired labels
        H = 88
        s1_h = 38 + 635 + 26
        s2_tile_w = (W - 2 * pad - 3 * gap) // 4
        s2_tile_h = int(s2_tile_w * 9 / 16)
        s2_h = 38 + 2 * (s2_tile_h + 30) + 26
        s3_tile_h = 488
        s3_tile_w = int(s3_tile_h * 9 / 16)
        s3_h = 38 + 2 * (s3_tile_h + 30) + 30
        H += s1_h + s2_h + s3_h

        canvas = Image.new("RGB", (W, H), (11, 14, 22))
        draw = ImageDraw.Draw(canvas)

        f_title = font(34, bold=True)
        f_sec = font(22, bold=True)
        f_lbl = font(16, bold=True)
        f_small = font(14, bold=False)

        # Header
        draw.rectangle([0, 0, W, 74], fill=(14, 21, 37))
        draw.rectangle([0, 74, W, 80], fill=(76, 201, 240))
        draw.text((pad, 18), "IN THIS TOWN v2 — BLENDER 5.3.1 EEVEE  vs  THREE.JS WEBGL2 (GLB SINGLE SOURCE OF TRUTH)", fill=(244, 239, 230), font=f_title)
        y = 96

        # Section 1: C1_family
        draw.rectangle([pad, y + 8, pad + 8, y + 30], fill=(245, 200, 66))
        draw.text((pad + 18, y + 6), "1. FAMILY LINEUP — C1_family (1920×1080 still)", fill=(245, 200, 66), font=f_sec)
        y += 42
        half_w = (W - 2 * pad - gap) // 2
        half_h = int(half_w * 9 / 16)
        t_bl = fit_tile(Image.open(bl_family), half_w, half_h)
        t_tj = fit_tile(Image.open(tjs_family), half_w, half_h)
        canvas.paste(t_bl, (pad, y))
        canvas.paste(t_tj, (pad + half_w + gap, y))
        draw.rectangle([pad, y, pad + 310, y + 28], fill=(7, 10, 18))
        draw.text((pad + 10, y + 5), "BLENDER 5.3.1 EEVEE", fill=(244, 239, 230), font=f_lbl)
        draw.rectangle([pad + half_w + gap, y, pad + half_w + gap + 285, y + 28], fill=(7, 10, 18))
        draw.text((pad + half_w + gap + 10, y + 5), "THREE.JS WebGL2 (Metal)", fill=(76, 201, 240), font=f_lbl)
        y += half_h + 30

        # Section 2: A1 + A2
        row_tile_w = (W - 2 * pad - gap) // 2
        row_tile_h = int(row_tile_w * 9 / 16)
        s2_h = 42 + 2 * (row_tile_h + 30) + 20
        s3_h = 42 + 2 * (s3_tile_h + 30) + 20
        # Rebuild canvas with exact heights
        H_exact = 96 + (42 + half_h + 26) + s2_h + s3_h + 10
        canvas = Image.new("RGB", (W, H_exact), (11, 14, 22))
        draw = ImageDraw.Draw(canvas)
        draw.rectangle([0, 0, W, 74], fill=(14, 21, 37))
        draw.rectangle([0, 74, W, 80], fill=(76, 201, 240))
        draw.text((pad, 18), "IN THIS TOWN v2 — BLENDER 5.3.1 EEVEE  vs  THREE.JS WEBGL2 (GLB SINGLE SOURCE OF TRUTH)", fill=(244, 239, 230), font=f_title)
        y = 96

        # Sec 1
        draw.rectangle([pad, y + 8, pad + 8, y + 30], fill=(245, 200, 66))
        draw.text((pad + 18, y + 6), "1. FAMILY LINEUP — C1_family (1920×1080 still)", fill=(245, 200, 66), font=f_sec)
        y += 42
        t_bl = fit_tile(Image.open(bl_family), half_w, half_h)
        t_tj = fit_tile(Image.open(tjs_family), half_w, half_h)
        canvas.paste(t_bl, (pad, y))
        canvas.paste(t_tj, (pad + half_w + gap, y))
        draw.rectangle([pad, y, pad + 290, y + 28], fill=(7, 10, 18))
        draw.text((pad + 10, y + 5), "BLENDER 5.3.1 EEVEE", fill=(244, 239, 230), font=f_lbl)
        draw.rectangle([pad + half_w + gap, y, pad + half_w + gap + 280, y + 28], fill=(7, 10, 18))
        draw.text((pad + half_w + gap + 10, y + 5), "THREE.JS WebGL2 (Metal)", fill=(76, 201, 240), font=f_lbl)
        y += half_h + 26

        # Sec 2
        draw.rectangle([pad, y + 8, pad + 8, y + 30], fill=(245, 200, 66))
        draw.text((pad + 18, y + 6), "2. ANIMATION SHOWCASE — A1_street_act + A2_living_room (1920×1080 @ 30fps)", fill=(245, 200, 66), font=f_sec)
        y += 42
        rows_s2 = [
            ("A1_street_act f29 — Blender", td_p / "bl_a1.jpg", "A1_street_act f29 — Three.js", td_p / "tjs_a1.jpg"),
            ("A2_living_room f89 — Blender", td_p / "bl_a2.jpg", "A2_living_room f89 — Three.js", td_p / "tjs_a2.jpg"),
        ]
        for l_lbl, l_path, r_lbl, r_path in rows_s2:
            tl = fit_tile(Image.open(l_path), row_tile_w, row_tile_h)
            tr = fit_tile(Image.open(r_path), row_tile_w, row_tile_h)
            canvas.paste(tl, (pad, y))
            canvas.paste(tr, (pad + row_tile_w + gap, y))
            draw.rectangle([pad, y, pad + 330, y + 28], fill=(7, 10, 18))
            draw.text((pad + 10, y + 5), l_lbl, fill=(244, 239, 230), font=f_lbl)
            draw.rectangle([pad + row_tile_w + gap, y, pad + row_tile_w + gap + 330, y + 28], fill=(7, 10, 18))
            draw.text((pad + row_tile_w + gap + 10, y + 5), r_lbl, fill=(76, 201, 240), font=f_lbl)
            y += row_tile_h + 12
        y += 10

        # Sec 3: Superpower 9:16 paired rows (4 tiles per row? 2 rows x 4 cols: [Bl, TJS, Bl, TJS])
        draw.rectangle([pad, y + 8, pad + 8, y + 30], fill=(245, 200, 66))
        draw.text((pad + 18, y + 6), "3. N.SEKAI ARENA SUPERPOWER DEMO (1080×1920 9:16 @ 30fps) — ¥100 BADGE • CHARGE BAR • BEAM • IMPACT FLASH • HIT COUNTER", fill=(245, 200, 66), font=f_sec)
        y += 42
        sup_rows = [
            [
                ("Blender f23: power_charge", td_p / "bl_sp_pwr.jpg", (244, 239, 230)),
                ("Three.js f28: power_up + charge_bar + ¥100", td_p / "tjs_sp_pwr.jpg", (76, 201, 240)),
                ("Blender f55: beam_cast", td_p / "bl_sp_beam.jpg", (244, 239, 230)),
                ("Three.js f56: beam + impact_burst + radial + hit", td_p / "tjs_sp_beam.jpg", (76, 201, 240)),
            ],
            [
                ("Blender f77: impact_double_flash", td_p / "bl_sp_flash.jpg", (244, 239, 230)),
                ("Three.js f48: white_double B&W frame", td_p / "tjs_sp_flash.jpg", (76, 201, 240)),
                ("Blender f82: price_reveal + speedlines", td_p / "bl_sp_price.jpg", (244, 239, 230)),
                ("Three.js f86: ¥100 CLASH + hit_counter", td_p / "tjs_sp_price.jpg", (76, 201, 240)),
            ],
        ]
        sw = (W - 2 * pad - 3 * gap) // 4
        for row in sup_rows:
            for ci, (lbl, fp, col) in enumerate(row):
                x = pad + ci * (sw + gap)
                tile = fit_tile(Image.open(fp), sw, s3_tile_h)
                canvas.paste(tile, (x, y))
                draw.rectangle([x, y, x + sw, y + 26], fill=(7, 10, 18))
                draw.text((x + 8, y + 4), lbl, fill=col, font=f_lbl)
            y += s3_tile_h + 12

        out_png = out_dir / "tjs_vs_blender_compare.png"
        canvas.save(out_png)
        print(f"[compare] {out_png.name} {canvas.size}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(DEFAULT_OUT))
    args = ap.parse_args()
    out_dir = pathlib.Path(args.out)

    # Sample 2 contact sheet (4x2)
    make_contact_sheet(
        out_dir / "tjs_anim_showcase.mp4",
        [
            (6,  "A1_street_act f6 — walk + wave + talk start"),
            (18, "A1_street_act f18 — kid jump_joy launch + girl wave"),
            (30, "A1_street_act f30 — kid jump_joy APEX + wave + talk"),
            (56, "A1_street_act f56 — end push-in"),
            (64, "A2_living_room f64 — indoor cozy orbit start"),
            (80, "A2_living_room f80 — sit_idle + talk_excited"),
            (98, "A2_living_room f98 — baby laugh + dog"),
            (114,"A2_living_room f114 — orbit end"),
        ],
        out_dir / "sheet_tjs_anim_showcase.png",
        cols=4, tile_w=480, tile_h=270,
    )

    # Sample 3 contact sheet (4x2)
    make_contact_sheet(
        out_dir / "tjs_superpower_nsekai.mp4",
        [
            (14, "f14 — chapter_tag + ¥100 price_badge + power_up"),
            (28, "f28 — power_up + charge_bar full + aura"),
            (46, "f46 — impact_flash white_double (2-frame flash)"),
            (48, "f48 — impact_flash B&W high-contrast beat"),
            (56, "f56 — beam + impact_burst + radial + hit 30"),
            (66, "f66 — knockback + smoke + hit 60 + BEAM CAST!"),
            (86, "f86 — ¥100 CLASH + hit_counter 100 climax"),
            (108,"f108 — hit_counter 100 starburst + ¥100 badge"),
        ],
        out_dir / "sheet_tjs_superpower_nsekai.png",
        cols=4, tile_w=270, tile_h=480,
    )

    make_compare_sheet(out_dir)


if __name__ == "__main__":
    main()
