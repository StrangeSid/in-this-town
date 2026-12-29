// Chibi v3 — True Smooth Articulated Vinyl-Chibi Character System (N.SEKAI x Reborn Gray)
// 6 distinct cast archetypes:
//   hero (Kai / Speedster ~3.33 heads), dad (~3.56 heads), grandma (~3.30 heads),
//   girl (~3.30 heads), kid (~2.75 heads), pug (smooth vinyl pug ~0.86 tall)
//
// Non-blocky sculpted geometry:
//   - RoundedBoxGeometry (subdivided + merged smooth normals) + vertex-sculpted heads
//   - Flush curved front face patch mapped seamlessly to 512x512 chibi_faces.mjs CanvasTexture
//   - Sculpted 3D rounded nose + side ears + slim tapered neck
//   - Smooth elliptical lofted torsos + layered 3D clothing + 6-segment flowing scarf
//   - R15-style articulated limbs with elbow/knee spheres, thumb-mitten hands, sculpted sneakers/boots
//   - Multi-layer 3D hair strands via createHairLock() with satin-matte MeshPhysicalMaterial sheen
//   - Independent eye-dart + head/neck/chest lookAtWorld(), secondary scarf & side-lock physics
//   - Glowing 3D cyan wrist bracelet with physical PointLight anchor (NO gray visor across brows!)

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { createAnimeFace, FACE_EXPRESSIONS, EYE_PALETTES } from "./chibi_faces.mjs";

export { FACE_EXPRESSIONS, EYE_PALETTES };

export const CHIBI_SHEET_BG_TOP = "#121A2B";
export const CHIBI_SHEET_BG_BOT = "#23304A";

const DEG = Math.PI / 180;

// ---------------------------------------------------------------------------
// Cast Metadata (Documented heights & head ratios)
// ---------------------------------------------------------------------------
export const ARCHETYPES_V3 = {
  hero: {
    label: "Kai (Hero / Speedster)",
    height: 2.00,
    headHeight: 0.60,
    headRatio: 3.33,
    skin: "#F5C7A8",
    eyePalette: "cyan_sapphire",
    hairColor: "#1C2640",
    hairSheen: "#6CC8FF",
    faceStyle: "hero",
  },
  dad: {
    label: "Dad",
    height: 2.16,
    headHeight: 0.606,
    headRatio: 3.56,
    skin: "#E9B895",
    eyePalette: "hazel_brown",
    hairColor: "#3A2318",
    hairSheen: "#9B6A4B",
    faceStyle: "dad",
  },
  grandma: {
    label: "Grandma",
    height: 1.90,
    headHeight: 0.576,
    headRatio: 3.30,
    skin: "#F2C5A9",
    eyePalette: "emerald_mint",
    hairColor: "#D8DEE8",
    hairSheen: "#FFFFFF",
    faceStyle: "grandma",
  },
  girl: {
    label: "Sister",
    height: 1.86,
    headHeight: 0.564,
    headRatio: 3.30,
    skin: "#F7CEB4",
    eyePalette: "soft_amethyst",
    hairColor: "#684888",
    hairSheen: "#CBB0F5",
    faceStyle: "girl",
  },
  kid: {
    label: "Little Kid",
    height: 1.52,
    headHeight: 0.553,
    headRatio: 2.75,
    skin: "#F5C29E",
    eyePalette: "warm_amber",
    hairColor: "#9E4420",
    hairSheen: "#F0A462",
    faceStyle: "kid",
  },
  pug: {
    label: "Vinyl Pug",
    height: 0.86,
    headHeight: 0.31,
    headRatio: 2.77,
    skin: "#EBD1A0",
    eyePalette: "espresso_warm",
    hairColor: "#4A3F3B",
    hairSheen: "#8A7B73",
    faceStyle: "pug",
  },
};

export const CHIBI_META = Object.fromEntries(
  Object.entries(ARCHETYPES_V3).map(([k, v]) => [
    k,
    {
      archetype: k,
      label: v.label,
      height: v.height,
      headHeight: v.headHeight,
      headRatio: v.headRatio,
    },
  ])
);

// ---------------------------------------------------------------------------
// Prebuilt Dynamic Pose Presets
// Conventions (Three.js right-handed, character faces +Z, +X = char left, +Y = up):
//   - Joint rotations in DEGREES [rx, ry, rz].
//   - Hanging limbs extend toward -Y; NEGATIVE rx swings limb FORWARD (+Z), POSITIVE rx swings BACK (-Z).
//   - Head/spine/chest facing +Z: POSITIVE ry turns nose toward +X, NEGATIVE rx pitches face UP (+Y), POSITIVE rx pitches DOWN (-Y).
//   - UpperArm rest defaults carry slight outward Z hang (+18 deg L, -18 deg R) so specifying [0,0,0] still clears torso.
// ---------------------------------------------------------------------------
export const CHIBI_POSES = {
  relaxed: {
    pelvisRotDeg: [0, -10, 3],
    spineRotDeg: [1, -6, -2],
    chestRotDeg: [-1, -8, -1],
    neckRotDeg: [0, 6, 2],
    headRotDeg: [2, 14, -4],
    upperArmL: [6, 8, -4],
    forearmL: [-18, 0, 8],
    handL: [4, 0, 0],
    upperArmR: [-10, -12, -2],
    forearmR: [-26, 0, -6],
    handR: [0, 0, 0],
    thighL: [-4, -4, 4],
    calfL: [6, 0, 0],
    footL: [-2, -10, 0],
    thighR: [5, 4, -4],
    calfR: [4, 0, 0],
    footR: [-4, 6, 0],
    expr: "warm_smile",
    lookX: 0.25,
    lookY: -0.05,
    blush: 0.42,
  },

  sprint_lean: {
    pelvisOffset: [0, -0.05, 0],
    pelvisRotDeg: [10, 0, 0],
    spineRotDeg: [10, -6, 0],
    chestRotDeg: [8, -10, 0],
    neckRotDeg: [-8, 6, 0],
    headRotDeg: [-14, 10, 0],
    upperArmL: [-58, 8, -10],
    forearmL: [-78, 0, 0],
    handL: [-10, 0, 0],
    upperArmR: [42, -8, -6],
    forearmR: [-52, 0, 0],
    handR: [8, 0, 0],
    thighL: [-68, 0, 2],
    calfL: [74, 0, 0],
    footL: [-14, 0, 0],
    thighR: [38, 0, -2],
    calfR: [52, 0, 0],
    footR: [24, 0, 0],
    expr: "focus_narrow",
    lookX: 0.1,
    lookY: 0.0,
    scarfVel: [0.2, 0.6, 4.8],
    time: 1.35,
  },

  dash_side: {
    pelvisOffset: [0, -0.08, 0],
    pelvisRotDeg: [16, -12, 0],
    spineRotDeg: [12, -8, 0],
    chestRotDeg: [10, -8, -3],
    neckRotDeg: [-10, 10, 0],
    headRotDeg: [-18, 16, 2],
    upperArmL: [-82, 12, -6],
    forearmL: [-46, 0, 0],
    handL: [-12, 0, 0],
    upperArmR: [66, -6, -8],
    forearmR: [-64, 0, 0],
    handR: [0, 0, 0],
    thighL: [-78, 0, 4],
    calfL: [86, 0, 0],
    footL: [-10, 0, 0],
    thighR: [48, 0, -2],
    calfR: [64, 0, 0],
    footR: [34, 0, 0],
    expr: "alert",
    lookX: -0.2,
    lookY: -0.08,
    scarfVel: [0.1, 0.9, 5.6],
    time: 1.48,
  },

  crouch_scoop: {
    pelvisOffset: [0, -0.34, -0.04],
    pelvisRotDeg: [16, 0, 0],
    spineRotDeg: [12, -4, 0],
    chestRotDeg: [10, -6, 0],
    neckRotDeg: [6, 4, 0],
    headRotDeg: [18, 8, -4],
    upperArmL: [-44, 14, -18],
    forearmL: [-52, 0, 8],
    handL: [-8, 0, 0],
    upperArmR: [-68, -12, 8],
    forearmR: [-36, 0, -4],
    handR: [12, 0, 0],
    thighL: [-84, 6, 14],
    calfL: [106, 0, 0],
    footL: [-26, 0, 0],
    thighR: [-68, -4, -12],
    calfR: [98, 0, 0],
    footR: [-28, 0, 0],
    expr: "warm_smile",
    lookX: -0.1,
    lookY: 0.45,
    blush: 0.5,
    scarfVel: [0, 0.5, -0.8],
    time: 0.75,
  },

  shield_carry: {
    pelvisOffset: [0, -0.12, 0],
    pelvisRotDeg: [10, 8, 0],
    spineRotDeg: [8, 6, 0],
    chestRotDeg: [6, 10, 0],
    neckRotDeg: [-6, -8, 0],
    headRotDeg: [-10, -22, 4],
    upperArmL: [-68, 24, -18],
    forearmL: [-72, 0, 18],
    handL: [0, 0, 12],
    upperArmR: [-72, -24, 18],
    forearmR: [-76, 0, -18],
    handR: [0, 0, -12],
    thighL: [-38, 4, 8],
    calfL: [54, 0, 0],
    footL: [-14, 0, 0],
    thighR: [16, -4, -6],
    calfR: [26, 0, 0],
    footR: [10, 0, 0],
    expr: "alert",
    lookX: -0.35,
    lookY: -0.05,
    scarfVel: [-1.2, 0.2, 1.2],
    time: 0.9,
  },

  reach_catch: {
    pelvisOffset: [0, -0.08, 0.06],
    pelvisRotDeg: [12, -10, -3],
    spineRotDeg: [10, -8, -2],
    chestRotDeg: [8, -12, -2],
    neckRotDeg: [-8, 6, 0],
    headRotDeg: [-14, 12, 2],
    upperArmL: [42, 12, -14],
    forearmL: [-28, 0, 6],
    handL: [0, 0, 0],
    upperArmR: [-116, -10, 16],
    forearmR: [-26, 0, -4],
    handR: [-14, 0, 0],
    thighL: [-54, 4, 6],
    calfL: [62, 0, 0],
    footL: [-12, 0, 0],
    thighR: [32, -4, -4],
    calfR: [34, 0, 0],
    footR: [16, 0, 0],
    expr: "focus_narrow",
    lookX: 0.2,
    lookY: -0.52,
    scarfVel: [-0.6, 0.9, -2.2],
    time: 1.18,
  },

  hero_turn_back: {
    pelvisRotDeg: [0, 8, 0],
    spineRotDeg: [-2, 16, 0],
    chestRotDeg: [-3, 22, 0],
    neckRotDeg: [0, 20, 0],
    headRotDeg: [2, 26, -5],
    upperArmL: [8, 10, -4],
    forearmL: [-22, 0, 8],
    handL: [0, 0, 0],
    upperArmR: [-14, -8, -6],
    forearmR: [-34, 0, -8],
    handR: [0, 0, 0],
    thighL: [-6, 0, 4],
    calfL: [8, 0, 0],
    footL: [-2, 0, 0],
    thighR: [8, 0, -4],
    calfR: [6, 0, 0],
    footR: [-4, 0, 0],
    expr: "smirk",
    lookX: -0.12,
    lookY: 0.0,
    blush: 0.38,
    scarfVel: [0.8, 0.4, 1.4],
    time: 1.05,
  },

  laugh_warm: {
    pelvisOffset: [0, -0.01, 0],
    pelvisRotDeg: [-2, -8, 2],
    spineRotDeg: [-4, -4, -2],
    chestRotDeg: [-5, -6, -1],
    neckRotDeg: [-4, 6, 2],
    headRotDeg: [-8, 12, -5],
    upperArmL: [-24, 18, -18],
    forearmL: [-72, 0, 22],
    handL: [-10, 0, 10],
    upperArmR: [-16, -12, -8],
    forearmR: [-56, 0, -10],
    handR: [-8, 0, 0],
    thighL: [-4, -4, 4],
    calfL: [6, 0, 0],
    footL: [-2, -8, 0],
    thighR: [4, 4, -4],
    calfR: [4, 0, 0],
    footR: [-4, 4, 0],
    expr: "happy_closed",
    lookX: 0.1,
    lookY: -0.08,
    blush: 0.68,
    scarfVel: [0.4, 0.3, -0.6],
    time: 0.6,
  },
};

// ---------------------------------------------------------------------------
// Geometry Helpers — Smooth Loft, Hair Locks, Merrowed RoundedBox
// ---------------------------------------------------------------------------
function srgb(hex) {
  return new THREE.Color(hex);
}

/**
 * Merge vertices + smooth vertex sculpt for RoundedBoxGeometry.
 */
