#!/usr/bin/env python3
"""Declarative superpower choreography macros & Wonderhop easing for BouxR6.

Pure-Python imports (`bpy` and `mathutils` are optional/guarded) so all curve,
timing, grounding and metadata assertions run under standard Python outside Blender.

Six macros (`MACRO_NAMES`), grounded in DS1-002 exact 30 fps timings:
  - `power_charge`         : 18f coil (micro-vibe ±0.03u) -> 4f burst -> hold (36f)
  - `beam_cast`            : 12f gather -> 3f thrust -> 4f beam -> 6f bloom -> 15f recoil
  - `heal_pulse`           : 6f open arms -> 18f double-ring rise (z 0.4->4.2) + green light
  - `impact_double_flash`  : 4f hit-stop freeze -> 6f knockback + white_double flash
  - `price_reveal`         : 1f snap (or 10f EASE_POP slide) + 12f shine sweep + sticky hold
  - `counter_step`         : step every 8f (0.267s) + 20f climax hold, HEAL_MINT -> ALERT_CORAL

Callback contracts (supplied by `render_blender.py`):
  - `spawn_vfx_fn(asset, pos, f_start, f_end, *, scale_keys=None, pos_keys=None, color=None, direction=None)`
      Spawns `vfx.blend` object `asset` at `pos` and keys scale/position/rotation over `[f_start, f_end]`.
      `scale_keys`: list of `(frame, float|(s,s,s))`; `pos_keys`: list of `(frame, (x,y,z))`;
      `direction`: unit 3-vector (used to aim `vfx_beam` from caster chest toward target).
  - `add_light_fn(name, color, f_start, f_end, energy_keys, pos, radius=0.5)`
      Creates an animated `POINT` light at `pos` with `energy_keys: list of (frame, energy)`.
"""
from __future__ import annotations

import math
from typing import Any, Callable

try:
    import bpy  # type: ignore
except ImportError:
    bpy = None

try:
    from mathutils import Vector, Euler  # type: ignore
except ImportError:
    Vector = None
    Euler = None

# Grounding helper: reuse animations.solve_ground_root_z when importable.
try:
    from animations import solve_ground_root_z as _solve_ground_root_z  # type: ignore
except Exception:
    _solve_ground_root_z = None


MACRO_NAMES = (
    "power_charge",
    "beam_cast",
    "heal_pulse",
    "impact_double_flash",
    "price_reveal",
    "counter_step",
)

# Exact Wonderhop easing tuples (mirrored in tools/overlays.py)
EASE_POP = (0.2, 1.6, 0.4, 1.0)       # snappy overshoot, peak +11.02% @ u=0.417
EASE_SETTLE = (0.2, 0.8, 0.3, 1.0)    # clean settle
EASE_LAUNCH = (0.15, 0.85, 0.25, 1.0) # fast cast
EASE_COUNTER = (0.2, 1.8, 0.4, 1.0)   # counter pop

COLOR_TOKENS = {
    "POWER_CYAN": (0.298, 0.788, 0.941),
    "HEAL_MINT": (0.361, 0.902, 0.627),
    "GOLD_PRESTIGE": (0.961, 0.784, 0.259),
    "ALERT_CORAL": (0.941, 0.322, 0.282),
}

DEFAULT_COUNTER_VALUES = [12, 18, 24, 30, 36, 42, 48, 54, 60]


# ---------------------------------------------------------------------------
# Easing Helpers (48-step bisection)
# ---------------------------------------------------------------------------

def cubic_bezier_ease(
    u: float,
    x1: float = 0.2,
    y1: float = 1.6,
    x2: float = 0.4,
    y2: float = 1.0,
) -> float:
    """Evaluate cubic-bezier easing curve at normalized time `u` in `[0, 1]`.

    48-step bisection on x(s) solves s for x(s) = u. Peak for default
    `EASE_POP = (0.2, 1.6, 0.4, 1.0)` is `+11.02%` at `u = 0.417`.
    """
    if u <= 0.0:
        return 0.0
    if u >= 1.0:
        return 1.0

    def _bez(t: float, p1: float, p2: float) -> float:
        mt = 1.0 - t
        return 3.0 * mt * mt * t * p1 + 3.0 * mt * t * t * p2 + t * t * t

    lo, hi = 0.0, 1.0
    for _ in range(48):
        mid = 0.5 * (lo + hi)
        if _bez(mid, x1, x2) < u:
            lo = mid
        else:
            hi = mid
    s = 0.5 * (lo + hi)
    return _bez(s, y1, y2)


def ease_pop(u: float) -> float:
    return cubic_bezier_ease(u, *EASE_POP)


def ease_settle(u: float) -> float:
    return cubic_bezier_ease(u, *EASE_SETTLE)


def ease_launch(u: float) -> float:
    return cubic_bezier_ease(u, *EASE_LAUNCH)


def ease_counter(u: float) -> float:
    return cubic_bezier_ease(u, *EASE_COUNTER)


# ---------------------------------------------------------------------------
# Vector, Euler & Rig Helpers (work with real Blender rigs or pure-Python mocks)
# ---------------------------------------------------------------------------

