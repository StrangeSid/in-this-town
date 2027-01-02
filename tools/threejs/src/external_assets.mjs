// NEON-002 CC0-1.0 External GLB Pack Library, Scale Normalization & Material Unifier
// Implements NEON_UPGRADE_CONSULT.md §1.3 & §3.2-§3.3.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

export const GUY_HEIGHT = 5.24; // robux_stud canonical ref (1 stud = 0.3435 m)

// Shared shader uniforms updated automatically by LightingRig (lighting.mjs)
export const UNIFIED_SHADER_UNIFORMS = {
  uRimColor: { value: new THREE.Color(1.0, 0.48, 0.13) }, // linear warm default, overwritten by LightingRig
  uShadowLift: { value: new THREE.Color(0.28, 0.38, 0.55) }, // cool shadow lift color (linear)
};

// Exact 25 verified CC0-1.0 single-file .glb assets (NEON_UPGRADE_CONSULT.md §1.2)
export const CC0_MANIFEST = {
  wall_archedwindow_open: {
    relPath: "kaykit-dungeon/wall_archedwindow_open.gltf.glb",
    url: "https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0/main/addons/kaykit_dungeon_remastered/Assets/gltf/wall_archedwindow_open.gltf.glb",
    bytes: 58028,
    targetH: 12.0,
    pivot: "bottom-center",
    role: "architecture",
  },
  wall_arched: {
    relPath: "kaykit-dungeon/wall_arched.gltf.glb",
    url: "https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0/main/addons/kaykit_dungeon_remastered/Assets/gltf/wall_arched.gltf.glb",
    bytes: 69124,
    targetH: 12.0,
    pivot: "bottom-center",
    role: "architecture",
  },
  wall_doorway: {
    relPath: "kaykit-dungeon/wall_doorway.glb",
    url: "https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0/main/addons/kaykit_dungeon_remastered/Assets/gltf/wall_doorway.glb",
    bytes: 100596,
    targetH: 12.0,
    pivot: "bottom-center",
    role: "architecture",
  },
  pillar_decorated: {
    relPath: "kaykit-dungeon/pillar_decorated.gltf.glb",
    url: "https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0/main/addons/kaykit_dungeon_remastered/Assets/gltf/pillar_decorated.gltf.glb",
    bytes: 62460,
    targetH: 14.8,
    pivot: "bottom-center",
    role: "architecture",
  },
  banner_patternA_red: {
    relPath: "kaykit-dungeon/banner_patternA_red.gltf.glb",
    url: "https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0/main/addons/kaykit_dungeon_remastered/Assets/gltf/banner_patternA_red.gltf.glb",
    bytes: 25164,
    targetH: 7.2,
    pivot: "bottom-center",
    role: "wood_prop",
  },
  torch_lit: {
    relPath: "kaykit-dungeon/torch_lit.gltf.glb",
    url: "https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0/main/addons/kaykit_dungeon_remastered/Assets/gltf/torch_lit.gltf.glb",
    bytes: 31244,
    targetH: 2.8,
    pivot: "bottom-center",
    role: "wood_prop",
  },
  wall_shelves: {
    relPath: "kaykit-dungeon/wall_shelves.gltf.glb",
    url: "https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0/main/addons/kaykit_dungeon_remastered/Assets/gltf/wall_shelves.gltf.glb",
    bytes: 122244,
    targetH: 11.2,
    pivot: "bottom-center",
    role: "wood_prop",
  },
  chair: {
    relPath: "kaykit-dungeon/chair.gltf.glb",
    url: "https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0/main/addons/kaykit_dungeon_remastered/Assets/gltf/chair.gltf.glb",
    bytes: 36252,
    targetH: 3.3,
    pivot: "center",
    role: "wood_prop",
  },
  table_long_tablecloth_decorated_A: {
    relPath: "kaykit-dungeon/table_long_tablecloth_decorated_A.gltf.glb",
    url: "https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0/main/addons/kaykit_dungeon_remastered/Assets/gltf/table_long_tablecloth_decorated_A.gltf.glb",
    bytes: 124064,
    targetH: 2.9,
    pivot: "bottom-center",
    role: "wood_prop",
  },
  floor_tile_large: {
    relPath: "kaykit-dungeon/floor_tile_large.gltf.glb",
    url: "https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0/main/addons/kaykit_dungeon_remastered/Assets/gltf/floor_tile_large.gltf.glb",
    bytes: 28100,
    targetW: 12.0,
    pivot: "bottom-center",
    role: "architecture",
  },
  rubble_large: {
    relPath: "kaykit-dungeon/rubble_large.gltf.glb",
    url: "https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0/main/addons/kaykit_dungeon_remastered/Assets/gltf/rubble_large.gltf.glb",
    bytes: 60196,
    targetH: 2.2,
    pivot: "center",
    role: "architecture",
  },
  "low-poly-game-oak-tree": {
    relPath: "mintdotgg/low-poly-game-oak-tree.glb",
    url: "https://raw.githubusercontent.com/mintdotgg/free-low-poly-models/main/glb/low-poly-game-oak-tree.glb",
    bytes: 10656,
    targetH: 15.0,
    pivot: "bottom-center",
    role: "foliage",
  },
  "low-poly-game-pine-tree": {
    relPath: "mintdotgg/low-poly-game-pine-tree.glb",
    url: "https://raw.githubusercontent.com/mintdotgg/free-low-poly-models/main/glb/low-poly-game-pine-tree.glb",
    bytes: 12488,
    targetH: 16.0,
    pivot: "bottom-center",
    role: "foliage",
  },
  "low-poly-autumn-forest-tree": {
    relPath: "mintdotgg/low-poly-autumn-forest-tree.glb",
    url: "https://raw.githubusercontent.com/mintdotgg/free-low-poly-models/main/glb/low-poly-autumn-forest-tree.glb",
    bytes: 23096,
    targetH: 14.0,
    pivot: "bottom-center",
    role: "foliage",
  },
  "medieval-castle-fortress": {
    relPath: "mintdotgg/medieval-castle-fortress.glb",
    url: "https://raw.githubusercontent.com/mintdotgg/free-low-poly-models/main/glb/medieval-castle-fortress.glb",
    bytes: 459232,
    targetH: 24.5,
    pivot: "bottom-center",
    role: "architecture",
  },
  "medieval-castle-gate": {
    relPath: "mintdotgg/medieval-castle-gate.glb",
    url: "https://raw.githubusercontent.com/mintdotgg/free-low-poly-models/main/glb/medieval-castle-gate.glb",
    bytes: 112616,
    targetH: 15.5,
    pivot: "bottom-center",
    role: "architecture",
  },
  "medieval-fantasy-inn": {
    relPath: "mintdotgg/medieval-fantasy-inn.glb",
    url: "https://raw.githubusercontent.com/mintdotgg/free-low-poly-models/main/glb/medieval-fantasy-inn.glb",
    bytes: 363472,
    targetH: 17.5,
    pivot: "bottom-center",
    role: "architecture",
  },
  "medieval-blacksmith-shop": {
    relPath: "mintdotgg/medieval-blacksmith-shop.glb",
    url: "https://raw.githubusercontent.com/mintdotgg/free-low-poly-models/main/glb/medieval-blacksmith-shop.glb",
    bytes: 518752,
    targetH: 14.5,
    pivot: "bottom-center",
    role: "architecture",
  },
  "medieval-farmstead": {
    relPath: "mintdotgg/medieval-farmstead.glb",
    url: "https://raw.githubusercontent.com/mintdotgg/free-low-poly-models/main/glb/medieval-farmstead.glb",
    bytes: 179364,
    targetH: 13.2,
    pivot: "bottom-center",
    role: "architecture",
  },
  "fantasy-town-center": {
    relPath: "mintdotgg/fantasy-town-center.glb",
    url: "https://raw.githubusercontent.com/mintdotgg/free-low-poly-models/main/glb/fantasy-town-center.glb",
    bytes: 188108,
    targetH: 12.5,
    pivot: "bottom-center",
    role: "architecture",
  },
  "low-poly-pug-dog": {
    relPath: "mintdotgg/low-poly-pug-dog.glb",
    url: "https://raw.githubusercontent.com/mintdotgg/free-low-poly-models/main/glb/low-poly-pug-dog.glb",
    bytes: 39132,
    targetH: 1.75,
    pivot: "bottom-center",
    role: "wood_prop",
  },
  "building-small-a": {
    relPath: "kenney-city/building-small-a.glb",
    url: "https://raw.githubusercontent.com/KenneyNL/Starter-Kit-City-Builder/main/models/building-small-a.glb",
    bytes: 39660,
    targetH: 13.5,
    pivot: "bottom-center",
    role: "architecture",
  },
  "building-small-b": {
    relPath: "kenney-city/building-small-b.glb",
    url: "https://raw.githubusercontent.com/KenneyNL/Starter-Kit-City-Builder/main/models/building-small-b.glb",
    bytes: 49764,
    targetH: 15.0,
    pivot: "bottom-center",
    role: "architecture",
  },
  "pavement-fountain": {
    relPath: "kenney-city/pavement-fountain.glb",
    url: "https://raw.githubusercontent.com/KenneyNL/Starter-Kit-City-Builder/main/models/pavement-fountain.glb",
    bytes: 14076,
    targetH: 5.5,
    pivot: "bottom-center",
    role: "architecture",
  },
  "road-straight-lightposts": {
    relPath: "kenney-city/road-straight-lightposts.glb",
    url: "https://raw.githubusercontent.com/KenneyNL/Starter-Kit-City-Builder/main/models/road-straight-lightposts.glb",
    bytes: 18216,
    targetH: 13.0,
    pivot: "bottom-center",
    role: "architecture",
  },
};

