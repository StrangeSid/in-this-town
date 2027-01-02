// NEON-002 Unified 5-Preset Stylized Lighting Rig & Fresnel Rim Unifier
// Implements NEON_UPGRADE_CONSULT.md §3.1 & frozen API §7.2.
import * as THREE from "three";
import { UNIFIED_SHADER_UNIFORMS } from "./external_assets.mjs";

const SKY_VERT = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(worldPos.xyz - cameraPosition);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform vec3 uHorizon;
  uniform vec3 uMid;
  uniform vec3 uZenith;
  uniform vec3 uGround;
  uniform float uMidPos;
  uniform float uRange;
  varying vec3 vWorldDir;

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = dir.y;
    if (h < 0.0) {
      float g = clamp(-h * 4.0, 0.0, 1.0);
      gl_FragColor = vec4(mix(uHorizon, uGround, g), 1.0);
      return;
    }
    float t = clamp(h / max(0.05, uRange), 0.0, 1.0);
    vec3 col;
    if (t < uMidPos) {
      col = mix(uHorizon, uMid, smoothstep(0.0, uMidPos, t));
    } else {
      col = mix(uMid, uZenith, smoothstep(uMidPos, 1.0, t));
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;

function srgbHexToRgbArray(hex) {
  const c = new THREE.Color(hex);
  c.convertLinearToSRGB();
  return [c.r, c.g, c.b];
}

// Five unified presets (§3.1) using sRGB arrays for sky dome (converted via SRGBColorSpace)
export const MOOD_PRESETS = {
  day_town: {
    horizon: srgbHexToRgbArray("#E4F2FF"),
    mid: srgbHexToRgbArray("#62A4F2"),
    zenith: srgbHexToRgbArray("#1D56B8"),
    ground: srgbHexToRgbArray("#8FA688"),
    midPos: 0.26,
    range: 0.54,
    exposure: 0.94,
    fog: null,
    key: { color: 0xffe0a8, intensity: 2.85, pos: [-24, 38, 28], target: [0, 2.0, 0] },
    rim: { color: 0xffb866, intensity: 1.25, pos: [24, 28, -32], target: [0, 3.0, 0] },
    fill: { color: 0x8fc2ff, intensity: 0.45, pos: [22, 24, 28], target: [0, 3.0, 0] },
    hemi: { sky: 0x8ac4ff, ground: 0xe8ba78, intensity: 0.82 },
    shadowLift: [0.42, 0.56, 0.78],
    bloom: { threshold: 2.10, strength: 0.18, radius: 0.40 },
  },
  dusk_action: {
    horizon: srgbHexToRgbArray("#FF7436"),
    mid: srgbHexToRgbArray("#523574"),
    zenith: srgbHexToRgbArray("#14193D"),
    ground: srgbHexToRgbArray("#2A1D29"),
    midPos: 0.32,
    range: 0.55,
    exposure: 0.96,
    fog: { color: 0x2b1e38, near: 32, far: 115 },
    key: { color: 0xff9e52, intensity: 2.90, pos: [26, 24, -22], target: [0, 2.0, 0] },
    rim: { color: 0x4cc9f0, intensity: 1.95, pos: [-24, 20, -28], target: [0, 3.0, 0] },
    fill: { color: 0x6e7cd6, intensity: 0.62, pos: [-18, 16, 26], target: [0, 3.0, 0] },
    hemi: { sky: 0x6e63b8, ground: 0xd97848, intensity: 0.85 },
    shadowLift: [0.28, 0.36, 0.68],
    bloom: { threshold: 1.95, strength: 0.24, radius: 0.42 },
  },
  hall_warm: {
    horizon: srgbHexToRgbArray("#362820"),
    mid: srgbHexToRgbArray("#2A201A"),
    zenith: srgbHexToRgbArray("#1C1512"),
    ground: srgbHexToRgbArray("#1B1410"),
    midPos: 0.34,
    range: 0.60,
    exposure: 0.92,
    fog: { color: 0x241a14, near: 36, far: 115 },
    key: { color: 0xffd48a, intensity: 2.15, pos: [-18, 30, 22], target: [0, 2.2, 0] },
    rim: { color: 0xffae52, intensity: 1.15, pos: [14, 22, -30], target: [0, 3.0, 0] },
    fill: { color: 0x9fbce8, intensity: 0.52, pos: [22, 20, -18], target: [0, 3.0, 0] },
    hemi: { sky: 0xffe6bc, ground: 0x66452c, intensity: 0.84 },
    shadowLift: [0.52, 0.40, 0.28],
    bloom: { threshold: 2.25, strength: 0.18, radius: 0.40 },
  },
  hall_bullet_time: {
    horizon: srgbHexToRgbArray("#0E2D47"),
    mid: srgbHexToRgbArray("#0A2136"),
    zenith: srgbHexToRgbArray("#061322"),
    ground: srgbHexToRgbArray("#081826"),
    midPos: 0.34,
    range: 0.58,
    exposure: 0.90,
    fog: { color: 0x0b2236, near: 34, far: 110 },
    key: { color: 0x8be2ff, intensity: 1.45, pos: [-16, 28, 22], target: [0, 2.2, 0] },
    rim: { color: 0xff6412, intensity: 2.05, pos: [0, 22, -32], target: [0, 3.0, 0] },
    fill: { color: 0x3ec8ff, intensity: 0.78, pos: [22, 18, 24], target: [0, 3.0, 0] },
    hemi: { sky: 0x46b8f2, ground: 0x16334a, intensity: 0.78 },
    shadowLift: [0.24, 0.54, 0.86],
    bloom: { threshold: 2.35, strength: 0.20, radius: 0.42 },
  },
  arena_night: {
    horizon: srgbHexToRgbArray("#12193A"),
    mid: srgbHexToRgbArray("#0D1330"),
    zenith: srgbHexToRgbArray("#070A1E"),
    ground: srgbHexToRgbArray("#0A0D20"),
    midPos: 0.35,
    range: 0.55,
    exposure: 1.08,
    fog: { color: 0x0a1026, near: 22, far: 88 },
    key: { color: 0x8cb8ff, intensity: 1.95, pos: [-26, 40, -22], target: [0, 1.5, 2] },
    rim: { color: 0x62d4ff, intensity: 2.10, pos: [-16, 26, -30], target: [0, 2.5, 0] },
    fill: { color: 0x90b8ff, intensity: 0.95, pos: [0, 22, 42], target: [0, 2.5, 0] },
    hemi: { sky: 0x5e7ed8, ground: 0x242b4f, intensity: 0.85 },
    shadowLift: [0.24, 0.36, 0.70],
    bloom: { threshold: 1.95, strength: 0.26, radius: 0.44 },
  },
};

export const MOOD_ALIASES = {
  day: "day_town",
  day_town: "day_town",
  indoor: "hall_warm",
  hall_warm: "hall_warm",
  sunset: "dusk_action",
  dusk_action: "dusk_action",
  night: "arena_night",
  arena_night: "arena_night",
  hall_bullet_time: "hall_bullet_time",
};

export function resolveMoodName(mood) {
  const m = String(mood || "day_town").toLowerCase();
  return MOOD_ALIASES[m] || (MOOD_PRESETS[m] ? m : "day_town");
}

const _cA = new THREE.Color();
const _cB = new THREE.Color();
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();

function clamp01(x) {
  return Math.max(0, Math.min(1, x));
}

export class LightingRig {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.group = new THREE.Group();
    this.group.name = "RobuxLightingRig";
    this.scene.add(this.group);

    this.skyUniforms = {
      uHorizon: { value: new THREE.Color(0.894, 0.949, 1.0) },
      uMid:     { value: new THREE.Color(0.384, 0.643, 0.949) },
      uZenith:  { value: new THREE.Color(0.114, 0.337, 0.722) },
      uGround:  { value: new THREE.Color(0.561, 0.651, 0.533) },
      uMidPos:  { value: 0.26 },
      uRange:   { value: 0.54 },
    };
    this.skyMesh = new THREE.Mesh(
      new THREE.SphereGeometry(240, 32, 20),
      new THREE.ShaderMaterial({
        uniforms: this.skyUniforms,
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      })
    );
    this.skyMesh.renderOrder = -100;
    this.skyMesh.frustumCulled = false;
    this.group.add(this.skyMesh);

    // Shared key directional light (shadows on)
    this.keyLight = new THREE.DirectionalLight(0xffe0a8, 2.85);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.bias = -0.00035;
    this.keyLight.shadow.normalBias = 0.028;
    this.keyLight.shadow.radius = 1.4;
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 160;
    this.group.add(this.keyLight);
    this.group.add(this.keyLight.target);

    // Secondary rim directional
    this.rimLight = new THREE.DirectionalLight(0xffb866, 1.25);
    this.group.add(this.rimLight);
    this.group.add(this.rimLight.target);

    // Fill directional
    this.fillLight = new THREE.DirectionalLight(0x8fc2ff, 0.45);
    this.group.add(this.fillLight);
    this.group.add(this.fillLight.target);

    // Hemisphere bounce
    this.hemiLight = new THREE.HemisphereLight(0x8ac4ff, 0xe8ba78, 0.82);
    this.group.add(this.hemiLight);

    // Practical lights container
    this.practicalGroup = new THREE.Group();
    this.practicalGroup.name = "PracticalLights";
    this.group.add(this.practicalGroup);

    this.currentMood = "day_town";
    this.lastBloom = { threshold: 2.10, strength: 0.18, radius: 0.40 };
    this._baseState = null;
    this._speakerFlip = { side: null, strength: 1.0 };
  }

  getBloomParams() {
    return { ...this.lastBloom };
  }

  _clearPracticals() {
    while (this.practicalGroup.children.length) {
      const ch = this.practicalGroup.children.pop();
      this.practicalGroup.remove(ch);
    }
  }

  _applyShadowExtent(opts = {}) {
    const ext = opts.shadowExtent ?? 28;
    const cam = this.keyLight.shadow.camera;
    cam.left = -ext;
    cam.right = ext;
    cam.top = ext;
    cam.bottom = -ext;
    cam.updateProjectionMatrix();
  }

  _syncUnifiedRim(lastState) {
    const rimCol = new THREE.Color(lastState.rimColor);
    UNIFIED_SHADER_UNIFORMS.uRimColor.value.copy(rimCol);
    if (lastState.shadowLift) {
      UNIFIED_SHADER_UNIFORMS.uShadowLift.value.setRGB(
        lastState.shadowLift[0],
        lastState.shadowLift[1],
        lastState.shadowLift[2],
        THREE.LinearSRGBColorSpace
      );
    }
  }

  _applyState(state, opts = {}) {
    const setSkyCol = (target, rgb) => {
      target.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace);
    };
    setSkyCol(this.skyUniforms.uHorizon.value, state.horizon);
    setSkyCol(this.skyUniforms.uMid.value, state.mid);
    setSkyCol(this.skyUniforms.uZenith.value, state.zenith);
    setSkyCol(this.skyUniforms.uGround.value, state.ground);
    this.skyUniforms.uMidPos.value = state.midPos;
    this.skyUniforms.uRange.value = state.range;

    this.renderer.toneMappingExposure = state.exposure;

    if (state.fog) {
      this.scene.fog = new THREE.Fog(state.fog.color, state.fog.near, state.fog.far);
    } else {
      this.scene.fog = null;
    }

    this._applyShadowExtent(opts);

    this.keyLight.color.set(state.keyColor);
    this.keyLight.intensity = state.keyIntensity;
    this.keyLight.position.set(...state.keyPos);
    this.keyLight.target.position.set(...state.keyTarget);

    this.rimLight.color.set(state.rimColor);
    this.rimLight.intensity = state.rimIntensity;
    this.rimLight.position.set(...state.rimPos);
    this.rimLight.target.position.set(...state.rimTarget);

    this.fillLight.color.set(state.fillColor);
    this.fillLight.intensity = state.fillIntensity;
    this.fillLight.position.set(...state.fillPos);
    this.fillLight.target.position.set(...state.fillTarget);

    this.hemiLight.color.set(state.hemiSky);
    this.hemiLight.groundColor.set(state.hemiGround);
    this.hemiLight.intensity = state.hemiIntensity;

    this.lastBloom = {
      threshold: state.bloom.threshold,
      strength: state.bloom.strength,
      radius: state.bloom.radius,
    };

    this._baseState = {
      rimColor: state.rimColor,
      rimIntensity: state.rimIntensity,
      shadowLift: state.shadowLift,
    };
    this._speakerFlip = { side: null, strength: 1.0 };
    this._syncUnifiedRim({
      rimColor: state.rimColor,
      shadowLift: state.shadowLift,
    });
  }

  setup(mood = "day_town", opts = {}) {
    const key = resolveMoodName(mood);
    const p = MOOD_PRESETS[key];
    this.currentMood = key;
    this._clearPracticals();

    const state = {
      horizon: p.horizon,
      mid: p.mid,
      zenith: p.zenith,
      ground: p.ground,
      midPos: p.midPos,
      range: p.range,
      exposure: p.exposure,
      fog: p.fog ? { ...p.fog } : null,
      keyColor: p.key.color,
      keyIntensity: p.key.intensity,
      keyPos: p.key.pos,
      keyTarget: p.key.target,
      rimColor: p.rim.color,
      rimIntensity: p.rim.intensity,
      rimPos: p.rim.pos,
      rimTarget: p.rim.target,
      fillColor: p.fill.color,
      fillIntensity: p.fill.intensity,
      fillPos: p.fill.pos,
      fillTarget: p.fill.target,
      hemiSky: p.hemi.sky,
      hemiGround: p.hemi.ground,
      hemiIntensity: p.hemi.intensity,
      shadowLift: p.shadowLift,
      bloom: { ...p.bloom },
    };
    this._applyState(state, opts);

    // Practical lights per preset
    if (key === "hall_warm" && opts.hallPracticals !== false) {
      const ceil = new THREE.PointLight(0xffd89b, 28, 46, 2.0);
      ceil.position.set(0, 10.6, 3.5);
      this.practicalGroup.add(ceil);

      const winWarm = new THREE.PointLight(0xffc986, 18, 34, 2.0);
      winWarm.position.set(-10, 7.8, -4.0);
      this.practicalGroup.add(winWarm);
    } else if (key === "hall_bullet_time" && opts.hallPracticals !== false) {
      const fireBack = new THREE.PointLight(0xff6b1a, 36, 46, 2.0);
      fireBack.position.set(0, 6.2, -12.0);
      this.practicalGroup.add(fireBack);

      const iceFront = new THREE.PointLight(0x4cc9f0, 22, 38, 2.0);
      iceFront.position.set(-10, 8.0, 6.0);
      this.practicalGroup.add(iceFront);
    } else if (key === "arena_night" && opts.arenaPracticals !== false) {
      const trussSpots = [
        [-16, 18.1, -15.3, 0x9ec8ff, 85],
        [-5,  18.1, -15.3, 0xcce4ff, 110],
        [5,   18.1, -15.3, 0xcce4ff, 110],
        [16,  18.1, -15.3, 0x9ec8ff, 85],
        [-10, 18.1, 19.5,  0x7ab8ff, 75],
        [10,  18.1, 19.5,  0x7ab8ff, 75],
      ];
      for (const [x, y, z, col, inten] of trussSpots) {
        const pl = new THREE.PointLight(col, inten, 48, 2.0);
        pl.position.set(x, y, z);
        this.practicalGroup.add(pl);
      }
      const heroSpot = new THREE.PointLight(0x58b8ff, 32, 24, 2.0);
      heroSpot.position.set(-7.5, 8.5, 6.5);
      this.practicalGroup.add(heroSpot);

      const rivalSpot = new THREE.PointLight(0xff6a62, 26, 24, 2.0);
      rivalSpot.position.set(7.5, 8.5, 6.5);
      this.practicalGroup.add(rivalSpot);
    }

    return this;
  }

  setupMoodBlend(moodA = "hall_warm", moodB = "hall_bullet_time", t = 0.5, opts = {}) {
    const kA = resolveMoodName(moodA);
    const kB = resolveMoodName(moodB);
    const u = clamp01(Number(t || 0));
    const pA = MOOD_PRESETS[kA];
    const pB = MOOD_PRESETS[kB];
    this.currentMood = `${kA}->${kB}@${u.toFixed(2)}`;

    const lerpArr = (a, b) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
    const lerpHex = (a, b) => _cA.set(a).lerp(_cB.set(b), u).getHex();
    const lerpHexFloat = (a, b) => _cA.set(a).lerp(_cB.set(b), u);

    let fog = null;
    if (pA.fog && pB.fog) {
      fog = {
        color: lerpHex(pA.fog.color, pB.fog.color),
        near: pA.fog.near + (pB.fog.near - pA.fog.near) * u,
        far: pA.fog.far + (pB.fog.far - pA.fog.far) * u,
      };
    } else if (pA.fog || pB.fog) {
      const src = pA.fog || pB.fog;
      const horizonHex = _cA.setRGB(
        pA.horizon[0] + (pB.horizon[0] - pA.horizon[0]) * u,
        pA.horizon[1] + (pB.horizon[1] - pA.horizon[1]) * u,
        pA.horizon[2] + (pB.horizon[2] - pA.horizon[2]) * u,
        THREE.SRGBColorSpace
      ).getHex();
      fog = {
        color: lerpHex(horizonHex, src.color),
        near: src.near,
        far: src.far,
      };
    }

    const rimColorF = lerpHexFloat(pA.rim.color, pB.rim.color);
    const shadowLiftF = lerpArr(pA.shadowLift, pB.shadowLift);

    const state = {
      horizon: lerpArr(pA.horizon, pB.horizon),
      mid: lerpArr(pA.mid, pB.mid),
      zenith: lerpArr(pA.zenith, pB.zenith),
      ground: lerpArr(pA.ground, pB.ground),
      midPos: pA.midPos + (pB.midPos - pA.midPos) * u,
      range: pA.range + (pB.range - pA.range) * u,
      exposure: pA.exposure + (pB.exposure - pA.exposure) * u,
      fog,
      keyColor: lerpHex(pA.key.color, pB.key.color),
      keyIntensity: pA.key.intensity + (pB.key.intensity - pA.key.intensity) * u,
      keyPos: lerpArr(pA.key.pos, pB.key.pos),
      keyTarget: lerpArr(pA.key.target, pB.key.target),
      rimColor: rimColorF.getHex(),
      rimIntensity: pA.rim.intensity + (pB.rim.intensity - pA.rim.intensity) * u,
      rimPos: lerpArr(pA.rim.pos, pB.rim.pos),
      rimTarget: lerpArr(pA.rim.target, pB.rim.target),
      fillColor: lerpHex(pA.fill.color, pB.fill.color),
      fillIntensity: pA.fill.intensity + (pB.fill.intensity - pA.fill.intensity) * u,
      fillPos: lerpArr(pA.fill.pos, pB.fill.pos),
      fillTarget: lerpArr(pA.fill.target, pB.fill.target),
      hemiSky: lerpHex(pA.hemi.sky, pB.hemi.sky),
      hemiGround: lerpHex(pA.hemi.ground, pB.hemi.ground),
      hemiIntensity: pA.hemi.intensity + (pB.hemi.intensity - pA.hemi.intensity) * u,
      shadowLift: shadowLiftF,
      bloom: {
        threshold: pA.bloom.threshold + (pB.bloom.threshold - pA.bloom.threshold) * u,
        strength: pA.bloom.strength + (pB.bloom.strength - pA.bloom.strength) * u,
        radius: pA.bloom.radius + (pB.bloom.radius - pA.bloom.radius) * u,
      },
    };

    this._clearPracticals();
    this._applyState(state, opts);

    // Optional dual-temp accent practicals while blending in hall
    if (opts.dualTempPracticals) {
      const warmL = new THREE.PointLight(0xffb04a, 32 * (1 - u * 0.35), 48, 2.0);
      warmL.position.set(-12, 7.0, -2.0);
      this.practicalGroup.add(warmL);

      const cyanL = new THREE.PointLight(0x3ec8ff, 26 * (0.35 + u * 0.65), 46, 2.0);
      cyanL.position.set(11, 7.5, -7.0);
      this.practicalGroup.add(cyanL);
    }

    return this;
  }

  /**
   * N.SEKAI dialogue hue flip trick:
   *  "hero"  -> shifts rim cool cyan/violet
   *  "rival" -> shifts rim crimson/magenta
   *  null/"neutral"/"reset" -> restores base preset rim
   */
  applySpeakerHueFlip(side = "neutral", strength = 1.0) {
    if (!this._baseState) return this;
    const s = String(side || "neutral").toLowerCase();
    const k = Math.max(0, Math.min(1.5, Number(strength ?? 1.0)));

    if (s === "hero") {
      const target = new THREE.Color(0x4cc9f0);
      _cA.set(this._baseState.rimColor).lerp(target, Math.min(1, 0.85 * k));
      this.rimLight.color.copy(_cA);
      this.rimLight.intensity = this._baseState.rimIntensity * (1.0 + 0.18 * k);
      UNIFIED_SHADER_UNIFORMS.uRimColor.value.copy(_cA);
      this._speakerFlip = { side: "hero", strength: k };
    } else if (s === "rival") {
      const target = new THREE.Color(0xff3e6c);
      _cA.set(this._baseState.rimColor).lerp(target, Math.min(1, 0.85 * k));
      this.rimLight.color.copy(_cA);
      this.rimLight.intensity = this._baseState.rimIntensity * (1.0 + 0.18 * k);
      UNIFIED_SHADER_UNIFORMS.uRimColor.value.copy(_cA);
      this._speakerFlip = { side: "rival", strength: k };
    } else {
      this.rimLight.color.set(this._baseState.rimColor);
      this.rimLight.intensity = this._baseState.rimIntensity;
      UNIFIED_SHADER_UNIFORMS.uRimColor.value.set(this._baseState.rimColor);
      this._speakerFlip = { side: null, strength: 1.0 };
    }
    return this;
  }
}
