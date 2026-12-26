#!/usr/bin/env python3
"""2D motion-graphics overlay library v2 (Wonderhop x N.SEKAI x Haaru) for In This Town.

Upgraded to 2x supersampled AA rendering with tactile Wonderhop cards
(6px radius, 4px #070A12 keyline, hard +8px shadow, cubic-bezier(0.2,1.6,0.4,1)
overshoot pops, dual-band diagonal shine sweeps) crossed with N.SEKAI -10 deg
skewed ribbons.

Nine animated 30fps primitives (dynamic 9:16 & 16:9 safe):
  1. charge_bar         640x96 chamfered INK surface + 60px outlined '+'/bolt slots
  2. hit_counter        190px Arial Rounded Bold -5 deg + hard shadow + climax starburst
  3. price_badge        -10 deg dual-bar skewed ribbon + optional portrait/leader
  4. ranking_card       84% W INK panel over 65% dark vignette (no blue stripes!)
  5. chapter_tag        -10 deg 680x136 skewed ribbon + gold bottom lip
  6. speedlines_radial  52 irregular outer-thick -> inner-needle manga lines
  7. speedlines_horiz   24 asymmetric tapered streaks in top/bottom 26% bands only
  8. impact_flash       white_double / elemental_bloom / hard_cut_dip (DS1-002 timings)
  9. captions           rendered in assemble.py (Avenir Next Heavy index=8, 2x AA)

Public dispatcher used by assemble.py:
    render_overlay_frame(spec, rel_frame, fps=30, size=(1080, 1920), base_frame=None)

Can be run standalone (`python3 tools/overlays.py`) to regenerate preview PNGs in
`assets/blender/overlays_preview/`.
"""
from __future__ import annotations

import functools
import math
import pathlib
import random
from typing import Iterable, Sequence

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFont, ImageOps

# ---------------------------------------------------------------------------
# Design tokens (TECH_SPECS_V2.md §6.1)
# ---------------------------------------------------------------------------
TOKENS = {
    "INK_SURFACE":   (14, 21, 37, 230),     # #0E1525E6 (90% alpha)
    "CREAM_SURFACE": (244, 239, 230, 255),  # #F4EFE6FF
    "INK_OUTLINE":   (7, 10, 18, 255),      # #070A12FF
    "TEXT_CREAM":    (244, 239, 230, 255),  # #F4EFE6FF
    "POWER_CYAN":    (76, 201, 240, 255),   # #4CC9F0FF
    "HEAL_MINT":     (92, 230, 160, 255),   # #5CE6A0FF
    "GOLD_PRESTIGE": (245, 200, 66, 255),   # #F5C842FF
    "ALERT_CORAL":   (240, 82, 72, 255),    # #F05248FF
    "MUTED_SPENT":   (72, 82, 102, 217),    # #485266D9
}

INK_SURFACE = TOKENS["INK_SURFACE"]
CREAM_SURFACE = TOKENS["CREAM_SURFACE"]
INK_OUTLINE = TOKENS["INK_OUTLINE"]
TEXT_CREAM = TOKENS["TEXT_CREAM"]
POWER_CYAN = TOKENS["POWER_CYAN"]
HEAL_MINT = TOKENS["HEAL_MINT"]
GOLD_PRESTIGE = TOKENS["GOLD_PRESTIGE"]
ALERT_CORAL = TOKENS["ALERT_CORAL"]
MUTED_SPENT = TOKENS["MUTED_SPENT"]
WHITE = (255, 255, 255, 255)

RADIUS = 6
BORDER_W = 4
HARD_SHADOW_Y = 8
BEVEL_H = 6
SKEW_DEG = -10.0
SHINE_SKEW_DEG = -18.0
MIN_LABEL_PX = 34
SAFE_BOX_9_16 = (120, 288, 888, 1248)   # x0, y0, x1, y1
FACE_AVOID_Y_9_16 = (460, 1020)

_SEED = 1337  # deterministic starburst jitter


# ---------------------------------------------------------------------------
# Math & easing helpers
# ---------------------------------------------------------------------------
def cubic_bezier_ease(u: float, x1: float = 0.2, y1: float = 1.6,
                      x2: float = 0.4, y2: float = 1.0) -> float:
    """CSS cubic-bezier(x1, y1, x2, y2) evaluated for progress u in [0, 1]."""
    if u <= 0.0:
        return 0.0
    if u >= 1.0:
        return 1.0

    def bx(t: float) -> float:
        return 3.0 * (1.0 - t) ** 2 * t * x1 + 3.0 * (1.0 - t) * t ** 2 * x2 + t ** 3

    def by(t: float) -> float:
        return 3.0 * (1.0 - t) ** 2 * t * y1 + 3.0 * (1.0 - t) * t ** 2 * y2 + t ** 3

    lo, hi = 0.0, 1.0
    for _ in range(32):
        mid = 0.5 * (lo + hi)
        if bx(mid) < u:
            lo = mid
        else:
            hi = mid
    return by(0.5 * (lo + hi))


def ease_pop(u: float) -> float:
    return cubic_bezier_ease(u, 0.2, 1.6, 0.4, 1.0)


def ease_settle(u: float) -> float:
    return cubic_bezier_ease(u, 0.2, 0.8, 0.3, 1.0)


def ease_counter(u: float) -> float:
    return cubic_bezier_ease(u, 0.2, 1.8, 0.4, 1.0)


def _spring_offset(start: float, peak: float, end: float, u: float) -> float:
    """Overshoot spring driven by ease_pop; hits start -> peak -> end."""
    u = max(0.0, min(1.0, float(u)))
    e = ease_pop(u)
    if e <= 1.0:
        return start + (end - start) * e
    # ease_pop peaks at ~1.1102
    return end + (peak - end) * ((e - 1.0) / 0.1102)


def _steps(n: int, u: float) -> float:
    """CSS steps(n, end)."""
    if u <= 0.0:
        return 0.0
    if u >= 1.0:
        return 1.0
    return math.floor(u * n + 1e-9) / float(n)


# ---------------------------------------------------------------------------
# Color & font helpers
# ---------------------------------------------------------------------------
def _resolve_color(c, default=None):
    if c is None:
        return default if default is not None else TEXT_CREAM
    if isinstance(c, str):
        key = c.strip().upper()
        if key in TOKENS:
            return TOKENS[key]
        aliases = {
            "CYAN": POWER_CYAN, "MINT": HEAL_MINT, "GOLD": GOLD_PRESTIGE,
            "CORAL": ALERT_CORAL, "CREAM": TEXT_CREAM, "WHITE": WHITE,
            "INK": INK_OUTLINE, "RED": ALERT_CORAL, "GREEN": HEAL_MINT,
        }
        if key in aliases:
            return aliases[key]
        raw = c.strip()
        if raw.startswith("#"):
            h = raw.lstrip("#")
            if len(h) == 6:
                return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), 255)
            if len(h) == 8:
                return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), int(h[6:8], 16))
    vals = list(c)
    if len(vals) >= 3:
        # Support Blender-style normalized 0..1 float RGB(A) tuples
        rgb = vals[:3]
        if any(isinstance(v, float) for v in rgb) and max(rgb) <= 1.0:
            r, g, b = (max(0, min(255, int(round(float(v) * 255.0)))) for v in rgb)
            a = int(round(float(vals[3]) * 255.0)) if len(vals) > 3 and float(vals[3]) <= 1.0 else (int(vals[3]) if len(vals) > 3 else 255)
            return (r, g, b, max(0, min(255, a)))
        return (int(vals[0]), int(vals[1]), int(vals[2]), int(vals[3]) if len(vals) > 3 else 255)
    if len(vals) == 1:
        # Single luminance value
        v = float(vals[0])
        g = max(0, min(255, int(round(v * 255.0 if v <= 1.0 else v))))
        return (g, g, g, 255)
    return TEXT_CREAM


def _blend(c1, c2, t: float):
    t = max(0.0, min(1.0, float(t)))
    return tuple(int(round(c1[i] * (1.0 - t) + c2[i] * t)) for i in range(4))


def _brighten(c, fac: float):
    if fac >= 1.0:
        return _blend(c, (255, 255, 255, c[3]), min(1.0, fac - 1.0))
    return (int(c[0] * fac), int(c[1] * fac), int(c[2] * fac), c[3])


def _darken(c, fac: float):
    return (int(round(c[0] * fac)), int(round(c[1] * fac)),
            int(round(c[2] * fac)), c[3])


