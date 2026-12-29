// STYLE-001: True-3D Retro / HD-Pixel / PS2 / PS3 / Emerald-Gamma / Wonderhop Style Presets
// Shared by interactive tools/threejs/style_compare.html and headless tools/threejs/render_style_compare.mjs.
// Read-only consumer of external_assets.mjs, characters.mjs, props_grip.mjs, animations.mjs.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { CC0AssetLibrary } from "./external_assets.mjs";
import { CharacterFactory, setMatSrgb } from "./characters.mjs";
import { GripController, solveWorldContactPush } from "./props_grip.mjs";

export const STYLE_IDS = [
  "A_SMOOTH_NSEKAI",
  "B_WONDERHOP_CEL",
  "C_EMERALD_GAMMA_3D",
  "D_PS2_DREAMCAST",
  "E_PS3_CEL_PBR",
  "F_MICRO_PIXEL_3D",
];

export const STYLE_PRESETS = {
  A_SMOOTH_NSEKAI: {
    id: "A_SMOOTH_NSEKAI",
    letter: "A",
    code: "A_SMOOTH_NSEKAI",
    title: "Smooth N.SEKAI x Reborn Gray (v2.5)",
    tag: "1080p PBR · Dual-Rim",
    subtitle: "Clean ACESFilmic PBR · Matte skin 0.76 · Clearcoat hair 0.42 · Soft Fresnel rim · Smooth 512px ground",
    closeupTag: "Matte 0.76 skin · Clearcoat 0.42 hair · Soft dual-temp Fresnel rim",
    badgeColor: "#6BB6F0",
    swatches: ["#7DA8DC", "#DCE8F4", "#A8BED4", "#4A8F60", "#D8AE48", "#2A3C5C"],
    renderRes: {
      wideInternal: [1536, 1152],
      closeupInternal: [1536, 1152],
      shortInternal: [720, 1280],
      interactive: { "1080p": [1440, 1080], "540p": [720, 540], "360p": [480, 360] },
      displayLabel: "1080p SSAA (1536×1152 → 768×576)",
    },
    textureRes: { label: "Smooth 512×512 (Linear mipmap)", px: 512, filter: "LinearMipmapLinear" },
    outlinePx: 0,
    outlineStyle: "None (PBR baseline)",
    dither: { enabled: false, bayer: null, colorBits: 8, levelsPerChannel: 256 },
    shaderParams: {
      toneMapping: "ACESFilmic",
      exposure: 0.98,
      skinRoughness: 0.76,
      hairClearcoat: 0.42,
      hairRoughness: 0.42,
      rimStrength: 0.24,
      rimWarm: "#FFB866",
      shadowLift: [0.42, 0.56, 0.78],
      bloom: { enabled: true, threshold: 2.35, strength: 0.14, radius: 0.42 },
      sky: { horizon: "#DCE8F4", mid: "#7DA8DC", zenith: "#365FA8" },
      keyLight: { color: "#FFE6BC", intensity: 2.65, pos: [-8.5, 12.5, 8.5] },
    },
  },

  B_WONDERHOP_CEL: {
    id: "B_WONDERHOP_CEL",
    letter: "B",
    code: "B_WONDERHOP_CEL",
    title: "Wonderhop Crisp Toy-Cel",
    tag: "3-Step Toon · 2.0px Ink Hull",
    subtitle: "MeshToonMaterial 3-band Nearest ramp · Inverted-hull #1D2233 outline · Pill hair dot · Hard shadows",
    closeupTag: "3-band Nearest toon ramp · #1D2233 2.0px hull ink · Specular hair pill dot",
    badgeColor: "#FF8266",
    swatches: ["#2B3E64", "#F6EFE0", "#F46C54", "#58D6B0", "#FFD166", "#1D2233"],
    renderRes: {
      wideInternal: [1536, 1152],
      closeupInternal: [1536, 1152],
      shortInternal: [720, 1280],
      interactive: { "1080p": [1440, 1080], "540p": [720, 540], "360p": [480, 360] },
      displayLabel: "1080p AA (1536×1152 → 768×576)",
    },
    textureRes: { label: "3-band Nearest toon ramp + flat palette", px: 0, filter: "NearestFilter" },
    outlinePx: 1.85,
    outlineStyle: "Inverted-hull BackSide smooth-normal shader (#1D2233, 1.85px)",
    dither: { enabled: false, bayer: null, colorBits: 8, levelsPerChannel: 256 },
    shaderParams: {
      toneMapping: "None (Linear sRGB)",
      exposure: 1.0,
      toonBands: [0.56, 0.82, 1.0],
      gradientFilter: "NearestFilter",
      outlineColor: "#1D2233",
      outlineWidthPx: 1.85,
      hairPillDotThreshold: [0.925, 0.95],
      shadowMapType: "BasicShadowMap (hard edge)",
      bloom: { enabled: false, threshold: 99, strength: 0, radius: 0 },
      sky: { horizon: "#F6F2E4", mid: "#96CDF6", zenith: "#3B78E4" },
      keyLight: { color: "#FFF4DC", intensity: 2.15, pos: [-7.5, 11.5, 8.0] },
    },
  },

  C_EMERALD_GAMMA_3D: {
    id: "C_EMERALD_GAMMA_3D",
    letter: "C",
    code: "C_EMERALD_GAMMA_3D",
    title: "Pokemon Emerald Gamma (TRUE 3D)",
    tag: "TRUE 3D · 64px Pixel+Bayer",
    subtitle: "Actual 3D meshes · 64×64/48×48 hand-crafted pixel-art maps · 480p crisp buffer · 4×4 Bayer + 5-bit banding",
    closeupTag: "48×48 knit/face texels · 64×64 pixel maps · 4×4 Bayer dither + 5-bit RGB",
    badgeColor: "#7CD464",
    swatches: ["#3CA868", "#7CD464", "#F2E4C4", "#66C8E8", "#D65E3A", "#237044"],
    renderRes: {
      wideInternal: [480, 360],
      closeupInternal: [480, 360],
      shortInternal: [240, 427],
      interactive: { "1080p": [960, 720], "540p": [480, 360], "360p": [384, 288] },
      displayLabel: "480×360 crisp → 768×576 Nearest",
    },
    textureRes: { label: "64×64 & 48×48 hand-crafted pixel art", px: 64, filter: "NearestFilter (no mipmaps)" },
    outlinePx: 0,
    outlineStyle: "None (crisp pixel maps + 5-bit dither banding)",
    dither: { enabled: true, bayer: "4x4 ordered", bayerStrength: 0.55, colorBits: 5, levelsPerChannel: 40 },
    shaderParams: {
      toneMapping: "None (Linear sRGB sunny grade)",
      exposure: 1.0,
      pixelScale: 0.24,
      texRes: 64,
      bayerMatrix: "4x4 ordered",
      bayerAmplitude: 0.55,
      colorLevels: 40,
      colorBits: 5,
      rimStrength: 0.16,
      rimColor: "#C8F088",
      bloom: { enabled: false, threshold: 99, strength: 0, radius: 0 },
      sky: { horizon: "#B4EEF4", mid: "#58C4E6", zenith: "#2A96D4" },
      keyLight: { color: "#FFF4C4", intensity: 2.55, pos: [-8.0, 12.5, 8.5] },
    },
  },

  D_PS2_DREAMCAST: {
    id: "D_PS2_DREAMCAST",
    letter: "D",
    code: "D_PS2_DREAMCAST",
    title: "PS2 / Dreamcast Low-Poly Stylized",
    tag: "640p · 128px Paint · No Ink",
    subtitle: "128×128 nearest hand-painted maps · Strong #344678 cool vs #FFE9C4 warm lighting · Punchy rim · Retro fog",
    closeupTag: "128×128 bold painted brush maps · Cool #344678 vs warm #FFE9C4 · Crisp rim · NO ink",
    badgeColor: "#FFB84D",
    swatches: ["#FFE9C4", "#344678", "#1868D8", "#6CC844", "#E64C2E", "#7EA8DC"],
    renderRes: {
      wideInternal: [640, 480],
      closeupInternal: [640, 480],
      shortInternal: [360, 640],
      interactive: { "1080p": [1280, 960], "540p": [640, 480], "360p": [480, 360] },
      displayLabel: "640×480 crisp → 768×576",
    },
    textureRes: { label: "128×128 hand-painted nearest", px: 128, filter: "NearestFilter (no mipmaps)" },
    outlinePx: 0,
    outlineStyle: "NO outlines (pure retro console 3D)",
    dither: { enabled: false, bayer: null, colorBits: 8, levelsPerChannel: 256 },
    shaderParams: {
      toneMapping: "None (Vibrant Dreamcast sRGB)",
      exposure: 0.88,
      warmTint: "#FFE9C4",
      shadowTint: "#344678",
      rimColor: "#FFF4C8",
      rimStrength: 0.28,
      fog: { color: "#6E98D2", near: 17.5, far: 54 },
      bloom: { enabled: false, threshold: 99, strength: 0, radius: 0 },
      sky: { horizon: "#C8E2F8", mid: "#5698DC", zenith: "#2A58B0" },
      keyLight: { color: "#FFE9C4", intensity: 1.88, pos: [-8.5, 12.0, 8.0] },
    },
  },

  E_PS3_CEL_PBR: {
    id: "E_PS3_CEL_PBR",
    letter: "E",
    code: "E_PS3_CEL_PBR",
    title: "PS3 Indie Cel-PBR",
    tag: "1080p · Halftone · 1.0px Edge",
    subtitle: "Stylized PBR + 2-step cel terminator · Diagonal halftone shadow dots · Cyan/gold rim · HDR lamp bloom",
    closeupTag: "2-step cel terminator · Diagonal halftone dots · Cyan/gold rim · 1.0px edge + bloom",
    badgeColor: "#B78CFF",
    swatches: ["#FFD066", "#4EE4FF", "#1B2A58", "#35B076", "#141A2E", "#FFE6B2"],
    renderRes: {
      wideInternal: [1536, 1152],
      closeupInternal: [1536, 1152],
      shortInternal: [720, 1280],
      interactive: { "1080p": [1440, 1080], "540p": [720, 540], "360p": [480, 360] },
      displayLabel: "1080p (1536×1152 → 768×576)",
    },
    textureRes: { label: "256×256 stylized PBR + screen halftone", px: 256, filter: "Linear + Halftone" },
    outlinePx: 1.0,
    outlineStyle: "Selective screen-space depth/normal silhouette (#141A2E, 1.0px)",
    dither: { enabled: false, bayer: null, colorBits: 8, levelsPerChannel: 256 },
    shaderParams: {
      toneMapping: "ACESFilmic",
      exposure: 0.98,
      celTerminatorSteps: 2,
      celMix: 0.78,
      halftoneAngleDeg: 45,
      halftoneScale: 0.19,
      halftoneStrength: 0.44,
      rimGold: "#FFD066",
      rimCyan: "#4EE4FF",
      rimStrength: 0.30,
      edgeColor: "#141A2E",
      edgePx: 1.0,
      bloom: { enabled: true, threshold: 1.85, strength: 0.36, radius: 0.46 },
      sky: { horizon: "#CAF0FF", mid: "#5AB4F8", zenith: "#1E52C6", ground: "#428C7E" },
      keyLight: { color: "#FFECB8", intensity: 2.75, pos: [-8.5, 12.5, 8.5] },
    },
  },

  F_MICRO_PIXEL_3D: {
    id: "F_MICRO_PIXEL_3D",
    letter: "F",
    code: "F_MICRO_PIXEL_3D",
    title: "HD Micro-Pixel 3D",
    tag: "1080p · 16×16 Micro-Bevel Craft",
    subtitle: "Crisp matte/glossy PBR · Subtle 16×16 micro-step bevel & corner shading · Bright sunny colors · Sharp shadows",
    closeupTag: "16×16 micro-step bevel + corner shade + cell hash · Glossy glint · Zero blockiness",
    badgeColor: "#5CE6A0",
    swatches: ["#58C976", "#F2E6CE", "#2B6AD4", "#FFCA3A", "#E86A4A", "#9AD8FF"],
    renderRes: {
      wideInternal: [1536, 1152],
      closeupInternal: [1536, 1152],
      shortInternal: [720, 1280],
      interactive: { "1080p": [1440, 1080], "540p": [720, 540], "360p": [480, 360] },
      displayLabel: "1080p SSAA (1536×1152 → 768×576)",
    },
    textureRes: { label: "64×64 subtle micro-grain + 16×16 bevel shader", px: 64, filter: "NearestFilter bevel + Linear" },
    outlinePx: 0,
    outlineStyle: "None (tactile micro-bevel edges + sharp shadows)",
    dither: { enabled: false, bayer: null, colorBits: 8, levelsPerChannel: 256 },
    shaderParams: {
      toneMapping: "ACESFilmic",
      exposure: 1.01,
      microGridFreq: 17.0,
      bevelWidth: 0.14,
      bevelStrength: 1.0,
      cellHashVariance: 0.042,
      glossBevel: 0.72,
      shadowRadius: 0.55,
      bloom: { enabled: true, threshold: 2.25, strength: 0.14, radius: 0.38 },
      sky: { horizon: "#B6F0FF", mid: "#4CB6FC", zenith: "#1E6CE0" },
      keyLight: { color: "#FFF5D8", intensity: 3.00, pos: [-8.5, 12.8, 8.5] },
    },
  },
};

// ---------------------------------------------------------------------------
// Deterministic PRNG & Canvas Helpers
// ---------------------------------------------------------------------------
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(size) {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  return c;
}

function finalizeTex(canvas, { srgb = true, nearest = false, repeat = true } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  if (nearest) {
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
  } else {
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 4;
  }
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// Shared Texture Generators (Smooth PBR, Pixel 64/48, Painterly PS2 128, Micro 64)
// ---------------------------------------------------------------------------
const _texCache = new Map();

export function makeSmoothGrassTex512() {
  if (_texCache.has("smooth_grass")) return _texCache.get("smooth_grass");
  const s = 512;
  const c = makeCanvas(s);
  const ctx = c.getContext("2d");
  const rng = mulberry32(101);
  ctx.fillStyle = "#50A45A";
  ctx.fillRect(0, 0, s, s);
  // Soft painterly mottled meadow variation
  for (let i = 0; i < 260; i++) {
    const x = rng() * s, y = rng() * s, r = 14 + rng() * 42;
    const grd = ctx.createRadialGradient(x, y, 2, x, y, r);
    const pal = ["rgba(114, 194, 104, 0.28)", "rgba(62, 142, 75, 0.25)", "rgba(142, 212, 114, 0.22)", "rgba(48, 118, 68, 0.22)"];
    grd.addColorStop(0, pal[Math.floor(rng() * pal.length)]);
    grd.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Delicate organic blade strokes
  for (let i = 0; i < 950; i++) {
    const x = rng() * s, y = rng() * s;
    ctx.strokeStyle = rng() > 0.45 ? "rgba(132, 214, 110, 0.34)" : "rgba(42, 110, 64, 0.30)";
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rng() - 0.5) * 5, y - 3 - rng() * 6);
    ctx.stroke();
  }
  const tex = finalizeTex(c, { srgb: true, nearest: false, repeat: true });
  _texCache.set("smooth_grass", tex);
  return tex;
}

export function makeSmoothCobbleTex512() {
  if (_texCache.has("smooth_cobble")) return _texCache.get("smooth_cobble");
  const s = 512;
  const c = makeCanvas(s);
  const ctx = c.getContext("2d");
  const rng = mulberry32(202);
  ctx.fillStyle = "#B9A88A";
  ctx.fillRect(0, 0, s, s);
  const cols = 6, rows = 6;
  const cw = s / cols, ch = s / rows;
  for (let r = -1; r <= rows; r++) {
    for (let col = -1; col <= cols; col++) {
      const offX = (r & 1) ? cw * 0.5 : 0;
      const x = col * cw + offX + 4;
      const y = r * ch + 4;
      const w = cw - 8, h = ch - 8;
      const shade = 218 + Math.floor((rng() - 0.5) * 24);
      const gr = Math.min(252, shade + 8);
      const bl = Math.max(150, shade - 36);
      ctx.fillStyle = `rgb(${shade}, ${gr}, ${bl})`;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 10);
      ctx.fill();
      // Soft bevel highlight & AO crevice
      ctx.strokeStyle = "rgba(255, 250, 236, 0.55)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(x + 8, y + 3);
      ctx.lineTo(x + w - 8, y + 3);
      ctx.stroke();
      ctx.strokeStyle = "rgba(110, 92, 68, 0.42)";
      ctx.beginPath();
      ctx.moveTo(x + 8, y + h - 3);
      ctx.lineTo(x + w - 8, y + h - 3);
      ctx.stroke();
    }
  }
  const tex = finalizeTex(c, { srgb: true, nearest: false, repeat: true });
  _texCache.set("smooth_cobble", tex);
  return tex;
}

export function makeSmoothRoofTex512() {
  if (_texCache.has("smooth_roof")) return _texCache.get("smooth_roof");
  const s = 512;
  const c = makeCanvas(s);
  const ctx = c.getContext("2d");
  const rng = mulberry32(303);
  ctx.fillStyle = "#8E3D2C";
  ctx.fillRect(0, 0, s, s);
  const rows = 8, cols = 8;
  const tw = s / cols, th = s / rows;
  for (let r = -1; r <= rows; r++) {
    for (let col = -1; col <= cols; col++) {
      const off = (r & 1) ? tw * 0.5 : 0;
      const x = col * tw + off + 2;
      const y = r * th + 2;
      const jitter = Math.floor((rng() - 0.5) * 20);
      ctx.fillStyle = `rgb(${214 + jitter}, ${98 + Math.floor(jitter * 0.5)}, ${66 + Math.floor(jitter * 0.4)})`;
      ctx.beginPath();
      ctx.roundRect(x, y, tw - 4, th - 4, 8);
      ctx.fill();
      ctx.fillStyle = "rgba(255, 210, 168, 0.34)";
      ctx.fillRect(x + 5, y + 3, tw - 14, 4);
      ctx.fillStyle = "rgba(72, 24, 18, 0.36)";
      ctx.fillRect(x + 4, y + th - 8, tw - 12, 5);
    }
  }
  const tex = finalizeTex(c, { srgb: true, nearest: false, repeat: true });
  _texCache.set("smooth_roof", tex);
  return tex;
}

export function makeSmoothPlinthTex512() {
  if (_texCache.has("smooth_plinth")) return _texCache.get("smooth_plinth");
  const s = 512;
  const c = makeCanvas(s);
  const ctx = c.getContext("2d");
  const rng = mulberry32(404);
  ctx.fillStyle = "#6B6258";
  ctx.fillRect(0, 0, s, s);
  for (let y = 0; y < s; y += 32) {
    const band = Math.floor(rng() * 18);
    ctx.fillStyle = `rgb(${92 + band}, ${86 + band}, ${80 + band})`;
    ctx.fillRect(0, y, s, 28);
    ctx.fillStyle = "rgba(28, 24, 22, 0.35)";
    ctx.fillRect(0, y + 28, s, 4);
  }
  for (let i = 0; i < 140; i++) {
    const x = rng() * s, y = rng() * s;
    ctx.fillStyle = rng() > 0.5 ? "rgba(180,168,152,0.16)" : "rgba(42,36,32,0.22)";
    ctx.fillRect(x, y, 6 + rng() * 20, 3 + rng() * 6);
  }
  const tex = finalizeTex(c, { srgb: true, nearest: false, repeat: true });
  _texCache.set("smooth_plinth", tex);
  return tex;
}

