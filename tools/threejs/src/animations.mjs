// Exact v2 Animation & Face Timeline Engine (ported from tools/blender/animations.py)
import * as THREE from "three";

export const BONE_NAMES = ["Root", "Torso", "Head", "Arm.L", "Arm.R", "Leg.L", "Leg.R"];

// ---------------------------------------------------------------------------
// Easing helpers (exact cubic-bezier matching animations.py / overlays.py)
// ---------------------------------------------------------------------------
export function cubicBezierEase(u, x1 = 0.2, y1 = 1.6, x2 = 0.4, y2 = 1.0) {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  const bx = (t) => 3 * (1 - t) ** 2 * t * x1 + 3 * (1 - t) * t ** 2 * x2 + t ** 3;
  const by = (t) => 3 * (1 - t) ** 2 * t * y1 + 3 * (1 - t) * t ** 2 * y2 + t ** 3;
  let lo = 0, hi = 1;
  for (let i = 0; i < 32; i++) {
    const mid = 0.5 * (lo + hi);
    if (bx(mid) < u) lo = mid;
    else hi = mid;
  }
  return by(0.5 * (lo + hi));
}

export const easePop = (u) => cubicBezierEase(u, 0.2, 1.6, 0.4, 1.0);
export const easeSettle = (u) => cubicBezierEase(u, 0.2, 0.8, 0.3, 1.0);
export const easeLaunch = (u) => cubicBezierEase(u, 0.15, 0.85, 0.25, 1.0);
export const easeCounter = (u) => cubicBezierEase(u, 0.2, 1.8, 0.4, 1.0);

export function springOffset(start, peak, end, u) {
  u = Math.max(0, Math.min(1, u));
  const e = easePop(u);
  if (e <= 1.0) return start + (end - start) * e;
  return end + (peak - end) * ((e - 1.0) / 0.1102);
}

export function stepsEase(n, u) {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  return Math.floor(u * n + 1e-9) / n;
}

// ---------------------------------------------------------------------------
// Grounding solver (exact port of solve_ground_root_z)
// ---------------------------------------------------------------------------
function rotMatrixXyz(degXyz) {
  const rx = (degXyz[0] * Math.PI) / 180;
  const ry = (degXyz[1] * Math.PI) / 180;
  const rz = (degXyz[2] * Math.PI) / 180;
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);
  return [
    [cy * cz, cz * sx * sy - cx * sz, cx * cz * sy + sx * sz],
    [cy * sz, cx * cz + sx * sy * sz, cx * sy * sz - cz * sx],
    [-sy,     cy * sx,                cx * cy],
  ];
}

export function solveGroundRootZ(poseDict, opts = {}) {
  const hipHeight = opts.hip_height ?? 2.00;
  const legLen = opts.leg_len ?? 2.00;
  const legHalfW = opts.leg_half_w ?? 0.49;
  const legHalfD = opts.leg_half_d ?? 0.49;
  const hasShoes = opts.has_shoes ?? true;
  const shoeToeExtend = hasShoes ? (opts.shoe_toe_extend ?? 0.14) : 0.0;
  const shoeHeight = opts.shoe_height ?? 0.36;
  const seatTopZ = opts.seat_top_z ?? null;
  const airLift = opts.air_lift ?? 0.0;

  const pts = [];
  for (const x of [-legHalfW, legHalfW]) {
    for (const y of [-legHalfD, legHalfD]) {
      for (const z of [0.0, -legLen]) {
        pts.push([x, y, z]);
      }
    }
  }
  if (shoeToeExtend > 0) {
    for (const x of [-legHalfW, legHalfW]) {
      for (const z of [-(legLen - shoeHeight), -legLen]) {
        pts.push([x, -(legHalfD + shoeToeExtend), z]);
      }
    }
  }

  let lowest = Infinity;
  for (const leg of ["Leg.L", "Leg.R"]) {
    const R = rotMatrixXyz(poseDict[leg] || [0, 0, 0]);
    for (const p of pts) {
      const pl = [p[0], -p[2], p[1]];
      const prY = R[1][0] * pl[0] + R[1][1] * pl[1] + R[1][2] * pl[2];
      const wz = hipHeight - prY;
      if (wz < lowest) lowest = wz;
    }
  }
  const targetZ = seatTopZ !== null ? seatTopZ : 0.0;
  return Math.round((targetZ - lowest + airLift) * 10000) / 10000;
}