@functools.lru_cache(maxsize=256)
def load_font(role: str, size: int) -> ImageFont.FreeTypeFont:
    """Load verified macOS font role with clean cross-platform fallbacks.

    Roles:
      display   -> Avenir Next Heavy (Avenir Next.ttc index=8)
      condensed -> DIN Condensed Bold
      counter   -> Arial Rounded Bold
      mono      -> DIN Alternate Bold (fallback Menlo.ttc index=1, SFNSMono)
    Optional repo-local overrides under ``assets/fonts/`` are checked first.
    """
    size = max(4, int(round(size)))
    role = (role or "display").strip().lower()
    local_dir = pathlib.Path(__file__).resolve().parent.parent / "assets" / "fonts"
    local_patterns = {
        "display": ["AvenirNext*Heavy*", "Avenir*Heavy*"],
        "condensed": ["DIN*Condensed*Bold*", "*Condensed*Bold*"],
        "counter": ["Arial*Rounded*Bold*", "*Rounded*Bold*"],
        "mono": ["DIN*Alternate*Bold*", "*Alternate*Bold*", "*Mono*Bold*"],
    }
    candidates: list[tuple[str, int]] = []
    if local_dir.is_dir():
        for pat in local_patterns.get(role, []):
            for p in sorted(local_dir.glob(pat)):
                if p.suffix.lower() in (".ttf", ".otf", ".ttc"):
                    candidates.append((str(p), 0))
    chains = {
        "display": [
            ("/System/Library/Fonts/Avenir Next.ttc", 8),
            ("/System/Library/Fonts/Avenir Next.ttc", 0),
            ("/System/Library/Fonts/Supplemental/Arial Black.ttf", 0),
            ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 0),
            ("/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf", 0),
            ("C:/Windows/Fonts/arialbd.ttf", 0),
        ],
        "condensed": [
            ("/System/Library/Fonts/Supplemental/DIN Condensed Bold.ttf", 0),
            ("/System/Library/Fonts/Avenir Next Condensed.ttc", 8),
            ("/System/Library/Fonts/Avenir Next.ttc", 8),
            ("/usr/share/fonts/truetype/dejavu/DejaVuSansCondensed-Bold.ttf", 0),
            ("/usr/share/fonts/truetype/liberation/LiberationSansNarrow-Bold.ttf", 0),
            ("C:/Windows/Fonts/arialbd.ttf", 0),
        ],
        "counter": [
            ("/System/Library/Fonts/Supplemental/Arial Rounded Bold.ttf", 0),
            ("/System/Library/Fonts/Avenir Next.ttc", 8),
            ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 0),
            ("C:/Windows/Fonts/arialbd.ttf", 0),
        ],
        "mono": [
            ("/System/Library/Fonts/Supplemental/DIN Alternate Bold.ttf", 0),
            ("/System/Library/Fonts/Menlo.ttc", 1),
            ("/System/Library/Fonts/SFNSMono.ttf", 0),
            ("/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf", 0),
            ("/usr/share/fonts/truetype/liberation/LiberationMono-Bold.ttf", 0),
            ("C:/Windows/Fonts/consolab.ttf", 0),
        ],
    }
    candidates.extend(chains.get(role, chains["display"]))
    for path, idx in candidates:
        if not pathlib.Path(path).exists():
            continue
        try:
            return ImageFont.truetype(path, size, index=idx)
        except Exception:
            try:
                return ImageFont.truetype(path, size)
            except Exception:
                continue
    return ImageFont.load_default()


_MEASURE = ImageDraw.Draw(Image.new("RGBA", (1, 1)))


def _fit_font(role: str, text: str, size_px: int, max_w: float, min_size: int = 12):
    size_px = max(int(min_size), int(round(size_px)))
    font = load_font(role, size_px)
    tw = _MEASURE.textlength(str(text), font=font)
    if tw > max_w and tw > 0:
        size_px = max(int(min_size), int(round(size_px * max_w / tw)))
        font = load_font(role, size_px)
    return font


# ---------------------------------------------------------------------------
# Low-level compositing & tactile card helpers (all 2x supersampled)
# ---------------------------------------------------------------------------
def _paste_rgba(dst: Image.Image, src: Image.Image, x: float, y: float) -> Image.Image:
    x, y = int(round(x)), int(round(y))
    dw, dh = dst.size
    sw, sh = src.size
    x0, y0 = max(0, x), max(0, y)
    x1, y1 = min(dw, x + sw), min(dh, y + sh)
    if x1 <= x0 or y1 <= y0:
        return dst
    if (x0, y0, x1, y1) != (x, y, x + sw, y + sh):
        src = src.crop((x0 - x, y0 - y, x1 - x, y1 - y))
    dst.alpha_composite(src, dest=(x0, y0))
    return dst


def _rounded_mask(size: tuple[int, int], radius: int) -> Image.Image:
    w, h = size
    m = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(m)
    d.rounded_rectangle([0, 0, w - 1, h - 1], radius=max(0, int(radius)), fill=255)
    return m


def _card_layer_2x(w2: int, h2: int, fill, border=INK_OUTLINE, bevel=None,
                   radius2: int = RADIUS * 2, border_w2: int = BORDER_W * 2,
                   bevel_h2: int = BEVEL_H * 2, shadow_y2: int = HARD_SHADOW_Y * 2,
                   bottom_fill=None, split_y2: int = 0) -> Image.Image:
    """Draw a Wonderhop tactile card + hard shadow at 2x pixel resolution."""
    fill = _resolve_color(fill)
    border = _resolve_color(border)
    w2, h2 = int(w2), int(h2)
    shadow_y2 = max(0, int(shadow_y2))
    out = Image.new("RGBA", (w2, h2 + shadow_y2), (0, 0, 0, 0))

    # Solid zero-blur hard shadow
    if shadow_y2 > 0:
        sh = Image.new("RGBA", (w2, h2), (0, 0, 0, 0))
        sd = ImageDraw.Draw(sh)
        sd.rounded_rectangle([0, 0, w2 - 1, h2 - 1], radius=radius2, fill=border)
        _paste_rgba(out, sh, 0, shadow_y2)

    mask = _rounded_mask((w2, h2), radius2)
    body = Image.new("RGBA", (w2, h2), fill[:3] + (255,))
    if bevel_h2 > 0 and bottom_fill is None:
        bcol = _resolve_color(bevel) if bevel is not None else _darken(fill, 0.75)
        bd = ImageDraw.Draw(body)
        y_top = max(0, h2 - border_w2 - int(bevel_h2))
        bd.rectangle([0, y_top, w2, h2], fill=bcol[:3] + (255,))
    body.putalpha(ImageChops.multiply(mask, Image.new("L", (w2, h2), fill[3])))

    if bottom_fill is not None:
        bf = _resolve_color(bottom_fill)
        bot = Image.new("RGBA", (w2, h2), (0, 0, 0, 0))
        bd2 = ImageDraw.Draw(bot)
        bd2.rectangle([0, int(split_y2), w2, h2], fill=bf[:3] + (255,))
        bot.putalpha(ImageChops.multiply(mask, Image.new("L", (w2, h2), bf[3])))
        body = Image.alpha_composite(body, bot)

    _paste_rgba(out, body, 0, 0)

    if border_w2 > 0:
        bl = Image.new("RGBA", (w2, h2), (0, 0, 0, 0))
        bdraw = ImageDraw.Draw(bl)
        bdraw.rounded_rectangle([0, 0, w2 - 1, h2 - 1], radius=radius2,
                                outline=border, width=max(1, int(border_w2)))
        _paste_rgba(out, bl, 0, 0)
    return out


def make_tactile_card(w: int, h: int, fill, border=INK_OUTLINE, bevel=None,
                      radius: int = RADIUS, border_w: int = BORDER_W,
                      bevel_h: int = BEVEL_H, shadow_y: int = HARD_SHADOW_Y) -> Image.Image:
    """Create a 2x supersampled Wonderhop tactile card with hard shadow."""
    w, h = int(w), int(h)
    layer = _card_layer_2x(
        w * 2, h * 2, fill, border=border, bevel=bevel,
        radius2=radius * 2, border_w2=border_w * 2,
        bevel_h2=bevel_h * 2, shadow_y2=shadow_y * 2,
    )
    return layer.resize((w, h + max(0, int(shadow_y))), Image.LANCZOS)


def _skew_2x(im2: Image.Image, deg: float = SKEW_DEG) -> Image.Image:
    """CSS skewX affine transform at 2x resolution (bicubic resample)."""
    if abs(deg) < 1e-6:
        return im2.copy()
    w2, h2 = im2.size
    cy2 = h2 / 2.0
    t = math.tan(math.radians(deg))
    # CSS skewX: x' = x + (y - cy)*tan(deg), y' = y
    # Inverse: x = x' - (y' - cy)*tan(deg)
    a, b, c = 1.0, -t, cy2 * t
    d, e, f = 0.0, 1.0, 0.0
    return im2.transform((w2, h2), Image.AFFINE, (a, b, c, d, e, f),
                         resample=Image.BICUBIC)


def skew_image_x(im: Image.Image, deg: float = SKEW_DEG) -> Image.Image:
    """Return same-size RGBA image skewed by CSS skewX(deg), 2x AA."""
    im = im.convert("RGBA")
    if abs(deg) < 1e-6:
        return im.copy()
    w, h = im.size
    big = im.resize((w * 2, h * 2), Image.BICUBIC)
    sk = _skew_2x(big, deg)
    return sk.resize((w, h), Image.LANCZOS)


def _apply_shine_sweep_2x(im2: Image.Image, u: float | None,
                          skew_deg: float = SHINE_SKEW_DEG) -> Image.Image:
    """Apply dual-band diagonal white sheen to a 2x supersampled RGBA layer."""
    if u is None or u < 0.0 or u > 1.0:
        return im2.copy()
    W2, H2 = im2.size
    t = math.tan(math.radians(skew_deg))
    cx = (-0.35 + 1.70 * float(u)) * W2
    cy = H2 / 2.0

    def band_poly(center_x: float, half_w: float, shift_x: float = 0.0):
        c = center_x + shift_x
        xt = c + (0.0 - cy) * t
        xb = c + (H2 - cy) * t
        return [(xt - half_w, 0), (xt + half_w, 0),
                (xb + half_w, H2), (xb - half_w, H2)]

    main_hw = max(4.0, 0.085 * W2)
    trail_hw = max(2.0, 0.028 * W2)
    trail_shift = main_hw + max(6.0, 0.035 * W2) + trail_hw

    mask = Image.new("L", (W2, H2), 0)
    md = ImageDraw.Draw(mask)
    md.polygon(band_poly(cx, main_hw), fill=int(255 * 0.30))
    md.polygon(band_poly(cx, trail_hw, shift_x=trail_shift), fill=int(255 * 0.16))
    alpha = ImageChops.multiply(mask, im2.getchannel("A"))
    sheen = Image.new("RGBA", (W2, H2), (255, 255, 255, 0))
    sheen.putalpha(alpha)
    return Image.alpha_composite(im2, sheen)


def apply_shine_sweep(card: Image.Image, u: float | None,
                      skew_deg: float = SHINE_SKEW_DEG) -> Image.Image:
    """Dual-band white sheen swept -0.35W -> +1.35W across a 1x card image."""
    card = card.convert("RGBA")
    if u is None or u < 0.0 or u > 1.0:
        return card.copy()
    w, h = card.size
    big = card.resize((w * 2, h * 2), Image.BICUBIC)
    big = _apply_shine_sweep_2x(big, u, skew_deg=skew_deg)
    return big.resize((w, h), Image.LANCZOS)