function makeSculptedHeadGeometry(width, height, depth, segments = 5, radius = 0.23, sculptFn = null) {
  let geo = new RoundedBoxGeometry(width, height, depth, segments, radius);
  geo.deleteAttribute("normal");
  geo.deleteAttribute("uv");
  geo = mergeVertices(geo, 1e-4);
  const pos = geo.attributes.position;
  const halfH = height * 0.5;
  const halfW = width * 0.5;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const yn = y / halfH; // -1..+1
    const xn = x / halfW;

    // Gentle chibi cheek fillness (lower mid face slightly fuller)
    const cheekBand = Math.exp(-Math.pow((yn + 0.32) / 0.36, 2));
    x *= 1.0 + 0.055 * cheekBand;
    z *= 1.0 + 0.03 * cheekBand * Math.max(0, z / (depth * 0.5));

    // Slightly narrower soft chin at very bottom
    if (yn < -0.42) {
      const ct = Math.min(1, (-0.42 - yn) / 0.58);
      const pinch = 1.0 - 0.13 * ct * ct;
      x *= pinch;
      z *= pinch * 0.94;
    }

    // Slight gentle crown dome
    if (yn > 0.35) {
      const dt = (yn - 0.35) / 0.65;
      y += 0.022 * height * dt * dt;
      const roundTop = 1.0 - 0.06 * dt * dt;
      x *= roundTop;
      z *= roundTop;
    }

    // Slight back skull fullness / flat face plane softening
    if (sculptFn) {
      const out = sculptFn(x, y, z, xn, yn);
      if (out) {
        x = out[0];
        y = out[1];
        z = out[2];
      }
    }
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Smooth elliptical lofted geometry along Y levels.
 * levels: [{ y, rx, rz, xOff?, zOff?, zFrontScale?, zBackScale? }, ...] sorted bottom -> top
 * Automatically caps top and bottom with rounded dome rings so zero sharp seams.
 */
function createLoftGeometry(levels, radialSegs = 24) {
  const rings = [];
  // Build rounded end caps from first & last levels
  const first = levels[0];
  const last = levels[levels.length - 1];
  const capDepthBot = Math.min((first.rx + first.rz) * 0.22, 0.045);
  const capDepthTop = Math.min((last.rx + last.rz) * 0.22, 0.045);

  // Bottom cap rings
  const botCapRings = [
    { ...first, y: first.y - capDepthBot * 0.78, rx: first.rx * 0.72, rz: first.rz * 0.72 },
    { ...first, y: first.y - capDepthBot * 0.40, rx: first.rx * 0.93, rz: first.rz * 0.93 },
  ];
  const topCapRings = [
    { ...last, y: last.y + capDepthTop * 0.40, rx: last.rx * 0.93, rz: last.rz * 0.93 },
    { ...last, y: last.y + capDepthTop * 0.78, rx: last.rx * 0.72, rz: last.rz * 0.72 },
  ];

  rings.push(...botCapRings, ...levels, ...topCapRings);

  const cols = radialSegs + 1;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let r = 0; r < rings.length; r++) {
    const lv = rings[r];
    const xOff = lv.xOff || 0;
    const zOff = lv.zOff || 0;
    const v = r / (rings.length - 1);
    for (let c = 0; c < cols; c++) {
      const u = c / radialSegs;
      const theta = u * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      const rx = lv.rx;
      const rz = sinT >= 0 ? lv.rz * (lv.zFrontScale ?? 1.0) : lv.rz * (lv.zBackScale ?? 1.0);
      positions.push(xOff + rx * sinT, lv.y, zOff + rz * cosT);
      uvs.push(u, v);
    }
  }

  for (let r = 0; r < rings.length - 1; r++) {
    for (let c = 0; c < radialSegs; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d = (r + 1) * cols + c;
      const e = d + 1;
      // Outward winding: as r increases (y up) and c increases (theta CCW from +Z to +X -> clockwise viewed from top)
      indices.push(a, b, d);
      indices.push(b, e, d);
    }
  }

  // Bottom & top center vertex caps
  const botCenterIdx = positions.length / 3;
  const botLv = levels[0];
  positions.push(botLv.xOff || 0, botLv.y - capDepthBot, botLv.zOff || 0);
  uvs.push(0.5, 0);
  for (let c = 0; c < radialSegs; c++) {
    indices.push(botCenterIdx, c, c + 1);
  }

  const topCenterIdx = positions.length / 3;
  const topLv = levels[levels.length - 1];
  positions.push(topLv.xOff || 0, topLv.y + capDepthTop, topLv.zOff || 0);
  uvs.push(0.5, 1);
  const topRowStart = (rings.length - 1) * cols;
  for (let c = 0; c < radialSegs; c++) {
    indices.push(topCenterIdx, topRowStart + c + 1, topRowStart + c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sample an array of scalar values smoothly along t in [0..1].
 */
function sampleProfile(arr, t) {
  if (!Array.isArray(arr)) return arr;
  if (arr.length === 1) return arr[0];
  const f = Math.max(0, Math.min(1, t)) * (arr.length - 1);
  const i0 = Math.floor(f);
  const i1 = Math.min(arr.length - 1, i0 + 1);
  const frac = f - i0;
  // smoothstep interpolation
  const s = frac * frac * (3 - 2 * frac);
  return arr[i0] + (arr[i1] - arr[i0]) * s;
}

/**
 * Sculpted 3D curved hair ribbon/blade helper.
 * Builds smooth lofted 3D strands with rounded ridge cross-section (zero razor-flat planes!).
 * @param {Array<[number,number,number]|THREE.Vector3>} pts Control points along strand spine
 * @param {number[]|number} widthProfile Width at sample points (or scalar)
 * @param {number[]|number} thickness Rounded ridge thickness/depth
 * @param {THREE.Material} mat Material
 * @param {object} [opts] { segments=14, radialSegs=8, facingNormal=[0,0,1], tipSharpness=0.15 }
 */
export function createHairLock(pts, widthProfile, thickness, mat, opts = {}) {
  const controlPts = pts.map((p) => (p.isVector3 ? p.clone() : new THREE.Vector3(p[0], p[1], p[2])));
  const curve = new THREE.CatmullRomCurve3(controlPts, false, "centripetal", 0.45);
  const segs = opts.segments ?? 14;
  const radialSegs = opts.radialSegs ?? 8;
  const baseFacing = (opts.facingNormal
    ? (opts.facingNormal.isVector3 ? opts.facingNormal.clone() : new THREE.Vector3(...opts.facingNormal))
    : new THREE.Vector3(0, 0, 1)
  ).normalize();

  const positions = [];
  const uvs = [];
  const indices = [];
  const tangent = new THREE.Vector3();
  const normalVec = new THREE.Vector3();
  const binormal = new THREE.Vector3();
  const pt = new THREE.Vector3();
  const upFallback = new THREE.Vector3(0, 1, 0);
  const prevBinormal = new THREE.Vector3();
  let hasPrev = false;

  for (let s = 0; s <= segs; s++) {
    const t = s / segs;
    curve.getPointAt(t, pt);
    curve.getTangentAt(t, tangent).normalize();

    // Transport frame keeping facingNormal aligned with thickness axis
    normalVec.copy(baseFacing).addScaledVector(tangent, -baseFacing.dot(tangent));
    if (normalVec.lengthSq() < 1e-4) {
      normalVec.copy(upFallback).addScaledVector(tangent, -upFallback.dot(tangent));
    }
    normalVec.normalize();
    binormal.crossVectors(tangent, normalVec).normalize();

    // Keep continuous orientation (no flip)
    if (hasPrev && binormal.dot(prevBinormal) < 0) {
      binormal.negate();
      normalVec.negate();
    }
    prevBinormal.copy(binormal);
    hasPrev = true;

    const w = Math.max(0.002, sampleProfile(widthProfile, t));
    const th = Math.max(0.002, sampleProfile(thickness, t));
    const hw = w * 0.5;
    const hz = th * 0.5;

    for (let r = 0; r < radialSegs; r++) {
      const a = (r / radialSegs) * Math.PI * 2;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      // Rounded sculpted ridge cross-section (slightly fuller ridge, smooth edges)
      const bx = cosA * hw;
      const nz = Math.sign(sinA) * Math.pow(Math.abs(sinA), 0.86) * hz;
      const px = pt.x + binormal.x * bx + normalVec.x * nz;
      const py = pt.y + binormal.y * bx + normalVec.y * nz;
      const pz = pt.z + binormal.z * bx + normalVec.z * nz;
      positions.push(px, py, pz);
      uvs.push(r / radialSegs, t);
    }
  }

  for (let s = 0; s < segs; s++) {
    for (let r = 0; r < radialSegs; r++) {
      const rn = (r + 1) % radialSegs;
      const a = s * radialSegs + r;
      const b = s * radialSegs + rn;
      const c = (s + 1) * radialSegs + r;
      const d = (s + 1) * radialSegs + rn;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  // Rounded tip & root cap vertices
  const tipPt = controlPts[controlPts.length - 1];
  const tipIdx = positions.length / 3;
  positions.push(tipPt.x, tipPt.y, tipPt.z);
  uvs.push(0.5, 1);
  const lastRow = segs * radialSegs;
  for (let r = 0; r < radialSegs; r++) {
    const rn = (r + 1) % radialSegs;
    indices.push(lastRow + r, tipIdx, lastRow + rn);
  }

  const rootPt = controlPts[0];
  const rootIdx = positions.length / 3;
  positions.push(rootPt.x, rootPt.y, rootPt.z);
  uvs.push(0.5, 0);
  for (let r = 0; r < radialSegs; r++) {
    const rn = (r + 1) % radialSegs;
    indices.push(rn, rootIdx, r);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Smooth tapered capsule/limb segment along -Y (pivot at origin top).
 */
function createLimbGeometry(length, rTop, rBot, radialSegs = 18) {
  const levels = [];
  const steps = 6;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps; // 0 bottom (-length) -> 1 top (0)
    const y = -length * (1 - t);
    // Slight natural organic curve swell in middle
    const swell = 1.0 + 0.07 * Math.sin(t * Math.PI);
    const r = (rBot + (rTop - rBot) * t) * swell;
    levels.push({ y, rx: r, rz: r * 0.94 });
  }
  return createLoftGeometry(levels, radialSegs);
}

/**
 * Sculpted rounded shoe/sneaker/boot with rounded toe box + thick sole rim.
 * Local origin at ankle joint; sole bottom sits at y = -ankleHeight.
 */
function createShoeBuilder(mats, style = "sneaker", scale = 1.0) {
  const g = new THREE.Group();
  g.name = "SculptedShoe";
  const s = scale;

  const upperMat = style === "oxford" ? mats.oxford : style === "maryjane" ? mats.maryjane : mats.sneakerUpper;
  const soleMat = style === "oxford" ? mats.soleDark : style === "maryjane" ? mats.soleDark : mats.sneakerSole;
  const accentMat = style === "oxford" ? mats.goldAccent : style === "maryjane" ? mats.maryjaneStrap : mats.sneakerAccent;

  // Upper shoe body: heel -> rounded instep -> rounded plump toe box
  // Z runs -0.075 (heel) to +0.175 (toe), Y runs from -0.092 (sole top) to +0.032 (ankle collar)
  const upperGeo = createLoftGeometry(
    [
      { y: -0.088 * s, rx: 0.056 * s, rz: 0.105 * s, zOff: 0.048 * s, zFrontScale: 1.08, zBackScale: 0.85 },
      { y: -0.052 * s, rx: 0.062 * s, rz: 0.112 * s, zOff: 0.052 * s, zFrontScale: 1.15, zBackScale: 0.86 },
      { y: -0.014 * s, rx: 0.056 * s, rz: 0.092 * s, zOff: 0.032 * s, zFrontScale: 1.12, zBackScale: 0.82 },
      { y: 0.022 * s, rx: 0.046 * s, rz: 0.058 * s, zOff: 0.002 * s, zFrontScale: 1.0, zBackScale: 0.88 },
      { y: 0.042 * s, rx: 0.044 * s, rz: 0.048 * s, zOff: -0.004 * s },
    ],
    20
  );
  const upper = new THREE.Mesh(upperGeo, upperMat);
  upper.castShadow = true;
  upper.receiveShadow = true;
  g.add(upper);

  // Thick rounded sole plate with toe bumper (bottom sits cleanly at y = -0.125*s for hero)
  const soleGeo = createLoftGeometry(
    [
      { y: -0.125 * s, rx: 0.059 * s, rz: 0.114 * s, zOff: 0.053 * s, zFrontScale: 1.12, zBackScale: 0.86 },
      { y: -0.102 * s, rx: 0.067 * s, rz: 0.120 * s, zOff: 0.054 * s, zFrontScale: 1.14, zBackScale: 0.88 },
      { y: -0.082 * s, rx: 0.064 * s, rz: 0.115 * s, zOff: 0.051 * s, zFrontScale: 1.12, zBackScale: 0.86 },
    ],
    20
  );
  const sole = new THREE.Mesh(soleGeo, soleMat);
  sole.castShadow = true;
  sole.receiveShadow = true;
  g.add(sole);

  if (style === "sneaker") {
    // Cyan speed stripe on outer side & toe cap accent
    const stripe = new THREE.Mesh(
      new RoundedBoxGeometry(0.014, 0.032, 0.105, 2, 0.006),
      accentMat
    );
    stripe.position.set(0.056 * s, -0.038 * s, 0.048 * s);
    stripe.rotation.z = -0.18;
    stripe.rotation.x = 0.24;
    g.add(stripe);

    const stripeInner = stripe.clone();
    stripeInner.position.x = -0.056 * s;
    stripeInner.rotation.y = Math.PI;
    g.add(stripeInner);

    // Rounded toe bumper accent
    const toeCap = new THREE.Mesh(
      new RoundedBoxGeometry(0.068 * s, 0.036 * s, 0.045 * s, 2, 0.014 * s),
      accentMat
    );
    toeCap.position.set(0, -0.068 * s, 0.155 * s);
    toeCap.castShadow = true;
    g.add(toeCap);

    // Padded tongue collar
    const tongue = new THREE.Mesh(
      new RoundedBoxGeometry(0.054 * s, 0.042 * s, 0.034 * s, 2, 0.012 * s),
      mats.sneakerAccent
    );
    tongue.position.set(0, 0.018 * s, 0.036 * s);
    tongue.rotation.x = -0.25;
    g.add(tongue);
  } else if (style === "maryjane") {
    // Rounded instep strap + tiny gold buckle
    const strap = new THREE.Mesh(
      new THREE.TorusGeometry(0.052 * s, 0.009 * s, 8, 18, Math.PI),
      accentMat
    );
    strap.position.set(0, -0.018 * s, 0.038 * s);
    strap.rotation.set(Math.PI * 0.5, 0, 0);
    strap.scale.set(1.0, 1.35, 0.9);
    g.add(strap);

    const buckle = new THREE.Mesh(new THREE.SphereGeometry(0.012 * s, 10, 8), mats.goldAccent);
    buckle.position.set(0.054 * s, -0.014 * s, 0.048 * s);
    g.add(buckle);
  } else if (style === "oxford") {
    // Sleek heel block + subtle gold lace/stitch bar
    const laceBar = new THREE.Mesh(
      new RoundedBoxGeometry(0.048 * s, 0.014 * s, 0.055 * s, 2, 0.006 * s),
      accentMat
    );
    laceBar.position.set(0, 0.025 * s, 0.055 * s);
    laceBar.rotation.x = 0.52;
    g.add(laceBar);

    const heel = new THREE.Mesh(
      new RoundedBoxGeometry(0.088 * s, 0.036 * s, 0.062 * s, 2, 0.012 * s),
      soleMat
    );
    heel.position.set(0, -0.107 * s, -0.028 * s);
    g.add(heel);
  }

  return g;
}

// ---------------------------------------------------------------------------
// Scene Material Factory (Satin-Matte Vinyl + Sheen Hair + PBR Cloth/Metal)
// ---------------------------------------------------------------------------
function makeMaterials(arch, customColors = {}) {
  const skinCol = customColors.skin || ARCHETYPES_V3[arch].skin;
  const hairCol = customColors.hair || ARCHETYPES_V3[arch].hairColor;
  const hairSheenCol = customColors.hairSheen || ARCHETYPES_V3[arch].hairSheen;

  const vinylSkin = new THREE.MeshPhysicalMaterial({
    color: srgb(skinCol),
    roughness: 0.56,
    metalness: 0.0,
    clearcoat: 0.16,
    clearcoatRoughness: 0.48,
    sheen: 0.22,
    sheenRoughness: 0.65,
    sheenColor: srgb("#FFE5D2"),
    envMapIntensity: 0.42,
  });

  const hairMat = new THREE.MeshPhysicalMaterial({
    color: srgb(hairCol),
    roughness: 0.42,
    metalness: 0.02,
    sheen: 0.45,
    sheenRoughness: 0.55,
    sheenColor: srgb(hairSheenCol),
    clearcoat: 0.14,
    clearcoatRoughness: 0.44,
    envMapIntensity: 0.62,
  });

  const hairHighlightMat = new THREE.MeshPhysicalMaterial({
    color: srgb(hairSheenCol).lerp(srgb(hairCol), 0.56),
    roughness: 0.40,
    metalness: 0.02,
    sheen: 0.5,
    sheenRoughness: 0.52,
    sheenColor: srgb(hairSheenCol),
    clearcoat: 0.16,
    clearcoatRoughness: 0.42,
    envMapIntensity: 0.68,
  });

  const clothBase = (colorHex, rough = 0.78, sheen = 0.28) =>
    new THREE.MeshPhysicalMaterial({
      color: srgb(colorHex),
      roughness: rough,
      metalness: 0.0,
      sheen,
      sheenRoughness: 0.72,
      sheenColor: srgb("#FFFFFF").lerp(srgb(colorHex), 0.45),
      envMapIntensity: 0.32,
    });

  const metalMat = (colorHex, rough = 0.24, metal = 0.88) =>
    new THREE.MeshPhysicalMaterial({
      color: srgb(colorHex),
      roughness: rough,
      metalness: metal,
      clearcoat: 0.3,
      clearcoatRoughness: 0.25,
      envMapIntensity: 0.95,
    });

  return {
    skin: vinylSkin,
    earInner: new THREE.MeshStandardMaterial({
      color: srgb(skinCol).lerp(srgb("#D98A76"), 0.36),
      roughness: 0.65,
      envMapIntensity: 0.3,
    }),
    hair: hairMat,
    hairHighlight: hairHighlightMat,
    // Hero tech jacket / under-shirt / scarf / bracelet
    jacketNavy: clothBase("#26344C", 0.64, 0.22),
    jacketTrim: new THREE.MeshStandardMaterial({
      color: srgb("#3CE2FF"),
      emissive: srgb("#25C8FF"),
      emissiveIntensity: 0.55,
      roughness: 0.35,
      metalness: 0.1,
    }),
    underShirt: clothBase("#163B46", 0.74, 0.26),
    emblemCyan: new THREE.MeshStandardMaterial({
      color: srgb("#A8F6FF"),
      emissive: srgb("#38D8FF"),
      emissiveIntensity: 0.65,
      roughness: 0.28,
      metalness: 0.35,
    }),
    joggerDark: clothBase("#182236", 0.78, 0.22),
    beltDark: new THREE.MeshStandardMaterial({ color: srgb("#121724"), roughness: 0.45, metalness: 0.35 }),
    gunmetal: metalMat("#3B475E", 0.26, 0.88),
    goldAccent: metalMat("#E4BC58", 0.2, 0.94),
    scarfCyan: clothBase("#2EA8FF", 0.62, 0.34),
    scarfWhite: clothBase("#DDF7FF", 0.58, 0.35),
    sneakerUpper: new THREE.MeshPhysicalMaterial({
      color: srgb("#F4F7FC"),
      roughness: 0.36,
      metalness: 0.02,
      clearcoat: 0.32,
      clearcoatRoughness: 0.3,
      envMapIntensity: 0.55,
    }),
    sneakerAccent: clothBase("#38D6FF", 0.48, 0.3),
    sneakerSole: new THREE.MeshStandardMaterial({ color: srgb("#D7DFEB"), roughness: 0.58 }),
    soleDark: new THREE.MeshStandardMaterial({ color: srgb("#1C2130"), roughness: 0.62 }),
    // Dad outfit
    dadShirt: clothBase("#EFE6D4", 0.76, 0.26),
    dadVest: clothBase("#39445E", 0.72, 0.28),
    dadTie: clothBase("#7E2B3B", 0.68, 0.32),
    dadSlacks: clothBase("#242B3C", 0.78, 0.22),
    dadGlassesFrame: metalMat("#D8B462", 0.22, 0.94),
    dadGlassesLens: new THREE.MeshPhysicalMaterial({
      color: srgb("#CFE8FF"),
      roughness: 0.08,
      metalness: 0.05,
      transparent: true,
      opacity: 0.22,
      clearcoat: 1.0,
      depthWrite: false,
    }),
    oxford: new THREE.MeshPhysicalMaterial({
      color: srgb("#5E3D2B"),
      roughness: 0.34,
      metalness: 0.05,
      clearcoat: 0.45,
      clearcoatRoughness: 0.28,
      envMapIntensity: 0.58,
    }),
    // Grandma outfit
    grandmaCardigan: clothBase("#822E4A", 0.86, 0.44),
    grandmaShawl: clothBase("#C56B82", 0.88, 0.48),
    grandmaSkirt: clothBase("#EDE3D2", 0.80, 0.30),
    woodPin: new THREE.MeshStandardMaterial({ color: srgb("#9D663B"), roughness: 0.55, metalness: 0.04 }),
    // Girl outfit
    girlCardigan: clothBase("#F3EAD8", 0.80, 0.32),
    girlSkirt: clothBase("#203052", 0.76, 0.26),
    girlBlouse: clothBase("#FFFFFF", 0.74, 0.25),
    girlSock: clothBase("#F5F3EE", 0.84, 0.28),
    girlHairclip: metalMat("#F2C95C", 0.22, 0.82),
    maryjane: new THREE.MeshPhysicalMaterial({
      color: srgb("#2B2236"),
      roughness: 0.32,
      metalness: 0.08,
      clearcoat: 0.48,
      clearcoatRoughness: 0.26,
      envMapIntensity: 0.58,
    }),
    maryjaneStrap: clothBase("#2F243C", 0.46, 0.2),
    // Kid outfit
    kidHoodie: clothBase("#E8A428", 0.78, 0.38),
    kidHoodieInner: clothBase("#F5C458", 0.82, 0.34),
    kidShorts: clothBase("#2B3E62", 0.78, 0.24),
    kidCoral: clothBase("#E85A38", 0.52, 0.3),
    // Pug materials
    pugCoat: new THREE.MeshPhysicalMaterial({
      color: srgb("#EBD1A0"),
      roughness: 0.44,
      metalness: 0.0,
      clearcoat: 0.28,
      clearcoatRoughness: 0.36,
      sheen: 0.35,
      sheenRoughness: 0.55,
      sheenColor: srgb("#FFF4DC"),
      envMapIntensity: 0.5,
    }),
    pugChest: new THREE.MeshPhysicalMaterial({
      color: srgb("#F7E7C8"),
      roughness: 0.46,
      metalness: 0.0,
      clearcoat: 0.22,
      clearcoatRoughness: 0.4,
      envMapIntensity: 0.45,
    }),
    pugMask: new THREE.MeshPhysicalMaterial({
      color: srgb("#4A3F3B"),
      roughness: 0.46,
      metalness: 0.02,
      clearcoat: 0.24,
      clearcoatRoughness: 0.38,
      envMapIntensity: 0.5,
    }),
    pugWrinkle: clothBase("#BC9763", 0.62, 0.2),
    pugEyeGloss: new THREE.MeshPhysicalMaterial({
      color: srgb("#100E14"),
      roughness: 0.07,
      metalness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.2,
    }),
    pugNose: new THREE.MeshPhysicalMaterial({
      color: srgb("#161316"),
      roughness: 0.12,
      clearcoat: 0.95,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.0,
    }),
    pugTongue: new THREE.MeshPhysicalMaterial({
      color: srgb("#F27C8D"),
      roughness: 0.42,
      clearcoat: 0.35,
      clearcoatRoughness: 0.3,
    }),
    pugTailCurl: clothBase("#C89F6A", 0.46, 0.3),
  };
}

// ---------------------------------------------------------------------------
// Head Builder — Sculpted RoundedBox + 3D Nose/Ears + Curved Flush Face Patch
// ---------------------------------------------------------------------------
function buildSculptedHead(parts, mats, opts) {
  const {
    width,
    height,
    depth,
    face,
    faceWrapAngle = 0.98,
    faceWidth = width * 0.80,
    faceHeight = height * 0.78,
    faceYOffset = -0.012,
    withFacePatch = true,
    earScale = 1.0,
    noseScale = 1.0,
  } = opts;

  const headGroup = parts.head;
  headGroup.name = "Head";

  const hw = width * 0.5;
  const hh = height * 0.5;
  const hd = depth * 0.5;
  const cornerR = Math.min(width, height, depth) * 0.385; // generous vinyl chibi rounding!

  const headGeo = makeSculptedHeadGeometry(width, height, depth, 5, cornerR);
  const headMesh = new THREE.Mesh(headGeo, mats.skin);
  headMesh.name = "HeadSculpted";
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headGroup.add(headMesh);
  parts.headMesh = headMesh;

  // Compute exact front surface Z conformal to the sculpted rounded head
  const headZFront = (x, y) => {
    // Superellipsoid / rounded-box front approximation matching makeSculptedHeadGeometry
    const yn = y / hh;
    const cheekBand = Math.exp(-Math.pow((yn + 0.32) / 0.36, 2));
    const effW = hw * (1.0 + 0.055 * cheekBand) * (yn < -0.42 ? 1.0 - 0.13 * Math.pow(Math.min(1, (-0.42 - yn) / 0.58), 2) : 1.0);
    const effH = hh * (0.97 + 0.03 * Math.max(0, yn));
    const effD = hd * (1.0 + 0.03 * cheekBand) * (yn < -0.42 ? 1.0 - 0.12 * Math.pow(Math.min(1, (-0.42 - yn) / 0.58), 2) : 1.0);

    const u = Math.min(0.995, Math.abs(x) / Math.max(0.01, effW));
    const v = Math.min(0.995, Math.abs(y) / Math.max(0.01, effH));
    // Rounded front corner radius fraction
    const rn = Math.min(0.48, (cornerR / Math.min(effW, effH)) * 0.68);
    const flatEnd = 1.0 - rn;
    const dx = Math.max(0, u - flatEnd) / rn;
    const dy = Math.max(0, v - flatEnd) / rn;
    const sphereDist = Math.hypot(dx, dy);
    const zFactor = sphereDist > 0 ? Math.max(0, Math.sqrt(Math.max(0, 1 - Math.min(1, sphereDist * sphereDist) * 0.86))) : 1.0;
    // Blended plane + rounded corner dropoff
    const zCurve = zFactor * (1.0 - 0.06 * u * u) * (1.0 - 0.05 * v * v);
    return effD * zCurve;
  };
  parts._headZFront = headZFront;

  // Flush curved front face-mesh patch (zero Z-fighting, wraps seamlessly at 3/4 & profile)
  if (withFacePatch && face) {
    const segX = 24;
    const segY = 20;
    const positions = [];
    const uvs = [];
    const indices = [];
    const patchOffset = 0.0055;

    for (let iy = 0; iy <= segY; iy++) {
      const vNorm = iy / segY; // 0 bottom -> 1 top
      const py = (vNorm - 0.5) * faceHeight + faceYOffset;
      for (let ix = 0; ix <= segX; ix++) {
        const uNorm = ix / segX; // 0 viewer-left (-X) -> 1 viewer-right (+X)
        const theta = (uNorm - 0.5) * 2 * faceWrapAngle;
        // Arc length along cylindrical cross-section, mapped cleanly to front surface
        const cylX = Math.sin(theta) * hw * 0.94;
        const x = cylX;
        const zSurf = headZFront(x, py) + patchOffset;
        // Ensure curvature stays flush around sides
        const zCurved = zSurf - (1.0 - Math.cos(theta)) * hd * 0.08;
        positions.push(x, py, zCurved);
        uvs.push(uNorm, vNorm);
      }
    }
    const cols = segX + 1;
    for (let iy = 0; iy < segY; iy++) {
      for (let ix = 0; ix < segX; ix++) {
        const a = iy * cols + ix;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        indices.push(a, b, c);
        indices.push(b, d, c);
      }
    }
    const faceGeo = new THREE.BufferGeometry();
    faceGeo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    faceGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    faceGeo.setIndex(indices);
    faceGeo.computeVertexNormals();

    // Straight-alpha CanvasTexture + material.premultipliedAlpha = true gives exact single-premultiplied
    // blending in Three.js (map_fragment multiplies diffuse by sampledDiffuseColor including alpha)
    const faceMat = new THREE.MeshStandardMaterial({
      map: face.texture,
      transparent: true,
      premultipliedAlpha: true,
      opacity: 1.0,
      roughness: 0.82,
      metalness: 0.0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      envMapIntensity: 0.08,
    });
    const faceMesh = new THREE.Mesh(faceGeo, faceMat);
    faceMesh.name = "CurvedFacePatch";
    faceMesh.renderOrder = 2;
    faceMesh.castShadow = false;
    faceMesh.receiveShadow = false;
    headGroup.add(faceMesh);
    parts.faceMesh = faceMesh;

    // Subtle emissive rim lift so eyes/mouths stay crisp in studio shadow
    faceMat.emissive = new THREE.Color(0x181820);
    faceMat.emissiveMap = face.texture;
    faceMat.emissiveIntensity = 0.14;
  }

  // Sculpted 3D rounded nose
  const noseZ = headZFront(0, -0.032) + 0.018 * noseScale;
  const noseGeo = new THREE.SphereGeometry(0.024 * noseScale, 16, 12);
  noseGeo.scale(0.86, 0.92, 1.18);
  const nose = new THREE.Mesh(noseGeo, mats.skin);
  nose.position.set(0, -0.032, noseZ);
  nose.castShadow = true;
  nose.receiveShadow = true;
  nose.name = "SculptedNose";
  headGroup.add(nose);
  parts.nose = nose;

  // Rounded sculpted side ears + soft inner ear recessed pad
  for (const side of [-1, 1]) {
    const earGroup = new THREE.Group();
    earGroup.position.set(side * (hw - 0.012), -0.016, -0.012);
    earGroup.rotation.set(0.08, side * -0.28, side * -0.10);

    const earOuter = new THREE.Mesh(new THREE.SphereGeometry(0.068 * earScale, 16, 12), mats.skin);
    earOuter.scale.set(0.46, 1.05, 0.74);
    earOuter.castShadow = true;
    earOuter.receiveShadow = true;
    earGroup.add(earOuter);

    const earInner = new THREE.Mesh(new THREE.SphereGeometry(0.042 * earScale, 12, 10), mats.earInner);
    earInner.scale.set(0.36, 0.85, 0.56);
    earInner.position.set(side * 0.018, 0.002, 0.008);
    earGroup.add(earInner);

    headGroup.add(earGroup);
  }

  return { hw, hh, hd, headZFront };
}

// ---------------------------------------------------------------------------
// Multi-Layer Sculpted Anime Hair Builders
// ---------------------------------------------------------------------------
function addHairCap(headGroup, mats, { width, height, depth, style = "spiky", capColorMat }) {
  const hw = width * 0.5;
  const hh = height * 0.5;
  const hd = depth * 0.5;
  const mat = capColorMat || mats.hair;
  const hairGroup = new THREE.Group();
  hairGroup.name = "HairCapVolume";
  headGroup.add(hairGroup);

  // Full rounded back & crown volume shell framing head cleanly (open front face)
  // Using sculpted RoundedBox slightly larger than skull pushed slightly back & up
  let capGeo = new RoundedBoxGeometry(width * 1.08, height * 1.08, depth * 1.06, 4, Math.min(width, height, depth) * 0.42);
  capGeo.deleteAttribute("normal");
  capGeo.deleteAttribute("uv");
  capGeo = mergeVertices(capGeo, 1e-4);
  const pos = capGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    // Push front face back behind the forehead so bangs & face remain clean
    if (z > 0.06) {
      const frontMask = Math.min(1, (z - 0.06) / (hd * 0.95));
      // Only retract the central lower-front where the face sits; leave top crown intact!
      const topMask = Math.max(0, Math.min(1, 1 - (y - 0.05) / (hh * 0.72)));
      const centerMask = Math.max(0, 1 - Math.abs(x) / (hw * 0.88));
      z -= frontMask * topMask * centerMask * hd * 1.15;
    }
    // Slight back/top volume lift
    if (z < 0) {
      z -= 0.018 * Math.min(1, -z / hd);
      y += 0.008 * Math.max(0, y / hh);
    }
    pos.setXYZ(i, x, y, z);
  }
  capGeo.computeVertexNormals();
  const cap = new THREE.Mesh(capGeo, mat);
  cap.position.set(0, 0.015, -0.025);
  cap.castShadow = true;
  cap.receiveShadow = true;
  hairGroup.add(cap);

  // Layered back-volume hair locks sweeping down around back/sides for rich silhouette
  const backLocks = [];
  if (style === "bob") {
    // Soft lavender-plum curved inward anime bob
    const bobAngles = [-2.55, -2.15, -1.75, -1.35, -0.95, -0.58, 0.58, 0.95, 1.35, 1.75, 2.15, 2.55];
    for (const ang of bobAngles) {
      const sx = Math.sin(ang);
      const sz = -Math.cos(ang); // -1 back .. +1 front
      const rX = hw * 0.96;
      const rZ = hd * 0.96;
      const x0 = sx * rX * 0.62;
      const z0 = sz * rZ * 0.72 + 0.01;
      const x1 = sx * rX * 1.06;
      const z1 = sz * rZ * 1.05 - 0.005;
      const x2 = sx * rX * 1.02;
      const z2 = sz * rZ * 0.94;
      const x3 = sx * rX * 0.74; // curves gently inward at jawline!
      const z3 = sz * rZ * 0.68;
      backLocks.push(
        createHairLock(
          [
            [x0, 0.21, z0],
            [x1, 0.08, z1],
            [x2, -0.10, z2],
            [x3, -0.25, z3],
          ],
          [0.10, 0.135, 0.125, 0.045],
          [0.05, 0.062, 0.055, 0.028],
          ang % 2 === 0 ? mats.hairHighlight : mats.hair,
          { facingNormal: [sx, 0, sz || -0.2] }
        )
      );
    }
  } else if (style === "bun") {
    // Grandma soft warm-silver swept layers + sculpted rear bun + wooden hairpin
    const bunAngles = [-2.35, -1.85, -1.25, -0.65];
    for (const ang of bunAngles) {
      const sx = Math.sin(ang);
      backLocks.push(
        createHairLock(
          [
            [sx * hw * 0.65, 0.20, -hd * 0.62],
            [sx * hw * 1.02, 0.05, -hd * 0.92],
            [sx * hw * 0.88, -0.10, -hd * 0.82],
          ],
          [0.11, 0.13, 0.06],
          [0.05, 0.058, 0.032],
          mats.hair,
          { facingNormal: [sx, 0, -0.8] }
        )
      );
    }
    // Sculpted rear bun
    const bunGroup = new THREE.Group();
    bunGroup.position.set(0, 0.09, -hd * 1.08);
    const bunCore = new THREE.Mesh(new THREE.SphereGeometry(0.148, 24, 18), mats.hair);
    bunCore.scale.set(1.05, 0.96, 0.92);
    bunCore.castShadow = true;
    bunCore.receiveShadow = true;
    bunGroup.add(bunCore);

    // Coiled spiral hair lock wrapping bun
    const curlPts = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const a = t * Math.PI * 3.1;
      const rr = 0.125 * (1.0 - 0.35 * t);
      curlPts.push([Math.cos(a) * rr, Math.sin(a) * rr * 0.85, -0.09 + Math.sin(a * 0.5) * 0.025]);
    }
    bunGroup.add(
      createHairLock(curlPts, 0.058, 0.042, mats.hairHighlight, {
        facingNormal: [0, 0, -1],
        segments: 18,
      })
    );

    // Sculpted wooden hairpin piercing diagonally across the bun
    const pinGeo = new THREE.CylinderGeometry(0.013, 0.006, 0.46, 12);
    const pin = new THREE.Mesh(pinGeo, mats.woodPin);
    pin.position.set(0.02, 0.03, 0.01);
    pin.rotation.set(0.22, 0.15, -1.16);
    pin.castShadow = true;
    bunGroup.add(pin);
    const pinKnob = new THREE.Mesh(new THREE.SphereGeometry(0.028, 14, 12), mats.woodPin);
    pinKnob.position.set(0.21, 0.175, 0.055);
    bunGroup.add(pinKnob);

    hairGroup.add(bunGroup);
  } else {
    // Hero / Dad / Kid layered back & nape locks
    const napeCount = style === "kid" || style === "spiky" ? 9 : 7;
    for (let i = 0; i < napeCount; i++) {
      const f = i / (napeCount - 1);
      const ang = (f - 0.5) * 2.65; // back half arc
      const sx = Math.sin(ang);
      const sz = -Math.cos(ang);
      const x0 = sx * hw * 0.64;
      const z0 = sz * hd * 0.70;
      const x1 = sx * hw * 1.02;
      const z1 = sz * hd * 1.02;
      const tipLen = style === "kid" ? -0.21 - 0.06 * Math.cos(f * Math.PI)
        : style === "spiky" ? -0.26 - 0.05 * Math.abs(Math.sin(ang * 2.2)) - 0.025 * Math.cos(f * Math.PI)
        : -0.26 - 0.02 * Math.abs(sx);
      backLocks.push(
        createHairLock(
          [
            [x0, 0.20, z0],
            [x1, 0.06, z1],
            [sx * hw * 0.90, -0.10, sz * hd * 0.88],
            [sx * hw * 0.58, tipLen, sz * hd * 0.62],
          ],
          style === "spiky" ? [0.125, 0.155, 0.13, 0.036] : [0.11, 0.14, 0.115, 0.035],
          [0.055, 0.068, 0.056, 0.024],
          i % 2 === 0 ? mats.hairHighlight : mats.hair,
          { facingNormal: [sx, 0, sz || -0.3] }
        )
      );
    }
    if (style === "spiky") {
      // Extra lateral rear-wing tufts for unmistakable sculpted spiky silhouette from rear 3/4
      for (const side of [-1, 1]) {
        backLocks.push(
          createHairLock(
            [
              [side * hw * 0.78, 0.15, -hd * 0.45],
              [side * hw * 1.12, 0.06, -hd * 0.78],
              [side * hw * 1.18, -0.05, -hd * 0.92],
              [side * hw * 0.96, -0.15, -hd * 0.84],
            ],
            [0.10, 0.125, 0.095, 0.026],
            [0.048, 0.056, 0.046, 0.020],
            mats.hairHighlight,
            { facingNormal: [side * 0.65, 0.1, -0.75] }
          )
        );
      }
    }
  }
  for (const m of backLocks) hairGroup.add(m);

  // Crown / top tufts & silhouette locks (Hero/Kid spiky top, Dad side-part sweeps, Girl subtle crown, Grandma soft wave)
  const crownLocks = [];
  if (style === "spiky" || style === "messy") {
    const isMessy = style === "messy";
    crownLocks.push(
      // Hero signature dynamic ahoge / crown spike
      createHairLock(
        [
          [0.01, 0.27, 0.02],
          [-0.03, 0.36, 0.04],
          [-0.09, 0.41, 0.08],
          [-0.14, 0.40, 0.12],
        ],
        [0.075, 0.088, 0.055, 0.014],
        [0.042, 0.048, 0.032, 0.012],
        mats.hairHighlight,
        { facingNormal: [0, 0.3, 0.8] }
      ),
      // Swept crown tufts left
      createHairLock(
        [
          [0.06, 0.26, 0.00],
          [0.17, 0.31, 0.02],
          [0.28, 0.30, 0.03],
          [0.35, 0.24, 0.02],
        ],
        [0.095, 0.115, 0.078, 0.020],
        [0.052, 0.060, 0.042, 0.016],
        mats.hair,
        { facingNormal: [0.3, 0.8, 0.2] }
      ),
      // Swept crown tufts right
      createHairLock(
        [
          [-0.06, 0.26, -0.01],
          [-0.18, 0.30, -0.02],
          [-0.29, 0.28, 0.01],
          [-0.35, 0.21, 0.04],
        ],
        [0.095, 0.112, 0.074, 0.018],
        [0.052, 0.058, 0.042, 0.016],
        mats.hair,
        { facingNormal: [-0.3, 0.8, 0.2] }
      ),
      // Rear crest tuft
      createHairLock(
        [
          [0.00, 0.26, -0.06],
          [0.03, 0.34, -0.15],
          [0.06, 0.36, -0.24],
          [0.07, 0.31, -0.31],
        ],
        [0.10, 0.12, 0.08, 0.022],
        [0.055, 0.065, 0.044, 0.018],
        mats.hairHighlight,
        { facingNormal: [0, 0.8, -0.4] }
      )
    );
    if (isMessy) {
      // Fluffy kid extra crown spikes
      crownLocks.push(
        createHairLock(
          [
            [0.04, 0.27, 0.04],
            [0.09, 0.38, 0.07],
            [0.13, 0.42, 0.11],
          ],
          [0.08, 0.095, 0.022],
          [0.046, 0.052, 0.016],
          mats.hairHighlight,
          { facingNormal: [0, 0.2, 0.9] }
        ),
        createHairLock(
          [
            [-0.02, 0.25, -0.08],
            [-0.12, 0.34, -0.14],
            [-0.22, 0.35, -0.18],
          ],
          [0.09, 0.105, 0.028],
          [0.050, 0.056, 0.018],
          mats.hair,
          { facingNormal: [-0.3, 0.7, -0.3] }
        )
      );
    }
  } else if (style === "parted") {
    // Dad neat side-parted warm espresso sweep
    crownLocks.push(
      createHairLock(
        [
          [-0.18, 0.25, 0.04],
          [-0.04, 0.31, 0.08],
          [0.14, 0.31, 0.09],
          [0.30, 0.25, 0.06],
        ],
        [0.12, 0.145, 0.11, 0.035],
        [0.058, 0.068, 0.052, 0.024],
        mats.hairHighlight,
        { facingNormal: [0, 0.65, 0.75] }
      ),
      createHairLock(
        [
          [-0.14, 0.26, -0.02],
          [-0.27, 0.27, -0.04],
          [-0.35, 0.20, -0.02],
        ],
        [0.11, 0.125, 0.04],
        [0.055, 0.062, 0.025],
        mats.hair,
        { facingNormal: [-0.5, 0.6, 0.3] }
      ),
      createHairLock(
        [
          [0.10, 0.26, -0.05],
          [0.20, 0.29, -0.12],
          [0.27, 0.22, -0.18],
        ],
        [0.11, 0.12, 0.04],
        [0.055, 0.060, 0.025],
        mats.hair,
        { facingNormal: [0.4, 0.6, -0.4] }
      )
    );
  } else if (style === "bob") {
    // Girl cute crown capure + side hairclip (added separately in head accessories)
    crownLocks.push(
      createHairLock(
        [
          [-0.10, 0.26, 0.04],
          [0.02, 0.31, 0.08],
          [0.16, 0.29, 0.07],
        ],
        [0.11, 0.13, 0.04],
        [0.05, 0.058, 0.02],
        mats.hairHighlight,
        { facingNormal: [0, 0.5, 0.85] }
      )
    );
  } else if (style === "bun") {
    // Grandma soft crown wave
    crownLocks.push(
      createHairLock(
        [
          [-0.12, 0.25, 0.05],
          [0.02, 0.30, 0.08],
          [0.16, 0.27, 0.07],
        ],
        [0.11, 0.125, 0.04],
        [0.05, 0.056, 0.02],
        mats.hairHighlight,
        { facingNormal: [0, 0.6, 0.8] }
      )
    );
  }
  for (const m of crownLocks) hairGroup.add(m);

  // Layered bangs framing forehead — STRICTLY clearing eyebrows (brows sit around y ~ +0.055..+0.075!)
  const bangs = [];
  const bangsRootY = 0.245;
  const bangsRootZ = hd * 0.48;
  const bangsMidY = 0.125;
  const bangsMidZ = hd * 0.94 + 0.022;
  const bangsTipY = style === "bob" ? 0.088 : style === "messy" ? 0.086 : 0.095;
  const bangsTipZ = hd * 1.01 + 0.020;

  if (style === "parted") {
    // Dad side-parted forehead sweep clearing both brows cleanly
    bangs.push(
      createHairLock(
        [
          [-0.21, 0.23, hd * 0.52],
          [-0.16, 0.145, hd * 0.96 + 0.016],
          [-0.04, 0.105, hd * 1.01 + 0.018],
          [0.09, 0.092, hd * 0.99 + 0.014],
          [0.22, 0.105, hd * 0.84],
        ],
        [0.12, 0.135, 0.115, 0.082, 0.032],
        [0.052, 0.056, 0.048, 0.038, 0.020],
        mats.hairHighlight,
        { facingNormal: [0, 0, 1], segments: 16 }
      ),
      createHairLock(
        [
          [0.18, 0.22, hd * 0.56],
          [0.21, 0.145, hd * 0.90],
          [0.24, 0.085, hd * 0.74],
        ],
        [0.085, 0.092, 0.028],
        [0.044, 0.046, 0.020],
        mats.hair,
        { facingNormal: [0.2, 0, 0.95] }
      )
    );
  } else {
    // Sculpted multi-strand curved bangs fanning across forehead above brows
    const bangSpecs = style === "bob"
      ? [
          { x0: -0.16, x1: -0.21, x2: -0.24, tipY: 0.078, w: 0.095 },
          { x0: -0.09, x1: -0.115, x2: -0.135, tipY: 0.092, w: 0.102 },
          { x0: -0.02, x1: -0.03, x2: -0.04, tipY: 0.084, w: 0.098 },
          { x0: 0.05, x1: 0.065, x2: 0.075, tipY: 0.094, w: 0.102 },
          { x0: 0.12, x1: 0.155, x2: 0.18, tipY: 0.086, w: 0.096 },
          { x0: 0.19, x1: 0.23, x2: 0.26, tipY: 0.072, w: 0.082 },
        ]
      : style === "messy"
        ? [
            { x0: -0.18, x1: -0.23, x2: -0.27, tipY: 0.075, w: 0.105 },
            { x0: -0.10, x1: -0.13, x2: -0.15, tipY: 0.090, w: 0.115 },
            { x0: -0.01, x1: -0.02, x2: 0.00, tipY: 0.082, w: 0.108 },
            { x0: 0.08, x1: 0.10, x2: 0.13, tipY: 0.094, w: 0.112 },
            { x0: 0.17, x1: 0.21, x2: 0.26, tipY: 0.078, w: 0.100 },
          ]
        : [
            // Hero spiky/swept anime bangs + Grandma soft sidelocks
            { x0: -0.17, x1: -0.22, x2: -0.26, tipY: 0.070, w: 0.100 },
            { x0: -0.09, x1: -0.12, x2: -0.15, tipY: 0.092, w: 0.104 },
            { x0: -0.01, x1: 0.01, x2: 0.03, tipY: 0.084, w: 0.098 },
            { x0: 0.08, x1: 0.11, x2: 0.14, tipY: 0.095, w: 0.102 },
            { x0: 0.16, x1: 0.21, x2: 0.25, tipY: 0.072, w: 0.095 },
          ];

    bangSpecs.forEach((b, idx) => {
      const zBase = hd * 0.90 + 0.018 - Math.abs(b.x1) * 0.14;
      bangs.push(
        createHairLock(
          [
            [b.x0 * 0.72, bangsRootY, bangsRootZ],
            [b.x1, bangsMidY, zBase + 0.012],
            [b.x2, b.tipY, zBase - 0.005],
          ],
          [b.w * 0.82, b.w, 0.032],
          [0.044, 0.052, 0.022],
          idx % 2 === 0 ? mats.hair : mats.hairHighlight,
          { facingNormal: [b.x1 * 0.5, 0.05, 1.0], segments: 12 }
        )
      );
    });
  }
  for (const m of bangs) hairGroup.add(m);

  // Cheek side-locks attached to dedicated sway groups (secondary motion + frames face!)
  const sideLocksL = new THREE.Group();
  const sideLocksR = new THREE.Group();
  sideLocksL.position.set(hw * 0.90, 0.02, 0.08);
  sideLocksR.position.set(-hw * 0.90, 0.02, 0.08);
  headGroup.add(sideLocksL, sideLocksR);

  const lockLen = style === "bob" ? 0.33 : style === "bun" ? 0.24 : style === "messy" ? 0.25 : 0.29;
  const lockMatL = style === "bob" ? mats.hairHighlight : mats.hair;
  const lockMatR = style === "bob" ? mats.hair : mats.hairHighlight;

  // Left side lock (+X)
  sideLocksL.add(
    createHairLock(
      [
        [0.0, 0.14, 0.02],
        [0.04, 0.02, 0.05],
        [0.032, -0.10, 0.055],
        [0.005, -lockLen * 0.56, 0.045],
      ],
      [0.095, 0.105, 0.088, 0.032],
      [0.048, 0.054, 0.046, 0.020],
      lockMatL,
      { facingNormal: [0.4, 0, 0.9] }
    )
  );
  // Secondary thinner strand beside temple
  sideLocksL.add(
    createHairLock(
      [
        [-0.01, 0.12, -0.02],
        [0.017, -0.02, 0.0],
        [0.002, -lockLen * 0.48, -0.01],
      ],
      [0.072, 0.078, 0.026],
      [0.040, 0.042, 0.018],
      mats.hair,
      { facingNormal: [0.8, 0, 0.6] }
    )
  );

  // Right side lock (-X)
  sideLocksR.add(
    createHairLock(
      [
        [0.0, 0.14, 0.02],
        [-0.04, 0.02, 0.05],
        [-0.032, -0.10, 0.055],
        [-0.005, -lockLen * 0.56, 0.045],
      ],
      [0.095, 0.105, 0.088, 0.032],
      [0.048, 0.054, 0.046, 0.020],
      lockMatR,
      { facingNormal: [-0.4, 0, 0.9] }
    )
  );
  sideLocksR.add(
    createHairLock(
      [
        [0.01, 0.12, -0.02],
        [-0.017, -0.02, 0.0],
        [-0.002, -lockLen * 0.48, -0.01],
      ],
      [0.072, 0.078, 0.026],
      [0.040, 0.042, 0.018],
      mats.hair,
      { facingNormal: [-0.8, 0, 0.6] }
    )
  );

  return { hairGroup, sideLocksL, sideLocksR };
}

// ---------------------------------------------------------------------------
// Shared R15-Style Articulated Arm & Leg Builders
// ---------------------------------------------------------------------------
function buildArm(side, parts, mats, opts) {
  // side: +1 = Left (+X), -1 = Right (-X)
  const {
    shoulderX,
    shoulderY,
    upperLen = 0.27,
    foreLen = 0.24,
    armRadius = 0.064,
    sleeveMat,
    cuffMat = sleeveMat,
    skinMat = mats.skin,
    handScale = 1.0,
    hasBracelet = false,
  } = opts;

  const shoulder = new THREE.Group();
  shoulder.name = side > 0 ? "ShoulderL" : "ShoulderR";
  shoulder.position.set(side * shoulderX, shoulderY, 0);
  parts.chest.add(shoulder);

  // Rounded deltoid shoulder ball
  const ball = new THREE.Mesh(new THREE.SphereGeometry(armRadius * 1.16, 16, 12), sleeveMat);
  ball.castShadow = true;
  ball.receiveShadow = true;
  shoulder.add(ball);

  // Upper arm pivot (rest hang angled slightly outward clear of torso)
  const upperArm = new THREE.Group();
  upperArm.name = side > 0 ? "UpperArmL" : "UpperArmR";
  upperArm.rotation.z = side * 0.18;
  shoulder.add(upperArm);

  // Upper arm sculpted sleeve (slightly flared cuff)
  const upperGeo = createLimbGeometry(upperLen, armRadius * 1.08, armRadius * 0.94, 18);
  const upperMesh = new THREE.Mesh(upperGeo, sleeveMat);
  upperMesh.castShadow = true;
  upperMesh.receiveShadow = true;
  upperArm.add(upperMesh);

  // Elbow sphere
  const elbow = new THREE.Group();
  elbow.name = side > 0 ? "ElbowL" : "ElbowR";
  elbow.position.set(0, -upperLen, 0);
  upperArm.add(elbow);

  const elbowBall = new THREE.Mesh(new THREE.SphereGeometry(armRadius * 0.98, 16, 12), cuffMat);
  elbowBall.castShadow = true;
  elbow.add(elbowBall);

  // Forearm pivot + sculpted forearm
  const forearm = new THREE.Group();
  forearm.name = side > 0 ? "ForearmL" : "ForearmR";
  elbow.add(forearm);

  const foreGeo = createLimbGeometry(foreLen, armRadius * 0.92, armRadius * 0.74, 18);
  const foreMesh = new THREE.Mesh(foreGeo, cuffMat);
  foreMesh.castShadow = true;
  foreMesh.receiveShadow = true;
  forearm.add(foreMesh);

  // Wrist group + rounded cuff
  const wrist = new THREE.Group();
  wrist.name = side > 0 ? "WristL" : "WristR";
  wrist.position.set(0, -foreLen, 0);
  forearm.add(wrist);

  const wristRing = new THREE.Mesh(
    new THREE.TorusGeometry(armRadius * 0.76, armRadius * 0.18, 10, 20),
    cuffMat
  );
  wristRing.rotation.x = Math.PI / 2;
  wristRing.castShadow = true;
  wrist.add(wristRing);

  // Hand: rounded thumb-mitten sculpted palm + distinct thumb bump
  const hand = new THREE.Group();
  hand.name = side > 0 ? "HandL" : "HandR";
  wrist.add(hand);

  const hs = handScale;
  const palmGeo = new THREE.SphereGeometry(0.056 * hs, 18, 14);
  palmGeo.scale(0.86, 1.16, 0.72);
  const palm = new THREE.Mesh(palmGeo, skinMat);
  palm.position.set(0, -0.052 * hs, 0.006 * hs);
  palm.castShadow = true;
  palm.receiveShadow = true;
  hand.add(palm);

  // Rounded thumb-mitten bump angled inward/forward
  const thumbGeo = new THREE.SphereGeometry(0.026 * hs, 14, 10);
  thumbGeo.scale(0.82, 1.32, 0.88);
  const thumb = new THREE.Mesh(thumbGeo, skinMat);
  thumb.position.set(-side * 0.036 * hs, -0.036 * hs, 0.038 * hs);
  thumb.rotation.set(0.35, 0, side * 0.48);
  thumb.castShadow = true;
  hand.add(thumb);

  // Rounded mitten finger-curl hint
  const mittenCurl = new THREE.Mesh(new THREE.SphereGeometry(0.036 * hs, 14, 10), skinMat);
  mittenCurl.scale.set(0.92, 0.85, 0.85);
  mittenCurl.position.set(side * 0.008 * hs, -0.072 * hs, 0.012 * hs);
  hand.add(mittenCurl);

  // Sockets
  const wristSocket = new THREE.Object3D();
  wristSocket.name = side > 0 ? "wristL" : "wristR";
  wristSocket.position.set(0, 0.0, 0.0);
  wrist.add(wristSocket);

  const handSocket = new THREE.Object3D();
  handSocket.name = side > 0 ? "handL" : "handR";
  handSocket.position.set(0, -0.068 * hs, 0.025 * hs);
  hand.add(handSocket);

  let braceletGroup = null;
  let braceletLight = null;
  let braceletLightAnchor = null;
  let braceletMats = null;

  if (hasBracelet) {
    // Slim glowing cyan 3D wrist bracelet on RIGHT wrist
    braceletGroup = new THREE.Group();
    braceletGroup.name = "HeroGlowBracelet";
    braceletGroup.position.set(0, -0.024, 0.0);
    wrist.add(braceletGroup);

    const bandMat = new THREE.MeshPhysicalMaterial({
      color: srgb("#233046"),
      roughness: 0.22,
      metalness: 0.86,
      clearcoat: 0.4,
      envMapIntensity: 0.9,
    });
    const glowMat = new THREE.MeshStandardMaterial({
      color: srgb("#80F4FF"),
      emissive: srgb("#28D4FF"),
      emissiveIntensity: 1.55,
      roughness: 0.16,
      metalness: 0.15,
    });
    const coreMat = new THREE.MeshStandardMaterial({
      color: srgb("#E8FFFF"),
      emissive: srgb("#5CE8FF"),
      emissiveIntensity: 2.6,
      roughness: 0.10,
      metalness: 0.05,
    });
    braceletMats = { bandMat, glowMat, coreMat };

    // Slim outer cuff ring (torus hugging slim wrist)
    const bandOuter = new THREE.Mesh(new THREE.TorusGeometry(armRadius * 0.93, 0.015, 12, 24), bandMat);
    bandOuter.rotation.x = Math.PI / 2;
    bandOuter.castShadow = true;
    braceletGroup.add(bandOuter);

    // Glowing cyan 3D inner ring & raceway
    const glowRing = new THREE.Mesh(new THREE.TorusGeometry(armRadius * 0.98, 0.0105, 12, 28), glowMat);
    glowRing.rotation.x = Math.PI / 2;
    braceletGroup.add(glowRing);

    // Glowing cyan core gem pods around cuff (front, outer, inner)
    for (const [ang, s] of [[0, 1.0], [-1.55, 0.78], [1.55, 0.78]]) {
      const pod = new THREE.Mesh(new THREE.SphereGeometry(0.017 * s, 12, 10), coreMat);
      pod.scale.set(1.15, 0.78, 0.65);
      pod.position.set(Math.sin(ang) * (armRadius * 1.04), 0, Math.cos(ang) * (armRadius * 1.04));
      braceletGroup.add(pod);
    }

    // Outer glowy ring halo flushing around the wrist (emissive cyan band)
    const bandStrip = new THREE.Mesh(
      new THREE.CylinderGeometry(armRadius * 0.89, armRadius * 0.89, 0.022, 20, 1, true),
      glowMat
    );
    braceletGroup.add(bandStrip);

    // Physical point-light anchor just outside the bracelet so it bounces cyan onto chin/cheek/sleeve!
    braceletLightAnchor = new THREE.Object3D();
    braceletLightAnchor.name = "braceletLightAnchor";
    braceletLightAnchor.position.set(-side * armRadius * 1.9, 0.01, 0.045);
    braceletGroup.add(braceletLightAnchor);

    braceletLight = new THREE.PointLight(srgb("#3CE0FF"), 0.65, 1.75, 1.8);
    braceletLight.name = "BraceletCyanLight";
    braceletLight.position.set(0, 0.02, 0.02);
    braceletLightAnchor.add(braceletLight);
  }

  parts[side > 0 ? "shoulderL" : "shoulderR"] = shoulder;
  parts[side > 0 ? "upperArmL" : "upperArmR"] = upperArm;
  parts[side > 0 ? "forearmL" : "forearmR"] = forearm;
  parts[side > 0 ? "wristL" : "wristR"] = wrist;
  parts[side > 0 ? "handL" : "handR"] = hand;
  parts[side > 0 ? "wristSocketL" : "wristSocketR"] = wristSocket;
  parts[side > 0 ? "handSocketL" : "handSocketR"] = handSocket;

  if (hasBracelet) {
    parts.bracelet = braceletGroup;
    parts.braceletLight = braceletLight;
    parts.braceletLightAnchor = braceletLightAnchor;
    parts.braceletMats = braceletMats;
  }
}

function buildLeg(side, parts, mats, opts) {
  // side: +1 = Left (+X), -1 = Right (-X)
  const {
    hipX,
    hipY,
    thighLen,
    calfLen,
    ankleDrop,
    thighRadius = 0.086,
    calfRadius = 0.068,
    pantsMat,
    sockMat = null,
    shoeStyle = "sneaker",
    shoeScale = 1.0,
  } = opts;

  const hip = new THREE.Group();
  hip.name = side > 0 ? "HipL" : "HipR";
  hip.position.set(side * hipX, hipY, 0);
  parts.pelvis.add(hip);

  const hipBall = new THREE.Mesh(new THREE.SphereGeometry(thighRadius * 1.04, 16, 12), pantsMat);
  hipBall.castShadow = true;
  hip.add(hipBall);

  const thigh = new THREE.Group();
  thigh.name = side > 0 ? "ThighL" : "ThighR";
  hip.add(thigh);

  const thighGeo = createLimbGeometry(thighLen, thighRadius * 1.05, thighRadius * 0.84, 18);
  const thighMesh = new THREE.Mesh(thighGeo, pantsMat);
  thighMesh.castShadow = true;
  thighMesh.receiveShadow = true;
  thigh.add(thighMesh);

  // Knee sphere
  const knee = new THREE.Group();
  knee.name = side > 0 ? "KneeL" : "KneeR";
  knee.position.set(0, -thighLen, 0);
  thigh.add(knee);

  const kneeBall = new THREE.Mesh(new THREE.SphereGeometry(thighRadius * 0.84, 16, 12), pantsMat);
  kneeBall.castShadow = true;
  knee.add(kneeBall);

  // Calf pivot
  const calf = new THREE.Group();
  calf.name = side > 0 ? "CalfL" : "CalfR";
  knee.add(calf);

  if (sockMat) {
    // Calf sock covering lower 72% of calf (for girl)
    const upperCalf = new THREE.Mesh(
      createLimbGeometry(calfLen * 0.30, calfRadius * 0.86, calfRadius * 0.90, 16),
      pantsMat
    );
    upperCalf.castShadow = true;
    calf.add(upperCalf);

    const sockMesh = new THREE.Mesh(
      createLimbGeometry(calfLen * 0.72, calfRadius * 0.90, calfRadius * 0.72, 18),
      sockMat
    );
    sockMesh.position.y = -calfLen * 0.28;
    sockMesh.castShadow = true;
    sockMesh.receiveShadow = true;
    calf.add(sockMesh);
  } else {
    const calfMesh = new THREE.Mesh(
      createLimbGeometry(calfLen, calfRadius * 0.94, calfRadius * 0.76, 18),
      pantsMat
    );
    calfMesh.castShadow = true;
    calfMesh.receiveShadow = true;
    calf.add(calfMesh);
  }

  // Ankle sphere
  const ankle = new THREE.Group();
  ankle.name = side > 0 ? "AnkleL" : "AnkleR";
  ankle.position.set(0, -calfLen, 0);
  calf.add(ankle);

  const ankleBall = new THREE.Mesh(new THREE.SphereGeometry(calfRadius * 0.78, 14, 10), pantsMat);
  ankle.add(ankleBall);

  // Sculpted shoe/foot
  const foot = new THREE.Group();
  foot.name = side > 0 ? "FootL" : "FootR";
  foot.position.set(0, 0, 0);
  ankle.add(foot);

  const shoe = createShoeBuilder(mats, shoeStyle, shoeScale);
  shoe.position.set(0, -0.004, 0);
  foot.add(shoe);

  // Double-check ground contact: ankle world Y = hipY - thighLen - calfLen = 0.125 (hero)
  // shoe sole bottom at -0.125 * shoeScale -> y = 0.000 when shoeScale = 1.0 and ankle at 0.125!
  // If ankleDrop differs, offset foot slightly to land sole at y = 0.
  const soleDrop = 0.125 * shoeScale;
  foot.position.y = ankleDrop - soleDrop;

  parts[side > 0 ? "hipL" : "hipR"] = hip;
  parts[side > 0 ? "thighL" : "thighR"] = thigh;
  parts[side > 0 ? "calfL" : "calfR"] = calf;
  parts[side > 0 ? "footL" : "footR"] = foot;
}

// ---------------------------------------------------------------------------
// Hero 6-Segment Articulated Flowing Scarf
// ---------------------------------------------------------------------------
function buildHeroScarf(parts, mats, chestH = 0.42) {
  const segCount = 6;
  const segments = [];
  let parent = parts.chest;
  const topY = chestH * 0.50;

  // Thick wrapped cloth neck roll around neck base
  const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.044, 14, 26), mats.scarfCyan);
  wrap.position.set(0, topY + 0.025, -0.012);
  wrap.rotation.x = Math.PI * 0.5 + 0.10;
  wrap.scale.set(1.06, 0.94, 1.15);
  wrap.castShadow = true;
  wrap.receiveShadow = true;
  parts.chest.add(wrap);

  const wrapTrim = new THREE.Mesh(new THREE.TorusGeometry(0.122, 0.022, 10, 24), mats.scarfWhite);
  wrapTrim.position.set(0, topY + 0.068, -0.020);
  wrapTrim.rotation.x = Math.PI * 0.5 + 0.06;
  wrapTrim.castShadow = true;
  parts.chest.add(wrapTrim);

  // Small front hanging scarf knot blade on chest
  const frontTail = createHairLock(
    [
      [0.088, topY + 0.005, 0.085],
      [0.11, topY - 0.075, 0.135],
      [0.125, topY - 0.165, 0.145],
      [0.105, topY - 0.225, 0.135],
    ],
    [0.072, 0.082, 0.068, 0.024],
    [0.024, 0.026, 0.022, 0.012],
    mats.scarfWhite,
    { facingNormal: [0.15, 0, 0.95], segments: 10 }
  );
  parts.chest.add(frontTail);
  parts.scarfFrontTail = frontTail;

  // Articulated 6-segment trailing ribbon blades extending backward (-Z) from collar
  for (let i = 0; i < segCount; i++) {
    const pivot = new THREE.Group();
    pivot.name = `ScarfSeg_${i}`;
    if (i === 0) {
      pivot.position.set(0.01, topY + 0.015, -0.125);
    } else {
      const prevLen = 0.17 - (i - 1) * 0.008;
      pivot.position.set(0, 0.0, -prevLen);
    }
    parent.add(pivot);

    const segLen = 0.175 - i * 0.008;
    const w0 = 0.155 - i * 0.012;
    const w1 = Math.max(0.062, 0.145 - i * 0.014);
    const thickness = 0.022 - i * 0.0015;

    // Build smooth cloth ribbon blade along -Z with slight organic S-curve
    const segMat = i === segCount - 1 ? mats.scarfWhite : i % 2 === 0 ? mats.scarfCyan : mats.scarfWhite;
    const blade = createHairLock(
      [
        [0, 0, 0.01],
        [0, 0, -segLen * 0.52],
        [0, 0, -segLen],
      ],
      [w0, (w0 + w1) * 0.52, w1],
      [thickness, thickness * 1.05, thickness * 0.82],
      segMat,
      { facingNormal: [0, 1, 0], segments: 8, radialSegs: 10 }
    );
    pivot.add(blade);

    // Thin luminous pale-cyan edge piping along ribbon to catch rim light & bloom subtly
    if (i < segCount - 1) {
      const trim = createHairLock(
        [
          [0, thickness * 0.55, 0.0],
          [0, thickness * 0.55, -segLen * 0.5],
          [0, thickness * 0.55, -segLen * 0.98],
        ],
        [0.016, 0.015, 0.012],
        [0.008, 0.008, 0.007],
        i === 0 ? mats.jacketTrim : mats.scarfWhite,
        { facingNormal: [0, 1, 0], segments: 6, radialSegs: 6 }
      );
      trim.castShadow = false;
      pivot.add(trim);
    }

    segments.push(pivot);
    parent = pivot;
  }

  parts.scarfSegments = segments;
}

// ---------------------------------------------------------------------------
// Grandpa / Grandma / Girl / Kid / Dad Layered Clothing Helpers
// ---------------------------------------------------------------------------
function buildPleatedSkirtGeometry(topY, botY, rTopX, rTopZ, rBotX, rBotZ, pleats = 12, radialPerPleat = 4) {
  const totalSegs = pleats * radialPerPleat;
  const rings = 8;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let r = 0; r <= rings; r++) {
    const t = r / rings; // 0 bottom -> 1 top
    const y = botY + (topY - botY) * t;
    const baseRx = rBotX + (rTopX - rBotX) * t;
    const baseRz = rBotZ + (rTopZ - rBotZ) * t;
    const amp = 0.062 * (1.0 - 0.62 * t); // flare pleats deeper toward hem
    for (let c = 0; c <= totalSegs; c++) {
      const u = c / totalSegs;
      const theta = u * Math.PI * 2;
      const pleatWave = Math.abs(Math.sin(theta * pleats * 0.5)); // crisp outward ridges + soft V-valleys
      const w = pleatWave * amp;
      // Slight scalloped hem edge
      const yWave = r === 0 ? Math.sin(theta * pleats * 0.5) * -0.008 : 0;
      positions.push((baseRx + w) * Math.sin(theta), y + yWave, (baseRz + w * 0.85) * Math.cos(theta));
      uvs.push(u, t);
    }
  }
  const cols = totalSegs + 1;
  for (let r = 0; r < rings; r++) {
    for (let c = 0; c < totalSegs; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d = (r + 1) * cols + c;
      const e = d + 1;
      indices.push(a, b, d);
      indices.push(b, e, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildTorsoAndClothes(arch, parts, mats, cfg) {
  const { pelvisH, waistW, chestW, chestD, waistD, spineLen, chestH, neckHeadSpan, scaleW = 1.0 } = cfg;
  const chestBotY = -chestH * 0.50;
  const chestTopY = chestH * 0.50;

  // Pelvis rounded core (local to pelvis joint; covers hips cleanly above thigh roots)
  const pelvisH0 = -0.11;
  const pelvisH1 = 0.07;
  const pelvisMat =
    arch === "hero" ? mats.joggerDark
      : arch === "dad" ? mats.dadSlacks
      : arch === "kid" ? mats.kidShorts
      : arch === "grandma" ? mats.grandmaSkirt
      : mats.girlSkirt;
  const pelvisLoft = createLoftGeometry([
    { y: pelvisH0, rx: waistW * 0.92, rz: waistD * 0.94 },
    { y: pelvisH0 * 0.45, rx: waistW * 1.02, rz: waistD * 1.00 },
    { y: pelvisH1, rx: waistW * 1.04, rz: waistD * 1.00 },
  ], 24);
  const pelvisMesh = new THREE.Mesh(pelvisLoft, pelvisMat);
  pelvisMesh.castShadow = true;
  pelvisMesh.receiveShadow = true;
  parts.pelvis.add(pelvisMesh);
  parts.pelvisMesh = pelvisMesh;

  // Spine loft (local to spine joint; smoothly bridges pelvis -> chest with zero gap!)
  const spineMat =
    arch === "hero" ? mats.underShirt
      : arch === "dad" ? mats.dadVest
      : arch === "grandma" ? mats.grandmaCardigan
      : arch === "girl" ? mats.girlCardigan
      : mats.kidHoodie;
  const spineLoft = createLoftGeometry([
    { y: -0.05, rx: waistW * 0.98, rz: waistD * 0.96 },
    { y: spineLen * 0.28, rx: waistW * 0.93, rz: waistD * 0.92 },
    { y: spineLen * 0.72, rx: waistW * 1.00, rz: waistD * 0.98 },
    { y: spineLen + 0.08, rx: chestW * 0.92, rz: chestD * 0.90 },
  ], 24);
  const spineMesh = new THREE.Mesh(spineLoft, spineMat);
  spineMesh.castShadow = true;
  spineMesh.receiveShadow = true;
  parts.spine.add(spineMesh);

  // Chest loft (local to chest center: chestBotY .. chestTopY)
  const chestMat =
    arch === "hero" ? mats.underShirt
      : arch === "dad" ? mats.dadVest
      : arch === "grandma" ? mats.grandmaCardigan
      : arch === "girl" ? mats.girlCardigan
      : mats.kidHoodie;
  const chestLoft = createLoftGeometry(
    [
      { y: chestBotY, rx: waistW * 0.98, rz: waistD * 0.96 },
      { y: chestBotY + chestH * 0.26, rx: (waistW + chestW) * 0.50, rz: (waistD + chestD) * 0.49 },
      { y: chestBotY + chestH * 0.66, rx: chestW * 0.98, rz: chestD * 0.98 },
      { y: chestTopY - 0.045, rx: chestW * 0.82, rz: chestD * 0.84 },
      { y: chestTopY + 0.012, rx: chestW * 0.48, rz: chestD * 0.54 },
    ],
    28
  );
  const chestMesh = new THREE.Mesh(chestLoft, chestMat);
  chestMesh.castShadow = true;
  chestMesh.receiveShadow = true;
  parts.chest.add(chestMesh);
  parts.chestMesh = chestMesh;

  // Slim tapered neck connecting chest collar cleanly into head base
  const neckTop = cfg.neckHeadSpan ?? 0.24;
  const neckGeo = createLoftGeometry(
    [
      { y: -0.025, rx: 0.100, rz: 0.094 },
      { y: neckTop * 0.42, rx: 0.088, rz: 0.084 },
      { y: neckTop, rx: 0.086, rz: 0.082 },
    ],
    18
  );
  const neckMesh = new THREE.Mesh(neckGeo, mats.skin);
  neckMesh.castShadow = true;
  neckMesh.receiveShadow = true;
  parts.neck.add(neckMesh);
  parts.neckMesh = neckMesh;

  // -------------------------------------------------------------------------
  // Real 3D Layered Clothing per Archetype
  // -------------------------------------------------------------------------
  if (arch === "hero") {
    // 1. Open navy-slate tech jacket shell (left & right front panels + full back shell, real thickness!)
    const jacketMat = mats.jacketNavy;
    const jacketPts = [];
    // Left jacket front panel (+X) curving around side & back
    const panelSpecs = [
      { sideSign: 1, thetaStart: 0.42, thetaLen: Math.PI - 0.28 },
      { sideSign: -1, thetaStart: -(Math.PI - 0.28), thetaLen: Math.PI - 0.32 },
    ];
    for (const ps of panelSpecs) {
      const ySteps = 10;
      const tSteps = 14;
      const pos = [];
      const uvs = [];
      const idx = [];
      const baseY0 = chestBotY - 0.05;
      const baseY1 = chestTopY + 0.02;
      for (let iy = 0; iy <= ySteps; iy++) {
        const ty = iy / ySteps;
        const y = baseY0 + (baseY1 - baseY0) * ty;
        // Torso taper profile + jacket thickness offset
        const wProfile =
          ty < 0.28 ? waistW * 0.96 + (chestW * 0.92 - waistW * 0.96) * (ty / 0.28)
          : ty < 0.80 ? chestW * 1.00
          : chestW * 0.84;
        const dProfile =
          ty < 0.28 ? waistD * 0.98 + (chestD * 0.96 - waistD * 0.98) * (ty / 0.28)
          : ty < 0.80 ? chestD * 1.03
          : chestD * 0.89;
        const thick = 0.025;
        // Open V widening clearly near collar so dark teal under-shirt & cyan emblem shine!
        const openV = 0.24 + Math.max(0, (ty - 0.32) / 0.68) * 0.38;
        for (let it = 0; it <= tSteps; it++) {
          const ut = it / tSteps;
          let theta = ps.thetaStart + ut * ps.thetaLen;
          if (ps.sideSign > 0 && theta > 0 && theta < openV) theta = openV;
          if (ps.sideSign < 0 && theta < 0 && theta > -openV) theta = -openV;
          const rx = wProfile + thick;
          const rz = dProfile + thick;
          pos.push(rx * Math.sin(theta), y, rz * Math.cos(theta));
          uvs.push(ut, ty);
        }
      }
      const cols = tSteps + 1;
      for (let iy = 0; iy < ySteps; iy++) {
        for (let it = 0; it < tSteps; it++) {
          const a = iy * cols + it;
          const b = a + 1;
          const c = a + cols;
          const d = c + 1;
          idx.push(a, c, b);
          idx.push(b, c, d);
        }
      }
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      pGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
      pGeo.setIndex(idx);
      pGeo.computeVertexNormals();
      const pMesh = new THREE.Mesh(pGeo, jacketMat);
      pMesh.material.side = THREE.DoubleSide;
      pMesh.castShadow = true;
      pMesh.receiveShadow = true;
      parts.chest.add(pMesh);
    }

    // Raised high tech standing collar wrapping back & sides of neck with cyan inner trim
    const collarOuter = new THREE.Mesh(
      createLoftGeometry(
        [
          { y: 0.0, rx: 0.152, rz: 0.136, zOff: -0.015 },
          { y: 0.105, rx: 0.178, rz: 0.154, zOff: -0.028, zFrontScale: 0.68 },
          { y: 0.165, rx: 0.188, rz: 0.162, zOff: -0.034, zFrontScale: 0.64 },
        ],
        24
      ),
      mats.jacketNavy
    );
    collarOuter.position.y = chestTopY - 0.095;
    collarOuter.castShadow = true;
    parts.chest.add(collarOuter);

    const collarTrim = new THREE.Mesh(
      new THREE.TorusGeometry(0.180, 0.017, 10, 26, Math.PI * 1.42),
      mats.jacketTrim
    );
    collarTrim.position.set(0, chestTopY + 0.055, -0.032);
    collarTrim.rotation.x = Math.PI * 0.5;
    collarTrim.rotation.z = Math.PI * 0.5 + 0.29;
    parts.chest.add(collarTrim);

    // Sculpted 3D folded lapels framing open V-chest
    for (const side of [-1, 1]) {
      const lapel = createHairLock(
        [
          [side * 0.125, chestTopY + 0.02, chestD * 0.62],
          [side * 0.160, chestTopY - 0.055, chestD * 0.90],
          [side * 0.130, chestTopY - 0.145, chestD * 1.01],
          [side * 0.095, chestTopY - 0.245, chestD * 0.96],
        ],
        [0.082, 0.112, 0.092, 0.052],
        [0.030, 0.034, 0.032, 0.022],
        mats.jacketNavy,
        { facingNormal: [side * 0.2, 0.1, 1.0], segments: 10 }
      );
      parts.chest.add(lapel);

      // Bright cyan inner piping along open V lapel edge
      const piping = createHairLock(
        [
          [side * 0.112, chestTopY + 0.05, chestD * 0.65],
          [side * 0.132, chestTopY - 0.045, chestD * 0.97],
          [side * 0.102, chestTopY - 0.17, chestD * 1.04],
          [side * 0.078, chestTopY - 0.295, chestD * 0.99],
        ],
        [0.030, 0.032, 0.030, 0.022],
        [0.019, 0.019, 0.017, 0.014],
        mats.jacketTrim,
        { facingNormal: [side * 0.1, 0, 1.0], segments: 10, radialSegs: 8 }
      );
      piping.castShadow = false;
      parts.chest.add(piping);
    }

    // Under-shirt chest emblem: crisp sculpted geometric cyan-silver diamond/chevron crest
    const emblemGroup = new THREE.Group();
    emblemGroup.position.set(0.0, chestTopY - 0.185, chestD * 0.99 + 0.026);
    const emblemBase = new THREE.Mesh(
      new RoundedBoxGeometry(0.118, 0.118, 0.022, 2, 0.009),
      mats.gunmetal
    );
    emblemBase.rotation.z = Math.PI * 0.25;
    emblemGroup.add(emblemBase);
    const emblemCore = new THREE.Mesh(
      new RoundedBoxGeometry(0.074, 0.074, 0.028, 2, 0.010),
      mats.emblemCyan
    );
    emblemCore.rotation.z = Math.PI * 0.25;
    emblemCore.position.z = 0.012;
    emblemGroup.add(emblemCore);
    parts.chest.add(emblemGroup);

    // Shoulder cyan tech trim pads & back cyan spine stripe
    const backStripe = new THREE.Mesh(
      new RoundedBoxGeometry(0.036, chestH * 0.72, 0.018, 2, 0.008),
      mats.jacketNavy
    );
    backStripe.position.set(0, 0.01, -chestD * 1.02 - 0.01);
    parts.chest.add(backStripe);

    const backTrim = new THREE.Mesh(
      new RoundedBoxGeometry(0.016, chestH * 0.68, 0.024, 2, 0.006),
      mats.jacketTrim
    );
    backTrim.position.set(0, 0.01, -chestD * 1.02 - 0.015);
    parts.chest.add(backTrim);

    // Belt + sculpted buckle at waist
    const belt = new THREE.Mesh(
      new THREE.TorusGeometry(waistW * 0.99, 0.022, 10, 28),
      mats.beltDark
    );
    belt.position.y = 0.03;
    belt.rotation.x = Math.PI * 0.5;
    belt.scale.set(1.0, 1.0, 0.84);
    parts.spine.add(belt);

    const buckle = new THREE.Mesh(
      new RoundedBoxGeometry(0.074, 0.058, 0.028, 2, 0.010),
      mats.gunmetal
    );
    buckle.position.set(0, 0.03, waistD * 0.98 + 0.012);
    parts.spine.add(buckle);

    const buckleGlow = new THREE.Mesh(
      new RoundedBoxGeometry(0.038, 0.026, 0.030, 2, 0.006),
      mats.jacketTrim
    );
    buckleGlow.position.set(0, 0.03, waistD * 0.98 + 0.016);
    parts.spine.add(buckleGlow);

    // Subtle sleek ear-com / earpiece tucked cleanly behind LEFT ear only (NO brow bar / visor!)
    const earCom = new THREE.Group();
    earCom.position.set(cfg.headW * 0.5 + 0.016, -0.018, -0.025);
    const earComBody = new THREE.Mesh(
      new RoundedBoxGeometry(0.028, 0.068, 0.045, 2, 0.012),
      mats.gunmetal
    );
    earCom.add(earComBody);
    const earComGlow = new THREE.Mesh(
      new THREE.SphereGeometry(0.010, 10, 8),
      mats.jacketTrim
    );
    earComGlow.position.set(0.012, 0.008, 0.020);
    earCom.add(earComGlow);
    parts.head.add(earCom);
  }

  if (arch === "dad") {
    // Warm cream collared shirt front V insert
    const shirtV = new THREE.Mesh(
      new RoundedBoxGeometry(0.155, 0.25, 0.045, 3, 0.02),
      mats.dadShirt
    );
    shirtV.position.set(0, chestTopY - 0.13, chestD * 0.87);
    shirtV.rotation.x = 0.08;
    parts.chest.add(shirtV);

    // Folded shirt collar tips
    for (const side of [-1, 1]) {
      const tip = new THREE.Mesh(
        new RoundedBoxGeometry(0.080, 0.075, 0.034, 2, 0.014),
        mats.dadShirt
      );
      tip.position.set(side * 0.065, chestTopY - 0.035, chestD * 0.78);
      tip.rotation.set(0.24, side * 0.32, side * 0.42);
      parts.chest.add(tip);
    }

    // Sculpted burgundy tie (knot + tapered blade)
    const tieKnot = new THREE.Mesh(
      new THREE.SphereGeometry(0.034, 14, 12),
      mats.dadTie
    );
    tieKnot.scale.set(1.05, 0.85, 0.72);
    tieKnot.position.set(0, chestTopY - 0.048, chestD * 0.93);
    parts.chest.add(tieKnot);

    const tieBlade = createHairLock(
      [
        [0, chestTopY - 0.072, chestD * 0.97],
        [0, chestTopY - 0.18, chestD * 1.04],
        [0, chestTopY - 0.31, chestD * 1.01],
        [0, chestTopY - 0.39, chestD * 0.94],
      ],
      [0.038, 0.050, 0.056, 0.018],
      [0.022, 0.022, 0.020, 0.012],
      mats.dadTie,
      { facingNormal: [0, 0, 1], segments: 10 }
    );
    parts.chest.add(tieBlade);

    // Vest 3D sculpted front lapel edges + 3 gold vest buttons
    for (const side of [-1, 1]) {
      const vestEdge = createHairLock(
        [
          [side * 0.095, chestTopY + 0.01, chestD * 0.72],
          [side * 0.112, chestTopY - 0.11, chestD * 0.96],
          [side * 0.050, chestTopY - 0.22, chestD * 1.01],
          [0, chestTopY - 0.28, chestD * 0.99],
        ],
        [0.068, 0.072, 0.060, 0.050],
        [0.028, 0.026, 0.024, 0.020],
        mats.dadVest,
        { facingNormal: [side * 0.2, 0, 1], segments: 10 }
      );
      parts.chest.add(vestEdge);
    }
    for (let i = 0; i < 3; i++) {
      const btn = new THREE.Mesh(new THREE.SphereGeometry(0.017, 12, 10), mats.goldAccent);
      btn.position.set(0, chestTopY - 0.22 - i * 0.064, chestD * 1.03 - i * 0.005);
      parts.chest.add(btn);
    }

    // Thin gold/gunmetal eyeglasses cleanly circling eyes BELOW brows (ZERO brow occlusion!)
    const glasses = new THREE.Group();
    glasses.name = "DadGlasses";
    // Eye level in head space: face canvas eyeY=276 -> head Y around -0.020, X = ±0.088
    const lensGeo = new THREE.TorusGeometry(0.068, 0.011, 10, 26);
    const eyeX = 0.088;
    const eyeY = -0.022;
    const eyeZ = parts._headZFront(eyeX, eyeY) + 0.015;
    for (const side of [-1, 1]) {
      const rim = new THREE.Mesh(lensGeo, mats.dadGlassesFrame);
      rim.position.set(side * eyeX, eyeY, eyeZ);
      rim.scale.set(1.08, 0.94, 0.68);
      glasses.add(rim);

      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.064, 22), mats.dadGlassesLens);
      lens.position.set(side * eyeX, eyeY, eyeZ - 0.002);
      lens.scale.set(1.08, 0.94, 1.0);
      glasses.add(lens);

      // Ultra-slim temple arm hugging side of head back toward ear
      const temple = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0065, 0.0055, 0.27, 8),
        mats.dadGlassesFrame
      );
      temple.position.set(side * (cfg.headW * 0.50 + 0.006), eyeY + 0.008, eyeZ - 0.145);
      temple.rotation.y = side * 0.18;
      temple.rotation.x = Math.PI * 0.5;
      glasses.add(temple);
    }
    // Delicate nose bridge arch
    const bridge = new THREE.Mesh(
      new THREE.CylinderGeometry(0.007, 0.007, 0.060, 8),
      mats.dadGlassesFrame
    );
    bridge.rotation.z = Math.PI * 0.5;
    bridge.position.set(0, eyeY + 0.018, eyeZ - 0.003);
    glasses.add(bridge);
    glasses.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    parts.head.add(glasses);
  }

  if (arch === "grandma") {
    // Long cream A-line skirt draping smoothly from waist to mid-calf
    const skirtTop = pelvisH1 - 0.01;
    const skirtH = cfg.thighLen + cfg.calfLen * 0.48;
    const skirtGeo = createLoftGeometry(
      [
        { y: -skirtH, rx: waistW * 1.48, rz: waistD * 1.50 },
        { y: -skirtH * 0.72, rx: waistW * 1.34, rz: waistD * 1.36 },
        { y: -skirtH * 0.36, rx: waistW * 1.18, rz: waistD * 1.18 },
        { y: -0.02, rx: waistW * 1.02, rz: waistD * 1.00 },
      ],
      28
    );
    const skirtMesh = new THREE.Mesh(skirtGeo, mats.grandmaSkirt);
    skirtMesh.position.y = skirtTop;
    skirtMesh.castShadow = true;
    skirtMesh.receiveShadow = true;
    parts.pelvis.add(skirtMesh);

    // Cozy knit cardigan front placket + 4 sculpted buttons
    const placket = createHairLock(
      [
        [0, chestTopY - 0.02, chestD * 0.84],
        [0, chestBotY + chestH * 0.25, chestD * 1.03],
        [0, chestBotY - 0.14, waistD * 1.03],
      ],
      [0.095, 0.105, 0.095],
      [0.026, 0.028, 0.024],
      mats.grandmaCardigan,
      { facingNormal: [0, 0, 1], segments: 10 }
    );
    parts.chest.add(placket);
    for (let i = 0; i < 4; i++) {
      const ty = i / 3;
      const by = chestTopY - 0.10 - ty * (chestH * 0.86);
      const bz = chestD * (1.02 - 0.04 * ty);
      const btn = new THREE.Mesh(new THREE.SphereGeometry(0.021, 12, 10), mats.goldAccent);
      btn.scale.set(1, 1, 0.55);
      btn.position.set(0.018, by, bz);
      parts.chest.add(btn);
    }

    // Folded shawl cardigan collar + soft draped shoulder shawl
    for (const side of [-1, 1]) {
      const shawlSide = createHairLock(
        [
          [side * 0.02, chestTopY + 0.14, -chestD * 0.55],
          [side * 0.165, chestTopY + 0.05, 0.02],
          [side * 0.175, chestTopY - 0.07, chestD * 0.58],
          [side * 0.11, chestTopY - 0.15, chestD * 0.96],
          [side * 0.025, chestTopY - 0.19, chestD * 1.02],
        ],
        [0.14, 0.16, 0.165, 0.145, 0.105],
        [0.048, 0.052, 0.050, 0.044, 0.032],
        mats.grandmaShawl,
        { facingNormal: [side * 0.25, 0.55, 0.8], segments: 14 }
      );
      parts.chest.add(shawlSide);
    }
  }

  if (arch === "girl") {
    // Classic fanned 3D pleated navy skirt!
    const skirtTop = pelvisH1 + 0.01;
    const skirtH = cfg.thighLen * 0.62;
    const pleatGeo = buildPleatedSkirtGeometry(0, -skirtH, waistW * 1.02, waistD * 1.02, waistW * 1.56, waistD * 1.56, 12, 3);
    const pleatMat = mats.girlSkirt.clone();
    pleatMat.side = THREE.DoubleSide;
    const skirtMesh = new THREE.Mesh(pleatGeo, pleatMat);
    skirtMesh.position.y = skirtTop;
    skirtMesh.castShadow = true;
    skirtMesh.receiveShadow = true;
    parts.pelvis.add(skirtMesh);

    // Cream cardigan open front over white blouse center + cute front buttons
    const blouse = createHairLock(
      [
        [0, chestTopY - 0.01, chestD * 0.85],
        [0, (chestTopY + chestBotY) * 0.42, chestD * 1.00],
        [0, chestBotY + 0.03, waistD * 1.01],
      ],
      [0.082, 0.088, 0.078],
      [0.026, 0.026, 0.022],
      mats.girlBlouse,
      { facingNormal: [0, 0, 1], segments: 10 }
    );
    parts.chest.add(blouse);

    // Small ribbon bow at collar
    for (const side of [-1, 1]) {
      const bow = new THREE.Mesh(
        new THREE.SphereGeometry(0.032, 12, 10),
        mats.girlSkirt
      );
      bow.scale.set(1.35, 0.72, 0.45);
      bow.position.set(side * 0.036, chestTopY - 0.01, chestD * 0.93);
      bow.rotation.z = side * -0.25;
      parts.chest.add(bow);
    }
    const bowKnot = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), mats.goldAccent);
    bowKnot.position.set(0, chestTopY - 0.01, chestD * 0.95);
    parts.chest.add(bowKnot);

    // Cardigan front edges & gold buttons
    for (const side of [-1, 1]) {
      const edge = createHairLock(
        [
          [side * 0.075, chestTopY + 0.04, chestD * 0.72],
          [side * 0.095, chestTopY - 0.11, chestD * 0.96],
          [side * 0.082, chestBotY + 0.02, waistD * 1.00],
        ],
        [0.095, 0.105, 0.095],
        [0.032, 0.032, 0.028],
        mats.girlCardigan,
        { facingNormal: [side * 0.25, 0, 1], segments: 10 }
      );
      parts.chest.add(edge);
    }
    for (let i = 0; i < 2; i++) {
      const btn = new THREE.Mesh(new THREE.SphereGeometry(0.016, 12, 10), mats.goldAccent);
      btn.position.set(-0.056, chestTopY - 0.12 - i * 0.10, chestD * 0.99);
      parts.chest.add(btn);
    }

    // Folded blouse collar
    for (const side of [-1, 1]) {
      const col = new THREE.Mesh(
        new RoundedBoxGeometry(0.072, 0.054, 0.026, 2, 0.011),
        mats.girlBlouse
      );
      col.position.set(side * 0.062, chestTopY + 0.005, chestD * 0.64);
      col.rotation.set(0.24, side * 0.30, side * 0.38);
      parts.chest.add(col);
    }

    // Cute twin-bar pastel-gold hairclip on left side of bob
    const clipGroup = new THREE.Group();
    clipGroup.position.set(cfg.headW * 0.36, 0.145, cfg.headD * 0.42);
    clipGroup.rotation.set(0.12, 0.52, -0.42);
    for (let i = 0; i < 2; i++) {
      const bar = new THREE.Mesh(
        new RoundedBoxGeometry(0.095, 0.020, 0.020, 2, 0.008),
        i === 0 ? mats.girlHairclip : mats.jacketTrim
      );
      bar.position.set(i * 0.012, -i * 0.026, i * 0.006);
      clipGroup.add(bar);
    }
    parts.head.add(clipGroup);
  }

  if (arch === "kid") {
    // Oversized warm-gold/amber hoodie: bulkier rounded body + curved rear hood lump + kangaroo pocket + drawstrings
    // Front kangaroo pocket bulge
    const pocket = createHairLock(
      [
        [-0.125, (chestTopY + chestBotY) * 0.45, chestD * 0.90],
        [0, (chestTopY + chestBotY) * 0.40, chestD * 1.04],
        [0.125, (chestTopY + chestBotY) * 0.45, chestD * 0.90],
      ],
      [0.14, 0.16, 0.14],
      [0.045, 0.052, 0.045],
      mats.kidHoodieInner,
      { facingNormal: [0, 0, 1], segments: 10 }
    );
    parts.chest.add(pocket);

    // Curved rear hood lump behind neck (inflated cowl!)
    const hoodGeo = createLoftGeometry(
      [
        { y: -0.075, rx: 0.145, rz: 0.095, zOff: -0.155 },
        { y: 0.01, rx: 0.185, rz: 0.125, zOff: -0.175 },
        { y: 0.095, rx: 0.165, rz: 0.105, zOff: -0.145 },
        { y: 0.145, rx: 0.105, rz: 0.068, zOff: -0.105 },
      ],
      22
    );
    const hoodMesh = new THREE.Mesh(hoodGeo, mats.kidHoodie);
    hoodMesh.position.set(0, chestTopY - 0.06, -0.02);
    hoodMesh.castShadow = true;
    hoodMesh.receiveShadow = true;
    parts.chest.add(hoodMesh);

    // Hood collar rim
    const hoodRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.122, 0.032, 12, 24, Math.PI * 1.25),
      mats.kidHoodieInner
    );
    hoodRim.position.set(0, chestTopY + 0.025, -0.035);
    hoodRim.rotation.set(Math.PI * 0.5, 0.2, 0.38);
    parts.chest.add(hoodRim);

    // Two hanging drawstrings with aglet tips
    for (const side of [-1, 1]) {
      const cord = createHairLock(
        [
          [side * 0.042, chestTopY + 0.02, chestD * 0.72],
          [side * 0.055, chestTopY - 0.05, chestD * 0.95],
          [side * 0.048, chestTopY - 0.13, chestD * 1.01],
        ],
        [0.016, 0.016, 0.015],
        [0.014, 0.014, 0.013],
        mats.girlBlouse,
        { facingNormal: [0, 0, 1], segments: 8, radialSegs: 8 }
      );
      parts.chest.add(cord);
      const aglet = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.010, 0.032, 8), mats.kidCoral);
      aglet.position.set(side * 0.048, chestTopY - 0.145, chestD * 1.015);
      parts.chest.add(aglet);
    }

    // Rounded ribbed hem band
    const hem = new THREE.Mesh(
      new THREE.TorusGeometry(waistW * 0.94, 0.028, 10, 26),
      mats.kidHoodieInner
    );
    hem.position.y = 0.03;
    hem.rotation.x = Math.PI * 0.5;
    hem.scale.set(1.0, 1.0, 0.86);
    parts.spine.add(hem);
  }
}

