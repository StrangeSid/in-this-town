#!/usr/bin/env node
// NEON-002 UPG-001 Showcase Renderer (Playwright Chrome Metal WebGL2)
// Renders:
//   1. upg_world_town_day.png         (1920x1080 — 25 CC0 GLBs + BouxR6 v2.5 heroes + day_town)
//   2. upg_castle_hall_dual.png       (1920x1080 — KayKit Dungeon Remastered + dual-temp + VFX + Dutch roll)
//   3. upg_char_sockets_closeup.png   (1920x1080 — 4-panel proof sheet w/ measured bone-socket contacts)
//   4. upg_before_vs_after.png        (1920x1080 — old town vs new town + old hall vs new KayKit hall)
//   5. timing.json + contact measurements + CC0 pack byte sizes
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { startServer } from "./serve.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const ENV_ROOT = process.env.ITT_THREEJS_ENV || "/tmp/itt_threejs_env";
const require = createRequire(path.join(ENV_ROOT, "package.json"));
const { chromium } = require("playwright-core");

const CHROME_PATH = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const DEFAULT_OUT = "/Users/sid/.gemini/antigravity/brain/b56a8c8b-9b13-4c72-a8ea-ee636f579aa7/upg-samples";
const OLD_TOWN_PNG = "/Users/sid/.gemini/antigravity/brain/b56a8c8b-9b13-4c72-a8ea-ee636f579aa7/threejs-samples/tjs_family_day.png";
const PYTHON_BIN = fs.existsSync("/Users/sid/Documents/proj/robux/.venv/bin/python")
  ? "/Users/sid/Documents/proj/robux/.venv/bin/python"
  : "python3";

const argv = process.argv.slice(2);
function getArg(flag, def = null) {
  const i = argv.indexOf(flag);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : def;
}
const OUT_DIR = getArg("--out", DEFAULT_OUT);
const ONLY = getArg("--only", null);
const WANTED = ONLY ? new Set(ONLY.split(",")) : null;

function decodeDataUrl(dataUrl) {
  const idx = dataUrl.indexOf(",");
  return Buffer.from(dataUrl.slice(idx + 1), "base64");
}

