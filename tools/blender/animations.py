#!/usr/bin/env python3
"""Standardized procedural animation & camera-motion library for BouxR6 rigs.

Every animation is defined in local Euler degrees on BouxR6 bones
(`Root`, `Torso`, `Head`, `Arm.L`, `Arm.R`, `Leg.L`, `Leg.R`) plus optional
`root_z` (vertical bounce/hop) so it works identically across ALL archetypes
(`guy`, `girl`, `dad`, `mom`, `grandpa`, `grandma`, `kid`, `baby`) and scales.

Usage in episode.json:
  "characters": [
    {"id": "guy", "pos": [-3, -2, 0], "pos_end": [2, -2, 0], "anim": "walk", "face": "smile"},
    {"id": "dad", "pos": [4, -2, 0], "anim": "talk", "talking": true, "face": "smirk"}
  ],
  "cam_move": "push_in"   # static | push_in | pull_out | pan_left | pan_right | impact_shake | handheld | orbit_subtle
"""
import math
import bpy
from mathutils import Euler, Vector

BONE_NAMES = ("Root", "Torso", "Head", "Arm.L", "Arm.R", "Leg.L", "Leg.R")


def _kf_bone(arm, bone_name, deg_xyz, frame, interp="BEZIER"):
    pb = arm.pose.bones.get(bone_name)
    if not pb:
        return
    pb.rotation_mode = "XYZ"
    pb.rotation_euler = Euler(tuple(math.radians(a) for a in deg_xyz), "XYZ")
    pb.keyframe_insert(data_path="rotation_euler", frame=frame)


def _kf_root_z(arm, z_offset, frame):
    pb = arm.pose.bones.get("Root")
    if not pb:
        return
    pb.location = Vector((0.0, z_offset, 0.0))  # Root bone local Y is world +Z
    pb.keyframe_insert(data_path="location", frame=frame)


def _apply_frame(arm, pose_dict, frame, z_offset=0.0):
    for bn in BONE_NAMES:
        _kf_bone(arm, bn, pose_dict.get(bn, (0, 0, 0)), frame)
    _kf_root_z(arm, z_offset, frame)


def _sample_cycle(arm, f_start, f_end, period_frames, keyframes):
    """Stamp a looping keyframe cycle across [f_start, f_end].
    keyframes: list of (phase_0_to_1, pose_dict, z_offset)
    """
    period = max(4, int(period_frames))
    f = f_start
    while f <= f_end + period:
        for phase, pose, dz in keyframes:
            kf = int(round(f + phase * period))
            if f_start <= kf <= f_end:
                _apply_frame(arm, pose, kf, dz)
        f += period
    # Ensure exact start and end frames have keys
    _apply_frame(arm, keyframes[0][1], f_start, keyframes[0][2])


def _sample_oneshot(arm, f_start, f_end, keyframes):
    """Stamp a normalized one-shot animation across [f_start, f_end]."""
    span = max(1, f_end - f_start)
    for t, pose, dz in keyframes:
        kf = int(round(f_start + t * span))
        _apply_frame(arm, pose, kf, dz)


# ---------------------------------------------------------------------------
# 20 Standardized Character Animations
# ---------------------------------------------------------------------------