// ---------------------------------------------------------------------------
// STYLE C — Pokemon Emerald Gamma True-3D Crisp Pixel-Art Maps (48×48 / 64×64)
// Hand-crafted deterministic pixel patterns (NearestFilter, no mipmaps)
// ---------------------------------------------------------------------------
function drawPixelGrid(ctx, size, fn) {
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const col = fn(x, y, size);
      if (col) {
        ctx.fillStyle = col;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
}

function hash2(x, y, s = 17) {
  let h = (x * 374761393 + y * 668265263 + s * 1442695041) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function makeEmeraldPixelTextures() {
  if (_texCache.has("emerald_pack")) return _texCache.get("emerald_pack");

  // 1. 64×64 Pixel-Tuft Grass (Emerald Gamma lush emerald-jade)
  const grassC = makeCanvas(64);
  const gCtx = grassC.getContext("2d");
  drawPixelGrid(gCtx, 64, (x, y) => {
    const tileX = x % 16, tileY = y % 16;
    const h = hash2(tileX, tileY, 3);
    const tuft = (tileY === 6 && (tileX === 3 || tileX === 7 || tileX === 11))
      || (tileY === 7 && (tileX === 2 || tileX === 3 || tileX === 4 || tileX === 6 || tileX === 7 || tileX === 8 || tileX === 10 || tileX === 11 || tileX === 12))
      || (tileY === 8 && (tileX === 3 || tileX === 7 || tileX === 11));
    const darkBlade = (tileY === 10 && (tileX === 5 || tileX === 13)) || (tileY === 11 && (tileX === 4 || tileX === 5 || tileX === 12));
    const clover = (tileX === 14 && tileY === 2 && (x < 56)) || (tileX === 1 && tileY === 13 && h > 0.62);
    if (clover) return "#F2EC9E";
    if (tuft) return h > 0.45 ? "#7CDE6E" : "#64CC6A";
    if (darkBlade) return "#1F7448";
    if (h < 0.18) return "#298E58";
    if (h < 0.38) return "#36AE68";
    if (h > 0.86) return "#4ABE6A";
    return "#30A062";
  });
  const grass = finalizeTex(grassC, { srgb: true, nearest: true, repeat: true });

  // 2. 64×64 Tiny Pixel Cobblestone (clean warm cream-sage stone)
  const cobbleC = makeCanvas(64);
  const cCtx = cobbleC.getContext("2d");
  drawPixelGrid(cCtx, 64, (x, y) => {
    const row = Math.floor(y / 8);
    const off = (row & 1) ? 8 : 0;
    const lx = (x + off) % 16;
    const ly = y % 8;
    const stoneId = hash2(Math.floor((x + off) / 16), row, 11);
    if (ly === 0 || lx === 0) return hash2(x, y, 13) > 0.72 ? "#5C6E62" : "#6E7E70";
    if (ly === 1 || lx === 1) return "#FFFDF0";
    if (ly === 7 || lx === 15) return "#B0B09A";
    if (stoneId > 0.74) return "#ECE6CE";
    if (stoneId > 0.42) return "#E2DAC0";
    if (stoneId > 0.18) return "#E8E0C6";
    return "#D6CCA8";
  });
  const ctx2 = cobbleC.getContext("2d");
  const mossPts = [[3, 16], [4, 16], [35, 24], [36, 24], [36, 25], [19, 40], [20, 40], [51, 8], [52, 8], [52, 9]];
  ctx2.fillStyle = "#4CB664";
  for (const [mx, my] of mossPts) ctx2.fillRect(mx, my, 1, 1);
  const cobble = finalizeTex(cobbleC, { srgb: true, nearest: true, repeat: true });

  // 3. 48×48 Pixel-Knit Hero Jacket Weave (clean navy/sky V-stitch, low noise)
  const knitC = makeCanvas(48);
  const kCtx = knitC.getContext("2d");
  drawPixelGrid(kCtx, 48, (x, y) => {
    const cy = y % 4;
    const row = Math.floor(y / 4);
    const shift = (row & 1) ? 3 : 0;
    const vx = (x + shift) % 6;
    if (cy === 3) return "#1B325C";
    if ((cy === 0 || cy === 1) && (vx === 2 || vx === 3)) return "#5888CA";
    if (cy === 1 && (vx === 1 || vx === 4)) return "#385E98";
    if (cy === 2 && (vx === 1 || vx === 4)) return "#223D6C";
    return cy === 0 ? "#2B4B7E" : "#264474";
  });
  const knit = finalizeTex(knitC, { srgb: true, nearest: true, repeat: true });

  // 4. 48×48 Pixel Woven Scarf (clean sky-blue + crisp gold trim stripes)
  const scarfC = makeCanvas(48);
  const sCtx = scarfC.getContext("2d");
  drawPixelGrid(sCtx, 48, (x, y) => {
    const band = y % 12;
    if (band === 0 || band === 1) return "#F2CC4E";
    if (band === 2) return "#B88A26";
    const w = ((x + (y % 2)) & 1) === 0;
    if (band === 5 || band === 6) return w ? "#58B8F2" : "#2C86DE";
    if (band === 11) return "#1E60B4";
    return w ? "#3290E8" : "#2872CE";
  });
  const scarf = finalizeTex(scarfC, { srgb: true, nearest: true, repeat: true });

  // 5. 64×64 Pixel Stone Brick (clean warm emerald-sage castle stone)
  const brickC = makeCanvas(64);
  const bCtx = brickC.getContext("2d");
  drawPixelGrid(bCtx, 64, (x, y) => {
    const row = Math.floor(y / 16);
    const off = (row & 1) ? 8 : 0;
    const lx = (x + off) % 16;
    const ly = y % 16;
    if (ly === 0 || lx === 0) return lx === 0 && ly > 0 ? "#5E7260" : "#6C7E6E";
    if (ly === 1 || lx === 1) return "#FFFCE8";
    if (ly === 15 || lx === 15) return "#A6AC94";
    const bh = hash2(Math.floor((x + off) / 16), row, 31);
    if (bh > 0.72) return "#ECE6CE";
    if (bh > 0.42) return "#E0D8BC";
    if (bh > 0.18) return "#E6DFC4";
    return "#D4CCA8";
  });
  const brick = finalizeTex(brickC, { srgb: true, nearest: true, repeat: true });

  // 6. 64×64 Pixel Terracotta Roof Shingles
  const shingleC = makeCanvas(64);
  const shCtx = shingleC.getContext("2d");
  drawPixelGrid(shCtx, 64, (x, y) => {
    const row = Math.floor(y / 8);
    const off = (row & 1) ? 4 : 0;
    const lx = (x + off) % 8;
    const ly = y % 8;
    if (ly === 7) return "#7C2C1C";
    if (ly === 0) return "#EE7E4E";
    if (ly === 1 && lx < 6) return "#DE683E";
    if (lx === 7) return "#943620";
    if (ly === 6) return "#A84026";
    const sh = hash2(Math.floor((x + off) / 8), row, 37);
    if (sh > 0.66) return "#D6603A";
    if (sh > 0.33) return "#CA5632";
    return "#C04C2C";
  });
  const shingle = finalizeTex(shingleC, { srgb: true, nearest: true, repeat: true });

  // 7. 64×64 Pixel Leaf Clusters (clean Emerald greens)
  const leafC = makeCanvas(64);
  const lCtx = leafC.getContext("2d");
  drawPixelGrid(lCtx, 64, (x, y) => {
    const tx = x % 8, ty = y % 8;
    const h = hash2(tx, ty, 41);
    const leaf = (ty >= 2 && ty <= 5 && tx >= 1 && tx <= 6) && !(ty === 2 && (tx === 1 || tx === 6));
    if (!leaf) return "#1C7044";
    if (ty === 2 && tx >= 2 && tx <= 4) return "#94E26C";
    if (ty === 3 && tx === 2) return "#72D466";
    if (ty >= 4 && tx >= 4) return "#288E54";
    return h > 0.45 ? "#48B65C" : "#36A85A";
  });
  const leaf = finalizeTex(leafC, { srgb: true, nearest: true, repeat: true });

  // 8. 48×48 Pixel Bark
  const barkC = makeCanvas(48);
  const bkCtx = barkC.getContext("2d");
  drawPixelGrid(bkCtx, 48, (x, y) => {
    const stripe = (x * 3 + Math.floor(y / 6)) % 8;
    if (stripe === 0) return "#52321E";
    if (stripe === 1) return "#A6744A";
    if (stripe === 4) return "#845434";
    return hash2(x, y, 43) > 0.55 ? "#74482C" : "#683E26";
  });
  const bark = finalizeTex(barkC, { srgb: true, nearest: true, repeat: true });

  // 9. 48×48 Pixel Gold (warm retro gold for goblet & trim)
  const goldC = makeCanvas(48);
  const goCtx = goldC.getContext("2d");
  drawPixelGrid(goCtx, 48, (x, y) => {
    const band = Math.floor((x + y * 2) / 6) % 4;
    if (band === 0) return "#FFF2AC";
    if (band === 1) return "#FFD855";
    if (band === 2) return "#E8B030";
    return "#C88E20";
  });
  const gold = finalizeTex(goldC, { srgb: true, nearest: true, repeat: true });

  // 9b. 48×48 Pixel Crimson Banner (clean red + gold border, ZERO blue/gold horizontal stripes)
  const bannerC = makeCanvas(48);
  const bnCtx = bannerC.getContext("2d");
  drawPixelGrid(bnCtx, 48, (x, y) => {
    if (x < 3 || x > 44 || y < 3 || y > 44) return (x % 2 === 0) ? "#F6D054" : "#D49C2A";
    if (x < 5 || x > 42 || y < 5 || y > 42) return "#8A2420";
    // Subtle vertical cloth fold bands
    const fold = Math.floor((x - 6) / 7) % 2;
    return fold === 0 ? "#D8483A" : "#BE382E";
  });
  const banner = finalizeTex(bannerC, { srgb: true, nearest: true, repeat: true });

  // 10. 64×64 Pixel Stone / Plinth (clean sage-sand blocks)
  const stoneC = makeCanvas(64);
  const stCtx = stoneC.getContext("2d");
  drawPixelGrid(stCtx, 64, (x, y) => {
    const ly = y % 16, lx = (x + ((Math.floor(y / 16) & 1) ? 8 : 0)) % 16;
    if (ly === 0 || lx === 0) return "#607062";
    if (ly === 1 || lx === 1) return "#ECEFD8";
    const h = hash2(lx, ly, 47);
    return h > 0.66 ? "#CCD0B4" : h > 0.33 ? "#B8BE9E" : "#C2C6AA";
  });
  const stone = finalizeTex(stoneC, { srgb: true, nearest: true, repeat: true });

  // 11. 48×48 clean smooth warm skin fallback
  const skinC = makeCanvas(48);
  const skCtx = skinC.getContext("2d");
  skCtx.fillStyle = "#F0C29A";
  skCtx.fillRect(0, 0, 48, 48);
  const skin = finalizeTex(skinC, { srgb: true, nearest: true, repeat: true });

  // 12. 48×48 clean dark espresso hair strands (no speckles)
  const hairC = makeCanvas(48);
  const hCtx = hairC.getContext("2d");
  drawPixelGrid(hCtx, 48, (x, y) => {
    const band = (x + Math.floor(y / 6)) % 8;
    if (band === 0) return "#4A3838";
    if (band === 3) return "#322424";
    return band < 4 ? "#3A2A2A" : "#2A1E1E";
  });
  const hair = finalizeTex(hairC, { srgb: true, nearest: true, repeat: true });

  const pack = {
    grass, cobble, knit, scarf, brick, shingle, leaf, bark, gold, banner, stone, skin, hair,
    pixelFace: null,
  };
  _texCache.set("emerald_pack", pack);
  return pack;
}

// Quantize the hero's existing 1024×1024 face PNG to crisp 48×48 pixel-art face with crisp ink outline + white catchlights
export function buildEmeraldPixelFaceTex(sourceFaceImage) {
  if (_texCache.has("emerald_pixel_face")) return _texCache.get("emerald_pixel_face");
  const s = 48;
  const c = makeCanvas(s);
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingEnabled = true;
  ctx.clearRect(0, 0, s, s);
  ctx.drawImage(sourceFaceImage, 0, 0, s, s);
  const img = ctx.getImageData(0, 0, s, s);
  const d = img.data;
  // Crisp pixel-art threshold: sharpen alpha edges & add 1px dark ink rim + bright white catchlight pixels
  const out = new ImageData(s, s);
  const od = out.data;
  for (let i = 0; i < s * s; i++) {
    const a = d[i * 4 + 3];
    const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
    if (a > 95) {
      // Quantize to crisp 5-bit channels for authentic GBA face palette
      const qr = Math.round(r / 6) * 6;
      const qg = Math.round(g / 6) * 6;
      const qb = Math.round(b / 6) * 6;
      // Deepen dark pixels into crisp ink
      const luma = 0.3 * qr + 0.59 * qg + 0.11 * qb;
      if (luma < 80) {
        od[i * 4] = 18; od[i * 4 + 1] = 24; od[i * 4 + 2] = 48; od[i * 4 + 3] = 255;
      } else {
        od[i * 4] = Math.min(255, qr);
        od[i * 4 + 1] = Math.min(255, qg);
        od[i * 4 + 2] = Math.min(255, qb);
        od[i * 4 + 3] = 255;
      }
    } else if (a > 22) {
      // Hard stepped alpha for crisp pixel silhouette
      od[i * 4] = 20; od[i * 4 + 1] = 26; od[i * 4 + 2] = 50; od[i * 4 + 3] = 220;
    } else {
      od[i * 4 + 3] = 0;
    }
  }
  ctx.putImageData(out, 0, 0);
  // Add crisp 1px dark pixel-art ink rim around alpha silhouette for HD-GBA readability
  const id2 = ctx.getImageData(0, 0, s, s);
  const d2 = id2.data;
  const out2 = new ImageData(s, s);
  const o2 = out2.data;
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const i = (y * s + x) * 4;
      if (d2[i + 3] > 120) {
        const luma = 0.3 * d2[i] + 0.59 * d2[i + 1] + 0.11 * d2[i + 2];
        const k = luma < 120 ? 0.78 : 1.12;
        o2[i] = Math.min(255, Math.round(d2[i] * k));
        o2[i + 1] = Math.min(255, Math.round(d2[i + 1] * k));
        o2[i + 2] = Math.min(255, Math.round(d2[i + 2] * k));
        o2[i + 3] = 255;
      } else if (d2[i + 3] > 15) {
        o2[i] = 18; o2[i + 1] = 24; o2[i + 2] = 48; o2[i + 3] = 230;
      } else {
        let nearFilled = false;
        for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
          const nx = x + dx, ny = y + dy;
          if (nx >= 0 && nx < s && ny >= 0 && ny < s && d2[(ny * s + nx) * 4 + 3] > 120) {
            nearFilled = true; break;
          }
        }
        if (nearFilled) {
          o2[i] = 18; o2[i + 1] = 24; o2[i + 2] = 48; o2[i + 3] = 205;
        } else {
          o2[i + 3] = 0;
        }
      }
    }
  }
  ctx.putImageData(out2, 0, 0);
  // Crisp 2×2 white square catchlights aligned to actual eye centers (x=13,35; y=21)
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(13, 21, 2, 2);
  ctx.fillRect(35, 21, 2, 2);
  const tex = finalizeTex(c, { srgb: true, nearest: true, repeat: false });
  tex.flipY = false;
  tex.needsUpdate = true;
  _texCache.set("emerald_pixel_face", tex);
  return tex;
}

// ---------------------------------------------------------------------------
// STYLE D — PS2 / Dreamcast Crisp 128×128 Hand-Painted Textures
// Bold Jet Set Radio / Colosseum / Mega Man Legends brush gradients, chunky folds & stripes
// ---------------------------------------------------------------------------
export function makePS2Textures() {
  if (_texCache.has("ps2_pack")) return _texCache.get("ps2_pack");
  const S = 128;

  function paintBase(fn) {
    const c = makeCanvas(S);
    const ctx = c.getContext("2d");
    fn(ctx, S);
    return finalizeTex(c, { srgb: true, nearest: true, repeat: true });
  }

  // 1. Painted Dreamcast Grass (128×128) — rich mid-jade calibrated for Dreamcast midtones
  const grass = paintBase((ctx, s) => {
    const rng = mulberry32(501);
    ctx.fillStyle = "#50A85C";
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 70; i++) {
      const x = rng() * s, y = rng() * s, w = 10 + rng() * 24, h = 6 + rng() * 14;
      ctx.fillStyle = rng() > 0.42 ? "rgba(136,208,86,0.48)" : "rgba(46,116,124,0.42)";
      ctx.beginPath();
      ctx.ellipse(x, y, w * 0.5, h * 0.5, rng() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 32; i++) {
      const x = rng() * s, y = rng() * s;
      ctx.fillStyle = rng() > 0.35 ? "#6EBE5A" : "#347A7E";
      ctx.fillRect(x, y, 4 + rng() * 10, 2 + rng() * 4);
    }
  });

  // 2. Painted Flagstone Plaza (128×128) — warm mid-tone grey-tan flagstones (calm, not dark spotty)
  const cobble = paintBase((ctx, s) => {
    const rng = mulberry32(502);
    ctx.fillStyle = "#8E887E";
    ctx.fillRect(0, 0, s, s);
    const n = 4, cell = s / n;
    for (let r = 0; r < n; r++) {
      for (let col = 0; col < n; col++) {
        const x = col * cell + 4, y = r * cell + 4;
        const w = cell - 8, h = cell - 8;
        ctx.fillStyle = rng() > 0.5 ? "#C8BCA6" : "#BDB098";
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, 7);
        ctx.fill();
        ctx.fillStyle = "#DCD2BE";
        ctx.beginPath();
        ctx.moveTo(x + 5, y + 4);
        ctx.lineTo(x + w - 16, y + 4);
        ctx.lineTo(x + w - 26, y + 12);
        ctx.lineTo(x + 5, y + 12);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "rgba(112, 108, 122, 0.34)";
        ctx.beginPath();
        ctx.moveTo(x + w - 22, y + h - 3);
        ctx.lineTo(x + w - 3, y + h - 3);
        ctx.lineTo(x + w - 3, y + 18);
        ctx.closePath();
        ctx.fill();
      }
    }
  });

  // 3. Painted Hero Jacket (128×128) — SMOOTH cobalt-blue gradient + soft vertical sheen ONLY (ZERO plaid/grid/stripes!)
  const jacket = paintBase((ctx, s) => {
    const grd = ctx.createLinearGradient(0, 0, 0, s);
    grd.addColorStop(0.0, "#2C72DE");
    grd.addColorStop(0.38, "#2262CE");
    grd.addColorStop(0.76, "#1A52B8");
    grd.addColorStop(1.0, "#1546A2");
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, s, s);
    // Single soft vertical fold sheen (zero horizontal/cross-hatch stripes)
    const hGrd = ctx.createLinearGradient(0, 0, s, 0);
    hGrd.addColorStop(0.0, "rgba(16, 44, 112, 0.25)");
    hGrd.addColorStop(0.34, "rgba(88, 158, 246, 0.28)");
    hGrd.addColorStop(0.56, "rgba(34, 98, 206, 0.0)");
    hGrd.addColorStop(0.84, "rgba(76, 144, 236, 0.18)");
    hGrd.addColorStop(1.0, "rgba(16, 44, 112, 0.28)");
    ctx.fillStyle = hGrd;
    ctx.fillRect(0, 0, s, s);
  });

  // 4. Painted Scarf (128×128) — clean sky-blue cloth with single crisp gold trim edge
  const scarf = paintBase((ctx, s) => {
    const grd = ctx.createLinearGradient(0, 0, s, s);
    grd.addColorStop(0.0, "#2E7ED8");
    grd.addColorStop(0.5, "#246CC6");
    grd.addColorStop(1.0, "#1B54AA");
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = "rgba(88, 168, 244, 0.36)";
    ctx.fillRect(12, 24, 14, s - 48);
    ctx.fillStyle = "#E4BE48";
    ctx.fillRect(0, 0, s, 11);
    ctx.fillStyle = "#F6D87A";
    ctx.fillRect(0, 0, s, 4);
  });

  // 5. Painted Tree Canopy (128×128) — bold painted dabs calibrated for Dreamcast midtones
  const leaf = paintBase((ctx, s) => {
    const rng = mulberry32(505);
    ctx.fillStyle = "#2A8A4A";
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 40; i++) {
      const x = rng() * s, y = rng() * s;
      ctx.fillStyle = rng() > 0.35 ? "#245C7A" : "#1E7648";
      ctx.beginPath();
      ctx.arc(x, y, 8 + rng() * 14, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 48; i++) {
      const x = rng() * s, y = rng() * s;
      ctx.fillStyle = rng() > 0.45 ? "#86C84A" : "#52AE44";
      ctx.beginPath();
      ctx.ellipse(x, y, 7 + rng() * 10, 4 + rng() * 6, rng() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#B6E068";
    for (let i = 0; i < 14; i++) {
      ctx.beginPath();
      ctx.arc(rng() * s, rng() * s, 3 + rng() * 4, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  // 6. Painted Bark (128×128)
  const bark = paintBase((ctx, s) => {
    const rng = mulberry32(506);
    ctx.fillStyle = "#68402A";
    ctx.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += 16) {
      ctx.fillStyle = "#304A74";
      ctx.fillRect(x, 0, 6, s);
      ctx.fillStyle = "#9C683C";
      ctx.fillRect(x + 8, 0, 4, s);
    }
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = "rgba(218, 168, 112, 0.48)";
      ctx.fillRect(rng() * s, rng() * s, 4, 16 + rng() * 18);
    }
  });

  // 7. Painted Castle Wall (128×128) — clean painted sandstone slabs + soft stone seams (no blue/orange banding)
  const wall = paintBase((ctx, s) => {
    const rng = mulberry32(507);
    ctx.fillStyle = "#746A6A";
    ctx.fillRect(0, 0, s, s);
    const rows = 4, cols = 2;
    const rh = s / rows, cw = s / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r & 1) ? cw * 0.5 : 0;
      for (let col = -1; col <= cols; col++) {
        const x = col * cw + off + 4, y = r * rh + 4;
        const w = cw - 8, h = rh - 8;
        ctx.fillStyle = rng() > 0.5 ? "#D8C296" : "#CAB488";
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, 6);
        ctx.fill();
        ctx.fillStyle = "#ECDABA";
        ctx.fillRect(x + 6, y + 5, w - 28, 9);
        ctx.fillStyle = "rgba(92, 86, 108, 0.36)";
        ctx.beginPath();
        ctx.moveTo(x + w - 18, y + h - 4);
        ctx.lineTo(x + w - 4, y + h - 4);
        ctx.lineTo(x + w - 4, y + 16);
        ctx.closePath();
        ctx.fill();
      }
    }
  });

  // 8. Painted Roof Shingle (128×128) — clean terracotta/coral shingles + warm umber grout (NO blue/purple base!)
  const shingle = paintBase((ctx, s) => {
    ctx.fillStyle = "#6C281E";
    ctx.fillRect(0, 0, s, s);
    const rows = 8, cols = 6;
    const th = s / rows, tw = s / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r & 1) ? tw * 0.5 : 0;
      for (let col = -1; col <= cols; col++) {
        const x = col * tw + off + 2, y = r * th + 2;
        ctx.fillStyle = (r + col) & 1 ? "#C85030" : "#D65E38";
        ctx.beginPath();
        ctx.roundRect(x, y, tw - 4, th - 4, 5);
        ctx.fill();
        ctx.fillStyle = "#EC965E";
        ctx.fillRect(x + 3, y + 2, tw - 10, 4);
        ctx.fillStyle = "rgba(88, 32, 24, 0.55)";
        ctx.fillRect(x + 2, y + th - 6, tw - 4, 4);
      }
    }
  });

  // 9. Painted Gold Metal (128×128) — warm antique gold (bright, zero copper-red)
  const gold = paintBase((ctx, s) => {
    const grd = ctx.createLinearGradient(0, 0, s, s);
    grd.addColorStop(0.0, "#FCE084");
    grd.addColorStop(0.24, "#F4CE4E");
    grd.addColorStop(0.48, "#D49822");
    grd.addColorStop(0.68, "#FAE078");
    grd.addColorStop(0.86, "#B87E1A");
    grd.addColorStop(1.0, "#EEC040");
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = "#FFF8D0";
    ctx.beginPath();
    ctx.moveTo(12, 18); ctx.lineTo(64, 10); ctx.lineTo(48, 22); ctx.lineTo(14, 28); ctx.closePath(); ctx.fill();
  });

  // 12. Painted Crimson Banner (128×128) — clean red cloth + gold border trim (ZERO blue/gold stripes)
  const banner = paintBase((ctx, s) => {
    ctx.fillStyle = "#C64638";
    ctx.fillRect(0, 0, s, s);
    // Subtle vertical painted cloth folds
    const fg = ctx.createLinearGradient(0, 0, s, 0);
    fg.addColorStop(0.0, "rgba(130, 34, 28, 0.45)");
    fg.addColorStop(0.25, "rgba(232, 96, 76, 0.42)");
    fg.addColorStop(0.5, "rgba(198, 70, 56, 0.0)");
    fg.addColorStop(0.78, "rgba(130, 34, 28, 0.42)");
    fg.addColorStop(1.0, "rgba(82, 24, 22, 0.55)");
    ctx.fillStyle = fg;
    ctx.fillRect(0, 0, s, s);
    // Clean gold border trim
    ctx.strokeStyle = "#E6C04C";
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, s - 12, s - 12);
    ctx.strokeStyle = "#A8362E";
    ctx.lineWidth = 3;
    ctx.strokeRect(14, 14, s - 28, s - 28);
  });

  // 10. Painted Skin (128×128) — clean warm peach-tan (calm, zero neon-orange!)
  const skin = paintBase((ctx, s) => {
    ctx.fillStyle = "#E2B086";
    ctx.fillRect(0, 0, s, s);
    const grd = ctx.createLinearGradient(0, 0, s, s);
    grd.addColorStop(0, "rgba(244,214,184,0.52)");
    grd.addColorStop(0.5, "rgba(226,176,134,0.0)");
    grd.addColorStop(1, "rgba(154,112,96,0.34)");
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, s, s);
  });

  // 11. Painted Hair (128×128) — clean dark espresso with subtle indigo sheen
  const hair = paintBase((ctx, s) => {
    ctx.fillStyle = "#281E22";
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 ? "#3C526E" : "#48363C";
      ctx.beginPath();
      ctx.moveTo(i * 22, 0);
      ctx.lineTo(i * 22 + 10, 0);
      ctx.lineTo(i * 22 - 4, s);
      ctx.lineTo(i * 22 - 14, s);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = "#6C8CC0";
    for (let i = 0; i < 4; i++) ctx.fillRect(14 + i * 28, 34, 5, 14);
  });

  // 12. Painted Plinth/Cliff (128×128)
  const plinth = paintBase((ctx, s) => {
    ctx.fillStyle = "#3D546E";
    ctx.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 24) {
      ctx.fillStyle = "#6C84A8";
      ctx.fillRect(0, y, s, 10);
      ctx.fillStyle = "#8CA2C2";
      ctx.fillRect(0, y, s, 4);
    }
  });

  const pack = { grass, cobble, jacket, scarf, leaf, bark, wall, shingle, gold, banner, skin, hair, plinth };
  _texCache.set("ps2_pack", pack);
  return pack;
}

// ---------------------------------------------------------------------------
// Style E (PS3 Cel-PBR) & Style F (Micro-Pixel) Subtle 256/64 Textures
// ---------------------------------------------------------------------------
export function makePS3Textures() {
  if (_texCache.has("ps3_pack")) return _texCache.get("ps3_pack");
  const makeTex = (size, seed, drawFn) => {
    const c = makeCanvas(size);
    const ctx = c.getContext("2d");
    drawFn(ctx, size, mulberry32(seed));
    return finalizeTex(c, { srgb: true, nearest: false, repeat: true });
  };

  const grass = makeTex(256, 601, (ctx, s, rng) => {
    ctx.fillStyle = "#2C9064";
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 150; i++) {
      ctx.fillStyle = rng() > 0.5 ? "rgba(64,162,104,0.28)" : "rgba(28,112,78,0.30)";
      ctx.beginPath();
      ctx.ellipse(rng() * s, rng() * s, 10 + rng() * 22, 5 + rng() * 12, rng() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  const cobble = makeTex(256, 602, (ctx, s, rng) => {
    ctx.fillStyle = "#7C7362";
    ctx.fillRect(0, 0, s, s);
    for (let r = 0; r < 4; r++) {
      for (let col = -1; col <= 4; col++) {
        const cw = s / 4, ch = s / 4, off = (r & 1) ? cw * 0.5 : 0;
        const x = col * cw + off + 3, y = r * ch + 3;
        ctx.fillStyle = rng() > 0.5 ? "#EBDCC0" : "#E2D0AE";
        ctx.beginPath(); ctx.roundRect(x, y, cw - 6, ch - 6, 6); ctx.fill();
        ctx.fillStyle = "rgba(255,248,232,0.52)"; ctx.fillRect(x + 5, y + 4, cw - 18, 4);
      }
    }
  });
  const roof = makeTex(256, 603, (ctx, s, rng) => {
    ctx.fillStyle = "#6C2A22";
    ctx.fillRect(0, 0, s, s);
    for (let r = 0; r < 6; r++) {
      for (let col = -1; col <= 6; col++) {
        const tw = s / 6, th = s / 6, off = (r & 1) ? tw * 0.5 : 0;
        const x = col * tw + off + 2, y = r * th + 2;
        ctx.fillStyle = rng() > 0.5 ? "#D86042" : "#C85034";
        ctx.beginPath(); ctx.roundRect(x, y, tw - 4, th - 4, 5); ctx.fill();
        ctx.fillStyle = "rgba(255,196,148,0.36)"; ctx.fillRect(x + 4, y + 3, tw - 12, 4);
      }
    }
  });
  const plinth = makeTex(256, 604, (ctx, s, rng) => {
    ctx.fillStyle = "#5A5E6A";
    ctx.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 20) {
      ctx.fillStyle = `rgb(${88 + Math.floor(rng() * 16)}, ${90 + Math.floor(rng() * 14)}, ${100 + Math.floor(rng() * 14)})`;
      ctx.fillRect(0, y, s, 16);
      ctx.fillStyle = "rgba(24, 28, 44, 0.34)"; ctx.fillRect(0, y + 16, s, 4);
    }
  });
  const pack = { grass, cobble, roof, plinth };
  _texCache.set("ps3_pack", pack);
  return pack;
}

export function makeMicroTextures() {
  if (_texCache.has("micro_pack")) return _texCache.get("micro_pack");
  const makeTex = (size, seed, drawFn) => {
    const c = makeCanvas(size);
    const ctx = c.getContext("2d");
    drawFn(ctx, size, mulberry32(seed));
    return finalizeTex(c, { srgb: true, nearest: true, repeat: true });
  };
  const grass = makeTex(64, 701, (ctx, s) => {
    drawPixelGrid(ctx, s, (x, y) => {
      const h = hash2(x, y, 701);
      if (h > 0.88) return "#54C476";
      if (h < 0.12) return "#46B468";
      return h > 0.5 ? "#50C072" : "#4ABC6E";
    });
  });
  const cobble = makeTex(64, 702, (ctx, s) => {
    drawPixelGrid(ctx, s, (x, y) => {
      const row = Math.floor(y / 16);
      const lx = (x + ((row & 1) ? 8 : 0)) % 16;
      const ly = y % 16;
      if (ly === 0 || lx === 0) return "#A69478";
      if (ly === 1 || lx === 1) return "#FFF8EA";
      if (ly === 15 || lx === 15) return "#D2BC98";
      const h = hash2(Math.floor((x + ((row & 1) ? 8 : 0)) / 16), row, 702);
      return h > 0.6 ? "#F7ECD4" : h > 0.25 ? "#EFE0C2" : "#E8D6B4";
    });
  });
  const roof = makeTex(64, 703, (ctx, s) => {
    drawPixelGrid(ctx, s, (x, y) => {
      const row = Math.floor(y / 8);
      const lx = (x + ((row & 1) ? 4 : 0)) % 8;
      const ly = y % 8;
      if (ly === 7) return "#943822";
      if (ly === 0) return "#FF9A68";
      if (lx === 7) return "#B44A2E";
      return hash2(Math.floor((x + ((row & 1) ? 4 : 0)) / 8), row, 703) > 0.5 ? "#EC7450" : "#DF6642";
    });
  });
  const plinth = makeTex(64, 704, (ctx, s) => {
    drawPixelGrid(ctx, s, (x, y) => {
      const ly = y % 16, lx = (x + ((Math.floor(y / 16) & 1) ? 8 : 0)) % 16;
      if (ly === 0 || lx === 0) return "#828998";
      if (ly === 1 || lx === 1) return "#CDD3DE";
      return hash2(lx, ly, 704) > 0.5 ? "#9BA2B2" : "#8E96A8";
    });
  });
  const pack = { grass, cobble, roof, plinth };
  _texCache.set("micro_pack", pack);
  return pack;
}

// Style B: Wonderhop crisp painted-toon ground/wall textures (subtle warm texture, not flat cream!)
export function makeWonderhopTextures() {
  if (_texCache.has("wh_pack")) return _texCache.get("wh_pack");
  const S = 256;
  const make = (fn) => {
    const c = makeCanvas(S);
    const ctx = c.getContext("2d");
    fn(ctx, S, mulberry32(801));
    return finalizeTex(c, { srgb: true, nearest: false, repeat: true });
  };
  const cobble = make((ctx, s, rng) => {
    ctx.fillStyle = "#9A8A74";
    ctx.fillRect(0, 0, s, s);
    const n = 4, cell = s / n;
    for (let r = 0; r < n; r++) {
      for (let col = 0; col < n; col++) {
        const off = (r & 1) ? cell * 0.5 : 0;
        const x = col * cell + off + 3, y = r * cell + 3;
        const w = cell - 6, h = cell - 6;
        const pal = ["#EADAC0", "#E2CEAA", "#D8C29A", "#F0E4CC"];
        ctx.fillStyle = pal[Math.floor(rng() * pal.length)];
        ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill();
        ctx.fillStyle = "rgba(255,246,228,0.58)";
        ctx.beginPath(); ctx.roundRect(x + 6, y + 5, w - 16, 9, 4); ctx.fill();
        ctx.fillStyle = "rgba(130,112,88,0.34)";
        ctx.beginPath(); ctx.roundRect(x + 8, y + h - 10, w - 14, 6, 3); ctx.fill();
      }
    }
  });
  const grass = make((ctx, s, rng) => {
    ctx.fillStyle = "#58C686";
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 65; i++) {
      const x = rng() * s, y = rng() * s, r = 12 + rng() * 26;
      ctx.fillStyle = rng() > 0.48 ? "rgba(114,220,158,0.42)" : "rgba(64,172,114,0.38)";
      ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.72, rng() * 3, 0, Math.PI * 2); ctx.fill();
    }
  });
  const wall = make((ctx, s, rng) => {
    ctx.fillStyle = "#98A4BE";
    ctx.fillRect(0, 0, s, s);
    const rows = 4, cols = 2, rh = s / rows, cw = s / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r & 1) ? cw * 0.5 : 0;
      for (let col = -1; col <= cols; col++) {
        const x = col * cw + off + 3, y = r * rh + 3;
        ctx.fillStyle = rng() > 0.5 ? "#F0E2C8" : "#E6D4B2";
        ctx.beginPath(); ctx.roundRect(x, y, cw - 6, rh - 6, 8); ctx.fill();
        ctx.fillStyle = "rgba(255,250,238,0.50)";
        ctx.fillRect(x + 6, y + 5, cw - 22, 8);
      }
    }
  });
  const plinth = make((ctx, s, rng) => {
    ctx.fillStyle = "#48567A";
    ctx.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 32) {
      ctx.fillStyle = `rgb(${78 + Math.floor(rng() * 14)}, ${92 + Math.floor(rng() * 14)}, ${128 + Math.floor(rng() * 16)})`;
      ctx.fillRect(0, y, s, 25);
      ctx.fillStyle = "#364368"; ctx.fillRect(0, y + 25, s, 7);
    }
  });
  const roof = make((ctx, s, rng) => {
    ctx.fillStyle = "#9E3E2C";
    ctx.fillRect(0, 0, s, s);
    const rows = 6, cols = 6, th = s / rows, tw = s / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r & 1) ? tw * 0.5 : 0;
      for (let col = -1; col <= cols; col++) {
        const x = col * tw + off + 2, y = r * th + 2;
        ctx.fillStyle = rng() > 0.5 ? "#EA6A4C" : "#DC5A3E";
        ctx.beginPath(); ctx.roundRect(x, y, tw - 4, th - 4, 6); ctx.fill();
        ctx.fillStyle = "rgba(255,190,150,0.46)"; ctx.fillRect(x + 4, y + 3, tw - 14, 5);
      }
    }
  });
  const leaf = make((ctx, s, rng) => {
    ctx.fillStyle = "#3FBA88";
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 45; i++) {
      ctx.fillStyle = rng() > 0.5 ? "rgba(110,226,170,0.44)" : "rgba(42,154,112,0.42)";
      ctx.beginPath(); ctx.arc(rng() * s, rng() * s, 10 + rng() * 18, 0, Math.PI * 2); ctx.fill();
    }
  });
  const pack = { cobble, grass, wall, plinth, roof, leaf };
  _texCache.set("wh_pack", pack);
  return pack;
}

