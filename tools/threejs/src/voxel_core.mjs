// Clean Retro Voxel Core — In This Town: Retro Voxel 24
// Provides: 24-color locked palette + audit, sparse VoxelGrid, AO-aware greedy mesher
// with cool-indigo 0..3 corner AO + Mikola diagonal flip, micro-bevel AO material,
// HDR emissive material, bevel box geometry for InstancedMesh, and dusk sky dome.

import * as THREE from "three";

// ============================================================================
// 1. LOCKED PALETTE — "In This Town: Retro Voxel 24" (22 matte + 2 HDR emissive)
// ============================================================================
export const PALETTE_HEX = [
  // Cool Indigo -> Warm Cream (Sky/Stone/Plinth · 8)
  "#121322", // 0  DEEP_INDIGO
  "#1c1f36", // 1  INDIGO_DARK
  "#2a3152", // 2  INDIGO_MID
  "#3f4c6e", // 3  SLATE_BLUE
  "#60728c", // 4  BLUE_GRAY
  "#93a7b8", // 5  COOL_GRAY
  "#d4dce0", // 6  LIGHT_MIST
  "#f4efe4", // 7  WARM_CREAM

  // Terracotta / Brick / Dusk Sunlight (Hero & Storefront · 6)
  "#351f2e", // 8  DARK_PLUM
  "#613138", // 9  DARK_BRICK
  "#9e4a3b", // 10 TERRACOTTA
  "#cf6f42", // 11 SUNSET_ORANGE
  "#eea052", // 12 WARM_AMBER
  "#f7cf7d", // 13 GOLDEN_CREAM

  // Teal Water / Curb / Foliage (5)
  "#1a3038", // 14 DEEP_TEAL
  "#254c4a", // 15 TEAL
  "#3c7058", // 16 FOREST_GREEN
  "#6f9e5e", // 17 LEAF_GREEN
  "#a9c46c", // 18 SUN_LIME

  // Alley / Awning / Secondary Accent (3)
  "#6f396e", // 19 PLUM
  "#b5477f", // 20 BERRY_MAGENTA
  "#f06c85", // 21 CORAL_PINK

  // HDR Emissive Accents Only (>1.0 Bloom Trigger · 2)
  "#38e4f0", // 22 HDR_CYAN
  "#fff4b8", // 23 HDR_WARM
];

export const PALETTE_NAMES = [
  "DEEP_INDIGO",
  "INDIGO_DARK",
  "INDIGO_MID",
  "SLATE_BLUE",
  "BLUE_GRAY",
  "COOL_GRAY",
  "LIGHT_MIST",
  "WARM_CREAM",
  "DARK_PLUM",
  "DARK_BRICK",
  "TERRACOTTA",
  "SUNSET_ORANGE",
  "WARM_AMBER",
  "GOLDEN_CREAM",
  "DEEP_TEAL",
  "TEAL",
  "FOREST_GREEN",
  "LEAF_GREEN",
  "SUN_LIME",
  "PLUM",
  "BERRY_MAGENTA",
  "CORAL_PINK",
  "HDR_CYAN",
  "HDR_WARM",
];

export const C = Object.freeze({
  DEEP_INDIGO: 0,
  INDIGO_DARK: 1,
  INDIGO_MID: 2,
  SLATE_BLUE: 3,
  BLUE_GRAY: 4,
  COOL_GRAY: 5,
  LIGHT_MIST: 6,
  WARM_CREAM: 7,
  DARK_PLUM: 8,
  DARK_BRICK: 9,
  TERRACOTTA: 10,
  SUNSET_ORANGE: 11,
  WARM_AMBER: 12,
  GOLDEN_CREAM: 13,
  DEEP_TEAL: 14,
  TEAL: 15,
  FOREST_GREEN: 16,
  LEAF_GREEN: 17,
  SUN_LIME: 18,
  PLUM: 19,
  BERRY_MAGENTA: 20,
  CORAL_PINK: 21,
  HDR_CYAN: 22,
  HDR_WARM: 23,
});

export const HDR_EMISSIVE_IDS = new Set([C.HDR_CYAN, C.HDR_WARM]);
export const VOXEL_SCALE = 0.25;

