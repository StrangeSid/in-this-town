"""Pure-Python layered anime face compositor with SHA-1 runtime cache.

Zero ``bpy`` imports so unit tests and pre-bake scripts run outside Blender.
Implements the exact 4-layer Z-order from TECH_SPECS_V2 §3.1 / §3.4:
    dread_shadow -> blush -> eyes -> brows (tinted) -> bandage -> mouth
    -> tears_well / tears_stream / sweat_drop
"""
from __future__ import annotations

import hashlib
import os
import pathlib
import tempfile
from PIL import Image

FACES_DIR = pathlib.Path(__file__).resolve().parents[2] / "assets" / "blender" / "faces"
LAYERS_DIR = FACES_DIR / "layers"
CACHE_DIR = FACES_DIR / "cache"

# (eye_state, brow_state, mouth_state, sorted_fx_flags)
FaceKey = tuple[str, str, str, tuple[str, ...]]

EYE_STATES: tuple[str, ...] = (
    "open",
    "half_lid",
    "narrow_fierce",
    "wide_shock",
    "closed_happy",
    "closed_wince",
    "blink",
    "side_smug",
    "ko_cross",
    "glow_power",
)

BROW_STATES: tuple[str, ...] = (
    "relaxed",
    "determined",
    "angry",
    "worried",
    "raised_shock",
    "smirk_asym",
    "none",
)

MOUTH_STATES: tuple[str, ...] = (
    "neutral_line",
    "smile_curve",
    "smirk_asym",
    "grin_open",
    "shout_wide",
    "frown_curve",
    "grit_teeth",
    "shock_o",
    "talk_small",
    "talk_mid",
    "talk_open",
)

FX_FLAGS: tuple[str, ...] = (
    "dread_shadow",
    "blush",
    "bandage",
    "tears_well",
    "tears_stream",
    "sweat_drop",
)

# 14 v2 presets + 3 legacy compatibility aliases (blink, talk_a, talk_b)
FACE_PRESETS: dict[str, FaceKey] = {
    "neutral":    ("open",          "relaxed",      "neutral_line", ()),
    "determined": ("half_lid",      "determined",   "neutral_line", ()),
    "smile":      ("open",          "relaxed",      "smile_curve",  ("blush",)),
    "smirk":      ("side_smug",     "smirk_asym",   "smirk_asym",   ()),
    "grin":       ("closed_happy",  "relaxed",      "grin_open",    ("blush",)),
    "angry":      ("narrow_fierce", "angry",        "grit_teeth",   ()),
    "shout":      ("narrow_fierce", "angry",        "shout_wide",   ()),
    "shocked":    ("wide_shock",    "raised_shock", "shock_o",      ("sweat_drop",)),
    "worried":    ("open",          "worried",      "frown_curve",  ("sweat_drop",)),
    "sad":        ("half_lid",      "worried",      "frown_curve",  ("tears_well",)),
    "cry":        ("closed_wince",  "worried",      "shout_wide",   ("tears_stream",)),
    "wince":      ("closed_wince",  "angry",        "grit_teeth",   ()),
    "ko":         ("ko_cross",      "none",         "shock_o",      ("sweat_drop",)),
    "power":      ("glow_power",    "determined",   "grin_open",    ()),
    # Legacy 15-expression compat aliases:
    "blink":      ("blink",         "relaxed",      "neutral_line", ()),
    "talk_a":     ("open",          "relaxed",      "talk_small",   ()),
    "talk_b":     ("open",          "relaxed",      "talk_open",    ()),
}

UNDER_FX_ORDER: tuple[str, ...] = ("dread_shadow", "blush")
OVER_FX_ORDER: tuple[str, ...] = ("tears_well", "tears_stream", "sweat_drop")

# Default sRGB hair tint used when hair_rgb is omitted (warm dark plum-charcoal).
DEFAULT_HAIR_RGB: tuple[float, float, float] = (0.22, 0.19, 0.25)