// ---------------------------------------------------------------------------
// Effective Palette per Style (keeps semantic identity across all 6 styles!)
// ---------------------------------------------------------------------------
const STYLE_PALETTES = {
  A_SMOOTH_NSEKAI: {
    sky: { horizon: "#DCE8F4", mid: "#7DA8DC", zenith: "#365FA8", ground: "#82969C" },
    grass: "#569A66",
    grassRim: "#3E7452",
    cobble: "#C8C6C0",
    plinth: "#6E747E",
    roof: "#BA664E",
    stone: "#B2B4B4",
    treeLeaf: "#468E5C",
    treeBark: "#6E4C36",
    wallTint: "#FFF8EE",
    pillarTint: "#FFF6E8",
    bannerTint: "#EE5B44",
    hero: {
      skin: [0.90, 0.67, 0.52],
      hair: [0.20, 0.14, 0.12],
      torso: [0.16, 0.23, 0.38],
      sleeve: [0.20, 0.54, 0.94],
      pants: [0.15, 0.18, 0.29],
      power: [0.20, 0.86, 1.0],
      scarf: { color: [0.20, 0.58, 0.94], trimColor: [0.98, 0.80, 0.26] },
    },
    gobletGold: "#E8B638",
    gobletAccent: "#FFDC6E",
    lanternCore: "#FFE086",
    lanternCoreEmissive: 2.3,
    lanternMetal: "#2E3548",
    flowers: ["#FF7A62", "#FFE074", "#8AE4FF"],
    bush: "#3F9452",
  },
  B_WONDERHOP_CEL: {
    sky: { horizon: "#F2EEDE", mid: "#92C8F4", zenith: "#3B78E4", ground: "#68C88E" },
    grass: "#58C686",
    grassRim: "#3EAA72",
    cobble: "#EADAC0",
    plinth: "#5C6A8C",
    roof: "#EC684C",
    stone: "#DFD2B8",
    treeLeaf: "#44C28E",
    treeBark: "#8A5A3A",
    wallTint: "#FFF6E4",
    pillarTint: "#F2E6CE",
    bannerTint: "#F26B52",
    hero: {
      skin: [0.93, 0.70, 0.55],
      hair: [0.18, 0.13, 0.12],
      torso: [0.16, 0.23, 0.38],
      sleeve: [0.20, 0.54, 0.94],
      pants: [0.15, 0.18, 0.29],
      power: [0.20, 0.86, 1.0],
      scarf: { color: [0.20, 0.58, 0.94], trimColor: [0.98, 0.80, 0.26] },
    },
    gobletGold: "#FFD054",
    gobletAccent: "#FFF0A0",
    lanternCore: "#FFE68A",
    lanternCoreEmissive: 1.8,
    lanternMetal: "#27324E",
    flowers: ["#F46C54", "#58D6B0", "#FFD166"],
    bush: "#3CC08C",
  },
  C_EMERALD_GAMMA_3D: {
    sky: { horizon: "#B4EEF4", mid: "#58C4E6", zenith: "#2A96D4", ground: "#3CA466" },
    grass: "#36AE68",
    grassRim: "#248250",
    cobble: "#ECE6CC",
    plinth: "#8A9280",
    roof: "#CE5C3C",
    stone: "#CCD0B2",
    treeLeaf: "#36B05E",
    treeBark: "#744E34",
    wallTint: "#F4F2E2",
    pillarTint: "#ECECD8",
    bannerTint: "#DE5A44",
    hero: {
      skin: [0.93, 0.70, 0.54],
      hair: [0.19, 0.14, 0.13],
      torso: [0.16, 0.23, 0.38],
      sleeve: [0.20, 0.54, 0.94],
      pants: [0.15, 0.18, 0.29],
      power: [0.22, 0.86, 1.0],
      scarf: { color: [0.20, 0.58, 0.94], trimColor: [0.98, 0.80, 0.26] },
    },
    gobletGold: "#F2C43A",
    gobletAccent: "#FFE882",
    lanternCore: "#FFEC96",
    lanternCoreEmissive: 2.0,
    lanternMetal: "#34445E",
    flowers: ["#F26A54", "#FFE07A", "#9CE884"],
    bush: "#329656",
  },
  D_PS2_DREAMCAST: {
    sky: { horizon: "#C8E2F8", mid: "#5698DC", zenith: "#2A58B0", ground: "#5E80B8" },
    grass: "#469E54",
    grassRim: "#2C7E50",
    cobble: "#CCB282",
    plinth: "#506490",
    roof: "#CC5432",
    stone: "#C6B486",
    treeLeaf: "#4EB24E",
    treeBark: "#724628",
    wallTint: "#EFE0BC",
    pillarTint: "#E6D4AE",
    bannerTint: "#DC5438",
    hero: {
      skin: [0.90, 0.68, 0.52],
      hair: [0.20, 0.14, 0.15],
      torso: [0.16, 0.35, 0.74],
      sleeve: [0.18, 0.46, 0.86],
      pants: [0.15, 0.18, 0.30],
      power: [0.20, 0.86, 1.0],
      scarf: { color: [0.20, 0.52, 0.88], trimColor: [0.96, 0.78, 0.28] },
    },
    gobletGold: "#EAB432",
    gobletAccent: "#FFD86E",
    lanternCore: "#F4D070",
    lanternCoreEmissive: 1.6,
    lanternMetal: "#2A3858",
    flowers: ["#E65A44", "#EECC58", "#60BCE8"],
    bush: "#3E9852",
  },
  E_PS3_CEL_PBR: {
    sky: { horizon: "#CAF0FF", mid: "#5AB4F8", zenith: "#1E52C6", ground: "#428C7E" },
    grass: "#2A9468",
    grassRim: "#1F7858",
    cobble: "#F4DEC0",
    plinth: "#565C78",
    roof: "#E45E3C",
    stone: "#D6C2A2",
    treeLeaf: "#269A6A",
    treeBark: "#684430",
    wallTint: "#FFF6E8",
    pillarTint: "#FFF4E4",
    bannerTint: "#F05846",
    hero: {
      skin: [0.94, 0.70, 0.55],
      hair: [0.18, 0.13, 0.14],
      torso: [0.15, 0.23, 0.40],
      sleeve: [0.18, 0.52, 0.92],
      pants: [0.14, 0.17, 0.29],
      power: [0.28, 0.90, 1.0],
      scarf: { color: [0.16, 0.58, 0.94], trimColor: [0.99, 0.80, 0.28] },
    },
    gobletGold: "#F6BE3A",
    gobletAccent: "#FFE478",
    lanternCore: "#FFF2A8",
    lanternCoreEmissive: 6.2, // triggers restrained HDR bloom!
    lanternMetal: "#25304C",
    flowers: ["#FF7C62", "#FFDA66", "#68E8FF"],
    bush: "#2A9464",
  },
  F_MICRO_PIXEL_3D: {
    sky: { horizon: "#B6F0FF", mid: "#4CB6FC", zenith: "#1E6CE0", ground: "#64D894" },
    grass: "#4CBC6E",
    grassRim: "#38A45E",
    cobble: "#FFF0D2",
    plinth: "#92A0BA",
    roof: "#FF6242",
    stone: "#D8CEB8",
    treeLeaf: "#4AC46E",
    treeBark: "#865838",
    wallTint: "#FFF9EC",
    pillarTint: "#FFF7E8",
    bannerTint: "#F2644A",
    hero: {
      skin: [0.97, 0.77, 0.61],
      hair: [0.19, 0.14, 0.14],
      torso: [0.18, 0.28, 0.48],
      sleeve: [0.20, 0.54, 0.92],
      pants: [0.16, 0.20, 0.33],
      power: [0.32, 0.88, 0.86],
      scarf: { color: [0.20, 0.58, 0.94], trimColor: [1.0, 0.82, 0.30] },
    },
    gobletGold: "#FFCA3A",
    gobletAccent: "#FFF09A",
    lanternCore: "#FFE890",
    lanternCoreEmissive: 2.5,
    lanternMetal: "#364058",
    flowers: ["#FF6E56", "#FFD85C", "#74D6FF"],
    bush: "#45B866",
  },
};

// ---------------------------------------------------------------------------
// Custom Shader Injectors (All safe, Three.js r174 compatible)
// ---------------------------------------------------------------------------
function makeBayer4x4Texture() {
  const mat = [
    0, 8, 2, 10,
    12, 4, 14, 6,
    3, 11, 1, 9,
    15, 7, 13, 5,
  ];
  const data = new Uint8Array(16 * 4);
  for (let i = 0; i < 16; i++) {
    const v = Math.round(((mat[i] + 0.5) / 16) * 255);
    data[i * 4] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, 4, 4, THREE.RGBAFormat);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

// Style B: Wonderhop hair specular pill dot + curved sheen band
function injectWonderhopToonPill(mat, uniforms) {
  if (!mat || mat.userData._whPillInjected) return mat;
  mat.userData._whPillInjected = true;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWhKeyDirView = uniforms.uKeyDirView;
    shader.uniforms.uWhPillColor = { value: new THREE.Color("#E4F4FF") };
    shader.fragmentShader =
      /* glsl */ `
      uniform vec3 uWhKeyDirView;
      uniform vec3 uWhPillColor;
      ` + shader.fragmentShader;
    const chunk = /* glsl */ `
      {
        vec3 whN = normalize(normal);
        vec3 whV = normalize(vViewPosition);
        vec3 whH = normalize(normalize(uWhKeyDirView) + whV);
        float whNdh = max(dot(whN, whH), 0.0);
        float pillDot = smoothstep(0.925, 0.952, whNdh);
        float pillBand = smoothstep(0.85, 0.868, whNdh) * (1.0 - smoothstep(0.874, 0.888, whNdh));
        outgoingLight += uWhPillColor * (pillDot * 0.40 + pillBand * 0.14);
      }
      #include <opaque_fragment>
    `;
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", chunk);
  };
  mat.customProgramCacheKey = () => "wh_toon_pill_v1";
  return mat;
}

// Style C: True-3D box-mapped Nearest pixel-art texture + sunny Emerald rim
function injectBoxPixelMaterial(mat, {
  pixelMap,
  texRes = 64,
  pixelScale = 0.24,
  usePlanarUV = 0.0,
  tint = new THREE.Color(1, 1, 1),
  rimColor = new THREE.Color("#FFD478"),
  rimStrength = 0.18,
  colorMix = 1.0,
  variantKey = "pix",
}) {
  if (!mat) return mat;
  mat.userData._boxPix = true;
  const localUniforms = {
    uPixelMap: { value: pixelMap },
    uTexRes: { value: texRes },
    uPixelScale: { value: pixelScale },
    uUsePlanarUV: { value: usePlanarUV },
    uTintColor: { value: tint.clone() },
    uColorMix: { value: colorMix },
    uRimColor: { value: rimColor.clone() },
    uRimStrength: { value: rimStrength },
  };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, localUniforms);
    shader.vertexShader =
      /* glsl */ `
      varying vec3 vPixWPos;
      varying vec3 vPixWNorm;
      ` + shader.vertexShader.replace(
      "#include <project_vertex>",
      /* glsl */ `
      #include <project_vertex>
      vec4 pixWp = modelMatrix * vec4(transformed, 1.0);
      vPixWPos = pixWp.xyz;
      vPixWNorm = normalize(mat3(modelMatrix) * objectNormal);
      `
    );
    shader.fragmentShader =
      /* glsl */ `
      uniform sampler2D uPixelMap;
      uniform float uTexRes;
      uniform float uPixelScale;
      uniform float uUsePlanarUV;
      uniform vec3 uTintColor;
      uniform float uColorMix;
      uniform vec3 uRimColor;
      uniform float uRimStrength;
      varying vec3 vPixWPos;
      varying vec3 vPixWNorm;

      vec3 pixS2L(vec3 c) {
        return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
      }
      ` + shader.fragmentShader
        .replace(
          "#include <map_fragment>",
          /* glsl */ `
          vec3 pixCol = vec3(0.0);
          if (uUsePlanarUV > 0.5) {
            vec2 puv = vPixWPos.xz * uPixelScale;
            // Exact pixel-center snapping for zero blur
            vec2 snapUv = (floor(puv * uTexRes) + 0.5) / uTexRes;
            pixCol = pixS2L(texture2D(uPixelMap, snapUv).rgb);
          } else {
            vec3 pw = vPixWPos * uPixelScale;
            vec3 wn = abs(normalize(vPixWNorm));
            vec3 bw = pow(wn, vec3(6.0));
            bw /= max(1e-4, bw.x + bw.y + bw.z);
            vec2 uvX = vec2(pw.z, pw.y);
            vec2 uvY = vec2(pw.x, pw.z);
            vec2 uvZ = vec2(pw.x, pw.y);
            vec3 cX = pixS2L(texture2D(uPixelMap, (floor(uvX * uTexRes) + 0.5) / uTexRes).rgb);
            vec3 cY = pixS2L(texture2D(uPixelMap, (floor(uvY * uTexRes) + 0.5) / uTexRes).rgb);
            vec3 cZ = pixS2L(texture2D(uPixelMap, (floor(uvZ * uTexRes) + 0.5) / uTexRes).rgb);
            pixCol = cX * bw.x + cY * bw.y + cZ * bw.z;
          }
          vec3 finalPix = pixCol * pixS2L(uTintColor);
          diffuseColor.rgb = mix(diffuseColor.rgb, finalPix, uColorMix);
          `
        )
        .replace(
          "#include <opaque_fragment>",
          /* glsl */ `
          {
            vec3 epN = normalize(normal);
            vec3 epV = normalize(vViewPosition);
            float epFres = pow(clamp(1.0 - max(dot(epN, epV), 0.0), 0.0, 1.0), 2.8);
            outgoingLight += uRimColor * (epFres * uRimStrength);
          }
          #include <opaque_fragment>
          `
        );
  };
  mat.customProgramCacheKey = () => `box_pixel_v1_${variantKey}`;
  return mat;
}

// Style D: PS2 / Dreamcast strong warm/cool vertex-style lighting + punchy rim
function injectWarmCoolPS2(mat, uniforms) {
  if (!mat || mat.userData._ps2Injected) return mat;
  mat.userData._ps2Injected = true;
  const prevCompile = mat.onBeforeCompile;
  const hasPrev = typeof prevCompile === "function" && prevCompile !== THREE.Material.prototype.onBeforeCompile;
  const prevCacheKey = mat.customProgramCacheKey;
  mat.onBeforeCompile = (shader, renderer) => {
    if (hasPrev) prevCompile(shader, renderer);
    shader.uniforms.uPS2KeyDirView = uniforms.uKeyDirView;
    shader.uniforms.uPS2WarmTint = { value: new THREE.Color("#FFE9C4") };
    shader.uniforms.uPS2ShadowTint = { value: new THREE.Color("#344678") };
    shader.uniforms.uPS2RimColor = { value: new THREE.Color("#FFF4C8") };
    shader.uniforms.uPS2RimStrength = { value: 0.44 };
    shader.fragmentShader =
      /* glsl */ `
      uniform vec3 uPS2KeyDirView;
      uniform vec3 uPS2WarmTint;
      uniform vec3 uPS2ShadowTint;
      uniform vec3 uPS2RimColor;
      uniform float uPS2RimStrength;
      ` + shader.fragmentShader;
    const chunk = /* glsl */ `
      {
        vec3 pN = normalize(normal);
        vec3 pV = normalize(vViewPosition);
        float ndl = dot(pN, normalize(uPS2KeyDirView));
        float litStep = smoothstep(-0.10, 0.14, ndl);
        float ndv = clamp(dot(pN, pV), 0.0, 1.0);
        float rim = pow(1.0 - ndv, 2.35) * (0.45 + 0.55 * smoothstep(-0.3, 0.5, ndl));
        vec3 baseC = diffuseColor.rgb;
        // Calibrated warm cream key vs cool indigo shadow tint (zero whiteout)
        vec3 coolTint = vec3(0.48, 0.58, 0.86);
        vec3 warmTint = vec3(1.02, 0.96, 0.86);
        vec3 coolShade = baseC * coolTint * 0.88;
        vec3 warmLit = baseC * warmTint * 1.04;
        vec3 retroBase = mix(coolShade, warmLit, litStep);
        float directPortion = clamp(length(reflectedLight.directSpecular) * 1.2, 0.0, 1.2);
        float pbrLuma = max(0.001, dot(outgoingLight, vec3(0.299, 0.587, 0.114)));
        vec3 specPreserve = (reflectedLight.directSpecular * 0.85 + reflectedLight.indirectSpecular * 0.42);
        float baseLuma = max(0.001, dot(baseC, vec3(0.299, 0.587, 0.114)));
        float shadingScale = clamp(pbrLuma / baseLuma, 0.35, 1.65);
        outgoingLight = retroBase * mix(0.82, 1.0, clamp(shadingScale * 0.60, 0.0, 1.0))
          + specPreserve
          + max(outgoingLight - baseC * pbrLuma, vec3(0.0)) * 0.35
          + uPS2RimColor * (rim * uPS2RimStrength * 0.55 * (0.65 + 0.35 * directPortion));
      }
      #include <opaque_fragment>
    `;
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", chunk);
  };
  mat.customProgramCacheKey = () => `ps2_warm_cool_v2_${hasPrev && typeof prevCacheKey === "function" ? prevCacheKey.call(mat) : "std"}`;
  return mat;
}

// Style E: PS3 Indie Cel-PBR (2-step cel highlight terminator + diagonal halftone shadow dots + cyan/gold Fresnel rim)
function injectPS3CelPBR(mat, uniforms, { isSkin = false, isHair = false } = {}) {
  if (!mat || mat.userData._ps3Injected) return mat;
  mat.userData._ps3Injected = true;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uPS3KeyDirView = uniforms.uKeyDirView;
    shader.uniforms.uPS3RimGold = { value: new THREE.Color("#FFD056") };
    shader.uniforms.uPS3RimCyan = { value: new THREE.Color("#36DEFF") };
    shader.uniforms.uPS3RimStrength = { value: isHair ? 0.38 : 0.28 };
    shader.uniforms.uPS3HalftoneScale = { value: 0.24 };
    shader.uniforms.uPS3HalftoneStrength = { value: isSkin ? 0.46 : 0.74 };
    shader.fragmentShader =
      /* glsl */ `
      uniform vec3 uPS3KeyDirView;
      uniform vec3 uPS3RimGold;
      uniform vec3 uPS3RimCyan;
      uniform float uPS3RimStrength;
      uniform float uPS3HalftoneScale;
      uniform float uPS3HalftoneStrength;
      ` + shader.fragmentShader;
    const chunk = /* glsl */ `
      {
        vec3 cN = normalize(normal);
        vec3 cV = normalize(vViewPosition);
        float ndl = dot(cN, normalize(uPS3KeyDirView));
        float ndv = clamp(dot(cN, cV), 0.0, 1.0);

        // Quantized 2-step cel highlight terminator (mid + crisp upper highlight step)
        float step1 = smoothstep(0.04, 0.10, ndl);
        float step2 = smoothstep(0.48, 0.56, ndl);
        float celTerm = step1 * 0.78 + step2 * 0.28;
        float celScale = mix(0.70, 1.16, celTerm);
        outgoingLight *= celScale;

        // Subtle diagonal 45-deg halftone shadow dots in deep shadow regions
        float shadowDeep = 1.0 - smoothstep(-0.14, 0.28, ndl);
        float hx = gl_FragCoord.x + gl_FragCoord.y;
        float hy = gl_FragCoord.x - gl_FragCoord.y;
        vec2 hCell = fract(vec2(hx, hy) * uPS3HalftoneScale) - 0.5;
        float hDist = length(hCell);
        float hDot = 1.0 - smoothstep(0.18, 0.29, hDist);
        float halftone = hDot * smoothstep(0.18, 0.72, shadowDeep) * uPS3HalftoneStrength;
        outgoingLight = mix(outgoingLight, outgoingLight * vec3(0.36, 0.42, 0.72) + vec3(0.014, 0.024, 0.068), halftone);

        // Colored cyan/gold Fresnel rim (silhouette-hugging, no front hair-tip clutter)
        float fres = pow(1.0 - ndv, 3.1);
        float keySide = smoothstep(0.05, 0.55, ndl);
        vec3 dualRim = mix(uPS3RimCyan, uPS3RimGold, keySide);
        outgoingLight += dualRim * (fres * uPS3RimStrength);
      }
      #include <opaque_fragment>
    `;
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", chunk);
  };
  mat.customProgramCacheKey = () => `ps3_cel_pbr_v1_${isSkin ? "skin" : isHair ? "hair" : "std"}`;
  return mat;
}