// Precompute linear RGB floats for every palette index
export const PALETTE_LINEAR = PALETTE_HEX.map((hex) => {
  const col = new THREE.Color(hex);
  return [col.r, col.g, col.b];
});

export class PaletteTracker {
  constructor() {
    this.matteIds = new Set();
    this.emissiveIds = new Set();
  }

  trackMatte(id) {
    if (!Number.isInteger(id) || id < 0 || id >= PALETTE_HEX.length) {
      throw new Error(`Palette violation: invalid matte palette id ${id}`);
    }
    this.matteIds.add(id);
  }

  trackEmissive(id) {
    if (!HDR_EMISSIVE_IDS.has(id)) {
      throw new Error(`Palette violation: non-HDR id ${id} used in emissive layer`);
    }
    this.emissiveIds.add(id);
  }

  audit() {
    const union = new Set([...this.matteIds, ...this.emissiveIds]);
    if (union.size > 24) {
      throw new Error(`Palette violation: ${union.size} unique colors exceeds 24`);
    }
    const usedHexes = [...union]
      .sort((a, b) => a - b)
      .map((id) => PALETTE_HEX[id]);
    if (new Set(usedHexes.map((h) => h.toLowerCase())).size > 24) {
      throw new Error("Palette violation: duplicate hexes > 24");
    }
    return {
      paletteCeiling: 24,
      totalUniqueUsed: union.size,
      matteUsedCount: this.matteIds.size,
      emissiveUsedCount: this.emissiveIds.size,
      matteUsedIds: [...this.matteIds].sort((a, b) => a - b),
      emissiveUsedIds: [...this.emissiveIds].sort((a, b) => a - b),
      emissiveHdrFactor: { cyan: 2.4, warm: 2.2 },
      usedHexes,
    };
  }
}

// ============================================================================
// 2. SPARSE VOXEL GRID
// ============================================================================
export class VoxelGrid {
  constructor() {
    this.cells = new Map();
  }

  static key(x, y, z) {
    return ((x + 512) << 20) | ((y + 512) << 10) | (z + 512);
  }

  set(x, y, z, pal) {
    this.cells.set(VoxelGrid.key(x, y, z), pal);
    return this;
  }

  clear(x, y, z) {
    this.cells.delete(VoxelGrid.key(x, y, z));
    return this;
  }

  get(x, y, z) {
    return this.cells.get(VoxelGrid.key(x, y, z));
  }

  has(x, y, z) {
    return this.cells.has(VoxelGrid.key(x, y, z));
  }

  fillBox(x0, y0, z0, x1, y1, z1, pal) {
    const ax = Math.min(x0, x1), bx = Math.max(x0, x1);
    const ay = Math.min(y0, y1), by = Math.max(y0, y1);
    const az = Math.min(z0, z1), bz = Math.max(z0, z1);
    for (let y = ay; y <= by; y++) {
      for (let x = ax; x <= bx; x++) {
        for (let z = az; z <= bz; z++) {
          this.cells.set(VoxelGrid.key(x, y, z), pal);
        }
      }
    }
    return this;
  }

  clearBox(x0, y0, z0, x1, y1, z1) {
    const ax = Math.min(x0, x1), bx = Math.max(x0, x1);
    const ay = Math.min(y0, y1), by = Math.max(y0, y1);
    const az = Math.min(z0, z1), bz = Math.max(z0, z1);
    for (let y = ay; y <= by; y++) {
      for (let x = ax; x <= bx; x++) {
        for (let z = az; z <= bz; z++) {
          this.cells.delete(VoxelGrid.key(x, y, z));
        }
      }
    }
    return this;
  }

  fillIfEmpty(x, y, z, pal) {
    const k = VoxelGrid.key(x, y, z);
    if (!this.cells.has(k)) this.cells.set(k, pal);
    return this;
  }

