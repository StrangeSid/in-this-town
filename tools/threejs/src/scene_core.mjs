// Core Three.js WebGL2 Renderer for In This Town v2 assets
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

import { LightingRig } from "./lighting.mjs";
import { CharacterFactory, setMatSrgb } from "./characters.mjs";
import {
  POSE_PRESETS,
  sampleLoopKeyframes,
  sampleOneshotKeyframes,
  sampleKeyframesAt,
  applyPoseToBones,
  faceExprAtFrame,
  easePop,
} from "./animations.mjs";
import { drawOverlays } from "./overlays.mjs";

export const DEG = Math.PI / 180;

export function blenderToThree(v) {
  return [Number(v[0] || 0), Number(v[2] || 0), -Number(v[1] || 0)];
}

export function blenderLensToFovY(lens, width, height) {
  const aspect = width / Math.max(1, height);
  const sensorH = 36.0 * Math.min(1.0, 1.0 / aspect) * aspect; // 36 * min(1, H/W)
  // Wait: H/W = 1/aspect -> min(1, H/W)
  const sensorHEffective = 36.0 * Math.min(1.0, height / Math.max(1, width));
  const fovRad = 2.0 * Math.atan((sensorHEffective * 0.5) / lens);
  return (fovRad * 180) / Math.PI;
}

// ---------------------------------------------------------------------------
// Procedural textures for Blender procedural-only set materials
// ---------------------------------------------------------------------------
const PROC_TEX_CACHE = new Map();

function getProceduralTex(kind, repeat = [2, 2]) {
  const key = `${kind}|${repeat[0]}x${repeat[1]}`;
  if (PROC_TEX_CACHE.has(key)) return PROC_TEX_CACHE.get(key);
  const baseKey = `base|${kind}`;
  let baseTex = PROC_TEX_CACHE.get(baseKey);
  if (!baseTex) {
    const size = 256;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    let seed = kind === "wood_plank" ? 77 : (kind === "brick" ? 131 : 42);
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    if (kind === "stone_tile") {
      // Light near-white detail map (mean ~0.94) multiplied by authored PBR color
      ctx.fillStyle = "rgb(245,245,245)";
      ctx.fillRect(0, 0, size, size);
      const n = 4;
      const step = size / n;
      for (let ry = 0; ry < n; ry++) {
        for (let rx = 0; rx < n; rx++) {
          const v = 236 + Math.floor((rnd() - 0.5) * 18);
          ctx.fillStyle = `rgb(${v}, ${v}, ${v - 2})`;
          ctx.fillRect(rx * step + 2, ry * step + 2, step - 4, step - 4);
          ctx.fillStyle = "rgba(255,255,255,0.10)";
          ctx.fillRect(rx * step + 2, ry * step + 2, step - 4, 2);
          for (let g = 0; g < 8; g++) {
            const gx = rx * step + 4 + rnd() * (step - 8);
            const gy = ry * step + 4 + rnd() * (step - 8);
            ctx.fillStyle = `rgba(110,112,118,${0.03 + rnd() * 0.04})`;
            ctx.fillRect(gx, gy, 4 + rnd() * 10, 2 + rnd() * 3);
          }
        }
      }
      ctx.strokeStyle = "rgba(105, 106, 112, 0.40)";
      ctx.lineWidth = 2.5;
      for (let i = 0; i <= n; i++) {
        const p = i * step;
        ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, size); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(size, p); ctx.stroke();
      }
    } else if (kind === "brick") {
      // Light near-white brick detail map (mean ~0.93) for walls/roofs
      ctx.fillStyle = "rgb(232,232,230)";
      ctx.fillRect(0, 0, size, size);
      const rows = 8;
      const cols = 4;
      const bh = size / rows;
      const bw = size / cols;
      for (let r = 0; r < rows; r++) {
        const off = (r % 2) * (bw * 0.5);
        for (let c = -1; c <= cols; c++) {
          const v = 238 + Math.floor((rnd() - 0.5) * 20);
          ctx.fillStyle = `rgb(${v}, ${v - 1}, ${v - 3})`;
          ctx.fillRect(c * bw + off + 2, r * bh + 2, bw - 4, bh - 4);
        }
      }
      ctx.strokeStyle = "rgba(130, 122, 116, 0.36)";
      ctx.lineWidth = 2.5;
      for (let r = 0; r <= rows; r++) {
        ctx.beginPath(); ctx.moveTo(0, r * bh); ctx.lineTo(size, r * bh); ctx.stroke();
      }
    } else if (kind === "wood_plank") {
      // Light near-white wood detail map (mean ~0.93) multiplied by authored wood color
      ctx.fillStyle = "rgb(240,238,235)";
      ctx.fillRect(0, 0, size, size);
      const planks = 6;
      const ph = size / planks;
      for (let i = 0; i < planks; i++) {
        const shade = 240 + Math.floor((rnd() - 0.5) * 16);
        ctx.fillStyle = `rgb(${shade}, ${shade - 2}, ${shade - 4})`;
        ctx.fillRect(0, i * ph, size, ph);
        for (let g = 0; g < 12; g++) {
          const gy = i * ph + 4 + rnd() * (ph - 8);
          ctx.strokeStyle = `rgba(110, 88, 66, ${0.05 + rnd() * 0.07})`;
          ctx.lineWidth = 1 + rnd() * 1.2;
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.bezierCurveTo(size * 0.33, gy + (rnd() - 0.5) * 3, size * 0.66, gy + (rnd() - 0.5) * 3, size, gy);
          ctx.stroke();
        }
        ctx.fillStyle = "rgba(88, 66, 46, 0.42)";
        ctx.fillRect(0, i * ph, size, 2.2);
      }
    } else if (kind === "tent_stripe") {
      // Full-color red/cream shop awning stripe (color should be white on material)
      const stripes = 8;
      const sw = size / stripes;
      for (let i = 0; i < stripes; i++) {
        ctx.fillStyle = (i % 2 === 0) ? "#B83832" : "#F4E9D4";
        ctx.fillRect(i * sw, 0, sw + 1, size);
      }
    } else {
      ctx.fillStyle = "rgb(242,242,242)";
      ctx.fillRect(0, 0, size, size);
    }
    baseTex = new THREE.CanvasTexture(canvas);
    baseTex.wrapS = THREE.RepeatWrapping;
    baseTex.wrapT = THREE.RepeatWrapping;
    baseTex.colorSpace = THREE.SRGBColorSpace;
    baseTex.anisotropy = 4;
    baseTex.needsUpdate = true;
    PROC_TEX_CACHE.set(baseKey, baseTex);
  }
  const tex = baseTex.clone();
  tex.repeat.set(repeat[0], repeat[1]);
  tex.needsUpdate = true;
  PROC_TEX_CACHE.set(key, tex);
  return tex;
}