def _vec3(p: Any) -> tuple[float, float, float]:
    if p is None:
        return (0.0, 0.0, 0.0)
    if hasattr(p, "x") and hasattr(p, "y") and hasattr(p, "z"):
        return (float(p.x), float(p.y), float(p.z))
    return (float(p[0]), float(p[1]), float(p[2]))


def _v_add(a: tuple[float, float, float], b: tuple[float, float, float]) -> tuple[float, float, float]:
    return (a[0] + b[0], a[1] + b[1], a[2] + b[2])


def _v_sub(a: tuple[float, float, float], b: tuple[float, float, float]) -> tuple[float, float, float]:
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def _v_scale(a: tuple[float, float, float], s: float) -> tuple[float, float, float]:
    return (a[0] * s, a[1] * s, a[2] * s)


def _v_mid(a: tuple[float, float, float], b: tuple[float, float, float]) -> tuple[float, float, float]:
    return ((a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5)


def _v_norm(a: tuple[float, float, float]) -> tuple[float, float, float]:
    ln = math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2])
    if ln <= 1e-12:
        return (0.0, -1.0, 0.0)
    return (a[0] / ln, a[1] / ln, a[2] / ln)


def _make_vec(vals):
    if Vector is not None:
        return Vector(vals)
    return tuple(vals)


def _make_euler_rad(rx: float, ry: float, rz: float):
    if Euler is not None:
        return Euler((rx, ry, rz), "XYZ")
    return (float(rx), float(ry), float(rz))


def _fallback_ground_z(pose_dict: dict) -> float:
    """Compact local fallback matching animations.solve_ground_root_z defaults."""
    if _solve_ground_root_z is not None:
        return _solve_ground_root_z(pose_dict)
    hip_height, leg_len, half_d = 2.00, 2.00, 0.49
    pts = [
        (y, z)
        for y in (-half_d, half_d)
        for z in (0.0, -leg_len)
    ]
    pts += [(y, z) for y in (-(half_d + 0.14),) for z in (-(leg_len - 0.36), -leg_len)]
    lowest = float("inf")
    for leg in ("Leg.L", "Leg.R"):
        rx_deg = float(pose_dict.get(leg, (0.0, 0.0, 0.0))[0])
        cx, sx = math.cos(math.radians(rx_deg)), math.sin(math.radians(rx_deg))
        for y, z in pts:
            pl_y, pl_z = -z, y
            pr_y = cx * pl_y - sx * pl_z
            wz = hip_height - pr_y
            if wz < lowest:
                lowest = wz
    return round(-lowest, 4)


def _parse_color(color: Any, default: tuple[float, float, float]) -> tuple[float, float, float]:
    if color is None:
        return default
    if isinstance(color, str):
        return COLOR_TOKENS.get(color.upper(), default)
    if isinstance(color, (tuple, list)) and len(color) >= 3:
        vals = [float(color[0]), float(color[1]), float(color[2])]
        if max(vals) > 1.0:
            vals = [v / 255.0 for v in vals]
        return (vals[0], vals[1], vals[2])
    return default


def _resolve_f0(at_frame: Any, f_start: int, f_end: int) -> int:
    """Resolve macro start frame `f0` from `at_frame`.

    When `f_start == 0`, `f0 = at_frame` directly (per spec).
    When `f_start > 0`, treat `at_frame` as shot-relative if `< f_start` or outside `[f_start, f_end]`,
    otherwise as an absolute frame already in `[f_start, f_end]`.
    """
    at = int(at_frame)
    if f_start <= 0:
        return at
    if f_start <= at <= f_end:
        return at
    return f_start + at


def _bone_deg(arm, bone_name: str, frame: int, deg_xyz):
    if arm is None or not hasattr(arm, "pose"):
        return
    pb = arm.pose.bones.get(bone_name)
    if not pb:
        return
    pb.rotation_mode = "XYZ"
    pb.rotation_euler = _make_euler_rad(
        math.radians(deg_xyz[0]),
        math.radians(deg_xyz[1]),
        math.radians(deg_xyz[2]),
    )
    pb.keyframe_insert(data_path="rotation_euler", frame=frame)


def _root_z(arm, frame: int, z: float):
    if arm is None or not hasattr(arm, "pose"):
        return
    pb = arm.pose.bones.get("Root")
    if not pb:
        return
    pb.location = _make_vec((0.0, float(z), 0.0))  # Root local Y = world +Z
    pb.keyframe_insert(data_path="location", frame=frame)


def _torso_scale(arm, frame: int, s: float):
    if arm is None or not hasattr(arm, "pose"):
        return
    pb = arm.pose.bones.get("Torso")
    if not pb:
        return
    s_c = max(0.92, min(1.08, float(s)))
    lateral = 1.0 / math.sqrt(s_c)
    pb.scale = _make_vec((lateral, s_c, lateral))  # Torso local Y = world +Z vertical
    pb.keyframe_insert(data_path="scale", frame=frame)


def _apply_pose_bones(arm, frame: int, pose: dict):
    for bn, deg in pose.items():
        _bone_deg(arm, bn, frame, deg)