// Friendly aliases for QS_TJS_V2 and episode scene builders
export const CC0_ALIASES = {
  env_tree_oak: "low-poly-game-oak-tree",
  env_tree_pine: "low-poly-game-pine-tree",
  env_tree_autumn: "low-poly-autumn-forest-tree",
  env_tree_autumn_forest: "low-poly-autumn-forest-tree",
  env_castle: "medieval-castle-fortress",
  env_castle_fortress: "medieval-castle-fortress",
  env_castle_gate: "medieval-castle-gate",
  env_house_two_story: "medieval-fantasy-inn",
  env_inn: "medieval-fantasy-inn",
  env_shopfront: "medieval-blacksmith-shop",
  env_blacksmith: "medieval-blacksmith-shop",
  env_house_small: "medieval-farmstead",
  env_farmstead: "medieval-farmstead",
  env_town_center: "fantasy-town-center",
  env_pug: "low-poly-pug-dog",
  env_fountain: "pavement-fountain",
  env_streetlights: "road-straight-lightposts",
  kaykit_wall_archedwindow_open: "wall_archedwindow_open",
  kaykit_wall_arched: "wall_arched",
  kaykit_wall_doorway: "wall_doorway",
  kaykit_pillar_decorated: "pillar_decorated",
  kaykit_banner_patternA_red: "banner_patternA_red",
  kaykit_torch_lit: "torch_lit",
  kaykit_wall_shelves: "wall_shelves",
  kaykit_chair: "chair",
  kaykit_table_long_tablecloth_decorated_A: "table_long_tablecloth_decorated_A",
  kaykit_floor_tile_large: "floor_tile_large",
  kaykit_rubble_large: "rubble_large",
};

