// Speedster Castle Evacuation v2 — Flagship Three.js WebGL2 Shot Definition
// 360 frames @ 30fps (12.000s, 1920x1080) · 11 Angles / 16 Beats (14-15 Cuts)
// N.SEKAI (70%) x Reborn Gray (30%) on UPG_MODELS v2.5 stack:
//   external_assets.mjs (25 CC0 GLBs), props_grip.mjs (GripController + solveWorldContactPush),
//   vfx_lib.mjs (ShockwaveRings, FresnelDome, FloorCrackDecal, LightningArcs, ClockworkRuneRing,
//   ProgressiveRibbonTrail, FlamePlume), lighting.mjs (5 moods + blend + hue flip),
//   characters.mjs (BouxR6 v2.5), animations.mjs (carry/grab/push poses + face snaps + hit-stop),
//   scene_core.mjs (RobuxRenderer).
import * as THREE from "three";
import { blenderToThree } from "./scene_core.mjs";
import { setMatSrgb } from "./characters.mjs";
import {
  POSE_PRESETS,
  solveGroundRootZ,
  easePop,
  applyFaceSwapSnap,
  applyHitStop,
  isHitStopActive,
} from "./animations.mjs";
import { CC0AssetLibrary, CC0_MANIFEST } from "./external_assets.mjs";
import { GripController, solveWorldContactPush } from "./props_grip.mjs";
import {
  createShockwaveRings,
  createFresnelDome,
  createFloorCrackDecal,
  createLightningArcs,
  createClockworkRuneRing,
  createProgressiveRibbonTrail,
  createFlamePlume,
} from "./vfx_lib.mjs";
import { OVERLAY_TOKENS } from "./constants.mjs";

// ---------------------------------------------------------------------------
// Math / Easing / Spline Helpers
// ---------------------------------------------------------------------------
const DEG = Math.PI / 180;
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
const SIMPLE_SRGB = setMatSrgb;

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
  if (!points || !points.length) return [0, 0, 0];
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

function sampleSegments(segments, f) {
  for (const seg of segments) {
    const [f0, f1, pts, ease = "linear"] = seg;
    if (f <= f1) {
      const uRaw = clamp01((f - f0) / Math.max(1e-6, f1 - f0));
      let u = uRaw;
      if (ease === "in_out") u = smoothstep(uRaw);
      else if (ease === "smooth") u = smootherstep(uRaw);
      else if (ease === "in") u = easeInCubic(uRaw);
      else if (ease === "out") u = easeOutCubic(uRaw);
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

function resolvePoseWithGround(poseSpec, airLift = 0.0) {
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
  const rootZ = solveGroundRootZ(pose, { air_lift: airLift });
  return { pose, rootZ, scaleY: 1.0 };
}

// Exact Blender Euler XYZ -> Three.js Y-up quaternion mapping
function applyBlenderEuler(obj, rxDeg, ryDeg, rzDeg) {
  obj.quaternion.setFromEuler(new THREE.Euler(rxDeg * DEG, rzDeg * DEG, -ryDeg * DEG, "YZX"));
}

// ---------------------------------------------------------------------------
// Cut / Beat Schedule (360 frames, 16 beats across 11 Angles / 14+ Cuts)
// ---------------------------------------------------------------------------
export const V2_CUTS = [
  { id: "1",  cut: 1,   angle: 1,  f0: 0,   f1: 38,  title: "Wide Establishing KayKit Hall",         label: "CUT 1 | Wide Establishing KayKit Hall (30mm)" },
  { id: "2",  cut: 2,   angle: 2,  f0: 39,  f1: 53,  title: "Low Hero-vs-Threat Blast",              label: "CUT 2 | Low Blast (+6° Dutch)" },
  { id: "3",  cut: 3,   angle: 3,  f0: 54,  f1: 66,  title: "Tight Wrist / Bracelet Macro",          label: "CUT 3 | Wrist Macro (95mm)" },
  { id: "4",  cut: 4,   angle: 4,  f0: 67,  f1: 81,  title: "Tight Eye / Visor Macro Push",          label: "CUT 4 | Eye/Visor Macro (90mm)" },
  { id: "5",  cut: 5,   angle: 5,  f0: 82,  f1: 101, title: "Dead-Center Frontal Strut + Rune Ring", label: "CUT 5 | Frontal Strut + Rune Ring" },
  { id: "6",  cut: 6,   angle: 6,  f0: 102, f1: 139, title: "Save 1: Pug Cradle (Foreground Prop)",  label: "CUT 6 | Save 1: Pug Cradle (+3°)" },
  { id: "7",  cut: 7,   angle: 7,  f0: 140, f1: 177, title: "Save 2: Kid Shoulder Carry (y=1.4)",    label: "CUT 7 | Save 2: Kid Carry (y=1.4)" },
  { id: "8A", cut: 8,   angle: 8,  f0: 178, f1: 193, title: "Save 3: OTS Setup Behind Girl",         label: "CUT 8A | Save 3: OTS Girl" },
  { id: "8B", cut: 8,   angle: 9,  f0: 194, f1: 213, title: "Save 3: Dutch Chair-Redirect Snap",     label: "CUT 8B | Chair Redirect (-15°)" },
  { id: "9A", cut: 9,   angle: 10, f0: 214, f1: 225, title: "Flurry 1: Dad Dash (+14° Dutch)",       label: "CUT 9A | Flurry 1: Dad Dash (+14°)" },
  { id: "9B", cut: 9,   angle: 10, f0: 226, f1: 235, title: "Flurry 2: Goblet Macro Catch",          label: "CUT 9B | Flurry 2: Goblet Macro (85mm)" },
  { id: "9C", cut: 9,   angle: 10, f0: 236, f1: 245, title: "Flurry 3: OTS Grandma Rescue",          label: "CUT 9C | Flurry 3: OTS Grandma (+5°)" },
  { id: "9D", cut: 9,   angle: 10, f0: 246, f1: 255, title: "Flurry 4: Doorway Exit Snap",           label: "CUT 9D | Flurry 4: Doorway Exit (-12°)" },
  { id: "10", cut: 10,  angle: 11, f0: 256, f1: 295, title: "High Bird's-Eye Crane + TIME Resume",   label: "CUT 10 | Empty Hall + TIME. Resume" },
  { id: "11A",cut: 11,  angle: 11, f0: 296, f1: 328, title: "Sunny Castle Lawn Wide Payoff",         label: "CUT 11A | Sunny Castle Lawn" },
  { id: "11B",cut: 11,  angle: 11, f0: 329, f1: 359, title: "Hero Push-In Smirk Payoff",             label: "CUT 11B | Hero Smirk Push-In (42mm)" },
];

// 16 key beats (4x4 contact sheet: spans all 14/15 cuts & 11 angles)
export const V2_BEATS = [
  [10,  "CUT 1  | f010 | Wide Establishing KayKit Hall (30mm)"],
  [44,  "CUT 2  | f044 | Low Blast (+6° Dutch)"],
  [60,  "CUT 3  | f060 | Wrist/Bracelet Macro (95mm)"],
  [74,  "CUT 4  | f074 | Eye/Visor Macro Snap (90mm)"],
  [92,  "CUT 5  | f092 | Frontal Strut + Clockwork Ring"],
  [120, "CUT 6  | f120 | Save 1: Cradle Pug (chest_carry)"],
  [158, "CUT 7  | f158 | Save 2: Shoulder Carry Kid (y=1.45)"],
  [186, "CUT 8A | f186 | Save 3: OTS Behind Girl"],
  [198, "CUT 8B | f198 | Save 3: Dutch Chair Redirect (-15°)"],
  [220, "CUT 9A | f220 | Save 4: Dad Dash (+14° Dutch)"],
  [231, "CUT 9B | f231 | Save 4: Goblet Macro Catch (85mm)"],
  [240, "CUT 9C | f240 | Save 5: OTS Grandma Rescue (+5°)"],
  [250, "CUT 9D | f250 | Doorway Exit Snap (-12° Dutch)"],
  [278, "CUT 10 | f278 | Empty Hall + TIME. Resume Blast"],
  [310, "CUT 11A| f310 | Sunny Castle Lawn + Village"],
  [346, "CUT 11B| f346 | Hero Smirk Push-In (42mm)"],
];

// ---------------------------------------------------------------------------
// Character Definitions (BouxR6 v2.5 — exact QA-passed specs)
// ---------------------------------------------------------------------------
const V2_CHARS = {
  speedster: {
    archetype: "guy",
    outfit: "hero_emblem",
    hair: "hair_spiky",
    eye_color: "blue",
    hair_ahoge: true,
    bracelet: "right",
    scarf: { color: [0.16, 0.56, 0.94], trimColor: [0.98, 0.80, 0.26] },
    accessories: ["acc_visor"],
    eye_glow: true,
    short_sleeve: true,
    bracelet_power: 0.85,
    scale: 1.04,
    colors: {
      skin: [0.88, 0.65, 0.50],
      hair: [0.18, 0.13, 0.11],
      torso: [0.14, 0.20, 0.34],
      sleeve: [0.18, 0.52, 0.94],
      pants: [0.14, 0.16, 0.26],
      power: [0.20, 0.86, 1.0],
    },
  },
  kid: {
    archetype: "kid",
    scale: 0.74,
    head_scale: 1.14,
    hair: "hair_swept",
    eye_color: "gold",
    hair_ahoge: true,
    scarf: { color: [0.96, 0.70, 0.18], trimColor: [0.20, 0.56, 0.92] },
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
    hair_ahoge: true,
    scarf: { color: [0.94, 0.34, 0.56], trimColor: [0.98, 0.86, 0.42] },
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
    scale: 1.0,
    head_scale: 0.96,
    hair: "hair_slick",
    eye_color: "dark",
    scarf: { color: [0.20, 0.28, 0.42], trimColor: [0.94, 0.74, 0.20] },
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
    scarf: { color: [0.72, 0.54, 0.80], trimColor: [0.96, 0.84, 0.42] },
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
// Key Spatial Anchors (Three.js Y-up coordinates: x right, y up, z toward camera)
// ---------------------------------------------------------------------------
// Save 3 Chair-Redirect Contact Setup (calibrated for exact handR_socket rail contact)
const CHAIR8_SCALE = 0.50;
const CHAIR8_CHAIR_POS = [3.30, 3.85, -2.00];
const CHAIR8_CHAIR_RAIL_WORLD = [3.805, 3.85, -2.00]; // outer right rail (center + 0.505 X)
const CHAIR8_SPEEDSTER_POS = [6.505, 0.07, -2.59];
const CHAIR8_SPEEDSTER_YAW = -10; // 3/4 facing camera + leaning toward chair
const CHAIR8_GIRL_POS = [1.75, 0.42, -2.25];

// Save 4 Dad + Goblet + Grandma Setup in Hall (clean 3/4 two-shot / front-side rescue)
const HALL_DAD_POS = [-3.40, 0.95, -3.20];
const HALL_GAN_POS = [-6.40, 1.15, -5.80];
const HALL_GOBLET_HOVER = [-1.25, 4.30, -3.55];
const HALL_HERO_GOBLET_POS = [0.80, 0.85, -5.20]; // grab_cup_R handR lands at ~[-1.05, 4.24, -3.57]

// Save 2 Kid Shoulder Carry seat offset (snug on shoulderL_socket, contacts hero handL)
const KID_SEAT_OFFSET = [0.46, -0.36, 0.12];
const KID_SEAT_ROT_DEG = [0, -6, 2];
const KID_SEAT_UPRIGHT = 0.08;

// ---------------------------------------------------------------------------
// Procedural Hero Props, Textures, and Architectural Accents
// ---------------------------------------------------------------------------
function makeGoldGoblet(scale = 0.78) {
  const g = new THREE.Group();
  g.name = "GoldGoblet_v2";
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xe6b436,
    metalness: 0.94,
    roughness: 0.20,
    envMapIntensity: 0.65,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xffd864,
    metalness: 0.90,
    roughness: 0.16,
    envMapIntensity: 0.65,
  });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.32, 0.065, 16), goldMat);
  base.position.y = -0.34;
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.26, 0.10, 16), goldMat);
  foot.position.y = -0.26;
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.08, 0.28, 12), accentMat);
  stem.position.y = -0.10;
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 10), accentMat);
  knob.position.y = -0.12;
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.17, 0.44, 16, 1, false), goldMat);
  cup.position.y = 0.24;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.036, 8, 20), accentMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.46;
  const innerRim = new THREE.Mesh(
    new THREE.CircleGeometry(0.32, 16),
    new THREE.MeshBasicMaterial({
      color: 0xffb84d,
      transparent: true,
      opacity: 0.20,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  innerRim.rotation.x = -Math.PI / 2;
  innerRim.position.y = 0.445;
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.032, 8, 16, Math.PI * 1.35), accentMat);
  handle.position.set(0.39, 0.24, 0);
  handle.rotation.z = Math.PI * 0.78;
  g.add(base, foot, stem, knob, cup, rim, innerRim, handle);
  g.traverse((o) => {
    if (o.isMesh) {
      o.frustumCulled = false;
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  g.scale.setScalar(scale);
  return g;
}

function makeTeardropGeometry(scaleR = 1.0, height = 0.23, segs = 12) {
  const pts = [];
  const N = 16;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const r = 0.068 * scaleR * Math.pow(u, 1.12) * Math.pow(Math.max(0, 1 - u), 0.42) * 2.3;
    const y = 0.11 - height * u;
    pts.push(new THREE.Vector2(Math.max(0.0008, r), y));
  }
  return new THREE.LatheGeometry(pts, segs);
}

function makeDropletSet(count = 10) {
  // Non-additive saturated amber MeshStandardMaterial so each teardrop keeps rich amber color + crisp highlight (no white blob!)
  const dropMat = new THREE.MeshStandardMaterial({
    color: 0xff8c12,
    emissive: 0xff6200,
    emissiveIntensity: 1.15,
    roughness: 0.18,
    metalness: 0.10,
    transparent: true,
    opacity: 0.96,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xffd468,
    emissive: 0xff9a14,
    emissiveIntensity: 0.85,
    roughness: 0.12,
    metalness: 0.05,
  });

  const dropGeo = makeTeardropGeometry(1.0, 0.23, 12);
  const coreGeo = makeTeardropGeometry(0.42, 0.10, 8);
  const items = [];
  for (let i = 0; i < count; i++) {
    const g = new THREE.Group();
    const d = new THREE.Mesh(dropGeo, dropMat);
    d.renderOrder = 8;
    d.frustumCulled = false;
    d.castShadow = false;
    const c = new THREE.Mesh(coreGeo, coreMat);
    c.position.set(0, 0.011, 0.008);
    c.renderOrder = 9;
    c.frustumCulled = false;
    g.add(d, c);
    const t = i / Math.max(1, count - 1);
    const ang = i * 1.18 + 0.3;
    items.push({
      group: g,
      idx: i,
      ang,
      baseRadius: 0.14 + (i % 3) * 0.10 + (1 - t) * 0.10,
      hBase: 0.16 + t * 1.05,
      radius: 0.86 + 0.14 * ((i * 3) % 2),
      emissiveIntensity: 1.15,
    });
  }
  return items;
}

function makeStainedGlassPane(w, h, accentHex = "#FFB84D") {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  const grad = ctx.createRadialGradient(128, 110, 12, 128, 128, 168);
  grad.addColorStop(0.0, "#FFF4CC");
  grad.addColorStop(0.35, accentHex);
  grad.addColorStop(0.80, "#8A3C14");
  grad.addColorStop(1.0, "#24120A");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = "rgba(22, 12, 8, 0.85)";
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(128, 128, 82, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(128, 0); ctx.lineTo(128, 256);
  ctx.moveTo(0, 118); ctx.lineTo(256, 118);
  ctx.moveTo(18, 18); ctx.lineTo(238, 238);
  ctx.moveTo(238, 18); ctx.lineTo(18, 238);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
}

function makeBackRoseWindow(radius = 2.25) {
  const size = 256;
  const c = document.createElement("canvas");
  c.width = size; c.height = size;
  const ctx = c.getContext("2d");
  const grad = ctx.createRadialGradient(128, 128, 8, 128, 128, 122);
  grad.addColorStop(0.0, "#FFF8DC");
  grad.addColorStop(0.32, "#FFC662");
  grad.addColorStop(0.68, "#E67E2E");
  grad.addColorStop(0.90, "#7D3420");
  grad.addColorStop(1.0, "#24140E");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = "rgba(22, 12, 8, 0.88)";
  ctx.lineWidth = 9;
  ctx.beginPath(); ctx.arc(128, 128, 112, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 6;
  ctx.beginPath(); ctx.arc(128, 128, 52, 0, Math.PI * 2); ctx.stroke();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * 20, 128 + Math.sin(a) * 20);
    ctx.lineTo(128 + Math.cos(a) * 110, 128 + Math.sin(a) * 110);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false });
  return new THREE.Mesh(new THREE.CircleGeometry(radius, 32), mat);
}

function makeWindowLightShaft(len = 13.5, r0 = 1.3, r1 = 5.0, hex = 0xffb84d, opacity = 0.11) {
  const geo = new THREE.CylinderGeometry(r0, r1, len, 16, 1, true);
  const mat = new THREE.MeshBasicMaterial({
    color: hex,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}

function makeWoodenBarrel(scale = 1.0) {
  const g = new THREE.Group();
  g.name = "HallBarrel";
  const woodMat = new THREE.MeshStandardMaterial({ roughness: 0.72, metalness: 0.0, envMapIntensity: 0.26 });
  SIMPLE_SRGB(woodMat.color, [0.44, 0.25, 0.12]);
  const ironMat = new THREE.MeshStandardMaterial({ roughness: 0.32, metalness: 0.82, envMapIntensity: 0.42 });
  SIMPLE_SRGB(ironMat.color, [0.18, 0.18, 0.20]);
  const stave = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.82, 2.3, 14), woodMat);
  stave.position.y = 1.15;
  const belly = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 0.92, 1.2, 14), woodMat);
  belly.position.y = 1.15;
  const bandTop = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.09, 8, 16), ironMat);
  bandTop.rotation.x = Math.PI / 2;
  bandTop.position.y = 1.88;
  const bandMid = new THREE.Mesh(new THREE.TorusGeometry(0.94, 0.09, 8, 16), ironMat);
  bandMid.rotation.x = Math.PI / 2;
  bandMid.position.y = 1.15;
  const bandBot = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.09, 8, 16), ironMat);
  bandBot.rotation.x = Math.PI / 2;
  bandBot.position.y = 0.42;
  g.add(stave, belly, bandTop, bandMid, bandBot);
  g.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      o.frustumCulled = false;
    }
  });
  g.scale.setScalar(scale);
  return g;
}

function makeGrassTexture() {
  const size = 256;
  const c = document.createElement("canvas");
  c.width = size; c.height = size;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#4d8c46";
  ctx.fillRect(0, 0, size, size);
  let seed = 1337;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const palette = ["#3f7b3b", "#56a04c", "#62ae56", "#448440", "#6cb55c"];
  for (let i = 0; i < 1500; i++) {
    ctx.fillStyle = palette[Math.floor(rnd() * palette.length)];
    ctx.globalAlpha = 0.36 + rnd() * 0.34;
    ctx.fillRect(rnd() * size, rnd() * size, 3 + rnd() * 7, 2 + rnd() * 5);
  }
  ctx.globalAlpha = 1.0;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(30, 30);
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function makeCobbleTexture(repeat = 8) {
  const size = 256;
  const c = document.createElement("canvas");
  c.width = size; c.height = size;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#5c564e";
  ctx.fillRect(0, 0, size, size);
  let seed = repeat * 917;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const rows = 6, cols = 4;
  const rh = size / rows, cw = size / cols;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * cw * 0.5;
    for (let col = -1; col <= cols; col++) {
      const shade = 0.86 + rnd() * 0.24;
      const rr = Math.min(255, Math.round(154 * shade));
      const gg = Math.min(255, Math.round(146 * shade));
      const bb = Math.min(255, Math.round(132 * shade));
      ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
      const pad = 3;
      ctx.fillRect(col * cw + off + pad, r * rh + pad, cw - pad * 2, rh - pad * 2);
      ctx.fillStyle = "rgba(255,255,255,0.08)";
      ctx.fillRect(col * cw + off + pad, r * rh + pad, cw - pad * 2, 2);
      if (rnd() < 0.26) {
        ctx.fillStyle = "rgba(86, 124, 78, 0.30)";
        ctx.fillRect(col * cw + off + pad + rnd() * (cw - 18), r * rh + pad + rnd() * (rh - 16), 12, 8);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function tintFoliage(obj, leafHex, onlyLeaf = true) {
  if (!obj) return;
  obj.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const applyOne = (m) => {
      if (!m || !m.color) return m;
      const mn = String(m.name || "").toLowerCase();
      if (onlyLeaf && /wood|bark|trunk|birch|stem/i.test(mn)) return m;
      if (m.userData?._greenOverride === leafHex) return m;
      const c = m.clone();
      c.color.set(leafHex);
      c.userData = { ...(m.userData || {}), _greenOverride: leafHex };
      return c;
    };
    o.material = Array.isArray(o.material) ? o.material.map(applyOne) : applyOne(o.material);
  });
}

// ---------------------------------------------------------------------------
// KayKit Dungeon Remastered Castle Hall Builder
// ---------------------------------------------------------------------------
function buildKayKitCastleHall(lib, root) {
  const hall = new THREE.Group();
  hall.name = "KayKitCastleHall";
  root.add(hall);

  const place = (key, pos, rotY = 0, rotX = 0, rotZ = 0, scale = 1) => {
    const obj = lib.clone(key, { scale });
    if (!obj) return null;
    obj.position.set(...pos);
    obj.rotation.set(rotX, rotY, rotZ);
    hall.add(obj);
    return obj;
  };

  // Dark stone subfloor slab (ensures zero gaps under tile seams)
  const subMat = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0.0 });
  SIMPLE_SRGB(subMat.color, [0.16, 0.14, 0.13]);
  const subFloor = new THREE.Mesh(new THREE.BoxGeometry(64, 0.24, 56), subMat);
  subFloor.position.set(0, -0.58, -10);
  subFloor.receiveShadow = true;
  hall.add(subFloor);

  // 4x4 Carved Stone Floor Grid (floor_tile_large: 12x12, height 0.45, minY=0 -> y=-0.45 puts top at y=0)
  for (const fx of [-18, -6, 6, 18]) {
    for (const fz of [-30, -18, -6, 6]) {
      place("floor_tile_large", [fx, -0.45, fz], 0, 0, 0, 1.0);
    }
  }

  // Back wall (z = -28.5): doorway center + arched walls + bookshelves
  place("wall_doorway", [0, 0, -28.5]);
  place("wall_arched", [-12, 0, -28.5]);
  place("wall_arched", [12, 0, -28.5]);
  place("wall_shelves", [-21.5, 0, -28.5], 0, 0, 0, 0.96);
  place("wall_shelves", [21.5, 0, -28.5], 0, 0, 0, 0.96);

  // Upper back-wall stone cornice / clerestory gallery wall (kills dead black void at top of hall!)
  const parapetMat = new THREE.MeshStandardMaterial({ roughness: 0.86, metalness: 0.04, envMapIntensity: 0.22 });
  SIMPLE_SRGB(parapetMat.color, [0.36, 0.31, 0.26]);
  const parapetTrim = new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0.05, envMapIntensity: 0.24 });
  SIMPLE_SRGB(parapetTrim.color, [0.48, 0.41, 0.33]);
  const upperWall = new THREE.Mesh(new THREE.BoxGeometry(54, 7.6, 1.1), parapetMat);
  upperWall.position.set(0, 15.6, -28.5);
  upperWall.receiveShadow = true;
  hall.add(upperWall);
  const upperCornice = new THREE.Mesh(new THREE.BoxGeometry(55, 0.75, 1.7), parapetTrim);
  upperCornice.position.set(0, 11.95, -27.9);
  hall.add(upperCornice);
  const upperFrieze = new THREE.Mesh(new THREE.BoxGeometry(54.5, 0.55, 1.4), parapetTrim);
  upperFrieze.position.set(0, 19.25, -27.9);
  hall.add(upperFrieze);

  // Side upper gallery walls above 12u side walls
  const leftUpper = new THREE.Mesh(new THREE.BoxGeometry(1.0, 7.6, 42), parapetMat);
  leftUpper.position.set(-18.2, 15.6, -9.5);
  hall.add(leftUpper);
  const rightUpper = new THREE.Mesh(new THREE.BoxGeometry(1.0, 7.6, 42), parapetMat);
  rightUpper.position.set(18.2, 15.6, -9.5);
  hall.add(rightUpper);

  // Overhead stone rib-vault crossbeams
  for (const bz of [-23, -13, -3, 7]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(36.8, 0.85, 1.2), parapetMat);
    beam.position.set(0, 16.6, bz);
    hall.add(beam);
  }

  // Back-wall arched window glow panels + gothic rose window
  const backWinL = makeStainedGlassPane(5.4, 6.4, "#FFC265");
  backWinL.position.set(-12, 6.2, -26.82);
  hall.add(backWinL);
  const backWinR = makeStainedGlassPane(5.4, 6.4, "#5ED6FF");
  backWinR.position.set(12, 6.2, -26.82);
  hall.add(backWinR);
  const backRose = makeBackRoseWindow(2.35);
  backRose.position.set(0, 8.5, -26.82);
  hall.add(backRose);

  // Secondary upper arched clerestory glow panels on upper back wall (warm gold + cool cyan)
  const upperWinC = makeStainedGlassPane(3.6, 4.2, "#FFB84D");
  upperWinC.position.set(0, 15.4, -27.88);
  hall.add(upperWinC);
  const upperWinL = makeStainedGlassPane(3.6, 4.2, "#FFB84D");
  upperWinL.position.set(-9.5, 15.2, -27.88);
  hall.add(upperWinL);
  const upperWinR = makeStainedGlassPane(3.6, 4.2, "#5ED6FF");
  upperWinR.position.set(9.5, 15.2, -27.88);
  hall.add(upperWinR);

  // Back-wall bounce lights (warm + cool + upper wall wash)
  const backWarmLight = new THREE.PointLight(0xffb35c, 56, 36, 2.0);
  backWarmLight.position.set(-11.5, 7.6, -24.2);
  hall.add(backWarmLight);
  const backCoolLight = new THREE.PointLight(0x52c8ff, 46, 36, 2.0);
  backCoolLight.position.set(11.5, 7.6, -24.2);
  hall.add(backCoolLight);
  const backCenterGlow = new THREE.PointLight(0xffd27a, 42, 32, 2.0);
  backCenterGlow.position.set(0, 8.8, -24.0);
  hall.add(backCenterGlow);
  const backTopWash = new THREE.PointLight(0xffca88, 44, 40, 2.0);
  backTopWash.position.set(0, 14.8, -21.5);
  hall.add(backTopWash);

  // Left wall (x = -18, rotY = +PI/2 facing +X): arched windows + shelves
  place("wall_archedwindow_open", [-18, 0, -21], Math.PI / 2);
  place("wall_shelves", [-18, 0, -9], Math.PI / 2, 0, 0, 0.96);
  place("wall_archedwindow_open", [-18, 0, 3], Math.PI / 2);
  place("wall_shelves", [-18, 0, 13], Math.PI / 2, 0, 0, 0.96);
  for (const wz of [-21, 3]) {
    const pane = makeStainedGlassPane(7.2, 8.8, "#FFC265");
    pane.position.set(-19.6, 6.1, wz);
    pane.rotation.y = Math.PI / 2;
    hall.add(pane);
    const shaft = makeWindowLightShaft(13.5, 1.3, 5.2, 0xffb84d, 0.11);
    shaft.position.set(-13.5, 5.4, wz);
    shaft.rotation.z = -0.95;
    hall.add(shaft);
    const wl = new THREE.PointLight(0xffb04a, 28, 32, 2.0);
    wl.position.set(-13.5, 6.4, wz);
    hall.add(wl);
  }

  // Right wall (x = +18, rotY = -PI/2 facing -X): cool dusk/cyan windows + shelves
  place("wall_archedwindow_open", [18, 0, -21], -Math.PI / 2);
  place("wall_shelves", [18, 0, -9], -Math.PI / 2, 0, 0, 0.96);
  place("wall_archedwindow_open", [18, 0, 3], -Math.PI / 2);
  place("wall_shelves", [18, 0, 13], -Math.PI / 2, 0, 0, 0.96);
  for (const wz of [-21, 3]) {
    const pane = makeStainedGlassPane(7.2, 8.8, "#5ED6FF");
    pane.position.set(19.6, 6.1, wz);
    pane.rotation.y = -Math.PI / 2;
    hall.add(pane);
    const shaft = makeWindowLightShaft(13.5, 1.2, 4.8, 0x4cc9f0, 0.10);
    shaft.position.set(13.5, 5.6, wz);
    shaft.rotation.z = 0.95;
    hall.add(shaft);
    const cl = new THREE.PointLight(0x4cc9f0, 26, 32, 2.0);
    cl.position.set(13.5, 6.4, wz);
    hall.add(cl);
  }

  // Colonnade pillars (x = +-11.5, z = -22, -10, +2) with royal crimson banners & lit sconces
  const pillarZs = [-22, -10, 2];
  const flamePlumes = [];
  let torchIdx = 0;
  for (const pz of pillarZs) {
    for (const px of [-11.5, 11.5]) {
      place("pillar_decorated", [px, 0, pz], px < 0 ? 0.05 : -0.05, 0, 0, 0.86);
      if (pz <= -10) {
        place("banner_patternA_red", [px, 5.6, pz + 1.65], 0, 0, 0, 0.88);
        const tx = px + (px < 0 ? 1.6 : -1.6);
        place("torch_lit", [tx, 4.6, pz + 1.65], 0, 0.25, 0, 0.82);
        const flame = createFlamePlume(0.52, 1.25, 0.52, torchIdx + 1);
        flame.position.set(tx, 5.62, pz + 1.82);
        hall.add(flame);
        flamePlumes.push(flame);
        const tl = new THREE.PointLight(0xff902e, 52, 32, 2.0);
        tl.position.set(tx, 6.0, pz + 2.5);
        hall.add(tl);
        torchIdx++;
      }
    }
  }

  // Back wall royal banners flanking doorway
  place("banner_patternA_red", [-7.2, 4.6, -26.7], 0, 0, 0, 0.92);
  place("banner_patternA_red", [7.2, 4.6, -26.7], 0, 0, 0, 0.92);

  // Banquet tables & grounded chairs along aisles
  place("table_long_tablecloth_decorated_A", [-14.2, 0, -12.5], 0.08, 0, 0, 1.0);
  place("table_long_tablecloth_decorated_A", [14.2, 0, -12.5], -0.08, 0, 0, 1.0);
  place("chair", [-14.2, 1.62, -16.2], 1.57, 0, 0, 0.82);
  place("chair", [14.2, 1.62, -16.2], -1.57, 0, 0, 0.82);
  place("chair", [13.8, 1.62, -15.4], 0.48, 0, 0, 0.82);
  place("chair", [-13.6, 1.62, -8.4], 2.4, 0, 0, 0.82);

  // Grounded rubble chunks near back blast zone
  place("rubble_large", [-8.6, 1.05, -21.2], 0.5, 0.12, 0.08, 0.92);
  place("rubble_large", [8.2, 1.0, -21.8], -0.8, -0.10, 0.10, 0.85);

  // Stylized wooden barrels tucked near pillars/tables
  for (const [bx, bz, bs] of [[-10.0, -18.6, 0.95], [10.1, -18.4, 0.95], [-10.2, -7.4, 0.92], [10.2, -7.2, 0.92]]) {
    const barrel = makeWoodenBarrel(bs);
    barrel.position.set(bx, 0, bz);
    hall.add(barrel);
  }

  // Extra warm front ceiling fill so hall foreground reads cleanly
  const frontFill = new THREE.PointLight(0xffd5a2, 34, 38, 2.0);
  frontFill.position.set(0, 9.5, 6.0);
  hall.add(frontFill);

  return { group: hall, flamePlumes, backWins: [backWinL, backWinR, backRose, upperWinC, upperWinL, upperWinR] };
}