def _ensure_actor_state(entry: dict | None) -> list | None:
    if entry is None:
        return None
    if "face_overrides" not in entry or not isinstance(entry["face_overrides"], list):
        entry["face_overrides"] = []
    return entry["face_overrides"]


def _emit_vfx(
    spawn_vfx_fn: Callable | None,
    asset: str,
    pos: tuple[float, float, float],
    f_start: int,
    f_end: int,
    *,
    scale_keys: list[tuple[int, float | tuple[float, float, float]]] | None = None,
    pos_keys: list[tuple[int, tuple[float, float, float]]] | None = None,
    color: tuple[float, float, float] | None = None,
    direction: tuple[float, float, float] | None = None,
):
    if spawn_vfx_fn is None:
        return
    kwargs: dict[str, Any] = {}
    if scale_keys is not None:
        kwargs["scale_keys"] = scale_keys
    if pos_keys is not None:
        kwargs["pos_keys"] = pos_keys
    if color is not None:
        kwargs["color"] = color
    if direction is not None:
        kwargs["direction"] = direction
    spawn_vfx_fn(asset, pos, int(f_start), int(f_end), **kwargs)


def _emit_light(
    add_light_fn: Callable | None,
    name: str,
    color: tuple[float, float, float],
    f_start: int,
    f_end: int,
    energy_keys: list[tuple[int, float]],
    pos: tuple[float, float, float],
    radius: float = 0.5,
):
    if add_light_fn is None:
        return
    add_light_fn(name, color, int(f_start), int(f_end), energy_keys, pos, radius=radius)


# ---------------------------------------------------------------------------
# Macro 1: power_charge
# ---------------------------------------------------------------------------

def _macro_power_charge(
    item: dict,
    actors: dict,
    f_start: int,
    f_end: int,
    spawn_vfx_fn,
    add_light_fn,
    meta: dict,
    f0_override: int | None = None,
):
    f0 = _resolve_f0(item.get("at_frame", 0), f_start, f_end) if f0_override is None else int(f0_override)
    actor_id = item.get("actor")
    entry = actors.get(actor_id) if actor_id else None
    arm = entry.get("arm") if entry else None
    pos = _vec3(entry.get("pos")) if entry else _vec3(item.get("vfx_pos", (0.0, 0.0, 0.0)))
    color = _parse_color(item.get("color"), (0.298, 0.788, 0.941))

    # Coil (f0..f0+17), micro-vibe (f0+12..f0+17), 4f burst (f0+18..f0+21), hold (f0+22..f0+36)
    coil_pose = {
        "Torso": (18, 0, 0),
        "Head": (14, 0, 0),
        "Arm.L": (-28, 0, -18),
        "Arm.R": (-28, 0, 18),
        "Leg.L": (-14, 0, 0),
        "Leg.R": (14, 0, 0),
    }
    burst_pose = {
        "Torso": (-16, 0, 0),
        "Head": (-20, 0, 0),
        "Arm.L": (30, 0, -32),
        "Arm.R": (30, 0, 32),
        "Leg.L": (-8, 0, 0),
        "Leg.R": (8, 0, 0),
    }
    hold_pose = {
        "Torso": (-12, 0, 0),
        "Head": (-16, 0, 0),
        "Arm.L": (26, 0, -28),
        "Arm.R": (26, 0, 28),
        "Leg.L": (-8, 0, 0),
        "Leg.R": (8, 0, 0),
    }
    z_coil = _fallback_ground_z(coil_pose)
    z_burst = _fallback_ground_z(burst_pose)

    if arm is not None:
        _apply_pose_bones(arm, f0, {
            "Torso": (0, 0, 0),
            "Head": (0, 0, 0),
            "Arm.L": (8, 0, -8),
            "Arm.R": (8, 0, 8),
            "Leg.L": (0, 0, 0),
            "Leg.R": (0, 0, 0),
        })
        _root_z(arm, f0, 0.0)
        _torso_scale(arm, f0, 1.0)

        # Coil build-up
        _apply_pose_bones(arm, f0 + 17, coil_pose)
        _root_z(arm, f0 + 17, z_coil)
        _torso_scale(arm, f0 + 17, 0.92)

        # Micro-vibe ±0.03u over f0+12..f0+17
        for kf, dz in ((f0 + 12, +0.03), (f0 + 14, -0.03), (f0 + 16, +0.03)):
            _root_z(arm, kf, round(z_coil + dz, 4))

        # Burst release f0+18..f0+21 (4f)
        _apply_pose_bones(arm, f0 + 18, burst_pose)
        _root_z(arm, f0 + 18, z_burst)
        _torso_scale(arm, f0 + 20, 1.08)
        _apply_pose_bones(arm, f0 + 21, burst_pose)
        _root_z(arm, f0 + 21, z_burst)
        _torso_scale(arm, f0 + 21, 1.08)

        # Hold f0+22..f0+36
        _apply_pose_bones(arm, f0 + 24, hold_pose)
        _root_z(arm, f0 + 24, z_burst)
        _torso_scale(arm, f0 + 28, 1.0)
        _apply_pose_bones(arm, f0 + 36, hold_pose)
        _root_z(arm, f0 + 36, z_burst)
        _torso_scale(arm, f0 + 36, 1.0)

    # VFX: vfx_heal_ring scaling 0.3 -> 1.45 (f0+18..f0+36)
    _emit_vfx(
        spawn_vfx_fn,
        "vfx_heal_ring",
        _v_add(pos, (0.0, 0.0, 2.0)),
        f0 + 18,
        f0 + 36,
        scale_keys=[(f0 + 18, 0.3), (f0 + 36, 1.45)],
        color=color,
    )

    # Point light 0 -> 120 -> 60
    _emit_light(
        add_light_fn,
        f"power_charge_{actor_id}_{f0}",
        color,
        f0,
        f0 + 36,
        [(f0, 0.0), (f0 + 17, 120.0), (f0 + 20, 120.0), (f0 + 28, 60.0), (f0 + 36, 60.0)],
        _v_add(pos, (0.0, -0.6, 3.0)),
        radius=0.6,
    )

    # Face override: f0..f0+17 determined, f0+18+ power
    ov = _ensure_actor_state(entry)
    if ov is not None:
        ov.append((f0, f0 + 17, {"eyes": "half_lid", "brows": "determined", "mouth": "neutral_line"}))
        ov.append((f0 + 18, f_end, {"eyes": "glow_power", "brows": "determined", "mouth": "grin_open"}))

    # Overlay cue: radial speedlines f0+18..f0+29
    meta["overlay_cues"].append({
        "type": "speedlines_radial",
        "start_frame": f0 + 18,
        "end_frame": f0 + 29,
        "color": color,
    })
    # Camera punch at burst
    meta["camera_punches"].append({
        "f0": f0 + 18,
        "f1": f0 + 21,
        "zoom_frac": 0.03,
        "shake_px": 6.0,
    })
    meta["audio_events"].append({"frame": f0, "event": "power_charge_coil"})
    meta["audio_events"].append({"frame": f0 + 18, "event": "power_charge_burst"})