// ---------------------------------------------------------------------------
// Static Pose Presets (23: 13 base + 10 carry/action v2.5 poses)
// ---------------------------------------------------------------------------
export const POSE_PRESETS = {
  relaxed:    { "Arm.L": [2, 0, 0],     "Arm.R": [2, 0, 0],     Head: [0, 0, 0] },
  idle:       { Torso: [-2, 0, 0],      "Arm.L": [6, 0, -2],    "Arm.R": [-10, 0, 2],  Head: [-2, 8, 2] },
  hero_stand: { Torso: [-3, -8, 0],     "Arm.L": [6, 0, -2],    "Arm.R": [-24, 6, 2],  Head: [-4, 8, 2], "Leg.L": [-8, 0, 0], "Leg.R": [8, 0, 0] },
  walk_a:     { Torso: [5, 6, 0],       Head: [-3, -5, 0],      "Arm.L": [30, 0, 0],   "Arm.R": [-32, 0, 0], "Leg.L": [-28, 0, 0], "Leg.R": [28, 0, 0] },
  walk_b:     { Torso: [5, -6, 0],      Head: [-3, 5, 0],       "Arm.L": [-32, 0, 0],  "Arm.R": [30, 0, 0],  "Leg.L": [28, 0, 0],  "Leg.R": [-28, 0, 0] },
  run_a:      { Torso: [16, 10, 0],     Head: [-12, -8, 0],     "Arm.L": [58, 0, 0],   "Arm.R": [-62, 0, 0], "Leg.L": [-48, 0, 0], "Leg.R": [46, 0, 0] },
  run_b:      { Torso: [16, -10, 0],    Head: [-12, 8, 0],      "Arm.L": [-62, 0, 0],  "Arm.R": [58, 0, 0],  "Leg.L": [46, 0, 0],  "Leg.R": [-48, 0, 0] },
  punch:      { Torso: [12, -32, 0],    Head: [-6, 28, 0],      "Arm.R": [-92, 0, 0],  "Arm.L": [38, 0, -4], "Leg.L": [-22, 0, 0], "Leg.R": [20, 0, 0] },
  recoil:     { Torso: [-22, 6, 0],     Head: [-16, -4, 0],     "Arm.L": [-48, 0, -8], "Arm.R": [-38, 0, 8], "Leg.L": [-18, 0, 0], "Leg.R": [14, 0, 0] },
  kneel:      { Torso: [14, -8, 0],     Head: [-10, 6, 0],      "Arm.L": [-22, 0, -2], "Arm.R": [-14, 0, 2], "Leg.L": [-85, 0, 0], "Leg.R": [72, 0, 0] },
  point:      { Torso: [4, -12, 0],     "Arm.R": [-90, 0, 0],   "Arm.L": [8, 0, 0],    Head: [-4, 10, 0],    "Leg.L": [-6, 0, 0],  "Leg.R": [6, 0, 0] },
  shock:      { Torso: [-8, 0, 0],      Head: [-6, 0, 0],       "Arm.L": [-110, 16, 12], "Arm.R": [-110, -16, -12] },
  crossed:    { "Arm.L": [-55, 42, 32], "Arm.R": [-55, -42, -32] },
  // v2.5 Carry & Action Poses (NEON-002 §4.3 & §6.2)
  carry_cradle_both: { Torso: [8, 0, 0], Head: [-6, -4, 2], "Arm.L": [-62, 26, 18], "Arm.R": [-62, -26, -18] },
  carry_cradle_run_a: { Torso: [8, 0, 0], Head: [-6, -4, 2], "Arm.L": [-62, 26, 18], "Arm.R": [-62, -26, -18], "Leg.L": [-44, 0, 0], "Leg.R": [44, 0, 0] },
  carry_cradle_run_b: { Torso: [10, -4, 0], Head: [-8, 8, 2], "Arm.L": [-68, 22, 16], "Arm.R": [-68, -22, -16], "Leg.L": [44, 0, 0], "Leg.R": [-44, 0, 0] },
  carry_under_arm_R: { Torso: [6, -8, -2], Head: [-4, 6, 0], "Arm.R": [-38, -14, -24], "Arm.L": [28, 0, 4] },
  grab_cup_R: { Torso: [12, -24, 0], Head: [-4, 18, 0], "Arm.R": [-78, -10, 6], "Arm.L": [34, 0, -8] },
  hold_mug_R: { Torso: [4, -6, 0], Head: [-2, 4, 0], "Arm.R": [-66, -10, 6], "Arm.L": [6, 0, -2] },
  push_redirect_R: { Torso: [14, -34, 0], Head: [-6, 26, 0], "Arm.R": [-92, 0, 4], "Arm.L": [36, 0, -6], "Leg.L": [-22, 0, 0], "Leg.R": [20, 0, 0] },
  carried_tuck: { Torso: [-12, 0, 0], Head: [14, -22, 6], "Arm.L": [-78, 24, 18], "Arm.R": [-78, -24, -18], "Leg.L": [-42, 0, -6], "Leg.R": [-28, 0, 6] },
  speedster_crouch_charge: { Torso: [18, 0, 0], Head: [-16, 0, 0], "Arm.L": [-42, 18, 14], "Arm.R": [-48, -18, -14], "Leg.L": [-34, 0, 0], "Leg.R": [28, 0, 0] },
  power_wrist_raise: { Torso: [-4, -14, 0], Head: [4, 14, 0], "Arm.R": [-128, -12, -10], "Arm.L": [8, 0, -4], "Leg.L": [-8, 0, 0], "Leg.R": [8, 0, 0] },
};