const _WHITE = new THREE.Color(1, 1, 1);
const _HSL = { h: 0, s: 0, l: 0 };

function clampNum(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

// §1.3 Deterministic Auto-Normalization Rule
export function normalizeGlbToTarget(
  root,
  { targetH = null, targetW = null, pivot = "bottom-center", castShadow = true, receiveShadow = true } = {}
) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());

  let s = 1.0;
  if (targetH != null && Number.isFinite(targetH) && targetH > 0) {
    s = targetH / Math.max(1e-4, size.y);
  } else if (targetW != null && Number.isFinite(targetW) && targetW > 0) {
    s = targetW / Math.max(1e-4, Math.max(size.x, size.z));
  }

  const wrapper = new THREE.Group();
  wrapper.name = root.name ? `Norm_${root.name}` : "Norm_GLB";
  const scaler = new THREE.Group();
  scaler.name = "Norm_ScalePivot";
  scaler.scale.setScalar(s);
  if (pivot === "center") {
    scaler.position.set(-center.x * s, -center.y * s, -center.z * s);
  } else {
    scaler.position.set(-center.x * s, -box.min.y * s, -center.z * s);
  }
  scaler.add(root);
  wrapper.add(scaler);

  wrapper.userData.normalizedScale = s;
  wrapper.userData.nativeSize = size.toArray();
  wrapper.userData.nativeCenter = center.toArray();
  wrapper.userData.targetH = targetH ?? null;
  wrapper.userData.targetW = targetW ?? null;
  wrapper.userData.pivotMode = pivot;

  wrapper.traverse((o) => {
    o.frustumCulled = false;
    if (o.isMesh) {
      o.castShadow = castShadow;
      o.receiveShadow = receiveShadow;
    }
  });
  return wrapper;
}