function runPythonCompositor(scriptBody, args = []) {
  const res = spawnSync(PYTHON_BIN, ["-c", scriptBody, ...args], { encoding: "utf-8" });
  if (res.status !== 0) {
    throw new Error(`Python compositor failed (${res.status}):\n${res.stderr || res.stdout}`);
  }
  return res.stdout.trim();
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const panelsDir = "/tmp/upg_showcase_panels";
  fs.mkdirSync(panelsDir, { recursive: true });

  const { server, url } = await startServer(0);
  console.log(`[upg-showcase] Server started at ${url}`);

  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: [
      "--use-gl=angle",
      "--use-angle=metal",
      "--enable-webgl",
      "--ignore-gpu-blocklist",
      "--enable-gpu-rasterization",
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      "--force-color-profile=srgb",
    ],
  });

  const consoleErrors = [];
  const consoleWarnings = [];
  const failedRequests = [];

  const page = await browser.newPage({ viewport: { width: 1440, height: 1080 } });
  page.on("console", (msg) => {
    const text = msg.text();
    if (msg.type() === "error") consoleErrors.push(text);
    else if (msg.type() === "warning") consoleWarnings.push(text);
  });
  page.on("pageerror", (err) => consoleErrors.push(`pageerror: ${err.message}`));
  page.on("requestfailed", (req) => failedRequests.push(`${req.url()} (${req.failure()?.errorText})`));
  page.on("response", (res) => {
    if (res.status() >= 400) failedRequests.push(`${res.status()} ${res.url()}`);
  });

  const tNav = performance.now();
  await page.goto(`${url}/index.html`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.__robuxViewer && window.__gpuInfo, null, { timeout: 60000 });
  const viewerReadyMs = Math.round(performance.now() - tNav);
  const gpuInfo = await page.evaluate(() => window.__gpuInfo);
  console.log(`[upg-showcase] GPU: ${gpuInfo.vendor} | ${gpuInfo.renderer} | WebGL2=${gpuInfo.isWebGL2} (ready ${viewerReadyMs}ms)`);
  await page.evaluate(() => window.__robuxViewer.pauseLoop());

  // Helper: capture a single 1920x1080 showcase frame via page.evaluate
  async function captureSingle({ sceneKey, outName, width = 1920, height = 1080, subDir = null }) {
    const tStart = performance.now();
    const res = await page.evaluate(async ({ sceneKey, width, height }) => {
      const THREE = await import("three");
      const { blenderToThree } = await import("/src/scene_core.mjs");
      const { CC0AssetLibrary, CC0_MANIFEST } = await import("/src/external_assets.mjs");
      const { GripController, solveWorldContactPush } = await import("/src/props_grip.mjs");
      const vfx = await import("/src/vfx_lib.mjs");
      const anim = await import("/src/animations.mjs");
      const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");

      const { renderer } = window.__robuxViewer;
      renderer.useOrbit = false;
      renderer.overlaysEnabled = true;
      renderer.freezeCamera = false;
      renderer.disposeShot();
      renderer.setSize(width, height);

      const scene = renderer.scene;
      const cam = renderer.camera;
      const cf = renderer.charFactory;
      const gc = new GripController();
      if (window.__upgActiveRoot) {
        scene.remove(window.__upgActiveRoot);
        window.__upgActiveRoot = null;
      }
      const root = new THREE.Group();
      root.name = `Showcase_${sceneKey}`;
      scene.add(root);
      window.__upgActiveRoot = root;

      function renderNow() {
        renderer.renderer.info.reset();
        renderer.composer.render();
        if (renderer.overlayCtx) {
          renderer.overlayCtx.clearRect(0, 0, renderer.width, renderer.height);
        }
        if (renderer.renderer.shadowMap) {
          renderer.renderer.shadowMap.needsUpdate = true;
        }
      }

      // Utility: load CC0 library (cached across calls on window.__upgCache)
      async function getCC0Lib() {
        if (!window.__upgCC0Lib) {
          const lib = new CC0AssetLibrary("/external-packs");
          await lib.loadKeys(Object.keys(CC0_MANIFEST));
          window.__upgCC0Lib = lib;
        }
        return window.__upgCC0Lib;
      }
      const lib = await getCC0Lib();

      // Preload needed faces
      await cf.preloadFaces([
        { eyeColor: "blue", exprs: ["neutral", "determined", "smirk", "smile", "grin", "shocked", "angry", "shout", "wince"] },
        { eyeColor: "dark", exprs: ["neutral", "smirk", "smile", "grin", "shocked", "determined", "worried"] },
        { eyeColor: "gold", exprs: ["neutral", "grin", "smile", "shocked"] },
      ]);

      function applyCam(posThree, lookThree, lens, rollDeg = 0) {
        const aspect = width / height;
        const sensorHEffective = 36.0 * Math.min(1.0, height / width);
        const fovY = (2.0 * Math.atan((sensorHEffective * 0.5) / lens) * 180) / Math.PI;
        cam.fov = fovY;
        cam.aspect = aspect;
        cam.position.set(...posThree);
        cam.lookAt(...lookThree);
        if (rollDeg) cam.rotateZ((rollDeg * Math.PI) / 180);
        cam.updateProjectionMatrix();
        cam.updateMatrixWorld(true);
      }

      function applyBloomFromLighting() {
        const bp = renderer.lighting.getBloomParams();
        renderer.bloomPass.threshold = bp.threshold;
        renderer.bloomPass.strength = bp.strength;
        renderer.bloomPass.radius = bp.radius;
      }

      function projectMeshBox2D(meshes, camera, width, height) {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        const v = new THREE.Vector3();
        let any = false;
        for (const m of meshes) {
          if (!m || !m.isMesh) continue;
          let p = m, vis = true;
          while (p) { if (!p.visible) { vis = false; break; } p = p.parent; }
          if (!vis) continue;
          let bb = m.geometry.boundingBox;
          if (!bb) { m.geometry.computeBoundingBox(); bb = m.geometry.boundingBox; }
          if (!bb) continue;
          any = true;
          for (let i = 0; i < 8; i++) {
            v.set(
              i & 1 ? bb.max.x : bb.min.x,
              i & 2 ? bb.max.y : bb.min.y,
              i & 4 ? bb.max.z : bb.min.z
            ).applyMatrix4(m.matrixWorld).project(camera);
            const sx = (v.x * 0.5 + 0.5) * width;
            const sy = (1 - (v.y * 0.5 + 0.5)) * height;
            minX = Math.min(minX, sx); maxX = Math.max(maxX, sx);
            minY = Math.min(minY, sy); maxY = Math.max(maxY, sy);
          }
        }
        if (!any) return null;
        return {
          x0: Math.round(minX), y0: Math.round(minY),
          x1: Math.round(maxX), y1: Math.round(maxY),
          w: Math.round(maxX - minX), h: Math.round(maxY - minY),
        };
      }

      function bboxOverlapPx(a, b) {
        if (!a || !b) return null;
        const ox = Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0));
        const oy = Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
        return ox * oy;
      }

      function makeBackRoseWindow(radius = 2.15) {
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
        // Gothic rose tracery mullions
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

      function makeGoldGoblet(scale = 0.72) {
        // Burnished sculpted gold goblet centered around stem (origin in palm)
        const g = new THREE.Group();
        g.name = "GoldGoblet_v25";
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
        const wineMat = new THREE.MeshStandardMaterial({
          color: 0xa82418,
          emissive: 0xff6420,
          emissiveIntensity: 0.55,
          roughness: 0.15,
          metalness: 0.1,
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
        const innerRim = new THREE.Mesh(new THREE.CircleGeometry(0.32, 16), new THREE.MeshBasicMaterial({
          color: 0xffb84d, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false,
        }));
        innerRim.rotation.x = -Math.PI / 2;
        innerRim.position.y = 0.445;
        // Handle loop on +X side
        const handle = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.032, 8, 16, Math.PI * 1.35), accentMat);
        handle.position.set(0.39, 0.24, 0);
        handle.rotation.z = Math.PI * 0.78;
        g.add(base, foot, stem, knob, cup, rim, innerRim, handle);
        g.traverse((o) => {
          if (o.isMesh) { o.frustumCulled = false; o.castShadow = true; o.receiveShadow = true; }
        });
        g.scale.setScalar(scale);
        return g;
      }

      function makeDroplets(parentGroup, rimWorldPos, count = 10) {
        const arr = [];
        const dropMat = new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        dropMat.color.setRGB(3.0, 1.52, 0.16, THREE.LinearSRGBColorSpace);
        const coreMat = new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.90,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        coreMat.color.setRGB(3.2, 2.45, 1.15, THREE.LinearSRGBColorSpace);

        // Cute tapered liquid teardrop (pointed tail UP, plump round droplet BULB at bottom)
        const makeTeardropGeo = (scaleR = 1.0, height = 0.22, segs = 12) => {
          const pts = [];
          const N = 16;
          for (let i = 0; i <= N; i++) {
            const u = i / N; // 0 = top pointed tip, 1 = bottom round bulb
            const r = 0.068 * scaleR * Math.pow(u, 1.12) * Math.pow(Math.max(0, 1 - u), 0.42) * 2.15;
            const y = (0.11 - height * u);
            pts.push(new THREE.Vector2(Math.max(0.0008, r), y));
          }
          return new THREE.LatheGeometry(pts, segs);
        };
        const dropGeo = makeTeardropGeo(1.0, 0.23, 12);
        const coreGeo = makeTeardropGeo(0.44, 0.11, 8);

        for (let i = 0; i < count; i++) {
          const t = i / (count - 1);
          const ang = i * 1.15;
          const rad = 0.06 + (1 - t) * 0.24;
          const h = t * t * 1.42; // 0 right at rim -> 1.42 above rim, descending into cup
          const d = new THREE.Mesh(dropGeo, dropMat);
          d.position.set(
            rimWorldPos.x + Math.cos(ang) * rad,
            rimWorldPos.y + 0.04 + h,
            rimWorldPos.z + Math.sin(ang) * rad * 0.62
          );
          d.renderOrder = 8;
          d.frustumCulled = false;
          const c = new THREE.Mesh(coreGeo, coreMat);
          c.position.set(d.position.x, d.position.y + 0.012, d.position.z + 0.01);
          c.renderOrder = 9;
          c.frustumCulled = false;
          parentGroup.add(d, c);
          arr.push(d);
        }
        return arr;
      }

      function makeStainedGlassPane(w, h, accentHex = "#FFB84D") {
        const canvas = document.createElement("canvas");
        canvas.width = 256;
        canvas.height = 256;
        const ctx = canvas.getContext("2d");
        const grad = ctx.createRadialGradient(128, 110, 12, 128, 128, 165);
        grad.addColorStop(0.0, "#FFF4CC");
        grad.addColorStop(0.35, accentHex);
        grad.addColorStop(0.80, "#8A3C14");
        grad.addColorStop(1.0, "#24120A");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 256, 256);
        // Gothic lead tracery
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

      function makeWindowLightShaft(len = 14, r0 = 1.4, r1 = 5.2, hex = 0xffb84d, opacity = 0.14) {
        const geo = new THREE.CylinderGeometry(r0, r1, len, 16, 1, true);
        const mat = new THREE.MeshBasicMaterial({
          color: hex,
          transparent: true,
          opacity,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        return new THREE.Mesh(geo, mat);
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
        for (let i = 0; i < 1400; i++) {
          const x = rnd() * size, y = rnd() * size;
          ctx.fillStyle = palette[Math.floor(rnd() * palette.length)];
          ctx.globalAlpha = 0.35 + rnd() * 0.35;
          ctx.fillRect(x, y, 3 + rnd() * 7, 2 + rnd() * 5);
        }
        ctx.globalAlpha = 1.0;
        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(28, 28);
        tex.anisotropy = 8;
        tex.needsUpdate = true;
        return tex;
      }

      function makeCobbleTexture(baseHex = "#8f887d", jointHex = "#5c564e", repeat = 6) {
        const size = 256;
        const c = document.createElement("canvas");
        c.width = size; c.height = size;
        const ctx = c.getContext("2d");
        ctx.fillStyle = jointHex;
        ctx.fillRect(0, 0, size, size);
        let seed = repeat * 917;
        const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
        const rows = 6, cols = 4;
        const rh = size / rows, cw = size / cols;
        for (let r = 0; r < rows; r++) {
          const off = (r % 2) * cw * 0.5;
          for (let col = -1; col <= cols; col++) {
            const shade = 0.86 + rnd() * 0.24;
            const rr = Math.min(255, Math.round(145 * shade));
            const gg = Math.min(255, Math.round(138 * shade));
            const bb = Math.min(255, Math.round(126 * shade));
            ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
            const pad = 3;
            ctx.fillRect(col * cw + off + pad, r * rh + pad, cw - pad * 2, rh - pad * 2);
            ctx.fillStyle = "rgba(255,255,255,0.08)";
            ctx.fillRect(col * cw + off + pad, r * rh + pad, cw - pad * 2, 2);
            if (rnd() < 0.28) {
              ctx.fillStyle = "rgba(86, 124, 78, 0.32)"; // subtle moss hint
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
            // Clone to keep per-tree variation without mutating sibling clones
            const c = m.clone();
            c.color.set(leafHex);
            c.userData = { ...(m.userData || {}) };
            return c;
          };
          o.material = Array.isArray(o.material) ? o.material.map(applyOne) : applyOne(o.material);
        });
      }

      function addGrassGround(group, y = -0.04) {
        const grassMat = new THREE.MeshStandardMaterial({
          map: makeGrassTexture(),
          color: 0xffffff,
          roughness: 0.90,
          metalness: 0.0,
          envMapIntensity: 0.20,
        });
        const grass = new THREE.Mesh(new THREE.PlaneGeometry(320, 320), grassMat);
        grass.rotation.x = -Math.PI / 2;
        grass.position.y = y;
        grass.receiveShadow = true;
        grass.frustumCulled = false;
        group.add(grass);

        // Cobblestone village plaza disc + town street (textured, NOT blank beige!)
        const stoneMat = new THREE.MeshStandardMaterial({
          map: makeCobbleTexture("#92897c", "#5e574f", 8),
          color: 0xffffff,
          roughness: 0.86,
          metalness: 0.0,
          envMapIntensity: 0.22,
        });
        const plaza = new THREE.Mesh(new THREE.CircleGeometry(24, 44), stoneMat);
        plaza.rotation.x = -Math.PI / 2;
        plaza.position.set(0, y + 0.015, -3);
        plaza.receiveShadow = true;
        group.add(plaza);

        const roadMat = new THREE.MeshStandardMaterial({
          map: makeCobbleTexture("#7e7c79", "#4e4d4b", 16),
          color: 0xffffff,
          roughness: 0.88,
          metalness: 0.0,
          envMapIntensity: 0.20,
        });
        const road = new THREE.Mesh(new THREE.PlaneGeometry(170, 15), roadMat);
        road.rotation.x = -Math.PI / 2;
        road.position.set(0, y + 0.025, 6.5);
        road.receiveShadow = true;
        group.add(road);

        // Sidewalk curb strips
        const curbMat = new THREE.MeshStandardMaterial({
          map: makeCobbleTexture("#ada594", "#6e675d", 6),
          color: 0xffffff,
          roughness: 0.84,
          metalness: 0.0,
        });
        for (const zCurb of [-1.3, 14.3]) {
          const curb = new THREE.Mesh(new THREE.BoxGeometry(160, 0.24, 0.95), curbMat);
          curb.position.set(0, y + 0.12, zCurb);
          curb.receiveShadow = true;
          group.add(curb);
        }
      }

      let report = {};

      // =====================================================================
      // SCENE 1: upg_world_town_day (1920x1080)
      // =====================================================================
      if (sceneKey === "world_town_day") {
        renderer.lighting.setup("day_town", { shadowExtent: 46 });
        applyBloomFromLighting();
        addGrassGround(root, 0);

        // Stylized distant clouds (kept light & high)
        const cloudMat = new THREE.MeshStandardMaterial({
          color: 0xf6f9ff, roughness: 0.95, metalness: 0.0, emissive: 0xd8e8ff, emissiveIntensity: 0.18,
        });
        for (const [cx, cy, cz, sc] of [[-42, 34, -68, 1.7], [26, 39, -74, 2.0], [62, 31, -58, 1.4]]) {
          const cg = new THREE.Group();
          for (const [ox, oy, oz, r] of [[0, 0, 0, 4.2], [3.4, -0.5, 0.4, 3.2], [-3.3, -0.6, -0.2, 3.0], [1.2, 1.0, -0.3, 2.8]]) {
            const b = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), cloudMat);
            b.position.set(ox, oy, oz);
            b.scale.set(1.4, 0.65, 1.0);
            cg.add(b);
          }
          cg.position.set(cx, cy, cz);
          cg.scale.setScalar(sc);
          root.add(cg);
        }

        // CC0 Hero Castle Fortress backdrop + Castle Gate + Medieval village + Kenney city buildings
        const place = (key, pos, rotY = 0, scale = 1) => {
          const obj = lib.clone(key, { scale });
          if (!obj) return null;
          obj.position.set(...pos);
          obj.rotation.y = rotY;
          root.add(obj);
          return obj;
        };

        // Hero castle backdrop (rises visibly above midtown roofs)
        place("medieval-castle-fortress", [0.5, 2.2, -49], 0.10, 1.52);
        place("medieval-castle-gate", [-27, 0, -27], 0.34, 0.72);
        place("medieval-fantasy-inn", [-17.5, 0, -18.0], 0.38, 0.94);
        place("medieval-blacksmith-shop", [19.8, 0, -16.0], -0.44, 0.94);
        place("medieval-farmstead", [-31.5, 0, -12], 0.62, 0.88);
        place("fantasy-town-center", [2.2, 0, -23.0], 0.08, 0.86);

        // Kenney Starter-Kit-City-Builder street houses + fountain + streetlight strips
        place("building-small-a", [31.5, 0, -10], -0.68, 0.74);
        place("building-small-b", [-29.5, 0, -24], 0.85, 0.80);
        place("pavement-fountain", [10.2, 0, -6.5], 0.25, 0.78);
        place("road-straight-lightposts", [-13.4, 0, 5.8], 0.0, 0.46);
        place("road-straight-lightposts", [13.4, 0, 4.6], Math.PI, 0.46);

        // Additional CC0 medieval houses flanking left/right mid-town
        place("medieval-fantasy-inn", [25.5, 0, -31], -0.22, 0.72);
        place("medieval-farmstead", [4.2, 0, -33], 0.04, 0.74);

        // Layered Quaternius/mintdotgg foliage (multi-tone lush greens #3E8E4B, #56AE52, #2D6E3D)
        const placeTree = (key, pos, rotY, scale, leafHex) => {
          const obj = place(key, pos, rotY, scale);
          if (obj && leafHex) tintFoliage(obj, leafHex);
          return obj;
        };
        placeTree("low-poly-game-oak-tree", [-23.0, 0, 2.5], 0.4, 0.98, "#56AE52");
        placeTree("low-poly-autumn-forest-tree", [-14.2, 0, -9.2], 1.2, 0.88, "#DE8B2C");
        placeTree("low-poly-game-pine-tree", [-27.5, 0, -19.5], 0.0, 1.12, "#2D6E3D");
        placeTree("low-poly-game-oak-tree", [-36.0, 0, -3.5], 2.1, 1.12, "#3E8E4B");
        placeTree("low-poly-game-pine-tree", [-13.0, 0, -35], 0.7, 1.25, "#2D6E3D");
        placeTree("low-poly-game-pine-tree", [15.5, 0, -35], 2.3, 1.22, "#2D6E3D");

        placeTree("low-poly-autumn-forest-tree", [21.2, 0, -2.6], -0.5, 0.90, "#DE8B2C");
        placeTree("low-poly-game-oak-tree", [25.8, 0, -13.5], 1.1, 1.00, "#56AE52");
        placeTree("low-poly-game-oak-tree", [30.5, 0, 4.2], 2.8, 0.86, "#3E8E4B");
        placeTree("low-poly-autumn-forest-tree", [11.5, 0, -31], 0.6, 0.86, "#D97E28");
        placeTree("low-poly-game-oak-tree", [-8.8, 0, -29], 1.8, 0.90, "#3E8E4B");

        // Upgraded BouxR6 v2.5 Heroes + Pug (closer & bolder foreground cast, NO daylight aura bubble)
        const hero = await cf.spawn("speedster", {
          archetype: "guy", outfit: "hero_emblem", hair: "hair_spiky", eye_color: "blue",
          hair_ahoge: true, bracelet: "right", scarf: { color: [0.16, 0.56, 0.94], trimColor: [0.98, 0.80, 0.26] },
          accessories: ["acc_visor"], eye_glow: true, short_sleeve: true,
          bracelet_power: 0.85, scale: 1.14,
          colors: {
            skin: [0.88, 0.65, 0.50], hair: [0.18, 0.13, 0.11],
            torso: [0.14, 0.20, 0.34], sleeve: [0.18, 0.52, 0.94], pants: [0.14, 0.16, 0.26],
            power: [0.20, 0.86, 1.0],
          },
        }, "day_town");
        hero.container.position.set(-2.2, 0, 10.6);
        hero.container.rotation.y = 0.18;
        hero.applyState({
          pose: {
            Torso: [-3, -10, 0], Head: [-2, 8, 2],
            "Arm.L": [6, 0, -4], "Arm.R": [-78, 6, -16],
            "Leg.L": [-10, 0, 0], "Leg.R": [10, 0, 0],
          },
          rootZ: 0, scaleY: 1.0,
        }, null);
        hero.setFaceExprSync("determined");
        hero.setPowerAura(0, [0.25, 0.85, 1.0], { eyeGlow: true });
        hero.updateSecondaryMotion([0.4, 0.2, 1.5], 16);
        root.add(hero.container);

        const girl = await cf.spawn("girl", {
          archetype: "girl", outfit: "uniform", hair: "hair_ponytail", eye_color: "blue",
          hair_ahoge: true, bracelet: "left", scarf: { color: [0.94, 0.34, 0.56], trimColor: [0.98, 0.86, 0.42] },
          accessories: ["acc_skirt"], bracelet_power: 0.55, scale: 1.04,
        }, "day_town");
        girl.container.position.set(3.9, 0, 10.4);
        girl.container.rotation.y = -0.20;
        girl.applyState({
          pose: { Torso: [0, 4, 2], Head: [0, -6, 2], "Arm.L": [4, 0, -2], "Arm.R": [-138, 0, -18] },
          rootZ: 0, scaleY: 1.0,
        }, null);
        girl.setFaceExprSync("smile");
        girl.updateSecondaryMotion([-0.3, 0.1, 1.0], 22);
        root.add(girl.container);

        const kid = await cf.spawn("kid", {
          archetype: "kid", outfit: "hoodie", hair: "hair_swept", eye_color: "gold",
          hair_ahoge: true, scarf: { color: [0.96, 0.70, 0.18], trimColor: [0.20, 0.56, 0.92] },
          accessories: ["acc_cap", "acc_backpack"],
        }, "day_town");
        kid.container.position.set(-6.7, 0, 10.8);
        kid.container.rotation.y = 0.22;
        kid.applyState({ pose: anim.POSE_PRESETS.relaxed, rootZ: 0, scaleY: 1.0 }, "relaxed");
        kid.setFaceExprSync("grin");
        kid.updateSecondaryMotion([0.2, 0, 0.8], 8);
        root.add(kid.container);

        // Pug nudged inward off far-left edge beside kid
        const pug = lib.clone("low-poly-pug-dog", { scale: 1.10 });
        pug.position.set(-8.25, 0, 11.25);
        pug.rotation.y = 0.45;
        root.add(pug);

        const dad = await cf.spawn("dad", {
          archetype: "dad", outfit: "cardigan", hair: "hair_slick", eye_color: "dark",
          accessories: ["acc_tie", "acc_mustache"],
          scarf: { color: [0.20, 0.28, 0.42], trimColor: [0.94, 0.74, 0.20] },
        }, "day_town");
        dad.container.position.set(8.4, 0, 10.6);
        dad.container.rotation.y = 0.30;
        dad.applyState({ pose: anim.POSE_PRESETS.hold_mug_R, rootZ: 0, scaleY: 1.0 }, "hold_mug_R");
        dad.setFaceExprSync("smirk");
        dad.updateSecondaryMotion([-0.2, 0.1, 0.6], 14);
        root.add(dad.container);
        const dadGoblet = makeGoldGoblet(0.72);
        root.add(dadGoblet);
        gc.attach("dadGoblet", dadGoblet, dad, "handR_socket", {
          offset: [0.0, -0.10, 0.22], rotDeg: [76, 0, 0], scale: 0.72, uprightBlend: 0.88,
        });
        gc.update();

        root.updateMatrixWorld(true);
        applyCam([0.2, 5.7, 29.2], [0.2, 5.3, -6.0], 32.0, 0);
        renderNow();
        const distDad = solveWorldContactPush({ charObj: dad, socketName: "handR_socket", targetObj: dadGoblet, targetContactLocal: [0, -0.1, 0] });
        report = {
          dadGobletContactDist: +distDad.dist.toFixed(3),
          cc0LoadedCount: lib.getLoadedKeys().length,
        };
      }

      // =====================================================================
      // SCENE 2: upg_castle_hall_dual (1920x1080)
      // =====================================================================
      if (sceneKey === "castle_hall_dual") {
        renderer.lighting.setupMoodBlend("hall_warm", "hall_bullet_time", 0.48, {
          shadowExtent: 40,
          dualTempPracticals: true,
        });
        renderer.lighting.applySpeakerHueFlip("hero", 0.85);
        applyBloomFromLighting();

        const place = (key, pos, rotY = 0, rotX = 0, rotZ = 0, scale = 1) => {
          const obj = lib.clone(key, { scale });
          if (!obj) return null;
          obj.position.set(...pos);
          obj.rotation.set(rotX, rotY, rotZ);
          root.add(obj);
          return obj;
        };

        // 4x4 Carved Stone Floor Grid (floor_tile_large: 12x12, height 0.45, minY=0 -> y=-0.45 puts top at y=0)
        for (const fx of [-18, -6, 6, 18]) {
          for (const fz of [-30, -18, -6, 6]) {
            place("floor_tile_large", [fx, -0.45, fz], 0, 0, 0, 1.0);
          }
        }

        // Back wall (z = -28.5): doorway center + arched walls + bookshelves
        place("wall_doorway", [0, 0, -28.5], 0, 0, 0, 1.0);
        place("wall_arched", [-12, 0, -28.5], 0, 0, 0, 1.0);
        place("wall_arched", [12, 0, -28.5], 0, 0, 0, 1.0);
        place("wall_shelves", [-21.5, 0, -28.5], 0, 0, 0, 0.96);
        place("wall_shelves", [21.5, 0, -28.5], 0, 0, 0, 0.96);

        // Back-wall arched window glow panels (warm left + cool right) + gothic rose window so upper back wall isn't black void
        const backWinL = makeStainedGlassPane(5.4, 6.4, "#FFC265");
        backWinL.position.set(-12, 6.2, -26.85);
        root.add(backWinL);
        const backWinR = makeStainedGlassPane(5.4, 6.4, "#5ED6FF");
        backWinR.position.set(12, 6.2, -26.85);
        root.add(backWinR);
        const backRose = makeBackRoseWindow(2.05);
        backRose.position.set(0, 8.2, -26.85);
        root.add(backRose);
        // Soft warm/cool back-wall bounce lights illuminating stone arches & upper banners
        const backWarmLight = new THREE.PointLight(0xffb35c, 42, 34, 2.0);
        backWarmLight.position.set(-11.5, 7.6, -24.5);
        root.add(backWarmLight);
        const backCoolLight = new THREE.PointLight(0x52c8ff, 36, 34, 2.0);
        backCoolLight.position.set(11.5, 7.6, -24.5);
        root.add(backCoolLight);
        const backCenterGlow = new THREE.PointLight(0xffd27a, 30, 30, 2.0);
        backCenterGlow.position.set(0, 8.8, -24.5);
        root.add(backCenterGlow);

        // Left wall (x = -18, rotY = +PI/2 facing +X): alternating arched window + shelves + arched window
        place("wall_archedwindow_open", [-18, 0, -21], Math.PI / 2);
        place("wall_shelves", [-18, 0, -9], Math.PI / 2, 0, 0, 0.96);
        place("wall_archedwindow_open", [-18, 0, 3], Math.PI / 2);
        // Warm stained glass glowing panes outside left windows (+ light shafts!)
        for (const wz of [-21, 3]) {
          const pane = makeStainedGlassPane(7.2, 8.8, "#FFC265");
          pane.position.set(-19.6, 6.1, wz);
          pane.rotation.y = Math.PI / 2;
          root.add(pane);

          const shaft = makeWindowLightShaft(13.5, 1.3, 5.2, 0xffb84d, 0.11);
          shaft.position.set(-13.5, 5.4, wz);
          shaft.rotation.z = -0.95;
          root.add(shaft);
          const warmWinLight = new THREE.PointLight(0xffb04a, 24, 30, 2.0);
          warmWinLight.position.set(-13.5, 6.4, wz);
          root.add(warmWinLight);
        }

        // Right wall (x = +18, rotY = -PI/2 facing -X): cool dusk/cyan window shafts for dual-temp contrast!
        place("wall_archedwindow_open", [18, 0, -21], -Math.PI / 2);
        place("wall_shelves", [18, 0, -9], -Math.PI / 2, 0, 0, 0.96);
        place("wall_archedwindow_open", [18, 0, 3], -Math.PI / 2);
        for (const wz of [-21, 3]) {
          const pane = makeStainedGlassPane(7.2, 8.8, "#5ED6FF");
          pane.position.set(19.6, 6.1, wz);
          pane.rotation.y = -Math.PI / 2;
          root.add(pane);

          const shaft = makeWindowLightShaft(13.5, 1.2, 4.8, 0x4cc9f0, 0.10);
          shaft.position.set(13.5, 5.6, wz);
          shaft.rotation.z = 0.95;
          root.add(shaft);
          const coolWinLight = new THREE.PointLight(0x4cc9f0, 22, 30, 2.0);
          coolWinLight.position.set(13.5, 6.4, wz);
          root.add(coolWinLight);
        }

        // Colonnade pillars (x = ±11.5, z = -22, -10, +2) with crimson/gold banners & lit torches
        const pillarZs = [-22, -10, 2];
        let torchIdx = 0;
        let flamePlumes = [];
        for (const pz of pillarZs) {
          for (const px of [-11.5, 11.5]) {
            place("pillar_decorated", [px, 0, pz], px < 0 ? 0.05 : -0.05, 0, 0, 0.86);

            // Banner hung on pillar front face (facing +Z camera)
            if (pz <= -10) {
              place("banner_patternA_red", [px, 5.2, pz + 1.55], 0, 0, 0, 0.88);
            }

            // Lit sconce torch on pillar front
            if (pz <= -10) {
              place("torch_lit", [px + (px < 0 ? 1.6 : -1.6), 4.4, pz + 1.55], 0, 0.25, 0, 0.82);
              const flame = vfx.createFlamePlume(0.52, 1.25, 0.52, torchIdx + 1);
              flame.position.set(px + (px < 0 ? 1.6 : -1.6), 5.42, pz + 1.72);
              root.add(flame);
              flamePlumes.push(flame);
              const tLight = new THREE.PointLight(0xff902e, 56, 34, 2.0);
              tLight.position.set(px + (px < 0 ? 1.6 : -1.6), 5.8, pz + 2.4);
              root.add(tLight);
              torchIdx++;
            }
          }
        }

        // Back wall royal banners flanking doorway
        place("banner_patternA_red", [-7.2, 4.4, -26.8], 0, 0, 0, 0.92);
        place("banner_patternA_red", [7.2, 4.4, -26.8], 0, 0, 0, 0.92);

        // Banquet tables & chairs along the aisles
        place("table_long_tablecloth_decorated_A", [-14.2, 0, -12.5], 0.08, 0, 0, 1.0);
        place("table_long_tablecloth_decorated_A", [14.2, 0, -12.5], -0.08, 0, 0, 1.0);
        place("chair", [-14.2, 1.55, -16.2], 1.57, 0, 0, 0.82);
        place("chair", [14.2, 1.55, -16.2], -1.57, 0, 0, 0.82);

        // Action debris (frozen rubble; grounded chairs along aisles — no floating tilted chair!)
        place("rubble_large", [-8.6, 1.0, -19.2], 0.5, 0.15, 0.08, 1.05);
        place("rubble_large", [8.2, 0.9, -20.0], -0.8, -0.12, 0.10, 0.92);
        place("chair", [13.8, 0.02, -15.4], 0.48, 0, 0, 0.82);

        // Reborn Gray Time-Keeper Clockwork Ring behind Speedster
        const runeRing = vfx.createClockworkRuneRing({
          radius: 5.8,
          primaryRgb: [0.30, 0.88, 1.0],
          accentRgb: [1.0, 0.78, 0.26],
        });
        runeRing.group.position.set(-0.4, 5.1, -16.8);
        runeRing.update(44, 1.0, 1.0);
        root.add(runeRing.group);

        // Concentric Shockwave Rings + Floor Crack Decal on stone floor
        const shockRings = vfx.createShockwaveRings();
        shockRings.group.position.set(-0.2, 0.14, -8.0);
        shockRings.update(42);
        root.add(shockRings.group);

        const crackDecal = vfx.createFloorCrackDecal({
          centerThree: [-0.2, 0.02, -8.0],
          radius: 5.6,
          crackCount: 16,
          colorRgb: [0.30, 0.85, 1.0],
        });
        crackDecal.userData.crackMat.uniforms.uTime.value = 44;
        root.add(crackDecal);

        // Progressive Cyan-Gold Ribbon Trail sweeping behind Speedster
        const ribbon = vfx.createProgressiveRibbonTrail(
          [[-8.2, 2.0, -1.5], [-4.5, 3.2, -4.5], [-1.0, 3.2, -7.2], [2.4, 3.8, -11.5], [5.8, 4.6, -15.5]],
          {
            widthHead: 0.95, widthTail: 0.20,
            colorEdge: [0.18, 0.76, 1.0], colorCore: [0.94, 0.99, 1.0],
          }
        );
        ribbon.uFade = 0.90;
        ribbon.uProgress = 0.92;
        ribbon.uTail = 0.06;
        ribbon.uTime = 42;
        root.add(ribbon);

        // Subtle Fresnel Dome around rune/speedster zone
        const dome = vfx.createFresnelDome({
          radius: 6.0,
          innerRgb: [1.0, 0.45, 0.12],
          rimRgb: [0.30, 0.88, 1.0],
          strength: 0.65,
        });
        dome.position.set(-0.4, 4.4, -13.2);
        dome.userData.mat.uniforms.uFade.value = 0.32;
        dome.userData.mat.uniforms.uTime.value = 44;
        root.add(dome);

        // Upgraded BouxR6 v2.5 Characters
        const speedster = await cf.spawn("speedster", {
          archetype: "guy", outfit: "hero_emblem", hair: "hair_spiky", eye_color: "blue",
          hair_ahoge: true, bracelet: "right", scarf: { color: [0.16, 0.56, 0.94], trimColor: [0.98, 0.80, 0.26] },
          accessories: ["acc_visor"], eye_glow: true, short_sleeve: true,
          bracelet_power: 1.0, scale: 1.20,
          colors: {
            skin: [0.88, 0.65, 0.50], hair: [0.18, 0.13, 0.11],
            torso: [0.14, 0.20, 0.34], sleeve: [0.18, 0.52, 0.94], pants: [0.14, 0.16, 0.26],
            power: [0.20, 0.88, 1.0],
          },
        }, "hall_bullet_time");
        speedster.container.position.set(-1.1, 0.04, -7.4);
        speedster.container.rotation.y = 0.12;
        speedster.applyState({ pose: anim.POSE_PRESETS.power_wrist_raise, rootZ: 0, scaleY: 1.0 }, "power_wrist_raise");
        speedster.setFaceExprSync("determined");
        speedster.setBraceletPower(1.0, [0.22, 0.90, 1.0]);
        speedster.setPowerAura(0.50, [0.25, 0.86, 1.0], { eyeGlow: true });
        speedster.updateSecondaryMotion([0.6, 0.2, 2.4], 24);
        root.add(speedster.container);

        const girl = await cf.spawn("girl", {
          archetype: "girl", outfit: "uniform", hair: "hair_ponytail", eye_color: "blue",
          hair_ahoge: true, bracelet: "left", scarf: { color: [0.94, 0.34, 0.56], trimColor: [0.98, 0.86, 0.42] },
          accessories: ["acc_skirt"], bracelet_power: 0.76, scale: 1.02,
        }, "hall_bullet_time");
        girl.container.position.set(2.6, 0.02, -10.6);
        girl.container.rotation.y = -0.34;
        girl.applyState({ pose: anim.POSE_PRESETS.carry_cradle_run_b, rootZ: 0, scaleY: 1.0 }, "carry_cradle_run_b");
        girl.setFaceExprSync("shout");
        girl.updateSecondaryMotion([-0.8, 0.2, 1.8], 28);
        root.add(girl.container);

        const kid = await cf.spawn("kid", {
          archetype: "kid", outfit: "hoodie", hair: "hair_swept", eye_color: "gold",
          hair_ahoge: true, scarf: { color: [0.96, 0.70, 0.18], trimColor: [0.20, 0.56, 0.92] },
          accessories: ["acc_cap", "acc_backpack"],
        }, "hall_bullet_time");
        kid.container.position.set(-4.4, 0.02, -11.4);
        kid.container.rotation.y = 0.24;
        kid.applyState({ pose: anim.POSE_PRESETS.shock, rootZ: 0, scaleY: 1.0 }, "shock");
        kid.setFaceExprSync("shocked");
        root.add(kid.container);

        root.updateMatrixWorld(true);

        // 15Hz Lightning Arcs strung from Speedster's wristR_socket to air/columns/rune ring
        const lightning = vfx.createLightningArcs({ count: 4, colorRgb: [0.30, 0.88, 1.0], coreRgb: [1.0, 1.0, 1.0], segments: 12, jitter: 0.36 });
        const wristW = speedster.sockets.wristR_socket.getWorldPosition(new THREE.Vector3());
        const shoulderW = speedster.sockets.shoulderL_socket.getWorldPosition(new THREE.Vector3());
        const ringPt = new THREE.Vector3(2.6, 7.6, -16.8);
        const floorPt = new THREE.Vector3(2.6, 0.35, -6.4);
        const pillarPt = new THREE.Vector3(-7.0, 6.4, -10.8);
        lightning.update(88, [
          { start: wristW.clone(), end: shoulderW.clone().add(new THREE.Vector3(-0.7, 0.8, -1.1)) },
          { start: wristW.clone(), end: ringPt },
          { start: wristW.clone(), end: floorPt },
          { start: wristW.clone(), end: pillarPt },
        ], 1.0);
        root.add(lightning.group);

        // Add cyan rim point light near Speedster bracelet to sell dual-temp
        const cyanAccent = new THREE.PointLight(0x3ec8ff, 46, 28, 2.0);
        cyanAccent.position.set(-3.4, 5.6, -4.8);
        root.add(cyanAccent);

        const warmFill = new THREE.PointLight(0xffa94a, 34, 28, 2.0);
        warmFill.position.set(3.4, 6.2, -9.0);
        root.add(warmFill);

        // Camera: Dutch tilt -5° looking down colonnade toward arched windows + rune ring + Speedster
        applyCam([0.8, 5.0, 12.2], [-0.2, 4.8, -10.8], 26.5, -5);
        renderNow();
        report = {
          rollDeg: -5,
          twinLighting: renderer.lighting.currentMood,
          runeActive: runeRing.group.visible,
          lightningArcs: lightning.arcs.length,
          wristWorld: wristW.toArray().map((v) => +v.toFixed(2)),
        };
      }

      // =====================================================================
      // SCENE 3A: Panel 1 — Upgraded Hero Close-up (bracelet + scarf + clearcoat hair + visor + glowing blue eyes)
      // =====================================================================
      if (sceneKey === "panel_hero_closeup") {
        renderer.lighting.setup("day_town", { shadowExtent: 20 });
        applyBloomFromLighting();
        addGrassGround(root, 0);

        // Soft medieval backdrop out of focus
        const bg = lib.clone("medieval-fantasy-inn", { scale: 0.85 });
        bg.position.set(-12, 0, -24);
        bg.rotation.y = 0.35;
        root.add(bg);
        const tree = lib.clone("low-poly-autumn-forest-tree", { scale: 0.85 });
        tree.position.set(11, 0, -18);
        root.add(tree);

        const hero = await cf.spawn("speedster", {
          archetype: "guy", outfit: "hero_emblem", hair: "hair_spiky", eye_color: "blue",
          hair_ahoge: true, bracelet: "right", scarf: { color: [0.16, 0.56, 0.94], trimColor: [0.98, 0.80, 0.26] },
          accessories: ["acc_visor"], eye_glow: true, short_sleeve: true,
          bracelet_power: 1.0, scale: 1.06,
          colors: {
            skin: [0.90, 0.67, 0.52], hair: [0.17, 0.13, 0.11],
            torso: [0.14, 0.20, 0.34], sleeve: [0.18, 0.52, 0.94], pants: [0.14, 0.16, 0.26],
            power: [0.20, 0.88, 1.0],
          },
        }, "day_town");
        hero.container.position.set(0, 0, 0);
        hero.container.rotation.y = 0.16;
        hero.applyState({
          pose: {
            Torso: [-2, -10, 0], Head: [-2, 8, 0],
            "Arm.L": [6, 0, -4], "Arm.R": [-86, 10, -22],
            "Leg.L": [-6, 0, 0], "Leg.R": [6, 0, 0],
          },
          rootZ: 0, scaleY: 1.0,
        }, null);
        hero.setFaceExprSync("smirk");
        hero.setBraceletPower(1.0, [0.22, 0.90, 1.0]);
        // Calm daylight: power_aura OFF, tiny circular iris glints ON
        hero.setPowerAura(0, [0.26, 0.86, 1.0], { eyeGlow: true });
        hero.updateSecondaryMotion([0.5, 0.2, 1.4], 12);
        root.add(hero.container);
        root.updateMatrixWorld(true);

        // 3/4 hero portrait framing bracelet + visor + glowing blue eyes + clearcoat hair + scarf
        applyCam([1.25, 4.50, 6.45], [-0.08, 4.00, 0.42], 48, 0);
        renderNow();
        report = {
          bracelets: hero.bracelets.length,
          braceletOuterWidth: hero.bracelets[0]?.outerWidth,
          braceletBandHeight: hero.bracelets[0]?.bandHeight,
          hasScarf: !!hero.scarf,
          hasVisor: !!hero.visorObj,
          hasAhoge: !!hero.ahogeObj,
          auraVisible: hero.auraGroup?.shells?.some((s) => s.visible) || false,
          eyeGlowVisible: hero.eyeGlowGroup.visible,
        };
      }

      // =====================================================================
      // SCENE 3B: Panel 2 — Cradling pug dog in both arms (chest_carry_socket)
      // =====================================================================
      if (sceneKey === "panel_pug_cradle") {
        renderer.lighting.setup("day_town", { shadowExtent: 20 });
        applyBloomFromLighting();
        addGrassGround(root, 0);

        const bg = lib.clone("medieval-farmstead", { scale: 0.78 });
        bg.position.set(10, 0, -22);
        bg.rotation.y = -0.35;
        root.add(bg);

        const hero = await cf.spawn("speedster", {
          archetype: "guy", outfit: "hero_emblem", hair: "hair_spiky", eye_color: "blue",
          hair_ahoge: true, bracelet: "right", scarf: { color: [0.16, 0.56, 0.94], trimColor: [0.98, 0.80, 0.26] },
          accessories: ["acc_visor"], eye_glow: true, short_sleeve: true,
          bracelet_power: 0.85, scale: 1.04,
        }, "day_town");
        hero.container.position.set(0, 0, 0);
        hero.container.rotation.y = 0.14;
        hero.applyState({ pose: anim.POSE_PRESETS.carry_cradle_both, rootZ: 0, scaleY: 1.0 }, "carry_cradle_both");
        hero.setFaceExprSync("smile");
        hero.setPowerAura(0, [0.25, 0.86, 1.0], { eyeGlow: true });
        hero.updateSecondaryMotion([0.2, 0.1, 0.7], 8);
        root.add(hero.container);

        const pug = lib.clone("low-poly-pug-dog");
        root.add(pug);
        // Rotate pug outward facing forward/camera-left; shift forward (+Z 0.46) & higher (+Y 0.26)
        // so cute pug head, snout & eyes sit cleanly ABOVE/IN FRONT of fists
        gc.attach("pug", pug, hero, "chest_carry_socket", {
          offset: [0.04, 0.34, 0.46], rotDeg: [4, -56, -6], scale: 0.64, uprightBlend: 0.16,
        });
        gc.update();
        hero.container.updateMatrixWorld(true);
        pug.updateMatrixWorld(true);

        applyCam([1.85, 4.05, 10.2], [0.02, 3.86, 0.60], 42, 0);
        root.updateMatrixWorld(true);
        cam.updateMatrixWorld(true);

        const hL = hero.sockets.handL_socket.getWorldPosition(new THREE.Vector3());
        const hR = hero.sockets.handR_socket.getWorldPosition(new THREE.Vector3());
        const pugBox = new THREE.Box3().setFromObject(pug);
        const clampToBox = (p, b) => {
          const c = new THREE.Vector3(
            Math.max(b.min.x, Math.min(b.max.x, p.x)),
            Math.max(b.min.y, Math.min(b.max.y, p.y)),
            Math.max(b.min.z, Math.min(b.max.z, p.z))
          );
          return +c.distanceTo(p).toFixed(3);
        };
        const contactL = clampToBox(hL, pugBox);
        const contactR = clampToBox(hR, pugBox);
        const centerDistL = +hL.distanceTo(pugBox.getCenter(new THREE.Vector3())).toFixed(3);
        const centerDistR = +hR.distanceTo(pugBox.getCenter(new THREE.Vector3())).toFixed(3);

        // 2D bbox verification: pug head region vs individual hero hands & hero head
        const heroHeadMeshes = [];
        for (const n of ["BouxR6_Head", "BouxR6_Face"]) {
          const m = hero.meshMap.get(n); if (m) heroHeadMeshes.push(m);
        }
        if (hero.hairObj) hero.hairObj.traverse((o) => { if (o.isMesh) heroHeadMeshes.push(o); });
        const handLMesh = hero.meshMap.get("BouxR6_HandL");
        const handRMesh = hero.meshMap.get("BouxR6_HandR");
        const pugHeadObjL = new THREE.Mesh(new THREE.SphereGeometry(0.27, 8, 6));
        pugHeadObjL.matrixAutoUpdate = false;
        pugHeadObjL.matrixWorld.multiplyMatrices(
          pug.matrixWorld,
          new THREE.Matrix4().makeTranslation(0, 0.62, 0.26)
        );
        const heroHeadBbox2D = projectMeshBox2D(heroHeadMeshes, cam, width, height);
        const handLBbox2D = projectMeshBox2D([handLMesh], cam, width, height);
        const handRBbox2D = projectMeshBox2D([handRMesh], cam, width, height);
        const pugHeadBbox2D = projectMeshBox2D([pugHeadObjL], cam, width, height);
        const pugHeadWorld = new THREE.Vector3(0, 0.62, 0.26).applyMatrix4(pug.matrixWorld);

        renderNow();
        report = {
          socket: "chest_carry_socket",
          surfaceContactL: contactL,
          surfaceContactR: contactR,
          centerDistL,
          centerDistR,
          attached: gc.isAttached("pug"),
          pugHeadWorldY: +pugHeadWorld.y.toFixed(2),
          fistsWorldY: +((hL.y + hR.y) * 0.5).toFixed(2),
          pugHeadBbox2D,
          handLBbox2D,
          handRBbox2D,
          heroHeadBbox2D,
          overlapPugHeadVsHandLPx: bboxOverlapPx(pugHeadBbox2D, handLBbox2D),
          overlapPugHeadVsHandRPx: bboxOverlapPx(pugHeadBbox2D, handRBbox2D),
          overlapHeroHeadVsPugHeadPx: bboxOverlapPx(heroHeadBbox2D, pugHeadBbox2D),
        };
      }

      // =====================================================================
      // SCENE 3C: Panel 3 — Carrying kid on shoulderL_socket (clean upright shoulder carry)
      // =====================================================================
      if (sceneKey === "panel_kid_carry") {
        renderer.lighting.setup("day_town", { shadowExtent: 20 });
        applyBloomFromLighting();
        addGrassGround(root, 0);

        const bg = lib.clone("pavement-fountain", { scale: 0.70 });
        bg.position.set(-9, 0, -17);
        root.add(bg);

        const hero = await cf.spawn("speedster", {
          archetype: "guy", outfit: "hero_emblem", hair: "hair_spiky", eye_color: "blue",
          hair_ahoge: true, bracelet: "right", scarf: { color: [0.16, 0.56, 0.94], trimColor: [0.98, 0.80, 0.26] },
          accessories: ["acc_visor"], eye_glow: true, short_sleeve: true,
          bracelet_power: 0.85, scale: 1.04,
        }, "day_town");
        hero.container.position.set(0, 0, 0);
        hero.container.rotation.y = 0.12;
        // Hero left arm raised steadying kid's leg; right arm relaxed; face 100% clear
        hero.applyState({
          pose: {
            Torso: [4, 4, -3], Head: [-3, -8, 2],
            "Arm.L": [-128, 16, -22], "Arm.R": [-18, -8, 6],
            "Leg.L": [-8, 0, 0], "Leg.R": [8, 0, 0],
          },
          rootZ: 0, scaleY: 1.0,
        }, null);
        hero.setFaceExprSync("smile");
        hero.setPowerAura(0, [0.25, 0.86, 1.0], { eyeGlow: true });
        hero.updateSecondaryMotion([0.4, 0.2, 1.2], 14);
        root.add(hero.container);

        const kid = await cf.spawn("kid", {
          archetype: "kid", outfit: "hoodie", hair: "hair_swept", eye_color: "gold",
          hair_ahoge: true, scarf: { color: [0.96, 0.70, 0.18], trimColor: [0.20, 0.56, 0.92] },
          accessories: ["acc_cap", "acc_backpack"],
        }, "day_town");
        // Upright sitting shoulder-perch pose: arms relaxed/tucked downward, legs bent forward, face wide-eyed
        kid.applyState({
          pose: {
            Torso: [-4, 0, 0], Head: [-2, -14, 4],
            "Arm.L": [-12, 0, -8], "Arm.R": [-14, 0, 8],
            "Leg.L": [-58, 0, -10], "Leg.R": [-54, 0, 10],
          },
          rootZ: 0, scaleY: 1.0,
        }, null);
        kid.setFaceExprSync("grin");
        root.add(kid.container);

        // Attach kid upright on hero's left shoulder socket (clean shoulder carry, ZERO face overlap!)
        gc.attach("kid", kid.container, hero, "shoulderL_socket", {
          offset: [0.42, -0.44, 0.04], rotDeg: [0, -8, 4], scale: 1.0, uprightBlend: 0.06,
        });
        gc.update();
        hero.container.updateMatrixWorld(true);
        kid.container.updateMatrixWorld(true);

        applyCam([1.90, 5.58, 13.4], [0.72, 5.34, 0.20], 40, 0);
        root.updateMatrixWorld(true);
        cam.updateMatrixWorld(true);

        // Verify contact between hero left hand and kid + non-overlapping 2D head bboxes
        const hL = hero.sockets.handL_socket.getWorldPosition(new THREE.Vector3());
        const kidBox = new THREE.Box3().setFromObject(kid.container);
        const clampToBox = (p, b) => {
          const c = new THREE.Vector3(
            Math.max(b.min.x, Math.min(b.max.x, p.x)),
            Math.max(b.min.y, Math.min(b.max.y, p.y)),
            Math.max(b.min.z, Math.min(b.max.z, p.z))
          );
          return +c.distanceTo(p).toFixed(3);
        };
        const handLToKidSurface = clampToBox(hL, kidBox);

        const heroHeadMeshes = [];
        for (const n of ["BouxR6_Head", "BouxR6_Face"]) {
          const m = hero.meshMap.get(n); if (m) heroHeadMeshes.push(m);
        }
        if (hero.hairObj) hero.hairObj.traverse((o) => { if (o.isMesh) heroHeadMeshes.push(o); });

        const kidHeadMeshes = [];
        for (const n of ["BouxR6_Head", "BouxR6_Face"]) {
          const m = kid.meshMap.get(n); if (m) kidHeadMeshes.push(m);
        }
        if (kid.hairObj) kid.hairObj.traverse((o) => { if (o.isMesh) kidHeadMeshes.push(o); });
        if (kid.attachedAccs?.includes("acc_cap")) {
          kid.bones.Head.traverse((o) => {
            if (o.isMesh && o.name.includes("acc_cap")) kidHeadMeshes.push(o);
          });
        }
        const heroHeadBbox2D = projectMeshBox2D(heroHeadMeshes, cam, width, height);
        const kidHeadBbox2D = projectMeshBox2D(kidHeadMeshes, cam, width, height);
        const kidBodyBbox2D = projectMeshBox2D([kid.meshMap.get("BouxR6_Torso")].filter(Boolean), cam, width, height);
        const overlapPx = bboxOverlapPx(heroHeadBbox2D, kidHeadBbox2D);
        const overlapBodyPx = bboxOverlapPx(heroHeadBbox2D, kidBodyBbox2D);
        const heroHeadW = hero.bones.Head.getWorldPosition(new THREE.Vector3());
        const kidHeadW = kid.bones.Head.getWorldPosition(new THREE.Vector3());

        renderNow();
        report = {
          socket: "shoulderL_socket",
          handLToKidSurface: handLToKidSurface,
          attached: gc.isAttached("kid"),
          heroHeadWorld: heroHeadW.toArray().map((v) => +v.toFixed(2)),
          kidHeadWorld: kidHeadW.toArray().map((v) => +v.toFixed(2)),
          heroHeadBbox2D,
          kidHeadBbox2D,
          overlapHeroKidHeadPx: overlapPx,
          overlapHeroHeadKidBodyPx: overlapBodyPx,
        };
      }

      // =====================================================================
      // SCENE 3D: Panel 4 — Righting dad's gold goblet w/ 10 amber droplets
      // =====================================================================
      if (sceneKey === "panel_goblet_righting") {
        renderer.lighting.setup("day_town", { shadowExtent: 20 });
        applyBloomFromLighting();
        addGrassGround(root, 0);

        const bg = lib.clone("medieval-blacksmith-shop", { scale: 0.72 });
        bg.position.set(11, 0, -20);
        bg.rotation.y = -0.45;
        root.add(bg);

        // Dad holding his own bone-attached goblet (facing camera/Speedster so face & goblet read clearly)
        const dad = await cf.spawn("dad", {
          archetype: "dad", outfit: "cardigan", hair: "hair_slick", eye_color: "dark",
          accessories: ["acc_tie", "acc_mustache"],
          scarf: { color: [0.20, 0.28, 0.42], trimColor: [0.94, 0.74, 0.20] },
        }, "day_town");
        dad.container.position.set(-3.05, 0, -0.25);
        dad.container.rotation.y = 0.22;
        dad.applyState({ pose: anim.POSE_PRESETS.hold_mug_R, rootZ: 0, scaleY: 1.0 }, "hold_mug_R");
        dad.setFaceExprSync("shocked");
        dad.updateSecondaryMotion([-0.2, 0.1, 0.5], 10);
        root.add(dad.container);
        const dadGoblet = makeGoldGoblet(0.78);
        root.add(dadGoblet);
        gc.attach("dadGoblet", dadGoblet, dad, "handR_socket", {
          offset: [0.0, -0.06, 0.28], rotDeg: [72, 0, 0], scale: 0.78, uprightBlend: 0.90,
        });

        // Speedster righting dad's gold goblet in right palm
        const speedster = await cf.spawn("speedster", {
          archetype: "guy", outfit: "hero_emblem", hair: "hair_spiky", eye_color: "blue",
          hair_ahoge: true, bracelet: "right", scarf: { color: [0.16, 0.56, 0.94], trimColor: [0.98, 0.80, 0.26] },
          accessories: ["acc_visor"], eye_glow: true, short_sleeve: true,
          bracelet_power: 0.9, scale: 1.04,
        }, "day_town");
        speedster.container.position.set(1.7, 0, 0.6);
        speedster.container.rotation.y = 0.16;
        speedster.applyState({ pose: anim.POSE_PRESETS.grab_cup_R, rootZ: 0, scaleY: 1.0 }, "grab_cup_R");
        speedster.setFaceExprSync("smirk");
        speedster.setPowerAura(0, [0.25, 0.86, 1.0], { eyeGlow: true });
        speedster.updateSecondaryMotion([0.3, 0.1, 1.0], 18);
        root.add(speedster.container);

        const rightedGoblet = makeGoldGoblet(0.78);
        root.add(rightedGoblet);
        gc.attach("rightedGoblet", rightedGoblet, speedster, "handR_socket", {
          offset: [0.0, -0.10, 0.24], rotDeg: [80, 0, 0], scale: 0.78, uprightBlend: 0.90,
        });
        gc.update();
        root.updateMatrixWorld(true);

        // Compute rim world position of righted goblet (local y = +0.46*0.78)
        const rimWorld = new THREE.Vector3(0, 0.46 * 0.78, 0).applyMatrix4(rightedGoblet.matrixWorld);
        const drops = makeDroplets(root, rimWorld, 10);

        const handR = speedster.sockets.handR_socket.getWorldPosition(new THREE.Vector3());
        const gBox = new THREE.Box3().setFromObject(rightedGoblet);
        const clampToBox = (p, b) => {
          const c = new THREE.Vector3(
            Math.max(b.min.x, Math.min(b.max.x, p.x)),
            Math.max(b.min.y, Math.min(b.max.y, p.y)),
            Math.max(b.min.z, Math.min(b.max.z, p.z))
          );
          return +c.distanceTo(p).toFixed(3);
        };
        const gobletUp = new THREE.Vector3(0, 1, 0).applyQuaternion(rightedGoblet.getWorldQuaternion(new THREE.Quaternion()));
        const handToGobletSurface = clampToBox(handR, gBox);
        const handToGobletCenter = +handR.distanceTo(gBox.getCenter(new THREE.Vector3())).toFixed(3);
        const dadHand = dad.sockets.handR_socket.getWorldPosition(new THREE.Vector3());
        const dadGBox = new THREE.Box3().setFromObject(dadGoblet);
        const dadHandToGobletSurface = clampToBox(dadHand, dadGBox);

        applyCam([0.35, 4.10, 8.2], [0.0, 3.72, 0.15], 45, 0);
        renderNow();
        report = {
          socket: "handR_socket",
          speedsterGobletSurfaceDist: handToGobletSurface,
          speedsterGobletCenterDist: handToGobletCenter,
          dadGobletSurfaceDist: dadHandToGobletSurface,
          gobletUp: gobletUp.toArray().map((v) => +v.toFixed(3)),
          dropletsCount: drops.length,
          attached: gc.isAttached("rightedGoblet") && gc.isAttached("dadGoblet"),
        };
      }

      // =====================================================================
      // SCENE 4: Old Three.js Great Hall baseline (for before-vs-after)
      // =====================================================================
      if (sceneKey === "old_hall_before") {
        renderer.lighting.setup("hall_warm", { shadowExtent: 28 });
        applyBloomFromLighting();

        const loader = new GLTFLoader();
        const gltf = await loader.loadAsync("/glb/set_great_hall.glb");
        const hall = gltf.scene;
        hall.traverse((o) => {
          if (o.isMesh) { o.frustumCulled = false; o.castShadow = true; o.receiveShadow = true; }
        });
        root.add(hall);

        // Two baseline BouxR6 characters (no v2.5 bracelet/scarf/visor/clearcoat)
        const guy = await cf.spawn("guy", { archetype: "guy", outfit: "hero_emblem" }, "indoor");
        guy.container.position.set(-1.6, 0, -5.5);
        guy.container.rotation.y = 0.12;
        guy.applyState({ pose: anim.POSE_PRESETS.relaxed, rootZ: 0, scaleY: 1.0 }, "relaxed");
        guy.setFaceExprSync("smile");
        root.add(guy.container);

        const girl = await cf.spawn("girl", { archetype: "girl", outfit: "uniform" }, "indoor");
        girl.container.position.set(1.8, 0, -5.8);
        girl.container.rotation.y = -0.15;
        girl.applyState({ pose: anim.POSE_PRESETS.relaxed, rootZ: 0, scaleY: 1.0 }, "relaxed");
        girl.setFaceExprSync("smile");
        root.add(girl.container);

        root.updateMatrixWorld(true);
        applyCam([0.0, 5.2, 15.5], [0.0, 4.6, -9.0], 26.5, 0);
        renderNow();
        report = { baseline: "set_great_hall.glb" };
      }

      // Sense exposure boost for flashTint test? (only used if overridden)
      const matrixAnchor = sceneKey;
      const tEncode0 = performance.now();
      renderer.renderer.getContext().finish();
      const url = renderer.compositeAndEncode("image/png", 0.98);
      const encodeMs = +(performance.now() - tEncode0).toFixed(2);

      // Collect mesh & face counts for timing metadata
      let meshCount = 0;
      root.traverse((o) => { if (o.isMesh) meshCount++; });
      report.meshCount = meshCount;
      report.width = width;
      report.height = height;
      report.encodeMs = encodeMs;
      report.url = url;
      return report;
    }, { sceneKey, width, height });

    const buf = decodeDataUrl(res.url);
    delete res.url;
    const destDir = subDir || OUT_DIR;
    fs.mkdirSync(destDir, { recursive: true });
    const outPath = path.join(destDir, outName);
    fs.writeFileSync(outPath, buf);
    const wallMs = +(performance.now() - tStart).toFixed(1);
    console.log(`[upg-showcase] ${outName} (${width}x${height}, ${buf.length.toLocaleString()} B, wall=${wallMs}ms) -> ${JSON.stringify(res)}`);
    return {
      file: outName,
      path: outPath,
      bytes: buf.length,
      width: res.width,
      height: res.height,
      webgl_encode_ms: res.encodeMs,
      wall_ms: wallMs,
      mesh_count: res.meshCount,
      meta: res,
    };
  }

  const shots = {};

  if (!WANTED || WANTED.has("town")) {
    shots.world_town_day = await captureSingle({ sceneKey: "world_town_day", outName: "upg_world_town_day.png", width: 1920, height: 1080 });
  }
  if (!WANTED || WANTED.has("hall")) {
    shots.castle_hall_dual = await captureSingle({ sceneKey: "castle_hall_dual", outName: "upg_castle_hall_dual.png", width: 1920, height: 1080 });
  }

  const contactReport = {};
  if (!WANTED || WANTED.has("closeup")) {
    const p1 = await captureSingle({ sceneKey: "panel_hero_closeup", outName: "_panel1_hero.png", width: 960, height: 540, subDir: panelsDir });
    const p2 = await captureSingle({ sceneKey: "panel_pug_cradle", outName: "_panel2_pug.png", width: 960, height: 540, subDir: panelsDir });
    const p3 = await captureSingle({ sceneKey: "panel_kid_carry", outName: "_panel3_kid.png", width: 960, height: 540, subDir: panelsDir });
    const p4 = await captureSingle({ sceneKey: "panel_goblet_righting", outName: "_panel4_goblet.png", width: 960, height: 540, subDir: panelsDir });
    contactReport.hero = p1.meta;
    contactReport.pug_cradle = p2.meta;
    contactReport.kid_carry = p3.meta;
    contactReport.goblet_righting = p4.meta;

    // Composite 4-panel 1920x1080 proof sheet with dark-slate/gold plaques
    const compOut = path.join(OUT_DIR, "upg_char_sockets_closeup.png");
    const pugL = p2.meta.surfaceContactL;
    const pugR = p2.meta.surfaceContactR;
    const kidL = p3.meta.handLToKidSurface;
    const kidHeadOverlap = p3.meta.overlapHeroKidHeadPx;
    const gobD = p4.meta.speedsterGobletSurfaceDist;
    const dadD = p4.meta.dadGobletSurfaceDist;

    const pyScript = `
import pathlib, sys
from PIL import Image, ImageDraw, ImageFont

out_path = pathlib.Path(sys.argv[1])
tiles = [
    (pathlib.Path(sys.argv[2]), "1. BOUXR6 v2.5 HERO UPGRADE", "Flush Bracelet + Scarf + Clearcoat Hair + Visor + Crisp Blue Iris Glints"),
    (pathlib.Path(sys.argv[3]), "2. CRADLE PUG (chest_carry_socket)", f"Dual-Hand Surface Contact: L={sys.argv[6]} / R={sys.argv[7]} studs (<= 0.25)"),
    (pathlib.Path(sys.argv[4]), "3. CARRY KID (shoulderL_socket)", f"Shoulder Carry Hand Contact: {sys.argv[8]} studs | Hero/Kid Head Overlap: {sys.argv[9]} px"),
    (pathlib.Path(sys.argv[5]), "4. RIGHTING DAD'S GOBLET (handR_socket)", f"Palm Contact: Speedster={sys.argv[10]} / Dad={sys.argv[11]} studs (<= 0.25)"),
]

def font(size, bold=False):
    for p, idx in [
        ("/System/Library/Fonts/Avenir Next.ttc", 8 if bold else 0),
        ("/System/Library/Fonts/Helvetica.ttc", 1 if bold else 0),
        ("/System/Library/Fonts/Supplemental/Arial Bold.ttf", 0),
    ]:
        if pathlib.Path(p).exists():
            try:
                return ImageFont.truetype(p, size, index=idx)
            except Exception:
                try:
                    return ImageFont.truetype(p, size)
                except Exception:
                    pass
    return ImageFont.load_default()

W, H = 1920, 1080
canvas = Image.new("RGB", (W, H), (11, 14, 22))
draw = ImageDraw.Draw(canvas)
f_title = font(23, True)
f_sub = font(15, False)
f_badge = font(14, True)

gap = 10
pw, ph = (W - gap * 3) // 2, (H - gap * 3) // 2

for i, (p, title, sub) in enumerate(tiles):
    col = i % 2
    row = i // 2
    x = gap + col * (pw + gap)
    y = gap + row * (ph + gap)
    im = Image.open(p).convert("RGB").resize((pw, ph), Image.Resampling.LANCZOS)
    canvas.paste(im, (x, y))
    # Crisp dark-slate bottom plaque + gold accent line
    bar_h = 74
    overlay = Image.new("RGBA", (pw, bar_h), (14, 21, 37, 218))
    canvas.paste(overlay, (x, y + ph - bar_h), overlay)
    draw.rectangle([x, y + ph - bar_h, x + pw - 1, y + ph - 1], outline=(56, 76, 114, 255), width=2)
    draw.rectangle([x + 14, y + ph - bar_h + 12, x + 19, y + ph - 14], fill=(245, 200, 66))
    draw.text((x + 30, y + ph - bar_h + 10), title, font=f_title, fill=(244, 239, 230))
    draw.text((x + 30, y + ph - bar_h + 42), sub, font=f_sub, fill=(119, 217, 245))

canvas.save(out_path, "PNG")
print(f"WROTE {out_path} {canvas.size} {out_path.stat().st_size} B")
`;
    const compInfo = runPythonCompositor(pyScript, [
      compOut,
      p1.path, p2.path, p3.path, p4.path,
      String(pugL), String(pugR), String(kidL), String(kidHeadOverlap), String(gobD), String(dadD),
    ]);
    console.log(`[upg-showcase] ${compInfo}`);
    shots.char_sockets_closeup = {
      file: "upg_char_sockets_closeup.png",
      path: compOut,
      bytes: fs.statSync(compOut).size,
      width: 1920,
      height: 1080,
      panels: [p1, p2, p3, p4],
    };
  }

  if (!WANTED || WANTED.has("before_after")) {
    const oldHall = await captureSingle({ sceneKey: "old_hall_before", outName: "_old_hall_before.png", width: 1920, height: 1080, subDir: panelsDir });
    const newTownPath = shots.world_town_day?.path || path.join(OUT_DIR, "upg_world_town_day.png");
    const newHallPath = shots.castle_hall_dual?.path || path.join(OUT_DIR, "upg_castle_hall_dual.png");
    const compOut = path.join(OUT_DIR, "upg_before_vs_after.png");

    const pyCompare = `
import pathlib, sys
from PIL import Image, ImageDraw, ImageFont

out_path = pathlib.Path(sys.argv[1])
items = [
    (pathlib.Path(sys.argv[2]), "BEFORE — Old Three.js Town (tjs_family_day.png)", "Procedural primitives only", (240, 82, 72)),
    (pathlib.Path(sys.argv[3]), "AFTER — NEON-002 v2.5 Town (25 CC0 GLBs + BouxR6 v2.5)", "Quaternius/Kenney/Medieval + Unified Day-Town Rim", (76, 201, 240)),
    (pathlib.Path(sys.argv[4]), "BEFORE — Old Three.js Hall (set_great_hall.glb)", "13-primitive bare shell + BouxR6 v1", (240, 82, 72)),
    (pathlib.Path(sys.argv[5]), "AFTER — KayKit Dungeon Remastered Hall + Dual-Temp + VFX", "Columns/Vaults/Shelves + Rune Ring + Lightning + Grip", (76, 201, 240)),
]

def font(size, bold=False):
    for p, idx in [
        ("/System/Library/Fonts/Avenir Next.ttc", 8 if bold else 0),
        ("/System/Library/Fonts/Helvetica.ttc", 1 if bold else 0),
        ("/System/Library/Fonts/Supplemental/Arial Bold.ttf", 0),
    ]:
        if pathlib.Path(p).exists():
            try:
                return ImageFont.truetype(p, size, index=idx)
            except Exception:
                try:
                    return ImageFont.truetype(p, size)
                except Exception:
                    pass
    return ImageFont.load_default()

W, H = 1920, 1080
canvas = Image.new("RGB", (W, H), (10, 13, 20))
draw = ImageDraw.Draw(canvas)
f_title = font(22, True)
f_sub = font(14, False)

gap = 12
head_h = 56
cell_w = (W - gap * 3) // 2
cell_h = (H - gap * 3) // 2
img_h = cell_h - head_h

for i, (p, title, sub, accent) in enumerate(items):
    col = i % 2
    row = i // 2
    x = gap + col * (cell_w + gap)
    y = gap + row * (cell_h + gap)
    # Header plaque
    draw.rectangle([x, y, x + cell_w - 1, y + head_h - 1], fill=(14, 21, 37))
    draw.rectangle([x, y, x + cell_w - 1, y + cell_h - 1], outline=(38, 52, 82), width=2)
    draw.rectangle([x, y, x + 8, y + head_h - 1], fill=accent)
    draw.text((x + 20, y + 8), title, font=f_title, fill=(244, 239, 230))
    draw.text((x + 20, y + 34), sub, font=f_sub, fill=accent)
    im = Image.open(p).convert("RGB").resize((cell_w, img_h), Image.Resampling.LANCZOS)
    canvas.paste(im, (x, y + head_h))

canvas.save(out_path, "PNG")
print(f"WROTE {out_path} {canvas.size} {out_path.stat().st_size} B")
`;
    const compInfo = runPythonCompositor(pyCompare, [
      compOut,
      OLD_TOWN_PNG,
      newTownPath,
      oldHall.path,
      newHallPath,
    ]);
    console.log(`[upg-showcase] ${compInfo}`);
    shots.before_vs_after = {
      file: "upg_before_vs_after.png",
      path: compOut,
      bytes: fs.statSync(compOut).size,
      width: 1920,
      height: 1080,
      old_hall_before: oldHall,
    };
  }

  // Load CC0 download manifest if present
  let cc0Summary = null;
  const cc0JsonPath = path.join(OUT_DIR, "cc0_downloads.json");
  if (fs.existsSync(cc0JsonPath)) {
    const raw = JSON.parse(fs.readFileSync(cc0JsonPath, "utf-8"));
    cc0Summary = {
      count: raw.count,
      total_bytes: raw.total_bytes,
      total_mib: raw.total_mib,
      companion_bytes: raw.companion_bytes,
      by_pack: raw.by_pack,
      files: raw.files.map((f) => ({ relPath: f.relPath, actualBytes: f.actualBytes, url: f.url })),
    };
  }

  const timing = {
    task: "UPG-001 / NEON-002 Three.js v2.5 Upgrade",
    generated_at: new Date().toISOString(),
    gpu: gpuInfo,
    viewer_ready_ms: viewerReadyMs,
    cc0_downloads: cc0Summary,
    shots,
    socket_contacts: contactReport,
    console_errors: consoleErrors,
    console_warnings: consoleWarnings,
    failed_requests: failedRequests,
  };

  const timingPath = path.join(OUT_DIR, "timing.json");
  fs.writeFileSync(timingPath, JSON.stringify(timing, null, 2));
  console.log(`[upg-showcase] Wrote ${timingPath}`);
  console.log(`[upg-showcase] Console errors=${consoleErrors.length} warnings=${consoleWarnings.length} failed_requests=${failedRequests.length}`);
  if (consoleErrors.length) console.log("  ERRORS:", consoleErrors);
  if (consoleWarnings.length) console.log("  WARNINGS:", consoleWarnings);
  if (failedRequests.length) console.log("  FAILED:", failedRequests);

  await browser.close();
  server.close();

  if (consoleErrors.length > 0 || failedRequests.length > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