// Style F: HD Micro-Pixel 3D (tight 16×16 micro-step bevel & corner shading, zero blockiness!)
function injectMicroPixelBevel(mat, uniforms, { freq = 17.0, bevelStrength = 1.0, cellVar = 0.042, gloss = 0.85, variantKey = "std" } = {}) {
  if (!mat || mat.userData._mpInjected) return mat;
  mat.userData._mpInjected = true;
  const localU = {
    uMpFreq: { value: freq },
    uMpBevel: { value: 0.20 },
    uMpBevelStrength: { value: bevelStrength * 1.25 },
    uMpVar: { value: cellVar * 1.0 },
    uMpGloss: { value: gloss * 0.78 },
  };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, localU);
    shader.vertexShader =
      /* glsl */ `
      varying vec3 vMpWorldPos;
      varying vec3 vMpWorldNorm;
      ` + shader.vertexShader.replace(
      "#include <project_vertex>",
      /* glsl */ `
      #include <project_vertex>
      vec4 mpWp = modelMatrix * vec4(transformed, 1.0);
      vMpWorldPos = mpWp.xyz;
      vMpWorldNorm = normalize(mat3(modelMatrix) * objectNormal);
      `
    );
    shader.fragmentShader =
      /* glsl */ `
      uniform float uMpFreq;
      uniform float uMpBevel;
      uniform float uMpBevelStrength;
      uniform float uMpVar;
      uniform float uMpGloss;
      varying vec3 vMpWorldPos;
      varying vec3 vMpWorldNorm;
      ` + shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      /* glsl */ `
      {
        vec3 mpN = normalize(vMpWorldNorm);
        vec3 mpAbsN = abs(mpN);
        vec2 mpUV;
        float mpAxis;
        if (mpAbsN.y >= mpAbsN.x && mpAbsN.y >= mpAbsN.z) {
          mpUV = vMpWorldPos.xz; mpAxis = 1.0;
        } else if (mpAbsN.x >= mpAbsN.z) {
          mpUV = vMpWorldPos.zy; mpAxis = 0.0;
        } else {
          mpUV = vMpWorldPos.xy; mpAxis = 2.0;
        }
        vec2 mpC = mpUV * uMpFreq;
        vec2 mpF = fract(mpC);
        vec2 mpCell = floor(mpC);
        vec2 mpEdge = min(mpF, 1.0 - mpF);
        float mpNearX = mpEdge.x;
        float mpNearY = mpEdge.y;

        // Subtle micro-step bevel: thin crisp highlight on top edge, crisp crevice on bottom edge
        float topBand = 1.0 - smoothstep(0.0, uMpBevel, mpNearX);
        float botBand = 1.0 - smoothstep(0.0, uMpBevel, mpNearX);
        float isTop = smoothstep(0.45, 0.72, mpF.y);
        float isBot = 1.0 - smoothstep(0.28, 0.55, mpF.y);
        float corner = (1.0 - smoothstep(0.0, uMpBevel * 1.25, mpNearX))
                     * (1.0 - smoothstep(0.0, uMpBevel * 1.25, mpNearY));
        // Deterministic cell hash for subtle micro-facet variation (±3-4%)
        float mpHash = fract(sin(dot(mpCell + mpAxis * 19.0, vec2(12.9898, 78.233))) * 43758.5453);
        float mpVar = mix(1.0 - uMpVar, 1.0 + uMpVar, mpHash);

        float bevelDelta = (topBand * isTop * 0.095 - botBand * isBot * 0.095 - corner * 0.072) * uMpBevelStrength;
        // Slight facet slope so each micro-cell reads as a crisp beveled micro-tile
        float facetGrad = ((mpF.x - 0.5) * 0.30 + (0.5 - mpF.y) * 0.40) * 0.044 * uMpBevelStrength;
        outgoingLight *= mpVar * (1.0 + bevelDelta + facetGrad);

        // Crisp tiny micro-highlight glint along upper bevel lip on glossy/face surfaces
        float topLip = topBand * smoothstep(0.55, 0.95, mpF.y);
        outgoingLight += vec3(0.98, 0.96, 0.90) * (topLip * 0.018 * uMpGloss);
      }
      #include <opaque_fragment>
      `
    );
  };
  mat.customProgramCacheKey = () => `mp_bevel_v1_${variantKey}`;
  return mat;
}

// ---------------------------------------------------------------------------
// Inverted-Hull Smooth-Normal Outline Builder (Style B & toggleable Outlines)
// ---------------------------------------------------------------------------
function getSmoothedOutlineGeometry(origGeo) {
  if (origGeo.userData._smoothedOutlineGeo) return origGeo.userData._smoothedOutlineGeo;
  const geo = origGeo.clone();
  const pos = geo.attributes.position;
  const idx = geo.index;
  const vCount = pos.count;
  const accum = new Map();
  const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3();
  const ab = new THREE.Vector3(), ac = new THREE.Vector3(), fn = new THREE.Vector3();
  const keys = new Array(vCount);
  for (let i = 0; i < vCount; i++) {
    keys[i] = `${Math.round(pos.getX(i) * 1500)},${Math.round(pos.getY(i) * 1500)},${Math.round(pos.getZ(i) * 1500)}`;
  }
  const addTri = (i0, i1, i2) => {
    vA.fromBufferAttribute(pos, i0);
    vB.fromBufferAttribute(pos, i1);
    vC.fromBufferAttribute(pos, i2);
    ab.subVectors(vB, vA);
    ac.subVectors(vC, vA);
    fn.crossVectors(ab, ac); // area-weighted
    for (const k of [keys[i0], keys[i1], keys[i2]]) {
      let v = accum.get(k);
      if (!v) { v = new THREE.Vector3(); accum.set(k, v); }
      v.add(fn);
    }
  };
  if (idx) {
    for (let t = 0; t < Math.floor(idx.count / 3); t++) {
      addTri(idx.getX(t * 3), idx.getX(t * 3 + 1), idx.getX(t * 3 + 2));
    }
  } else {
    for (let t = 0; t < Math.floor(vCount / 3); t++) {
      addTri(t * 3, t * 3 + 1, t * 3 + 2);
    }
  }
  const outArr = new Float32Array(vCount * 3);
  const origNorm = origGeo.attributes.normal;
  for (let i = 0; i < vCount; i++) {
    const v = accum.get(keys[i]);
    if (v && v.lengthSq() > 1e-10) {
      v.normalize();
      outArr[i * 3] = v.x; outArr[i * 3 + 1] = v.y; outArr[i * 3 + 2] = v.z;
    } else if (origNorm) {
      outArr[i * 3] = origNorm.getX(i); outArr[i * 3 + 1] = origNorm.getY(i); outArr[i * 3 + 2] = origNorm.getZ(i);
    } else {
      outArr[i * 3 + 1] = 1;
    }
  }
  geo.setAttribute("aOutlineNormal", new THREE.BufferAttribute(outArr, 3));
  origGeo.userData._smoothedOutlineGeo = geo;
  return geo;
}

export function createHullOutlineMaterial(colorHex = "#1D2233", thicknessPx = 2.0, sharedUniforms = null) {
  const uThick = sharedUniforms?.uThicknessPx || { value: thicknessPx };
  const uViewH = sharedUniforms?.uViewportHeight || { value: 1152 };
  const uFov = sharedUniforms?.uCamFovRad || { value: 0.55 };
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: true,
    depthTest: true,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uThicknessPx: uThick,
      uViewportHeight: uViewH,
      uCamFovRad: uFov,
    },
    vertexShader: /* glsl */ `
      attribute vec3 aOutlineNormal;
      uniform float uThicknessPx;
      uniform float uViewportHeight;
      uniform float uCamFovRad;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vec3 nView = normalize(normalMatrix * aOutlineNormal);
        float depth = max(1.0, -mvPos.z);
        float pixelWorld = depth * 2.0 * tan(uCamFovRad * 0.5) / max(1.0, uViewportHeight);
        float worldThick = clamp(pixelWorld * uThicknessPx, 0.004, 0.068);
        // Slight front-facing back-cull guard: BackSide already culls front faces;
        // smooth-normal extrusion keeps box corners seamless with zero z-spaghetti.
        mvPos.xyz += nView * worldThick;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      void main() {
        gl_FragColor = vec4(uColor, 1.0);
      }
    `,
  });
  mat.userData.isHullOutline = true;
  return mat;
}

const OUTLINE_SKIP_ROLES = new Set([
  "face",
  "visor_glass",
  "lantern_core",
  "torch_flame",
  "goblet_wine",
  "goblet_glint",
  "flower_bud",
  "flower_stem",
  "grass_blade",
]);

export function attachOutlineToMeshTree(root, outlineMat) {
  const added = [];
  root.updateMatrixWorld(true);
  const candidates = [];
  root.traverse((o) => {
    if (!o.isMesh || o.userData._isOutlineMesh) return;
    const role = o.userData.styleRole || "";
    if (OUTLINE_SKIP_ROLES.has(role) || o.userData.skipOutline) return;
    if (o.material && o.material.transparent && o.material.opacity < 0.92) return;
    if (!o.geometry || !o.geometry.attributes.position) return;
    o.geometry.computeBoundingBox();
    const bb = o.geometry.boundingBox;
    const size = new THREE.Vector3();
    bb.getSize(size);
    // Skip razor-thin decorative slivers that would cause outline bleed
    const minDim = Math.min(size.x, size.y, size.z);
    const maxDim = Math.max(size.x, size.y, size.z);
    if (maxDim < 0.03) return;
    if (minDim < 0.045 && !role.startsWith("hero_") && role !== "goblet_gold") return;
    candidates.push(o);
  });
  for (const mesh of candidates) {
    const og = getSmoothedOutlineGeometry(mesh.geometry);
    const hull = new THREE.Mesh(og, outlineMat);
    hull.name = `Outline_${mesh.name || "mesh"}`;
    hull.castShadow = false;
    hull.receiveShadow = false;
    hull.frustumCulled = false;
    hull.renderOrder = -2;
    hull.userData._isOutlineMesh = true;
    mesh.add(hull);
    added.push(hull);
  }
  return added;
}

// ---------------------------------------------------------------------------
// Shared Assets Loader (Read-Only CC0 + BouxR6 v2.5 Factory)
// ---------------------------------------------------------------------------
export const REQUIRED_CC0_KEYS = [
  "low-poly-game-oak-tree",
  "wall_archedwindow_open",
  "wall_arched",
  "pillar_decorated",
  "banner_patternA_red",
  "torch_lit",
];

export async function loadSharedDioramaAssets({
  glbBaseUrl = "/glb",
  externalBaseUrl = "/external-packs",
} = {}) {
  const gltfLoader = new GLTFLoader();
  const rigsGltf = await gltfLoader.loadAsync(`${glbBaseUrl}/rigs.glb`);
  const charFactory = new CharacterFactory(rigsGltf.scene, new Map());

  const cc0Lib = new CC0AssetLibrary(externalBaseUrl);
  await cc0Lib.loadKeys(REQUIRED_CC0_KEYS);

  await charFactory.preloadFaces([
    { eyeColor: "blue", exprs: ["determined", "neutral"] },
  ]);

  return { charFactory, cc0Lib };
}

// ---------------------------------------------------------------------------
// 3D Diorama Component Builders
// ---------------------------------------------------------------------------
function makeThreeBandToonRamp(bands = [0.56, 0.82, 1.0]) {
  const w = 256;
  const data = new Uint8Array(w * 4);
  for (let i = 0; i < w; i++) {
    const u = i / (w - 1);
    const idx = Math.min(bands.length - 1, Math.floor(u * bands.length));
    const v = Math.round(Math.max(0, Math.min(1, bands[idx])) * 255);
    data[i * 4] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, w, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function makeSkyDome(skyCfg) {
  const uniforms = {
    uHorizon: { value: new THREE.Color(skyCfg.horizon) },
    uMid: { value: new THREE.Color(skyCfg.mid) },
    uZenith: { value: new THREE.Color(skyCfg.zenith) },
    uGround: { value: new THREE.Color(skyCfg.ground || "#8FA688") },
    uQuantize: { value: skyCfg.quantize ? 1.0 : 0.0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    toneMapped: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vDir = normalize(wp.xyz - cameraPosition);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uHorizon;
      uniform vec3 uMid;
      uniform vec3 uZenith;
      uniform vec3 uGround;
      uniform float uQuantize;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col;
        if (h < 0.0) {
          float g = clamp(-h * 3.5, 0.0, 1.0);
          col = mix(uHorizon, uGround, smoothstep(0.0, 1.0, g));
        } else {
          float t = clamp(h / 0.58, 0.0, 1.0);
          // Slightly stepped retro sky bands if quantize enabled
          if (uQuantize > 0.5) {
            float st = floor(t * 10.0 + 0.5) / 10.0;
            t = mix(t, st, 0.55);
          }
          if (t < 0.34) {
            col = mix(uHorizon, uMid, smoothstep(0.0, 0.34, t));
          } else {
            col = mix(uMid, uZenith, smoothstep(0.34, 1.0, t));
          }
        }
        // Soft stylized sun glow disc in upper-left direction matching key light
        vec3 sunDir = normalize(vec3(-0.50, 0.62, 0.42));
        float sd = max(dot(d, sunDir), 0.0);
        float sunDisc = smoothstep(0.992, 0.9965, sd) * 0.42 + pow(sd, 18.0) * 0.16;
        col += vec3(1.0, 0.94, 0.78) * sunDisc * (1.0 - 0.35 * uQuantize);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(120, 32, 20), mat);
  mesh.name = "StyleSkyDome";
  mesh.renderOrder = -100;
  mesh.frustumCulled = false;
  mesh.userData.skipOutline = true;
  mesh.userData._isSkyDome = true;
  return mesh;
}

function makeGoldGoblet(styleId, pal) {
  const g = new THREE.Group();
  g.name = "GoldGoblet";

  const goldHex = pal.gobletGold;
  const accentHex = pal.gobletAccent;
  let goldMat, accentMat, wineMat;

  if (styleId === "B_WONDERHOP_CEL") {
    const ramp = makeThreeBandToonRamp([0.52, 0.80, 1.0]);
    goldMat = new THREE.MeshToonMaterial({ color: goldHex, gradientMap: ramp, name: "Mat_GobletGold" });
    accentMat = new THREE.MeshToonMaterial({ color: accentHex, gradientMap: ramp, name: "Mat_GobletAccent" });
    wineMat = new THREE.MeshToonMaterial({ color: "#C8342C", gradientMap: ramp, name: "Mat_GobletWine" });
  } else if (styleId === "C_EMERALD_GAMMA_3D") {
    goldMat = new THREE.MeshStandardMaterial({ color: goldHex, roughness: 0.34, metalness: 0.55, name: "Mat_GobletGold" });
    accentMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.26, metalness: 0.62, name: "Mat_GobletAccent" });
    wineMat = new THREE.MeshStandardMaterial({ color: "#B83028", roughness: 0.35, metalness: 0.05, name: "Mat_GobletWine" });
  } else {
    goldMat = new THREE.MeshStandardMaterial({ color: goldHex, metalness: 0.92, roughness: 0.20, envMapIntensity: 0.65, name: "Mat_GobletGold" });
    accentMat = new THREE.MeshStandardMaterial({ color: accentHex, metalness: 0.88, roughness: 0.16, envMapIntensity: 0.65, name: "Mat_GobletAccent" });
    wineMat = new THREE.MeshStandardMaterial({
      color: "#A82218",
      emissive: new THREE.Color(styleId === "E_PS3_CEL_PBR" ? "#FF7430" : "#FF6420"),
      emissiveIntensity: styleId === "E_PS3_CEL_PBR" ? 0.95 : 0.48,
      roughness: 0.16,
      metalness: 0.12,
      name: "Mat_GobletWine",
    });
  }

  const addPart = (geo, mat, pos, rot = null, scale = null, role = "goblet_gold") => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(pos[0], pos[1], pos[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    if (scale) m.scale.set(scale[0], scale[1], scale[2]);
    m.castShadow = role !== "goblet_wine";
    m.receiveShadow = role !== "goblet_wine";
    m.frustumCulled = false;
    m.userData.styleRole = role;
    g.add(m);
    return m;
  };

  addPart(new THREE.CylinderGeometry(0.27, 0.33, 0.07, 16), goldMat, [0, -0.34, 0], null, null, "goblet_gold");
  addPart(new THREE.CylinderGeometry(0.14, 0.26, 0.10, 16), goldMat, [0, -0.26, 0], null, null, "goblet_gold");
  addPart(new THREE.CylinderGeometry(0.065, 0.082, 0.28, 12), accentMat, [0, -0.10, 0], null, null, "goblet_gold");
  addPart(new THREE.SphereGeometry(0.108, 12, 10), accentMat, [0, -0.11, 0], null, null, "goblet_gold");
  addPart(new THREE.CylinderGeometry(0.37, 0.17, 0.45, 16), goldMat, [0, 0.24, 0], null, null, "goblet_gold");
  addPart(new THREE.TorusGeometry(0.37, 0.038, 8, 20), accentMat, [0, 0.47, 0], [Math.PI / 2, 0, 0], null, "goblet_gold");
  // Ruby/gold wine meniscus disc inside cup
  addPart(new THREE.CylinderGeometry(0.32, 0.30, 0.04, 16), wineMat, [0, 0.415, 0], null, null, "goblet_wine");
  // Sculpted side handle
  addPart(new THREE.TorusGeometry(0.145, 0.034, 8, 16, Math.PI * 1.35), accentMat, [0.40, 0.24, 0], [0, 0, Math.PI * 0.78], null, "goblet_gold");

  // Subtle glowing rim glint ring for PS3 HDR bloom / highlight pop
  const glintMat = new THREE.MeshBasicMaterial({
    color: accentHex,
    transparent: true,
    opacity: styleId === "E_PS3_CEL_PBR" ? 0.65 : 0.25,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  if (styleId === "E_PS3_CEL_PBR") {
    glintMat.color.setRGB(2.9, 2.0, 0.68, THREE.LinearSRGBColorSpace);
  }
  const glint = addPart(new THREE.TorusGeometry(0.375, 0.018, 6, 20), glintMat, [0, 0.495, 0], [Math.PI / 2, 0, 0], null, "goblet_glint");
  glint.castShadow = false;
  glint.receiveShadow = false;

  g.userData.mats = { goldMat, accentMat, wineMat, glintMat };
  return g;
}

function makeStandingLantern(styleId, pal) {
  const g = new THREE.Group();
  g.name = "StandingLantern";

  const makeMetalMat = () => {
    if (styleId === "B_WONDERHOP_CEL") {
      return new THREE.MeshToonMaterial({ color: pal.lanternMetal, gradientMap: makeThreeBandToonRamp([0.5, 0.8, 1.0]) });
    }
    return new THREE.MeshStandardMaterial({ color: pal.lanternMetal, roughness: 0.42, metalness: 0.72, envMapIntensity: 0.45 });
  };
  const metalMat = makeMetalMat();
  metalMat.name = "Mat_LanternMetal";

  const coreMat = new THREE.MeshStandardMaterial({
    color: pal.lanternCore,
    emissive: new THREE.Color(pal.lanternCore),
    emissiveIntensity: pal.lanternCoreEmissive,
    roughness: 0.22,
    metalness: 0.0,
    name: "Mat_LanternCore",
  });

  const glassMat = new THREE.MeshStandardMaterial({
    color: "#FFF6D8",
    transparent: true,
    opacity: styleId === "B_WONDERHOP_CEL" ? 0.28 : 0.20,
    roughness: 0.12,
    metalness: 0.1,
    depthWrite: false,
    name: "Mat_LanternGlass",
  });

  const add = (geo, mat, pos, rot = [0, 0, 0], role = "lantern_metal") => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(pos[0], pos[1], pos[2]);
    m.rotation.set(rot[0], rot[1], rot[2]);
    m.castShadow = role === "lantern_metal";
    m.receiveShadow = role === "lantern_metal";
    m.frustumCulled = false;
    m.userData.styleRole = role;
    g.add(m);
    return m;
  };

  // Grounded stone/iron base + post
  add(new THREE.CylinderGeometry(0.26, 0.36, 0.26, 8), metalMat, [0, 0.13, 0]);
  add(new THREE.CylinderGeometry(0.085, 0.13, 3.15, 8), metalMat, [0, 1.72, 0]);
  add(new THREE.TorusGeometry(0.13, 0.04, 8, 12), metalMat, [0, 3.24, 0], [Math.PI / 2, 0, 0]);
  // Lantern platform tray
  add(new THREE.CylinderGeometry(0.32, 0.18, 0.14, 6), metalMat, [0, 3.34, 0]);
  // 4 cage corner struts
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    add(new THREE.BoxGeometry(0.048, 0.56, 0.048), metalMat, [Math.cos(a) * 0.21, 3.66, Math.sin(a) * 0.21]);
  }
  // Glowing 3D faceted lantern core (drives HDR bloom in Style E!)
  add(new THREE.CylinderGeometry(0.17, 0.14, 0.44, 6), coreMat, [0, 3.66, 0], [0, 0, 0], "lantern_core");
  // Glass shield
  const glass = add(new THREE.CylinderGeometry(0.24, 0.22, 0.52, 6, 1, true), glassMat, [0, 3.66, 0], [0, 0, 0], "visor_glass");
  glass.castShadow = false;
  glass.receiveShadow = false;
  glass.renderOrder = 3;
  // Cap roof + finial
  add(new THREE.ConeGeometry(0.38, 0.34, 6), metalMat, [0, 4.09, 0]);
  add(new THREE.SphereGeometry(0.075, 8, 6), metalMat, [0, 4.30, 0]);

  g.userData.lanternCorePos = new THREE.Vector3(0, 3.66, 0);
  g.userData.coreMat = coreMat;
  return g;
}

function buildGroundPatch(styleId, pal, sharedUniforms, textures) {
  const g = new THREE.Group();
  g.name = "DioramaGroundPatch";

  let matGrass, matCobble, matPlinth, matRim, matStone, matFlowerStem, matBush;
  const flowerMats = pal.flowers.map((hex) => {
    if (styleId === "B_WONDERHOP_CEL") {
      return new THREE.MeshToonMaterial({ color: hex, gradientMap: makeThreeBandToonRamp([0.62, 0.84, 1.0]) });
    }
    return new THREE.MeshStandardMaterial({ color: hex, roughness: 0.55, metalness: 0.0 });
  });

  if (styleId === "A_SMOOTH_NSEKAI") {
    matGrass = new THREE.MeshStandardMaterial({ map: makeSmoothGrassTex512(), roughness: 0.88, metalness: 0.0 });
    matCobble = new THREE.MeshStandardMaterial({ map: makeSmoothCobbleTex512(), color: "#F2E4CA", roughness: 0.80, metalness: 0.0 });
    matCobble.map = makeSmoothCobbleTex512();
    matPlinth = new THREE.MeshStandardMaterial({ map: makeSmoothPlinthTex512(), roughness: 0.86, metalness: 0.0 });
    matRim = new THREE.MeshStandardMaterial({ color: pal.grassRim, roughness: 0.88, metalness: 0.0 });
    matStone = new THREE.MeshStandardMaterial({ color: pal.stone, roughness: 0.82, metalness: 0.0 });
    matFlowerStem = new THREE.MeshStandardMaterial({ color: "#3A8E4C", roughness: 0.75 });
    matBush = new THREE.MeshStandardMaterial({ color: pal.bush, roughness: 0.84 });
  } else if (styleId === "B_WONDERHOP_CEL") {
    const ramp = makeThreeBandToonRamp([0.58, 0.84, 1.0]);
    const wh = textures.wonderhop;
    matGrass = new THREE.MeshToonMaterial({ map: wh.grass, color: "#FFFFFF", gradientMap: ramp });
    matCobble = new THREE.MeshToonMaterial({ map: wh.cobble, color: "#FFFFFF", gradientMap: ramp });
    matPlinth = new THREE.MeshToonMaterial({ map: wh.plinth, color: "#FFFFFF", gradientMap: ramp });
    matRim = new THREE.MeshToonMaterial({ color: pal.grassRim, gradientMap: ramp });
    matStone = new THREE.MeshToonMaterial({ map: wh.cobble, color: "#EDE2CC", gradientMap: ramp });
    matFlowerStem = new THREE.MeshToonMaterial({ color: "#36A46E", gradientMap: ramp });
    matBush = new THREE.MeshToonMaterial({ map: wh.leaf, color: "#FFFFFF", gradientMap: ramp });
  } else if (styleId === "C_EMERALD_GAMMA_3D") {
    const px = textures.emerald;
    matGrass = new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness: 0.92, metalness: 0.0 });
    injectBoxPixelMaterial(matGrass, {
      pixelMap: px.grass, texRes: 64, pixelScale: 0.34, usePlanarUV: 1.0,
      tint: new THREE.Color("#FFFFFF"), rimColor: new THREE.Color("#B8EC88"), rimStrength: 0.10, variantKey: "em_grass",
    });
    matCobble = new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness: 0.90, metalness: 0.0 });
    injectBoxPixelMaterial(matCobble, {
      pixelMap: px.cobble, texRes: 64, pixelScale: 0.36, usePlanarUV: 1.0,
      tint: new THREE.Color("#FFFFFF"), rimColor: new THREE.Color("#E8F4C8"), rimStrength: 0.10, variantKey: "em_cobble",
    });
    matPlinth = new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness: 0.92, metalness: 0.0 });
    injectBoxPixelMaterial(matPlinth, {
      pixelMap: px.stone, texRes: 64, pixelScale: 0.32, usePlanarUV: 0.0,
      tint: new THREE.Color("#E2E6CE"), rimColor: new THREE.Color("#88D49C"), rimStrength: 0.10, variantKey: "em_plinth",
    });
    matRim = new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness: 0.92, metalness: 0.0 });
    injectBoxPixelMaterial(matRim, {
      pixelMap: px.grass, texRes: 64, pixelScale: 0.42, usePlanarUV: 0.0,
      tint: new THREE.Color("#2A9054"), rimColor: new THREE.Color("#88D464"), rimStrength: 0.10, variantKey: "em_rim",
    });
    matStone = new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness: 0.90, metalness: 0.0 });
    injectBoxPixelMaterial(matStone, {
      pixelMap: px.stone, texRes: 64, pixelScale: 0.55, usePlanarUV: 0.0,
      tint: new THREE.Color("#F4F6E4"), rimColor: new THREE.Color("#E8F0C0"), rimStrength: 0.12, variantKey: "em_stone",
    });
    matFlowerStem = new THREE.MeshStandardMaterial({ color: "#2A8A4E", roughness: 0.85 });
    matBush = new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness: 0.92 });
    injectBoxPixelMaterial(matBush, {
      pixelMap: px.leaf, texRes: 64, pixelScale: 0.65, usePlanarUV: 0.0,
      tint: new THREE.Color("#E4FCD4"), rimColor: new THREE.Color("#A8EC78"), rimStrength: 0.10, variantKey: "em_bush",
    });
  } else if (styleId === "D_PS2_DREAMCAST") {
    const px = textures.ps2;
    matGrass = new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness: 0.92, metalness: 0.0 });
    injectBoxPixelMaterial(matGrass, {
      pixelMap: px.grass, texRes: 128, pixelScale: 0.26, usePlanarUV: 1.0,
      tint: new THREE.Color("#FFFFFF"), rimColor: new THREE.Color("#4E7ACC"), rimStrength: 0.10, variantKey: "ps2_grass",
    });
    injectWarmCoolPS2(matGrass, sharedUniforms);
    matCobble = new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness: 0.88, metalness: 0.0 });
    injectBoxPixelMaterial(matCobble, {
      pixelMap: px.cobble, texRes: 128, pixelScale: 0.28, usePlanarUV: 1.0,
      tint: new THREE.Color("#FFFFFF"), rimColor: new THREE.Color("#E6C898"), rimStrength: 0.12, variantKey: "ps2_cobble",
    });
    injectWarmCoolPS2(matCobble, sharedUniforms);
    matPlinth = new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness: 0.90, metalness: 0.0 });
    injectBoxPixelMaterial(matPlinth, {
      pixelMap: px.plinth, texRes: 128, pixelScale: 0.28, usePlanarUV: 0.0,
      tint: new THREE.Color("#FFFFFF"), rimColor: new THREE.Color("#86B2EE"), rimStrength: 0.12, variantKey: "ps2_plinth",
    });
    injectWarmCoolPS2(matPlinth, sharedUniforms);
    matRim = new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness: 0.90, metalness: 0.0 });
    injectBoxPixelMaterial(matRim, {
      pixelMap: px.grass, texRes: 128, pixelScale: 0.36, usePlanarUV: 0.0,
      tint: new THREE.Color("#3A8A50"), rimColor: new THREE.Color("#6CC8F4"), rimStrength: 0.12, variantKey: "ps2_rim",
    });
    injectWarmCoolPS2(matRim, sharedUniforms);
    matStone = new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness: 0.86, metalness: 0.0 });
    injectBoxPixelMaterial(matStone, {
      pixelMap: px.cobble, texRes: 128, pixelScale: 0.65, usePlanarUV: 0.0,
      tint: new THREE.Color("#FFFFFF"), rimColor: new THREE.Color("#E4C898"), rimStrength: 0.14, variantKey: "ps2_stone",
    });
    injectWarmCoolPS2(matStone, sharedUniforms);
    matFlowerStem = new THREE.MeshStandardMaterial({ color: "#2C8A5C", roughness: 0.8 });
    matBush = new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness: 0.88 });
    injectBoxPixelMaterial(matBush, {
      pixelMap: px.leaf, texRes: 128, pixelScale: 0.78, usePlanarUV: 0.0,
      tint: new THREE.Color("#FFFFFF"), rimColor: new THREE.Color("#88D0F4"), rimStrength: 0.12, variantKey: "ps2_bush",
    });
    injectWarmCoolPS2(matBush, sharedUniforms);
  } else if (styleId === "E_PS3_CEL_PBR") {
    const px = textures.ps3;
    matGrass = new THREE.MeshStandardMaterial({ map: px.grass, color: "#FFFFFF", roughness: 0.86, metalness: 0.0 });
    injectPS3CelPBR(matGrass, sharedUniforms);
    matCobble = new THREE.MeshStandardMaterial({ map: px.cobble, color: "#FFFFFF", roughness: 0.74, metalness: 0.0 });
    injectPS3CelPBR(matCobble, sharedUniforms);
    matPlinth = new THREE.MeshStandardMaterial({ map: px.plinth, color: "#FFFFFF", roughness: 0.82, metalness: 0.0 });
    injectPS3CelPBR(matPlinth, sharedUniforms);
    matRim = new THREE.MeshStandardMaterial({ color: pal.grassRim, roughness: 0.84 });
    injectPS3CelPBR(matRim, sharedUniforms);
    matStone = new THREE.MeshStandardMaterial({ color: pal.stone, roughness: 0.74 });
    injectPS3CelPBR(matStone, sharedUniforms);
    matFlowerStem = new THREE.MeshStandardMaterial({ color: "#328A56", roughness: 0.76 });
    matBush = new THREE.MeshStandardMaterial({ color: pal.bush, roughness: 0.82 });
    injectPS3CelPBR(matBush, sharedUniforms);
  } else {
    // F_MICRO_PIXEL_3D
    const px = textures.micro;
    matGrass = new THREE.MeshStandardMaterial({ map: px.grass, color: "#FFFFFF", roughness: 0.84, metalness: 0.0 });
    injectMicroPixelBevel(matGrass, sharedUniforms, { freq: 15.0, bevelStrength: 0.95, cellVar: 0.022, gloss: 0.52, variantKey: "mp_grass" });
    matCobble = new THREE.MeshStandardMaterial({ map: px.cobble, color: "#FFFFFF", roughness: 0.70, metalness: 0.0 });
    injectMicroPixelBevel(matCobble, sharedUniforms, { freq: 16.5, bevelStrength: 1.05, cellVar: 0.022, gloss: 0.78, variantKey: "mp_cobble" });
    matPlinth = new THREE.MeshStandardMaterial({ map: px.plinth, color: "#FFFFFF", roughness: 0.72, metalness: 0.0 });
    injectMicroPixelBevel(matPlinth, sharedUniforms, { freq: 15.0, bevelStrength: 1.15, cellVar: 0.036, gloss: 0.7, variantKey: "mp_plinth" });
    matRim = new THREE.MeshStandardMaterial({ color: pal.grassRim, roughness: 0.78 });
    injectMicroPixelBevel(matRim, sharedUniforms, { freq: 16.5, bevelStrength: 1.1, cellVar: 0.035, gloss: 0.65, variantKey: "mp_rim" });
    matStone = new THREE.MeshStandardMaterial({ color: pal.stone, roughness: 0.68 });
    injectMicroPixelBevel(matStone, sharedUniforms, { freq: 17.0, bevelStrength: 1.15, cellVar: 0.035, gloss: 0.9, variantKey: "mp_stone" });
    matFlowerStem = new THREE.MeshStandardMaterial({ color: "#3EA462", roughness: 0.7 });
    matBush = new THREE.MeshStandardMaterial({ color: pal.bush, roughness: 0.76 });
    injectMicroPixelBevel(matBush, sharedUniforms, { freq: 17.0, bevelStrength: 1.1, cellVar: 0.045, gloss: 0.7, variantKey: "mp_bush" });
  }

  // 1. Grass meadow outer ring (radius 3.58..6.25)
  const grassGeo = new THREE.RingGeometry(3.58, 6.25, 64, 8);
  grassGeo.rotateX(-Math.PI / 2);
  if (styleId === "A_SMOOTH_NSEKAI" || styleId === "B_WONDERHOP_CEL") {
    const uv = grassGeo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2.4, uv.getY(i) * 2.4);
  }
  const grassMesh = new THREE.Mesh(grassGeo, matGrass);
  grassMesh.position.y = 0.012;
  grassMesh.receiveShadow = true;
  grassMesh.castShadow = false;
  grassMesh.userData.styleRole = "ground_grass";
  g.add(grassMesh);

  // 2. Inner cobblestone plaza disc (radius 3.62)
  const cobbleGeo = new THREE.CircleGeometry(3.62, 64);
  cobbleGeo.rotateX(-Math.PI / 2);
  if (styleId === "A_SMOOTH_NSEKAI" || styleId === "B_WONDERHOP_CEL") {
    const uv = cobbleGeo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2.3, uv.getY(i) * 2.3);
  }
  const cobbleMesh = new THREE.Mesh(cobbleGeo, matCobble);
  cobbleMesh.position.y = 0.045;
  cobbleMesh.receiveShadow = true;
  cobbleMesh.castShadow = false;
  cobbleMesh.userData.styleRole = "ground_cobble";
  g.add(cobbleMesh);

  // 3. Stone curb rim around cobble plaza
  const curbGeo = new THREE.TorusGeometry(3.62, 0.095, 8, 64);
  const curbMesh = new THREE.Mesh(curbGeo, matStone);
  curbMesh.rotation.x = Math.PI / 2;
  curbMesh.position.y = 0.045;
  curbMesh.receiveShadow = true;
  curbMesh.castShadow = true;
  curbMesh.userData.styleRole = "ground_stone";
  g.add(curbMesh);

  // 4. Diorama cliff/plinth skirt
  const plinthGeo = new THREE.CylinderGeometry(6.26, 5.82, 1.08, 64, 1, true);
  if (styleId === "A_SMOOTH_NSEKAI" || styleId === "B_WONDERHOP_CEL") {
    const uv = plinthGeo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 4.5, uv.getY(i) * 0.9);
  }
  const plinthMesh = new THREE.Mesh(plinthGeo, matPlinth);
  plinthMesh.position.y = -0.54;
  plinthMesh.receiveShadow = true;
  plinthMesh.castShadow = true;
  plinthMesh.userData.styleRole = "ground_plinth";
  g.add(plinthMesh);

  const bottomCap = new THREE.Mesh(new THREE.CircleGeometry(5.82, 48), matPlinth);
  bottomCap.rotation.x = Math.PI / 2;
  bottomCap.position.y = -1.08;
  bottomCap.userData.styleRole = "ground_plinth";
  g.add(bottomCap);

  // 5. Rounded lush grass lip torus
  const lipMesh = new THREE.Mesh(new THREE.TorusGeometry(6.22, 0.125, 8, 64), matRim);
  lipMesh.rotation.x = Math.PI / 2;
  lipMesh.position.y = -0.025;
  lipMesh.receiveShadow = true;
  lipMesh.castShadow = true;
  lipMesh.userData.styleRole = "ground_grass";
  g.add(lipMesh);

  // 6. 3D Stepping stones / pebbles & bushes & wildflowers on meadow (strictly inside r < 5.7)
  const stones = [
    [-1.65, 0.15, 2.95, [1.25, 0.52, 0.95], 0.4],
    [3.85, 0.14, 2.65, [1.1, 0.48, 0.9], 1.2],
    [-4.75, 0.13, 0.85, [1.2, 0.5, 1.0], 0.8],
  ];
  for (const [sx, sy, sz, sc, ry] of stones) {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), matStone);
    m.position.set(sx, sy, sz);
    m.rotation.y = ry;
    m.scale.set(sc[0], sc[1], sc[2]);
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.styleRole = "ground_stone";
    g.add(m);
  }

  const bushes = [
    [-2.30, 0.34, -1.72, 0.52],
    [4.55, 0.34, -1.35, 0.46],
  ];
  for (const [bx, by, bz, br] of bushes) {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(br, 1), matBush);
    m.position.set(bx, by, bz);
    m.scale.set(1.08, 0.76, 0.98);
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.styleRole = "tree_leaf";
    g.add(m);
  }

  const flowers = [
    [-2.45, 0.02, 2.40, 0], [-1.98, 0.02, 3.15, 1], [3.32, 0.02, 3.02, 2],
    [-4.40, 0.02, 1.72, 1], [0.95, 0.05, 3.05, 0],
  ];
  for (const [fx, fy, fz, ci] of flowers) {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.035, 0.30, 5), matFlowerStem);
    stem.position.set(fx, fy + 0.15, fz);
    stem.castShadow = true;
    stem.userData.styleRole = "flower_stem";
    g.add(stem);
    const bud = new THREE.Mesh(new THREE.OctahedronGeometry(0.095, 0), flowerMats[ci % flowerMats.length]);
    bud.position.set(fx, fy + 0.33, fz);
    bud.castShadow = true;
    bud.userData.styleRole = "flower_bud";
    g.add(bud);
  }

  return g;
}