// ---------------------------------------------------------------------------
// Material tuning helpers (exact authored sRGB colors from build_assets.py)
// ---------------------------------------------------------------------------
const MATERIAL_SPECS = {
  Mat_RoofRed:         { sRGB: [0.62, 0.22, 0.18], kind: "stone_tile", repeat: [3, 2], roughness: 0.78 },
  Mat_SetRoofRed:      { sRGB: [0.62, 0.22, 0.18], kind: "stone_tile", repeat: [3, 2], roughness: 0.78 },
  Mat_RoofSlate:       { sRGB: [0.24, 0.30, 0.42], kind: "stone_tile", repeat: [3, 2], roughness: 0.74 },
  Mat_SetRoofSlate:    { sRGB: [0.24, 0.30, 0.42], kind: "stone_tile", repeat: [3, 2], roughness: 0.74 },
  Mat_Wood:            { sRGB: [0.50, 0.30, 0.16], kind: "wood_plank", repeat: [2, 2], roughness: 0.66 },
  Mat_SetWood:         { sRGB: [0.50, 0.30, 0.16], kind: "wood_plank", repeat: [2, 2], roughness: 0.66 },
  Mat_WoodDark:        { sRGB: [0.30, 0.17, 0.09], kind: "wood_plank", repeat: [2, 2], roughness: 0.68 },
  Mat_SetWoodDark:     { sRGB: [0.30, 0.17, 0.09], kind: "wood_plank", repeat: [2, 2], roughness: 0.68 },
  Mat_WoodFloor:       { sRGB: [0.62, 0.42, 0.24], kind: "wood_plank", repeat: [5, 4], roughness: 0.68 },
  Mat_Wainscot:        { sRGB: [0.74, 0.64, 0.50], kind: "wood_plank", repeat: [2, 2], roughness: 0.70 },
  Mat_StoneFound:      { sRGB: [0.50, 0.50, 0.52], kind: "stone_tile", repeat: [2, 1], roughness: 0.82 },
  Mat_SetFound:        { sRGB: [0.50, 0.50, 0.52], kind: "stone_tile", repeat: [2, 1], roughness: 0.82 },
  Mat_BrickWall:       { sRGB: [0.72, 0.36, 0.28], kind: "brick", repeat: [3, 2], roughness: 0.80 },
  Mat_ShopBrick:       { sRGB: [0.74, 0.46, 0.34], kind: "brick", repeat: [3, 2], roughness: 0.80 },
  Mat_AwningStripe:    { sRGB: [0.72, 0.22, 0.20], kind: "tent_stripe", repeat: [4, 2], roughness: 0.76 },
  Mat_SetAwningStripe: { sRGB: [0.72, 0.22, 0.20], kind: "tent_stripe", repeat: [4, 2], roughness: 0.76 },
  Mat_TileFloor:       { sRGB: [0.76, 0.72, 0.64], kind: "stone_tile", repeat: [3, 3], roughness: 0.80 },
  Mat_StoneWall:       { sRGB: [0.84, 0.81, 0.75], kind: "stone_tile", repeat: [3, 2], roughness: 0.82 },
  Mat_ArenaFloor:      { sRGB: [0.44, 0.48, 0.56], kind: "stone_tile", repeat: [6, 6], roughness: 0.80 },
  Mat_HallFloor:       { sRGB: [0.62, 0.58, 0.52], kind: "stone_tile", repeat: [4, 6], roughness: 0.80 },
  Mat_HallWall:        { sRGB: [0.78, 0.74, 0.68], kind: "stone_tile", repeat: [3, 2], roughness: 0.82 },
  Mat_GrandDoor:       { sRGB: [0.32, 0.18, 0.10], kind: "wood_plank", repeat: [2, 3], roughness: 0.62 },
  Mat_AccWood:         { sRGB: [0.42, 0.24, 0.12], kind: "wood_plank", repeat: [1, 2], roughness: 0.62 },
  Mat_BedWood:         { sRGB: [0.44, 0.25, 0.13], kind: "wood_plank", repeat: [2, 2], roughness: 0.66 },
  Mat_BedWoodDark:     { sRGB: [0.28, 0.16, 0.08], kind: "wood_plank", repeat: [2, 2], roughness: 0.68 },
  Mat_SignWood:        { sRGB: [0.44, 0.25, 0.13], kind: "wood_plank", repeat: [2, 2], roughness: 0.66 },
  Mat_StatueStone:     { sRGB: [0.62, 0.62, 0.60], kind: "stone_tile", repeat: [2, 2], roughness: 0.82 },
  Mat_Bark:            { sRGB: [0.37, 0.22, 0.13], kind: "wood_plank", repeat: [1, 2], roughness: 0.86 },
};