  computeBounds() {
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (const k of this.cells.keys()) {
      const z = (k & 1023) - 512;
      const y = ((k >> 10) & 1023) - 512;
      const x = ((k >> 20) & 1023) - 512;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    return { minX, minY, minZ, maxX, maxY, maxZ };
  }

  get voxelCount() {
    return this.cells.size;
  }
}

// ============================================================================
// 3. AO-AWARE GREEDY MESHER (Classic 0..3 Corner AO + Diagonal Flip)
// ============================================================================
// Canonical corner AO formula:
//   if (side1 && side2) return 0;
//   else return 3 - (side1 + side2 + corner);
function computeVertexAO(s1, s2, c) {
  if (s1 && s2) return 0;
  return 3 - (s1 + s2 + c);
}

const FACE_DIRS = [
  // +X: U=+Y, V=+Z  (U x V = +X)
  { n: [1, 0, 0], u: [0, 1, 0], v: [0, 0, 1], map: (s, u, v) => [s, u, v] },
  // -X: U=+Z, V=+Y  (U x V = -X)
  { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0], map: (s, u, v) => [s, v, u] },
  // +Y: U=+Z, V=+X  (U x V = +Y)
  { n: [0, 1, 0], u: [0, 0, 1], v: [1, 0, 0], map: (s, u, v) => [v, s, u] },
  // -Y: U=+X, V=+Z  (U x V = -Y)
  { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1], map: (s, u, v) => [u, s, v] },
  // +Z: U=+X, V=+Y  (U x V = +Z)
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], map: (s, u, v) => [u, v, s] },
  // -Z: U=+Y, V=+X  (U x V = -Z)
  { n: [0, 0, -1], u: [0, 1, 0], v: [1, 0, 0], map: (s, u, v) => [v, u, s] },
];