// ---------------------------------------------------------------------------
// Pug Builder — Smooth Vinyl-Cute Sculpted Pug
// ---------------------------------------------------------------------------
function buildPugArchetype(opts = {}) {
  const mats = makeMaterials("pug", opts.colors || {});
  const root = new THREE.Group();
  root.name = "Chibi_v3_pug";

  const parts = {};
  const sockets = {};

  // Body core (plump rounded vinyl silhouette)
  const body = new THREE.Group();
  body.name = "PugBody";
  body.position.set(0, 0.42, -0.02);
  root.add(body);
  parts.body = body;

  const bodyGeo = createLoftGeometry(
    [
      { y: -0.15, rx: 0.17, rz: 0.25, zOff: -0.02 },
      { y: -0.04, rx: 0.215, rz: 0.315, zOff: -0.01 },
      { y: 0.08, rx: 0.205, rz: 0.30, zOff: 0.01 },
      { y: 0.16, rx: 0.155, rz: 0.22, zOff: 0.03 },
    ],
    24
  );
  const bodyMesh = new THREE.Mesh(bodyGeo, mats.pugCoat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  body.add(bodyMesh);

  // Cute cream chest puff
  const chestPatch = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 16), mats.pugChest);
  chestPatch.scale.set(0.86, 1.15, 0.72);
  chestPatch.position.set(0, 0.04, 0.20);
  chestPatch.castShadow = true;
  body.add(chestPatch);

  // Curled cinnamon-roll tail (spiral tube over rear rump!)
  const tailPts = [];
  for (let i = 0; i <= 22; i++) {
    const t = i / 22;
    const ang = -0.6 + t * Math.PI * 3.15;
    const r = 0.075 * (1.0 - 0.35 * t);
    tailPts.push(
      new THREE.Vector3(
        Math.cos(ang) * r,
        0.145 + Math.sin(ang) * r * 0.92 + 0.025 * t,
        -0.275 - 0.025 * Math.sin(t * Math.PI)
      )
    );
  }
  const tailCurve = new THREE.CatmullRomCurve3(tailPts);
  const tailMesh = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 28, 0.036, 12, false), mats.pugTailCurl);
  tailMesh.castShadow = true;
  tailMesh.receiveShadow = true;
  body.add(tailMesh);
  const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.034, 12, 10), mats.pugCoat);
  tailTip.position.copy(tailPts[tailPts.length - 1]);
  body.add(tailTip);
  parts.tail = tailMesh;

  // Neck / Head pivot
  const neck = new THREE.Group();
  neck.name = "PugNeck";
  neck.position.set(0, 0.22, 0.18);
  body.add(neck);
  parts.neck = neck;

  const head = new THREE.Group();
  head.name = "PugHead";
  head.position.set(0, 0.09, 0.04);
  neck.add(head);
  parts.head = head;

  // Slightly squished rounded vinyl pug head (via RoundedBoxGeometry sculpt)
  const headGeo = makeSculptedHeadGeometry(0.36, 0.31, 0.33, 4, 0.14, (x, y, z) => [x, y, z]);
  const headMesh = new THREE.Mesh(headGeo, mats.pugCoat);
  headMesh.name = "PugHeadSculpted";
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  head.add(headMesh);
  parts.headMesh = headMesh;

  // Deep espresso brow/mask contours + cute forehead wrinkle ridges
  for (const side of [-1, 1]) {
    const maskPatch = new THREE.Mesh(new THREE.SphereGeometry(0.072, 16, 12), mats.pugMask);
    maskPatch.scale.set(1.15, 0.95, 0.48);
    maskPatch.position.set(side * 0.095, 0.058, 0.148);
    head.add(maskPatch);

    // Cute forehead wrinkle mound above eye
    const wrinkle = new THREE.Mesh(new THREE.SphereGeometry(0.038, 14, 10), mats.pugWrinkle);
    wrinkle.scale.set(1.35, 0.58, 0.65);
    wrinkle.position.set(side * 0.072, 0.118, 0.145);
    wrinkle.rotation.z = side * 0.42;
    head.add(wrinkle);
  }

  // Darker rounded muzzle (espresso)
  const muzzleGeo = createLoftGeometry(
    [
      { y: -0.048, rx: 0.086, rz: 0.068, zOff: 0.142 },
      { y: -0.006, rx: 0.098, rz: 0.078, zOff: 0.155 },
      { y: 0.038, rx: 0.082, rz: 0.068, zOff: 0.150 },
    ],
    20
  );
  const muzzle = new THREE.Mesh(muzzleGeo, mats.pugMask);
  muzzle.castShadow = true;
  muzzle.receiveShadow = true;
  head.add(muzzle);

  // Cute pouty lower jaw / jowl puff
  const jowl = new THREE.Mesh(new THREE.SphereGeometry(0.068, 16, 12), mats.pugMask);
  jowl.scale.set(1.22, 0.62, 0.85);
  jowl.position.set(0, -0.052, 0.165);
  head.add(jowl);

  // Tiny glossy black nose button
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.024, 14, 12), mats.pugNose);
  nose.scale.set(1.22, 0.86, 0.88);
  nose.position.set(0, 0.002, 0.228);
  head.add(nose);

  // Cute pink tongue hint peeking slightly
  const tongue = new THREE.Mesh(new THREE.SphereGeometry(0.026, 14, 10), mats.pugTongue);
  tongue.scale.set(0.92, 0.42, 1.15);
  tongue.position.set(0, -0.066, 0.205);
  tongue.rotation.x = 0.24;
  head.add(tongue);
  parts.tongue = tongue;

  // Expressive glossy dark eyes + 3D white highlight dots (shiftable with lookX/lookY!)
  const eyeHighlights = [];
  const eyeLids = [];
  for (const side of [-1, 1]) {
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(side * 0.098, 0.068, 0.166);
    head.add(eyeGroup);

    const eyeBall = new THREE.Mesh(new THREE.SphereGeometry(0.036, 18, 14), mats.pugEyeGloss);
    eyeBall.scale.set(0.98, 1.04, 0.85);
    eyeGroup.add(eyeBall);

    // Dual 3D white highlight dots
    const hl1 = new THREE.Mesh(
      new THREE.SphereGeometry(0.011, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    hl1.scale.set(0.9, 1.15, 0.65);
    hl1.position.set(-0.012, 0.014, 0.032);
    eyeGroup.add(hl1);

    const hl2 = new THREE.Mesh(
      new THREE.SphereGeometry(0.0055, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    hl2.position.set(0.012, -0.010, 0.033);
    eyeGroup.add(hl2);
    eyeHighlights.push({ hl1, hl2, baseX: hl1.position.x, baseY: hl1.position.y });

    // Cute eyelid blink shell (scaled on Y during blink)
    const lid = new THREE.Mesh(
      new THREE.SphereGeometry(0.039, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
      mats.pugCoat
    );
    lid.position.set(0, 0.002, 0.002);
    lid.scale.set(1.0, 0.08, 0.96);
    lid.visible = false;
    eyeGroup.add(lid);
    eyeLids.push(lid);
  }
  parts.eyeHighlights = eyeHighlights;
  parts.eyeLids = eyeLids;

  // Folded triangular floppy ears (deep espresso)
  const ears = [];
  for (const side of [-1, 1]) {
    const earPivot = new THREE.Group();
    earPivot.position.set(side * 0.155, 0.138, -0.01);
    head.add(earPivot);

    const earLock = createHairLock(
      [
        [0, 0.015, 0],
        [side * 0.065, 0.025, -0.01],
        [side * 0.115, -0.045, -0.008],
        [side * 0.105, -0.115, 0.006],
      ],
      [0.085, 0.118, 0.102, 0.045],
      [0.034, 0.044, 0.038, 0.018],
      mats.pugMask,
      { facingNormal: [0, 0, 1], segments: 10 }
    );
    earPivot.add(earLock);
    ears.push(earPivot);
  }
  parts.ears = ears;

  // 4 Articulated Stubby Legs + Rounded Paws (paw bottoms at y = 0.0 exact)
  // Body center y = 0.42; leg hip/shoulder pivots on body local space:
  //   Front legs: y = -0.075, z = +0.16, x = ±0.135
  //   Back legs:  y = -0.075, z = -0.19, x = ±0.140
  const pugLegs = [];
  const legDefs = [
    { name: "legFL", x: 0.132, y: -0.07, z: 0.165, isBack: false },
    { name: "legFR", x: -0.132, y: -0.07, z: 0.165, isBack: false },
    { name: "legBL", x: 0.138, y: -0.07, z: -0.195, isBack: true },
    { name: "legBR", x: -0.138, y: -0.07, z: -0.195, isBack: true },
  ];
  for (const ld of legDefs) {
    const hip = new THREE.Group();
    hip.name = ld.name;
    hip.position.set(ld.x, ld.y, ld.z);
    body.add(hip);

    // Haunch/shoulder ball
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.074, 14, 10), mats.pugCoat);
    ball.scale.set(0.95, 1.15, 1.25);
    hip.add(ball);

    // Stubby upper leg
    const upperLen = 0.145;
    const upper = new THREE.Mesh(createLimbGeometry(upperLen, 0.062, 0.058, 14), mats.pugCoat);
    upper.castShadow = true;
    upper.receiveShadow = true;
    hip.add(upper);

    // Knee/ankle pivot + lower leg
    const lowerPivot = new THREE.Group();
    lowerPivot.position.set(0, -upperLen, 0);
    hip.add(lowerPivot);

    const lowerLen = 0.14;
    const lower = new THREE.Mesh(createLimbGeometry(lowerLen, 0.056, 0.052, 14), mats.pugCoat);
    lower.castShadow = true;
    lowerPivot.add(lower);

    // Rounded paw pad at y = -(lowerLen + 0.045) => world y = 0.42 - 0.07 - 0.145 - 0.14 - 0.065 = 0.000!
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.062, 16, 12), mats.pugChest);
    paw.scale.set(0.96, 0.68, 1.24);
    paw.position.set(0, -lowerLen - 0.024, 0.025);
    paw.castShadow = true;
    paw.receiveShadow = true;
    lowerPivot.add(paw);

    // Tiny dark vinyl toe bumps
    for (const tx of [-0.022, 0.022]) {
      const toe = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6), mats.pugMask);
      toe.position.set(tx, -lowerLen - 0.022, 0.088);
      lowerPivot.add(toe);
    }

    pugLegs.push({ hip, lowerPivot, isBack: ld.isBack, name: ld.name });
  }
  parts.legs = pugLegs;

  // Sockets for uniform API
  const makeSock = (name, parent, x, y, z) => {
    const o = new THREE.Object3D();
    o.name = name;
    o.position.set(x, y, z);
    parent.add(o);
    sockets[name] = o;
    return o;
  };
  makeSock("handL", pugLegs[0].hip, 0, -0.34, 0.03);
  makeSock("handR", pugLegs[1].hip, 0, -0.34, 0.03);
  makeSock("wristR", pugLegs[1].hip, 0, -0.22, 0.03);
  makeSock("chestCarry", body, 0, 0.08, 0.0);
  makeSock("shoulderL", body, 0.18, 0.16, 0.05);
  makeSock("headTop", head, 0, 0.18, 0.0);
  makeSock("eyesWorld", head, 0, 0.068, 0.10);

  // Pug face controller proxy (drives 3D eye highlights, blink lids, tongue & head pitch)
  let curExpr = "neutral";
  let curLookX = 0;
  let curLookY = 0;
  const pugFace = {
    isPug3D: true,
    canvas: null,
    texture: null,
    draw(expr = "neutral", lookX = 0, lookY = 0, blinkAmt = 0) {
      curExpr = expr || "neutral";
      curLookX = Math.max(-1, Math.min(1, +lookX || 0));
      curLookY = Math.max(-1, Math.min(1, +lookY || 0));
      const bl = Math.max(0, Math.min(1, +blinkAmt || 0));
      const closed = curExpr === "blink" || curExpr === "happy_closed" || bl > 0.65;
      const happy = curExpr === "happy_closed" || curExpr === "warm_smile" || curExpr === "smirk";
      const shock = curExpr === "shock_O" || curExpr === "gasp" || curExpr === "alert";

      for (const lid of eyeLids) {
        lid.visible = closed;
        lid.scale.y = closed ? 0.96 : 0.08;
      }
      for (const eh of eyeHighlights) {
        eh.hl1.visible = !closed;
        eh.hl2.visible = !closed;
        eh.hl1.position.x = eh.baseX + curLookX * 0.008;
        eh.hl1.position.y = eh.baseY + curLookY * 0.008;
        eh.hl2.position.x = -eh.baseX * 0.85 + curLookX * 0.007;
        eh.hl2.position.y = eh.baseY * 0.68 + curLookY * 0.007;
      }
      // Ears perk up when alert/shock, droop gently when sad/sleepy
      for (let i = 0; i < ears.length; i++) {
        const side = i === 0 ? 1 : -1;
        ears[i].rotation.z = shock ? side * 0.32 : happy ? side * 0.18 : curExpr === "soft_sad" ? -side * 0.16 : 0;
      }
      tongue.scale.set(0.92, shock ? 0.9 : happy ? 0.52 : 0.40, 1.15);
      tongue.position.y = shock ? -0.072 : -0.065;
      return null;
    },
  };

  return {
    archetype: "pug",
    root,
    parts,
    sockets,
    face: pugFace,
    height: ARCHETYPES_V3.pug.height,
    meta: { ...CHIBI_META.pug },
    _mats: mats,
    _isPug: true,
    _rest: {},
  };
}