# ---------------------------------------------------------------------------
# Macro 2: beam_cast
# ---------------------------------------------------------------------------

def _macro_beam_cast(
    item: dict,
    actors: dict,
    f_start: int,
    f_end: int,
    spawn_vfx_fn,
    add_light_fn,
    meta: dict,
    f0_override: int | None = None,
):
    f0 = _resolve_f0(item.get("at_frame", 0), f_start, f_end) if f0_override is None else int(f0_override)
    actor_id = item.get("actor")
    target_id = item.get("target")
    entry = actors.get(actor_id) if actor_id else None
    t_entry = actors.get(target_id) if target_id else None
    arm = entry.get("arm") if entry else None
    cpos = _vec3(entry.get("pos")) if entry else _vec3((0.0, 0.0, 0.0))
    chest = _v_add(cpos, (0.0, 0.0, 2.6))
    color = _parse_color(item.get("color"), (0.298, 0.788, 0.941))

    # Beam direction: caster chest -> target center, else caster -Y
    if t_entry is not None:
        tpos = _vec3(t_entry.get("pos"))
        direction = _v_norm(_v_sub(_v_add(tpos, (0.0, 0.0, 2.4)), chest))
    else:
        direction = (0.0, -1.0, 0.0)

    # Rig: 12f gather (f0..f0+11) -> 3f thrust (f0+12..f0+14) -> bloom surge (f0+15..f0+20) -> 15f recoil (±0.02u)
    if arm is not None:
        _apply_pose_bones(arm, f0, {
            "Torso": (0, 0, 0),
            "Head": (0, 0, 0),
            "Arm.L": (6, 0, -8),
            "Arm.R": (6, 0, 8),
        })
        _root_z(arm, f0, 0.0)
        _torso_scale(arm, f0, 1.0)

        # Inward gather pose (Arm.L +Z inward, Arm.R -Z inward)
        _apply_pose_bones(arm, f0 + 11, {
            "Torso": (-4, 0, 0),
            "Head": (6, 0, 0),
            "Arm.L": (-26, 0, 18),
            "Arm.R": (-26, 0, -18),
        })
        _torso_scale(arm, f0 + 11, 0.95)

        # 3f thrust f0+12..f0+14
        _apply_pose_bones(arm, f0 + 12, {
            "Torso": (8, 0, 0),
            "Head": (-4, 0, 0),
            "Arm.L": (-56, 0, 8),
            "Arm.R": (-56, 0, -8),
        })
        _torso_scale(arm, f0 + 12, 1.03)

        thrust_pose = {
            "Torso": (14, 0, 0),
            "Head": (-6, 0, 0),
            "Arm.L": (-90, 0, -10),
            "Arm.R": (-90, 0, 10),
        }
        _apply_pose_bones(arm, f0 + 14, thrust_pose)
        _torso_scale(arm, f0 + 14, 1.08)
        _root_z(arm, f0 + 14, 0.0)

        # 6f bloom surge hold (f0+15..f0+20)
        _apply_pose_bones(arm, f0 + 20, thrust_pose)
        _torso_scale(arm, f0 + 20, 1.08)

        # 15f recoil hold (f0+21..f0+35) with ±0.02u micro-recoil
        recoil_pose = {
            "Torso": (10, 0, 0),
            "Head": (-4, 0, 0),
            "Arm.L": (-86, 0, -10),
            "Arm.R": (-86, 0, 10),
        }
        _apply_pose_bones(arm, f0 + 21, recoil_pose)
        _torso_scale(arm, f0 + 21, 1.0)
        for kf, dz in (
            (f0 + 21, +0.02),
            (f0 + 23, -0.02),
            (f0 + 25, +0.02),
            (f0 + 27, -0.02),
            (f0 + 29, +0.02),
            (f0 + 35, 0.0),
        ):
            _root_z(arm, kf, dz)

    # VFX: vfx_beam from caster chest toward target (or caster -Y), len 0.1 -> 1.0 over f0+15..f0+18
    _emit_vfx(
        spawn_vfx_fn,
        "vfx_beam",
        chest,
        f0 + 15,
        f0 + 18,
        scale_keys=[(f0 + 15, 0.1), (f0 + 18, 1.0)],
        color=color,
        direction=direction,
    )

    # Point light along beam axis
    _emit_light(
        add_light_fn,
        f"beam_cast_{actor_id}_{f0}",
        color,
        f0 + 12,
        f0 + 28,
        [(f0 + 12, 0.0), (f0 + 15, 140.0), (f0 + 20, 110.0), (f0 + 28, 20.0)],
        _v_add(chest, _v_scale(direction, 1.6)),
        radius=0.7,
    )

    # Face overrides
    ov = _ensure_actor_state(entry)
    if ov is not None:
        ov.append((f0, f0 + 11, {"eyes": "half_lid", "brows": "determined", "mouth": "neutral_line"}))
        ov.append((f0 + 12, f_end, {"eyes": "narrow_fierce", "brows": "angry", "mouth": "shout_wide"}))
    tov = _ensure_actor_state(t_entry)
    if tov is not None:
        tov.append((f0 + 15, f_end, {"eyes": "closed_wince", "brows": "worried", "mouth": "grit_teeth"}))

    # Overlay cue: elemental bloom f0+15..f0+20
    meta["overlay_cues"].append({
        "type": "impact_flash",
        "preset": "elemental_bloom",
        "color": color,
        "start_frame": f0 + 15,
        "end_frame": f0 + 20,
    })
    # Camera punch +3% lens f0+15..f0+20
    meta["camera_punches"].append({
        "f0": f0 + 15,
        "f1": f0 + 20,
        "zoom_frac": 0.03,
        "shake_px": 8.0,
    })
    meta["audio_events"].append({"frame": f0, "event": "beam_gather"})
    meta["audio_events"].append({"frame": f0 + 12, "event": "beam_thrust"})
    meta["audio_events"].append({"frame": f0 + 15, "event": "beam_blast"})


