#!/usr/bin/env python3
"""Standardized procedural animation, grounding & face-timeline library for BouxR6 rigs.

Every animation is defined in local Euler degrees on BouxR6 bones
(`Root`, `Torso`, `Head`, `Arm.L`, `Arm.R`, `Leg.L`, `Leg.R`) plus vertical
root offset (`root_z`, stored on `Root.location.y` because Root local Y is world +Z).

Verified BouxR6 rest-bone local axes:
  - `Root`, `Torso`, `Head`:
      X = Pitch (+X leans forward)
      Y = Yaw   (+Y turns left/+X, -Y turns right/-X)
      Z = Roll  (ear-to-shoulder / sideways tilt)
  - `Arm.L/R`, `Leg.L/R`:
      X = Swing (-X forward)
      Y = Twist
      Z = Abduction (Arm.L: -Z out / +Z in; Arm.R: +Z out / -Z in)

All pure-Python math (`solve_ground_root_z`, curves, viseme RMS, face timelines)
runs without Blender (`bpy` import is optional/guarded).

Usage in episode.json:
  "characters": [
    {"id": "guy", "pos": [-3, -2, 0], "pos_end": [2, -2, 0], "anim": "walk", "face": "smile"},
    {"id": "dad", "pos": [4, -2, 0], "anim": "talk", "talking": true, "face": "smirk"}
  ],
  "cam_move": "push_in"   # static | push_in | pull_out | pan_left | pan_right | impact_shake | handheld | orbit_subtle
"""
from __future__ import annotations

import array
import math
import pathlib
import sys
import wave
from typing import Iterable

# Optional Blender imports so pure-Python math/timeline/axis tests run outside Blender.
try:
    import bpy  # type: ignore
except ImportError:
    bpy = None

try:
    from mathutils import Euler, Vector  # type: ignore
except ImportError:
    Euler = None
    Vector = None


BONE_NAMES = ("Root", "Torso", "Head", "Arm.L", "Arm.R", "Leg.L", "Leg.R")

# ---------------------------------------------------------------------------
# Pure-Python Vector / Euler fallbacks (when mathutils is unavailable)
# ---------------------------------------------------------------------------

class _FallbackVec:
    """Minimal pure-Python 3D vector compatible with the subset used here."""

    __slots__ = ("x", "y", "z")

    def __init__(self, vals=(0.0, 0.0, 0.0)):
        self.x = float(vals[0])
        self.y = float(vals[1])
        self.z = float(vals[2])

    def __iter__(self):
        yield self.x
        yield self.y
        yield self.z

    def __getitem__(self, idx: int) -> float:
        return (self.x, self.y, self.z)[idx]

    def __add__(self, other):
        return _FallbackVec((self.x + other[0], self.y + other[1], self.z + other[2]))

    def __sub__(self, other):
        return _FallbackVec((self.x - other[0], self.y - other[1], self.z - other[2]))

    def __mul__(self, scalar: float):
        return _FallbackVec((self.x * scalar, self.y * scalar, self.z * scalar))

    __rmul__ = __mul__

    @property
    def length(self) -> float:
        return math.sqrt(self.x * self.x + self.y * self.y + self.z * self.z)

    def normalized(self):
        ln = self.length
        if ln <= 1e-12:
            return _FallbackVec((0.0, 0.0, 0.0))
        return _FallbackVec((self.x / ln, self.y / ln, self.z / ln))

    def cross(self, other):
        return _FallbackVec((
            self.y * other[2] - self.z * other[1],
            self.z * other[0] - self.x * other[2],
            self.x * other[1] - self.y * other[0],
        ))


def _make_vec(vals=(0.0, 0.0, 0.0)):
    if Vector is not None:
        return Vector(vals)
    return _FallbackVec(vals)


def _make_euler_rad(rx: float, ry: float, rz: float):
    if Euler is not None:
        return Euler((rx, ry, rz), "XYZ")
    return (float(rx), float(ry), float(rz))


# ---------------------------------------------------------------------------
# Wonderhop Easing Helpers (mirrored from choreography.py to avoid coupling)
# ---------------------------------------------------------------------------

EASE_POP = (0.2, 1.6, 0.4, 1.0)
EASE_SETTLE = (0.2, 0.8, 0.3, 1.0)
EASE_LAUNCH = (0.15, 0.85, 0.25, 1.0)