// ---------------------------------------------------------------------------
// Main Character Factory for Human Vinyl-Chibi Archetypes
// ---------------------------------------------------------------------------
function buildHumanArchetype(archetype, opts = {}) {
  const meta = ARCHETYPES_V3[archetype] || ARCHETYPES_V3.hero;
  const customColors = opts.colors || {};
  const mats = makeMaterials(archetype, customColors);

  // Archetype body proportion tuning (clean exact skeleton stack — zero gap!)
  // Standard hero: total ~2.00u, headH ~0.59 -> 3.33 heads tall
  // Dad: taller slim ~2.14u -> 3.55 heads tall
  // Grandma: cozy ~1.88u -> 3.30 heads tall
  // Girl: petite sister ~1.84u -> 3.30 heads tall
  // Kid: cute chibi ~1.50u -> 2.75 heads tall
  const prop = {
    hero: {
      headW: 0.62, headH: 0.59, headD: 0.57,
      pelvisY: 0.74, spineLocalY: 0.06, spineLen: 0.28,
      chestLocalY: 0.28, chestH: 0.42,
      neckLocalY: 0.22, headLocalY: 0.36,
      scaleW: 1.00, armLenScale: 1.0, armRad: 0.064,
    },
    dad: {
      headW: 0.60, headH: 0.585, headD: 0.55,
      pelvisY: 0.81, spineLocalY: 0.06, spineLen: 0.28,
      chestLocalY: 0.29, chestH: 0.43,
      neckLocalY: 0.23, headLocalY: 0.40,
      scaleW: 0.93, armLenScale: 1.03, armRad: 0.062,
    },
    grandma: {
      headW: 0.61, headH: 0.57, headD: 0.56,
      pelvisY: 0.69, spineLocalY: 0.05, spineLen: 0.25,
      chestLocalY: 0.24, chestH: 0.38,
      neckLocalY: 0.20, headLocalY: 0.35,
      scaleW: 0.98, armLenScale: 0.96, armRad: 0.064,
    },
    girl: {
      headW: 0.60, headH: 0.555, headD: 0.55,
      pelvisY: 0.68, spineLocalY: 0.05, spineLen: 0.24,
      chestLocalY: 0.23, chestH: 0.37,
      neckLocalY: 0.19, headLocalY: 0.35,
      scaleW: 0.92, armLenScale: 0.95, armRad: 0.058,
    },
    kid: {
      headW: 0.64, headH: 0.555, headD: 0.58,
      pelvisY: 0.46, spineLocalY: 0.04, spineLen: 0.20,
      chestLocalY: 0.19, chestH: 0.34,
      neckLocalY: 0.18, headLocalY: 0.30,
      scaleW: 1.12, armLenScale: 0.86, armRad: 0.062,
    },
  }[archetype];

  const hw = prop.headW * 0.5;
  const hh = prop.headH * 0.5;
  const hd = prop.headD * 0.5;

  // Vertical skeleton coordinates (root Y space)
  const shoeScale = archetype === "kid" ? 0.94 : archetype === "dad" ? 0.98 : archetype === "girl" ? 0.88 : 0.92;
  const ankleDrop = 0.125 * shoeScale;
  const pelvisY = prop.pelvisY;
  const hipYLocal = -0.02;
  const hipWorldY = pelvisY + hipYLocal;
  const legSpan = Math.max(0.24, hipWorldY - ankleDrop);
  const thighLen = legSpan * 0.56;
  const calfLen = legSpan * 0.44;

  const chestWorldY = pelvisY + prop.spineLocalY + prop.chestLocalY;
  const neckWorldY = chestWorldY + prop.neckLocalY;
  const headWorldY = neckWorldY + prop.headLocalY;
  const neckHeadSpan = Math.max(0.12, prop.neckLocalY + prop.headLocalY - hh * 0.56);

  // Waist ~0.64x head width (slim tapered vinyl torso!)
  const waistRx = 0.64 * prop.headW * prop.scaleW * 0.50;
  const waistRz = waistRx * 0.84;
  const chestRx = (archetype === "kid" ? 0.84 : 0.78) * prop.headW * prop.scaleW * 0.50;
  const chestRz = chestRx * 0.84;
  const pelvisH = 0.22;

  // Create Face CanvasTexture
  const face = createAnimeFace({
    eyePalette: meta.eyePalette,
    faceStyle: meta.faceStyle,
    eyeScale: archetype === "kid" ? 1.05 : archetype === "girl" ? 1.02 : 1.0,
  });

  // Build Skeleton Hierarchy
  const root = new THREE.Group();
  root.name = `Chibi_v3_${archetype}`;

  const pelvis = new THREE.Group();
  pelvis.name = "Pelvis";
  pelvis.position.set(0, pelvisY, 0);
  root.add(pelvis);

  const spine = new THREE.Group();
  spine.name = "Spine";
  spine.position.set(0, prop.spineLocalY, 0);
  pelvis.add(spine);

  const chest = new THREE.Group();
  chest.name = "Chest";
  chest.position.set(0, prop.chestLocalY, 0);
  spine.add(chest);

  const neck = new THREE.Group();
  neck.name = "Neck";
  neck.position.set(0, prop.neckLocalY, 0);
  chest.add(neck);

  const head = new THREE.Group();
  head.name = "HeadPivot";
  head.position.set(0, prop.headLocalY, 0.012);
  neck.add(head);

  const parts = {
    pelvis, spine, chest, neck, head,
    headW: prop.headW, headH: prop.headH, headD: prop.headD,
  };

  // Build Sculpted Head + Curved Face Patch
  buildSculptedHead(parts, mats, {
    width: prop.headW,
    height: prop.headH,
    depth: prop.headD,
    face,
    faceWrapAngle: 0.80,
    faceWidth: prop.headW * 0.85,
    faceHeight: prop.headH * 0.85,
    faceYOffset: -0.016,
    withFacePatch: true,
    earScale: archetype === "kid" ? 0.96 : 1.0,
    noseScale: archetype === "kid" ? 0.92 : 1.0,
  });

  // Build Hair Layers
  const hairStyle =
    archetype === "hero" ? "spiky"
      : archetype === "dad" ? "parted"
      : archetype === "grandma" ? "bun"
      : archetype === "girl" ? "bob"
      : "messy";
  const hairInfo = addHairCap(head, mats, {
    width: prop.headW,
    height: prop.headH,
    depth: prop.headD,
    style: hairStyle,
  });
  parts.hairGroup = hairInfo.hairGroup;
  parts.sideLocksL = hairInfo.sideLocksL;
  parts.sideLocksR = hairInfo.sideLocksR;

  // Build Torso + Layered Clothing
  buildTorsoAndClothes(archetype, parts, mats, {
    pelvisH,
    waistW: waistRx,
    waistD: waistRz,
    chestW: chestRx,
    chestD: chestRz,
    spineLen: prop.spineLen,
    chestH: prop.chestH,
    neckHeadSpan,
    scaleW: prop.scaleW,
    headW: prop.headW,
    headH: prop.headH,
    headD: prop.headD,
    thighLen,
    calfLen,
  });

  // Build Hero 6-Segment Articulated Flowing Scarf
  if (archetype === "hero") {
    buildHeroScarf(parts, mats, prop.chestH);
  }

  // Build Arms
  const shoulderX = chestRx * 0.94 + prop.armRad * 0.56;
  const shoulderY = prop.chestH * 0.38;
  const upperArmLen = 0.265 * prop.armLenScale;
  const foreArmLen = 0.235 * prop.armLenScale;
  const sleeveMat =
    archetype === "hero" ? mats.jacketNavy
      : archetype === "dad" ? mats.dadShirt
      : archetype === "grandma" ? mats.grandmaCardigan
      : archetype === "girl" ? mats.girlCardigan
      : mats.kidHoodie;
  const cuffMat = sleeveMat;

  for (const side of [1, -1]) {
    buildArm(side, parts, mats, {
      shoulderX,
      shoulderY,
      upperLen: upperArmLen,
      foreLen: foreArmLen,
      armRadius: prop.armRad,
      sleeveMat,
      cuffMat,
      skinMat: mats.skin,
      handScale: archetype === "kid" ? 0.94 : 1.0,
      hasBracelet: archetype === "hero" && side === -1, // RIGHT wrist (-X)
    });
  }

  // Build Legs & Sculpted Shoes
  const hipX = waistRx * 0.46;
  const thighRad = waistRx * 0.42;
  const calfRad = waistRx * 0.35;
  const pantsMat =
    archetype === "hero" ? mats.joggerDark
      : archetype === "dad" ? mats.dadSlacks
      : archetype === "grandma" ? mats.grandmaSkirt
      : archetype === "girl" ? mats.skin
      : mats.skin;
  const sockMat = archetype === "girl" ? mats.girlSock : null;
  const shoeStyle =
    archetype === "hero" ? "sneaker"
      : archetype === "dad" ? "oxford"
      : archetype === "girl" ? "maryjane"
      : archetype === "kid" ? "sneaker"
      : "oxford";

  for (const side of [1, -1]) {
    buildLeg(side, parts, mats, {
      hipX,
      hipY: hipYLocal,
      thighLen,
      calfLen,
      ankleDrop,
      thighRadius: thighRad,
      calfRadius: calfRad,
      pantsMat,
      sockMat,
      shoeStyle,
      shoeScale,
    });
  }

  // Sockets
  const makeSock = (name, parent, x, y, z) => {
    const s = new THREE.Object3D();
    s.name = name;
    s.position.set(x, y, z);
    parent.add(s);
    return s;
  };
  const sockets = {
    handR: parts.handSocketR,
    handL: parts.handSocketL,
    wristR: parts.wristSocketR,
    chestCarry: makeSock("chestCarry", chest, 0, -0.02, chestRz * 1.18),
    shoulderL: makeSock("shoulderL", chest, shoulderX, shoulderY + 0.04, 0),
    headTop: makeSock("headTop", head, 0, hh + 0.02, 0),
    eyesWorld: makeSock("eyesWorld", head, 0, -0.018, hd * 0.36),
  };
  parts.sockets = sockets;

  // Compute exact visual height from bounding boxes later after initial pose
  const restRot = {
    pelvis: pelvis.rotation.clone(),
    spine: spine.rotation.clone(),
    chest: chest.rotation.clone(),
    neck: neck.rotation.clone(),
    head: head.rotation.clone(),
    upperArmL: parts.upperArmL.rotation.clone(),
    upperArmR: parts.upperArmR.rotation.clone(),
    forearmL: parts.forearmL.rotation.clone(),
    forearmR: parts.forearmR.rotation.clone(),
    handL: parts.handL.rotation.clone(),
    handR: parts.handR.rotation.clone(),
    thighL: parts.thighL.rotation.clone(),
    thighR: parts.thighR.rotation.clone(),
    calfL: parts.calfL.rotation.clone(),
    calfR: parts.calfR.rotation.clone(),
    footL: parts.footL.rotation.clone(),
    footR: parts.footR.rotation.clone(),
  };

  return {
    archetype,
    root,
    parts,
    sockets,
    face,
    height: meta.height,
    meta: { ...CHIBI_META[archetype] },
    _mats: mats,
    _isPug: false,
    _rest: {
      pelvisY,
      headPivotY: headWorldY,
      restRot,
      headW: prop.headW,
    },
  };
}