# ---------------------------------------------------------------------------
# Macro 3: heal_pulse
# ---------------------------------------------------------------------------

def _macro_heal_pulse(
    item: dict,
    actors: dict,
    f_start: int,
    f_end: int,
    spawn_vfx_fn,
    add_light_fn,
    meta: dict,
    f0_override: int | None = None,
):
    f0 = _resolve_f0(item.get("at_frame", 0), f_start, f_end) if f0_override is None else int(f0_override)
    actor_id = item.get("actor")
    target_id = item.get("target")
    entry = actors.get(actor_id) if actor_id else None
    t_entry = actors.get(target_id) if target_id else None
    arm = entry.get("arm") if entry else None

    # Anchor ring/light at target if provided, else actor/vfx_pos
    if t_entry is not None:
        anchor_pos = _vec3(t_entry.get("pos"))
    elif entry is not None:
        anchor_pos = _vec3(entry.get("pos"))
    else:
        anchor_pos = _vec3(item.get("vfx_pos", (0.0, 0.0, 0.0)))

    heal_light_color = (0.32, 0.95, 0.58)
    if item.get("color") is not None:
        ring_color = _parse_color(item.get("color"), heal_light_color)
    else:
        ring_color = heal_light_color

    # Rig: 6f open arms (f0..f0+5) then hold through f0+23
    if arm is not None:
        _apply_pose_bones(arm, f0, {
            "Torso": (4, 0, 0),
            "Head": (2, 0, 0),
            "Arm.L": (10, 0, -8),
            "Arm.R": (10, 0, 8),
        })
        _torso_scale(arm, f0, 1.0)
        open_pose = {
            "Torso": (-8, 0, 0),
            "Head": (-10, 0, 0),
            "Arm.L": (-46, 0, -42),
            "Arm.R": (-46, 0, 42),
        }
        _apply_pose_bones(arm, f0 + 5, open_pose)
        _torso_scale(arm, f0 + 5, 1.04)
        _torso_scale(arm, f0 + 14, 1.0)
        _apply_pose_bones(arm, f0 + 23, open_pose)
        _torso_scale(arm, f0 + 23, 1.0)

    # 18f double ring rises z=0.4 -> 4.2 (f0+6..f0+23)
    z_bottom = _v_add(anchor_pos, (0.0, 0.0, 0.4))
    z_top = _v_add(anchor_pos, (0.0, 0.0, 4.2))
    _emit_vfx(
        spawn_vfx_fn,
        "vfx_heal_ring",
        z_bottom,
        f0 + 6,
        f0 + 23,
        scale_keys=[(f0 + 6, 0.55), (f0 + 14, 1.15), (f0 + 23, 1.45)],
        pos_keys=[(f0 + 6, z_bottom), (f0 + 23, z_top)],
        color=ring_color,
    )

    # Green POINT light: color=(0.32, 0.95, 0.58), radius=0.5, energy 0 -> 140 -> 0
    _emit_light(
        add_light_fn,
        f"heal_pulse_{actor_id}_{f0}",
        heal_light_color,
        f0 + 6,
        f0 + 23,
        [(f0 + 6, 0.0), (f0 + 14, 140.0), (f0 + 23, 0.0)],
        _v_add(anchor_pos, (0.0, 0.0, 1.8)),
        radius=0.5,
    )

    # Target face override flips wince -> closed_happy at f0+14
    vet = t_entry if t_entry is not None else entry
    vov = _ensure_actor_state(vet)
    if vov is not None:
        vov.append((f0, max(f0, f0 + 13), {"eyes": "closed_wince", "brows": "worried", "mouth": "grit_teeth"}))
        vov.append((f0 + 14, f_end, {"eyes": "closed_happy", "brows": "relaxed", "mouth": "smile_curve"}))

    # Optional trigger_counter chains counter_step at f0+14
    tc = item.get("trigger_counter")
    if tc:
        chain = {
            "type": "counter_step",
            "values": item.get("counter_values", DEFAULT_COUNTER_VALUES),
        }
        if isinstance(tc, dict):
            chain.update(tc)
            chain["type"] = "counter_step"
        _macro_counter_step(
            chain, actors, f_start, f_end, spawn_vfx_fn, add_light_fn, meta,
            f0_override=f0 + 14,
        )

    meta["audio_events"].append({"frame": f0, "event": "heal_pulse_open"})
    meta["audio_events"].append({"frame": f0 + 14, "event": "heal_pulse_climax"})