// ---------------------------------------------------------------------------
// Loop Animations (13)
// ---------------------------------------------------------------------------
export const LOOP_ANIMS = {
  idle_breathe: [48, [
    [0.00, { Torso: [0, 0, 0],    "Arm.L": [3, 0, -2],  "Arm.R": [3, 0, 2],  Head: [0, 0, 0] },    0.00],
    [0.50, { Torso: [-2, 0, 0],   "Arm.L": [5, 0, -3],  "Arm.R": [5, 0, 3],  Head: [-2, 3, 1] },   0.00],
    [1.00, { Torso: [0, 0, 0],    "Arm.L": [3, 0, -2],  "Arm.R": [3, 0, 2],  Head: [0, 0, 0] },    0.00],
  ]],
  walk: [24, [
    [0.00, { Torso: [6, 8, 2],    Head: [-4, -6, 0],  "Arm.L": [34, 0, -2],  "Arm.R": [-34, 0, 2], "Leg.L": [-32, 0, 0], "Leg.R": [32, 0, 0] },  0.00],
    [0.25, { Torso: [3, 0, 0],    Head: [-2, 0, 0],   "Arm.L": [3, 0, -2],   "Arm.R": [3, 0, 2],   "Leg.L": [0, 0, 0],   "Leg.R": [0, 0, 0] },   0.09],
    [0.50, { Torso: [6, -8, -2],  Head: [-4, 6, 0],   "Arm.L": [-34, 0, -2], "Arm.R": [34, 0, 2],  "Leg.L": [32, 0, 0],  "Leg.R": [-32, 0, 0] }, 0.00],
    [0.75, { Torso: [3, 0, 0],    Head: [-2, 0, 0],   "Arm.L": [3, 0, -2],   "Arm.R": [3, 0, 2],   "Leg.L": [0, 0, 0],   "Leg.R": [0, 0, 0] },   0.09],
  ]],
  run: [16, [
    [0.00, { Torso: [16, 14, 2],  Head: [-12, -10, 0], "Arm.L": [64, 0, -3],  "Arm.R": [-66, 0, 3], "Leg.L": [-52, 0, 0], "Leg.R": [50, 0, 0] },  0.00],
    [0.25, { Torso: [12, 0, 0],   Head: [-8, 0, 0],    "Arm.L": [8, 0, -2],   "Arm.R": [8, 0, 2],   "Leg.L": [-10, 0, 0], "Leg.R": [-10, 0, 0] }, 0.16],
    [0.50, { Torso: [16, -14, -2], Head: [-12, 10, 0], "Arm.L": [-66, 0, -3], "Arm.R": [64, 0, 3],  "Leg.L": [50, 0, 0],  "Leg.R": [-52, 0, 0] }, 0.00],
    [0.75, { Torso: [12, 0, 0],   Head: [-8, 0, 0],    "Arm.L": [8, 0, -2],   "Arm.R": [8, 0, 2],   "Leg.L": [-10, 0, 0], "Leg.R": [-10, 0, 0] }, 0.16],
  ]],
  sneak: [36, [
    [0.00, { Torso: [22, 8, 2],   Head: [-18, 12, 0], "Arm.L": [-34, 0, -4], "Arm.R": [-22, 0, 4], "Leg.L": [-26, 0, 0], "Leg.R": [22, 0, 0] },  0.00],
    [0.50, { Torso: [22, -8, -2], Head: [-18, -12, 0], "Arm.L": [-22, 0, -4], "Arm.R": [-34, 0, 4], "Leg.L": [22, 0, 0],  "Leg.R": [-26, 0, 0] }, 0.00],
  ]],
  talk: [28, [
    [0.00, { Torso: [2, 5, 1],    Head: [-3, 6, 2],   "Arm.L": [-22, 0, 4],  "Arm.R": [-38, 0, -4] }, 0.00],
    [0.35, { Torso: [5, -5, -1],  Head: [4, -6, -2],  "Arm.L": [-40, 0, 6],  "Arm.R": [-18, 0, -2] }, 0.00],
    [0.70, { Torso: [0, 4, 1],    Head: [-2, 5, 2],   "Arm.L": [-16, 0, 2],  "Arm.R": [-42, 0, -6] }, 0.00],
  ]],
  talk_excited: [18, [
    [0.00, { Torso: [5, 7, 2],    Head: [-5, 8, 2],   "Arm.L": [-48, 0, 6],  "Arm.R": [-32, 0, -4] }, 0.00],
    [0.50, { Torso: [-3, -7, -2], Head: [5, -8, -2],  "Arm.L": [-30, 0, 4],  "Arm.R": [-54, 0, -6] }, 0.00],
  ]],
  argue: [18, [
    [0.00, { Torso: [12, -10, -2], Head: [5, 8, 0],   "Arm.L": [10, 0, -3],  "Arm.R": [-88, 0, -4] }, 0.00],
    [0.50, { Torso: [8, 6, 2],     Head: [-4, -6, 0], "Arm.L": [-32, 0, -4], "Arm.R": [-72, 0, -6] }, 0.00],
  ]],
  wave: [16, [
    [0.00, { Torso: [0, 4, 2],    Head: [0, -6, 2],   "Arm.L": [4, 0, -2],   "Arm.R": [-146, 0, -10] }, 0.00],
    [0.50, { Torso: [0, -4, -2],  Head: [0, 6, -2],   "Arm.L": [4, 0, -2],   "Arm.R": [-146, 0, -34] }, 0.00],
  ]],
  laugh: [14, [
    [0.00, { Torso: [-8, 0, 0],   Head: [-12, 4, 2],  "Arm.L": [-24, 0, 4],  "Arm.R": [-24, 0, -4] }, 0.00],
    [0.50, { Torso: [-14, 0, 0],  Head: [-18, -4, -2], "Arm.L": [-34, 0, 6], "Arm.R": [-34, 0, -6] }, 0.00],
  ]],
  cry: [22, [
    [0.00, { Torso: [16, -3, -1], Head: [18, -5, 0],  "Arm.L": [-108, 14, 16], "Arm.R": [-108, -14, -16] }, 0.00],
    [0.50, { Torso: [20, 3, 1],   Head: [24, 5, 0],   "Arm.L": [-118, 16, 20], "Arm.R": [-118, -16, -20] }, 0.00],
  ]],
  nod: [20, [
    [0.00, { Head: [-6, 0, 0],  "Arm.L": [3, 0, -2], "Arm.R": [3, 0, 2] }, 0.00],
    [0.45, { Head: [18, 0, 0],  "Arm.L": [3, 0, -2], "Arm.R": [3, 0, 2] }, 0.00],
  ]],
  shake_head: [20, [
    [0.00, { Head: [0, -22, 0], "Arm.L": [4, 0, -2], "Arm.R": [4, 0, 2] }, 0.00],
    [0.50, { Head: [0, 22, 0],  "Arm.L": [4, 0, -2], "Arm.R": [4, 0, 2] }, 0.00],
  ]],
  sit_idle: [48, [
    [0.00, { Torso: [-2, 0, 0], Head: [0, 0, 2],   "Arm.L": [-28, 0, 4], "Arm.R": [-28, 0, -4], "Leg.L": [-90, 0, 0], "Leg.R": [-90, 0, 0] }, 0.00],
    [0.50, { Torso: [-5, 0, 0], Head: [-3, 3, -2], "Arm.L": [-32, 0, 6], "Arm.R": [-32, 0, -6], "Leg.L": [-90, 0, 0], "Leg.R": [-90, 0, 0] }, 0.00],
  ]],
};

