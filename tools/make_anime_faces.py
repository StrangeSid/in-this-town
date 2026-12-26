#!/usr/bin/env python3
"""Generate 2x supersampled 4-layer anime face PNGs + 90 legacy fallback PNGs.

All artwork is drawn at 2048x2048 and LANCZOS-downsampled to 1024x1024.
Outputs:
  assets/blender/faces/layers/base_brows/*.png   (7 white-alpha brow masks)
  assets/blender/faces/layers/eyes/*.png         (50 = 5 colors x 10 eye states)
  assets/blender/faces/layers/mouth/*.png        (11 locked-anchor MY=742 mouths)
  assets/blender/faces/layers/fx/*.png           (6 combinable FX overlays)
  assets/blender/faces/{color}_{expr}.png        (75 legacy flat fallbacks)
  assets/blender/faces/dark_{expr}_bandage.png   (15 legacy bandaged fallbacks)
"""
from __future__ import annotations

import argparse
import math
import pathlib
import sys

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = pathlib.Path(__file__).resolve().parent.parent
BLENDER_DIR = pathlib.Path(__file__).resolve().parent / "blender"
if str(BLENDER_DIR) not in sys.path:
    sys.path.insert(0, str(BLENDER_DIR))

import face_compositor as fc  # noqa: E402

OUT_DIR = ROOT / "assets" / "blender" / "faces"
LAYERS_DIR = OUT_DIR / "layers"
BASE_BROWS_DIR = LAYERS_DIR / "base_brows"
EYES_DIR = LAYERS_DIR / "eyes"
MOUTH_DIR = LAYERS_DIR / "mouth"
FX_DIR = LAYERS_DIR / "fx"

S = 1024
SS = 2
SS_S = S * SS  # 2048

EY = 510
EX = 248
MY = 742
BROW_Y = 346

INK = (22, 20, 26, 255)
INK_RGB = (22, 20, 26)
SCLERA = (252, 251, 247, 255)          # #FCFBF7
LID_SHADOW = (206, 214, 232)           # #CED6E8
MOUTH_INTERIOR = (142, 37, 56, 255)    # #8E2538
MOUTH_THROAT = (94, 22, 40, 255)       # #5E1628
TONGUE = (223, 106, 120, 255)          # #DF6A78
TEETH = (252, 251, 247, 255)
BLUSH_RGB = (255, 126, 108)            # #FF7E6C warm coral-peach
DREAD_RGB = (27, 20, 51)               # #1B1433
BANDAGE_CLOTH = (239, 226, 204, 255)   # #EFE2CC
BANDAGE_EDGE = (90, 70, 54, 255)       # #5A4636
BANDAGE_PAD = (224, 206, 179, 255)     # #E0CEB3
BANDAGE_VENT = (122, 97, 74, 220)

# (dark_rgb, base_rgb, light_rgb)
IRIS_PALETTES: dict[str, tuple[tuple[int, int, int], tuple[int, int, int], tuple[int, int, int]]] = {
    "dark":  ((34, 36, 56),   (68, 66, 104),   (126, 136, 192)),
    "red":   ((120, 14, 26),  (204, 38, 46),   (255, 124, 72)),
    "blue":  ((16, 68, 164),  (40, 132, 238),  (102, 218, 255)),
    "green": ((14, 104, 66),  (34, 178, 104),  (106, 248, 172)),
    "gold":  ((140, 84, 10),  (222, 152, 24),  (255, 226, 92)),
}

LEGACY_EXPRESSIONS: tuple[str, ...] = (
    "neutral",
    "determined",
    "smile",
    "smirk",
    "grin",
    "angry",
    "shout",
    "shocked",
    "worried",
    "sad",
    "cry",
    "wince",
    "blink",
    "talk_a",
    "talk_b",
)


# ---------------------------------------------------------------------------
# Geometry & color helpers (all coordinates in final 1024 space, scaled x2)
# ---------------------------------------------------------------------------

def P(x: float, y: float) -> tuple[float, float]:
    """Scale a 1024-space point to 2048-space."""
    return (x * SS, y * SS)


def clamp_byte(v: float) -> int:
    return max(0, min(255, int(round(v))))


def rgb_scale(rgb: tuple[int, int, int], factor: float) -> tuple[int, int, int]:
    return tuple(clamp_byte(c * factor) for c in rgb)


def rgba(rgb: tuple[int, int, int], a: int = 255) -> tuple[int, int, int, int]:
    return (rgb[0], rgb[1], rgb[2], a)


def downsample_2x(img: Image.Image) -> Image.Image:
    return img.resize((S, S), Image.Resampling.LANCZOS)


def cubic_pts(
    p0: tuple[float, float],
    p1: tuple[float, float],
    p2: tuple[float, float],
    p3: tuple[float, float],
    n: int = 44,
) -> list[tuple[float, float]]:
    pts: list[tuple[float, float]] = []
    for i in range(n + 1):
        t = i / n
        mt = 1.0 - t
        x = (mt**3) * p0[0] + 3 * (mt**2) * t * p1[0] + 3 * mt * (t**2) * p2[0] + (t**3) * p3[0]
        y = (mt**3) * p0[1] + 3 * (mt**2) * t * p1[1] + 3 * mt * (t**2) * p2[1] + (t**3) * p3[1]
        pts.append((x, y))
    return pts


def quad_pts(
    p0: tuple[float, float],
    p1: tuple[float, float],
    p2: tuple[float, float],
    n: int = 32,
) -> list[tuple[float, float]]:
    pts: list[tuple[float, float]] = []
    for i in range(n + 1):
        t = i / n
        mt = 1.0 - t
        x = (mt**2) * p0[0] + 2 * mt * t * p1[0] + (t**2) * p2[0]
        y = (mt**2) * p0[1] + 2 * mt * t * p1[1] + (t**2) * p2[1]
        pts.append((x, y))
    return pts


def tapered_ribbon(
    pts: list[tuple[float, float]],
    width_fn,
) -> list[tuple[float, float]]:
    """Build a 2048-space filled polygon from a 1024-space centerline and width fn."""
    n = len(pts)
    left: list[tuple[float, float]] = []
    right: list[tuple[float, float]] = []
    for i, (x, y) in enumerate(pts):
        if i == 0:
            tx, ty = pts[1][0] - x, pts[1][1] - y
        elif i == n - 1:
            tx, ty = x - pts[n - 2][0], y - pts[n - 2][1]
        else:
            tx, ty = pts[i + 1][0] - pts[i - 1][0], pts[i + 1][1] - pts[i - 1][1]
        mag = math.hypot(tx, ty) or 1.0
        nx, ny = -ty / mag, tx / mag
        t = i / (n - 1) if n > 1 else 0.0
        hw = width_fn(t) * 0.5
        left.append(P(x + nx * hw, y + ny * hw))
        right.append(P(x - nx * hw, y - ny * hw))
    return left + list(reversed(right))


def bell_width(peak_w: float, end_w: float, peak_pos: float = 0.45):
    def fn(t: float) -> float:
        if t <= peak_pos:
            u = t / peak_pos if peak_pos > 0 else 1.0
            s = math.sin(u * math.pi * 0.5)
        else:
            u = (t - peak_pos) / (1.0 - peak_pos) if peak_pos < 1 else 1.0
            s = math.cos(u * math.pi * 0.5)
        s = max(0.0, min(1.0, s))
        return end_w + (peak_w - end_w) * (s**0.85)
    return fn


def brow_width_fn(t: float) -> float:
    if t <= 0.42:
        u = t / 0.42
        s = max(0.0, min(1.0, math.sin(u * math.pi * 0.5)))
        return 17.0 + (27.0 - 17.0) * s
    u = (t - 0.42) / 0.58
    s = max(0.0, min(1.0, math.cos(u * math.pi * 0.5)))
    return 10.5 + (27.0 - 10.5) * (s**0.8)


def draw_filled_poly_2x(img: Image.Image, poly_1024: list[tuple[float, float]], fill: tuple[int, int, int, int]) -> None:
    d = ImageDraw.Draw(img)
    d.polygon([P(x, y) for x, y in poly_1024], fill=fill)


# ---------------------------------------------------------------------------
# Layer 1: Eyes (50 PNGs = 5 colors x 10 states)
# ---------------------------------------------------------------------------