// ---------------------------------------------------------------------------
// Core Rig & Acting API Factory
// ---------------------------------------------------------------------------
export function createChibiCharacter(archetype = "hero", opts = {}) {
  const ch = archetype === "pug" ? buildPugArchetype(opts) : buildHumanArchetype(archetype, opts);
  const { root, parts, sockets, face } = ch;

  // State for secondary cloth/hair physics & look telemetry
  const secState = {
    time: 0,
    lagX: 0,
    lagY: 0,
    lagZ: 0,
    phase: 0,
    initialized: false,
  };
  const lookState = {
    yawDeg: 0,
    pitchDeg: 0,
    headYawDelta: 0,
    neckYawDelta: 0,
    chestYawDelta: 0,
    lookX: 0,
    lookY: 0,
    resolved: false,
  };
  let braceletGlow = 0.65;
  let currentExpr = "neutral";

  function applyRotDeg(obj, degArr) {
    if (!degArr) return;
    obj.rotation.set(degArr[0] * DEG, degArr[1] * DEG, degArr[2] * DEG);
  }

  function addRotDeg(obj, degArr) {
    if (!degArr) return;
    obj.rotation.x += degArr[0] * DEG;
    obj.rotation.y += degArr[1] * DEG;
    obj.rotation.z += degArr[2] * DEG;
  }

  // -------------------------------------------------------------------------
  // 1. Armature Ear-Code LookAt (independent eye-dart + head/neck/chest 3D point tracking)
  // -------------------------------------------------------------------------
  function lookAtWorld(worldPos, optsLook = {}) {
    const target = worldPos && worldPos.isVector3
      ? worldPos.clone()
      : new THREE.Vector3(worldPos[0] ?? 0, worldPos[1] ?? 0, worldPos[2] ?? 1);
    const weight = optsLook.weight ?? 1;
    const eyeWeight = optsLook.eyeWeight ?? 1;
    const headWeight = optsLook.headWeight ?? 0.72;
    const neckWeight = optsLook.neckWeight ?? 0.28;
    const chestWeight = optsLook.chestWeight ?? 0.14;

    // Clear any previous lookAt offsets (stateless/idempotent)
    if (lookState.resolved && !ch._isPug && parts.chest && parts.neck && parts.head) {
      parts.chest.rotation.x -= lookState.chestPitchDelta || 0;
      parts.chest.rotation.y -= lookState.chestYawDelta || 0;
      parts.chest.rotation.z -= lookState.chestRollDelta || 0;
      parts.neck.rotation.x -= lookState.neckPitchDelta || 0;
      parts.neck.rotation.y -= lookState.neckYawDelta || 0;
      parts.head.rotation.x -= lookState.headPitchDelta || 0;
      parts.head.rotation.y -= lookState.headYawDelta || 0;
      parts.head.rotation.z -= lookState.headRollDelta || 0;
      lookState.chestPitchDelta = lookState.chestYawDelta = lookState.chestRollDelta = 0;
      lookState.neckPitchDelta = lookState.neckYawDelta = 0;
      lookState.headPitchDelta = lookState.headYawDelta = lookState.headRollDelta = 0;
    }

    root.updateMatrixWorld(true);

    if (ch._isPug) {
      // Pug: turn head/neck/ears + shift 3D eye highlights toward target
      const headWorld = new THREE.Vector3();
      parts.head.getWorldPosition(headWorld);
      const dirWorld = target.clone().sub(headWorld);
      const parentWorldQuat = new THREE.Quaternion();
      parts.body.getWorldQuaternion(parentWorldQuat);
      const dirLocal = dirWorld.clone().applyQuaternion(parentWorldQuat.invert());
      const rawYaw = Math.atan2(dirLocal.x, dirLocal.z);
      const rawPitch = -Math.atan2(dirLocal.y, Math.hypot(dirLocal.x, dirLocal.z));
      const totYaw = Math.max(-55 * DEG, Math.min(55 * DEG, rawYaw)) * weight;
      const totPitch = Math.max(-28 * DEG, Math.min(28 * DEG, rawPitch)) * weight;

      const chestFrac = Math.min(0.15, chestWeight);
      const rem = 1 - chestFrac;
      const wSum = Math.max(0.001, headWeight + neckWeight);
      const neckFrac = (neckWeight / wSum) * rem;
      const headFrac = (headWeight / wSum) * rem;

      parts.body.rotation.y += totYaw * chestFrac;
      parts.neck.rotation.y += totYaw * neckFrac;
      parts.neck.rotation.x += totPitch * neckFrac;
      parts.head.rotation.y += totYaw * headFrac;
      parts.head.rotation.x += totPitch * headFrac;

      const resYaw = (rawYaw * weight) - totYaw;
      const resPitch = (rawPitch * weight) - totPitch;
      const lookX = Math.max(-1, Math.min(1, (resYaw / (0.42)) )) * eyeWeight;
      const lookY = Math.max(-1, Math.min(1, (resPitch / (0.36)) )) * eyeWeight + (optsLook.eyeBiasX ?? 0);
      const finalLookX = Math.max(-1, Math.min(1, lookX + (optsLook.eyeBiasX ?? 0)));
      const finalLookY = Math.max(-1, Math.min(1, lookY + (optsLook.eyeBiasY ?? 0)));
      face.draw(optsLook.expr || currentExpr, finalLookX, finalLookY, optsLook.blink ?? 0, 0.5, 1.0);

      lookState.yawDeg = (totYaw / DEG);
      lookState.pitchDeg = (totPitch / DEG);
      lookState.lookX = finalLookX;
      lookState.lookY = finalLookY;
      lookState.resolved = true;
      root.updateMatrixWorld(true);
      return lookState;
    }

    // Human rig: compute vector from actual eye height (sockets.eyesWorld) to worldPos in chest base frame
    const eyePivot = sockets.eyesWorld || parts.neck;
    const eyeWorldPos = new THREE.Vector3();
    eyePivot.getWorldPosition(eyeWorldPos);
    const dirWorld = target.clone().sub(eyeWorldPos);

    // Base parent quaternion: chest's parent (spine) world quat so chest can also contribute
    const baseQuat = new THREE.Quaternion();
    parts.spine.getWorldQuaternion(baseQuat);
    const dirBase = dirWorld.clone().applyQuaternion(baseQuat.clone().invert());

    // Determine angle from chest forward direction
    const rawYaw = Math.atan2(dirBase.x, dirBase.z);
    const rawPitch = -Math.atan2(dirBase.y, Math.hypot(dirBase.x, dirBase.z));

    // Clamp safely to [-70°, +70°] yaw and [-32°, +32°] pitch
    const totalYaw = Math.max(-70 * DEG, Math.min(70 * DEG, rawYaw)) * weight;
    const totalPitch = Math.max(-32 * DEG, Math.min(32 * DEG, rawPitch)) * weight;

    // Distribute cleanly across chest, neck, head proportional to weights
    const cw = Math.max(0, Math.min(0.45, chestWeight));
    const rem = 1.0 - cw;
    const hwN = Math.max(0, headWeight);
    const nwN = Math.max(0, neckWeight);
    const sumHN = hwN + nwN;

    let chestYaw, neckYaw, headYaw;
    let chestPitch, neckPitch, headPitch;
    if (sumHN > 1e-4) {
      const neckFrac = (nwN / sumHN) * rem;
      const headFrac = (hwN / sumHN) * rem;
      chestYaw = totalYaw * cw;
      neckYaw = totalYaw * neckFrac;
      headYaw = totalYaw * headFrac;
      chestPitch = totalPitch * cw * 0.65;
      neckPitch = totalPitch * neckFrac * 0.85;
      headPitch = totalPitch * headFrac * 1.06;
    } else {
      // Pure eye-dart mode (head/neck/chest weights all 0)
      chestYaw = neckYaw = headYaw = 0;
      chestPitch = neckPitch = headPitch = 0;
    }

    const headRoll = -headYaw * 0.08; // subtle expressive head tilt into turn

    parts.chest.rotation.y += chestYaw;
    parts.chest.rotation.x += chestPitch;
    parts.neck.rotation.y += neckYaw;
    parts.neck.rotation.x += neckPitch;
    parts.head.rotation.y += headYaw;
    parts.head.rotation.x += headPitch;
    parts.head.rotation.z += headRoll;

    // Compute residual angle not covered by head/neck/chest -> independent eye dart!
    const appliedYaw = chestYaw + neckYaw + headYaw;
    const appliedPitch = chestPitch + neckPitch + headPitch;
    const resYaw = (rawYaw * weight) - appliedYaw;
    const resPitch = (rawPitch * weight) - appliedPitch;

    // If pure eye-dart mode (all head weights 0), map full raw angle to lookX/lookY
    const denomYaw = sumHN > 1e-4 ? 0.48 : 0.50;
    const denomPitch = sumHN > 1e-4 ? 0.36 : 0.45;

    const lookX = Math.max(-1, Math.min(1, resYaw / denomYaw)) * eyeWeight;
    const lookY = Math.max(-1, Math.min(1, resPitch / denomPitch)) * eyeWeight;
    const finalLookX = Math.max(-1, Math.min(1, lookX + (optsLook.eyeBiasX ?? 0)));
    const finalLookY = Math.max(-1, Math.min(1, lookY + (optsLook.eyeBiasY ?? 0)));

    face.draw(
      optsLook.expr || currentExpr,
      finalLookX,
      finalLookY,
      optsLook.blink ?? 0,
      optsLook.blush,
      optsLook.pupilScale ?? 1.0
    );

    // Update telemetry
    lookState.yawDeg = +(appliedYaw / DEG).toFixed(2);
    lookState.pitchDeg = +(appliedPitch / DEG).toFixed(2);
    lookState.chestYawDelta = chestYaw;
    lookState.chestPitchDelta = chestPitch;
    lookState.chestRollDelta = 0;
    lookState.neckYawDelta = neckYaw;
    lookState.neckPitchDelta = neckPitch;
    lookState.headYawDelta = headYaw;
    lookState.headPitchDelta = headPitch;
    lookState.headRollDelta = headRoll;
    lookState.rawYawDeg = +(rawYaw / DEG).toFixed(2);
    lookState.rawPitchDeg = +(rawPitch / DEG).toFixed(2);
    lookState.lookX = +finalLookX.toFixed(3);
    lookState.lookY = +finalLookY.toFixed(3);
    lookState.resolved = true;

    root.updateMatrixWorld(true);
    return lookState;
  }

  // -------------------------------------------------------------------------
  // 2. Secondary Motion (6-segment flowing scarf + side-lock sway)
  // -------------------------------------------------------------------------
  function updateSecondary(dt = 0.016, velVec = null, headAngVel = null, optsSec = {}) {
    const step = Math.max(0.001, Math.min(0.08, Math.abs(dt) || 0.016));
    const snap = Boolean(optsSec.snap) || dt <= 0;
    let vLocal = new THREE.Vector3();
    if (velVec) {
      if (Array.isArray(velVec)) vLocal.set(velVec[0] || 0, velVec[1] || 0, velVec[2] || 0);
      else vLocal.copy(velVec);
      const invRootQ = root.quaternion.clone().invert();
      vLocal.applyQuaternion(invRootQ);
    }
    const speed = vLocal.length();
    secState.time += step;
    secState.phase += step * (2.6 + Math.min(6.0, speed * 0.85));
    const speedNorm = Math.min(1.6, speed / 3.2);

    // Target trail lag opposite motion
    const targetLagZ = -Math.max(-1.4, Math.min(1.4, vLocal.z / 3.0));
    const targetLagX = -Math.max(-1.2, Math.min(1.2, vLocal.x / 2.6));
    const targetLift = Math.max(0, Math.min(1.25, (vLocal.y * 0.35 + speed * 0.22) / 1.6));
    const lerpRate = snap ? 1.0 : Math.min(1.0, step * 7.5);
    secState.lagX += (targetLagX - secState.lagX) * lerpRate;
    secState.lagY += (targetLift - secState.lagY) * lerpRate;
    secState.lagZ += (targetLagZ - secState.lagZ) * lerpRate;

    const phase = optsSec.time !== undefined ? optsSec.time * 4.2 : secState.phase;

    // 1. Flowing 6-segment scarf (hero)
    if (parts.scarfSegments && parts.scarfSegments.length) {
      const segs = parts.scarfSegments;
      const n = segs.length;
      for (let i = 0; i < n; i++) {
        const f = i / (n - 1);
        // Base drape + trailing lift + sinusoidal cloth flutter wave
        const flutterAmp = 0.11 + 0.16 * speedNorm;
        const wave = Math.sin(phase - i * 0.92) * flutterAmp;
        const wave2 = Math.cos(phase * 0.73 - i * 0.68) * (0.06 + 0.09 * speedNorm);
        // Positive rotation.x lifts trailing -Z ribbon upward (+Y)!
        const baseDrape = -0.28 + f * 0.14;
        const trailLift = (0.28 + 0.42 * f) * secState.lagY + (0.18 + 0.12 * f) * speedNorm;
        const rx = baseDrape + trailLift + wave * (0.75 + 0.35 * f);
        // Local yaw sway opposite lateral velocity & wave
        const ry = -secState.lagX * (0.20 + 0.20 * f) + (wave2 * 0.65) * (0.6 + 0.5 * f);
        // Slight roll twist for ribbon cloth dimensionality
        const rz = Math.sin(phase * 0.65 - i * 0.55) * (0.12 + 0.18 * speedNorm) + secState.lagX * 0.14 * (0.4 + f);
        segs[i].rotation.set(
          Math.max(-0.55, Math.min(1.25, rx)),
          Math.max(-0.65, Math.min(0.65, ry)),
          Math.max(-0.55, Math.min(0.55, rz))
        );
      }
      if (parts.scarfFrontTail) {
        parts.scarfFrontTail.rotation.x = Math.sin(phase * 0.85) * 0.08 * (0.6 + speedNorm);
        parts.scarfFrontTail.rotation.z = -secState.lagX * 0.14 + Math.cos(phase * 0.7) * 0.04;
      }
    }

    // 2. Subtle cheek side-lock sway (human)
    if (parts.sideLocksL && parts.sideLocksR) {
      let hy = 0;
      if (typeof headAngVel === "number") hy = headAngVel;
      else if (headAngVel && headAngVel.isVector3) hy = headAngVel.y;
      else if (Array.isArray(headAngVel)) hy = headAngVel[1] || 0;

      const swayBase = Math.sin(phase * 0.72) * 0.035 + Math.cos(phase * 1.1) * 0.015;
      const velSwayX = -secState.lagX * 0.13 - Math.max(-0.35, Math.min(0.35, hy * 0.06));
      const velSwayZ = 0.05 * speedNorm + Math.sin(phase * 0.9) * 0.03 * speedNorm;

      parts.sideLocksL.rotation.set(velSwayZ, 0, swayBase + velSwayX);
      parts.sideLocksR.rotation.set(velSwayZ, 0, -swayBase + velSwayX);
    }

    // 3. Pug tail wag & ear bounce
    if (ch._isPug && parts.tail) {
      parts.tail.rotation.y = Math.sin(phase * 2.2) * (0.14 + 0.18 * speedNorm);
    }

    secState.initialized = true;
  }

  // -------------------------------------------------------------------------
  // 3. Bracelet Glow Controller
  // -------------------------------------------------------------------------
  function setBraceletGlow(intensity = 1.0, colorHex = null) {
    braceletGlow = Math.max(0, intensity);
    if (!parts.bracelet || !parts.braceletMats) return;
    const { glowMat, coreMat } = parts.braceletMats;
    if (colorHex) {
      const c = srgb(colorHex);
      glowMat.emissive.copy(c);
      coreMat.emissive.copy(c).lerp(srgb("#FFFFFF"), 0.35);
    }
    glowMat.emissiveIntensity = 0.55 + braceletGlow * 1.35;
    coreMat.emissiveIntensity = 1.2 + braceletGlow * 2.35;
    if (parts.braceletLight) {
      parts.braceletLight.intensity = 0.25 + braceletGlow * 2.15;
      parts.braceletLight.distance = 1.6 + braceletGlow * 0.9;
    }
  }

  // -------------------------------------------------------------------------
  // 4. Pose Controller
  // -------------------------------------------------------------------------
  function setPose(poseSpec = {}) {
    if (ch._isPug) {
      return setPugPose(poseSpec);
    }
    const rest = ch._rest.restRot;

    // Reset root & all joints to rest defaults
    root.position.set(0, 0, 0);
    root.rotation.set(0, 0, 0);
    parts.pelvis.position.set(0, ch._rest.pelvisY, 0);
    parts.pelvis.rotation.copy(rest.pelvis);
    parts.spine.rotation.copy(rest.spine);
    parts.chest.rotation.copy(rest.chest);
    parts.neck.rotation.copy(rest.neck);
    parts.head.rotation.copy(rest.head);
    parts.upperArmL.rotation.copy(rest.upperArmL);
    parts.upperArmR.rotation.copy(rest.upperArmR);
    parts.forearmL.rotation.copy(rest.forearmL);
    parts.forearmR.rotation.copy(rest.forearmR);
    parts.handL.rotation.copy(rest.handL);
    parts.handR.rotation.copy(rest.handR);
    parts.thighL.rotation.copy(rest.thighL);
    parts.thighR.rotation.copy(rest.thighR);
    parts.calfL.rotation.copy(rest.calfL);
    parts.calfR.rotation.copy(rest.calfR);
    parts.footL.rotation.copy(rest.footL);
    parts.footR.rotation.copy(rest.footR);

    // Apply root transform
    if (poseSpec.rootPos) root.position.set(...poseSpec.rootPos);
    if (poseSpec.rootRotDeg) applyRotDeg(root, poseSpec.rootRotDeg);
    if (poseSpec.yawDeg !== undefined) root.rotation.y = poseSpec.yawDeg * DEG;

    // Pelvis offset & rotation (supports crouch drop!)
    if (poseSpec.pelvisOffset) {
      parts.pelvis.position.x += poseSpec.pelvisOffset[0] || 0;
      parts.pelvis.position.y += poseSpec.pelvisOffset[1] || 0;
      parts.pelvis.position.z += poseSpec.pelvisOffset[2] || 0;
    }
    addRotDeg(parts.pelvis, poseSpec.pelvisRotDeg);
    addRotDeg(parts.spine, poseSpec.spineRotDeg);
    addRotDeg(parts.chest, poseSpec.chestRotDeg);
    addRotDeg(parts.neck, poseSpec.neckRotDeg);
    addRotDeg(parts.head, poseSpec.headRotDeg);

    // Limb overrides (additive to rest hang so [0,0,0] still clears torso!)
    addRotDeg(parts.upperArmL, poseSpec.upperArmL);
    addRotDeg(parts.upperArmR, poseSpec.upperArmR);
    addRotDeg(parts.forearmL, poseSpec.forearmL);
    addRotDeg(parts.forearmR, poseSpec.forearmR);
    addRotDeg(parts.handL, poseSpec.handL);
    addRotDeg(parts.handR, poseSpec.handR);

    addRotDeg(parts.thighL, poseSpec.thighL);
    addRotDeg(parts.thighR, poseSpec.thighR);
    addRotDeg(parts.calfL, poseSpec.calfL);
    addRotDeg(parts.calfR, poseSpec.calfR);
    addRotDeg(parts.footL, poseSpec.footL);
    addRotDeg(parts.footR, poseSpec.footR);

    // Expressions & eye parameters
    currentExpr = poseSpec.expr || "neutral";
    const lookX = poseSpec.lookX ?? 0;
    const lookY = poseSpec.lookY ?? 0;
    const blink = poseSpec.blink ?? 0;
    const blush = poseSpec.blush;
    const pupilScale = poseSpec.pupilScale ?? 1.0;

    face.draw(currentExpr, lookX, lookY, blink, blush, pupilScale);

    // Reset lookAt deltas before any new lookAtWorld call
    lookState.resolved = false;
    lookState.yawDeg = 0;
    lookState.pitchDeg = 0;
    lookState.lookX = lookX;
    lookState.lookY = lookY;

    if (poseSpec.braceletGlow !== undefined) {
      setBraceletGlow(poseSpec.braceletGlow);
    }

    // Secondary physics update (supports deterministic snap or multi-step)
    if (poseSpec.scarfVel || poseSpec.time !== undefined) {
      const vel = poseSpec.scarfVel || [0.3, 0.15, -0.8];
      const steps = poseSpec.secondarySteps ?? 16;
      updateSecondary(-1, vel, 0, { snap: true, time: poseSpec.time ?? 0 });
      for (let i = 1; i < steps; i++) {
        updateSecondary(0.032, vel, 0, { time: (poseSpec.time ?? 0) + i * 0.032 });
      }
    } else {
      updateSecondary(-1, [0, 0, 0], 0, { snap: true, time: 0.4 });
    }

    root.updateMatrixWorld(true);

    // World-space lookAt override (after pose rotations are set)
    if (poseSpec.lookTarget) {
      const lOpts = {
        weight: poseSpec.lookOpts?.weight ?? poseSpec.lookWeight ?? 1,
        eyeWeight: poseSpec.lookOpts?.eyeWeight ?? poseSpec.eyeWeight ?? 1,
        headWeight: poseSpec.lookOpts?.headWeight ?? poseSpec.headWeight ?? 0.72,
        neckWeight: poseSpec.lookOpts?.neckWeight ?? poseSpec.neckWeight ?? 0.28,
        chestWeight: poseSpec.lookOpts?.chestWeight ?? poseSpec.chestWeight ?? 0.14,
        expr: currentExpr,
        blink,
        blush,
        pupilScale,
        eyeBiasX: poseSpec.lookOpts?.eyeBiasX ?? poseSpec.eyeBiasX ?? 0,
        eyeBiasY: poseSpec.lookOpts?.eyeBiasY ?? poseSpec.eyeBiasY ?? 0,
      };
      lookAtWorld(poseSpec.lookTarget, lOpts);
    }

    return root;
  }

  function setPugPose(poseSpec = {}) {
    root.position.set(0, 0, 0);
    root.rotation.set(0, 0, 0);
    if (poseSpec.rootPos) root.position.set(...poseSpec.rootPos);
    if (poseSpec.rootRotDeg) applyRotDeg(root, poseSpec.rootRotDeg);
    if (poseSpec.yawDeg !== undefined) root.rotation.y = poseSpec.yawDeg * DEG;
    if (poseSpec.pelvisOffset) parts.body.position.lerp(new THREE.Vector3(0, 0.42, -0.02), 0);
    parts.body.rotation.set(0, 0, 0);
    parts.neck.rotation.set(0, 0, 0);
    parts.head.rotation.set(0, 0, 0);

    const bodyPitch = poseSpec.bodyPitchDeg ?? poseSpec.chestRotDeg?.[0] ?? 0;
    const bodyRoll = poseSpec.bodyRollDeg ?? 0;
    parts.body.rotation.x += bodyPitch * DEG;
    parts.body.rotation.z += bodyRoll * DEG;
    parts.neck.rotation.x += (poseSpec.neckRotDeg?.[0] || 0) * DEG;
    parts.neck.rotation.y += (poseSpec.neckRotDeg?.[1] || 0) * DEG;
    parts.head.rotation.x += (poseSpec.headRotDeg?.[0] || 0) * DEG;
    parts.head.rotation.y += (poseSpec.headRotDeg?.[1] || 0) * DEG;
    parts.head.rotation.z += (poseSpec.headRotDeg?.[2] || 0) * DEG;

    // Walk/trot/sit leg animation
    const trotPhase = poseSpec.trotPhase ?? null;
    const sit = Boolean(poseSpec.sit);
    for (let i = 0; i < parts.legs.length; i++) {
      const leg = parts.legs[i];
      let hipX = 0;
      let lowX = leg.isBack ? 0.12 : 0.0;
      if (sit) {
        if (!leg.isBack) {
          hipX = -0.42;
          lowX = 0.85;
        } else {
          hipX = -0.72;
          lowX = 1.45;
        }
      } else if (trotPhase !== null) {
        const ph = trotPhase + (leg.isBack ? 0 : Math.PI) + (i % 2 === 0 ? 0 : Math.PI);
        hipX = Math.sin(ph) * 0.55;
        lowX = 0.15 + Math.max(0, Math.cos(ph)) * 0.45;
      }
      leg.hip.rotation.x = hipX;
      leg.lowerPivot.rotation.x = lowX;
    }
    if (sit) {
      // Keep body slightly tilted & settled cleanly in sit
      parts.body.position.y = 0.40;
      parts.body.rotation.x -= 0.22;
    } else {
      parts.body.position.y = 0.42;
    }

    currentExpr = poseSpec.expr || "neutral";
    face.draw(currentExpr, poseSpec.lookX ?? 0, poseSpec.lookY ?? 0, poseSpec.blink ?? 0);
    updateSecondary(-1, poseSpec.scarfVel || [0, 0, 0], 0, { snap: true, time: poseSpec.time ?? 0.5 });
    root.updateMatrixWorld(true);

    if (poseSpec.lookTarget) {
      lookAtWorld(poseSpec.lookTarget, poseSpec.lookOpts || { expr: currentExpr });
    }
    return root;
  }

  // -------------------------------------------------------------------------
  // 5. Debug / QA Telemetry
  // -------------------------------------------------------------------------
  function getDebugState() {
    root.updateMatrixWorld(true);
    root.getWorldPosition(rv.rootWorld);
    sockets.eyesWorld.getWorldPosition(rv.eyesWorld);
    sockets.handR.getWorldPosition(rv.handR);
    sockets.handL.getWorldPosition(rv.handL);
    sockets.wristR.getWorldPosition(rv.wristR);
    sockets.headTop.getWorldPosition(rv.headTop);
    if (!ch._isPug && parts.head) {
      // Compute TRUE world-space head forward yaw & pitch (includes root yaw + chest/neck/head rotations!)
      const headQ = new THREE.Quaternion();
      parts.head.getWorldQuaternion(headQ);
      const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(headQ);
      rv.headWorldYawDeg = +(Math.atan2(fwd.x, fwd.z) / DEG).toFixed(2);
      rv.headWorldPitchDeg = +(-Math.asin(Math.max(-1, Math.min(1, fwd.y))) / DEG).toFixed(2);
      rv.headLocalYawDeg = +(parts.head.rotation.y / DEG).toFixed(2);
      rv.neckLocalYawDeg = +(parts.neck.rotation.y / DEG).toFixed(2);
      rv.chestLocalYawDeg = +(parts.chest.rotation.y / DEG).toFixed(2);
    } else if (ch._isPug && parts.head) {
      const headQ = new THREE.Quaternion();
      parts.head.getWorldQuaternion(headQ);
      const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(headQ);
      rv.headWorldYawDeg = +(Math.atan2(fwd.x, fwd.z) / DEG).toFixed(2);
      rv.headWorldPitchDeg = +(-Math.asin(Math.max(-1, Math.min(1, fwd.y))) / DEG).toFixed(2);
      rv.headLocalYawDeg = +(parts.head.rotation.y / DEG).toFixed(2);
    }
    return {
      archetype,
      height: ch.height,
      expr: currentExpr,
      braceletGlow,
      look: { ...lookState },
      headWorldYawDeg: rv.headWorldYawDeg,
      headWorldPitchDeg: rv.headWorldPitchDeg,
      headLocalYawDeg: rv.headLocalYawDeg,
      neckLocalYawDeg: rv.neckLocalYawDeg ?? 0,
      chestLocalYawDeg: rv.chestLocalYawDeg ?? 0,
      eyesWorld: rv.eyesWorld.toArray(),
      wristR: rv.wristR.toArray(),
      handR: rv.handR.toArray(),
      handL: rv.handL.toArray(),
      headTop: rv.headTop.toArray(),
    };
  }
  const rv = {
    rootWorld: new THREE.Vector3(),
    eyesWorld: new THREE.Vector3(),
    handR: new THREE.Vector3(),
    handL: new THREE.Vector3(),
    wristR: new THREE.Vector3(),
    headTop: new THREE.Vector3(),
    headWorldYawDeg: 0,
    headWorldPitchDeg: 0,
    headLocalYawDeg: 0,
    neckLocalYawDeg: 0,
    chestLocalYawDeg: 0,
  };

  // Initialize rest pose & glow
  setBraceletGlow(braceletGlow);
  setPose(CHIBI_POSES.relaxed);
  root.updateMatrixWorld(true);

  // Measure real vertex/mesh/triangle statistics & bounding height
  const stats = measureCharacterStats(root);
  // Keep documented canonical height in meta, and attach measured stats
  const measuredH = stats.boundingBox.max[1] - stats.boundingBox.min[1];
  const outMeta = {
    ...ch.meta,
    measuredHeight: +measuredH.toFixed(4),
    meshes: stats.meshes,
    vertices: stats.vertices,
    triangles: stats.triangles,
    smoothBevelMeshes: stats.smoothBevelMeshes,
    rawBoxSlabs: stats.rawBoxSlabs,
  };

  return {
    root,
    parts,
    sockets,
    face,
    height: ch.height,
    meta: outMeta,
    archetype,
    setPose,
    lookAtWorld,
    updateSecondary,
    setBraceletGlow,
    getDebugState,
  };
}