# ---------------------------------------------------------------------------
# Macro 4: impact_double_flash
# ---------------------------------------------------------------------------

def _macro_impact_double_flash(
    item: dict,
    actors: dict,
    f_start: int,
    f_end: int,
    spawn_vfx_fn,
    add_light_fn,
    meta: dict,
    f0_override: int | None = None,
):
    f0 = _resolve_f0(item.get("at_frame", 0), f_start, f_end) if f0_override is None else int(f0_override)
    actor_id = item.get("actor")
    target_id = item.get("target")
    a_entry = actors.get(actor_id) if actor_id else None
    t_entry = actors.get(target_id) if target_id else None
    a_arm = a_entry.get("arm") if a_entry else None
    t_arm = t_entry.get("arm") if t_entry else None

    apos = _vec3(a_entry.get("pos")) if a_entry else _vec3((0.0, 0.0, 0.0))
    tpos = _vec3(t_entry.get("pos")) if t_entry else _v_add(apos, (0.0, -1.4, 0.0))
    color = _parse_color(item.get("color"), (1.0, 0.86, 0.42))

    # Attacker strike + 4f hit-stop freeze (f0..f0+3) + 6f follow-through (f0+4..f0+9)
    if a_arm is not None:
        atk_strike = {
            "Torso": (14, -28, 3),
            "Head": (-4, 24, 0),
            "Arm.R": (-92, 0, 6),
            "Arm.L": (34, 0, -18),
            "Leg.L": (18, 0, 0),
            "Leg.R": (-18, 0, 0),
        }
        atk_z = _fallback_ground_z(atk_strike)
        for kf in (f0, f0 + 3):
            _apply_pose_bones(a_arm, kf, atk_strike)
            _root_z(a_arm, kf, atk_z)
            _torso_scale(a_arm, kf, 1.07)

        atk_follow = {
            "Torso": (10, -18, 2),
            "Head": (-2, 14, 0),
            "Arm.R": (-70, 0, 8),
            "Arm.L": (20, 0, -14),
            "Leg.L": (8, 0, 0),
            "Leg.R": (-8, 0, 0),
        }
        _apply_pose_bones(a_arm, f0 + 6, atk_follow)
        _root_z(a_arm, f0 + 6, _fallback_ground_z(atk_follow))
        _torso_scale(a_arm, f0 + 6, 0.96)

        atk_settle = {
            "Torso": (6, -6, 0),
            "Head": (-2, 4, 0),
            "Arm.R": (-30, 0, 10),
            "Arm.L": (8, 0, -10),
            "Leg.L": (0, 0, 0),
            "Leg.R": (0, 0, 0),
        }
        _apply_pose_bones(a_arm, f0 + 9, atk_settle)
        _root_z(a_arm, f0 + 9, 0.0)
        _torso_scale(a_arm, f0 + 9, 1.0)

    # Victim 4f hit-stop freeze (f0..f0+3) + 6f knockback (f0+4..f0+9)
    if t_arm is not None:
        vic_hit = {
            "Torso": (-18, 0, 0),
            "Head": (-22, 0, 0),
            "Arm.L": (-72, 0, -38),
            "Arm.R": (-72, 0, 38),
            "Leg.L": (-20, 0, 0),
            "Leg.R": (-12, 0, 0),
        }
        vic_z0 = _fallback_ground_z(vic_hit)
        for kf in (f0, f0 + 3):
            _apply_pose_bones(t_arm, kf, vic_hit)
            _root_z(t_arm, kf, vic_z0)
            _torso_scale(t_arm, kf, 0.94)

        vic_kb_start = {
            "Torso": (-28, 0, 6),
            "Head": (-25, 0, 0),
            "Arm.L": (-80, 0, -44),
            "Arm.R": (-78, 0, 44),
            "Leg.L": (-26, 0, 0),
            "Leg.R": (-14, 0, 0),
        }
        _apply_pose_bones(t_arm, f0 + 4, vic_kb_start)
        _root_z(t_arm, f0 + 4, _fallback_ground_z(vic_kb_start) + 0.18)
        _torso_scale(t_arm, f0 + 4, 1.06)

        vic_kb_apex = {
            "Torso": (-36, 0, 10),
            "Head": (-28, 0, 0),
            "Arm.L": (-85, 0, -48),
            "Arm.R": (-80, 0, 48),
            "Leg.L": (-32, 0, 0),
            "Leg.R": (-16, 0, 0),
        }
        _apply_pose_bones(t_arm, f0 + 6, vic_kb_apex)
        _root_z(t_arm, f0 + 6, _fallback_ground_z(vic_kb_apex) + 0.46)
        _torso_scale(t_arm, f0 + 6, 1.06)

        vic_land = {
            "Torso": (-20, 0, 4),
            "Head": (-14, 0, 0),
            "Arm.L": (-45, 0, -30),
            "Arm.R": (-45, 0, 30),
            "Leg.L": (-14, 0, 0),
            "Leg.R": (-6, 0, 0),
        }
        _apply_pose_bones(t_arm, f0 + 9, vic_land)
        _root_z(t_arm, f0 + 9, _fallback_ground_z(vic_land))
        _torso_scale(t_arm, f0 + 9, 0.95)

    # VFX: vfx_impact_burst at midpoint between actor & target (f0..f0+5, hidden after)
    if "vfx_pos" in item:
        mid = _vec3(item["vfx_pos"])
    else:
        mid = _v_add(_v_mid(apos, tpos), (0.0, 0.0, 3.0))
    _emit_vfx(
        spawn_vfx_fn,
        "vfx_impact_burst",
        mid,
        f0,
        f0 + 5,
        scale_keys=[(f0, 0.45), (f0 + 2, 1.35), (f0 + 5, 0.02)],
        color=color,
    )

    # Flash point light
    _emit_light(
        add_light_fn,
        f"impact_flash_{actor_id}_{f0}",
        (1.0, 0.94, 0.82),
        f0,
        f0 + 5,
        [(f0, 0.0), (f0 + 1, 210.0), (f0 + 3, 140.0), (f0 + 5, 0.0)],
        mid,
        radius=0.8,
    )

    # Face overrides: victim -> ko from f0
    tov = _ensure_actor_state(t_entry)
    if tov is not None:
        tov.append((f0, f_end, {
            "eyes": "ko_cross",
            "brows": "none",
            "mouth": "shock_o",
            "fx_add": ("sweat_drop",),
        }))
    aov = _ensure_actor_state(a_entry)
    if aov is not None:
        aov.append((f0, f0 + 9, {"eyes": "narrow_fierce", "brows": "angry", "mouth": "shout_wide"}))

    # Overlay cues: white_double f0..f0+3 + speedlines_horiz f0+4..f0+9
    meta["overlay_cues"].append({
        "type": "impact_flash",
        "preset": "white_double",
        "start_frame": f0,
        "end_frame": f0 + 3,
        "color": (1.0, 1.0, 1.0),
    })
    meta["overlay_cues"].append({
        "type": "speedlines_horiz",
        "start_frame": f0 + 4,
        "end_frame": f0 + 9,
        "color": color,
    })
    # Camera punch during 4f hit-stop
    meta["camera_punches"].append({
        "f0": f0,
        "f1": f0 + 3,
        "zoom_frac": 0.04,
        "shake_px": 12.0,
    })
    meta["audio_events"].append({"frame": f0, "event": "impact_double_flash"})
    meta["audio_events"].append({"frame": f0 + 4, "event": "impact_knockback"})