// ---------------------------------------------------------------------------
// Castle Lawn Exterior Builder (CC0 castle fortress + medieval village + lush green trees)
// ---------------------------------------------------------------------------
function buildCastleLawnExterior(lib, root) {
  const ext = new THREE.Group();
  ext.name = "CastleLawnExterior";
  root.add(ext);

  // Lush grass lawn
  const grassMat = new THREE.MeshStandardMaterial({
    map: makeGrassTexture(),
    color: 0xffffff,
    roughness: 0.90,
    metalness: 0.0,
    envMapIntensity: 0.20,
  });
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(340, 340), grassMat);
  grass.rotation.x = -Math.PI / 2;
  grass.position.y = -0.04;
  grass.receiveShadow = true;
  grass.frustumCulled = false;
  ext.add(grass);

  // Cobblestone courtyard apron in front of castle
  const cobbleMat = new THREE.MeshStandardMaterial({
    map: makeCobbleTexture(10),
    color: 0xffffff,
    roughness: 0.86,
    metalness: 0.0,
    envMapIntensity: 0.22,
  });
  const courtyard = new THREE.Mesh(new THREE.CircleGeometry(22, 44), cobbleMat);
  courtyard.rotation.x = -Math.PI / 2;
  courtyard.position.set(1.0, 0.012, -4.0);
  courtyard.receiveShadow = true;
  ext.add(courtyard);

  // Stylized clouds high in the sunny blue sky
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xf6f9ff,
    roughness: 0.95,
    metalness: 0.0,
    emissive: 0xd8e8ff,
    emissiveIntensity: 0.18,
  });
  for (const [cx, cy, cz, sc] of [[-30, 34, -68, 1.55], [24, 39, -76, 1.85], [54, 30, -56, 1.35]]) {
    const cg = new THREE.Group();
    for (const [ox, oy, oz, r] of [[0, 0, 0, 4.2], [3.4, -0.5, 0.4, 3.2], [-3.3, -0.6, -0.2, 3.0], [1.2, 1.0, -0.3, 2.8]]) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), cloudMat);
      b.position.set(ox, oy, oz);
      b.scale.set(1.4, 0.65, 1.0);
      cg.add(b);
    }
    cg.position.set(cx, cy, cz);
    cg.scale.setScalar(sc);
    ext.add(cg);
  }

  const place = (key, pos, rotY = 0, scale = 1, role = null) => {
    const obj = lib.clone(key, { scale, role });
    if (!obj) return null;
    obj.position.set(...pos);
    obj.rotation.y = rotY;
    ext.add(obj);
    return obj;
  };

  // Hero medieval castle fortress backdrop
  place("medieval-castle-fortress", [1.6, 0, -28.0], 0.04, 1.42);
  place("medieval-castle-gate", [-16.8, 0, -19.5], 0.30, 0.82);
  place("medieval-castle-gate", [19.6, 0, -19.0], -0.30, 0.82);
  place("medieval-fantasy-inn", [-12.8, 0, -15.2], 0.34, 0.82);
  place("medieval-fantasy-inn", [14.8, 0, -14.4], -0.30, 0.80);
  place("medieval-blacksmith-shop", [20.4, 0, -13.8], -0.44, 0.78);
  place("medieval-farmstead", [-20.2, 0, -10.4], 0.52, 0.78);
  place("medieval-farmstead", [18.5, 0, -7.8], -0.46, 0.74);
  place("fantasy-town-center", [1.8, 0, -19.2], 0.06, 0.72);
  place("pavement-fountain", [10.4, 0, -10.6], 0.25, 0.64);

  // Lush green trees (explicitly overriding any autumn default cleanly with rich greens!)
  const placeTree = (key, pos, rotY, scale, leafHex) => {
    const obj = place(key, pos, rotY, scale);
    if (obj && leafHex) tintFoliage(obj, leafHex);
    return obj;
  };
  placeTree("low-poly-game-oak-tree", [-16.2, 0, -3.4], 0.4, 0.88, "#4DA64E");
  placeTree("low-poly-game-pine-tree", [-21.4, 0, -5.2], 0.2, 0.96, "#2E7B43");
  placeTree("low-poly-game-oak-tree", [-13.2, 0, -9.8], 1.4, 0.78, "#3E8E4B");
  placeTree("low-poly-game-pine-tree", [-23.2, 0, -14.0], 0.8, 1.08, "#2B6F3D");
  placeTree("low-poly-game-oak-tree", [16.2, 0, -2.8], -0.5, 0.86, "#56AE52");
  placeTree("low-poly-game-pine-tree", [21.8, 0, -4.6], 2.1, 0.98, "#2E7B43");
  placeTree("low-poly-game-oak-tree", [12.6, 0, -8.4], 0.9, 0.76, "#3E8E4B");
  placeTree("low-poly-game-pine-tree", [23.4, 0, -13.2], 2.6, 1.06, "#2B6F3D");
  placeTree("low-poly-game-oak-tree", [-10.8, 0, -22.6], 1.7, 0.92, "#4DA64E");
  placeTree("low-poly-game-oak-tree", [12.4, 0, -22.8], 2.3, 0.92, "#4DA64E");
  placeTree("low-poly-game-pine-tree", [-17.6, 0, -25.2], 0.5, 1.10, "#2B6F3D");
  placeTree("low-poly-game-pine-tree", [19.6, 0, -25.0], 1.2, 1.10, "#2B6F3D");
  // Warm autumn accent trees at far edge (Reborn Gray dual warmth)
  placeTree("low-poly-autumn-forest-tree", [-25.6, 0, -8.2], 0.7, 0.86, "#DE8B2C");
  placeTree("low-poly-autumn-forest-tree", [25.8, 0, -7.6], 1.9, 0.84, "#D97E28");

  // Fireball, flames, billowing smoke & embers erupting behind castle roof
  const fireballSrc = root.parent?.parent?.packs?.vfx_props?.map?.get("vfx_fireball");
  const smokeSrc = root.parent?.parent?.packs?.vfx_props?.map?.get("vfx_smoke_puff");

  let fireball = new THREE.Group();
  if (fireballSrc) {
    fireball = fireballSrc.clone(true);
    fireball.traverse((o) => {
      if (o.isMesh) {
        o.frustumCulled = false;
        o.castShadow = false;
        o.receiveShadow = false;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (!m) continue;
          if (m.emissive) {
            SIMPLE_SRGB(m.emissive, [1.0, 0.34, 0.04]);
            m.emissiveIntensity = 1.8;
          }
          if (m.color) SIMPLE_SRGB(m.color, [1.0, 0.42, 0.06]);
          if (m.transparent) {
            m.depthWrite = false;
            m.side = THREE.DoubleSide;
          }
        }
      }
    });
  }
  fireball.position.set(-1.4, 24.0, -23.0);
  ext.add(fireball);

  const extPlumes = [];
  const plumeSpecs = [
    [[-4.8, 20.2, -24.5], 2.4, 1.4, 2.4, 11],
    [[-1.2, 21.4, -23.4], 2.8, 1.55, 2.8, 12],
    [[2.4, 20.6, -23.8], 2.5, 1.45, 2.5, 13],
    [[6.2, 19.4, -25.0], 2.1, 1.25, 2.1, 14],
  ];
  for (const [pos, rx, ry, rz, seed] of plumeSpecs) {
    const pl = createFlamePlume(rx, ry, rz, seed);
    pl.position.set(...pos);
    pl.userData.basePos = [...pos];
    ext.add(pl);
    extPlumes.push(pl);
  }

  const smokes = [];
  const smokeSpecs = [
    [[-7.6, 23.4, -20.5], 2.9], [[-4.4, 24.2, -19.2], 3.3],
    [[-1.0, 24.8, -18.4], 3.5], [[2.6, 24.2, -19.0], 3.2],
    [[5.8, 23.6, -20.2], 2.8], [[-9.6, 22.4, -21.8], 2.4],
    [[-2.8, 26.4, -21.2], 3.0], [[1.4, 26.2, -21.6], 2.8],
    [[-5.8, 25.4, -22.0], 2.7], [[3.8, 25.0, -22.2], 2.6],
  ];
  for (let i = 0; i < smokeSpecs.length; i++) {
    const [pos, sbase] = smokeSpecs[i];
    const sm = smokeSrc ? smokeSrc.clone(true) : new THREE.Group();
    sm.traverse((o) => {
      if (o.isMesh) {
        o.frustumCulled = false;
        o.castShadow = false;
        o.receiveShadow = false;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (!m) continue;
          SIMPLE_SRGB(m.color, [0.94, 0.92, 0.89]);
          if (m.emissive) {
            SIMPLE_SRGB(m.emissive, [0.72, 0.68, 0.62]);
            m.emissiveIntensity = 0.35;
          }
          m.opacity = 0.90;
          m.depthWrite = false;
          m.side = THREE.DoubleSide;
        }
      }
    });
    sm.position.set(...pos);
    sm.scale.setScalar(sbase);
    ext.add(sm);
    smokes.push({ mesh: sm, pos, sbase, idx: i });
  }

  // Drifting embers
  const emRng = seededRng(2026);
  const embMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  embMat.color.setRGB(2.9, 1.35, 0.15, THREE.LinearSRGBColorSpace);
  const embGeo = new THREE.SphereGeometry(1, 8, 6);
  const embers = [];
  for (let i = 0; i < 16; i++) {
    const em = new THREE.Mesh(embGeo, embMat);
    const s = lerp(0.14, 0.24, emRng());
    em.scale.setScalar(s);
    em.frustumCulled = false;
    ext.add(em);
    embers.push({
      obj: em,
      pos: [lerp(-9.0, 10.0, emRng()), lerp(15.0, 24.0, emRng()), lerp(-22.0, -13.0, emRng())],
      spd: lerp(0.5, 1.2, emRng()),
    });
  }

  // Warm exterior fire light + sunny face fill lights
  const extFireLight = new THREE.PointLight(0xff7a1c, 88, 56, 2.0);
  extFireLight.position.set(-1.2, 22.0, -20.2);
  ext.add(extFireLight);

  const dayFill = new THREE.PointLight(0xfff2d8, 48, 50, 2.0);
  dayFill.position.set(-3.0, 6.5, 10.0);
  ext.add(dayFill);

  const spdFaceLight = new THREE.PointLight(0xfff1d2, 46, 22, 2.0);
  spdFaceLight.position.set(-4.2, 4.9, 1.6);
  ext.add(spdFaceLight);

  return { group: ext, fireball, extPlumes, smokes, embers, extFireLight, dayFill, spdFaceLight };
}

// ---------------------------------------------------------------------------
// Hall Setup (State + Set + Props + VFX + GripController)
// ---------------------------------------------------------------------------
function setupHallV2State(st, renderer, lib) {
  if (st._v2) return st._v2;
  const root = new THREE.Group();
  root.name = "SpeedsterV2HallRoot";
  st.group.add(root);

  const setData = buildKayKitCastleHall(lib, root);
  const grip = new GripController();

  // Pug (CC0 low-poly-pug-dog)
  const pug = lib.clone("low-poly-pug-dog");
  pug.name = "V2_Pug";
  // Lift pug warm fur & deepen dark snout/mask so pug reads crisply in Cut 6 & P1
  pug.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const m = o.material;
    if (m.color) {
      const hex = m.color.getHexString();
      if (hex === "cdb892") {
        m.color.setHex(0xebd29e);
        m.roughness = 0.56;
        if (m.emissive) { m.emissive.setHex(0x30200e); m.emissiveIntensity = 0.30; }
      } else {
        m.color.setHex(0x564f4d);
        m.roughness = 0.46;
      }
    }
    m.needsUpdate = true;
  });
  root.add(pug);

  // Hall Gold Goblet + 10 LatheGeometry Amber Teardrop Droplets
  const dadMug = makeGoldGoblet(0.78);
  dadMug.visible = false;
  root.add(dadMug);

  const hallDroplets = makeDropletSet(10);
  for (const d of hallDroplets) {
    d.group.visible = false;
    root.add(d.group);
  }

  // Girl's Hovering Threat Chair (KayKit chair, center pivot)
  const chairGirl = lib.clone("chair", { scale: CHAIR8_SCALE });
  chairGirl.name = "V2_ChairGirl";
  chairGirl.visible = false;
  root.add(chairGirl);

  // Foreground Save 1 KayKit Chair (sweeps foreground bottom-right in Cut 6, clear of hero/pug)
  const chairFore1 = lib.clone("chair", { scale: 0.46 });
  chairFore1.name = "V2_ChairForeground1";
  root.add(chairFore1);

  // Foreground crimson book prop for Cut 6
  const bookMat = new THREE.MeshStandardMaterial({ roughness: 0.70, metalness: 0.05 });
  SIMPLE_SRGB(bookMat.color, [0.72, 0.12, 0.16]);
  const bookFore = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.24, 0.90), bookMat);
  bookFore.castShadow = true;
  root.add(bookFore);

  // Slim floating debris planks tucked far to sides/back (never crossing hero/target sightlines!)
  const plankMat = new THREE.MeshStandardMaterial({ roughness: 0.72, metalness: 0.04 });
  SIMPLE_SRGB(plankMat.color, [0.56, 0.38, 0.22]);
  const planks = [];
  for (const [scale, pos, rot] of [
    [[1.8, 0.16, 0.12], [8.9, 4.4, -9.4], [0.2, 0.45, 0.38]],
    [[1.7, 0.15, 0.11], [-9.2, 5.0, -10.8], [-0.18, -0.5, -0.32]],
  ]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(...scale), plankMat);
    m.position.set(...pos);
    m.rotation.set(...rot);
    m.castShadow = true;
    root.add(m);
    planks.push(m);
  }
  // Frozen decorative goblets positioned far to outer aisles (clear of all hero/target cones)
  const frozenGoblets = [];
  for (const [pos, rot, sc] of [
    [[8.6, 3.8, -6.2], [0.6, 0.8, 0.4], 0.72],
    [[-9.0, 4.4, -8.0], [1.3, 1.8, 0.9], 0.68],
    [[7.8, 4.9, -13.6], [0.9, 2.4, 0.3], 0.66],
  ]) {
    const g = makeGoldGoblet(sc);
    g.position.set(...pos);
    g.rotation.set(...rot);
    root.add(g);
    frozenGoblets.push(g);
  }

  // Hero macro accent details: sculpted brushed bezel + emissive seam on right wrist cuff, sleek curved visor polish
  const spdEntry = st.chars.get("speedster");
  let cuffAccent = null;
  let visorAccent = null;
  if (spdEntry?.el) {
    const spdEl = spdEntry.el;
    // Wrist cuff trim (attached to wristR_socket; +Y is arm axis)
    const cuffG = new THREE.Group();
    cuffG.name = "V2_WristCuffAccent";
    const titaniumMat = new THREE.MeshStandardMaterial({
      color: 0xc2d6ea,
      metalness: 0.88,
      roughness: 0.26,
      emissive: 0x1a4d78,
      emissiveIntensity: 0.25,
      envMapIntensity: 0.55,
    });
    const darkFrameMat = new THREE.MeshStandardMaterial({
      color: 0x243044,
      metalness: 0.86,
      roughness: 0.28,
      envMapIntensity: 0.45,
    });
    const seamMat = new THREE.MeshStandardMaterial({
      color: 0x0a2a3c,
      emissive: 0x2ee6ff,
      emissiveIntensity: 2.8,
      roughness: 0.2,
      metalness: 0.1,
    });
    const outerBezel = new THREE.Mesh(new THREE.TorusGeometry(0.525, 0.034, 12, 36), titaniumMat);
    outerBezel.rotation.x = Math.PI / 2;
    const outerBacking = new THREE.Mesh(new THREE.TorusGeometry(0.535, 0.022, 10, 36), darkFrameMat);
    outerBacking.rotation.x = Math.PI / 2;
    outerBacking.position.y = -0.028;
    const topSeam = new THREE.Mesh(new THREE.TorusGeometry(0.522, 0.014, 8, 36), seamMat);
    topSeam.rotation.x = Math.PI / 2;
    topSeam.position.y = 0.072;
    const botSeam = topSeam.clone();
    botSeam.position.y = -0.072;
    // Accent side bezel lugs
    for (const [lx, lz] of [[0.37, 0.37], [-0.37, 0.37], [0.37, -0.37], [-0.37, -0.37]]) {
      const lug = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.20, 0.10), titaniumMat);
      lug.position.set(lx, 0, lz);
      cuffG.add(lug);
    }
    cuffG.add(outerBacking, outerBezel, topSeam, botSeam);
    cuffG.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
    if (spdEl.sockets?.wristR_socket) {
      spdEl.sockets.wristR_socket.add(cuffG);
      cuffAccent = { group: cuffG, titaniumMat, seamMat, darkFrameMat };
    }

    // Visor polish: raise slightly off cheeks, slim profile, glossy azure glass + bright silver curved brow rim
    if (spdEl.visorObj) {
      spdEl.visorObj.position.set(0, 0.70, 0.60);
      spdEl.visorObj.scale.set(1.0, 0.82, 1.0);
      spdEl.visorObj.traverse((o) => {
        if (!o.isMesh) return;
        const nm = o.name || "";
        if (nm === "VisorGlass" || o.material?.name === "Mat_VisorGlass") {
          o.material = o.material.clone();
          o.material.color.setHex(0x11406e);
          o.material.emissive.setHex(0x2585e6);
          o.material.emissiveIntensity = 0.52;
          o.material.opacity = 0.24;
          o.material.roughness = 0.08;
          o.material.metalness = 0.30;
          o.material.needsUpdate = true;
          visorAccent = { glassMat: o.material };
        } else if (nm.startsWith("VisorFrame") || nm === "VisorArm") {
          o.material = o.material.clone();
          o.material.color.setHex(0xdceeff);
          o.material.emissive.setHex(0x3a82c4);
          o.material.emissiveIntensity = 0.22;
          o.material.metalness = 0.90;
          o.material.roughness = 0.20;
          o.material.needsUpdate = true;
        }
      });
    }
    // Add curved sleek brow rim + subtle cyan lower seam on Head bone
    if (spdEl.bones?.Head) {
      const rimG = new THREE.Group();
      rimG.name = "V2_VisorCurvedRim";
      const silverRimMat = new THREE.MeshStandardMaterial({
        color: 0xe2f2ff,
        metalness: 0.92,
        roughness: 0.18,
        emissive: 0x2c6fae,
        emissiveIntensity: 0.25,
        envMapIntensity: 0.55,
      });
      const cyanTrimMat = new THREE.MeshStandardMaterial({
        color: 0x144a78,
        emissive: 0x38d2ff,
        emissiveIntensity: 0.7,
        metalness: 0.5,
        roughness: 0.22,
      });
      const browArc = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.032, 10, 32, 1.52), silverRimMat);
      browArc.rotation.x = Math.PI / 2;
      browArc.rotation.z = Math.PI + 0.76;
      browArc.position.set(0, 0.76, 0.60);
      const lowArc = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.016, 8, 28, 1.28), cyanTrimMat);
      lowArc.rotation.x = Math.PI / 2;
      lowArc.rotation.z = Math.PI + 0.64;
      lowArc.position.set(0, 0.62, 0.60);
      rimG.add(browArc, lowArc);
      rimG.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
      spdEl.bones.Head.add(rimG);
      visorAccent = { ...(visorAccent || {}), rimGroup: rimG, silverRimMat, cyanTrimMat };
    }
  }

  // Dynamic KayKit debris for Save 1/2/3/10 (chairs & rubble blasting loose / flying on TIME.)
  const debrisChairs = [];
  for (const [idx, p1, r1, sc] of [
    [0, [-5.6, 3.2, 4.0], [0.55, -0.4, 0.7], 0.52],
    [1, [4.5, 2.2, 2.6], [-0.35, 0.5, 0.65], 0.48],
    [2, [-1.6, 4.4, -5.8], [0.8, -0.6, 0.5], 0.50],
    [3, [7.8, 2.8, -1.6], [0.4, 1.1, -0.5], 0.46],
  ]) {
    const ch = lib.clone("chair", { scale: sc });
    ch.name = `V2_DebrisChair_${idx}`;
    root.add(ch);
    debrisChairs.push({ obj: ch, p1, r1, seed: idx + 3 });
  }
  const debrisRubble = [];
  for (const [idx, p1, r1, sc] of [
    [0, [-8.2, 2.4, -8.2], [0.4, 0.7, 0.2], 0.56],
    [1, [7.6, 3.0, -9.5], [-0.3, 0.9, -0.3], 0.48],
    [2, [-2.2, 3.4, -7.8], [0.6, -0.5, 0.4], 0.45],
  ]) {
    const rb = lib.clone("rubble_large", { scale: sc });
    rb.name = `V2_DebrisRubble_${idx}`;
    root.add(rb);
    debrisRubble.push({ obj: rb, p1, r1, seed: idx + 17 });
  }

  // Fireball + burst + fire wall plumes
  const fbSrc = renderer.packs.vfx_props?.map?.get("vfx_fireball");
  let fireball = new THREE.Group();
  if (fbSrc) {
    fireball = fbSrc.clone(true);
    fireball.traverse((o) => {
      if (o.isMesh) {
        o.frustumCulled = false;
        o.castShadow = false;
        o.receiveShadow = false;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (!m) continue;
          if (m.emissive) {
            SIMPLE_SRGB(m.emissive, [1.0, 0.36, 0.04]);
            m.emissiveIntensity = 2.0;
          }
          if (m.color) SIMPLE_SRGB(m.color, [1.0, 0.42, 0.05]);
          if (m.transparent) {
            m.depthWrite = false;
            m.side = THREE.DoubleSide;
          }
        }
      }
    });
  }
  root.add(fireball);

  const burstSrc = renderer.packs.vfx_props?.map?.get("vfx_impact_burst");
  let impactBurst = new THREE.Group();
  if (burstSrc) {
    impactBurst = burstSrc.clone(true);
    impactBurst.traverse((o) => {
      if (o.isMesh) {
        o.frustumCulled = false;
        o.castShadow = false;
        o.receiveShadow = false;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (!m) continue;
          if (m.transparent) m.depthWrite = false;
        }
      }
    });
  }
  root.add(impactBurst);

  // Back fire wall plumes using vfx_lib.createFlamePlume
  const fwPlumes = [];
  const fwSpecs = [
    [-6.2, 0.6, -26.0, 3.0, 2.2, 2.4, 1],
    [-2.2, 0.5, -25.2, 3.4, 2.6, 2.8, 2],
    [0.0, 0.5, -25.0, 3.8, 2.9, 3.0, 3],
    [2.2, 0.5, -25.2, 3.4, 2.6, 2.8, 4],
    [6.2, 0.6, -26.0, 3.0, 2.2, 2.4, 5],
  ];
  for (const [fx, fy, fz, rx, ry, rz, seed] of fwSpecs) {
    const pl = createFlamePlume(rx, ry, rz, seed);
    pl.position.set(fx, fy, fz);
    root.add(pl);
    fwPlumes.push(pl);
  }

  // VFX Lib: Concentric Shockwave Rings
  const shockRings = createShockwaveRings([
    { radius: 2.8, tubeW: 0.24, colorRgb: [0.32, 0.88, 1.0], phase: 0.0, speed: 1.0 },
    { radius: 4.1, tubeW: 0.24, colorRgb: [1.0, 0.68, 0.22], phase: 0.14, speed: 1.0 },
    { radius: 5.5, tubeW: 0.26, colorRgb: [0.56, 0.94, 1.0], phase: 0.28, speed: 1.0 },
  ]);
  shockRings.group.position.set(0, 0.18, -18.0);
  root.add(shockRings.group);

  // VFX Lib: Dual-Layer Fresnel Shockwave Domes
  const domeOuter = createFresnelDome({
    radius: 1.0,
    innerRgb: [1.0, 0.42, 0.10],
    rimRgb: [0.32, 0.88, 1.0],
    strength: 1.25,
  });
  const domeInner = createFresnelDome({
    radius: 1.0,
    innerRgb: [0.42, 0.90, 1.0],
    rimRgb: [1.0, 0.54, 0.12],
    strength: 1.0,
  });
  domeOuter.position.set(0, 5.2, -16.5);
  domeInner.position.set(0, 5.2, -16.5);
  root.add(domeOuter, domeInner);

  // VFX Lib: Floor Crack Decals (molten orange blast + cyan Speedster rune stand)
  const blastCrack = createFloorCrackDecal({
    centerThree: [0, 0.02, -11.5],
    radius: 6.4,
    crackCount: 18,
    colorRgb: [1.0, 0.42, 0.10],
    yOffset: 0.025,
  });
  root.add(blastCrack);

  const runeCrack = createFloorCrackDecal({
    centerThree: [-2.0, 0.02, 1.5],
    radius: 3.4,
    crackCount: 14,
    colorRgb: [0.28, 0.88, 1.0],
    yOffset: 0.028,
  });
  root.add(runeCrack);

  // VFX Lib: Clockwork Rune Ring (behind Speedster in Cut 5 & lingering in Cut 10)
  const runeRing = createClockworkRuneRing({
    radius: 5.6,
    primaryRgb: [0.30, 0.88, 1.0],
    accentRgb: [1.0, 0.78, 0.26],
  });
  runeRing.group.position.set(-2.0, 5.1, -3.1);
  root.add(runeRing.group);

  // VFX Lib: 15Hz Stepped Cyan Lightning Arcs (6 reusable arcs)
  const lightning = createLightningArcs({
    count: 6,
    colorRgb: [0.30, 0.90, 1.0],
    coreRgb: [1.0, 1.0, 1.0],
    segments: 12,
    jitter: 0.38,
  });
  root.add(lightning.group);

  // VFX Lib: Progressive Translucent Cyan Ribbon Trails
  const ribbons = [];
  const addRibbon = (name, ptsThree, widthHead, widthTail, fApp, fEnd, opts = {}) => {
    const mesh = createProgressiveRibbonTrail(ptsThree, {
      widthHead,
      widthTail,
      colorEdge: opts.colorEdge || [0.16, 0.78, 1.0],
      colorCore: opts.colorCore || [0.95, 1.0, 1.0],
      tubularSegs: 84,
      radialSegs: 4,
      pointSpace: "three",
    });
    root.add(mesh);
    ribbons.push({ mesh, fApp, fEnd, name, ...opts });
  };

  // Save 1 Pug arc (Cut 6)
  addRibbon("Pug_Arc", [
    [-2.8, 2.2, 1.0], [-3.8, 2.3, -0.6], [-4.3, 2.3, 0.6], [-6.0, 2.2, 1.9],
  ], 0.46, 0.12, 102, 140);
  // Save 2 Kid low zip (Cut 7)
  addRibbon("Kid_Zip", [
    [3.4, 2.5, 1.6], [1.2, 2.6, -1.2], [-1.2, 2.7, -1.0], [-3.8, 2.6, 0.4],
  ], 0.50, 0.13, 140, 180);
  // Save 3 Chair redirect burst ribbon (starts AFTER hit-stop f=201, trailing behind hero away from girl!)
  addRibbon("Girl_Burst", [
    [6.5, 2.4, -2.4], [5.4, 3.0, -1.2], [3.6, 3.4, 0.6], [1.4, 3.0, 1.8],
  ], 0.40, 0.11, 201, 215);
  // Save 4 Dad figure-8 loop (Cut 9A/9B)
  addRibbon("Dad_Loop", [
    [-1.8, 3.4, -0.6], [-3.0, 4.4, -3.8], [-4.2, 4.8, -5.0], [-2.2, 4.4, -4.2], [0.4, 3.4, -4.4],
  ], 0.44, 0.12, 208, 232);
  // Save 5 Grandma spiral (Cut 9C clean 3/4 front-side wrap around Grandma @ [-6.4, 1.15, -5.8])
  addRibbon("Grandma_Spiral", [
    [-3.6, 4.4, -4.4], [-5.2, 5.0, -5.0], [-6.9, 4.5, -5.6], [-6.5, 3.3, -6.4], [-5.4, 3.0, -5.2], [-6.6, 4.3, -5.2], [-4.2, 4.2, -4.8],
  ], 0.42, 0.11, 236, 248);
  // Save 5 Doorway exit sweep (Cut 9D)
  addRibbon("DoorExit", [
    [-4.2, 3.2, 1.4], [-5.6, 3.4, 3.8], [-6.8, 3.2, 6.8], [-7.6, 3.1, 9.2],
  ], 0.56, 0.14, 246, 274);
  // Lingering Bullet-Time Spiral Ribbons for Empty Hall Bird's-Eye Crane (Cut 10 f=256..280)
  addRibbon("Empty_Loop_A", [
    [-9.0, 3.2, 0.5], [-6.2, 4.6, -4.2], [-2.4, 5.4, -9.2], [3.2, 5.0, -6.5], [7.8, 4.2, -11.0], [4.2, 4.8, -15.8],
  ], 0.68, 0.16, 240, 286);
  addRibbon("Empty_Loop_B", [
    [8.4, 3.4, 1.2], [5.2, 4.8, -4.6], [-0.8, 5.6, -10.8], [-5.8, 5.0, -7.2], [-8.2, 4.4, -12.5],
  ], 0.64, 0.15, 244, 286);

  // Dark smoke puffs for TIME. resume (Cut 10 f=272..295)
  const smokeSrc = renderer.packs.vfx_props?.map?.get("vfx_smoke_puff");
  const timeSmokes = [];
  const smokeSpecs = [
    [[-5.8, 5.6, -19.5], 4.6], [[5.8, 5.8, -19.8], 4.8],
    [[0.0, 7.2, -21.0], 5.4], [[-3.8, 6.4, -17.5], 4.2],
    [[3.8, 6.6, -17.8], 4.4], [[0.0, 4.8, -15.2], 3.8],
  ];
  for (let i = 0; i < smokeSpecs.length; i++) {
    const [pos, smax] = smokeSpecs[i];
    const sm = smokeSrc ? smokeSrc.clone(true) : new THREE.Group();
    sm.traverse((o) => {
      if (o.isMesh) {
        o.frustumCulled = false;
        o.castShadow = false;
        o.receiveShadow = false;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (!m) continue;
          SIMPLE_SRGB(m.color, [0.16, 0.14, 0.15]);
          if (m.emissive) {
            SIMPLE_SRGB(m.emissive, [0.24, 0.09, 0.03]);
            m.emissiveIntensity = 0.20;
          }
          m.opacity = 0.94;
          m.depthWrite = false;
          m.side = THREE.DoubleSide;
        }
      }
    });
    sm.visible = false;
    root.add(sm);
    timeSmokes.push({ mesh: sm, pos, smax, idx: i });
  }

  // Cyan contact ripple ring for chair push (compact, does NOT streak over girl's torso)
  const contactRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.0, 0.045, 10, 40),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  contactRing.material.color.setRGB(0.22, 1.15, 1.85, THREE.LinearSRGBColorSpace);
  contactRing.visible = false;
  contactRing.renderOrder = 8;
  root.add(contactRing);

  // Safe arrival ripple ring (Cut 9D/10)
  const safeRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.0, 0.14, 10, 44),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  safeRing.material.color.setRGB(0.45, 1.8, 2.8, THREE.LinearSRGBColorSpace);
  safeRing.rotation.x = Math.PI / 2;
  safeRing.position.set(-6.6, 0.22, 2.2);
  safeRing.visible = false;
  safeRing.renderOrder = 7;
  root.add(safeRing);

  // Dedicated dynamic lights for Hall
  const lights = {
    fireCore: new THREE.PointLight(0xff6a14, 0, 56, 2.0),
    fireBack: new THREE.PointLight(0xff5408, 0, 64, 2.0),
    macroFill: new THREE.PointLight(0xfff0d8, 0, 18, 2.0),
    pugFill: new THREE.PointLight(0xffedc4, 0, 8.5, 2.0),
    cyanRim: new THREE.PointLight(0x3ac8ff, 0, 32, 2.0),
  };
  lights.fireCore.position.set(0, 5.4, -20.5);
  lights.fireBack.position.set(0, 8.2, -25.0);
  lights.pugFill.position.set(0, 5.0, 3.0);
  root.add(lights.fireCore, lights.fireBack, lights.macroFill, lights.pugFill, lights.cyanRim);

  st._v2 = {
    root,
    setData,
    grip,
    pug,
    dadMug,
    hallDroplets,
    chairGirl,
    chairFore1,
    bookFore,
    planks,
    frozenGoblets,
    debrisChairs,
    debrisRubble,
    fireball,
    impactBurst,
    fwPlumes,
    shockRings,
    domeOuter,
    domeInner,
    blastCrack,
    runeCrack,
    runeRing,
    lightning,
    ribbons,
    timeSmokes,
    contactRing,
    safeRing,
    lights,
    contactSnapshot: null,
    chairContactLocal: [1.0, 0.0, 0.0],
    cuffAccent,
    visorAccent,
    chairFore1Start: null,
  };
  return st._v2;
}

