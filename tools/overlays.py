#!/usr/bin/env python3
"""2D motion-graphics overlay generators (Haaru-style polish) for Boux.

Produces transparent RGBA PNG overlays (or composites onto frames) for:
  - Anime radial / horizontal speed lines
  - Top-of-frame charge / health icon bar (draining green -> grey)
  - Pop-in hit counters ("1", "3", "50")
  - Full-screen Ranking / Stat UI cards ("ACADEMY RANKING")

Can be imported by assemble.py/render.py or run standalone to preview overlays.
"""
import math, pathlib
from PIL import Image, ImageDraw, ImageFont


def _font(size: int):
    for p in (
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
        "/Library/Fonts/Arial Bold.ttf",
    ):
        if pathlib.Path(p).exists():
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()


def speedlines_radial(size=(1080, 1920), count=36, inner_frac=0.36, alpha=215) -> Image.Image:
    """Crisp white anime radial action lines around frame edges."""
    w, h = size
    cx, cy = w / 2, h / 2
    rmax = math.hypot(cx, cy) * 1.05
    rmin = min(w, h) * inner_frac
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    for i in range(count):
        ang = (2 * math.pi * i) / count + (0.04 if i % 2 else -0.02)
        da = 0.016 if i % 3 else 0.026
        r0 = rmin * (0.92 + 0.16 * ((i * 7) % 5) / 4.0)
        p0 = (cx + math.cos(ang) * r0, cy + math.sin(ang) * r0)
        p1 = (cx + math.cos(ang - da) * rmax, cy + math.sin(ang - da) * rmax)
        p2 = (cx + math.cos(ang + da) * rmax, cy + math.sin(ang + da) * rmax)
        d.polygon([p0, p1, p2], fill=(255, 255, 255, alpha))
    return im


def speedlines_horiz(size=(1080, 1920), count=18, alpha=190) -> Image.Image:
    """Horizontal anime dash lines across the frame."""
    w, h = size
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    for i in range(count):
        y = int((i + 0.5) * h / count)
        thick = 5 if i % 3 else 10
        x0 = 0 if i % 2 == 0 else int(w * (0.18 + 0.12 * (i % 3)))
        x1 = int(w * (0.72 + 0.1 * (i % 3))) if i % 2 == 0 else w
        d.rectangle([x0, y - thick // 2, x1, y + thick // 2], fill=(255, 255, 255, alpha))
    return im


def charge_bar(size=(1080, 1920), total=8, active=8, color=(82, 238, 152, 255), y_frac=0.18) -> Image.Image:
    """Row of outlined '+' charge icons (active colored, spent grey)."""
    w, h = size
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    step = min(74, int((w * 0.72) / max(1, total)))
    rad = int(step * 0.36)
    arm = int(rad * 0.38)
    start_x = (w - (total - 1) * step) // 2
    cy = int(h * y_frac)
    for i in range(total):
        cx = start_x + i * step
        fill = color if i >= (total - active) else (120, 124, 134, 220)
        # Black outline behind plus
        for ox, oy in ((-4, 0), (4, 0), (0, -4), (0, 4), (-3, -3), (3, 3), (-3, 3), (3, -3)):
            d.rectangle([cx - arm + ox, cy - rad + oy, cx + arm + ox, cy + rad + oy], fill=(18, 18, 22, 255))
            d.rectangle([cx - rad + ox, cy - arm + oy, cx + rad + ox, cy + arm + oy], fill=(18, 18, 22, 255))
        d.rectangle([cx - arm, cy - rad, cx + arm, cy + rad], fill=fill)
        d.rectangle([cx - rad, cy - arm, cx + rad, cy + arm], fill=fill)
    return im


def hit_counter(text: str, size=(1080, 1920), pos=(0.22, 0.24), color=(255, 204, 52, 255)) -> Image.Image:
    """Bold outlined pop-in counter number/label."""
    w, h = size
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f = _font(132)
    x, y = int(w * pos[0]), int(h * pos[1])
    d.text((x, y), str(text), font=f, fill=color, stroke_width=14, stroke_fill=(16, 16, 20, 255), anchor="mm")
    return im


def ranking_card(title: str, rows: list[dict], size=(1080, 1920)) -> Image.Image:
    """Clean Haaru-style ranking card: rows=[{rank, label, stat, grade, highlight}]."""
    w, h = size
    im = Image.new("RGBA", (w, h), (26, 44, 96, 255))
    d = ImageDraw.Draw(im)
    # Subtle vertical stripes
    for x in range(0, w, 90):
        d.rectangle([x, 0, x + 44, h], fill=(32, 52, 110, 255))

    ft = _font(66 if w >= 1080 else 48)
    fr = _font(40)
    fs = _font(34)
    fg = _font(44)

    top_y = int(h * 0.20)
    d.text((w // 2, top_y), title.upper(), font=ft, fill=(255, 224, 92, 255),
           stroke_width=8, stroke_fill=(18, 24, 52, 255), anchor="mm")

    margin = int(w * 0.11)
    row_h = 112
    gap = 20
    y = top_y + 92
    for r in rows:
        hi = bool(r.get("highlight"))
        bg = (242, 246, 255, 255) if hi else (54, 78, 140, 235)
        fg_col = (24, 28, 44, 255) if hi else (240, 245, 255, 255)
        outline = (255, 86, 74, 255) if hi else (88, 116, 186, 255)
        d.rounded_rectangle([margin, y, w - margin, y + row_h], radius=24, fill=bg, outline=outline, width=6 if hi else 3)
        d.text((margin + 32, y + row_h // 2), str(r.get("rank", "")), font=fr, fill=fg_col, anchor="lm")
        d.text((margin + 135, y + row_h // 2), str(r.get("label", "")).upper(), font=fr, fill=fg_col, anchor="lm")
        d.text((w - margin - 130, y + row_h // 2), str(r.get("stat", "")), font=fs, fill=fg_col, anchor="rm")
        grade = str(r.get("grade", ""))
        gcol = (224, 54, 48, 255) if grade == "F" else (58, 198, 116, 255)
        cx, cy = w - margin - 62, y + row_h // 2
        d.ellipse([cx - 34, cy - 34, cx + 34, cy + 34], fill=gcol, outline=(255, 255, 255, 255), width=4)
        d.text((cx, cy), grade, font=fg, fill=(255, 255, 255, 255), anchor="mm")
        y += row_h + gap
    return im


if __name__ == "__main__":
    out = pathlib.Path(__file__).resolve().parent.parent / "assets" / "blender" / "overlays_preview"
    out.mkdir(parents=True, exist_ok=True)
    speedlines_radial().save(out / "speedlines_radial.png")
    charge_bar(total=8, active=5).save(out / "charge_bar.png")
    hit_counter("3").save(out / "hit_counter.png")
    ranking_card("TOWN RANKING", [
        {"rank": 1, "label": "SMILING", "stat": "Free", "grade": "S"},
        {"rank": 312, "label": "CRYING", "stat": "$500 / tear", "grade": "F", "highlight": True},
    ]).save(out / "ranking_card.png")
    print(f"Preview overlays written -> {out}")
