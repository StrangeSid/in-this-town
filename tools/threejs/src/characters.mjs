// BouxR6 v2.5 Character Factory (NEON-002 §2)
// Upgrades rigs.glb characters with sculpted wrist power bracelets + cores,
// layered neck collar & trailing scarf, clearcoat hero hair, curved acc_visor,
// bone-attached Fresnel power aura & eye glows, 9 standardized bone sockets,
// stylized dual-temp rim unification, 4-layer anime faces & outfit compositing.
import * as THREE from "three";
import {
  MOOD_FACE_EMIT,
  ACC_ANCHOR,
  BONE_REST_POS,
  resolveCharSpec,
  desaturateRgb,
} from "./constants.mjs";
import { applyPoseToBones, POSE_PRESETS } from "./animations.mjs";
import { attachSocketsToChar } from "./props_grip.mjs";
import { injectStylizedRim } from "./external_assets.mjs";

function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function setMatSrgb(colorObj, rgb) {
  colorObj.setRGB(
    srgbToLinear(Math.max(0, Math.min(1, rgb[0]))),
    srgbToLinear(Math.max(0, Math.min(1, rgb[1]))),
    srgbToLinear(Math.max(0, Math.min(1, rgb[2]))),
    THREE.LinearSRGBColorSpace
  );
  return colorObj;
}

// GLTFLoader sanitizes '.' out of node names (Arm.L -> ArmL); map back to canonical bone names.
const BONE_ALIASES = {
  Root: "Root",
  Torso: "Torso",
  Head: "Head",
  "Arm.L": "Arm.L",
  ArmL: "Arm.L",
  "Arm.R": "Arm.R",
  ArmR: "Arm.R",
  "Leg.L": "Leg.L",
  LegL: "Leg.L",
  "Leg.R": "Leg.R",
  LegR: "Leg.R",
};

// ---------------------------------------------------------------------------
// v2.5 Procedural Hero Attachments
// ---------------------------------------------------------------------------
function makeCurvedVisor(tier = "lead") {
  const g = new THREE.Group();
  g.name = "Acc_Visor_v25";
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0xd4e6f4,
    metalness: 0.88,
    roughness: 0.18,
    envMapIntensity: 0.45,
  });
  frameMat.name = "Mat_VisorFrame";
  injectStylizedRim(frameMat, { rimStrength: tier === "crowd" ? 0.12 : 0.24, shadowLift: 0.08 });

  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x08243f,
    emissive: 0x146ec8,
    emissiveIntensity: 0.36,
    roughness: 0.10,
    metalness: 0.32,
    transparent: true,
    opacity: 0.20,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  glassMat.name = "Mat_VisorGlass";

  // Curved wrap-around visor shield hugging BouxR6 head front (head front z=+0.64, anchor at z=0.60)
  // Inner cylinder offset z = -0.58 so front sits ~0.72 in Head local space (clean 0.07 clearance)
  const glass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.70, 0.68, 0.27, 24, 1, true, -1.14, 2.28),
    glassMat
  );
  glass.position.set(0, 0, -0.58);
  glass.name = "VisorGlass";
  glass.renderOrder = 4;
  g.add(glass);

  const rimTop = new THREE.Mesh(
    new THREE.CylinderGeometry(0.715, 0.71, 0.048, 24, 1, true, -1.18, 2.36),
    frameMat
  );
  rimTop.position.set(0, 0.15, -0.58);
  rimTop.name = "VisorFrameTop";
  const rimBot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.71, 0.695, 0.044, 24, 1, true, -1.18, 2.36),
    frameMat
  );
  rimBot.position.set(0, -0.14, -0.58);
  rimBot.name = "VisorFrameBot";
  g.add(rimTop, rimBot);

  // Sleek silver temple arms running along head sides
  const armGeo = new THREE.BoxGeometry(0.055, 0.08, 0.56);
  for (const sx of [-0.65, 0.65]) {
    const arm = new THREE.Mesh(armGeo, frameMat);
    arm.position.set(sx, 0.01, -0.56);
    arm.name = "VisorArm";
    g.add(arm);
  }

  g.traverse((o) => {
    if (o.isMesh) {
      o.frustumCulled = false;
      o.castShadow = false;
      o.receiveShadow = false;
    }
  });
  g.userData.frameMat = frameMat;
  g.userData.glassMat = glassMat;
  return g;
}

function roundedRectShape(hw, radius) {
  const s = new THREE.Shape();
  const r = Math.min(radius, hw * 0.9);
  const x = -hw, y = -hw, w = hw * 2, h = hw * 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

function makeWristBracelet(powerRgb, rimStrength = 0.24, armWidth = 1.0) {
  const g = new THREE.Group();
  g.name = "Acc_PowerBracelet";

  // Dark gunmetal / obsidian sleek flush wrist band (#1E2636, metalness 0.85, roughness 0.24)
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x1e2636,
    metalness: 0.85,
    roughness: 0.24,
    envMapIntensity: 0.45,
  });
  frameMat.name = "Mat_BraceletFrame";
  injectStylizedRim(frameMat, { rimStrength, shadowLift: 0.08 });

  // Flush beveled rounded-square band: outer width = 1.03 * armWidth (~1.01-1.03), height ~0.18
  const halfOuter = 0.5 * 1.03 * armWidth - 0.012; // + 0.012 bevel = 0.5047 -> 1.0094 = 1.03*0.98
  const bandH = 0.156; // + 2 * 0.012 bevel = 0.180 height
  const outer = roundedRectShape(halfOuter, 0.11);
  const hole = roundedRectShape(halfOuter - 0.044, 0.075);
  outer.holes.push(hole);

  const bandGeo = new THREE.ExtrudeGeometry(outer, {
    depth: bandH,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 2,
    curveSegments: 8,
  });
  // Center extrusion along Z then rotate so extrusion height aligns with wrist Y axis
  bandGeo.translate(0, 0, -bandH / 2);
  bandGeo.rotateX(Math.PI / 2);
  const band = new THREE.Mesh(bandGeo, frameMat);
  band.name = "BraceletBand";
  g.add(band);

  // Small circular outer-face bezel + glowing circular core gem (+Z in socket = character forward)
  const frontZ = halfOuter + 0.012;
  const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.102, 0.022, 8, 16), frameMat);
  bezel.position.set(0, 0, frontZ);
  bezel.name = "BraceletBezel";
  g.add(bezel);

  const coreMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0.06, 0.12, 0.18),
    emissive: new THREE.Color(1, 1, 1),
    emissiveIntensity: 0.4, // idle 0.4 -> burst 3.0
    roughness: 0.18,
    metalness: 0.22,
    envMapIntensity: 0.45,
  });
  coreMat.name = "Mat_BraceletCore";
  setMatSrgb(coreMat.emissive, powerRgb);

  const bandMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0.10, 0.16, 0.24),
    emissive: new THREE.Color(1, 1, 1),
    emissiveIntensity: 0.4,
    roughness: 0.20,
    metalness: 0.15,
  });
  bandMat.name = "Mat_BraceletCoreBand";
  setMatSrgb(bandMat.emissive, powerRgb);

  // Circular glowing core gem facing +Z
  const gem = new THREE.Mesh(new THREE.CylinderGeometry(0.086, 0.086, 0.052, 18), coreMat);
  gem.rotation.x = Math.PI / 2;
  gem.position.set(0, 0, frontZ + 0.004);
  gem.name = "BraceletCoreGem";
  const innerBand = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.064, 16), bandMat);
  innerBand.rotation.x = Math.PI / 2;
  innerBand.position.set(0, 0, frontZ + 0.006);
  innerBand.name = "BraceletCoreBand";
  g.add(gem, innerBand);

  g.traverse((o) => {
    if (o.isMesh) {
      o.frustumCulled = false;
      o.castShadow = o.name !== "BraceletCoreGem" && o.name !== "BraceletCoreBand";
      o.receiveShadow = true;
    }
  });
  g.userData.frameMat = frameMat;
  g.userData.coreMat = coreMat;
  g.userData.bandMat = bandMat;
  g.userData.outerWidth = +(halfOuter * 2 + 0.024).toFixed(3);
  g.userData.bandHeight = +(bandH + 0.024).toFixed(3);
  return g;
}