export function buildGreedyGeometry(grid, options = {}) {
  const scale = options.scale ?? VOXEL_SCALE;
  const paletteLinear = options.paletteLinear ?? PALETTE_LINEAR;
  const tracker = options.tracker ?? null;
  const offset = options.offset ?? [0, 0, 0];
  const ox = offset[0], oy = offset[1], oz = offset[2];

  const positions = [];
  const normals = [];
  const colors = [];
  const aos = [];
  const localUvs = [];
  const faceSizes = [];
  const indices = [];

  let mergedQuads = 0;
  let rawExposedFaces = 0;
  let flippedDiagonals = 0;

  const usedIds = new Set();

  if (grid.voxelCount > 0) {
    const bounds = grid.computeBounds();
    const { minX, minY, minZ, maxX, maxY, maxZ } = bounds;

    for (let d = 0; d < 6; d++) {
      const dir = FACE_DIRS[d];
      const [nx, ny, nz] = dir.n;
      const [ux, uy, uz] = dir.u;
      const [vx, vy, vz] = dir.v;

      // Determine slice axis & tangent ranges
      const isX = nx !== 0;
      const isY = ny !== 0;
      const sMin = isX ? minX : isY ? minY : minZ;
      const sMax = isX ? maxX : isY ? maxY : maxZ;
      // For each dir, map min/max accurately:
      // +X: s=x, u=y, v=z
      // -X: s=x, u=z, v=y
      // +Y: s=y, u=z, v=x
      // -Y: s=y, u=x, v=z
      // +Z: s=z, u=x, v=y
      // -Z: s=z, u=y, v=x
      let uLo, uHi, vLo, vHi;
      if (d === 0) { uLo = minY; uHi = maxY; vLo = minZ; vHi = maxZ; }
      else if (d === 1) { uLo = minZ; uHi = maxZ; vLo = minY; vHi = maxY; }
      else if (d === 2) { uLo = minZ; uHi = maxZ; vLo = minX; vHi = maxX; }
      else if (d === 3) { uLo = minX; uHi = maxX; vLo = minZ; vHi = maxZ; }
      else if (d === 4) { uLo = minX; uHi = maxX; vLo = minY; vHi = maxY; }
      else { uLo = minY; uHi = maxY; vLo = minX; vHi = maxX; }

      const W = uHi - uLo + 1;
      const H = vHi - vLo + 1;
      if (W <= 0 || H <= 0) continue;

      for (let s = sMin; s <= sMax; s++) {
        // Build slice signatures
        const slice = new Array(W * H);
        let hasAny = false;

        for (let iv = 0; iv < H; iv++) {
          const vCoord = vLo + iv;
          for (let iu = 0; iu < W; iu++) {
            const uCoord = uLo + iu;
            const [x, y, z] = dir.map(s, uCoord, vCoord);
            const pal = grid.get(x, y, z);
            if (pal === undefined) continue;

            // Adjacent cell in front of face
            const qx = x + nx, qy = y + ny, qz = z + nz;
            if (grid.has(qx, qy, qz)) continue; // interior face culled

            rawExposedFaces++;

            // Compute 4 corner AO values:
            // c0=(0,0): du=-1, dv=-1
            // c1=(1,0): du=+1, dv=-1
            // c2=(1,1): du=+1, dv=+1
            // c3=(0,1): du=-1, dv=+1
            const sU0 = grid.has(qx - ux, qy - uy, qz - uz) ? 1 : 0;
            const sU1 = grid.has(qx + ux, qy + uy, qz + uz) ? 1 : 0;
            const sV0 = grid.has(qx - vx, qy - vy, qz - vz) ? 1 : 0;
            const sV1 = grid.has(qx + vx, qy + vy, qz + vz) ? 1 : 0;

            const c00 = grid.has(qx - ux - vx, qy - uy - vy, qz - uz - vz) ? 1 : 0;
            const c10 = grid.has(qx + ux - vx, qy + uy - vy, qz + uz - vz) ? 1 : 0;
            const c11 = grid.has(qx + ux + vx, qy + uy + vy, qz + uz + vz) ? 1 : 0;
            const c01 = grid.has(qx - ux + vx, qy - uy + vy, qz - uz + vz) ? 1 : 0;

            const ao0 = computeVertexAO(sU0, sV0, c00);
            const ao1 = computeVertexAO(sU1, sV0, c10);
            const ao2 = computeVertexAO(sU1, sV1, c11);
            const ao3 = computeVertexAO(sU0, sV1, c01);

            // Pack signature as small integer: pal(5b) + 4*ao(2b each) = 13 bits
            const sig = pal | (ao0 << 6) | (ao1 << 8) | (ao2 << 10) | (ao3 << 12);
            slice[iv * W + iu] = sig;
            hasAny = true;
          }
        }

        if (!hasAny) continue;

        const visited = new Uint8Array(W * H);

        // Map (s, u, v) -> 3D plane origin by calling dir.map(s, u, v) and shifting along +N if positive
        const nOffX = nx > 0 ? 1 : 0;
        const nOffY = ny > 0 ? 1 : 0;
        const nOffZ = nz > 0 ? 1 : 0;

        for (let iv = 0; iv < H; iv++) {
          for (let iu = 0; iu < W; iu++) {
            const idx0 = iv * W + iu;
            const sig = slice[idx0];
            if (sig === undefined || visited[idx0]) continue;

            // Grow width along +U
            let w = 1;
            while (iu + w < W) {
              const idxW = iv * W + (iu + w);
              if (visited[idxW] || slice[idxW] !== sig) break;
              w++;
            }

            // Grow height along +V
            let h = 1;
            outerH: while (iv + h < H) {
              const rowBase = (iv + h) * W + iu;
              for (let k = 0; k < w; k++) {
                const idxH = rowBase + k;
                if (visited[idxH] || slice[idxH] !== sig) break outerH;
              }
              h++;
            }

            // Mark visited
            for (let dh = 0; dh < h; dh++) {
              const rowBase = (iv + dh) * W + iu;
              for (let dw = 0; dw < w; dw++) {
                visited[rowBase + dw] = 1;
              }
            }

            const pal = sig & 31;
            const ao0 = (sig >> 6) & 3;
            const ao1 = (sig >> 8) & 3;
            const ao2 = (sig >> 10) & 3;
            const ao3 = (sig >> 12) & 3;

            usedIds.add(pal);
            if (tracker) tracker.trackMatte(pal);

            const u0 = uLo + iu;
            const v0 = vLo + iv;
            const [bx, by, bz] = dir.map(s, u0, v0);
            // Face origin in integer voxel coords
            const fx = bx + nOffX;
            const fy = by + nOffY;
            const fz = bz + nOffZ;

            // 4 quad corners in world coords (scaled by `scale`)
            const p0x = (fx + ox) * scale;
            const p0y = (fy + oy) * scale;
            const p0z = (fz + oz) * scale;

            const p1x = (fx + ux * w + ox) * scale;
            const p1y = (fy + uy * w + oy) * scale;
            const p1z = (fz + uz * w + oz) * scale;

            const p2x = (fx + ux * w + vx * h + ox) * scale;
            const p2y = (fy + uy * w + vy * h + oy) * scale;
            const p2z = (fz + uz * w + vz * h + oz) * scale;

            const p3x = (fx + vx * h + ox) * scale;
            const p3y = (fy + vy * h + oy) * scale;
            const p3z = (fz + vz * h + oz) * scale;

            const rgb = paletteLinear[pal] || [1, 1, 1];

            // Emit EXACTLY 4 vertices per merged quad + indexed triangles (zero shards/holes!)
            const pts = [
              [p0x, p0y, p0z, ao0, 0, 0],
              [p1x, p1y, p1z, ao1, 1, 0],
              [p2x, p2y, p2z, ao2, 1, 1],
              [p3x, p3y, p3z, ao3, 0, 1],
            ];
            for (let c = 0; c < 4; c++) {
              const pt = pts[c];
              positions.push(pt[0], pt[1], pt[2]);
              normals.push(nx, ny, nz);
              colors.push(rgb[0], rgb[1], rgb[2]);
              aos.push(pt[3] / 3.0);
              localUvs.push(pt[4], pt[5]);
              faceSizes.push(w, h);
            }

            // Mikola Lysenko diagonal flip rule on 4-vertex quad index buffer:
            // base+0=p0, base+1=p1, base+2=p2, base+3=p3 (all CCW around +N)
            const base = mergedQuads * 4;
            if (ao0 + ao2 < ao1 + ao3) {
              flippedDiagonals++;
              indices.push(base, base + 1, base + 3, base + 1, base + 2, base + 3);
            } else {
              indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
            }
            mergedQuads++;
          }
        }
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute("aAO", new THREE.Float32BufferAttribute(aos, 1));
  geometry.setAttribute("aLocalUv", new THREE.Float32BufferAttribute(localUvs, 2));
  geometry.setAttribute("aFaceSize", new THREE.Float32BufferAttribute(faceSizes, 2));
  geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(indices), 1));
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();

  geometry.userData.voxelStats = {
    voxelCount: grid.voxelCount,
    rawExposedFaces,
    mergedQuads,
    triangles: mergedQuads * 2,
    flippedDiagonals,
    usedPaletteIds: [...usedIds].sort((a, b) => a - b),
  };

  return geometry;
}

// ============================================================================
// 4. BEVEL BOX GEOMETRY FOR INSTANCED MESHES (shares exact same matte shader)
// ============================================================================
export function createBevelBoxGeometry(sx = 1, sy = 1, sz = 1) {
  const geom = new THREE.BoxGeometry(sx, sy, sz);
  const count = geom.attributes.position.count;
  const color = new Float32Array(count * 3).fill(1);
  const aAO = new Float32Array(count).fill(1.0);
  const srcUv = geom.attributes.uv.array;
  const aLocalUv = new Float32Array(count * 2);
  const aFaceSize = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    aLocalUv[i * 2] = srcUv[i * 2];
    aLocalUv[i * 2 + 1] = srcUv[i * 2 + 1];
    aFaceSize[i * 2] = 1;
    aFaceSize[i * 2 + 1] = 1;
  }
  geom.setAttribute("color", new THREE.BufferAttribute(color, 3));
  geom.setAttribute("aAO", new THREE.BufferAttribute(aAO, 1));
  geom.setAttribute("aLocalUv", new THREE.BufferAttribute(aLocalUv, 2));
  geom.setAttribute("aFaceSize", new THREE.BufferAttribute(aFaceSize, 2));
  return geom;
}

