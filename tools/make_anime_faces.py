#!/usr/bin/env python3
"""Generate Haaru-style crisp 2D anime face textures (1024x1024 RGBA PNGs).

Outputs into assets/blender/faces/<eye_color>_<expr>.png (plus default dark_*).
Designed for flat-lit UV face planes on beveled R6 rigs in Blender EEVEE.

Usage:
  .venv/bin/python tools/make_anime_faces.py
  .venv/bin/python tools/make_anime_faces.py --colors dark,red,blue,green,gold
"""
import argparse, math, pathlib
from PIL import Image, ImageDraw

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "assets" / "blender" / "faces"
S = 1024

INK = (22, 20, 26, 255)
WHITE = (255, 255, 255, 255)
BLUSH = (255, 130, 145, 95)
TEAR = (110, 195, 255, 235)
BANDAGE = (238, 212, 178, 255)
BANDAGE_EDGE = (176, 146, 114, 255)

IRIS_PALETTES = {
    "dark":  ((46, 48, 62, 255),  (88, 92, 114, 255)),
    "red":   ((185, 34, 42, 255), (245, 110, 72, 255)),
    "blue":  ((36, 112, 215, 255),(105, 196, 255, 255)),
    "green": ((32, 158, 96, 255), (102, 235, 165, 255)),
    "gold":  ((196, 132, 24, 255),(252, 212, 86, 255)),
}

EY = 510
EX = 210
MY = 765


def draw_thick_curve(d, pts, width, fill=INK):
    for a, b in zip(pts, pts[1:]):
        d.line([a, b], fill=fill, width=width)
    r = width / 2
    for x, y in pts:
        d.ellipse([x - r, y - r, x + r, y + r], fill=fill)


def draw_anime_eye(d, cx, side, style, iris_dark, iris_light):
    """Draw bold Haaru-style anime eye. side: -1 left, +1 right."""
    cy = EY
    if style == "closed_wince":
        pts = [(cx - side * 96, cy - 42), (cx + side * 58, cy), (cx - side * 96, cy + 42)]
        draw_thick_curve(d, pts, 28)
        return
    if style == "closed_happy":
        d.arc([cx - 88, cy - 64, cx + 88, cy + 68], 190, 350, fill=INK, width=30)
        return
    if style == "blink":
        draw_thick_curve(d, [(cx - 92, cy + 10), (cx, cy + 18), (cx + 92, cy + 10)], 26)
        return
    if style == "shock":
        d.ellipse([cx - 92, cy - 98, cx + 92, cy + 98], fill=WHITE, outline=INK, width=16)
        d.ellipse([cx - 22, cy - 22, cx + 22, cy + 22], fill=INK)
        d.ellipse([cx - 8, cy - 12, cx + 8, cy + 4], fill=WHITE)
        return

    w, h = 98, 82
    if style == "narrow":
        h = 60
    sclera = [
        (cx - side * w, cy + 12),
        (cx - side * (w * 0.5), cy - h),
        (cx + side * (w * 0.6), cy - h + 8),
        (cx + side * w, cy + 8),
        (cx + side * (w * 0.55), cy + h - 4),
        (cx - side * (w * 0.55), cy + h - 4),
    ]
    d.polygon(sclera, fill=WHITE)

    ir = 58 if style != "narrow" else 46
    ix = cx - side * 8
    iy = cy + 2
    d.ellipse([ix - ir, iy - ir, ix + ir, iy + ir], fill=iris_dark)
    d.pieslice([ix - ir + 8, iy - ir + 12, ix + ir - 8, iy + ir - 4], 15, 165, fill=iris_light)
    pr = int(ir * 0.44)
    d.ellipse([ix - pr, iy - pr, ix + pr, iy + pr], fill=INK)
    d.ellipse([ix - 30, iy - 34, ix - 6, iy - 10], fill=WHITE)
    d.ellipse([ix + 14, iy + 12, ix + 28, iy + 26], fill=WHITE)

    upper = [
        (cx - side * (w + 12), cy + 6),
        (cx - side * (w * 0.55), cy - h - 6),
        (cx + side * (w * 0.65), cy - h + 6),
        (cx + side * (w + 14), cy - 4),
    ]
    draw_thick_curve(d, upper, 26)
    lower = [
        (cx - side * (w * 0.65), cy + h - 4),
        (cx, cy + h + 2),
        (cx + side * (w * 0.6), cy + h - 6),
    ]
    draw_thick_curve(d, lower, 12)


def draw_brow(d, cx, side, tilt_deg, y_off=0):
    cy = EY - 138 + y_off
    ang = math.radians(-tilt_deg if side < 0 else tilt_deg)
    half = 92
    dx, dy = math.cos(ang) * half, math.sin(ang) * half
    draw_thick_curve(d, [(cx - dx, cy - dy), (cx + dx, cy + dy)], 22)


