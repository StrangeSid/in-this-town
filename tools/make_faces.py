#!/usr/bin/env python3
"""Draw original face set (male/female) as 1024x1024 transparent PNGs into faces/.

Layout (matches pipeline guidance): eyes ~42% height, mouth ~65%, features in middle 70%.
Each expression: eye style, brow angles (deg, inner-up positive for worried/sad), mouth style.
"""
import math, pathlib
from PIL import Image, ImageDraw

S = 1024
BLACK = (24, 24, 28, 255)
WHITE = (255, 255, 255, 255)
TONGUE = (232, 110, 130, 255)
TEAR = (80, 165, 255, 255)
EY = 430          # eye centre y (42%)
EX = 170          # eye centre offset from middle
MY = 690          # mouth centre y

def bar(d, cx, cy, length, thick, angle_deg):
    """Thick rounded bar rotated by angle (image coords, y down)."""
    a = math.radians(angle_deg)
    ux, uy = math.cos(a), math.sin(a)
    vx, vy = -uy, ux
    pts = []
    for (su, sv) in [(length/2, thick/2), (length/2, -thick/2), (-length/2, -thick/2), (-length/2, thick/2)]:
        pts.append((cx + ux*su + vx*sv, cy + uy*su + vy*sv))
    d.polygon(pts, fill=BLACK)
    for s in (1, -1):
        ex, ey2 = cx + ux*length/2*s, cy + uy*length/2*s
        r = thick/2
        d.ellipse([ex-r, ey2-r, ex+r, ey2+r], fill=BLACK)

def eye(d, cx, style, female):
    cy = EY
    if style == "oval":
        d.ellipse([cx-42, cy-62, cx+42, cy+62], fill=BLACK)
        d.ellipse([cx+8, cy-34, cx+30, cy-12], fill=WHITE)
    elif style == "happy_closed":
        d.arc([cx-48, cy-52, cx+48, cy+52], 180, 360, fill=BLACK, width=30)
    elif style == "blink":
        bar(d, cx, cy, 92, 22, 0)
    elif style == "tiny_pupil":
        d.ellipse([cx-52, cy-66, cx+52, cy+66], fill=WHITE, outline=BLACK, width=10)
        d.ellipse([cx-16, cy-16, cx+16, cy+16], fill=BLACK)
    if female and style in ("oval", "tiny_pupil"):
        # lashes: two clean flicks at outer-top corner
        side = -1 if cx < 512 else 1
        x0, y0 = cx + side*38, cy - 56
        d.line([x0, y0, x0 + side*26, y0 - 22], fill=BLACK, width=11)
        d.line([x0 + side*4, y0 + 16, x0 + side*24, y0 - 2], fill=BLACK, width=11)

def tear_streak(d, cx):
    # tapered streak from lower eye down cheek + drop
    d.polygon([(cx-13, EY+52), (cx+13, EY+52), (cx+19, EY+215), (cx-19, EY+215)], fill=TEAR)
    d.ellipse([cx-21, EY+205, cx+21, EY+265], fill=TEAR)

def mouth(d, style):
    cx, cy = 512, MY
    if style == "line":
        bar(d, cx, cy, 150, 24, 0)
    elif style == "smile":
        d.arc([cx-150, cy-120, cx+150, cy+130], 15, 165, fill=BLACK, width=32)
    elif style == "smirk":
        d.arc([cx-130, cy-110, cx+170, cy+120], 10, 150, fill=BLACK, width=32)
    elif style == "frown":
        d.arc([cx-135, cy-60, cx+135, cy+170], 195, 345, fill=BLACK, width=32)
    elif style == "grin":
        d.pieslice([cx-145, cy-95, cx+145, cy+115], 0, 180, fill=BLACK)
        d.rectangle([cx-126, cy-4, cx+126, cy+40], fill=WHITE)
        for x in (-63, 0, 63):
            d.line([cx+x, cy-4, cx+x, cy+40], fill=BLACK, width=6)
    elif style == "laugh":
        d.pieslice([cx-160, cy-110, cx+160, cy+150], 0, 180, fill=BLACK)
        d.ellipse([cx-95, cy+30, cx+95, cy+118], fill=TONGUE)
        d.rectangle([cx-138, cy-4, cx+138, cy+42], fill=WHITE)
    elif style == "oval":
        d.ellipse([cx-52, cy-52, cx+52, cy+58], fill=BLACK)
    elif style == "oval_wide":
        d.ellipse([cx-72, cy-58, cx+72, cy+72], fill=BLACK)
    elif style == "o":
        d.ellipse([cx-44, cy-50, cx+44, cy+58], fill=BLACK)
    elif style == "wavy":
        pts = []
        for i in range(41):
            x = cx - 130 + i * 6.5
            y = cy + 16 * math.sin(i / 40 * math.pi * 3)
            pts.append((x, y))
        for (x, y) in pts:
            d.ellipse([x-13, y-13, x+13, y+13], fill=BLACK)
    elif style == "teeth":
        d.pieslice([cx-120, cy-80, cx+120, cy+90], 0, 180, fill=BLACK)
        d.rectangle([cx-102, cy-72, cx+102, cy-30], fill=WHITE)

EXPR = {
    # name: (eyes, brow_inner_up_deg, mouth, tear)
    "neutral": ("oval", 0, "line", False),
    "smile":   ("oval", 0, "smile", False),
    "grin":    ("oval", 0, "grin", False),
    "laugh":   ("happy_closed", 0, "laugh", False),
    "cry":     ("oval", 28, "wavy", True),
    "sad":     ("oval", 34, "frown", False),
    "worried": ("oval", 22, "line", False),
    "angry":   ("oval", -30, "line", False),
    "shocked": ("tiny_pupil", 12, "o", False),
    "smirk":   ("oval", 0, "smirk", False),
    "blink":   ("blink", 0, "smile", False),
    "talk_a":  ("oval", 0, "oval", False),
    "talk_b":  ("oval", 0, "oval_wide", False),
    "talk_c":  ("oval", 0, "teeth", False),
}

def draw(name, female):
    eyes, brow_up, mstyle, tear = EXPR[name]
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    thick = 20 if female else 27
    blen = 132 if female else 152
    for side, cx in ((-1, 512-EX), (1, 512+EX)):
        # brow: inner end up by brow_up deg. Left brow direction outer->inner = +x rising => angle -up; right brow +up
        ang = -brow_up if side < 0 else brow_up
        if name == "smirk" and side > 0:
            ang = -14  # one brow raised
        bar(d, cx, EY-118, blen, thick, ang)
        eye(d, cx, eyes, female)
        if tear:
            tear_streak(d, cx)
    mouth(d, mstyle)
    return img

if __name__ == "__main__":
    out = pathlib.Path("faces"); out.mkdir(exist_ok=True)
    for female, prefix in ((False, "m"), (True, "f")):
        for name in EXPR:
            draw(name, female).save(out / f"{prefix}_{name}.png")
    print("faces written:", len(list(out.glob('*.png'))), "->", out)