function tuneLoadedMaterial(mat, opts = {}) {
  if (!mat || !mat.name) return mat;
  const base = mat.name.split(".")[0];
  const lname = base.toLowerCase();

  // CC0 ground tints (matching build_assets.py exact_srgb_to_lin ratio)
  if (base === "Mat_Grass") {
    mat.color.setRGB(0.98, 2.68, 1.95, THREE.LinearSRGBColorSpace);
    mat.roughness = 0.84;
    mat.metalness = 0.0;
    if (mat.map) mat.map.anisotropy = 8;
  } else if (base === "Mat_GrassPath") {
    // Warm stone path, concrete CC0 map mean lin 0.481 -> mul (1.64,1.40,1.06)
    mat.color.setRGB(1.06, 0.92, 0.72, THREE.LinearSRGBColorSpace);
    mat.roughness = 0.84;
    mat.metalness = 0.0;
  } else if (base in MATERIAL_SPECS) {
    const spec = MATERIAL_SPECS[base];
    const detailTex = getProceduralTex(spec.kind, spec.repeat);
    if (spec.kind === "tent_stripe") {
      mat.map = detailTex;
      mat.color.setRGB(1, 1, 1);
    } else {
      setMatSrgb(mat.color, spec.sRGB);
      if (!mat.map) mat.map = detailTex;
    }
    mat.roughness = spec.roughness;
    mat.metalness = 0.0;
  }

  // Emissive clamps for restrained bloom (threshold 1.85: only VFX & glow cuffs bloom)
  if (mat.emissiveIntensity !== undefined) {
    const isVfx = opts.isVfx;
    if (base === "Mat_Cloud") {
      setMatSrgb(mat.color, [0.96, 0.97, 1.0]);
      mat.emissive = new THREE.Color(0.85, 0.90, 0.98);
      mat.emissiveIntensity = 0.30;
      mat.roughness = 0.96;
      mat.metalness = 0.0;
    } else if (isVfx) {
      mat.emissiveIntensity = Math.min(3.2, Math.max(1.35, mat.emissiveIntensity * 0.24));
      if (mat.transparent) {
        mat.depthWrite = false;
        mat.side = THREE.DoubleSide;
      }
      if (lname.includes("toonsmoke") || lname.includes("smoke")) {
        mat.color.setRGB(0.72, 0.78, 0.88);
        mat.emissive = new THREE.Color(0.55, 0.64, 0.78);
        mat.emissiveIntensity = 0.38;
        mat.roughness = 0.95;
      }
    } else if (lname.includes("roomwindow") || lname.includes("windowsun")) {
      mat.emissiveIntensity = 0.58;
    } else if (lname.includes("lampshade")) {
      mat.emissiveIntensity = 0.85;
    } else if (lname.includes("spotlens") || lname.includes("lampglow")) {
      mat.emissiveIntensity = 1.15;
    } else if (lname.includes("taillight")) {
      mat.emissiveIntensity = 1.0;
    } else if (lname.includes("flame") || lname.includes("stained")) {
      mat.emissiveIntensity = 1.2;
    }
  }

  // Glass transparency
  if (lname.includes("glass") && mat.opacity >= 0.99 && !opts.isVfx) {
    mat.transparent = true;
    mat.opacity = 0.42;
    mat.roughness = 0.15;
    mat.depthWrite = false;
  }
  return mat;
}

export function cloneAssetWithTunedMaterials(sourceRoot, opts = {}) {
  const cloneNode = (src) => {
    if (src.isMesh) {
      const mats = Array.isArray(src.material)
        ? src.material.map((m) => tuneLoadedMaterial(m.clone(), opts))
        : tuneLoadedMaterial(src.material.clone(), opts);
      const m = new THREE.Mesh(src.geometry, mats);
      m.name = src.name;
      m.position.copy(src.position);
      m.quaternion.copy(src.quaternion);
      m.scale.copy(src.scale);
      m.castShadow = opts.castShadow ?? true;
      m.receiveShadow = opts.receiveShadow ?? true;
      if (opts.isVfx) {
        m.castShadow = false;
        m.receiveShadow = false;
      }
      m.userData = { ...src.userData };
      return m;
    }
    const g = new THREE.Group();
    g.name = src.name;
    g.position.copy(src.position);
    g.quaternion.copy(src.quaternion);
    g.scale.copy(src.scale);
    g.userData = { ...src.userData };
    for (const ch of src.children) g.add(cloneNode(ch));
    return g;
  };
  return cloneNode(sourceRoot);
}

export function tintVfxObject(obj, rgbSrgb) {
  if (!obj) return;
  obj.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m) continue;
      const n = (m.name || "").toLowerCase();
      if (n.includes("core") || n.includes("white")) continue;
      if (m.color) setMatSrgb(m.color, rgbSrgb);
      if (m.emissive) setMatSrgb(m.emissive, rgbSrgb);
    }
  });
}

// ---------------------------------------------------------------------------
// Camera Movement Presets (matching animations.py apply_camera_preset)
// ---------------------------------------------------------------------------
const CAM_KEYFRAMES = [
  [0.08, 0.38, 0.28],
  [0.14, -0.32, -0.22],
  [0.20, 0.20, -0.16],
  [0.28, -0.10, 0.08],
  [0.40, 0.0, 0.0],
];

export function evalCameraPreset(c0, preset, f0, f1, frame) {
  const pos0 = new THREE.Vector3(...blenderToThree(c0.pos));
  const look0 = new THREE.Vector3(...blenderToThree(c0.look));
  const lens0 = Number(c0.lens ?? 45.0);
  const fwd = look0.clone().sub(pos0).normalize();
  const worldUp = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(fwd, worldUp).normalize();
  const up = new THREE.Vector3().crossVectors(right, fwd).normalize();
  const dist = look0.distanceTo(pos0);
  const u = Math.max(0, Math.min(1, (frame - f0) / Math.max(1, f1 - f0)));

  let pos = pos0.clone();
  let look = look0.clone();
  let lens = lens0;

  if (preset === "push_in") {
    pos = pos0.clone().addScaledVector(fwd, dist * 0.14 * u);
    lens = lens0 + 3.0 * u;
  } else if (preset === "pull_out") {
    pos = pos0.clone().addScaledVector(fwd, -dist * 0.18 * u);
    lens = Math.max(24.0, lens0 - 3.0 * u);
  } else if (preset === "pan_left") {
    pos = pos0.clone().addScaledVector(right, -2.2 * u);
    look = look0.clone().addScaledVector(right, -2.2 * u);
  } else if (preset === "pan_right") {
    pos = pos0.clone().addScaledVector(right, 2.2 * u);
    look = look0.clone().addScaledVector(right, 2.2 * u);
  } else if (preset === "orbit_subtle") {
    const ang = 14.0 * DEG * (u - 0.5);
    const rel = pos0.clone().sub(look0);
    const ca = Math.cos(ang), sa = Math.sin(ang);
    pos = look0.clone().add(new THREE.Vector3(rel.x * ca - rel.z * sa, rel.y, rel.x * sa + rel.z * ca));
    look = look0.clone();
  } else if (preset === "impact_shake") {
    if (u <= 0.40) {
      let prev = [0, 0, 0];
      let next = [0.40, 0, 0];
      for (let i = 0; i < CAM_KEYFRAMES.length; i++) {
        if (u <= CAM_KEYFRAMES[i][0]) {
          next = CAM_KEYFRAMES[i];
          prev = i > 0 ? CAM_KEYFRAMES[i - 1] : [0, 0, 0];
          break;
        }
      }
      const segU = (u - prev[0]) / Math.max(1e-6, next[0] - prev[0]);
      const ax = prev[1] + (next[1] - prev[1]) * segU;
      const az = prev[2] + (next[2] - prev[2]) * segU;
      pos = pos0.clone().addScaledVector(right, ax).addScaledVector(up, az);
      look = look0.clone().addScaledVector(right, ax * 0.5);
      lens = lens0 + (segU < 0.3 ? 2.0 : 0.0);
    }
  } else if (preset === "handheld") {
    const dx = Math.sin(u * Math.PI * 2.7) * 0.14;
    const dz = Math.cos(u * Math.PI * 1.9) * 0.10;
    pos = pos0.clone().addScaledVector(right, dx).addScaledVector(up, dz);
    look = look0.clone().addScaledVector(right, dx * 0.4);
  }
  return { pos, look, lens };
}