// ---------------------------------------------------------------------------
// Outside Payoff Setup
// ---------------------------------------------------------------------------
function setupOutsideV2State(st, renderer, lib) {
  if (st._v2) return st._v2;
  const root = new THREE.Group();
  root.name = "SpeedsterV2OutsideRoot";
  st.group.add(root);

  const setData = buildCastleLawnExterior(lib, root);
  const grip = new GripController();

  const pug = lib.clone("low-poly-pug-dog");
  pug.name = "V2_OutsidePug";
  root.add(pug);

  const dadGoblet = makeGoldGoblet(0.78);
  dadGoblet.name = "V2_OutsideDadGoblet";
  root.add(dadGoblet);

  st._v2 = {
    root,
    setData,
    grip,
    pug,
    dadGoblet,
    contactSnapshot: null,
  };
  return st._v2;
}

// ---------------------------------------------------------------------------
// Hall Character Override (exact per-frame poses, expressions, attachments)
// ---------------------------------------------------------------------------
function hallV2CharOverride(c, ctx) {
  const f = ctx.globalFrame;
  const cid = c.id;

  // --- SPEEDSTER ---
  if (cid === "speedster") {
    // Cut 1: Establishing hall strut
    if (f <= 38) {
      const u = f / 38;
      const breath = 0.6 * Math.sin(f * 0.22);
      const pose = {
        _base: "hero_stand",
        Torso: [-2.5 + breath, -12 + 4 * Math.sin(u * Math.PI), 0],
        Head: [-3, 10 - 6 * Math.sin(u * Math.PI), 2],
        "Arm.L": [6, 0, -4],
        "Arm.R": [-14 + 4 * Math.sin(u * 3), 6, 4],
        "Leg.L": [-6, 0, 0],
        "Leg.R": [6, 0, 0],
      };
      return {
        pos: [-3.6, 0, -1.8],
        yawDeg: -14,
        poseState: resolvePoseWithGround(pose),
        expr: f < 20 ? "smirk" : "smile",
      };
    }
    // Cut 2: Low Blast — thrown airborne in shock, lands into bullet-time stance
    if (f <= 53) {
      const u = easeOutCubic((f - 39) / 14);
      const p = lerp3([-3.6, 0.2, -1.8], [-2.0, 0.85, 2.4], u);
      return {
        pos: p,
        yawDeg: lerp(-14, 8, u),
        poseState: resolvePoseWithGround(f < 44 ? "shock" : "recoil"),
        expr: f < 43 ? "shocked" : "determined",
      };
    }
    // Cut 3: Tight Wrist/Bracelet Macro (f=54..66)
    if (f <= 66) {
      const u = (f - 54) / 12;
      const pose = {
        _base: "power_wrist_raise",
        Torso: [-4, -18, 0],
        Head: [4, 20, 0],
        "Arm.R": [-126, -12, -10],
        "Arm.L": [8, 0, -4],
        "Leg.L": [-10, 0, 0],
        "Leg.R": [10, 0, 0],
      };
      return {
        pos: [-2.0, 0.85, 2.4],
        yawDeg: 12 + 2 * u,
        poseState: resolvePoseWithGround(pose),
        expr: "smirk",
      };
    }
    // Cut 4: Tight Eye/Visor Macro Push (f=67..81) — 0.25s snap smirk -> determined @ f=74
    if (f <= 81) {
      const u = (f - 67) / 14;
      const pose = {
        _base: "hero_stand",
        Torso: [-3, -10, 0],
        Head: [-2, 8, 0],
        "Arm.R": [-28, 8, -6],
        "Arm.L": [8, 0, -4],
        "Leg.L": [-7, 0, 0],
        "Leg.R": [7, 0, 0],
      };
      let ps = resolvePoseWithGround(pose);
      const expr = f >= 74 ? "determined" : "smirk";
      if (f >= 74 && f < 78) {
        ps = applyFaceSwapSnap(ps, f, 74, { holdFrames: 3, ampDeg: 4.5 });
      }
      return {
        pos: [-2.0, 0.85 + 0.04 * u, 2.6],
        yawDeg: 6,
        poseState: ps,
        expr,
      };
    }
    // Cut 5: Dead-Center Frontal Strut + Clockwork Rune Ring (f=82..101)
    if (f <= 101) {
      const u = (f - 82) / 19;
      const rise = smootherstep(clamp01((f - 86) / 12));
      const pose = {
        _base: "hero_stand",
        Torso: [lerp(14, -2, rise), lerp(0, -4, rise), 0],
        Head: [lerp(-12, -3, rise), lerp(0, 4, rise), 0],
        "Arm.L": [lerp(-24, 6, rise), 4, -4],
        "Arm.R": [lerp(-36, -14, rise), -4, 4],
        "Leg.L": [lerp(-20, -7, rise), 0, 0],
        "Leg.R": [lerp(18, 7, rise), 0, 0],
      };
      return {
        pos: [-2.0, lerp(0.10, 0.55, rise), 1.5],
        yawDeg: lerp(0, -4, u),
        poseState: resolvePoseWithGround(pose),
        expr: f < 90 ? "determined" : "smirk",
      };
    }
    // Cut 6: Save 1 Pug Cradle (f=102..139)
    if (f <= 139) {
      // Smooth arc carrying pug squarely in front of camera track (clear left-column backdrop)
      const segs = [
        [102, 114, [[-3.2, 1.35, -1.5], [-3.7, 1.38, -0.4], [-4.0, 1.38, 0.25]], "in_out"],
        [114, 125, [[-4.0, 1.38, 0.25], [-4.3, 1.38, 0.65], [-4.7, 1.35, 1.0]], "in_out"],
        [125, 135, [[-4.7, 1.35, 1.0], [-5.4, 1.33, 1.45], [-6.0, 1.30, 1.7]], "in_out"],
        [135, 139, [[-6.0, 1.30, 1.7], [-6.6, 1.28, 2.1]], "in"],
      ];
      const p = sampleSegments(segs, f);
      const stride = Math.floor((f - 102) / 6) % 2;
      const base = POSE_PRESETS[stride === 0 ? "carry_cradle_run_a" : "carry_cradle_run_b"];
      const pose = { ...base, Torso: [6, stride === 0 ? -4 : 4, 0], Head: [-5, 4, 0] };
      return {
        pos: p,
        yawDeg: 10 + 4 * Math.sin(f * 0.25),
        poseState: { pose, rootZ: 0.0, scaleY: 1.0 },
        expr: f < 132 ? "determined" : "grin",
      };
    }
    // Cut 7: Save 2 Kid Shoulder Carry — Ultra-Low Floor Crawl (f=140..177)
    if (f <= 177) {
      const segs = [
        [140, 152, [[1.3, 0.14, -2.1], [0.5, 0.12, -2.0], [-0.3, 0.10, -1.9]], "in_out"],
        [152, 166, [[-0.3, 0.10, -1.9], [-1.1, 0.10, -1.8], [-1.9, 0.09, -1.7]], "in_out"],
        [166, 174, [[-1.9, 0.09, -1.7], [-2.5, 0.08, -1.5], [-2.9, 0.08, -1.4]], "in_out"],
        [174, 177, [[-2.9, 0.08, -1.4], [-3.5, 0.05, -1.8]], "in_out"],
      ];
      const p = sampleSegments(segs, f);
      const stride = Math.floor((f - 140) / 5) % 2;
      // Exact panel-3 raised left arm [-128, 16, -22] locking kid on shoulderL_socket!
      const pose = {
        Torso: [4, stride === 0 ? 3 : -1, -3],
        Head: [-3, -6 + 3 * Math.sin(f * 0.25), 2],
        "Arm.L": [-128, 16, -22],
        "Arm.R": stride === 0 ? [-24, -8, 8] : [18, -8, 6],
        "Leg.L": stride === 0 ? [-36, 0, 0] : [32, 0, 0],
        "Leg.R": stride === 0 ? [32, 0, 0] : [-36, 0, 0],
      };
      return {
        pos: p,
        yawDeg: 2 + 2 * Math.sin(f * 0.2),
        poseState: { pose, rootZ: 0.0, scaleY: 1.0 },
        expr: f < 170 ? "determined" : "smile",
      };
    }
    // Cut 8A: OTS Setup behind Girl — charging center toward camera/chair (f=178..193)
    if (f <= 193) {
      const u = smootherstep(clamp01((f - 178) / 15));
      const p = lerp3([2.55, 0.28, 1.85], [4.15, 0.22, -0.35], u);
      const stride = Math.floor((f - 178) / 5) % 2;
      const pose = {
        Torso: [12, -22, 0],
        Head: [-5, 18, 0],
        "Arm.R": [stride === 0 ? -68 : -82, -8, 6],
        "Arm.L": [stride === 0 ? 34 : 26, 0, -6],
        "Leg.L": stride === 0 ? [-28, 0, 0] : [26, 0, 0],
        "Leg.R": stride === 0 ? [26, 0, 0] : [-28, 0, 0],
      };
      return {
        pos: p,
        yawDeg: 166,
        poseState: { pose, rootZ: 0.0, scaleY: 1.0 },
        expr: "determined",
      };
    }
    // Cut 8B: Dutch Chair-Redirect Snap (f=194..213)
    if (f <= 213) {
      // 2-frame anime hit-stop at f=198..199!
      const fEff = applyHitStop(f, 198, 2);
      if (fEff <= 198) {
        const u = clamp01((fEff - 184) / 14);
        const pose = {
          ...POSE_PRESETS.push_redirect_R,
          "Arm.R": [lerp(-68, -92, smoothstep(u)), 0, 4],
        };
        const p = [
          CHAIR8_SPEEDSTER_POS[0],
          lerp(0.48, CHAIR8_SPEEDSTER_POS[1], smoothstep(u)),
          lerp(CHAIR8_SPEEDSTER_POS[2] - 0.35, CHAIR8_SPEEDSTER_POS[2], smoothstep(u)),
        ];
        return {
          pos: p,
          yawDeg: CHAIR8_SPEEDSTER_YAW,
          poseState: { pose, rootZ: 0.0, scaleY: 1.0 },
          expr: fEff >= 198 ? "smirk" : "determined",
        };
      }
      // After hit-stop: rebound & zip right-up toward Dad/Goblet two-shot
      const u = easeOutCubic(clamp01((f - 199) / 14));
      const p = lerp3(
        [CHAIR8_SPEEDSTER_POS[0], CHAIR8_SPEEDSTER_POS[1], CHAIR8_SPEEDSTER_POS[2]],
        [1.2, 0.95, -3.0],
        u
      );
      const stride = Math.floor((f - 200) / 4) % 2;
      return {
        pos: p,
        yawDeg: lerp(CHAIR8_SPEEDSTER_YAW, 12, u),
        poseState: { pose: POSE_PRESETS[stride === 0 ? "run_a" : "run_b"], rootZ: 0.0, scaleY: 1.0 },
        expr: "grin",
      };
    }
    // Cut 9A: Dad Dash (+14° Dutch) (f=214..225) — arrives at HALL_HERO_GOBLET_POS
    if (f <= 225) {
      const u = smootherstep(clamp01((f - 214) / 11));
      const p = lerp3([-1.4, 1.1, -0.4], HALL_HERO_GOBLET_POS, u);
      const grab = smoothstep(clamp01((f - 216) / 5));
      const pose = {
        _base: "grab_cup_R",
        Torso: [12, lerp(-16, -24, grab), 0],
        Head: [-4, 18, 0],
        "Arm.R": [lerp(-64, -78, grab), -10, 6],
        "Arm.L": [34, 0, -8],
        "Leg.L": [-18, 0, 0],
        "Leg.R": [16, 0, 0],
      };
      return {
        pos: p,
        yawDeg: lerp(-12, 6, u),
        poseState: { pose, rootZ: 0.0, scaleY: 1.0 },
        expr: f < 218 ? "determined" : "smirk",
      };
    }
    // Cut 9B: Goblet Macro Catch (f=226..235)
    if (f <= 235) {
      const pose = {
        ...POSE_PRESETS.grab_cup_R,
        Torso: [10, -24, 0],
        Head: [-4, 20, 0],
      };
      return {
        pos: [...HALL_HERO_GOBLET_POS],
        yawDeg: 6,
        poseState: { pose, rootZ: 0.0, scaleY: 1.0 },
        expr: "smirk",
      };
    }
    // Cut 9C: Clean 3/4 Front-Side Grandma Rescue (f=236..245)
    if (f <= 245) {
      const u = clamp01((f - 236) / 9);
      const p = lerp3([-3.05, 0.72, -4.55], [-3.65, 0.70, -5.15], u);
      const stride = Math.floor((f - 236) / 4) % 2;
      return {
        pos: p,
        yawDeg: -26 - 6 * u,
        poseState: { pose: POSE_PRESETS[stride === 0 ? "run_b" : "run_a"], rootZ: 0.0, scaleY: 1.0 },
        expr: "smirk",
      };
    }
    // Cut 9D: Doorway Exit Snap (f=246..255)
    if (f <= 255) {
      const u = easeOutCubic(clamp01((f - 246) / 9));
      const p = lerp3([-5.4, 0.85, 4.2], [-6.75, 0.75, 7.5], u);
      const stride = Math.floor((f - 246) / 4) % 2;
      return {
        pos: p,
        yawDeg: -28,
        poseState: { pose: POSE_PRESETS[stride === 0 ? "run_a" : "run_b"], rootZ: 0.0, scaleY: 1.0 },
        expr: "smirk",
      };
    }
    // Cut 10: Empty Hall + TIME Resume (f=256..295) — SPEEDSTER GONE!
    return {
      pos: [0, -60.0, 0],
      yawDeg: 0,
      poseState: resolvePoseWithGround("idle"),
      expr: "neutral",
      skipTransform: false,
    };
  }

  // --- KID ---
  if (cid === "kid") {
    if (f <= 38) {
      const u = f / 38;
      return {
        pos: [2.3, 0, -2.0],
        yawDeg: 12 + 4 * Math.sin(u * Math.PI),
        poseState: resolvePoseWithGround({
          _base: "idle",
          Torso: [0, 8, 0],
          Head: [-2, -10, 2],
          "Arm.R": [-54 - 18 * Math.sin(f * 0.42), 0, -10],
          "Arm.L": [8, 0, -4],
        }),
        expr: "grin",
      };
    }
    if (f <= 53) {
      const u = easeOutCubic((f - 39) / 14);
      const p = lerp3([2.3, 0, -2.0], [2.8, 3.6, -4.6], u);
      return {
        pos: p,
        yawDeg: lerp(14, -8, u),
        poseState: resolvePoseWithGround("shock"),
        expr: "shocked",
      };
    }
    // Frozen airborne in bullet time (f=54..139)
    if (f <= 139) {
      return {
        pos: [2.8, 3.6, -4.6],
        yawDeg: -8,
        poseState: { pose: POSE_PRESETS.shock, rootZ: 0.0, scaleY: 1.0 },
        expr: "shocked",
      };
    }
    // Cut 7: Carried upright on speedster shoulderL_socket (f=140..174) via skipTransform!
    if (f <= 174) {
      const kidPerchPose = {
        Torso: [-4, 0, 0],
        Head: [-2, -14, 4],
        "Arm.L": [-12, 0, -8],
        "Arm.R": [-14, 0, 8],
        "Leg.L": [-58, 0, -10],
        "Leg.R": [-54, 0, 10],
      };
      return {
        skipTransform: true,
        poseState: { pose: kidPerchPose, rootZ: 0.0, scaleY: 1.0 },
        expr: f < 168 ? "shocked" : "grin",
      };
    }
    // Saved & cleared!
    return {
      pos: [0, -60.0, 0],
      yawDeg: 0,
      poseState: resolvePoseWithGround("idle"),
      expr: "grin",
    };
  }

  // --- GIRL ---
  if (cid === "girl") {
    if (f <= 38) {
      return {
        pos: [5.7, 0, -0.5],
        yawDeg: -16,
        poseState: resolvePoseWithGround({
          _base: "idle",
          Torso: [0, -6, 0],
          Head: [-2, 8, 2],
          "Arm.L": [6, 0, -4],
          "Arm.R": [-10 + 8 * Math.sin(f * 0.3), 0, 4],
        }),
        expr: "smile",
      };
    }
    if (f <= 53) {
      const u = easeOutCubic((f - 39) / 14);
      const p = lerp3([5.7, 0, -0.5], [CHAIR8_GIRL_POS[0], CHAIR8_GIRL_POS[1], CHAIR8_GIRL_POS[2]], u);
      return {
        pos: p,
        yawDeg: lerp(-16, -18, u),
        poseState: resolvePoseWithGround("shock"),
        expr: "shocked",
      };
    }
    if (f <= 193) {
      return {
        pos: [...CHAIR8_GIRL_POS],
        yawDeg: -18,
        poseState: { pose: POSE_PRESETS.shock, rootZ: 0.0, scaleY: 1.0 },
        expr: "worried",
      };
    }
    // Cut 8B: Chair redirected safely! Guidance glide & relief
    if (f <= 213) {
      const u = easeOutCubic(clamp01((f - 199) / 14));
      const p = [
        lerp(CHAIR8_GIRL_POS[0], 0.85, u),
        lerp(CHAIR8_GIRL_POS[1], 0.95, u),
        lerp(CHAIR8_GIRL_POS[2], -2.70, u),
      ];
      return {
        pos: p,
        yawDeg: lerp(-18, -8, u),
        poseState: resolvePoseWithGround(f <= 205 ? "shock" : "relaxed"),
        expr: f <= 203 ? "shocked" : "smile",
      };
    }
    return {
      pos: [0, -60.0, 0],
      yawDeg: 0,
      poseState: resolvePoseWithGround("idle"),
      expr: "smile",
    };
  }

  // --- DAD ---
  if (cid === "dad") {
    if (f <= 38) {
      return {
        pos: [-0.6, 0, 1.2],
        yawDeg: 14,
        poseState: resolvePoseWithGround({
          _base: "idle",
          Torso: [0, -4, 0],
          Head: [-2, 6, 2],
          "Arm.L": [6, 0, -4],
          "Arm.R": [-14 + 8 * Math.sin(f * 0.28), 0, 4],
        }),
        expr: "smirk",
      };
    }
    if (f <= 53) {
      const u = easeOutCubic((f - 39) / 14);
      const p = lerp3([-0.6, 0, 1.2], HALL_DAD_POS, u);
      return {
        pos: p,
        yawDeg: lerp(14, 26, u),
        poseState: resolvePoseWithGround("shock"),
        expr: "shocked",
      };
    }
    if (f <= 213) {
      return {
        pos: [...HALL_DAD_POS],
        yawDeg: 26,
        poseState: { pose: POSE_PRESETS.shock, rootZ: 0.0, scaleY: 1.0 },
        expr: "shocked",
      };
    }
    // Cut 9A/9B: Dad frozen as Speedster catches & rights his goblet
    if (f <= 235) {
      return {
        pos: [...HALL_DAD_POS],
        yawDeg: 27,
        poseState: { pose: POSE_PRESETS.shock, rootZ: 0.0, scaleY: 1.0 },
        expr: "shocked",
      };
    }
    return {
      pos: [0, -60.0, 0],
      yawDeg: 0,
      poseState: resolvePoseWithGround("idle"),
      expr: "smile",
    };
  }

  // --- GRANDMA ---
  if (cid === "grandma") {
    if (f <= 38) {
      return {
        pos: [-6.4, 0, -0.8],
        yawDeg: -18,
        poseState: resolvePoseWithGround({
          _base: "idle",
          Torso: [2, 6, 0],
          Head: [-1, -8, 2],
          "Arm.L": [8, 0, -4],
          "Arm.R": [-10, 0, 4],
        }),
        expr: "smile",
      };
    }
    if (f <= 53) {
      const u = easeOutCubic((f - 39) / 14);
      const p = lerp3([-6.4, 0, -0.8], HALL_GAN_POS, u);
      return {
        pos: p,
        yawDeg: lerp(-18, 12, u),
        poseState: resolvePoseWithGround("shock"),
        expr: "shocked",
      };
    }
    if (f <= 245) {
      return {
        pos: [...HALL_GAN_POS],
        yawDeg: 10,
        poseState: { pose: POSE_PRESETS.shock, rootZ: 0.0, scaleY: 1.0 },
        expr: f >= 236 ? "shocked" : "shocked",
      };
    }
    return {
      pos: [0, -60.0, 0],
      yawDeg: 0,
      poseState: resolvePoseWithGround("idle"),
      expr: "smile",
    };
  }
  return null;
}