def normalize_face_key(face_key: FaceKey) -> FaceKey:
    """Return canonical FaceKey with deduplicated, sorted FX flags."""
    eye_state, brow_state, mouth_state, fx_flags = face_key
    return (eye_state, brow_state, mouth_state, tuple(sorted(set(fx_flags))))


def darken_hair_for_brow(
    hair_rgb_srgb: tuple[float, float, float],
    factor: float = 0.25,
) -> tuple[int, int, int]:
    """Convert sRGB float 0..1 hair color to darkened 0..255 RGB brow tint."""
    r, g, b = (
        max(18, min(255, int(round(max(0.0, min(1.0, c)) * (1.0 - factor) * 255))))
        for c in hair_rgb_srgb[:3]
    )
    return (r, g, b)


def resolve_preset(expr_name: str, bandage: bool = False) -> FaceKey:
    """Resolve preset alias (14 v2 + 3 legacy) into normalized FaceKey."""
    if expr_name not in FACE_PRESETS:
        raise KeyError(f"Unknown face preset: {expr_name!r}")
    eye_state, brow_state, mouth_state, fx_flags = FACE_PRESETS[expr_name]
    fx = set(fx_flags)
    if bandage:
        fx.add("bandage")
    return (eye_state, brow_state, mouth_state, tuple(sorted(fx)))


def _load_rgba(path: pathlib.Path) -> Image.Image:
    with Image.open(path) as im:
        return im.convert("RGBA")


def _tint_brow_mask(mask_img: Image.Image, brow_rgb: tuple[int, int, int]) -> Image.Image:
    """Colorize a monochrome white-alpha brow mask with brow_rgb."""
    alpha = mask_img.getchannel("A")
    r, g, b = brow_rgb
    w, h = alpha.size
    return Image.merge(
        "RGBA",
        (
            Image.new("L", (w, h), r),
            Image.new("L", (w, h), g),
            Image.new("L", (w, h), b),
            alpha,
        ),
    )


def _validate_face_key(face_key: FaceKey) -> FaceKey:
    norm = normalize_face_key(face_key)
    eye_state, brow_state, mouth_state, fx_flags = norm
    if eye_state not in EYE_STATES:
        raise ValueError(f"Unknown eye state: {eye_state!r}")
    if brow_state not in BROW_STATES:
        raise ValueError(f"Unknown brow state: {brow_state!r}")
    if mouth_state not in MOUTH_STATES:
        raise ValueError(f"Unknown mouth state: {mouth_state!r}")
    unknown_fx = [f for f in fx_flags if f not in FX_FLAGS]
    if unknown_fx:
        raise ValueError(f"Unknown FX flag(s): {unknown_fx!r}")
    return norm


def compose_face_image(
    eye_color: str,
    face_key: FaceKey,
    hair_rgb: tuple[float, float, float] | None = None,
    layers_dir: pathlib.Path = LAYERS_DIR,
) -> Image.Image:
    """Composite 4 layers in exact Z-order; returns 1024x1024 RGBA Pillow Image."""
    eye_state, brow_state, mouth_state, fx_flags = _validate_face_key(face_key)
    layers_dir = pathlib.Path(layers_dir)
    fx_set = set(fx_flags)

    if hair_rgb is None:
        brow_rgb = darken_hair_for_brow(DEFAULT_HAIR_RGB)
    else:
        brow_rgb = darken_hair_for_brow(hair_rgb)

    canvas = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))

    def composite_path(path: pathlib.Path) -> None:
        nonlocal canvas
        layer = _load_rgba(path)
        if layer.size != canvas.size:
            layer = layer.resize(canvas.size, Image.Resampling.LANCZOS)
        canvas = Image.alpha_composite(canvas, layer)

    # 1. UNDER_FX: dread_shadow (z=1), blush (z=2)
    for fx in UNDER_FX_ORDER:
        if fx in fx_set:
            composite_path(layers_dir / "fx" / f"{fx}.png")

    # 2. Eyes (z=3)
    if eye_state != "none":
        eye_path = layers_dir / "eyes" / f"{eye_color}_{eye_state}.png"
        if not eye_path.exists():
            raise FileNotFoundError(f"Missing eye layer: {eye_path}")
        composite_path(eye_path)

    # 3. Brows (z=4, tinted from monochrome white alpha mask)
    if brow_state != "none":
        brow_path = layers_dir / "base_brows" / f"{brow_state}.png"
        if not brow_path.exists():
            raise FileNotFoundError(f"Missing brow layer: {brow_path}")
        brow_mask = _load_rgba(brow_path)
        if brow_mask.size != canvas.size:
            brow_mask = brow_mask.resize(canvas.size, Image.Resampling.LANCZOS)
        canvas = Image.alpha_composite(canvas, _tint_brow_mask(brow_mask, brow_rgb))

    # 4. MID_FX: bandage (z=5, cheek strip)
    if "bandage" in fx_set:
        composite_path(layers_dir / "fx" / "bandage.png")

    # 5. Mouth (z=6, locked anchor MY=755)
    mouth_path = layers_dir / "mouth" / f"{mouth_state}.png"
    if not mouth_path.exists():
        raise FileNotFoundError(f"Missing mouth layer: {mouth_path}")
    composite_path(mouth_path)

    # 6. OVER_FX (z=7): tears_well / tears_stream / sweat_drop
    for fx in OVER_FX_ORDER:
        if fx in fx_set:
            composite_path(layers_dir / "fx" / f"{fx}.png")

    return canvas