export function createEmissiveBoxGeometry(sx = 1, sy = 1, sz = 1) {
  const geom = new THREE.BoxGeometry(sx, sy, sz);
  const count = geom.attributes.position.count;
  // Explicit linear-white color attribute so vertexColors * instanceColor is NEVER black on any GPU!
  const color = new Float32Array(count * 3).fill(1);
  geom.setAttribute("color", new THREE.BufferAttribute(color, 3));
  return geom;
}

// ============================================================================
// 5. VOXEL MATTE MATERIAL — Baked 0..3 AO Cool Tint + Micro-Bevel Fragment Patch
// ============================================================================
export function createVoxelMatteMaterial(options = {}) {
  const uniforms = {
    uAOShadowTint: { value: options.aoShadowTint ?? new THREE.Vector3(0.56, 0.69, 1.14) },
    uBevelWidth: { value: options.bevelWidth ?? 0.056 },
    uBevelStrength: { value: options.bevelStrength ?? 0.28 },
    uVoxelSeam: { value: options.voxelSeam ?? 0.06 },
    uRimStrength: { value: options.rimStrength ?? 0.22 },
  };

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: options.roughness ?? 0.84,
    metalness: options.metalness ?? 0.02,
  });

  mat.userData.voxelUniforms = uniforms;

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute float aAO;
        attribute vec2 aLocalUv;
        attribute vec2 aFaceSize;
        varying float vAO;
        varying vec2 vLocalUv;
        varying vec2 vFaceSize;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vAO = aAO;
        vLocalUv = aLocalUv;
        vFaceSize = aFaceSize;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform vec3 uAOShadowTint;
        uniform float uBevelWidth;
        uniform float uBevelStrength;
        uniform float uVoxelSeam;
        uniform float uRimStrength;
        varying float vAO;
        varying vec2 vLocalUv;
        varying vec2 vFaceSize;`
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        {
          // Micro-bevel edge chamfer mask (crisp Toy/Touryst sculpted block edge)
          vec2 insetNorm = min(vLocalUv, 1.0 - vLocalUv);
          float bevelEdge = min(insetNorm.x, insetNorm.y);
          float bevelMask = 1.0 - smoothstep(0.0, uBevelWidth, bevelEdge);

          // Subtle per-voxel facet seam on large greedy-merged faces (voxel-constant)
          vec2 faceVox = vLocalUv * vFaceSize;
          vec2 voxRel = abs(fract(faceVox) - 0.5);
          float voxEdge = 0.5 - max(voxRel.x, voxRel.y);
          float bigFace = step(1.5, max(vFaceSize.x, vFaceSize.y));
          float seamMask = (1.0 - smoothstep(0.0, 0.08, voxEdge)) * bigFace;

          float bevelShade = mix(1.0, 1.0 - uBevelStrength * 0.46, bevelMask);
          bevelShade *= mix(1.0, 1.0 - uVoxelSeam, seamMask);
          diffuseColor.rgb *= bevelShade;

          // Classic 0..3 baked corner AO with cool indigo shadow tint
          float aoSmooth = smoothstep(0.0, 1.0, vAO);
          float aoDark = mix(0.40, 1.0, aoSmooth);
          vec3 coolShift = mix(uAOShadowTint, vec3(1.0), aoSmooth);
          diffuseColor.rgb *= aoDark * coolShift;
        }`
      )
      .replace(
        "#include <opaque_fragment>",
        `{
          // Subtle cool rim + crisp micro-bevel lip catch-light (keeps matte < bloom threshold)
          vec3 Nv = normalize(normal);
          vec3 Vv = normalize(vViewPosition);
          float fres = pow(1.0 - clamp(dot(Nv, Vv), 0.0, 1.0), 3.2);
          vec2 insetRim = min(vLocalUv, 1.0 - vLocalUv);
          float lip = 1.0 - smoothstep(0.0, uBevelWidth * 0.55, min(insetRim.x, insetRim.y));
          vec3 rimCol = vec3(0.32, 0.60, 0.96) * fres * uRimStrength * diffuseColor.rgb;
          vec3 lipCol = diffuseColor.rgb * lip * 0.045;
          outgoingLight += rimCol + lipCol;
        }
        #include <opaque_fragment>`
      );
  };

  mat.customProgramCacheKey = () => "itt_retro_voxel_matte_v1";
  return mat;
}