LOOP_ANIMS = {
    "idle_breathe": (48, [
        (0.00, {"Torso": (0, 0, 0),   "Arm.L": (4, 0, -5),   "Arm.R": (4, 0, 5),    "Head": (0, 0, 0)},   0.00),
        (0.50, {"Torso": (-2, 0, 0),  "Arm.L": (6, 0, -7),   "Arm.R": (6, 0, 7),    "Head": (-2, 0, 2)},  0.04),
        (1.00, {"Torso": (0, 0, 0),   "Arm.L": (4, 0, -5),   "Arm.R": (4, 0, 5),    "Head": (0, 0, 0)},   0.00),
    ]),
    "walk": (24, [
        (0.00, {"Torso": (4, 0, 4),   "Arm.L": (32, 0, -6),  "Arm.R": (-32, 0, 6),  "Leg.L": (-30, 0, 0), "Leg.R": (30, 0, 0)},  0.00),
        (0.25, {"Torso": (2, 0, 0),   "Arm.L": (4, 0, -5),   "Arm.R": (4, 0, 5),    "Leg.L": (0, 0, 0),   "Leg.R": (0, 0, 0)},   0.14),
        (0.50, {"Torso": (4, 0, -4),  "Arm.L": (-32, 0, -6), "Arm.R": (32, 0, 6),   "Leg.L": (30, 0, 0),  "Leg.R": (-30, 0, 0)}, 0.00),
        (0.75, {"Torso": (2, 0, 0),   "Arm.L": (4, 0, -5),   "Arm.R": (4, 0, 5),    "Leg.L": (0, 0, 0),   "Leg.R": (0, 0, 0)},   0.14),
    ]),
    "run": (16, [
        (0.00, {"Torso": (16, 0, 8),  "Head": (-10, 0, 0),   "Arm.L": (62, 0, -8),  "Arm.R": (-62, 0, 8), "Leg.L": (-52, 0, 0), "Leg.R": (52, 0, 0)},  0.00),
        (0.25, {"Torso": (12, 0, 0),  "Head": (-8, 0, 0),    "Arm.L": (8, 0, -8),   "Arm.R": (8, 0, 8),   "Leg.L": (-10, 0, 0), "Leg.R": (-10, 0, 0)}, 0.30),
        (0.50, {"Torso": (16, 0, -8), "Head": (-10, 0, 0),   "Arm.L": (-62, 0, -8), "Arm.R": (62, 0, 8),  "Leg.L": (52, 0, 0),  "Leg.R": (-52, 0, 0)}, 0.00),
        (0.75, {"Torso": (12, 0, 0),  "Head": (-8, 0, 0),    "Arm.L": (8, 0, -8),   "Arm.R": (8, 0, 8),   "Leg.L": (-10, 0, 0), "Leg.R": (-10, 0, 0)}, 0.30),
    ]),
    "sneak": (36, [
        (0.00, {"Torso": (22, 0, 6),  "Head": (-18, 0, 12),  "Arm.L": (-36, 0, -14),"Arm.R": (-24, 0, 14),"Leg.L": (-26, 0, 0), "Leg.R": (22, 0, 0)},  -0.18),
        (0.50, {"Torso": (22, 0, -6), "Head": (-18, 0, -12), "Arm.L": (-24, 0, -14),"Arm.R": (-36, 0, 14),"Leg.L": (22, 0, 0),  "Leg.R": (-26, 0, 0)}, -0.18),
    ]),
    "talk": (30, [
        (0.00, {"Torso": (2, 0, 2),   "Head": (-3, 0, 4),    "Arm.L": (-24, 0, 4),   "Arm.R": (-34, 0, -4)},  0.00),
        (0.35, {"Torso": (4, 0, -2),  "Head": (5, 0, -4),    "Arm.L": (-38, 0, 6),   "Arm.R": (-18, 0, -4)},  0.04),
        (0.70, {"Torso": (0, 0, 3),   "Head": (-2, 0, 3),    "Arm.L": (-18, 0, 4),   "Arm.R": (-40, 0, -6)},  0.02),
    ]),
    "talk_excited": (20, [
        (0.00, {"Torso": (5, 0, 4),   "Head": (-5, 0, 5),    "Arm.L": (-42, 0, 6),   "Arm.R": (-32, 0, -6)},  0.00),
        (0.50, {"Torso": (-2, 0, -4), "Head": (5, 0, -5),    "Arm.L": (-32, 0, 6),   "Arm.R": (-48, 0, -8)},  0.12),
    ]),
    "argue": (18, [
        (0.00, {"Torso": (14, 0, -8), "Head": (6, 0, -6),    "Arm.L": (12, 0, -8),   "Arm.R": (-88, 0, -6)},  0.00),
        (0.50, {"Torso": (10, 0, 4),  "Head": (-4, 0, 8),    "Arm.L": (-28, 0, -10), "Arm.R": (-72, 0, -10)}, 0.08),
    ]),
    "wave": (18, [
        (0.00, {"Torso": (0, 0, -3),  "Head": (0, -5, 4),    "Arm.L": (6, 0, -4),    "Arm.R": (-148, 0, -16)}, 0.00),
        (0.50, {"Torso": (0, 0, 3),   "Head": (0, 5, -4),    "Arm.L": (6, 0, -4),    "Arm.R": (-148, 0, -38)}, 0.06),
    ]),
    "laugh": (14, [
        (0.00, {"Torso": (-8, 0, 0),  "Head": (-12, 0, 4),   "Arm.L": (-24, 0, -8),  "Arm.R": (-24, 0, 8)},   0.00),
        (0.50, {"Torso": (-14, 0, 0), "Head": (-18, 0, -4),  "Arm.L": (-32, 0, -12), "Arm.R": (-32, 0, 12)},  0.14),
    ]),
    "cry": (22, [
        (0.00, {"Torso": (16, 0, -2), "Head": (18, -4, 0),   "Arm.L": (-108, 0, 18), "Arm.R": (-108, 0, -18)}, -0.05),
        (0.50, {"Torso": (20, 0, 2),  "Head": (24, 4, 0),    "Arm.L": (-118, 0, 22), "Arm.R": (-118, 0, -22)}, -0.10),
    ]),
    "nod": (20, [
        (0.00, {"Head": (-6, 0, 0),   "Arm.L": (5, 0, -4),   "Arm.R": (5, 0, 4)},    0.00),
        (0.45, {"Head": (18, 0, 0),   "Arm.L": (5, 0, -4),   "Arm.R": (5, 0, 4)},    -0.03),
    ]),
    "shake_head": (20, [
        (0.00, {"Head": (0, 0, -18),  "Arm.L": (6, 0, -4),   "Arm.R": (6, 0, 4)},    0.00),
        (0.50, {"Head": (0, 0, 18),   "Arm.L": (6, 0, -4),   "Arm.R": (6, 0, 4)},    0.00),
    ]),
    "sit_idle": (48, [
        (0.00, {"Torso": (-2, 0, 0),  "Head": (0, 0, 2),     "Arm.L": (-30, 0, 6),   "Arm.R": (-30, 0, -6), "Leg.L": (-86, 0, 0), "Leg.R": (-86, 0, 0)}, -0.75),
        (0.50, {"Torso": (-5, 0, 0),  "Head": (-3, 0, -4),   "Arm.L": (-34, 0, 8),   "Arm.R": (-34, 0, -8), "Leg.L": (-86, 0, 0), "Leg.R": (-86, 0, 0)}, -0.72),
    ]),
}