// ---------------------------------------------------------------------------
// One-Shot Animations (7) + Style
// ---------------------------------------------------------------------------
export const ONESHOT_ANIMS = {
  jump_joy: [
    [0.00, { Torso: [4, 0, 0],   "Arm.L": [6, 0, -2],      "Arm.R": [6, 0, 2] },                                           0.00],
    [0.20, { Torso: [16, 0, 0],  "Arm.L": [22, 0, -4],     "Arm.R": [22, 0, 4],     "Leg.L": [-18, 0, 0], "Leg.R": [-18, 0, 0] }, 0.00],
    [0.50, { Torso: [-8, 0, 0],  Head: [-10, 0, 0],      "Arm.L": [-155, 0, -14], "Arm.R": [-155, 0, 14], "Leg.L": [18, 0, 0],  "Leg.R": [18, 0, 0] },  1.15],
    [0.80, { Torso: [10, 0, 0],  "Arm.L": [-42, 0, -6],    "Arm.R": [-42, 0, 6] },                                         0.00],
    [1.00, { Torso: [0, 0, 0],   "Arm.L": [3, 0, -2],      "Arm.R": [3, 0, 2] },                                           0.00],
  ],
  shock_jump: [
    [0.00, { Torso: [2, 0, 0],   "Arm.L": [3, 0, -2],       "Arm.R": [3, 0, 2] },                                           0.00],
    [0.18, { Torso: [-16, 0, 0], Head: [-14, 0, 0],       "Arm.L": [-124, 16, 12], "Arm.R": [-124, -16, -12], "Leg.L": [20, 0, 0], "Leg.R": [20, 0, 0] }, 0.85],
    [0.45, { Torso: [-10, 0, 0], Head: [-8, 0, 0],        "Arm.L": [-95, 14, 10],  "Arm.R": [-95, -14, -10] },            0.00],
    [1.00, { Torso: [-8, 0, 0],  Head: [-6, 0, 0],        "Arm.L": [-86, 12, 8],   "Arm.R": [-86, -12, -8] },             0.00],
  ],
  punch: [
    [0.00, { Torso: [4, 0, 0],    Head: [0, 0, 0],    "Arm.L": [-28, 12, 8],  "Arm.R": [-28, -12, -8] },                                          0.00],
    [0.08, { Torso: [16, 14, 0],  Head: [-8, -8, 0],  "Arm.L": [-34, 14, 10], "Arm.R": [24, 2, 6],    "Leg.L": [-12, 0, 0], "Leg.R": [12, 0, 0] },  -0.08],
    [0.25, { Torso: [-6, 30, 0],  Head: [2, -14, 0],  "Arm.L": [-48, 16, 12], "Arm.R": [38, 0, 4],    "Leg.L": [-16, 0, 0], "Leg.R": [16, 0, 0] },  0.00],
    [0.42, { Torso: [14, -34, 0], Head: [-6, 30, 0],  "Arm.L": [38, 0, -4],   "Arm.R": [-94, 0, 0],   "Leg.L": [-22, 0, 0], "Leg.R": [20, 0, 0] },  0.00],
    [0.75, { Torso: [12, -26, 0], Head: [-4, 22, 0],  "Arm.L": [30, 0, -3],   "Arm.R": [-88, 0, 0] },                                             0.00],
    [1.00, { Torso: [4, -6, 0],   Head: [0, 4, 0],    "Arm.L": [-14, 0, -2],  "Arm.R": [-24, 0, 2] },                                             0.00],
  ],
  knockback: [
    [0.00, { Torso: [0, 0, 0],    "Arm.L": [4, 0, -2],    "Arm.R": [4, 0, 2] },                                              0.00],
    [0.20, { Torso: [-30, 6, 4],  Head: [-22, -4, 0],   "Arm.L": [-66, 0, -14], "Arm.R": [-54, 0, 14], "Leg.L": [-28, 0, 0], "Leg.R": [-14, 0, 0] }, 0.55],
    [0.65, { Torso: [-22, 4, 2],  Head: [-14, 0, 0],    "Arm.L": [-48, 0, -10], "Arm.R": [-40, 0, 10], "Leg.L": [-12, 0, 0], "Leg.R": [-6, 0, 0] },  0.00],
    [1.00, { Torso: [-12, 0, 0],  Head: [-8, 0, 0],     "Arm.L": [-20, 0, -4],  "Arm.R": [-20, 0, 4] },                              0.00],
  ],
  point_dramatic: [
    [0.00, { Torso: [0, 0, 0],    Head: [0, 0, 0],    "Arm.L": [4, 0, -2],    "Arm.R": [4, 0, 2] },    0.00],
    [0.08, { Torso: [14, 10, 0],  Head: [-6, -6, 0],  "Arm.L": [12, 0, -4],   "Arm.R": [18, 0, 4],     "Leg.L": [-12, 0, 0], "Leg.R": [12, 0, 0] }, -0.06],
    [0.22, { Torso: [8, -16, 0],  Head: [-4, 14, 0],  "Arm.L": [10, 0, -3],   "Arm.R": [-92, 0, 0],    "Leg.L": [-10, 0, 0], "Leg.R": [10, 0, 0] }, 0.00],
    [0.75, { Torso: [7, -15, 0],  Head: [-4, 13, 0],  "Arm.L": [8, 0, -2],    "Arm.R": [-90, 0, 0],    "Leg.L": [-8, 0, 0],  "Leg.R": [8, 0, 0] },  0.00],
    [1.00, { Torso: [6, -14, 0],  Head: [-4, 12, 0],  "Arm.L": [8, 0, -2],    "Arm.R": [-90, 0, 0],    "Leg.L": [-6, 0, 0],  "Leg.R": [6, 0, 0] },  0.00],
  ],
  power_up: [
    [0.00, { Torso: [10, 0, 0],  Head: [12, 0, 0],  "Arm.L": [-22, 0, -4],  "Arm.R": [-22, 0, 4],  "Leg.L": [-14, 0, 0], "Leg.R": [14, 0, 0] }, 0.00],
    [0.10, { Torso: [24, 0, 0],  Head: [18, 0, 0],  "Arm.L": [-30, 0, -6],  "Arm.R": [-30, 0, 6],  "Leg.L": [-24, 0, 0], "Leg.R": [24, 0, 0] }, -0.06],
    [0.35, { Torso: [16, 0, 0],  Head: [18, 0, 0],  "Arm.L": [-36, 0, -8],  "Arm.R": [-36, 0, 8],  "Leg.L": [-22, 0, 0], "Leg.R": [22, 0, 0] }, 0.00],
    [0.55, { Torso: [-16, 0, 0], Head: [-22, 0, 0], "Arm.L": [28, 0, -18],  "Arm.R": [28, 0, 18],  "Leg.L": [-8, 0, 0],  "Leg.R": [8, 0, 0] },  0.00],
    [0.72, { Torso: [-14, 0, 0], Head: [-20, 0, 0], "Arm.L": [26, 0, -16],  "Arm.R": [26, 0, 16],  "Leg.L": [-8, 0, 0],  "Leg.R": [8, 0, 0] },  0.00],
    [1.00, { Torso: [-12, 0, 0], Head: [-18, 0, 0], "Arm.L": [24, 0, -14],  "Arm.R": [24, 0, 14],  "Leg.L": [-6, 0, 0],  "Leg.R": [6, 0, 0] },  0.00],
  ],
  bow: [
    [0.00, { Torso: [0, 0, 0],  Head: [0, 0, 0],  "Arm.L": [3, 0, -2],   "Arm.R": [3, 0, 2] },   0.00],
    [0.35, { Torso: [46, 0, 0], Head: [16, 0, 0], "Arm.L": [-14, 0, -2], "Arm.R": [-14, 0, 2] }, 0.00],
    [0.70, { Torso: [46, 0, 0], Head: [16, 0, 0], "Arm.L": [-14, 0, -2], "Arm.R": [-14, 0, 2] }, 0.00],
    [1.00, { Torso: [0, 0, 0],  Head: [0, 0, 0],  "Arm.L": [3, 0, -2],   "Arm.R": [3, 0, 2] },   0.00],
  ],
};