// ---------------------------------------------------------------------------
// Mesh/Vertex QA Inspector (detects any raw 12-tri brick slabs!)
// ---------------------------------------------------------------------------
export function measureCharacterStats(rootObj) {
  let meshes = 0;
  let vertices = 0;
  let triangles = 0;
  let smoothBevelMeshes = 0;
  let rawBoxSlabs = 0;
  const box = new THREE.Box3().setFromObject(rootObj);

  rootObj.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    meshes++;
    const pos = o.geometry.attributes.position;
    const vCount = pos ? pos.count : 0;
    const idx = o.geometry.index;
    const tCount = idx ? idx.count / 3 : vCount / 3;
    vertices += vCount;
    triangles += tCount;
    // Raw brick slab detector: exact raw BoxGeometry class (RoundedBoxGeometry subclasses excluded!)
    const ctorName = o.geometry.constructor?.name || "";
    const isRawBox = ctorName === "BoxGeometry";
    if (isRawBox) rawBoxSlabs++;
    else smoothBevelMeshes++;
  });
  return {
    meshes,
    vertices,
    triangles,
    smoothBevelMeshes,
    rawBoxSlabs,
    boundingBox: {
      min: [box.min.x, box.min.y, box.min.z],
      max: [box.max.x, box.max.y, box.max.z],
    },
  };
}