// §3.3 Dual-Temperature Stylized Rim Injection (onBeforeCompile, shared cache key)
export function injectStylizedRim(mat, { rimStrength = 0.12, shadowLift = 0.10 } = {}) {
  if (!mat || !mat.isMeshStandardMaterial || mat.userData?._rimInjected) return mat;
  mat.userData = mat.userData || {};
  mat.userData._rimInjected = true;
  const totalRim = Math.max(0, rimStrength);
  const totalLift = Math.max(0, shadowLift);

  const prevOnBeforeCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    if (typeof prevOnBeforeCompile === "function" && prevOnBeforeCompile !== THREE.Material.prototype.onBeforeCompile) {
      prevOnBeforeCompile(shader, renderer);
    }
    shader.uniforms.uRimColor = UNIFIED_SHADER_UNIFORMS.uRimColor;
    shader.uniforms.uShadowLift = UNIFIED_SHADER_UNIFORMS.uShadowLift;
    shader.uniforms.uRimStrength = { value: totalRim };
    shader.uniforms.uShadowLiftAmount = { value: totalLift };

    const header = /* glsl */ `
      uniform vec3 uRimColor;
      uniform vec3 uShadowLift;
      uniform float uRimStrength;
      uniform float uShadowLiftAmount;
    `;
    shader.fragmentShader = header + shader.fragmentShader;

    const rimChunk = /* glsl */ `
      {
        vec3 rimN = normalize(normal);
        vec3 rimV = normalize(vViewPosition);
        float ndv = clamp(dot(rimN, rimV), 0.0, 1.0);
        float fres = pow(1.0 - ndv, 3.0);
        float shadowMask = 0.45 + 0.55 * (1.0 - ndv);
        outgoingLight += uRimColor * (fres * uRimStrength) + uShadowLift * (uShadowLiftAmount * shadowMask);
      }
      #include <opaque_fragment>
    `;
    if (shader.fragmentShader.includes("#include <opaque_fragment>")) {
      shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", rimChunk);
    }
  };
  mat.customProgramCacheKey = () => `robux_stylized_rim_v1_${totalRim > 0 ? "on" : "off"}`;
  return mat;
}

function clampLuminanceLinear(color) {
  const luma = 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
  if (luma < 0.14) {
    const t = (0.14 - luma) / Math.max(1e-4, 1.0 - luma);
    color.lerp(_WHITE, clampNum(t, 0, 1));
  } else if (luma > 0.78) {
    color.multiplyScalar(0.78 / luma);
  }
}