export const ONESHOT_STYLE = {
  jump_joy:       { scale_keys: [[0, 1.0], [0.2, 0.92], [0.5, 1.08], [0.8, 0.93]], holds: [[0.5, 2]], anticipation_frames: 2 },
  shock_jump:     { scale_keys: [[0, 1.0], [0.08, 0.94], [0.18, 1.08], [0.45, 0.97]], holds: [[0.18, 3]], anticipation_frames: 1 },
  punch:          { scale_keys: [[0, 1.0], [0.25, 0.92], [0.42, 1.08], [0.75, 0.96]], holds: [[0.42, 4]], anticipation_frames: 2 },
  knockback:      { scale_keys: [[0, 1.0], [0.08, 0.94], [0.20, 1.08], [0.65, 0.97]], holds: [[0.20, 3]], anticipation_frames: 1 },
  point_dramatic: { scale_keys: [[0, 1.0], [0.10, 0.92], [0.22, 1.08], [0.75, 0.97]], holds: [[0.22, 4]], anticipation_frames: 2 },
  power_up:       { scale_keys: [[0, 1.0], [0.12, 0.94], [0.35, 0.92], [0.55, 1.08], [0.72, 0.95]], holds: [[0.55, 4], [0.35, 3]], anticipation_frames: 2 },
  bow:            { scale_keys: [[0, 1.0], [0.10, 0.95], [0.35, 0.97], [0.70, 0.97], [0.84, 1.08]], holds: [[0.35, 3]], anticipation_frames: 2 },
};

// ---------------------------------------------------------------------------
// v2.5 Face-Swap Snaps (0.25s) + Micro-Head Pop & Hit-Stop Helpers (§6.2)
// ---------------------------------------------------------------------------
export const FACE_SWAP_HOLD_FRAMES = 8; // 0.25s @ 30fps

/**
 * Applies a 3-frame ±4° micro-head pop overshoot on dramatic expression snaps.
 * Does not mutate input poseState.
 */
export function applyFaceSwapSnap(
  poseState,
  frame,
  snapFrame,
  { holdFrames = 3, ampDeg = 4.0 } = {}
) {
  const age = Math.round(Number(frame || 0) - Number(snapFrame || 0));
  if (age < 0 || age >= holdFrames || !poseState) return poseState;
  const u = (age + 0.5) / Math.max(1, holdFrames);
  const pop = easePop(u); // overshoot curve
  // Frame 0: +4° pop, Frame 1: -2.4° recoil, Frame 2: +0.9° settle
  const sign = age % 2 === 0 ? 1 : -1;
  const damp = Math.pow(0.58, age);
  const pitchDelta = sign * ampDeg * damp * pop;
  const rollDelta = -sign * ampDeg * 0.45 * damp;

  const prevPose = poseState.pose || {};
  const prevHead = prevPose.Head || [0, 0, 0];
  return {
    ...poseState,
    pose: {
      ...prevPose,
      Head: [prevHead[0] + pitchDelta, prevHead[1], prevHead[2] + rollDelta],
    },
  };
}

/**
 * Resolves 1-frame crisp expression snap events:
 * snapEvents: Array<{ frame, face, holdFrames? }> (0.25s = 8f hold if no later event overrides)
 */
export function resolveFaceSnapExpr(baseExpr, localFrame, snapEvents = []) {
  const f = Number(localFrame || 0);
  let expr = baseExpr;
  let snapped = false;
  let snapAge = -1;
  for (const ev of snapEvents || []) {
    if (ev && f >= ev.frame) {
      const hold = ev.holdFrames ?? FACE_SWAP_HOLD_FRAMES;
      if (f < ev.frame + hold + 1) {
        expr = ev.face;
        snapped = f === ev.frame;
        snapAge = f - ev.frame;
      } else if (ev.afterFace) {
        expr = ev.afterFace;
      } else {
        expr = ev.face;
      }
    }
  }
  return { expr, snapped, snapAge };
}