# ---------------------------------------------------------------------------
# Macro 5: price_reveal
# ---------------------------------------------------------------------------

def _macro_price_reveal(
    item: dict,
    actors: dict,
    f_start: int,
    f_end: int,
    spawn_vfx_fn,
    add_light_fn,
    meta: dict,
    f0_override: int | None = None,
):
    f0 = _resolve_f0(item.get("at_frame", 0), f_start, f_end) if f0_override is None else int(f0_override)
    vals = item.get("values") if isinstance(item.get("values"), dict) else {}

    label = item.get("label", vals.get("label", item.get("text", "")))
    value = item.get("value", vals.get("value", ""))
    accent = item.get("accent", vals.get("accent", "POWER_CYAN"))
    side = item.get("side", vals.get("side", None))
    duration = int(item.get("duration_frames", vals.get("duration_frames", 120)))
    snap = bool(item.get("snap", vals.get("snap", True)))

    cue: dict[str, Any] = {
        "type": "price_badge",
        "label": label,
        "value": value,
        "accent": accent,
        "side": side,
        "sticky": True,
        "snap": snap,
        "shine_frames": 12,
        "start_frame": f0,
        "end_frame": f0 + duration,
    }
    if "pos" in item:
        cue["pos"] = item["pos"]
    elif "pos" in vals:
        cue["pos"] = vals["pos"]
    if "leader_to" in item:
        cue["leader_to"] = item["leader_to"]
    if "portrait_path" in item:
        cue["portrait_path"] = item["portrait_path"]

    meta["overlay_cues"].append(cue)
    meta["audio_events"].append({"frame": f0, "event": "price_reveal_pop"})