ONESHOT_ANIMS = {
    "jump_joy": [
        (0.00, {"Torso": (4, 0, 0),   "Arm.L": (8, 0, -6),    "Arm.R": (8, 0, 6)},                                              0.00),
        (0.20, {"Torso": (16, 0, 0),  "Arm.L": (24, 0, -12),  "Arm.R": (24, 0, 12),  "Leg.L": (-18, 0, 0), "Leg.R": (-18, 0, 0)}, -0.22),
        (0.50, {"Torso": (-8, 0, 0),  "Head": (-10, 0, 0),    "Arm.L": (-155, 0, -24),"Arm.R": (-155, 0, 24),"Leg.L": (18, 0, 0), "Leg.R": (18, 0, 0)}, 1.15),
        (0.80, {"Torso": (10, 0, 0),  "Arm.L": (-45, 0, -16), "Arm.R": (-45, 0, 16)},                                           -0.12),
        (1.00, {"Torso": (0, 0, 0),   "Arm.L": (5, 0, -6),    "Arm.R": (5, 0, 6)},                                              0.00),
    ],
    "shock_jump": [
        (0.00, {"Arm.L": (5, 0, -6),  "Arm.R": (5, 0, 6)},                                                                      0.00),
        (0.18, {"Torso": (-16, 0, 0), "Head": (-14, 0, 0),    "Arm.L": (-135, 0, -34),"Arm.R": (-135, 0, 34),"Leg.L": (22, 0, 0), "Leg.R": (22, 0, 0)}, 0.85),
        (0.45, {"Torso": (-12, 0, 0), "Head": (-8, 0, 0),     "Arm.L": (-75, 0, -28), "Arm.R": (-75, 0, 28)},                   0.00),
        (1.00, {"Torso": (-10, 0, 0), "Head": (-6, 0, 0),     "Arm.L": (-65, 0, -26), "Arm.R": (-65, 0, 26)},                   0.00),
    ],
    "punch": [
        (0.00, {"Torso": (4, 0, 0),   "Arm.L": (-20, 0, -12), "Arm.R": (-20, 0, 12)},                                           0.00),
        (0.25, {"Torso": (-8, 0, 28), "Arm.L": (-50, 0, -16), "Arm.R": (45, 0, 18),  "Leg.L": (-16, 0, 0), "Leg.R": (16, 0, 0)}, -0.10),
        (0.42, {"Torso": (16, 0, -32),"Head": (-6, 0, 24),    "Arm.L": (42, 0, -22), "Arm.R": (-96, 0, 6), "Leg.L": (20, 0, 0), "Leg.R": (-20, 0, 0)}, 0.08),
        (0.75, {"Torso": (12, 0, -24),"Head": (-4, 0, 18),    "Arm.L": (32, 0, -18), "Arm.R": (-88, 0, 8)},                     0.04),
        (1.00, {"Torso": (4, 0, -6),  "Arm.L": (10, 0, -10),  "Arm.R": (-28, 0, 12)},                                           0.00),
    ],
    "knockback": [
        (0.00, {"Torso": (0, 0, 0),   "Arm.L": (6, 0, -6),    "Arm.R": (6, 0, 6)},                                              0.00),
        (0.20, {"Torso": (-34, 0, 8), "Head": (-26, 0, 0),    "Arm.L": (-80, 0, -45), "Arm.R": (-70, 0, 45), "Leg.L": (-32, 0, 0), "Leg.R": (-16, 0, 0)}, 0.55),
        (0.65, {"Torso": (-24, 0, 4), "Head": (-16, 0, 0),    "Arm.L": (-45, 0, -32), "Arm.R": (-45, 0, 32)},                   0.00),
        (1.00, {"Torso": (-12, 0, 0), "Head": (-8, 0, 0),     "Arm.L": (-20, 0, -18), "Arm.R": (-20, 0, 18)},                   0.00),
    ],
    "point_dramatic": [
        (0.00, {"Torso": (0, 0, 0),   "Arm.L": (6, 0, -8),    "Arm.R": (6, 0, 8)},                                              0.00),
        (0.22, {"Torso": (12, 0, -18),"Head": (-4, 0, 14),    "Arm.L": (18, 0, -14), "Arm.R": (-94, 0, 6)},                     0.06),
        (1.00, {"Torso": (10, 0, -16),"Head": (-4, 0, 12),    "Arm.L": (16, 0, -14), "Arm.R": (-90, 0, 6)},                     0.04),
    ],
    "power_up": [
        (0.00, {"Torso": (10, 0, 0),  "Head": (12, 0, 0),     "Arm.L": (-24, 0, -14), "Arm.R": (-24, 0, 14)},                   -0.12),
        (0.35, {"Torso": (16, 0, 0),  "Head": (18, 0, 0),     "Arm.L": (-36, 0, -24), "Arm.R": (-36, 0, 24)},                   -0.22),
        (0.55, {"Torso": (-16, 0, 0), "Head": (-24, 0, 0),    "Arm.L": (34, 0, -34),  "Arm.R": (34, 0, 34)},                    0.18),
        (1.00, {"Torso": (-12, 0, 0), "Head": (-18, 0, 0),    "Arm.L": (28, 0, -30),  "Arm.R": (28, 0, 30)},                    0.12),
    ],
    "bow": [
        (0.00, {"Torso": (0, 0, 0),   "Head": (0, 0, 0),      "Arm.L": (4, 0, -4),    "Arm.R": (4, 0, 4)},                      0.00),
        (0.35, {"Torso": (46, 0, 0),  "Head": (16, 0, 0),     "Arm.L": (-16, 0, -4),  "Arm.R": (-16, 0, 4)},                    -0.15),
        (0.70, {"Torso": (46, 0, 0),  "Head": (16, 0, 0),     "Arm.L": (-16, 0, -4),  "Arm.R": (-16, 0, 4)},                    -0.15),
        (1.00, {"Torso": (0, 0, 0),   "Head": (0, 0, 0),      "Arm.L": (4, 0, -4),    "Arm.R": (4, 0, 4)},                      0.00),
    ],
}