def eye_sclera_curves(
    cx: int,
    side: int,
    hw: float,
    inner_v: float,
    top_c1: tuple[float, float],
    top_c2: tuple[float, float],
    outer_v: float,
    bot_c1: tuple[float, float],
    bot_c2: tuple[float, float],
) -> tuple[list[tuple[float, float]], list[tuple[float, float]]]:
    """Return (upper_pts, lower_pts) in 1024 coords from inner corner to outer."""

    def m(u: float, v: float) -> tuple[float, float]:
        return (cx + side * u, EY + v)

    upper = cubic_pts(m(-hw, inner_v), m(top_c1[0], top_c1[1]), m(top_c2[0], top_c2[1]), m(hw, outer_v), n=44)
    lower = cubic_pts(m(hw, outer_v), m(bot_c1[0], bot_c1[1]), m(bot_c2[0], bot_c2[1]), m(-hw, inner_v), n=44)
    return upper, lower


def build_iris_crop(
    color_name: str,
    rx: float,
    ry: float,
    state: str,
) -> Image.Image:
    """Build clipped elliptical 3-tone iris crop at 2048 px resolution."""
    dark_rgb, base_rgb, light_rgb = IRIS_PALETTES[color_name]
    w2 = max(4, int(round(rx * 2 * SS)))
    h2 = max(4, int(round(ry * 2 * SS)))

    dark = np.array(rgb_scale(dark_rgb, 0.62), dtype=np.float32)       # top darkened 0.62x
    base = np.array(base_rgb, dtype=np.float32)
    light = np.array(rgb_scale(light_rgb, 1.25), dtype=np.float32)     # bottom brightened 1.25x

    t = np.linspace(0.0, 1.0, h2, dtype=np.float32)[:, None]
    mid_top = dark * 0.35 + base * 0.65
    rgb_top = dark[None, :] * (1.0 - (t / 0.36)) + mid_top[None, :] * (t / 0.36)
    rgb_bot = base[None, :] * (1.0 - ((t - 0.60) / 0.40)) + light[None, :] * ((t - 0.60) / 0.40)
    rgb = np.where(t < 0.36, rgb_top, np.where(t > 0.60, rgb_bot, base[None, :]))
    rgb_2d = np.broadcast_to(rgb[:, None, :], (h2, w2, 3)).copy()

    # Bright crescent in lower iris
    yy, xx = np.mgrid[-1.0:1.0:complex(h2), -1.0:1.0:complex(w2)]
    rad = (xx / 0.80) ** 2 + ((yy - 0.38) / 0.56) ** 2
    crescent = np.clip((1.05 - rad) / 0.35, 0.0, 1.0) * (yy > 0.05)
    crescent = np.clip(crescent, 0.0, 1.0)[..., None]
    bright = np.clip(light * 1.14, 0, 255)
    rgb_2d = rgb_2d * (1.0 - 0.66 * crescent) + bright[None, None, :] * (0.66 * crescent)

    # Subtle inner glowing ring for glow_power
    if state == "glow_power":
        r = np.sqrt(xx**2 + yy**2)
        ring = np.exp(-((r - 0.64) / 0.10) ** 2)
        pale = np.array([245.0, 252.0, 255.0], dtype=np.float32)
        rgb_2d = rgb_2d * (1.0 - 0.72 * ring[..., None]) + pale[None, None, :] * (0.72 * ring[..., None])
        core = np.clip((0.42 - r) / 0.28, 0.0, 1.0)[..., None]
        rgb_2d = rgb_2d * (1.0 - 0.45 * core) + pale[None, None, :] * (0.45 * core)

    # Elliptical alpha mask (hard at 2048 -> 2x2 AA after LANCZOS)
    ellipse = (xx**2 + yy**2) <= 1.0
    alpha_2d = np.where(ellipse, 255, 0).astype(np.uint8)
    rgba_arr = np.dstack((np.clip(rgb_2d, 0, 255).astype(np.uint8), alpha_2d))
    crop = Image.fromarray(rgba_arr, mode="RGBA")
    cd = ImageDraw.Draw(crop)
    c = (w2 / 2.0, h2 / 2.0)

    # Outer iris rim (subtle darker ring for crisp anime edge)
    rim_rx = w2 / 2.0 - 2.0
    rim_ry = h2 / 2.0 - 2.0
    cd.ellipse(
        [c[0] - rim_rx, c[1] - rim_ry, c[0] + rim_rx, c[1] + rim_ry],
        outline=rgba(INK_RGB, 200),
        width=10,
    )

    # Pupil: sharp dark center (56x62 final), or 28px pinprick in wide_shock
    if state == "wide_shock":
        px_r = 14.0 * SS  # 28px diameter
        py_r = 14.0 * SS
    else:
        px_r = 28.0 * SS  # 56px wide
        py_r = 31.0 * SS  # 62px tall
    cd.ellipse([c[0] - px_r, c[1] - py_r, c[0] + px_r, c[1] + py_r], fill=INK)

    # Soft inner rim glow for glow_power
    if state == "glow_power":
        grx = rx * SS * 0.56
        gry = ry * SS * 0.56
        cd.ellipse(
            [c[0] - grx, c[1] - gry, c[0] + grx, c[1] + gry],
            outline=(252, 254, 255, 235),
            width=12,
        )

    return crop


def draw_iris_highlights(
    d: ImageDraw.ImageDraw,
    ix: float,
    iy: float,
    state: str,
) -> None:
    """Draw crisp dual specular (or diamond sparkle for glow_power)."""
    if state == "wide_shock":
        # Spec: wide_shock uses zero highlights
        return

    if state == "glow_power":
        # 4-point crisp white diamond sparkle in top-left + secondary rim dot
        sx, sy = ix - 20.0, iy - 24.0
        outer_r = 23.0
        inner_r = 7.0
        star: list[tuple[float, float]] = []
        for k in range(8):
            ang = k * math.pi / 4.0
            r = outer_r if k % 2 == 0 else inner_r
            star.append(P(sx + math.cos(ang) * r, sy + math.sin(ang) * r))
        d.polygon(star, fill=(255, 255, 255, 255))
        rx_dot, ry_dot = ix + 24.0, iy + 26.0
        d.ellipse(
            [P(rx_dot - 8.5, ry_dot - 8.5), P(rx_dot + 8.5, ry_dot + 8.5)],
            fill=(255, 255, 255, 255),
        )
        return

    # Primary top-left teardrop 34x40 final + pointed corner glow
    tx, ty = ix - 24.0, iy - 27.0
    d.ellipse([P(tx - 17, ty - 20), P(tx + 17, ty + 20)], fill=(255, 255, 255, 255))
    d.polygon(
        [P(tx + 5, ty - 18), P(tx + 23, ty - 29), P(tx + 13, ty - 5)],
        fill=(255, 255, 255, 255),
    )

    # Secondary bottom-right rim dot 17x17 final
    rx_dot, ry_dot = ix + 24.0, iy + 26.0
    d.ellipse(
        [P(rx_dot - 8.5, ry_dot - 8.5), P(rx_dot + 8.5, ry_dot + 8.5)],
        fill=(255, 255, 255, 255),
    )