def _cubic_bezier_ease(
    u: float,
    x1: float = 0.2,
    y1: float = 1.6,
    x2: float = 0.4,
    y2: float = 1.0,
) -> float:
    """Cubic-bezier easing evaluated via 48-step bisection on x(s).

    Default `EASE_POP = (0.2, 1.6, 0.4, 1.0)` has peak `+11.02%` at `u = 0.417`.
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
    return _cubic_bezier_ease(u, *EASE_POP)


def ease_settle(u: float) -> float:
    return _cubic_bezier_ease(u, *EASE_SETTLE)


def ease_launch(u: float) -> float:
    return _cubic_bezier_ease(u, *EASE_LAUNCH)


# ---------------------------------------------------------------------------
# Pure-Python Grounding Solver (zero bpy dependency)
# ---------------------------------------------------------------------------

def _rot_matrix_xyz(deg_xyz: tuple[float, float, float]):
    rx, ry, rz = (math.radians(a) for a in deg_xyz)
    cx, sx = math.cos(rx), math.sin(rx)
    cy, sy = math.cos(ry), math.sin(ry)
    cz, sz = math.cos(rz), math.sin(rz)
    # Blender XYZ Euler: R = Rz @ Ry @ Rx
    return (
        (cy * cz, cz * sx * sy - cx * sz, cx * cz * sy + sx * sz),
        (cy * sz, cx * cz + sx * sy * sz, cx * sy * sz - cz * sx),
        (-sy,     cy * sx,                cx * cy),
    )


def solve_ground_root_z(
    pose_dict: dict,
    hip_height: float = 2.00,
    leg_len: float = 2.00,
    leg_half_w: float = 0.49,
    leg_half_d: float = 0.49,
    shoe_toe_extend: float = 0.14,
    shoe_height: float = 0.36,
    seat_top_z: float | None = None,
    air_lift: float = 0.0,
    has_shoes: bool | None = None,
) -> float:
    """Return Root pose-bone vertical offset (local Y = world +Z) so lowest leg/shoe corner touches Z=0 (or seat_top_z).

    Verified closed-form check for pure pitch θ with bare leg:
        d(θ) = leg_len * cos(|θ|) + leg_half_d * sin(|θ|)
        root_z = d(θ) - hip_height   (negative lowers root!)
    Full 12-corner evaluation handles combined X/Y/Z Euler + shoe toe protrusion accurately to <0.001u.

    Spot-check verified values:
      - rest -> 0.000
      - walk(±30°) with shoe -> +0.047
      - run(±52°) with shoe -> -0.272
      - sit_idle(-90°) seat_top_z=1.25 -> -0.260
      - kneel(-82°, +82°) with shoe -> -1.098 (bare -> -1.236)
    """
    if has_shoes is False:
        shoe_toe_extend = 0.0

    pts = [
        (x, y, z)
        for x in (-leg_half_w, leg_half_w)
        for y in (-leg_half_d, leg_half_d)
        for z in (0.0, -leg_len)
    ]
    if shoe_toe_extend > 0.0:
        pts += [
            (x, -(leg_half_d + shoe_toe_extend), z)
            for x in (-leg_half_w, leg_half_w)
            for z in (-(leg_len - shoe_height), -leg_len)
        ]

    lowest = float("inf")
    for leg in ("Leg.L", "Leg.R"):
        R = _rot_matrix_xyz(pose_dict.get(leg, (0.0, 0.0, 0.0)))
        for p in pts:
            # Limb rest basis: X=(1,0,0), Y=(0,0,-1), Z=(0,1,0)
            pl = (p[0], -p[2], p[1])
            pr_y = R[1][0] * pl[0] + R[1][1] * pl[1] + R[1][2] * pl[2]
            wz = hip_height - pr_y
            if wz < lowest:
                lowest = wz

    target_z = seat_top_z if seat_top_z is not None else 0.0
    return round(target_z - lowest + air_lift, 4)


# ---------------------------------------------------------------------------
# Bone Keyframing Helpers (Selective Bone Keying + Vertical Squash/Stretch)
# ---------------------------------------------------------------------------

def _cache_rot_key(arm, bone_name: str, frame: int, deg):
    try:
        cache = getattr(arm, "_robux_rot_cache", None)
        if cache is None:
            cache = {}
            setattr(arm, "_robux_rot_cache", cache)
        cache[(bone_name, int(frame))] = (float(deg[0]), float(deg[1]), float(deg[2]))
    except Exception:
        pass


def _kf_bone(arm, bone_name: str, deg_xyz, frame: int, interp: str = "BEZIER", layer_mode: str = "replace"):
    if arm is None or not hasattr(arm, "pose"):
        return
    pb = arm.pose.bones.get(bone_name)
    if not pb:
        return
    pb.rotation_mode = "XYZ"
    deg = tuple(float(a) for a in deg_xyz)
    if layer_mode == "additive":
        cur = getattr(pb, "rotation_euler", None)
        if cur is not None:
            cur_deg = (math.degrees(cur[0]), math.degrees(cur[1]), math.degrees(cur[2]))
            deg = (cur_deg[0] + deg[0], cur_deg[1] + deg[1], cur_deg[2] + deg[2])
    pb.rotation_euler = _make_euler_rad(
        math.radians(deg[0]), math.radians(deg[1]), math.radians(deg[2])
    )
    pb.keyframe_insert(data_path="rotation_euler", frame=frame)
    _cache_rot_key(arm, bone_name, frame, deg)


def _kf_root_z(arm, z_offset: float, frame: int):
    if arm is None or not hasattr(arm, "pose"):
        return
    pb = arm.pose.bones.get("Root")
    if not pb:
        return
    pb.location = _make_vec((0.0, float(z_offset), 0.0))  # Root bone local Y is world +Z
    pb.keyframe_insert(data_path="location", frame=frame)


def _key_torso_scale(arm, scale_z: float, frame: int):
    """Volume-preserving vertical squash/stretch on Torso.

    Torso local Y is vertical (+Z in world), so vertical stretch `s` goes on
    `scale[1]` clamped strictly to `[0.92, 1.08]`.
    """
    if arm is None or not hasattr(arm, "pose"):
        return
    pb = arm.pose.bones.get("Torso")
    if not pb:
        return
    s = max(0.92, min(1.08, float(scale_z)))
    lateral = 1.0 / math.sqrt(s)
    pb.scale = _make_vec((lateral, s, lateral))
    pb.keyframe_insert(data_path="scale", frame=frame)


def _apply_frame(
    arm,
    pose_dict: dict,
    frame: int,
    z_offset: float | None = None,
    scale_z: float | None = None,
    bones: Iterable[str] | None = None,
    layer_mode: str = "replace",
    head_frame: int | None = None,
):
    """Apply a pose dict at `frame`, keying ONLY bones present in `pose_dict` (or `bones`).

    Selective keying prevents clobbering `Leg.L/R` when layering `wave`/`nod`
    onto `sit_idle`.
    """
    if arm is None or not hasattr(arm, "pose"):
        return
    if bones is None:
        target_bones = [bn for bn in BONE_NAMES if bn in pose_dict]
    else:
        target_bones = [bn for bn in bones if bn in BONE_NAMES]
    for bn in target_bones:
        deg_xyz = pose_dict.get(bn)
        if deg_xyz is None:
            continue
        kf_frame = head_frame if (bn == "Head" and head_frame is not None) else frame
        _kf_bone(arm, bn, deg_xyz, kf_frame, layer_mode=layer_mode)
    if z_offset is not None:
        _kf_root_z(arm, z_offset, frame)
    if scale_z is not None:
        _key_torso_scale(arm, scale_z, frame)


def _snapshot_base_pose(arm, frames: Iterable[int]) -> dict[int, dict[str, tuple[float, float, float]]]:
    """Snapshot existing pose-bone Euler angles (in degrees) at each frame before additive layering."""
    snap: dict[int, dict[str, tuple[float, float, float]]] = {}
    if arm is None or not hasattr(arm, "pose"):
        return snap
    scn = None
    if bpy is not None:
        ctx = getattr(bpy, "context", None)
        scn = getattr(ctx, "scene", None) if ctx is not None else None
    cache = getattr(arm, "_robux_rot_cache", None)
    if cache and bpy is None:
        # Pure-Python mock support: linearly evaluate cached keyed rotations at each frame.
        by_bone: dict[str, list[tuple[int, tuple[float, float, float]]]] = {}
        for (bn, fr), deg in cache.items():
            by_bone.setdefault(bn, []).append((fr, deg))
        for bn in by_bone:
            by_bone[bn].sort(key=lambda item: item[0])
        for fr in sorted(set(int(f) for f in frames)):
            frame_pose: dict[str, tuple[float, float, float]] = {}
            for bn in BONE_NAMES:
                keys = by_bone.get(bn)
                if not keys:
                    pb = arm.pose.bones.get(bn)
                    cur = getattr(pb, "rotation_euler", None) if pb is not None else None
                    frame_pose[bn] = (
                        (math.degrees(cur[0]), math.degrees(cur[1]), math.degrees(cur[2]))
                        if cur is not None else (0.0, 0.0, 0.0)
                    )
                    continue
                if fr <= keys[0][0]:
                    frame_pose[bn] = keys[0][1]
                elif fr >= keys[-1][0]:
                    frame_pose[bn] = keys[-1][1]
                else:
                    for i in range(len(keys) - 1):
                        f0, d0 = keys[i]
                        f1, d1 = keys[i + 1]
                        if f0 <= fr <= f1:
                            u = 0.0 if f1 <= f0 else (fr - f0) / float(f1 - f0)
                            frame_pose[bn] = _lerp_tuple(d0, d1, u)
                            break
            snap[fr] = frame_pose
        return snap

    for fr in sorted(set(int(f) for f in frames)):
        if scn is not None:
            try:
                scn.frame_set(fr)
            except Exception:
                pass
        frame_pose: dict[str, tuple[float, float, float]] = {}
        for bn in BONE_NAMES:
            pb = arm.pose.bones.get(bn)
            if pb is None:
                continue
            cur = getattr(pb, "rotation_euler", None)
            if cur is not None:
                frame_pose[bn] = (
                    math.degrees(cur[0]),
                    math.degrees(cur[1]),
                    math.degrees(cur[2]),
                )
            else:
                frame_pose[bn] = (0.0, 0.0, 0.0)
        snap[fr] = frame_pose
    return snap


# ---------------------------------------------------------------------------
# Static Pose Presets (exported & re-exported by render_blender.py)
# ---------------------------------------------------------------------------

POSE_PRESETS = {
    "relaxed":    {"Arm.L": (2, 0, 0),     "Arm.R": (2, 0, 0),     "Head": (0, 0, 0)},
    "idle":       {"Torso": (-2, 0, 0),    "Arm.L": (6, 0, -2),    "Arm.R": (-10, 0, 2),  "Head": (-2, 8, 2)},
    "hero_stand": {"Torso": (-3, -8, 0),   "Arm.L": (6, 0, -2),    "Arm.R": (-24, 6, 2),  "Head": (-4, 8, 2), "Leg.L": (-8, 0, 0), "Leg.R": (8, 0, 0)},
    "walk_a":     {"Torso": (5, 6, 0),     "Head": (-3, -5, 0),    "Arm.L": (30, 0, 0),   "Arm.R": (-32, 0, 0), "Leg.L": (-28, 0, 0), "Leg.R": (28, 0, 0)},
    "walk_b":     {"Torso": (5, -6, 0),    "Head": (-3, 5, 0),     "Arm.L": (-32, 0, 0),  "Arm.R": (30, 0, 0),  "Leg.L": (28, 0, 0),  "Leg.R": (-28, 0, 0)},
    "run_a":      {"Torso": (16, 10, 0),   "Head": (-12, -8, 0),   "Arm.L": (58, 0, 0),   "Arm.R": (-62, 0, 0), "Leg.L": (-48, 0, 0), "Leg.R": (46, 0, 0)},
    "run_b":      {"Torso": (16, -10, 0),  "Head": (-12, 8, 0),    "Arm.L": (-62, 0, 0),  "Arm.R": (58, 0, 0),  "Leg.L": (46, 0, 0),  "Leg.R": (-48, 0, 0)},
    "punch":      {"Torso": (12, -32, 0),  "Head": (-6, 28, 0),    "Arm.R": (-92, 0, 0),  "Arm.L": (38, 0, -4), "Leg.L": (-22, 0, 0), "Leg.R": (20, 0, 0)},
    "recoil":     {"Torso": (-22, 6, 0),   "Head": (-16, -4, 0),   "Arm.L": (-48, 0, -8), "Arm.R": (-38, 0, 8), "Leg.L": (-18, 0, 0), "Leg.R": (14, 0, 0)},
    "kneel":      {"Torso": (14, -8, 0),   "Head": (-10, 6, 0),    "Arm.L": (-22, 0, -2), "Arm.R": (-14, 0, 2), "Leg.L": (-85, 0, 0), "Leg.R": (72, 0, 0)},
    "point":      {"Torso": (4, -12, 0),   "Arm.R": (-90, 0, 0),   "Arm.L": (8, 0, 0),    "Head": (-4, 10, 0),  "Leg.L": (-6, 0, 0),  "Leg.R": (6, 0, 0)},
    "shock":      {"Torso": (-8, 0, 0),    "Head": (-6, 0, 0),     "Arm.L": (-110, 16, 12), "Arm.R": (-110, -16, -12)},
    "crossed":    {"Arm.L": (-55, 42, 32), "Arm.R": (-55, -42, -32)},
}


# ---------------------------------------------------------------------------
# 20 Standardized Character Animations (13 Loop + 7 One-Shot)
# Fixed v2 axes: Root/Torso/Head -> X=Pitch, Y=Yaw, Z=Roll.
# ---------------------------------------------------------------------------

LOOP_ANIMS = {
    "idle_breathe": (48, [
        (0.00, {"Torso": (0, 0, 0),    "Arm.L": (3, 0, -2),  "Arm.R": (3, 0, 2),  "Head": (0, 0, 0)},   0.00),
        (0.50, {"Torso": (-2, 0, 0),   "Arm.L": (5, 0, -3),  "Arm.R": (5, 0, 3),  "Head": (-2, 3, 1)},  0.00),
        (1.00, {"Torso": (0, 0, 0),    "Arm.L": (3, 0, -2),  "Arm.R": (3, 0, 2),  "Head": (0, 0, 0)},   0.00),
    ]),
    "walk": (24, [
        (0.00, {"Torso": (6, 8, 2),    "Head": (-4, -6, 0),  "Arm.L": (34, 0, -2),  "Arm.R": (-34, 0, 2), "Leg.L": (-32, 0, 0), "Leg.R": (32, 0, 0)},  0.00),
        (0.25, {"Torso": (3, 0, 0),    "Head": (-2, 0, 0),   "Arm.L": (3, 0, -2),   "Arm.R": (3, 0, 2),   "Leg.L": (0, 0, 0),   "Leg.R": (0, 0, 0)},   0.09),
        (0.50, {"Torso": (6, -8, -2),  "Head": (-4, 6, 0),   "Arm.L": (-34, 0, -2), "Arm.R": (34, 0, 2),  "Leg.L": (32, 0, 0),  "Leg.R": (-32, 0, 0)}, 0.00),
        (0.75, {"Torso": (3, 0, 0),    "Head": (-2, 0, 0),   "Arm.L": (3, 0, -2),   "Arm.R": (3, 0, 2),   "Leg.L": (0, 0, 0),   "Leg.R": (0, 0, 0)},   0.09),
    ]),
    "run": (16, [
        (0.00, {"Torso": (16, 14, 2),  "Head": (-12, -10, 0), "Arm.L": (64, 0, -3),  "Arm.R": (-66, 0, 3), "Leg.L": (-52, 0, 0), "Leg.R": (50, 0, 0)},  0.00),
        (0.25, {"Torso": (12, 0, 0),   "Head": (-8, 0, 0),    "Arm.L": (8, 0, -2),   "Arm.R": (8, 0, 2),   "Leg.L": (-10, 0, 0), "Leg.R": (-10, 0, 0)}, 0.16),
        (0.50, {"Torso": (16, -14, -2), "Head": (-12, 10, 0), "Arm.L": (-66, 0, -3), "Arm.R": (64, 0, 3),  "Leg.L": (50, 0, 0),  "Leg.R": (-52, 0, 0)}, 0.00),
        (0.75, {"Torso": (12, 0, 0),   "Head": (-8, 0, 0),    "Arm.L": (8, 0, -2),   "Arm.R": (8, 0, 2),   "Leg.L": (-10, 0, 0), "Leg.R": (-10, 0, 0)}, 0.16),
    ]),
    "sneak": (36, [
        (0.00, {"Torso": (22, 8, 2),   "Head": (-18, 12, 0), "Arm.L": (-34, 0, -4), "Arm.R": (-22, 0, 4), "Leg.L": (-26, 0, 0), "Leg.R": (22, 0, 0)},  0.00),
        (0.50, {"Torso": (22, -8, -2), "Head": (-18, -12, 0), "Arm.L": (-22, 0, -4), "Arm.R": (-34, 0, 4), "Leg.L": (22, 0, 0),  "Leg.R": (-26, 0, 0)}, 0.00),
    ]),
    "talk": (28, [
        (0.00, {"Torso": (2, 5, 1),    "Head": (-3, 6, 2),   "Arm.L": (-22, 0, 4),  "Arm.R": (-38, 0, -4)}, 0.00),
        (0.35, {"Torso": (5, -5, -1),  "Head": (4, -6, -2),  "Arm.L": (-40, 0, 6),  "Arm.R": (-18, 0, -2)}, 0.00),
        (0.70, {"Torso": (0, 4, 1),    "Head": (-2, 5, 2),   "Arm.L": (-16, 0, 2),  "Arm.R": (-42, 0, -6)}, 0.00),
    ]),
    "talk_excited": (18, [
        (0.00, {"Torso": (5, 7, 2),    "Head": (-5, 8, 2),   "Arm.L": (-48, 0, 6),  "Arm.R": (-32, 0, -4)}, 0.00),
        (0.50, {"Torso": (-3, -7, -2), "Head": (5, -8, -2),  "Arm.L": (-30, 0, 4),  "Arm.R": (-54, 0, -6)}, 0.00),
    ]),
    "argue": (18, [
        (0.00, {"Torso": (12, -10, -2), "Head": (5, 8, 0),   "Arm.L": (10, 0, -3),  "Arm.R": (-88, 0, -4)},  0.00),
        (0.50, {"Torso": (8, 6, 2),     "Head": (-4, -6, 0), "Arm.L": (-32, 0, -4), "Arm.R": (-72, 0, -6)},  0.00),
    ]),
    "wave": (16, [
        (0.00, {"Torso": (0, 4, 2),    "Head": (0, -6, 2),   "Arm.L": (4, 0, -2),   "Arm.R": (-146, 0, -10)}, 0.00),
        (0.50, {"Torso": (0, -4, -2),  "Head": (0, 6, -2),   "Arm.L": (4, 0, -2),   "Arm.R": (-146, 0, -34)}, 0.00),
    ]),
    "laugh": (14, [
        (0.00, {"Torso": (-8, 0, 0),   "Head": (-12, 4, 2),  "Arm.L": (-24, 0, 4),  "Arm.R": (-24, 0, -4)},  0.00),
        (0.50, {"Torso": (-14, 0, 0),  "Head": (-18, -4, -2), "Arm.L": (-34, 0, 6),  "Arm.R": (-34, 0, -6)},  0.00),
    ]),
    "cry": (22, [
        (0.00, {"Torso": (16, -3, -1), "Head": (18, -5, 0),  "Arm.L": (-108, 14, 16), "Arm.R": (-108, -14, -16)}, 0.00),
        (0.50, {"Torso": (20, 3, 1),   "Head": (24, 5, 0),   "Arm.L": (-118, 16, 20), "Arm.R": (-118, -16, -20)}, 0.00),
    ]),
    "nod": (20, [
        (0.00, {"Head": (-6, 0, 0),  "Arm.L": (3, 0, -2), "Arm.R": (3, 0, 2)}, 0.00),
        (0.45, {"Head": (18, 0, 0),  "Arm.L": (3, 0, -2), "Arm.R": (3, 0, 2)}, 0.00),
    ]),
    "shake_head": (20, [
        (0.00, {"Head": (0, -22, 0), "Arm.L": (4, 0, -2), "Arm.R": (4, 0, 2)}, 0.00),
        (0.50, {"Head": (0, 22, 0),  "Arm.L": (4, 0, -2), "Arm.R": (4, 0, 2)}, 0.00),
    ]),
    "sit_idle": (48, [
        (0.00, {"Torso": (-2, 0, 0), "Head": (0, 0, 2),   "Arm.L": (-28, 0, 4), "Arm.R": (-28, 0, -4), "Leg.L": (-90, 0, 0), "Leg.R": (-90, 0, 0)}, 0.00),
        (0.50, {"Torso": (-5, 0, 0), "Head": (-3, 3, -2), "Arm.L": (-32, 0, 6), "Arm.R": (-32, 0, -6), "Leg.L": (-90, 0, 0), "Leg.R": (-90, 0, 0)}, 0.00),
    ]),
}

ONESHOT_ANIMS = {
    "jump_joy": [
        (0.00, {"Torso": (4, 0, 0),   "Arm.L": (6, 0, -2),      "Arm.R": (6, 0, 2)},                                           0.00),
        (0.20, {"Torso": (16, 0, 0),  "Arm.L": (22, 0, -4),     "Arm.R": (22, 0, 4),     "Leg.L": (-18, 0, 0), "Leg.R": (-18, 0, 0)}, 0.00),
        (0.50, {"Torso": (-8, 0, 0),  "Head": (-10, 0, 0),      "Arm.L": (-155, 0, -14), "Arm.R": (-155, 0, 14), "Leg.L": (18, 0, 0),  "Leg.R": (18, 0, 0)},  1.15),
        (0.80, {"Torso": (10, 0, 0),  "Arm.L": (-42, 0, -6),    "Arm.R": (-42, 0, 6)},                                         0.00),
        (1.00, {"Torso": (0, 0, 0),   "Arm.L": (3, 0, -2),      "Arm.R": (3, 0, 2)},                                           0.00),
    ],
    "shock_jump": [
        (0.00, {"Torso": (2, 0, 0),   "Arm.L": (3, 0, -2),       "Arm.R": (3, 0, 2)},                                           0.00),
        (0.18, {"Torso": (-16, 0, 0), "Head": (-14, 0, 0),       "Arm.L": (-124, 16, 12), "Arm.R": (-124, -16, -12), "Leg.L": (20, 0, 0), "Leg.R": (20, 0, 0)}, 0.85),
        (0.45, {"Torso": (-10, 0, 0), "Head": (-8, 0, 0),        "Arm.L": (-95, 14, 10),  "Arm.R": (-95, -14, -10)},            0.00),
        (1.00, {"Torso": (-8, 0, 0),  "Head": (-6, 0, 0),        "Arm.L": (-86, 12, 8),   "Arm.R": (-86, -12, -8)},             0.00),
    ],
    "punch": [
        (0.00, {"Torso": (4, 0, 0),    "Head": (0, 0, 0),    "Arm.L": (-28, 12, 8),  "Arm.R": (-28, -12, -8)},                                          0.00),
        (0.25, {"Torso": (-6, 30, 0),  "Head": (2, -14, 0),  "Arm.L": (-48, 16, 12), "Arm.R": (38, 0, 4),    "Leg.L": (-16, 0, 0), "Leg.R": (16, 0, 0)},  0.00),
        (0.42, {"Torso": (14, -34, 0), "Head": (-6, 30, 0),  "Arm.L": (38, 0, -4),   "Arm.R": (-94, 0, 0),   "Leg.L": (-22, 0, 0), "Leg.R": (20, 0, 0)},  0.00),
        (0.75, {"Torso": (12, -26, 0), "Head": (-4, 22, 0),  "Arm.L": (30, 0, -3),   "Arm.R": (-88, 0, 0)},                                             0.00),
        (1.00, {"Torso": (4, -6, 0),   "Head": (0, 4, 0),    "Arm.L": (-14, 0, -2),  "Arm.R": (-24, 0, 2)},                                             0.00),
    ],
    "knockback": [
        (0.00, {"Torso": (0, 0, 0),    "Arm.L": (4, 0, -2),    "Arm.R": (4, 0, 2)},                                              0.00),
        (0.20, {"Torso": (-30, 6, 4),  "Head": (-22, -4, 0),   "Arm.L": (-66, 0, -14), "Arm.R": (-54, 0, 14), "Leg.L": (-28, 0, 0), "Leg.R": (-14, 0, 0)}, 0.55),
        (0.65, {"Torso": (-22, 4, 2),  "Head": (-14, 0, 0),    "Arm.L": (-48, 0, -10), "Arm.R": (-40, 0, 10), "Leg.L": (-12, 0, 0), "Leg.R": (-6, 0, 0)},  0.00),
        (1.00, {"Torso": (-12, 0, 0),  "Head": (-8, 0, 0),     "Arm.L": (-20, 0, -4),  "Arm.R": (-20, 0, 4)},                              0.00),
    ],
    "point_dramatic": [
        (0.00, {"Torso": (0, 0, 0),    "Head": (0, 0, 0),    "Arm.L": (4, 0, -2),    "Arm.R": (4, 0, 2)},    0.00),
        (0.22, {"Torso": (8, -16, 0),  "Head": (-4, 14, 0),  "Arm.L": (10, 0, -3),   "Arm.R": (-92, 0, 0),   "Leg.L": (-10, 0, 0), "Leg.R": (10, 0, 0)}, 0.00),
        (0.75, {"Torso": (7, -15, 0),  "Head": (-4, 13, 0),  "Arm.L": (8, 0, -2),    "Arm.R": (-90, 0, 0),   "Leg.L": (-8, 0, 0),  "Leg.R": (8, 0, 0)},  0.00),
        (1.00, {"Torso": (6, -14, 0),  "Head": (-4, 12, 0),  "Arm.L": (8, 0, -2),    "Arm.R": (-90, 0, 0),   "Leg.L": (-6, 0, 0),  "Leg.R": (6, 0, 0)},  0.00),
    ],
    "power_up": [
        (0.00, {"Torso": (10, 0, 0),  "Head": (12, 0, 0),  "Arm.L": (-22, 0, -4),  "Arm.R": (-22, 0, 4),  "Leg.L": (-14, 0, 0), "Leg.R": (14, 0, 0)}, 0.00),
        (0.35, {"Torso": (16, 0, 0),  "Head": (18, 0, 0),  "Arm.L": (-36, 0, -8),  "Arm.R": (-36, 0, 8),  "Leg.L": (-22, 0, 0), "Leg.R": (22, 0, 0)}, 0.00),
        (0.55, {"Torso": (-16, 0, 0), "Head": (-22, 0, 0), "Arm.L": (28, 0, -18),  "Arm.R": (28, 0, 18),  "Leg.L": (-8, 0, 0),  "Leg.R": (8, 0, 0)},  0.00),
        (0.72, {"Torso": (-14, 0, 0), "Head": (-20, 0, 0), "Arm.L": (26, 0, -16),  "Arm.R": (26, 0, 16),  "Leg.L": (-8, 0, 0),  "Leg.R": (8, 0, 0)},  0.00),
        (1.00, {"Torso": (-12, 0, 0), "Head": (-18, 0, 0), "Arm.L": (24, 0, -14),  "Arm.R": (24, 0, 14),  "Leg.L": (-6, 0, 0),  "Leg.R": (6, 0, 0)},  0.00),
    ],
    "bow": [
        (0.00, {"Torso": (0, 0, 0),  "Head": (0, 0, 0),  "Arm.L": (3, 0, -2),   "Arm.R": (3, 0, 2)},   0.00),
        (0.35, {"Torso": (46, 0, 0), "Head": (16, 0, 0), "Arm.L": (-14, 0, -2), "Arm.R": (-14, 0, 2)}, 0.00),
        (0.70, {"Torso": (46, 0, 0), "Head": (16, 0, 0), "Arm.L": (-14, 0, -2), "Arm.R": (-14, 0, 2)}, 0.00),
        (1.00, {"Torso": (0, 0, 0),  "Head": (0, 0, 0),  "Arm.L": (3, 0, -2),   "Arm.R": (3, 0, 2)},   0.00),
    ],
}

# One-shot motion principles: anticipation dip -> explosive launch -> hit-stop hold -> follow-through/overshoot.
ONESHOT_STYLE = {
    "jump_joy": {
        "scale_keys": [(0.00, 1.00), (0.20, 0.92), (0.50, 1.07), (0.80, 0.93)],
        "holds": [(0.50, 2)],
        "secondary_lag": True,
        "alive_drift": True,
    },
    "shock_jump": {
        "scale_keys": [(0.00, 1.00), (0.08, 0.94), (0.18, 1.08), (0.45, 0.97)],
        "holds": [(0.18, 3)],
        "secondary_lag": True,
        "alive_drift": True,
    },
    "punch": {
        "scale_keys": [(0.00, 1.00), (0.25, 0.94), (0.42, 1.07), (0.75, 0.96)],
        "holds": [(0.42, 4)],
        "secondary_lag": True,
        "alive_drift": True,
    },
    "knockback": {
        "scale_keys": [(0.00, 1.00), (0.08, 0.95), (0.20, 1.06), (0.65, 0.97)],
        "holds": [(0.20, 3)],
        "secondary_lag": True,
        "alive_drift": True,
    },
    "point_dramatic": {
        "scale_keys": [(0.00, 1.00), (0.10, 0.95), (0.22, 1.07), (0.75, 0.97)],
        "holds": [(0.22, 4)],
        "secondary_lag": True,
        "alive_drift": True,
    },
    "power_up": {
        "scale_keys": [(0.00, 1.00), (0.12, 0.95), (0.35, 0.92), (0.55, 1.08), (0.72, 0.95)],
        "holds": [(0.55, 4), (0.35, 3)],
        "secondary_lag": True,
        "alive_drift": True,
    },
    "bow": {
        "scale_keys": [(0.00, 1.00), (0.10, 0.95), (0.35, 0.97), (0.70, 0.97), (0.84, 1.07)],
        "holds": [(0.35, 3)],
        "secondary_lag": True,
        "alive_drift": True,
    },
}

ALL_ANIM_NAMES = sorted(list(LOOP_ANIMS.keys()) + list(ONESHOT_ANIMS.keys()))


# ---------------------------------------------------------------------------
# Sampling & Interpolation Helpers
# ---------------------------------------------------------------------------

def _lerp_tuple(a, b, t: float):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(len(a)))


def _lerp_pose(pa: dict, pb: dict, t: float) -> dict:
    out = {}
    for bn in BONE_NAMES:
        if bn in pa or bn in pb:
            va = pa.get(bn, (0.0, 0.0, 0.0))
            vb = pb.get(bn, (0.0, 0.0, 0.0))
            out[bn] = _lerp_tuple(va, vb, t)
    return out


def _compute_root_z(
    pose: dict,
    dz: float,
    auto_ground: bool,
    has_shoes: bool,
    seat_top_z: float | None,
) -> float:
    if not auto_ground:
        return round(float(dz), 4)
    return solve_ground_root_z(
        pose,
        seat_top_z=seat_top_z,
        air_lift=float(dz),
        has_shoes=has_shoes,
    )


def _interp_scale_keys(scale_keys: list[tuple[float, float]], t: float) -> float:
    if not scale_keys:
        return 1.0
    if t <= scale_keys[0][0]:
        return max(0.92, min(1.08, scale_keys[0][1]))
    if t >= scale_keys[-1][0]:
        return max(0.92, min(1.08, scale_keys[-1][1]))
    for i in range(len(scale_keys) - 1):
        t0, s0 = scale_keys[i]
        t1, s1 = scale_keys[i + 1]
        if t0 <= t <= t1 and t1 > t0:
            u = (t - t0) / (t1 - t0)
            return max(0.92, min(1.08, s0 + (s1 - s0) * u))
    return 1.0


def _sample_cycle(
    arm,
    f_start: int,
    f_end: int,
    period_frames: int,
    keyframes: list[tuple[float, dict, float]],
    *,
    anim_name: str = "",
    auto_ground: bool = True,
    has_shoes: bool = True,
    layer_mode: str = "replace",
    secondary_lag: bool = True,
    alive_drift: bool = True,
):
    """Stamp a looping keyframe cycle across [f_start, f_end].

    keyframes: list of (phase_0_to_1, pose_dict, dz)
    """
    period = max(4, int(period_frames))
    seat_top_z = 1.25 if anim_name == "sit_idle" else None

    raw: list[tuple[int, dict, float]] = []
    f = f_start
    while f <= f_end + period:
        for phase, pose, dz in keyframes:
            kf = int(round(f + phase * period))
            if f_start <= kf <= f_end:
                raw.append((kf, pose, float(dz)))
        f += period

    if not raw or min(k[0] for k in raw) > f_start:
        raw.append((f_start, keyframes[0][1], float(keyframes[0][2])))

    raw.sort(key=lambda item: item[0])
    last_kf = raw[-1][0]
    if last_kf < f_end:
        # Sample exact phase at f_end using periodic wrap so partial loops don't freeze.
        kfs_sorted = sorted(keyframes, key=lambda item: item[0])
        cyc_start = f_start + ((f_end - f_start) // period) * period
        phase_at = (f_end - cyc_start) / float(period)
        ext = list(kfs_sorted)
        if ext[0][0] > 0.0:
            ext.insert(0, (ext[0][0] - 1.0, ext[-1][1], ext[-1][2]))
        if ext[-1][0] < 1.0:
            ext.append((ext[0][0] + 1.0, ext[0][1], ext[0][2]))
        pose_end, dz_end = ext[0][1], ext[0][2]
        for i in range(len(ext) - 1):
            t0, p0, d0 = ext[i]
            t1, p1, d1 = ext[i + 1]
            if t0 <= phase_at <= t1:
                u = 0.0 if t1 <= t0 else (phase_at - t0) / (t1 - t0)
                pose_end = _lerp_pose(p0, p1, u)
                dz_end = d0 + (d1 - d0) * u
                break
        raw.append((f_end, pose_end, float(dz_end)))
        raw.sort(key=lambda item: item[0])

    # Build resolved tuples: (frame, pose, root_z, scale_z)
    resolved = []
    for kf, pose, dz in raw:
        root_z = _compute_root_z(pose, dz, auto_ground, has_shoes, seat_top_z)
        resolved.append((kf, pose, root_z, None))

    # Alive hold drift on holds > 20f
    if alive_drift:
        resolved = _insert_alive_hold_drift(resolved)

    # Secondary head lag detection
    lag_map = _compute_head_lag_frames(resolved, f_end) if secondary_lag else {}

    # Snapshot base pose if additive layering
    frame_list = set()
    for kf, pose, _rz, _sc in resolved:
        frame_list.add(kf)
        if kf in lag_map:
            frame_list.add(lag_map[kf])
    base_snap = _snapshot_base_pose(arm, frame_list) if layer_mode == "additive" else None

    for kf, pose, root_z, scale_z in resolved:
        z_pass = root_z if _should_key_root(anim_name, pose, root_z, layer_mode) else None
        head_fr = lag_map.get(kf)
        if layer_mode == "additive" and base_snap is not None:
            base_pose = base_snap.get(kf, {})
            add_pose = {
                bn: (
                    base_pose.get(bn, (0.0, 0.0, 0.0))[0] + pose[bn][0],
                    base_pose.get(bn, (0.0, 0.0, 0.0))[1] + pose[bn][1],
                    base_pose.get(bn, (0.0, 0.0, 0.0))[2] + pose[bn][2],
                )
                for bn in pose
            }
            _apply_frame(arm, add_pose, kf, z_offset=z_pass, scale_z=scale_z, layer_mode="replace", head_frame=head_fr)
        else:
            _apply_frame(arm, pose, kf, z_offset=z_pass, scale_z=scale_z, layer_mode="replace", head_frame=head_fr)


UPPER_BODY_LAYER_ANIMS = frozenset({
    "idle_breathe", "talk", "talk_excited", "argue", "wave", "laugh", "nod", "shake_head",
})


def _should_key_root(anim_name: str, pose: dict, root_z: float, layer_mode: str) -> bool:
    """Decide whether Root.location should be keyed for a resolved keyframe.

    Upper-body-only layer clips (wave/nod/talk/etc.) at root_z=0 skip Root keying
    so layering them onto `sit_idle` preserves the seated root_z (-0.26) while
    standalone playback stays grounded at rest (0.0). Grounded clips like `cry`
    and `bow` still key their grounded Root offset.
    """
    has_legs = ("Leg.L" in pose) or ("Leg.R" in pose)
    if anim_name == "sit_idle":
        return True
    if layer_mode == "additive" and not has_legs:
        return False
    if anim_name in UPPER_BODY_LAYER_ANIMS and abs(root_z) < 1e-9:
        return False
    return True


def _sample_oneshot(
    arm,
    f_start: int,
    f_end: int,
    keyframes: list[tuple[float, dict, float]],
    *,
    anim_name: str = "",
    auto_ground: bool = True,
    has_shoes: bool = True,
    layer_mode: str = "replace",
    secondary_lag: bool = True,
    alive_drift: bool = True,
):
    """Stamp a normalized one-shot animation across [f_start, f_end] with
    anticipation -> launch -> hit-stop hold -> overshoot settle (`EASE_POP`).
    """
    span = max(1, f_end - f_start)
    style = ONESHOT_STYLE.get(anim_name, {})
    seat_top_z = None

    # 1. Base pose beats from ONESHOT_ANIMS
    base_beats = sorted([(float(t), dict(pose), float(dz)) for t, pose, dz in keyframes], key=lambda x: x[0])

    # 2. Insert EASE_POP overshoot beat on final settle segment (last two beats ending at t=1.0)
    pop_peak = ease_pop(0.417)  # ~1.1102 (+11.02% overshoot)
    beats = list(base_beats)
    if secondary_lag:  # overshoot applied to one-shots
        extra = []
        for i in range(len(beats) - 1):
            t0, p0, dz0 = beats[i]
            t1, p1, dz1 = beats[i + 1]
            if t1 >= 0.999 and (t1 - t0) >= 0.15 and t0 >= 0.45:
                t_over = t0 + (t1 - t0) * 0.417
                p_over = _lerp_pose(p0, p1, pop_peak)
                dz_over = dz0 + (dz1 - dz0) * pop_peak
                extra.append((t_over, p_over, dz_over))
        beats.extend(extra)
        beats.sort(key=lambda x: x[0])

    # 3. Scale keys: anticipation dip (0.92..0.95) -> launch (1.06..1.08) -> follow-through -> EASE_POP overshoot -> 1.0
    scale_keys = list(style.get("scale_keys", [(0.0, 1.0)]))
    if scale_keys and scale_keys[-1][0] < 0.999:
        t_last, s_last = scale_keys[-1]
        t_over_s = t_last + (1.0 - t_last) * 0.417
        s_over = max(0.92, min(1.08, 1.0 + (1.0 - s_last) * pop_peak))
        scale_keys.append((t_over_s, s_over))
    scale_keys.append((1.0, 1.0))
    scale_keys.sort(key=lambda x: x[0])

    # 4. Convert beats to frame numbers and add hit-stop holds (2-4f freeze)
    frame_beats = [(int(round(f_start + t * span)), pose, dz, t) for t, pose, dz in beats]
    frame_beats.sort(key=lambda x: x[0])

    held = list(frame_beats)
    for t_hold, hold_frames in style.get("holds", []):
        target_f = int(round(f_start + t_hold * span))
        # Find matching beat closest to target_f
        match = min(frame_beats, key=lambda b: abs(b[0] - target_f))
        kf = match[0]
        if abs(kf - target_f) > 1:
            continue
        next_fs = [b[0] for b in frame_beats if b[0] > kf]
        next_f = min(next_fs) if next_fs else f_end
        hold_end = min(f_end, kf + int(hold_frames))
        if next_fs and hold_end >= next_f:
            hold_end = max(kf, next_f - 1)
        if hold_end > kf:
            # Freeze both pose and scale at the held beat's time during hit-stop.
            held.append((hold_end, dict(match[1]), match[2], match[3]))

    # Deduplicate same-frame keys (keep latest / hold beats)
    by_frame: dict[int, tuple[int, dict, float, float]] = {}
    for item in held:
        by_frame[item[0]] = item
    ordered = [by_frame[k] for k in sorted(by_frame.keys())]

    resolved = []
    for kf, pose, dz, t_norm in ordered:
        root_z = _compute_root_z(pose, dz, auto_ground, has_shoes, seat_top_z)
        s_val = _interp_scale_keys(scale_keys, t_norm)
        resolved.append((kf, pose, root_z, s_val))

    if alive_drift and style.get("alive_drift", True):
        resolved = _insert_alive_hold_drift(resolved)

    lag_map = _compute_head_lag_frames(resolved, f_end) if style.get("secondary_lag", secondary_lag) else {}

    # Preserve all explicit scale keyframes (anticipation dip, launch, follow-through, overshoot)
    # Emit scale keys after pose keys so exact scale values win at colliding frames.
    frame_list = set()
    for kf, _pose, _rz, _sc in resolved:
        frame_list.add(kf)
        if kf in lag_map:
            frame_list.add(lag_map[kf])
    base_snap = _snapshot_base_pose(arm, frame_list) if layer_mode == "additive" else None

    for kf, pose, root_z, s_val in resolved:
        head_fr = lag_map.get(kf)
        if layer_mode == "additive" and base_snap is not None:
            base_pose = base_snap.get(kf, {})
            add_pose = {
                bn: (
                    base_pose.get(bn, (0.0, 0.0, 0.0))[0] + pose[bn][0],
                    base_pose.get(bn, (0.0, 0.0, 0.0))[1] + pose[bn][1],
                    base_pose.get(bn, (0.0, 0.0, 0.0))[2] + pose[bn][2],
                )
                for bn in pose
            }
            _apply_frame(arm, add_pose, kf, z_offset=(root_z if _should_key_root(anim_name, pose, root_z, layer_mode) else None), scale_z=s_val, layer_mode="replace", head_frame=head_fr)
        else:
            _apply_frame(arm, pose, kf, z_offset=(root_z if _should_key_root(anim_name, pose, root_z, layer_mode) else None), scale_z=s_val, layer_mode="replace", head_frame=head_fr)

    for t_s, s_val in scale_keys:
        _key_torso_scale(arm, s_val, int(round(f_start + t_s * span)))


def _compute_head_lag_frames(
    resolved: list[tuple[int, dict, float, float | None]],
    f_end: int,
) -> dict[int, int]:
    """Secondary Head Lag (+2f): when Torso delta between consecutive keys > 6°, offset Head key by +2f."""
    lag_map: dict[int, int] = {}
    for i in range(1, len(resolved)):
        kf, pose, _rz, _sc = resolved[i]
        prev_pose = resolved[i - 1][1]
        if "Head" not in pose:
            continue
        t_prev = prev_pose.get("Torso", (0.0, 0.0, 0.0))
        t_curr = pose.get("Torso", (0.0, 0.0, 0.0))
        delta = max(abs(t_curr[k] - t_prev[k]) for k in range(3))
        if delta > 6.0:
            lag_map[kf] = min(f_end, kf + 2)
    return lag_map


def _insert_alive_hold_drift(
    resolved: list[tuple[int, dict, float, float | None]],
) -> list[tuple[int, dict, float, float | None]]:
    """On holds > 20f, insert gentle sinusoidal ±1.2° Torso pitch + ±0.02u breath drift."""
    if len(resolved) < 2:
        return resolved
    out = list(resolved)
    inserts = []
    for i in range(len(resolved) - 1):
        f0, p0, rz0, sc0 = resolved[i]
        f1, p1, rz1, sc1 = resolved[i + 1]
        gap = f1 - f0
        if gap <= 20:
            continue
        # Only apply alive hold drift to genuine holds (not fast transitions)
        delta_max = 0.0
        for bn in set(p0.keys()) | set(p1.keys()):
            v0 = p0.get(bn, (0.0, 0.0, 0.0))
            v1 = p1.get(bn, (0.0, 0.0, 0.0))
            delta_max = max(delta_max, max(abs(v0[k] - v1[k]) for k in range(3)))
        if delta_max > 4.0:
            continue
        f_a = f0 + gap // 3
        f_b = f0 + (2 * gap) // 3
        if not (f0 < f_a < f_b < f1):
            continue
        u_a = (f_a - f0) / float(gap)
        u_b = (f_b - f0) / float(gap)
        pose_a = _lerp_pose(p0, p1, u_a)
        pose_b = _lerp_pose(p0, p1, u_b)
        has_torso = ("Torso" in p0) or ("Torso" in p1)
        if has_torso:
            ta = pose_a.get("Torso", (0.0, 0.0, 0.0))
            tb = pose_b.get("Torso", (0.0, 0.0, 0.0))
            pose_a["Torso"] = (ta[0] + 1.2, ta[1], ta[2])
            pose_b["Torso"] = (tb[0] - 1.2, tb[1], tb[2])
        rz_a = rz0 + (rz1 - rz0) * u_a + 0.02
        rz_b = rz0 + (rz1 - rz0) * u_b - 0.02
        sc_a = (sc0 + (sc1 - sc0) * u_a) if (sc0 is not None and sc1 is not None) else sc0
        sc_b = (sc0 + (sc1 - sc0) * u_b) if (sc0 is not None and sc1 is not None) else sc0
        inserts.append((f_a, pose_a, round(rz_a, 4), sc_a))
        inserts.append((f_b, pose_b, round(rz_b, 4), sc_b))
    if inserts:
        out.extend(inserts)
        out.sort(key=lambda item: item[0])
    return out


def apply_animation(
    arm,
    anim_name: str,
    f_start: int,
    f_end: int,
    speed: float = 1.0,
    layer_mode: str = "replace",
    auto_ground: bool = True,
    has_shoes: bool = True,
) -> bool:
    """Apply a named standardized animation clip to `arm` across [f_start, f_end].

    - Selective bone keying: only bones present in each pose dict are keyed.
    - `layer_mode`: `"replace"` (selective) or `"additive"` (delta on top of existing keys).
    - `auto_ground=True`: computes exact `solve_ground_root_z(...)` with `seat_top_z=1.25`
      for `sit_idle` and explicit `air_lift` for flight clips (`jump_joy`, `shock_jump`,
      `knockback`) and `run` passing frames.
    """
    if anim_name in LOOP_ANIMS:
        period, kfs = LOOP_ANIMS[anim_name]
        _sample_cycle(
            arm,
            f_start,
            f_end,
            max(4, int(round(period / max(0.25, speed)))),
            kfs,
            anim_name=anim_name,
            auto_ground=auto_ground,
            has_shoes=has_shoes,
            layer_mode=layer_mode,
        )
        return True
    if anim_name in ONESHOT_ANIMS:
        _sample_oneshot(
            arm,
            f_start,
            f_end,
            ONESHOT_ANIMS[anim_name],
            anim_name=anim_name,
            auto_ground=auto_ground,
            has_shoes=has_shoes,
            layer_mode=layer_mode,
        )
        return True
    return False


# ---------------------------------------------------------------------------
# Audio-Driven RMS Lip-Sync & Layered Face Timeline v2 (WP2 FaceKey compatible)
# ---------------------------------------------------------------------------

EYE_STATES = (
    "open", "half_lid", "narrow_fierce", "wide_shock", "closed_happy",
    "closed_wince", "blink", "side_smug", "ko_cross", "glow_power",
)
BROW_STATES = (
    "relaxed", "determined", "angry", "worried", "raised_shock", "smirk_asym", "none",
)
MOUTH_STATES = (
    "neutral_line", "smile_curve", "smirk_asym", "grin_open", "shout_wide",
    "frown_curve", "grit_teeth", "shock_o", "talk_small", "talk_mid", "talk_open",
)
FX_FLAGS = ("dread_shadow", "blush", "bandage", "tears_well", "tears_stream", "sweat_drop")

BLINK_SUPPRESSED_EYES = frozenset({
    "closed_happy", "closed_wince", "ko_cross", "wide_shock", "blink",
})

FACE_PRESETS: dict[str, tuple[str, str, str, tuple[str, ...]]] = {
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
    # Legacy 15-expression compatibility aliases:
    "blink":      ("blink",         "relaxed",      "neutral_line", ()),
    "talk_a":     ("open",          "relaxed",      "talk_small",   ()),
    "talk_b":     ("open",          "relaxed",      "talk_open",    ()),
}


def resolve_face_preset(preset: str, bandage: bool = False) -> tuple[str, str, str, tuple[str, ...]]:
    """Resolve a face preset into WP2 FaceKey `(eyes, brows, mouth, fx_tuple)`."""
    eyes, brows, mouth, fx = FACE_PRESETS.get(preset, FACE_PRESETS["neutral"])
    fx_set = set(fx)
    if bandage:
        fx_set.add("bandage")
    return (eyes, brows, mouth, tuple(sorted(fx_set)))


def compute_rms_visemes(
    wav_path: str | pathlib.Path,
    fps: int,
    f_start: int,
    f_end: int,
    min_hold: int = 2,
) -> dict[int, str]:
    """Read 48kHz mono PCM16 WAV (stdlib wave + array, zero extra deps) and return
    `{frame: 'none'|'talk_small'|'talk_mid'|'talk_open'}`.

    Thresholds: < -34 dBFS -> 'none'; -34..-22 -> 'talk_small'; -22..-12 -> 'talk_mid'; >= -12 -> 'talk_open'.
    Applies minimum `min_hold=2` frame hysteresis to eliminate 1-frame chatter.
    """
    frames = list(range(int(f_start), int(f_end) + 1))
    if not frames:
        return {}
    fps_safe = max(1, int(fps))
    path = pathlib.Path(wav_path)
    if not path.exists():
        return {f: "none" for f in frames}

    try:
        with wave.open(str(path), "rb") as wf:
            nch = max(1, wf.getnchannels())
            sw = wf.getsampwidth()
            sr = max(1, wf.getframerate())
            nframes = wf.getnframes()
            raw = wf.readframes(nframes)
    except Exception:
        return {f: "none" for f in frames}

    if not raw:
        return {f: "none" for f in frames}

    # Decode samples to normalized mono floats in [-1, 1]
    if sw == 2:
        arr = array.array("h")
        arr.frombytes(raw)
        if sys.byteorder != "little":
            arr.byteswap()
        full_scale = 32768.0
        if nch == 1:
            mono = [s / full_scale for s in arr]
        else:
            mono = [
                sum(arr[i + c] for c in range(nch)) / (nch * full_scale)
                for i in range(0, len(arr) - nch + 1, nch)
            ]
    elif sw == 1:
        if nch == 1:
            mono = [(b - 128) / 128.0 for b in raw]
        else:
            mono = [
                (sum(raw[i + c] for c in range(nch)) / nch - 128) / 128.0
                for i in range(0, len(raw) - nch + 1, nch)
            ]
    elif sw == 4:
        arr = array.array("i")
        arr.frombytes(raw)
        if sys.byteorder != "little":
            arr.byteswap()
        full_scale = 2147483648.0
        if nch == 1:
            mono = [s / full_scale for s in arr]
        else:
            mono = [
                sum(arr[i + c] for c in range(nch)) / (nch * full_scale)
                for i in range(0, len(arr) - nch + 1, nch)
            ]
    else:
        return {f: "none" for f in frames}

    n_mono = len(mono)
    if n_mono == 0:
        return {f: "none" for f in frames}

    raw_map: dict[int, str] = {}
    for f in frames:
        rel = f - int(f_start)
        i0 = int(round((rel / float(fps_safe)) * sr))
        i1 = int(round(((rel + 1) / float(fps_safe)) * sr))
        if i0 >= n_mono:
            raw_map[f] = "none"
            continue
        i0 = max(0, i0)
        i1 = min(n_mono, max(i0 + 1, i1))
        seg = mono[i0:i1]
        n = len(seg)
        if n == 0:
            raw_map[f] = "none"
            continue
        mean_sq = sum(v * v for v in seg) / n
        rms = math.sqrt(mean_sq)
        if rms <= 1e-9:
            raw_map[f] = "none"
            continue
        dbfs = 20.0 * math.log10(rms)
        if dbfs < -34.0:
            raw_map[f] = "none"
        elif dbfs < -22.0:
            raw_map[f] = "talk_small"
        elif dbfs < -12.0:
            raw_map[f] = "talk_mid"
        else:
            raw_map[f] = "talk_open"

    # Apply minimum-hold hysteresis to eliminate 1-frame chatter.
    mh = max(1, int(min_hold))
    if mh <= 1 or len(frames) == 1:
        return raw_map

    out: dict[int, str] = {}
    current = raw_map[frames[0]]
    pending_state: str | None = None
    pending_frames: list[int] = []

    for f in frames:
        state = raw_map[f]
        if state == current:
            for pf in pending_frames:
                out[pf] = current
            pending_state = None
            pending_frames = []
            out[f] = current
        else:
            if pending_state == state:
                pending_frames.append(f)
            else:
                for pf in pending_frames:
                    out[pf] = current
                pending_state = state
                pending_frames = [f]
            if len(pending_frames) >= mh:
                current = state
                for pf in pending_frames:
                    out[pf] = current
                pending_state = None
                pending_frames = []
    for pf in pending_frames:
        out[pf] = current

    # Clean up any boundary run shorter than mh
    runs: list[list[int]] = []
    for f in frames:
        if runs and out[runs[-1][-1]] == out[f]:
            runs[-1].append(f)
        else:
            runs.append([f])
    if len(runs) >= 2:
        if len(runs[0]) < mh:
            for f in runs[0]:
                out[f] = out[runs[1][0]]
        if len(runs[-1]) < mh:
            for f in runs[-1]:
                out[f] = out[runs[-2][0]]
    return out


def build_face_timeline_v2(
    base_preset: str,
    f_start: int,
    f_end: int,
    talking: bool = False,
    auto_blink: bool = True,
    bandage: bool = False,
    seed: int = 0,
    visemes: dict[int, str] | None = None,
    overrides: list[tuple[int, int, dict]] | None = None,
) -> dict[int, tuple[str, str, str, tuple[str, ...]]]:
    """Return `{frame: (eye_state, brow_state, mouth_state, fx_flags)}` compatible with WP2 `face_compositor.py`.

    - Blink lasts 3 frames every `78 + (seed % 23)` frames; ONLY swaps `eyes='blink'`
      (never wipes brows/mouth/fx).
    - Blink suppressed if `eyes` in `{'closed_happy','closed_wince','ko_cross','wide_shock','blink'}`.
    - Talking ONLY swaps `mouth` (uses audio `visemes` if provided, else 3f/5-phase fallback).
    - `overrides` from `choreography.py` patch exact beat ranges (e.g., victim -> `ko_cross`).
    """
    base_eyes, base_brows, base_mouth, base_fx = resolve_face_preset(base_preset, bandage=bandage)
    blink_period = 78 + (seed % 23)
    blink_offset = 18 + (seed * 13) % 35
    override_list = overrides or []

    tl: dict[int, tuple[str, str, str, tuple[str, ...]]] = {}
    for f in range(int(f_start), int(f_end) + 1):
        rel = f - int(f_start)
        eyes, brows, mouth = base_eyes, base_brows, base_mouth
        fx_set = set(base_fx)

        # 1. Talking ONLY swaps mouth
        if talking:
            if visemes is not None:
                v = visemes.get(f, "none")
                if v in ("talk_small", "talk_mid", "talk_open"):
                    mouth = v
            else:
                phase = (rel // 3) % 5
                if phase in (0, 3):
                    mouth = "talk_small"
                elif phase == 1:
                    mouth = "talk_mid"
                elif phase == 2:
                    mouth = "talk_open"
                # phase 4 keeps base mouth (breath/rest syllable)

        # 2. Apply beat overrides before blink so explicit closed/ko eyes suppress blinks
        for o0, o1, patch in override_list:
            if not isinstance(patch, dict):
                continue
            if o0 <= f <= o1:
                if "preset" in patch:
                    pe, pb, pm, pfx = resolve_face_preset(patch["preset"], bandage=False)
                    eyes, brows, mouth = pe, pb, pm
                    fx_set = set(pfx)
                if "eyes" in patch and patch["eyes"] is not None:
                    eyes = patch["eyes"]
                if "brows" in patch and patch["brows"] is not None:
                    brows = patch["brows"]
                if "mouth" in patch and patch["mouth"] is not None:
                    mouth = patch["mouth"]
                if "fx_set" in patch and patch["fx_set"] is not None:
                    fx_set = set(patch["fx_set"])
                if "fx_add" in patch and patch["fx_add"] is not None:
                    add_val = patch["fx_add"]
                    if isinstance(add_val, str):
                        fx_set.add(add_val)
                    else:
                        fx_set.update(add_val)
                if "fx" in patch and patch["fx"] is not None:
                    fval = patch["fx"]
                    if isinstance(fval, str):
                        fx_set.add(fval)
                    else:
                        fx_set.update(fval)
                if "fx_remove" in patch and patch["fx_remove"] is not None:
                    rem_val = patch["fx_remove"]
                    if isinstance(rem_val, str):
                        fx_set.discard(rem_val)
                    else:
                        fx_set.difference_update(rem_val)

        # 3. Natural 3-frame blink every ~2.8s: ONLY swaps eyes
        if auto_blink and ((rel + blink_offset) % blink_period) in (0, 1, 2):
            if eyes not in BLINK_SUPPRESSED_EYES:
                eyes = "blink"

        tl[f] = (eyes, brows, mouth, tuple(sorted(fx_set)))
    return tl


def build_face_timeline(
    base_expr: str,
    f_start: int,
    f_end: int,
    talking: bool = False,
    auto_blink: bool = True,
    seed: int = 0,
) -> dict[int, str]:
    """Legacy v1 API: Return `{frame: expr_name}` with natural blinks and lip-sync mouth flaps."""
    tl = {}
    blink_period = 78 + (seed % 23)
    blink_offset = 18 + (seed * 13) % 35
    for f in range(f_start, f_end + 1):
        rel = f - f_start
        if auto_blink and ((rel + blink_offset) % blink_period) in (0, 1, 2):
            tl[f] = "blink"
        elif talking:
            phase = (rel // 3) % 5
            if phase in (0, 3):
                tl[f] = "talk_a"
            elif phase == 1:
                tl[f] = "talk_b"
            else:
                tl[f] = base_expr
        else:
            tl[f] = base_expr
    return tl


# ---------------------------------------------------------------------------
# Standardized Camera Move Presets
# ---------------------------------------------------------------------------

def apply_camera_preset(cam, c0: dict, preset: str, f_start: int, f_end: int, aim_fn):
    """Apply declarative camera movement presets starting from `c0`."""
    pos0 = _make_vec(c0["pos"])
    look0 = _make_vec(c0["look"])
    lens0 = float(c0.get("lens", 45.0))
    fstop0 = c0.get("fstop", 2.4)
    fwd = (look0 - pos0).normalized()
    right = fwd.cross(_make_vec((0.0, 0.0, 1.0))).normalized()
    up = right.cross(fwd).normalized()
    dist = (look0 - pos0).length

    if preset == "push_in":
        aim_fn(cam, pos0, look0, lens0, fstop0, f_start)
        aim_fn(cam, pos0 + fwd * (dist * 0.14), look0, lens0 + 3.0, fstop0, f_end)
    elif preset == "pull_out":
        aim_fn(cam, pos0, look0, lens0, fstop0, f_start)
        aim_fn(cam, pos0 - fwd * (dist * 0.18), look0, max(24.0, lens0 - 3.0), fstop0, f_end)
    elif preset == "pan_left":
        aim_fn(cam, pos0, look0, lens0, fstop0, f_start)
        aim_fn(cam, pos0 - right * 2.2, look0 - right * 2.2, lens0, fstop0, f_end)
    elif preset == "pan_right":
        aim_fn(cam, pos0, look0, lens0, fstop0, f_start)
        aim_fn(cam, pos0 + right * 2.2, look0 + right * 2.2, lens0, fstop0, f_end)
    elif preset == "orbit_subtle":
        steps = 5
        for i in range(steps + 1):
            t = i / steps
            ang = math.radians(14.0 * (t - 0.5))
            rel = pos0 - look0
            ca, sa = math.cos(ang), math.sin(ang)
            rpos = look0 + _make_vec((rel[0] * ca - rel[1] * sa, rel[0] * sa + rel[1] * ca, rel[2]))
            aim_fn(cam, rpos, look0, lens0, fstop0, int(round(f_start + t * (f_end - f_start))))
    elif preset == "impact_shake":
        aim_fn(cam, pos0, look0, lens0, fstop0, f_start)
        for idx, (dt, ax, az) in enumerate([
            (0.08, 0.38, 0.28),
            (0.14, -0.32, -0.22),
            (0.20, 0.20, -0.16),
            (0.28, -0.10, 0.08),
            (0.40, 0.0, 0.0),
        ]):
            kf = int(round(f_start + dt * (f_end - f_start)))
            aim_fn(cam, pos0 + right * ax + up * az, look0 + right * (ax * 0.5), lens0 + (2.0 if idx < 2 else 0.0), fstop0, kf)
        aim_fn(cam, pos0, look0, lens0, fstop0, f_end)
    elif preset == "handheld":
        steps = max(4, (f_end - f_start) // 10)
        for i in range(steps + 1):
            t = i / steps
            dx = math.sin(t * math.pi * 2.7) * 0.14
            dz = math.cos(t * math.pi * 1.9) * 0.10
            aim_fn(cam, pos0 + right * dx + up * dz, look0 + right * (dx * 0.4), lens0, fstop0, int(round(f_start + t * (f_end - f_start))))
    else:  # static
        aim_fn(cam, pos0, look0, lens0, fstop0, f_start)
        aim_fn(cam, pos0, look0, lens0, fstop0, f_end)