def safe_box(size: tuple[int, int]) -> tuple[int, int, int, int]:
    """Safe-zone rectangle `(x0, y0, x1, y1)` for 9:16 or 16:9 frames."""
    w, h = size
    if w >= h:
        return (int(round(w * 0.06)), int(round(h * 0.08)),
                int(round(w * 0.94)), int(round(h * 0.92)))
    sx = w / 1080.0
    sy = h / 1920.0
    return (int(round(SAFE_BOX_9_16[0] * sx)), int(round(SAFE_BOX_9_16[1] * sy)),
            int(round(SAFE_BOX_9_16[2] * sx)), int(round(SAFE_BOX_9_16[3] * sy)))


def _clamp_center(cx: float, cy: float, half_w: float, half_h: float,
                  size: tuple[int, int]) -> tuple[int, int]:
    x0, y0, x1, y1 = safe_box(size)
    hw = min(half_w, (x1 - x0) / 2.0)
    hh = min(half_h, (y1 - y0) / 2.0)
    cx = min(max(cx, x0 + hw), x1 - hw)
    cy = min(max(cy, y0 + hh), y1 - hh)
    return int(round(cx)), int(round(cy))


def _fit_base_frame(base_frame: Image.Image, size: tuple[int, int]) -> Image.Image:
    if base_frame.size == size:
        return base_frame.convert("RGB")
    return ImageOps.fit(base_frame.convert("RGB"), size, Image.LANCZOS)


def _pad_skew_2x(content2: Image.Image, deg: float = SKEW_DEG) -> tuple[Image.Image, int]:
    """Pad a 2x layer horizontally so skewX does not clip, then skew it."""
    w2, h2 = content2.size
    t = abs(math.tan(math.radians(deg)))
    pad2 = int(math.ceil((h2 / 2.0) * t)) + 6
    padded = Image.new("RGBA", (w2 + 2 * pad2, h2), (0, 0, 0, 0))
    padded.alpha_composite(content2, dest=(pad2, 0))
    return _skew_2x(padded, deg), pad2