// ============================================================================
// 6. HDR EMISSIVE MATERIAL (BFV) — only emissive voxels > 1.05 luminance bloom
// ============================================================================
export function createVoxelEmissiveMaterial() {
  return new THREE.MeshBasicMaterial({
    vertexColors: true,
    toneMapped: false,
  });
}

export function hdrColorForPalette(palId, factor = null) {
  const base = PALETTE_LINEAR[palId];
  const mult = factor ?? (palId === C.HDR_CYAN ? 2.4 : 2.2);
  return new THREE.Color(base[0] * mult, base[1] * mult, base[2] * mult);
}

// ============================================================================
// 7. GOLDEN-DUSK SKY DOME (smooth horizon gradient + crisp stepped voxel clouds)
// ============================================================================
export function createDuskSkyDome() {
  const skyGeo = new THREE.SphereGeometry(150, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTopColor: { value: new THREE.Color("#131936") },
      uMidColor: { value: new THREE.Color("#293965") },
      uHorizonColor: { value: new THREE.Color("#e89a5c") },
      uGlowColor: { value: new THREE.Color("#f7cf7d") },
      uSunDir: { value: new THREE.Vector3(14, 22, 10).normalize() },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uGlowColor;
      uniform vec3 uSunDir;
      varying vec3 vDir;

      // Crisp 2D value hash for stepped retro voxel clouds
      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float voxelCloud(vec2 uv) {
        // Quantize into crisp 2.2-degree retro voxel sky cells
        vec2 cell = floor(uv * 16.0);
        float n = 0.0;
        // Simple blocky cloud banks along horizon band
        vec2 f = cell / 16.0;
        float band = smoothstep(0.62, 0.72, sin(f.x * 9.0 + 0.7) * 0.5 + 0.5)
                   * step(0.45, fract(f.x * 3.5 + 0.15))
                   + smoothstep(0.70, 0.80, sin(f.x * 5.5 - 1.4) * 0.5 + 0.5)
                   * step(0.52, fract((f.x + 0.37) * 2.3));
        // Vertical stepped thickness
        float y = f.y;
        float cloudMask = step(1.0 - band * 0.32, 0.42 + (hash21(cell) - 0.5) * 0.04);
        float inBand = smoothstep(0.18, 0.22, y) * (1.0 - smoothstep(0.43, 0.47, y));
        return cloudMask * inBand * step(0.42, band);
      }

      void main() {
        vec3 dir = normalize(vDir);
        float h = clamp(dir.y, -0.2, 1.0);

        // 3-stop golden-dusk gradient (kept below HDR bloom threshold 1.05)
        vec3 sky = mix(uHorizonColor, uMidColor, smoothstep(-0.04, 0.24, h));
        sky = mix(sky, uTopColor, smoothstep(0.18, 0.72, h));

        // Warm golden-dusk sun glow behind town roofs
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        float sunGlow = pow(sunDot, 5.0) * 0.42 + pow(sunDot, 24.0) * 0.26;
        vec3 warmGlow = mix(uHorizonColor, uGlowColor, pow(sunDot, 10.0));
        sky = mix(sky, warmGlow, clamp(sunGlow, 0.0, 0.72));

        // Subtle retro stepped clouds in mid-sky
        if (dir.y > 0.02) {
          vec2 az = vec2(atan(dir.x, -dir.z) * 1.15 + 0.5, dir.y);
          float cl = voxelCloud(az);
          vec3 cloudCol = mix(vec3(0.36, 0.44, 0.61), vec3(0.78, 0.66, 0.62), smoothstep(0.08, 0.34, h));
          sky = mix(sky, cloudCol, cl * 0.32);
        }

        // Soft below-horizon plinth ambient tone
        if (h < 0.0) {
          sky = mix(sky, vec3(0.055, 0.068, 0.135), clamp(-h * 5.0, 0.0, 1.0));
        }

        gl_FragColor = vec4(sky, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const mesh = new THREE.Mesh(skyGeo, skyMat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

// ============================================================================
// 8. DETERMINISTIC HELPERS (seeded PRNG + easing)
// ============================================================================
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp01 = (x) => Math.max(0, Math.min(1, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (e0, e1, x) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
export const easeOutCubic = (t) => 1 - Math.pow(1 - clamp01(t), 3);
export const easeInQuad = (t) => clamp01(t) * clamp01(t);
export const easeInOutQuad = (t) => {
  const x = clamp01(t);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
};
export const easeOutBack = (t) => {
  const x = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};

// ============================================================================
// 9. STRICT BEFORE-EXPORT VERIFICATION (finite verts, valid indices, unit normals, zero degen/flipped)
// ============================================================================
export function validateBufferGeometry(geometry, name = "geom") {
  const pos = geometry.attributes.position;
  const norm = geometry.attributes.normal;
  const idx = geometry.index;
  const errors = [];
  if (!pos || !norm) {
    return { name, ok: false, errors: ["missing position/normal attribute"] };
  }
  const vCount = pos.count;
  if (norm.count !== vCount) errors.push(`normal.count ${norm.count} != position.count ${vCount}`);
  for (const attrName of ["color", "aAO", "aLocalUv", "aFaceSize"]) {
    const a = geometry.attributes[attrName];
    if (a && a.count !== vCount) errors.push(`${attrName}.count ${a.count} != position.count ${vCount}`);
  }
  let nonFinite = 0;
  let badNormals = 0;
  for (let i = 0; i < vCount; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) nonFinite++;
    const nx = norm.getX(i), ny = norm.getY(i), nz = norm.getZ(i);
    const len = Math.hypot(nx, ny, nz);
    if (!Number.isFinite(len) || len < 0.99 || len > 1.01) badNormals++;
  }
  if (nonFinite > 0) errors.push(`nonFiniteVertices=${nonFinite}`);
  if (badNormals > 0) errors.push(`nonUnitNormals=${badNormals}`);

  let maxIdx = -1;
  let minIdx = Infinity;
  let badIdx = 0;
  let degen = 0;
  let badWind = 0;
  let triCount = 0;
  let maxArea = 0;

  const evalTri = (i0, i1, i2) => {
    if (i0 < 0 || i1 < 0 || i2 < 0 || i0 >= vCount || i1 >= vCount || i2 >= vCount) {
      badIdx++;
      return;
    }
    const ax = pos.getX(i0), ay = pos.getY(i0), az = pos.getZ(i0);
    const bx = pos.getX(i1), by = pos.getY(i1), bz = pos.getZ(i1);
    const cx = pos.getX(i2), cy = pos.getY(i2), cz = pos.getZ(i2);
    const abx = bx - ax, aby = by - ay, abz = bz - az;
    const acx = cx - ax, acy = cy - ay, acz = cz - az;
    const crx = aby * acz - abz * acy;
    const cry = abz * acx - abx * acz;
    const crz = abx * acy - aby * acx;
    const area = 0.5 * Math.hypot(crx, cry, crz);
    triCount++;
    if (area > maxArea) maxArea = area;
    if (!Number.isFinite(area) || area <= 1e-6) {
      degen++;
      return;
    }
    const nx = norm.getX(i0), ny = norm.getY(i0), nz = norm.getZ(i0);
    if (crx * nx + cry * ny + crz * nz <= 0) badWind++;
  };

  if (idx) {
    if (idx.count % 3 !== 0) errors.push(`indexCount ${idx.count} not multiple of 3`);
    for (let i = 0; i < idx.count; i++) {
      const v = idx.getX(i);
      if (v > maxIdx) maxIdx = v;
      if (v < minIdx) minIdx = v;
    }
    if (maxIdx >= vCount) errors.push(`maxIdx ${maxIdx} >= vertCount ${vCount}`);
    if (minIdx < 0) errors.push(`minIdx ${minIdx} < 0`);
    for (let i = 0; i + 2 < idx.count; i += 3) {
      evalTri(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2));
    }
  } else {
    if (vCount % 3 !== 0) errors.push(`nonIndexed vertCount ${vCount} not multiple of 3`);
    for (let i = 0; i + 2 < vCount; i += 3) {
      evalTri(i, i + 1, i + 2);
    }
  }

  if (badIdx > 0) errors.push(`badIndices=${badIdx}`);
  if (degen > 0) errors.push(`degenerateTris=${degen}`);
  if (badWind > 0) errors.push(`invertedWindingTris=${badWind}`);

  return {
    name,
    ok: errors.length === 0,
    vertCount: vCount,
    indexed: !!idx,
    indexCount: idx ? idx.count : 0,
    maxIdx,
    triCount,
    maxArea: +maxArea.toFixed(4),
    nonFinite,
    badNormals,
    badIdx,
    degen,
    badWind,
    errors,
  };
}