// ---------------------------------------------------------------------------
// Main Renderer Class
// ---------------------------------------------------------------------------
export class RobuxRenderer {
  constructor({ glCanvas, overlayCanvas, width = 1920, height = 1080 }) {
    this.glCanvas = glCanvas;
    this.overlayCanvas = overlayCanvas;
    this.width = width;
    this.height = height;
    this.overlaysEnabled = true;
    this.exportCanvas = document.createElement("canvas");
    this.exportCtx = this.exportCanvas.getContext("2d");

    this.packs = {};
    this.texCache = new Map();
    this.charFactory = null;
    this.currentShot = null;
    this.activeGroup = null;
    this.shotStates = [];

    // Renderer: WebGL2 + ACESFilmic + PCFSoftShadowMap + preserveDrawingBuffer
    this.renderer = new THREE.WebGLRenderer({
      canvas: glCanvas,
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: "high-performance",
    });
    const gl = this.renderer.getContext();
    this.isWebGL2 = (typeof WebGL2RenderingContext !== "undefined") && (gl instanceof WebGL2RenderingContext);

    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.info.autoReset = false;

    // Scene + Camera
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, width / height, 0.2, 450);
    this.camera.position.set(0, 8, 40);
    this.camera.lookAt(0, 5, 2);

    // Lighting rig
    this.lighting = new LightingRig(this.scene, this.renderer);