// §3.2 Cross-Pack Material Unifier
export function unifyPackMaterial(mat, role = "architecture") {
  if (!mat || !mat.isMeshStandardMaterial) return mat;
  mat.userData = mat.userData || {};

  // Save pre-unify state once to avoid compounding color transforms
  if (!mat.userData._preUnifyColor) {
    mat.userData._preUnifyColor = mat.color ? mat.color.clone() : new THREE.Color(1, 1, 1);
    mat.userData._preUnifyEmissive = mat.emissive ? mat.emissive.clone() : new THREE.Color(0, 0, 0);
  }

  const mName = String(mat.name || "").toLowerCase();

  let effRole = String(role || "architecture");
  // Detect emissive window/flame material parts (e.g. mintdotgg 'Windows') or metal trim names
  if (/window|flame|lantern|glow/i.test(mName) && !/wall_archedwindow_open/i.test(mName)) {
    effRole = "emissive_window";
  } else if (effRole !== "emissive_window" && /gold|iron|metal|brass|sword|shield/i.test(mName)) {
    effRole = "metal_trim";
  }

  if (effRole === "emissive_window") {
    mat.emissive = mat.emissive || new THREE.Color();
    mat.emissive.set("#FFB84D");
    mat.emissiveIntensity = 1.35;
    mat.roughness = clampNum(mat.roughness ?? 0.55, 0.45, 0.75);
    mat.metalness = 0.0;
    mat.envMapIntensity = 0.24;
    if (mat.color) {
      mat.color.copy(mat.userData._preUnifyColor);
      // Keep window base slightly warm-dark so emission carries the color
      mat.color.multiplyScalar(0.35);
    }
    mat.userData._unifiedRole = effRole;
    injectStylizedRim(mat, { rimStrength: 0.05, shadowLift: 0.04 });
    return mat;
  }

  // Restore original color before applying band tuning
  if (mat.color) mat.color.copy(mat.userData._preUnifyColor);

  if (effRole === "foliage") {
    mat.roughness = 0.86;
    mat.metalness = 0.0;
    mat.envMapIntensity = 0.22;
    if (mat.color) {
      // Lush stylized multi-tone greens (#3E8E4B, #56AE52, #2D6E3D) + warm bark & autumn accent
      // (mintdotgg glTF linear factors otherwise read as washed-out cyan/beige under day_town sun)
      let hex = "#4CA852";
      if (/wood|bark|trunk|stem/i.test(mName)) {
        hex = /dark/i.test(mName) ? "#543622" : (/birch/i.test(mName) ? "#8F6D4E" : "#6B4428");
      } else if (/fall|autumn/i.test(mName)) {
        hex = "#E3922C";
      } else if (/dark|pine/i.test(mName)) {
        hex = "#2D6E3D";
      } else if (/default/i.test(mName) || /green|oak/i.test(mName)) {
        hex = "#4CA852";
      } else {
        hex = "#3E8E4B";
      }
      mat.color.set(hex);
    }
    mat.userData._unifiedRole = effRole;
    injectStylizedRim(mat, { rimStrength: 0.12, shadowLift: 0.08 });
    return mat;
  } else if (effRole === "wood_prop") {
    mat.roughness = 0.70;
    mat.metalness = 0.0;
    mat.envMapIntensity = 0.26;
  } else if (effRole === "metal_trim") {
    mat.roughness = 0.28;
    mat.metalness = 0.84;
    mat.envMapIntensity = 0.45;
    mat.userData._unifiedRole = effRole;
    injectStylizedRim(mat, { rimStrength: 0.12, shadowLift: 0.08 });
    return mat;
  } else {
    // architecture default
    mat.roughness = clampNum(mat.roughness ?? 0.84, 0.78, 0.90);
    mat.metalness = Math.min(mat.metalness ?? 0, 0.08);
    mat.envMapIntensity = 0.24;
  }

  // 60 / 30 / 10 Saturation & Value Discipline for non-emissive architecture / foliage / wood_prop
  if (mat.color) {
    mat.color.getHSL(_HSL, THREE.SRGBColorSpace);
    const newS = clampNum(_HSL.s * 0.88, 0, 1); // shift HSL saturation by -12%
    mat.color.setHSL(_HSL.h, newS, clampNum(_HSL.l, 0, 1), THREE.SRGBColorSpace);
    clampLuminanceLinear(mat.color); // clamp linear luminance to [0.14, 0.78] (sRGB ~[0.40, 0.89])
  }

  mat.userData._unifiedRole = effRole;
  injectStylizedRim(mat, { rimStrength: 0.12, shadowLift: 0.10 });
  return mat;
}

function cloneObjectWithMaterials(src, { roleOverride = null, castShadow = true, receiveShadow = true } = {}) {
  if (src.isMesh) {
    const cloneMat = (m) => {
      if (!m) return m;
      if (m.isMeshStandardMaterial) {
        const c = m.clone();
        c.userData = { ...(m.userData || {}) };
        if (m.userData?._preUnifyColor) c.userData._preUnifyColor = m.userData._preUnifyColor.clone();
        if (m.userData?._preUnifyEmissive) c.userData._preUnifyEmissive = m.userData._preUnifyEmissive.clone();
        if (roleOverride && roleOverride !== m.userData?._unifiedRole) {
          unifyPackMaterial(c, roleOverride);
        }
        return c;
      }
      return m.clone();
    };
    const mats = Array.isArray(src.material) ? src.material.map(cloneMat) : cloneMat(src.material);
    const mesh = new THREE.Mesh(src.geometry, mats);
    mesh.name = src.name;
    mesh.position.copy(src.position);
    mesh.quaternion.copy(src.quaternion);
    mesh.scale.copy(src.scale);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    mesh.frustumCulled = false;
    mesh.userData = { ...(src.userData || {}) };
    return mesh;
  }
  const g = new THREE.Group();
  g.name = src.name;
  g.position.copy(src.position);
  g.quaternion.copy(src.quaternion);
  g.scale.copy(src.scale);
  g.userData = { ...(src.userData || {}) };
  for (const ch of src.children) {
    g.add(cloneObjectWithMaterials(ch, { roleOverride, castShadow, receiveShadow }));
  }
  return g;
}