// Convert Three.js [x,y,z] to Blender [x,y,z] (inverse of blenderToThree: [x,z,-y])
function t3ToBlender(v) {
  return [v[0], -v[2], v[1]];
}

// Helper: return customCamera result in Blender coords from clean Three coords
function camFromThree(pos3, look3, lens, rollDeg = 0) {
  return {
    pos: t3ToBlender(pos3),
    look: t3ToBlender(look3),
    lens,
    rollDeg,
  };
}

// ---------------------------------------------------------------------------
// Hall Camera Evaluation (exact 11 angles / 16 beats schedule; tracked overrides in choreo)
// ---------------------------------------------------------------------------
function hallV2Camera(lf) {
  const f = Math.round(lf);
  // Cut 1: Wide Establishing KayKit Hall (0..38)
  if (f <= 38) {
    const u = smootherstep(f / 38);
    return camFromThree(
      lerp3([0, 6.4, 24.5], [0, 5.8, 19.5], u),
      lerp3([0, 4.2, -6.0], [0, 4.3, -6.5], u),
      30,
      0
    );
  }
  // Cut 2: Low Hero-vs-Threat Blast (39..53, +6° Dutch)
  if (f <= 53) {
    const u = smootherstep(clamp01((f - 39) / 14));
    let pos = lerp3([1.6, 2.7, 15.5], [1.2, 2.5, 14.2], u);
    let look = lerp3([0, 4.8, -11.0], [0, 5.0, -11.5], u);
    if (f >= 42 && f <= 51) {
      const [dp] = shakeOffset(f, 42, 51, 0.55, 2.1, 11);
      pos = [pos[0] + dp[0], pos[1] + dp[1], pos[2] + dp[2]];
      look = [look[0] + dp[0] * 0.4, look[1], look[2] + dp[2] * 0.4];
    }
    return camFromThree(pos, look, 28, lerp(0, 6, smoothstep(clamp01((f - 39) / 4))));
  }
  // Cut 3: Wrist Macro (54..66) — tracked in choreo
  if (f <= 66) {
    return camFromThree([-4.4, 4.2, 7.8], [-2.4, 4.4, 2.8], 95, -4);
  }
  // Cut 4: Eye/Visor Macro (67..81) — tracked in choreo
  if (f <= 81) {
    return camFromThree([-1.6, 4.9, 7.8], [-2.0, 4.85, 2.6], 90, 0);
  }
  // Cut 5: Frontal Strut (82..101)
  if (f <= 101) {
    const u = smootherstep(clamp01((f - 82) / 19));
    return camFromThree(
      lerp3([-2.0, 4.25, 10.8], [-2.0, 4.05, 9.2], u),
      [-2.0, 4.15, -2.0],
      38,
      0
    );
  }
  // Cut 6: Foreground Prop Frame Pug (102..139, +3° Dutch) — tracks hero w/ full headroom & clear backdrop
  if (f <= 139) {
    const u = smootherstep(clamp01((f - 102) / 37));
    const heroX = lerp(-3.2, -6.6, u);
    const heroZ = lerp(-1.5, 2.1, u);
    return camFromThree(
      lerp3([-4.8, 5.65, 9.4], [-1.6, 5.55, 9.2], u),
      [heroX + lerp(0.45, 0.15, u), lerp(5.75, 5.48, u), heroZ + 0.15],
      30,
      3
    );
  }
  // Cut 7: Ultra-Low Floor Crawl Kid (140..177, y=1.4, -4° Dutch)
  if (f <= 177) {
    const u = smootherstep(clamp01((f - 140) / 37));
    const sx = lerp(1.3, -2.9, u);
    return camFromThree(
      lerp3([sx - 2.15, 1.42, 7.9], [sx - 2.25, 1.50, 8.9], u),
      [sx + 0.42, lerp(5.25, 5.15, u), lerp(-1.8, -1.3, u)],
      26,
      -4
    );
  }
  // Cut 8A: Slim-shoulder OTS behind Girl — pulled back & laterally shifted w/ full hero headroom, slim girl right edge
  if (f <= 193) {
    const u = smootherstep(clamp01((f - 178) / 15));
    return camFromThree(
      lerp3([6.65, 5.45, -7.10], [6.35, 5.35, -6.65], u),
      [3.55, 4.82, 0.45],
      35,
      0
    );
  }
  // Cut 8B: Dutch Chair-Redirect Snap (194..213, -12° Dutch) — readable palm-to-rail contact + both heads inside safe NDC
  if (f <= 213) {
    const u = smootherstep(clamp01((f - 194) / 19));
    let pos = lerp3([5.10, 5.15, 5.65], [4.95, 5.05, 5.10], u);
    const look = [3.95, 4.85, -1.90];
    if (isHitStopActive(f, 198, 2) || (f >= 198 && f <= 203)) {
      const [dp] = shakeOffset(f, 198, 204, 0.22, 1.2, 7);
      pos = [pos[0] + dp[0], pos[1] + dp[1], pos[2] + dp[2]];
    }
    return camFromThree(pos, look, 34, -12);
  }
  // Cut 9A: Dad Dash (+10° Dutch) (214..225) — clean 3/4 two-shot: Dad left, Goblet center, Hero right, full heads + headroom
  if (f <= 225) {
    const u = smootherstep(clamp01((f - 214) / 11));
    return camFromThree(
      lerp3([0.20, 5.15, 5.90], [-0.35, 5.05, 5.30], u),
      [-1.55, 5.10, -3.45],
      34,
      10
    );
  }
  // Cut 9B: Goblet Macro Catch (226..235) — tracked in choreo
  if (f <= 235) {
    return camFromThree([0.6, 4.6, 0.0], [-1.0, 4.3, -3.6], 68, -6);
  }
  // Cut 9C: Clean 3/4 front-side Grandma Rescue (236..245, +5° Dutch) — Hero & Grandma balanced, zero torso occlusion
  if (f <= 245) {
    const u = smootherstep(clamp01((f - 236) / 9));
    return camFromThree(
      lerp3([-4.15, 5.65, 4.70], [-4.55, 5.45, 4.00], u),
      [-4.85, 5.20, -5.00],
      34,
      5
    );
  }
  // Cut 9D: Doorway Exit Snap (246..255, -12° Dutch)
  if (f <= 255) {
    const u = smootherstep(clamp01((f - 246) / 9));
    return camFromThree(
      lerp3([-3.5, 2.6, 13.5], [-4.2, 2.8, 14.8], u),
      [-6.6, 4.15, 6.2],
      30,
      -12
    );
  }
  // Cut 10: High Bird's-Eye Crane + TIME Resume (256..295)
  const u10 = smootherstep(clamp01((f - 256) / 39));
  let pos10 = lerp3([0, 14.5, 18.5], [0, 16.5, 25.0], u10);
  let look10 = lerp3([0, 2.4, -8.5], [0, 2.6, -10.0], u10);
  if (f >= 272 && f <= 291) {
    const [dp] = shakeOffset(f, 272, 291, 0.72, 2.5, 29);
    pos10 = [pos10[0] + dp[0], pos10[1] + dp[1], pos10[2] + dp[2]];
    look10 = [look10[0] + dp[0] * 0.45, look10[1], look10[2] + dp[2] * 0.45];
  }
  return camFromThree(pos10, look10, 28, 0);
}