/**
 * Hit-stop helper: freezes motion frame at hitFrame for holdFrames (default 2)
 * while camera shake and 15Hz lightning continue ticking.
 */
export function applyHitStop(frame, hitFrame, holdFrames = 2) {
  const f = Math.round(Number(frame || 0));
  const h = Math.round(Number(hitFrame || 0));
  const n = Math.max(1, Math.round(Number(holdFrames || 2)));
  if (f >= h && f < h + n) return h;
  return f;
}

export function isHitStopActive(frame, hitFrame, holdFrames = 2) {
  const f = Math.round(Number(frame || 0));
  const h = Math.round(Number(hitFrame || 0));
  const n = Math.max(1, Math.round(Number(holdFrames || 2)));
  return f >= h && f < h + n;
}

// ---------------------------------------------------------------------------
// Sampling Helpers
// ---------------------------------------------------------------------------
function lerpTuple(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function lerpPose(pa, pb, t) {
  const out = {};
  const keys = new Set([...Object.keys(pa), ...Object.keys(pb)]);
  for (const bn of keys) {
    out[bn] = lerpTuple(pa[bn] || [0, 0, 0], pb[bn] || [0, 0, 0], t);
  }
  return out;
}

function computeRootZ(pose, dz, animName, airLift = dz) {
  const seatTopZ = animName === "sit_idle" ? 1.25 : null;
  return solveGroundRootZ(pose, { seat_top_z: seatTopZ, air_lift: airLift });
}

function interpScaleKeys(scaleKeys, t) {
  if (!scaleKeys || !scaleKeys.length) return 1.0;
  if (t <= scaleKeys[0][0]) return Math.max(0.92, Math.min(1.08, scaleKeys[0][1]));
  if (t >= scaleKeys[scaleKeys.length - 1][0]) return Math.max(0.92, Math.min(1.08, scaleKeys[scaleKeys.length - 1][1]));
  for (let i = 0; i < scaleKeys.length - 1; i++) {
    const [t0, s0] = scaleKeys[i];
    const [t1, s1] = scaleKeys[i + 1];
    if (t0 <= t && t <= t1 && t1 > t0) {
      const u = (t - t0) / (t1 - t0);
      return Math.max(0.92, Math.min(1.08, s0 + (s1 - s0) * u));
    }
  }
  return 1.0;
}

function insertAliveHoldDrift(resolved) {
  if (resolved.length < 2) return resolved;
  const out = [...resolved];
  for (let i = 0; i < resolved.length - 1; i++) {
    const [f0, p0, rz0, sc0] = resolved[i];
    const [f1, p1, rz1, sc1] = resolved[i + 1];
    const gap = f1 - f0;
    if (gap <= 20) continue;
    const keys = new Set([...Object.keys(p0), ...Object.keys(p1)]);
    let deltaMax = 0;
    for (const bn of keys) {
      const v0 = p0[bn] || [0, 0, 0];
      const v1 = p1[bn] || [0, 0, 0];
      deltaMax = Math.max(deltaMax, Math.abs(v0[0] - v1[0]), Math.abs(v0[1] - v1[1]), Math.abs(v0[2] - v1[2]));
    }
    if (deltaMax > 4.0) continue;
    const fa = f0 + Math.floor(gap / 3);
    const fb = f0 + Math.floor((2 * gap) / 3);
    if (!(f0 < fa && fa < fb && fb < f1)) continue;
    const ua = (fa - f0) / gap;
    const ub = (fb - f0) / gap;
    const poseA = lerpPose(p0, p1, ua);
    const poseB = lerpPose(p0, p1, ub);
    if ("Torso" in p0 || "Torso" in p1) {
      const ta = poseA.Torso || [0, 0, 0];
      const tb = poseB.Torso || [0, 0, 0];
      poseA.Torso = [ta[0] + 1.2, ta[1], ta[2]];
      poseB.Torso = [tb[0] - 1.2, tb[1], tb[2]];
    }
    const rzA = rz0 + (rz1 - rz0) * ua + 0.02;
    const rzB = rz0 + (rz1 - rz0) * ub - 0.02;
    out.push([fa, poseA, Math.round(rzA * 10000) / 10000, sc0]);
    out.push([fb, poseB, Math.round(rzB * 10000) / 10000, sc0]);
  }
  out.sort((a, b) => a[0] - b[0]);
  return out;
}

export function sampleLoopKeyframes(animName, fStart, fEnd, speed = 1.0) {
  const entry = LOOP_ANIMS[animName];
  if (!entry) return null;
  const [periodRaw, keyframes] = entry;
  const period = Math.max(4, Math.round(periodRaw / Math.max(0.25, speed)));
  const raw = [];
  let f = fStart;
  while (f <= fEnd + period) {
    for (const [phase, pose, dz] of keyframes) {
      const kf = Math.round(f + phase * period);
      if (kf >= fStart && kf <= fEnd) raw.push([kf, pose, dz]);
    }
    f += period;
  }
  if (!raw.length || Math.min(...raw.map((r) => r[0])) > fStart) {
    raw.push([fStart, keyframes[0][1], keyframes[0][2]]);
  }
  raw.sort((a, b) => a[0] - b[0]);
  const lastKf = raw[raw.length - 1][0];
  if (lastKf < fEnd) {
    const kfs = [...keyframes].sort((a, b) => a[0] - b[0]);
    const cycStart = fStart + Math.floor((fEnd - fStart) / period) * period;
    const phaseAt = (fEnd - cycStart) / period;
    const ext = [...kfs];
    if (ext[0][0] > 0) ext.unshift([ext[0][0] - 1, ext[ext.length - 1][1], ext[ext.length - 1][2]]);
    if (ext[ext.length - 1][0] < 1) ext.push([ext[0][0] + 1, ext[0][1], ext[0][2]]);
    let poseEnd = ext[0][1], dzEnd = ext[0][2];
    for (let i = 0; i < ext.length - 1; i++) {
      const [t0, p0, d0] = ext[i];
      const [t1, p1, d1] = ext[i + 1];
      if (t0 <= phaseAt && phaseAt <= t1) {
        const u = t1 <= t0 ? 0 : (phaseAt - t0) / (t1 - t0);
        poseEnd = lerpPose(p0, p1, u);
        dzEnd = d0 + (d1 - d0) * u;
        break;
      }
    }
    raw.push([fEnd, poseEnd, dzEnd]);
  }
  let resolved = raw.map(([kf, pose, dz]) => [kf, pose, computeRootZ(pose, dz, animName), 1.0]);
  resolved = insertAliveHoldDrift(resolved);
  return resolved;
}

export function sampleOneshotKeyframes(animName, fStart, fEnd) {
  const baseKeyframes = ONESHOT_ANIMS[animName];
  if (!baseKeyframes) return null;
  const span = Math.max(1, fEnd - fStart);
  const style = ONESHOT_STYLE[animName] || {};
  const popPeak = easePop(0.417);
  const beats = baseKeyframes.map(([t, p, dz]) => [t, { ...p }, dz]).sort((a, b) => a[0] - b[0]);

  // EASE_POP overshoot on final settle segment
  const extra = [];
  for (let i = 0; i < beats.length - 1; i++) {
    const [t0, p0, dz0] = beats[i];
    const [t1, p1, dz1] = beats[i + 1];
    if (t1 >= 0.999 && (t1 - t0) >= 0.15 && t0 >= 0.45) {
      const tOver = t0 + (t1 - t0) * 0.417;
      extra.push([tOver, lerpPose(p0, p1, popPeak), dz0 + (dz1 - dz0) * popPeak]);
    }
  }
  beats.push(...extra);
  beats.sort((a, b) => a[0] - b[0]);

  const scaleKeys = (style.scale_keys || [[0, 1.0]]).map(([t, s]) => [t, s]);
  if (scaleKeys.length && scaleKeys[scaleKeys.length - 1][0] < 0.999) {
    const [tLast, sLast] = scaleKeys[scaleKeys.length - 1];
    const tOver = tLast + (1.0 - tLast) * 0.417;
    scaleKeys.push([tOver, Math.max(0.92, Math.min(1.08, 1.0 + (1.0 - sLast) * popPeak))]);
  }
  scaleKeys.push([1.0, 1.0]);
  scaleKeys.sort((a, b) => a[0] - b[0]);

  const frameBeats = beats.map(([t, pose, dz]) => [Math.round(fStart + t * span), pose, dz, t]).sort((a, b) => a[0] - b[0]);
  const held = [...frameBeats];
  for (const [tHold, holdFrames] of style.holds || []) {
    const targetF = Math.round(fStart + tHold * span);
    let match = frameBeats[0];
    for (const b of frameBeats) {
      if (Math.abs(b[0] - targetF) < Math.abs(match[0] - targetF)) match = b;
    }
    const kf = match[0];
    if (Math.abs(kf - targetF) > 1) continue;
    const nextFs = frameBeats.filter((b) => b[0] > kf).map((b) => b[0]);
    const nextF = nextFs.length ? Math.min(...nextFs) : fEnd;
    let holdEnd = Math.min(fEnd, kf + holdFrames);
    if (nextFs.length && holdEnd >= nextF) holdEnd = Math.max(kf, nextF - 1);
    if (holdEnd > kf) held.push([holdEnd, { ...match[1] }, match[2], match[3]]);
  }

  const byFrame = new Map();
  for (const item of held) byFrame.set(item[0], item);
  const ordered = [...byFrame.keys()].sort((a, b) => a - b).map((k) => byFrame.get(k));

  let resolved = ordered.map(([kf, pose, dz, tNorm]) => [
    kf, pose, computeRootZ(pose, dz, animName), interpScaleKeys(scaleKeys, tNorm),
  ]);

  // Insert exact scale keys after poses so they win collisions
  for (const [tS, sVal] of scaleKeys) {
    const fr = Math.round(fStart + tS * span);
    let found = false;
    for (const r of resolved) {
      if (r[0] === fr) { r[3] = Math.max(0.92, Math.min(1.08, sVal)); found = true; break; }
    }
    if (!found) resolved.push([fr, ordered[ordered.length - 1][1], 0.0, Math.max(0.92, Math.min(1.08, sVal))]);
  }
  resolved.sort((a, b) => a[0] - b[0]);
  resolved = insertAliveHoldDrift(resolved);
  return resolved;
}

// ---------------------------------------------------------------------------
// Catmull-Rom clamped interpolation between baked keyframes
// ---------------------------------------------------------------------------
function catmullVal(k0, k1, k2, k3, v0, v1, v2, v3, u) {
  // If either neighbor duplicates v1 (hold) or v0==v1, clamp tangent to 0 on that side
  const m1 = (k1 !== k0 && Math.abs(v1 - v0) > 1e-5) ? (v2 - v0) / Math.max(1e-6, k2 - k0) * (k2 - k1) : 0;
  const m2 = (k3 !== k2 && Math.abs(v3 - v2) > 1e-5) ? (v3 - v1) / Math.max(1e-6, k3 - k1) * (k2 - k1) : 0;
  // Clamp tangents to prevent overshoot on monotonic segments (auto-clamped Bezier feel)
  let t1 = m1, t2 = m2;
  const sec = v2 - v1;
  if (Math.abs(sec) < 1e-6) {
    t1 = 0; t2 = 0;
  } else {
    if (Math.abs(t1) > 2.5 * Math.abs(sec)) t1 = 2.5 * Math.sign(t1) * Math.abs(sec);
    if (Math.abs(t2) > 2.5 * Math.abs(sec)) t2 = 2.5 * Math.sign(t2) * Math.abs(sec);
    if (sec * t1 < 0) t1 = 0;
    if (sec * t2 < 0) t2 = 0;
  }
  const u2 = u * u, u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2;
  const h11 = u3 - u2;
  return h00 * v1 + h10 * t1 + h01 * v2 + h11 * t2;
}

export function sampleKeyframesAt(keyframes, frame) {
  if (!keyframes || !keyframes.length) {
    return { pose: {}, rootZ: 0.0, scaleY: 1.0 };
  }
  if (frame <= keyframes[0][0]) {
    return { pose: keyframes[0][1], rootZ: keyframes[0][2], scaleY: keyframes[0][3] ?? 1.0 };
  }
  const last = keyframes.length - 1;
  if (frame >= keyframes[last][0]) {
    return { pose: keyframes[last][1], rootZ: keyframes[last][2], scaleY: keyframes[last][3] ?? 1.0 };
  }
  let i = 0;
  while (i < last - 1 && keyframes[i + 1][0] <= frame) i++;
  const k0 = keyframes[Math.max(0, i - 1)];
  const k1 = keyframes[i];
  const k2 = keyframes[i + 1];
  const k3 = keyframes[Math.min(last, i + 2)];
  const u = (frame - k1[0]) / Math.max(1e-6, k2[0] - k1[0]);

  // Hold frames: exact freeze if duplicate keyframe timestamps/values
  const rootZ = (k1[0] === k2[0]) ? k1[2] : catmullVal(k0[0], k1[0], k2[0], k3[0], k0[2], k1[2], k2[2], k3[2], u);
  const scaleY = catmullVal(k0[0], k1[0], k2[0], k3[0], k0[3] ?? 1.0, k1[3] ?? 1.0, k2[3] ?? 1.0, k3[3] ?? 1.0, u);

  const pose = {};
  const bones = new Set([...Object.keys(k1[1]), ...Object.keys(k2[1])]);
  for (const bn of bones) {
    const p0 = k0[1][bn] || k1[1][bn] || [0, 0, 0];
    const p1 = k1[1][bn] || [0, 0, 0];
    const p2 = k2[1][bn] || [0, 0, 0];
    const p3 = k3[1][bn] || k2[1][bn] || [0, 0, 0];
    pose[bn] = [
      catmullVal(k0[0], k1[0], k2[0], k3[0], p0[0], p1[0], p2[0], p3[0], u),
      catmullVal(k0[0], k1[0], k2[0], k3[0], p0[1], p1[1], p2[1], p3[1], u),
      catmullVal(k0[0], k1[0], k2[0], k3[0], p0[2], p1[2], p2[2], p3[2], u),
    ];
  }
  return { pose, rootZ, scaleY };
}

// ---------------------------------------------------------------------------
// Apply evaluated pose onto Three.js BouxR6 bone map
// ---------------------------------------------------------------------------
const _euler = new THREE.Euler();
const _deltaQ = new THREE.Quaternion();

export function applyPoseToBones(bones, state, { idleTorsoPitch = 0.0, headScale = 1.0, poseName = null } = {}) {
  const pose = state.pose || {};
  for (const bn of BONE_NAMES) {
    const bone = bones[bn];
    if (!bone) continue;
    let deg = pose[bn] || [0, 0, 0];
    if (bn === "Torso" && idleTorsoPitch && (poseName === "idle" || poseName === "relaxed")) {
      deg = [deg[0] + idleTorsoPitch, deg[1], deg[2]];
    }
    const rx = (deg[0] * Math.PI) / 180;
    const ry = (deg[1] * Math.PI) / 180;
    const rz = (deg[2] * Math.PI) / 180;
    // Blender Euler XYZ == Three.js Euler ZYX
    _euler.set(rx, ry, rz, "ZYX");
    _deltaQ.setFromEuler(_euler);
    bone.quaternion.copy(bone.userData.restQuat).multiply(_deltaQ);
  }
  if (bones.Root) {
    const restY = bones.Root.userData.restPos.y;
    bones.Root.position.set(bones.Root.userData.restPos.x, restY + (state.rootZ || 0.0), bones.Root.userData.restPos.z);
  }
  if (bones.Torso) {
    const s = Math.max(0.92, Math.min(1.08, state.scaleY ?? 1.0));
    const lateral = 1.0 / Math.sqrt(s);
    // Torso local Y is world up in both Blender & glTF/Three (X=right, Y=up, Z=front)
    bones.Torso.scale.set(lateral, s, lateral);
  }
  if (bones.Head) {
    bones.Head.scale.setScalar(headScale || 1.0);
  }
}

// ---------------------------------------------------------------------------
// Face Timeline (blink + talking cadence, matching animations.py)
// ---------------------------------------------------------------------------
const BLINK_SUPPRESSED = new Set(["grin", "cry", "wince", "shocked", "ko"]);

export function faceExprAtFrame(baseExpr, fStart, fEnd, frame, opts = {}) {
  const talking = !!opts.talking;
  const autoBlink = opts.autoBlink ?? true;
  const seed = opts.seed ?? 0;
  const blinkPeriod = 78 + (seed % 23);
  const blinkOffset = 18 + (seed * 13) % 35;
  const rel = Math.round(frame) - Math.round(fStart);
  const r = Math.max(0, rel);

  if (talking) {
    const phase = Math.floor(r / 3) % 5;
    if (autoBlink && ((r + blinkOffset) % blinkPeriod) < 3) {
      return "blink";
    }
    if (phase === 0 || phase === 3) return "talk_a";
    if (phase === 1) return "talk_b";
    if (phase === 2) return "talk_a";
    return baseExpr;
  }
  if (autoBlink && ((r + blinkOffset) % blinkPeriod) < 3 && !BLINK_SUPPRESSED.has(baseExpr)) {
    return "blink";
  }
  return baseExpr;
}