function buildPitchedRoof(styleId, pal, sharedUniforms, textures) {
  const g = new THREE.Group();
  g.name = "CastlePitchedRoof";
  // Build gable roof prism (width 5.0, height 0.92, depth 1.65) using ExtrudeGeometry
  const shape = new THREE.Shape();
  shape.moveTo(-2.55, 0);
  shape.lineTo(2.55, 0);
  shape.lineTo(2.55, 0.16);
  shape.lineTo(0, 0.94);
  shape.lineTo(-2.55, 0.16);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 1.68, bevelEnabled: false });
  geo.translate(0, 0, -0.84);

  let mat;
  if (styleId === "A_SMOOTH_NSEKAI") {
    mat = new THREE.MeshStandardMaterial({ map: makeSmoothRoofTex512(), roughness: 0.76, metalness: 0.0 });
  } else if (styleId === "B_WONDERHOP_CEL") {
    mat = new THREE.MeshToonMaterial({ map: textures.wonderhop.roof, color: "#FFFFFF", gradientMap: makeThreeBandToonRamp([0.56, 0.82, 1.0]) });
  } else if (styleId === "C_EMERALD_GAMMA_3D") {
    mat = new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness: 0.88, metalness: 0.0 });
    injectBoxPixelMaterial(mat, {
      pixelMap: textures.emerald.shingle, texRes: 64, pixelScale: 0.42, usePlanarUV: 0.0,
      tint: new THREE.Color("#FFFFFF"), rimColor: new THREE.Color("#FFCC88"), rimStrength: 0.14, variantKey: "em_shingle",
    });
  } else if (styleId === "D_PS2_DREAMCAST") {
    mat = new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness: 0.86, metalness: 0.0 });
    injectBoxPixelMaterial(mat, {
      pixelMap: textures.ps2.shingle, texRes: 128, pixelScale: 0.36, usePlanarUV: 0.0,
      tint: new THREE.Color("#FFFFFF"), rimColor: new THREE.Color("#FFE4A8"), rimStrength: 0.24, variantKey: "ps2_shingle",
    });
    injectWarmCoolPS2(mat, sharedUniforms);
  } else if (styleId === "E_PS3_CEL_PBR") {
    mat = new THREE.MeshStandardMaterial({ map: textures.ps3.roof, color: "#FFFFFF", roughness: 0.66, metalness: 0.0 });
    injectPS3CelPBR(mat, sharedUniforms);
  } else {
    mat = new THREE.MeshStandardMaterial({ map: textures.micro.roof, color: "#FFFFFF", roughness: 0.58, metalness: 0.0 });
    injectMicroPixelBevel(mat, sharedUniforms, { freq: 17.0, bevelStrength: 1.22, cellVar: 0.036, gloss: 1.05, variantKey: "mp_roof" });
  }

  const roof = new THREE.Mesh(geo, mat);
  roof.castShadow = true;
  roof.receiveShadow = true;
  roof.userData.styleRole = "roof";
  g.add(roof);

  // Decorative ridge beam + 3 roof tile ribs for crisp silhouette in all styles
  const ridgeMat = mat;
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(5.25, 0.14, 0.20), ridgeMat);
  ridge.position.set(0, 0.96, 0);
  ridge.castShadow = true;
  ridge.receiveShadow = true;
  ridge.userData.styleRole = "roof";
  g.add(ridge);

  for (const rx of [-1.35, 0.0, 1.35]) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.86, 1.72), ridgeMat);
    rib.position.set(rx, 0.46, 0);
    rib.castShadow = true;
    rib.receiveShadow = true;
    rib.userData.styleRole = "roof";
    g.add(rib);
  }

  return g;
}