    // Post-processing: EffectComposer + RenderPass + restrained UnrealBloomPass + OutputPass
    this.composer = new EffectComposer(this.renderer);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.18,   // strength (restrained 0.18-0.26)
      0.40,   // radius
      2.10    // threshold (NEON-002: never below 1.90; HDR power cores only)
    );
    this.composer.addPass(this.bloomPass);
    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    // Interactive OrbitControls (optional; used in index.html)
    this.orbitControls = null;
    this.useOrbit = false;
    this.freezeCamera = false;

    // Overlay canvas context
    this.overlayCtx = overlayCanvas ? overlayCanvas.getContext("2d") : null;
    if (overlayCanvas) {
      overlayCanvas.width = width;
      overlayCanvas.height = height;
    }
  }

  enableOrbitControls() {
    if (!this.orbitControls) {
      this.orbitControls = new OrbitControls(this.camera, this.glCanvas);
      this.orbitControls.enableDamping = true;
      this.orbitControls.dampingFactor = 0.08;
      this.orbitControls.maxPolarAngle = Math.PI * 0.495;
      this.orbitControls.minDistance = 3;
      this.orbitControls.maxDistance = 140;
      this.orbitControls.enabled = false;
    }
    return this.orbitControls;
  }

  setSize(width, height) {
    this.width = width;
    this.height = height;
    this.renderer.setSize(width, height, false);
    this.composer.setSize(width, height);
    this.bloomPass.setSize(width, height);
    if (this.overlayCanvas) {
      this.overlayCanvas.width = width;
      this.overlayCanvas.height = height;
    }
    if (this.currentShot) {
      this._updateCameraAspect();
    }
  }

  _updateCameraAspect() {
    this.camera.aspect = this.width / Math.max(1, this.height);
    this.camera.updateProjectionMatrix();
  }

  getRendererInfo() {
    const gl = this.renderer.getContext();
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    return {
      webglVersion: gl.getParameter(gl.VERSION),
      glslVersion: gl.getParameter(gl.SHADING_LANGUAGE_VERSION),
      isWebGL2: this.isWebGL2,
      vendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
      renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
      antialias: gl.getContextAttributes()?.antialias ?? false,
    };
  }

  async loadPacks(onLog = null) {
    const tAll = performance.now();
    const loader = new GLTFLoader();
    const packNames = [
      ["rigs", "/glb/rigs.glb"],
      ["set_grass_stage", "/glb/set_grass_stage.glb"],
      ["set_living_room", "/glb/set_living_room.glb"],
      ["set_arena", "/glb/set_arena.glb"],
      ["world_props", "/glb/world_props.glb"],
      ["vfx_props", "/glb/vfx_props.glb"],
    ];
    const perPackMs = {};
    const loaded = await Promise.all(
      packNames.map(async ([key, url]) => {
        const t0 = performance.now();
        const gltf = await loader.loadAsync(url);
        perPackMs[key] = Math.round((performance.now() - t0) * 100) / 100;
        return [key, gltf];
      })
    );
    for (const [key, gltf] of loaded) {
      // Index top-level children by name
      const map = new Map();
      const roots = [];
      for (const ch of gltf.scene.children) {
        if (ch.name) map.set(ch.name, ch);
        roots.push(ch);
        // Also index descendants if nested
        ch.traverse((o) => {
          if (o.name && !map.has(o.name)) map.set(o.name, o);
        });
      }
      this.packs[key] = { gltf, roots, map };
    }

    this.charFactory = new CharacterFactory(this.packs.rigs.gltf.scene, this.texCache);
    const totalMs = Math.round((performance.now() - tAll) * 100) / 100;
    if (onLog) onLog(`Loaded 6 GLB packs in ${totalMs} ms`, perPackMs);
    return { totalMs, perPackMs };
  }

  _spawnProp(propDef, { isVfx = false } = {}) {
    const asset = propDef.asset;
    const pack = asset.startsWith("vfx_") ? this.packs.vfx_props : this.packs.world_props;
    const src = pack.map.get(asset);
    if (!src) {
      console.warn(`[RobuxRenderer] Missing prop ${asset}`);
      return null;
    }
    const obj = cloneAssetWithTunedMaterials(src, { isVfx: isVfx || asset.startsWith("vfx_") });
    const posB = propDef.pos || [0, 0, 0];
    obj.position.set(...blenderToThree(posB));
    if (propDef.yaw !== undefined) {
      obj.rotation.y = Number(propDef.yaw) * DEG;
    }
    if (propDef.scale !== undefined) {
      const sc = typeof propDef.scale === "number" ? [propDef.scale, propDef.scale, propDef.scale] : propDef.scale;
      obj.scale.set(Number(sc[0]), Number(sc[2]), Number(sc[1]));
    }
    if (propDef.color) {
      if (asset.startsWith("vfx_")) tintVfxObject(obj, propDef.color);
    }
    obj.userData.propDef = propDef;
    return obj;
  }

  async prepareShot(shotDef) {
    const t0 = performance.now();
    this.disposeShot();
    this.currentShot = shotDef;

    // Determine subshots
    const subshotDefs = shotDef.subshots && shotDef.subshots.length
      ? shotDef.subshots
      : [shotDef];

    this.shotStates = [];
    for (const sub of subshotDefs) {
      await this._buildSubshot(sub, shotDef);
    }

    // Set initial frame 0
    await this._preloadSubshotAssets();
    this.renderAt(0);
    const loadMs = Math.round((performance.now() - t0) * 100) / 100;
    return { loadMs };
  }

  async _buildSubshot(sub, parentShot) {
    const group = new THREE.Group();
    group.name = `Subshot_${sub.id || sub.set}`;
    this.scene.add(group);

    // Clone set
    const setPack = this.packs[sub.set];
    let setGroup = null;
    if (!setPack) {
      throw new Error(`Set ${sub.set} not loaded in packs`);
    }
    setGroup = new THREE.Group();
    setGroup.name = `Set_${sub.set}`;
    for (const ch of setPack.roots) {
      const clone = cloneAssetWithTunedMaterials(ch, {});
      setGroup.add(clone);
    }
    group.add(setGroup);

    // Spawn characters (charDefs is dict of archetype configs; charActs is array of actors)
    const chars = new Map();
    const charDefs = {
      ...(parentShot.character_defs || (Array.isArray(parentShot.characters) ? {} : (parentShot.characters || {}))),
      ...(sub.character_defs || {}),
    };
    const charActs = Array.isArray(sub.characters)
      ? sub.characters
      : (Array.isArray(sub.characters_list) ? sub.characters_list : []);
    if (!charActs.length) {
      throw new Error(`Subshot ${sub.id || sub.set} has 0 characters!`);
    }
    for (let idx = 0; idx < charActs.length; idx++) {
      const cAct = charActs[idx];
      const cid = cAct.id;
      const rawSpec = { ...(charDefs[cid] || {}) };
      for (const key of [
        "archetype", "tier", "outfit", "short_sleeve", "glow_cuff",
        "hair", "eye_color", "bandage", "accessories", "scale",
        "head_scale", "hide_lapels",
        "bracelet", "scarf", "hair_ahoge", "visor", "eye_glow", "eyeGlow",
        "power_aura", "powerAura", "bracelet_power",
      ]) {
        if (key in cAct) rawSpec[key] = cAct[key];
      }
      if (cAct.colors && typeof cAct.colors === "object") {
        rawSpec.colors = { ...(rawSpec.colors || {}), ...cAct.colors };
      }
      const charObj = await this.charFactory.spawn(cid, rawSpec, sub.mood || "day");
      group.add(charObj.container);

      // Precompute animation keyframes if anim clip is set
      const f0 = sub.f0 ?? 0;
      const f1 = sub.f1 ?? ((sub.frames?.length || 1) - 1);
      let keyframes = null;
      let isOneShot = false;
      if (cAct.anim) {
        if (cAct.anim in POSE_PRESETS) {
          // static pose as 1-keyframe clip
          const pose = POSE_PRESETS[cAct.anim] || POSE_PRESETS.idle;
          keyframes = [[f0, pose, 0.0, 1.0], [f1, pose, 0.0, 1.0]];
        } else {
          const oneshot = sampleOneshotKeyframes(cAct.anim, f0, f1);
          if (oneshot) {
            keyframes = oneshot;
            isOneShot = true;
          } else {
            const loop = sampleLoopKeyframes(cAct.anim, f0, f1, Number(cAct.anim_speed ?? 1.0));
            if (loop) keyframes = loop;
          }
        }
      }
      const basePoseName = cAct.pose || "idle";
      chars.set(cid, {
        id: cid,
        el: charObj,
        act: cAct,
        f0,
        f1,
        keyframes,
        isOneShot,
        basePoseName,
        seed: idx + 1,
      });
    }

    // Spawn props
    const propsGroup = new THREE.Group();
    propsGroup.name = "Props";
    const propLightSpecs = [];
    for (const p of sub.props || []) {
      const obj = this._spawnProp(p);
      if (obj) {
        propsGroup.add(obj);
        propLightSpecs.push({ asset: p.asset, pos: blenderToThree(p.pos || [0, 0, 0]), obj });
      }
    }
    group.add(propsGroup);

    // Spawn VFX (initially hidden unless placed statically)
    const vfxGroup = new THREE.Group();
    vfxGroup.name = "VFX";
    const vfxMap = new Map();
    for (const vf of sub.vfx || []) {
      const obj = this._spawnProp(vf, { isVfx: true });
      if (obj) {
        vfxGroup.add(obj);
        vfxMap.set(vf.id || vf.asset, obj);
      }
    }
    group.add(vfxGroup);

    // Dynamic VFX lights created per subshot
    const dynLights = [];
    for (const [id, colorHex, maxInt] of sub.dynamicLights || []) {
      const pl = new THREE.PointLight(colorHex, 0, 30, 2.0);
      pl.name = `DynLight_${id}`;
      pl.intensity = 0;
      group.add(pl);
      dynLights.push({ id, light: pl, maxInt });
    }

    // Practical lights for streetlamps in night mood
    if ((sub.mood || "").toLowerCase() === "night") {
      for (const ps of propLightSpecs) {
        if (ps.asset === "env_streetlamp") {
          const pl = new THREE.PointLight(0xffcc80, 46, 26, 2.0);
          pl.position.set(ps.pos[0], ps.pos[1] + 6.0, ps.pos[2]);
          this.lighting.practicalGroup.add(pl);
        }
      }
    }

    group.visible = false; // activated in renderAt

    // Preload face textures for this subshot
    const faceReqs = [];
    for (const [, c] of chars) {
      const act = c.act;
      const baseExpr = act.face || "neutral";
      const exprs = new Set([baseExpr, "blink", "talk_a", "talk_b", "determined", "shocked", "wince", "smirk", "smile", "grin", "neutral", "angry", "shout", "sad", "worried"]);
      if (act.face_sequence) {
        for (const fe of act.face_sequence) exprs.add(fe.face);
      }
      faceReqs.push({
        eyeColor: c.el.eyeColor,
        bandage: c.el.bandage,
        exprs: [...exprs],
      });
    }
    await this.charFactory.preloadFaces(faceReqs);

    this.shotStates.push({
      sub,
      group,
      setGroup,
      chars,
      vfxGroup,
      vfxMap,
      dynLights,
      f0: sub.f0 ?? 0,
      f1: sub.f1 ?? ((parentShot.frames || 1) - 1),
      camPos: new THREE.Vector3(),
      camLook: new THREE.Vector3(),
      camLens: 35,
    });
  }

  async _preloadSubshotAssets() {
    // Called after all subshots built
  }

  disposeShot() {
    if (this.activeGroup) {
      this.scene.remove(this.activeGroup);
      this.activeGroup = null;
    }
    for (const st of this.shotStates) {
      this.scene.remove(st.group);
    }
    this.shotStates = [];
    this.currentShot = null;
  }

  _pickSubshotState(frame) {
    for (const st of this.shotStates) {
      if (frame >= st.f0 && frame <= st.f1) return st;
    }
    return frame < this.shotStates[0]?.f0 ? this.shotStates[0] : this.shotStates[this.shotStates.length - 1];
  }

  _applyCameraFromState(st, pos, look, lens, rollDeg = 0) {
    const fovY = blenderLensToFovY(lens, this.width, this.height);
    this.camera.fov = fovY;
    this.camera.position.copy(pos);
    this.camera.lookAt(look);
    const rDeg = Number(rollDeg || 0);
    if (Math.abs(rDeg) > 1e-4) {
      this.camera.rotateZ(rDeg * DEG);
    }
    this.camera.updateProjectionMatrix();
    this.lastLook = look.clone();
    if (this.useOrbit && this.orbitControls && !this.freezeCamera) {
      this.orbitControls.target.copy(look);
    }
    st.camPos.copy(pos);
    st.camLook.copy(look);
    st.camLens = lens;
    st.camRollDeg = rDeg;
  }

  renderAt(globalFrame) {
    const shot = this.currentShot;
    if (!shot || !this.shotStates.length) return;
    const st = this._pickSubshotState(globalFrame);
    const sub = st.sub;
    const f0 = st.f0;
    const f1 = st.f1;
    const localFrame = globalFrame - f0;
    const span = Math.max(1, f1 - f0);
    const u = Math.max(0, Math.min(1, localFrame / span));

    // Toggle subshot group visibility
    for (const other of this.shotStates) {
      other.group.visible = (other === st);
    }
    this.activeGroup = st.group;

    // Lighting mood (supports moodBlend + 5 NEON-002 presets + legacy aliases)
    const defaultCamPos = sub.cam_start?.pos || [0, -12, 5];
    const shadowExtent = sub.shadow_extent ?? (Math.abs(defaultCamPos[0]) > 15 || Math.abs(defaultCamPos[1]) > 25 ? 34 : 24);
    if (sub.moodBlend) {
      const mb = typeof sub.moodBlend === "function" ? sub.moodBlend(localFrame, u) : sub.moodBlend;
      const blendT = typeof mb.t === "function" ? mb.t(localFrame, u) : (mb.t ?? u);
      this.lighting.setupMoodBlend(mb.from, mb.to, blendT, { shadowExtent, ...(mb.opts || {}) });
    } else {
      this.lighting.setup(sub.mood || shot.mood || "day_town", { shadowExtent });
    }
    const bp = this.lighting.getBloomParams();
    if (this.bloomPass && bp) {
      this.bloomPass.threshold = bp.threshold;
      this.bloomPass.strength = bp.strength;
      this.bloomPass.radius = bp.radius;
    }

    // Evaluate camera
    const c0 = sub.cam_start || { pos: [0, -12, 5], look: [0, 0, 3], lens: 35 };
    let camPos, camLook, camLens;
    let camRollDeg = Number(sub.cam_start?.rollDeg ?? 0);
    if (sub.customCamera) {
      const cc = sub.customCamera(localFrame, u, this.width, this.height);
      camPos = new THREE.Vector3(...blenderToThree(cc.pos));
      camLook = new THREE.Vector3(...blenderToThree(cc.look));
      camLens = Number(cc.lens ?? c0.lens ?? 35);
      if (cc.rollDeg !== undefined) camRollDeg = Number(cc.rollDeg || 0);
      else if (cc.roll !== undefined) camRollDeg = Number(cc.roll || 0);
    } else if (sub.cam_move) {
      const ev = evalCameraPreset(c0, sub.cam_move, f0, f1, globalFrame);
      camPos = ev.pos;
      camLook = ev.look;
      camLens = ev.lens;
    } else if (sub.cam_end) {
      const p0 = new THREE.Vector3(...blenderToThree(c0.pos));
      const l0 = new THREE.Vector3(...blenderToThree(c0.look));
      const p1 = new THREE.Vector3(...blenderToThree(sub.cam_end.pos));
      const l1 = new THREE.Vector3(...blenderToThree(sub.cam_end.look));
      camPos = p0.clone().lerp(p1, u);
      camLook = l0.clone().lerp(l1, u);
      camLens = Number(c0.lens ?? 35) + (Number(sub.cam_end.lens ?? c0.lens ?? 35) - Number(c0.lens ?? 35)) * u;
      const r1 = Number(sub.cam_end.rollDeg ?? camRollDeg);
      camRollDeg = camRollDeg + (r1 - camRollDeg) * u;
    } else {
      camPos = new THREE.Vector3(...blenderToThree(c0.pos));
      camLook = new THREE.Vector3(...blenderToThree(c0.look));
      camLens = Number(c0.lens ?? 35);
    }

    // Update characters
    for (const [, c] of st.chars) {
      const act = c.act;
      // World position interpolation
      const p0 = blenderToThree(act.pos || [0, 0, 0]);
      const p1 = act.pos_end ? blenderToThree(act.pos_end) : p0;
      let x = p0[0] + (p1[0] - p0[0]) * u;
      let y = p0[1] + (p1[1] - p0[1]) * u;
      let z = p0[2] + (p1[2] - p0[2]) * u;
      let yawDeg = Number(act.yaw ?? 0) + (Number(act.yaw_end ?? act.yaw ?? 0) - Number(act.yaw ?? 0)) * u;

      // Pose evaluation
      let poseState = { pose: POSE_PRESETS[c.basePoseName] || POSE_PRESETS.idle, rootZ: 0.0, scaleY: 1.0 };
      if (c.keyframes) {
        poseState = sampleKeyframesAt(c.keyframes, globalFrame);
      } else if (act.pose_end) {
        // pose-to-pose interpolation (fixed c.basePoseName bug)
        const pa = POSE_PRESETS[c.basePoseName] || POSE_PRESETS.idle;
        const pb = POSE_PRESETS[act.pose_end] || pa;
        const blended = {};
        for (const bn of ["Torso", "Head", "Arm.L", "Arm.R", "Leg.L", "Leg.R"]) {
          const va = pa[bn] || [0, 0, 0];
          const vb = pb[bn] || [0, 0, 0];
          blended[bn] = [va[0] + (vb[0] - va[0]) * u, va[1] + (vb[1] - va[1]) * u, va[2] + (vb[2] - va[2]) * u];
        }
        poseState = { pose: blended, rootZ: 0.0, scaleY: 1.0 };
      }

      // Face expression
      let expr = faceExprAtFrame(act.face || "neutral", f0, f1, globalFrame, {
        talking: !!act.talking,
        autoBlink: act.auto_blink ?? true,
        seed: c.seed,
      });
      if (act.face_sequence) {
        for (const fs of act.face_sequence) {
          if (localFrame >= fs.f0 && localFrame <= fs.f1) expr = fs.face;
        }
      }

      // Custom per-frame override hook (choreography)
      const override = sub.characterOverride ? sub.characterOverride(c, {
        globalFrame, localFrame, u, expr, pos: [x, y, z], yawDeg, poseState,
      }) : null;
      if (override) {
        if (!override.skipTransform) {
          if (override.pos) { x = override.pos[0]; y = override.pos[1]; z = override.pos[2]; }
          if (override.yawDeg !== undefined) yawDeg = override.yawDeg;
        }
        if (override.poseState) poseState = override.poseState;
        if (override.expr) expr = override.expr;
      }

      if (!override?.skipTransform) {
        c.el.container.position.set(x, y, z);
        c.el.container.rotation.y = yawDeg * DEG;
      }
      c.el.applyState(poseState, c.keyframes ? null : c.basePoseName);
      c.el.setFaceExprSync(expr);
      // Pre-choreo matrix update so sockets & GripController see frame-exact bone transforms!
      c.el.container.updateMatrixWorld(true);
    }
    st.group.updateMatrixWorld(true);

    // Reset VFX visibility before choreo hook
    for (const [, vobj] of st.vfxMap) {
      vobj.visible = false;
    }
    for (const dl of st.dynLights) {
      dl.light.intensity = 0;
    }

    // Choreography hook (VFX, lights, camera shake, char offsets)
    let overlaysForFrame = shot.overlays || [];
    let localOverlays = sub.overlays || [];
    if (sub.choreo) {
      const chOut = sub.choreo({
        renderer: this,
        st,
        globalFrame,
        localFrame,
        u,
        camPos,
        camLook,
        camLens,
        camRollDeg,
      });
      if (chOut) {
        if (chOut.camPos) camPos.copy(chOut.camPos);
        if (chOut.camLook) camLook.copy(chOut.camLook);
        if (chOut.camLens !== undefined) camLens = chOut.camLens;
        if (chOut.camRollDeg !== undefined) camRollDeg = Number(chOut.camRollDeg || 0);
        else if (chOut.rollDeg !== undefined) camRollDeg = Number(chOut.rollDeg || 0);
        if (chOut.exposureScale !== undefined) {
          this.renderer.toneMappingExposure *= Number(chOut.exposureScale || 1.0);
        }
        if (chOut.bloomOverride && this.bloomPass) {
          if (chOut.bloomOverride.threshold !== undefined) this.bloomPass.threshold = chOut.bloomOverride.threshold;
          if (chOut.bloomOverride.strength !== undefined) this.bloomPass.strength = chOut.bloomOverride.strength;
          if (chOut.bloomOverride.radius !== undefined) this.bloomPass.radius = chOut.bloomOverride.radius;
        }
        if (chOut.overlays) overlaysForFrame = chOut.overlays;
      }
    }

    if (!(this.useOrbit && this.freezeCamera)) {
      this._applyCameraFromState(st, camPos, camLook, camLens, camRollDeg);
    }

    // OrbitControls override in interactive mode
    if (this.useOrbit && this.orbitControls) {
      this.orbitControls.enabled = true;
      this.orbitControls.update();
    } else if (this.orbitControls) {
      this.orbitControls.enabled = false;
    }

    // Render WebGL2 frame
    this.renderer.info.reset();
    this.composer.render();

    // Draw overlays to 2D overlay canvas
    if (this.overlayCtx) {
      const octx = this.overlayCtx;
      octx.clearRect(0, 0, this.width, this.height);
      if (this.overlaysEnabled) {
        // Combine parent shot overlays (with global frames) and subshot overlays (relative handles via start_frame)
        const allOverlays = [...(this.currentShot.overlays || []), ...(sub.overlays || [])];
        drawOverlays(octx, allOverlays, globalFrame, this.width, this.height, {
          baseCanvas: this.glCanvas,
        });
      }
    }
  }

  compositeAndEncode(mime = "image/jpeg", quality = 0.95) {
    const w = this.width, h = this.height;
    if (this.exportCanvas.width !== w) this.exportCanvas.width = w;
    if (this.exportCanvas.height !== h) this.exportCanvas.height = h;
    const ctx = this.exportCtx;
    ctx.drawImage(this.glCanvas, 0, 0, w, h);
    if (this.overlayCanvas && this.overlaysEnabled) {
      ctx.drawImage(this.overlayCanvas, 0, 0, w, h);
    }
    return this.exportCanvas.toDataURL(mime, quality);
  }

  // Programmatic QA inspection: character mesh counts, hair/accessory presence,
  // projected 2D screen bounding boxes, and arena scoreboard frame bounds.
  inspectFrame(globalFrame = 0) {
    this.renderAt(globalFrame);
    this.scene.updateMatrixWorld(true);
    this.camera.updateMatrixWorld(true);
    this.camera.updateProjectionMatrix();
    const st = this._pickSubshotState(globalFrame);
    const W = this.width, H = this.height;
    const cam = this.camera;
    const _v = new THREE.Vector3();

    const projectBox = (meshes) => {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      let wMinY = Infinity, wMaxY = -Infinity;
      let any = false;
      for (const mesh of meshes) {
        if (!mesh.isMesh || !mesh.visible) continue;
        let allVisible = true;
        let p = mesh;
        while (p) { if (!p.visible) { allVisible = false; break; } p = p.parent; }
        if (!allVisible) continue;
        let bb = mesh.geometry.boundingBox;
        if (!bb) { mesh.geometry.computeBoundingBox(); bb = mesh.geometry.boundingBox; }
        if (!bb) continue;
        any = true;
        for (let i = 0; i < 8; i++) {
          _v.set(
            i & 1 ? bb.max.x : bb.min.x,
            i & 2 ? bb.max.y : bb.min.y,
            i & 4 ? bb.max.z : bb.min.z
          );
          _v.applyMatrix4(mesh.matrixWorld);
          wMinY = Math.min(wMinY, _v.y);
          wMaxY = Math.max(wMaxY, _v.y);
          _v.project(cam);
          const sx = (_v.x * 0.5 + 0.5) * W;
          const sy = (1 - (_v.y * 0.5 + 0.5)) * H;
          minX = Math.min(minX, sx); maxX = Math.max(maxX, sx);
          minY = Math.min(minY, sy); maxY = Math.max(maxY, sy);
        }
      }
      if (!any) return null;
      const cx = (minX + maxX) * 0.5, cy = (minY + maxY) * 0.5;
      const wPct = (maxX - minX) / W, hPct = (maxY - minY) / H;
      return {
        x0: Math.round(minX), y0: Math.round(minY),
        x1: Math.round(maxX), y1: Math.round(maxY),
        cx: Math.round(cx), cy: Math.round(cy),
        wPct: +wPct.toFixed(3), hPct: +hPct.toFixed(3),
        worldMinY: +wMinY.toFixed(2), worldMaxY: +wMaxY.toFixed(2),
        inFrame: cx > W * 0.02 && cx < W * 0.98 && cy > H * 0.02 && cy < H * 0.98 && wPct > 0.015 && hPct > 0.02,
      };
    };

    const chars = [];
    for (const [id, c] of st.chars) {
      let meshCount = 0, visibleMeshCount = 0, frustumCulledOff = 0;
      const meshes = [];
      c.el.container.traverse((o) => {
        if (o.isMesh) {
          meshCount++;
          if (o.visible) visibleMeshCount++;
          if (o.frustumCulled === false) frustumCulledOff++;
          meshes.push(o);
        }
      });
      const hairMeshes = [];
      if (c.el.hairObj) c.el.hairObj.traverse((o) => { if (o.isMesh) hairMeshes.push(o); });
      const expectedAccs = c.el.spec.accessories || [];
      const missingAccs = expectedAccs.filter((a) => !c.el.attachedAccs.includes(a));
      const bonesWorld = {};
      for (const bn of ["Root", "Head", "Arm.L", "Arm.R", "Leg.L", "Leg.R"]) {
        const b = c.el.bones[bn];
        if (b) {
          const wp = new THREE.Vector3();
          b.getWorldPosition(wp);
          bonesWorld[bn] = wp.toArray().map((v) => +v.toFixed(2));
        }
      }
      const handL = c.el.meshMap.get("BouxR6_HandL");
      const handR = c.el.meshMap.get("BouxR6_HandR");
      const handLW = new THREE.Vector3(), handRW = new THREE.Vector3();
      if (handL) handL.getWorldPosition(handLW);
      if (handR) handR.getWorldPosition(handRW);
      const rootBone = c.el.bones.Root;
      const rootY = rootBone ? rootBone.position.y : 0;
      chars.push({
        id,
        meshCount,
        visibleMeshCount,
        frustumCulledOff,
        hasHair: !!(c.el.hairObj && c.el.hairObj.visible && hairMeshes.length > 0),
        expectedHair: c.el.spec.hair || null,
        hairMeshCount: hairMeshes.length,
        expectedAccs,
        attachedAccs: c.el.attachedAccs,
        missingAccs,
        rootBoneY: +rootY.toFixed(2),
        rootRestY: +rootBone.userData.restPos.y.toFixed(2),
        handL: handLW.toArray().map((v) => +v.toFixed(2)),
        handR: handRW.toArray().map((v) => +v.toFixed(2)),
        bonesWorld,
        screen: projectBox(meshes),
      });
    }

    // Arena scoreboard / ARENA sign projected bounds (for top-edge clipping check)
    let arenaScoreboard = null;
    let arenaSignText = null;
    if (st.sub.set === "set_arena") {
      const sb = st.setGroup.getObjectByName("arena_scoreboard");
      const sbt = st.setGroup.getObjectByName("arena_sb_text");
      if (sb) {
        const ms = []; sb.traverse((o) => { if (o.isMesh) ms.push(o); });
        arenaScoreboard = projectBox(ms);
      }
      if (sbt) {
        const ms = []; sbt.traverse((o) => { if (o.isMesh) ms.push(o); });
        arenaSignText = projectBox(ms);
      }
    }

    return {
      frame: globalFrame,
      subshot: st.sub.id || st.sub.set,
      width: W, height: H,
      camPos: cam.position.toArray().map((v) => +v.toFixed(2)),
      camFov: +cam.fov.toFixed(2),
      chars,
      arenaScoreboard,
      arenaSignText,
    };
  }
}