def draw_open_eye_lashes(
    img: Image.Image,
    cx: int,
    side: int,
    upper: list[tuple[float, float]],
    lower: list[tuple[float, float]],
    upper_peak: float = 36.0,
    upper_outer: float = 14.0,
    lower_peak: float = 10.0,
    wing_len: float = 18.0,
    wing_lift: float = 10.0,
) -> None:
    """Draw tapered Bezier upper lash (36px -> 14px wing) + lower lid inner 60%."""
    d = ImageDraw.Draw(img)

    # Upper lash centerline slightly above the sclera boundary so it caps the top cleanly
    lash_pts: list[tuple[float, float]] = []
    n = len(upper)
    for i, (x, y) in enumerate(upper):
        t = i / (n - 1)
        # Shift slightly upward at center, less at corners
        lift = 2.5 * math.sin(t * math.pi)
        lash_pts.append((x, y - lift))

    # Extend outer wing smoothly past the outer corner
    ox, oy = upper[-1]
    wing_pts = [
        (ox + side * wing_len * 0.55, oy - wing_lift * 0.45),
        (ox + side * wing_len, oy - wing_lift),
    ]
    lash_pts.extend(wing_pts)

    def upper_w(t: float) -> float:
        # t=0 inner .. ~0.88 outer corner .. 1.0 wing tip
        inner_w = max(7.0, upper_peak * 0.28)
        if t <= 0.06:
            s = t / 0.06
            return inner_w + (upper_peak * 0.42 - inner_w) * s
        if t <= 0.50:
            u = (t - 0.06) / 0.44
            return upper_peak * 0.42 + (upper_peak - upper_peak * 0.42) * math.sin(u * math.pi * 0.5)
        if t <= 0.88:
            u = (t - 0.50) / 0.38
            return upper_peak + (upper_peak * 0.56 - upper_peak) * math.sin(u * math.pi * 0.5)
        u = (t - 0.88) / 0.12
        return upper_peak * 0.56 * (1.0 - u) + upper_outer * 0.0 + (upper_outer - upper_peak * 0.56) * u

    poly = tapered_ribbon(lash_pts, upper_w)
    d.polygon(poly, fill=INK)

    # Sharp upper lash corner wing accent
    wx, wy = ox + side * wing_len, oy - wing_lift
    d.polygon(
        [
            P(ox - side * 10, oy - 15),
            P(wx + side * 5, wy - 6),
            P(wx - side * 5, wy + 7.5),
            P(ox - side * 15, oy + 15),
        ],
        fill=INK,
    )

    # Lower lid lash: 10px across inner 60% (from inner corner toward center)
    outer60 = lower[-1]  # lower runs outer -> inner, so reverse to inner -> outer
    inner_to_outer = list(reversed(lower))
    m = len(inner_to_outer)
    cut = max(4, int(round(m * 0.62)))
    lo_pts = inner_to_outer[:cut]

    def lower_w(t: float) -> float:
        return max(1.8, lower_peak * (math.sin(t * math.pi) ** 0.75) * 0.96 + 1.8 * (1.0 - t))

    d.polygon(tapered_ribbon(lo_pts, lower_w), fill=INK)

    # Subtle outer lower rim hairline (20% outer) to define sclera cleanly without sticker look
    rim_pts = inner_to_outer[max(cut - 2, 0):]
    if len(rim_pts) >= 3:
        d.line([P(x, y + 1) for x, y in rim_pts], fill=rgba(INK_RGB, 105), width=5, joint="curve")


