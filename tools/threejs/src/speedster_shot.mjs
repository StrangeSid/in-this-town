// Speedster Castle Evacuation — Three.js WebGL2 twin (300 frames @ 30fps, 1920x1080)
// X-Men: Apocalypse Quicksilver-inspired bullet-time rescue scene.
// Reuses TJS1's core without modifying any shared files; applies self-contained helper patches
// for multi-primitive hair/accessories, frustumCulled=false, procedural Mat_* colors,
// restrained bloom (threshold >= 1.85), and Wonderhop x N.SEKAI Canvas2D HUD overlays.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { blenderToThree, cloneAssetWithTunedMaterials } from "./scene_core.mjs";
import { setMatSrgb } from "./characters.mjs";
import { POSE_PRESETS, solveGroundRootZ } from "./animations.mjs";
import { OVERLAY_TOKENS } from "./constants.mjs";
import { easePop } from "./overlays.mjs";

// ---------------------------------------------------------------------------
// Math / Easing / Spline Helpers (exact parity with episodes/02-speedster-castle)
// ---------------------------------------------------------------------------
const clamp01 = (u) => Math.max(0, Math.min(1, u));
const lerp = (a, b, u) => a + (b - a) * u;
const lerp3 = (a, b, u) => [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
const smoothstep = (u) => {
  const t = clamp01(u);
  return t * t * (3 - 2 * t);
};
const smootherstep = (u) => {
  const t = clamp01(u);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
const easeOutCubic = (u) => 1 - Math.pow(1 - clamp01(u), 3);
const easeInCubic = (u) => Math.pow(clamp01(u), 3);
const easeInOut = (u) => {
  const t = clamp01(u);
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
};
const DEG = Math.PI / 180;

function seededRng(seed) {
  let a = (seed * 9176 + 53) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function catmull3(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  const out = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    out[i] =
      0.5 *
      (2 * p1[i] +
        (-p0[i] + p2[i]) * t +
        (2 * p0[i] - 5 * p1[i] + 4 * p2[i] - p3[i]) * t2 +
        (-p0[i] + 3 * p1[i] - 3 * p2[i] + p3[i]) * t3);
  }
  return out;
}

function sampleSpline(points, u) {
  if (points.length === 1) return [...points[0]];
  const n = points.length;
  const s = clamp01(u) * (n - 1);
  const i = Math.min(n - 2, Math.floor(s));
  const t = s - i;
  const p0 = points[Math.max(0, i - 1)];
  const p1 = points[i];
  const p2 = points[i + 1];
  const p3 = points[Math.min(n - 1, i + 2)];
  return catmull3(p0, p1, p2, p3, t);
}

function samplePiecewiseSegments(segments, f) {
  for (const seg of segments) {
    const f0 = seg[0], f1 = seg[1], pts = seg[2], ease = seg[3] || "linear";
    if (f <= f1) {
      const uRaw = clamp01((f - f0) / Math.max(1e-6, f1 - f0));
      let u = uRaw;
      if (ease === "in_out") u = smoothstep(uRaw);
      else if (ease === "in") u = easeInCubic(uRaw);
      else if (ease === "out") u = easeOutCubic(uRaw);
      else if (ease === "smooth") u = smootherstep(uRaw);
      return sampleSpline(pts, u);
    }
  }
  const last = segments[segments.length - 1];
  return [...last[2][last[2].length - 1]];
}

function shakeOffset(f, f0, f1, ampPos, ampRotDeg, seed = 17) {
  if (f < f0 || f > f1) return [[0, 0, 0], [0, 0, 0]];
  const t = (f - f0) / Math.max(1, f1 - f0);
  const env = Math.pow(1 - t, 1.55);
  const ph = seed * 1.37;
  const dx = ampPos * env * Math.sin(f * 5.3 + ph);
  const dy = ampPos * env * Math.cos(f * 6.7 + ph * 1.4) * 0.72;
  const dz = ampPos * env * Math.sin(f * 7.9 + ph * 0.6) * 0.55;
  const rx = ampRotDeg * env * Math.sin(f * 6.1 + ph * 0.9);
  const ry = ampRotDeg * env * Math.cos(f * 4.7 + ph * 1.7);
  const rz = ampRotDeg * env * Math.sin(f * 8.3 + ph * 2.1) * 0.7;
  return [[dx, dy, dz], [rx, ry, rz]];
}

function evalSchedule(schedule, f) {
  let cur = schedule[0][1];
  for (const [pf, pval] of schedule) {
    if (f >= pf) cur = pval;
    else break;
  }
  return cur;
}

function resolvePoseWithGround(poseSpec) {
  let pose;
  if (typeof poseSpec === "string") {
    pose = POSE_PRESETS[poseSpec] || POSE_PRESETS.idle;
  } else {
    const base = POSE_PRESETS[poseSpec._base || "idle"] || POSE_PRESETS.idle;
    pose = { ...base };
    for (const [k, v] of Object.entries(poseSpec)) {
      if (k !== "_base") pose[k] = v;
    }
  }
  const rootZ = solveGroundRootZ(pose, { air_lift: 0.0 });
  return { pose, rootZ, scaleY: 1.0 };
}

// Exact Blender Euler XYZ -> Three.js Y-up quaternion mapping:
// M * Rz_B(rz) * Ry_B(ry) * Rx_B(rx) * M^-1 = Ry_T(rz) * Rz_T(-ry) * Rx_T(rx)
function applyBlenderEuler(obj, rxDeg, ryDeg, rzDeg) {
  obj.quaternion.setFromEuler(new THREE.Euler(rxDeg * DEG, rzDeg * DEG, -ryDeg * DEG, "YZX"));
}

// ---------------------------------------------------------------------------
// Speedster Beat Sheet Constants (exact parity with SPEEDSTER_SPEC & Blender build)
// ---------------------------------------------------------------------------
const BEAT_FRAMES = [10, 44, 55, 62, 88, 128, 168, 208, 228, 238, 258, 288];
const BEAT_LABELS = [
  "f010 — Calm Royal Hall push-in + chapter_tag",
  "f044 — BOOM! fireball surge & debris blast",
  "f055 — TIME FREEZE 2-frame cyan snap + speedlines",
  "f062 — Frontal hero beat (smirk → glowing blue eyes)",
  "f088 — Save 1: Dog + cyan ribbon catch loop",
  "f128 — Save 2: Kid + giant foreground chair & fireball",
  "f168 — Save 3: Girl + hovering chair punch-tap",
  "f208 — Save 4: Dad + mug/amber droplets + figure-8 trail",
  "f228 — Save 5: Grandma + crane pull-back on empty hall",
  "f238 — TIME. Resume blast rips empty hall",
  "f258 — Sunny lawn payoff + rescued cast & smoke",
  "f288 — Outside payoff late reaction + badge",
];

const SPEEDSTER_CHARS = {
  speedster: {
    archetype: "guy",
    scale: 1.0,
    head_scale: 1.0,
    hair: "hair_spiky",
    eye_color: "blue",
    outfit: "hero_emblem",
    accessories: ["acc_glasses"],
    glow_cuff: [0.45, 0.9, 1.0],
    colors: {
      skin: [0.86, 0.63, 0.46],
      hair: [0.84, 0.88, 0.95],
      torso: [0.13, 0.17, 0.27],
      sleeve: [0.22, 0.52, 0.84],
      pants: [0.11, 0.14, 0.21],
      shoe: [0.10, 0.12, 0.17],
      collar: [0.45, 0.9, 1.0],
    },
  },
  kid: {
    archetype: "kid",
    scale: 0.74,
    head_scale: 1.14,
    hair: "hair_swept",
    eye_color: "gold",
    outfit: "hoodie",
    accessories: ["acc_cap", "acc_backpack"],
    colors: {
      skin: [0.88, 0.64, 0.46],
      hair: [0.28, 0.18, 0.10],
      torso: [0.96, 0.74, 0.20],
      sleeve: [0.22, 0.56, 0.86],
      pants: [0.18, 0.24, 0.42],
      cap: [0.86, 0.24, 0.20],
      backpack: [0.88, 0.34, 0.22],
    },
  },
  girl: {
    archetype: "girl",
    scale: 0.94,
    head_scale: 1.03,
    hair: "hair_long_wave",
    eye_color: "blue",
    outfit: "uniform",
    accessories: ["acc_skirt"],
    colors: {
      skin: [0.90, 0.68, 0.53],
      hair: [0.46, 0.26, 0.16],
      torso: [0.95, 0.94, 0.96],
      sleeve: [0.88, 0.42, 0.58],
      pants: [0.16, 0.18, 0.26],
      skirt: [0.22, 0.26, 0.48],
    },
  },
  dad: {
    archetype: "dad",
    scale: 1.08,
    head_scale: 0.96,
    hair: "hair_slick",
    eye_color: "dark",
    accessories: ["acc_tie", "acc_mustache"],
    colors: {
      skin: [0.74, 0.50, 0.35],
      hair: [0.20, 0.15, 0.12],
      torso: [0.93, 0.95, 0.97],
      sleeve: [0.93, 0.95, 0.97],
      pants: [0.18, 0.20, 0.27],
      tie: [0.78, 0.16, 0.18],
    },
  },
  grandma: {
    archetype: "grandma",
    scale: 0.90,
    head_scale: 1.03,
    hair: "hair_bun",
    eye_color: "dark",
    outfit: "cardigan",
    accessories: ["acc_glasses", "acc_skirt"],
    colors: {
      skin: [0.88, 0.66, 0.52],
      hair: [0.85, 0.86, 0.89],
      torso: [0.86, 0.76, 0.88],
      sleeve: [0.64, 0.44, 0.72],
      pants: [0.26, 0.22, 0.32],
      skirt: [0.44, 0.30, 0.52],
    },
  },
};

// ---------------------------------------------------------------------------
// Trajectories, Camera Keys, Ribbon & Debris Specs (Scene 1: f=0..251)
// ---------------------------------------------------------------------------
const SPD_SEGMENTS = [
  [0, 53, [[-7.0, -4.0, 0.0]], "linear"],
  [53, 54, [[-7.0, -4.0, 0.0], [-2.0, -3.8, 0.0]], "smooth"],
  [54, 69, [[-2.0, -3.8, 0.0]], "linear"],
  // Save 1: Dog (dog clear left of speedster, away from fireball glare)
  [70, 80, [[-2.0, -3.8, 0.1], [-1.6, -0.8, 2.4], [-3.1, 2.5, 3.8]], "in_out"],
  [80, 85, [[-3.1, 2.5, 3.8], [-4.9, 2.3, 4.4], [-3.8, 1.2, 4.6], [-3.1, 2.5, 3.8]], "in_out"],
  [85, 102, [[-3.1, 2.5, 3.8], [-5.4, -0.3, 4.1], [-8.2, -3.2, 2.0], [-9.2, -4.2, 0.4]], "in_out"],
  [102, 109, [[-9.2, -4.2, 0.4], [-5.2, -3.0, 1.6], [-1.0, -1.5, 0.2]], "in_out"],
  // Save 2: Kid (side-by-side separation at f128: speedster left, kid right)
  [110, 123, [[-1.0, -1.5, 0.2], [-0.6, 1.4, 2.8], [-0.2, 3.8, 4.4], [-0.4, 5.2, 4.4]], "in_out"],
  [123, 130, [[-0.4, 5.2, 4.4], [-1.2, 4.4, 4.0], [-0.8, 4.8, 4.2], [0.4, 5.0, 4.7]], "in_out"],
  [130, 143, [[0.4, 5.0, 4.7], [-2.6, 0.6, 3.6], [-7.2, -4.0, 1.55], [-8.1, -5.4, 0.25]], "in_out"],
  [143, 149, [[-8.1, -5.4, 0.25], [-2.5, -2.0, 1.4], [2.8, 1.4, 1.9]], "in_out"],
  // Save 3: Girl (side-by-side separation at f168: speedster left x=2.2, girl right x=5.8)
  [150, 160, [[2.8, 1.4, 1.9], [2.4, 3.4, 2.3], [2.2, 4.2, 2.6]], "in_out"],
  [160, 170, [[2.2, 4.2, 2.6], [2.3, 4.0, 2.65], [2.2, 4.2, 2.6]], "linear"],
  [170, 172, [[2.2, 4.2, 2.6], [2.5, 4.0, 2.65]], "linear"],
  [172, 184, [[5.8, 3.8, 2.1], [3.0, 0.8, 2.3], [-1.8, -2.6, 1.7], [-6.1, -4.2, 0.25]], "in_out"],
  [184, 189, [[-6.1, -4.2, 0.25], [-4.2, -1.0, 1.6], [-2.4, 1.8, 1.8]], "in_out"],
  // Save 4+5: Dad & Grandma figure-8 (dad left -8.5, speedster center -4.4, grandma right +0.2 at f208!)
  [190, 201, [[-2.4, 1.8, 1.8], [-2.4, 5.4, 4.2], [-4.6, 6.8, 3.8], [-5.5, 6.2, 2.9]], "in_out"],
  [201, 212, [[-5.5, 6.2, 2.9], [-4.2, 5.4, 3.4], [-4.4, 3.4, 2.9], [-8.8, -6.4, 0.2]], "in_out"],
  [212, 214, [[-8.8, -6.4, 0.2], [-7.8, -6.8, 0.12]], "in_out"],
  [214, 216, [[-7.8, -6.8, 0.12], [-7.6, -6.9, 0.10]], "linear"],
  [216, 222, [[-7.6, -6.9, 0.10], [-3.4, -1.0, 2.6], [-9.4, 3.8, 3.4], [-7.2, 5.0, 2.1]], "in_out"],
  [222, 225, [[-7.2, 5.0, 2.1], [-4.8, 2.4, 3.0], [-7.2, -2.8, 2.1], [-6.9, -5.8, 0.25]], "in_out"],
  [225, 227, [[-6.9, -5.8, 0.25], [-6.8, -7.0, 0.0]], "smooth"],
  [227, 251, [[-6.8, -7.0, 0.0]], "linear"],
];

const SPD_POSES = [
  [0, "hero_stand"],
  [42, { _base: "hero_stand", Torso: [-8, -14, 0], Head: [-4, -18, 0] }],
  [54, "hero_stand"],
  [60, { _base: "hero_stand", Torso: [-4, -8, 0], Head: [-6, 6, 0], "Arm.L": [8, 0, -2], "Arm.R": [-16, 6, 2], "Leg.L": [-10, 0, 0], "Leg.R": [10, 0, 0] }],
  [69, "run_a"],
  [74, "run_b"],
  [78, "run_a"],
  [82, "hero_stand"],
  [86, "run_b"],
  [90, "run_a"],
  [94, "run_b"],
  [98, "run_a"],
  [102, "run_b"],
  [106, "run_a"],
  [110, "run_b"],
  [114, "run_a"],
  [118, "run_b"],
  [122, "hero_stand"],
  [126, "run_a"],
  [130, "run_b"],
  [134, "run_a"],
  [138, "run_b"],
  [142, "run_a"],
  [146, "run_b"],
  [150, "run_a"],
  [154, "run_b"],
  [158, "hero_stand"],
  [162, "punch"],
  [166, "punch"],
  [170, "run_a"],
  [174, "run_b"],
  [178, "run_a"],
  [182, "run_b"],
  [185, "run_a"],
  [190, "run_a"],
  [194, "run_b"],
  [198, "run_a"],
  [202, "run_b"],
  [206, "run_a"],
  [210, "run_b"],
  [213, "run_a"],
  [217, "run_b"],
  [221, "run_a"],
  [224, "run_b"],
  [228, "run_a"],
  [231, "crossed"],
  [234, "crossed"],
];

const SPD_FACES = [
  [0, "smirk"],
  [42, "shocked"],
  [54, "smirk"],
  [59, "determined"],
  [69, "grin"],
  [85, "grin"],
  [104, "smirk"],
  [128, "grin"],
  [146, "smirk"],
  [160, "determined"],
  [164, "smirk"],
  [186, "grin"],
  [206, "smirk"],
  [226, "grin"],
  [231, "smirk"],
];

const DOG_SEGMENTS = [
  [0, 41, [[0.7, -2.6, 0.12]], "linear"],
  [42, 53, [[0.7, -2.6, 0.12], [-2.6, 0.2, 2.8], [-6.0, 3.2, 6.0]], "in"],
  [54, 84, [[-6.0, 3.2, 6.0]], "linear"],
  [85, 102, [[-6.0, 3.2, 6.0], [-6.8, 0.6, 4.7], [-8.4, -3.2, 2.15], [-9.1, -4.0, 0.45]], "in_out"],
  [102, 104, [[-9.1, -4.0, 0.45], [-9.8, -4.1, 0.0]], "smooth"],
  [104, 251, [[-9.8, -4.1, 0.0]], "linear"],
];

const KID_SEGMENTS = [
  [0, 41, [[-0.2, -1.5, 0.0]], "linear"],
  [42, 53, [[-0.2, -1.5, 0.0], [1.4, 2.2, 2.4], [3.6, 5.0, 5.4]], "in"],
  [54, 129, [[3.6, 5.0, 5.4]], "linear"],
  [130, 143, [[3.6, 5.0, 5.6], [-2.2, 0.6, 3.85], [-7.2, -4.0, 1.65], [-8.1, -5.4, 0.25]], "in_out"],
  [143, 145, [[-8.1, -5.4, 0.25], [-8.2, -5.5, 0.0]], "smooth"],
  [145, 251, [[-8.2, -5.5, 0.0]], "linear"],
];

const GIRL_SEGMENTS = [
  [0, 41, [[7.4, 2.0, 0.0]], "linear"],
  [42, 53, [[7.4, 2.0, 0.0], [6.2, 3.2, 0.9], [5.8, 3.8, 1.8]], "in"],
  [54, 171, [[5.8, 3.8, 1.8]], "linear"],
  [172, 184, [[5.8, 3.8, 2.1], [3.0, 0.8, 2.35], [-1.8, -2.6, 1.75], [-6.1, -4.3, 0.25]], "in_out"],
  [184, 186, [[-6.1, -4.3, 0.25], [-6.2, -4.4, 0.0]], "smooth"],
  [186, 251, [[-6.2, -4.4, 0.0]], "linear"],
];

const DAD_SEGMENTS = [
  [0, 41, [[4.1, 4.3, 0.0]], "linear"],
  [42, 53, [[4.1, 4.3, 0.0], [-2.8, 4.8, 1.2], [-5.5, 6.2, 2.4]], "in"],
  [54, 200, [[-5.5, 6.2, 2.4]], "linear"],
  [201, 212, [[-5.5, 6.2, 2.55], [-8.0, 5.5, 3.6], [-8.6, 3.4, 3.1], [-9.2, -6.4, 0.28]], "in_out"],
  [212, 214, [[-9.2, -6.4, 0.28], [-9.2, -7.2, 0.0]], "smooth"],
  [214, 251, [[-9.2, -7.2, 0.0]], "linear"],
];

const GRAN_SEGMENTS = [
  [0, 41, [[-4.7, 2.0, 0.0]], "linear"],
  [42, 53, [[-4.7, 2.0, 0.0], [-7.0, 4.2, 0.9], [-7.2, 5.0, 1.8]], "in"],
  [54, 194, [[-7.2, 5.0, 1.8]], "linear"],
  [194, 200, [[-7.2, 5.0, 1.8], [-3.4, 5.2, 2.1], [0.2, 5.4, 2.9]], "in_out"],
  [200, 212, [[0.2, 5.4, 2.9]], "linear"],
  [212, 222, [[0.2, 5.4, 2.9], [-2.6, 2.4, 2.6], [-7.2, -2.8, 2.05], [-7.0, -6.3, 0.25]], "in_out"],
  [222, 224, [[-7.0, -6.3, 0.25], [-6.8, -7.0, 0.0]], "smooth"],
  [224, 251, [[-6.8, -7.0, 0.0]], "linear"],
];

const VICTIM_ROT_DEFS = {
  dog: [[0, 0, -22], [22, -28, 18], [18, -18, 16]],
  kid: [[0, 0, -14], [-24, 20, -10], [-20, 16, -12]],
  girl: [[0, 0, -22], [-22, -18, -8], [-16, -12, 8]],
  dad: [[0, 0, 26], [-26, 22, 14], [-22, 16, 14]],
  grandma: [[0, 0, -35], [-20, -24, -12], [-16, -18, -12]],
};

const VICTIM_FACES = {
  kid: [[0, "grin"], [42, "shocked"], [146, "smirk"], [160, "shocked"]],
  girl: [[0, "smile"], [42, "shocked"], [168, "worried"], [176, "shocked"], [188, "smile"]],
  dad: [[0, "smirk"], [42, "shocked"], [200, "smirk"], [214, "smile"]],
  grandma: [[0, "smile"], [42, "shocked"], [220, "smirk"], [233, "smile"]],
};

const VICTIM_POSES = {
  kid: [[0, "idle"], [22, "idle"], [42, "shock"], [145, "shock"], [148, "idle"]],
  girl: [[0, "idle"], [42, "shock"], [175, "shock"], [180, "idle"]],
  dad: [[0, "idle"], [42, "shock"], [211, "shock"], [216, "idle"]],
  grandma: [[0, "idle"], [42, "shock"], [230, "shock"], [232, "idle"]],
};

const VICTIM_SEGMENTS = {
  kid: KID_SEGMENTS,
  girl: GIRL_SEGMENTS,
  dad: DAD_SEGMENTS,
  grandma: GRAN_SEGMENTS,
};

const CAM_KEYS = [
  // Beat 1: Calm Hall slow push-in
  [0, 41, [0.0, -24.0, 6.2], [0.0, 6.0, 4.0], 32.0, [0.0, -20.0, 5.8], [0.0, 6.2, 4.1], 32.0],
  // Beat 2: BOOM! tight punch-in
  [41, 42, [0.0, -20.0, 5.8], [0.0, 6.2, 4.1], 32.0, [0.0, -18.0, 5.2], [0.0, 8.5, 4.2], 34.0],
  [42, 53, [0.0, -18.0, 5.2], [0.0, 8.5, 4.2], 34.0, [0.0, -17.6, 5.1], [0.0, 8.8, 4.2], 34.0],
  // Beat 3A: TIME FREEZE snap medium
  [53, 55, [0.0, -17.6, 5.1], [0.0, 8.8, 4.2], 34.0, [-3.2, -10.6, 4.75], [-1.7, -2.2, 4.35], 35.0],
  // Beat 3B: Dead-center frontal cool hero portrait w/ blazing fire wall behind!
  [55, 60, [-3.2, -10.6, 4.75], [-1.7, -2.2, 4.35], 35.0, [-2.0, -9.5, 4.22], [-2.0, -3.8, 4.12], 38.5],
  [60, 69, [-2.0, -9.5, 4.22], [-2.0, -3.8, 4.12], 38.5, [-1.9, -9.2, 4.20], [-1.9, -3.7, 4.12], 38.5],
  // Beat 4: Save 1 Dog — rise & track speedster + dog cleanly left/right
  [69, 92, [-5.2, -9.8, 5.4], [-3.4, 1.2, 6.0], 32.5, [-4.6, -10.2, 6.5], [-4.4, 1.6, 6.5], 32.5],
  [92, 109, [-4.6, -10.2, 6.5], [-4.4, 1.6, 6.5], 32.5, [0.6, -9.2, 5.2], [-1.2, 1.5, 3.6], 33.5],
  // Beat 5: Save 2 Kid side-by-side framing (speedster left -0.9, kid right +3.6 -> 0 overlap!)
  [109, 128, [3.6, -9.0, 6.2], [0.6, 3.6, 5.6], 34.5, [1.6, -9.4, 6.5], [1.4, 5.2, 5.8], 34.5],
  [128, 149, [1.6, -9.4, 6.5], [1.4, 5.2, 5.8], 34.5, [1.4, -8.4, 5.2], [0.0, 2.2, 3.8], 34.5],
  // Beat 6A: Save 3 Girl side-by-side framing (speedster left 2.2, girl right 5.8 -> 0 overlap!)
  [149, 160, [2.2, -7.6, 4.8], [0.8, 2.2, 4.4], 32.5, [3.6, -6.8, 5.6], [4.0, 3.5, 5.2], 32.5],
  [160, 172, [3.6, -6.8, 5.6], [4.0, 3.5, 5.2], 32.5, [3.4, -7.2, 5.5], [4.1, 3.5, 5.15], 32.5],
  // Beat 6B: Whip drop -> ULTRA-LOW UNDER-DEBRIS SWEEP (z~1.85..2.0, controlled fire glare)
  [172, 176, [3.4, -7.2, 5.5], [4.1, 3.5, 5.15], 32.5, [2.0, -5.2, 1.85], [1.5, 2.4, 2.85], 30.0],
  [176, 189, [2.0, -5.2, 1.85], [1.5, 2.4, 2.85], 30.0, [-1.8, -5.8, 2.0], [-1.4, 2.6, 2.9], 30.0],
  // Beat 7: Save 4+5 Dad (left -8.1) + Speedster (center -4.6) + Grandma (right -0.8) clearly separated -> crane pull-back
  [189, 212, [-4.5, -10.4, 4.4], [-4.4, 5.0, 3.8], 32.5, [-4.3, -14.6, 5.6], [-4.3, 5.4, 3.8], 31.5],
  [212, 233, [-4.3, -14.6, 5.6], [-4.3, 5.4, 3.8], 31.5, [0.0, -22.8, 8.4], [-0.4, 9.2, 3.8], 31.0],
  // Beat 8: Time Resumes high-angle crane pullback + punchy shake
  [233, 251, [0.0, -19.2, 12.2], [0.0, 9.2, 2.6], 30.0, [0.0, -24.4, 14.2], [0.0, 10.5, 2.5], 30.0],
];

function evalHallCamera(f) {
  const ff = Math.max(0, Math.min(251, Math.round(f)));
  for (const seg of CAM_KEYS) {
    const [f0, f1, p0, l0, lens0, p1, l1, lens1] = seg;
    if (ff <= f1) {
      const u = smootherstep((ff - f0) / Math.max(1e-6, f1 - f0));
      let pos = lerp3(p0, p1, u);
      let look = lerp3(l0, l1, u);
      let lens = lerp(lens0, lens1, u);
      if (ff >= 42 && ff <= 50) {
        const [dp] = shakeOffset(ff, 42, 50, 0.55, 2.1, 11);
        pos = [pos[0] + dp[0], pos[1] + dp[1], pos[2] + dp[2]];
        look = [look[0] + dp[0] * 0.4, look[1], look[2] + dp[2] * 0.4];
      } else if (ff >= 234 && ff <= 248) {
        const [dp] = shakeOffset(ff, 234, 248, 0.72, 2.5, 29);
        pos = [pos[0] + dp[0], pos[1] + dp[1], pos[2] + dp[2]];
        look = [look[0] + dp[0] * 0.5, look[1], look[2] + dp[2] * 0.5];
      }
      return { pos, look, lens };
    }
  }
  const last = CAM_KEYS[CAM_KEYS.length - 1];
  return { pos: [...last[5]], look: [...last[6]], lens: last[7] };
}

const RIBBON_SPECS = [
  ["Trail_Save1_Zip", [[-2.0, -3.8, 0.3], [-1.3, -0.8, 2.4], [-2.5, 2.5, 3.8]], 72, 102, 1.18],
  ["Trail_Save1_CatchLoop", [[-2.5, 2.5, 3.8], [-5.0, 2.3, 4.6], [-3.4, 1.1, 4.9], [-2.5, 2.5, 3.8]], 81, 112, 1.12],
  ["Trail_Save1_Deliver", [[-2.5, 2.5, 3.8], [-5.4, -0.3, 3.8], [-8.2, -3.2, 2.0], [-9.2, -4.2, 0.6]], 90, 120, 1.18],
  ["Trail_Save1_Return", [[-9.2, -4.2, 0.6], [-5.2, -3.0, 1.8], [-1.0, -1.5, 0.6]], 103, 128, 1.05],
  ["Trail_Save2_FireballZip", [[-1.0, -1.5, 0.6], [0.5, 1.4, 3.4], [1.6, 3.8, 4.8], [2.0, 5.5, 4.4]], 112, 142, 1.24],
  ["Trail_Save2_CatchLoop", [[2.0, 5.5, 4.4], [3.8, 6.2, 5.5], [2.9, 4.7, 5.4], [2.0, 5.5, 4.4]], 124, 150, 1.12],
  ["Trail_Save2_Deliver", [[2.0, 5.5, 4.4], [-2.4, 0.6, 3.5], [-7.2, -4.0, 1.6], [-8.2, -5.5, 0.6]], 132, 160, 1.18],
  ["Trail_Save2_Return", [[-8.2, -5.5, 0.6], [-2.5, -2.0, 1.8], [2.8, 1.4, 2.3]], 144, 168, 1.05],
  ["Trail_Save3_Approach", [[2.8, 1.4, 2.3], [4.4, 2.8, 2.7], [4.95, 3.15, 2.3]], 152, 178, 1.12],
  ["Trail_Save3_GuideGirl", [[5.8, 3.8, 2.4], [3.0, 0.8, 2.5], [-1.8, -2.6, 1.8], [-6.2, -4.1, 0.5]], 174, 210, 1.22],
  ["Trail_Save3_Return", [[-6.2, -4.1, 0.5], [-4.2, -1.0, 1.8], [-2.4, 1.8, 2.1]], 185, 214, 1.05],
  ["Trail_Save4_DadLoop1", [[-2.4, 1.8, 2.1], [-2.4, 5.4, 4.4], [-4.6, 6.8, 3.9], [-5.5, 6.2, 3.1]], 192, 240, 1.24],
  ["Trail_Save4_DadDeliver", [[-5.5, 6.2, 3.1], [-2.6, 5.0, 3.8], [-5.8, 0.8, 2.8], [-9.0, -6.2, 0.6]], 203, 244, 1.24],
  ["Trail_Save5_GrandmaLoop2", [[-9.0, -6.2, 0.6], [-3.4, -1.0, 2.9], [-9.4, 3.8, 3.6], [-7.2, 5.0, 2.4]], 213, 245, 1.28],
  ["Trail_Save5_GrandmaDeliver", [[-7.2, 5.0, 2.4], [-4.8, 2.4, 3.2], [-7.2, -2.8, 2.4], [-7.0, -6.3, 0.6]], 223, 248, 1.30],
  ["Trail_FinishZip", [[-7.0, -6.3, 0.6], [-5.4, -6.8, 1.5], [-4.2, -7.2, 0.9]], 231, 247, 1.15],
];

const DEBRIS_DEFS = [
  // 4 Chairs
  { kind: "chair", name: "Chair_Save1", scale: 0.50, p0: [-1.4, -2.0, 0.2], p1: [0.8, 1.4, 3.2], r0: [0, 0, 15], r1: [35, -25, 50], drift: [0.15, 0.10, 0.08], spin: [5, -4, 6], p_resume: [-5.5, -4.5, 6.5], r_resume: [190, -140, 130] },
  { kind: "chair", name: "Chair_ForegroundSave2", scale: 0.58, p0: [0.4, 1.8, 0.2], p1: [1.25, -1.65, 5.15], r0: [0, 0, -20], r1: [-14, 18, 34], drift: [-0.06, 0.06, 0.10], spin: [-3, 4, 3], p_resume: [-2.0, -4.0, 7.8], r_resume: [160, 175, 115] },
  { kind: "chair", name: "Chair_High", scale: 0.56, p0: [2.4, 2.4, 0.3], p1: [1.6, 2.0, 6.2], r0: [10, 20, -10], r1: [42, -30, 36], drift: [-0.12, 0.09, 0.14], spin: [4, 4, -5], p_resume: [5.5, -4.5, 10.5], r_resume: [210, 150, -110] },
  { kind: "chair", name: "Chair_Mid", scale: 0.46, p0: [-3.2, 1.4, 0.2], p1: [-3.8, 3.2, 4.8], r0: [-10, 0, 25], r1: [28, 40, -20], drift: [0.10, -0.07, 0.10], spin: [-4, 5, 4], p_resume: [-8.2, -2.5, 8.2], r_resume: [-150, 145, 130] },
  // 5 Books
  { kind: "book", name: "Book_0", col: [0.68, 0.12, 0.16], p0: [0.8, 1.2, 0.2], p1: [0.9, 2.2, 4.4] },
  { kind: "book", name: "Book_1", col: [0.14, 0.30, 0.68], p0: [-1.4, 2.2, 0.2], p1: [2.4, 1.9, 4.9] },
  { kind: "book", name: "Book_2", col: [0.12, 0.48, 0.28], p0: [3.4, 2.0, 0.2], p1: [3.4, 2.6, 5.2] },
  { kind: "book", name: "Book_3", col: [0.86, 0.66, 0.18], p0: [-4.2, 2.8, 0.2], p1: [-4.5, 4.1, 5.0] },
  { kind: "book", name: "Book_4", col: [0.68, 0.12, 0.16], p0: [0.2, 3.4, 0.2], p1: [-0.3, 4.2, 4.3] },
  // 4 Planks (overhead for ultra-low sweep)
  { kind: "plank", name: "Plank_0", len: 3.4, p0: [-1.2, 1.8, 0.4], p1: [0.6, 2.2, 3.6], yaw1: -22, roll1: -22 },
  { kind: "plank", name: "Plank_1", len: 3.2, p0: [1.4, 2.0, 0.4], p1: [1.3, 1.5, 5.1], yaw1: 16, roll1: 16 },
  { kind: "plank", name: "Plank_2", len: 2.8, p0: [2.6, 2.6, 0.4], p1: [2.2, 2.2, 4.5], yaw1: 34, roll1: -30 },
  { kind: "plank", name: "Plank_3", len: 3.4, p0: [-3.4, 2.6, 0.4], p1: [-3.0, 2.7, 5.2], yaw1: -12, roll1: 26 },
  // 5 Stones
  { kind: "stone", name: "Stone_0", scale: 0.90, seed: 101, p0: [0.4, 0.8, 0.2], p1: [0.8, 2.0, 3.8] },
  { kind: "stone", name: "Stone_1", scale: 0.78, seed: 102, p0: [-2.8, 1.2, 0.2], p1: [-2.0, 3.2, 4.4] },
  { kind: "stone", name: "Stone_2", scale: 0.74, seed: 103, p0: [3.2, 1.0, 0.2], p1: [4.0, 2.4, 4.8] },
  { kind: "stone", name: "Stone_3", scale: 0.80, seed: 104, p0: [-0.2, 2.0, 0.2], p1: [-3.4, 4.6, 5.4] },
  { kind: "stone", name: "Stone_4", scale: 0.70, seed: 105, p0: [1.2, 3.8, 0.2], p1: [0.8, 5.2, 5.2] },
  // 4 Mugs / Goblets
  { kind: "mug", name: "Mug_0", scale: 1.05, p0: [0.8, 1.6, 0.2], p1: [0.65, -1.85, 5.55] },
  { kind: "mug", name: "Mug_1", scale: 0.95, p0: [-1.8, 1.8, 0.2], p1: [-2.2, 3.4, 4.6] },
  { kind: "mug", name: "Mug_2", scale: 0.92, p0: [3.8, 2.2, 0.2], p1: [4.5, 3.0, 3.9] },
  { kind: "mug", name: "Mug_3", scale: 0.90, p0: [-3.6, 2.2, 0.2], p1: [-4.1, 3.6, 4.4] },
];

const EMBER_SPECS = [
  [[-3.4, 9.2, 5.2], 0.22], [[3.8, 8.8, 5.8], 0.20], [[-1.8, 7.6, 6.6], 0.18],
  [[2.4, 7.2, 6.4], 0.24], [[-4.8, 10.5, 3.8], 0.26], [[4.9, 10.2, 4.2], 0.23],
  [[-0.8, 11.4, 7.4], 0.20], [[1.5, 11.2, 3.2], 0.17], [[-3.2, 12.2, 2.4], 0.21],
  [[3.2, 12.4, 6.8], 0.19], [[0.2, 6.2, 5.6], 0.15], [[-2.2, 4.4, 5.8], 0.16],
  [[3.6, 4.8, 5.6], 0.17], [[5.2, 5.4, 4.4], 0.18], [[-4.6, 4.6, 4.9], 0.16],
  [[0.6, 3.4, 5.1], 0.14], [[-5.8, 7.4, 6.4], 0.20], [[5.8, 7.6, 6.2], 0.19],
  [[1.2, 9.8, 2.1], 0.18], [[-1.4, 10.6, 2.8], 0.17],
];

const DROP_OFFSETS = [
  [-0.48, -0.35, 0.84, 0.18], [-0.20, -0.52, 1.08, 0.15], [0.16, -0.46, 1.22, 0.19],
  [0.50, -0.30, 0.96, 0.14], [-0.34, -0.66, 0.56, 0.13], [0.32, -0.62, 0.68, 0.16],
  [0.04, -0.78, 0.92, 0.12], [-0.64, -0.20, 1.04, 0.13], [0.60, -0.12, 1.14, 0.15],
  [-0.08, -0.34, 1.38, 0.13],
];

// ---------------------------------------------------------------------------
// Pack Loader & Material / CharacterFactory Patches (self-contained)
// ---------------------------------------------------------------------------
export async function ensureSpeedsterPacks(renderer) {
  if (!renderer.packs.set_great_hall) {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync("/glb/set_great_hall.glb");
    const map = new Map();
    const roots = [];
    for (const ch of gltf.scene.children) {
      if (ch.name) map.set(ch.name, ch);
      roots.push(ch);
      ch.traverse((o) => {
        if (o.name && !map.has(o.name)) map.set(o.name, o);
      });
    }
    renderer.packs.set_great_hall = { gltf, roots, map };
  }

  // QA protection: restrained bloom threshold >= 1.85 (ONLY fiery VFX, cyan trails & ember bloom)
  if (renderer.bloomPass) {
    renderer.bloomPass.threshold = 2.45;
    renderer.bloomPass.strength = 0.16;
    renderer.bloomPass.radius = 0.40;
  }

  patchCharacterFactory(renderer.charFactory);
  wrapRendererOverlays(renderer);
  return renderer;
}

const SRGB = setMatSrgb;
const _cTmp = new THREE.Color();

function tuneLoadedWorldMaterial(mat) {
  if (!mat || !mat.name) return;
  const base = mat.name.split(".")[0];
  const lname = base.toLowerCase();

  // Explicit procedural Mat_* color mappings (fixes blank white glTF exports!)
  if (base === "Mat_Wood") {
    SRGB(mat.color, [0.62, 0.40, 0.21]);
    mat.roughness = 0.64;
    mat.metalness = 0.0;
  } else if (base === "Mat_WoodDark") {
    SRGB(mat.color, [0.34, 0.20, 0.10]);
    mat.roughness = 0.72;
    mat.metalness = 0.0;
  } else if (base === "Mat_StoneFound") {
    SRGB(mat.color, [0.76, 0.72, 0.64]);
    mat.roughness = 0.78;
    mat.metalness = 0.0;
  } else if (base === "Mat_RoofRed") {
    SRGB(mat.color, [0.78, 0.24, 0.16]);
    mat.roughness = 0.74;
    mat.metalness = 0.0;
  } else if (base === "Mat_RoofSlate") {
    SRGB(mat.color, [0.28, 0.36, 0.48]);
    mat.roughness = 0.74;
    mat.metalness = 0.0;
  } else if (base === "Mat_BrickWall") {
    SRGB(mat.color, [0.74, 0.40, 0.28]);
    mat.roughness = 0.80;
    mat.metalness = 0.0;
  } else if (base === "Mat_ShopBrick") {
    SRGB(mat.color, [0.68, 0.38, 0.28]);
    mat.roughness = 0.80;
    mat.metalness = 0.0;
  } else if (base === "Mat_AwningStripe") {
    SRGB(mat.color, [0.94, 0.89, 0.78]);
    mat.roughness = 0.72;
    mat.metalness = 0.0;
  } else if (base === "Mat_Bark") {
    SRGB(mat.color, [0.36, 0.22, 0.13]);
    mat.roughness = 0.82;
    mat.metalness = 0.0;
  } else if (base === "Mat_DogFur") {
    SRGB(mat.color, [0.82, 0.56, 0.26]);
    mat.roughness = 0.72;
    mat.metalness = 0.0;
  } else if (base === "Mat_DogCream") {
    SRGB(mat.color, [0.95, 0.88, 0.72]);
    mat.roughness = 0.72;
    mat.metalness = 0.0;
  } else if (base === "Mat_Cloud") {
    SRGB(mat.color, [0.97, 0.98, 1.0]);
    SRGB(mat.emissive, [0.78, 0.84, 0.94]);
    mat.emissiveIntensity = 0.28;
    mat.roughness = 0.95;
    mat.metalness = 0.0;
  } else if (base === "Mat_TileFloor" || base === "Mat_HallFloor") {
    SRGB(mat.color, [0.80, 0.75, 0.66]);
    mat.roughness = 0.78;
    mat.metalness = 0.0;
  } else if (base === "Mat_StoneWall" || base === "Mat_HallWall") {
    SRGB(mat.color, [0.72, 0.67, 0.58]);
    mat.roughness = 0.84;
    mat.metalness = 0.0;
  } else if (base === "Mat_MarblePillar") {
    SRGB(mat.color, [0.86, 0.82, 0.76]);
    mat.roughness = 0.52;
    mat.metalness = 0.0;
  } else if (base === "Mat_RoyalBanner") {
    SRGB(mat.color, [0.54, 0.09, 0.12]);
    mat.roughness = 0.68;
    mat.metalness = 0.0;
  } else if (base === "Mat_GoldTrim") {
    SRGB(mat.color, [0.94, 0.70, 0.20]);
    mat.roughness = 0.28;
    mat.metalness = 0.80;
  } else if (base === "Mat_Grass") {
    SRGB(mat.color, [0.86, 0.90, 0.78]);
    mat.color.setRGB(1.04, 2.35, 1.25, THREE.LinearSRGBColorSpace);
    mat.roughness = 0.86;
    mat.metalness = 0.0;
  } else if (base === "Mat_GrassPath") {
    SRGB(mat.color, [0.94, 0.88, 0.78]);
    mat.roughness = 0.86;
    mat.metalness = 0.0;
  }

  // VFX explicit tuning (deep vivid amber-orange #FF6A00/#FFC233, zero white blowout!)
  if (base === "Mat_FireCore") {
    SRGB(mat.color, [1.0, 0.62, 0.10]);
    SRGB(mat.emissive, [1.0, 0.45, 0.04]);
    mat.emissiveIntensity = 1.35;
    mat.transparent = true;
    mat.opacity = 0.95;
    mat.depthWrite = false;
    mat.side = THREE.DoubleSide;
  } else if (base === "Mat_FireOuter") {
    SRGB(mat.color, [1.0, 0.28, 0.02]);
    SRGB(mat.emissive, [0.95, 0.22, 0.02]);
    mat.emissiveIntensity = 0.95;
    mat.transparent = true;
    mat.opacity = 0.94;
    mat.depthWrite = false;
    mat.side = THREE.DoubleSide;
  } else if (base === "Mat_BurstAmber") {
    SRGB(mat.color, [1.0, 0.38, 0.03]);
    SRGB(mat.emissive, [1.0, 0.32, 0.02]);
    mat.emissiveIntensity = 1.15;
    mat.transparent = true;
    mat.depthWrite = false;
    mat.side = THREE.DoubleSide;
  } else if (base === "Mat_BurstWhite") {
    SRGB(mat.color, [1.0, 0.74, 0.22]);
    SRGB(mat.emissive, [1.0, 0.62, 0.12]);
    mat.emissiveIntensity = 1.30;
    mat.transparent = true;
    mat.depthWrite = false;
    mat.side = THREE.DoubleSide;
  } else if (base === "Mat_ToonSmoke") {
    SRGB(mat.color, [0.88, 0.86, 0.84]);
    SRGB(mat.emissive, [0.38, 0.36, 0.34]);
    mat.emissiveIntensity = 0.24;
    mat.roughness = 0.95;
    mat.metalness = 0.0;
    mat.transparent = true;
    mat.opacity = 0.90;
    mat.depthWrite = false;
    mat.side = THREE.DoubleSide;
  } else if (lname.includes("glass")) {
    mat.transparent = true;
    mat.opacity = Math.min(mat.opacity ?? 0.45, 0.45);
    mat.roughness = 0.12;
    mat.depthWrite = false;
  }
}

function tuneObjectMaterials(root, { castShadow = true, receiveShadow = true, frustumCulled = false } = {}) {
  if (!root) return;
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = castShadow;
    o.receiveShadow = receiveShadow;
    o.frustumCulled = frustumCulled;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) tuneLoadedWorldMaterial(m);
  });
}