ALL_ANIM_NAMES = sorted(list(LOOP_ANIMS.keys()) + list(ONESHOT_ANIMS.keys()))


def apply_animation(arm, anim_name: str, f_start: int, f_end: int, speed: float = 1.0) -> bool:
    """Apply a named standardized animation clip to `arm` across [f_start, f_end]."""
    if anim_name in LOOP_ANIMS:
        period, kfs = LOOP_ANIMS[anim_name]
        _sample_cycle(arm, f_start, f_end, max(4, int(round(period / max(0.25, speed)))), kfs)
        return True
    if anim_name in ONESHOT_ANIMS:
        _sample_oneshot(arm, f_start, f_end, ONESHOT_ANIMS[anim_name])
        return True
    return False


# ---------------------------------------------------------------------------
# Face Performance Timeline (Auto-Blink + Lip-Sync via frame_change_pre)
# ---------------------------------------------------------------------------

def build_face_timeline(base_expr: str, f_start: int, f_end: int, talking: bool = False, auto_blink: bool = True, seed: int = 0) -> dict:
    """Return {frame: expr_name} with natural blinks and lip-sync mouth flaps."""
    tl = {}
    blink_period = 78 + (seed % 23)
    blink_offset = 18 + (seed * 13) % 35
    for f in range(f_start, f_end + 1):
        rel = f - f_start
        # Natural 3-frame blink every ~2.8s
        if auto_blink and ((rel + blink_offset) % blink_period) in (0, 1, 2):
            tl[f] = "blink"
        elif talking:
            # Crisp anime lip-sync cadence (3-frame mouth shapes)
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
    pos0 = Vector(c0["pos"])
    look0 = Vector(c0["look"])
    lens0 = float(c0.get("lens", 45.0))
    fstop0 = c0.get("fstop", 2.4)
    fwd = (look0 - pos0).normalized()
    right = fwd.cross(Vector((0, 0, 1))).normalized()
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
            rpos = look0 + Vector((rel.x * ca - rel.y * sa, rel.x * sa + rel.y * ca, rel.z))
            aim_fn(cam, rpos, look0, lens0, fstop0, int(round(f_start + t * (f_end - f_start))))
    elif preset == "impact_shake":
        aim_fn(cam, pos0, look0, lens0, fstop0, f_start)
        for idx, (dt, ax, az) in enumerate([(0.08, 0.38, 0.28), (0.14, -0.32, -0.22), (0.20, 0.20, -0.16), (0.28, -0.10, 0.08), (0.40, 0.0, 0.0)]):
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