def render_eye_large(
    color_name: str,
    state: str,
    cx: int,
    side: int,
) -> Image.Image:
    """Draw an open/sclera-based eye at 2048 and downsample to 1024."""
    img = Image.new("RGBA", (SS_S, SS_S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    if state == "open":
        upper, lower = eye_sclera_curves(
            cx, side, 125,
            inner_v=8, top_c1=(-68, -142), top_c2=(35, -140), outer_v=-12,
            bot_c1=(72, 132), bot_c2=(-52, 142),
        )
        iris_rx, iris_ry = 64.0, 72.0
        gaze = (0.0, 0.0)
        lash_kw = dict(upper_peak=45.0, upper_outer=17.5, lower_peak=12.5, wing_len=22.5, wing_lift=12.5)
    elif state == "half_lid":
        upper, lower = eye_sclera_curves(
            cx, side, 125,
            inner_v=12, top_c1=(-52, -80), top_c2=(42, -88), outer_v=-30,
            bot_c1=(70, 120), bot_c2=(-52, 130),
        )
        iris_rx, iris_ry = 64.0, 72.0
        gaze = (0.0, 0.0)
        lash_kw = dict(upper_peak=40.0, upper_outer=17.5, lower_peak=11.5, wing_len=20.0, wing_lift=9.0)
    elif state == "narrow_fierce":
        upper, lower = eye_sclera_curves(
            cx, side, 125,
            inner_v=28, top_c1=(-45, -34), top_c2=(45, -58), outer_v=-54,
            bot_c1=(79, 102), bot_c2=(-32, 106),
        )
        iris_rx, iris_ry = 64.0, 72.0
        gaze = (0.0, 0.0)
        lash_kw = dict(upper_peak=40.0, upper_outer=17.5, lower_peak=11.5, wing_len=20.0, wing_lift=10.0)
    elif state == "wide_shock":
        upper, lower = eye_sclera_curves(
            cx, side, 120,
            inner_v=12, top_c1=(-80, -168), top_c2=(80, -168), outer_v=12,
            bot_c1=(85, 168), bot_c2=(-85, 168),
        )
        iris_rx, iris_ry = 47.5, 55.0
        gaze = (0.0, 0.0)
        lash_kw = dict(upper_peak=27.5, upper_outer=12.5, lower_peak=7.5, wing_len=15.0, wing_lift=7.5)
    elif state == "side_smug":
        upper, lower = eye_sclera_curves(
            cx, side, 125,
            inner_v=20, top_c1=(-45, -68), top_c2=(55, -98), outer_v=-15,
            bot_c1=(77, 102), bot_c2=(-38, 108),
        )
        iris_rx, iris_ry = 64.0, 72.0
        gaze = (18.0, 7.5)  # defaults slightly right/down
        lash_kw = dict(upper_peak=40.0, upper_outer=17.5, lower_peak=12.5, wing_len=22.5, wing_lift=9.0)
    elif state == "glow_power":
        upper, lower = eye_sclera_curves(
            cx, side, 125,
            inner_v=18, top_c1=(-58, -132), top_c2=(45, -132), outer_v=-20,
            bot_c1=(70, 130), bot_c2=(-48, 138),
        )
        iris_rx, iris_ry = 65.0, 73.0
        gaze = (0.0, 0.0)
        lash_kw = dict(upper_peak=42.5, upper_outer=17.5, lower_peak=12.5, wing_len=22.5, wing_lift=12.5)
    else:
        raise ValueError(f"Unsupported large eye state: {state}")

    sclera_poly = upper + lower[1:-1]
    ys = [y for _, y in sclera_poly]
    y_min, y_max = min(ys), max(ys)

    # Sclera polygon & mask
    sclera_2x = [P(x, y) for x, y in sclera_poly]
    d.polygon(sclera_2x, fill=SCLERA)

    sclera_mask = Image.new("L", (SS_S, SS_S), 0)
    md = ImageDraw.Draw(sclera_mask)
    md.polygon(sclera_2x, fill=255)

    # Optional soft inner glow halo behind glow_power iris (still inside sclera)
    ix, iy = cx + gaze[0], EY + 2.0 + gaze[1]
    if state == "glow_power":
        glow_layer = Image.new("RGBA", (SS_S, SS_S), (0, 0, 0, 0))
        gd = ImageDraw.Draw(glow_layer)
        gd.ellipse(
            [P(ix - iris_rx - 14, iy - iris_ry - 14), P(ix + iris_rx + 14, iy + iris_ry + 14)],
            fill=rgba(rgb_scale(IRIS_PALETTES[color_name][2], 1.25), 165),
        )
        glow_layer = glow_layer.filter(ImageFilter.GaussianBlur(radius=16))
        # Clip glow to sclera
        glow_a = ImageChops.multiply(glow_layer.getchannel("A"), sclera_mask)
        glow_layer.putalpha(glow_a)
        img = Image.alpha_composite(img, glow_layer)
        d = ImageDraw.Draw(img)

    # Iris crop clipped to sclera mask
    iris_crop = build_iris_crop(color_name, iris_rx, iris_ry, state)
    iw, ih = iris_crop.size
    iris_full = Image.new("RGBA", (SS_S, SS_S), (0, 0, 0, 0))
    px = int(round(ix * SS - iw / 2.0))
    py = int(round(iy * SS - ih / 2.0))
    iris_full.paste(iris_crop, (px, py), iris_crop)
    clipped_alpha = ImageChops.multiply(iris_full.getchannel("A"), sclera_mask)
    iris_full.putalpha(clipped_alpha)
    img = Image.alpha_composite(img, iris_full)

    # Upper-lid shadow: top 24% of eye opening, #CED6E8 @ 75% alpha band
    shadow_y = y_min + 0.24 * (y_max - y_min)
    shadow = Image.new("RGBA", (SS_S, SS_S), rgba(LID_SHADOW, 0))
    sd = ImageDraw.Draw(shadow)
    sd.rectangle([0, 0, SS_S, int(round(shadow_y * SS))], fill=rgba(LID_SHADOW, 191))
    shadow.putalpha(ImageChops.multiply(shadow.getchannel("A"), sclera_mask))
    img = Image.alpha_composite(img, shadow)

    # Iris highlights on top of shadow so specular stays crisp
    d = ImageDraw.Draw(img)
    draw_iris_highlights(d, ix, iy, state)

    # Extra glow_power sparkle outside iris corner
    if state == "glow_power":
        sx, sy = ix + 34.0, iy - 36.0
        inner_r = 5.0
        outer_r = 15.0
        star = []
        for k in range(8):
            ang = k * math.pi / 4.0
            r = outer_r if k % 2 == 0 else inner_r
            star.append(P(sx + math.cos(ang) * r, sy + math.sin(ang) * r))
        d.polygon(star, fill=(255, 255, 255, 255))

    # Tapered lashes
    draw_open_eye_lashes(img, cx, side, upper, lower, **lash_kw)

    # Subtle smug lower-lid cheek squint tick for side_smug
    if state == "side_smug":
        d = ImageDraw.Draw(img)
        sx = cx + side * 22
        sy = EY + 92
        d.polygon(
            tapered_ribbon(
                cubic_pts(
                    (sx - 42 * side, sy + 2),
                    (sx - 12 * side, sy + 12),
                    (sx + 22 * side, sy + 10),
                    (sx + 52 * side, sy - 2),
                    n=24,
                ),
                bell_width(8.5, 2.5, 0.5),
            ),
            fill=rgba(INK_RGB, 195),
        )

    return img


def render_eye_closed(state: str, cx: int, side: int) -> Image.Image:
    """Draw closed / symbolic anime eye states at 2048 and downsample."""
    img = Image.new("RGBA", (SS_S, SS_S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    if state == "closed_happy":
        # ^ ^ bold upward arch + crisp outer lash flick
        pts = cubic_pts(
            (cx - side * 112, EY + 28),
            (cx - side * 44, EY - 72),
            (cx + side * 44, EY - 72),
            (cx + side * 112, EY + 28),
            n=44,
        )
        # Add small outer wing flick upward
        pts.append((cx + side * 132, EY + 8))
        poly = tapered_ribbon(pts, bell_width(42.0, 11.0, 0.48))
        d.polygon(poly, fill=INK)
        # Cheek/eye-corner happy crease dimple
        d.polygon(
            tapered_ribbon(
                quad_pts(
                    (cx - side * 94, EY + 40),
                    (cx, EY + 62),
                    (cx + side * 94, EY + 40),
                    n=22,
                ),
                bell_width(7.5, 2.5, 0.5),
            ),
            fill=rgba(INK_RGB, 85),
        )

    elif state == "closed_wince":
        # > < tight inward-pointing curved chevrons
        pts = cubic_pts(
            (cx + side * 108, EY - 68),
            (cx + side * 28, EY - 30),
            (cx - side * 40, EY - 10),
            (cx - side * 74, EY + 2),
            n=30,
        ) + cubic_pts(
            (cx - side * 74, EY + 2),
            (cx - side * 38, EY + 20),
            (cx + side * 30, EY + 42),
            (cx + side * 108, EY + 72),
            n=30,
        )[1:]
        poly = tapered_ribbon(pts, bell_width(40.0, 13.5, 0.50))
        d.polygon(poly, fill=INK)
        # Outer brow-wince crease ticks
        d.polygon(
            tapered_ribbon(
                [(cx + side * 84, EY - 84), (cx + side * 122, EY - 76)],
                bell_width(10.0, 5.0, 0.5),
            ),
            fill=rgba(INK_RGB, 195),
        )

    elif state == "blink":
        # Sleek calm downward curve + outer lash wing
        pts = cubic_pts(
            (cx - side * 112, EY + 12),
            (cx - side * 40, EY + 45),
            (cx + side * 40, EY + 45),
            (cx + side * 112, EY + 12),
            n=40,
        )
        pts.extend(
            [
                (cx + side * 130, EY + 3),
                (cx + side * 142, EY - 6),
            ]
        )
        poly = tapered_ribbon(pts, bell_width(37.5, 12.5, 0.48))
        d.polygon(poly, fill=INK)
        # Subtle lower lash shadow line
        d.polygon(
            tapered_ribbon(
                quad_pts(
                    (cx - side * 60, EY + 53),
                    (cx, EY + 67),
                    (cx + side * 60, EY + 53),
                    n=18,
                ),
                bell_width(7.5, 2.5, 0.5),
            ),
            fill=rgba(INK_RGB, 100),
        )

    elif state == "ko_cross":
        # Bold Haaru X X knockout
        s1 = quad_pts(
            (cx - 78, EY - 70),
            (cx - 5, EY - 5),
            (cx + 78, EY + 70),
            n=26,
        )
        s2 = quad_pts(
            (cx + 78, EY - 70),
            (cx + 5, EY - 5),
            (cx - 78, EY + 70),
            n=26,
        )
        d.polygon(tapered_ribbon(s1, bell_width(38.0, 15.0, 0.5)), fill=INK)
        d.polygon(tapered_ribbon(s2, bell_width(38.0, 15.0, 0.5)), fill=INK)

    else:
        raise ValueError(f"Unsupported closed eye state: {state}")

    return img


def render_eye(color_name: str, state: str) -> Image.Image:
    if state in ("closed_happy", "closed_wince", "blink", "ko_cross"):
        # Draw both left and right eyes onto one layer at 2048x2048
        img = Image.new("RGBA", (SS_S, SS_S), (0, 0, 0, 0))
        for side, cx in ((-1, 512 - EX), (1, 512 + EX)):
            eye = render_eye_closed(state, cx, side)
            img = Image.alpha_composite(img, eye)
        return downsample_2x(img)
    # Open/sclera-based states: render left and right separately at 2048x2048 then combine
    img = Image.new("RGBA", (SS_S, SS_S), (0, 0, 0, 0))
    for side, cx in ((-1, 512 - EX), (1, 512 + EX)):
        eye = render_eye_large(color_name, state, cx, side)
        img = Image.alpha_composite(img, eye)
    return downsample_2x(img)


# ---------------------------------------------------------------------------
# Layer 2: Base Brows (7 monochrome WHITE alpha masks)
# ---------------------------------------------------------------------------

def render_brow(state: str) -> Image.Image:
    """Render 1024x1024 monochrome WHITE RGBA mask (shape in alpha channel)."""
    img = Image.new("RGBA", (SS_S, SS_S), (255, 255, 255, 0))
    if state == "none":
        return downsample_2x(img)

    d = ImageDraw.Draw(img)

    def draw_one_brow(cx: int, side: int, pts_local: list[tuple[float, float]], peak_w: float = 27.0) -> None:
        # pts_local in (u, dy) relative to (cx, BROW_Y); u<0 inner, u>0 outer
        pts = [(cx + side * u, BROW_Y + dy) for u, dy in pts_local]
        poly = tapered_ribbon(pts, brow_width_fn)
        d.polygon(poly, fill=(255, 255, 255, 255))

    def bez(u0, d0, u1, d1, u2, d2, u3, d3):
        return cubic_pts((u0, d0), (u1, d1), (u2, d2), (u3, d3), n=32)

    left_cx = 512 - EX
    right_cx = 512 + EX

    if state == "relaxed":
        # Gentle natural arch around Y=346
        pts = bez(-94, 2, -39, -20, 39, -18, 106, 2)
        draw_one_brow(left_cx, -1, pts)
        draw_one_brow(right_cx, 1, pts)
    elif state == "determined":
        # Firm inward-downward slant
        pts = bez(-96, 18, -37, -5, 44, -25, 108, -18)
        draw_one_brow(left_cx, -1, pts)
        draw_one_brow(right_cx, 1, pts)
    elif state == "angry":
        # Inner corner drops to Y=384 (+38) cutting upper lash
        pts = bez(-96, 38, -32, 14, 44, -20, 108, -30)
        draw_one_brow(left_cx, -1, pts)
        draw_one_brow(right_cx, 1, pts)
    elif state == "worried":
        # Inner corner lifts -30px to Y=316; outer droops to Y=362
        pts = bez(-94, -30, -35, -40, 46, -2, 104, 16)
        draw_one_brow(left_cx, -1, pts)
        draw_one_brow(right_cx, 1, pts)
    elif state == "raised_shock":
        # Rises to ~Y=302
        pts = bez(-92, -32, -35, -52, 39, -50, 104, -28)
        draw_one_brow(left_cx, -1, pts)
        draw_one_brow(right_cx, 1, pts)
    elif state == "smirk_asym":
        # Left brow relaxed/confident; right brow arched cocky lift
        left_pts = bez(-94, 6, -37, -14, 39, -16, 106, 2)
        right_pts = bez(-94, -8, -32, -42, 44, -52, 108, -36)
        draw_one_brow(left_cx, -1, left_pts)
        draw_one_brow(right_cx, 1, right_pts)
    else:
        raise ValueError(f"Unknown brow state: {state}")

    out = downsample_2x(img)
    # Ensure RGB is pure white everywhere so runtime tinting never picks up dark fringe RGB
    alpha = out.getchannel("A")
    pure_white = Image.merge(
        "RGBA",
        (
            Image.new("L", (S, S), 255),
            Image.new("L", (S, S), 255),
            Image.new("L", (S, S), 255),
            alpha,
        ),
    )
    return pure_white


# ---------------------------------------------------------------------------
# Layer 3: Mouths (11 PNGs, locked anchor MY=742)
# ---------------------------------------------------------------------------

def _poly_outline(d: ImageDraw.ImageDraw, pts_1024: list[tuple[float, float]], width: float = 12.0, fill=INK) -> None:
    p2 = [P(x, y) for x, y in pts_1024]
    d.line(p2 + [p2[0]], fill=fill, width=int(round(width * SS)), joint="curve")
    # Ensure smooth closed joins
    r = width * SS * 0.5
    for x, y in p2:
        d.ellipse([x - r, y - r, x + r, y + r], fill=fill)


def _draw_open_mouth_shape(
    img: Image.Image,
    outer_poly: list[tuple[float, float]],
    outline_w: float = 12.0,
    upper_teeth_h: float = 0.0,
    lower_teeth_h: float = 0.0,
    tongue: bool = False,
    throat_shadow: bool = True,
    outer_top_y: float | None = None,
    outer_bot_y: float | None = None,
) -> Image.Image:
    """Fill an open mouth silhouette with interior, teeth, tongue, and outline."""
    s_mask = Image.new("L", (SS_S, SS_S), 0)
    md = ImageDraw.Draw(s_mask)
    md.polygon([P(x, y) for x, y in outer_poly], fill=255)

    interior = Image.new("RGBA", (SS_S, SS_S), (0, 0, 0, 0))
    idraw = ImageDraw.Draw(interior)
    ys = [y for _, y in outer_poly]
    xs = [x for x, _ in outer_poly]
    y0 = outer_top_y if outer_top_y is not None else min(ys)
    y1 = outer_bot_y if outer_bot_y is not None else max(ys)
    x0, x1 = min(xs), max(xs)

    # Base interior crimson
    idraw.rectangle([0, 0, SS_S, SS_S], fill=MOUTH_INTERIOR)

    # Deeper throat shadow in upper-mid center
    if throat_shadow and (y1 - y0) > 28:
        idraw.ellipse(
            [P(512 - (x1 - x0) * 0.34, y0 + (y1 - y0) * 0.15),
             P(512 + (x1 - x0) * 0.34, y0 + (y1 - y0) * 0.62)],
            fill=MOUTH_THROAT,
        )

    # Tongue arc in lower interior
    if tongue and (y1 - y0) > 28:
        tw = (x1 - x0) * 0.33
        th = (y1 - y0) * 0.34
        idraw.ellipse(
            [P(512 - tw, y1 - th), P(512 + tw, y1 + th * 0.72)],
            fill=TONGUE,
        )
        # Subtle tongue highlight arc
        idraw.ellipse(
            [P(512 - tw * 0.55, y1 - th * 0.92), P(512 + tw * 0.45, y1 - th * 0.36)],
            fill=rgba((244, 152, 164), 165),
        )

    # White upper teeth band following top arc
    if upper_teeth_h > 0:
        # Build top teeth strip from top silhouette cap
        top_strip: list[tuple[float, float]] = []
        for x, y in outer_poly:
            if y <= y0 + 24:
                top_strip.append((x, y0 - 8))
                top_strip.append((x, y0 + upper_teeth_h))
        if top_strip:
            # Simpler robust shape: curved band spanning mouth width
            tx0, tx1 = x0 - 12, x1 + 12
            ty_top = y0 - 8
            ty_bot = y0 + upper_teeth_h
            # Top boundary rect + curved bottom ellipse subtraction
            teeth_poly = [
                (tx0, ty_top),
                (tx1, ty_top),
                (tx1, ty_bot + 8),
                (512 + (tx1 - 512) * 0.55, ty_bot + 4),
                (512, ty_bot + 12),
                (512 - (512 - tx0) * 0.55, ty_bot + 4),
                (tx0, ty_bot + 8),
            ]
            idraw.polygon([P(x, y) for x, y in teeth_poly], fill=TEETH)
            # Subtle tooth divider ticks (very light)
            for frac in (-0.36, 0.0, 0.36):
                tx = 512 + frac * (tx1 - tx0) * 0.55
                idraw.line([P(tx, ty_top), P(tx, ty_bot - 2)], fill=rgba((196, 192, 186), 175), width=5)

    # White lower teeth band along bottom arc
    if lower_teeth_h > 0:
        tx0, tx1 = x0 - 12, x1 + 12
        by_top = y1 - lower_teeth_h
        by_bot = y1 + 10
        teeth_poly = [
            (tx0, by_bot),
            (tx1, by_bot),
            (tx1, by_top - 6),
            (512 + (tx1 - 512) * 0.55, by_top - 2),
            (512, by_top - 8),
            (512 - (512 - tx0) * 0.55, by_top - 2),
            (tx0, by_top - 6),
        ]
        idraw.polygon([P(x, y) for x, y in teeth_poly], fill=TEETH)
        for frac in (-0.36, 0.0, 0.36):
            tx = 512 + frac * (tx1 - tx0) * 0.55
            idraw.line([P(tx, by_top + 2), P(tx, by_bot)], fill=rgba((196, 192, 186), 175), width=5)

    # Clip interior to silhouette
    interior.putalpha(ImageChops.multiply(interior.getchannel("A"), s_mask))
    img = Image.alpha_composite(img, interior)

    # Crisp outer outline
    d = ImageDraw.Draw(img)
    _poly_outline(d, outer_poly, width=outline_w, fill=INK)
    return img


def render_mouth(state: str) -> Image.Image:
    """Draw 1024x1024 mouth layer at 2048 with locked anchor center (512, MY=742)."""
    img = Image.new("RGBA", (SS_S, SS_S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    cx = 512

    if state == "neutral_line":
        pts = quad_pts((cx - 78, MY + 2), (cx, MY + 9), (cx + 78, MY), n=28)
        d.polygon(tapered_ribbon(pts, bell_width(23.0, 12.0, 0.48)), fill=INK)

    elif state == "smile_curve":
        pts = cubic_pts((cx - 102, MY - 26), (cx - 52, MY + 24), (cx + 52, MY + 24), (cx + 102, MY - 26), n=36)
        d.polygon(tapered_ribbon(pts, bell_width(25.0, 12.5, 0.50)), fill=INK)
        # Warm corner dimple ticks
        for sgn in (-1, 1):
            d.polygon(
                tapered_ribbon(
                    [(cx + sgn * 95, MY - 20), (cx + sgn * 111, MY - 34)],
                    bell_width(10.5, 5.0, 0.5),
                ),
                fill=INK,
            )

    elif state == "smirk_asym":
        pts = cubic_pts((cx - 84, MY + 16), (cx - 18, MY + 15), (cx + 48, MY + 2), (cx + 96, MY - 34), n=36)
        d.polygon(tapered_ribbon(pts, bell_width(24.0, 11.5, 0.42)), fill=INK)
        # Upturned smirk hook on right corner
        d.polygon(
            tapered_ribbon(
                [(cx + 90, MY - 28), (cx + 108, MY - 44)],
                bell_width(11.5, 5.5, 0.5),
            ),
            fill=INK,
        )

    elif state == "grin_open":
        # Wide happy D silhouette
        top = cubic_pts((cx - 116, MY - 18), (cx - 46, MY - 32), (cx + 46, MY - 32), (cx + 116, MY - 18), n=28)
        right = cubic_pts((cx + 116, MY - 18), (cx + 108, MY + 52), (cx + 52, MY + 64), (cx, MY + 64), n=20)
        left = cubic_pts((cx, MY + 64), (cx - 52, MY + 64), (cx - 108, MY + 52), (cx - 116, MY - 18), n=20)
        poly = top + right[1:] + left[1:]
        img = _draw_open_mouth_shape(
            img, poly, outline_w=16.0, upper_teeth_h=24.0,
            tongue=True, throat_shadow=True,
            outer_top_y=MY - 26, outer_bot_y=MY + 62,
        )

    elif state == "shout_wide":
        # Tall wide open yell (~25% bolder than v1)
        top = cubic_pts((cx - 140, MY - 65), (cx - 68, MY - 84), (cx + 68, MY - 84), (cx + 140, MY - 65), n=30)
        right = cubic_pts((cx + 140, MY - 65), (cx + 142, MY + 25), (cx + 100, MY + 88), (cx, MY + 90), n=24)
        left = cubic_pts((cx, MY + 90), (cx - 100, MY + 88), (cx - 142, MY + 25), (cx - 140, MY - 65), n=24)
        poly = top + right[1:] + left[1:]
        img = _draw_open_mouth_shape(
            img, poly, outline_w=18.0, upper_teeth_h=26.0, lower_teeth_h=20.0,
            tongue=True, throat_shadow=True,
            outer_top_y=MY - 80, outer_bot_y=MY + 90,
        )

    elif state == "frown_curve":
        pts = cubic_pts((cx - 94, MY + 20), (cx - 44, MY - 24), (cx + 44, MY - 24), (cx + 94, MY + 20), n=36)
        d.polygon(tapered_ribbon(pts, bell_width(25.0, 12.5, 0.50)), fill=INK)

    elif state == "grit_teeth":
        # Curved clenched jaw with bold cartoon tooth blocks (1 center seam + 3 subtle vertical ticks)
        top = quad_pts((cx - 112, MY - 26), (cx, MY - 40), (cx + 112, MY - 26), n=28)
        right = quad_pts((cx + 112, MY - 26), (cx + 116, MY + 20), (cx + 100, MY + 38), n=16)
        bottom = quad_pts((cx + 100, MY + 38), (cx, MY + 45), (cx - 100, MY + 38), n=28)
        left = quad_pts((cx - 100, MY + 38), (cx - 116, MY + 20), (cx - 112, MY - 26), n=16)
        poly = top + right[1:] + bottom[1:] + left[1:]

        s_mask = Image.new("L", (SS_S, SS_S), 0)
        ImageDraw.Draw(s_mask).polygon([P(x, y) for x, y in poly], fill=255)
        teeth = Image.new("RGBA", (SS_S, SS_S), TEETH)
        td = ImageDraw.Draw(teeth)
        # Subtle top & bottom rim shading inside teeth (keep opaque so teeth read crisp over skin)
        td.polygon([P(x, y) for x, y in top], fill=(232, 228, 222, 255))
        td.line([P(x, y + 3) for x, y in top], fill=(196, 192, 186, 255), width=5)
        td.line([P(x, y - 3) for x, y in bottom], fill=(196, 192, 186, 255), width=5)
        teeth.putalpha(ImageChops.multiply(teeth.getchannel("A"), s_mask))
        img = Image.alpha_composite(img, teeth)

        d = ImageDraw.Draw(img)
        # Horizontal bite seam (clenched upper/lower teeth)
        d.line([P(x, y + 1) for x, y in quad_pts((cx - 110, MY - 1), (cx, MY - 5), (cx + 110, MY - 1), n=28)],
               fill=INK, width=7 * SS, joint="curve")
        # Single center vertical divider -> 2 rows x 2 cols = 4 wide crisp cartoon teeth blocks
        d.line([P(cx, MY - 40), P(cx, MY + 46)], fill=INK, width=int(round(6.0 * SS)))
        _poly_outline(d, poly, width=15.5, fill=INK)

    elif state == "shock_o":
        # Vertical surprised O (~1.25x bolder)
        poly = []
        rx, ry = 53.0, 63.0
        cy_o = MY + 2
        for i in range(56):
            ang = 2.0 * math.pi * i / 56.0
            poly.append((cx + math.cos(ang) * rx, cy_o + math.sin(ang) * ry))
        img = _draw_open_mouth_shape(
            img, poly, outline_w=16.5, upper_teeth_h=0.0,
            tongue=True, throat_shadow=True,
            outer_top_y=cy_o - ry, outer_bot_y=cy_o + ry,
        )

    elif state == "talk_small":
        # Small parted lip-sync viseme centered MY=742
        rx, ry = 38.0, 14.0
        poly = []
        for i in range(44):
            ang = 2.0 * math.pi * i / 44.0
            poly.append((cx + math.cos(ang) * rx, MY + math.sin(ang) * ry))
        img = _draw_open_mouth_shape(
            img, poly, outline_w=11.5, upper_teeth_h=0.0,
            tongue=False, throat_shadow=False,
            outer_top_y=MY - ry, outer_bot_y=MY + ry,
        )

    elif state == "talk_mid":
        # Medium open vowel viseme (E/I) centered MY=742
        rx, ry = 46.0, 27.0
        poly = []
        for i in range(48):
            ang = 2.0 * math.pi * i / 48.0
            poly.append((cx + math.cos(ang) * rx, MY + math.sin(ang) * ry))
        img = _draw_open_mouth_shape(
            img, poly, outline_w=13.0, upper_teeth_h=12.5,
            tongue=False, throat_shadow=True,
            outer_top_y=MY - ry, outer_bot_y=MY + ry,
        )

    elif state == "talk_open":
        # Open vowel viseme (A/O) centered MY=742
        rx, ry = 45.0, 41.0
        poly = []
        for i in range(48):
            ang = 2.0 * math.pi * i / 48.0
            poly.append((cx + math.cos(ang) * rx, MY + math.sin(ang) * ry))
        img = _draw_open_mouth_shape(
            img, poly, outline_w=13.5, upper_teeth_h=10.0,
            tongue=True, throat_shadow=True,
            outer_top_y=MY - ry, outer_bot_y=MY + ry,
        )

    else:
        raise ValueError(f"Unknown mouth state: {state}")

    return downsample_2x(img)


# ---------------------------------------------------------------------------
# Layer 4: FX overlays (6 combinable PNGs)
# ---------------------------------------------------------------------------

def render_fx_dread_shadow() -> Image.Image:
    """Top canvas y in [0, 440]: #1B1433 gradient 115->0 + 7 vertical gloom lines."""
    h_grad2 = 440 * SS  # 880 at 2048
    y = np.linspace(0.0, 1.0, h_grad2, dtype=np.float32)[:, None]
    alpha = np.clip(115.0 * ((1.0 - y) ** 1.15), 0.0, 255.0).astype(np.uint8)
    grad_rgba = np.zeros((SS_S, SS_S, 4), dtype=np.uint8)
    grad_rgba[:h_grad2, :, 0] = DREAD_RGB[0]
    grad_rgba[:h_grad2, :, 1] = DREAD_RGB[1]
    grad_rgba[:h_grad2, :, 2] = DREAD_RGB[2]
    grad_rgba[:h_grad2, :, 3] = np.broadcast_to(alpha, (h_grad2, SS_S))
    img = Image.fromarray(grad_rgba, mode="RGBA")

    # 7 subtle vertical anime gloom lines
    lines_layer = Image.new("RGBA", (SS_S, SS_S), (16, 11, 38, 0))
    ld = ImageDraw.Draw(lines_layer)
    gloom_x = [196, 305, 410, 512, 614, 719, 828]
    gloom_len = [245, 390, 315, 425, 330, 380, 250]
    gloom_w = [13, 17, 12, 16, 12, 17, 13]
    for gx, gl, gw in zip(gloom_x, gloom_len, gloom_w):
        pts = [(gx, 0), (gx + 2, gl * 0.5), (gx, gl)]
        poly = tapered_ribbon(pts, bell_width(gw * 1.15, gw * 0.35, 0.30))
        ld.polygon(poly, fill=(16, 11, 38, 98))
    lines_layer = lines_layer.filter(ImageFilter.GaussianBlur(radius=3))
    # Clip lines to y <= 460 final
    mask_l = Image.new("L", (SS_S, SS_S), 0)
    ImageDraw.Draw(mask_l).rectangle([0, 0, SS_S, 440 * SS], fill=255)
    lines_layer.putalpha(ImageChops.multiply(lines_layer.getchannel("A"), mask_l))

    img = Image.alpha_composite(img, lines_layer)
    return downsample_2x(img)


def render_fx_blush() -> Image.Image:
    """Warm coral-peach feathered blush ovals under widened eyes."""
    # Fill canvas RGB with blush color & alpha=0 so GaussianBlur never introduces dark RGB edges
    outer = Image.new("RGBA", (SS_S, SS_S), rgba(BLUSH_RGB, 0))
    od = ImageDraw.Draw(outer)
    core = Image.new("RGBA", (SS_S, SS_S), rgba(BLUSH_RGB, 0))
    cd = ImageDraw.Draw(core)
    for cx in (260, 764):
        od.ellipse(
            [P(cx - 84, 626 - 37), P(cx + 84, 626 + 37)],
            fill=rgba(BLUSH_RGB, 96),
        )
        cd.ellipse(
            [P(cx - 56, 626 - 23), P(cx + 56, 626 + 23)],
            fill=rgba(BLUSH_RGB, 66),
        )
    outer = outer.filter(ImageFilter.GaussianBlur(radius=15 * SS))
    core = core.filter(ImageFilter.GaussianBlur(radius=12 * SS))
    img = Image.alpha_composite(outer, core)
    return downsample_2x(img)


def render_fx_bandage() -> Image.Image:
    """Bandage centered (784, 664), 116x46, rotated -12 deg, wrapped cloth + pad + 6 vents + shadow."""
    cx2 = int(round(784 * SS))
    cy2 = int(round(664 * SS))
    pw, ph = 380, 280
    center = (pw // 2, ph // 2)

    # Local patch for shadow (offset +8px y at 2x = +4px final)
    shadow = Image.new("RGBA", (pw, ph), (22, 20, 26, 0))
    sd = ImageDraw.Draw(shadow)
    sd.rounded_rectangle(
        [center[0] - 116, center[1] - 46 + 9, center[0] + 116, center[1] + 46 + 9],
        radius=26,
        fill=(22, 20, 26, 110),
    )
    shadow = shadow.filter(ImageFilter.GaussianBlur(radius=12))

    # Bandage body patch
    body = Image.new("RGBA", (pw, ph), (0, 0, 0, 0))
    bd = ImageDraw.Draw(body)
    x0, y0 = center[0] - 116, center[1] - 46
    x1, y1 = center[0] + 116, center[1] + 46

    # Warm cloth body + 4px final (8px at 2x) dark brown outline
    bd.rounded_rectangle([x0, y0, x1, y1], radius=26, fill=BANDAGE_CLOTH, outline=BANDAGE_EDGE, width=8)

    # Subtle cloth wrap lines near ends
    for sx_off in (-94, -86, 86, 94):
        bd.line(
            [(center[0] + sx_off, y0 + 18), (center[0] + sx_off, y1 - 18)],
            fill=(198, 178, 150, 175),
            width=4,
        )
    # Soft top cloth highlight band
    bd.rounded_rectangle(
        [x0 + 20, y0 + 10, x1 - 20, y0 + 24],
        radius=8,
        fill=(255, 248, 236, 150),
    )

    # Inner gauze pad (#E0CEB3)
    pad_x0, pad_y0 = center[0] - 38, center[1] - 27
    pad_x1, pad_y1 = center[0] + 38, center[1] + 27
    bd.rounded_rectangle(
        [pad_x0, pad_y0, pad_x1, pad_y1],
        radius=10,
        fill=BANDAGE_PAD,
        outline=(176, 154, 124, 255),
        width=4,
    )
    # Gauze weave cross-lines inside pad
    for dx_pad in (-18, 0, 18):
        bd.line([(center[0] + dx_pad, pad_y0 + 6), (center[0] + dx_pad, pad_y1 - 6)],
                fill=(204, 184, 156, 170), width=3)
    for dy_pad in (-10, 8):
        bd.line([(pad_x0 + 8, center[1] + dy_pad), (pad_x1 - 8, center[1] + dy_pad)],
                fill=(204, 184, 156, 170), width=3)

    # 6 micro vent dots (3 left, 3 right)
    dot_r = 6
    for vx in (center[0] - 64, center[0] + 64):
        for vy in (center[1] - 19, center[1], center[1] + 19):
            bd.ellipse([vx - dot_r, vy - dot_r, vx + dot_r, vy + dot_r], fill=BANDAGE_VENT)

    # Combine shadow + body, rotate -12 degrees, paste centered on full 2048 canvas
    patch = Image.alpha_composite(shadow, body)
    patch = patch.rotate(-12, resample=Image.Resampling.BICUBIC, expand=True)

    full = Image.new("RGBA", (SS_S, SS_S), (0, 0, 0, 0))
    px = cx2 - patch.width // 2
    py = cy2 - patch.height // 2
    full.alpha_composite(patch, (px, py))
    return downsample_2x(full)


def render_fx_tears_well() -> Image.Image:
    """Glossy white+cyan crescent pooling along both lower lids."""
    img = Image.new("RGBA", (SS_S, SS_S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    cyan = (98, 194, 255, 242)
    cyan_bright = (188, 238, 255, 255)
    cyan_edge = (38, 104, 184, 245)
    white = (255, 255, 255, 255)

    for side, cx in ((-1, 512 - EX), (1, 512 + EX)):
        # Build glossy crescent pool along lower lid curve
        top_curve = cubic_pts(
            (cx - side * 85, EY + 72),
            (cx - side * 25, EY + 102),
            (cx + side * 35, EY + 104),
            (cx + side * 90, EY + 65),
            n=28,
        )
        bot_curve = cubic_pts(
            (cx + side * 90, EY + 65),
            (cx + side * 32, EY + 135),
            (cx - side * 30, EY + 130),
            (cx - side * 85, EY + 72),
            n=28,
        )
        poly = top_curve + bot_curve[1:-1]
        poly_2x = [P(x, y) for x, y in poly]

        # Dark-ish cyan rim underlay
        d.polygon(poly_2x, fill=cyan_edge)
        # Inner bright cyan pool inset slightly
        top_in = cubic_pts(
            (cx - side * 75, EY + 81),
            (cx - side * 22, EY + 106),
            (cx + side * 30, EY + 107),
            (cx + side * 79, EY + 75),
            n=24,
        )
        bot_in = cubic_pts(
            (cx + side * 79, EY + 75),
            (cx + side * 27, EY + 126),
            (cx - side * 25, EY + 122),
            (cx - side * 75, EY + 81),
            n=24,
        )
        d.polygon([P(x, y) for x, y in top_in + bot_in[1:-1]], fill=cyan)
        # Bright white-cyan inner sheen
        d.ellipse(
            [P(cx - 55, EY + 90), P(cx + 55, EY + 115)],
            fill=cyan_bright,
        )
        # Crisp white specular glints
        d.ellipse(
            [P(cx - side * 30 - 22, EY + 95), P(cx - side * 30 + 22, EY + 110)],
            fill=white,
        )
        d.ellipse(
            [P(cx + side * 35 - 11, EY + 100), P(cx + side * 35 + 11, EY + 114)],
            fill=rgba((255, 255, 255), 235),
        )
        # Tiny overflow droplet at outer lower corner
        dx_drop = cx + side * 82
        dy_drop = EY + 98
        d.ellipse([P(dx_drop - 11, dy_drop - 10), P(dx_drop + 11, dy_drop + 15)], fill=cyan)
        d.ellipse([P(dx_drop - 11, dy_drop - 10), P(dx_drop + 11, dy_drop + 15)], outline=cyan_edge, width=6)
        d.ellipse([P(dx_drop - 4, dy_drop - 4), P(dx_drop + 4, dy_drop + 4)], fill=white)

    return downsample_2x(img)


def render_fx_tears_stream() -> Image.Image:
    """Curved tapering tears streams down cheeks with crisp white glints."""
    img = Image.new("RGBA", (SS_S, SS_S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    cyan = (102, 194, 255, 238)
    edge = (36, 100, 182, 245)
    white = (255, 255, 255, 255)

    for side, cx in ((-1, 512 - EX), (1, 512 + EX)):
        # Main curved tapering stream from lower lid down cheek (softly bowed outward, slightly wider)
        center = cubic_pts(
            (cx, EY + 74),
            (cx + side * 26, EY + 160),
            (cx + side * 30, EY + 250),
            (cx + side * 38, EY + 328),
            n=38,
        )

        def main_w(t: float) -> float:
            # Starts ~32px at eye, narrows to 18px mid, swells into droplet ~38px near bottom tip
            base = 32.0 * (1.0 - t) + 18.0 * t
            swell = 20.0 * math.exp(-((t - 0.90) / 0.11) ** 2)
            tip = 5.5 if t > 0.97 else 0.0
            return base + swell - tip

        main_poly = tapered_ribbon(center, main_w)
        d.polygon(main_poly, fill=edge)
        # Inner cyan fill slightly inset
        inner_center = [(x, y) for x, y in center]
        inner_poly = tapered_ribbon(inner_center, lambda t: max(4.0, main_w(t) - 12.0))
        d.polygon(inner_poly, fill=cyan)

        # Rounded droplet at bottom of stream
        bx, by = center[-1]
        dr = 20.0
        d.ellipse([P(bx - dr - 2.5, by - dr - 2.5), P(bx + dr + 2.5, by + dr + 2.5)], fill=edge)
        d.ellipse([P(bx - dr + 2.5, by - dr + 2.5), P(bx + dr - 2.5, by + dr - 2.5)], fill=cyan)

        # Secondary thinner stream beside main strand (soft outward bow)
        sub = cubic_pts(
            (cx + side * 44, EY + 84),
            (cx + side * 64, EY + 144),
            (cx + side * 60, EY + 200),
            (cx + side * 74, EY + 252),
            n=26,
        )
        d.polygon(tapered_ribbon(sub, bell_width(18.0, 7.0, 0.45)), fill=edge)
        d.polygon(tapered_ribbon(sub, bell_width(10.0, 3.0, 0.45)), fill=cyan)

        # Crisp white vertical glint along main stream upper-mid
        glint = cubic_pts(
            (cx - 4, EY + 98),
            (cx + side * 18, EY + 144),
            (cx + side * 22, EY + 190),
            (cx + side * 28, EY + 232),
            n=20,
        )
        d.polygon(tapered_ribbon(glint, bell_width(9.0, 2.8, 0.40)), fill=white)
        # Droplet top highlight dot
        d.ellipse([P(bx - 9.5, by - 11), P(bx + 1.5, by - 1)], fill=white)
        # Secondary glint dot
        d.ellipse([P(cx + side * 58 - 4.5, EY + 132), P(cx + side * 58 + 4.5, EY + 150)], fill=white)

    return downsample_2x(img)


def render_fx_sweat_drop() -> Image.Image:
    """Sweat droplet at right temple (918, 252 tip), clear of widened right brow/eye."""
    img = Image.new("RGBA", (SS_S, SS_S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    tip = (918.0, 250.0)
    right = cubic_pts(tip, (934.0, 280.0), (948.0, 306.0), (940.0, 322.0), n=22)
    bottom = cubic_pts(right[-1], (932.0, 336.0), (900.0, 336.0), (892.0, 322.0), n=18)
    left = cubic_pts(bottom[-1], (884.0, 304.0), (898.0, 276.0), tip, n=22)
    poly = right + bottom[1:] + left[1:-1]

    edge = (26, 62, 102, 255)
    body_aqua = (142, 222, 255, 250)
    body_light = (224, 248, 255, 255)

    # Outer dark edge
    _poly_outline(d, poly, width=7.5, fill=edge)
    # Main droplet fill
    d.polygon([P(x, y) for x, y in poly], fill=body_aqua)

    # Lower-right / inner bright cyan-white crescent
    inner_glow = [
        (910, 278), (930, 304), (934, 320), (920, 330), (902, 324), (900, 304),
    ]
    d.polygon([P(x, y) for x, y in inner_glow], fill=body_light)
    # Subtle lower cyan shading
    d.arc([P(892, 284), P(940, 332)], 20, 155, fill=rgba((76, 166, 232), 190), width=6)

    # Crisp top highlight
    d.ellipse([P(904, 288), P(915, 314)], fill=(255, 255, 255, 255))
    d.ellipse([P(921, 310), P(928, 322)], fill=(255, 255, 255, 235))

    return downsample_2x(img)


# ---------------------------------------------------------------------------
# Builders & CLI
# ---------------------------------------------------------------------------

def build_layers(layers_dir: pathlib.Path = LAYERS_DIR) -> dict[str, int]:
    base_brows_dir = layers_dir / "base_brows"
    eyes_dir = layers_dir / "eyes"
    mouth_dir = layers_dir / "mouth"
    fx_dir = layers_dir / "fx"
    for p in (base_brows_dir, eyes_dir, mouth_dir, fx_dir):
        p.mkdir(parents=True, exist_ok=True)

    # 1. Base brows (7)
    for state in fc.BROW_STATES:
        render_brow(state).save(base_brows_dir / f"{state}.png")

    # 2. Eyes (5 colors x 10 states = 50)
    for color_name in IRIS_PALETTES:
        for state in fc.EYE_STATES:
            render_eye(color_name, state).save(eyes_dir / f"{color_name}_{state}.png")

    # 3. Mouths (11)
    for state in fc.MOUTH_STATES:
        render_mouth(state).save(mouth_dir / f"{state}.png")

    # 4. FX (6)
    fx_builders = {
        "dread_shadow": render_fx_dread_shadow,
        "blush": render_fx_blush,
        "bandage": render_fx_bandage,
        "tears_well": render_fx_tears_well,
        "tears_stream": render_fx_tears_stream,
        "sweat_drop": render_fx_sweat_drop,
    }
    for name in fc.FX_FLAGS:
        fx_builders[name]().save(fx_dir / f"{name}.png")

    return {
        "base_brows": len(fc.BROW_STATES),
        "eyes": len(IRIS_PALETTES) * len(fc.EYE_STATES),
        "mouth": len(fc.MOUTH_STATES),
        "fx": len(fc.FX_FLAGS),
    }


def build_legacy_fallbacks(
    colors: list[str],
    bandage_colors: set[str],
    out_dir: pathlib.Path = OUT_DIR,
    layers_dir: pathlib.Path = LAYERS_DIR,
) -> int:
    out_dir.mkdir(parents=True, exist_ok=True)
    count = 0
    for color in colors:
        for expr in LEGACY_EXPRESSIONS:
            key = fc.resolve_preset(expr, bandage=False)
            img = fc.compose_face_image(color, key, hair_rgb=None, layers_dir=layers_dir)
            img.save(out_dir / f"{color}_{expr}.png")
            count += 1
            if color in bandage_colors:
                key_b = fc.resolve_preset(expr, bandage=True)
                img_b = fc.compose_face_image(color, key_b, hair_rgb=None, layers_dir=layers_dir)
                img_b.save(out_dir / f"{color}_{expr}_bandage.png")
                count += 1
    return count


def main() -> None:
    ap = argparse.ArgumentParser(description="Generate 2x supersampled 4-layer anime faces v2")
    ap.add_argument("--colors", default="dark,red,blue,green,gold", help="Comma-separated iris colors")
    ap.add_argument("--bandage-colors", default="dark", help="Also write *_bandage variants for these iris colors")
    ap.add_argument("--skip-legacy", action="store_true", help="Skip pre-baked flat fallback PNGs")
    ap.add_argument("--layers-only", action="store_true", help="Only generate layers/** PNGs")
    args = ap.parse_args()

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    layer_counts = build_layers(LAYERS_DIR)
    total_layers = sum(layer_counts.values())
    print(f"Generated {total_layers} layer PNGs -> {LAYERS_DIR} ({layer_counts})")

    if args.skip_legacy or args.layers_only:
        print("Skipping legacy flat fallback PNGs (--skip-legacy/--layers-only)")
        return

    colors = [c.strip() for c in args.colors.split(",") if c.strip() in IRIS_PALETTES]
    bcolors = {c.strip() for c in args.bandage_colors.split(",") if c.strip() in IRIS_PALETTES}
    fallback_count = build_legacy_fallbacks(colors, bcolors, OUT_DIR, LAYERS_DIR)
    print(f"Generated {fallback_count} legacy flat face PNGs -> {OUT_DIR}")


if __name__ == "__main__":
    main()