def draw_mouth(d, style):
    cx, cy = 512, MY
    if style == "neutral":
        draw_thick_curve(d, [(cx - 68, cy), (cx + 68, cy)], 18)
    elif style == "smile":
        d.arc([cx - 95, cy - 70, cx + 95, cy + 55], 18, 162, fill=INK, width=20)
    elif style == "smirk":
        draw_thick_curve(d, [(cx - 65, cy + 12), (cx + 10, cy + 6), (cx + 84, cy - 22)], 20)
    elif style == "frown":
        d.arc([cx - 80, cy - 10, cx + 80, cy + 105], 200, 340, fill=INK, width=20)
    elif style == "grit":
        d.rounded_rectangle([cx - 90, cy - 34, cx + 90, cy + 36], radius=24, fill=WHITE, outline=INK, width=16)
        d.line([cx - 82, cy + 2, cx + 82, cy + 2], fill=INK, width=10)
    elif style == "shout":
        d.rounded_rectangle([cx - 86, cy - 48, cx + 86, cy + 62], radius=36, fill=(145, 42, 56, 255), outline=INK, width=16)
        d.rectangle([cx - 68, cy - 40, cx + 68, cy - 12], fill=WHITE)
    elif style == "talk_a":
        d.ellipse([cx - 46, cy - 36, cx + 46, cy + 44], fill=(145, 42, 56, 255), outline=INK, width=15)
    elif style == "talk_b":
        d.rounded_rectangle([cx - 66, cy - 42, cx + 66, cy + 52], radius=30, fill=(145, 42, 56, 255), outline=INK, width=15)
        d.rectangle([cx - 50, cy - 34, cx + 50, cy - 10], fill=WHITE)
    elif style == "shock":
        d.rounded_rectangle([cx - 72, cy - 30, cx + 72, cy + 34], radius=26, fill=WHITE, outline=INK, width=16)


EXPRESSIONS = {
    # name: (eye_style, brow_tilt, mouth_style, extras)
    "neutral":    ("normal",       -4, "neutral", ()),
    "determined": ("narrow",      -22, "neutral", ()),
    "smile":      ("normal",        6, "smile",   ("blush",)),
    "smirk":      ("narrow",      -10, "smirk",   ()),
    "grin":       ("closed_happy",  8, "shout",   ("blush",)),
    "angry":      ("narrow",      -28, "grit",    ()),
    "shout":      ("normal",      -26, "shout",   ()),
    "shocked":    ("shock",        16, "shock",   ("sweat",)),
    "worried":    ("normal",       22, "frown",   ("sweat",)),
    "sad":        ("normal",       26, "frown",   ()),
    "cry":        ("normal",       28, "frown",   ("tears",)),
    "wince":      ("closed_wince",-14, "grit",    ()),
    "blink":      ("blink",         0, "neutral", ()),
    "talk_a":     ("normal",       -4, "talk_a",  ()),
    "talk_b":     ("normal",       -8, "talk_b",  ()),
}


def render_face(color_name: str, expr_name: str, bandage: bool = False) -> Image.Image:
    iris_dark, iris_light = IRIS_PALETTES[color_name]
    eye_style, brow_tilt, mouth_style, extras = EXPRESSIONS[expr_name]
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    if "blush" in extras:
        for cx in (512 - EX - 16, 512 + EX + 16):
            d.ellipse([cx - 58, EY + 74, cx + 58, EY + 124], fill=BLUSH)

    for side, cx in ((-1, 512 - EX), (1, 512 + EX)):
        draw_anime_eye(d, cx, side, eye_style, iris_dark, iris_light)
        tilt = brow_tilt
        if expr_name == "smirk" and side > 0:
            tilt = 12
        draw_brow(d, cx, side, tilt)
        if "tears" in extras:
            d.polygon([(cx - 14, EY + 64), (cx + 14, EY + 64), (cx + 22, EY + 225), (cx - 22, EY + 225)], fill=TEAR)
            d.ellipse([cx - 24, EY + 215, cx + 24, EY + 270], fill=TEAR)

    if "sweat" in extras:
        sx, sy = 512 + EX + 115, EY - 135
        d.polygon([(sx, sy - 48), (sx + 28, sy + 18), (sx - 28, sy + 18)], fill=TEAR)
        d.ellipse([sx - 28, sy - 4, sx + 28, sy + 46], fill=TEAR)

    if bandage:
        bx, by = 512 + EX + 25, EY + 108
        d.rounded_rectangle([bx - 54, by - 22, bx + 54, by + 22], radius=14, fill=BANDAGE, outline=INK, width=8)
        d.rectangle([bx - 22, by - 16, bx + 22, by + 16], fill=BANDAGE_EDGE)

    draw_mouth(d, mouth_style)
    return img


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--colors", default="dark,red,blue,green,gold", help="Comma-separated iris colors")
    ap.add_argument("--bandage-colors", default="dark", help="Also write *_bandage variants for these iris colors")
    args = ap.parse_args()

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    colors = [c.strip() for c in args.colors.split(",") if c.strip() in IRIS_PALETTES]
    bcolors = set(c.strip() for c in args.bandage_colors.split(",") if c.strip())
    count = 0
    for c in colors:
        for expr in EXPRESSIONS:
            render_face(c, expr, bandage=False).save(OUT_DIR / f"{c}_{expr}.png")
            count += 1
            if c in bcolors:
                render_face(c, expr, bandage=True).save(OUT_DIR / f"{c}_{expr}_bandage.png")
                count += 1
    print(f"Generated {count} anime face PNGs -> {OUT_DIR}")


if __name__ == "__main__":
    main()