let _charPatched = false;
function patchCharacterFactory(cf) {
  if (!cf || _charPatched && cf._speedsterPatched) return;
  cf._speedsterPatched = true;
  _charPatched = true;

  // 1. Multi-primitive GLB library support (acc_glasses, acc_cap, hair_bun, acc_backpack, etc.)
  cf._cloneLibraryMesh = function (nodeName, colorHint = null, profile = null) {
    const src = this.templates.get(nodeName);
    if (!src) return null;

    const cloneOneMesh = (m) => {
      const mesh = new THREE.Mesh(
        m.geometry,
        Array.isArray(m.material) ? m.material.map((x) => x.clone()) : m.material.clone()
      );
      mesh.name = m.name || nodeName;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        const mName = (mat.name || "").toLowerCase();
        if (mName.includes("gold") || mName.includes("gem")) {
          mat.metalness = 0.85;
          mat.roughness = 0.24;
          continue;
        }
        if (profile === "hair" || mName.includes("hair") || mName.includes("accfacialhair")) {
          mat.roughness = 0.56;
          mat.metalness = 0.0;
          if (colorHint && (mName.includes("hair") || mName.includes("accfacialhair"))) {
            SRGB(mat.color, colorHint);
          }
        } else if (profile === "cloth") {
          mat.roughness = 0.74;
          mat.metalness = 0.0;
          if (colorHint && (
            mName.includes("accskirt") || mName.includes("acccap") ||
            mName.includes("acctie") || mName.includes("accbag")
          )) {
            SRGB(mat.color, colorHint);
          }
        } else if (profile === "metal") {
          mat.metalness = 0.92;
          mat.roughness = 0.22;
          if (colorHint) SRGB(mat.color, colorHint);
        } else if (colorHint && !mName.includes("glass") && !mName.includes("frame")) {
          SRGB(mat.color, colorHint);
        }
        if (mName.includes("glass")) {
          mat.transparent = true;
          mat.opacity = 0.34;
          mat.roughness = 0.12;
          mat.metalness = 0.15;
          mat.depthWrite = false;
        }
        if (mName === "mat_accwood") {
          SRGB(mat.color, [0.42, 0.26, 0.14]);
          mat.roughness = 0.65;
          mat.metalness = 0.0;
        }
      }
      return mesh;
    };

    if (src.isMesh) return cloneOneMesh(src);

    // GLTFLoader wraps multi-material meshes in a Group with child Meshes
    const group = new THREE.Group();
    group.name = nodeName;
    let count = 0;
    src.traverse((o) => {
      if (!o.isMesh) return;
      const cm = cloneOneMesh(o);
      cm.position.copy(o.position);
      cm.quaternion.copy(o.quaternion);
      cm.scale.copy(o.scale);
      group.add(cm);
      count++;
    });
    return count > 0 ? group : null;
  };

  // 2. Wrap spawn to fix multi-primitive torso/belt colors, skin roughness >= 0.70,
  //    sleek Speedster cyan visor, and frustumCulled = false on all meshes.
  const origSpawn = cf.spawn.bind(cf);
  cf.spawn = async function (charId, rawSpec, mood = "day") {
    const charObj = await origSpawn(charId, rawSpec, mood);
    const spec = charObj.spec || {};
    const colors = spec.colors || {};

    // Fix Torso & Belt multi-primitive Groups where characters.mjs set .material on a Group
    for (const [grpName, primaryMatKey, secondaryMatKey] of [
      ["BouxR6_Torso", "torso", "torsoPrint"],
      ["BouxR6_Belt", "belt", "gold"],
    ]) {
      const grp = charObj.meshMap.get(grpName);
      if (!grp) continue;
      const assigned = Array.isArray(grp.material) ? grp.material : null;
      if (grp.isMesh) continue;
      const childMeshes = [];
      grp.traverse((o) => {
        if (o.isMesh) childMeshes.push(o);
      });
      for (const cm of childMeshes) {
        const curName = (Array.isArray(cm.material) ? cm.material[0]?.name : cm.material?.name) || "";
        const low = curName.toLowerCase();
        if (assigned && assigned.length >= 2) {
          if (grpName === "BouxR6_Torso") {
            if (low.includes("print")) {
              cm.material = assigned[1];
            } else {
              cm.material = assigned[0];
            }
          } else {
            if (low.includes("gold")) {
              cm.material = assigned[1];
            } else {
              cm.material = assigned[0];
            }
          }
        }
      }
    }

    // Tune all meshes inside character container
    charObj.container.traverse((o) => {
      if (!o.isMesh) return;
      o.frustumCulled = false;
      o.castShadow = o.name !== "BouxR6_Face" && o.name !== "BouxR6_GlowCuff";
      o.receiveShadow = o.name !== "BouxR6_Face";

      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!m) continue;
        const mName = (m.name || "").toLowerCase();
        const isSkinMesh = (
          mName === "mat_skin" ||
          o.name === "BouxR6_Head" ||
          o.name === "BouxR6_Neck" ||
          o.name === "BouxR6_HandL" ||
          o.name === "BouxR6_HandR"
        );
        if (isSkinMesh && m.isMeshStandardMaterial) {
          // QA: skin roughness >= 0.70, envMapIntensity <= 0.25 (no glossy foreheads!)
          m.roughness = 0.76;
          m.metalness = 0.0;
          m.envMapIntensity = 0.18;
        } else if (m.isMeshStandardMaterial && (
          mName === "mat_torso" || mName === "mat_sleeve" || mName === "mat_pants" ||
          mName === "mat_acccap" || mName === "mat_accskirt" || mName === "mat_acctie" ||
          mName === "mat_accbag" || mName === "mat_trim"
        )) {
          m.roughness = 0.78;
          m.metalness = 0.0;
          m.envMapIntensity = 0.22;
        }
        // Tame glow cuff / collar emissive so cuffs NEVER blow out white
        if (mName.includes("glowcuff") || o.name === "BouxR6_GlowCuff") {
          SRGB(m.color, [0.18, 0.58, 0.78]);
          SRGB(m.emissive, [0.26, 0.78, 0.96]);
          m.emissiveIntensity = 0.65;
          m.roughness = 0.45;
        }
      }

      // Speedster sleek sculpted dark-cyan/silver curved visor replacing round wire glasses
      if (spec.hair === "hair_spiky" && spec.accessories?.includes("acc_glasses")) {
        for (const m of mats) {
          if (!m) continue;
          const mName = (m.name || "").toLowerCase();
          if (mName.includes("accframe")) {
            o.visible = false;
          } else if (mName.includes("glass")) {
            o.visible = false;
          }
        }
      }
    });

    // Attach sleek curved silver/cyan visor strip to Speedster Head bone
    if (charId === "speedster" && charObj.bones?.Head) {
      const visor = makeSpeedsterVisor();
      visor.position.set(0, 0.64, 0.60); // Head world (0,4.0,0) -> eyes world y=4.64, z=0.60
      charObj.bones.Head.add(visor);
    }

    // Face material readability (indoor vs day)
    if (charObj.faceMat) {
      charObj.faceMat.roughness = 0.74;
      charObj.faceMat.metalness = 0.0;
      charObj.faceMat.envMapIntensity = 0.14;
      charObj.faceMat.emissiveIntensity = mood === "day" ? 0.32 : 0.44;
      charObj.faceMat.depthWrite = false;
    }

    return charObj;
  };
}