// Transform material / texture of a spawned BouxR6 v2.5 hero according to style
function applyStyleToHero(hero, styleId, pal, sharedUniforms, textures) {
  const { meshMap, bones, faceMesh, faceMat } = hero;
  const applyTorsoWithEmblem = (baseMat, makePrintMat, role = "hero_torso") => {
    const root = meshMap.get("BouxR6_Torso");
    if (!root) return;
    root.traverse((o) => {
      if (!o.isMesh) return;
      const origNames = Array.isArray(o.userData.origMatNames) ? o.userData.origMatNames.join(",") : "";
      const mName = (Array.isArray(o.material) ? o.material[0]?.name : o.material?.name) || "";
      const origMat = Array.isArray(o.material) ? o.material[0] : o.material;
      const isPrint = /torsoprint/i.test(origNames) || /torsoprint/i.test(mName);
      if (isPrint && origMat?.map) {
        o.material = makePrintMat(origMat.map);
      } else {
        o.material = baseMat;
      }
      o.userData.styleRole = role;
    });
  };
  const makeBasicSpec = (mat, role) => {
    mat.userData.styleRole = role;
    if (!mat.color) mat.color = new THREE.Color(1, 1, 1);
    if (!mat.emissive) mat.emissive = new THREE.Color(0, 0, 0);
    return mat;
  };

  if (styleId === "A_SMOOTH_NSEKAI") {
    // Keep BouxR6 v2.5 baseline PBR intact (matte skin 0.76, clearcoat hair 0.42, soft Fresnel dual-temp rim)
    hero.container.traverse((o) => {
      if (!o.isMesh) return;
      o.userData.styleRole = o.userData.styleRole || "hero_body";
      if (o.name.includes("Hair") || o.name.includes("Ahoge")) o.userData.styleRole = "hero_hair";
      if (o.name.includes("Head") || o.name.includes("Face")) o.userData.styleRole = "hero_head";
    });
    return;
  }

  if (styleId === "B_WONDERHOP_CEL") {
    const ramp = makeThreeBandToonRamp([0.54, 0.81, 1.0]);
    const skinMat = new THREE.MeshToonMaterial({ color: new THREE.Color().setRGB(...pal.hero.skin, THREE.SRGBColorSpace), gradientMap: ramp, name: "Mat_WhSkin" });
    const hairMat = new THREE.MeshToonMaterial({ color: new THREE.Color().setRGB(...pal.hero.hair, THREE.SRGBColorSpace), gradientMap: ramp, name: "Mat_WhHair" });
    injectWonderhopToonPill(hairMat, sharedUniforms);
    const torsoMat = new THREE.MeshToonMaterial({ color: new THREE.Color().setRGB(...pal.hero.torso, THREE.SRGBColorSpace), gradientMap: ramp, name: "Mat_WhTorso" });
    const sleeveMat = new THREE.MeshToonMaterial({ color: new THREE.Color().setRGB(...pal.hero.sleeve, THREE.SRGBColorSpace), gradientMap: ramp, name: "Mat_WhSleeve" });
    const pantsMat = new THREE.MeshToonMaterial({ color: new THREE.Color().setRGB(...pal.hero.pants, THREE.SRGBColorSpace), gradientMap: ramp, name: "Mat_WhPants" });
    const trimMat = new THREE.MeshToonMaterial({ color: "#FFF5E2", gradientMap: ramp, name: "Mat_WhTrim" });
    const shoeMat = new THREE.MeshToonMaterial({ color: "#26314A", gradientMap: ramp, name: "Mat_WhShoe" });
    const scarfMat = new THREE.MeshToonMaterial({ color: new THREE.Color().setRGB(...pal.hero.scarf.color, THREE.SRGBColorSpace), gradientMap: ramp, side: THREE.DoubleSide, name: "Mat_WhScarf" });
    const scarfTrimMat = new THREE.MeshToonMaterial({ color: new THREE.Color().setRGB(...pal.hero.scarf.trimColor, THREE.SRGBColorSpace), gradientMap: ramp, side: THREE.DoubleSide, name: "Mat_WhScarfTrim" });
    const visorFrameMat = new THREE.MeshToonMaterial({ color: "#B2CCE6", gradientMap: ramp, name: "Mat_WhVisorFrame" });
    const braceFrameMat = new THREE.MeshToonMaterial({ color: "#26324E", gradientMap: ramp, name: "Mat_WhBraceFrame" });
    const coreMat = new THREE.MeshToonMaterial({
      color: new THREE.Color().setRGB(...pal.hero.power, THREE.SRGBColorSpace),
      emissive: new THREE.Color().setRGB(...pal.hero.power, THREE.SRGBColorSpace),
      emissiveIntensity: 0.65,
      gradientMap: ramp,
      name: "Mat_WhBraceCore",
    });

    const assignByPart = (names, mat, role) => {
      for (const n of names) {
        const root = meshMap.get(n);
        if (!root) continue;
        root.traverse((o) => {
          if (o.isMesh) {
            o.material = mat;
            o.userData.styleRole = role;
          }
        });
      }
    };
    assignByPart(["BouxR6_Head", "BouxR6_Neck", "BouxR6_HandL", "BouxR6_HandR"], skinMat, "hero_skin");
    applyTorsoWithEmblem(torsoMat, (printTex) => new THREE.MeshToonMaterial({ map: printTex, color: "#FFFFFF", gradientMap: ramp, name: "Mat_WhTorsoPrint" }), "hero_torso");
    // Preserve short-sleeve bisection (Arm meshes have material array [sleeveMat, skinMat] from characters.mjs)
    for (const n of ["BouxR6_ArmL", "BouxR6_ArmR"]) {
      const root = meshMap.get(n);
      if (!root) continue;
      root.traverse((o) => {
        if (!o.isMesh) return;
        if (Array.isArray(o.material)) {
          o.material = [sleeveMat, skinMat];
        } else {
          o.material = sleeveMat;
        }
        o.userData.styleRole = "hero_sleeve";
      });
    }
    assignByPart(["BouxR6_LapelL", "BouxR6_LapelR"], sleeveMat, "hero_sleeve");
    assignByPart(["BouxR6_CuffL", "BouxR6_CuffR", "BouxR6_SoleL", "BouxR6_SoleR"], trimMat, "hero_trim");
    assignByPart(["BouxR6_LegL", "BouxR6_LegR"], pantsMat, "hero_pants");
    assignByPart(["BouxR6_ShoeL", "BouxR6_ShoeR"], shoeMat, "hero_shoe");
    assignByPart(["BouxR6_Collar"], scarfTrimMat, "hero_scarf");
    const belt = meshMap.get("BouxR6_Belt");
    if (belt) belt.traverse((o) => { if (o.isMesh) o.material = (o.material?.name || "").toLowerCase().includes("gold") ? coreMat : trimMat; });
    if (hero.hairObj) hero.hairObj.traverse((o) => { if (o.isMesh) { o.material = hairMat; o.userData.styleRole = "hero_hair"; } });
    if (hero.ahogeObj) hero.ahogeObj.traverse((o) => { if (o.isMesh) { o.material = hairMat; o.userData.styleRole = "hero_hair"; } });
    if (hero.visorObj) {
      hero.visorObj.traverse((o) => {
        if (!o.isMesh) return;
        if (o.name.includes("Glass")) {
          o.material = new THREE.MeshBasicMaterial({ color: "#4ABDF2", transparent: true, opacity: 0.19, side: THREE.DoubleSide, depthWrite: false });
          o.userData.styleRole = "visor_glass";
        } else {
          o.material = visorFrameMat;
          o.userData.styleRole = "hero_visor_frame";
        }
      });
    }
    if (hero.scarf) {
      hero.scarf.group.traverse((o) => {
        if (!o.isMesh) return;
        const orig = Array.isArray(o.material) ? o.material[0] : o.material;
        const isTrim = (orig?.name || "").toLowerCase().includes("trim");
        o.material = isTrim ? scarfTrimMat : scarfMat;
        o.userData.styleRole = "hero_scarf";
      });
    }
    if (hero.bracelets) {
      for (const br of hero.bracelets) {
        br.group.traverse((o) => {
          if (!o.isMesh) return;
          if (o.name.includes("Core")) { o.material = coreMat; o.userData.styleRole = "hero_bracelet"; }
          else { o.material = braceFrameMat; o.userData.styleRole = "hero_bracelet"; }
        });
      }
    }
    if (faceMat) {
      faceMat.roughness = 1.0;
      faceMat.metalness = 0.0;
      faceMat.emissiveIntensity = 0.34;
      faceMat.userData.styleRole = "face";
    }
    return;
  }

  if (styleId === "C_EMERALD_GAMMA_3D") {
    const px = textures.emerald;
    const makeCleanWarmPearl = (hex, roughness = 0.86) => {
      const m = new THREE.MeshStandardMaterial({ color: hex, roughness, metalness: 0.0 });
      injectBoxPixelMaterial(m, {
        pixelMap: px.skin, texRes: 48, pixelScale: 0.9, usePlanarUV: 0.0, colorMix: 0.0,
        rimColor: new THREE.Color("#FFD4A8"), rimStrength: 0.10, variantKey: "em_clean_warm",
      });
      return m;
    };
    const makePixelMat = (mapKey, texRes, scale, tintHex, roughness = 0.88, metalness = 0.0, rimHex = "#C8F088") => {
      const m = new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness, metalness });
      injectBoxPixelMaterial(m, {
        pixelMap: px[mapKey], texRes, pixelScale: scale, usePlanarUV: 0.0,
        tint: new THREE.Color(tintHex), rimColor: new THREE.Color(rimHex), rimStrength: 0.12, variantKey: `em_${mapKey}`,
      });
      return m;
    };
    // Clean smooth warm-peach skin + clean espresso hair (ZERO noisy corkboard texels!)
    const skinMat = makeCleanWarmPearl("#F7C99E", 0.84);
    const hairMat = new THREE.MeshStandardMaterial({ color: "#2C2120", roughness: 0.78, metalness: 0.0 });
    const torsoMat = makePixelMat("knit", 48, 0.78, "#FFFFFF", 0.88);
    const makeEmeraldEmblemMat = (printTex) => new THREE.MeshStandardMaterial({ map: printTex, color: "#FFFFFF", roughness: 0.88, metalness: 0.0 });
    const sleeveMat = new THREE.MeshStandardMaterial({ color: "#2B7CE2", roughness: 0.88, metalness: 0.0 });
    injectBoxPixelMaterial(sleeveMat, {
      pixelMap: px.knit, texRes: 48, pixelScale: 0.84, usePlanarUV: 0.0, colorMix: 0.0,
      rimColor: new THREE.Color("#C8F088"), rimStrength: 0.12, variantKey: "em_sleeve_clean",
    });
    const pantsMat = new THREE.MeshStandardMaterial({ color: "#253856", roughness: 0.88, metalness: 0.0 });
    const trimMat = new THREE.MeshStandardMaterial({ color: "#F6F2E6", roughness: 0.86, metalness: 0.0 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: "#222E48", roughness: 0.84, metalness: 0.0 });
    const scarfMat = makePixelMat("scarf", 48, 0.85, "#FFFFFF", 0.86);
    const goldMat = makePixelMat("gold", 48, 1.15, "#FFFFFF", 0.44, 0.32, "#FFE8A8");
    const visorFrameMat = new THREE.MeshStandardMaterial({ color: "#D4E6F6", roughness: 0.45, metalness: 0.45 });
    injectBoxPixelMaterial(visorFrameMat, {
      pixelMap: px.stone, texRes: 64, pixelScale: 2.0, usePlanarUV: 0.0, colorMix: 0.0,
      rimColor: new THREE.Color("#E8F6FF"), rimStrength: 0.20, variantKey: "em_visor_frame",
    });

    const assign = (names, mat, role, keepArray = false) => {
      for (const n of names) {
        const root = meshMap.get(n);
        if (!root) continue;
        root.traverse((o) => {
          if (!o.isMesh) return;
          if (keepArray && Array.isArray(o.material)) {
            o.material = [sleeveMat, skinMat];
          } else {
            o.material = mat;
          }
          o.userData.styleRole = role;
        });
      }
    };
    assign(["BouxR6_Head", "BouxR6_Neck", "BouxR6_HandL", "BouxR6_HandR"], skinMat, "hero_skin");
    applyTorsoWithEmblem(torsoMat, makeEmeraldEmblemMat, "hero_torso");
    assign(["BouxR6_ArmL", "BouxR6_ArmR"], sleeveMat, "hero_sleeve", true);
    assign(["BouxR6_LapelL", "BouxR6_LapelR"], sleeveMat, "hero_sleeve");
    assign(["BouxR6_CuffL", "BouxR6_CuffR", "BouxR6_SoleL", "BouxR6_SoleR"], trimMat, "hero_trim");
    assign(["BouxR6_LegL", "BouxR6_LegR"], pantsMat, "hero_pants");
    assign(["BouxR6_ShoeL", "BouxR6_ShoeR"], shoeMat, "hero_shoe");
    assign(["BouxR6_Collar"], scarfMat, "hero_scarf");
    const belt = meshMap.get("BouxR6_Belt");
    if (belt) belt.traverse((o) => { if (o.isMesh) o.material = (o.material?.name || "").toLowerCase().includes("gold") ? goldMat : scarfMat; });
    if (hero.hairObj) hero.hairObj.traverse((o) => { if (o.isMesh) { o.material = hairMat; o.userData.styleRole = "hero_hair"; } });
    if (hero.ahogeObj) hero.ahogeObj.traverse((o) => { if (o.isMesh) { o.material = hairMat; o.userData.styleRole = "hero_hair"; } });
    if (hero.visorObj) {
      hero.visorObj.traverse((o) => {
        if (!o.isMesh) return;
        if (o.name.includes("Glass")) {
          o.material = new THREE.MeshBasicMaterial({ color: "#46BCE8", transparent: true, opacity: 0.19, side: THREE.DoubleSide, depthWrite: false });
          o.userData.styleRole = "visor_glass";
        } else {
          o.material = visorFrameMat;
          o.userData.styleRole = "hero_visor_frame";
        }
      });
    }
    if (hero.scarf) {
      hero.scarf.group.traverse((o) => {
        if (!o.isMesh) return;
        const orig = Array.isArray(o.material) ? o.material[0] : o.material;
        o.material = (orig?.name || "").toLowerCase().includes("trim") ? goldMat : scarfMat;
        o.userData.styleRole = "hero_scarf";
      });
    }
    if (hero.bracelets) {
      for (const br of hero.bracelets) {
        br.group.traverse((o) => {
          if (!o.isMesh) return;
          o.material = o.name.includes("Core") ? goldMat : scarfMat;
          o.userData.styleRole = "hero_bracelet";
        });
      }
    }
    // Crisp pixel-shaded face over clean smooth warm-peach head!
    if (faceMesh && faceMat) {
      const srcImg = faceMat.map?.image || null;
      const pixFaceTex = srcImg ? buildEmeraldPixelFaceTex(srcImg) : null;
      if (pixFaceTex) {
        faceMat.map = pixFaceTex;
        faceMat.emissiveMap = pixFaceTex;
      }
      faceMat.emissiveIntensity = 0.24;
      faceMat.alphaTest = 0.35;
      faceMat.roughness = 1.0;
      faceMat.metalness = 0.0;
      faceMat.needsUpdate = true;
      faceMesh.userData.styleRole = "face";
      faceMesh.userData.skipOutline = true;
    }
    return;
  }

  if (styleId === "D_PS2_DREAMCAST") {
    const px = textures.ps2;
    const makePainterly = (mapKey, scale, tintHex, roughness = 0.68, metalness = 0.0, rimStr = 0.44) => {
      const m = new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness, metalness });
      injectBoxPixelMaterial(m, {
        pixelMap: px[mapKey], texRes: 128, pixelScale: scale, usePlanarUV: 0.0,
        tint: new THREE.Color(tintHex), rimColor: new THREE.Color("#FFF4C8"), rimStrength: rimStr, variantKey: `ps2_${mapKey}`,
      });
      // Note: injectWarmCoolPS2 overrides onBeforeCompile; so chain both via wrap!
      return m;
    };
    // Build combined box-pixel + warm/cool PS2 material cleanly:
    const makePS2HeroMat = (mapKey, scale, tintHex, roughness = 0.66, metalness = 0.0, rimStr = 0.44, variant = "std") => {
      const m = new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness, metalness });
      m.userData._boxPix = true;
      const localUniforms = {
        uPixelMap: { value: px[mapKey] },
        uTexRes: { value: 128 },
        uPixelScale: { value: scale },
        uUsePlanarUV: { value: 0.0 },
        uTintColor: { value: new THREE.Color(tintHex) },
        uColorMix: { value: 1.0 },
        uRimColor: { value: new THREE.Color("#FFF4C8") },
        uRimStrength: { value: rimStr },
      };
      m.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, localUniforms);
        shader.uniforms.uPS2KeyDirView = sharedUniforms.uKeyDirView;
        shader.uniforms.uPS2WarmTint = { value: new THREE.Color("#FFE9C4") };
        shader.uniforms.uPS2ShadowTint = { value: new THREE.Color("#344678") };
        shader.uniforms.uPS2RimColor = { value: new THREE.Color("#FFF4C8") };
        shader.uniforms.uPS2RimStrength = { value: rimStr };
        shader.vertexShader =
          `varying vec3 vPixWPos;\nvarying vec3 vPixWNorm;\n` +
          shader.vertexShader.replace(
            "#include <project_vertex>",
            `#include <project_vertex>\nvec4 pixWp = modelMatrix * vec4(transformed, 1.0);\nvPixWPos = pixWp.xyz;\nvPixWNorm = normalize(mat3(modelMatrix) * objectNormal);`
          );
        shader.fragmentShader =
          `uniform sampler2D uPixelMap;\nuniform float uTexRes;\nuniform float uPixelScale;\nuniform float uUsePlanarUV;\nuniform vec3 uTintColor;\nuniform float uColorMix;\nuniform vec3 uRimColor;\nuniform float uRimStrength;\nuniform vec3 uPS2KeyDirView;\nuniform vec3 uPS2WarmTint;\nuniform vec3 uPS2ShadowTint;\nuniform vec3 uPS2RimColor;\nuniform float uPS2RimStrength;\nvarying vec3 vPixWPos;\nvarying vec3 vPixWNorm;\nvec3 pixS2L(vec3 c){return mix(c/12.92, pow((c+0.055)/1.055, vec3(2.4)), step(vec3(0.04045), c));}\n` +
          shader.fragmentShader
            .replace(
              "#include <map_fragment>",
              `vec3 pw = vPixWPos * uPixelScale;\nvec3 wn = abs(normalize(vPixWNorm));\nvec3 bw = pow(wn, vec3(6.0));\nbw /= max(1e-4, bw.x + bw.y + bw.z);\nvec3 cX = pixS2L(texture2D(uPixelMap, (floor(vec2(pw.z, pw.y) * uTexRes) + 0.5) / uTexRes).rgb);\nvec3 cY = pixS2L(texture2D(uPixelMap, (floor(vec2(pw.x, pw.z) * uTexRes) + 0.5) / uTexRes).rgb);\nvec3 cZ = pixS2L(texture2D(uPixelMap, (floor(vec2(pw.x, pw.y) * uTexRes) + 0.5) / uTexRes).rgb);\ndiffuseColor.rgb = (cX * bw.x + cY * bw.y + cZ * bw.z) * pixS2L(uTintColor);`
            )
            .replace(
              "#include <opaque_fragment>",
              `{\nvec3 pN = normalize(normal);\nvec3 pV = normalize(vViewPosition);\nfloat ndl = dot(pN, normalize(uPS2KeyDirView));\nfloat litStep = smoothstep(-0.12, 0.12, ndl);\nfloat ndv = clamp(dot(pN, pV), 0.0, 1.0);\nfloat rim = pow(1.0 - ndv, 2.6) * (0.42 + 0.58 * smoothstep(-0.3, 0.5, ndl));\nvec3 baseC = diffuseColor.rgb;\nvec3 coolShade = baseC * vec3(0.48, 0.58, 0.86) * 0.88;\nvec3 warmLit = baseC * vec3(1.02, 0.96, 0.86) * 1.04;\nvec3 retroBase = mix(coolShade, warmLit, litStep);\nvec3 specPreserve = (reflectedLight.directSpecular * 0.85 + reflectedLight.indirectSpecular * 0.42) * 0.85;\nfloat pbrLuma = max(0.001, dot(outgoingLight, vec3(0.299, 0.587, 0.114)));\nfloat baseLuma = max(0.001, dot(baseC, vec3(0.299, 0.587, 0.114)));\nfloat litScale = clamp(pbrLuma / baseLuma, 0.35, 1.65);\noutgoingLight = retroBase * mix(0.84, 1.0, clamp(litScale * 0.62, 0.0, 1.0)) + specPreserve + uPS2RimColor * (rim * uPS2RimStrength * 0.52);\n}\n#include <opaque_fragment>`
            );
      };
      m.customProgramCacheKey = () => `ps2_hero_${variant}`;
      return m;
    };

    const skinMat = makePS2HeroMat("skin", 1.0, "#FFFFFF", 0.68, 0.0, 0.24, "skin");
    const hairMat = makePS2HeroMat("hair", 1.12, "#FFFFFF", 0.48, 0.0, 0.30, "hair");
    const makePS2UVCloth = (mapKey, roughness = 0.60) => {
      const m = new THREE.MeshStandardMaterial({
        color: "#FFFFFF",
        map: px[mapKey],
        roughness,
        metalness: 0.0,
      });
      injectWarmCoolPS2(m, sharedUniforms);
      return m;
    };
    const jacketMat = makePS2UVCloth("jacket", 0.60);
    const sleeveMat = makePS2UVCloth("jacket", 0.60);
    const pantsMat = makePS2HeroMat("hair", 0.85, "#5C70A8", 0.68, 0.0, 0.24, "pants");
    const trimMat = makePS2HeroMat("skin", 1.4, "#F4EEDC", 0.62, 0.0, 0.22, "trim");
    const scarfMat = makePS2HeroMat("scarf", 1.0, "#FFFFFF", 0.64, 0.0, 0.26, "scarf");
    const goldMat = makePS2HeroMat("gold", 1.3, "#FFFFFF", 0.30, 0.48, 0.34, "gold");
    const visorFrameMat = new THREE.MeshStandardMaterial({ color: "#D4E6F4", roughness: 0.30, metalness: 0.65 });
    const makePS2EmblemMat = (printTex) => {
      const pm = new THREE.MeshStandardMaterial({ map: printTex, color: "#EEF4FF", roughness: 0.62, metalness: 0.0 });
      injectWarmCoolPS2(pm, sharedUniforms);
      return pm;
    };

    const assign = (names, mat, role, keepArray = false) => {
      for (const n of names) {
        const root = meshMap.get(n);
        if (!root) continue;
        root.traverse((o) => {
          if (!o.isMesh) return;
          if (keepArray && Array.isArray(o.material)) o.material = [sleeveMat, skinMat];
          else o.material = mat;
          o.userData.styleRole = role;
        });
      }
    };
    assign(["BouxR6_Head", "BouxR6_Neck", "BouxR6_HandL", "BouxR6_HandR"], skinMat, "hero_skin");
    applyTorsoWithEmblem(jacketMat, makePS2EmblemMat, "hero_torso");
    assign(["BouxR6_ArmL", "BouxR6_ArmR"], sleeveMat, "hero_sleeve", true);
    assign(["BouxR6_LapelL", "BouxR6_LapelR"], jacketMat, "hero_sleeve");
    assign(["BouxR6_CuffL", "BouxR6_CuffR", "BouxR6_SoleL", "BouxR6_SoleR"], trimMat, "hero_trim");
    assign(["BouxR6_LegL", "BouxR6_LegR"], pantsMat, "hero_pants");
    assign(["BouxR6_ShoeL", "BouxR6_ShoeR"], pantsMat, "hero_shoe");
    assign(["BouxR6_Collar"], scarfMat, "hero_scarf");
    const belt = meshMap.get("BouxR6_Belt");
    if (belt) belt.traverse((o) => { if (o.isMesh) o.material = (o.material?.name || "").toLowerCase().includes("gold") ? goldMat : trimMat; });
    if (hero.hairObj) hero.hairObj.traverse((o) => { if (o.isMesh) { o.material = hairMat; o.userData.styleRole = "hero_hair"; } });
    if (hero.ahogeObj) hero.ahogeObj.traverse((o) => { if (o.isMesh) { o.material = hairMat; o.userData.styleRole = "hero_hair"; } });
    if (hero.visorObj) {
      hero.visorObj.traverse((o) => {
        if (!o.isMesh) return;
        if (o.name.includes("Glass")) {
          o.material = new THREE.MeshBasicMaterial({ color: "#48BEF2", transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false });
          o.userData.styleRole = "visor_glass";
        } else {
          o.material = visorFrameMat;
          o.userData.styleRole = "hero_visor_frame";
        }
      });
    }
    if (hero.scarf) {
      hero.scarf.group.traverse((o) => {
        if (!o.isMesh) return;
        const orig = Array.isArray(o.material) ? o.material[0] : o.material;
        o.material = (orig?.name || "").toLowerCase().includes("trim") ? goldMat : scarfMat;
        o.userData.styleRole = "hero_scarf";
      });
    }
    if (hero.bracelets) {
      for (const br of hero.bracelets) {
        br.group.traverse((o) => {
          if (!o.isMesh) return;
          o.material = o.name.includes("Core") ? goldMat : scarfMat;
          o.userData.styleRole = "hero_bracelet";
        });
      }
    }
    if (faceMat) {
      faceMat.emissiveIntensity = 0.22;
      faceMat.roughness = 0.92;
      faceMat.userData.styleRole = "face";
    }
    return;
  }

  if (styleId === "E_PS3_CEL_PBR") {
    const applyPS3 = (mat, opts = {}) => {
      if (!mat || !mat.isMeshStandardMaterial) return mat;
      injectPS3CelPBR(mat, sharedUniforms, opts);
      return mat;
    };
    // Keep v2.5 PBR base (matte skin 0.76, clearcoat 0.42 hair, metallic gold/visor) and inject PS3 Cel-PBR shader!
    hero.container.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!m.isMeshStandardMaterial) continue;
        const n = (o.name + "_" + (m.name || "")).toLowerCase();
        const isSkin = /bouxr6_head|bouxr6_hand|bouxr6_neck/.test(n);
        const isHair = /hair|ahoge/.test(n);
        if (isSkin) {
          m.roughness = 0.76;
          m.metalness = 0.0;
          injectPS3CelPBR(m, sharedUniforms, { isSkin: true });
        } else if (isHair) {
          m.roughness = 0.42;
          m.clearcoat = 0.42;
          injectPS3CelPBR(m, sharedUniforms, { isHair: true });
        } else {
          injectPS3CelPBR(m, sharedUniforms, {});
        }
        if (/torso|sleeve|arm|lapel/.test(n)) m.map = textures.ps3.grass && m.map; // keep v2.5 print intact
      }
      o.userData.styleRole = o.userData.styleRole || "hero_body";
    });
    if (faceMat) {
      faceMat.emissiveIntensity = 0.34;
      faceMat.userData.styleRole = "face";
    }
    return;
  }

  // F_MICRO_PIXEL_3D: v2.5 PBR + micro-grid pixel bevel shader
  hero.container.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m.isMeshStandardMaterial) continue;
      const n = (o.name + "_" + (m.name || "")).toLowerCase();
      const isSkin = /bouxr6_head|bouxr6_hand|bouxr6_neck/.test(n);
      const isHair = /hair|ahoge/.test(n);
      const isGold = /goblet|bracelet|visorframe|gold/.test(n);
      if (isSkin) {
        m.roughness = 0.76;
        m.metalness = 0.0;
        injectMicroPixelBevel(m, sharedUniforms, { freq: 22.0, bevelStrength: 0.68, cellVar: 0.022, gloss: 0.55, variantKey: "mp_skin" });
      } else if (isHair) {
        m.roughness = 0.44;
        m.clearcoat = 0.42;
        injectMicroPixelBevel(m, sharedUniforms, { freq: 20.0, bevelStrength: 1.05, cellVar: 0.045, gloss: 1.15, variantKey: "mp_hair" });
      } else {
        injectMicroPixelBevel(m, sharedUniforms, {
          freq: 18.0, bevelStrength: isGold ? 1.15 : 0.95, cellVar: 0.036, gloss: isGold ? 1.25 : 0.85, variantKey: isGold ? "mp_gold" : "mp_cloth",
        });
      }
      if (m.roughness !== undefined) m.needsUpdate = true;
    }
    o.userData.styleRole = o.userData.styleRole || "hero_body";
  });
  if (faceMat) {
    faceMat.emissiveIntensity = 0.36;
    faceMat.userData.styleRole = "face";
  }
}

// Transform a cloned CC0 prop's materials for each style
function styleCC0Prop(prop, propType, styleId, pal, sharedUniforms, textures) {
  if (!prop) return;
  const applyToStandard = (mesh, fn) => {
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const out = mats.map((m, idx) => {
      const next = fn(m, idx) || m;
      return next;
    });
    mesh.material = Array.isArray(mesh.material) ? out : out[0];
  };

  prop.traverse((o) => {
    if (!o.isMesh) return;
    o.userData.styleRole = propType;
    const mName = ((Array.isArray(o.material) ? o.material[0]?.name : o.material?.name) || "").toLowerCase();

    if (propType === "tree") {
      const isBark = /wood|bark|trunk/.test(mName);
      o.userData.styleRole = isBark ? "tree_bark" : "tree_leaf";
      if (styleId === "A_SMOOTH_NSEKAI") {
        applyToStandard(o, (m) => {
          m.color.set(isBark ? pal.treeBark : pal.treeLeaf);
          m.roughness = isBark ? 0.86 : 0.80;
          m.needsUpdate = true;
        });
      } else if (styleId === "B_WONDERHOP_CEL") {
        const wh = textures.wonderhop;
        const cMat = isBark
          ? new THREE.MeshToonMaterial({ color: pal.treeBark, gradientMap: makeThreeBandToonRamp([0.56, 0.82, 1.0]) })
          : new THREE.MeshToonMaterial({ map: wh.leaf, color: "#FFFFFF", gradientMap: makeThreeBandToonRamp([0.56, 0.82, 1.0]) });
        o.material = cMat;
      } else if (styleId === "C_EMERALD_GAMMA_3D") {
        const m = new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness: 0.90 });
        injectBoxPixelMaterial(m, {
          pixelMap: isBark ? textures.emerald.bark : textures.emerald.leaf,
          texRes: isBark ? 48 : 64, pixelScale: isBark ? 0.34 : 0.22, usePlanarUV: 0.0,
          tint: new THREE.Color(isBark ? "#F4E8D6" : "#F0FCE2"),
          rimColor: new THREE.Color("#B4EC80"), rimStrength: 0.12, variantKey: isBark ? "em_bark" : "em_leaf",
        });
        o.material = m;
      } else if (styleId === "D_PS2_DREAMCAST") {
        const m = new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness: 0.84 });
        injectBoxPixelMaterial(m, {
          pixelMap: isBark ? textures.ps2.bark : textures.ps2.leaf,
          texRes: 128, pixelScale: isBark ? 0.26 : 0.17, usePlanarUV: 0.0,
          tint: new THREE.Color("#FFFFFF"), rimColor: new THREE.Color("#B8F4FF"), rimStrength: 0.24, variantKey: isBark ? "ps2_bark" : "ps2_leaf",
        });
        injectWarmCoolPS2(m, sharedUniforms);
        o.material = m;
      } else if (styleId === "E_PS3_CEL_PBR") {
        applyToStandard(o, (m) => {
          m.color.set(isBark ? pal.treeBark : pal.treeLeaf);
          m.roughness = isBark ? 0.84 : 0.78;
          injectPS3CelPBR(m, sharedUniforms);
          m.needsUpdate = true;
        });
      } else {
        applyToStandard(o, (m) => {
          m.color.set(isBark ? pal.treeBark : pal.treeLeaf);
          m.roughness = isBark ? 0.82 : 0.74;
          injectMicroPixelBevel(m, sharedUniforms, {
            freq: 17.5, bevelStrength: 1.15, cellVar: isBark ? 0.04 : 0.055, gloss: isBark ? 0.6 : 0.85, variantKey: isBark ? "mp_bark" : "mp_leaf",
          });
          m.needsUpdate = true;
        });
      }
      return;
    }

    if (propType === "wall" || propType === "pillar") {
      if (styleId === "A_SMOOTH_NSEKAI") {
        applyToStandard(o, (m) => {
          m.roughness = 0.84;
          m.metalness = 0.0;
          m.needsUpdate = true;
        });
      } else if (styleId === "B_WONDERHOP_CEL") {
        const wh = textures.wonderhop;
        const cMat = propType === "wall"
          ? new THREE.MeshToonMaterial({ map: wh.wall, color: "#FFFFFF", gradientMap: makeThreeBandToonRamp([0.58, 0.84, 1.0]) })
          : new THREE.MeshToonMaterial({ color: "#E2D2B4", gradientMap: makeThreeBandToonRamp([0.58, 0.84, 1.0]) });
        o.material = cMat;
      } else if (styleId === "C_EMERALD_GAMMA_3D") {
        const m = new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness: 0.90 });
        injectBoxPixelMaterial(m, {
          pixelMap: textures.emerald.brick, texRes: 64, pixelScale: 0.26, usePlanarUV: 0.0,
          tint: new THREE.Color("#FFFFFF"),
          rimColor: new THREE.Color("#D8ECB8"), rimStrength: 0.10, variantKey: "em_brick",
        });
        o.material = m;
      } else if (styleId === "D_PS2_DREAMCAST") {
        const m = new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness: 0.86 });
        injectBoxPixelMaterial(m, {
          pixelMap: textures.ps2.wall, texRes: 128, pixelScale: 0.24, usePlanarUV: 0.0,
          tint: new THREE.Color("#FFFFFF"),
          rimColor: new THREE.Color("#E4C896"), rimStrength: 0.14, variantKey: "ps2_wall",
        });
        injectWarmCoolPS2(m, sharedUniforms);
        o.material = m;
      } else if (styleId === "E_PS3_CEL_PBR") {
        applyToStandard(o, (m) => {
          m.roughness = 0.76;
          m.metalness = 0.0;
          injectPS3CelPBR(m, sharedUniforms);
          m.needsUpdate = true;
        });
      } else {
        applyToStandard(o, (m) => {
          m.roughness = 0.74;
          m.metalness = 0.0;
          injectMicroPixelBevel(m, sharedUniforms, { freq: 15.5, bevelStrength: 1.25, cellVar: 0.035, gloss: 0.85, variantKey: "mp_wall" });
          m.needsUpdate = true;
        });
      }
      return;
    }

    if (propType === "banner") {
      o.userData.styleRole = "banner";
      if (styleId === "B_WONDERHOP_CEL") {
        o.material = new THREE.MeshToonMaterial({ map: textures.wonderhop.cobble, color: "#E6C896", gradientMap: makeThreeBandToonRamp([0.56, 0.82, 1.0]), side: THREE.DoubleSide });
      } else if (styleId === "C_EMERALD_GAMMA_3D") {
        const m = new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness: 0.88, side: THREE.DoubleSide });
        injectBoxPixelMaterial(m, {
          pixelMap: textures.emerald.banner, texRes: 48, pixelScale: 0.45, usePlanarUV: 0.0,
          tint: new THREE.Color("#FFFFFF"), rimColor: new THREE.Color("#FFE088"), rimStrength: 0.12, variantKey: "em_banner",
        });
        o.material = m;
      } else if (styleId === "D_PS2_DREAMCAST") {
        const m = new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness: 0.84, side: THREE.DoubleSide });
        injectBoxPixelMaterial(m, {
          pixelMap: textures.ps2.banner, texRes: 128, pixelScale: 0.42, usePlanarUV: 0.0,
          tint: new THREE.Color("#FFFFFF"), rimColor: new THREE.Color("#E8CC9A"), rimStrength: 0.14, variantKey: "ps2_banner",
        });
        injectWarmCoolPS2(m, sharedUniforms);
        o.material = m;
      } else if (styleId === "E_PS3_CEL_PBR") {
        applyToStandard(o, (m) => { m.side = THREE.DoubleSide; injectPS3CelPBR(m, sharedUniforms); m.needsUpdate = true; });
      } else if (styleId === "F_MICRO_PIXEL_3D") {
        applyToStandard(o, (m) => { m.side = THREE.DoubleSide; injectMicroPixelBevel(m, sharedUniforms, { freq: 18.0, bevelStrength: 1.0, cellVar: 0.036, gloss: 0.75, variantKey: "mp_banner" }); m.needsUpdate = true; });
      }
      return;
    }

    if (propType === "torch") {
      // KayKit torch_lit uses single atlas texture; detect flame by vertex height (> 55% of native Y) is tricky,
      // so colorize slightly & add emissive warm glow on torch clay/flame!
      o.userData.styleRole = "torch_prop";
      if (styleId === "B_WONDERHOP_CEL") {
        o.material = new THREE.MeshToonMaterial({ color: "#FF9A42", emissive: "#FF7A28", emissiveIntensity: 0.55, gradientMap: makeThreeBandToonRamp([0.6, 0.85, 1.0]) });
      } else if (styleId === "C_EMERALD_GAMMA_3D") {
        const m = new THREE.MeshStandardMaterial({ color: "#E8A444", emissive: "#C86820", emissiveIntensity: 0.48, roughness: 0.62 });
        o.material = m;
      } else if (styleId === "D_PS2_DREAMCAST") {
        const m = new THREE.MeshStandardMaterial({ color: "#D49040", emissive: "#C05E1C", emissiveIntensity: 0.38, roughness: 0.64 });
        o.material = m;
      } else if (styleId === "E_PS3_CEL_PBR") {
        applyToStandard(o, (m) => {
          m.emissive = new THREE.Color("#FFA840");
          m.emissiveIntensity = 2.15; // HDR bloom on KayKit torch too!
          injectPS3CelPBR(m, sharedUniforms);
          m.needsUpdate = true;
        });
      } else if (styleId === "F_MICRO_PIXEL_3D") {
        applyToStandard(o, (m) => {
          m.emissive = new THREE.Color("#FFB44E");
          m.emissiveIntensity = 0.95;
          injectMicroPixelBevel(m, sharedUniforms, { freq: 19.0, bevelStrength: 1.15, cellVar: 0.04, gloss: 1.1, variantKey: "mp_torch" });
          m.needsUpdate = true;
        });
      }
    }
  });
}