# ---------------------------------------------------------------------------
# Macro 6: counter_step
# ---------------------------------------------------------------------------

def _macro_counter_step(
    item: dict,
    actors: dict,
    f_start: int,
    f_end: int,
    spawn_vfx_fn,
    add_light_fn,
    meta: dict,
    f0_override: int | None = None,
):
    f0 = _resolve_f0(item.get("at_frame", 0), f_start, f_end) if f0_override is None else int(f0_override)
    raw_values = item.get("values")
    if isinstance(raw_values, dict):
        raw_values = raw_values.get("values")
    values = list(raw_values) if raw_values is not None else list(DEFAULT_COUNTER_VALUES)

    step_frames = int(item.get("step_frames", 8))        # 8f @ 30fps = 0.267s (DS1-002 H1)
    pop_frames = int(item.get("pop_frames", item.get("pop", 10)))
    climax_hold = int(item.get("climax_hold", 20))      # 20f climax hold
    end_frame = f0 + max(0, len(values) - 1) * step_frames + climax_hold

    cue: dict[str, Any] = {
        "type": "hit_counter",
        "values": values,
        "step_frames": step_frames,
        "pop_frames": pop_frames,
        "color": item.get("color", "HEAL_MINT"),
        "climax_color": item.get("climax_color", "ALERT_CORAL"),
        "start_frame": f0,
        "end_frame": end_frame,
    }
    if "label" in item:
        cue["label"] = item["label"]
    if "pos" in item:
        cue["pos"] = item["pos"]

    meta["overlay_cues"].append(cue)
    for i, val in enumerate(values):
        meta["audio_events"].append({"frame": f0 + i * step_frames, "event": f"counter_step_{val}"})
    meta["audio_events"].append({"frame": end_frame, "event": "counter_climax_hold"})


# ---------------------------------------------------------------------------
# Public Dispatcher
# ---------------------------------------------------------------------------

_MACRO_DISPATCH = {
    "power_charge": _macro_power_charge,
    "beam_cast": _macro_beam_cast,
    "heal_pulse": _macro_heal_pulse,
    "impact_double_flash": _macro_impact_double_flash,
    "price_reveal": _macro_price_reveal,
    "counter_step": _macro_counter_step,
}


def apply_choreography(
    choreo_list: list[dict],
    actors: dict,
    scene,
    f_start: int,
    f_end: int,
    fps: int = 30,
    spawn_vfx_fn=None,
    add_light_fn=None,
) -> dict:
    """Apply all declarative choreography macros for a shot.

    `actors`: `{char_id: {"arm": arm, "face_obj": obj, "spec": spec, "pos": Vector, "face_overrides": list}}`.
    Face overrides are appended as `(f0, f1, patch_dict)` tuples into `actors[char_id]["face_overrides"]`
    for subsequent consumption by `animations.build_face_timeline_v2(...)`.

    Returns metadata dict for assemble.py sidecar (`choreo_events/<shot_id>.json`):
    ```
    {
      "overlay_cues": [...],   # impact_flash / speedlines / price_badge / hit_counter cues
      "camera_punches": [...], # [{"f0": int, "f1": int, "zoom_frac": float, "shake_px": float}]
      "audio_events": [...],   # [{"frame": int, "event": str}]
    }
    ```
    """
    meta: dict[str, list] = {
        "overlay_cues": [],
        "camera_punches": [],
        "audio_events": [],
    }
    if not choreo_list:
        return meta

    # Ensure every actor has a mutable face_overrides list
    for entry in (actors or {}).values():
        _ensure_actor_state(entry)

    for item in choreo_list:
        if not isinstance(item, dict):
            continue
        mtype = item.get("type")
        fn = _MACRO_DISPATCH.get(mtype)
        if fn is None:
            continue
        fn(item, actors or {}, int(f_start), int(f_end), spawn_vfx_fn, add_light_fn, meta)

    return meta