def cache_key_hash(
    eye_color: str,
    face_key: FaceKey,
    brow_rgb: tuple[int, int, int],
) -> str:
    """Deterministic 12-char SHA-1 hex digest for cache filename."""
    eye_state, brow_state, mouth_state, fx_flags = normalize_face_key(face_key)
    payload = "|".join(
        (
            eye_color,
            eye_state,
            brow_state,
            mouth_state,
            ",".join(fx_flags),
            f"{int(brow_rgb[0])},{int(brow_rgb[1])},{int(brow_rgb[2])}",
            "v2",
        )
    )
    return hashlib.sha1(payload.encode("utf-8")).hexdigest()[:12]


def get_or_build_face_path(
    eye_color: str,
    face_key: FaceKey,
    hair_rgb: tuple[float, float, float] | None = None,
    cache_dir: pathlib.Path = CACHE_DIR,
    layers_dir: pathlib.Path = LAYERS_DIR,
) -> pathlib.Path:
    """Return cached PNG path; creates atomically if missing (zero rebuild on repeat calls)."""
    norm_key = _validate_face_key(face_key)
    if hair_rgb is None:
        brow_rgb = darken_hair_for_brow(DEFAULT_HAIR_RGB)
    else:
        brow_rgb = darken_hair_for_brow(hair_rgb)

    digest = cache_key_hash(eye_color, norm_key, brow_rgb)
    cache_dir = pathlib.Path(cache_dir)
    out_path = cache_dir / f"{digest}.png"
    if out_path.exists():
        return out_path

    cache_dir.mkdir(parents=True, exist_ok=True)
    img = compose_face_image(
        eye_color,
        norm_key,
        hair_rgb=hair_rgb,
        layers_dir=pathlib.Path(layers_dir),
    )
    fd, tmp_name = tempfile.mkstemp(prefix=f".{digest}_", suffix=".tmp", dir=str(cache_dir))
    try:
        os.close(fd)
        img.save(tmp_name, format="PNG", compress_level=3)
        os.replace(tmp_name, out_path)
    except Exception:
        try:
            os.unlink(tmp_name)
        except OSError:
            pass
        raise
    return out_path


def prebuild_shot_cache(
    eye_color: str,
    timeline: dict[int, FaceKey],
    hair_rgb: tuple[float, float, float] | None = None,
    cache_dir: pathlib.Path = CACHE_DIR,
) -> dict[FaceKey, pathlib.Path]:
    """Deduplicate all unique FaceKeys in a shot timeline (~6-12 images, <40ms) and write PNGs once."""
    unique_keys = sorted({_validate_face_key(k) for k in timeline.values()})
    return {
        k: get_or_build_face_path(eye_color, k, hair_rgb=hair_rgb, cache_dir=cache_dir)
        for k in unique_keys
    }