// ---------------------------------------------------------------------------
// Build One Complete Styled 3D Diorama Scene
// ---------------------------------------------------------------------------
async function buildStyleDiorama(styleId, sharedAssets, textures) {
  const preset = STYLE_PRESETS[styleId];
  const pal = STYLE_PALETTES[styleId];
  const scene = new THREE.Scene();
  scene.name = `Diorama_${styleId}`;

  const sharedUniforms = {
    uKeyDirView: { value: new THREE.Vector3(-0.5, 0.7, 0.5).normalize() },
    uRimDirView: { value: new THREE.Vector3(0.5, 0.5, -0.7).normalize() },
    uThicknessPx: { value: 2.0 },
    uViewportHeight: { value: 1152 },
    uCamFovRad: { value: 0.56 },
  };
  const hullOutlineMat = createHullOutlineMaterial("#1D2233", 2.0, sharedUniforms);

  // 1. Sky dome & fog
  const skyCfg = {
    ...pal.sky,
    quantize: styleId === "C_EMERALD_GAMMA_3D" || styleId === "D_PS2_DREAMCAST",
  };
  scene.add(makeSkyDome(skyCfg));
  if (styleId === "D_PS2_DREAMCAST") {
    scene.fog = new THREE.Fog("#7EA8DC", 17.5, 54);
  }

  // 2. Lighting rig tuned per style with tight diorama shadow frustum
  const lp = preset.shaderParams;
  const keyLight = new THREE.DirectionalLight(lp.keyLight.color, lp.keyLight.intensity);
  keyLight.position.set(...lp.keyLight.pos);
  keyLight.target.position.set(0.0, 1.8, -0.2);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.bias = styleId === "B_WONDERHOP_CEL" ? -0.0008 : -0.0004;
  keyLight.shadow.normalBias = 0.03;
  keyLight.shadow.radius = styleId === "B_WONDERHOP_CEL" ? 0 : styleId === "F_MICRO_PIXEL_3D" ? 0.45 : 1.0;
  keyLight.shadow.camera.left = -9.5;
  keyLight.shadow.camera.right = 9.5;
  keyLight.shadow.camera.top = 9.5;
  keyLight.shadow.camera.bottom = -7.5;
  keyLight.shadow.camera.near = 1.0;
  keyLight.shadow.camera.far = 42.0;
  keyLight.shadow.camera.updateProjectionMatrix();
  scene.add(keyLight, keyLight.target);

  const rimLight = new THREE.DirectionalLight(
    styleId === "E_PS3_CEL_PBR" ? "#66E4FF" : (styleId === "D_PS2_DREAMCAST" ? "#FFE0A0" : "#FFB866"),
    styleId === "D_PS2_DREAMCAST" ? 0.82 : 1.05
  );
  rimLight.position.set(8.5, 9.0, -9.5);
  rimLight.target.position.set(0, 2.4, 0);
  scene.add(rimLight, rimLight.target);

  const fillLight = new THREE.DirectionalLight(
    styleId === "D_PS2_DREAMCAST" ? "#567CD8" : "#8ECCFC",
    styleId === "D_PS2_DREAMCAST" ? 0.44 : 0.48
  );
  fillLight.position.set(8.5, 7.5, 9.0);
  fillLight.target.position.set(0, 2.4, 0);
  scene.add(fillLight, fillLight.target);

  const hemiLight = new THREE.HemisphereLight(
    styleId === "C_EMERALD_GAMMA_3D" ? "#A8E4F0" : (styleId === "D_PS2_DREAMCAST" ? "#7C9CE0" : "#8AC4FF"),
    styleId === "C_EMERALD_GAMMA_3D" ? "#7CC878" : (styleId === "D_PS2_DREAMCAST" ? "#3C528A" : "#E8BA78"),
    styleId === "B_WONDERHOP_CEL" ? 0.95 : styleId === "D_PS2_DREAMCAST" ? 0.56 : 0.80
  );
  scene.add(hemiLight);

  // Practical warm lantern light + torch light
  const lanternLight = new THREE.PointLight("#FFCE72", styleId === "E_PS3_CEL_PBR" ? 6.2 : styleId === "D_PS2_DREAMCAST" ? 2.6 : 4.6, 8.5, 2.0);
  lanternLight.position.set(2.60, 3.80, 0.12);
  scene.add(lanternLight);

  const torchLight = new THREE.PointLight("#FF9440", styleId === "D_PS2_DREAMCAST" ? 1.6 : 3.0, 6.5, 2.0);
  torchLight.position.set(3.45, 3.05, -2.10);
  scene.add(torchLight);

  // 3. Ground patch
  const ground = buildGroundPatch(styleId, pal, sharedUniforms, textures);
  scene.add(ground);

  // 4. Quaternius / Mintdotgg Oak Tree (CC0) - back-left
  const tree = sharedAssets.cc0Lib.clone("low-poly-game-oak-tree");
  tree.position.set(-3.35, 0.02, -2.25);
  tree.rotation.y = 0.42;
  tree.scale.setScalar(0.425);
  styleCC0Prop(tree, "tree", styleId, pal, sharedUniforms, textures);
  scene.add(tree);

  // 5. KayKit Castle / Town Facade Assembly (CC0) - back-right
  const castleGroup = new THREE.Group();
  castleGroup.name = "CastleTownFacade";
  castleGroup.position.set(2.65, 0.06, -2.70);
  castleGroup.rotation.y = -0.22;

  const wall = sharedAssets.cc0Lib.clone("wall_archedwindow_open");
  wall.scale.setScalar(0.40); // ~4.8w x 4.8h x 1.2d
  styleCC0Prop(wall, "wall", styleId, pal, sharedUniforms, textures);
  castleGroup.add(wall);

  // Pitched roof crown on top of the KayKit wall
  const roof = buildPitchedRoof(styleId, pal, sharedUniforms, textures);
  roof.position.set(0, 4.72, 0.02);
  castleGroup.add(roof);

  // Glowing mullioned window accent pane inside wall front for HDR bloom / warmth
  const winGlowMat = new THREE.MeshStandardMaterial({
    color: "#FFE29A",
    emissive: new THREE.Color("#FFB84A"),
    emissiveIntensity: styleId === "E_PS3_CEL_PBR" ? 4.8 : styleId === "D_PS2_DREAMCAST" ? 0.55 : 0.9,
    roughness: 0.25,
  });
  const winPane = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 1.32), winGlowMat);
  winPane.position.set(0.02, 2.22, 0.61);
  winPane.userData.styleRole = "lantern_core";
  winPane.userData.skipOutline = true;
  castleGroup.add(winPane);
  // Cross mullion bars
  const mullionMat = styleId === "B_WONDERHOP_CEL"
    ? new THREE.MeshToonMaterial({ color: "#2A3552", gradientMap: makeThreeBandToonRamp([0.55, 0.82, 1.0]) })
    : new THREE.MeshStandardMaterial({ color: "#3A4360", roughness: 0.55, metalness: 0.35 });
  const mullV = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.36, 0.08), mullionMat);
  mullV.position.set(0.02, 2.22, 0.64);
  mullV.userData.styleRole = "torch_prop";
  const mullH = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.075, 0.08), mullionMat);
  mullH.position.set(0.02, 2.24, 0.64);
  mullH.userData.styleRole = "torch_prop";
  castleGroup.add(mullV, mullH);
  scene.add(castleGroup);

  // KayKit Decorated Pillar flanking the facade
  const pillar = sharedAssets.cc0Lib.clone("pillar_decorated");
  pillar.position.set(0.22, 0.06, -2.18);
  pillar.rotation.y = -0.22;
  pillar.scale.setScalar(0.35);
  styleCC0Prop(pillar, "pillar", styleId, pal, sharedUniforms, textures);
  scene.add(pillar);

  // KayKit Banner hanging on pillar front
  const banner = sharedAssets.cc0Lib.clone("banner_patternA_red");
  banner.position.set(0.32, 3.22, -1.52);
  banner.rotation.y = -0.22;
  banner.scale.setScalar(0.40);
  styleCC0Prop(banner, "banner", styleId, pal, sharedUniforms, textures);
  scene.add(banner);

  // KayKit Torch mounted on facade right side
  const torch = sharedAssets.cc0Lib.clone("torch_lit");
  torch.position.set(3.92, 2.55, -2.22);
  torch.rotation.y = -0.22;
  torch.scale.setScalar(0.46);
  styleCC0Prop(torch, "torch", styleId, pal, sharedUniforms, textures);
  scene.add(torch);

  // 6. Standing Stylized Lantern (nudged +0.8u right clear of leg tangent)
  const lantern = makeStandingLantern(styleId, pal);
  lantern.position.set(2.62, 0.045, 0.05);
  lantern.rotation.y = 0.25;
  if (styleId === "B_WONDERHOP_CEL") {
    lantern.traverse((o) => {
      if (!o.isMesh) return;
      if (o.userData.styleRole === "lantern_metal") {
        o.material = new THREE.MeshToonMaterial({ color: pal.lanternMetal, gradientMap: makeThreeBandToonRamp([0.52, 0.80, 1.0]) });
      } else if (o.userData.styleRole === "lantern_core") {
        o.material = new THREE.MeshToonMaterial({ color: pal.lanternCore, emissive: pal.lanternCore, emissiveIntensity: 0.72, gradientMap: makeThreeBandToonRamp([0.72, 0.90, 1.0]) });
      }
    });
  } else if (styleId === "E_PS3_CEL_PBR" || styleId === "F_MICRO_PIXEL_3D") {
    lantern.traverse((o) => {
      if (!o.isMesh || o.userData.styleRole === "lantern_core" || o.userData.styleRole === "visor_glass") return;
      if (!o.material?.isMeshStandardMaterial) return;
      if (styleId === "E_PS3_CEL_PBR") injectPS3CelPBR(o.material, sharedUniforms);
      else injectMicroPixelBevel(o.material, sharedUniforms, { freq: 20.0, bevelStrength: 1.2, cellVar: 0.038, gloss: 1.1, variantKey: "mp_lantern" });
    });
  } else if (styleId === "C_EMERALD_GAMMA_3D" || styleId === "D_PS2_DREAMCAST") {
    const pxPack = styleId === "C_EMERALD_GAMMA_3D" ? textures.emerald : textures.ps2;
    const isEm = styleId === "C_EMERALD_GAMMA_3D";
    lantern.traverse((o) => {
      if (!o.isMesh || o.userData.styleRole !== "lantern_metal") return;
      const m = new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness: 0.58, metalness: 0.35 });
      injectBoxPixelMaterial(m, {
        pixelMap: isEm ? pxPack.gold : pxPack.gold,
        texRes: isEm ? 48 : 128, pixelScale: isEm ? 1.0 : 0.8, usePlanarUV: 0.0,
        tint: new THREE.Color(pal.lanternMetal), rimColor: new THREE.Color("#FFE6A8"), rimStrength: 0.24, variantKey: isEm ? "em_lmat" : "ps2_lmat",
      });
      if (!isEm) injectWarmCoolPS2(m, sharedUniforms);
      o.material = m;
    });
  }
  scene.add(lantern);

  // 7. Upgraded BouxR6 v2.5 Hero holding Gold Goblet via GripController
  const heroSpec = {
    archetype: "guy",
    outfit: "hero_emblem",
    hair: "hair_spiky",
    eye_color: "blue",
    hair_ahoge: true,
    bracelet: "right",
    bracelet_power: 0.65,
    scarf: pal.hero.scarf,
    accessories: ["acc_visor"],
    power_aura: 0, // crisp daylight, zero bubble aura clutter
    eye_glow: false,
    short_sleeve: true,
    scale: 1.12,
    colors: {
      skin: pal.hero.skin,
      hair: pal.hero.hair,
      torso: pal.hero.torso,
      sleeve: pal.hero.sleeve,
      pants: pal.hero.pants,
      power: pal.hero.power,
    },
  };
  const hero = await sharedAssets.charFactory.spawn("hero", heroSpec, "day_town");
  // Shared micro-framing: raise curved visor so dark brow/strap clears top sclera edge cleanly
  if (hero.visorObj) {
    hero.visorObj.position.y += 0.150;
    hero.visorObj.position.z += 0.015;
  }
  hero.container.position.set(-0.14, 0.06, 0.56);
  hero.container.rotation.y = 0.15;
  hero.applyState(
    {
      pose: {
        Torso: [-2, -14, 2],
        Head: [-2, 11, 2],
        "Arm.R": [-48, -26, 20],
        "Arm.L": [10, 0, -10],
        "Leg.L": [-6, 0, 0],
        "Leg.R": [6, 0, 0],
      },
      rootZ: 0,
      scaleY: 1.0,
    },
    null
  );
  hero.setFaceExprSync("determined");
  // Subtle crisp circular iris glints in PS3 Cel-PBR & A (no aura bubble!)
  if (styleId === "E_PS3_CEL_PBR" || styleId === "A_SMOOTH_NSEKAI") {
    hero.setPowerAura(0, pal.hero.power, { eyeGlow: true });
    hero.setEyeGlow(true, pal.hero.power, 0.72);
  } else {
    hero.setPowerAura(0, pal.hero.power, { eyeGlow: false });
  }
  hero.updateSecondaryMotion([0.5, 0.15, 1.4], 14);
  applyStyleToHero(hero, styleId, pal, sharedUniforms, textures);
  scene.add(hero.container);

  // Held Gold Goblet attached via GripController to hero's right hand socket
  const goblet = makeGoldGoblet(styleId, pal);
  scene.add(goblet);
  const gc = new GripController();
  gc.attach("heroGoblet", goblet, hero, "handR_socket", {
    offset: [0.0, -0.09, 0.20],
    rotDeg: [76, 0, 0],
    scale: 0.72,
    uprightBlend: 0.90,
  });
  gc.update();
  scene.updateMatrixWorld(true);

  // Style goblet materials per style
  if (styleId === "B_WONDERHOP_CEL") {
    const ramp = makeThreeBandToonRamp([0.52, 0.80, 1.0]);
    goblet.traverse((o) => {
      if (!o.isMesh) return;
      if (o.material?.name === "Mat_GobletWine") o.material = new THREE.MeshToonMaterial({ color: "#C8322A", gradientMap: ramp });
    });
  } else if (styleId === "C_EMERALD_GAMMA_3D") {
    goblet.traverse((o) => {
      if (!o.isMesh || o.userData.styleRole === "goblet_glint") return;
      const m = new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness: 0.36, metalness: 0.42 });
      injectBoxPixelMaterial(m, {
        pixelMap: o.userData.styleRole === "goblet_wine" ? textures.emerald.banner : textures.emerald.gold,
        texRes: 48, pixelScale: 2.2, usePlanarUV: 0.0,
        tint: new THREE.Color(o.userData.styleRole === "goblet_wine" ? "#FFFFFF" : "#FFF8DC"),
        rimColor: new THREE.Color("#FFF0A0"), rimStrength: 0.22, variantKey: "em_goblet",
      });
      o.material = m;
    });
  } else if (styleId === "D_PS2_DREAMCAST") {
    goblet.traverse((o) => {
      if (!o.isMesh || o.userData.styleRole === "goblet_glint") return;
      const m = new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness: 0.28, metalness: 0.45 });
      injectBoxPixelMaterial(m, {
        pixelMap: o.userData.styleRole === "goblet_wine" ? textures.ps2.banner : textures.ps2.gold,
        texRes: 128, pixelScale: 1.6, usePlanarUV: 0.0,
        tint: new THREE.Color(o.userData.styleRole === "goblet_wine" ? "#FFFFFF" : "#FFF6D6"),
        rimColor: new THREE.Color("#FFF6C8"), rimStrength: 0.42, variantKey: "ps2_goblet",
      });
      injectWarmCoolPS2(m, sharedUniforms);
      o.material = m;
    });
  } else if (styleId === "E_PS3_CEL_PBR") {
    goblet.traverse((o) => {
      if (!o.isMesh || o.userData.styleRole === "goblet_glint") return;
      if (o.material?.isMeshStandardMaterial) injectPS3CelPBR(o.material, sharedUniforms, {});
    });
  } else if (styleId === "F_MICRO_PIXEL_3D") {
    goblet.traverse((o) => {
      if (!o.isMesh || o.userData.styleRole === "goblet_glint") return;
      if (o.material?.isMeshStandardMaterial) {
        injectMicroPixelBevel(o.material, sharedUniforms, { freq: 19.0, bevelStrength: 0.68, cellVar: 0.018, gloss: 0.42, variantKey: "mp_goblet" });
      }
    });
  }

  // Attach inverted-hull outline meshes (active for Style B by default; hidden on others, toggleable in UI)
  const hullOutlines = attachOutlineToMeshTree(scene, hullOutlineMat);
  const outlinesDefaultOn = styleId === "B_WONDERHOP_CEL";
  if (outlinesDefaultOn) sharedUniforms.uThicknessPx.value = 1.85;
  for (const h of hullOutlines) h.visible = outlinesDefaultOn;

  // Compute clean anchor positions for visibility QA
  const gobletCupWorld = goblet.localToWorld(new THREE.Vector3(0, 0.24, 0));
  const heroHeadWorld = new THREE.Vector3();
  if (hero.bones?.Head) hero.bones.Head.getWorldPosition(heroHeadWorld);
  const contact = solveWorldContactPush({ charObj: hero, socketName: "handR_socket", targetObj: goblet, targetContactLocal: [0, -0.10, 0] });
  const lanternHeadWorld = lantern.localToWorld(new THREE.Vector3(0, 3.70, 0));
  const windowWorld = winPane.getWorldPosition(new THREE.Vector3());

  return {
    styleId,
    preset,
    pal,
    scene,
    keyLight,
    rimLight,
    fillLight,
    hemiLight,
    hullOutlineMat,
    hullOutlines,
    outlinesDefaultOn,
    sharedUniforms,
    hero,
    goblet,
    tree,
    castleGroup,
    wall,
    roof,
    pillar,
    banner,
    torch,
    lantern,
    ground,
    anchors: {
      heroHeadWorld,
      heroFeetWorld: new THREE.Vector3(-0.14, 0.06, 0.56),
      gobletCupWorld,
      treeTopWorld: new THREE.Vector3(-3.35, 6.3, -2.25),
      treeBaseWorld: new THREE.Vector3(-3.35, 0.1, -2.25),
      wallCenterWorld: new THREE.Vector3(2.55, 2.5, -2.65),
      wallTopWorld: new THREE.Vector3(2.55, 5.7, -2.65),
      lanternHeadWorld,
      windowWorld,
      torchWorld: new THREE.Vector3(3.92, 2.9, -2.15),
      groundCenterWorld: new THREE.Vector3(0.0, 0.05, 0.2),
    },
    contactDist: +contact.dist.toFixed(3),
    gobletPos: gobletCupWorld.toArray().map((v) => +v.toFixed(3)),
    headPos: heroHeadWorld.toArray().map((v) => +v.toFixed(3)),
  };
}

// ---------------------------------------------------------------------------
// Camera Presets (Shared across all 6 styles for exact apples-to-apples framing)
// ---------------------------------------------------------------------------
export function getCameraConfig(mode, styleId = "A_SMOOTH_NSEKAI") {
  if (mode === "closeup") {
    return {
      pos: [0.48, 4.46, 5.72],
      look: [-0.05, 4.06, 0.42],
      fov: 41.5,
    };
  }
  if (mode === "short") {
    // 9:16 YouTube Shorts portrait camera: frames tree + castle + lantern + hero + goblet
    return {
      pos: [1.60, 4.80, 19.8],
      look: [-0.02, 2.72, -0.35],
      fov: 44.0,
    };
  }
  // Wide 4:3 diorama camera (identical across all 6 styles)
  void styleId;
  return {
    pos: [4.25, 5.05, 12.35],
    look: [-0.05, 2.55, -0.35],
    fov: 34.0,
  };
}

export function applyCameraConfig(camera, mode, aspect) {
  const cfg = getCameraConfig(mode);
  camera.aspect = aspect;
  camera.fov = cfg.fov;
  camera.position.set(...cfg.pos);
  camera.lookAt(...cfg.look);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  return cfg;
}

// ---------------------------------------------------------------------------
// Full Post-Processing Renderer supporting All 6 Styles + Split-Screen + Toggles
// ---------------------------------------------------------------------------
const FULLSCREEN_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const NORMAL_DEPTH_VERT = /* glsl */ `
  varying vec3 vViewNormal;
  varying float vLinearDepth;
  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewNormal = normalize(normalMatrix * normal);
    vLinearDepth = -mvPos.z;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const NORMAL_DEPTH_FRAG = /* glsl */ `
  varying vec3 vViewNormal;
  varying float vLinearDepth;
  void main() {
    vec3 n = normalize(vViewNormal) * 0.5 + 0.5;
    float d = clamp(vLinearDepth / 45.0, 0.0, 1.0);
    gl_FragColor = vec4(n, d);
  }
`;

const COMPOSITE_FRAG = /* glsl */ `
  uniform sampler2D tScene;
  uniform sampler2D tBloom;
  uniform sampler2D tNormalDepth;
  uniform sampler2D tBayer;
  uniform vec2 uResolution;
  uniform int uToneMode;      // 0=LinearNone, 1=ACESFilmic, 2=DreamcastVibrant
  uniform float uExposure;
  uniform float uBloomStrength;
  uniform float uBloomThreshold;
  uniform float uUseEdge;
  uniform float uEdgeThickness; // 1.0 = 1px, 1.5 = 1.5px
  uniform vec3 uEdgeColor;
  uniform float uUseDither;
  uniform float uDitherAmt;
  uniform float uColorLevels;
  uniform float uSaturationBoost;
  uniform float uEmeraldWarmth;

  varying vec2 vUv;

  vec3 acesFilm(vec3 x) {
    const float a = 2.51;
    const float b = 0.03;
    const float c = 2.43;
    const float d = 0.59;
    const float e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }

  vec3 linearToSrgb(vec3 lin) {
    vec3 c = max(lin, vec3(0.0));
    return mix(12.92 * c, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
  }

  vec3 srgbToLinear(vec3 c) {
    return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
  }

  void main() {
    vec3 hdr = texture2D(tScene, vUv).rgb;
    if (uBloomStrength > 0.001) {
      hdr += texture2D(tBloom, vUv).rgb * uBloomStrength;
    }

    hdr *= uExposure;

    vec3 col;
    if (uToneMode == 1) {
      col = acesFilm(hdr);
    } else if (uToneMode == 2) {
      // Calibrated vibrant Dreamcast / PS2 grade: clean saturation without clipping whites
      col = clamp(hdr, 0.0, 1.25);
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(luma), col, uSaturationBoost);
      col = clamp(col, 0.0, 1.0);
    } else if (uToneMode == 3) {
      // Fresh Emerald jade grade (clean saturation, gentle warmth)
      col = clamp(hdr, 0.0, 1.45);
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(luma), col, uSaturationBoost);
      col *= mix(vec3(1.0), vec3(1.03, 1.02, 0.98), uEmeraldWarmth);
      col = clamp(col, 0.0, 1.0);
    } else {
      col = clamp(hdr, 0.0, 1.0);
      if (uSaturationBoost != 1.0) {
        float luma = dot(col, vec3(0.299, 0.587, 0.114));
        col = mix(vec3(luma), col, uSaturationBoost);
      }
    }

    vec3 srgb = linearToSrgb(col);

    // Selective 1.0px screen-space silhouette edge from depth + normal buffer
    if (uUseEdge > 0.5) {
      vec2 texel = (1.0 / uResolution) * max(1.0, uEdgeThickness);
      vec4 c0 = texture2D(tNormalDepth, vUv);
      vec4 cL = texture2D(tNormalDepth, vUv + vec2(-texel.x, 0.0));
      vec4 cR = texture2D(tNormalDepth, vUv + vec2(texel.x, 0.0));
      vec4 cU = texture2D(tNormalDepth, vUv + vec2(0.0, texel.y));
      vec4 cD = texture2D(tNormalDepth, vUv + vec2(0.0, -texel.y));
      float depthDiff = abs(cL.a - cR.a) + abs(cU.a - cD.a) + abs(c0.a - cL.a) * 0.5;
      float normDiff = length(cL.rgb - cR.rgb) + length(cU.rgb - cD.rgb);
      float skyMask = 1.0 - step(0.985, max(c0.a, max(max(cL.a, cR.a), max(cU.a, cD.a))));
      float edge = (smoothstep(0.022, 0.052, depthDiff) + smoothstep(0.36, 0.65, normDiff) * 0.85) * skyMask;
      edge = clamp(edge, 0.0, 1.0);
      float nearGeom = 1.0 - step(0.988, min(c0.a, min(min(cL.a, cR.a), min(cU.a, cD.a))));
      edge *= mix(0.35, 1.0, nearGeom);
      srgb = mix(srgb, uEdgeColor, edge * 0.88);
    }

    // Style C Emerald Gamma: 4x4 ordered Bayer dither + 5-bit RGB banding in sRGB space
    if (uUseDither > 0.5) {
      float bayer = texture2D(tBayer, gl_FragCoord.xy / 4.0).r; // [0, 1]
      float stepSize = 1.0 / uColorLevels;
      vec3 offset = vec3((bayer - 0.5) * (uDitherAmt * stepSize));
      vec3 q = clamp(floor((srgb + offset) * uColorLevels + 0.5) / uColorLevels, 0.0, 1.0);
      srgb = q;
    }

    gl_FragColor = vec4(srgb, 1.0);
  }
`;

const BLOOM_THRESH_FRAG = /* glsl */ `
  uniform sampler2D tInput;
  uniform float uThreshold;
  varying vec2 vUv;
  void main() {
    vec3 c = texture2D(tInput, vUv).rgb;
    vec3 bright = max(c - vec3(uThreshold), vec3(0.0));
    gl_FragColor = vec4(bright, 1.0);
  }
`;

const BLUR_FRAG = /* glsl */ `
  uniform sampler2D tInput;
  uniform vec2 uDirection;
  varying vec2 vUv;
  void main() {
    vec3 sum = texture2D(tInput, vUv).rgb * 0.227027;
    sum += texture2D(tInput, vUv + uDirection * 1.384615).rgb * 0.316216;
    sum += texture2D(tInput, vUv - uDirection * 1.384615).rgb * 0.316216;
    sum += texture2D(tInput, vUv + uDirection * 3.230769).rgb * 0.070270;
    sum += texture2D(tInput, vUv - uDirection * 3.230769).rgb * 0.070270;
    gl_FragColor = vec4(sum, 1.0);
  }