// ---------------------------------------------------------------------------
// Hall Choreography (Lighting, GripController, VFX, Debris, Tracked Cameras)
// ---------------------------------------------------------------------------
function hallV2Choreo({ renderer, st, globalFrame: f, camPos, camLook, camLens }) {
  const s = setupHallV2State(st, renderer, renderer._cc0Lib);
  const { grip, pug, dadMug, hallDroplets, chairGirl, chairFore1, bookFore, debrisChairs, debrisRubble } = s;
  const speedster = st.chars.get("speedster")?.el;
  const dad = st.chars.get("dad")?.el;
  const girl = st.chars.get("girl")?.el;
  const kid = st.chars.get("kid")?.el;
  const grandma = st.chars.get("grandma")?.el;
  const L = renderer.lighting;

  // --- 1. LIGHTING MOODS & BLOOM (UPG_MODELS v2.5 lighting.mjs) ---
  let mood = "hall_warm";
  let blendTo = null;
  let blendT = 0;
  if (f <= 38) {
    mood = "hall_warm";
  } else if (f <= 53) {
    mood = "hall_warm";
    blendTo = "dusk_action";
    blendT = clamp01((f - 39) / 12);
  } else if (f <= 271) {
    mood = "hall_bullet_time";
    if (f <= 45) {
      blendTo = "hall_bullet_time";
      blendT = 0.35;
    }
  } else {
    // TIME. resume fire blast
    mood = "dusk_action";
    blendTo = "hall_warm";
    blendT = 0.65 + 0.15 * Math.sin((f - 272) * 0.55);
  }

  const shadowExt = 38;
  if (blendTo) {
    L.setupMoodBlend(mood, blendTo, blendT, { shadowExtent: shadowExt });
  } else {
    L.setup(mood, { shadowExtent: shadowExt });
  }
  L.applySpeakerHueFlip(f >= 54 && f <= 271 ? "hero" : "neutral", 0.78);

  // Dynamic exposure pulse on impact frames (5-phase luminance pulse)
  const flashFrame =
    f === 43 || f === 44 ? 1 : (f === 54 || f === 55 ? 0.72 : (f === 272 || f === 273 ? 1.15 : 0));
  const baseExp = f <= 38 ? 0.94 : (f <= 271 ? 0.89 : 0.93);
  renderer.renderer.toneMappingExposure = baseExp + 0.07 * flashFrame;

  // Sync restrained bloom from lighting rig (threshold >= 2.15, strength 0.15-0.20 to prevent face/hair washout)
  const bp = L.getBloomParams();
  if (renderer.bloomPass) {
    renderer.bloomPass.threshold = Math.max(2.22, bp.threshold);
    renderer.bloomPass.strength = f >= 272 ? 0.20 : 0.16;
    renderer.bloomPass.radius = 0.38;
  }

  // Hall fire & dynamic lights (Cut 6 backdrop dimmed so pug pops with clean separation)
  if (f < 42) {
    s.lights.fireCore.intensity = 0;
    s.lights.fireBack.intensity = 0;
    s.lights.cyanRim.intensity = 0;
  } else if (f <= 53) {
    const p = f >= 43 && f <= 48 ? 1.0 : 0.78;
    s.lights.fireCore.intensity = 132 * p;
    s.lights.fireBack.intensity = 86 * p;
    s.lights.cyanRim.intensity = 14 * p;
  } else if (f >= 102 && f <= 139) {
    // Cut 6 Pug Cradle: dim central blast backdrop so pug & hero separate sharply
    s.lights.fireCore.intensity = 46;
    s.lights.fireBack.intensity = 26;
    s.lights.cyanRim.intensity = 42;
  } else if (f <= 271) {
    const pulse = 1.0 + 0.06 * Math.sin(f * 0.11);
    s.lights.fireCore.intensity = 98 * pulse;
    s.lights.fireBack.intensity = 62 * pulse;
    s.lights.cyanRim.intensity = f <= 246 ? 32 : 22;
  } else {
    const surge = 1.0 + 0.18 * Math.pow(Math.sin((f - 272) * 0.65), 2);
    s.lights.fireCore.intensity = 210 * surge;
    s.lights.fireBack.intensity = 138 * surge;
    s.lights.cyanRim.intensity = 0;
  }

  // Back-wall warm glow sync on stained glass panes / rose window
  for (let i = 0; i < s.setData.backWins.length; i++) {
    const m = s.setData.backWins[i].material;
    if (m) m.opacity = f >= 54 && f <= 271 ? 0.78 : 0.96;
  }

  // Torch flame plumes shimmer
  for (let i = 0; i < s.setData.flamePlumes.length; i++) {
    const fl = s.setData.flamePlumes[i];
    fl.uTime = f * 0.12;
    fl.uFade = 0.92 + 0.08 * Math.sin(f * 0.4 + i * 1.7);
  }

  // --- 2. CHAR UPG V2.5 ATTACHMENTS (Bracelet / Power Aura / Eye Glints / Secondary Motion) ---
  if (speedster) {
    let brPow = 0.65;
    let brCol = [0.22, 0.88, 1.0];
    let aura = 0;
    let eyeGlow = true;
    let eyeScale = 0.85;
    let vel = [0.3, 0.1, 1.0];

    if (f <= 38) {
      brPow = 0.45; aura = 0; eyeScale = 0.8; vel = [0.2, 0.1, 0.5];
    } else if (f <= 53) {
      brPow = 0.75; aura = 0.15; eyeScale = 0.9; vel = [-0.8, 0.6, 1.2];
    } else if (f <= 66) {
      // Cut 3: Macro power flare (0.4 -> 3.0 emissive)!
      const burst = f <= 55 ? 1.0 : 0.86 + 0.14 * Math.sin(f * 0.9);
      brPow = burst; aura = 0.32; eyeScale = 1.05; vel = [0.5, 0.2, 0.8];
    } else if (f <= 81) {
      // Cut 4: Eye/Visor Macro — bright blue iris bloom reflecting orange fire
      const snap = f >= 74 ? 0.55 : 0.42;
      brPow = 0.85; aura = 0.12; eyeScale = f >= 74 ? 1.30 : 1.0; vel = [0.3, 0.1, 0.6];
    } else if (f <= 101) {
      brPow = 1.35; aura = 0.52; eyeScale = 1.1; vel = [0.2, 0.1, 0.9];
    } else if (f <= 139) {
      brPow = 1.55; aura = 0.58; eyeScale = 1.0; vel = [1.6, 0.3, 2.4];
    } else if (f <= 177) {
      brPow = 1.65; aura = 0.60; eyeScale = 1.0; vel = [-1.8, 0.2, 2.2];
    } else if (f <= 255) {
      brPow = f >= 198 && f <= 202 ? 2.8 : 1.6; aura = 0.62; eyeScale = 1.0; vel = [1.2, 0.2, 1.8];
    }
    speedster.setBraceletPower(brPow, brCol);
    speedster.setPowerAura(aura, [0.24, 0.88, 1.0], { eyeGlow });
    speedster.setEyeGlow(eyeGlow, [0.26, 0.88, 1.0], eyeScale);
    speedster.updateSecondaryMotion(vel, f);

    if (speedster.faceMat) {
      speedster.faceMat.emissiveIntensity = f >= 67 && f <= 81 ? 0.36 : 0.40;
    }
  }
  // Animate macro accent emissives on wrist cuff & visor
  if (s.cuffAccent) {
    const cuffGlow = f >= 54 && f <= 66 ? 2.4 + 0.9 * Math.sin(f * 0.8) : 1.35;
    s.cuffAccent.seamMat.emissiveIntensity = cuffGlow;
    s.cuffAccent.titaniumMat.emissiveIntensity = f >= 54 && f <= 66 ? 0.42 : 0.20;
  }
  if (s.visorAccent) {
    const visGlow = f >= 67 && f <= 81 ? (f >= 74 ? 0.72 : 0.48) : 0.45;
    if (s.visorAccent.glassMat) s.visorAccent.glassMat.emissiveIntensity = visGlow;
    if (s.visorAccent.silverRimMat) s.visorAccent.silverRimMat.emissiveIntensity = f >= 67 && f <= 81 ? 0.35 : 0.22;
  }
  for (const cid of ["kid", "girl", "dad", "grandma"]) {
    const ch = st.chars.get(cid)?.el;
    if (!ch) continue;
    ch.updateSecondaryMotion([0.4 * Math.sin(f * 0.2 + cid.length), 0.1, 0.8], f + cid.length * 5);
    if (ch.faceMat) ch.faceMat.emissiveIntensity = 0.42;
  }

  // --- 3. GRIP CONTROLLER: TRUE BONE-ATTACHED HOLDING (reconciled every frame) ---
  // 3A. Pug Cradle (Cut 6: f=102..135)
  if (f >= 102 && f <= 135 && speedster && pug) {
    pug.visible = true;
    if (!grip.isAttached("pug")) {
      grip.attach("pug", pug, speedster, "chest_carry_socket", {
        offset: [0.04, 0.34, 0.46],
        rotDeg: [4, -56, -6],
        scale: 0.64,
        uprightBlend: 0.16,
      });
    }
  } else {
    if (grip.isAttached("pug")) grip.detachToWorld("pug", s.root);
    if (pug) {
      if (f <= 38) {
        // Calm hall: hopping playfully beside kid (wider spacing, reads clearly)
        pug.visible = true;
        const hop = 0.24 * Math.abs(Math.sin(f * 0.26));
        pug.position.set(3.95 + 0.12 * Math.sin(f * 0.2), hop, -1.2);
        applyBlenderEuler(pug, 0, 20, 0);
        pug.scale.setScalar(0.80);
      } else if (f <= 53) {
        // Blasted loose
        const u = easeOutCubic((f - 39) / 14);
        pug.visible = true;
        const bp = lerp3([3.95, 0.1, -1.2], [-3.8, 4.2, -3.2], u);
        pug.position.set(bp[0], bp[1], bp[2]);
        applyBlenderEuler(pug, 22 * u, -16 * u, 15 * u);
        pug.scale.setScalar(0.72);
      } else if (f <= 101) {
        // Frozen tumbling near Cut 6 start
        pug.visible = true;
        pug.position.set(-3.8, 4.2, -3.2);
        applyBlenderEuler(pug, 22, -16, 15);
        pug.scale.setScalar(0.68);
      } else {
        // Saved by f=136+ (and during Cut 7+ completely cleared)
        pug.visible = false;
        pug.position.set(0, -60, 0);
      }
    }
  }

  // 3B. Kid Shoulder Carry (Cut 7: f=140..174) on shoulderL_socket — seated snugly on shoulder
  if (f >= 140 && f <= 174 && speedster && kid) {
    kid.container.visible = true;
    if (!grip.isAttached("kid")) {
      grip.attach("kid", kid.container, speedster, "shoulderL_socket", {
        offset: KID_SEAT_OFFSET,
        rotDeg: KID_SEAT_ROT_DEG,
        scale: 1.0,
        uprightBlend: KID_SEAT_UPRIGHT,
      });
    }
  } else {
    if (grip.isAttached("kid")) grip.detachToWorld("kid", s.root);
  }

  // 3C. Dad's Gold Goblet Catch & Righting (Cut 9A/9B: f=220..235)
  if (f >= 220 && f <= 235 && speedster && dadMug) {
    dadMug.visible = true;
    if (!grip.isAttached("dadMug")) {
      grip.attach("dadMug", dadMug, speedster, "handR_socket", {
        offset: [0.0, -0.10, 0.24],
        rotDeg: [265, 0, 18],
        scale: 78 / 100,
        uprightBlend: 0.0,
      });
    }
    const uFlip = smootherstep(clamp01((f - 221) / 9.0));
    grip.setTransform("dadMug", {
      rotDeg: lerp3([265, 0, 18], [80, 0, 0], uFlip),
      uprightBlend: 0.90 * uFlip,
    });
  } else {
    if (grip.isAttached("dadMug")) grip.detachToWorld("dadMug", s.root);
    if (dadMug) {
      if (f < 42 || f > 235) {
        dadMug.visible = false;
        dadMug.position.set(0, -60, 0);
      } else {
        // Hovering upside-down near frozen dad / goblet catch spot
        dadMug.visible = true;
        let bp;
        if (f <= 53) {
          const u = easeOutCubic((f - 42) / 11);
          bp = lerp3([-0.6, 3.2, 1.2], HALL_GOBLET_HOVER, u);
        } else {
          const wob = 0.06 * Math.sin((f - 54) * 0.06);
          bp = [HALL_GOBLET_HOVER[0] + wob, HALL_GOBLET_HOVER[1] + 0.04 * Math.cos((f - 54) * 0.05), HALL_GOBLET_HOVER[2]];
        }
        dadMug.position.set(bp[0], bp[1], bp[2]);
        applyBlenderEuler(dadMug, 265, 18, 0);
        dadMug.scale.setScalar(0.78);
      }
    }
  }

  // Apply GripController uprightBlend & world matrices
  grip.update([speedster, kid, dad].filter(Boolean));
  st.group.updateMatrixWorld(true);

  // 3D. 10 Amber Teardrop Droplets (LatheGeometry) descending into goblet rim (f=226..235)
  {
    const rimWorld = new THREE.Vector3(0, 0.46 * 0.78, 0).applyMatrix4(dadMug.matrixWorld);
    const activeDrops = f >= 42 && f <= 235;
    for (const d of hallDroplets) {
      d.group.visible = activeDrops;
      if (!activeDrops) continue;
      let cx, cy, cz;
      const idxOff = (d.idx / 9) * 0.85;
      const dropProgress = smootherstep(clamp01((f - 225 - idxOff * 2.0) / 9.0));
      if (f < 220) {
        const bp = dadMug.position;
        cx = bp.x + Math.cos(d.ang) * d.baseRadius * 0.9;
        cz = bp.z + Math.sin(d.ang) * d.baseRadius * 0.78;
        cy = bp.y + 0.35 + d.hBase * 0.85 + 0.06 * Math.sin(f * 0.14 + d.idx);
      } else {
        // Distinct teardrop ring descending cleanly into righted goblet rim
        const rad = lerp(d.baseRadius * 1.15, 0.14, dropProgress);
        const h = lerp(d.hBase * 0.90, 0.04, dropProgress);
        cx = rimWorld.x + Math.cos(d.ang) * rad;
        cy = rimWorld.y + 0.04 + h;
        cz = rimWorld.z + Math.sin(d.ang) * rad * 0.85;
      }
      d.group.position.set(cx, cy, cz);
      d.group.scale.setScalar(d.radius * 1.10);
    }
  }

  // 3E. Girl's Hovering Threat Chair (KayKit chair) — exact solveWorldContactPush at f=198!
  {
    const active = f >= 42 && f <= 213;
    chairGirl.visible = active;
    if (active) {
      let pos, rot;
      if (f <= 53) {
        const u = easeOutCubic((f - 42) / 11);
        pos = lerp3([5.4, 1.2, -0.4], CHAIR8_CHAIR_POS, u);
        rot = [0.10 * u, -0.30 * u, 0.16 * u];
      } else if (f <= 198) {
        const wob = 0.025 * Math.sin((f - 54) * 0.05);
        pos = [CHAIR8_CHAIR_POS[0] + wob, CHAIR8_CHAIR_POS[1], CHAIR8_CHAIR_POS[2]];
        rot = [0.10, -0.32, 0.18];
      } else if (f <= 199) {
        // 2-frame hit-stop freeze
        pos = [...CHAIR8_CHAIR_POS];
        rot = [0.10, -0.32, 0.18];
      } else if (f <= 211) {
        // Launch along push normal (+0.92, +0.28, +0.26) spinning (+110°, -85°, +145°) cleanly clear of girl!
        const u = easeOutCubic(clamp01((f - 199) / 12));
        const dist = 9.2 * u;
        pos = [
          CHAIR8_CHAIR_POS[0] + 0.92 * dist,
          CHAIR8_CHAIR_POS[1] + 0.28 * dist + 0.55 * Math.sin(u * Math.PI),
          CHAIR8_CHAIR_POS[2] + 0.26 * dist,
        ];
        rot = [
          0.10 + 1.92 * u,   // +110°
          -0.32 - 1.48 * u,  // -85°
          0.18 + 2.53 * u,   // +145°
        ];
      } else {
        const u = clamp01((f - 211) / 2);
        pos = [CHAIR8_CHAIR_POS[0] + 0.92 * (9.2 + 1.5 * u), CHAIR8_CHAIR_POS[1] + 0.28 * 11, CHAIR8_CHAIR_POS[2] + 0.26 * 11];
        rot = [2.02, -1.80, 2.71];
      }
      chairGirl.position.set(...pos);
      chairGirl.rotation.set(...rot);
      chairGirl.scale.setScalar(CHAIR8_SCALE);
      chairGirl.updateMatrixWorld(true);
      // Compute exact local rail contact point corresponding to world rail anchor CHAIR8_CHAIR_RAIL_WORLD
      const localRail = chairGirl.worldToLocal(new THREE.Vector3(...CHAIR8_CHAIR_RAIL_WORLD));
      s.chairContactLocal = localRail.toArray();
    }
  }

  // Verify chair rail contact at f=194..199 via solveWorldContactPush!
  if (f >= 194 && f <= 199 && speedster && chairGirl) {
    const contact = solveWorldContactPush({
      charObj: speedster,
      socketName: "handR_socket",
      targetObj: chairGirl,
      targetContactLocal: s.chairContactLocal,
    });
    s.contactSnapshot = {
      frame: f,
      handWorld: contact.handWorld.toArray().map((v) => +v.toFixed(3)),
      chairWorld: contact.targetWorld.toArray().map((v) => +v.toFixed(3)),
      dist: +contact.dist.toFixed(3),
      pushNormal: contact.pushNormal.toArray().map((v) => +v.toFixed(3)),
    };
    // Compact cyan contact ripple at palm/rail contact (no streak across girl torso)
    s.contactRing.visible = f >= 198 && f <= 203;
    if (s.contactRing.visible) {
      const cr = easeOutCubic(clamp01((f - 198) / 3));
      s.contactRing.position.copy(contact.handWorld).add(new THREE.Vector3(0.04, 0.02, 0.05));
      s.contactRing.lookAt(camPos);
      s.contactRing.scale.setScalar(0.20 + 0.85 * cr);
      s.contactRing.material.opacity = clamp01(0.68 * (1.0 - cr * 0.45));
    }
  } else {
    s.contactRing.visible = false;
  }

  // Foreground Prop Frame (Cut 6): KayKit chair + crimson book sweep bottom-right corner (clear of hero/pug & no left-leg obstruction)
  if (f >= 102 && f <= 139) {
    chairFore1.visible = true;
    bookFore.visible = true;
    const u = clamp01((f - 102) / 37);
    chairFore1.position.set(
      lerp(1.1, -1.5, u),
      lerp(2.35, 3.15, u) + 0.08 * Math.sin(f * 0.25),
      lerp(5.7, 4.9, u)
    );
    chairFore1.rotation.set(0.42 + 0.12 * u, -0.58 + 0.35 * u, 0.28);
    chairFore1.scale.setScalar(0.46);

    bookFore.position.set(
      lerp(1.6, -0.9, u),
      lerp(3.45, 3.95, u),
      lerp(5.2, 4.7, u)
    );
    bookFore.rotation.set(0.45, 0.35 + 0.5 * u, -0.35);
  } else {
    chairFore1.visible = false;
    bookFore.visible = false;
  }

  // Overhead planks & spinning goblets for Cut 7 (Ultra-Low Floor Crawl)
  for (let i = 0; i < s.planks.length; i++) {
    s.planks[i].visible = f >= 42 && f <= 248;
    if (s.planks[i].visible) {
      s.planks[i].position.y = s.planks[i].userData.baseY ?? (s.planks[i].userData.baseY = s.planks[i].position.y);
      s.planks[i].position.y += 0.08 * Math.sin(f * 0.12 + i * 1.5);
    }
  }
  for (let i = 0; i < s.frozenGoblets.length; i++) {
    s.frozenGoblets[i].visible = f >= 42 && f <= 248;
  }

  // Dynamic KayKit debris chairs & rubble (f=42..271 frozen/tumbling, f=272+ blasted away on TIME.)
  for (const [idx, d] of debrisChairs.entries()) {
    const o = d.obj;
    o.visible = f >= 42 && f <= 285;
    if (!o.visible) continue;
    if (f <= 53) {
      const u = easeInCubic((f - 42) / 11);
      o.position.set(lerp(0, d.p1[0], u), lerp(1.6, d.p1[1], u), lerp(-12, d.p1[2], u));
      o.rotation.set(d.r1[0] * u, d.r1[1] * u, d.r1[2] * u);
    } else if (f <= 271) {
      const u = (f - 54) / 217;
      o.position.set(d.p1[0] + 0.35 * u, d.p1[1] + 0.22 * u, d.p1[2] + 0.4 * u);
      o.rotation.set(d.r1[0] + 0.4 * u, d.r1[1] + 0.3 * u, d.r1[2] + 0.5 * u);
    } else {
      // TIME. blast outward!
      const u = easeOutCubic(clamp01((f - 272) / 14));
      o.position.set(
        d.p1[0] + 0.35 + 4.8 * u * (idx % 2 === 0 ? -1 : 1),
        d.p1[1] + 0.22 - 1.5 * u + 2.4 * Math.sin(u * Math.PI),
        d.p1[2] + 0.4 - 9.5 * u
      );
      o.rotation.set(d.r1[0] + 5.2 * u, d.r1[1] + 4.4 * u, d.r1[2] + 6.0 * u);
    }
    o.scale.setScalar(0.50);
  }
  for (const [idx, d] of debrisRubble.entries()) {
    const o = d.obj;
    o.visible = f >= 42 && f <= 285;
    if (!o.visible) continue;
    if (f <= 53) {
      const u = easeInCubic((f - 42) / 11);
      o.position.set(lerp(0, d.p1[0], u), lerp(1.2, d.p1[1], u), lerp(-18, d.p1[2], u));
      o.rotation.set(d.r1[0] * u, d.r1[1] * u, d.r1[2] * u);
    } else if (f <= 271) {
      o.position.set(...d.p1);
      o.rotation.set(...d.r1);
    } else {
      const u = easeOutCubic(clamp01((f - 272) / 14));
      o.position.set(d.p1[0] * (1 + 1.4 * u), d.p1[1] - 2.2 * u + 2.0 * Math.sin(u * Math.PI), d.p1[2] - 8.0 * u);
      o.rotation.set(d.r1[0] + 4.5 * u, d.r1[1] + 3.2 * u, d.r1[2] + 5.0 * u);
    }
    o.scale.setScalar(0.50);
  }

  // --- 4. VFX: FIREBALL, FIRE WALL, SHOCKWAVE RINGS, FRESNEL DOME, FLOOR CRACKS, RUNE RING ---
  s.fireball.visible = f >= 42;
  if (s.fireball.visible) {
    const fs = f <= 53 ? lerp(0.4, 2.8, easeOutCubic((f - 42) / 11))
      : (f <= 139 ? 2.4
      : (f <= 271 ? lerp(2.5, 3.1, (f - 140) / 131)
      : lerp(3.4, 4.9, easeOutCubic(clamp01((f - 272) / 15)))));
    s.fireball.position.set(0, 4.8, -25.2);
    s.fireball.scale.setScalar(fs);
    s.fireball.rotation.y = f <= 271 ? f * 0.04 : f * 0.16;
  }

  s.impactBurst.visible = f >= 42 && f <= 271;
  if (s.impactBurst.visible) {
    const bs = f <= 53 ? lerp(0.6, 3.0, easeOutCubic((f - 42) / 11)) : lerp(3.0, 3.5, (f - 54) / 217);
    s.impactBurst.position.set(0, 1.6, -24.5);
    s.impactBurst.scale.setScalar(bs);
    s.impactBurst.rotation.y = f * 0.08;
  }

  for (let i = 0; i < s.fwPlumes.length; i++) {
    const pl = s.fwPlumes[i];
    pl.visible = f >= 42;
    if (!pl.visible) continue;
    pl.uTime = f * 0.08;
    const baseSc = (pl.userData.baseScale ?? (pl.userData.baseScale = pl.scale.x));
    if (f <= 53) {
      const sc = lerp(0.35, 1.15, easeOutCubic((f - 42) / 11));
      pl.scale.setScalar(sc);
      pl.uFade = 0.95;
    } else if (f >= 102 && f <= 139) {
      // Cut 6: dim backdrop fire wall so pug & hero separate cleanly
      pl.scale.setScalar(1.12);
      pl.uFade = 0.42 + 0.05 * Math.sin(f * 0.12 + i * 1.4);
    } else if (f <= 271) {
      const sc = lerp(1.15, 1.45, (f - 140) / 131);
      pl.scale.setScalar(sc);
      pl.uFade = 0.84 + 0.07 * Math.sin(f * 0.12 + i * 1.4);
    } else {
      const sc = lerp(1.50, 3.4, easeOutCubic(clamp01((f - 272) / 15)));
      pl.scale.setScalar(sc);
      pl.uFade = 1.0;
    }
  }

  // Shockwave Rings (3 concentric additive layers)
  s.shockRings.group.visible = f >= 42;
  if (s.shockRings.group.visible) {
    let ringScale = 0.5;
    if (f <= 53) ringScale = lerp(0.55, 1.55, easeOutCubic((f - 42) / 11));
    else if (f <= 271) ringScale = lerp(1.55, 2.25, (f - 54) / 217);
    else ringScale = lerp(2.25, 5.2, easeOutCubic(clamp01((f - 272) / 16)));
    s.shockRings.group.scale.setScalar(ringScale);
    s.shockRings.update(f, null);
  }

  // Dual-layer Fresnel Shockwave Domes
  s.domeOuter.visible = f >= 42;
  s.domeInner.visible = f >= 42;
  if (s.domeOuter.visible) {
    let dR = f <= 53 ? lerp(2.0, 6.5, easeOutCubic((f - 42) / 11))
      : (f <= 271 ? lerp(6.5, 11.5, (f - 54) / 217)
      : lerp(11.5, 28.0, easeOutCubic(clamp01((f - 272) / 16))));
    // Cut 6 dim backdrop haze; Cut 9B/11B clean hero tone
    const dFade = f <= 53 ? 0.70 : (f >= 102 && f <= 139 ? 0.18 : (f <= 271 ? 0.34 : 0.85));
    s.domeOuter.scale.set(dR, dR * 0.82, dR);
    s.domeOuter.userData.mat.uniforms.uFade.value = dFade;
    s.domeOuter.userData.mat.uniforms.uTime.value = f;
    s.domeInner.scale.set(dR * 0.72, dR * 0.72 * 0.82, dR * 0.72);
    s.domeInner.userData.mat.uniforms.uFade.value = dFade * 0.72;
    s.domeInner.userData.mat.uniforms.uTime.value = f;
  }

  // Floor Cracks (molten blast + cyan rune stand)
  s.blastCrack.visible = f >= 42;
  if (s.blastCrack.visible) {
    s.blastCrack.userData.crackMat.uniforms.uFade.value = f <= 271 ? 0.88 : 1.0;
    s.blastCrack.userData.crackMat.uniforms.uTime.value = f;
    s.blastCrack.userData.discMat.opacity = 0.88;
  }
  s.runeCrack.visible = f >= 82 && f <= 271;
  if (s.runeCrack.visible) {
    const rf = f <= 101 ? clamp01((f - 82) / 6) : (f <= 255 ? 0.72 : 0.48 * clamp01((271 - f) / 10));
    s.runeCrack.userData.crackMat.uniforms.uFade.value = rf;
    s.runeCrack.userData.crackMat.uniforms.uTime.value = f;
    s.runeCrack.userData.discMat.opacity = rf * 0.72;
  }

  // Clockwork Rune Ring (pops open Cut 5 f=82..101, lingers cut 10 until TIME. blast)
  s.runeRing.group.visible = f >= 82 && f <= 286;
  if (s.runeRing.group.visible) {
    const openU = clamp01((f - 82) / 5);
    const ringFade = f <= 101 ? 1.0 : (f <= 271 ? 0.78 : 0.86 * clamp01((286 - f) / 14));
    s.runeRing.update(f, ringFade, Math.max(0.15, openU));
  }

  // Dark smoke puffs on TIME. resume (f=272..295)
  for (const sm of s.timeSmokes) {
    sm.mesh.visible = f >= 272;
    if (!sm.mesh.visible) continue;
    const u = easeOutCubic(clamp01((f - 272) / 18));
    const sc = lerp(0.5, sm.smax * 0.85, u);
    sm.mesh.position.set(
      sm.pos[0] + 0.2 * Math.sin(f * 0.25 + sm.idx),
      sm.pos[1] + 0.75 * u,
      sm.pos[2] + 1.4 * u
    );
    sm.mesh.scale.setScalar(sc);
    sm.mesh.rotation.y = f * 0.08 + sm.idx;
  }

  // Safe arrival ripple ring (f=246..264)
  s.safeRing.visible = f >= 246 && f <= 264;
  if (s.safeRing.visible) {
    const u = clamp01((f - 246) / 18);
    const sr = lerp(0.8, 4.8, easeOutCubic(u));
    s.safeRing.scale.set(sr, sr, 1);
    s.safeRing.material.opacity = clamp01(0.85 * (1 - u * 0.8));
  }

  // Progressive Ribbon Trails
  for (const rb of s.ribbons) {
    let fade = 0.0;
    if (f >= rb.fApp && f <= rb.fEnd) {
      const dur = Math.max(1, rb.fEnd - rb.fApp);
      const rel = clamp01((f - rb.fApp) / dur);
      const fadeIn = clamp01((f - rb.fApp + 1) / 3.0);
      const fadeOut = 1.0 - smootherstep(clamp01((f - (rb.fEnd - 8)) / 8.0));
      fade = fadeIn * fadeOut;
      const prog = clamp01(0.12 + 0.88 * easeOutCubic(clamp01(rel * 1.35)));
      const tail = clamp01(Math.max(0, (rel - 0.28) * 1.25));
      rb.mesh.uProgress = prog;
      rb.mesh.uTail = tail;
      rb.mesh.uTime = f;
    } else {
      rb.mesh.uProgress = 1.0;
      rb.mesh.uTail = 0.0;
      rb.mesh.uTime = f;
    }
    rb.mesh.visible = fade > 0.01;
    rb.mesh.uFade = fade;
  }

  // --- 5. 15Hz STEPPED CYAN LIGHTNING ARCS ---
  {
    let segs = [];
    let lFade = 0;
    const wr = speedster?.sockets?.wristR_socket?.getWorldPosition(new THREE.Vector3()) || new THREE.Vector3();
    const sr = speedster?.sockets?.shoulderL_socket?.getWorldPosition(new THREE.Vector3()) || new THREE.Vector3(wr.x + 1, wr.y, wr.z);
    const headW = speedster?.bones?.Head?.getWorldPosition(new THREE.Vector3()) || new THREE.Vector3(wr.x, wr.y + 1, wr.z);

    if (f >= 54 && f <= 66) {
      // Cut 3: Wrist Macro crackle (directed sideways, keeping center clean!)
      lFade = 0.92;
      segs = [
        { start: wr, end: wr.clone().add(new THREE.Vector3(-1.8, 0.6, -0.4)) },
        { start: wr, end: wr.clone().add(new THREE.Vector3(1.6, 0.4, -0.5)) },
        { start: wr, end: wr.clone().add(new THREE.Vector3(-0.8, -1.2, -0.3)) },
      ];
    } else if (f >= 82 && f <= 101) {
      // Cut 5: Frontal Strut & Rune Ring lightning
      lFade = 0.95;
      const ringL = new THREE.Vector3(-5.6, 7.4, -3.1);
      const ringR = new THREE.Vector3(1.8, 7.8, -3.1);
      const floorP = new THREE.Vector3(-5.4, 0.3, 2.0);
      segs = [
        { start: wr, end: ringL },
        { start: wr, end: ringR },
        { start: wr, end: floorP },
        { start: sr, end: ringR },
      ];
    } else if (f >= 178 && f <= 213) {
      // Cut 8A/8B: Chair redirect lightning — slim arc along arm/hand contact, NO arc across girl torso
      lFade = f >= 198 && f <= 203 ? 0.88 : 0.70;
      const handW = speedster?.sockets?.handR_socket?.getWorldPosition(new THREE.Vector3()) || new THREE.Vector3(3.8, 3.85, -2.0);
      segs = [
        { start: wr, end: handW },
        { start: handW, end: handW.clone().add(new THREE.Vector3(0.9, 0.85, 0.55)) },
      ];
    } else if (f >= 220 && f <= 235) {
      // Flurry Dad Goblet crackle (short arcs near goblet/hand)
      lFade = 0.82;
      segs = [
        { start: wr, end: wr.clone().add(new THREE.Vector3(-0.9, 0.7, 0.45)) },
        { start: wr, end: wr.clone().add(new THREE.Vector3(0.6, -0.9, 0.5)) },
      ];
    } else if (f >= 236 && f <= 245) {
      // Flurry Grandma Rescue crackle connecting Hero wrist toward Grandma
      lFade = 0.90;
      segs = [
        { start: wr, end: new THREE.Vector3(-6.1, 4.9, -5.4) },
        { start: wr, end: wr.clone().add(new THREE.Vector3(-1.1, 0.9, -0.7)) },
      ];
    } else if (f >= 246 && f <= 262) {
      // Doorway exit wake
      lFade = 0.92 * clamp01((262 - f) / 8);
      segs = [
        { start: wr, end: wr.clone().add(new THREE.Vector3(-2.2, 0.9, -3.8)) },
        { start: wr, end: new THREE.Vector3(-8.8, 3.4, 3.2) },
      ];
    }
    s.lightning.update(f, segs, lFade);
  }

  // --- 6. TRACKED CAMERAS & MACRO FACE FILLS (computed AFTER matrix updates!) ---
  let outCamPos = null;
  let outCamLook = null;
  let outCamLens = null;

  // Reset macro fill light
  s.lights.macroFill.intensity = 0;
  s.lights.macroFill.color.set(0xfff0d8);
  s.lights.pugFill.intensity = 0;
  s.lights.pugFill.color.set(0xffedc4);

  if (f >= 54 && f <= 66 && speedster) {
    // Cut 3: Tight Wrist/Bracelet Macro (95mm, tracks wristR_socket, shows brushed bezel + cyan seam)
    const u = (f - 54) / 12;
    const wPos = speedster.sockets.wristR_socket.getWorldPosition(new THREE.Vector3());
    outCamPos = wPos.clone().add(new THREE.Vector3(lerp(-2.55, -1.95, u), lerp(-0.22, -0.12, u), lerp(7.6, 6.7, u)));
    outCamLook = wPos.clone().add(new THREE.Vector3(0.05, 0.02, 0.04));
    outCamLens = 95;
    s.lights.macroFill.position.copy(outCamPos).add(new THREE.Vector3(-1.0, 0.8, -1.6));
    s.lights.macroFill.intensity = 4.5;
    s.lights.macroFill.color.set(0xdff6ff);
  } else if (f >= 67 && f <= 81 && speedster) {
    // Cut 4: Tight Eye/Visor Macro Push (88mm, tracks Head, sleek visor + blue iris snap)
    const u = (f - 67) / 14;
    const hPos = speedster.bones.Head.getWorldPosition(new THREE.Vector3());
    hPos.y += 0.60;
    outCamPos = hPos.clone().add(new THREE.Vector3(lerp(0.65, 0.38, u), lerp(0.22, 0.12, u), lerp(6.4, 5.1, u)));
    outCamLook = hPos.clone().add(new THREE.Vector3(0.0, 0.02, 0.15));
    outCamLens = 88;
    s.lights.macroFill.position.copy(outCamPos).add(new THREE.Vector3(-1.2, 0.4, -2.2));
    s.lights.macroFill.intensity = 3.2;
    s.lights.macroFill.color.set(0xffd9a8);
  } else if (f >= 102 && f <= 139 && speedster && pug) {
    // Cut 6: Dedicated warm pug fill so snout/eyes pop crisply against backdrop & hero shadow
    const pugHeadW = new THREE.Vector3(0, 0.72, 0.26).applyMatrix4(pug.matrixWorld);
    const toCamP = camPos.clone().sub(pugHeadW).normalize();
    s.lights.pugFill.position.copy(pugHeadW).addScaledVector(toCamP, 2.2).add(new THREE.Vector3(0, 0.85, 0));
    s.lights.pugFill.intensity = 7.5;
    s.lights.pugFill.color.set(0xffecc2);
  } else if (f >= 226 && f <= 235 && dadMug && speedster) {
    // Cut 9B: Goblet Macro Catch (62mm) — frames full hand/wrist/forearm + upright goblet + all 10 amber droplets inside safe NDC
    const u = (f - 226) / 9;
    const gPos = dadMug.getWorldPosition(new THREE.Vector3());
    const handPos = speedster.sockets.handR_socket.getWorldPosition(new THREE.Vector3());
    const mid = gPos.clone().lerp(handPos, 0.50).add(new THREE.Vector3(0.0, 0.08, 0.0));
    outCamPos = mid.clone().add(new THREE.Vector3(lerp(1.90, 1.55, u), lerp(0.30, 0.22, u), lerp(6.35, 5.95, u)));
    outCamLook = mid;
    outCamLens = 62;
    s.lights.macroFill.position.copy(outCamPos).add(new THREE.Vector3(-0.4, 0.5, -1.8));
    s.lights.macroFill.intensity = 5.2;
    s.lights.macroFill.color.set(0xffe4b8);
  }

  // Keep gimbal-safe camera roll synced (scene_core multiplies camRollDeg)
  if (outCamPos) {
    return {
      camPos: outCamPos,
      camLook: outCamLook,
      camLens: outCamLens,
    };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Outside Payoff Character Override & Camera/Choreo (f=296..359)
// ---------------------------------------------------------------------------
const OUT_POS_B = {
  speedster: [-5.6, 1.0, 0.0],
  kid: [-2.2, 2.2, 0.0],
  girl: [2.2, 1.5, 0.0],
  dad: [6.0, 3.8, 0.0],
  grandma: [9.4, 2.0, 0.0],
};

function outsideV2CharOverride(c, ctx) {
  const lf = ctx.localFrame; // 0..63 (f=296..359)
  const cid = c.id;
  const p = blenderToThree(OUT_POS_B[cid]);
  let yawDeg = 10;

  if (cid === "speedster") {
    const breath = 0.45 * Math.sin(lf * 0.2);
    const pushU = smootherstep(clamp01((lf - 28) / 26)); // reaches hero_stand at f=350
    const crossedPose = {
      _base: "idle",
      Torso: [-3.0 + breath * 0.5, 6.0, 0.0],
      Head: [-3.0, -6.0 + breath * 0.4, 2.0],
      "Arm.L": [-55.0, 42.0, 32.0],
      "Arm.R": [-55.0, -42.0, -32.0],
      "Leg.L": [-7.0, 0.0, 0.0],
      "Leg.R": [9.0, 0.0, 0.0],
    };
    const heroPose = {
      _base: "hero_stand",
      Torso: [-2.0 + breath * 0.4, -8.0, 0.0],
      Head: [-2.0, 8.0, 2.0],
      "Arm.L": [8.0, 0.0, -8.0],
      "Arm.R": [-12.0, 4.0, 8.0],
      "Leg.L": [-7.0, 0.0, 0.0],
      "Leg.R": [7.0, 0.0, 0.0],
    };
    const bl = {};
    for (const bn of ["Torso", "Head", "Arm.L", "Arm.R", "Leg.L", "Leg.R"]) {
      bl[bn] = lerp3(crossedPose[bn] || [0, 0, 0], heroPose[bn] || [0, 0, 0], pushU);
    }
    yawDeg = lerp(10.0, 4.0, pushU) + breath * 0.25;
    let ps = resolvePoseWithGround(bl);
    const expr = lf >= 42 ? "smirk" : (lf >= 16 ? "smirk" : "smile");
    if (lf >= 38 && lf < 41) {
      ps = applyFaceSwapSnap(ps, lf, 38, { holdFrames: 3, ampDeg: 3.2 });
    }
    return { pos: p, yawDeg, poseState: ps, expr };
  }

  if (cid === "kid") {
    yawDeg = -8;
    return {
      pos: p,
      yawDeg,
      poseState: resolvePoseWithGround(lf >= 34 ? "relaxed" : "idle"),
      expr: evalSchedule([[0, "blink"], [8, "shocked"], [20, "blink"], [32, "grin"]], lf),
    };
  }
  if (cid === "girl") {
    yawDeg = 8;
    return {
      pos: p,
      yawDeg,
      poseState: resolvePoseWithGround("idle"),
      expr: evalSchedule([[0, "worried"], [12, "shocked"], [24, "smile"], [44, "grin"]], lf),
    };
  }
  if (cid === "dad") {
    yawDeg = -10;
    // Dad holds his rescued burnished gold goblet via hold_mug_R + handR_socket!
    return {
      pos: p,
      yawDeg,
      poseState: resolvePoseWithGround("hold_mug_R"),
      expr: evalSchedule([[0, "shocked"], [10, "worried"], [22, "blink"], [30, "smirk"], [46, "grin"]], lf),
    };
  }
  // grandma
  yawDeg = 14;
  return {
    pos: p,
    yawDeg,
    poseState: resolvePoseWithGround(lf <= 12 ? "shock" : "idle"),
    expr: evalSchedule([[0, "shocked"], [9, "smile"]], lf),
  };
}

function outsideV2Camera(lf) {
  const localFrame = Math.round(lf);
  // Cut 11A (lf=0..32, f=296..328): Wide sunny lawn w/ all 5 + pug + castle fortress + smoke
  if (localFrame <= 32) {
    const u = smootherstep(clamp01(localFrame / 32));
    return camFromThree(
      lerp3([0.8, 5.4, 22.5], [0.4, 5.1, 19.8], u),
      lerp3([1.0, 4.6, -4.8], [0.95, 4.65, -4.8], u),
      32,
      0
    );
  }
  // Cut 11B (lf=33..63, f=329..359): Smooth hero push-in to sunny smirk (centered on Speedster x=-5.6)
  const u = smootherstep(clamp01((localFrame - 32) / 31));
  return camFromThree(
    lerp3([0.4, 5.1, 19.8], [-4.95, 4.12, 6.9], u),
    lerp3([0.95, 4.65, -4.8], [-5.55, 4.15, 0.5], u),
    lerp(32, 42, u),
    0
  );
}

function outsideV2Choreo({ renderer, st, localFrame: lf, globalFrame: f }) {
  const s = setupOutsideV2State(st, renderer, renderer._cc0Lib);
  const { grip, pug, dadGoblet } = s;
  const speedster = st.chars.get("speedster")?.el;
  const dad = st.chars.get("dad")?.el;
  const L = renderer.lighting;
  const b = lf + 1;
  const uB = lf / 63;

  // Sunny daylight mood (UPG_MODELS v2.5 day_town preset) — dialed back sun glare/bloom so dark hair & faces keep rich tone
  L.setup("day_town", { shadowExtent: 46 });
  L.applySpeakerHueFlip("neutral", 1.0);
  L.keyLight.intensity = 2.15;
  L.rimLight.intensity = 0.90;
  L.fillLight.intensity = 0.32;
  L.hemiLight.intensity = 0.64;
  renderer.renderer.toneMappingExposure = 0.88;
  const bp = L.getBloomParams();
  if (renderer.bloomPass) {
    renderer.bloomPass.threshold = 2.42;
    renderer.bloomPass.strength = 0.12;
    renderer.bloomPass.radius = 0.36;
  }

  // Attach dad's goblet directly to dad's handR_socket (zero floating!)
  if (dad && dadGoblet && !grip.isAttached("dadGoblet")) {
    grip.attach("dadGoblet", dadGoblet, dad, "handR_socket", {
      offset: [0.0, -0.06, 0.28],
      rotDeg: [72, 0, 0],
      scale: 0.78,
      uprightBlend: 0.90,
    });
  }
  grip.update([dad].filter(Boolean));
  st.group.updateMatrixWorld(true);

  // Speedster sunny hero V2.5 attachments (bracelet softly pulsing cyan, scarf breeze, blue iris glints, NO aura bubble!)
  if (speedster) {
    const heroU = smoothstep(clamp01((lf - 24) / 22));
    speedster.setBraceletPower(lerp(0.75, 1.35, heroU), [0.22, 0.88, 1.0]);
    speedster.setPowerAura(0, [0.24, 0.88, 1.0], { eyeGlow: true });
    speedster.setEyeGlow(true, [0.24, 0.86, 1.0], lerp(0.82, 1.12, heroU));
    speedster.updateSecondaryMotion([0.55 + 0.35 * heroU, 0.15, 1.25], f);
    if (speedster.faceMat) speedster.faceMat.emissiveIntensity = 0.36;
  }
  for (const cid of ["kid", "girl", "dad", "grandma"]) {
    const ch = st.chars.get(cid)?.el;
    if (!ch) continue;
    ch.updateSecondaryMotion([-0.3, 0.1, 0.8], f + cid.length * 7);
    if (ch.faceMat) ch.faceMat.emissiveIntensity = 0.36;
  }

  // Pug hopping playfully beside Speedster & Kid
  if (pug) {
    const hop = 0.36 * Math.abs(Math.sin(lf * 0.22 + 0.6));
    pug.position.set(-3.75 + 0.12 * Math.sin(lf * 0.16), hop, -0.72);
    applyBlenderEuler(pug, 0, 24 + 6 * Math.sin(lf * 0.2), 0);
    pug.scale.setScalar(0.72);
  }

  // Erupting fireball, flames, smoke, embers behind the medieval castle fortress
  const s2 = s.setData;
  const fbS = 2.4 + 0.55 * uB + 0.08 * Math.sin(b * 0.45);
  s2.fireball.position.set(-1.2, 23.6 + 0.25 * uB, -23.8);
  s2.fireball.scale.setScalar(fbS);
  s2.fireball.rotation.y = b * 0.05;

  for (const pl of s2.extPlumes) {
    pl.uFade = 0.94 + 0.06 * Math.sin(b * 0.4 + pl.position.x);
    pl.uTime = b * 0.1;
    const baseSc = pl.userData.baseScale ?? (pl.userData.baseScale = pl.scale.x);
    const sc = 0.92 + 0.16 * uB + 0.05 * Math.sin(b * 0.38 + pl.position.x);
    pl.scale.setScalar(sc);
  }

  for (const sm of s2.smokes) {
    const sc = sm.sbase * (1.0 + 0.20 * uB + 0.05 * Math.sin(b * 0.35 + sm.idx * 1.4));
    sm.mesh.position.set(
      sm.pos[0] - 0.75 * uB + 0.16 * Math.sin(b * 0.25 + sm.idx),
      sm.pos[1] + 0.65 * uB,
      sm.pos[2] + 0.20 * Math.sin(b * 0.2 + sm.idx * 0.7)
    );
    sm.mesh.scale.setScalar(sc);
    sm.mesh.rotation.y = b * 0.035 + sm.idx;
  }

  for (const em of s2.embers) {
    em.obj.position.set(
      em.pos[0] - 1.3 * uB * em.spd + 0.16 * Math.sin(b * 0.3 + em.pos[0]),
      em.pos[1] + 1.2 * uB * em.spd,
      em.pos[2] + 1.0 * uB * em.spd
    );
  }

  s2.extFireLight.intensity = 46 + 10 * Math.sin(b * 0.55);
  s2.dayFill.intensity = 11;
  const heroGlow = smoothstep(clamp01((lf - 28) / 24));
  s2.spdFaceLight.intensity = lerp(6, 14, heroGlow);
  s2.spdFaceLight.position.set(
    lerp(-5.1, -4.8, heroGlow),
    lerp(4.9, 5.0, heroGlow),
    lerp(0.8, 1.6, heroGlow)
  );

  return null;
}

// ---------------------------------------------------------------------------
// Wonderhop x N.SEKAI Canvas2D HUD Overlays (strictly ASCII | and x, zero tofu!)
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
  ctx.fillStyle = border;
  roundRectPath(ctx, 0, shadowY, w, h, radius);
  ctx.fill();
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
  if (borderW > 0) {
    ctx.strokeStyle = border;
    ctx.lineWidth = borderW;
    roundRectPath(ctx, borderW / 2, borderW / 2, w - borderW, h - borderW, Math.max(0, radius - borderW / 2));
    ctx.stroke();
  }
}

export function computeFlawlessPillLayout(W, H, f, textW) {
  const S = Math.min(W, H) / 1080.0;
  const rel = f - 296;
  const visible = f >= 304 && f <= 324;
  const bw = Math.round(670 * S), bh = Math.round(107 * S);
  const bx = W - bw - Math.round(42 * S);
  const by = Math.round(32 * S);
  if (!visible) return { visible: false, S, bw, bh, bx, by };
  const popRel = rel - 8;
  const outU = clamp01((rel - 23) / 5.0);
  const pAlpha = outU > 0 ? 1 - outU : 1.0;
  const pW = Math.max(Math.round(256 * S), Math.round(textW + 44 * S));
  const pH = Math.round(48 * S);
  const pSc = 0.65 + 0.34 * easePop(clamp01((popRel + 1) / 6.0));
  const pillTheta = (3.2 * Math.PI) / 180;
  const shadowY = Math.round(5 * S);
  const cosT = Math.cos(pillTheta), sinT = Math.sin(pillTheta);
  const localPts = [
    [-pW * 0.5, -pH * 0.5],
    [ pW * 0.5, -pH * 0.5],
    [ pW * 0.5,  pH * 0.5],
    [-pW * 0.5,  pH * 0.5],
    [-pW * 0.5,  pH * 0.5 + shadowY],
    [ pW * 0.5,  pH * 0.5 + shadowY],
  ];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const relPts = localPts.map(([u, v]) => {
    const x = (u * cosT - v * sinT) * pSc;
    const y = (u * sinT + v * cosT) * pSc;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    return [x, y];
  });
  const scCard = 0.80 + 0.22 * easePop(clamp01((rel + 1) / 9.0));
  const cardRightX = bx + bw * 0.5 + scCard * bw * 0.5;
  // Anchor pill right edge at W - 42*S (matching card margin, guaranteed >= 42px breathing room)
  const anchorRightX = Math.min(W - Math.round(42 * S), cardRightX - Math.round(2 * S));
  const centerX = anchorRightX - maxX;
  const pillTopY = by + bh + Math.round(34 * S);
  const centerY = pillTopY - minY;
  const worldCorners = relPts.map(([x, y]) => [+(centerX + x).toFixed(2), +(centerY + y).toFixed(2)]);
  const aabb = {
    x0: Math.min(...worldCorners.map((c) => c[0])),
    y0: Math.min(...worldCorners.map((c) => c[1])),
    x1: Math.max(...worldCorners.map((c) => c[0])),
    y1: Math.max(...worldCorners.map((c) => c[1])),
  };
  return {
    visible: true, S, bw, bh, bx, by, pW, pH, pSc, pillTheta, shadowY, pAlpha, popRel, outU,
    centerX, centerY, textW, worldCorners, aabb,
    rightMarginPx: +(W - aabb.x1).toFixed(2),
    textPaddingPx: +((pW - textW) * 0.5).toFixed(2),
  };
}

export function drawSpeedsterV2Hud(ctx, f, W, H) {
  const S = Math.min(W, H) / 1080.0;

  // Subtle edge vignette during Cut 4 Eye/Visor Macro (f=67..81)
  if (f >= 67 && f <= 81) {
    const grad = ctx.createRadialGradient(W * 0.5, H * 0.5, H * 0.34, W * 0.5, H * 0.5, W * 0.62);
    grad.addColorStop(0.0, "rgba(0,0,0,0)");
    grad.addColorStop(1.0, "rgba(4, 10, 22, 0.56)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
  }

  // Impact flash pulses (2-3f crisp, never blind whiteout)
  if (f === 43) {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = "rgba(255, 128, 24, 0.15)";
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  } else if (f === 44) {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = "rgba(255, 152, 40, 0.10)";
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  } else if (f === 54 || f === 55) {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = f === 54 ? "rgba(130, 226, 255, 0.22)" : "rgba(100, 204, 255, 0.10)";
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  } else if (f === 272 || f === 273) {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = f === 272 ? "rgba(255, 184, 92, 0.20)" : "rgba(255, 138, 48, 0.10)";
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  // 1. Bullet-Time Corner HUD (f=82..255): strictly ASCII x and |
  if (f >= 82 && f <= 255) {
    let saved = 0;
    let popAge = 99;
    for (const [thresh, cnt] of [[134, 1], [172, 2], [208, 3], [238, 4], [248, 5]]) {
      if (f >= thresh) {
        saved = cnt;
        popAge = f - thresh;
      }
    }
    const cw = Math.round(620 * S);
    const ch = Math.round(96 * S);
    let sc = 1.0;
    if (f >= 82 && f <= 90) sc = 0.85 + 0.18 * easePop((f - 82 + 1) / 9.0);
    else if (popAge < 8) sc = 1.0 + 0.10 * easePop((popAge + 1) / 8.0);

    let sweepU = null;
    if (f >= 82 && f < 96) sweepU = (f - 82 + 1) / 14.0;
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

    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.font = `800 ${Math.round(17 * S)}px ${FONT_CONDENSED}`;
    ctx.fillStyle = OVERLAY_TOKENS.POWER_CYAN;
    ctx.fillText("TIME DILATION ACTIVE", Math.round(29 * S), Math.round(21 * S));

    // 5 save pips
    const pipX0 = Math.round(442 * S);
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

    // Strictly ASCII x and |
    ctx.font = `900 ${Math.round(31 * S)}px ${FONT_DISPLAY}`;
    ctx.fillStyle = OVERLAY_TOKENS.TEXT_CREAM;
    const mainY = Math.round(60 * S);
    const headTxt = "SPEED: 1,000x | SAVED";
    ctx.fillText(headTxt, Math.round(29 * S), mainY);
    const headW = ctx.measureText(headTxt).width;
    ctx.fillStyle = saved >= 5 ? OVERLAY_TOKENS.GOLD_PRESTIGE : OVERLAY_TOKENS.POWER_CYAN;
    ctx.fillText(` ${saved}/5`, Math.round(29 * S) + headW + Math.round(2 * S), mainY);
    ctx.restore();

    // Crisp spark ring on save frames tucked outside corner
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

  // 2. Beat 10 Time Resume "TIME." center card (f=274..292)
  if (f >= 274 && f <= 292) {
    const rel = f - 274;
    const outU = clamp01((f - 288) / 4.0);
    const capW = Math.round(340 * S), capH = Math.round(108 * S);
    let sc = 0.62 + 0.42 * easePop(clamp01((rel + 1) / 6.0));
    if (outU > 0) sc *= Math.max(0.25, 1.0 - 0.24 * outU);
    const alpha = outU > 0 ? Math.max(0, 1.0 - outU) : 1.0;
    const cx = W * 0.5;
    const cy = Math.round(H * 0.22);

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

    ctx.font = `900 ${Math.round(78 * S)}px ${FONT_DISPLAY}`;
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

  // 3. Outside Payoff HUD (f=296..359): Gold plaque + FLAWLESS pop + bold bottom-left tag
  if (f >= 296 && f <= 359) {
    const rel = f - 296;
    const bw = Math.round(670 * S), bh = Math.round(107 * S);
    const sc = 0.80 + 0.22 * easePop(clamp01((rel + 1) / 9.0));
    let sweepU = null;
    if (rel >= 3 && rel < 18) sweepU = (rel - 3 + 1) / 15.0;
    else if (rel >= 36 && rel < 52) sweepU = (rel - 36 + 1) / 16.0;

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

    // Crisp punchline pop below badge (f=304..324, zero overlap, right-aligned inside card margin >= 42px breathing room!)
    if (rel >= 8 && rel <= 28) {
      const pillText = "FLAWLESS | 5/5!";
      ctx.font = `900 ${Math.round(21 * S)}px ${FONT_DISPLAY}`;
      const pillTextW = ctx.measureText(pillText).width;
      const pill = computeFlawlessPillLayout(W, H, f, pillTextW);
      if (pill.visible) {
        ctx.save();
        ctx.globalAlpha *= pill.pAlpha;
        ctx.translate(pill.centerX, pill.centerY);
        ctx.rotate(pill.pillTheta);
        ctx.scale(pill.pSc, pill.pSc);
        ctx.translate(-pill.pW * 0.5, -pill.pH * 0.5);
        drawWonderhopCard(ctx, pill.pW, pill.pH, {
          fill: OVERLAY_TOKENS.POWER_CYAN,
          border: OVERLAY_TOKENS.INK_OUTLINE,
          lipColor: OVERLAY_TOKENS.INK_OUTLINE,
          lipH: 0,
          radius: Math.round(6 * S),
          borderW: Math.round(4 * S),
          shadowY: pill.shadowY,
        });
        ctx.font = `900 ${Math.round(21 * S)}px ${FONT_DISPLAY}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = OVERLAY_TOKENS.INK_OUTLINE;
        ctx.fillText(pillText, pill.pW * 0.5, pill.pH * 0.51);
        ctx.restore();
      }
    }

    // Bottom-left bold location tag with live ticking clock (10.00s .. 11.97s)
    const tagW = Math.round(470 * S), tagH = Math.round(58 * S);
    const tx = Math.round(42 * S), ty = H - tagH - Math.round(26 * S);
    const liveSec = (f / 30).toFixed(2);
    ctx.save();
    ctx.translate(tx, ty);
    drawWonderhopCard(ctx, tagW, tagH, {
      fill: "rgba(14, 21, 37, 0.93)",
      border: OVERLAY_TOKENS.INK_OUTLINE,
      lipColor: OVERLAY_TOKENS.GOLD_PRESTIGE,
      lipH: Math.round(7 * S),
      radius: Math.round(8 * S),
      borderW: Math.round(4 * S),
      shadowY: Math.round(6 * S),
    });
    ctx.font = `800 ${Math.round(27 * S)}px ${FONT_MONO}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = OVERLAY_TOKENS.TEXT_CREAM;
    ctx.fillText(`CASTLE LAWN | ${liveSec}s`, Math.round(24 * S), Math.round(23 * S));
    ctx.restore();
  }
}

function wrapRendererV2Overlays(renderer) {
  if (!renderer || renderer._speedsterV2Wrapped) return;
  renderer._speedsterV2Wrapped = true;
  const origRenderAt = renderer.renderAt.bind(renderer);
  renderer.renderAt = function (globalFrame) {
    origRenderAt(globalFrame);
    if (
      renderer.overlaysEnabled &&
      renderer.overlayCtx &&
      renderer.currentShot?.id === "speedster_castle_v2"
    ) {
      drawSpeedsterV2Hud(renderer.overlayCtx, Math.round(globalFrame), renderer.width, renderer.height);
    }
  };
}

// ---------------------------------------------------------------------------
// Shot Definition Builder
// ---------------------------------------------------------------------------
export function buildSpeedsterV2Shot() {
  return {
    id: "speedster_castle_v2",
    title: "Speedster Castle Evacuation v2 (12.0s · 360f · 1080p)",
    aspect: "16:9",
    width: 1920,
    height: 1080,
    fps: 30,
    frames: 360,
    characters: V2_CHARS,
    overlays: [
      {
        type: "chapter_tag",
        start_frame: 0,
        end_frame: 38,
        total_frames: 38,
        eyebrow: "IN THIS TOWN // N.SEKAI x REBORN GRAY",
        title: "CASTLE HALL | 00.00s",
        pos: [0.24, 0.115],
      },
      {
        type: "speedlines_radial",
        start_frame: 54,
        end_frame: 66,
        count: 34,
        inner_frac: 0.76,
        seed: 7,
        center: [0.50, 0.50],
      },
    ],
    subshots: [
      {
        id: "Hall_KayKit_V2",
        label: "Hall_KayKit_V2",
        f0: 0,
        f1: 295,
        set: "kaykit_hall_v2",
        mood: "hall_warm",
        shadow_extent: 38,
        characters: [
          { id: "speedster", pos: [-3.6, 0, -1.8], yaw: -14, face: "smirk", pose: "hero_stand" },
          { id: "kid",       pos: [2.3, 0, -2.0],  yaw: 12,  face: "grin",  pose: "idle" },
          { id: "girl",      pos: [5.7, 0, -0.5],  yaw: -16, face: "smile", pose: "idle" },
          { id: "dad",       pos: [-0.6, 0, 1.2],  yaw: 14,  face: "smirk", pose: "idle" },
          { id: "grandma",   pos: [-6.4, 0, -0.8], yaw: -18, face: "smile", pose: "idle" },
        ],
        props: [],
        vfx: [],
        cam_start: { pos: [0, -24.5, 6.4], look: [0, 6.0, 4.2], lens: 30 },
        customCamera(localFrame) {
          return hallV2Camera(localFrame);
        },
        characterOverride: hallV2CharOverride,
        choreo: hallV2Choreo,
      },
      {
        id: "CastleLawn_V2",
        label: "CastleLawn_V2",
        f0: 296,
        f1: 359,
        set: "castle_lawn_v2",
        mood: "day_town",
        shadow_extent: 46,
        characters: [
          { id: "speedster", pos: [-5.6, 1.0, 0], yaw: 10, face: "smile", pose: "idle" },
          { id: "kid",       pos: [-2.2, 2.2, 0], yaw: -8, face: "blink", pose: "idle" },
          { id: "girl",      pos: [2.2, 1.5, 0],  yaw: 8,  face: "worried", pose: "idle" },
          { id: "dad",       pos: [6.0, 3.8, 0],  yaw: -10, face: "shocked", pose: "hold_mug_R" },
          { id: "grandma",   pos: [9.4, 2.0, 0],  yaw: 14, face: "shocked", pose: "shock" },
        ],
        props: [],
        vfx: [],
        cam_start: { pos: [0.8, -22.5, 5.4], look: [1.0, 4.8, 4.6], lens: 32 },
        customCamera(localFrame) {
          return outsideV2Camera(localFrame);
        },
        characterOverride: outsideV2CharOverride,
        choreo: outsideV2Choreo,
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// Prepare For Render (Loads 25 CC0 packs, sets up KayKit hall + exterior)
// ---------------------------------------------------------------------------
export async function prepareSpeedsterV2ForRender(renderer) {
  // Register placeholder empty packs so RobuxRenderer._buildSubshot works without legacy sets
  for (const key of ["kaykit_hall_v2", "castle_lawn_v2"]) {
    if (!renderer.packs[key]) {
      renderer.packs[key] = { gltf: null, roots: [], map: new Map() };
    }
  }
  // Load all 25 CC0 assets via UPG_MODELS CC0AssetLibrary
  if (!renderer._cc0Lib) {
    const lib = new CC0AssetLibrary("/external-packs");
    await lib.loadKeys(Object.keys(CC0_MANIFEST));
    renderer._cc0Lib = lib;
  }
  wrapRendererV2Overlays(renderer);

  const def = buildSpeedsterV2Shot();
  const info = await renderer.prepareShot(def);

  // Ensure every spawned mesh/sprite has frustumCulled=false
  for (const st of renderer.shotStates) {
    st.group.traverse((o) => {
      if (o.isMesh || o.isSprite) o.frustumCulled = false;
    });
  }
  renderer.renderAt(0);
  return info;
}

// ---------------------------------------------------------------------------
// Ray-Cone Obstruction Check (solid geometry blockers between camera and target)
// ---------------------------------------------------------------------------
function isDescendantOf(obj, ancestor) {
  if (!ancestor) return false;
  let p = obj;
  while (p) {
    if (p === ancestor) return true;
    p = p.parent;
  }
  return false;
}

function faceCenterWorld(el) {
  if (!el) return new THREE.Vector3();
  const m = el.meshMap?.get("BouxR6_Face") || el.meshMap?.get("BouxR6_Head");
  if (m) {
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    const bb = m.geometry.boundingBox;
    if (bb) return bb.getCenter(new THREE.Vector3()).applyMatrix4(m.matrixWorld);
  }
  return el.bones?.Head?.getWorldPosition(new THREE.Vector3()) || new THREE.Vector3();
}

function rayConeBlockers(renderer, cam, targets) {
  const blockers = [];
  const scene = renderer.scene;
  const rc = new THREE.Raycaster();
  const camPos = cam.position.clone();
  cam.updateMatrixWorld(true);
  scene.updateMatrixWorld(true);

  for (const tgt of targets) {
    if (!tgt || !tgt.point) continue;
    const dirVec = tgt.point.clone().sub(camPos);
    const targetDist = dirVec.length();
    if (targetDist < 0.2) continue;
    rc.set(camPos, dirVec.clone().normalize());
    rc.far = Math.max(0.1, targetDist - 0.45);
    if (rc.far <= 0.1) continue;
    const igChar = tgt.ignoreChar?.container || tgt.ignoreChar;
    const igObj = tgt.ignoreObj?.container || tgt.ignoreObj;
    const hits = rc.intersectObjects(scene.children, true);
    for (const h of hits) {
      const obj = h.object;
      if (!obj.isMesh) continue;
      if (isDescendantOf(obj, igChar) || isDescendantOf(obj, igObj)) continue;
      // Skip transparent/additive VFX & sky & subfloor (not solid occlusion)
      let p = obj;
      let hidden = false;
      while (p) { if (!p.visible) { hidden = true; break; } p = p.parent; }
      if (hidden) continue;
      if (p && p.name === "RobuxLightingRig") continue;
      const nm = (obj.name || obj.parent?.name || "").toLowerCase();
      if (nm.includes("sky") || nm.includes("fresnel") || nm.includes("flame") || nm.includes("lightning") || nm.includes("ribbon") || nm.includes("shockwave") || nm.includes("roster") || nm.includes("ribbon")) continue;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const m0 = mats[0];
      if (!m0) continue;
      if (m0.isShaderMaterial && m0.transparent) continue;
      if (m0.transparent && (m0.blending === THREE.AdditiveBlending || m0.depthWrite === false)) continue;
      if (m0.opacity !== undefined && m0.opacity < 0.5 && m0.name === "Mat_VisorGlass") continue;
      // Skip floor/ground planes (y near 0 large)
      if (h.distance < targetDist - 0.45) {
        const label = obj.name || (obj.parent && obj.parent.name) || obj.geometry?.type || "mesh";
        blockers.push({
          target: tgt.label || "target",
          blocker: label,
          dist: +h.distance.toFixed(2),
          targetDist: +targetDist.toFixed(2),
        });
        break; // first solid blocker is enough per target
      }
    }
  }
  return blockers;
}

// ---------------------------------------------------------------------------
// Strict Review Assertions (NDC [-0.85, 0.85] head/hand/grip margins, ray-cone
// blockers, empty-hall, bloom/hair tone, droplet amber tone, HUD pill bounds)
// ---------------------------------------------------------------------------
export function verifyV2StrictAssertions(renderer) {
  const W = renderer.width, H = renderer.height;
  const cam = renderer.camera;
  const prevOrbit = renderer.useOrbit, prevFreeze = renderer.freezeCamera;
  renderer.useOrbit = false;
  renderer.freezeCamera = false;

  const ownMeshes = (container, filterFn = null) => {
    const out = [];
    const walk = (node, isRoot) => {
      if (!isRoot && node.isGroup && (node.name.startsWith("Char_") || node.name === "V2_Pug")) return;
      if (node.isMesh && (!filterFn || filterFn(node))) out.push(node);
      for (const ch of node.children) walk(ch, false);
    };
    walk(container, true);
    return out;
  };
  const headMeshesOf = (el) => {
    const has = [];
    for (const n of ["BouxR6_Head", "BouxR6_Face"]) {
      const m = el.meshMap.get(n);
      if (m) has.push(m);
    }
    if (el.hairObj) el.hairObj.traverse((o) => { if (o.isMesh) has.push(o); });
    if (el.ahogeObj) el.ahogeObj.traverse((o) => { if (o.isMesh) has.push(o); });
    if (el.bones?.Head) {
      el.bones.Head.traverse((o) => {
        if (o.isMesh && (o.name === "Acc_Visor_v25" || o.name === "V2_VisorCurvedRim" || (o.parent?.name || "").startsWith("acc_cap"))) has.push(o);
      });
    }
    return has.length ? has : ownMeshes(el.container);
  };

  const toNDC = (meshes) => {
    const box = projectMeshesTo2D(meshes, cam, W, H);
    if (!box) return null;
    return {
      x0: +((box.x0 / W) * 2 - 1).toFixed(3),
      x1: +((box.x1 / W) * 2 - 1).toFixed(3),
      y0: +(1 - (box.y1 / H) * 2).toFixed(3),
      y1: +(1 - (box.y0 / H) * 2).toFixed(3),
      px: box,
    };
  };
  const ptNDC = (v) => {
    const p = v.clone().project(cam);
    return { x: +p.x.toFixed(3), y: +p.y.toFixed(3), z: +p.z.toFixed(3) };
  };
  const inSafe = (nb, lim = 0.85) => !!(
    nb && Number.isFinite(nb.x0) && Number.isFinite(nb.x1) && Number.isFinite(nb.y0) && Number.isFinite(nb.y1) &&
    nb.x0 >= -lim && nb.x1 <= lim && nb.y0 >= -lim && nb.y1 <= lim
  );
  const ptSafe = (p, lim = 0.85) => !!p && p.z < 1 && Math.abs(p.x) <= lim && Math.abs(p.y) <= lim;

  const sampleCanvas = document.createElement("canvas");
  sampleCanvas.width = W;
  sampleCanvas.height = H;
  const sampleCtx = sampleCanvas.getContext("2d", { willReadFrequently: true });
  const sampleFrame = () => {
    sampleCtx.drawImage(renderer.glCanvas, 0, 0, W, H);
    if (renderer.overlayCanvas && renderer.overlaysEnabled) {
      sampleCtx.drawImage(renderer.overlayCanvas, 0, 0, W, H);
    }
    const img = sampleCtx.getImageData(0, 0, W, H);
    const data = img.data;
    let white = 0, total = 0;
    for (let y = 0; y < H; y += 8) {
      for (let x = 0; x < W; x += 8) {
        const i = (y * W + x) * 4;
        total++;
        if (data[i] > 230 && data[i + 1] > 230 && data[i + 2] > 230) white++;
      }
    }
    const regionStats = (pxBox, yFrac0 = 0, yFrac1 = 1) => {
      if (!pxBox) return null;
      const x0 = Math.max(0, Math.min(W - 1, Math.round(pxBox.x0)));
      const x1 = Math.max(x0 + 1, Math.min(W, Math.round(pxBox.x1)));
      const y0 = Math.max(0, Math.min(H - 1, Math.round(pxBox.y0 + (pxBox.y1 - pxBox.y0) * yFrac0)));
      const y1 = Math.max(y0 + 1, Math.min(H, Math.round(pxBox.y0 + (pxBox.y1 - pxBox.y0) * yFrac1)));
      let lumSum = 0, satSum = 0, n = 0, wCount = 0, darkCount = 0;
      const step = Math.max(2, Math.round(Math.min(x1 - x0, y1 - y0) / 28));
      for (let y = y0; y < y1; y += step) {
        for (let x = x0; x < x1; x += step) {
          const i = (y * W + x) * 4;
          const r = data[i], g = data[i + 1], b = data[i + 2];
          const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          lumSum += lum;
          satSum += mx > 0 ? (mx - mn) / mx : 0;
          if (r > 225 && g > 225 && b > 225) wCount++;
          if (lum < 110) darkCount++;
          n++;
        }
      }
      return {
        meanLuma: +(lumSum / Math.max(1, n)).toFixed(1),
        meanSat: +(satSum / Math.max(1, n)).toFixed(3),
        whiteFrac: +(wCount / Math.max(1, n)).toFixed(3),
        darkFrac: +(darkCount / Math.max(1, n)).toFixed(3),
      };
    };
    return { whiteFrac: +(white / Math.max(1, total)).toFixed(4), regionStats };
  };

  const results = {};
  const failList = [];

  // --- CUT 7 f=158 ---
  {
    renderer.renderAt(158);
    renderer.scene.updateMatrixWorld(true);
    const st = renderer.shotStates[0];
    const spd = st.chars.get("speedster").el;
    const kid = st.chars.get("kid").el;
    const heroNdc = toNDC(headMeshesOf(spd));
    const kidNdc = toNDC(headMeshesOf(kid));
    const heroPx = heroNdc?.px || null;
    const kidPx = kidNdc?.px || null;
    const headOvPx = bboxOverlapArea(heroPx, kidPx);
    const blockers = rayConeBlockers(renderer, cam, [
      { label: "heroHead", point: faceCenterWorld(spd), ignoreChar: spd },
      { label: "kidHead", point: faceCenterWorld(kid), ignoreChar: kid },
    ]);
    const checks = {
      heroHeadSafeNDC: inSafe(heroNdc, 0.85),
      kidHeadSafeNDC: inSafe(kidNdc, 0.85),
      heroKidHeadZeroOverlap: headOvPx < 50,
      blockersClear: blockers.length === 0,
    };
    results.cut7_f158 = { frame: 158, ndc: { heroHead: heroNdc, kidHead: kidNdc }, headOvPx, blockers, checks, pass: Object.values(checks).every(Boolean) };
    if (!results.cut7_f158.pass) failList.push("cut7_f158");
  }

  // --- CUT 8A f=186 ---
  {
    renderer.renderAt(186);
    renderer.scene.updateMatrixWorld(true);
    const st = renderer.shotStates[0];
    const spd = st.chars.get("speedster").el;
    const girl = st.chars.get("girl").el;
    const s = st._v2;
    const heroNdc = toNDC(headMeshesOf(spd));
    const girlBBox = projectMeshesTo2D(ownMeshes(girl.container), cam, W, H);
    const heroBBox = projectMeshesTo2D(ownMeshes(spd.container), cam, W, H);
    const heroGirlOv = +(bboxOverlapArea(heroBBox, girlBBox) / Math.max(1, Math.min((heroBBox.x1 - heroBBox.x0) * (heroBBox.y1 - heroBBox.y0), (girlBBox.x1 - girlBBox.x0) * (girlBBox.y1 - girlBBox.y0)))).toFixed(3);
    const blockers = rayConeBlockers(renderer, cam, [
      { label: "heroHead", point: faceCenterWorld(spd), ignoreChar: spd },
    ]);
    const chairBox = projectMeshesTo2D(ownMeshes(s.chairGirl), cam, W, H);
    const heroFacePx = projectMeshesTo2D(ownMeshes(spd.container, (o) => o.name === "BouxR6_Face"), cam, W, H);
    const chairFaceOv = heroFacePx && chairBox ? +(bboxOverlapArea(heroFacePx, chairBox) / Math.max(1, (heroFacePx.x1 - heroFacePx.x0) * (heroFacePx.y1 - heroFacePx.y0))).toFixed(3) : 0;
    const checks = {
      heroHeadSafeNDC_085: inSafe(heroNdc, 0.85),
      heroHeadGenerous: inSafe(heroNdc, 0.78),
      heroNotConsumedByGirl: heroGirlOv < 0.38,
      blockersClear: blockers.length === 0,
      chairNotBlockingHeroFace: chairFaceOv < 0.03,
    };
    results.cut8A_f186 = { frame: 186, ndc: { heroHead: heroNdc }, heroGirlOv, blockers, chairFaceOv, checks, pass: Object.values(checks).every(Boolean) };
    if (!results.cut8A_f186.pass) failList.push("cut8A_f186");
  }

  // --- CUT 8B f=198 ---
  {
    renderer.renderAt(198);
    renderer.scene.updateMatrixWorld(true);
    const st = renderer.shotStates[0];
    const spd = st.chars.get("speedster").el;
    const girl = st.chars.get("girl").el;
    const s = st._v2;
    const heroNdc = toNDC(headMeshesOf(spd));
    const girlNdc = toNDC(headMeshesOf(girl));
    const handW = spd.sockets.handR_socket.getWorldPosition(new THREE.Vector3());
    const railLocal = s.chairContactLocal || [1.0, 0, 0];
    const railWorld = new THREE.Vector3(...railLocal).applyMatrix4(s.chairGirl.matrixWorld);
    const handPt = ptNDC(handW);
    const railPt = ptNDC(railWorld);
    const railDist = +handW.distanceTo(railWorld).toFixed(3);
    const blockers = rayConeBlockers(renderer, cam, [
      { label: "heroHead", point: faceCenterWorld(spd), ignoreChar: spd },
      { label: "girlHead", point: faceCenterWorld(girl), ignoreChar: girl },
      { label: "handContact", point: handW.clone(), ignoreChar: spd, ignoreObj: s.chairGirl },
    ]);
    const heroFacePx = projectMeshesTo2D(ownMeshes(spd.container, (o) => o.name === "BouxR6_Face"), cam, W, H);
    const girlFacePx = projectMeshesTo2D(ownMeshes(girl.container, (o) => o.name === "BouxR6_Face"), cam, W, H);
    const chairPx = projectMeshesTo2D(ownMeshes(s.chairGirl), cam, W, H);
    const heroBBox = projectMeshesTo2D(ownMeshes(spd.container), cam, W, H);
    const girlBBox = projectMeshesTo2D(ownMeshes(girl.container), cam, W, H);
    const heroGirlOv = +(bboxOverlapArea(heroBBox, girlBBox) / Math.max(1, Math.min((heroBBox.x1 - heroBBox.x0) * (heroBBox.y1 - heroBBox.y0), (girlBBox.x1 - girlBBox.x0) * (girlBBox.y1 - girlBBox.y0)))).toFixed(3);
    const chairHeroOv = heroFacePx && chairPx ? bboxOverlapArea(heroFacePx, chairPx) / Math.max(1, (heroFacePx.x1 - heroFacePx.x0) * (heroFacePx.y1 - heroFacePx.y0)) : 0;
    const chairGirlOv = girlFacePx && chairPx ? bboxOverlapArea(girlFacePx, chairPx) / Math.max(1, (girlFacePx.x1 - girlFacePx.x0) * (girlFacePx.y1 - girlFacePx.y0)) : 0;
    const checks = {
      heroHeadSafeNDC: inSafe(heroNdc, 0.85),
      girlHeadSafeNDC: inSafe(girlNdc, 0.85),
      handSafeNDC: ptSafe(handPt, 0.85),
      railSafeNDC: ptSafe(railPt, 0.85),
      contactDistLe025: railDist <= 0.25,
      heroNotConsumedByGirl: heroGirlOv < 0.35,
      blockersClear: blockers.length === 0,
      chairNotBlockingFaces: chairHeroOv < 0.03 && chairGirlOv < 0.03,
    };
    results.cut8B_f198 = { frame: 198, ndc: { heroHead: heroNdc, girlHead: girlNdc, handPt, railPt }, railDist, heroGirlOv, blockers, chairHeroOv: +chairHeroOv.toFixed(3), chairGirlOv: +chairGirlOv.toFixed(3), checks, pass: Object.values(checks).every(Boolean) };
    if (!results.cut8B_f198.pass) failList.push("cut8B_f198");
  }

  // --- CUT 9A f=220 ---
  {
    renderer.renderAt(220);
    renderer.scene.updateMatrixWorld(true);
    const st = renderer.shotStates[0];
    const spd = st.chars.get("speedster").el;
    const dad = st.chars.get("dad").el;
    const s = st._v2;
    const heroNdc = toNDC(headMeshesOf(spd));
    const dadNdc = toNDC(headMeshesOf(dad));
    const handW = spd.sockets.handR_socket.getWorldPosition(new THREE.Vector3());
    const handPt = ptNDC(handW);
    const mugPt = ptNDC(s.dadMug.getWorldPosition(new THREE.Vector3()));
    const blockers = rayConeBlockers(renderer, cam, [
      { label: "heroHead", point: faceCenterWorld(spd), ignoreChar: spd },
      { label: "dadHead", point: faceCenterWorld(dad), ignoreChar: dad },
      { label: "dadMug", point: s.dadMug.getWorldPosition(new THREE.Vector3()), ignoreChar: spd, ignoreObj: s.dadMug },
    ]);
    const checks = {
      heroHeadSafeNDC: inSafe(heroNdc, 0.85),
      dadHeadSafeNDC: inSafe(dadNdc, 0.85),
      handSafeNDC: ptSafe(handPt, 0.85),
      mugSafeNDC: ptSafe(mugPt, 0.85),
      blockersClear: blockers.length === 0,
    };
    results.cut9A_f220 = { frame: 220, ndc: { heroHead: heroNdc, dadHead: dadNdc, handPt, mugPt }, blockers, checks, pass: Object.values(checks).every(Boolean) };
    if (!results.cut9A_f220.pass) failList.push("cut9A_f220");
  }

  // --- CUT 9B f=231 ---
  {
    renderer.renderAt(231);
    renderer.scene.updateMatrixWorld(true);
    const st = renderer.shotStates[0];
    const spd = st.chars.get("speedster").el;
    const s = st._v2;
    const handW = spd.sockets.handR_socket.getWorldPosition(new THREE.Vector3());
    const wristW = spd.sockets.wristR_socket.getWorldPosition(new THREE.Vector3());
    const gPos = s.dadMug.getWorldPosition(new THREE.Vector3());
    const gBoxPx = projectMeshesTo2D(ownMeshes(s.dadMug), cam, W, H);
    const handMeshPx = projectMeshesTo2D([spd.meshMap.get("BouxR6_HandR")], cam, W, H);
    const armMeshPx = projectMeshesTo2D([spd.meshMap.get("BouxR6_ArmR")], cam, W, H);
    const handBox = new THREE.Box3().setFromObject(s.dadMug);
    const contact = clampPointToBoxDist(handW, handBox);
    const blockers = rayConeBlockers(renderer, cam, [
      { label: "handR", point: handW.clone(), ignoreChar: spd },
      { label: "goblet", point: gPos.clone(), ignoreChar: spd, ignoreObj: s.dadMug },
    ]);
    const gobNdc = gBoxPx ? { x0: +((gBoxPx.x0 / W) * 2 - 1).toFixed(3), x1: +((gBoxPx.x1 / W) * 2 - 1).toFixed(3), y0: +(1 - (gBoxPx.y1 / H) * 2).toFixed(3), y1: +(1 - (gBoxPx.y0 / H) * 2).toFixed(3) } : null;
    const handNdc = handMeshPx ? { x0: +((handMeshPx.x0 / W) * 2 - 1).toFixed(3), x1: +((handMeshPx.x1 / W) * 2 - 1).toFixed(3), y0: +(1 - (handMeshPx.y1 / H) * 2).toFixed(3), y1: +(1 - (handMeshPx.y0 / H) * 2).toFixed(3) } : null;
    const armNdc = armMeshPx ? { x0: +((armMeshPx.x0 / W) * 2 - 1).toFixed(3), x1: +((armMeshPx.x1 / W) * 2 - 1).toFixed(3), y0: +(1 - (armMeshPx.y1 / H) * 2).toFixed(3), y1: +(1 - (armMeshPx.y0 / H) * 2).toFixed(3) } : null;
    // Droplet pixel tone sample
    const dropMeshes = [];
    for (const d of s.hallDroplets) d.group.traverse((o) => { if (o.isMesh) dropMeshes.push(o); });
    const dropPx = projectMeshesTo2D(dropMeshes, cam, W, H);
    const px = sampleFrame();
    const dropStats = px.regionStats(dropPx);
    const gobAndHandNonWhite = (() => {
      const region = projectMeshesTo2D([...ownMeshes(s.dadMug), spd.meshMap.get("BouxR6_HandR")], cam, W, H);
      return px.regionStats(region);
    })();
    const checks = {
      handSafeNDC: ptSafe(ptNDC(handW), 0.85),
      wristSafeNDC: ptSafe(ptNDC(wristW), 0.85),
      gobletSafeNDC: ptSafe(ptNDC(gPos), 0.85),
      gobletBoxSafeNDC: inSafe(gobNdc, 0.85),
      handMeshSafeNDC: inSafe(handNdc, 0.85),
      armMeshSafeNDC: inSafe(armNdc, 0.85),
      contactDistLe025: contact <= 0.25,
      blockersClear: blockers.length === 0,
      frameWhiteFracLow: px.whiteFrac < 0.05,
      dropletAmberNotWhite: !dropStats || (dropStats.whiteFrac < 0.08 && dropStats.meanSat > 0.30),
    };
    results.cut9B_f231 = { frame: 231, ndc: { goblet: gobNdc, handMesh: handNdc, armMesh: armNdc, handPt: ptNDC(handW), gobletPt: ptNDC(gPos) }, contact, blockers, frameWhiteFrac: px.whiteFrac, dropStats, gobAndHandNonWhite, checks, pass: Object.values(checks).every(Boolean) };
    if (!results.cut9B_f231.pass) failList.push("cut9B_f231");
  }

  // --- CUT 9C f=240 ---
  {
    renderer.renderAt(240);
    renderer.scene.updateMatrixWorld(true);
    const st = renderer.shotStates[0];
    const spd = st.chars.get("speedster").el;
    const gran = st.chars.get("grandma").el;
    const heroNdc = toNDC(headMeshesOf(spd));
    const granNdc = toNDC(headMeshesOf(gran));
    const granHeadW = gran.bones.Head.getWorldPosition(new THREE.Vector3());
    const heroHeadW = spd.bones.Head.getWorldPosition(new THREE.Vector3());
    const camDistGran = +cam.position.distanceTo(granHeadW).toFixed(2);
    const camDistHero = +cam.position.distanceTo(heroHeadW).toFixed(2);
    const heroYaw = spd.container.rotation.y;
    const heroFwd = new THREE.Vector3(Math.sin(heroYaw), 0, Math.cos(heroYaw));
    const toCam = cam.position.clone().sub(heroHeadW).setY(0).normalize();
    const heroFaceDot = +heroFwd.dot(toCam).toFixed(3);
    const blockers = rayConeBlockers(renderer, cam, [
      { label: "grandmaHead", point: faceCenterWorld(gran), ignoreChar: gran },
      { label: "heroHead", point: faceCenterWorld(spd), ignoreChar: spd },
    ]);
    const checks = {
      grandmaHeadSafeNDC: inSafe(granNdc, 0.85),
      heroHeadSafeNDC: inSafe(heroNdc, 0.85),
      cameraNotPressedIntoBack: camDistGran >= 4.5,
      heroNotBackToCamera: heroFaceDot >= 0.35,
      blockersClear: blockers.length === 0,
    };
    results.cut9C_f240 = { frame: 240, camDistGran, camDistHero, heroFaceDot, ndc: { grandmaHead: granNdc, heroHead: heroNdc }, blockers, checks, pass: Object.values(checks).every(Boolean) };
    if (!results.cut9C_f240.pass) failList.push("cut9C_f240");
  }

  // --- CUT 11A f=310 ---
  {
    renderer.renderAt(310);
    renderer.scene.updateMatrixWorld(true);
    const st = renderer.shotStates[1];
    const ids = ["speedster", "kid", "girl", "dad", "grandma"];
    const headNdces = {};
    const bodyBoxes = {};
    const facePxs = {};
    for (const id of ids) {
      const el = st.chars.get(id).el;
      const hm = headMeshesOf(el);
      headNdces[id] = toNDC(hm);
      bodyBoxes[id] = projectMeshesTo2D(ownMeshes(el.container), cam, W, H);
      facePxs[id] = projectMeshesTo2D(ownMeshes(el.container, (o) => o.name === "BouxR6_Face"), cam, W, H);
    }
    const pugPx = projectMeshesTo2D(ownMeshes(st._v2.pug), cam, W, H);
    const px = sampleFrame();
    const heroHeadPx = headNdces.speedster?.px || null;
    const heroHairStats = px.regionStats(heroHeadPx, 0.0, 0.38);
    const kidGirlBodyOv = +(bboxOverlapArea(bodyBoxes.kid, bodyBoxes.girl) / Math.max(1, Math.min((bodyBoxes.kid.x1 - bodyBoxes.kid.x0) * (bodyBoxes.kid.y1 - bodyBoxes.kid.y0), (bodyBoxes.girl.x1 - bodyBoxes.girl.x0) * (bodyBoxes.girl.y1 - bodyBoxes.girl.y0)))).toFixed(3);
    const faceOverlapSum = (() => {
      let sum = 0;
      for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) sum += bboxOverlapArea(facePxs[ids[i]], facePxs[ids[j]]);
      return sum;
    })();
    const checks = {
      allFiveHeadsSafeNDC: ids.every((id) => inSafe(headNdces[id], 0.85)),
      facesUnoverlapped: faceOverlapSum === 0,
      kidClearOfGirlBody: kidGirlBodyOv < 0.12,
      pugInViewport: !!pugPx && pugPx.w > 50 && pugPx.h > 40,
      frameWhiteFracNoBlowout: px.whiteFrac < 0.05,
      heroHairNotBlown: !heroHairStats || (heroHairStats.meanLuma < 135 && heroHairStats.darkFrac > 0.12),
    };
    results.cut11A_f310 = { frame: 310, headNdces, kidGirlBodyOv, faceOverlapSum, frameWhiteFrac: px.whiteFrac, heroHairStats, checks, pass: Object.values(checks).every(Boolean) };
    if (!results.cut11A_f310.pass) failList.push("cut11A_f310");
  }

  // --- CUT 11B f=346 ---
  {
    renderer.renderAt(346);
    renderer.scene.updateMatrixWorld(true);
    const st = renderer.shotStates[1];
    const spd = st.chars.get("speedster").el;
    const heroNdc = toNDC(headMeshesOf(spd));
    const px = sampleFrame();
    const hairStats = px.regionStats(heroNdc?.px, 0.0, 0.36);
    const facePx = projectMeshesTo2D(ownMeshes(spd.container, (o) => o.name === "BouxR6_Face"), cam, W, H);
    const faceStats = px.regionStats(facePx);
    const checks = {
      heroHeadSafeNDC: inSafe(heroNdc, 0.85),
      frameWhiteFracLow: px.whiteFrac < 0.04,
      darkHairPreserved: !hairStats || hairStats.meanLuma < 135,
      faceBalancedTone: !faceStats || (faceStats.meanLuma > 60 && faceStats.whiteFrac < 0.12),
    };
    results.cut11B_f346 = { frame: 346, ndc: { heroHead: heroNdc }, frameWhiteFrac: px.whiteFrac, hairStats, faceStats, checks, pass: Object.values(checks).every(Boolean) };
    if (!results.cut11B_f346.pass) failList.push("cut11B_f346");
  }

  // --- CUT 1 f=10 spacing / pug readability ---
  {
    renderer.renderAt(10);
    renderer.scene.updateMatrixWorld(true);
    const st = renderer.shotStates[0];
    const spdPx = projectMeshesTo2D(ownMeshes(st.chars.get("speedster").el.container), cam, W, H);
    const kidPx = projectMeshesTo2D(ownMeshes(st.chars.get("kid").el.container), cam, W, H);
    const pugPx = projectMeshesTo2D(ownMeshes(st._v2.pug), cam, W, H);
    const sOv = +(bboxOverlapArea(spdPx, kidPx) / Math.max(1, Math.min((spdPx.x1 - spdPx.x0) * (spdPx.y1 - spdPx.y0), (kidPx.x1 - kidPx.x0) * (kidPx.y1 - kidPx.y0)))).toFixed(3);
    const checks = {
      kidNotHiddenBehindHero: sOv < 0.05,
      pugReadableWide: !!pugPx && pugPx.w >= 75 && pugPx.h >= 65,
    };
    results.cut1_f10 = { frame: 10, heroKidOverlap: sOv, pugPx, checks, pass: Object.values(checks).every(Boolean) };
    if (!results.cut1_f10.pass) failList.push("cut1_f10");
  }

  // --- CUT 6 f=120 pug backdrop/pug contrast ---
  {
    renderer.renderAt(120);
    renderer.scene.updateMatrixWorld(true);
    const st = renderer.shotStates[0];
    const spd = st.chars.get("speedster").el;
    const s = st._v2;
    const heroNdc = toNDC(headMeshesOf(spd));
    const pugHead = new THREE.Vector3(0, 0.72, 0.26).applyMatrix4(s.pug.matrixWorld);
    const pugHeadPx = ptNDC(pugHead);
    const px = sampleFrame();
    const pugBoxPx = projectMeshesTo2D(ownMeshes(s.pug), cam, W, H);
    const pugStats = px.regionStats(pugBoxPx);
    const chairForePx = projectMeshesTo2D(ownMeshes(s.chairFore1), cam, W, H);
    const heroFacePx = projectMeshesTo2D(ownMeshes(spd.container, (o) => o.name === "BouxR6_Face"), cam, W, H);
    const chairOv = heroFacePx && chairForePx ? bboxOverlapArea(heroFacePx, chairForePx) / Math.max(1, (heroFacePx.x1 - heroFacePx.x0) * (heroFacePx.y1 - heroFacePx.y0)) : 0;
    const checks = {
      heroHeadSafeNDC: inSafe(heroNdc, 0.85),
      pugHeadSafeNDC: ptSafe(pugHeadPx, 0.85),
      chairLegClearOfHero: chairOv < 0.03,
      pugBackdropNotBlown: !pugStats || pugStats.whiteFrac < 0.12,
    };
    results.cut6_f120 = { frame: 120, ndc: { heroHead: heroNdc, pugHeadPt: pugHeadPx }, chairOv: +chairOv.toFixed(3), pugStats, checks, pass: Object.values(checks).every(Boolean) };
    if (!results.cut6_f120.pass) failList.push("cut6_f120");
  }

  // --- HUD FLAWLESS | 5/5! pill bounds (f=304..324): right edge <= W - 24 ---
  {
    const S = Math.min(W, H) / 1080.0;
    sampleCtx.font = `900 ${Math.round(21 * S)}px ${FONT_DISPLAY}`;
    const textW = sampleCtx.measureText("FLAWLESS | 5/5!").width;
    let minRightMargin = Infinity, minLeft = Infinity, minTop = Infinity, maxBottom = -Infinity, minTextPad = Infinity;
    let worstFrame = 310;
    const sampleFrames = {};
    for (let f = 304; f <= 324; f++) {
      const g = computeFlawlessPillLayout(W, H, f, textW);
      if (!g.visible) continue;
      if (g.rightMarginPx < minRightMargin) { minRightMargin = g.rightMarginPx; worstFrame = f; }
      if (g.aabb.x0 < minLeft) minLeft = g.aabb.x0;
      if (g.aabb.y0 < minTop) minTop = g.aabb.y0;
      if (g.aabb.y1 > maxBottom) maxBottom = g.aabb.y1;
      if (g.textPaddingPx < minTextPad) minTextPad = g.textPaddingPx;
      if (f === 304 || f === 308 || f === 310 || f === 314) {
        sampleFrames[f] = { aabb: g.aabb, rightMarginPx: g.rightMarginPx, pW: g.pW, pH: g.pH, pSc: +g.pSc.toFixed(3), textPadPx: g.textPaddingPx };
      }
    }
    const checks = {
      pillRightEdgeLeWMinus24: minRightMargin >= 24,
      pillRightEdgeAlignedAt42: minRightMargin >= 40,
      pillInsideCanvas: minLeft >= 24 && minTop >= 0 && maxBottom <= H,
      pillTextFullyContained: minTextPad >= 12,
    };
    results.hud_flawless_pill = {
      frameRange: "304..324",
      worstFrame,
      textW: +textW.toFixed(2),
      minRightMarginPx: +minRightMargin.toFixed(2),
      maxRightEdgeX: +(W - minRightMargin).toFixed(2),
      canvasWidth: W,
      limitRightEdgeX: W - 24,
      worstLeftPx: +minLeft.toFixed(2),
      worstTopPx: +minTop.toFixed(2),
      worstBottomPx: +maxBottom.toFixed(2),
      minTextPadPx: +minTextPad.toFixed(2),
      sampleFrames,
      checks,
      pass: Object.values(checks).every(Boolean),
    };
    if (!results.hud_flawless_pill.pass) failList.push("hud_flawless_pill");
  }

  renderer.useOrbit = prevOrbit;
  renderer.freezeCamera = prevFreeze;
  renderer.renderAt(0);
  return { allPassed: failList.length === 0, failed: failList, results };
}

function clampPointToBoxDist(p, box) {
  const cx = Math.max(box.min.x, Math.min(box.max.x, p.x));
  const cy = Math.max(box.min.y, Math.min(box.max.y, p.y));
  const cz = Math.max(box.min.z, Math.min(box.max.z, p.z));
  return +Math.hypot(p.x - cx, p.y - cy, p.z - cz).toFixed(3);
}

function projectMeshesTo2D(meshes, cam, W, H) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const v = new THREE.Vector3();
  let any = false;
  for (const m of meshes) {
    if (!m || !m.isMesh) continue;
    let vis = true, p = m;
    while (p) { if (!p.visible) { vis = false; break; } p = p.parent; }
    if (!vis) continue;
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    const bb = m.geometry.boundingBox;
    if (!bb || !Number.isFinite(bb.min.x)) continue;
    any = true;
    const center = bb.getCenter(new THREE.Vector3()).applyMatrix4(m.matrixWorld);
    const camSpace = center.clone().applyMatrix4(cam.matrixWorldInverse);
    if (camSpace.z > -0.15) continue; // behind/near camera plane
    for (let i = 0; i < 8; i++) {
      v.set(
        i & 1 ? bb.max.x : bb.min.x,
        i & 2 ? bb.max.y : bb.min.y,
        i & 4 ? bb.max.z : bb.min.z
      ).applyMatrix4(m.matrixWorld);
      v.project(cam);
      const sx = Math.max(-W, Math.min(W * 2, (v.x * 0.5 + 0.5) * W));
      const sy = Math.max(-H, Math.min(H * 2, (1 - (v.y * 0.5 + 0.5)) * H));
      if (sx < minX) minX = sx;
      if (sx > maxX) maxX = sx;
      if (sy < minY) minY = sy;
      if (sy > maxY) maxY = sy;
    }
  }
  if (!any) return null;
  return {
    x0: Math.round(minX), y0: Math.round(minY),
    x1: Math.round(maxX), y1: Math.round(maxY),
    w: Math.round(maxX - minX),
    h: Math.round(maxY - minY),
  };
}

function bboxOverlapArea(a, b) {
  if (!a || !b) return 0;
  const ox = Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0));
  const oy = Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
  return ox * oy;
}

function bboxOverlapFrac(a, b) {
  if (!a || !b) return 0;
  const areaA = Math.max(1, (a.x1 - a.x0) * (a.y1 - a.y0));
  const areaB = Math.max(1, (b.x1 - b.x0) * (b.y1 - b.y0));
  return +(bboxOverlapArea(a, b) / Math.min(areaA, areaB)).toFixed(3);
}

export function verifySpeedsterV2Bboxes(renderer, frames = null) {
  const defaultFrames = [10, 44, 60, 74, 92, 120, 158, 186, 198, 220, 231, 240, 250, 268, 278, 310, 346];
  const checkFrames = frames || defaultFrames;
  const W = renderer.width, H = renderer.height, cam = renderer.camera;
  const prevUseOrbit = renderer.useOrbit;
  const prevFreezeCam = renderer.freezeCamera;
  renderer.useOrbit = false;
  renderer.freezeCamera = false;

  const EXPECT_HALL_EMPTY = new Set([256, 268, 278, 295]);
  const EXPECT_SPEEDSTER_FACE = new Set([74, 92, 120, 158, 186, 198, 220, 240, 250, 310, 346]);
  const EXPECT_CARRY_FACES = {
    120: ["speedster"],
    158: ["speedster", "kid"],
    186: ["speedster"],
    198: ["speedster", "girl"],
    310: ["speedster", "kid", "girl", "dad", "grandma"],
  };
  const OCCLUSION_PAIRS = {
    120: [["speedster", "kid"]],
    158: [["speedster", "kid"]],
    186: [["speedster", "girl"]],
    198: [["speedster", "girl"]],
    310: [["speedster", "kid"], ["kid", "girl"], ["girl", "dad"], ["dad", "grandma"]],
  };

  const collectOwnMeshes = (container, filterFn = null) => {
    const out = [];
    const walk = (node, isRoot) => {
      if (!isRoot && node.isGroup && (node.name.startsWith("Char_") || node.name === "V2_Pug")) return;
      if (node.isMesh && (!filterFn || filterFn(node))) out.push(node);
      for (const ch of node.children) walk(ch, false);
    };
    walk(container, true);
    return out;
  };

  const results = [];
  try {
    for (const f of checkFrames) {
      renderer.renderAt(f);
      renderer.scene.updateMatrixWorld(true);
      cam.updateMatrixWorld(true);
      const st = renderer.shotStates.find((s) => f >= s.f0 && f <= s.f1) || renderer.shotStates[0];
      const frameInfo = { frame: f, subshot: st.sub.id, chars: {}, overlaps: {}, propFaceOverlaps: {} };

      const headBoxes = {};
      for (const [cid, entry] of st.chars) {
        const el = entry.el;
        el.container.updateMatrixWorld(true);
        const meshes = collectOwnMeshes(el.container);
        const faceMeshes = collectOwnMeshes(el.container, (o) => o.name === "BouxR6_Face");
        const headMeshes = collectOwnMeshes(el.container, (o) => {
          const n = o.name || "";
          return n === "BouxR6_Head" || n === "BouxR6_Face" || n.toLowerCase().includes("hair") || n.toLowerCase().includes("cap");
        });
        let visibleMeshCount = 0;
        for (const m of meshes) if (m.visible) visibleMeshCount++;
        const box2d = projectMeshesTo2D(meshes, cam, W, H);
        const face2d = projectMeshesTo2D(faceMeshes, cam, W, H);
        const head2d = projectMeshesTo2D(headMeshes, cam, W, H);
        headBoxes[cid] = head2d;
        const worldY = el.container.position.y;
        const onStage = worldY > -20 && visibleMeshCount > 0;
        const cx = box2d ? (box2d.x0 + box2d.x1) * 0.5 : -9999;
        const cy = box2d ? (box2d.y0 + box2d.y1) * 0.5 : -9999;
        const inViewport = !!(onStage && box2d && cx > 0 && cx < W && cy > 0 && cy < H && box2d.w > 12 && box2d.h > 12);
        const fcx = face2d ? (face2d.x0 + face2d.x1) * 0.5 : -9999;
        const fcy = face2d ? (face2d.y0 + face2d.y1) * 0.5 : -9999;
        const faceInViewport = !!(
          onStage && face2d &&
          fcx > W * 0.02 && fcx < W * 0.98 &&
          fcy > H * 0.02 && fcy < H * 0.98 &&
          face2d.w > 10 && face2d.h > 10
        );
        frameInfo.chars[cid] = {
          onStage,
          inViewport,
          faceInViewport,
          bbox2d: box2d,
          face2d,
          head2d,
          worldPos: el.container.position.toArray().map((v) => +Number(v).toFixed(2)),
        };
      }

      // Check pug visibility & viewport
      const sV2 = st._v2;
      const pug = sV2?.pug;
      let pugInfo = null;
      if (pug) {
        pug.updateMatrixWorld(true);
        const pugMeshes = collectOwnMeshes(pug);
        const p2d = pug.visible ? projectMeshesTo2D(pugMeshes, cam, W, H) : null;
        const wp = pug.getWorldPosition(new THREE.Vector3());
        const onStage = pug.visible && pug.position.y > -20;
        pugInfo = {
          visible: pug.visible,
          onStage,
          bbox2d: p2d,
          worldPos: wp.toArray().map((v) => +Number(v).toFixed(2)),
          inViewport: !!(onStage && p2d && p2d.w > 10 && p2d.h > 10),
        };
      }
      frameInfo.pug = pugInfo;

      // Prop / chair 2D bbox face-occlusion checks
      const checkPropOcclusion = (propObj, label) => {
        if (!propObj || !propObj.visible) return;
        propObj.updateMatrixWorld(true);
        const pMeshes = [];
        propObj.traverse((o) => { if (o.isMesh) pMeshes.push(o); });
        const pBox = projectMeshesTo2D(pMeshes, cam, W, H);
        if (!pBox) return;
        for (const [cid, cinfo] of Object.entries(frameInfo.chars)) {
          if (!cinfo.face2d) continue;
          const ovPx = bboxOverlapArea(cinfo.face2d, pBox);
          const faceArea = Math.max(1, (cinfo.face2d.x1 - cinfo.face2d.x0) * (cinfo.face2d.y1 - cinfo.face2d.y0));
          frameInfo.propFaceOverlaps[`${label}_vs_${cid}_face`] = +(ovPx / faceArea).toFixed(3);
        }
      };
      if (f === 120) checkPropOcclusion(sV2?.chairFore1, "chairFore");
      if (f === 186 || f === 198) checkPropOcclusion(sV2?.chairGirl, "chairGirl");
      if (f === 158) {
        for (let pi = 0; pi < (sV2?.planks?.length || 0); pi++) {
          checkPropOcclusion(sV2.planks[pi], `plank${pi}`);
        }
      }

      // Overlap checks
      let maxOverlap = 0;
      if (OCCLUSION_PAIRS[f]) {
        for (const [a, b] of OCCLUSION_PAIRS[f]) {
          const ov = bboxOverlapFrac(frameInfo.chars[a]?.bbox2d, frameInfo.chars[b]?.bbox2d);
          frameInfo.overlaps[`${a}_vs_${b}`] = ov;
          maxOverlap = Math.max(maxOverlap, ov);
        }
      }
      // Head / face overlap metrics for carrier/rescue pairs
      const headOverlaps = {};
      if (f === 158) {
        const hp = bboxOverlapArea(headBoxes.speedster, headBoxes.kid);
        headOverlaps.heroHead_vs_kidHead = hp;
      }
      if (f === 198) {
        headOverlaps.speedsterHead_vs_girlHead = bboxOverlapArea(headBoxes.speedster, headBoxes.girl);
      }
      if (f === 310) {
        // Face center-to-center overlap checks
        const ids = ["speedster", "kid", "girl", "dad", "grandma"];
        let faceOv = 0;
        for (let i = 0; i < ids.length; i++) {
          for (let j = i + 1; j < ids.length; j++) {
            const ov = bboxOverlapArea(headBoxes[ids[i]], headBoxes[ids[j]]);
            faceOv += ov;
          }
        }
        headOverlaps.wideEnsembleHeadOverlapPx = faceOv;
      }
      frameInfo.headOverlaps = headOverlaps;

      // Worst prop-vs-face overlap fraction on this frame
      const maxPropFaceOv = Object.values(frameInfo.propFaceOverlaps).reduce((m, v) => Math.max(m, v), 0);
      frameInfo.maxPropFaceOv = maxPropFaceOv;

      if (EXPECT_HALL_EMPTY.has(f)) {
        const activeChars = Object.values(frameInfo.chars).filter((c) => c.onStage).length;
        const pugOnStage = !!(pugInfo && pugInfo.onStage);
        frameInfo.checks = {
          hallIsEmpty: activeChars === 0 && !pugOnStage,
          activeChars,
          pugOnStage,
        };
      } else {
        const spd = frameInfo.chars.speedster;
        const expectedFaces = EXPECT_CARRY_FACES[f] || (EXPECT_SPEEDSTER_FACE.has(f) ? ["speedster"] : []);
        let nonOcclusion = maxPropFaceOv < 0.05;
        if (f === 158) nonOcclusion = nonOcclusion && headOverlaps.heroHead_vs_kidHead < 50;
        else if (f === 186) nonOcclusion = nonOcclusion && (frameInfo.overlaps.speedster_vs_girl ?? 0) < 0.45;
        else if (f === 198) nonOcclusion = nonOcclusion && (frameInfo.overlaps.speedster_vs_girl ?? 0) < 0.35;
        else if (f === 310) nonOcclusion = nonOcclusion && headOverlaps.wideEnsembleHeadOverlapPx === 0;
        else nonOcclusion = nonOcclusion && maxOverlap < 0.25;

        frameInfo.checks = {
          speedsterOnStage: !!spd?.onStage,
          expectedFacesInViewport: expectedFaces.every((cid) => !!frameInfo.chars[cid]?.faceInViewport),
          speedsterFaceInViewport: EXPECT_SPEEDSTER_FACE.has(f) ? !!spd?.faceInViewport : true,
          pugOk: f === 10 || f === 120 || f === 310 ? !!(pugInfo && pugInfo.inViewport) : true,
          nonOcclusion,
        };
      }
      results.push(frameInfo);
    }
  } finally {
    renderer.useOrbit = prevUseOrbit;
    renderer.freezeCamera = prevFreezeCam;
    renderer.renderAt(0);
  }
  return results;
}

// ---------------------------------------------------------------------------
// Measure Exact Contact Distances for ALL 4 Holding Interactions
// ---------------------------------------------------------------------------
export function measureHoldingContacts(renderer) {
  const prevOrbit = renderer.useOrbit;
  renderer.useOrbit = false;
  renderer.freezeCamera = false;
  const report = {};

  // 1. Pug cradle (Cut 6, f=120)
  renderer.renderAt(120);
  renderer.scene.updateMatrixWorld(true);
  {
    const st = renderer.shotStates[0];
    const s = st._v2;
    const spd = st.chars.get("speedster").el;
    const hL = spd.sockets.handL_socket.getWorldPosition(new THREE.Vector3());
    const hR = spd.sockets.handR_socket.getWorldPosition(new THREE.Vector3());
    const pugBox = new THREE.Box3().setFromObject(s.pug);
    const contactL = clampPointToBoxDist(hL, pugBox);
    const contactR = clampPointToBoxDist(hR, pugBox);
    const pugHeadW = new THREE.Vector3(0, 0.72, 0.26).applyMatrix4(s.pug.matrixWorld);
    report.pug_cradle = {
      frame: 120,
      socket: "chest_carry_socket",
      attached: s.grip.isAttached("pug"),
      surfaceContactL: contactL,
      surfaceContactR: contactR,
      maxSurfaceContact: Math.max(contactL, contactR),
      pugHeadWorld: pugHeadW.toArray().map((v) => +v.toFixed(2)),
      fistsMidWorldY: +((hL.y + hR.y) * 0.5).toFixed(2),
      pugHeadAboveFists: pugHeadW.y > (hL.y + hR.y) * 0.5,
    };
  }

  // 2. Kid upright shoulder carry (Cut 7, f=158)
  renderer.renderAt(158);
  renderer.scene.updateMatrixWorld(true);
  {
    const st = renderer.shotStates[0];
    const s = st._v2;
    const spd = st.chars.get("speedster").el;
    const kid = st.chars.get("kid").el;
    const hL = spd.sockets.handL_socket.getWorldPosition(new THREE.Vector3());
    const kidBox = new THREE.Box3().setFromObject(kid.container);
    const contact = clampPointToBoxDist(hL, kidBox);
    const heroHeadMeshes = [];
    for (const n of ["BouxR6_Head", "BouxR6_Face"]) {
      const m = spd.meshMap.get(n);
      if (m) heroHeadMeshes.push(m);
    }
    if (spd.hairObj) spd.hairObj.traverse((o) => { if (o.isMesh) heroHeadMeshes.push(o); });
    const kidHeadMeshes = [];
    for (const n of ["BouxR6_Head", "BouxR6_Face"]) {
      const m = kid.meshMap.get(n);
      if (m) kidHeadMeshes.push(m);
    }
    if (kid.hairObj) kid.hairObj.traverse((o) => { if (o.isMesh) kidHeadMeshes.push(o); });
    const heroHead2d = projectMeshesTo2D(heroHeadMeshes, renderer.camera, renderer.width, renderer.height);
    const kidHead2d = projectMeshesTo2D(kidHeadMeshes, renderer.camera, renderer.width, renderer.height);
    const overlapPx = bboxOverlapArea(heroHead2d, kidHead2d);
    const kidUp = new THREE.Vector3(0, 1, 0).applyQuaternion(kid.container.getWorldQuaternion(new THREE.Quaternion()));
    report.kid_shoulder_carry = {
      frame: 158,
      socket: "shoulderL_socket",
      seatOffset: [...KID_SEAT_OFFSET],
      attached: s.grip.isAttached("kid"),
      handLToKidSurface: contact,
      maxSurfaceContact: contact,
      heroHead2d,
      kidHead2d,
      overlapHeroKidHeadPx: overlapPx,
      kidUprightY: +kidUp.y.toFixed(3),
    };
  }

  // 3. Dad gold goblet + teardrop droplets (Hall Cut 9B f=231 + Outside f=310)
  renderer.renderAt(231);
  renderer.scene.updateMatrixWorld(true);
  const gobletHall = (() => {
    const st = renderer.shotStates[0];
    const s = st._v2;
    const spd = st.chars.get("speedster").el;
    const handR = spd.sockets.handR_socket.getWorldPosition(new THREE.Vector3());
    const gBox = new THREE.Box3().setFromObject(s.dadMug);
    const surface = clampPointToBoxDist(handR, gBox);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(s.dadMug.getWorldQuaternion(new THREE.Quaternion()));
    let dropletMaxEmissive = 0;
    let dropletAdditive = false;
    for (const d of s.hallDroplets) {
      d.group.traverse((o) => {
        if (o.isMesh && o.material) {
          dropletMaxEmissive = Math.max(dropletMaxEmissive, Number(o.material.emissiveIntensity || 0));
          if (o.material.blending === THREE.AdditiveBlending) dropletAdditive = true;
        }
      });
    }
    return {
      frame: 231,
      socket: "handR_socket",
      attached: s.grip.isAttached("dadMug"),
      handToGobletSurface: surface,
      gobletUprightY: +up.y.toFixed(3),
      dropletsCount: s.hallDroplets.filter((d) => d.group.visible).length,
      dropletMaxEmissive: +dropletMaxEmissive.toFixed(2),
      dropletAdditive,
    };
  })();
  renderer.renderAt(310);
  renderer.scene.updateMatrixWorld(true);
  const gobletOutside = (() => {
    const st = renderer.shotStates[1];
    const s = st._v2;
    const dad = st.chars.get("dad").el;
    const handR = dad.sockets.handR_socket.getWorldPosition(new THREE.Vector3());
    const gBox = new THREE.Box3().setFromObject(s.dadGoblet);
    const surface = clampPointToBoxDist(handR, gBox);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(s.dadGoblet.getWorldQuaternion(new THREE.Quaternion()));
    return {
      frame: 310,
      socket: "handR_socket",
      attached: s.grip.isAttached("dadGoblet"),
      dadHandToGobletSurface: surface,
      gobletUprightY: +up.y.toFixed(3),
    };
  })();
  report.dad_goblet = {
    hall: gobletHall,
    outside: gobletOutside,
    maxSurfaceContact: Math.max(gobletHall.handToGobletSurface, gobletOutside.dadHandToGobletSurface),
  };

  // 4. Chair push redirect via solveWorldContactPush (Cut 8B, f=198) at outer right rail
  renderer.renderAt(198);
  renderer.scene.updateMatrixWorld(true);
  {
    const st = renderer.shotStates[0];
    const s = st._v2;
    const spd = st.chars.get("speedster").el;
    const railLocal = s.chairContactLocal || [1.0, 0.0, 0.0];
    const solved = solveWorldContactPush({
      charObj: spd,
      socketName: "handR_socket",
      targetObj: s.chairGirl,
      targetContactLocal: railLocal,
    });
    const chairBox = new THREE.Box3().setFromObject(s.chairGirl);
    const surface = clampPointToBoxDist(solved.handWorld, chairBox);
    report.chair_push_redirect = {
      frame: 198,
      socket: "handR_socket",
      targetRailLocal: railLocal.map((v) => +Number(v).toFixed(3)),
      solveWorldContactPushDist: +solved.dist.toFixed(3),
      surfaceContact: surface,
      maxSurfaceContact: Math.max(+solved.dist.toFixed(3), surface),
      handWorld: solved.handWorld.toArray().map((v) => +v.toFixed(3)),
      chairWorld: solved.targetWorld.toArray().map((v) => +v.toFixed(3)),
      pushNormal: solved.pushNormal.toArray().map((v) => +v.toFixed(3)),
      hitStopActive: isHitStopActive(198, 198, 2),
    };
  }

  renderer.useOrbit = prevOrbit;
  renderer.renderAt(0);
  return report;
}

// ---------------------------------------------------------------------------
// Tight Close-Up Proof Panel Renderer for sheet_speedster_v2_holding.png
// ---------------------------------------------------------------------------
export function renderHoldingProofPanel(renderer, panelKey, width = 960, height = 540) {
  const prevW = renderer.width, prevH = renderer.height;
  const prevOrbit = renderer.useOrbit, prevFreeze = renderer.freezeCamera;
  renderer.setSize(width, height);
  renderer.useOrbit = false;
  renderer.freezeCamera = false;

  const cam = renderer.camera;
  const applyProofCam = (pos, look, lens, rollDeg = 0) => {
    const aspect = width / height;
    const sensorH = 36.0 * Math.min(1.0, height / width);
    const fovExact = (2.0 * Math.atan((sensorH * 0.5) / lens) * 180) / Math.PI;
    cam.fov = fovExact;
    cam.aspect = aspect;
    cam.position.set(...pos);
    cam.lookAt(...look);
    if (rollDeg) cam.rotateZ(rollDeg * Math.PI / 180);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
  };

  const meshBoxNDC = (meshesOrGroups, camera = cam) => {
    const flat = [];
    for (const o of meshesOrGroups) {
      if (!o) continue;
      if (o.isMesh) flat.push(o);
      else if (o.traverse) o.traverse((n) => { if (n.isMesh) flat.push(n); });
    }
    const box = projectMeshesTo2D(flat, camera, width, height);
    if (!box) return null;
    return {
      x0: +((box.x0 / width) * 2 - 1).toFixed(3),
      x1: +((box.x1 / width) * 2 - 1).toFixed(3),
      y0: +(1 - (box.y1 / height) * 2).toFixed(3),
      y1: +(1 - (box.y0 / height) * 2).toFixed(3),
      w: box.w,
      h: box.h,
    };
  };
  const inSafeNDC = (nb, lim = 0.85) => !!(nb && nb.x0 >= -lim && nb.x1 <= lim && nb.y0 >= -lim && nb.y1 <= lim);

  let result = {};
  let dataUrl = null;
  const finishEncode = () => {
    renderer.renderer.getContext().finish();
    dataUrl = renderer.compositeAndEncode("image/png", 0.98);
  };

  if (panelKey === "pug") {
    renderer.renderAt(120);
    const st = renderer.shotStates[0];
    const s = st._v2;
    const spd = st.chars.get("speedster").el;
    const hL = spd.sockets.handL_socket.getWorldPosition(new THREE.Vector3());
    const hR = spd.sockets.handR_socket.getWorldPosition(new THREE.Vector3());
    const pugBox = new THREE.Box3().setFromObject(s.pug);
    const cL = clampPointToBoxDist(hL, pugBox);
    const cR = clampPointToBoxDist(hR, pugBox);
    const pugHeadW = new THREE.Vector3(0, 0.72, 0.26).applyMatrix4(s.pug.matrixWorld);

    // P1 fix: camera on hero's LEFT-FRONT (away from giant right wrist cuff!), pulled back
    const heroPos = spd.container.position;
    const yaw = spd.container.rotation.y;
    const fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)); // hero forward
    const leftDir = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)); // hero left (+X at yaw=0)
    const camPos = [
      heroPos.x + fwd.x * 11.2 + leftDir.x * 0.75,
      heroPos.y + 3.88,
      heroPos.z + fwd.z * 11.2 + leftDir.z * 0.75,
    ];
    const look = [
      heroPos.x + fwd.x * 0.42 + leftDir.x * 0.08,
      heroPos.y + 3.86,
      heroPos.z + fwd.z * 0.42 + leftDir.z * 0.08,
    ];
    applyProofCam(camPos, look, 42, 0);
    s.pug.updateMatrixWorld(true);
    s.lights.macroFill.position.set(camPos[0] - fwd.x * 2.4, camPos[1] + 0.6, camPos[2] - fwd.z * 2.4);
    s.lights.macroFill.intensity = 5.8;
    s.lights.macroFill.color.set(0xfff1d6);
    // Dedicated warm fill on pug snout/face so pug pops crisply against hero shadow
    const pugHeadLightW = new THREE.Vector3(0, 0.72, 0.26).applyMatrix4(s.pug.matrixWorld);
    const toCamP = new THREE.Vector3(...camPos).sub(pugHeadLightW).normalize();
    s.lights.pugFill.position.copy(pugHeadLightW).addScaledVector(toCamP, 2.3).add(new THREE.Vector3(0, 0.85, 0));
    s.lights.pugFill.intensity = 8.5;
    s.lights.pugFill.color.set(0xfff0cc);
    renderer.renderer.info.reset();
    renderer.composer.render();
    finishEncode();
    s.lights.pugFill.intensity = 0;

    const heroHeadMeshes = [];
    for (const n of ["BouxR6_Head", "BouxR6_Face"]) { const m = spd.meshMap.get(n); if (m) heroHeadMeshes.push(m); }
    if (spd.hairObj) spd.hairObj.traverse((o) => { if (o.isMesh) heroHeadMeshes.push(o); });
    const pugHeadProbe = new THREE.Mesh(new THREE.SphereGeometry(0.27, 8, 6));
    pugHeadProbe.matrixAutoUpdate = false;
    pugHeadProbe.matrixWorld.makeTranslation(pugHeadW.x, pugHeadW.y, pugHeadW.z);
    const pugHead2d = projectMeshesTo2D([pugHeadProbe], cam, width, height);
    const handL2d = projectMeshesTo2D([spd.meshMap.get("BouxR6_HandL")], cam, width, height);
    const handR2d = projectMeshesTo2D([spd.meshMap.get("BouxR6_HandR")], cam, width, height);
    const heroHeadNdc = meshBoxNDC(heroHeadMeshes);
    const pugHeadNdc = meshBoxNDC([pugHeadProbe]);
    const handLNdc = meshBoxNDC([spd.meshMap.get("BouxR6_HandL")]);
    const handRNdc = meshBoxNDC([spd.meshMap.get("BouxR6_HandR")]);
    const blockers = rayConeBlockers(renderer, cam, [
      { label: "heroHead", point: faceCenterWorld(spd), ignoreChar: spd },
      { label: "pugHead", point: pugHeadW.clone(), ignoreObj: s.pug },
    ]);
    result = {
      panel: "pug",
      surfaceContactL: cL,
      surfaceContactR: cR,
      attached: s.grip.isAttached("pug"),
      camDist: +new THREE.Vector3(...camPos).distanceTo(spd.bones.Head.getWorldPosition(new THREE.Vector3())).toFixed(2),
      pugHeadWorldY: +pugHeadW.y.toFixed(2),
      fistsWorldY: +((hL.y + hR.y) * 0.5).toFixed(2),
      pugHeadBbox2d: pugHead2d,
      overlapPugHeadVsHandLPx: bboxOverlapArea(pugHead2d, handL2d),
      overlapPugHeadVsHandRPx: bboxOverlapArea(pugHead2d, handR2d),
      ndc: { heroHead: heroHeadNdc, pugHead: pugHeadNdc, handL: handLNdc, handR: handRNdc },
      ndcSafe:
        inSafeNDC(heroHeadNdc) && inSafeNDC(pugHeadNdc) && inSafeNDC(handLNdc) && inSafeNDC(handRNdc),
      blockers,
      blockersClear: blockers.length === 0,
    };
  } else if (panelKey === "kid") {
    renderer.renderAt(158);
    const st = renderer.shotStates[0];
    const s = st._v2;
    const spd = st.chars.get("speedster").el;
    const kid = st.chars.get("kid").el;
    const hL = spd.sockets.handL_socket.getWorldPosition(new THREE.Vector3());
    const kidBox = new THREE.Box3().setFromObject(kid.container);
    const contact = clampPointToBoxDist(hL, kidBox);
    const heroPos = spd.container.position;
    const yaw = spd.container.rotation.y;
    const fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const rightDir = new THREE.Vector3(-Math.cos(yaw), 0, Math.sin(yaw)); // character's anatomical right (-X at yaw=0)
    const camPos = [
      heroPos.x + fwd.x * 13.0 + rightDir.x * 1.15,
      heroPos.y + 5.38,
      heroPos.z + fwd.z * 13.0 + rightDir.z * 1.15,
    ];
    const look = [
      heroPos.x + fwd.x * 0.20 + rightDir.x * 0.72,
      heroPos.y + 5.20,
      heroPos.z + fwd.z * 0.20 + rightDir.z * 0.72,
    ];
    applyProofCam(camPos, look, 40, 0);
    // Back-side rim bias (preserves rich dark hair, no front washout)
    s.lights.macroFill.position.set(camPos[0] - fwd.x * 3.2, camPos[1] + 1.8, camPos[2] - fwd.z * 3.2);
    s.lights.macroFill.intensity = 4.5;
    s.lights.macroFill.color.set(0xdff4ff);
    renderer.renderer.info.reset();
    renderer.composer.render();
    finishEncode();

    const heroHeadMeshes = [];
    for (const n of ["BouxR6_Head", "BouxR6_Face"]) { const m = spd.meshMap.get(n); if (m) heroHeadMeshes.push(m); }
    if (spd.hairObj) spd.hairObj.traverse((o) => { if (o.isMesh) heroHeadMeshes.push(o); });
    const kidHeadMeshes = [];
    for (const n of ["BouxR6_Head", "BouxR6_Face"]) { const m = kid.meshMap.get(n); if (m) kidHeadMeshes.push(m); }
    if (kid.hairObj) kid.hairObj.traverse((o) => { if (o.isMesh) kidHeadMeshes.push(o); });
    const h2d = projectMeshesTo2D(heroHeadMeshes, cam, width, height);
    const k2d = projectMeshesTo2D(kidHeadMeshes, cam, width, height);
    const heroHeadNdc = meshBoxNDC(heroHeadMeshes);
    const kidHeadNdc = meshBoxNDC(kidHeadMeshes);
    const blockers = rayConeBlockers(renderer, cam, [
      { label: "heroHead", point: faceCenterWorld(spd), ignoreChar: spd },
      { label: "kidHead", point: faceCenterWorld(kid), ignoreChar: kid },
    ]);
    result = {
      panel: "kid",
      handLToKidSurface: contact,
      attached: s.grip.isAttached("kid"),
      heroHeadBbox2d: h2d,
      kidHeadBbox2d: k2d,
      overlapHeroKidHeadPx: bboxOverlapArea(h2d, k2d),
      ndc: { heroHead: heroHeadNdc, kidHead: kidHeadNdc },
      ndcSafe: inSafeNDC(heroHeadNdc) && inSafeNDC(kidHeadNdc),
      blockers,
      blockersClear: blockers.length === 0,
    };
  } else if (panelKey === "goblet") {
    renderer.renderAt(231);
    const st = renderer.shotStates[0];
    const s = st._v2;
    const spd = st.chars.get("speedster").el;
    const handR = spd.sockets.handR_socket.getWorldPosition(new THREE.Vector3());
    const wristR = spd.sockets.wristR_socket.getWorldPosition(new THREE.Vector3());
    const gBox = new THREE.Box3().setFromObject(s.dadMug);
    const surface = clampPointToBoxDist(handR, gBox);
    const gPos = s.dadMug.getWorldPosition(new THREE.Vector3());
    const rimWorld = new THREE.Vector3(0, 0.46 * 0.78, 0).applyMatrix4(s.dadMug.matrixWorld);
    const mid = gPos.clone().lerp(handR, 0.50).add(new THREE.Vector3(0.0, 0.08, 0.0));
    const camPos = [mid.x + 1.70, mid.y + 0.24, mid.z + 5.65];
    const look = [mid.x, mid.y + 0.02, mid.z];
    applyProofCam(camPos, look, 54, 0);
    s.lights.macroFill.position.set(camPos[0] - 0.4, camPos[1] + 0.5, camPos[2] - 1.4);
    s.lights.macroFill.intensity = 5.2;
    s.lights.macroFill.color.set(0xffe4b8);
    renderer.renderer.info.reset();
    renderer.composer.render();
    finishEncode();
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(s.dadMug.getWorldQuaternion(new THREE.Quaternion()));

    // Project hand, wrist/forearm, goblet center, rim to NDC
    const projPt = (v) => {
      const p = v.clone().project(cam);
      return { x: +p.x.toFixed(3), y: +p.y.toFixed(3), z: +p.z.toFixed(3) };
    };
    const gobletNdc = meshBoxNDC([s.dadMug]);
    const handMeshNdc = meshBoxNDC([spd.meshMap.get("BouxR6_HandR")]);
    const armMeshNdc = meshBoxNDC([spd.meshMap.get("BouxR6_ArmR")]);
    const handPt = projPt(handR);
    const wristPt = projPt(wristR);
    const gobletPt = projPt(gPos);
    const rimPt = projPt(rimWorld);
    const ptSafe = (p, lim = 0.85) => p.z < 1 && Math.abs(p.x) <= lim && Math.abs(p.y) <= lim;
    const blockers = rayConeBlockers(renderer, cam, [
      { label: "handR", point: handR.clone(), ignoreChar: spd },
      { label: "goblet", point: gPos.clone(), ignoreObj: s.dadMug },
    ]);
    result = {
      panel: "goblet",
      handToGobletSurface: surface,
      attached: s.grip.isAttached("dadMug"),
      gobletUprightY: +up.y.toFixed(3),
      dropletsCount: s.hallDroplets.filter((d) => d.group.visible).length,
      ndc: { gobletBox: gobletNdc, handMesh: handMeshNdc, armMesh: armMeshNdc, handPt, wristPt, gobletPt, rimPt },
      ndcSafe: ptSafe(handPt) && ptSafe(wristPt) && ptSafe(gobletPt) && ptSafe(rimPt) &&
        inSafeNDC(handMeshNdc) && inSafeNDC(gobletNdc) && inSafeNDC(armMeshNdc),
      blockers,
      blockersClear: blockers.length === 0,
    };
  } else if (panelKey === "chair") {
    renderer.renderAt(198);
    const st = renderer.shotStates[0];
    const s = st._v2;
    const spd = st.chars.get("speedster").el;
    const girl = st.chars.get("girl").el;
    const railLocal = s.chairContactLocal || [1.0, 0.0, 0.0];
    const handed = solveWorldContactPush({
      charObj: spd,
      socketName: "handR_socket",
      targetObj: s.chairGirl,
      targetContactLocal: railLocal,
    });
    const chairBox = new THREE.Box3().setFromObject(s.chairGirl);
    const surface = clampPointToBoxDist(handed.handWorld, chairBox);
    const camPos = [4.98, 5.16, 5.90];
    const look = [4.22, 4.68, -1.95];
    applyProofCam(camPos, look, 35, -6);
    s.lights.macroFill.position.set(camPos[0] + 0.6, camPos[1] + 0.8, camPos[2] - 2.0);
    s.lights.macroFill.intensity = 7;
    s.lights.macroFill.color.set(0xe2f4ff);
    renderer.renderer.info.reset();
    renderer.composer.render();
    finishEncode();

    const projPt = (v) => {
      const p = v.clone().project(cam);
      return { x: +p.x.toFixed(3), y: +p.y.toFixed(3), z: +p.z.toFixed(3) };
    };
    const handPt = projPt(handed.handWorld);
    const contactPt = projPt(handed.targetWorld);
    const speedsterHead = [];
    for (const n of ["BouxR6_Head", "BouxR6_Face"]) { const m = spd.meshMap.get(n); if (m) speedsterHead.push(m); }
    if (spd.hairObj) spd.hairObj.traverse((o) => { if (o.isMesh) speedsterHead.push(o); });
    const girlHead = [];
    for (const n of ["BouxR6_Head", "BouxR6_Face"]) { const m = girl.meshMap.get(n); if (m) girlHead.push(m); }
    if (girl.hairObj) girl.hairObj.traverse((o) => { if (o.isMesh) girlHead.push(o); });
    const spdHeadNdc = meshBoxNDC(speedsterHead);
    const girlHeadNdc = meshBoxNDC(girlHead);
    const handMeshNdc = meshBoxNDC([spd.meshMap.get("BouxR6_HandR")]);
    const chairNdc = meshBoxNDC([s.chairGirl]);
    const ptSafe = (p, lim = 0.85) => p.z < 1 && Math.abs(p.x) <= lim && Math.abs(p.y) <= lim;
    const blockers = rayConeBlockers(renderer, cam, [
      { label: "handContact", point: handed.handWorld.clone(), ignoreChar: spd, ignoreObj: s.chairGirl },
      { label: "speedsterHead", point: faceCenterWorld(spd), ignoreChar: spd },
      { label: "girlHead", point: faceCenterWorld(girl), ignoreChar: girl },
    ]);
    result = {
      panel: "chair",
      targetRailLocal: railLocal.map((v) => +Number(v).toFixed(3)),
      solveWorldContactPushDist: +handed.dist.toFixed(3),
      surfaceContact: surface,
      handWorld: handed.handWorld.toArray().map((v) => +v.toFixed(2)),
      chairWorld: handed.targetWorld.toArray().map((v) => +v.toFixed(2)),
      pushNormal: handed.pushNormal.toArray().map((v) => +v.toFixed(2)),
      ndc: { handPt, contactPt, speedsterHead: spdHeadNdc, girlHead: girlHeadNdc, handMesh: handMeshNdc, chair: chairNdc },
      ndcSafe: ptSafe(handPt) && ptSafe(contactPt) &&
        inSafeNDC(spdHeadNdc) && inSafeNDC(girlHeadNdc) && inSafeNDC(handMeshNdc) && inSafeNDC(chairNdc),
      blockers,
      blockersClear: blockers.length === 0,
    };
  }

  renderer.setSize(prevW, prevH);
  renderer.useOrbit = prevOrbit;
  renderer.freezeCamera = prevFreeze;
  return { meta: result, dataUrl };
}
