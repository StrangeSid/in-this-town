// NEON-002 Reusable Power VFX Library (N.SEKAI × Reborn Gray visual language)
// Implements NEON_UPGRADE_CONSULT.md §6.1 & frozen API §7.2.
import * as THREE from "three";

const _cA = new THREE.Color();
const _v0 = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();

function clamp01(x) {
  return Math.max(0, Math.min(1, x));
}

function easePop(u) {
  u = clamp01(u);
  // Overshoot cubic bezier approximation matching animations.mjs easePop
  const s = 1.70158;
  const u2 = u - 1;
  return 1 + (s + 1) * u2 * u2 * u2 + s * u2 * u2;
}

function setHdrColor(color, rgb, boost = 3.0) {
  const r = Math.pow(clamp01(rgb?.[0] ?? 1), 2.2) * boost;
  const g = Math.pow(clamp01(rgb?.[1] ?? 1), 2.2) * boost;
  const b = Math.pow(clamp01(rgb?.[2] ?? 1), 2.2) * boost;
  color.setRGB(r, g, b, THREE.LinearSRGBColorSpace);
  return color;
}

function seededRand(seed) {
  let s = (seed | 0) + 0x6d2b79f5;
  return () => {
    s = Math.imul(s ^ (s >>> 15), s | 1);
    s ^= s + Math.imul(s ^ (s >>> 7), s | 61);
    return ((s ^ (s >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// 1. createShockwaveRings(specs)
// 3-layer beveled additive concentric rings
// ---------------------------------------------------------------------------
export function createShockwaveRings(specs = null) {
  const defaultSpecs = [
    { radius: 2.4, tubeW: 0.24, colorRgb: [0.30, 0.88, 1.0], phase: 0.00, speed: 1.0, tiltX: 0, tiltZ: 0, y: 0 },
    { radius: 3.6, tubeW: 0.22, colorRgb: [0.95, 0.78, 0.28], phase: 0.14, speed: 1.0, tiltX: 0, tiltZ: 0, y: 0 },
    { radius: 4.9, tubeW: 0.26, colorRgb: [0.62, 0.94, 1.0], phase: 0.28, speed: 1.0, tiltX: 0, tiltZ: 0, y: 0 },
  ];
  const group = new THREE.Group();
  group.name = "VFX_ShockwaveRings";
  const rings = [];

  const buildRings = (list) => {
    for (const r of rings) {
      group.remove(r.mesh);
      r.mesh.geometry.dispose();
      r.mesh.material.dispose();
    }
    rings.length = 0;
    for (let i = 0; i < list.length; i++) {
      const sp = { ...defaultSpecs[i % defaultSpecs.length], ...(list[i] || {}) };
      const geo = new THREE.TorusGeometry(sp.radius, sp.tubeW, 10, 72);
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      setHdrColor(mat.color, sp.colorRgb, 2.9);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = Math.PI / 2 + (sp.tiltX || 0);
      mesh.rotation.z = sp.tiltZ || 0;
      mesh.position.y = sp.y || 0;
      mesh.frustumCulled = false;
      mesh.renderOrder = 6;
      group.add(mesh);
      rings.push({ mesh, mat, spec: sp });
    }
  };
  buildRings(Array.isArray(specs) && specs.length ? specs : defaultSpecs);

  const update = (f = 0, nextSpecs = null) => {
    if (Array.isArray(nextSpecs) && nextSpecs.length && nextSpecs.length !== rings.length) {
      buildRings(nextSpecs);
    } else if (Array.isArray(nextSpecs) && nextSpecs.length) {
      for (let i = 0; i < nextSpecs.length; i++) {
        rings[i].spec = { ...rings[i].spec, ...nextSpecs[i] };
        setHdrColor(rings[i].mat.color, rings[i].spec.colorRgb, 2.9);
      }
    }
    for (const r of rings) {
      const sp = r.spec;
      const cycle = ((f * 0.018 * (sp.speed || 1.0) - (sp.phase || 0)) % 1 + 1) % 1;
      const sc = 0.62 + 0.58 * cycle;
      r.mesh.scale.setScalar(sc);
      r.mesh.rotation.z += 0;
      const pulse = 0.72 + 0.28 * Math.sin(f * 0.45 + (sp.phase || 0) * 18);
      r.mat.opacity = clamp01((1.0 - cycle * 0.78) * pulse);
    }
  };
  update(0);
  return { group, rings, update };
}

// ---------------------------------------------------------------------------
// 2. createFresnelDome({ radius, innerRgb, rimRgb, strength })
// Dual-layer translucent Fresnel shockwave dome shell -> Mesh w/ .userData.mat.uniforms.uFade
// ---------------------------------------------------------------------------
export function createFresnelDome({
  radius = 4.2,
  innerRgb = [1.0, 0.42, 0.12],
  rimRgb = [0.30, 0.88, 1.0],
  strength = 1.0,
} = {}) {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uFade: { value: 1.0 },
      uTime: { value: 0.0 },
      uStrength: { value: strength },
      uInnerColor: { value: new THREE.Color().copy(setHdrColor(_cA, innerRgb, 1.9)) },
      uRimColor: { value: new THREE.Color().copy(setHdrColor(_cA, rimRgb, 3.0)) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        vLocalPos = position;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uFade;
      uniform float uTime;
      uniform float uStrength;
      uniform vec3 uInnerColor;
      uniform vec3 uRimColor;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      void main() {
        float ndv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
        float outerRim = pow(1.0 - ndv, 2.8);
        float innerHalo = pow(1.0 - ndv, 1.35) * 0.42;
        float scan = 0.90 + 0.10 * sin(vLocalPos.y * 8.0 - uTime * 4.5);
        vec3 col = uInnerColor * innerHalo + uRimColor * outerRim * 1.25;
        col *= scan * uStrength * uFade;
        float alpha = clamp((outerRim * 0.85 + innerHalo * 0.45) * uFade, 0.0, 1.0);
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const geo = new THREE.SphereGeometry(radius, 36, 24);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "VFX_FresnelDome";
  mesh.renderOrder = 5;
  mesh.frustumCulled = false;
  mesh.userData.mat = mat;
  mesh.userData.uniforms = mat.uniforms;
  return mesh;
}

// ---------------------------------------------------------------------------
// 3. createFloorCrackDecal({ centerThree, radius, crackCount, colorRgb, yOffset })
// Scorched dark disc + jagged radial emissive cracks -> Group w/ .userData.crackMat.uniforms.uFade
// ---------------------------------------------------------------------------
export function createFloorCrackDecal({
  centerThree = [0, 0, 0],
  radius = 4.5,
  crackCount = 16,
  colorRgb = [1.0, 0.45, 0.12],
  yOffset = 0.025,
} = {}) {
  const group = new THREE.Group();
  group.name = "VFX_FloorCrackDecal";
  group.position.set(
    Number(centerThree[0] || 0),
    Number(centerThree[1] || 0) + yOffset,
    Number(centerThree[2] || 0)
  );

  // Scorched dark radial disc via CanvasTexture
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const cx = size / 2;
  const cy = size / 2;
  const grad = ctx.createRadialGradient(cx, cy, size * 0.04, cx, cy, size * 0.50);
  grad.addColorStop(0.0, "rgba(8, 6, 10, 0.92)");
  grad.addColorStop(0.45, "rgba(14, 10, 12, 0.72)");
  grad.addColorStop(0.78, "rgba(18, 14, 16, 0.30)");
  grad.addColorStop(1.0, "rgba(0, 0, 0, 0.0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Scorched radial scorch rays baked into disc
  const rnd = seededRand(Math.round(radius * 100) + crackCount * 17);
  ctx.strokeStyle = "rgba(5, 4, 6, 0.75)";
  for (let i = 0; i < crackCount; i++) {
    const ang = (i / crackCount) * Math.PI * 2 + (rnd() - 0.5) * 0.2;
    ctx.lineWidth = 4 + rnd() * 6;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let s = 1; s <= 4; s++) {
      const r = (s / 4) * size * 0.42 * (0.75 + rnd() * 0.3);
      const a = ang + (rnd() - 0.5) * 0.14;
      ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
    ctx.stroke();
  }
  const discTex = new THREE.CanvasTexture(canvas);
  discTex.colorSpace = THREE.SRGBColorSpace;
  discTex.needsUpdate = true;

  const discMat = new THREE.MeshBasicMaterial({
    map: discTex,
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const disc = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2.15, radius * 2.15), discMat);
  disc.rotation.x = -Math.PI / 2;
  disc.renderOrder = 2;
  disc.frustumCulled = false;
  group.add(disc);

  // Jagged radial crack ribbon geometry (3D thin strips slightly above floor)
  const positions = [];
  const uvs = [];
  const indices = [];
  const crackRnd = seededRand(419 + crackCount * 31);
  let vCursor = 0;

  for (let i = 0; i < crackCount; i++) {
    const baseAng = (i / crackCount) * Math.PI * 2 + (crackRnd() - 0.5) * 0.18;
    const segs = 5 + Math.floor(crackRnd() * 3);
    const maxR = radius * (0.72 + crackRnd() * 0.36);
    const prevPt = new THREE.Vector3(0, 0, 0);
    for (let s = 1; s <= segs; s++) {
      const t = s / segs;
      const r = maxR * t;
      const ang = baseAng + (crackRnd() - 0.5) * 0.24;
      const curPt = new THREE.Vector3(Math.cos(ang) * r, 0, Math.sin(ang) * r);
      // Compute perpendicular in XZ plane
      const dir = curPt.clone().sub(prevPt);
      const perp = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
      const w0 = 0.24 * (1.0 - (s - 1) / (segs + 0.5));
      const w1 = 0.24 * (1.0 - s / (segs + 0.5));

      const aL = prevPt.clone().addScaledVector(perp, w0);
      const aR = prevPt.clone().addScaledVector(perp, -w0);
      const bL = curPt.clone().addScaledVector(perp, w1);
      const bR = curPt.clone().addScaledVector(perp, -w1);

      positions.push(aL.x, 0.01, aL.z, aR.x, 0.01, aR.z, bR.x, 0.01, bR.z, bL.x, 0.01, bL.z);
      uvs.push(0, t - 1 / segs, 1, t - 1 / segs, 1, t, 0, t);
      indices.push(vCursor, vCursor + 1, vCursor + 2, vCursor, vCursor + 2, vCursor + 3);
      vCursor += 4;
      prevPt.copy(curPt);
    }
  }

  const crackGeo = new THREE.BufferGeometry();
  crackGeo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  crackGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  crackGeo.setIndex(indices);
  crackGeo.computeVertexNormals();

  const crackMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    uniforms: {
      uFade: { value: 1.0 },
      uTime: { value: 0.0 },
      uColor: { value: new THREE.Color().copy(setHdrColor(_cA, colorRgb, 2.8)) },
      uCoreColor: { value: new THREE.Color().copy(setHdrColor(_cA, [1, 0.96, 0.85], 3.1)) },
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
      uniform vec3 uColor;
      uniform vec3 uCoreColor;
      varying vec2 vUv;
      void main() {
        float edge = 1.0 - abs(vUv.x * 2.0 - 1.0);
        float core = pow(edge, 2.2);
        float pulse = 0.84 + 0.16 * sin(uTime * 0.35 + vUv.y * 10.0);
        vec3 col = (uColor * (0.45 + 0.55 * edge) + uCoreColor * core) * pulse * uFade;
        float alpha = clamp((0.35 + 0.65 * edge) * uFade, 0.0, 1.0);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const cracks = new THREE.Mesh(crackGeo, crackMat);
  cracks.renderOrder = 4;
  cracks.frustumCulled = false;
  group.add(cracks);

  group.userData.crackMat = crackMat;
  group.userData.discMat = discMat;
  group.userData.disc = disc;
  group.userData.cracks = cracks;
  return group;
}

// ---------------------------------------------------------------------------
// 4. createLightningArcs({ count, colorRgb, coreRgb, segments, jitter })
// Stepped 15Hz anime strobe (seed = floor(frame / 2)) with crossed quad strips
// -> { group, update(frame, segmentsArray, fade) }
// ---------------------------------------------------------------------------
export function createLightningArcs({
  count = 3,
  colorRgb = [0.30, 0.88, 1.0],
  coreRgb = [1.0, 1.0, 1.0],
  segments = 12,
  jitter = 0.35,
} = {}) {
  const group = new THREE.Group();
  group.name = "VFX_LightningArcs";
  const arcs = [];

  const makeArc = (idx) => {
    const coreGeo = new THREE.BufferGeometry();
    const haloGeo = new THREE.BufferGeometry();
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 1.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    setHdrColor(coreMat.color, coreRgb, 3.4);
    setHdrColor(haloMat.color, colorRgb, 2.7);

    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    const haloMesh = new THREE.Mesh(haloGeo, haloMat);
    coreMesh.renderOrder = 8;
    haloMesh.renderOrder = 7;
    coreMesh.frustumCulled = false;
    haloMesh.frustumCulled = false;
    group.add(haloMesh, coreMesh);
    return {
      idx,
      coreMesh,
      haloMesh,
      coreMat,
      haloMat,
      coreGeo,
      haloGeo,
      start: new THREE.Vector3(-0.5, 2.0, 0.2),
      end: new THREE.Vector3(0.5, 2.0, 0.2),
    };
  };

  for (let i = 0; i < Math.max(1, count); i++) {
    arcs.push(makeArc(i));
  }

  // Build crossed centerline quad strips for a jagged polyline
  const buildStripGeometry = (geo, pts, width, camDirApprox) => {
    const n = pts.length;
    const pos = new Float32Array(n * 2 * 3 * 2); // two crossed ribbons
    const idx = [];
    for (let pass = 0; pass < 2; pass++) {
      const baseV = pass * n * 2;
      for (let i = 0; i < n; i++) {
        const p = pts[i];
        const prev = pts[Math.max(0, i - 1)];
        const next = pts[Math.min(n - 1, i + 1)];
        _v0.copy(next).sub(prev).normalize();
        // Orthogonal perpendicular axis
        const axis = pass === 0 ? camDirApprox : _v1.set(0, 1, 0);
        let perp;
        if (pass === 0) {
          const dot = _v0.dot(axis);
          perp = new THREE.Vector3().copy(axis).addScaledVector(_v0, -dot);
          if (perp.lengthSq() < 1e-4) perp.set(1, 0, 0);
          perp.normalize();
        } else {
          perp = new THREE.Vector3().crossVectors(_v0, axis);
          if (perp.lengthSq() < 1e-4) perp.set(1, 0, 0);
          perp.normalize();
        }
        // Taper width slightly at endpoints for razor arc look
        const u = i / Math.max(1, n - 1);
        const taper = 0.45 + 0.55 * Math.sin(Math.PI * u);
        const hw = width * 0.5 * taper;
        const vi = (baseV + i * 2) * 3;
        pos[vi] = p.x + perp.x * hw;
        pos[vi + 1] = p.y + perp.y * hw;
        pos[vi + 2] = p.z + perp.z * hw;
        pos[vi + 3] = p.x - perp.x * hw;
        pos[vi + 4] = p.y - perp.y * hw;
        pos[vi + 5] = p.z - perp.z * hw;

        if (i < n - 1) {
          const a = baseV + i * 2;
          const b = a + 1;
          const c = a + 2;
          const d = a + 3;
          idx.push(a, b, c, b, d, c);
        }
      }
    }
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
  };

  const _ptsBuf = [];
  const update = (frame = 0, segmentsArray = null, fade = 1.0) => {
    const f = Number(frame || 0);
    const seedStep = Math.floor(f / 2); // Stepped 15Hz @ 30fps!
    const vis = fade > 0.015;
    group.visible = vis;
    if (!vis) return;

    const segs = Array.isArray(segmentsArray) && segmentsArray.length
      ? segmentsArray
      : [{ start: arcs[0].start, end: arcs[0].end }];

    const camDirApprox = new THREE.Vector3(0.35, 0.25, 1.0).normalize();
    _v2.set(0, 1, 0);
    const upVec = new THREE.Vector3(0, 1, 0);

    for (let i = 0; i < arcs.length; i++) {
      const arc = arcs[i];
      const active = i < segs.length;
      arc.coreMesh.visible = active;
      arc.haloMesh.visible = active;
      if (!active) continue;

      const seg = segs[i];
      const sVec = seg.start?.isVector3 ? seg.start : new THREE.Vector3(...seg.start);
      const eVec = seg.end?.isVector3 ? seg.end : new THREE.Vector3(...seg.end);
      arc.start.copy(sVec);
      arc.end.copy(eVec);

      const totalLen = sVec.distanceTo(eVec);
      if (totalLen < 1e-4) {
        arc.coreMesh.visible = false;
        arc.haloMesh.visible = false;
        continue;
      }
      const dir = eVec.clone().sub(sVec).normalize();
      // Build stable orthonormal basis perpendicular to dir
      const ref = Math.abs(dir.y) < 0.9 ? upVec : new THREE.Vector3(1, 0, 0);
      const orthoA = new THREE.Vector3().crossVectors(dir, ref).normalize();
      const orthoB = new THREE.Vector3().crossVectors(dir, orthoA).normalize();
      // Face camera direction projected onto perpendicular plane
      const camPerp = camDirApprox.clone().addScaledVector(dir, -camDirApprox.dot(dir));
      if (camPerp.lengthSq() < 1e-4) camPerp.copy(orthoA);
      camPerp.normalize();

      _ptsBuf.length = 0;
      const rnd = seededRand(seedStep * 9176 + arc.idx * 131 + 7);
      for (let k = 0; k <= segments; k++) {
        const t = k / segments;
        const pt = sVec.clone().lerp(eVec, t);
        if (k > 0 && k < segments) {
          const env = Math.sin(Math.PI * t); // 0 at endpoints, attached!
          const amp = totalLen * jitter * 0.42 * env;
          const jA = (rnd() - 0.5) * 2.0 * amp;
          const jB = (rnd() - 0.5) * 2.0 * amp;
          pt.addScaledVector(camPerp, jA).addScaledVector(orthoB, jB);
        }
        _ptsBuf.push(pt);
      }

      buildStripGeometry(arc.coreGeo, _ptsBuf, 0.065, camPerp);
      buildStripGeometry(arc.haloGeo, _ptsBuf, 0.20, camPerp);

      // Subtle 2-frame strobe flicker
      const flicker = 0.86 + 0.14 * (rnd() > 0.35 ? 1.0 : 0.35);
      arc.coreMat.opacity = clamp01(fade * flicker);
      arc.haloMat.opacity = clamp01(fade * 0.62 * flicker);
      setHdrColor(arc.coreMat.color, coreRgb, 3.4 * (0.75 + 0.35 * fade));
      setHdrColor(arc.haloMat.color, colorRgb, 2.7 * (0.75 + 0.35 * fade));
    }
  };

  return { group, arcs, update };
}

// ---------------------------------------------------------------------------
// 5. createClockworkRuneRing({ radius, primaryRgb, accentRgb })
// Reborn Gray Time-Keeper giant clockwork ring × N.SEKAI floor rune
// -> { group, update(frame, fade, scale) }
// ---------------------------------------------------------------------------
export function createClockworkRuneRing({
  radius = 4.4,
  primaryRgb = [0.30, 0.88, 1.0],
  accentRgb = [1.0, 0.78, 0.26],
} = {}) {
  const group = new THREE.Group();
  group.name = "VFX_ClockworkRuneRing";

  const size = 1024;
  const makeRingTex = (kind) => {
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, size, size);
    const cx = size / 2;
    const cy = size / 2;
    const R = size * 0.46;

    // Determine tint: draw crisp white geometry, color via material HDR uniform/color!
    ctx.strokeStyle = "#ffffff";
    ctx.fillStyle = "#ffffff";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    if (kind === "outer") {
      // Outer gear teeth (36 teeth)
      const teeth = 36;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.stroke();

      ctx.lineWidth = 5;
      for (let i = 0; i < teeth; i++) {
        const a = (i / teeth) * Math.PI * 2;
        const r0 = R;
        const r1 = R * (i % 3 === 0 ? 0.925 : 0.955);
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        ctx.stroke();
      }
      // Concentric decorative ring
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 0.84, 0, Math.PI * 2);
      ctx.stroke();

      // Roman-style clock numerals / ticks (12 major + 60 minor)
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "bold 44px Georgia, 'Times New Roman', serif";
      const romans = ["XII", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"];
      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2 - Math.PI / 2;
        const tx = cx + Math.cos(ang) * R * 0.74;
        const ty = cy + Math.sin(ang) * R * 0.74;
        ctx.save();
        ctx.translate(tx, ty);
        ctx.rotate(ang + Math.PI / 2);
        ctx.fillText(romans[i], 0, 0);
        ctx.restore();
      }
      for (let i = 0; i < 60; i++) {
        const a = (i / 60) * Math.PI * 2;
        const major = i % 5 === 0;
        ctx.lineWidth = major ? 5 : 2;
        const rIn = R * (major ? 0.81 : 0.84);
        const rOut = R * 0.88;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * rIn, cy + Math.sin(a) * rIn);
        ctx.lineTo(cx + Math.cos(a) * rOut, cy + Math.sin(a) * rOut);
        ctx.stroke();
      }
    } else {
      // Inner geometric rune ring
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 0.72, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 0.48, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, R * 0.24, 0, Math.PI * 2);
      ctx.stroke();

      // Hexagram / clockwork rune star
      ctx.lineWidth = 5;
      for (const offset of [0, Math.PI / 3]) {
        ctx.beginPath();
        for (let i = 0; i < 3; i++) {
          const a = offset + (i / 3) * Math.PI * 2 - Math.PI / 2;
          const px = cx + Math.cos(a) * R * 0.70;
          const py = cy + Math.sin(a) * R * 0.70;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
      }

      // 24 rune diamond markers + radial spokes
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const isBig = i % 2 === 0;
        const r0 = R * (isBig ? 0.50 : 0.56);
        const r1 = R * 0.70;
        ctx.lineWidth = isBig ? 5 : 2.5;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        ctx.stroke();

        if (isBig) {
          const rm = R * 0.61;
          const mx = cx + Math.cos(a) * rm;
          const my = cy + Math.sin(a) * rm;
          ctx.save();
          ctx.translate(mx, my);
          ctx.rotate(a + Math.PI / 4);
          ctx.fillRect(-7, -7, 14, 14);
          ctx.restore();
        }
      }

      // 3 clockwork hands inside
      ctx.lineWidth = 7;
      for (const [ang, len] of [[-Math.PI / 2, 0.44], [-Math.PI / 2 + 2.1, 0.34], [-Math.PI / 2 + 4.4, 0.28]]) {
        ctx.beginPath();
        ctx.moveTo(cx - Math.cos(ang) * R * 0.10, cy - Math.sin(ang) * R * 0.10);
        ctx.lineTo(cx + Math.cos(ang) * R * len, cy + Math.sin(ang) * R * len);
        ctx.stroke();
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  };

  const outerTex = makeRingTex("outer");
  const innerTex = makeRingTex("inner");

  const outerMat = new THREE.MeshBasicMaterial({
    map: outerTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  setHdrColor(outerMat.color, primaryRgb, 3.1);

  const innerMat = new THREE.MeshBasicMaterial({
    map: innerTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0.94,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  setHdrColor(innerMat.color, accentRgb, 2.9);

  const planeGeo = new THREE.PlaneGeometry(radius * 2, radius * 2);
  const outerPlane = new THREE.Mesh(planeGeo, outerMat);
  const innerPlane = new THREE.Mesh(planeGeo, innerMat);
  outerPlane.renderOrder = 6;
  innerPlane.renderOrder = 7;
  outerPlane.frustumCulled = false;
  innerPlane.frustumCulled = false;
  group.add(outerPlane, innerPlane);

  group.userData.outerMat = outerMat;
  group.userData.innerMat = innerMat;
  group.userData.outerPlane = outerPlane;
  group.userData.innerPlane = innerPlane;

  const update = (frame = 0, fade = 1.0, scale = 1.0) => {
    const f = Number(frame || 0);
    const vis = fade > 0.015 && scale > 0.01;
    group.visible = vis;
    if (!vis) return;
    const pop = clamp01(fade) * (0.90 + 0.10 * Math.min(1.15, easePop(clamp01(scale))));
    group.scale.setScalar(scale * pop);
    outerPlane.rotation.z = f * 0.018;
    innerPlane.rotation.z = -f * 0.032;
    outerMat.opacity = clamp01(fade) * (0.88 + 0.12 * Math.sin(f * 0.31));
    innerMat.opacity = clamp01(fade) * (0.86 + 0.14 * Math.cos(f * 0.41));
    setHdrColor(outerMat.color, primaryRgb, 3.1 * (0.7 + 0.45 * clamp01(fade)));
    setHdrColor(innerMat.color, accentRgb, 2.9 * (0.7 + 0.45 * clamp01(fade)));
  };
  update(0, 1.0, 1.0);
  return { group, outerPlane, innerPlane, outerMat, innerMat, update };
}

// ---------------------------------------------------------------------------
// 6. createProgressiveRibbonTrail(ptsCtrlB, opts)
// Ribbon shader w/ uProgress (0..1) and uTail (0..1) so trails physically draw behind char.
// -> Mesh w/ uFade, uProgress, uTail, uTime
// ---------------------------------------------------------------------------
export function createProgressiveRibbonTrail(
  ptsCtrlB = [
    [0, 0, 1],
    [2, 0, 1.5],
    [5, 0, 1.2],
    [8, 0, 1.8],
  ],
  {
    widthHead = 0.62,
    widthTail = 0.14,
    colorEdge = [0.16, 0.72, 1.0],
    colorCore = [0.92, 0.99, 1.0],
    tubularSegs = 96,
    radialSegs = 4,
    pointSpace = "blender",
  } = {}
) {
  const toThree = (p) => {
    if (p?.isVector3) return p.clone();
    if (Array.isArray(p) && pointSpace === "three") {
      return new THREE.Vector3(Number(p[0] || 0), Number(p[1] || 0), Number(p[2] || 0));
    }
    // Blender (x, y, z) -> Three (x, z, -y)
    return new THREE.Vector3(Number(p[0] || 0), Number(p[2] || 0), -Number(p[1] || 0));
  };

  const ctrlPts = (ptsCtrlB || []).map(toThree);
  if (ctrlPts.length < 2) {
    ctrlPts.push(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 1, 2));
  }
  const curve = new THREE.CatmullRomCurve3(ctrlPts, false, "catmullrom", 0.5);

  const segs = Math.max(8, tubularSegs);
  const cols = Math.max(3, radialSegs); // cross-section columns (left -> crown -> right)
  const frames = curve.computeFrenetFrames(segs, false);

  const positions = [];
  const normals = [];
  const tangents = [];
  const sideDirs = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const p = curve.getPointAt(u);
    const T = frames.tangents[i];
    const N = frames.normals[i];
    const B = frames.binormals[i];
    // Build ribbon width direction perpendicular to tangent & world-up biased
    let W = new THREE.Vector3().crossVectors(T, N);
    if (W.lengthSq() < 1e-4) W.copy(B);
    W.normalize();

    for (let j = 0; j < cols; j++) {
      const v = (j / (cols - 1)) * 2 - 1; // -1..+1 across width
      positions.push(p.x, p.y, p.z);
      normals.push(N.x, N.y, N.z);
      tangents.push(T.x, T.y, T.z);
      sideDirs.push(W.x, W.y, W.z);
      uvs.push(u, v);
    }
    if (i < segs) {
      const rowA = i * cols;
      const rowB = (i + 1) * cols;
      for (let j = 0; j < cols - 1; j++) {
        const a = rowA + j;
        const b = a + 1;
        const c = rowB + j;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("aTangent", new THREE.Float32BufferAttribute(tangents, 3));
  geo.setAttribute("aSide", new THREE.Float32BufferAttribute(sideDirs, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uFade: { value: 1.0 },
      uProgress: { value: 1.0 },
      uTail: { value: 0.0 },
      uTime: { value: 0.0 },
      uWidthHead: { value: widthHead },
      uWidthTail: { value: widthTail },
      uColorEdge: { value: new THREE.Color().copy(setHdrColor(_cA, colorEdge, 2.4)) },
      uColorCore: { value: new THREE.Color().copy(setHdrColor(_cA, colorCore, 3.2)) },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aTangent;
      attribute vec3 aSide;
      uniform float uProgress;
      uniform float uWidthHead;
      uniform float uWidthTail;
      varying vec2 vUv;
      void main() {
        float u = uv.x;
        float v = uv.y;
        float prog = clamp(uProgress, 0.001, 1.0);
        float localT = clamp(u / prog, 0.0, 1.0);
        float w = mix(uWidthTail, uWidthHead, localT);
        vec3 displaced = position + aSide * (v * w * 0.5);
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uFade;
      uniform float uProgress;
      uniform float uTail;
      uniform float uTime;
      uniform vec3 uColorEdge;
      uniform vec3 uColorCore;
      varying vec2 vUv;
      void main() {
        float u = vUv.x;
        float v = vUv.y;
        float prog = clamp(uProgress, 0.0, 1.0);
        float tail = clamp(uTail, 0.0, 1.0);
        if (u > prog + 0.005 || u < tail - 0.005) discard;
        float headFade = 1.0 - smoothstep(prog - 0.03, prog, u) * 0.25;
        float tailFade = smoothstep(tail, tail + 0.12, u);
        float spanEnv = clamp((prog - tail) / 0.08, 0.0, 1.0);
        float across = 1.0 - abs(v);
        float core = pow(across, 2.4);
        float pulse = 0.86 + 0.14 * sin(u * 42.0 - uTime * 0.55);
        vec3 col = (uColorEdge * (0.55 + 0.45 * across) + uColorCore * core * 1.15) * pulse * uFade;
        float alpha = clamp((0.28 + 0.72 * across) * tailFade * headFade * uFade, 0.0, 1.0) * spanEnv;
        if (alpha < 0.008) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "VFX_ProgressiveRibbonTrail";
  mesh.renderOrder = 7;
  mesh.frustumCulled = false;
  mesh.userData.mat = mat;
  mesh.userData.uniforms = mat.uniforms;

  // Convenience proxy properties for both mesh.uFade and mesh.userData.mat.uniforms.uFade.value
  for (const key of ["uFade", "uProgress", "uTail", "uTime"]) {
    Object.defineProperty(mesh, key, {
      get() { return mat.uniforms[key].value; },
      set(val) { mat.uniforms[key].value = val; },
      enumerable: true,
      configurable: true,
    });
  }
  return mesh;
}

// ---------------------------------------------------------------------------
// 7. createFlamePlume(rx, ry, rz, seed)
// Stylized animated multi-lobe anime flame plume -> Mesh w/ uFade, uTime
// ---------------------------------------------------------------------------
export function createFlamePlume(rx = 1.0, ry = 1.8, rz = 1.0, seed = 0) {
  const geo = new THREE.SphereGeometry(1.0, 24, 18);
  // Sculpt base sphere into upward-tapering teardrop flame silhouette
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const t = (y + 1) * 0.5; // 0 bottom .. 1 top
    const radialTaper = Math.pow(Math.max(0.05, 1.0 - t * 0.88), 0.72);
    const pinchX = x * radialTaper * rx;
    const pinchZ = z * radialTaper * rz;
    const stretchedY = (y + 1.0) * 0.5 * ry;
    pos.setXYZ(i, pinchX, stretchedY, pinchZ);
  }
  geo.computeVertexNormals();

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uFade: { value: 1.0 },
      uTime: { value: seed * 13.7 },
      uSeed: { value: seed },
      uColorCore: { value: new THREE.Color(1.0, 0.92, 0.65).multiplyScalar(3.1) },
      uColorMid: { value: new THREE.Color(1.0, 0.36, 0.04).multiplyScalar(2.6) },
      uColorEdge: { value: new THREE.Color(0.72, 0.07, 0.02).multiplyScalar(1.8) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uSeed;
      varying float vHeight;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vec3 p = position;
        float h = clamp(p.y / ${ry.toFixed(3)}, 0.0, 1.5);
        float wave = sin(uTime * 0.42 + p.y * 2.3 + uSeed) * 0.14 * h;
        p.x += wave * (1.0 - h * 0.3);
        p.z += cos(uTime * 0.36 + p.y * 1.9 + uSeed * 1.7) * 0.12 * h;
        p.y *= 0.92 + 0.09 * sin(uTime * 0.55 + uSeed * 2.1);
        vHeight = h;
        vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uFade;
      uniform float uTime;
      uniform vec3 uColorCore;
      uniform vec3 uColorMid;
      uniform vec3 uColorEdge;
      varying float vHeight;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        float ndv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
        float core = pow(ndv, 1.7) * (1.0 - clamp(vHeight * 0.75, 0.0, 0.82));
        vec3 col = mix(uColorEdge, uColorMid, smoothstep(0.05, 0.55, ndv));
        col = mix(col, uColorCore, smoothstep(0.38, 0.88, core));
        float licks = 0.86 + 0.14 * sin(vHeight * 14.0 - uTime * 1.8);
        col *= licks * uFade;
        float alpha = clamp((0.28 + 0.72 * ndv) * (1.0 - smoothstep(0.78, 1.0, vHeight)) * uFade, 0.0, 1.0);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "VFX_FlamePlume";
  mesh.renderOrder = 6;
  mesh.frustumCulled = false;
  mesh.userData.mat = mat;
  mesh.userData.uniforms = mat.uniforms;
  for (const key of ["uFade", "uTime"]) {
    Object.defineProperty(mesh, key, {
      get() { return mat.uniforms[key].value; },
      set(val) { mat.uniforms[key].value = val; },
      enumerable: true,
      configurable: true,
    });
  }
  return mesh;
}

// ---------------------------------------------------------------------------
// 8. evalActionLuminancePulse(frame, impactFrame)
// 5-phase N.SEKAI action curve: charge(-35% exp) -> 2f flash(+22% tint) -> recoil -> bounce -> settle
// ---------------------------------------------------------------------------
export function evalActionLuminancePulse(frame, impactFrame) {
  const d = Math.round(Number(frame || 0) - Number(impactFrame || 0));
  if (d <= -4) return { exposureScale: 1.0, flashTint: 0.0, phase: "idle" };
  if (d <= -1) {
    // Charge phase: dips to 0.65 (-35% exposure)
    const k = (d + 4) / 3; // -3 -> 1/3, -1 -> 1
    return { exposureScale: 1.0 - 0.35 * k, flashTint: 0.0, phase: "charge" };
  }
  if (d <= 1) {
    // 2-frame flash (+22% screen tint)
    return { exposureScale: 1.12, flashTint: 0.22, phase: "flash" };
  }
  if (d <= 5) {
    // Recoil decay
    const k = (d - 2) / 3;
    return { exposureScale: 1.08 - 0.13 * k, flashTint: 0.09 * (1 - k), phase: "recoil" };
  }
  if (d <= 8) {
    // Bounce overshoot +5%
    const k = (d - 5) / 3;
    return { exposureScale: 0.95 + 0.11 * k, flashTint: 0.0, phase: "bounce" };
  }
  return { exposureScale: 1.0, flashTint: 0.0, phase: "settle" };
}