// ---------------------------------------------------------------------------
// Sculpted Gold Goblet Prop (for reach & catch goblet shots)
// ---------------------------------------------------------------------------
export function createGobletProp() {
  const g = new THREE.Group();
  g.name = "SculptedGoldGoblet";

  const goldMat = new THREE.MeshPhysicalMaterial({
    color: srgb("#F0BC40"),
    roughness: 0.17,
    metalness: 0.94,
    clearcoat: 0.35,
    clearcoatRoughness: 0.16,
    envMapIntensity: 1.0,
  });
  const amberGlowMat = new THREE.MeshStandardMaterial({
    color: srgb("#FFE88E"),
    emissive: srgb("#FFB838"),
    emissiveIntensity: 1.85, // sits below/near threshold, glows tastefully
    roughness: 0.2,
  });

  // Lathe profile for curved chalice silhouette (origin at base bottom)
  const pts = [
    new THREE.Vector2(0.001, 0.0),
    new THREE.Vector2(0.085, 0.0),
    new THREE.Vector2(0.095, 0.018),
    new THREE.Vector2(0.068, 0.036),
    new THREE.Vector2(0.026, 0.055),
    new THREE.Vector2(0.020, 0.145),
    new THREE.Vector2(0.036, 0.165),
    new THREE.Vector2(0.028, 0.195),
    new THREE.Vector2(0.076, 0.245),
    new THREE.Vector2(0.118, 0.335),
    new THREE.Vector2(0.128, 0.425),
    new THREE.Vector2(0.124, 0.445),
    new THREE.Vector2(0.112, 0.445),
    new THREE.Vector2(0.104, 0.338),
    new THREE.Vector2(0.068, 0.255),
    new THREE.Vector2(0.030, 0.205),
  ];
  const bodyGeo = new THREE.LatheGeometry(pts, 28);
  const body = new THREE.Mesh(bodyGeo, goldMat);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Inner gleaming amber liquid surface rim ring
  const rimGlow = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.0085, 12, 28), amberGlowMat);
  rimGlow.position.y = 0.445;
  rimGlow.rotation.x = Math.PI * 0.5;
  g.add(rimGlow);

  const liquid = new THREE.Mesh(new THREE.CircleGeometry(0.11, 24), amberGlowMat);
  liquid.rotation.x = -Math.PI * 0.5;
  liquid.position.y = 0.415;
  g.add(liquid);

  // Subtle warm point light from goblet
  const glowLight = new THREE.PointLight(srgb("#FFD670"), 0.7, 1.4, 1.8);
  glowLight.position.set(0, 0.42, 0);
  g.add(glowLight);

  return g;
}