// ---------------------------------------------------------------------------
// Procedural 3D Geometry Builders (Chairs, Books, Planks, Stones, Mugs, Ribbons, VFX)
// ---------------------------------------------------------------------------
// Sleek sculpted curved dark-cyan/silver visor shield for Speedster
function makeSpeedsterVisor() {
  const g = new THREE.Group();
  g.name = "SpeedsterVisor";
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0xd4e6f4, metalness: 0.88, roughness: 0.18, envMapIntensity: 0.4,
  });
  frameMat.name = "Mat_SpeedsterVisorFrame";
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x08243f, emissive: 0x146ec8, emissiveIntensity: 0.45,
    roughness: 0.10, metalness: 0.32, transparent: true, opacity: 0.44,
    depthWrite: false, side: THREE.DoubleSide,
  });
  glassMat.name = "Mat_SpeedsterVisorGlass";

  // Curved wrap-around visor shield facing +Z (theta=0 is +Z in CylinderGeometry)
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.72, 0.28, 20, 1, true, -0.66, 1.32), glassMat);
  glass.name = "SpeedsterVisorGlass";
  glass.renderOrder = 4;
  g.add(glass);
  // Sleek silver top & bottom curved rim strips
  const rimTop = new THREE.Mesh(new THREE.CylinderGeometry(0.755, 0.75, 0.045, 20, 1, true, -0.70, 1.40), frameMat);
  rimTop.position.y = 0.16;
  rimTop.name = "SpeedsterVisorFrameTop";
  const rimBot = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.735, 0.04, 20, 1, true, -0.70, 1.40), frameMat);
  rimBot.position.y = -0.145;
  rimBot.name = "SpeedsterVisorFrameBot";
  // Side temple arms
  const armGeo = new THREE.BoxGeometry(0.055, 0.085, 0.42);
  for (const sx of [-0.66, 0.66]) {
    const arm = new THREE.Mesh(armGeo, frameMat);
    arm.position.set(sx, 0.01, -0.20);
    arm.name = "SpeedsterVisorArm";
    g.add(arm);
  }
  g.add(rimTop, rimBot);
  g.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; o.receiveShadow = false; } });
  return g;
}

function addMesh(group, geo, mat, x = 0, y = 0, z = 0, cast = true) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = true;
  m.frustumCulled = false;
  group.add(m);
  return m;
}

function createDebrisMaterials() {
  const mk = (srgb, roughness = 0.6, metalness = 0, extra = {}) => {
    const m = new THREE.MeshStandardMaterial({ roughness, metalness, ...extra });
    SRGB(m.color, srgb);
    return m;
  };
  return {
    wood: mk([0.66, 0.43, 0.22], 0.58),
    woodDark: mk([0.35, 0.20, 0.10], 0.68),
    cushion: mk([0.66, 0.12, 0.14], 0.78),
    gold: mk([0.98, 0.80, 0.26], 0.22, 0.88),
    stone: mk([0.86, 0.81, 0.72], 0.78),
    ceramic: mk([0.96, 0.93, 0.88], 0.26),
    pages: mk([0.94, 0.90, 0.78], 0.82),
    amber: mk([1.0, 0.62, 0.10], 0.10, 0.05, {
      emissive: (() => { const c = new THREE.Color(); SRGB(c, [0.85, 0.36, 0.03]); return c; })(),
      emissiveIntensity: 1.10,
      transparent: true,
      opacity: 0.95,
    }),
    ember: new THREE.MeshBasicMaterial({
      color: (() => { const c = new THREE.Color(); SRGB(c, [1.0, 0.46, 0.04]); c.multiplyScalar(1.50); return c; })(),
    }),
  };
}

function makeChair(mats, scale = 0.5) {
  const g = new THREE.Group();
  const w = 0.86, d = 0.86, legH = 0.62, seatT = 0.13, backH = 1.12;
  // Seat
  addMesh(g, new THREE.BoxGeometry(w, seatT, d), mats.wood, 0, legH + seatT * 0.5, 0);
  addMesh(g, new THREE.BoxGeometry(w * 0.82, 0.10, d * 0.82), mats.cushion, 0, legH + seatT + 0.05, 0);
  // Four legs
  const legGeo = new THREE.BoxGeometry(0.12, legH, 0.12);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addMesh(g, legGeo, mats.woodDark, sx * (w * 0.41), legH * 0.5, sz * (d * 0.41));
    }
  }
  // Stretchers
  addMesh(g, new THREE.BoxGeometry(w * 0.82, 0.08, 0.08), mats.woodDark, 0, legH * 0.42, d * 0.39);
  addMesh(g, new THREE.BoxGeometry(w * 0.82, 0.08, 0.08), mats.woodDark, 0, legH * 0.42, -d * 0.39);
  // Tall carved backrest (at -Z back side, facing +Z front)
  const bz = -d * 0.42;
  addMesh(g, new THREE.BoxGeometry(0.12, backH, 0.12), mats.woodDark, -w * 0.40, legH + backH * 0.5, bz);
  addMesh(g, new THREE.BoxGeometry(0.12, backH, 0.12), mats.woodDark, w * 0.40, legH + backH * 0.5, bz);
  addMesh(g, new THREE.BoxGeometry(w * 0.88, 0.16, 0.14), mats.wood, 0, legH + backH - 0.08, bz);
  addMesh(g, new THREE.BoxGeometry(w * 0.88, 0.12, 0.11), mats.wood, 0, legH + 0.12, bz);
  addMesh(g, new THREE.BoxGeometry(w * 0.68, backH * 0.72, 0.08), mats.cushion, 0, legH + backH * 0.52, bz + 0.03);
  // Gold crest finials
  const finGeo = new THREE.SphereGeometry(0.09, 10, 8);
  addMesh(g, finGeo, mats.gold, -w * 0.40, legH + backH + 0.07, bz);
  addMesh(g, finGeo, mats.gold, w * 0.40, legH + backH + 0.07, bz);
  g.scale.setScalar(scale);
  return g;
}

function makeBook(coverRgb, mats, scale = 1.05) {
  const g = new THREE.Group();
  const coverMat = new THREE.MeshStandardMaterial({ roughness: 0.54, metalness: 0.04 });
  SRGB(coverMat.color, coverRgb);
  addMesh(g, new THREE.BoxGeometry(0.74, 0.16, 0.54), coverMat, 0, 0, 0);
  // Cream page block slightly inset/flush at edges
  addMesh(g, new THREE.BoxGeometry(0.68, 0.115, 0.57), mats.pages, 0.02, 0, 0);
  addMesh(g, new THREE.BoxGeometry(0.09, 0.185, 0.565), mats.woodDark, -0.35, 0, 0);
  g.scale.setScalar(scale);
  return g;
}

function makePlank(mats, length = 3.2, width = 0.36, thick = 0.16) {
  const g = new THREE.Group();
  addMesh(g, new THREE.BoxGeometry(length, thick, width), mats.wood, 0, 0, 0);
  addMesh(g, new THREE.BoxGeometry(0.14, thick + 0.025, width + 0.025), mats.woodDark, -length * 0.47, 0, 0);
  addMesh(g, new THREE.BoxGeometry(0.14, thick + 0.025, width + 0.025), mats.woodDark, length * 0.47, 0, 0);
  return g;
}

function makeStoneChunk(mats, seed = 101, scale = 0.85) {
  const rng = seededRng(seed);
  const rawGeo = new THREE.IcosahedronGeometry(0.48 * scale, 1);
  const geo = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo;
  const pos = geo.attributes.position;
  const sx = lerp(0.72, 1.32, rng());
  const sy = lerp(0.68, 1.28, rng());
  const sz = lerp(0.58, 1.18, rng());
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const wob = 1 + 0.14 * Math.sin(x * 9 + seed) * Math.cos(z * 8 + y * 5);
    pos.setXYZ(i, x * sx * wob, y * sy * wob, z * sz * wob);
  }
  geo.computeVertexNormals();
  const g = new THREE.Group();
  addMesh(g, geo, mats.stone, 0, 0, 0);
  return g;
}

function makeMug(mats, scale = 1.0) {
  const g = new THREE.Group();
  // Main body (cone frustum)
  const body = addMesh(g, new THREE.CylinderGeometry(0.32, 0.28, 0.62, 18), mats.ceramic, 0, 0.31, 0);
  body.castShadow = true;
  // Gold rim & base band
  addMesh(g, new THREE.CylinderGeometry(0.335, 0.335, 0.075, 18), mats.gold, 0, 0.585, 0);
  addMesh(g, new THREE.CylinderGeometry(0.295, 0.295, 0.055, 18), mats.gold, 0, 0.04, 0);
  // Dark coffee/amber liquid surface inside rim
  const coffee = new THREE.MeshStandardMaterial({ roughness: 0.12 });
  SRGB(coffee.color, [0.34, 0.18, 0.06]);
  addMesh(g, new THREE.CylinderGeometry(0.27, 0.27, 0.02, 16), coffee, 0, 0.572, 0, false);
  // Curved handle (+X side)
  const handle = addMesh(g, new THREE.TorusGeometry(0.18, 0.052, 8, 16, Math.PI * 1.08), mats.ceramic, 0.30, 0.32, 0);
  handle.rotation.z = -Math.PI * 0.54;
  g.scale.setScalar(scale);
  return g;
}

function makeAmberDroplet(mats, radius = 0.16) {
  const rawGeo = new THREE.SphereGeometry(radius, 10, 8);
  const geo = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo;
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    y *= 1.28;
    if (y > 0) {
      x *= 0.72;
      z *= 0.72;
    }
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mats.amber);
  m.frustumCulled = false;
  m.castShadow = false;
  return m;
}

