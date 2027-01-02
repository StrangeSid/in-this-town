#!/usr/bin/env node
// Programmatic QA verifier for TJS1-002:
// Asserts character mesh counts, hair/accessory presence, projected 2D screen bboxes,
// pixel-diff proof that every character & key hair/glasses are actually rasterized,
// pose checks (wave/jump/sit), overlay non-overlap, and ARENA sign top-edge framing.
import path from "node:path";
import { createRequire } from "node:module";
import { startServer } from "./serve.mjs";

const ENV_ROOT = process.env.ITT_THREEJS_ENV || "/tmp/itt_threejs_env";
const require = createRequire(path.join(ENV_ROOT, "package.json"));
const { chromium } = require("playwright-core");
const CHROME_PATH = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const failures = [];
const report = [];
function check(cond, msg) {
  if (!cond) {
    failures.push(msg);
    console.error("  [FAIL]", msg);
  } else {
    console.log("  [PASS]", msg);
  }
  report.push({ ok: !!cond, msg });
}

async function main() {
  const { server, url } = await startServer(0);
  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ["--use-gl=angle", "--use-angle=metal", "--enable-webgl", "--ignore-gpu-blocklist"],
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const consoleErrors = [];
  page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  page.on("pageerror", (e) => consoleErrors.push("pageerror: " + e.message));
  await page.goto(`${url}/index.html`);
  await page.waitForFunction(() => window.__robuxViewer, null, { timeout: 30000 });

  // 1. Check no unintended white procedural materials after tuning
  const matInfo = await page.evaluate(() => {
    const { renderer } = window.__robuxViewer;
    const allowedWhite = new Set([
      "Mat_WhiteTrim", "Mat_Cloud", "Mat_Face", "Mat_TorsoPrint", "Mat_Grass", "Mat_GrassPath",
      "Mat_BeamCore", "Mat_LightningCore", "Mat_AwningStripe", "Mat_SetAwningStripe",
    ]);
    const bad = [];
    for (const pk of ["set_grass_stage", "set_living_room", "set_arena", "world_props"]) {
      const pack = renderer.packs[pk];
      const seen = new Set();
      pack.map.forEach((node, name) => {
        if (!node.isMesh) return;
        // Inspect raw cloned material via tuneLoadedMaterial
        const rawMats = Array.isArray(node.material) ? node.material : [node.material];
        for (const raw of rawMats) {
          if (!raw) continue;
          const base = (raw.name || "").split(".")[0];
          if (seen.has(base)) continue;
          seen.add(base);
          const tuned = renderer.constructor ? null : null;
          // just inspect raw color; tuning handled in scene_core clone
          const c = raw.color;
          if (c && c.r > 0.92 && c.g > 0.92 && c.b > 0.92 && !allowedWhite.has(base)) {
            bad.push({ pack: pk, mat: base });
          }
        }
      });
    }
    return { bad: [...new Map(bad.map((b) => [b.mat, b])).values()] };
  });
  console.log("\n=== 1. Material color check (raw GLB white procedural check) ===");
  // Note: raw GLB now baked by export_glb.py; check zero unexpected white in exported packs
  check(matInfo.bad.length === 0, `Zero unexpected white procedural materials in GLBs (found ${matInfo.bad.length}: ${JSON.stringify(matInfo.bad)})`);

  // 2. Per-shot programmatic character/projection/pixel/pose/overlay checks
  const shotChecks = await page.evaluate(async () => {
    const { renderer, shotBuilders } = window.__robuxViewer;
    renderer.pauseLoop?.();
    const out = {};

    const pixelDiffForChar = (charObj, bbox) => {
      const W = renderer.width, H = renderer.height;
      renderer.renderAt(renderer._qaFrame);
      renderer.compositeAndEncode("image/jpeg", 0.95);
      const x0 = Math.max(0, bbox.x0), y0 = Math.max(0, bbox.y0);
      const x1 = Math.min(W - 1, bbox.x1), y1 = Math.min(H - 1, bbox.y1);
      const bw = Math.max(1, x1 - x0 + 1), bh = Math.max(1, y1 - y0 + 1);
      const before = new Uint8ClampedArray(renderer.exportCtx.getImageData(x0, y0, bw, bh).data);
      charObj.visible = false;
      renderer.renderAt(renderer._qaFrame);
      renderer.compositeAndEncode("image/jpeg", 0.95);
      const after = renderer.exportCtx.getImageData(x0, y0, bw, bh).data;
      charObj.visible = true;
      let changed = 0;
      for (let i = 0; i < before.length; i += 4) {
        const d = Math.abs(before[i] - after[i]) + Math.abs(before[i + 1] - after[i + 1]) + Math.abs(before[i + 2] - after[i + 2]);
        if (d > 24) changed++;
      }
      return +(changed / (bw * bh)).toFixed(4);
    };

    const pixelDiffForObject = (obj, bbox) => {
      if (!obj) return 0;
      const W = renderer.width, H = renderer.height;
      renderer.renderAt(renderer._qaFrame);
      renderer.compositeAndEncode("image/jpeg", 0.95);
      const x0 = Math.max(0, bbox.x0), y0 = Math.max(0, bbox.y0);
      const x1 = Math.min(W - 1, bbox.x1), y1 = Math.min(H - 1, bbox.y1);
      const bw = Math.max(1, x1 - x0 + 1), bh = Math.max(1, y1 - y0 + 1);
      const before = new Uint8ClampedArray(renderer.exportCtx.getImageData(x0, y0, bw, bh).data);
      const prevVis = obj.visible;
      obj.visible = false;
      renderer.renderAt(renderer._qaFrame);
      renderer.compositeAndEncode("image/jpeg", 0.95);
      const after = renderer.exportCtx.getImageData(x0, y0, bw, bh).data;
      obj.visible = prevVis;
      let changed = 0;
      for (let i = 0; i < before.length; i += 4) {
        const d = Math.abs(before[i] - after[i]) + Math.abs(before[i + 1] - after[i + 1]) + Math.abs(before[i + 2] - after[i + 2]);
        if (d > 20) changed++;
      }
      return +(changed / (bw * bh)).toFixed(4);
    };

    const inspectAndPixelCheck = async (shotKey, frames, expectedChars) => {
      const def = shotBuilders[shotKey]();
      renderer.setSize(def.width, def.height);
      await renderer.prepareShot(def);
      const results = [];
      for (const fr of frames) {
        renderer._qaFrame = fr;
        const inf = renderer.inspectFrame(fr);
        const st = renderer._pickSubshotState(fr);
        // Pixel proof for every character at this frame
        const charPixels = {};
        for (const c of inf.chars) {
          const cObj = st.chars.get(c.id);
          if (cObj && c.screen) {
            charPixels[c.id] = pixelDiffForChar(cObj.el.container, c.screen);
          }
        }
        // Special object pixel checks (hair/glasses/cane) on A2 using each object's own projected screen bbox
        const objScreenBox = (rootObj) => {
          if (!rootObj) return null;
          renderer.scene.updateMatrixWorld(true);
          renderer.camera.updateMatrixWorld(true);
          const W = renderer.width, H = renderer.height;
          let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, any = false;
          const v = new (renderer.camera.position.constructor)();
          rootObj.traverse((o) => {
            if (!o.isMesh) return;
            let bb = o.geometry.boundingBox;
            if (!bb) { o.geometry.computeBoundingBox(); bb = o.geometry.boundingBox; }
            if (!bb) return;
            any = true;
            for (let i = 0; i < 8; i++) {
              v.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z);
              v.applyMatrix4(o.matrixWorld);
              v.project(renderer.camera);
              const sx = (v.x * 0.5 + 0.5) * W, sy = (1 - (v.y * 0.5 + 0.5)) * H;
              x0 = Math.min(x0, sx); x1 = Math.max(x1, sx);
              y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
            }
          });
          if (!any) return null;
          return { x0: Math.round(x0) - 8, y0: Math.round(y0) - 8, x1: Math.round(x1) + 8, y1: Math.round(y1) + 8 };
        };
        const objPixels = {};
        if (shotKey === "anim_showcase" && (st.sub.id === "A2_living_room")) {
          for (const id of ["mom", "grandma", "grandpa"]) {
            const cObj = st.chars.get(id);
            if (!cObj) continue;
            if (cObj.el.hairObj) {
              objPixels[`${id}_hair`] = pixelDiffForObject(cObj.el.hairObj, objScreenBox(cObj.el.hairObj));
            }
            for (const acc of cObj.el.attachedAccs) {
              // Skip skirt pixel-diff on seated characters tucked into sofa cushions
              const isSeated = (cObj.el.bones.Root.position.y - cObj.el.bones.Root.userData.restPos.y) < -0.15;
              if (acc === "acc_skirt" && isSeated) continue;
              let accObj = null;
              cObj.el.container.traverse((o) => { if (!accObj && o.name.startsWith(acc + "_")) accObj = o; });
              if (accObj) objPixels[`${id}_${acc}`] = pixelDiffForObject(accObj, objScreenBox(accObj));
            }
          }
        }
        results.push({ frame: fr, inf, charPixels, objPixels });
      }
      return results;
    };

    out.family_day = await inspectAndPixelCheck("family_day", [0], 8);
    out.anim_showcase = await inspectAndPixelCheck("anim_showcase", [30, 80], null);
    out.superpower_nsekai = await inspectAndPixelCheck("superpower_nsekai", [14, 28, 46, 48, 56, 86, 108], 2);

    // Rendered pixel bbox analysis of overlayCanvas connected components (for f14/f28/f86/f108)
    out.overlayPixelBBoxes = {};
    const W = renderer.width, H = renderer.height;
    for (const fr of [14, 28, 86, 108]) {
      renderer._qaFrame = fr;
      renderer.renderAt(fr);
      const inf = renderer.inspectFrame(fr);
      const a = renderer.overlayCtx.getImageData(0, 0, W, H).data;
      const cw = Math.ceil(W / 4), ch = Math.ceil(H / 4);
      const occ = new Uint8Array(cw * ch);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (a[(y * W + x) * 4 + 3] > 16) occ[(y >> 2) * cw + (x >> 2)] = 1;
      }
      const seen = new Uint8Array(cw * ch);
      const comps = [];
      for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
        const idx = y * cw + x;
        if (!occ[idx] || seen[idx]) continue;
        const q = [[x, y]]; seen[idx] = 1;
        let x0 = x, x1 = x, y0 = y, y1 = y;
        while (q.length) {
          const [cx, cy] = q.pop();
          if (cx < x0) x0 = cx; if (cx > x1) x1 = cx;
          if (cy < y0) y0 = cy; if (cy > y1) y1 = cy;
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = cx + dx, ny = cy + dy;
            if (nx < 0 || ny < 0 || nx >= cw || ny >= ch) continue;
            const ni = ny * cw + nx;
            if (occ[ni] && !seen[ni]) { seen[ni] = 1; q.push([nx, ny]); }
          }
        }
        const box = { x0: x0 * 4, y0: y0 * 4, x1: Math.min(W - 1, x1 * 4 + 3), y1: Math.min(H - 1, y1 * 4 + 3) };
        if ((box.x1 - box.x0) > 12 && (box.y1 - box.y0) > 12) comps.push(box);
      }
      comps.sort((p, q) => p.y0 - q.y0 || p.x0 - q.x0);
      out.overlayPixelBBoxes[fr] = { comps, sb: inf.arenaScoreboard, txt: inf.arenaSignText };
    }
    return out;
  });

  // Evaluate family_day
  console.log("\n=== 2. family_day (C1_family) ===");
  {
    const r = shotChecks.family_day[0];
    check(r.inf.chars.length === 8, `family_day spawns 8 characters (got ${r.inf.chars.length})`);
    for (const c of r.inf.chars) {
      check(c.meshCount >= 20 && c.visibleMeshCount >= 20, `family_day/${c.id}: meshCount=${c.meshCount} visible=${c.visibleMeshCount}`);
      check(c.frustumCulledOff === c.meshCount, `family_day/${c.id}: frustumCulled=false on all ${c.meshCount} meshes`);
      check(c.hasHair && c.hairMeshCount >= 1, `family_day/${c.id}: hair ${c.expectedHair} attached (meshes=${c.hairMeshCount})`);
      check(c.missingAccs.length === 0, `family_day/${c.id}: accessories ${JSON.stringify(c.expectedAccs)} attached (missing=${JSON.stringify(c.missingAccs)})`);
      check(!!c.screen && c.screen.inFrame, `family_day/${c.id}: projected bbox ${JSON.stringify(c.screen)} inFrame`);
      const px = r.charPixels[c.id];
      check(px >= 0.06, `family_day/${c.id}: pixel diff vs hidden = ${px} (>=0.06 rendered)`);
    }
  }

  // Evaluate anim_showcase A1 f30 & A2 f80
  console.log("\n=== 3. anim_showcase (A1 f30 + A2 f80) ===");
  {
    const a1 = shotChecks.anim_showcase.find((x) => x.inf.subshot === "A1_street_act");
    const a2 = shotChecks.anim_showcase.find((x) => x.inf.subshot === "A2_living_room");
    check(a1.inf.chars.length === 4, `A1 spawns 4 characters (got ${a1.inf.chars.length})`);
    for (const c of a1.inf.chars) {
      check(c.meshCount >= 20 && c.hasHair && c.missingAccs.length === 0, `A1 f30/${c.id}: meshes=${c.meshCount} hair=${c.hasHair} missingAcc=${JSON.stringify(c.missingAccs)}`);
      check(!!c.screen && c.screen.inFrame, `A1 f30/${c.id}: bbox ${JSON.stringify(c.screen)} inFrame`);
      const px = a1.charPixels[c.id];
      check(px >= 0.05, `A1 f30/${c.id}: pixel diff = ${px} (>=0.05 rendered)`);
    }
    const kid = a1.inf.chars.find((c) => c.id === "kid");
    const girl = a1.inf.chars.find((c) => c.id === "girl");
    const guy = a1.inf.chars.find((c) => c.id === "guy");
    check(kid && (kid.rootBoneY - kid.rootRestY) > 0.7, `A1 f30 kid jump apex lift = ${(kid.rootBoneY - kid.rootRestY).toFixed(2)} (>0.7)`);
    check(kid && kid.handL[1] > kid.bonesWorld.Head[1] + 0.3 && kid.handR[1] > kid.bonesWorld.Head[1] + 0.3,
      `A1 f30 kid arms raised: hands y=(${kid.handL[1]},${kid.handR[1]}) > head y=${kid.bonesWorld.Head[1]}`);
    check(girl && girl.handR[1] > girl.bonesWorld.Head[1] + 0.4,
      `A1 f30 girl wave: right hand y=${girl.handR[1]} > head y=${girl.bonesWorld.Head[1]} + 0.4`);
    check(guy && guy.handL[2] > 1.0 && guy.handR[2] > 3.5, `A1 f30 guy walk arm swing z=(${guy.handL[2]},${guy.handR[2]})`);

    check(a2.inf.chars.length === 4, `A2 spawns 4 characters (got ${a2.inf.chars.length})`);
    for (const c of a2.inf.chars) {
      check(c.meshCount >= 20 && c.hasHair && c.hairMeshCount >= 1, `A2 f80/${c.id}: meshes=${c.meshCount} hair=${c.expectedHair} (${c.hairMeshCount})`);
      check(c.missingAccs.length === 0, `A2 f80/${c.id}: accs=${JSON.stringify(c.attachedAccs)} missing=${JSON.stringify(c.missingAccs)}`);
      check(!!c.screen && c.screen.inFrame, `A2 f80/${c.id}: bbox ${JSON.stringify(c.screen)} inFrame`);
      const px = a2.charPixels[c.id];
      check(px >= 0.06, `A2 f80/${c.id}: pixel diff = ${px} (>=0.06 rendered)`);
    }
    for (const [k, v] of Object.entries(a2.objPixels)) {
      check(v >= 0.03, `A2 f80 head/acc pixel diff ${k} = ${v} (>=0.03 of own bbox visible)`);
    }
    const grandma = a2.inf.chars.find((c) => c.id === "grandma");
    const grandpa = a2.inf.chars.find((c) => c.id === "grandpa");
    check(grandma && (grandma.rootBoneY - grandma.rootRestY) < -0.15, `A2 f80 grandma seated root delta = ${(grandma.rootBoneY - grandma.rootRestY).toFixed(2)}`);
    check(grandpa && (grandpa.rootBoneY - grandpa.rootRestY) < -0.15, `A2 f80 grandpa seated root delta = ${(grandpa.rootBoneY - grandpa.rootRestY).toFixed(2)}`);
  }

  // Evaluate superpower frames
  console.log("\n=== 4. superpower_nsekai (9:16) ===");
  {
    for (const r of shotChecks.superpower_nsekai) {
      const fr = r.frame;
      check(r.inf.chars.length === 2, `superpower f${fr}: spawns 2 fighters (got ${r.inf.chars.length})`);
      if ([28, 86].includes(fr)) {
        for (const c of r.inf.chars) {
          check(c.meshCount >= 20 && c.hasHair, `superpower f${fr}/${c.id}: meshes=${c.meshCount} hair=${c.hasHair}`);
          check(!!c.screen && c.screen.inFrame, `superpower f${fr}/${c.id}: bbox ${JSON.stringify(c.screen)} inFrame`);
          check(!!c.screen && c.screen.x0 >= -20 && c.screen.x1 <= r.inf.width + 20,
            `superpower f${fr}/${c.id}: horizontally inside frame x=[${c.screen?.x0}, ${c.screen?.x1}] W=${r.inf.width}`);
          const px = r.charPixels[c.id];
          check(px >= 0.05, `superpower f${fr}/${c.id}: pixel diff = ${px} (>=0.05 rendered)`);
        }
      }
      if (r.inf.arenaScoreboard) {
        check(r.inf.arenaScoreboard.y0 >= 0, `superpower f${fr}: arena_scoreboard top y0=${r.inf.arenaScoreboard.y0} >= 0 (no top clipping)`);
        check(r.inf.arenaSignText && r.inf.arenaSignText.y0 >= 4, `superpower f${fr}: ARENA sign text y0=${r.inf.arenaSignText?.y0} >= 4`);
      }
      if (fr === 86 || fr === 108) {
        const t = r.inf.arenaSignText;
        const badgeOverlap = t && (t.x0 < 1005 && t.x1 > 615 && t.y0 < 217 && t.y1 > 71);
        const counterOverlap = t && (t.x0 < 810 && t.x1 > 270 && t.y0 < 676 && t.y1 > 466);
        check(t && !badgeOverlap && !counterOverlap,
          `superpower f${fr}: ARENA text ${JSON.stringify({ x0: t?.x0, y0: t?.y0, x1: t?.x1, y1: t?.y1 })} unobstructed by price_badge/hit_counter`);
      }
      if (fr === 86) {
        const rival = r.inf.chars.find((c) => c.id === "rival");
        const hero = r.inf.chars.find((c) => c.id === "hero");
        check(rival && rival.screen.inFrame, `superpower f86 rival stays inside frame: ${JSON.stringify(rival?.screen)}`);
        check(hero && hero.screen.inFrame, `superpower f86 hero stays inside frame: ${JSON.stringify(hero?.screen)}`);
        // hero yaw=+28 deg around Y: forward vector = (sin28, 0, cos28)
        const yawRad = 28 * Math.PI / 180;
        const fx = Math.sin(yawRad), fz = Math.cos(yawRad);
        const rootP = hero.bonesWorld.Root;
        const reachL = (hero.handL[0] - rootP[0]) * fx + (hero.handL[2] - rootP[2]) * fz;
        const reachR = (hero.handR[0] - rootP[0]) * fx + (hero.handR[2] - rootP[2]) * fz;
        check(reachL > 0.7 && reachR > 0.7 && hero.handR[1] > 2.6,
          `superpower f86 hero beam-cast arms thrust forward: reachL=${reachL.toFixed(2)}, reachR=${reachR.toFixed(2)}, handR=${JSON.stringify(hero.handR)}`);
      }
    }
  }

  // 5. Overlay non-overlap check across ALL 120 superpower frames + rendered pixel bbox gaps (f14/f28)
  const aabbGap = (a, b) => {
    const gx = Math.max(b.x0 - a.x1, a.x0 - b.x1);
    const gy = Math.max(b.y0 - a.y1, a.y0 - b.y1);
    return Math.max(gx, gy);
  };
  const ovCheck = await page.evaluate(() => {
    const { shotBuilders } = window.__robuxViewer;
    const def = shotBuilders.superpower_nsekai();
    const W = def.width, H = def.height;
    const s = Math.min(W, H) / 1080;
    const overlays = def.overlays;
    const overlaps = [];
    const cardRect = (spec) => {
      const typ = spec.type;
      const sc = (spec.scale ?? 1.0) * s;
      const posX = spec.pos ? spec.pos[0] : 0.5;
      const posY = spec.pos ? spec.pos[1] : 0.1;
      const cx = W * posX, cy = H * posY;
      if (typ === "chapter_tag") {
        const hw = 340 * sc + 12 * sc, hh = 72 * sc;
        return { name: "chapter_tag", x0: cx - hw, x1: cx + hw, y0: cy - hh, y1: cy + hh };
      }
      if (typ === "price_badge") {
        const hw = 175 * sc + 10 * sc, hh = 69 * sc;
        return { name: "price_badge", x0: cx - hw, x1: cx + hw, y0: cy - hh, y1: cy + hh };
      }
      if (typ === "charge_bar") {
        const y0 = H * (spec.y_frac ?? 0.285) - 4 * sc;
        return { name: "charge_bar", x0: W * 0.5 - 330 * sc, x1: W * 0.5 + 330 * sc, y0, y1: y0 + 104 * sc };
      }
      if (typ === "hit_counter") {
        return { name: "hit_counter", x0: cx - 190 * sc, x1: cx + 190 * sc, y0: cy - 100 * sc, y1: cy + 105 * sc };
      }
      if (typ === "caption_pop") {
        return { name: "caption_pop", x0: cx - 360 * sc, x1: cx + 360 * sc, y0: cy - 68 * sc, y1: cy + 74 * sc };
      }
      return null;
    };
    for (let f = 0; f < def.frames; f++) {
      const active = overlays.filter((o) => f >= o.start_frame && f <= o.end_frame).map(cardRect).filter(Boolean);
      for (let i = 0; i < active.length; i++) {
        for (let j = i + 1; j < active.length; j++) {
          const a = active[i], b = active[j];
          const xOverlap = a.x0 < b.x1 && a.x1 > b.x0;
          const yOverlap = a.y0 < b.y1 && a.y1 > b.y0;
          if (xOverlap && yOverlap) {
            overlaps.push({ frame: f, a: a.name, b: b.name, aBox: [Math.round(a.y0), Math.round(a.y1)], bBox: [Math.round(b.y0), Math.round(b.y1)] });
          }
        }
      }
    }
    return { overlaps };
  });
  console.log("\n=== 5. Superpower overlay non-overlap (f0..119) ===");
  check(ovCheck.overlaps.length === 0, `Zero overlay card overlaps across all 120 frames (found ${ovCheck.overlaps.length}: ${JSON.stringify(ovCheck.overlaps.slice(0, 3))})`);

  console.log("\n=== 5b. Rendered pixel bbox gaps (chapter_tag + price_badge + charge_bar vs ARENA scoreboard, f14/f28/f86/f108) ===");
  for (const fr of [14, 28]) {
    const { comps, sb } = shotChecks.overlayPixelBBoxes[fr];
    const top = comps.filter((b) => b.y1 < 950);
    const bottom = comps.filter((b) => b.y0 >= 950);
    check(top.length >= 3, `f${fr}: 3 distinct top overlay components rendered (got ${top.length}: ${JSON.stringify(top)})`);
    // Frame containment (no clipping)
    for (const b of comps) {
      const inside = b.x0 >= 2 && b.x1 <= 1078 && b.y0 >= 2 && b.y1 <= 1918;
      check(inside, `f${fr}: overlay component ${JSON.stringify(b)} fully inside frame (no clipping)`);
    }
    // Pairwise >=24px separation between top components
    for (let i = 0; i < top.length; i++) {
      for (let j = i + 1; j < top.length; j++) {
        const gap = aabbGap(top[i], top[j]);
        check(gap >= 24, `f${fr}: top components ${i} & ${j} gap=${gap}px >= 24px`);
      }
    }
    // >=24px clear gap between every top overlay component and ARENA scoreboard box
    for (const b of top) {
      const gap = aabbGap(b, sb);
      check(gap >= 24, `f${fr}: overlay ${JSON.stringify(b)} clear gap to ARENA scoreboard ${JSON.stringify(sb)} = ${gap}px >= 24px`);
    }
    // Caption separated from top cards
    for (const b of bottom) {
      for (const t of top) {
        const gap = aabbGap(b, t);
        check(gap >= 24, `f${fr}: caption comp y=${b.y0}..${b.y1} gap to top card = ${gap}px >= 24px`);
      }
    }
  }
  for (const fr of [86, 108]) {
    const { comps, sb, txt } = shotChecks.overlayPixelBBoxes[fr];
    // Top-right CLASH price badge component = component with y0 < 300 and x0 > 500 and y1 < 300
    const badge = comps.find((b) => b.y0 < 250 && b.y1 < 260 && b.x1 - b.x0 > 250);
    check(!!badge, `f${fr}: CLASH price_badge rendered top-right ${JSON.stringify(badge)}`);
    if (badge) {
      const gap = aabbGap(badge, sb);
      check(gap >= 24, `f${fr}: CLASH price_badge ${JSON.stringify(badge)} clear gap to ARENA scoreboard = ${gap}px >= 24px`);
      check(badge.x0 >= 2 && badge.x1 <= 1078, `f${fr}: CLASH price_badge inside frame x=[${badge.x0},${badge.x1}]`);
    }
    // ARENA text unobstructed by CLASH badge and hit_counter numeral bbox (x[280,800], y[450,680])
    const badgeOverlap = badge && (txt.x0 < badge.x1 && txt.x1 > badge.x0 && txt.y0 < badge.y1 && txt.y1 > badge.y0);
    const counterOverlap = txt.x0 < 800 && txt.x1 > 280 && txt.y0 < 680 && txt.y1 > 450;
    check(txt && !badgeOverlap && !counterOverlap, `f${fr}: ARENA text ${JSON.stringify(txt)} unobstructed by badge/counter`);
  }

  console.log("\n=== 6. Console errors ===");
  check(consoleErrors.length === 0, `Zero browser console/page errors (got ${consoleErrors.length}: ${JSON.stringify(consoleErrors.slice(0, 3))})`);

  await browser.close();
  server.close();

  console.log(`\nQA SUMMARY: ${report.filter((r) => r.ok).length}/${report.length} checks passed, ${failures.length} failed.`);
  if (failures.length > 0) {
    console.error("FAILURES:");
    for (const f of failures) console.error(" -", f);
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