// ---------------------------------------------------------------------------
// Studio Environment Builder (Backdrop + Glossy Floor Disk + 3-Point Dual-Temp Lighting + PMREM)
// ---------------------------------------------------------------------------
export function buildStudioEnvironment(scene, renderer, opts = {}) {
  const bgTop = srgb(opts.bgTop || CHIBI_SHEET_BG_TOP);     // #121A2B
  const bgMid = srgb(opts.bgMid || CHIBI_SHEET_BG_BOT);     // #23304A

  scene.background = bgTop.clone();
  scene.fog = new THREE.FogExp2(bgMid.clone().multiplyScalar(0.74), 0.015);

  // 1. Procedural Studio PMREM Environment Map (warm golden softbox + cool cyan strip + slate fill)
  let envTexture = null;
  if (renderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0.035, 0.052, 0.088);

    // Warm golden key softbox (front-left-top)
    const keyBox = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 7),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(3.6, 2.75, 1.85), side: THREE.DoubleSide })
    );
    keyBox.position.set(-9, 8, 8);
    keyBox.lookAt(0, 1.2, 0);
    envScene.add(keyBox);

    // Cool cyan-blue rim strip (back-right-top)
    const rimBox = new THREE.Mesh(
      new THREE.PlaneGeometry(11, 3.4),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 2.9, 4.2), side: THREE.DoubleSide })
    );
    rimBox.position.set(10, 6.5, -8);
    rimBox.lookAt(0, 1.2, 0);
    envScene.add(rimBox);

    // Soft indigo front fill card
    const fillBox = new THREE.Mesh(
      new THREE.PlaneGeometry(12, 8),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 0.72, 1.35), side: THREE.DoubleSide })
    );
    fillBox.position.set(8, 3.5, 10);
    fillBox.lookAt(0, 1.2, 0);
    envScene.add(fillBox);

    // Ceiling soft slate overhead diffusion
    const topBox = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 14),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.45, 0.60, 0.95), side: THREE.DoubleSide })
    );
    topBox.position.set(0, 14, 0);
    topBox.lookAt(0, 0, 0);
    envScene.add(topBox);

    // Subtle warm floor bounce card
    const botBox = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 14),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.18, 0.22, 0.34), side: THREE.DoubleSide })
    );
    botBox.position.set(0, -10, 0);
    botBox.lookAt(0, 0, 0);
    envScene.add(botBox);

    const envRT = pmrem.fromScene(envScene, 0.035);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.78;
    envTexture = envRT.texture;
    pmrem.dispose();
  }

  // 2. Smooth Slate-Indigo Studio Gradient Cyclorama Dome (#121A2B -> #23304A)
  const domeGeo = new THREE.SphereGeometry(48, 36, 24);
  const dPos = domeGeo.attributes.position;
  const dCols = new Float32Array(dPos.count * 3);
  const cZenith = new THREE.Color("#0D1322");
  const cTop = bgTop;
  const cMid = bgMid;
  const cLow = new THREE.Color("#172238");
  const tmpC = new THREE.Color();
  for (let i = 0; i < dPos.count; i++) {
    const y = dPos.getY(i);
    const z = dPos.getZ(i);
    const yn = y / 48; // -1..+1
    if (yn >= 0.35) {
      tmpC.copy(cTop).lerp(cZenith, Math.min(1, (yn - 0.35) / 0.65));
    } else if (yn >= 0.0) {
      tmpC.copy(cMid).lerp(cTop, yn / 0.35);
    } else {
      tmpC.copy(cMid).lerp(cLow, Math.min(1, -yn / 0.55));
    }
    // Soft atmospheric indigo glow slightly behind center horizon
    const backGlow = Math.max(0, -z / 48) * Math.exp(-Math.pow((yn - 0.04) / 0.34, 2)) * 0.22;
    tmpC.r += 0.06 * backGlow;
    tmpC.g += 0.11 * backGlow;
    tmpC.b += 0.20 * backGlow;
    dCols[i * 3] = tmpC.r;
    dCols[i * 3 + 1] = tmpC.g;
    dCols[i * 3 + 2] = tmpC.b;
  }
  domeGeo.setAttribute("color", new THREE.BufferAttribute(dCols, 3));
  const domeMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const dome = new THREE.Mesh(domeGeo, domeMat);
  dome.name = "StudioBackdropDome";
  scene.add(dome);

  // 3. Dark Glossy Reflective Floor Disk with subtle radial studio seam/ring
  const floorGeo = new THREE.CircleGeometry(13.5, 72);
  const floorMat = new THREE.MeshPhysicalMaterial({
    color: srgb("#131B2E"),
    roughness: 0.16,
    metalness: 0.56,
    clearcoat: 0.88,
    clearcoatRoughness: 0.14,
    envMapIntensity: 0.88,
  });
  const floorDisk = new THREE.Mesh(floorGeo, floorMat);
  floorDisk.name = "StudioReflectiveFloorDisk";
  floorDisk.rotation.x = -Math.PI * 0.5;
  floorDisk.position.y = 0.0;
  floorDisk.receiveShadow = true;
  scene.add(floorDisk);

  // Subtle recessed floor rim ring accent
  const ringMat = new THREE.MeshStandardMaterial({
    color: srgb("#2A3B5E"),
    emissive: srgb("#1B4B7A"),
    emissiveIntensity: 0.25,
    roughness: 0.32,
    metalness: 0.72,
  });
  const floorRing = new THREE.Mesh(new THREE.RingGeometry(8.8, 8.95, 72), ringMat);
  floorRing.rotation.x = -Math.PI * 0.5;
  floorRing.position.y = 0.002;
  scene.add(floorRing);

  // Outer platform edge lip
  const floorLip = new THREE.Mesh(
    new THREE.TorusGeometry(13.5, 0.08, 10, 72),
    new THREE.MeshStandardMaterial({ color: srgb("#1E2A44"), roughness: 0.35, metalness: 0.65 })
  );
  floorLip.rotation.x = Math.PI * 0.5;
  floorLip.position.y = 0.015;
  scene.add(floorLip);

  // 4. Dual-Temperature Cinematic 3-Point Lighting
  // Warm golden key (#FFE0B2)
  const keyLight = new THREE.DirectionalLight(srgb("#FFE0B2"), 3.15);
  keyLight.name = "WarmGoldenKey";
  keyLight.position.set(-4.8, 6.6, 5.2);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 26;
  keyLight.shadow.camera.left = -7.5;
  keyLight.shadow.camera.right = 7.5;
  keyLight.shadow.camera.top = 6.5;
  keyLight.shadow.camera.bottom = -3.5;
  keyLight.shadow.bias = -0.00035;
  keyLight.shadow.normalBias = 0.018;
  keyLight.shadow.radius = 3.2;
  scene.add(keyLight);
  scene.add(keyLight.target);

  // Cool cyan-blue rim (#6CD4FF)
  const rimLight = new THREE.DirectionalLight(srgb("#6CD4FF"), 2.35);
  rimLight.name = "CoolCyanRim";
  rimLight.position.set(5.4, 4.8, -5.6);
  scene.add(rimLight);

  // Secondary back-left rim kicker (so profiles & rear 3/4 pop!)
  const rimKicker = new THREE.DirectionalLight(srgb("#8CE2FF"), 1.15);
  rimKicker.name = "CoolCyanRimKicker";
  rimKicker.position.set(-4.5, 3.6, -5.8);
  scene.add(rimKicker);

  // Soft indigo studio fill + hemisphere ambient
  const fillLight = new THREE.DirectionalLight(srgb("#7088D8"), 0.95);
  fillLight.name = "SoftIndigoFill";
  fillLight.position.set(4.8, 2.2, 5.6);
  scene.add(fillLight);

  const hemiLight = new THREE.HemisphereLight(srgb("#8BB6FF"), srgb("#272942"), 0.85);
  hemiLight.name = "StudioHemi";
  scene.add(hemiLight);

  // Warm low front accent bounce (subtle chin/face lift)
  const warmBounce = new THREE.PointLight(srgb("#FFD4A8"), 0.75, 12, 1.6);
  warmBounce.position.set(-1.2, 1.4, 3.8);
  scene.add(warmBounce);

  return {
    dome,
    floorDisk,
    keyLight,
    rimLight,
    rimKicker,
    fillLight,
    hemiLight,
    warmBounce,
    envTexture,
  };
}

// ---------------------------------------------------------------------------
// Soft Contact Shadow Disc Helper (grounds characters on glossy studio floor)
// ---------------------------------------------------------------------------
let _contactShadowTex = null;
export function getContactShadowTexture() {
  if (_contactShadowTex) return _contactShadowTex;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(128, 128, 10, 128, 128, 126);
  g.addColorStop(0.0, "rgba(4, 7, 15, 0.72)");
  g.addColorStop(0.45, "rgba(6, 10, 22, 0.42)");
  g.addColorStop(0.78, "rgba(8, 12, 26, 0.12)");
  g.addColorStop(1.0, "rgba(8, 12, 26, 0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  _contactShadowTex = tex;
  return tex;
}

export function createContactShadowDisc(radiusX = 0.52, radiusZ = 0.46) {
  const mat = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    depthWrite: false,
    opacity: 0.86,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radiusX * 2, radiusZ * 2), mat);
  mesh.rotation.x = -Math.PI * 0.5;
  mesh.position.y = 0.004;
  mesh.renderOrder = 1;
  return mesh;
}