// Flame plume sculpted teardrop mesh with HDR orange-amber Fresnel/height shader
function makeFlamePlume(rx, ry, rz, seed) {
  const geo = new THREE.SphereGeometry(1, 20, 14);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i), uy = pos.getY(i), uz = pos.getZ(i);
    const u = (uy + 1.0) * 0.5; // 0 bottom -> 1 tip
    const prof = Math.pow(Math.max(0.0, Math.sin(u * Math.PI)), 0.65) * (1.0 - 0.35 * u);
    const ang = Math.atan2(uz, ux);
    const wob = 1.0 + 0.15 * Math.sin(ang * 3.0 + seed * 1.7);
    const sc = Math.max(0.08, prof) * wob;
    pos.setXYZ(i, ux * rx * sc, (u * 2.0 - 0.25) * rz * 0.5, uz * ry * sc);
  }
  geo.computeVertexNormals();
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uFade: { value: 0.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying float vHeight;
      varying vec3 vLocalPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vLocalPos = position;
        // approximate normalized height along plume
        vHeight = clamp(position.y / 2.2 + 0.25, 0.0, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uFade;
      uniform float uTime;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying float vHeight;
      void main() {
        if (uFade <= 0.005) discard;
        float facing = clamp(1.0 - abs(dot(normalize(vNormalW), normalize(vViewDir))), 0.0, 1.0);
        float rim = pow(facing, 1.12);
        // Deep vivid amber-orange (#FF6A00 -> #FFC233) fire shader — ZERO white clipping!
        vec3 cDeep = vec3(0.52, 0.055, 0.004);
        vec3 cMid  = vec3(1.10, 0.22, 0.012);
        vec3 cCore = vec3(1.34, 0.56, 0.04);
        vec3 col = mix(cDeep, cMid, smoothstep(0.05, 0.52, vHeight));
        col = mix(col, cCore, smoothstep(0.45, 0.95, vHeight) * (0.55 + 0.45 * (1.0 - facing)));
        // Subtle upward flicker shimmer
        float flick = 0.92 + 0.08 * sin(vHeight * 14.0 - uTime * 2.4);
        col *= flick;
        float alpha = clamp((0.30 + 0.68 * rim) * uFade, 0.0, 0.94);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = false;
  m.receiveShadow = false;
  m.frustumCulled = false;
  m.userData.mat = mat;
  return m;
}

// Translucent Fresnel shockwave dome shell (inner warm orange -> outer electric cyan rim)
function makeFresnelDome(radius = 1.0, innerSrgb = [1.0, 0.42, 0.06], rimSrgb = [0.34, 0.88, 1.0], strength = 2.6) {
  const innerCol = new THREE.Color();
  SRGB(innerCol, innerSrgb);
  const rimCol = new THREE.Color();
  SRGB(rimCol, rimSrgb);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uInner: { value: innerCol },
      uRim: { value: rimCol },
      uFade: { value: 0.0 },
      uStrength: { value: strength },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uInner;
      uniform vec3 uRim;
      uniform float uFade;
      uniform float uStrength;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      void main() {
        if (uFade <= 0.005) discard;
        float facing = clamp(1.0 - abs(dot(normalize(vNormalW), normalize(vViewDir))), 0.0, 1.0);
        float rim = pow(facing, 1.42);
        vec3 col = mix(uInner, uRim, smoothstep(0.12, 0.72, facing));
        float alpha = clamp(rim * 1.18 * uFade, 0.0, 0.88);
        gl_FragColor = vec4(col * uStrength * uFade, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 36, 20), mat);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.userData.mat = mat;
  return mesh;
}

// Bold beveled shockwave ring matching Blender create_shockwave_ring_mesh profile
function makeShockwaveRing(colorSrgb, tubeW = 0.24) {
  const segs = 64;
  const prof = [
    [1.0 - tubeW, -tubeW * 0.22],
    [1.0 - tubeW * 0.35, tubeW * 0.60],
    [1.0 + tubeW * 0.35, tubeW * 0.60],
    [1.0 + tubeW, -tubeW * 0.22],
  ];
  const positions = [];
  const indices = [];
  for (let i = 0; i <= segs; i++) {
    const th = (Math.PI * 2 * i) / segs;
    const ct = Math.cos(th), st = Math.sin(th);
    for (const [rad, py] of prof) {
      positions.push(ct * rad, py, st * rad);
    }
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 4, b = (i + 1) * 4;
    for (let j = 0; j < 3; j++) {
      indices.push(a + j, b + j, b + j + 1, a + j, b + j + 1, a + j + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const col = new THREE.Color();
  SRGB(col, colorSrgb);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: col },
      uFade: { value: 0.0 },
      uBoost: { value: 1.55 },
    },
    vertexShader: /* glsl */ `
      void main() {
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uFade;
      uniform float uBoost;
      void main() {
        if (uFade <= 0.005) discard;
        gl_FragColor = vec4(uColor * uBoost * uFade, uFade * 0.92);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false;
  m.castShadow = false;
  m.receiveShadow = false;
  m.userData.mat = mat;
  return m;
}

// Emissive floor blast crack decal at y=0.025 / 0.032 above hall_floor (zero z-fighting!)
function makeFloorBlastCracks(centerThree, zY = 0.025) {
  const rng = seededRng(42);
  const cx = centerThree[0], cz = centerThree[2];

  // 1. Scorched jagged disc at y=zY
  const scorchPos = [cx, zY, cz];
  const scorchIdx = [];
  const segs = 32;
  for (let i = 0; i < segs; i++) {
    const th = (Math.PI * 2 * i) / segs;
    const r = lerp(1.45, 2.35, rng());
    scorchPos.push(cx + Math.cos(th) * r, zY, cz + Math.sin(th) * r);
    scorchIdx.push(0, 1 + i, 1 + ((i + 1) % segs));
  }
  const scorchGeo = new THREE.BufferGeometry();
  scorchGeo.setAttribute("position", new THREE.Float32BufferAttribute(scorchPos, 3));
  scorchGeo.setIndex(scorchIdx);
  scorchGeo.computeVertexNormals();
  const scorchMat = new THREE.MeshStandardMaterial({
    roughness: 0.94,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  SRGB(scorchMat.color, [0.06, 0.04, 0.03]);
  const scorch = new THREE.Mesh(scorchGeo, scorchMat);
  scorch.frustumCulled = false;
  scorch.receiveShadow = true;
  scorch.castShadow = false;

  // 2. Jagged glowing molten ring + 16 radial cracks at y = zY + 0.007
  const z2 = zY + 0.007;
  const pos = [];
  const idx = [];
  const outerBase = 2.65, innerBase = 1.90;
  for (let i = 0; i < segs; i++) {
    const th = (Math.PI * 2 * i) / segs;
    const wob = lerp(0.86, 1.18, rng());
    pos.push(cx + Math.cos(th) * outerBase * wob, z2, cz + Math.sin(th) * outerBase * wob);
    pos.push(cx + Math.cos(th) * innerBase / Math.max(0.82, wob), z2, cz + Math.sin(th) * innerBase / Math.max(0.82, wob));
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 2, b = ((i + 1) % segs) * 2;
    idx.push(a + 1, a, b, a + 1, b, b + 1);
  }
  // 16 jagged radial cracks
  const nCracks = 16;
  for (let ci = 0; ci < nCracks; ci++) {
    const th = (Math.PI * 2 * ci) / nCracks + lerp(-0.14, 0.14, rng());
    const len = lerp(4.2, 7.2, rng());
    const w0 = lerp(0.32, 0.54, rng());
    const steps = 6;
    const baseVert = pos.length / 3;
    for (let si = 0; si <= steps; si++) {
      const u = si / steps;
      const rad = 2.25 + len * u;
      const ang = th + Math.sin(u * 5.0 + ci) * 0.08;
      const cw = w0 * (1.0 - 0.78 * u);
      const px = cx + Math.cos(ang) * rad, pz = cz + Math.sin(ang) * rad;
      const nx = -Math.sin(ang), nz = Math.cos(ang);
      pos.push(px + nx * cw, z2, pz + nz * cw);
      pos.push(px - nx * cw, z2, pz - nz * cw);
      if (si > 0) {
        const p0 = baseVert + (si - 1) * 2;
        const p1 = p0 + 1;
        const c0 = baseVert + si * 2;
        const c1 = c0 + 1;
        idx.push(p0, c0, c1, p0, c1, p1);
      }
    }
  }
  const crackGeo = new THREE.BufferGeometry();
  crackGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  crackGeo.setIndex(idx);
  crackGeo.computeVertexNormals();

  const crackCol = new THREE.Color();
  SRGB(crackCol, [0.95, 0.28, 0.02]);
  const crackMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: crackCol },
      uFade: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      void main() {
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uFade;
      void main() {
        if (uFade <= 0.005) discard;
        gl_FragColor = vec4(uColor * (2.4 * uFade), clamp(uFade, 0.0, 0.96));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const cracks = new THREE.Mesh(crackGeo, crackMat);
  cracks.frustumCulled = false;
  cracks.castShadow = false;
  cracks.receiveShadow = false;
  cracks.userData.mat = crackMat;

  const g = new THREE.Group();
  g.add(scorch);
  g.add(cracks);
  g.userData.crackMat = crackMat;
  return g;
}

// Sculpted silver-cyan additive motion ribbon trail (double-layered: wide vivid cyan + white-hot core)
function makeRibbonTrail(ptsCtrlB, widthHead = 0.42, widthTail = 0.06, segments = 38) {
  const samples = [];
  for (let i = 0; i <= segments; i++) {
    samples.push(new THREE.Vector3(...blenderToThree(sampleSpline(ptsCtrlB, i / segments))));
  }
  const bias = new THREE.Vector3(...blenderToThree([0.0, -0.65, 0.76])).normalize();
  const frames = [];
  for (let i = 0; i <= segments; i++) {
    const p = samples[i];
    let tang;
    if (i === 0) tang = samples[1].clone().sub(p);
    else if (i === segments) tang = p.clone().sub(samples[i - 1]);
    else tang = samples[i + 1].clone().sub(samples[i - 1]);
    if (tang.lengthSq() < 1e-8) tang.set(0, 0.1, 1);
    tang.normalize();
    let nrm = bias.clone().addScaledVector(tang, -bias.dot(tang));
    if (nrm.lengthSq() < 1e-6) nrm = new THREE.Vector3(0, 1, 0).cross(tang);
    nrm.normalize();
    const side = new THREE.Vector3().crossVectors(tang, nrm).normalize();
    const u = i / segments;
    const ang = 0.82 * Math.sin(u * Math.PI * 1.15) + (u - 0.5) * 0.45;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const sideRot = side.clone().multiplyScalar(ca).addScaledVector(nrm, sa).normalize();
    frames.push({ p, side: sideRot, nrm });
  }

  // Build 2 slim crossed ribbon layers so trails read sleek & electric (NOT opaque toothpaste snakes!)
  const positions = [];
  const uvs = [];
  const indices = [];
  const layers = [
    { widthMul: 0.56, biasOff: 0.0, twistFlip: false },
    { widthMul: 0.42, biasOff: 0.0, twistFlip: true },
  ];
  let vOffset = 0;

  for (const layer of layers) {
    for (let i = 0; i <= segments; i++) {
      const { p, side, nrm } = frames[i];
      const u = i / segments;
      let taper = widthTail + (widthHead - widthTail) * Math.pow(Math.sin(u * Math.PI * 0.90), 0.72);
      if (i === segments) taper = widthHead * 0.16;
      const hw = 0.42 * taper * layer.widthMul;
      // For cross layer, swap side <-> nrm for omnidirectional 3D visibility
      const dir = layer.twistFlip ? nrm : side;
      const vl = p.clone().addScaledVector(dir, hw);
      const vr = p.clone().addScaledVector(dir, -hw);
      positions.push(vl.x, vl.y, vl.z, vr.x, vr.y, vr.z);
      uvs.push(u, 0.0, u, 1.0);
    }
    for (let i = 0; i < segments; i++) {
      const a = vOffset + i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, d, a, d, c);
    }
    vOffset += (segments + 1) * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uFade: { value: 0.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uFade;
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        if (uFade <= 0.005) discard;
        // Tail (u=0) fades smoothly -> head (u=1) vivid
        float headRamp = smoothstep(0.0, 0.84, vUv.x);
        // Cross-width: brilliant white-cyan core (#E8FBFF) -> vivid electric cyan (#24D4FF) edge
        float centerDist = abs(vUv.y - 0.5) * 2.0;
        float coreMask = pow(clamp(1.0 - centerDist, 0.0, 1.0), 1.75);
        vec3 edgeCol = vec3(0.18, 1.72, 3.05);
        vec3 coreCol = vec3(2.20, 2.88, 3.20);
        vec3 col = mix(edgeCol, coreCol, coreMask);
        // Subtle speed pulse shimmer along trail
        float pulse = 0.90 + 0.10 * sin(vUv.x * 28.0 - uTime * 5.5);
        col *= (0.75 + 0.65 * coreMask) * pulse;
        float alpha = clamp(headRamp * uFade * (0.34 + 0.62 * coreMask), 0.0, 0.92);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.userData.mat = mat;
  return mesh;
}

// Subtle glowing-blue-eye glint sprites for Speedster hero portrait (f=59..69)
function makeEyeGlowGroup() {
  const g = new THREE.Group();
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d");
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
  grad.addColorStop(0.0, "rgba(235, 252, 255, 1.0)");
  grad.addColorStop(0.28, "rgba(96, 224, 255, 0.95)");
  grad.addColorStop(0.62, "rgba(30, 140, 255, 0.48)");
  grad.addColorStop(1.0, "rgba(20, 80, 255, 0.0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;

  const mat = new THREE.SpriteMaterial({
    map: tex,
    color: 0xffffff,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
  });
  // Left/right eye glints in character local space (+Z front, Y~4.65)
  for (const sx of [-0.24, 0.24]) {
    const sp = new THREE.Sprite(mat.clone());
    sp.position.set(sx, 4.65, 0.78);
    sp.scale.set(0.56, 0.40, 1.0);
    sp.userData.baseOpacity = 0.40;
    g.add(sp);
  }
  // Soft visor lens sheen
  const sheen = new THREE.Sprite(mat.clone());
  sheen.position.set(0, 4.64, 0.74);
  sheen.scale.set(1.45, 0.52, 1.0);
  sheen.userData.baseOpacity = 0.24;
  g.add(sheen);
  g.userData.sprites = g.children;
  g.visible = false;
  return g;
}

// Extra decorative great-hall features: 4 column torches + gothic rose window on back wall
function makeHallExtras(renderer) {
  const g = new THREE.Group();
  g.name = "HallExtras";

  // 1. Gothic Rose Window glow on back wall (Three z = -19.15, above door archway)
  const winCanvas = document.createElement("canvas");
  winCanvas.width = 256;
  winCanvas.height = 256;
  const wctx = winCanvas.getContext("2d");
  const cx = 128, cy = 128;
  const bg = wctx.createRadialGradient(cx, cy, 8, cx, cy, 122);
  bg.addColorStop(0.0, "#fff4cf");
  bg.addColorStop(0.32, "#ffcf6e");
  bg.addColorStop(0.62, "#f28c38");
  bg.addColorStop(0.85, "#c24c24");
  bg.addColorStop(1.0, "#2a120c");
  wctx.fillStyle = bg;
  wctx.fillRect(0, 0, 256, 256);
  // Mullion tracery
  wctx.strokeStyle = "#1c120c";
  wctx.lineWidth = 8;
  wctx.beginPath(); wctx.arc(cx, cy, 120, 0, Math.PI * 2); wctx.stroke();
  wctx.lineWidth = 5;
  wctx.beginPath(); wctx.arc(cx, cy, 52, 0, Math.PI * 2); wctx.stroke();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    wctx.beginPath();
    wctx.moveTo(cx + Math.cos(a) * 22, cy + Math.sin(a) * 22);
    wctx.lineTo(cx + Math.cos(a) * 118, cy + Math.sin(a) * 118);
    wctx.stroke();
  }
  const winTex = new THREE.CanvasTexture(winCanvas);
  winTex.colorSpace = THREE.SRGBColorSpace;
  const winMat = new THREE.MeshStandardMaterial({
    map: winTex,
    emissiveMap: winTex,
    emissive: new THREE.Color(1, 0.95, 0.85),
    emissiveIntensity: 1.35,
    roughness: 0.5,
  });
  const rose = new THREE.Mesh(new THREE.CircleGeometry(2.25, 32), winMat);
  rose.position.set(0, 12.2, -19.1);
  rose.frustumCulled = false;
  g.add(rose);

  // 2. Four column torches / braziers at (±8.7, -8.0/8.0, 5.2) Blender -> Three (±8.7, 5.2, +8.0 / -8.0)
  const sconceMat = new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.78 });
  SRGB(sconceMat.color, [0.22, 0.20, 0.20]);
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 });
  const torchPositions = [
    [-8.75, 5.2, 8.0], [8.75, 5.2, 8.0],
    [-8.75, 5.2, -8.0], [8.75, 5.2, -8.0],
  ];
  const flames = [];
  for (const [tx, ty, tz] of torchPositions) {
    // Basin
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.20, 0.28, 12), sconceMat);
    bowl.position.set(tx, ty, tz);
    bowl.frustumCulled = false;
    g.add(bowl);
    // Flame teardrop
    const fGeo = new THREE.SphereGeometry(0.26, 12, 10);
    fGeo.scale(0.85, 1.55, 0.85);
    const fl = new THREE.Mesh(fGeo, flameMat);
    fl.position.set(tx, ty + 0.42, tz);
    fl.frustumCulled = false;
    g.add(fl);
    flames.push(fl);
  }
  g.userData = { winMat, flameMat, flames };
  return g;
}

function cloneDogFromPack(renderer) {
  const src = renderer.packs.world_props?.map?.get("env_dog");
  if (!src) return new THREE.Group();
  const dog = cloneAssetWithTunedMaterials(src, { castShadow: true });
  tuneObjectMaterials(dog, { castShadow: true, receiveShadow: true, frustumCulled: false });
  return dog;
}

function cloneFireballFromPack(renderer, tintSrgb = [1.0, 0.36, 0.04]) {
  const src = renderer.packs.vfx_props?.map?.get("vfx_fireball");
  if (!src) return new THREE.Group();
  const fb = cloneAssetWithTunedMaterials(src, { isVfx: true });
  tuneObjectMaterials(fb, { castShadow: false, receiveShadow: false, frustumCulled: false });
  return fb;
}

function cloneBurstFromPack(renderer) {
  const src = renderer.packs.vfx_props?.map?.get("vfx_impact_burst");
  if (!src) return new THREE.Group();
  const b = cloneAssetWithTunedMaterials(src, { isVfx: true });
  tuneObjectMaterials(b, { castShadow: false, receiveShadow: false, frustumCulled: false });
  return b;
}

function cloneSmokeFromPack(renderer) {
  const src = renderer.packs.vfx_props?.map?.get("vfx_smoke_puff");
  if (!src) return new THREE.Group();
  const s = cloneAssetWithTunedMaterials(src, { isVfx: true });
  tuneObjectMaterials(s, { castShadow: false, receiveShadow: false, frustumCulled: false });
  return s;
}

// ---------------------------------------------------------------------------
// Scene 1 State Builder (lazy-initialized on first choreo call per subshot)
// ---------------------------------------------------------------------------
function ensureHallState(st, renderer) {
  if (st._spd) return st._spd;
  const root = new THREE.Group();
  root.name = "SpeedsterHallExtras";
  st.group.add(root);

  const mats = createDebrisMaterials();
  const extras = makeHallExtras(renderer);
  root.add(extras);

  // Dog
  const dog = cloneDogFromPack(renderer);
  root.add(dog);

  // Fireball + Impact Burst + 5 Fire Wall Plumes
  const fireball = cloneFireballFromPack(renderer);
  root.add(fireball);
  const impactBurst = cloneBurstFromPack(renderer);
  root.add(impactBurst);

  const fwSpecs = [
    [-2.4, 15.2, 3.8, 2.05, 1.35, 5.2, 0.15, 1],
    [0.0, 15.6, 4.4, 2.55, 1.50, 6.2, 0.0, 2],
    [2.4, 15.2, 3.8, 2.05, 1.35, 5.2, -0.15, 3],
    [-1.2, 16.2, 4.8, 1.85, 1.20, 5.6, 0.08, 4],
    [1.2, 16.2, 4.8, 1.85, 1.20, 5.6, -0.08, 5],
  ];
  const fwPlumes = fwSpecs.map(([bx, by, bz, rx, ry, rz, yaw, sd]) => {
    const pl = makeFlamePlume(rx, ry, rz, sd);
    pl.position.set(...blenderToThree([bx, by, bz]));
    pl.rotation.y = yaw;
    root.add(pl);
    return { mesh: pl, mat: pl.userData.mat, basePos: blenderToThree([bx, by, bz]), yaw, seed: sd };
  });

  // Double Fresnel shockwave dome
  const domeOuter = makeFresnelDome(1.0, [1.0, 0.42, 0.06], [0.34, 0.88, 1.0], 1.50);
  const domeInner = makeFresnelDome(0.74, [0.45, 0.90, 1.0], [1.0, 0.55, 0.12], 1.18);
  const domeCenterT = blenderToThree([0.0, 14.5, 4.5]);
  domeOuter.position.set(...domeCenterT);
  domeInner.position.set(...domeCenterT);
  root.add(domeOuter, domeInner);

  // 3 Concentric shockwave rings
  const ring1 = makeShockwaveRing([1.0, 0.56, 0.12], 0.24);
  ring1.position.set(...blenderToThree([0.0, 14.5, 0.24]));
  const ring2 = makeShockwaveRing([0.38, 0.90, 1.0], 0.24);
  ring2.position.set(...blenderToThree([0.0, 14.0, 3.6]));
  applyBlenderEuler(ring2, 78, 8, 0);
  const ring3 = makeShockwaveRing([1.0, 0.70, 0.18], 0.22);
  ring3.position.set(...blenderToThree([0.0, 13.2, 6.3]));
  applyBlenderEuler(ring3, 72, -10, 0);
  root.add(ring1, ring2, ring3);

  // Floor cracks decal (z=+0.025 above hall_floor -> Three y=0.025)
  const floorCracks = makeFloorBlastCracks(blenderToThree([0.0, 14.5, 0.0]), 0.025);
  root.add(floorCracks);

  // Debris objects (4 chairs + 5 books + 4 planks + 5 stones + 4 mugs + 20 embers = 42 items!)
  const debris = [];
  for (const d of DEBRIS_DEFS) {
    let obj;
    if (d.kind === "chair") {
      obj = makeChair(mats, d.scale || 0.5);
    } else if (d.kind === "book") {
      const idx = debris.filter((x) => x.kind === "book").length;
      obj = makeBook(d.col, mats, 1.05);
      d.r0 = [0, 0, idx * 35];
      d.r1 = [25 + idx * 18, -32 + idx * 22, 40 * idx];
      d.drift = [0.12 * (idx % 2 === 0 ? 1 : -1), 0.09, 0.11];
      d.spin = [6, -5, 7];
      d.p_resume = [d.p1[0] * 1.9, d.p1[1] - 6.5, d.p1[2] + 3.6];
      d.r_resume = [220, -190, 240 * (idx + 1)];
    } else if (d.kind === "plank") {
      const idx = debris.filter((x) => x.kind === "plank").length;
      obj = makePlank(mats, d.len, 0.36, 0.16);
      d.r0 = [0, 0, d.yaw1];
      d.r1 = [18 * (idx % 2 === 0 ? 1 : -1), d.roll1, d.yaw1 + 25];
      d.drift = [0.14, 0.07, 0.10];
      d.spin = [5, -4, 4];
      d.p_resume = [d.p1[0] + (d.p1[0] >= 0 ? 3.5 : -3.5), d.p1[1] - 7.5, d.p1[2] + 4.5];
      d.r_resume = [200, d.roll1 + 180, d.yaw1 + 190];
    } else if (d.kind === "stone") {
      const idx = debris.filter((x) => x.kind === "stone").length;
      obj = makeStoneChunk(mats, d.seed, d.scale || 0.8);
      d.r0 = [idx * 20, 0, idx * 30];
      d.r1 = [45 + idx * 14, -35, 60 + idx * 20];
      d.drift = [0.10 * (idx % 2 === 0 ? 1 : -1), 0.08, 0.09];
      d.spin = [-5, 6, 4];
      d.p_resume = [d.p1[0] + (d.p1[0] >= 0 ? 4.2 : -4.2), d.p1[1] - 5.5, d.p1[2] + 4.0];
      d.r_resume = [210, -160, 195];
    } else if (d.kind === "mug") {
      const idx = debris.filter((x) => x.kind === "mug").length;
      obj = makeMug(mats, d.scale || 1.0);
      d.r0 = [0, 0, idx * 50];
      d.r1 = [28 * (idx % 2 === 0 ? 1 : -1), 185, 90 * idx];
      d.drift = [0.08, 0.06, 0.09];
      d.spin = [6, 5, 4];
      d.p_resume = [d.p1[0] * 2.0 + 1.5, d.p1[1] - 5.0, d.p1[2] + 3.5];
      d.r_resume = [240, 420, 180];
    }
    obj.visible = false;
    root.add(obj);
    debris.push({
      obj,
      kind: d.kind,
      name: d.name,
      p0: d.p0,
      p1: d.p1,
      r0: d.r0,
      r1: d.r1,
      drift: d.drift,
      spin: d.spin,
      p_resume: d.p_resume,
      r_resume: d.r_resume,
    });
  }

  // 20 Glowing amber embers
  const embRng = seededRng(777);
  const embGeo = new THREE.SphereGeometry(1, 10, 8);
  for (let i = 0; i < EMBER_SPECS.length; i++) {
    const [p1, rad] = EMBER_SPECS[i];
    const em = new THREE.Mesh(embGeo, mats.ember);
    em.scale.setScalar(rad);
    em.frustumCulled = false;
    em.visible = false;
    root.add(em);
    const p0 = [p1[0] * 0.25, 12.5 + (p1[1] - 12.5) * 0.35, 4.5 + (p1[2] - 4.5) * 0.35];
    debris.push({
      obj: em,
      kind: "ember",
      name: `Ember_${i}`,
      p0,
      p1,
      r0: [0, 0, 0],
      r1: [0, 0, 0],
      drift: [lerp(-0.18, 0.18, embRng()), lerp(0.05, 0.22, embRng()), lerp(0.08, 0.22, embRng())],
      spin: [0, 0, 0],
      p_resume: [p1[0] * 2.4, p1[1] - 6.0, p1[2] + lerp(1.5, 4.0, embRng())],
      r_resume: [0, 0, 0],
    });
  }

  // Girl's hovering threat chair (Save 3 comedy beat)
  const chairGirl = makeChair(mats, 0.50);
  chairGirl.visible = false;
  root.add(chairGirl);

  // Dad's floating golden mug + 10 amber droplets
  const dadMug = makeMug(mats, 1.25);
  dadMug.visible = false;
  root.add(dadMug);
  const amberDroplets = DROP_OFFSETS.map(([dx, dy, dz, rad], i) => {
    const dr = makeAmberDroplet(mats, rad);
    dr.visible = false;
    root.add(dr);
    return { obj: dr, dx, dy, dz, idx: i };
  });

  // Sculpted silver-cyan ribbon trails (16 trails)
  const ribbons = RIBBON_SPECS.map(([name, ptsCtrl, fApp, fEnd, wHead]) => {
    const mesh = makeRibbonTrail(ptsCtrl, wHead, 0.08, 38);
    root.add(mesh);
    return { mesh, mat: mesh.userData.mat, fApp, fEnd, name };
  });

  // Resume smoke puffs (6 billowing puffs for Beat 8)
  const smokeSpecs = [
    [[-5.2, 12.4, 3.2], 4.8], [[5.2, 12.4, 3.5], 4.6],
    [[0.0, 13.4, 8.6], 5.2], [[-3.2, 11.8, 7.4], 4.0],
    [[3.4, 12.0, 7.2], 4.2], [[0.0, 13.8, 2.2], 4.6],
  ];
  const resumeSmokes = smokeSpecs.map(([sp, smax], idx) => {
    const sm = cloneSmokeFromPack(renderer);
    // Dark charred smoke for Beat 8 Time Resume (fiery amber-orange vs dark charred smoke!)
    sm.traverse((o) => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!m) continue;
        SRGB(m.color, [0.20, 0.18, 0.18]);
        SRGB(m.emissive, [0.18, 0.07, 0.03]);
        m.emissiveIntensity = 0.14;
        m.opacity = 0.94;
        m.depthWrite = false;
        m.side = THREE.DoubleSide;
      }
    });
    sm.visible = false;
    root.add(sm);
    return { mesh: sm, sp, smax, idx };
  });

  // Safe arrival ripple ring at f=231..242
  const safeRing = makeShockwaveRing([0.40, 0.90, 1.0], 0.08);
  safeRing.position.set(...blenderToThree([-6.8, -5.5, 0.25]));
  safeRing.visible = false;
  root.add(safeRing);

  // Speedster eye glow sprites (attached to speedster container later in choreo)
  const eyeGlow = makeEyeGlowGroup();

  // Dedicated dynamic lights for Hall scene
  const lights = {
    fireCore: new THREE.PointLight(0xff6410, 0, 52, 2.0),
    fireBack: new THREE.PointLight(0xff5408, 0, 60, 2.0),
    spdFill: new THREE.PointLight(0xd8f4ff, 0, 26, 2.0),
    safeFill: new THREE.PointLight(0xc8f0ff, 0, 28, 2.0),
    torches: [
      new THREE.PointLight(0xffc066, 14, 26, 2.0),
      new THREE.PointLight(0xffc066, 14, 26, 2.0),
      new THREE.PointLight(0xffc066, 14, 26, 2.0),
      new THREE.PointLight(0xffc066, 14, 26, 2.0),
    ],
  };
  root.add(lights.fireCore, lights.fireBack, lights.spdFill, lights.safeFill);
  lights.torches.forEach((tl, i) => {
    const tp = extras.userData.flames[i].position;
    tl.position.set(tp.x, tp.y + 0.2, tp.z);
    root.add(tl);
  });

  // Attach eye glow group to speedster
  const spdEntry = st.chars.get("speedster");
  if (spdEntry) {
    spdEntry.el.container.add(eyeGlow);
  }

  const extraLights = {
    keyColor: new THREE.Color(),
    rimColor: new THREE.Color(),
    fillColor: new THREE.Color(),
    hemiSky: new THREE.Color(),
    hemiGround: new THREE.Color(),
    torCol: new THREE.Color(),
  };

  st._spd = {
    root,
    mats,
    extras,
    dog,
    fireball,
    impactBurst,
    fwPlumes,
    domeOuter,
    domeInner,
    ring1,
    ring2,
    ring3,
    floorCracks,
    debris,
    chairGirl,
    dadMug,
    amberDroplets,
    ribbons,
    resumeSmokes,
    safeRing,
    eyeGlow,
    lights,
    extraLights,
  };
  return st._spd;
}

function evalHallMood(f) {
  if (f < 42) {
    return {
      ambCol: [0.50, 0.37, 0.22], ambStr: 0.84,
      skyCol: [0.12, 0.10, 0.08], skyStr: 0.85,
      keyCol: [1.0, 0.86, 0.58], keyEn: 2.15,
      rimCol: [1.0, 0.80, 0.48], rimEn: 1.0,
      fillCol: [1.0, 0.94, 0.84], fillEn: 0.68,
      hemiSky: [1.0, 0.91, 0.74], hemiGnd: [0.52, 0.36, 0.22], hemiEn: 0.90,
      torchCol: [1.0, 0.76, 0.38], torchEn: 15.0,
      fireEn: 0.0, backEn: 0.0,
      spdFillEn: 10.0, safeFillEn: 8.0,
      fireS: 0.001, domeFade: 0.0,
      exposure: 0.92,
      roseEmissive: 1.10,
    };
  }
  if (f <= 53) {
    const peak = (f >= 43 && f <= 48) ? 1.0 : 0.74;
    return {
      ambCol: [0.68, 0.28, 0.05], ambStr: 0.82 * peak,
      skyCol: [0.24, 0.08, 0.015], skyStr: 0.88,
      keyCol: [1.0, 0.56, 0.16], keyEn: 2.0 * peak,
      rimCol: [1.0, 0.36, 0.03], rimEn: 2.1 * peak,
      fillCol: [1.0, 0.64, 0.30], fillEn: 0.68 * peak,
      hemiSky: [1.0, 0.58, 0.20], hemiGnd: [0.55, 0.20, 0.04], hemiEn: 0.88 * peak,
      torchCol: [1.0, 0.50, 0.12], torchEn: 16.0 * peak,
      fireEn: 150.0 * peak, backEn: 95.0 * peak,
      spdFillEn: 18.0 * peak, safeFillEn: 14.0 * peak,
      fireS: lerp(0.35, 1.42, easeOutCubic(clamp01((f - 42) / 11.0))),
      domeFade: 0.82 * peak,
      exposure: 0.94,
      roseEmissive: 1.85,
    };
  }
  if (f <= 233) {
    const pulse = 1.0 + 0.06 * Math.sin((f - 54) * 0.11);
    return {
      // Crisp cool slate-cyan hall (#1E4D6B/#5EE8FF) vs deep vivid amber-orange fire (#FF6A00/#FFC233) — zero whiteout!
      ambCol: [0.10, 0.32, 0.52], ambStr: 0.96,
      skyCol: [0.06, 0.19, 0.30], skyStr: 0.96,
      keyCol: [0.64, 0.92, 1.0], keyEn: 1.42,
      rimCol: [1.0, 0.36, 0.0], rimEn: 1.75 * pulse,
      fillCol: [0.30, 0.80, 1.0], fillEn: 0.82,
      hemiSky: [0.28, 0.78, 1.0], hemiGnd: [0.07, 0.22, 0.34], hemiEn: 0.80,
      torchCol: [0.26, 0.80, 1.0], torchEn: 7.0,
      fireEn: 125.0 * pulse, backEn: 75.0 * pulse,
      spdFillEn: 34.0, safeFillEn: 24.0,
      fireS: lerp(1.32, 1.46, (f - 54) / 179.0),
      domeFade: 0.78,
      exposure: 0.90,
      roseEmissive: 0.45,
    };
  }
  // Phase D (f=234..251): Time Resumes roaring amber-orange blast vs dark charred smoke (NOT white flashbang!)
  const surge = 1.0 + 0.18 * Math.pow(Math.sin((f - 234) * 0.75), 2);
  return {
    ambCol: [0.68, 0.28, 0.05], ambStr: 0.84 * surge,
    skyCol: [0.22, 0.08, 0.015], skyStr: 0.90 * surge,
    keyCol: [1.0, 0.54, 0.14], keyEn: 2.05 * surge,
    rimCol: [1.0, 0.34, 0.02], rimEn: 2.35 * surge,
    fillCol: [1.0, 0.64, 0.28], fillEn: 0.72 * surge,
    hemiSky: [1.0, 0.55, 0.18], hemiGnd: [0.58, 0.20, 0.04], hemiEn: 0.86 * surge,
    torchCol: [1.0, 0.48, 0.10], torchEn: 15.0,
    fireEn: 230.0 * surge, backEn: 140.0 * surge,
    spdFillEn: 0.0, safeFillEn: 0.0,
    fireS: lerp(1.46, 4.85, easeOutCubic(clamp01((f - 234) / 17.0))),
    domeFade: 0.88 * (1.0 - 0.14 * (f - 234) / 17.0),
    exposure: 0.95,
    roseEmissive: 1.6,
  };
}

// ---------------------------------------------------------------------------
// Subshot 1: Hall_Blast_BulletTime Choreography & Camera
// ---------------------------------------------------------------------------
function hallCharOverride(c, ctx) {
  const f = ctx.globalFrame;
  const cid = c.id;

  if (cid === "speedster") {
    const bp = samplePiecewiseSegments(SPD_SEGMENTS, f);
    const p = blenderToThree(bp);
    if (f >= 228) p[1] = -60.0; // vanish cleanly so f228 & f238 show EMPTY hall!

    let yaw = -12.0;
    if (f < 42) yaw = -14.0;
    else if (f < 54) yaw = lerp(-14.0, 16.0, (f - 42) / 11.0);
    else if (f <= 69) yaw = lerp(0.0, -6.0, (f - 54) / 15.0);
    else if (f <= 172) {
      // 3/4 toward camera punching toward girl/chair on the right during Save 3 (zero back-turn!)
      if (f >= 158 && f <= 172) yaw = 28.0;
      else yaw = -12.0;
    } else yaw = -12.0;

    const poseRaw = evalSchedule(SPD_POSES, f);
    const poseState = resolvePoseWithGround(poseRaw);
    const expr = evalSchedule(SPD_FACES, f);
    return { pos: p, yawDeg: yaw, poseState, expr };
  }

  // Victims vanish immediately after their save window (EMPTY hall by f228 & f238!)
  if (
    (cid === "kid" && f >= 145) ||
    (cid === "girl" && f >= 186) ||
    (cid === "dad" && f >= 214) ||
    (cid === "grandma" && f >= 228)
  ) {
    return {
      pos: [0, -60.0, 0],
      yawDeg: 0,
      poseState: resolvePoseWithGround("idle"),
      expr: "idle",
    };
  }

  // Victims
  const segs = VICTIM_SEGMENTS[cid];
  const bp = samplePiecewiseSegments(segs, f);
  const p = blenderToThree(bp);
  if (f >= 234) p[1] = -60.0;

  const rotDef = VICTIM_ROT_DEFS[cid];
  const tDone =
    (cid === "kid" && f >= 145) ||
    (cid === "girl" && f >= 186) ||
    (cid === "dad" && f >= 214) ||
    (cid === "grandma" && f >= 233);
  const tFrozen =
    f >= 54 && !tDone && (
      (cid === "kid" && f < 130) ||
      (cid === "girl" && f < 172) ||
      (cid === "dad" && f < 201) ||
      (cid === "grandma" && f < 222)
    );
  if (f < 42) {
    // Calm hall facing camera/group
    const restYaw = cid === "kid" ? 14 : cid === "girl" ? -18 : cid === "dad" ? 24 : -22;
    return {
      pos: p,
      yawDeg: restYaw,
      poseState: resolvePoseWithGround(evalSchedule(VICTIM_POSES[cid], f)),
      expr: evalSchedule(VICTIM_FACES[cid], f),
    };
  }
  if (f < 54) {
    const rawPose = f < 44 ? "shock" : "shock";
    return {
      pos: p,
      yawDeg: 0,
      poseState: resolvePoseWithGround(rawPose),
      expr: "shocked",
    };
  }
  // Frozen / carried / safe zone
  let expr = evalSchedule(VICTIM_FACES[cid], f);
  let poseRaw = evalSchedule(VICTIM_POSES[cid], f);
  // Face camera/front-angle once delivered to safe zone
  let yawDeg = tDone ? (cid === "kid" ? 8 : cid === "girl" ? -10 : cid === "dad" ? 12 : -8) : 0;

  // Apply subtle frozen/grounded wobble via pos.y and small tilt using pose
  const poseState = resolvePoseWithGround(poseRaw);
  // For frozen/airborne victims, don't let ground solver snap them—keep rootZ near 0!
  if (tFrozen) {
    const wob = 1.2 * Math.sin((f - 54) * 0.04);
    poseState.pose = {
      ...poseState.pose,
      Torso: [-6 + wob * 1.4, 0, wob * 1.2],
    };
    poseState.rootZ = 0.0;
  }
  return { pos: p, yawDeg, poseState, expr };
}

function hallChoreo({ renderer, st, globalFrame: f, camPos: rawCamPos, camLook: rawCamLook }) {
  const s = ensureHallState(st, renderer);
  const md = evalHallMood(f);

  // --- 1. Lighting & Atmosphere ---
  if (renderer.bloomPass) {
    renderer.bloomPass.threshold = 2.45;
    renderer.bloomPass.strength = f >= 234 ? 0.20 : 0.16;
    renderer.bloomPass.radius = 0.40;
  }
  renderer.renderer.toneMappingExposure = md.exposure;

  const L = renderer.lighting;
  SRGB(L.keyLight.color, md.keyCol);
  L.keyLight.intensity = md.keyEn;
  if (f < 42) {
    L.keyLight.position.set(-18, 30, 22);
    L.keyLight.target.position.set(0, 2.5, -4);
  } else {
    // Back-top-fire lit key so silhouettes & hall stones catch fire-gold rim
    L.keyLight.position.set(-16, 28, -18);
    L.keyLight.target.position.set(0, 2.5, 2);
  }
  SRGB(L.rimLight.color, md.rimCol);
  L.rimLight.intensity = md.rimEn;
  L.rimLight.position.set(12, 24, -34);
  L.rimLight.target.position.set(0, 3.5, -4);

  SRGB(L.fillLight.color, md.fillCol);
  L.fillLight.intensity = md.fillEn;
  L.fillLight.position.set(-14, 18, 28);
  L.fillLight.target.position.set(0, 3.0, 2);

  SRGB(L.hemiLight.color, md.hemiSky);
  SRGB(L.hemiLight.groundColor, md.hemiGnd);
  L.hemiLight.intensity = md.hemiEn;

  // Sky dome interior backdrop
  SRGB(L.skyUniforms.uHorizon.value, md.skyCol);
  SRGB(L.skyUniforms.uMid.value, md.skyCol);
  SRGB(L.skyUniforms.uZenith.value, [md.skyCol[0] * 0.5, md.skyCol[1] * 0.5, md.skyCol[2] * 0.55]);
  SRGB(L.skyUniforms.uGround.value, [md.skyCol[0] * 0.4, md.skyCol[1] * 0.4, md.skyCol[2] * 0.4]);

  // Scene background / fog for interior depth haze
  renderer.scene.fog = new THREE.Fog(new THREE.Color(...md.skyCol), 34, 110);

  // Dynamic lights
  s.lights.fireCore.intensity = md.fireEn;
  s.lights.fireBack.intensity = md.backEn;
  s.lights.spdFill.intensity = md.spdFillEn;
  s.lights.safeFill.intensity = md.safeFillEn;
  SRGB(s.lights.safeFill.color, [0.82, 0.94, 1.0]);
  s.lights.safeFill.position.set(-6.8, 5.4, 9.0);
  for (const tl of s.lights.torches) {
    SRGB(tl.color, md.torchCol);
    tl.intensity = md.torchEn;
  }
  // Torch flames visual tint + flicker
  SRGB(s.extras.userData.flameMat.color, md.torchCol);
  s.extras.userData.flameMat.color.multiplyScalar(f <= 53 ? 2.2 : 2.4);
  s.extras.userData.winMat.emissiveIntensity = md.roseEmissive;
  SRGB(s.extras.userData.winMat.emissive, f >= 54 && f <= 233 ? [0.55, 0.85, 1.0] : [1.0, 0.92, 0.72]);

  // Speedster fill light tracks between camera & speedster during bullet time
  const spdEntry = st.chars.get("speedster");
  const spdPos = spdEntry ? spdEntry.el.container.position : new THREE.Vector3(-2, 0, 3.8);
  if (f >= 54 && f <= 233) {
    s.lights.spdFill.color.set(0xd8f4ff);
    s.lights.spdFill.position.set(
      spdPos.x * 0.45 + rawCamPos.x * 0.55,
      Math.max(3.8, spdPos.y + 4.4),
      spdPos.z * 0.45 + rawCamPos.z * 0.55
    );
  } else {
    s.lights.spdFill.position.set(-2, 5.2, 7.8);
  }

  // --- 2. Fireball, Impact Burst & Fire Wall Plumes ---
  const fs = md.fireS;
  s.fireball.visible = f >= 42;
  if (s.fireball.visible) {
    s.fireball.position.set(0, 4.5, -14.5);
    s.fireball.scale.setScalar(fs);
    s.fireball.rotation.y = f >= 54 && f <= 233 ? f * 0.025 : f * 0.14;
  }

  let ibS = 0.001;
  if (f >= 42 && f <= 53) ibS = lerp(0.25, 2.6, easeOutCubic((f - 42) / 11.0));
  else if (f >= 54 && f <= 233) ibS = 2.6 + 0.22 * ((f - 54) / 179.0);
  else if (f >= 234) ibS = lerp(2.6, 6.8, easeOutCubic((f - 234) / 17.0));
  s.impactBurst.visible = f >= 42;
  if (s.impactBurst.visible) {
    s.impactBurst.position.set(0, 1.2, -14.0);
    s.impactBurst.scale.setScalar(ibS);
    s.impactBurst.rotation.y = f * 0.08;
  }

  const fwVis = f < 42 ? 0.0 : (f <= 53 ? 0.95 : (f <= 233 ? 0.90 + 0.08 * Math.sin((f - 54) * 0.13) : 1.0));
  for (let i = 0; i < s.fwPlumes.length; i++) {
    const pl = s.fwPlumes[i];
    pl.mat.uniforms.uFade.value = fwVis;
    pl.mat.uniforms.uTime.value = f * 0.06;
    if (f < 42) {
      pl.mesh.visible = false;
    } else {
      pl.mesh.visible = true;
      const [fx, fy, fz] = pl.basePos;
      if (f <= 53) {
        const sc = lerp(0.40, 1.25, easeOutCubic((f - 42) / 11.0));
        pl.mesh.position.set(fx, fy, fz);
        pl.mesh.scale.set(sc, sc * 1.05, sc);
      } else if (f <= 233) {
        const sc = lerp(1.25, 1.62, (f - 54) / 179.0);
        const sway = 0.10 * Math.sin((f - 54) * 0.08 + i * 1.3);
        pl.mesh.position.set(fx + sway * Math.cos(pl.yaw), fy, fz);
        pl.mesh.scale.set(sc, sc * 1.06, sc);
      } else {
        // Erupting tall curtain of fire across the archway during Time Resume
        const sc = lerp(1.62, 3.45, easeOutCubic((f - 234) / 17.0));
        pl.mesh.position.set(fx * 1.15, fy + 0.7, fz + 0.9);
        pl.mesh.scale.set(sc, sc * 1.16, sc);
      }
    }
  }

  // --- 3. Double Fresnel Shockwave Dome & 3 Concentric Rings ---
  let domeR = 0.001;
  if (f >= 42 && f <= 53) domeR = lerp(1.5, 4.5, easeOutCubic((f - 42) / 11.0));
  else if (f >= 54 && f <= 233) domeR = lerp(4.5, 9.5, (f - 54) / 179.0);
  else if (f >= 234) domeR = lerp(9.5, 26.5, easeOutCubic((f - 234) / 17.0));
  s.domeOuter.visible = f >= 42 && md.domeFade > 0.01;
  s.domeInner.visible = s.domeOuter.visible;
  if (s.domeOuter.visible) {
    s.domeOuter.scale.set(domeR, domeR * 0.84, domeR);
    s.domeOuter.userData.mat.uniforms.uFade.value = md.domeFade;
    s.domeInner.scale.set(domeR * 0.72, domeR * 0.72 * 0.84, domeR * 0.72);
    s.domeInner.userData.mat.uniforms.uFade.value = md.domeFade * 0.72;
  }

  // Ring 1 (ground ripple)
  let r1S = 0.001, r1F = 0;
  if (f >= 42 && f <= 53) { r1S = lerp(1.2, 4.6, easeOutCubic((f - 42) / 11.0)); r1F = 0.90; }
  else if (f >= 54 && f <= 233) { r1S = lerp(4.6, 8.4, (f - 54) / 179.0); r1F = 0.66 + 0.22 * Math.pow(Math.sin((f - 54) * 0.14), 2); }
  else if (f >= 234) { r1S = lerp(8.4, 23.5, easeOutCubic((f - 234) / 17.0)); r1F = 0.96; }
  s.ring1.visible = r1F > 0.01;
  if (s.ring1.visible) {
    s.ring1.scale.set(r1S, Math.max(1.0, r1S * 0.35), r1S);
    s.ring1.userData.mat.uniforms.uFade.value = r1F;
  }

  // Ring 2 (mid electric cyan ring)
  let r2S = 0.001, r2F = 0;
  if (f >= 43 && f <= 53) { r2S = lerp(1.8, 4.4, easeOutCubic((f - 43) / 10.0)); r2F = 0.86; }
  else if (f >= 54 && f <= 233) {
    r2S = lerp(4.4, 8.2, (f - 54) / 179.0);
    const ph = (((f - 54) * 0.022) % 1.0);
    r2F = 0.56 + 0.36 * (0.5 + 0.5 * Math.sin(ph * Math.PI * 2));
  } else if (f >= 234) { r2S = lerp(8.2, 24.5, easeOutCubic((f - 234) / 17.0)); r2F = 0.92; }
  s.ring2.visible = r2F > 0.01;
  if (s.ring2.visible) {
    s.ring2.scale.set(r2S, r2S * 0.72, r2S);
    s.ring2.userData.mat.uniforms.uFade.value = r2F;
  }

  // Ring 3 (high golden amber ring)
  let r3S = 0.001, r3F = 0;
  if (f >= 45 && f <= 53) { r3S = lerp(1.5, 3.9, easeOutCubic((f - 45) / 8.0)); r3F = 0.82; }
  else if (f >= 54 && f <= 233) {
    r3S = lerp(3.9, 7.4, (f - 54) / 179.0);
    const ph3 = (((f - 54) * 0.022 + 0.45) % 1.0);
    r3F = 0.52 + 0.34 * (0.5 + 0.5 * Math.sin(ph3 * Math.PI * 2));
  } else if (f >= 234) { r3S = lerp(7.4, 23.0, easeOutCubic((f - 234) / 17.0)); r3F = 0.90; }
  s.ring3.visible = r3F > 0.01;
  if (s.ring3.visible) {
    s.ring3.scale.set(r3S, r3S * 0.72, r3S);
    s.ring3.userData.mat.uniforms.uFade.value = r3F;
  }

  // Floor blast cracks
  const crackStr = f < 42 ? 0.0 : (f <= 53 ? 1.0 : (f <= 233 ? 0.88 + 0.16 * Math.pow(Math.sin(f * 0.12), 2) : 1.0));
  s.floorCracks.visible = f >= 42;
  s.floorCracks.userData.crackMat.uniforms.uFade.value = clamp01(crackStr);

  // Resume smoke puffs (f=234..251) — charred dark smoke billowing around fireball
  for (const sm of s.resumeSmokes) {
    sm.mesh.visible = f >= 234;
    if (f >= 234) {
      const u = easeOutCubic((f - 234) / 17.0);
      const sc = lerp(0.42, sm.smax * 0.82, u);
      sm.mesh.position.set(
        sm.sp[0] + Math.sin(f * 0.3 + sm.idx) * 0.15 * u,
        sm.sp[2] + 0.55 * u,
        -sm.sp[1]
      );
      sm.mesh.scale.setScalar(sc);
      sm.mesh.rotation.y = f * 0.09 + sm.idx;
    }
  }

  // Safe arrival ripple ring (f=231..242)
  if (f >= 231 && f <= 242) {
    s.safeRing.visible = true;
    const sr = f <= 233 ? lerp(1.6, 3.2, (f - 231) / 2.0) : lerp(3.2, 6.8, (f - 234) / 8.0);
    const fade = f <= 233 ? 0.8 : 0.58 * (1.0 - (f - 234) / 8.0);
    s.safeRing.scale.set(sr, 1.0, sr);
    s.safeRing.userData.mat.uniforms.uFade.value = fade;
  } else {
    s.safeRing.visible = false;
  }

  // --- 4. 42 Debris Items ---
  for (const d of s.debris) {
    const o = d.obj;
    if (f < 42) {
      o.visible = false;
      continue;
    }
    o.visible = true;
    let loc, rot;
    if (f <= 53) {
      const u = easeInCubic((f - 42) / 11.0);
      loc = lerp3(d.p0, d.p1, u);
      rot = lerp3(d.r0, d.r1, u);
    } else if (f <= 233) {
      const u = (f - 54) / 179.0;
      loc = [d.p1[0] + d.drift[0] * u, d.p1[1] + d.drift[1] * u, d.p1[2] + d.drift[2] * u];
      rot = [d.r1[0] + d.spin[0] * u, d.r1[1] + d.spin[1] * u, d.r1[2] + d.spin[2] * u];
    } else {
      const u = easeOutCubic((f - 234) / 17.0);
      const ps = [d.p1[0] + d.drift[0], d.p1[1] + d.drift[1], d.p1[2] + d.drift[2]];
      const rs = [d.r1[0] + d.spin[0], d.r1[1] + d.spin[1], d.r1[2] + d.spin[2]];
      loc = lerp3(ps, d.p_resume, u);
      rot = lerp3(rs, d.r_resume, u);
    }
    const tp = blenderToThree(loc);
    o.position.set(tp[0], tp[1], tp[2]);
    applyBlenderEuler(o, rot[0], rot[1], rot[2]);
  }

  // --- 5. Girl's Threat Chair (Save 3 punch-tap!) ---
  {
    const cg = s.chairGirl;
    if (f < 42) cg.visible = false;
    else {
      cg.visible = true;
      let loc, rot;
      if (f <= 53) {
        const u = easeInCubic((f - 42) / 11.0);
        loc = lerp3([5.1, 2.4, 0.3], [5.25, 2.65, 4.65], u);
        rot = lerp3([0, 0, -15], [8, -12, 14], u);
      } else if (f <= 164) {
        const u = (f - 54) / 110.0;
        loc = [5.25 + 0.02 * u, 2.65, 4.65 + 0.02 * u];
        rot = [8, -12, 14];
      } else if (f <= 174) {
        const u = easeOutCubic((f - 164) / 10.0);
        loc = lerp3([5.27, 2.65, 4.67], [7.6, 1.8, 5.6], u);
        rot = lerp3([8, -12, 14], [95, -70, 135], u);
      } else if (f <= 233) {
        const u = (f - 174) / 59.0;
        loc = [7.6 - 0.12 * u, 1.8 + 0.08 * u, 5.6 + 0.06 * u];
        rot = [95 + 10 * u, -70 + 10 * u, 135 + 12 * u];
      } else {
        const u = easeOutCubic((f - 234) / 17.0);
        loc = lerp3([7.48, 1.88, 5.66], [2.5, -7.5, 10.5], u);
        rot = [225, -170, 260];
      }
      const tp = blenderToThree(loc);
      cg.position.set(tp[0], tp[1], tp[2]);
      applyBlenderEuler(cg, rot[0], rot[1], rot[2]);
    }
  }

  // --- 6. Dad's Floating Golden Mug + 10 Amber Droplets (Comedy Gag right beside dad!)
  {
    const dm = s.dadMug;
    if (f < 42) dm.visible = false;
    else {
      dm.visible = true;
      let loc, rot;
      if (f <= 53) {
        const u = easeInCubic((f - 42) / 11.0);
        loc = lerp3([-5.4, 3.2, 0.6], [-9.1, 5.0, 4.0], u);
        rot = lerp3([0, 0, 0], [28, 185, 20], u);
      } else if (f <= 198) {
        loc = [-9.1, 5.0, 4.0];
        rot = [28, 185, 20];
      } else if (f <= 204) {
        const u = easeOutCubic((f - 198) / 6.0);
        loc = [-9.1 + 0.18 * u, 5.0 - 0.10 * u, 4.0 + 0.14 * u];
        rot = [28 * (1 - u) + 4 * u, 185 * (1 - u) + 360 * u, 20 * (1 - u) + 35 * u];
      } else if (f <= 233) {
        const u = (f - 204) / 29.0;
        loc = [-8.92, 4.90, 4.14 + 0.03 * u];
        rot = [4, 360, 35];
      } else {
        const u = easeOutCubic((f - 234) / 17.0);
        loc = lerp3([-8.92, 4.90, 4.17], [2.8, -3.5, 9.2], u);
        rot = [180, 720, 190];
      }
      const tp = blenderToThree(loc);
      dm.position.set(tp[0], tp[1], tp[2]);
      applyBlenderEuler(dm, rot[0], rot[1], rot[2]);
    }
  }
  for (const dr of s.amberDroplets) {
    const o = dr.obj;
    if (f < 42) { o.visible = false; continue; }
    o.visible = true;
    let loc;
    if (f <= 53) {
      const u = easeInCubic((f - 42) / 11.0);
      loc = lerp3(
        [-6.0 + dr.dx * 0.4, 6.2 + dr.dy * 0.4, 2.8 + dr.dz * 0.5],
        [-9.25 + dr.dx * 0.8, 5.0 + dr.dy * 0.8, 4.25 + dr.dz * 0.8],
        u
      );
    } else if (f <= 197) {
      const u = (f - 54) / 143.0;
      loc = [-9.25 + dr.dx * 0.8 + 0.04 * Math.sin(dr.idx) * u, 5.0 + dr.dy * 0.8, 4.25 + dr.dz * 0.8 + 0.03 * Math.cos(dr.idx) * u];
    } else if (f <= 233) {
      const u = easeOutCubic(clamp01((f - 197) / 10.0));
      loc = [-9.25 + dr.dx * 0.8 + 0.16 * u, 5.0 + dr.dy * 0.8 - 0.08 * u, 4.25 + dr.dz * 0.8 + 0.12 * u];
    } else {
      const u = easeOutCubic((f - 234) / 17.0);
      loc = [-9.25 + dr.dx * 0.8 + 0.16 + 3.2 * u, 5.0 + dr.dy * 0.8 - 0.08 - 3.8 * u, 4.25 + dr.dz * 0.8 + 0.12 + 2.5 * u];
    }
    const tp = blenderToThree(loc);
    o.position.set(tp[0], tp[1], tp[2]);
  }

  // --- 7. Dog (Save 1) ---
  {
    const dog = s.dog;
    if (f >= 104) {
      dog.visible = false; // saved & cleared from hall!
    } else {
      dog.visible = true;
      const bp = samplePiecewiseSegments(DOG_SEGMENTS, f);
      let drot = [20, -20, 16];
      let dsc = 0.72;
      if (f < 42) {
        const hop = 0.28 * Math.abs(Math.sin(f * 0.24));
        bp[0] += 0.15 * Math.sin(f * 0.2);
        bp[2] += hop;
        drot = [0, 0, 16]; // Blender rot_y -> Three yaw +16° facing camera/playful
        dsc = 0.72;
      } else if (f <= 53) {
        const u = easeInCubic((f - 42) / 11.0);
        drot = lerp3([0, 0, 0], [20, -18, 16], u);
        dsc = 0.72;
      } else if (f < 104) {
        const wob = 1.8 * Math.sin((f - 54) * 0.05);
        drot = [18 + wob, -16 - wob, 16];
        dsc = 0.74;
      } else {
        const wob = 1.5 * Math.sin((f - 54) * 0.06);
        drot = [wob * 0.4, 0, 26];
        dsc = 0.70;
      }
      const tp = blenderToThree(bp);
      dog.position.set(tp[0], tp[1], tp[2]);
      applyBlenderEuler(dog, drot[0], drot[1], drot[2]);
      dog.scale.setScalar(dsc);
    }
  }

  // --- 8. Speedster Eye Glow Hero Portrait (f=59..69) ---
  {
    const active = f >= 59 && f <= 69;
    s.eyeGlow.visible = active;
    if (active && spdEntry) {
      const boost = f <= 61 ? 0.75 : (f <= 66 ? 1.0 : 0.65);
      for (const sp of s.eyeGlow.userData.sprites) {
        sp.material.opacity = (sp.userData.baseOpacity || 0.4) * boost;
      }
      const gc = spdEntry.el.meshMap.get("BouxR6_GlowCuff");
      if (gc && gc.material && gc.material.emissiveIntensity !== undefined) {
        gc.material.emissiveIntensity = 0.85;
      }
    }
    if (spdEntry && spdEntry.el.faceMat) {
      spdEntry.el.faceMat.emissiveIntensity = (f >= 56 && f <= 69) ? 0.50 : 0.42;
    }
  }

  // --- 9. Ribbon Trails GlobalFade + Animation ---
  for (const rb of s.ribbons) {
    let fade = 0.0;
    if (f >= rb.fApp && f <= rb.fEnd) {
      const fadeIn = clamp01((f - rb.fApp + 1) / 3.0);
      let fadeOut = 1.0 - smootherstep(clamp01((f - (rb.fEnd - 8)) / 8.0));
      if (f >= 234) fadeOut *= 0.80; // linger into Time Resume
      fade = fadeIn * fadeOut;
    }
    rb.mesh.visible = fade > 0.008;
    rb.mat.uniforms.uFade.value = fade;
    rb.mat.uniforms.uTime.value = f * 0.06;
  }

  // --- 10. Global shadow camera extent update ---
  const sc = renderer.lighting.keyLight.shadow.camera;
  if (sc.right !== 28) {
    sc.left = -28; sc.right = 28; sc.top = 28; sc.bottom = -28;
    sc.updateProjectionMatrix();
  }
  return null;
}

// ---------------------------------------------------------------------------
// Subshot 2: Outside_Payoff (f=252..299, set_grass_stage, sunny daylight)
// ---------------------------------------------------------------------------
const S2_POS_B = {
  speedster: [-5.0, 1.2, 0.0],
  kid: [-1.8, 3.6, 0.0],
  girl: [0.6, 2.7, 0.0],
  dad: [3.2, 3.9, 0.0],
  grandma: [6.0, 3.4, 0.0],
};
const S2_YAW = {
  speedster: 10.0,
  kid: -8.0,
  girl: 6.0,
  dad: -9.0,
  grandma: 14.0,
};
const S2_FACES = {
  speedster: [[0, "smirk"]],
  kid: [[0, "blink"], [10, "shocked"], [23, "blink"], [35, "grin"]],
  girl: [[0, "worried"], [15, "shocked"], [28, "worried"]],
  dad: [[0, "shocked"], [11, "worried"], [25, "blink"], [37, "worried"]],
  grandma: [[0, "shocked"], [9, "smile"]],
};
const COOL_CROSSED_POSE = {
  _base: "idle",
  Torso: [-3, 7, 0],
  Head: [-3, -6, 2],
  "Arm.L": [-55, 42, 32],
  "Arm.R": [-55, -42, -32],
  "Leg.L": [-7, 0, 0],
  "Leg.R": [9, 0, 0],
};

function outsideCharOverride(c, ctx) {
  const lf = ctx.localFrame; // 0..47 (f=252..299)
  const cid = c.id;
  const p = blenderToThree(S2_POS_B[cid]);
  let yawDeg = S2_YAW[cid];
  let poseRaw;
  const heroPushU = smootherstep(clamp01((lf - 18) / 18.0)); // reaches hero pose AT f288 (lf=36)
  if (cid === "speedster") {
    const breath = 0.4 * Math.sin(lf * 0.22);
    // Transition from crossed to clean hero_stand (arms lowered at sides, emblem & cheeky smirk 100% clear!)
    const crossedPose = {
      _base: "idle",
      Torso: [-3.0 + breath * 0.6, 7.0, 0.0],
      Head: [-3.0, -6.0 + breath * 0.4, 2.0],
      "Arm.L": [-55.0, 42.0, 32.0],
      "Arm.R": [-55.0, -42.0, -32.0],
      "Leg.L": [-7.0, 0.0, 0.0],
      "Leg.R": [9.0, 0.0, 0.0],
    };
    const heroPose = {
      _base: "hero_stand",
      Torso: [-2.0 + breath * 0.45, -8.0, 0.0],
      Head: [-2.0, 8.0, 2.0],
      "Arm.L": [8.0, 0.0, -8.0],
      "Arm.R": [-10.0, 2.0, 8.0],
      "Leg.L": [-7.0, 0.0, 0.0],
      "Leg.R": [7.0, 0.0, 0.0],
    };
    const bl = {};
    for (const bn of ["Torso", "Head", "Arm.L", "Arm.R", "Leg.L", "Leg.R"]) {
      bl[bn] = lerp3(crossedPose[bn] || [0, 0, 0], heroPose[bn] || [0, 0, 0], heroPushU);
    }
    poseRaw = bl;
    yawDeg = lerp(10.0, 4.0, heroPushU) + breath * 0.3;
  } else if (cid === "kid") {
    poseRaw = lf >= 34 ? "relaxed" : "idle";
  } else if (cid === "girl") {
    poseRaw = "idle";
  } else if (cid === "dad") {
    poseRaw = lf <= 21 ? "shock" : "idle";
  } else {
    if (lf <= 17) poseRaw = "shock";
    else if (lf <= 29) poseRaw = "idle";
    else poseRaw = { _base: "idle", Torso: [-4, -6, 0], Head: [-4, -8, 0] };
  }
  const poseState = resolvePoseWithGround(poseRaw);
  const expr = evalSchedule(S2_FACES[cid], lf);
  return { pos: p, yawDeg, poseState, expr };
}

// Sculpted medieval castle stone facade + crenellated battlements + royal banners backdrop (Outside Payoff)
function makeCastleBackdrop() {
  const g = new THREE.Group();
  g.name = "CastleBackdrop";
  const mkMat = (srgb, rough = 0.8, metal = 0, extra = {}) => {
    const m = new THREE.MeshStandardMaterial({ roughness: rough, metalness: metal, ...extra });
    SRGB(m.color, srgb);
    return m;
  };
  const stone = mkMat([0.82, 0.77, 0.68], 0.84);
  const stoneLight = mkMat([0.90, 0.86, 0.78], 0.80);
  const stoneDark = mkMat([0.56, 0.51, 0.45], 0.86);
  const roofCrimson = mkMat([0.74, 0.16, 0.14], 0.68);
  const bannerRed = mkMat([0.68, 0.10, 0.14], 0.76);
  const gold = mkMat([0.96, 0.76, 0.22], 0.28, 0.85);
  const woodDark = mkMat([0.24, 0.14, 0.08], 0.80);
  const gateDark = mkMat([0.10, 0.08, 0.08], 0.92);
  const winGlow = new THREE.MeshStandardMaterial({
    color: 0xffd27a, emissive: 0xffb648, emissiveIntensity: 1.8, roughness: 0.3,
  });

  // Backdrop centered around x=3.5, z=-18.5 (behind lawn at z=0..-4)
  const cx = 3.2, cz = -18.2;
  const wallH = 9.6, wallW = 28.0, wallT = 2.4;
  // Main curtain wall
  addMesh(g, new THREE.BoxGeometry(wallW, wallH, wallT), stone, cx, wallH * 0.5, cz);
  // Stone plinth + cornice course + upper parapet molding
  addMesh(g, new THREE.BoxGeometry(wallW + 0.5, 1.1, wallT + 0.6), stoneDark, cx, 0.55, cz + 0.15);
  addMesh(g, new THREE.BoxGeometry(wallW + 0.4, 0.42, wallT + 0.55), stoneLight, cx, wallH - 0.2, cz + 0.15);
  // Crenellated battlements along entire curtain wall
  const merlonCount = 17;
  const spacing = wallW / merlonCount;
  for (let i = 0; i < merlonCount; i++) {
    const mx = cx - wallW * 0.5 + spacing * (i + 0.5);
    if (Math.abs(mx - cx) < 4.2) continue; // leave gap where central keep rises
    addMesh(g, new THREE.BoxGeometry(spacing * 0.56, 1.35, wallT * 0.92), stoneLight, mx, wallH + 0.62, cz);
  }
  // Vertical buttresses along curtain wall
  for (const bx of [-10.5, -6.2, 6.2, 10.5]) {
    addMesh(g, new THREE.BoxGeometry(1.1, wallH - 1.0, 0.9), stoneLight, cx + bx, (wallH - 1.0) * 0.5 + 0.5, cz + wallT * 0.5 + 0.25);
  }

  // Central Gatehouse Keep / Battlements
  const keepW = 7.6, keepH = 12.2, keepD = 3.6;
  addMesh(g, new THREE.BoxGeometry(keepW, keepH, keepD), stoneLight, cx, keepH * 0.5, cz + 0.75);
  addMesh(g, new THREE.BoxGeometry(keepW + 0.5, 0.55, keepD + 0.5), stoneDark, cx, keepH - 0.25, cz + 0.75);
  // Keep battlements
  for (let i = 0; i < 5; i++) {
    const mx = cx - keepW * 0.42 + (keepW * 0.84 * i) / 4;
    addMesh(g, new THREE.BoxGeometry(1.05, 1.5, keepD * 0.94), stoneLight, mx, keepH + 0.72, cz + 0.75);
  }
  // Central gothic stone archway entrance
  const archZ = cz + keepD * 0.5 + 0.16;
  addMesh(g, new THREE.BoxGeometry(3.8, 5.2, 0.35), gateDark, cx, 2.6, archZ - 0.05);
  // Recessed wooden castle gate with iron bars + gold arch surround
  addMesh(g, new THREE.BoxGeometry(3.1, 4.6, 0.22), woodDark, cx, 2.3, archZ + 0.06);
  for (const bx of [-1.0, 0, 1.0]) {
    addMesh(g, new THREE.BoxGeometry(0.14, 4.4, 0.12), stoneDark, cx + bx, 2.3, archZ + 0.16);
  }
  addMesh(g, new THREE.BoxGeometry(3.6, 0.18, 0.14), gold, cx, 4.55, archZ + 0.16);
  // Arch top stone voussoir ring / keystone
  const archRing = addMesh(g, new THREE.TorusGeometry(1.92, 0.32, 8, 18, Math.PI), stoneDark, cx, 5.2, archZ + 0.12);
  archRing.rotation.z = 0;
  // Flanking arch columns
  for (const sx of [-2.15, 2.15]) {
    addMesh(g, new THREE.CylinderGeometry(0.34, 0.40, 5.2, 10), stoneDark, cx + sx, 2.6, archZ + 0.08);
  }

  // Two Flanking Round Castle Towers with Crimson Conical Roofs & Gold Spires
  for (const [tx, th] of [[cx - 11.2, 15.2], [cx + 11.4, 14.4]]) {
    const tw = 2.45, tz = cz + 1.1;
    addMesh(g, new THREE.CylinderGeometry(tw, tw * 1.08, th, 16), stone, tx, th * 0.5, tz);
    addMesh(g, new THREE.CylinderGeometry(tw * 1.12, tw * 1.12, 0.45, 16), stoneDark, tx, th * 0.72, tz);
    addMesh(g, new THREE.CylinderGeometry(tw * 1.15, tw * 1.15, 0.52, 16), stoneLight, tx, th + 0.25, tz);
    // Crenels around tower rim
    for (let c = 0; c < 8; c++) {
      const a = (c * Math.PI) / 4;
      addMesh(g, new THREE.BoxGeometry(0.75, 0.95, 0.5), stoneLight, tx + Math.cos(a) * tw * 0.95, th + 0.95, tz + Math.sin(a) * tw * 0.95);
    }
    // Conical crimson spire roof
    addMesh(g, new THREE.ConeGeometry(tw * 1.08, 5.2, 16), roofCrimson, tx, th + 3.4, tz);
    // Gold finial spire & ball
    addMesh(g, new THREE.CylinderGeometry(0.08, 0.12, 2.1, 8), gold, tx, th + 6.9, tz);
    addMesh(g, new THREE.SphereGeometry(0.24, 10, 8), gold, tx, th + 6.1, tz);
  }

  // Royal Crimson Banners with Gold Bars & Gold Diamond Emblems on castle facade
  for (const [bx, by, bw, bh] of [[cx - 6.4, 6.1, 1.65, 4.4], [cx + 6.4, 6.1, 1.65, 4.4], [cx - 2.6, 8.9, 1.35, 3.6], [cx + 2.6, 8.9, 1.35, 3.6]]) {
    const bz = Math.abs(bx - cx) < 3.5 ? cz + 2.65 : cz + 1.36;
    addMesh(g, new THREE.BoxGeometry(bw, bh, 0.12), bannerRed, bx, by, bz);
    addMesh(g, new THREE.BoxGeometry(bw + 0.22, 0.18, 0.18), gold, bx, by + bh * 0.5, bz + 0.03);
    addMesh(g, new THREE.BoxGeometry(bw + 0.12, 0.14, 0.16), gold, bx, by - bh * 0.5 + 0.07, bz + 0.03);
    // Gold diamond crest on banner
    const crest = addMesh(g, new THREE.BoxGeometry(bw * 0.42, bw * 0.42, 0.08), gold, bx, by + 0.25, bz + 0.08);
    crest.rotation.z = Math.PI * 0.25;
  }

  // Warm glowing arched castle windows across keep & wall
  const winSpots = [
    [cx - 2.0, 8.4], [cx + 2.0, 8.4], [cx - 1.4, 6.2], [cx + 1.4, 6.2],
    [cx - 8.8, 6.4], [cx + 8.8, 6.4], [cx - 8.8, 3.4], [cx + 8.8, 3.4],
    [cx - 11.2, 9.6], [cx - 11.2, 6.2], [cx + 11.4, 9.2], [cx + 11.4, 5.8],
  ];
  for (const [wx, wy] of winSpots) {
    const wz = Math.abs(wx - cx) < 3.2 ? cz + 2.65 : (Math.abs(Math.abs(wx - cx) - 11.3) < 0.8 ? cz + 3.55 : cz + 1.25);
    const frame = addMesh(g, new THREE.BoxGeometry(1.05, 1.55, 0.14), stoneDark, wx, wy, wz);
    frame.castShadow = false;
    const pane = addMesh(g, new THREE.BoxGeometry(0.74, 1.22, 0.08), winGlow, wx, wy, wz + 0.08, false);
    pane.castShadow = false;
  }
  return g;
}

function ensureOutsideState(st, renderer) {
  if (st._spd2) return st._spd2;
  const root = new THREE.Group();
  root.name = "SpeedsterOutsideExtras";
  st.group.add(root);

  const mats = createDebrisMaterials();
  // Medieval castle stone facade + battlements + royal banners backdrop (NOT a suburban house!)
  const castle = makeCastleBackdrop();
  root.add(castle);

  // Massive orange fireball + 4 fire plumes behind castle battlements
  const fireball = cloneFireballFromPack(renderer);
  root.add(fireball);

  const extPlumes = [
    [[-4.2, 21.4, 10.4], 1.85, 1.15, 5.0, 11],
    [[-1.4, 21.7, 11.2], 2.10, 1.20, 5.5, 12],
    [[1.4, 21.4, 10.2], 1.80, 1.15, 4.6, 13],
    [[-6.4, 20.8, 9.2], 1.40, 1.00, 3.8, 14],
  ].map(([fpos, rx, ry, rz, sd]) => {
    const pl = makeFlamePlume(rx, ry, rz, sd);
    pl.position.set(...blenderToThree(fpos));
    root.add(pl);
    return { mesh: pl, mat: pl.userData.mat, basePos: blenderToThree(fpos), idx: sd };
  });

  // 10 billowing cream-grey smoke puffs curving IN FRONT of flames behind battlements (clear of top-right badge!)
  const smokeSpecs = [
    [[-5.8, 20.0, 11.8], 2.7], [[-3.2, 20.2, 13.0], 3.1],
    [[-0.4, 20.3, 13.4], 3.2], [[2.2, 20.2, 12.6], 2.8],
    [[4.2, 20.0, 11.4], 2.4], [[-7.4, 19.8, 10.6], 2.3],
    [[-1.6, 20.1, 15.2], 2.9], [[-4.6, 20.0, 14.4], 2.6],
    [[1.2, 20.0, 14.8], 2.5], [[-3.0, 20.2, 11.0], 2.4],
  ];
  const smokes = smokeSpecs.map(([sp, sbase], i) => {
    const sm = cloneSmokeFromPack(renderer);
    root.add(sm);
    return { mesh: sm, sp, sbase, idx: i };
  });

  // 14 drifting warm amber embers rising over roof & lawn
  const emRng = seededRng(2026);
  const embGeo = new THREE.SphereGeometry(1, 8, 6);
  const embers = [];
  for (let i = 0; i < 14; i++) {
    const em = new THREE.Mesh(embGeo, mats.ember);
    em.scale.setScalar(lerp(0.14, 0.25, emRng()));
    em.frustumCulled = false;
    root.add(em);
    embers.push({
      obj: em,
      pos: [lerp(-7.0, 9.0, emRng()), lerp(8.5, 14.5, emRng()), lerp(6.5, 14.5, emRng())],
      spd: lerp(0.4, 1.1, emRng()),
    });
  }

  // Dog on sunny lawn
  const dog = cloneDogFromPack(renderer);
  root.add(dog);

  // Dad's rescued golden mug held safely!
  const dadMug = makeMug(mats, 0.96);
  root.add(dadMug);

  // Warm orange exterior fire light + sunny face kickers
  const extFireLight = new THREE.PointLight(0xff6a14, 75, 48, 2.0);
  extFireLight.position.set(...blenderToThree([-1.4, 20.6, 12.5]));
  root.add(extFireLight);

  const dayKick = new THREE.PointLight(0xfff2d8, 42, 48, 2.0);
  dayKick.position.set(...blenderToThree([-3.2, -11.0, 5.8]));
  root.add(dayKick);

  // Dedicated warm daylight fill on Speedster's face for f288 tight medium hero smirk
  const spdFaceLight = new THREE.PointLight(0xfff1d2, 42, 20, 2.0);
  spdFaceLight.position.set(...blenderToThree([-4.8, -2.6, 4.8]));
  root.add(spdFaceLight);

  st._spd2 = {
    root, mats, fireball, extPlumes, smokes, embers, dog, dadMug, extFireLight, dayKick, spdFaceLight,
  };
  return st._spd2;
}

function outsideChoreo({ renderer, st, localFrame: lf }) {
  const s = ensureOutsideState(st, renderer);
  const b = lf + 1; // 1..48 matching Blender Scene 2
  const uB = lf / 47.0;

  // Crisp warm sunny daylight tone (zero whiteout, bright golden faces!)
  if (renderer.bloomPass) {
    renderer.bloomPass.threshold = 2.45;
    renderer.bloomPass.strength = 0.14;
    renderer.bloomPass.radius = 0.40;
  }
  renderer.renderer.toneMappingExposure = 0.98;

  const L = renderer.lighting;
  SRGB(L.keyLight.color, [1.0, 0.88, 0.66]);
  L.keyLight.intensity = 2.55;
  L.keyLight.position.set(-22, 36, 28); // warm front-left sun so faces are sunlit, not backlit!
  L.keyLight.target.position.set(0, 2.5, -2);
  L.keyLight.shadow.camera.left = -34;
  L.keyLight.shadow.camera.right = 34;
  L.keyLight.shadow.camera.top = 34;
  L.keyLight.shadow.camera.bottom = -34;
  L.keyLight.shadow.camera.updateProjectionMatrix();

  SRGB(L.rimLight.color, [1.0, 0.72, 0.36]);
  L.rimLight.intensity = 1.15;
  L.rimLight.position.set(22, 28, -30);
  L.rimLight.target.position.set(0, 3.0, 0);

  SRGB(L.fillLight.color, [0.54, 0.76, 1.0]);
  L.fillLight.intensity = 0.52;
  L.fillLight.position.set(18, 20, 24);
  L.fillLight.target.position.set(0, 3.0, 0);

  SRGB(L.hemiLight.color, [0.48, 0.74, 1.0]);
  SRGB(L.hemiLight.groundColor, [1.0, 0.78, 0.46]);
  L.hemiLight.intensity = 0.84;

  renderer.scene.fog = null;

  // Fireball tucked behind battlements & castle smoke (center-left, zero badge overlap!)
  const fbS = 2.10 + 0.72 * (b / 48.0) + 0.08 * Math.sin(b * 0.45);
  s.fireball.position.set(...blenderToThree([-1.4, 20.6, 13.8]));
  s.fireball.scale.set(fbS, fbS * 1.04, fbS);
  s.fireball.rotation.y = b * 0.06;

  // Fire plumes behind smoke layer
  for (const pl of s.extPlumes) {
    pl.mat.uniforms.uFade.value = 0.92 + 0.06 * Math.sin(b * 0.4);
    pl.mat.uniforms.uTime.value = b * 0.08;
    const sc = 0.76 + 0.16 * (b / 48.0) + 0.05 * Math.sin(b * 0.4 + pl.idx);
    const [fx, fy, fz] = pl.basePos;
    pl.mesh.position.set(fx - 0.25 * (b / 48.0), fy + 0.20 * (b / 48.0), fz);
    pl.mesh.scale.set(sc, sc * 1.08, sc);
  }

  // Billowing smoke puffs in front of flames (soft warm cream smoke)
  for (const sm of s.smokes) {
    const sc = sm.sbase * (1.0 + 0.18 * uB + 0.05 * Math.sin(b * 0.35 + sm.idx * 1.4));
    const [sx, sy, sz] = sm.sp;
    sm.mesh.position.set(
      sx - 0.65 * uB + 0.15 * Math.sin(b * 0.25 + sm.idx),
      sz + 0.60 * uB,
      -sy + 0.18 * Math.sin(b * 0.2 + sm.idx * 0.7)
    );
    sm.mesh.scale.setScalar(sc);
    sm.mesh.rotation.y = b * 0.04 + sm.idx;
  }

  // Rising embers
  for (const em of s.embers) {
    const [ex, ey, ez] = em.pos;
    const tp = blenderToThree([
      ex - 1.2 * uB * em.spd + 0.15 * Math.sin(b * 0.3 + ex),
      ey,
      ez + 1.4 * uB * em.spd,
    ]);
    em.obj.position.set(tp[0], tp[1], tp[2]);
  }

  // Dad's rescued mug in right hand
  const dadPos = S2_POS_B.dad;
  const mugT = blenderToThree([
    dadPos[0] - 0.88,
    dadPos[1] - 0.68,
    2.78 + 0.06 * Math.sin(b * 0.3),
  ]);
  s.dadMug.position.set(mugT[0], mugT[1], mugT[2]);
  applyBlenderEuler(s.dadMug, 0, -12 + 3 * Math.sin(b * 0.25), 0);
  s.dadMug.scale.setScalar(0.96);

  // Dog playful hop near speedster/kid
  const hop = 0.36 * Math.abs(Math.sin(lf * 0.22 + 0.6));
  const dogB = [-3.2 + 0.15 * Math.sin(lf * 0.15), -0.6, hop];
  const dogT = blenderToThree(dogB);
  s.dog.position.set(dogT[0], dogT[1], dogT[2]);
  applyBlenderEuler(s.dog, 5 * Math.sin(lf * 0.22), 24.0, 0);
  s.dog.scale.setScalar(0.68);

  // Lights: warm fire glow + sunny face kickers (intensify Speedster face fill on hero close-up)
  s.extFireLight.intensity = 72 + 18 * Math.sin(b * 0.55);
  s.dayKick.intensity = 42;
  const heroGlow = smoothstep(clamp01((lf - 16) / 18.0));
  s.spdFaceLight.intensity = lerp(10, 44, heroGlow);

  // Face brightness sunny readability
  for (const [, c] of st.chars) {
    if (c.el.faceMat) {
      c.el.faceMat.emissiveIntensity = 0.38;
    }
  }
  return null;
}

function outsideCamera(localFrame) {
  // f=252..270 (lf 0..18): wide sunny lawn w/ ALL 5 + dog + castle & smoke
  // f=270..288 (lf 18..36): smooth hero push-in reaching tight medium smirk on speedster AT f288!
  if (localFrame <= 18) {
    const u = smootherstep(localFrame / 18.0);
    const pos = lerp3([0.9, -21.8, 5.35], [0.6, -20.0, 5.15], u);
    const look = lerp3([1.0, 4.2, 4.4], [0.85, 4.15, 4.35], u);
    return { pos, look, lens: 33.5 };
  }
  const u = smootherstep(clamp01((localFrame - 18) / 18.0));
  // Speedster at Blender (-5.0, 1.2, 0) -> head z~4.65
  const pos = lerp3([0.6, -20.0, 5.15], [-4.55, -6.9, 4.12], u);
  const look = lerp3([0.85, 4.15, 4.35], [-4.98, 0.45, 4.12], u);
  return { pos, look, lens: lerp(33.5, 40.5, u) };
}

// ---------------------------------------------------------------------------
// Wonderhop x N.SEKAI Canvas2D HUD Overlays (exact parity with Blender HUD)
// ---------------------------------------------------------------------------
const FONT_DISPLAY = '"Avenir Next", "Arial Black", "Helvetica Neue", sans-serif';
const FONT_CONDENSED = '"DIN Condensed", "Avenir Next Condensed", "Arial Narrow", sans-serif';
const FONT_MONO = '"DIN Alternate", "Menlo", "SF Mono", monospace';

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function drawWonderhopCard(ctx, w, h, {
  fill = OVERLAY_TOKENS.INK_SURFACE,
  border = OVERLAY_TOKENS.INK_OUTLINE,
  lipColor = OVERLAY_TOKENS.GOLD_PRESTIGE,
  lipH = 7,
  radius = 6,
  borderW = 4,
  shadowY = 7,
  shineU = null,
} = {}) {
  // Hard zero-blur shadow
  ctx.fillStyle = border;
  roundRectPath(ctx, 0, shadowY, w, h, radius);
  ctx.fill();
  // Card fill
  ctx.save();
  roundRectPath(ctx, 0, 0, w, h, radius);
  ctx.clip();
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, w, h);
  if (lipH > 0) {
    ctx.fillStyle = lipColor;
    ctx.fillRect(borderW, h - borderW - lipH, w - 2 * borderW, lipH);
  }
  if (shineU != null && shineU >= 0 && shineU <= 1) {
    const t = Math.tan((-18 * Math.PI) / 180);
    const cx = (-0.35 + 1.70 * shineU) * w;
    const cy = h / 2;
    const hw = 0.085 * w;
    const xt = cx + (0 - cy) * t;
    const xb = cx + (h - cy) * t;
    ctx.fillStyle = "rgba(255, 255, 255, 0.24)";
    ctx.beginPath();
    ctx.moveTo(xt - hw, 0);
    ctx.lineTo(xt + hw, 0);
    ctx.lineTo(xb + hw, h);
    ctx.lineTo(xb - hw, h);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  // Border keyline
  if (borderW > 0) {
    ctx.strokeStyle = border;
    ctx.lineWidth = borderW;
    roundRectPath(ctx, borderW / 2, borderW / 2, w - borderW, h - borderW, Math.max(0, radius - borderW / 2));
    ctx.stroke();
  }
}

function drawSpeedsterExtraHud(ctx, f, W, H) {
  const S = Math.min(W, H) / 1080.0;

  // 1. Crisp flash beats matching Blender (_apply_hud_to_frame):
  //    f=44..45 warm orange blast peak; f=54..55 2-frame cyan-white snap flash;
  //    f=234..235 2-frame warm snap flash (readable edges, NOT blind white wash!)
  if (f === 44 || f === 45) {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = f === 44 ? "rgba(255, 132, 24, 0.12)" : "rgba(255, 152, 40, 0.16)";
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  } else if (f === 54 || f === 55) {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = f === 54 ? "rgba(170, 236, 255, 0.20)" : "rgba(130, 215, 255, 0.10)";
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  } else if (f === 234 || f === 235) {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = f === 234 ? "rgba(255, 196, 112, 0.18)" : "rgba(255, 150, 56, 0.09)";
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  // 2. Bullet-Time Wonderhop Corner HUD (f=56..233):
  //    "TIME DILATION ACTIVE" + 5 pips + "SPEED: 1,000× · SAVED X/5"
  if (f >= 56 && f <= 233) {
    let saved = 0;
    let popAge = 99;
    for (const [thresh, cnt] of [[104, 1], [144, 2], [184, 3], [212, 4], [228, 5]]) {
      if (f >= thresh) {
        saved = cnt;
        popAge = f - thresh;
      }
    }
    const cw = Math.round(610 * S);
    const ch = Math.round(94 * S);
    let sc = 1.0;
    if (f >= 56 && f <= 64) sc = 0.85 + 0.18 * easePop((f - 56 + 1) / 9.0);
    else if (popAge < 8) sc = 1.0 + 0.10 * easePop((popAge + 1) / 8.0);

    let sweepU = null;
    if (f >= 56 && f < 70) sweepU = (f - 56 + 1) / 14.0;
    else if (popAge < 10) sweepU = (popAge + 1) / 10.0;

    const hx = W - cw - Math.round(46 * S);
    const hy = Math.round(36 * S);

    ctx.save();
    ctx.translate(hx + cw / 2, hy + ch / 2);
    ctx.scale(sc, sc);
    ctx.translate(-cw / 2, -ch / 2);

    drawWonderhopCard(ctx, cw, ch, {
      fill: "rgba(14, 21, 37, 0.92)",
      border: OVERLAY_TOKENS.INK_OUTLINE,
      lipColor: OVERLAY_TOKENS.GOLD_PRESTIGE,
      lipH: Math.round(7 * S),
      radius: Math.round(6 * S),
      borderW: Math.round(4 * S),
      shadowY: Math.round(7 * S),
      shineU: sweepU != null ? clamp01(sweepU) : null,
    });

    // Eyebrow
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.font = `800 ${Math.round(17 * S)}px ${FONT_CONDENSED}`;
    ctx.fillStyle = OVERLAY_TOKENS.POWER_CYAN;
    ctx.fillText("TIME DILATION ACTIVE", Math.round(29 * S), Math.round(21 * S));

    // 5 save pips
    const pipX0 = Math.round(435 * S);
    const pipW = Math.round(25 * S), pipH = Math.round(18 * S), pipGap = Math.round(8 * S);
    for (let pi = 0; pi < 5; pi++) {
      const px = pipX0 + pi * (pipW + pipGap);
      const py = Math.round(11 * S);
      const filled = pi < saved;
      const col = (filled && pi >= 3) ? OVERLAY_TOKENS.GOLD_PRESTIGE
        : filled ? (saved >= 5 ? OVERLAY_TOKENS.HEAL_MINT : OVERLAY_TOKENS.POWER_CYAN)
        : OVERLAY_TOKENS.MUTED_SPENT;
      ctx.fillStyle = col;
      ctx.strokeStyle = OVERLAY_TOKENS.INK_OUTLINE;
      ctx.lineWidth = Math.round(2 * S);
      roundRectPath(ctx, px, py, pipW, pipH, Math.round(4 * S));
      ctx.fill();
      ctx.stroke();
    }

    // Main readout (ASCII '|' to avoid tofu)
    ctx.font = `900 ${Math.round(31 * S)}px ${FONT_DISPLAY}`;
    ctx.fillStyle = OVERLAY_TOKENS.TEXT_CREAM;
    const mainY = Math.round(59 * S);
    ctx.fillText("SPEED: 1,000× | SAVED", Math.round(29 * S), mainY);
    const spdTxt = ` ${saved}/5`;
    ctx.fillStyle = saved >= 5 ? OVERLAY_TOKENS.GOLD_PRESTIGE : OVERLAY_TOKENS.POWER_CYAN;
    ctx.fillText(spdTxt, Math.round(421 * S), mainY);
    ctx.restore();

    // Tick spark ring on save frames (tucked outside top-right corner so zero text overlap!)
    if (popAge < 3) {
      const cxS = hx + cw - Math.round(8 * S);
      const cyS = hy + Math.round(8 * S);
      const rSp = (7 + popAge * 8) * S;
      ctx.save();
      ctx.strokeStyle = `rgba(255, 224, 110, ${Math.max(0, 220 - popAge * 65) / 255})`;
      ctx.lineWidth = Math.round(3.5 * S);
      ctx.beginPath();
      ctx.arc(cxS, cyS, rSp, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 3. Beat 8 Time Resume caption "TIME." card (f=236..250)
  if (f >= 236 && f <= 250) {
    const rel = f - 236;
    const outU = clamp01((f - 246) / 4.0);
    const capW = Math.round(330 * S), capH = Math.round(105 * S);
    let sc = 0.62 + 0.42 * easePop(clamp01((rel + 1) / 6.0));
    if (outU > 0) sc *= Math.max(0.2, 1.0 - 0.25 * outU);
    const alpha = outU > 0 ? Math.max(0, 1.0 - outU) : 1.0;
    const cx = W * 0.5;
    const cy = Math.round(H * 0.19);

    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.translate(cx, cy);
    ctx.scale(sc, sc);
    ctx.rotate((-2.2 * Math.PI) / 180);
    ctx.translate(-capW / 2, -capH / 2);

    drawWonderhopCard(ctx, capW, capH, {
      fill: "rgba(14, 21, 37, 0.94)",
      border: OVERLAY_TOKENS.INK_OUTLINE,
      lipColor: OVERLAY_TOKENS.ALERT_CORAL,
      lipH: Math.round(7 * S),
      radius: Math.round(6 * S),
      borderW: Math.round(4 * S),
      shadowY: Math.round(7 * S),
    });

    ctx.font = `900 ${Math.round(76 * S)}px ${FONT_DISPLAY}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.round(6 * S);
    ctx.strokeStyle = OVERLAY_TOKENS.GOLD_PRESTIGE;
    ctx.strokeText("TIME.", capW * 0.5, capH * 0.48);
    ctx.fillStyle = OVERLAY_TOKENS.TEXT_CREAM;
    ctx.fillText("TIME.", capW * 0.5, capH * 0.48);
    ctx.restore();
  }

  // 4. Beat 9 Outside Payoff (f=252..299): Wonderhop Badge "SAVED: 5/5 · 0.004s" + location tag + pop!
  if (f >= 252 && f <= 299) {
    const rel = f - 252;
    const bw = Math.round(670 * S), bh = Math.round(107 * S);
    let sc = 0.80 + 0.22 * easePop(clamp01((rel + 1) / 9.0));
    let sweepU = null;
    if (rel >= 3 && rel < 18) sweepU = (rel - 3 + 1) / 15.0;
    else if (rel >= 30 && rel < 45) sweepU = (rel - 30 + 1) / 15.0;

    const bx = W - bw - Math.round(42 * S);
    const by = Math.round(32 * S);

    ctx.save();
    ctx.translate(bx + bw / 2, by + bh / 2);
    ctx.scale(sc, sc);
    ctx.translate(-bw / 2, -bh / 2);

    drawWonderhopCard(ctx, bw, bh, {
      fill: "rgba(14, 21, 37, 0.94)",
      border: OVERLAY_TOKENS.INK_OUTLINE,
      lipColor: OVERLAY_TOKENS.GOLD_PRESTIGE,
      lipH: Math.round(8 * S),
      radius: Math.round(6 * S),
      borderW: Math.round(4 * S),
      shadowY: Math.round(7 * S),
      shineU: sweepU != null ? clamp01(sweepU) : null,
    });

    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.font = `800 ${Math.round(18 * S)}px ${FONT_CONDENSED}`;
    ctx.fillStyle = OVERLAY_TOKENS.POWER_CYAN;
    ctx.fillText("SPEEDSTER RESCUE COMPLETE", Math.round(33 * S), Math.round(22 * S));

    ctx.font = `900 ${Math.round(38 * S)}px ${FONT_DISPLAY}`;
    ctx.fillStyle = OVERLAY_TOKENS.GOLD_PRESTIGE;
    ctx.fillText("SAVED: 5/5 | 0.004s", Math.round(33 * S), Math.round(64 * S));
    ctx.restore();

    // Crisp punchline pop accent below badge at f=260..276 (zero overlap!)
    if (rel >= 8 && rel <= 28) {
      const popRel = rel - 8;
      const outU = clamp01((rel - 23) / 5.0);
      const pW = Math.round(210 * S), pH = Math.round(42 * S);
      const pSc = 0.65 + 0.42 * easePop(clamp01((popRel + 1) / 6.0));
      const pAlpha = outU > 0 ? 1 - outU : 1.0;
      ctx.save();
      ctx.globalAlpha *= pAlpha;
      ctx.translate(bx + bw * 0.72, by + bh + Math.round(36 * S));
      ctx.rotate((4 * Math.PI) / 180);
      ctx.scale(pSc, pSc);
      drawWonderhopCard(ctx, pW, pH, {
        fill: OVERLAY_TOKENS.POWER_CYAN,
        border: OVERLAY_TOKENS.INK_OUTLINE,
        lipColor: OVERLAY_TOKENS.INK_OUTLINE,
        lipH: 0,
        radius: Math.round(5 * S),
        borderW: Math.round(3.5 * S),
        shadowY: Math.round(5 * S),
      });
      ctx.font = `900 ${Math.round(21 * S)}px ${FONT_DISPLAY}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = OVERLAY_TOKENS.INK_OUTLINE;
      ctx.fillText("FLAWLESS | 5/5!", pW * 0.5, pH * 0.52);
      ctx.restore();
    }

    // Bottom-left crisp location tag with live ticking timestamp (1.6x bigger & bold!)
    const tagW = Math.round(420 * S), tagH = Math.round(54 * S);
    const tx = Math.round(42 * S), ty = H - tagH - Math.round(26 * S);
    const liveSec = (f / 30).toFixed(2);
    ctx.save();
    ctx.translate(tx, ty);
    drawWonderhopCard(ctx, tagW, tagH, {
      fill: "rgba(14, 21, 37, 0.92)",
      border: OVERLAY_TOKENS.INK_OUTLINE,
      lipColor: OVERLAY_TOKENS.GOLD_PRESTIGE,
      lipH: Math.round(7 * S),
      radius: Math.round(8 * S),
      borderW: Math.round(4 * S),
      shadowY: Math.round(6 * S),
    });
    ctx.font = `800 ${Math.round(26 * S)}px ${FONT_MONO}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = OVERLAY_TOKENS.TEXT_CREAM;
    ctx.fillText(`CASTLE LAWN | ${liveSec}s`, Math.round(24 * S), Math.round(22 * S));
    ctx.restore();
  }
}

function wrapRendererOverlays(renderer) {
  if (!renderer || renderer._speedsterWrapped) return;
  renderer._speedsterWrapped = true;
  const origRenderAt = renderer.renderAt.bind(renderer);
  renderer.renderAt = function (globalFrame) {
    origRenderAt(globalFrame);
    if (
      renderer.overlaysEnabled &&
      renderer.overlayCtx &&
      renderer.currentShot?.id === "speedster_castle"
    ) {
      drawSpeedsterExtraHud(renderer.overlayCtx, Math.round(globalFrame), renderer.width, renderer.height);
    }
  };
}

// ---------------------------------------------------------------------------
// Shot Definition (2 subshots: Hall 0..251 + Outside 252..299)
// ---------------------------------------------------------------------------
export function buildSpeedsterShot() {
  return {
    id: "speedster_castle",
    title: "Speedster Castle Evacuation (10.0s · 300f · 1080p)",
    aspect: "16:9",
    width: 1920,
    height: 1080,
    fps: 30,
    frames: 300,
    characters: SPEEDSTER_CHARS,
    overlays: [
      {
        type: "chapter_tag",
        start_frame: 0,
        end_frame: 41,
        total_frames: 41,
        eyebrow: "IN THIS TOWN // QUICKSILVER",
        title: "CASTLE HALL | 00.00s",
        pos: [0.24, 0.115],
      },
      {
        type: "speedlines_radial",
        start_frame: 54,
        end_frame: 68,
        count: 48,
        inner_frac: 0.50,
        seed: 7,
        center: [0.50, 0.50],
      },
    ],
    subshots: [
      {
        id: "Hall_Blast_BulletTime",
        label: "Hall_Blast_BulletTime",
        f0: 0,
        f1: 251,
        set: "set_great_hall",
        mood: "indoor",
        shadow_extent: 28,
        characters: [
          { id: "speedster", pos: [-3.8, -5.6, 0], yaw: -14, face: "smirk", pose: "hero_stand" },
          { id: "kid", pos: [1.2, -2.2, 0], yaw: 14, face: "grin", pose: "idle" },
          { id: "girl", pos: [5.8, 3.8, 0], yaw: -18, face: "smile", pose: "idle" },
          { id: "dad", pos: [-4.8, 2.2, 0], yaw: 24, face: "smirk", pose: "idle" },
          { id: "grandma", pos: [-7.0, 1.2, 0], yaw: -22, face: "smile", pose: "idle" },
        ],
        props: [],
        vfx: [],
        cam_start: { pos: [0, -24, 6.2], look: [0, 6, 4.0], lens: 32 },
        customCamera(localFrame) {
          return evalHallCamera(localFrame);
        },
        characterOverride: hallCharOverride,
        choreo: hallChoreo,
      },
      {
        id: "Outside_Payoff",
        label: "Outside_Payoff",
        f0: 252,
        f1: 299,
        set: "set_grass_stage",
        mood: "day",
        shadow_extent: 34,
        characters: [
          { id: "speedster", pos: [-5.0, 1.2, 0], yaw: 10, face: "smirk", pose: "idle" },
          { id: "kid", pos: [-1.8, 3.6, 0], yaw: -8, face: "blink", pose: "idle" },
          { id: "girl", pos: [0.6, 2.7, 0], yaw: 6, face: "worried", pose: "idle" },
          { id: "dad", pos: [3.2, 3.9, 0], yaw: -9, face: "shocked", pose: "shock" },
          { id: "grandma", pos: [6.0, 3.4, 0], yaw: 14, face: "shocked", pose: "shock" },
        ],
        props: [
          { asset: "env_tree_oak", pos: [-14.5, 6.2, 0.0], scale: 0.92, yaw: 12.0 },
          { asset: "env_tree_pine", pos: [17.2, 9.2, 0.0], scale: 0.92, yaw: -15.0 },
          { asset: "env_tree_oak", pos: [-20.0, 11.2, 0.0], scale: 1.0, yaw: -25.0 },
          { asset: "env_cloud", pos: [-10.0, 29.0, 18.0], scale: 1.4, yaw: 0.0 },
          { asset: "env_cloud", pos: [12.5, 31.0, 19.0], scale: 1.5, yaw: 15.0 },
          { asset: "env_flower_patch", pos: [-8.2, -3.6, 0.0], scale: 1.0, yaw: 12.0 },
          { asset: "env_flower_patch", pos: [8.6, -2.2, 0.0], scale: 1.0, yaw: -18.0 },
        ],
        vfx: [],
        cam_start: { pos: [0.5, -21.8, 5.20], look: [0.4, 4.2, 4.1], lens: 34.5 },
        customCamera(localFrame) {
          return outsideCamera(localFrame);
        },
        characterOverride: outsideCharOverride,
        choreo: outsideChoreo,
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// Prepare & QA Verification Helpers
// ---------------------------------------------------------------------------
export async function prepareSpeedsterForRender(renderer) {
  await ensureSpeedsterPacks(renderer);
  const def = buildSpeedsterShot();
  const info = await renderer.prepareShot(def);

  // Post-build material & culling safety sweep over every subshot object
  for (const st of renderer.shotStates) {
    st.group.traverse((o) => {
      if (!o.isMesh && !o.isSprite) return;
      o.frustumCulled = false;
      if (o.isMesh) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (!m) continue;
          const base = (m.name || "").split(".")[0];
          // Ensure procedural world/hall mats got our explicit color mapping on cloned set meshes
          if (base && base.startsWith("Mat_") && !m.isShaderMaterial) {
            // Character-specific mats were already tuned in spawn; only tune set/world/vfx mats
            const isChar = o.parent && (o.parent.name === "BouxR6_Rig" || o.parent.parent?.name === "BouxR6_Rig");
            if (!isChar && base !== "Mat_Torso" && base !== "Mat_Hair" && base !== "Mat_Skin" && base !== "Mat_Face") {
              // Already tuned at clone time when cloned via tuneMeshMaterials, but setStage cloned in _buildSubshot
              // used scene_core.tuneLoadedMaterial — apply explicit missing colors on hall/grass/world mats.
              if (["Mat_Wood", "Mat_WoodDark", "Mat_StoneFound", "Mat_RoofRed", "Mat_RoofSlate", "Mat_BrickWall", "Mat_ShopBrick", "Mat_AwningStripe", "Mat_Bark", "Mat_Cloud", "Mat_TileFloor", "Mat_StoneWall", "Mat_MarblePillar", "Mat_RoyalBanner", "Mat_GoldTrim", "Mat_Grass", "Mat_GrassPath", "Mat_DogFur", "Mat_DogCream"].includes(base)) {
                tuneLoadedWorldMaterial(m);
              }
            }
          }
        }
      }
    });
  }
  // Re-render frame 0 cleanly after material sweep
  renderer.renderAt(0);
  return info;
}

// Automated 2D projected screen-bbox & non-occlusion QA check
export function verifySpeedsterBboxes(renderer, frames = [10, 62, 88, 128, 168, 208, 228, 238, 258, 288]) {
  const W = renderer.width;
  const H = renderer.height;
  const cam = renderer.camera;
  const prevUseOrbit = renderer.useOrbit;
  const prevFreezeCam = renderer.freezeCamera;
  renderer.useOrbit = false;
  renderer.freezeCamera = false;
  const results = [];
  const tmpBox = new THREE.Box3();
  const tmpV = new THREE.Vector3();

  const bboxOverlapFrac = (a, b) => {
    if (!a || !b) return 0;
    const ix = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0]));
    const iy = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
    const areaA = Math.max(1, (a[2] - a[0]) * (a[3] - a[1]));
    const areaB = Math.max(1, (b[2] - b[0]) * (b[3] - b[1]));
    return +( (ix * iy) / Math.min(areaA, areaB) ).toFixed(3);
  };

  const EXPECT_HALL_EMPTY = new Set([228, 238]);
  const EXPECTED_IN_VIEW = {
    10: ["speedster", "kid", "girl", "dad", "grandma"],
    62: ["speedster"],
    88: ["speedster"],
    128: ["speedster", "kid"],
    168: ["speedster", "girl"],
    208: ["speedster", "dad", "grandma"],
    258: ["speedster", "kid", "girl", "dad", "grandma"],
    288: ["speedster"],
  };
  const EXPECTED_ON_STAGE = {
    10: ["speedster", "kid", "girl", "dad", "grandma"],
    62: ["speedster", "kid", "girl", "dad", "grandma"],
    88: ["speedster", "kid", "girl", "dad", "grandma"],
    128: ["speedster", "kid", "girl", "dad", "grandma"],
    168: ["speedster", "girl", "dad", "grandma"],
    208: ["speedster", "dad", "grandma"],
    258: ["speedster", "kid", "girl", "dad", "grandma"],
    288: ["speedster", "kid", "girl", "dad", "grandma"],
  };
  const CHECK_FACE_FRAMES = new Set([62, 88, 128, 168, 208, 258, 288]);
  const OCCLUSION_PAIRS = {
    128: [["speedster", "kid"]],
    168: [["speedster", "girl"]],
    208: [["speedster", "dad"], ["speedster", "grandma"], ["dad", "grandma"]],
  };
  const OPENER_CAST = ["speedster", "grandma", "kid", "dad", "girl"];

  try {
    for (const f of frames) {
      renderer.renderAt(f);
      cam.updateMatrixWorld(true);
      const st = renderer.shotStates.find((s) => f >= s.f0 && f <= s.f1) || renderer.shotStates[0];
      const frameInfo = { frame: f, subshot: st.sub.id, chars: {}, castCount: st.chars.size };

      for (const [cid, entry] of st.chars) {
        const el = entry.el;
        el.container.updateMatrixWorld(true);
        const rootVisible = el.container.visible;
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        let faceMinX = Infinity, faceMinY = Infinity, faceMaxX = -Infinity, faceMaxY = -Infinity;
        let meshCount = 0, visibleMeshCount = 0;
        let hasHair = false, hasGlasses = false, hasFace = false;
        let worldY = el.container.position.y;

        el.container.traverse((o) => {
          if (!o.isMesh) return;
          meshCount++;
          if (!o.visible) return;
          visibleMeshCount++;
          const nm = (o.name || "").toLowerCase();
          const mn = ((Array.isArray(o.material) ? o.material[0]?.name : o.material?.name) || "").toLowerCase();
          if (nm.includes("hair") || mn.includes("hair")) hasHair = true;
          if (nm.includes("glasses") || nm.includes("visor") || mn.includes("accframe") || mn.includes("glass")) hasGlasses = true;
          if (nm === "bouxr6_face") hasFace = true;
          o.geometry.computeBoundingBox();
          tmpBox.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
          for (let i = 0; i < 8; i++) {
            tmpV.set(
              i & 1 ? tmpBox.max.x : tmpBox.min.x,
              i & 2 ? tmpBox.max.y : tmpBox.min.y,
              i & 4 ? tmpBox.max.z : tmpBox.min.z
            );
            tmpV.project(cam);
            const px = (tmpV.x * 0.5 + 0.5) * W;
            const py = (-tmpV.y * 0.5 + 0.5) * H;
            if (px < minX) minX = px;
            if (px > maxX) maxX = px;
            if (py < minY) minY = py;
            if (py > maxY) maxY = py;
            if (nm === "bouxr6_face") {
              if (px < faceMinX) faceMinX = px;
              if (px > faceMaxX) faceMaxX = px;
              if (py < faceMinY) faceMinY = py;
              if (py > faceMaxY) faceMaxY = py;
            }
          }
        });

        const onStage = worldY > -20 && visibleMeshCount > 0;
        const inViewport = (
          onStage &&
          maxX > 40 && minX < W - 40 &&
          maxY > 40 && minY < H - 40
        );
        const faceInViewport = onStage && hasFace && (
          faceMaxX > 50 && faceMinX < W - 50 &&
          faceMaxY > 50 && faceMinY < H - 50
        );
        frameInfo.chars[cid] = {
          rootVisible,
          onStage,
          worldPos: [el.container.position.x, el.container.position.y, el.container.position.z].map((v) => +v.toFixed(2)),
          meshCount,
          visibleMeshCount,
          hasHair,
          hasGlasses,
          hasFace,
          bboxPx: [Math.round(minX), Math.round(minY), Math.round(maxX), Math.round(maxY)],
          facePx: [Math.round(faceMinX), Math.round(faceMinY), Math.round(faceMaxX), Math.round(faceMaxY)],
          inViewport,
          faceInViewport,
        };
      }
      const hallState = st._spd;
      if (hallState && hallState.dog) {
        const d = hallState.dog;
        d.updateMatrixWorld(true);
        const dogStage = d.visible && d.position.y > -20;
        const worldP = new THREE.Vector3();
        d.getWorldPosition(worldP);
        worldP.project(cam);
        const px = Math.round((worldP.x * 0.5 + 0.5) * W);
        const py = Math.round((-worldP.y * 0.5 + 0.5) * H);
        frameInfo.dog = {
          visible: d.visible,
          onStage: dogStage,
          worldPos: d.position.toArray().map((v) => +v.toFixed(2)),
          px: [px, py],
          bboxPx: [px - 95, py - 95, px + 95, py + 95],
          inViewport: dogStage && px > 40 && px < W - 40 && py > 40 && py < H - 40,
        };
      } else if (st._spd2 && st._spd2.dog) {
        const d = st._spd2.dog;
        d.updateMatrixWorld(true);
        const worldP = new THREE.Vector3();
        d.getWorldPosition(worldP);
        worldP.project(cam);
        const px = Math.round((worldP.x * 0.5 + 0.5) * W);
        const py = Math.round((-worldP.y * 0.5 + 0.5) * H);
        frameInfo.dog = {
          visible: d.visible,
          onStage: d.visible,
          worldPos: d.position.toArray().map((v) => +v.toFixed(2)),
          px: [px, py],
          bboxPx: [px - 95, py - 95, px + 95, py + 95],
          inViewport: d.visible && px > 40 && px < W - 40 && py > 40 && py < H - 40,
        };
      }

      // Occlusion checks (2D body-bbox overlap ratios between speedster and rescue targets)
      const overlaps = {};
      let maxOcclusion = 0;
      if (OCCLUSION_PAIRS[f]) {
        for (const [a, b] of OCCLUSION_PAIRS[f]) {
          const ov = bboxOverlapFrac(frameInfo.chars[a]?.bboxPx, frameInfo.chars[b]?.bboxPx);
          overlaps[`${a}_vs_${b}`] = ov;
          if (ov > maxOcclusion) maxOcclusion = ov;
        }
      }
      if (f === 88) {
        const spdOvDog = bboxOverlapFrac(frameInfo.chars.speedster?.bboxPx, frameInfo.dog?.bboxPx);
        overlaps["speedster_vs_dog"] = spdOvDog;
        if (spdOvDog > maxOcclusion) maxOcclusion = spdOvDog;
      }
      if (f === 10) {
        for (let i = 0; i < OPENER_CAST.length; i++) {
          for (let j = i + 1; j < OPENER_CAST.length; j++) {
            const a = OPENER_CAST[i], b = OPENER_CAST[j];
            const ov = bboxOverlapFrac(frameInfo.chars[a]?.bboxPx, frameInfo.chars[b]?.bboxPx);
            overlaps[`${a}_vs_${b}`] = ov;
            if (ov > maxOcclusion) maxOcclusion = ov;
          }
        }
      }
      frameInfo.occlusion = { overlaps, maxOverlap: maxOcclusion };

      const expView = EXPECTED_IN_VIEW[f] || [];
      const expStage = EXPECTED_ON_STAGE[f] || [];
      const spd = frameInfo.chars.speedster;
      if (EXPECT_HALL_EMPTY.has(f)) {
        const anyOnStage = Object.values(frameInfo.chars).some((c) => c.onStage) || !!(frameInfo.dog && frameInfo.dog.onStage);
        frameInfo.checks = {
          hallIsEmpty: !anyOnStage,
          activeChars: Object.values(frameInfo.chars).filter((c) => c.onStage).length,
        };
      } else {
        const occlOk = maxOcclusion < 0.25;
        frameInfo.checks = {
          expectedCastInViewport: expView.every((cid) => frameInfo.chars[cid]?.inViewport),
          expectedCastOnStage: expStage.every((cid) => frameInfo.chars[cid]?.onStage),
          speedsterHairAndGlasses: !!(spd && spd.hasHair && spd.hasGlasses && spd.visibleMeshCount > 0),
          speedsterFaceInViewport: CHECK_FACE_FRAMES.has(f) ? !!spd?.faceInViewport : true,
          nonOcclusion: occlOk,
          dogInViewportOnBeats: (f === 88 || f === 258) ? !!(frameInfo.dog && frameInfo.dog.inViewport) : true,
        };
      }
      results.push(frameInfo);
    }
  } finally {
    renderer.useOrbit = prevUseOrbit;
    renderer.freezeCamera = prevFreezeCam;
  }
  return results;
}