# ---------------------------------------------------------------------------
# 1. charge_bar
# ---------------------------------------------------------------------------
def _plus_tile_2x(half2: int, thick2: int, fill_rgba, outline_rgba,
                  ol_w2: int, gloss: bool = True) -> Image.Image:
    pad = ol_w2 + 8
    side = int(2 * half2 + 2 * pad)
    tile = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    d = ImageDraw.Draw(tile)
    c = side // 2
    ht = max(2, thick2 // 2)
    r_o = max(2, int(thick2 * 0.30))
    for is_h in (True, False):
        if is_h:
            box = [c - half2 - ol_w2, c - ht - ol_w2, c + half2 + ol_w2, c + ht + ol_w2]
        else:
            box = [c - ht - ol_w2, c - half2 - ol_w2, c + ht + ol_w2, c + half2 + ol_w2]
        d.rounded_rectangle(box, radius=r_o + ol_w2 // 2, fill=outline_rgba)

    inner = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    di = ImageDraw.Draw(inner)
    r_i = max(1, int(thick2 * 0.20))
    for is_h in (True, False):
        if is_h:
            box = [c - half2, c - ht, c + half2, c + ht]
        else:
            box = [c - ht, c - half2, c + ht, c + half2]
        di.rounded_rectangle(box, radius=r_i, fill=fill_rgba)

    if gloss and fill_rgba[3] > 20:
        gm = Image.new("L", (side, side), 0)
        gd = ImageDraw.Draw(gm)
        sw = max(3, thick2 // 2)
        x0 = c - half2
        gd.polygon([
            (x0 + half2 * 0.15, c - half2),
            (x0 + half2 * 0.15 + sw, c - half2),
            (x0 + half2 * 1.25 + sw, c + half2),
            (x0 + half2 * 1.25, c + half2),
        ], fill=95)
        a = ImageChops.multiply(gm, inner.getchannel("A"))
        hl = Image.new("RGBA", (side, side), (255, 255, 255, 0))
        hl.putalpha(a)
        inner = Image.alpha_composite(inner, hl)

    tile.alpha_composite(inner)
    return tile


def _charge_state(active: int, events, rel_frame):
    cur = int(active)
    prev = int(active)
    last_frame = None
    if events and rel_frame is not None:
        evs = []
        for e in events:
            evs.append((int(e.get("frame", 0)), int(e.get("active", cur))))
        evs.sort(key=lambda x: x[0])
        for fr, val in evs:
            if fr <= rel_frame:
                prev = cur
                cur = val
                last_frame = fr
    age = (rel_frame - last_frame) if last_frame is not None else None
    return cur, prev, age


def charge_bar(size: tuple[int, int] = (1080, 1920), total: int = 8, active: int = 8,
               color=HEAL_MINT, y_frac: float = 0.156, events=None,
               rel_frame: int | None = None, fps: int = 30,
               total_frames: int | None = None) -> Image.Image:
    """640x96 chamfered INK backing bar holding N outlined 60px '+'/bolt slots."""
    w, h = size
    s = min(w, h) / 1080.0
    total = max(1, int(total))
    cur_active, prev_active, change_age = _charge_state(active, events, rel_frame)

    # Entry: 10f ease_pop drop-in
    y_off = 0.0
    alpha = 1.0
    if rel_frame is not None and rel_frame < 10:
        u = min(1.0, rel_frame / 9.0)
        y_off = -44.0 * s * (1.0 - ease_pop(u))
        alpha = min(1.0, (rel_frame + 1) / 3.0)

    bar_w = min(int(w * 0.86), int(round((64 + total * 72) * s)))
    bar_w = max(bar_w, int(round(260 * s)))
    bar_h = int(round(96 * s))
    shadow_y = int(round(6 * s))
    y_top = int(round(h * y_frac)) + int(round(y_off))
    bar_x = (w - bar_w) // 2

    bw2, bh2 = bar_w * 2, bar_h * 2
    sh2 = shadow_y * 2
    c2 = _card_layer_2x(bw2, bh2, INK_SURFACE, border=INK_OUTLINE,
                        bevel=None, radius2=RADIUS * 2, border_w2=BORDER_W * 2,
                        bevel_h2=BEVEL_H * 2, shadow_y2=sh2)

    cat_base = _resolve_color(color, HEAL_MINT)
    critical = cur_active <= 2
    pulse_bright = 1.0
    pulse_scale = 1.0
    if critical:
        cat_base = ALERT_CORAL
        fr = int(rel_frame) if rel_frame is not None else 3
        step_idx = min(3, int(((fr % 15) / 15.0) * 4))
        tri = (0.0, 0.5, 1.0, 0.5)[step_idx]
        pulse_bright = 1.0 + 0.35 * tri
        pulse_scale = 1.0 + 0.10 * tri

    inner_pad2 = int(round(14 * s * 2))
    step2 = (bw2 - 2 * inner_pad2) / float(total)
    slot_span2 = int(round(60 * s * 2))
    half2 = max(8, slot_span2 // 2)
    thick2 = max(4, int(round(18 * s * 2)))
    ol_w2 = max(4, int(round(4 * s * 2)))
    cy2 = bh2 // 2

    changed_lo = min(cur_active, prev_active)
    changed_hi = max(cur_active, prev_active)

    for i in range(total):
        cx2 = inner_pad2 + (i + 0.5) * step2
        is_active = i < cur_active
        scale = 1.0
        bright = 1.0
        changed_now = False
        if change_age is not None and 0 <= change_age < 6 and changed_lo <= i < changed_hi:
            changed_now = True
            p = _steps(4, (change_age + 1) / 6.0)
            scale = 1.35 - 0.35 * p
            bright = 1.8 - 0.8 * p
        if is_active:
            base = cat_base
            if critical:
                scale *= pulse_scale
                bright *= pulse_bright
            fill = _brighten(base, bright) if bright != 1.0 else base
            tile = _plus_tile_2x(max(6, int(half2 * scale)), max(4, int(thick2 * scale)),
                                 fill, INK_OUTLINE, ol_w2, gloss=True)
        else:
            fill = MUTED_SPENT
            if bright != 1.0:
                fill = _brighten(fill, bright)
            tile = _plus_tile_2x(max(6, int(half2 * scale)), max(4, int(thick2 * scale)),
                                 fill, INK_OUTLINE, ol_w2, gloss=False)
        _paste_rgba(c2, tile, cx2 - tile.width / 2.0, cy2 - tile.height / 2.0)

    card1 = c2.resize((bar_w, bar_h + shadow_y), Image.LANCZOS)
    if alpha < 1.0:
        card1.putalpha(card1.getchannel("A").point(lambda v: int(v * alpha)))

    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    _paste_rgba(out, card1, bar_x, y_top)
    return out


# ---------------------------------------------------------------------------
# 2. hit_counter
# ---------------------------------------------------------------------------
def _starburst_layer_2x(radius2: int, color=(244, 239, 230, 62)) -> Image.Image:
    """Low-contrast 8-spike starburst on climax."""
    side = int(radius2 * 2.35)
    layer = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    c = side / 2.0
    rng = random.Random(_SEED)
    for k in range(8):
        ang = k * (math.pi * 2.0 / 8.0) + math.pi / 8.0
        r_len = radius2 * (1.02 if k % 2 == 0 else 0.82) * rng.uniform(0.92, 1.06)
        r_in = radius2 * 0.42
        base_half = 0.105  # rad
        p_tip = (c + math.cos(ang) * r_len, c + math.sin(ang) * r_len)
        p_l = (c + math.cos(ang - base_half) * r_in, c + math.sin(ang - base_half) * r_in)
        p_r = (c + math.cos(ang + base_half) * r_in, c + math.sin(ang + base_half) * r_in)
        d.polygon([p_tip, p_l, p_r], fill=color)
    return layer


def hit_counter(text=None, size: tuple[int, int] = (1080, 1920),
                pos: tuple[float, float] = (0.24, 0.22), color=HEAL_MINT,
                values=None, step_frames: int = 8, climax_color=ALERT_CORAL,
                rel_frame: int | None = None, fps: int = 30,
                total_frames: int | None = None,
                pop_frames: int = 10) -> Image.Image:
    """190px Arial Rounded Bold numeral tilted -5 deg + 18px stroke + hard shadow."""
    w, h = size
    s = min(w, h) / 1080.0
    raw = values if values is not None else text
    if raw is None:
        raw = [0]
    seq = [str(v) for v in (raw if isinstance(raw, (list, tuple)) else [raw])] or ["0"]
    step_frames = max(1, int(step_frames))
    pop_frames = max(2, int(pop_frames))

    if rel_frame is None:
        idx = len(seq) - 1
        age = pop_frames + 2
        animated = False
    else:
        idx = min(len(seq) - 1, int(rel_frame) // step_frames)
        age = int(rel_frame) - idx * step_frames
        animated = True
    txt = seq[idx]
    climax = len(seq) > 1 and idx == len(seq) - 1

    if age < pop_frames:
        u = max(0.0, min(1.0, age / max(1, pop_frames - 1)))
        scale = 1.55 - 0.55 * ease_counter(u)
    else:
        scale = 1.0

    fill = _resolve_color(climax_color if climax else color, HEAL_MINT)
    if animated and age == 0:
        fill = WHITE  # 1f white flash on tick

    font_px = max(28, int(round(190 * s * scale)))
    font2 = load_font("counter", font_px * 2)
    stroke2 = max(4, int(round(18 * s * scale * 2)))
    shadow_dy2 = int(round(10 * s * scale * 2))

    bbox = _MEASURE.textbbox((0, 0), txt, font=font2, stroke_width=stroke2, anchor="mm")
    tw2 = (bbox[2] - bbox[0])
    th2 = (bbox[3] - bbox[1])
    half_w = tw2 / 4.0 + 4
    half_h = (th2 + abs(shadow_dy2)) / 4.0 + 4
    cx = w * float(pos[0])
    cy = h * float(pos[1])
    cx, cy = _clamp_center(cx, cy, half_w, half_h, size)

    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))

    # Optional 8-spike low-contrast starburst behind climax value
    if climax:
        burst_alpha = 1.0
        if animated:
            burst_alpha = min(1.0, (age + 1) / 4.0)
            if age >= 10:
                burst_alpha = 1.0
        r2 = int(round(250 * s * scale * 2))
        burst = _starburst_layer_2x(r2, color=(244, 239, 230, 62))
        if burst_alpha < 1.0:
            burst.putalpha(burst.getchannel("A").point(lambda v: int(v * burst_alpha)))
        burst1 = burst.resize((max(1, burst.width // 2), max(1, burst.height // 2)), Image.LANCZOS)
        _paste_rgba(out, burst1, cx - burst1.width / 2.0, cy - burst1.height / 2.0)

    # Local 2x text tile
    pad2 = int(max(tw2, th2) * 0.35) + abs(shadow_dy2) + 24
    lw2 = int(tw2 + 2 * pad2)
    lh2 = int(th2 + abs(shadow_dy2) + 2 * pad2)
    if lw2 % 2:
        lw2 += 1
    if lh2 % 2:
        lh2 += 1
    local2 = Image.new("RGBA", (lw2, lh2), (0, 0, 0, 0))
    ld = ImageDraw.Draw(local2)
    lcx, lcy = lw2 // 2, lh2 // 2
    # Hard +10px shadow (zero blur)
    ld.text((lcx, lcy + shadow_dy2), txt, font=font2, fill=INK_OUTLINE,
            stroke_width=stroke2, stroke_fill=INK_OUTLINE, anchor="mm")
    ld.text((lcx, lcy), txt, font=font2, fill=fill,
            stroke_width=stroke2, stroke_fill=INK_OUTLINE, anchor="mm")
    # CSS tilt -5 deg == PIL rotate(+5 deg, CCW)
    rot2 = local2.rotate(5.0, resample=Image.BICUBIC, expand=True)
    if rot2.width % 2:
        rot2 = ImageOps.expand(rot2, border=(0, 0, 1, 0), fill=(0, 0, 0, 0))
    if rot2.height % 2:
        rot2 = ImageOps.expand(rot2, border=(0, 0, 0, 1), fill=(0, 0, 0, 0))
    rot1 = rot2.resize((rot2.width // 2, rot2.height // 2), Image.LANCZOS)
    _paste_rgba(out, rot1, cx - rot1.width / 2.0, cy - rot1.height / 2.0)
    return out


# ---------------------------------------------------------------------------
# 3. price_badge
# ---------------------------------------------------------------------------
def price_badge(label: str, value: str, accent="POWER_CYAN",
                size: tuple[int, int] = (1080, 1920),
                pos: tuple[float, float] = (0.24, 0.20),
                portrait_path: str | None = None, leader_to=None,
                snap: bool = True, rel_frame: int | None = None,
                fps: int = 30, total_frames: int | None = None,
                shine_u: float | None = None) -> Image.Image:
    """-10 deg skewed dual-bar ribbon (340x124) with optional portrait & leader."""
    w, h = size
    s = min(w, h) / 1080.0
    accent_col = _resolve_color(accent, POWER_CYAN)
    rw2 = int(round(340 * s * 2))
    rh2 = int(round(124 * s * 2))
    top_h2 = int(round(44 * s * 2))
    shadow_y2 = HARD_SHADOW_Y * 2

    # Entry / exit / shine animation state
    slide_x = 0.0
    alpha = 1.0
    sweep_u = shine_u
    if rel_frame is not None:
        rel = int(rel_frame)
        if not snap and rel < 10:
            u = min(1.0, rel / 9.0)
            slide_x = _spring_offset(-150.0 * s, 18.0 * s, 0.0, u)
            alpha = min(1.0, (rel + 1) / 2.0)
        if shine_u is None:
            sweep_start = 0 if snap else 10
            if sweep_start <= rel < sweep_start + 12:
                sweep_u = (rel - sweep_start + 1) / 12.0
        if total_frames is not None and rel >= total_frames - 6:
            u_out = min(1.0, (rel - (total_frames - 6) + 1) / 6.0)
            slide_x -= 150.0 * s * (u_out ** 1.4)
            alpha *= max(0.0, 1.0 - 0.6 * u_out)

    # Build dual-bar ribbon at 2x
    ribbon2 = _card_layer_2x(
        rw2, rh2, INK_SURFACE, border=INK_OUTLINE, bevel=None,
        radius2=RADIUS * 2, border_w2=BORDER_W * 2, bevel_h2=0,
        shadow_y2=shadow_y2, bottom_fill=accent_col, split_y2=top_h2,
    )
    d2 = ImageDraw.Draw(ribbon2)
    label_txt = str(label or "").upper()
    value_txt = str(value or "")
    if label_txt:
        lf = _fit_font("display", label_txt, int(round(34 * s * 2)), rw2 - int(40 * s * 2), 18)
        d2.text((rw2 // 2, top_h2 // 2 + 2), label_txt, font=lf, fill=TEXT_CREAM, anchor="mm")
    if value_txt:
        vf = _fit_font("condensed", value_txt, int(round(52 * s * 2)), rw2 - int(32 * s * 2), 22)
        val_cy2 = top_h2 + (rh2 - BORDER_W * 2 - top_h2) // 2
        d2.text((rw2 // 2, val_cy2), value_txt, font=vf, fill=INK_OUTLINE, anchor="mm")

    if sweep_u is not None:
        ribbon2 = _apply_shine_sweep_2x(ribbon2, sweep_u)

    skewed2, pad_extra2 = _pad_skew_2x(ribbon2, SKEW_DEG)
    wp1 = skewed2.width // 2
    hp1 = skewed2.height // 2
    ribbon1 = skewed2.resize((wp1, hp1), Image.LANCZOS)
    if alpha < 1.0:
        ribbon1.putalpha(ribbon1.getchannel("A").point(lambda v: int(v * alpha)))

    portrait = None
    if portrait_path:
        cand = pathlib.Path(str(portrait_path))
        if not cand.is_absolute():
            repo_root = pathlib.Path(__file__).resolve().parent.parent
            if not cand.exists() and (repo_root / cand).exists():
                cand = repo_root / cand
        if cand.exists():
            try:
                portrait = Image.open(cand).convert("RGB")
            except Exception:
                portrait = None
    extra_half = (54 * s) if portrait is not None else 0.0

    cx = w * float(pos[0])
    cy = h * float(pos[1])
    cx, cy = _clamp_center(cx, cy, wp1 / 2.0 + extra_half, hp1 / 2.0, size)

    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))

    # Leader line behind ribbon
    if leader_to is not None:
        try:
            lx, ly = float(leader_to[0]), float(leader_to[1])
            if 0.0 <= lx <= 1.0 and 0.0 <= ly <= 1.0:
                tx, ty = lx * w, ly * h
            else:
                tx, ty = lx, ly
        except Exception:
            tx = ty = None
        if tx is not None:
            pad1 = pad_extra2 / 2.0
            ax = cx + slide_x + (wp1 / 2.0 - pad1 - 8 * s)
            ay = cy
            if portrait is not None:
                ax = cx + slide_x - wp1 / 2.0 - 12 * s
                ay = cy - 10 * s
            x_lo, y_lo = min(ax, tx), min(ay, ty)
            x_hi, y_hi = max(ax, tx), max(ay, ty)
            lw = max(8, int(x_hi - x_lo) + 36)
            lh = max(8, int(y_hi - y_lo) + 36)
            line2 = Image.new("RGBA", (lw * 2, lh * 2), (0, 0, 0, 0))
            ld = ImageDraw.Draw(line2)
            p0 = ((ax - x_lo + 18) * 2, (ay - y_lo + 18) * 2)
            p1 = ((tx - x_lo + 18) * 2, (ty - y_lo + 18) * 2)
            ld.line([p0, p1], fill=INK_OUTLINE, width=int(round(8 * s * 2)))
            ld.line([p0, p1], fill=TEXT_CREAM, width=int(round(3 * s * 2)))
            r_dot = max(5, int(round(6 * s * 2)))
            ld.ellipse([p1[0] - r_dot - 4, p1[1] - r_dot - 4,
                        p1[0] + r_dot + 4, p1[1] + r_dot + 4], fill=INK_OUTLINE)
            ld.ellipse([p1[0] - r_dot, p1[1] - r_dot,
                        p1[0] + r_dot, p1[1] + r_dot], fill=TEXT_CREAM)
            line1 = line2.resize((lw, lh), Image.LANCZOS)
            _paste_rgba(out, line1, x_lo - 18, y_lo - 18)

    # Ribbon
    _paste_rgba(out, ribbon1, cx - wp1 / 2.0 + slide_x, cy - hp1 / 2.0)

    # Optional circular portrait (4x supersampled -> 1x AA; 88px diameter @ 1080 ref)
    if portrait is not None:
        dia = int(round(88 * s * 2))          # 2x diameter
        big_d = dia * 2                        # 4x diameter
        side = min(portrait.size)
        left = (portrait.width - side) // 2
        top = (portrait.height - side) // 2
        sq = portrait.crop((left, top, left + side, top + side))
        big_sq = sq.resize((big_d, big_d), Image.LANCZOS)
        pmask = Image.new("L", (big_d, big_d), 0)
        ImageDraw.Draw(pmask).ellipse([0, 0, big_d - 1, big_d - 1], fill=255)
        circ = Image.new("RGBA", (big_d, big_d), (0, 0, 0, 0))
        circ.paste(big_sq, (0, 0), pmask)
        r_ring = max(4, int(round(BORDER_W * s * 4)))   # 4px @ 1x
        sh_dy = int(round(4 * s * 4))
        ring_pad = r_ring + 4
        ring_side = big_d + 2 * ring_pad
        ring = Image.new("RGBA", (ring_side, ring_side + sh_dy), (0, 0, 0, 0))
        rd = ImageDraw.Draw(ring)
        # hard shadow + ink ring
        rd.ellipse([ring_pad, ring_pad + sh_dy, ring_pad + big_d, ring_pad + big_d + sh_dy],
                   fill=INK_OUTLINE)
        rd.ellipse([ring_pad - r_ring, ring_pad - r_ring,
                    ring_pad + big_d + r_ring, ring_pad + big_d + r_ring], fill=INK_OUTLINE)
        ring.alpha_composite(circ, dest=(ring_pad, ring_pad))
        ring1 = ring.resize((max(1, ring.width // 4), max(1, ring.height // 4)), Image.LANCZOS)
        pcx = cx + slide_x - wp1 / 2.0 - 10 * s
        pcy = cy - 10 * s
        _paste_rgba(out, ring1, pcx - ring1.width / 2.0, pcy - ring1.height / 2.0)

    return out


# ---------------------------------------------------------------------------
# 4. ranking_card
# ---------------------------------------------------------------------------
@functools.lru_cache(maxsize=4)
def _vignette_rgba(size: tuple[int, int]) -> Image.Image:
    w, h = size
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    nx = (xx - w / 2.0) / (w / 2.0)
    ny = (yy - h / 2.0) / (h / 2.0)
    d = np.sqrt(nx * nx + ny * ny) / 1.4142
    alpha = np.clip(166.0 + 38.0 * d, 0.0, 255.0)
    arr = np.zeros((h, w, 4), dtype=np.uint8)
    arr[..., 0] = 6
    arr[..., 1] = 9
    arr[..., 2] = 16
    arr[..., 3] = alpha.astype(np.uint8)
    return Image.fromarray(arr, "RGBA")


def ranking_card(title: str, rows: Sequence[dict],
                 size: tuple[int, int] = (1080, 1920),
                 base_frame: Image.Image | None = None,
                 rel_frame: int | None = None, fps: int = 30,
                 total_frames: int | None = None) -> Image.Image:
    """Floating 84% W (max 860px) INK panel over 65% dark vignette; dynamic 9:16 & 16:9."""
    w, h = size
    s = min(w, h) / 1080.0
    rows = list(rows or [])
    n = len(rows)

    panel_w = min(int(round(w * 0.84)), int(round(860 * s)))
    pad_x = int(round(28 * s))
    pad_y = int(round(26 * s))
    header_h = int(88 * s)
    gap = int(round(14 * s))
    max_panel_h = int(round(h * 0.86))

    avail_rows = max_panel_h - 2 * pad_y - header_h - int(round(18 * s))
    if n > 0:
        row_h = int(min(round(104 * s), max(round(44 * s), (avail_rows - (n - 1) * gap) / float(n))))
        panel_h = 2 * pad_y + header_h + int(round(18 * s)) + n * row_h + (n - 1) * gap
    else:
        row_h = int(round(104 * s))
        panel_h = 2 * pad_y + header_h
    panel_h = min(panel_h, max_panel_h)

    animated = rel_frame is not None
    card_dy = 0.0
    if animated and rel_frame < 12:
        card_dy = _spring_offset(40.0 * s, -8.0 * s, 0.0, rel_frame / 11.0)

    panel_x = (w - panel_w) // 2
    panel_y = (h - panel_h) // 2

    pw2, ph2 = panel_w * 2, panel_h * 2
    shadow2 = HARD_SHADOW_Y * 2
    panel2 = _card_layer_2x(
        pw2, ph2, INK_SURFACE, border=INK_OUTLINE, bevel=None,
        radius2=RADIUS * 2, border_w2=BORDER_W * 2,
        bevel_h2=BEVEL_H * 2, shadow_y2=shadow2,
    )

    # GOLD_PRESTIGE skewed header bar
    head_w = panel_w - int(round(64 * s))
    head_w2 = head_w * 2
    head_h2 = header_h * 2
    head_shadow2 = max(2, int(round(6 * s * 2)))
    head_content = _card_layer_2x(
        head_w2, head_h2, GOLD_PRESTIGE, border=INK_OUTLINE, bevel=None,
        radius2=RADIUS * 2, border_w2=BORDER_W * 2, bevel_h2=0,
        shadow_y2=head_shadow2,
    )
    hd = ImageDraw.Draw(head_content)
    title_txt = str(title or "").upper()
    if title_txt:
        hf = _fit_font("display", title_txt, int(round(44 * s * 2)),
                       head_w2 - int(36 * s * 2), 20)
        hd.text((head_w2 // 2, head_h2 // 2), title_txt, font=hf,
                fill=INK_OUTLINE, anchor="mm")

    if animated and 14 <= rel_frame <= 25:
        u_shine = (rel_frame - 14 + 1) / 12.0
        head_content = _apply_shine_sweep_2x(head_content, u_shine)

    head_skewed, _ = _pad_skew_2x(head_content, SKEW_DEG)
    _paste_rgba(panel2, head_skewed,
                (pw2 - head_skewed.width) // 2, pad_y * 2)

    # Rows
    row_w = panel_w - 2 * pad_x
    row_w2 = row_w * 2
    rh2 = row_h * 2
    rows_top_y2 = (pad_y + header_h + int(round(18 * s))) * 2
    rx2 = pad_x * 2

    for i, r in enumerate(rows):
        row_start = i * 3
        row_age = None
        if animated:
            if rel_frame < row_start:
                continue
            row_age = rel_frame - row_start
        row_u = 1.0 if row_age is None else min(1.0, row_age / 9.0)
        row_dy = 0.0 if row_age is None else (
            _spring_offset(20.0 * s, -3.0 * s, 0.0, row_u) if row_age < 9 else 0.0
        )
        row_alpha = 1.0 if row_age is None else min(1.0, (row_age + 1) / 2.5)
        ry2 = rows_top_y2 + i * (row_h + gap) * 2 + int(round(row_dy * 2))

        highlight = bool(r.get("highlight"))
        fill = CREAM_SURFACE if highlight else (22, 32, 54, 242)
        fg = INK_OUTLINE if highlight else TEXT_CREAM

        row_layer = Image.new("RGBA", (row_w2, rh2), (0, 0, 0, 0))
        rd = ImageDraw.Draw(row_layer)
        rd.rounded_rectangle([0, 0, row_w2 - 1, rh2 - 1], radius=RADIUS * 2,
                             fill=fill, outline=INK_OUTLINE, width=BORDER_W * 2)
        if highlight:
            lip_w2 = int(round(8 * s * 2))
            rd.rounded_rectangle(
                [BORDER_W * 2, BORDER_W * 2, BORDER_W * 2 + lip_w2, rh2 - BORDER_W * 2 - 1],
                radius=max(2, int(round(3 * s * 2))), fill=ALERT_CORAL,
            )

        lip_shift = int(round(10 * s * 2)) if highlight else 0
        rank_font = load_font("mono", int(round(34 * s * 2)))
        rank_txt = str(r.get("rank", ""))
        rank_x2 = int(round(26 * s * 2)) + lip_shift
        rd.text((rank_x2, rh2 // 2), rank_txt, font=rank_font, fill=fg, anchor="lm")
        rank_end2 = rank_x2 + _MEASURE.textlength(rank_txt, font=rank_font)

        stat_txt = str(r.get("stat", ""))
        stat_font = _fit_font("mono", stat_txt, int(round(34 * s * 2)),
                              int(round(210 * s * 2)), 16)
        stat_w2 = _MEASURE.textlength(stat_txt, font=stat_font)
        stat_right2 = row_w2 - int(round(102 * s * 2))
        rd.text((stat_right2, rh2 // 2), stat_txt, font=stat_font, fill=fg, anchor="rm")

        label_txt = str(r.get("label", "")).upper()
        label_x2 = max(rank_end2 + int(round(18 * s * 2)),
                       int(round(112 * s * 2)) + lip_shift)
        label_max_w = max(40, stat_right2 - stat_w2 - int(round(16 * s * 2)) - label_x2)
        label_font = _fit_font("display", label_txt, int(round(34 * s * 2)),
                               label_max_w, 14)
        rd.text((label_x2, rh2 // 2), label_txt, font=label_font, fill=fg, anchor="lm")

        if row_alpha < 1.0:
            row_layer.putalpha(
                row_layer.getchannel("A").point(lambda v, a=row_alpha: int(v * a))
            )
        _paste_rgba(panel2, row_layer, rx2, ry2)

        # Grade stamp (drawn directly onto panel2 so slam overshoot can pop)
        stamp_start = row_start + 2
        stamp_visible = True if not animated else (rel_frame >= stamp_start)
        if stamp_visible:
            if animated:
                s_age = rel_frame - stamp_start
                st_step = _steps(4, min(1.0, (s_age + 1) / 8.0))
                stamp_scale = 1.8 - 0.8 * st_step
            else:
                stamp_scale = 1.0
            grade = str(r.get("grade", "")).upper()
            if grade == "S":
                g_bg, g_fg = GOLD_PRESTIGE, INK_OUTLINE
            elif grade == "F":
                g_bg, g_fg = ALERT_CORAL, WHITE
            elif grade == "A":
                g_bg, g_fg = POWER_CYAN, INK_OUTLINE
            elif grade == "B":
                g_bg, g_fg = HEAL_MINT, INK_OUTLINE
            else:
                g_bg, g_fg = MUTED_SPENT, TEXT_CREAM
            base_stamp2 = max(10, int(round(56 * s * 2 * stamp_scale)))
            margin2 = 26
            sc2 = base_stamp2 + margin2 * 2
            stamp_layer = Image.new("RGBA", (sc2, sc2), (0, 0, 0, 0))
            sd = ImageDraw.Draw(stamp_layer)
            sd.rounded_rectangle(
                [margin2, margin2, margin2 + base_stamp2 - 1, margin2 + base_stamp2 - 1],
                radius=max(4, int(round(6 * s * 2 * min(stamp_scale, 1.35)))),
                fill=g_bg, outline=INK_OUTLINE,
                width=max(4, int(round(BORDER_W * 2 * min(1.0, stamp_scale)))),
            )
            if grade:
                gf = _fit_font("counter", grade, int(base_stamp2 * 0.62),
                               base_stamp2 - int(base_stamp2 * 0.28), 10)
                sd.text((margin2 + base_stamp2 // 2, margin2 + base_stamp2 // 2),
                        grade, font=gf, fill=g_fg, anchor="mm")
            # CSS tilt -7 deg == PIL rotate(+7 deg, CCW)
            stamp_rot = stamp_layer.rotate(7.0, resample=Image.BICUBIC, expand=True)
            stamp_cx2 = rx2 + row_w2 - int(round(56 * s * 2))
            stamp_cy2 = ry2 + rh2 // 2
            _paste_rgba(panel2, stamp_rot,
                        stamp_cx2 - stamp_rot.width / 2.0,
                        stamp_cy2 - stamp_rot.height / 2.0)

    panel1 = panel2.resize((panel_w, panel_h + HARD_SHADOW_Y), Image.LANCZOS)

    if base_frame is not None:
        bg_rgb = _fit_base_frame(base_frame, size)
        bg = ImageEnhance.Brightness(bg_rgb).enhance(0.35).convert("RGBA")
    else:
        bg = _vignette_rgba((w, h)).copy()

    _paste_rgba(bg, panel1, panel_x, panel_y + card_dy)
    return bg


# ---------------------------------------------------------------------------
# 5. chapter_tag
# ---------------------------------------------------------------------------
def chapter_tag(eyebrow: str, title: str, size: tuple[int, int] = (1080, 1920),
                pos: tuple[float, float] | None = None,
                rel_frame: int | None = None, fps: int = 30,
                total_frames: int | None = None) -> Image.Image:
    """-10 deg skewed ribbon 680x136 INK surface + 6px gold bottom lip + 8px shadow."""
    w, h = size
    s = min(w, h) / 1080.0
    rw2 = int(round(min(680 * s, w * 0.88 * s) * 2))
    rh2 = int(round(136 * s * 2))
    shadow_y2 = HARD_SHADOW_Y * 2

    slide_x = 0.0
    alpha = 1.0
    sweep_u = None
    if rel_frame is not None:
        rel = int(rel_frame)
        if rel < 10:
            u = min(1.0, rel / 9.0)
            slide_x = _spring_offset(-160.0 * s, 18.0 * s, 0.0, u)
            alpha = min(1.0, 0.65 + rel * 0.35)
        elif 10 <= rel < 22:
            sweep_u = (rel - 10 + 1) / 12.0
        if total_frames is not None and rel >= total_frames - 6:
            u_out = min(1.0, (rel - (total_frames - 6) + 1) / 6.0)
            slide_x -= 240.0 * s * (u_out ** 1.5)
            alpha *= max(0.0, 1.0 - 0.8 * u_out)

    content2 = _card_layer_2x(
        rw2, rh2, INK_SURFACE, border=INK_OUTLINE, bevel=None,
        radius2=RADIUS * 2, border_w2=BORDER_W * 2, bevel_h2=0,
        shadow_y2=shadow_y2,
    )
    # 6px bottom accent lip clipped to inner rounded rect
    lip_h2 = int(round(6 * s * 2))
    b2 = BORDER_W * 2
    inner_mask = Image.new("L", (rw2, rh2), 0)
    ImageDraw.Draw(inner_mask).rounded_rectangle(
        [b2, b2, rw2 - 1 - b2, rh2 - 1 - b2],
        radius=max(2, RADIUS * 2 - b2), fill=255,
    )
    lip = Image.new("RGBA", (rw2, rh2), (0, 0, 0, 0))
    ImageDraw.Draw(lip).rectangle(
        [b2, rh2 - b2 - lip_h2, rw2 - b2, rh2 - b2 - 1],
        fill=GOLD_PRESTIGE,
    )
    lip.putalpha(ImageChops.multiply(lip.getchannel("A"), inner_mask))
    content2.alpha_composite(lip)

    d2 = ImageDraw.Draw(content2)
    pad_l2 = int(round(34 * s * 2))
    eb_txt = str(eyebrow or "").upper()
    t_txt = str(title or "").upper()
    max_tw2 = rw2 - 2 * pad_l2
    if eb_txt:
        ef = _fit_font("display", eb_txt, int(round(34 * s * 2)), max_tw2, 18)
        d2.text((pad_l2, int(round(34 * s * 2))), eb_txt, font=ef,
                fill=GOLD_PRESTIGE, anchor="lm")
    if t_txt:
        tf = _fit_font("display", t_txt, int(round(58 * s * 2)), max_tw2, 26)
        d2.text((pad_l2, int(round(88 * s * 2))), t_txt, font=tf,
                fill=TEXT_CREAM, anchor="lm")

    if sweep_u is not None:
        content2 = _apply_shine_sweep_2x(content2, sweep_u)

    skewed2, _ = _pad_skew_2x(content2, SKEW_DEG)
    w1, h1 = skewed2.width // 2, skewed2.height // 2
    ribbon1 = skewed2.resize((w1, h1), Image.LANCZOS)
    if alpha < 1.0:
        ribbon1.putalpha(ribbon1.getchannel("A").point(lambda v: int(v * alpha)))

    x0, y0, x1, y1 = safe_box(size)
    if pos is None:
        cx = w / 2.0
        cy = y0 + h1 / 2.0 + 14 * s
    else:
        cx = w * float(pos[0])
        cy = h * float(pos[1])
    cx, cy = _clamp_center(cx, cy, w1 / 2.0, h1 / 2.0, size)

    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    _paste_rgba(out, ribbon1, cx - w1 / 2.0 + slide_x, cy - h1 / 2.0)
    return out


# ---------------------------------------------------------------------------
# 6. speedlines_radial (outer-thick -> inner-needle manga speedlines)
# ---------------------------------------------------------------------------
def speedlines_radial(size: tuple[int, int] = (1080, 1920), count: int = 52,
                      inner_frac: float = 0.44, seed: int = 0,
                      alpha: int = 217) -> Image.Image:
    """52 irregular outer-thick -> inner-needle manga lines, 2x AA, clear 44% ellipse."""
    w, h = size
    W2, H2 = w * 2, h * 2
    cx2, cy2 = W2 / 2.0, H2 / 2.0
    rx2 = cx2 * float(inner_frac)
    ry2 = cy2 * float(inner_frac)
    r_corner = math.hypot(cx2, cy2) * 1.16
    count = max(8, int(count))

    im = Image.new("RGBA", (W2, H2), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    rng = random.Random(int(seed) * 9176 + 53)
    step_ang = (2.0 * math.pi) / count

    for i in range(count):
        theta = i * step_ang + rng.uniform(-0.46, 0.46) * step_ang
        ct, st = math.cos(theta), math.sin(theta)
        # Inner radius along ellipse boundary
        denom = math.sqrt((ct / rx2) ** 2 + (st / ry2) ** 2)
        r_ell = 1.0 / max(denom, 1e-6)
        r0 = r_ell * rng.uniform(0.94, 1.13)
        r1 = r_corner * rng.uniform(0.98, 1.14)
        # Outer thickness 6..28 px at 2x (3..14px at 1x), occasional heavier accent line
        hw = rng.uniform(5.0, 17.0) * 2.0
        if rng.random() < 0.16:
            hw *= 1.45
        # Taper: needle tip at inner radius, thick at outer radius
        p_tip = (cx2 + ct * r0, cy2 + st * r0)
        p_l = (cx2 + ct * r1 - st * hw, cy2 + st * r1 + ct * hw)
        p_r = (cx2 + ct * r1 + st * hw, cy2 + st * r1 - ct * hw)
        # Dark contrast outer edge
        hw_d = hw + 5.0
        r0_d = max(0.0, r0 - 2.0)
        r1_d = r1 + 6.0
        d_tip = (cx2 + ct * r0_d, cy2 + st * r0_d)
        d_l = (cx2 + ct * r1_d - st * hw_d, cy2 + st * r1_d + ct * hw_d)
        d_r = (cx2 + ct * r1_d + st * hw_d, cy2 + st * r1_d - ct * hw_d)
        d.polygon([d_tip, d_l, d_r], fill=(7, 10, 18, 150))
        d.polygon([p_tip, p_l, p_r], fill=(255, 255, 255, int(alpha)))

    return im.resize((w, h), Image.LANCZOS)


# ---------------------------------------------------------------------------
# 7. speedlines_horiz (top/bottom 26% bands only, asymmetric tapered streaks)
# ---------------------------------------------------------------------------
def speedlines_horiz(size: tuple[int, int] = (1080, 1920), count: int = 24,
                     alpha: int = 217, seed: int = 0,
                     phase: float = 0.0) -> Image.Image:
    """24 asymmetric tapered horizontal streaks in top & bottom 26% bands only."""
    w, h = size
    W2, H2 = w * 2, h * 2
    count = max(4, int(count))
    im = Image.new("RGBA", (W2, H2), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    rng = random.Random(int(seed) * 7919 + 31)
    bands = [(0.0, 0.26 * h), (0.74 * h, float(h))]
    per_band = [count // 2, count - count // 2]

    for bi, (b0, b1) in enumerate(bands):
        band_h = max(1.0, b1 - b0)
        for _ in range(per_band[bi]):
            y_1x = b0 + rng.uniform(0.05, 0.95) * band_h
            th_1x = rng.uniform(4.0, 18.0)
            length_1x = rng.uniform(0.24, 0.60) * w
            direction = 1 if rng.random() < 0.80 else -1
            base_x = rng.uniform(0.0, w + length_1x)
            x0_1x = ((base_x + float(phase) * direction) % (w + length_1x)) - length_1x

            y2, th2, L2 = y_1x * 2.0, th_1x * 2.0, length_1x * 2.0
            x0 = x0_1x * 2.0
            x1 = x0 + L2
            ht = th2 / 2.0
            tail_len = 0.38 * L2
            if direction >= 0:
                # pointed tail at left, blunt/tapered head at right
                tip = (x0, y2)
                pts = [
                    tip,
                    (x0 + tail_len, y2 - ht),
                    (x1, y2 - ht * 0.86),
                    (x1, y2 + ht * 0.86),
                    (x0 + tail_len, y2 + ht),
                ]
            else:
                tip = (x1, y2)
                pts = [
                    (x0, y2 - ht * 0.86),
                    (x0 + L2 - tail_len, y2 - ht),
                    tip,
                    (x0 + L2 - tail_len, y2 + ht),
                    (x0, y2 + ht * 0.86),
                ]
            # dark contrast edge
            cx_pts = [(x0 + L2 / 2.0), y2]
            dark_pts = []
            for px, py in pts:
                dx = px - cx_pts[0]
                dy = py - y2
                norm = max(1.0, math.hypot(dx, dy))
                dark_pts.append((px + dx / norm * 4.0, py + dy / norm * 4.0))
            d.polygon(dark_pts, fill=(7, 10, 18, 140))
            d.polygon(pts, fill=(255, 255, 255, int(alpha)))

    return im.resize((w, h), Image.LANCZOS)


# ---------------------------------------------------------------------------
# 8. impact_flash (full-frame blend applied directly to base_frame)
# ---------------------------------------------------------------------------
def impact_flash(preset: str = "white_double",
                 base_frame: Image.Image | None = None,
                 size: tuple[int, int] = (1080, 1920),
                 rel_frame: int = 0, fps: int = 30,
                 color=POWER_CYAN) -> Image.Image:
    """DS1-002 impact flash presets: white_double / elemental_bloom / hard_cut_dip."""
    preset = (preset or "white_double").strip().lower()
    rel = int(rel_frame)
    w, h = size
    base_rgb = _fit_base_frame(base_frame, size) if base_frame is not None else None
    white_img = Image.new("RGB", size, (255, 255, 255))

    if preset == "white_double":
        # 2f #FFF 92% + 1f high-contrast B&W (contrast=1.9, sat=0) + 1f #FFF 85%
        if rel < 2:
            if base_rgb is None:
                return Image.new("RGBA", size, (255, 255, 255, 235))
            return Image.blend(base_rgb, white_img, 0.92).convert("RGBA")
        if rel == 2:
            if base_rgb is None:
                return Image.new("RGBA", size, (128, 128, 128, 255))
            bw = ImageEnhance.Color(base_rgb).enhance(0.0)
            bw = ImageEnhance.Contrast(bw).enhance(1.9)
            return bw.convert("RGBA")
        if rel == 3:
            if base_rgb is None:
                return Image.new("RGBA", size, (255, 255, 255, 217))
            return Image.blend(base_rgb, white_img, 0.85).convert("RGBA")
        if base_rgb is not None:
            return base_rgb.convert("RGBA")
        return Image.new("RGBA", size, (0, 0, 0, 0))

    if preset == "elemental_bloom":
        # 6f screen-blend color surge
        if rel < 0 or rel >= 6:
            if base_rgb is not None:
                return base_rgb.convert("RGBA")
            return Image.new("RGBA", size, (0, 0, 0, 0))
        env = (1.0 - rel / 6.0) ** 1.15
        col = _resolve_color(color, POWER_CYAN)[:3]
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        nx = (xx + 0.5 - w * 0.5) / (w * 0.62)
        ny = (yy + 0.5 - h * 0.5) / (h * 0.55)
        d = np.sqrt(nx * nx + ny * ny)
        glow = np.clip(1.0 - d, 0.0, 1.0) ** 1.8
        core = np.exp(-((d * 3.0) ** 2))
        c_arr = np.array(col, dtype=np.float32)
        if base_rgb is not None:
            intensity = (glow * 1.15 + core * 0.85) * env
            overlay = np.clip(
                intensity[..., None] * c_arr[None, None, :] * 1.10
                + core[..., None] * env * 140.0,
                0.0, 255.0,
            )
            base_np = np.asarray(base_rgb, dtype=np.float32)
            out = 255.0 - (255.0 - base_np) * (255.0 - overlay) / 255.0
            rgba = np.dstack([np.clip(out, 0, 255).astype(np.uint8),
                              np.full((h, w), 255, dtype=np.uint8)])
            return Image.fromarray(rgba, "RGBA")
        a = np.clip((glow * 1.05 + core * 0.80) * env, 0.0, 1.0)
        rgb = np.clip(
            c_arr[None, None, :] * (0.55 + 0.45 * core[..., None] * env)
            + core[..., None] * env * 185.0,
            0.0, 255.0,
        )
        rgba = np.dstack([rgb.astype(np.uint8), (a * 255.0).astype(np.uint8)])
        return Image.fromarray(rgba, "RGBA")

    if preset == "hard_cut_dip":
        # 0f flash; 6f caption blackout marker handled by assemble.apply_overlays
        if base_rgb is not None:
            return base_rgb.convert("RGBA")
        return Image.new("RGBA", size, (0, 0, 0, 0))

    raise ValueError(f"Unknown impact_flash preset: {preset!r}")


# ---------------------------------------------------------------------------
# Public dispatcher & cache-state helper
# ---------------------------------------------------------------------------
def _spring_frames(type_name: str, spec: dict) -> int:
    typ = (type_name or "").strip().lower()
    if typ == "charge_bar":
        return 10
    if typ == "hit_counter":
        vals = spec.get("values", spec.get("text", []))
        n = len(vals) if isinstance(vals, (list, tuple)) else 1
        return max(10, (max(1, n) - 1) * int(spec.get("step_frames", 8)) + 10)
    if typ == "price_badge":
        return 22 if bool(spec.get("snap", True)) else 22
    if typ == "chapter_tag":
        return 22
    if typ == "ranking_card":
        return 26
    if typ == "speedlines_radial":
        return 12
    if typ == "speedlines_horiz":
        return 12
    if typ == "impact_flash":
        preset = str(spec.get("preset", "white_double")).lower()
        return 4 if preset == "white_double" else 6
    return 12


def _get_total_frames(spec: dict) -> int | None:
    for key in ("_total_frames", "total_frames", "duration_frames"):
        v = spec.get(key)
        if v is not None:
            try:
                return int(v)
            except Exception:
                pass
    return None


def _price_badge_pos(spec: dict) -> tuple[float, float]:
    pos = spec.get("pos")
    if pos is not None:
        try:
            return (float(pos[0]), float(pos[1]))
        except Exception:
            pass
    side = str(spec.get("side", "") or "").strip().lower()
    if side in ("right", "r", "top_right", "tr"):
        return (0.74, 0.20)
    if side in ("center", "centre", "c", "top_center", "tc"):
        return (0.50, 0.20)
    return (0.24, 0.20)


def render_overlay_frame(spec: dict, rel_frame: int, fps: int = 30,
                         size: tuple[int, int] = (1080, 1920),
                         base_frame: Image.Image | None = None) -> Image.Image:
    """Return RGBA overlay (same `size`) for `rel_frame` (0-based from cue start).

    For ``impact_flash`` and ``ranking_card`` (dimmed backdrop), ``base_frame`` is
    used when provided.
    """
    typ = str(spec.get("type", "")).strip().lower()
    rel = int(rel_frame)
    total_frames = _get_total_frames(spec)

    if typ == "charge_bar":
        return charge_bar(
            size=size,
            total=int(spec.get("total", 8)),
            active=int(spec.get("active", spec.get("total", 8))),
            color=spec.get("color", HEAL_MINT),
            y_frac=float(spec.get("y_frac", 0.156)),
            events=spec.get("events"),
            rel_frame=rel, fps=fps, total_frames=total_frames,
        )
    if typ == "hit_counter":
        return hit_counter(
            size=size,
            pos=tuple(spec.get("pos", (0.24, 0.22))),
            color=spec.get("color", HEAL_MINT),
            values=spec.get("values", spec.get("text", 0)),
            step_frames=int(spec.get("step_frames", 8)),
            climax_color=spec.get("climax_color", ALERT_CORAL),
            rel_frame=rel, fps=fps, total_frames=total_frames,
            pop_frames=int(spec.get("pop_frames", 10)),
        )
    if typ == "ranking_card":
        return ranking_card(
            title=spec.get("title", "RANKING"),
            rows=spec.get("rows", []),
            size=size, base_frame=base_frame,
            rel_frame=rel, fps=fps, total_frames=total_frames,
        )
    if typ == "price_badge":
        return price_badge(
            label=spec.get("label", ""),
            value=spec.get("value", ""),
            accent=spec.get("accent", "POWER_CYAN"),
            size=size,
            pos=_price_badge_pos(spec),
            portrait_path=spec.get("portrait_path"),
            leader_to=spec.get("leader_to"),
            snap=bool(spec.get("snap", True)),
            rel_frame=rel, fps=fps, total_frames=total_frames,
        )
    if typ == "chapter_tag":
        pos = spec.get("pos")
        return chapter_tag(
            eyebrow=spec.get("eyebrow", ""),
            title=spec.get("title", ""),
            size=size,
            pos=tuple(pos) if pos is not None else None,
            rel_frame=rel, fps=fps, total_frames=total_frames,
        )
    if typ == "speedlines_radial":
        seed_idx = (rel // 3) % 3
        return speedlines_radial(
            size=size,
            count=int(spec.get("count", 52)),
            inner_frac=float(spec.get("inner_frac", 0.44)),
            seed=int(spec.get("seed", 0)) * 3 + seed_idx,
        )
    if typ == "speedlines_horiz":
        step = rel // 3
        seed_idx = step % 3
        return speedlines_horiz(
            size=size,
            count=int(spec.get("count", 24)),
            seed=int(spec.get("seed", 0)) * 3 + seed_idx,
            phase=float(spec.get("speed", 140.0)) * step,
        )
    if typ == "impact_flash":
        return impact_flash(
            preset=spec.get("preset", "white_double"),
            base_frame=base_frame,
            size=size,
            rel_frame=rel, fps=fps,
            color=spec.get("color", POWER_CYAN),
        )
    raise ValueError(f"Unknown overlay type: {typ!r}")


def overlay_state_key(spec: dict, rel_frame: int, fps: int = 30,
                      total_frames: int | None = None):
    """Return a compact hashable cache_state_key for assemble.py frame caching.

    Identical visual hold frames map to the same key so 1000-frame episodes
    composite quickly. Returns ``None`` when frame cannot be cached (e.g.
    impact_flash over a live base_frame).
    """
    typ = str(spec.get("type", "")).strip().lower()
    rel = int(rel_frame)
    tf = total_frames if total_frames is not None else _get_total_frames(spec)

    if typ == "charge_bar":
        cur, prev, age = _charge_state(
            int(spec.get("active", spec.get("total", 8))),
            spec.get("events"), rel,
        )
        entry = rel if rel < 10 else "post"
        change = age if (age is not None and 0 <= age < 6) else "hold"
        crit_step = ((rel % 15) * 4 // 15) if cur <= 2 else None
        return (typ, int(spec.get("total", 8)), int(spec.get("active", 8)),
                cur, prev, entry, change, crit_step,
                str(spec.get("color", "")), float(spec.get("y_frac", 0.156)),
                tuple(sorted((int(e.get("frame", 0)), int(e.get("active", 0)))
                             for e in (spec.get("events") or []))))

    if typ == "hit_counter":
        vals = spec.get("values", spec.get("text", 0))
        seq = list(vals) if isinstance(vals, (list, tuple)) else [vals]
        step = max(1, int(spec.get("step_frames", 8)))
        pf = max(2, int(spec.get("pop_frames", 10)))
        idx = min(len(seq) - 1, rel // step)
        age = rel - idx * step
        return (typ, tuple(str(v) for v in seq), idx,
                age if age < pf else pf, pf,
                tuple(spec.get("pos", (0.24, 0.22))),
                str(spec.get("color", "")), str(spec.get("climax_color", "")))

    if typ == "price_badge":
        snap = bool(spec.get("snap", True))
        if not snap and rel < 10:
            phase = ("in", rel)
        elif snap and rel < 12:
            phase = ("sweep", rel)
        elif not snap and 10 <= rel < 22:
            phase = ("sweep", rel)
        elif tf is not None and rel >= tf - 6:
            phase = ("out", rel - (tf - 6))
        else:
            phase = ("hold",)
        return (typ, phase, str(spec.get("label", "")), str(spec.get("value", "")),
                str(spec.get("accent", "")), _price_badge_pos(spec),
                snap, str(spec.get("portrait_path")), repr(spec.get("leader_to")))

    if typ == "chapter_tag":
        if rel < 10:
            phase = ("in", rel)
        elif 10 <= rel < 22:
            phase = ("sweep", rel)
        elif tf is not None and rel >= tf - 6:
            phase = ("out", rel - (tf - 6))
        else:
            phase = ("hold",)
        pos = spec.get("pos")
        pos_key = tuple(pos) if isinstance(pos, (list, tuple)) else pos
        return (typ, phase, str(spec.get("eyebrow", "")), str(spec.get("title", "")),
                pos_key)

    if typ == "ranking_card":
        rows = list(spec.get("rows", []) or [])
        n = len(rows)
        settle = max(26, (n - 1) * 3 + 10 if n else 0)
        phase = rel if rel < settle else "hold"
        row_sig = tuple(
            (r.get("rank"), r.get("label"), r.get("stat"), r.get("grade"),
             bool(r.get("highlight"))) for r in rows
        )
        return (typ, phase, str(spec.get("title", "")), row_sig)

    if typ == "speedlines_radial":
        return (typ, int(spec.get("count", 52)),
                float(spec.get("inner_frac", 0.44)),
                int(spec.get("seed", 0)), (rel // 3) % 3)

    if typ == "speedlines_horiz":
        return (typ, int(spec.get("count", 24)), int(spec.get("seed", 0)),
                rel // 3, float(spec.get("speed", 140.0)))

    if typ == "impact_flash":
        preset = str(spec.get("preset", "white_double")).lower()
        limit = 4 if preset == "white_double" else (6 if preset == "elemental_bloom" else 0)
        phase = rel if rel < limit else "post"
        return (typ, preset, phase, str(spec.get("color", "")))

    return (typ, rel)


def default_overlay_frames(spec: dict, fps: int = 30) -> int:
    """Default cue duration in frames when an overlay omits t1/end_frame."""
    typ = str(spec.get("type", "")).strip().lower()
    if typ == "impact_flash":
        preset = str(spec.get("preset", "white_double")).lower()
        if preset == "white_double":
            return 4
        if preset == "elemental_bloom":
            return 6
        return 6  # hard_cut_dip caption blackout marker
    if typ in ("speedlines_radial", "speedlines_horiz"):
        return 12
    if typ == "hit_counter":
        vals = spec.get("values", spec.get("text", []))
        n = len(vals) if isinstance(vals, (list, tuple)) else 1
        return max(20, (max(1, n) - 1) * int(spec.get("step_frames", 8)) + 20)
    return max(1, int(round(3.0 * fps)))  # 3s sticky default for badges/cards


# ---------------------------------------------------------------------------
# Standalone preview generator
# ---------------------------------------------------------------------------
def _generate_previews(out_dir: pathlib.Path | None = None) -> pathlib.Path:
    if out_dir is None:
        out_dir = pathlib.Path(__file__).resolve().parent.parent / "assets" / "blender" / "overlays_preview"
    out_dir.mkdir(parents=True, exist_ok=True)
    size = (1080, 1920)

    speedlines_radial(size=size).save(out_dir / "speedlines_radial.png")
    speedlines_horiz(size=size).save(out_dir / "speedlines_horiz.png")
    charge_bar(size=size, total=8, active=5).save(out_dir / "charge_bar.png")
    render_overlay_frame(
        {"type": "hit_counter", "values": [12, 60], "step_frames": 8, "pos": [0.24, 0.22]},
        14, 30, size,
    ).save(out_dir / "hit_counter.png")
    render_overlay_frame(
        {
            "type": "ranking_card",
            "title": "TOWN RANKING",
            "rows": [
                {"rank": 1, "label": "SMILING", "stat": "FREE", "grade": "S"},
                {"rank": 2, "label": "HELPING", "stat": "+2 TEARS", "grade": "A"},
                {"rank": 312, "label": "CRYING", "stat": "$500 / TEAR", "grade": "F", "highlight": True},
            ],
        },
        30, 30, size,
    ).save(out_dir / "ranking_card.png")
    render_overlay_frame(
        {"type": "price_badge", "label": "TEARS", "value": "$500 / TEAR",
         "accent": "ALERT_CORAL", "pos": [0.26, 0.20], "snap": True},
        6, 30, size,
    ).save(out_dir / "price_badge.png")
    render_overlay_frame(
        {"type": "chapter_tag", "eyebrow": "CHAPTER 01", "title": "MINI TEAR TAX"},
        15, 30, size,
    ).save(out_dir / "chapter_tag.png")
    render_overlay_frame(
        {"type": "impact_flash", "preset": "elemental_bloom", "color": "POWER_CYAN"},
        1, 30, size,
    ).save(out_dir / "impact_flash_sample.png")
    return out_dir


if __name__ == "__main__":
    out = _generate_previews()
    print(f"Preview overlays written -> {out}")