function makeLayeredScarf(scarfRgb, trimRgb, rimStrength = 0.24) {
  const g = new THREE.Group();
  g.name = "Acc_LayeredScarf";

  const clothMat = new THREE.MeshStandardMaterial({
    roughness: 0.72,
    metalness: 0.0,
    envMapIntensity: 0.28,
    side: THREE.DoubleSide,
  });
  clothMat.name = "Mat_ScarfCloth";
  setMatSrgb(clothMat.color, scarfRgb);
  injectStylizedRim(clothMat, { rimStrength, shadowLift: 0.06 });

  const trimMat = new THREE.MeshStandardMaterial({
    roughness: 0.42,
    metalness: 0.25,
    envMapIntensity: 0.36,
  });
  trimMat.name = "Mat_ScarfTrim";
  setMatSrgb(trimMat.color, trimRgb);
  injectStylizedRim(trimMat, { rimStrength, shadowLift: 0.06 });

  // Sculpted wrap torus around neck at neck_socket y = +0.03 (covers neckline cleanly)
  const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.18, 8, 18), clothMat);
  wrap.rotation.x = Math.PI / 2;
  wrap.position.set(0, 0.03, 0.0);
  wrap.name = "ScarfWrap";
  // Front drape + knot accent covering upper chest V-neck
  const frontDrape = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.28, 0.20), clothMat);
  frontDrape.position.set(0, -0.04, 0.56);
  frontDrape.name = "ScarfFrontDrape";
  const knot = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.20, 0.22), clothMat);
  knot.position.set(0.26, 0.05, 0.58);
  knot.name = "ScarfKnot";
  const knotTrim = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, 0.24), trimMat);
  knotTrim.position.set(0.26, 0.05, 0.59);
  g.add(wrap, frontDrape, knot, knotTrim);

  // Two-segment flat tapered trailing tail hanging down back (z = -0.58)
  const tailA = new THREE.Group();
  tailA.name = "ScarfTailA";
  tailA.position.set(0, 0.08, -0.58);
  const segAMesh = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.68, 0.085), clothMat);
  segAMesh.position.set(0, -0.32, 0);
  segAMesh.name = "ScarfTailAMesh";
  const segATrim = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.07, 0.095), trimMat);
  segATrim.position.set(0, -0.66, 0);
  tailA.add(segAMesh, segATrim);

  const tailB = new THREE.Group();
  tailB.name = "ScarfTailB";
  tailB.position.set(0, -0.68, 0);
  const segBMesh = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.76, 0.075), clothMat);
  segBMesh.position.set(0, -0.36, 0);
  segBMesh.name = "ScarfTailBMesh";
  const segBTip = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.09, 0.085), trimMat);
  segBTip.position.set(0, -0.76, 0);
  const notchGeo = new THREE.ConeGeometry(0.18, 0.22, 4);
  const notchL = new THREE.Mesh(notchGeo, clothMat);
  notchL.position.set(-0.18, -0.78, 0);
  const notchR = new THREE.Mesh(notchGeo, clothMat);
  notchR.position.set(0.18, -0.78, 0);
  tailB.add(segBMesh, segBTip);
  tailA.add(tailB);

  g.add(tailA);

  g.traverse((o) => {
    if (o.isMesh) {
      o.frustumCulled = false;
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  g.userData.clothMat = clothMat;
  g.userData.trimMat = trimMat;
  g.userData.wrap = wrap;
  g.userData.tailA = tailA;
  g.userData.tailB = tailB;
  return g;
}

function makeAhogeTuf(colors, tier = "lead") {
  const g = new THREE.Group();
  g.name = "Hair_Ahoge";
  const hairRgb = colors.hair || [0.22, 0.16, 0.12];
  const mat = new THREE.MeshPhysicalMaterial({
    roughness: 0.42,
    metalness: 0.0,
    clearcoat: 0.28,
    clearcoatRoughness: 0.34,
    envMapIntensity: 0.42,
  });
  mat.name = "Mat_HairAhoge";
  setMatSrgb(mat.color, hairRgb);
  injectStylizedRim(mat, { rimStrength: tier === "crowd" ? 0.12 : 0.24, shadowLift: 0.08 });

  // Two-tuft sculpted cowlick/forehead spike accent (N.SEKAI hero silhouette)
  const tuft1 = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.66, 5), mat);
  tuft1.position.set(-0.10, 0.24, 0.06);
  tuft1.rotation.set(0.32, 0.0, 0.34);
  const tuft2 = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.50, 5), mat);
  tuft2.position.set(0.14, 0.18, 0.10);
  tuft2.rotation.set(0.40, 0.2, -0.42);
  g.add(tuft1, tuft2);
  g.traverse((o) => {
    if (o.isMesh) {
      o.frustumCulled = false;
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  g.userData.mat = mat;
  return g;
}

function makePowerAuraShells(rimStrength = 0.24) {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    uniforms: {
      uColor: { value: new THREE.Color(0.25, 0.85, 1.0) },
      uStrength: { value: 1.0 },
      uFade: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uStrength;
      uniform float uFade;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        float ndv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
        float fres = pow(1.0 - ndv, 2.4) * uStrength * uFade;
        float alpha = clamp(fres * 0.72, 0.0, 0.85);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(uColor * fres * 2.1, alpha);
      }
    `,
  });

  // Torso Fresnel shell (sized ~1.07× around Torso box in Torso local space, centered y=+1.4)
  const torsoShell = new THREE.Mesh(new THREE.SphereGeometry(1.0, 20, 14), mat);
  torsoShell.scale.set(1.84, 1.64, 1.16);
  torsoShell.position.set(0, 1.40, 0);
  torsoShell.name = "AuraShell_Torso";
  torsoShell.renderOrder = 5;
  torsoShell.frustumCulled = false;

  // Head Fresnel shell (sized ~1.07× around Head box in Head local space, centered y=+0.62)
  const headShell = new THREE.Mesh(new THREE.SphereGeometry(1.0, 18, 12), mat);
  headShell.scale.set(1.06, 1.02, 1.04);
  headShell.position.set(0, 0.62, 0);
  headShell.name = "AuraShell_Head";
  headShell.renderOrder = 5;
  headShell.frustumCulled = false;

  return { mat, torsoShell, headShell, shells: [torsoShell, headShell] };
}

function makeEyeGlowGroup() {
  // Attached to bones.Head (NOT container!) so iris glints track head rotation 100%
  // Tiny crisp circular iris glints (radius ~0.045) with soft radial CanvasTexture alpha
  const eyeGlowGroup = new THREE.Group();
  eyeGlowGroup.name = "EyeGlowGroup_Head";
  eyeGlowGroup.position.set(0, 0.64, 0.658);

  // Soft radial gradient circular texture for iris glints
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2 - 1);
  grad.addColorStop(0.0, "rgba(220, 248, 255, 1.0)");
  grad.addColorStop(0.32, "rgba(90, 205, 255, 0.85)");
  grad.addColorStop(0.65, "rgba(35, 140, 255, 0.35)");
  grad.addColorStop(1.0, "rgba(15, 80, 220, 0.0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const glowTex = new THREE.CanvasTexture(canvas);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  glowTex.needsUpdate = true;

  // Diameter ~0.10 -> radius ~0.05 (tight crisp iris glint)
  const glintGeo = new THREE.PlaneGeometry(0.105, 0.105);
  const makeGlintMat = () => new THREE.MeshBasicMaterial({
    map: glowTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const matL = makeGlintMat();
  const matR = makeGlintMat();
  // Soft subtle outer bloom halo (radius ~0.11, low opacity)
  const haloMat = makeGlintMat();
  haloMat.opacity = 0.20;
  const haloGeo = new THREE.PlaneGeometry(0.22, 0.22);

  for (const sx of [-0.23, 0.23]) {
    const m = sx < 0 ? matL : matR;
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.position.set(sx, 0.0, -0.006);
    halo.renderOrder = 5;
    halo.frustumCulled = false;
    const core = new THREE.Mesh(glintGeo, m);
    core.position.set(sx, 0.0, 0.004);
    core.renderOrder = 6;
    core.frustumCulled = false;
    eyeGlowGroup.add(halo, core);
  }
  eyeGlowGroup.visible = false;
  eyeGlowGroup.userData.mats = [matL, matR, haloMat];
  eyeGlowGroup.userData.glowTex = glowTex;
  return eyeGlowGroup;
}

export class CharacterFactory {
  constructor(rigsRoot, textureCache = new Map()) {
    this.rigsRoot = rigsRoot;
    this.textureCache = textureCache;
    this.resolvedTex = new Map();

    // Index top-level library nodes and descendants from rigs.glb
    this.templates = new Map();
    this.rigTemplate = null;
    rigsRoot.traverse((o) => {
      if (o.name) this.templates.set(o.name, o);
      if (o.name === "BouxR6_Rig") this.rigTemplate = o;
    });
    if (!this.rigTemplate) {
      throw new Error("rigs.glb missing BouxR6_Rig");
    }
  }

  _loadTex(url, { flipY = false, colorSpace = THREE.SRGBColorSpace } = {}) {
    const key = `${url}|${flipY}|${colorSpace}`;
    if (this.textureCache.has(key)) return this.textureCache.get(key);
    const p = new Promise((resolve, reject) => {
      const loader = new THREE.TextureLoader();
      loader.load(
        url,
        (tex) => {
          tex.flipY = flipY;
          tex.colorSpace = colorSpace;
          tex.anisotropy = 4;
          tex.needsUpdate = true;
          this.resolvedTex.set(url, tex);
          resolve(tex);
        },
        undefined,
        (err) => reject(new Error(`Failed to load texture ${url}: ${err?.message || err}`))
      );
    });
    this.textureCache.set(key, p);
    return p;
  }

  getFaceTexSync(eyeColor, expr, bandage = false) {
    const safeEye = eyeColor || "dark";
    if (bandage && this.resolvedTex.has(`/repo-assets/faces/${safeEye}_${expr}_bandage.png`)) {
      return this.resolvedTex.get(`/repo-assets/faces/${safeEye}_${expr}_bandage.png`);
    }
    return (
      this.resolvedTex.get(`/repo-assets/faces/${safeEye}_${expr}.png`) ||
      this.resolvedTex.get(`/repo-assets/faces/dark_${expr}.png`) ||
      this.resolvedTex.get(`/repo-assets/faces/dark_neutral.png`) ||
      null
    );
  }

  async _loadFaceTex(eyeColor, expr, bandage = false) {
    const safeEye = eyeColor || "dark";
    if (bandage) {
      try {
        return await this._loadTex(`/repo-assets/faces/${safeEye}_${expr}_bandage.png`);
      } catch (_) { /* fallback */ }
    }
    const url = `/repo-assets/faces/${safeEye}_${expr}.png`;
    try {
      return await this._loadTex(url);
    } catch (_) {
      return await this._loadTex(`/repo-assets/faces/dark_${expr}.png`);
    }
  }

  _cloneBoneChain() {
    const rig = new THREE.Group();
    rig.name = "BouxR6_Rig";
    const bones = {};
    const srcMap = new Map();

    const cloneNode = (src) => {
      if (src.isMesh) {
        const origMats = Array.isArray(src.material) ? src.material : [src.material];
        const clonedMat = Array.isArray(src.material)
          ? src.material.map((mm) => mm.clone())
          : src.material.clone();
        const m = new THREE.Mesh(src.geometry, clonedMat);
        m.name = src.name;
        m.castShadow = src.name !== "BouxR6_Face" && src.name !== "BouxR6_GlowCuff";
        m.receiveShadow = src.name !== "BouxR6_Face";
        m.frustumCulled = false;
        m.position.copy(src.position);
        m.quaternion.copy(src.quaternion);
        m.scale.copy(src.scale);
        m.userData = { ...src.userData, origMatNames: origMats.map((mm) => mm?.name || "") };
        srcMap.set(m.name, m);
        return m;
      }
      const g = new THREE.Group();
      g.name = src.name;
      g.position.copy(src.position);
      g.quaternion.copy(src.quaternion);
      g.scale.copy(src.scale);
      g.userData = { ...src.userData };
      if (src.name === "BouxR6_Rig") {
        g.position.set(0, 0, 0);
        g.quaternion.identity();
        g.scale.setScalar(1);
      }
      const canonical = BONE_ALIASES[src.name];
      if (canonical) {
        bones[canonical] = g;
        g.userData.restPos = g.position.clone();
        g.userData.restQuat = g.quaternion.clone();
      }
      srcMap.set(src.name, g);
      for (const ch of src.children) {
        g.add(cloneNode(ch));
      }
      return g;
    };

    for (const ch of this.rigTemplate.children) {
      rig.add(cloneNode(ch));
    }
    return { rig, bones, meshMap: srcMap };
  }

  // Clone a top-level hair/accessory template (Mesh or multi-primitive Group) + tune materials
  _cloneLibraryMesh(nodeName, colorHint = null, profile = null, tier = "lead") {
    const src = this.templates.get(nodeName);
    if (!src) {
      console.warn(`[CharacterFactory] Missing template ${nodeName}`);
      return null;
    }
    const isHero = tier !== "crowd";
    const rimStrength = isHero ? 0.24 : 0.12;

    const tuneMat = (m) => {
      const mName = (m.name || "").toLowerCase();
      let out = m;
      m.envMapIntensity = 0.35;

      if (mName.includes("gold") || mName.includes("gem") || mName.includes("accgold")) {
        m.metalness = 0.85;
        m.roughness = 0.24;
        injectStylizedRim(out, { rimStrength, shadowLift: 0.08 });
        return out;
      }
      if (mName.includes("glass")) {
        m.transparent = true;
        m.opacity = 0.42;
        m.roughness = 0.12;
        m.metalness = 0.08;
        m.depthWrite = false;
        setMatSrgb(m.color, [0.82, 0.92, 0.98]);
        return out;
      }
      if (profile === "hair" || mName.includes("hair") || mName.includes("accfacialhair")) {
        if (isHero && profile === "hair") {
          // v2.5 Hero Clearcoat Hair (roughness 0.42, clearcoat 0.28, envMapIntensity 0.42)
          const phys = new THREE.MeshPhysicalMaterial({
            name: m.name || "Mat_HeroHair",
            color: m.color ? m.color.clone() : new THREE.Color(0.22, 0.16, 0.12),
            map: m.map || null,
            roughness: 0.42,
            metalness: 0.0,
            clearcoat: 0.28,
            clearcoatRoughness: 0.34,
            envMapIntensity: 0.42,
            side: m.side ?? THREE.FrontSide,
          });
          if (mName.includes("hair") || mName.includes("accfacialhair")) {
            if (colorHint) setMatSrgb(phys.color, colorHint);
          }
          injectStylizedRim(phys, { rimStrength, shadowLift: 0.08 });
          return phys;
        }
        m.roughness = 0.54;
        m.metalness = 0.0;
        m.envMapIntensity = 0.32;
        if (mName.includes("hair") || mName.includes("accfacialhair")) {
          if (colorHint) setMatSrgb(m.color, colorHint);
        }
        injectStylizedRim(m, { rimStrength, shadowLift: 0.08 });
      } else if (profile === "cloth") {
        m.roughness = 0.78;
        m.metalness = 0.0;
        if (colorHint) setMatSrgb(m.color, colorHint);
        injectStylizedRim(m, { rimStrength, shadowLift: 0.08 });
      } else if (profile === "metal") {
        m.metalness = 0.92;
        m.roughness = 0.22;
        if (colorHint) setMatSrgb(m.color, colorHint);
        injectStylizedRim(m, { rimStrength, shadowLift: 0.08 });
      } else {
        if (colorHint && !mName.includes("frame")) {
          setMatSrgb(m.color, colorHint);
        }
        injectStylizedRim(m, { rimStrength, shadowLift: 0.08 });
      }
      return out;
    };

    const cloneNode = (s) => {
      if (s.isMesh) {
        const mats = Array.isArray(s.material)
          ? s.material.map((m) => tuneMat(m.clone()))
          : tuneMat(s.material.clone());
        const mesh = new THREE.Mesh(s.geometry, mats);
        mesh.name = s.name;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        mesh.position.copy(s.position);
        mesh.quaternion.copy(s.quaternion);
        mesh.scale.copy(s.scale);
        return mesh;
      }
      const g = new THREE.Group();
      g.name = s.name;
      g.position.copy(s.position);
      g.quaternion.copy(s.quaternion);
      g.scale.copy(s.scale);
      for (const ch of s.children) g.add(cloneNode(ch));
      return g;
    };

    const cloned = cloneNode(src);
    cloned.position.set(0, 0, 0);
    cloned.quaternion.identity();
    cloned.scale.set(1, 1, 1);
    cloned.traverse((o) => {
      if (o.isMesh) o.frustumCulled = false;
    });
    return cloned;
  }

  async _makeTorsoPrintTexture(baseSrgb, outfitName) {
    const size = 512;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    const r = Math.round(Math.max(0, Math.min(1, baseSrgb[0])) * 255);
    const g = Math.round(Math.max(0, Math.min(1, baseSrgb[1])) * 255);
    const b = Math.round(Math.max(0, Math.min(1, baseSrgb[2])) * 255);
    ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
    ctx.fillRect(0, 0, size, size);

    if (outfitName) {
      const clean = String(outfitName).replace(/\.png$/i, "");
      const tex = await this._loadTex(`/repo-assets/outfits/${clean}.png`, { flipY: false });
      ctx.drawImage(tex.image, 0, 0, size, size);
    }
    const out = new THREE.CanvasTexture(canvas);
    out.colorSpace = THREE.SRGBColorSpace;
    out.flipY = false;
    out.anisotropy = 4;
    out.needsUpdate = true;
    return out;
  }

  _applyShortSleeve(armMesh, skinMat, sleeveMat) {
    // Exact horizontal plane bisection at mesh-local y = 0.0:
    // BouxR6_ArmL/R spans local y in [-0.79 (shoulder), +0.79 (wrist)].
    // y < cutY (shoulder/upper arm) -> sleeveMat (solid blue sleeve, group 0)
    // y >= cutY (lower arm/wrist)   -> skinMat   (solid tan forearm, group 1)
    // Splits crossing triangles along the plane so ZERO diagonal triangle splits occur.
    const cutY = 0.0;
    const src = armMesh.geometry;
    const srcPos = src.attributes.position;
    const srcNorm = src.attributes.normal;
    const srcUv = src.attributes.uv;
    const idx = src.index;
    const triCount = idx ? idx.count / 3 : srcPos.count / 3;

    const sleevePos = [], sleeveNorm = [], sleeveUv = [];
    const skinPos = [], skinNorm = [], skinUv = [];

    const readV = (i) => [
      srcPos.getX(i), srcPos.getY(i), srcPos.getZ(i),
      srcNorm ? srcNorm.getX(i) : 0, srcNorm ? srcNorm.getY(i) : 1, srcNorm ? srcNorm.getZ(i) : 0,
      srcUv ? srcUv.getX(i) : 0, srcUv ? srcUv.getY(i) : 0,
    ];
    const lerpV = (a, b, t) => {
      const o = new Array(8);
      for (let k = 0; k < 8; k++) o[k] = a[k] + (b[k] - a[k]) * t;
      return o;
    };
    const pushTri = (bucketPos, bucketNorm, bucketUv, v0, v1, v2) => {
      for (const v of [v0, v1, v2]) {
        bucketPos.push(v[0], v[1], v[2]);
        if (srcNorm) bucketNorm.push(v[3], v[4], v[5]);
        if (srcUv) bucketUv.push(v[6], v[7]);
      }
    };

    for (let t = 0; t < triCount; t++) {
      const i0 = idx ? idx.getX(t * 3) : t * 3;
      const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
      const v = [readV(i0), readV(i1), readV(i2)];
      const isBelow = v.map((p) => p[1] < cutY);
      const belowCount = (isBelow[0] ? 1 : 0) + (isBelow[1] ? 1 : 0) + (isBelow[2] ? 1 : 0);

      if (belowCount === 3) {
        pushTri(sleevePos, sleeveNorm, sleeveUv, v[0], v[1], v[2]);
      } else if (belowCount === 0) {
        pushTri(skinPos, skinNorm, skinUv, v[0], v[1], v[2]);
      } else {
        // Rotate vertex order so isolated vertex is index 0
        const singleIsBelow = belowCount === 1;
        let a = 0, b = 1, c = 2;
        if (singleIsBelow) {
          if (!isBelow[0]) { if (isBelow[1]) { a = 1; b = 2; c = 0; } else { a = 2; b = 0; c = 1; } }
        } else {
          if (isBelow[0]) { if (!isBelow[1]) { a = 1; b = 2; c = 0; } else { a = 2; b = 0; c = 1; } }
        }
        const v0 = v[a], v1 = v[b], v2 = v[c];
        const t1 = (cutY - v0[1]) / (v1[1] - v0[1]);
        const t2 = (cutY - v0[1]) / (v2[1] - v0[1]);
        const p01 = lerpV(v0, v1, t1);
        const p02 = lerpV(v0, v2, t2);
        p01[1] = cutY;
        p02[1] = cutY;

        if (singleIsBelow) {
          pushTri(sleevePos, sleeveNorm, sleeveUv, v0, p01, p02);
          pushTri(skinPos, skinNorm, skinUv, p01, v1, v2);
          pushTri(skinPos, skinNorm, skinUv, p01, v2, p02);
        } else {
          pushTri(skinPos, skinNorm, skinUv, v0, p01, p02);
          pushTri(sleevePos, sleeveNorm, sleeveUv, p01, v1, v2);
          pushTri(sleevePos, sleeveNorm, sleeveUv, p01, v2, p02);
        }
      }
    }

    const totalPos = [...sleevePos, ...skinPos];
    const totalNorm = [...sleeveNorm, ...skinNorm];
    const totalUv = [...sleeveUv, ...skinUv];
    const newGeo = new THREE.BufferGeometry();
    newGeo.setAttribute("position", new THREE.Float32BufferAttribute(totalPos, 3));
    if (srcNorm) newGeo.setAttribute("normal", new THREE.Float32BufferAttribute(totalNorm, 3));
    if (srcUv) newGeo.setAttribute("uv", new THREE.Float32BufferAttribute(totalUv, 2));
    newGeo.clearGroups();
    if (sleevePos.length > 0) newGeo.addGroup(0, sleevePos.length / 3, 0); // sleeve upper arm
    if (skinPos.length > 0) newGeo.addGroup(sleevePos.length / 3, skinPos.length / 3, 1); // tan forearm
    newGeo.computeBoundingBox();
    newGeo.computeBoundingSphere();
    armMesh.geometry = newGeo;
    armMesh.material = [sleeveMat, skinMat];
  }

  async spawn(charId, rawSpec, mood = "day") {
    const spec = resolveCharSpec(rawSpec);
    const tier = String(spec.tier || "lead").toLowerCase();
    const isHero = tier !== "crowd";
    const rimStrength = isHero ? 0.24 : 0.12;
    const colors = { ...(spec.colors || {}) };
    if (tier === "crowd") {
      for (const k of Object.keys(colors)) {
        if (Array.isArray(colors[k]) && colors[k].length >= 3) {
          colors[k] = desaturateRgb(colors[k], 0.35);
        }
      }
    }

    const { rig, bones, meshMap } = this._cloneBoneChain();
    const container = new THREE.Group();
    container.name = `Char_${charId}`;
    container.add(rig);

    // Shared per-character materials with tactile PBR separation & v2.5 rim unification
    const skinRgb = colors.skin || [0.85, 0.62, 0.45];
    const makeMat = (colorRgb, roughness, metalness = 0.0, extra = {}) => {
      const m = new THREE.MeshStandardMaterial({
        roughness,
        metalness,
        envMapIntensity: 0.35,
        ...extra,
      });
      if (colorRgb) setMatSrgb(m.color, colorRgb);
      injectStylizedRim(m, { rimStrength, shadowLift: isHero ? 0.09 : 0.05 });
      return m;
    };

    // Skin strictly matte (roughness 0.76, metalness 0.0, envMapIntensity 0.18 — zero glossy foreheads)
    const skinMat = makeMat(skinRgb, 0.76, 0.0, { envMapIntensity: 0.18 });
    const torsoBaseMat = makeMat(colors.torso, 0.78, 0.0);
    const torsoPrintMat = new THREE.MeshStandardMaterial({
      roughness: 0.78,
      metalness: 0.0,
      envMapIntensity: 0.30,
    });
    injectStylizedRim(torsoPrintMat, { rimStrength, shadowLift: isHero ? 0.09 : 0.05 });
    const printTex = await this._makeTorsoPrintTexture(colors.torso || [0.14, 0.16, 0.22], spec.outfit);
    torsoPrintMat.map = printTex;
    torsoPrintMat.color.setRGB(1, 1, 1);

    const sleeveMat = makeMat(colors.sleeve, 0.78, 0.0);
    const pantsMat = makeMat(colors.pants, 0.78, 0.0);
    const trimMat = makeMat([0.93, 0.92, 0.90], 0.76, 0.0);
    const shoeMat = makeMat(colors.shoe || [0.11, 0.12, 0.17], 0.50, 0.0);
    const beltMat = makeMat([0.14, 0.09, 0.06], 0.48, 0.0);
    const goldMat = makeMat([0.94, 0.74, 0.20], 0.22, 0.92);

    // Apply material to a rig part node (handles both direct Mesh and multi-primitive Group)
    const applyPartMat = (partName, matOrFn, { castShadow = true } = {}) => {
      const root = meshMap.get(partName);
      if (!root) return;
      const visit = (o) => {
        if (o.isMesh) {
          const origNames = Array.isArray(o.userData.origMatNames)
            ? o.userData.origMatNames
            : (Array.isArray(o.material) ? o.material.map((m) => m?.name || "") : [o.material?.name || ""]);
          const origKey = origNames.join(",").toLowerCase();
          o.material = typeof matOrFn === "function" ? matOrFn(o, origKey, origNames) : matOrFn;
          o.castShadow = castShadow;
          o.receiveShadow = castShadow;
          o.frustumCulled = false;
        }
        for (const ch of o.children) visit(ch);
      };
      visit(root);
    };

    // Skin parts
    for (const n of ["BouxR6_Head", "BouxR6_Neck", "BouxR6_HandL", "BouxR6_HandR"]) {
      applyPartMat(n, skinMat, { castShadow: n !== "BouxR6_Neck" });
    }
    // Torso (Group with Cube -> Mat_Torso, Cube_1 -> Mat_TorsoPrint)
    applyPartMat("BouxR6_Torso", (_o, origKey) => {
      if (origKey.includes("torsoprint")) return torsoPrintMat;
      return torsoBaseMat;
    });
    // Sleeves / lapels
    for (const n of ["BouxR6_ArmL", "BouxR6_ArmR", "BouxR6_LapelL", "BouxR6_LapelR"]) {
      applyPartMat(n, sleeveMat);
    }
    if (spec.short_sleeve) {
      for (const n of ["BouxR6_ArmL", "BouxR6_ArmR"]) {
        const armRoot = meshMap.get(n);
        if (armRoot) {
          let armMesh = null;
          armRoot.traverse((o) => { if (o.isMesh && !armMesh) armMesh = o; });
          if (armMesh) this._applyShortSleeve(armMesh, skinMat, sleeveMat);
        }
      }
      applyPartMat("BouxR6_CuffL", trimMat);
      applyPartMat("BouxR6_CuffR", trimMat);
    } else {
      applyPartMat("BouxR6_CuffL", trimMat);
      applyPartMat("BouxR6_CuffR", trimMat);
    }
    // Legs & shoes
    for (const n of ["BouxR6_LegL", "BouxR6_LegR"]) applyPartMat(n, pantsMat);
    for (const n of ["BouxR6_ShoeL", "BouxR6_ShoeR"]) applyPartMat(n, shoeMat);
    for (const n of ["BouxR6_SoleL", "BouxR6_SoleR"]) applyPartMat(n, trimMat);
    // Belt (Group: Mat_Belt + Mat_Gold)
    applyPartMat("BouxR6_Belt", (_o, origKey) => (origKey.includes("gold") ? goldMat : beltMat));

    // Glow cuff / Collar
    const glowSpec = spec.glow_cuff || colors.glow_cuff;
    const glowEnabled = !!glowSpec;
    const glowRgb = Array.isArray(glowSpec)
      ? glowSpec
      : (Array.isArray(colors.glow_cuff) ? colors.glow_cuff : [0.15, 0.98, 0.55]);
    const glowMat = makeMat(glowRgb, 0.28, 0.0, {
      emissive: new THREE.Color(1, 1, 1),
      emissiveIntensity: 2.2,
    });
    setMatSrgb(glowMat.emissive, glowRgb);
    if (glowEnabled) {
      applyPartMat("BouxR6_GlowCuff", glowMat, { castShadow: false });
      applyPartMat("BouxR6_Collar", glowMat, { castShadow: false });
    } else {
      const gc = meshMap.get("BouxR6_GlowCuff");
      if (gc) gc.visible = false;
      applyPartMat("BouxR6_Collar", colors.collar ? makeMat(colors.collar, 0.78, 0.0) : trimMat);
    }

    // Hide lapels for baby (onesie) or when scarf covers neckline (no stray collar corners!)
    const hasScarfSpec = !!spec.scarf;
    if (spec.hide_lapels || hasScarfSpec) {
      for (const lp of ["BouxR6_LapelL", "BouxR6_LapelR"]) {
        const m = meshMap.get(lp);
        if (m) m.visible = false;
      }
    }
    if (hasScarfSpec) {
      const col = meshMap.get("BouxR6_Collar");
      if (col) col.visible = false;
    }

    // Dedicated face material + alpha-composited 4-layer anime face PNG (rimStrength = 0!)
    const faceMesh = meshMap.get("BouxR6_Face");
    const eyeColor = spec.eye_color || "dark";
    const bandage = !!spec.bandage;
    const faceEmit = MOOD_FACE_EMIT[mood] ?? MOOD_FACE_EMIT.day ?? 0.22;
    const defaultFaceTex = await this._loadFaceTex(eyeColor, "neutral", bandage);
    const faceMat = new THREE.MeshStandardMaterial({
      map: defaultFaceTex,
      emissive: new THREE.Color(1, 1, 1),
      emissiveMap: defaultFaceTex,
      emissiveIntensity: faceEmit + 0.05,
      transparent: true,
      alphaTest: 0.01,
      depthWrite: false,
      roughness: 0.74,
      metalness: 0.0,
      envMapIntensity: 0.16,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    if (faceMesh) {
      faceMesh.material = faceMat;
      faceMesh.castShadow = false;
      faceMesh.receiveShadow = false;
      faceMesh.frustumCulled = false;
      faceMesh.renderOrder = 3;
    }

    // Hair (single-mesh OR multi-primitive Group like hair_bun/hair_ponytail) — clearcoat for heroes
    const hairStyle = spec.hair ?? "hair_spiky";
    let hairObj = null;
    if (hairStyle) {
      const hairRgb = colors.hair || [0.22, 0.16, 0.12];
      hairObj = this._cloneLibraryMesh(hairStyle, hairRgb, "hair", tier);
      if (hairObj && bones.Head) {
        hairObj.position.set(0, 0.62, 0); // Head bone (0,4.0,0) -> rest world (0,4.62,0)
        hairObj.quaternion.identity();
        if ((spec.accessories || []).includes("acc_cap")) {
          hairObj.scale.set(1.0, 0.82, 1.0);
        }
        bones.Head.add(hairObj);
      }
    }

    // Optional sculpted ahoge (2-tuft hero cowlick accent at Head y=1.22)
    let ahogeObj = null;
    if (spec.hair_ahoge && bones.Head) {
      ahogeObj = makeAhogeTuf(colors, tier);
      ahogeObj.position.set(0, 1.22, 0.04);
      bones.Head.add(ahogeObj);
    }

    // Wearable accessories (plus first-class acc_visor promoted into characters.mjs)
    const attachedAccs = [];
    let visorObj = null;
    const accList = [...(spec.accessories || [])];
    if (spec.visor && !accList.includes("acc_visor")) accList.push("acc_visor");

    for (const accName of accList) {
      if (accName === "acc_visor") {
        if (bones.Head) {
          visorObj = makeCurvedVisor(tier);
          visorObj.position.set(0, 0.64, 0.60); // Head local [0, 0.64, 0.60]
          bones.Head.add(visorObj);
          attachedAccs.push("acc_visor");
        }
        continue;
      }
      const anchor = ACC_ANCHOR[accName];
      if (!anchor) continue;
      const bone = bones[anchor.bone];
      if (!bone) {
        console.warn(`[CharacterFactory] Missing bone ${anchor.bone} for ${accName}`);
        continue;
      }
      let colHint = null;
      let profile = null;
      if (accName === "acc_mustache" || accName === "acc_beard") {
        colHint = colors.hair || [0.25, 0.17, 0.11];
        profile = "hair";
      } else if (accName === "acc_skirt") {
        colHint = colors.skirt || [0.22, 0.26, 0.48];
        profile = "cloth";
      } else if (accName === "acc_cap") {
        colHint = colors.cap || [0.86, 0.24, 0.20];
        profile = "cloth";
      } else if (accName === "acc_backpack") {
        colHint = colors.backpack || null;
        profile = "cloth";
      } else if (accName === "acc_tie") {
        colHint = colors.tie || null;
        profile = "cloth";
      } else if (accName === "acc_crown") {
        colHint = colors.crown || [0.94, 0.74, 0.20];
        profile = "metal";
      }
      const accObj = this._cloneLibraryMesh(accName, colHint, profile, tier);
      if (!accObj) continue;
      const bonePos = new THREE.Vector3(...BONE_REST_POS[anchor.bone]);
      const targetPos = new THREE.Vector3(...anchor.restWorld);
      const boneRestQuatInv = bone.userData.restQuat.clone().invert();
      const worldOffset = targetPos.clone().sub(bonePos);
      accObj.position.copy(worldOffset.applyQuaternion(boneRestQuatInv));
      accObj.quaternion.copy(boneRestQuatInv);
      accObj.name = `${accName}_${charId}`;
      bone.add(accObj);
      attachedAccs.push(accName);
    }

    // Body & head scale
    const bodyScale = typeof spec.scale === "number" ? spec.scale : (Array.isArray(spec.scale) ? spec.scale[0] : 1.0);
    rig.scale.setScalar(bodyScale);
    const headScale = Number(spec.head_scale ?? 1.0);
    const idleTorsoPitch = Number(spec.idle_torso_pitch ?? 0.0);

    // Never allow frustum culling on any character / hair / accessory mesh
    container.traverse((o) => {
      if (o.isMesh) o.frustumCulled = false;
    });

    // Apply initial rest pose
    applyPoseToBones(bones, { pose: POSE_PRESETS.relaxed, rootZ: 0.0, scaleY: 1.0 }, {
      idleTorsoPitch, headScale, poseName: "relaxed",
    });

    const charObj = {
      id: charId,
      container,
      rig,
      bones,
      meshMap,
      faceMesh,
      faceMat,
      hairObj,
      ahogeObj,
      visorObj,
      hairStyle,
      attachedAccs,
      spec,
      eyeColor,
      bandage,
      headScale,
      idleTorsoPitch,
      bracelets: [],
      scarf: null,
      auraGroup: null,
      eyeGlowGroup: null,
      sockets: null,
      _faceCache: new Map(),
      setFaceExprSync(expr) {
        const tex = this._getFaceTexSync(eyeColor, expr, bandage);
        if (tex && faceMat.map !== tex) {
          faceMat.map = tex;
          faceMat.emissiveMap = tex;
          faceMat.needsUpdate = true;
        }
      },
      _getFaceTexSync: (ec, ex, bd) => this.getFaceTexSync(ec, ex, bd),
      async setFaceExpr(expr) {
        const key = `face:${expr}`;
        let tex = this._faceCache.get(key);
        if (!tex) {
          tex = await this._loadFaceTexPublic(eyeColor, expr, bandage);
          this._faceCache.set(key, tex);
        }
        if (faceMat.map !== tex) {
          faceMat.map = tex;
          faceMat.emissiveMap = tex;
          faceMat.needsUpdate = true;
        }
      },
      _loadFaceTexPublic: (ec, ex, bd) => this._loadFaceTex(ec, ex, bd),
      applyState(state, poseName = null) {
        applyPoseToBones(bones, state, { idleTorsoPitch, headScale, poseName });
      },
    };

    // 1. Standardized bone sockets (must attach before bracelet/scarf!)
    const sockets = attachSocketsToChar(charObj);

    // 2. Sculpted wrist power bracelet + core (spec.bracelet -> wristR_socket / wristL_socket)
    const brSpec = spec.bracelet;
    if (brSpec) {
      let wristMode = "right";
      let braceRgb = null;
      let powerRgb = colors.power || (Array.isArray(glowSpec) ? glowSpec : null) || colors.glow_cuff || [0.20, 0.85, 1.0];
      if (typeof brSpec === "string") {
        wristMode = brSpec;
      } else if (typeof brSpec === "object") {
        wristMode = brSpec.wrist || "right";
        braceRgb = brSpec.color || null;
        powerRgb = brSpec.powerColor || powerRgb;
      }
      const targetSockets = wristMode === "both"
        ? ["wristR_socket", "wristL_socket"]
        : (wristMode === "left" || wristMode === "L" || wristMode === "l")
          ? ["wristL_socket"]
          : ["wristR_socket"];
      for (const sName of targetSockets) {
        const sock = sockets[sName];
        if (!sock) continue;
        const br = makeWristBracelet(powerRgb, rimStrength, 0.98);
        if (braceRgb) {
          setMatSrgb(br.userData.frameMat.color, braceRgb);
        }
        sock.add(br);
        charObj.bracelets.push({
          socketName: sName,
          group: br,
          frameMat: br.userData.frameMat,
          coreMat: br.userData.coreMat,
          bandMat: br.userData.bandMat,
          outerWidth: br.userData.outerWidth,
          bandHeight: br.userData.bandHeight,
          colorRgb: [...powerRgb],
          baseColorRgb: [...powerRgb],
        });
      }
    }

    // 3. Layered neck collar & trailing scarf (spec.scarf -> neck_socket)
    if (spec.scarf && sockets.neck_socket) {
      const scarfRgb = (typeof spec.scarf === "object" && spec.scarf.color)
        || colors.scarf
        || colors.sleeve
        || [0.16, 0.54, 0.88];
      const trimRgb = (typeof spec.scarf === "object" && spec.scarf.trimColor)
        || colors.scarf_trim
        || [0.94, 0.78, 0.26];
      const sc = makeLayeredScarf(scarfRgb, trimRgb, rimStrength);
      sockets.neck_socket.add(sc);
      charObj.scarf = {
        group: sc,
        wrap: sc.userData.wrap,
        tailA: sc.userData.tailA,
        tailB: sc.userData.tailB,
        clothMat: sc.userData.clothMat,
        trimMat: sc.userData.trimMat,
      };
    }

    // 4. Dynamic Power Aura & Emissive Iris Override
    const auraPack = makePowerAuraShells(rimStrength);
    if (bones.Torso) bones.Torso.add(auraPack.torsoShell);
    if (bones.Head) bones.Head.add(auraPack.headShell);
    for (const sh of auraPack.shells) sh.visible = false;
    charObj.auraGroup = { mat: auraPack.mat, shells: auraPack.shells };

    const eyeGlowGroup = makeEyeGlowGroup();
    if (bones.Head) {
      bones.Head.add(eyeGlowGroup);
    }
    charObj.eyeGlowGroup = eyeGlowGroup;

    // 5. v2.5 Character Methods
    charObj.setBraceletPower = function (intensity = 0, colorRgb = null) {
      const raw = Number(intensity || 0);
      const em = raw <= 1.0 ? (0.4 + 2.6 * Math.max(0, raw)) : Math.max(0.4, Math.min(4.0, raw));
      for (const br of charObj.bracelets) {
        if (colorRgb) {
          br.coreMat.emissive.setRGB(1, 1, 1);
          br.bandMat.emissive.setRGB(1, 1, 1);
          setMatSrgb(br.coreMat.emissive, colorRgb);
          setMatSrgb(br.bandMat.emissive, colorRgb);
          br.colorRgb = [...colorRgb];
        }
        br.coreMat.emissiveIntensity = em;
        br.bandMat.emissiveIntensity = Math.min(4.2, em * 1.15);
      }
      return charObj.bracelets.length > 0;
    };

    charObj.updateSecondaryMotion = function (velVec3 = null, frame = 0) {
      if (!charObj.scarf) return;
      const { tailA, tailB } = charObj.scarf;
      let vx = 0, vy = 0, vz = 0;
      if (Array.isArray(velVec3) && velVec3.length >= 3) {
        vx = Number(velVec3[0] || 0);
        vy = Number(velVec3[1] || 0);
        vz = Number(velVec3[2] || 0);
      } else if (velVec3 && typeof velVec3 === "object") {
        vx = Number(velVec3.x || 0);
        vy = Number(velVec3.y || 0);
        vz = Number(velVec3.z || 0);
      }
      const speed = Math.hypot(vx, vz);
      const f = Number(frame || 0);
      const clampA = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

      // Velocity pitch lag + lateral sway + wind flutter
      tailA.rotation.x = clampA(speed * 0.045 - vy * 0.04 + Math.sin(f * 0.22) * 0.14, -0.55, 1.05);
      tailA.rotation.z = clampA(-vx * 0.055 + Math.cos(f * 0.18) * 0.09, -0.62, 0.62);
      tailB.rotation.x = clampA(speed * 0.025 + Math.sin(f * 0.22 - 0.9) * 0.24, -0.45, 0.85);
      tailB.rotation.z = clampA(-vx * 0.035 + Math.cos(f * 0.19 - 0.6) * 0.15, -0.65, 0.65);
    };

    charObj.setEyeGlow = function (enabled = true, rgb = [0.28, 0.82, 1.0], opacityScale = 1.0) {
      const showEyes = !!enabled;
      charObj.eyeGlowGroup.visible = showEyes;
      if (showEyes && charObj.eyeGlowGroup.userData?.mats) {
        const [matL, matR, haloMat] = charObj.eyeGlowGroup.userData.mats;
        const eyeRgb = [Math.min(1, rgb[0] * 0.55 + 0.45), Math.min(1, rgb[1] * 0.75 + 0.25), 1.0];
        // Soft cyan-blue iris glint (NOT blinding white); opacity ~0.55
        matL.color.setRGB(eyeRgb[0] * 1.15, eyeRgb[1] * 1.35, eyeRgb[2] * 1.45, THREE.LinearSRGBColorSpace);
        matR.color.copy(matL.color);
        haloMat.color.setRGB(eyeRgb[0] * 0.85, eyeRgb[1] * 1.05, eyeRgb[2] * 1.25, THREE.LinearSRGBColorSpace);
        matL.opacity = Math.min(0.85, 0.55 * opacityScale);
        matR.opacity = matL.opacity;
        haloMat.opacity = Math.min(0.45, 0.20 * opacityScale);
      }
      return charObj;
    };

    charObj.setPowerAura = function (strength = 0, rgb = [0.30, 0.88, 1.0], { eyeGlow = true } = {}) {
      const s = Math.max(0, Math.min(2.5, Number(strength || 0)));
      const col = Array.isArray(rgb) && rgb.length >= 3 ? rgb : [0.30, 0.88, 1.0];
      const auraMat = charObj.auraGroup?.mat;
      if (auraMat) {
        auraMat.uniforms.uStrength.value = s;
        setMatSrgb(auraMat.uniforms.uColor.value, col);
        for (const sh of charObj.auraGroup.shells) sh.visible = s > 0.02;
      }
      if (eyeGlow !== false) {
        // Eye glints show when strength > 0.02 OR explicitly enabled via eyeGlow: true when eye_glow spec is set
        const showEyes = s > 0.02 ? true : !!eyeGlow;
        charObj.setEyeGlow(showEyes, col, 0.85 + 0.15 * Math.min(1, s));
      } else {
        charObj.setEyeGlow(false);
      }
      return charObj;
    };

    // Apply initial spec attributes: calm daylight has power_aura OFF by default (eye glints only!)
    if (spec.eye_glow || spec.eyeGlow) {
      const eg = spec.eye_glow ?? spec.eyeGlow;
      const egCol = Array.isArray(eg) ? eg : [0.25, 0.82, 1.0];
      const auraStrength = typeof spec.power_aura === "number" ? spec.power_aura : (typeof spec.powerAura === "number" ? spec.powerAura : 0);
      charObj.setPowerAura(auraStrength, egCol, { eyeGlow: true });
    }
    if (typeof spec.bracelet_power === "number") {
      charObj.setBraceletPower(spec.bracelet_power);
    }

    // Expose sockets directly on charObj too for convenience
    charObj.wristR_socket = sockets.wristR_socket;
    charObj.wristL_socket = sockets.wristL_socket;
    charObj.handR_socket = sockets.handR_socket;
    charObj.handL_socket = sockets.handL_socket;
    charObj.chest_carry_socket = sockets.chest_carry_socket;

    return charObj;
  }

  async preloadFaces(requests) {
    for (const req of requests) {
      const safeEye = req.eyeColor || "dark";
      for (const expr of req.exprs || []) {
        if (req.bandage) {
          try {
            await this._loadTex(`/repo-assets/faces/${safeEye}_${expr}_bandage.png`);
          } catch (_) { /* fallback */ }
        }
        try {
          await this._loadTex(`/repo-assets/faces/${safeEye}_${expr}.png`);
        } catch (_) {
          await this._loadTex(`/repo-assets/faces/dark_${expr}.png`);
        }
      }
    }
  }
}