export class CC0AssetLibrary {
  constructor(baseUrl = "/external-packs") {
    this.baseUrl = String(baseUrl || "/external-packs").replace(/\/+$/, "");
    this.loader = new GLTFLoader();
    this.templates = new Map(); // canonical key -> { entry, root }
    this.entries = new Map(); // canonical key -> entry
    this._aliasLookup = new Map();

    for (const [key, entry] of Object.entries(CC0_MANIFEST)) {
      const fullEntry = { key, ...entry };
      this.entries.set(key, fullEntry);
      this._aliasLookup.set(key, key);
      this._aliasLookup.set(entry.relPath, key);
      this._aliasLookup.set(entry.relPath.split("/").pop(), key);
      const base = entry.relPath.split("/").pop().replace(/\.gltf\.glb$|\.glb$/i, "");
      this._aliasLookup.set(base, key);
    }
    for (const [alias, target] of Object.entries(CC0_ALIASES)) {
      if (this.entries.has(target)) {
        this._aliasLookup.set(alias, target);
      }
    }
  }

  resolveKey(key) {
    if (!key) return null;
    if (this.entries.has(key)) return key;
    if (this._aliasLookup.has(key)) return this._aliasLookup.get(key);
    const s = String(key).replace(/^.*[/\\]/, "").replace(/\.gltf\.glb$|\.glb$/i, "");
    if (this.entries.has(s)) return s;
    if (this._aliasLookup.has(s)) return this._aliasLookup.get(s);
    return null;
  }

  has(key) {
    const k = this.resolveKey(key);
    return !!(k && this.templates.has(k));
  }

  getLoadedKeys() {
    return [...this.templates.keys()];
  }

  async loadKeys(keys = []) {
    const rawList = keys && keys.length ? keys : Object.keys(CC0_MANIFEST);
    const canonicalKeys = [];
    for (const k of rawList) {
      const rk = this.resolveKey(k);
      if (rk) canonicalKeys.push(rk);
    }
    const uniqueKeys = [...new Set(canonicalKeys)];
    await Promise.all(
      uniqueKeys.map(async (k) => {
        if (this.templates.has(k)) return;
        const entry = this.entries.get(k);
        const url = `${this.baseUrl}/${entry.relPath}`;
        const gltf = await this.loader.loadAsync(url);
        const root = normalizeGlbToTarget(gltf.scene, {
          targetH: entry.targetH ?? null,
          targetW: entry.targetW ?? null,
          pivot: entry.pivot || "bottom-center",
          castShadow: true,
          receiveShadow: true,
        });
        root.name = `CC0_${k}`;
        root.traverse((o) => {
          if (o.isMesh) {
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            for (const m of mats) {
              unifyPackMaterial(m, entry.role || "architecture");
            }
          }
        });
        this.templates.set(k, { entry, root });
      })
    );
    return this;
  }

  clone(key, { scale = 1, role = null, castShadow = true, receiveShadow = true } = {}) {
    const k = this.resolveKey(key);
    if (!k) return null;
    const tpl = this.templates.get(k);
    if (!tpl) return null;
    const cloned = cloneObjectWithMaterials(tpl.root, {
      roleOverride: role,
      castShadow,
      receiveShadow,
    });
    if (typeof scale === "number") {
      cloned.scale.multiplyScalar(scale);
    } else if (Array.isArray(scale) && scale.length >= 3) {
      cloned.scale.multiply(new THREE.Vector3(Number(scale[0]), Number(scale[1]), Number(scale[2])));
    }
    return cloned;
  }
}