`;

const BLIT_FRAG = /* glsl */ `
  uniform sampler2D tInput;
  uniform vec2 uTexSize;
  uniform float uNearest;
  varying vec2 vUv;
  void main() {
    vec3 col;
    if (uNearest > 0.5) {
      // Razor-sharp Nearest-Neighbor pixel sampling!
      vec2 snap = (floor(vUv * uTexSize) + 0.5) / uTexSize;
      col = texture2D(tInput, snap).rgb;
    } else {
      // Crisp 4-tap anti-aliased supersample downsample (clean 1080p AA!)
      vec2 invSize = 1.0 / max(uTexSize, vec2(1.0));
      vec2 d = invSize * 0.25;
      col = 0.25 * (
        texture2D(tInput, vUv + vec2(-d.x, -d.y)).rgb +
        texture2D(tInput, vUv + vec2( d.x, -d.y)).rgb +
        texture2D(tInput, vUv + vec2(-d.x,  d.y)).rgb +
        texture2D(tInput, vUv + vec2( d.x,  d.y)).rgb
      );
      vec2 d2 = invSize * 0.48;
      col = col * 0.65 + 0.35 * 0.25 * (
        texture2D(tInput, vUv + vec2(-d2.x, 0.0)).rgb +
        texture2D(tInput, vUv + vec2( d2.x, 0.0)).rgb +
        texture2D(tInput, vUv + vec2(0.0, -d2.y)).rgb +
        texture2D(tInput, vUv + vec2(0.0,  d2.y)).rgb
      );
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;

export class StyleDioramaRenderer {
  constructor({ canvas, width = 1152, height = 864, sharedAssets }) {
    this.canvas = canvas;
    this.sharedAssets = sharedAssets;
    this.width = width;
    this.height = height;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping; // We tone-map in our exact linear->sRGB post pass!
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.camera = new THREE.PerspectiveCamera(34, width / height, 0.2, 260);
    this.scenes = new Map();
    this.activeStyleId = "A_SMOOTH_NSEKAI";
    this.splitMode = false;
    this.splitLeftId = "A_SMOOTH_NSEKAI";
    this.splitRightId = "B_WONDERHOP_CEL";
    this.splitRatio = 0.5;
    this.cameraMode = "wide";

    // Live user option overrides: null = use preset default
    this.overrides = {
      bayerDither: null,
      outlines: null,
      resolutionMode: "auto", // "auto" | "1080p" | "540p" | "360p"
    };

    // Shared post-processing resources
    this.bayerTex = makeBayer4x4Texture();
    this.quadScene = new THREE.Scene();
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quadMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
    this.quadMesh.frustumCulled = false;
    this.quadScene.add(this.quadMesh);

    this.normalDepthMat = new THREE.ShaderMaterial({
      vertexShader: NORMAL_DEPTH_VERT,
      fragmentShader: NORMAL_DEPTH_FRAG,
      side: THREE.FrontSide,
    });

    this.compositeMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: COMPOSITE_FRAG,
      uniforms: {
        tScene: { value: null },
        tBloom: { value: null },
        tNormalDepth: { value: null },
        tBayer: { value: this.bayerTex },
        uResolution: { value: new THREE.Vector2(1152, 864) },
        uToneMode: { value: 1 },
        uExposure: { value: 1.0 },
        uBloomStrength: { value: 0.0 },
        uBloomThreshold: { value: 2.0 },
        uUseEdge: { value: 0.0 },
        uEdgeThickness: { value: 1.0 },
        uEdgeColor: { value: new THREE.Color("#141A2E") },
        uUseDither: { value: 0.0 },
        uDitherAmt: { value: 0.82 },
        uColorLevels: { value: 32.0 },
        uSaturationBoost: { value: 1.0 },
        uEmeraldWarmth: { value: 0.0 },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.bloomThreshMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BLOOM_THRESH_FRAG,
      uniforms: { tInput: { value: null }, uThreshold: { value: 1.8 } },
      depthTest: false,
      depthWrite: false,
    });

    this.blurMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BLUR_FRAG,
      uniforms: { tInput: { value: null }, uDirection: { value: new THREE.Vector2() } },
      depthTest: false,
      depthWrite: false,
    });

    this.blitMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BLIT_FRAG,
      uniforms: {
        tInput: { value: null },
        uTexSize: { value: new THREE.Vector2(512, 512) },
        uNearest: { value: 0.0 },
      },
      depthTest: false,
      depthWrite: false,
    });

    this._rts = [];
    this._allocRenderTargets(width, height);
  }

  async init() {
    const emeraldTex = makeEmeraldPixelTextures();
    // Ensure Emerald pixel face built from loaded face texture
    const baseFaceTex = this.sharedAssets.charFactory.getFaceTexSync("blue", "determined", false);
    if (baseFaceTex?.image && !emeraldTex.pixelFace) {
      emeraldTex.pixelFace = buildEmeraldPixelFaceTex(baseFaceTex.image);
    }
    const textures = {
      emerald: emeraldTex,
      ps2: makePS2Textures(),
      ps3: makePS3Textures(),
      micro: makeMicroTextures(),
      wonderhop: makeWonderhopTextures(),
    };
    for (const id of STYLE_IDS) {
      const rig = await buildStyleDiorama(id, this.sharedAssets, textures);
      this.scenes.set(id, rig);
    }
    this.setCameraMode("wide", this.width / this.height);
    return this;
  }

  _makeRT(w, h, { nearest = false, halfFloat = true } = {}) {
    const rt = new THREE.WebGLRenderTarget(Math.max(2, Math.round(w)), Math.max(2, Math.round(h)), {
      type: halfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
      format: THREE.RGBAFormat,
      minFilter: nearest ? THREE.NearestFilter : THREE.LinearFilter,
      magFilter: nearest ? THREE.NearestFilter : THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
    });
    rt.texture.generateMipmaps = false;
    return rt;
  }

  _allocRenderTargets(maxW, maxH) {
    for (const rt of this._rts) rt.dispose();
    this._rts = [];
    // Allocate high-capacity targets (reused via scissor/viewport or sized per style)
    const hw = Math.max(64, Math.round(maxW / 2));
    const hh = Math.max(64, Math.round(maxH / 2));
    this.rtScene = this._makeRT(maxW, maxH, { nearest: false, halfFloat: true });
    this.rtNorm = this._makeRT(maxW, maxH, { nearest: false, halfFloat: true });
    this.rtPost = this._makeRT(maxW, maxH, { nearest: false, halfFloat: false });
    this.rtBloomA = this._makeRT(hw, hh, { nearest: false, halfFloat: true });
    this.rtBloomB = this._makeRT(hw, hh, { nearest: false, halfFloat: true });
    this.rtSplitA = this._makeRT(maxW, maxH, { nearest: false, halfFloat: false });
    this.rtSplitB = this._makeRT(maxW, maxH, { nearest: false, halfFloat: false });
    this._rts.push(this.rtScene, this.rtNorm, this.rtPost, this.rtBloomA, this.rtBloomB, this.rtSplitA, this.rtSplitB);
  }

  setSize(width, height) {
    if (this.width === width && this.height === height) return;
    this.width = width;
    this.height = height;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    // Max buffer needed is 2x output for 1080p supersample, capped ~1920
    const maxW = Math.min(1920, Math.max(width * 2, 960));
    const maxH = Math.min(1440, Math.max(height * 2, 720));
    this._allocRenderTargets(maxW, maxH);
  }

  setStyle(styleId) {
    if (!this.scenes.has(styleId)) return;
    this.activeStyleId = styleId;
  }

  setSplitMode(enabled, leftId = null, rightId = null) {
    this.splitMode = !!enabled;
    if (leftId && this.scenes.has(leftId)) this.splitLeftId = leftId;
    if (rightId && this.scenes.has(rightId)) this.splitRightId = rightId;
  }

  setCameraMode(mode, aspect = this.width / this.height) {
    this.cameraMode = mode;
    applyCameraConfig(this.camera, mode, aspect);
  }

  setOverrides(opts = {}) {
    if ("bayerDither" in opts) this.overrides.bayerDither = opts.bayerDither;
    if ("outlines" in opts) this.overrides.outlines = opts.outlines;
    if ("resolutionMode" in opts) this.overrides.resolutionMode = opts.resolutionMode;
  }

  // Compute effective internal resolution for a style given output canvas size & resolution mode override
  getInternalResolution(styleId, outW, outH, resOverride = null) {
    const preset = STYLE_PRESETS[styleId];
    const resMode = resOverride || this.overrides.resolutionMode;
    if (resMode === "1080p" || resMode === "540p" || resMode === "360p") {
      // Interactive override applies to all styles cleanly (with hash # or 2x SSAA for sharp styles)
      const targetH = resMode === "1080p" ? 1080 : resMode === "540p" ? 540 : 360;
      const baseH = Math.round(outH);
      const isLowStyle = styleId === "C_EMERALD_GAMMA_3D" || styleId === "D_PS2_DREAMCAST";
      if (resMode === "1080p") {
        return isLowStyle
          ? [Math.round((outW / outH) * Math.min(960, targetH)), Math.round((outH / outH) * Math.min(960, targetH))]
          : [Math.round((outW / outH) * targetH), targetH];
      }
      if (resMode === "540p") {
        const h = Math.min(540, Math.round(baseH));
        return [Math.round((outW / outH) * h), h];
      }
      // 360p retro
      return [Math.round((outW / outH) * 360), 360];
    }
    // Preset default (scales cleanly with aspect ratio if output differs from preset)
    const refW = preset.renderRes.wideInternal[0];
    const refH = preset.renderRes.wideInternal[1];
    if (Math.abs(outW / outH - refW / refH) < 0.08) return [refW, refH];
    // For closeup / short aspects preserve vertical resolution intent
    const isLow = styleId === "C_EMERALD_GAMMA_3D" || styleId === "D_PS2_DREAMCAST";
    if (styleId === "C_EMERALD_GAMMA_3D") {
      const h = this.cameraMode === "short" ? 640 : 360;
      return [Math.round((outW / outH) * h), h];
    }
    if (styleId === "D_PS2_DREAMCAST") {
      const h = this.cameraMode === "short" ? 640 : 480;
      return [Math.round((outW / outH) * h), h];
    }
    const h = this.cameraMode === "short" ? 1280 : 1080;
    return [Math.round((outW / outH) * h), h];
  }

  _updateStyleUniforms(rig, camFovDeg, viewportH) {
    // Update shared view-space light directions & outline pixel height/width
    const keyPosView = rig.keyLight.position.clone().transformDirection(this.camera.matrixWorldInverse);
    const rimPosView = rig.rimLight.position.clone().transformDirection(this.camera.matrixWorldInverse);
    rig.sharedUniforms.uKeyDirView.value.copy(keyPosView).normalize();
    rig.sharedUniforms.uRimDirView.value.copy(rimPosView).normalize();
    rig.sharedUniforms.uViewportHeight.value = viewportH;
    rig.sharedUniforms.uCamFovRad.value = (camFovDeg * Math.PI) / 180;
  }

  _applyOutlineVisibility(rig) {
    const showHull = this.overrides.outlines !== null ? this.overrides.outlines : rig.outlinesDefaultOn;
    for (const h of rig.hullOutlines) h.visible = showHull;
  }

  _renderPassQuad(material, target) {
    this.quadMesh.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quadScene, this.quadCam);
  }

  // Render a single style at given internal resolution into targetRT (outputW x outputH)
  renderStyleToTarget(styleId, targetRT, outW, outH, internalW, internalH) {
    const rig = this.scenes.get(styleId);
    const preset = rig.preset;
    const sp = preset.shaderParams;

    const camFovDeg = this.camera.fov;
    this._applyOutlineVisibility(rig);
    this._updateStyleUniforms(rig, camFovDeg, internalH);

    // Configure internal render target sampling filter for crisp vs linear
    const isNearestStyle = styleId === "C_EMERALD_GAMMA_3D" || styleId === "D_PS2_DREAMCAST";
    const useEdge = styleId === "E_PS3_CEL_PBR"
      ? (this.overrides.outlines !== null ? this.overrides.outlines : true)
      : false;
    const useDither = this.overrides.bayerDither !== null
      ? this.overrides.bayerDither
      : preset.dither.enabled;
    const bloomCfg = sp.bloom || { enabled: false, threshold: 99, strength: 0, radius: 0 };
    const useBloom = bloomCfg.enabled && bloomCfg.strength > 0.001;

    // Size rtScene to internalW x internalH
    this.rtScene.setSize(internalW, internalH);
    this.rtScene.texture.minFilter = isNearestStyle ? THREE.NearestFilter : THREE.LinearFilter;
    this.rtScene.texture.magFilter = isNearestStyle ? THREE.NearestFilter : THREE.LinearFilter;

    // 1. Main scene render to linear HDR rtScene
    this.renderer.setRenderTarget(this.rtScene);
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.clear(true, true, true);
    this.renderer.render(rig.scene, this.camera);

    // 2. Normal + Depth auxiliary pass for PS3 selective 1.0px silhouette edge
    if (useEdge) {
      this.rtNorm.setSize(internalW, internalH);
      const hidden = [];
      rig.scene.traverse((o) => {
        if (!o.isMesh) return;
        if (o.userData._isOutlineMesh || o.userData._isSkyDome) {
          hidden.push(o);
          o.visible = false;
        }
      });
      const prevOverride = rig.scene.overrideMaterial;
      rig.scene.overrideMaterial = this.normalDepthMat;
      this.renderer.setRenderTarget(this.rtNorm);
      this.renderer.setClearColor(0x8080ff, 1.0); // far depth=1.0, neutral normal
      this.renderer.clear(true, true, true);
      this.renderer.render(rig.scene, this.camera);
      rig.scene.overrideMaterial = prevOverride;
      for (const h of hidden) h.visible = true;
    }

    // 3. Restrained HDR Bloom pass (half-res threshold + separable Gaussian blur x2)
    if (useBloom) {
      const bw = Math.max(16, Math.round(internalW / 2));
      const bh = Math.max(16, Math.round(internalH / 2));
      this.rtBloomA.setSize(bw, bh);
      this.rtBloomB.setSize(bw, bh);
      this.rtBloomA.texture.minFilter = THREE.LinearFilter;
      this.rtBloomA.texture.magFilter = THREE.LinearFilter;
      this.rtBloomB.texture.minFilter = THREE.LinearFilter;
      this.rtBloomB.texture.magFilter = THREE.LinearFilter;

      this.bloomThreshMat.uniforms.tInput.value = this.rtScene.texture;
      this.bloomThreshMat.uniforms.uThreshold.value = bloomCfg.threshold;
      this._renderPassQuad(this.bloomThreshMat, this.rtBloomA);

      for (let pass = 0; pass < 2; pass++) {
        this.blurMat.uniforms.tInput.value = this.rtBloomA.texture;
        this.blurMat.uniforms.uDirection.value.set(1.5 / bw, 0.0);
        this._renderPassQuad(this.blurMat, this.rtBloomB);

        this.blurMat.uniforms.tInput.value = this.rtBloomB.texture;
        this.blurMat.uniforms.uDirection.value.set(0.0, 1.5 / bh);
        this._renderPassQuad(this.blurMat, this.rtBloomA);
      }
    }

    // 4. Composite + ToneMap + Edge + Bayer Dither into internal rtPost (sRGB 8-bit)
    this.rtPost.setSize(internalW, internalH);
    this.rtPost.texture.minFilter = THREE.NearestFilter;
    this.rtPost.texture.magFilter = THREE.NearestFilter;

    const cu = this.compositeMat.uniforms;
    cu.tScene.value = this.rtScene.texture;
    cu.tBloom.value = useBloom ? this.rtBloomA.texture : null;
    cu.tNormalDepth.value = useEdge ? this.rtNorm.texture : null;
    cu.tBayer.value = this.bayerTex;
    cu.uResolution.value.set(internalW, internalH);
    cu.uToneMode.value = styleId === "A_SMOOTH_NSEKAI" || styleId === "E_PS3_CEL_PBR" || styleId === "F_MICRO_PIXEL_3D"
      ? 1
      : styleId === "D_PS2_DREAMCAST"
        ? 2
        : styleId === "C_EMERALD_GAMMA_3D"
          ? 3
          : 0;
    cu.uExposure.value = sp.exposure ?? 1.0;
    cu.uBloomStrength.value = useBloom ? bloomCfg.strength : 0.0;
    cu.uBloomThreshold.value = useBloom ? bloomCfg.threshold : 99.0;
    cu.uUseEdge.value = useEdge ? 1.0 : 0.0;
    cu.uEdgeThickness.value = sp.edgePx ?? 1.0;
    cu.uEdgeColor.value.set(sp.edgeColor || "#141A2E");
    cu.uUseDither.value = useDither ? 1.0 : 0.0;
    cu.uDitherAmt.value = sp.bayerAmplitude ?? 0.55;
    cu.uColorLevels.value = sp.colorLevels ?? 40.0;
    cu.uSaturationBoost.value = styleId === "D_PS2_DREAMCAST" ? 1.05 : styleId === "C_EMERALD_GAMMA_3D" ? 1.06 : styleId === "B_WONDERHOP_CEL" ? 1.08 : 1.02;
    cu.uEmeraldWarmth.value = styleId === "C_EMERALD_GAMMA_3D" ? 0.35 : 0.0;

    this._renderPassQuad(this.compositeMat, this.rtPost);
    // Reset clear color so subsequent passes aren't tinted
    this.renderer.setClearColor(0x000000, 1.0);

    // 5. Final blit to targetRT (or canvas) with nearest or crisp 4-tap SSAA downsample
    const crispNearest = this.overrides.resolutionMode === "360p" || isNearestStyle;
    this.blitMat.uniforms.tInput.value = this.rtPost.texture;
    this.blitMat.uniforms.uTexSize.value.set(internalW, internalH);
    this.blitMat.uniforms.uNearest.value = crispNearest ? 1.0 : 0.0;
    this._renderPassQuad(this.blitMat, targetRT);

    // Re-set default target clear color just in case
    this.renderer.setRenderTarget(null);
  }

  // Render active style (or split-screen pair) directly to canvas
  renderFrame({ outputWidth = null, outputHeight = null, styleId = null, cameraMode = null } = {}) {
    if (cameraMode && cameraMode !== this.cameraMode) {
      this.setCameraMode(cameraMode, (outputWidth || this.width) / (outputHeight || this.height));
    }
    const outW = outputWidth || this.width;
    const outH = outputHeight || this.height;
    if (this.width !== outW || this.height !== outH) this.setSize(outW, outH);

    if (!this.splitMode && !styleId) {
      const [iw, ih] = this.getInternalResolution(this.activeStyleId, outW, outH);
      this.renderStyleToTarget(this.activeStyleId, null, outW, outH, iw, ih);
      return;
    }

    if (styleId) {
      const [iw, ih] = this.getInternalResolution(styleId, outW, outH);
      this.renderStyleToTarget(styleId, null, outW, outH, iw, ih);
      return;
    }

    // Split-screen live comparison: render Left style & Right style, then composite vertically at splitRatio
    const [iwA, ihA] = this.getInternalResolution(this.splitLeftId, Math.round(outW / 2), outH);
    const [iwB, ihB] = this.getInternalResolution(this.splitRightId, Math.round(outW / 2), outH);

    const prevW = this.width, prevH = this.height;
    this.rtSplitA.setSize(outW, outH);
    this.rtSplitB.setSize(outW, outH);
    this.rtSplitA.texture.minFilter = THREE.LinearFilter;
    this.rtSplitA.texture.magFilter = THREE.LinearFilter;
    this.rtSplitB.texture.minFilter = THREE.LinearFilter;
    this.rtSplitB.texture.magFilter = THREE.LinearFilter;

    // Render A and B at outW x outH into their targets (camera aspect stays outW/outH so identical view!)
    this.renderStyleToTarget(this.splitLeftId, this.rtSplitA, outW, outH, iwA, ihA);
    this.renderStyleToTarget(this.splitRightId, this.rtSplitB, outW, outH, iwB, ihB);
    this.width = prevW; this.height = prevH;

    // Composite vertical split via scissor on screen
    const splitPx = Math.round(outW * this.splitRatio);
    this.renderer.setRenderTarget(null);
    this.blitMat.uniforms.uTexSize.value.set(outW, outH);
    this.blitMat.uniforms.uNearest.value = 0.0;

    this.renderer.setScissorTest(true);
    this.renderer.setViewport(0, 0, outW, outH);

    // Left half: Style A
    this.renderer.setScissor(0, 0, splitPx, outH);
    this.blitMat.uniforms.tInput.value = this.rtSplitA.texture;
    this._renderPassQuad(this.blitMat, null);

    // Right half: Style B
    this.renderer.setScissor(splitPx, 0, outW - splitPx, outH);
    this.blitMat.uniforms.tInput.value = this.rtSplitB.texture;
    this._renderPassQuad(this.blitMat, null);

    this.renderer.setScissorTest(false);
  }

  // Render a deterministic standalone tile (for headless grid/closeup/360 capture)
  renderCaptureTile({ styleId, cameraMode = "wide", outputWidth, outputHeight, internalOverride = null }) {
    // Save camera state
    const prevPos = this.camera.position.clone();
    const prevQuat = this.camera.quaternion.clone();
    const prevFov = this.camera.fov;
    const prevAspect = this.camera.aspect;
    const prevMode = this.cameraMode;

    this.cameraMode = cameraMode;
    applyCameraConfig(this.camera, cameraMode, outputWidth / outputHeight);

    if (this.width !== outputWidth || this.height !== outputHeight) {
      this.width = outputWidth;
      this.height = outputHeight;
      this.renderer.setSize(outputWidth, outputHeight, false);
    }

    const [iw, ih] = internalOverride || this.getInternalResolution(styleId, outputWidth, outputHeight);

    // Measure warm render time (1 discard warm-up + 4 timed frames with GPU readPixels sync)
    this.renderStyleToTarget(styleId, null, outputWidth, outputHeight, iw, ih);
    const gl = this.renderer.getContext();
    const syncPx = new Uint8Array(4);
    gl.readPixels(outputWidth - 1, outputHeight - 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, syncPx);

    const times = [];
    for (let i = 0; i < 4; i++) {
      const t0 = performance.now();
      this.renderStyleToTarget(styleId, null, outputWidth, outputHeight, iw, ih);
      gl.readPixels(outputWidth - 1, outputHeight - 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, syncPx);
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    const medianMs = times[Math.floor(times.length / 2)];
    const avgMs = times.reduce((a, b) => a + b, 0) / times.length;

    const dataUrl = this.canvas.toDataURL("image/png");

    // Restore camera
    this.camera.position.copy(prevPos);
    this.camera.quaternion.copy(prevQuat);
    this.camera.fov = prevFov;
    this.camera.aspect = prevAspect;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld(true);
    this.cameraMode = prevMode;

    return {
      styleId,
      cameraMode,
      outputWidth,
      outputHeight,
      internalWidth: iw,
      internalHeight: ih,
      renderMsAvg: +avgMs.toFixed(2),
      renderMsMedian: +medianMs.toFixed(2),
      renderMsSamples: times.map((t) => +t.toFixed(2)),
      dataUrl,
    };
  }

  // Verify hero + goblet + tree + building + lamp projection visibility for a given style & camera mode
  verifyVisibility(styleId, cameraMode, aspect) {
    const rig = this.scenes.get(styleId);
    const cam = new THREE.PerspectiveCamera(34, aspect, 0.2, 260);
    applyCameraConfig(cam, cameraMode, aspect);
    cam.updateMatrixWorld(true);
    cam.updateProjectionMatrix();

    const projPt = (v) => {
      const p = v.clone().project(cam);
      return {
        x: +((p.x * 0.5 + 0.5)).toFixed(3),
        y: +((0.5 - p.y * 0.5)).toFixed(3),
        ndcX: +p.x.toFixed(3),
        ndcY: +p.y.toFixed(3),
        depth: +p.z.toFixed(3),
      };
    };

    const a = rig.anchors;
    const heroHead = projPt(a.heroHeadWorld);
    const heroFeet = projPt(a.heroFeetWorld);
    const heroChest = projPt(new THREE.Vector3(a.heroHeadWorld.x, a.heroHeadWorld.y - 1.18, a.heroHeadWorld.z));
    const gobletCup = projPt(a.gobletCupWorld);
    const treeTop = projPt(a.treeTopWorld);
    const treeBase = projPt(a.treeBaseWorld);
    const treeCanopyMid = projPt(new THREE.Vector3(-2.15, 4.45, -2.15));
    const wallCenter = projPt(a.wallCenterWorld);
    const wallTop = projPt(a.wallTopWorld);
    const windowPt = projPt(a.windowWorld);
    const lanternHead = projPt(a.lanternHeadWorld);
    const torchPos = projPt(a.torchWorld);

    const inView = (pts) => pts.every((p) => p.x >= 0.0 && p.x <= 1.0 && p.y >= 0.0 && p.y <= 1.0 && p.depth < 1.0);
    const isCloseup = cameraMode === "closeup";
    const elements = isCloseup
      ? {
          hero: { points: { head: heroHead, chest: heroChest }, inFrame: inView([heroHead, heroChest]) },
          goblet: { points: { cup: gobletCup }, inFrame: inView([gobletCup]) },
          tree: { points: { canopy: treeCanopyMid }, inFrame: inView([treeCanopyMid]) },
          building: { points: { window: windowPt, top: wallTop }, inFrame: inView([windowPt]) },
          lamp: { points: { standingHead: lanternHead }, inFrame: inView([lanternHead]) },
        }
      : {
          hero: { points: { head: heroHead, feet: heroFeet }, inFrame: inView([heroHead, heroFeet]) },
          goblet: { points: { cup: gobletCup }, inFrame: inView([gobletCup]) },
          tree: { points: { top: treeTop, base: treeBase }, inFrame: inView([treeTop, treeBase]) },
          building: { points: { center: wallCenter, top: wallTop }, inFrame: inView([wallCenter, wallTop]) },
          lamp: { points: { standingHead: lanternHead, torch: torchPos }, inFrame: inView([lanternHead]) && inView([torchPos]) },
        };
    const allInFrame = Object.values(elements).every((e) => e.inFrame);
    return { styleId, cameraMode, aspect, allInFrame, elements };
  }

  getGpuInfo() {
    const gl = this.renderer.getContext();
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    return {
      isWebGL2: this.renderer.capabilities.isWebGL2,
      vendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
      renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
    };
  }
}
