#!/usr/bin/env node
// Deterministic headless Chrome (WebGL2 Metal/ANGLE) render driver for
// "In This Town: The Levitation Sneeze" — 195f @ 30fps, 1080x1920 9:16.
// Usage:
//   node tools/threejs/render_voxel.mjs                     (full 195f render -> MP4 + sheet + 16:9 diorama + timing.json)
//   node tools/threejs/render_voxel.mjs --mode preview      (fast key beats + 16:9 diorama -> /tmp/voxel_preview)
import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { startServer } from "./serve.mjs";

const ENV_ROOT = process.env.ITT_THREEJS_ENV || "/tmp/itt_threejs_env";
const require = createRequire(path.join(ENV_ROOT, "package.json"));
const { chromium } = require("playwright-core");

const CHROME_PATH = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const DEFAULT_OUT = "/Users/sid/.gemini/antigravity/brain/b56a8c8b-9b13-4c72-a8ea-ee636f579aa7/voxel-samples";
const PYTHON_BIN = fs.existsSync("/Users/sid/Documents/proj/robux/.venv/bin/python")
  ? "/Users/sid/Documents/proj/robux/.venv/bin/python"
  : "python3";

const TOTAL_FRAMES = 195;
const FPS = 30;
const WIDTH = 1080;
const HEIGHT = 1920;

const BEATS = [
  [12, "f012 | S1 · Clean Dusk Corner"],
  [42, "f042 | S1 · Milo 2-Step Walk + Radio"],
  [62, "f062 | S2 · Anticipation (-14° + Frozen Motes)"],
  [82, "f082 | S3 · ACHOO! Shockwave + Cyan Lamp"],
  [105, "f105 | S3 · 22 Tiles Levitate + 120 Sparks"],
  [128, "f128 | S4 · Low-Angle Hero + Floating Blocks"],
  [148, "f148 | S4 · Snap-Back Impact + Deadpan"],
  [182, "f182 | S5 · Caption Hold + Cyan Embers"],
];

const argv = process.argv.slice(2);
function getArg(flag, def = null) {
  const i = argv.indexOf(flag);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : def;
}
const MODE = getArg("--mode", "full");
const OUT_DIR = getArg("--out", MODE === "preview" ? "/tmp/voxel_preview" : DEFAULT_OUT);

function pct(arr, p) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const idx = Math.min(s.length - 1, Math.max(0, Math.floor((p / 100) * s.length)));
  return s[idx];
}
function stats(arr) {
  if (!arr.length) return { avg: 0, p50: 0, p95: 0, min: 0, max: 0, sum: 0, n: 0 };
  const sum = arr.reduce((a, b) => a + b, 0);
  return {
    avg: +(sum / arr.length).toFixed(3),
    p50: +pct(arr, 50).toFixed(3),
    p95: +pct(arr, 95).toFixed(3),
    min: +Math.min(...arr).toFixed(3),
    max: +Math.max(...arr).toFixed(3),
    sum: +sum.toFixed(2),
    n: arr.length,
  };
}
function decodeDataUrl(dataUrl) {
  const idx = dataUrl.indexOf(",");
  return Buffer.from(dataUrl.slice(idx + 1), "base64");
}

function runFfmpegPipe(outMp4, fps, frameBuffers) {
  return new Promise((resolve, reject) => {
    const args = [
      "-y", "-v", "error",
      "-f", "image2pipe",
      "-vcodec", "mjpeg",
      "-framerate", String(fps),
      "-i", "-",
      "-vf", "scale=in_range=full:out_range=limited,format=yuv420p",
      "-c:v", "libx264",
      "-pix_fmt", "yuv420p",
      "-color_range", "tv",
      "-r", String(fps),
      "-crf", "15",
      "-preset", "medium",
      "-movflags", "+faststart",
      outMp4,
    ];
    const proc = spawn("ffmpeg", args, { stdio: ["pipe", "pipe", "pipe"] });
    let stderr = "";
    proc.stderr.on("data", (d) => { stderr += d.toString(); });
    proc.on("error", reject);
    proc.on("close", (code) => {
      if (code === 0) resolve(outMp4);
      else reject(new Error(`ffmpeg failed (${code}): ${stderr}`));
    });
    (async () => {
      for (const buf of frameBuffers) {
        if (!proc.stdin.write(buf)) {
          await new Promise((res) => proc.stdin.once("drain", res));
        }
      }
      proc.stdin.end();
    })().catch(reject);
  });
}

function runFfprobe(filePath) {
  return new Promise((resolve) => {
    const proc = spawn("ffprobe", [
      "-v", "error", "-select_streams", "v:0",
      "-show_entries", "stream=codec_name,pix_fmt,width,height,r_frame_rate,avg_frame_rate,nb_frames,duration",
      "-of", "json", filePath,
    ]);
    let out = "";
    proc.stdout.on("data", (d) => { out += d.toString(); });
    proc.on("close", () => {
      try {
        const j = JSON.parse(out);
        resolve(j.streams?.[0] || null);
      } catch (_) { resolve(null); }
    });
  });
}

function buildVerticalSheetFromVideo(mp4Path, outPng, beats, cols = 4, tileW = 360, tileH = 640) {
  const py = `
import pathlib, subprocess, sys, tempfile
from PIL import Image, ImageDraw, ImageFont

mp4 = pathlib.Path(sys.argv[1])
out_png = pathlib.Path(sys.argv[2])
beats = [tuple(x.split("||", 1)) for x in sys.argv[3:]]
cols, tile_w, tile_h = 4, 360, 640

def font(size, bold=True):
    for p, idx in [
        ("/System/Library/Fonts/Avenir Next.ttc", 8 if bold else 0),
        ("/System/Library/Fonts/Supplemental/Arial Bold.ttf", 0),
        ("/System/Library/Fonts/Helvetica.ttc", 1 if bold else 0),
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

rows = (len(beats) + cols - 1) // cols
label_h = 38
gap = 10
W = cols * tile_w + (cols + 1) * gap
H = rows * (tile_h + label_h) + (rows + 1) * gap
canvas = Image.new("RGB", (W, H), (16, 17, 31))
draw = ImageDraw.Draw(canvas)
f = font(13, bold=True)

with tempfile.TemporaryDirectory(prefix="voxel_sheet_") as td:
    td_p = pathlib.Path(td)
    for i, (fr, lbl) in enumerate(beats):
        fp = td_p / f"f{int(fr):03d}.png"
        subprocess.run([
            "ffmpeg", "-y", "-v", "error", "-i", str(mp4),
            "-vf", f"select=eq(n\\\\,{int(fr)})", "-vframes", "1", str(fp),
        ], check=True)
        im = Image.open(fp).convert("RGB").resize((tile_w, tile_h), Image.LANCZOS)
        x = gap + (i % cols) * (tile_w + gap)
        y = gap + (i // cols) * (tile_h + label_h + gap)
        canvas.paste(im, (x, y))
        draw.rectangle([x, y + tile_h, x + tile_w - 1, y + tile_h + label_h - 1], fill=(18, 19, 34))
        draw.rectangle([x + 8, y + tile_h + 9, x + 14, y + tile_h + label_h - 9], fill=(56, 228, 240))
        draw.text((x + 22, y + tile_h + 11), lbl, fill=(244, 239, 228), font=f)

canvas.save(out_png)
print(f"[sheet] wrote {out_png} {canvas.size}")
`;
  const args = ["-c", py, mp4Path, outPng, ...beats.map(([fr, lbl]) => `${fr}||${lbl}`)];
  const res = spawnSync(PYTHON_BIN, args, { encoding: "utf-8" });
  if (res.stdout) process.stdout.write(res.stdout);
  if (res.stderr) process.stderr.write(res.stderr);
  if (res.status !== 0) throw new Error(`Sheet builder failed (${res.status})`);
}

function buildPreviewSheetFromDir(frameDir, outPng, beats, cols = 4, tileW = 360, tileH = 640) {
  const py = `
import pathlib, sys
from PIL import Image, ImageDraw, ImageFont

frame_dir = pathlib.Path(sys.argv[1])
out_png = pathlib.Path(sys.argv[2])
beats = [tuple(x.split("||", 1)) for x in sys.argv[3:]]
cols, tile_w, tile_h = 4, 360, 640

def font(size, bold=True):
    for p, idx in [
        ("/System/Library/Fonts/Avenir Next.ttc", 8 if bold else 0),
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

rows = (len(beats) + cols - 1) // cols
label_h = 38
gap = 10
W = cols * tile_w + (cols + 1) * gap
H = rows * (tile_h + label_h) + (rows + 1) * gap
canvas = Image.new("RGB", (W, H), (16, 17, 31))
draw = ImageDraw.Draw(canvas)
f = font(13, bold=True)

for i, (fr, lbl) in enumerate(beats):
    fp = frame_dir / f"beat_f{int(fr):03d}.jpg"
    if not fp.exists():
        fp = frame_dir / f"beat_f{int(fr):03d}.png"
    im = Image.open(fp).convert("RGB").resize((tile_w, tile_h), Image.LANCZOS)
    x = gap + (i % cols) * (tile_w + gap)
    y = gap + (i // cols) * (tile_h + label_h + gap)
    canvas.paste(im, (x, y))
    draw.rectangle([x, y + tile_h, x + tile_w - 1, y + tile_h + label_h - 1], fill=(18, 19, 34))
    draw.rectangle([x + 8, y + tile_h + 9, x + 14, y + tile_h + label_h - 9], fill=(56, 228, 240))
    draw.text((x + 22, y + tile_h + 11), lbl, fill=(244, 239, 228), font=f)

canvas.save(out_png)
print(f"[preview sheet] wrote {out_png} {canvas.size}")
`;
  const args = ["-c", py, frameDir, outPng, ...beats.map(([fr, lbl]) => `${fr}||${lbl}`)];
  const res = spawnSync(PYTHON_BIN, args, { encoding: "utf-8" });
  if (res.stdout) process.stdout.write(res.stdout);
  if (res.stderr) process.stderr.write(res.stderr);
  if (res.status !== 0) throw new Error(`Preview sheet failed (${res.status})`);
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const { server, url } = await startServer(0);
  console.log(`[render_voxel] Server at ${url} (mode=${MODE}, out=${OUT_DIR})`);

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
  const page = await browser.newPage({ viewport: { width: 1280, height: 840 } });
  page.on("console", (msg) => {
    const text = msg.text();
    if (msg.type() === "error") {
      consoleErrors.push(text);
      console.error("[browser console.error]", text);
    } else if (msg.type() === "warning") {
      consoleWarnings.push(text);
      console.warn("[browser console.warn]", text);
    }
  });
  page.on("pageerror", (err) => {
    consoleErrors.push(`pageerror: ${err.message}`);
    console.error("[browser pageerror]", err.message);
  });
  page.on("requestfailed", (req) => failedRequests.push(`${req.url()} (${req.failure()?.errorText})`));
  page.on("response", (res) => {
    if (res.status() >= 400) failedRequests.push(`${res.status()} ${res.url()}`);
  });

  const tNav = performance.now();
  await page.goto(`${url}/voxel.html`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.__robuxViewer && window.__gpuInfo, null, { timeout: 60000 });
  const viewerReadyMs = Math.round(performance.now() - tNav);
  const gpuInfo = await page.evaluate(() => window.__gpuInfo);
  console.log(`[render_voxel] GPU: ${gpuInfo.vendor} | ${gpuInfo.renderer} | WebGL2=${gpuInfo.isWebGL2} (ready ${viewerReadyMs}ms)`);

  // Prepare deterministic 1080x1920 capture mode + palette/stats audit
  const meta = await page.evaluate(async () => {
    window.__robuxViewer.pauseLoop();
    const { exp } = window.__robuxViewer;
    exp.overlaysEnabled = true;
    exp.useOrbit = false;
    exp.freezeCamera = false;
    exp.setSize(1080, 1920);
    exp.renderFrame(0);
    const paletteAudit = exp.paletteAudit;
    const sceneStats = exp.measureSceneStats();
    const geometryQa = exp.validateAllSceneGeometries();
    const proportionQa = exp.measureCharacterProportions();
    // Verify scooter bbox (-18..-12, 0..8, 9..12 voxels) is outside S4-S5 frustum & safe zone on f128/f148/f182
    const scooterVox = [[-18,0,9],[-12,8,9],[-18,0,12],[-12,0,12],[-18,8,12],[-12,8,12]];
    const scooterClearance = {};
    for (const fTest of [128, 148, 182]) {
      exp.renderFrame(fTest);
      const cam = exp.camera;
      cam.updateMatrixWorld();
      const camPos = cam.position.clone();
      const fwd = exp.lastLook.clone().sub(camPos).normalize();
      let anyInFrustum = false;
      let anyInSafeZone = false;
      for (const [vx, vy, vz] of scooterVox) {
        const p = camPos.clone().set(vx * 0.25, vy * 0.25, vz * 0.25);
        const ndc = p.clone().project(cam);
        const inFront = p.sub(camPos).dot(fwd) > 0;
        if (inFront && Math.abs(ndc.x) <= 1.0 && Math.abs(ndc.y) <= 1.0) anyInFrustum = true;
        if (inFront && Math.abs(ndc.x) <= 0.71 && Math.abs(ndc.y) <= 0.5) anyInSafeZone = true;
      }
      scooterClearance[`f${fTest}`] = { anyInFrustum, anyInSafeZone };
    }
    // Verify f082 shockwave instance colors are HDR cyan (not black)
    exp.renderFrame(82);
    const shockColors = [];
    for (let i = exp.shockwaveStart; i < exp.shockwaveStart + 4; i++) {
      const c = new (exp._cCyan.constructor)();
      exp.emissiveDynMesh.getColorAt(i, c);
      shockColors.push([+c.r.toFixed(3), +c.g.toFixed(3), +c.b.toFixed(3)]);
    }
    return { paletteAudit, sceneStats, geometryQa, proportionQa, shockColors, scooterClearance };
  });
  console.log(
    `[render_voxel] Palette: ${meta.paletteAudit.totalUniqueUsed}/${meta.paletteAudit.paletteCeiling} unique ` +
    `(matte=${meta.paletteAudit.matteUsedCount}, emissive=${meta.paletteAudit.emissiveUsedCount}) | ` +
    `Scene: ${meta.sceneStats.drawCalls} draw calls, ${meta.sceneStats.triangles} tris, ` +
    `staticVoxels=${meta.sceneStats.staticTownStats.voxelCount} -> ${meta.sceneStats.staticTownStats.mergedQuads} quads ` +
    `(flippedDiags=${meta.sceneStats.staticTownStats.flippedDiagonals})`
  );
  console.log(
    `[render_voxel] Geometry QA: allOk=${meta.geometryQa.allOk} meshes=${meta.geometryQa.meshCount} | ` +
    `Milo=${meta.proportionQa.miloHeight}u (${meta.proportionQa.miloToGroundFloor}x ground floor, ${meta.proportionQa.miloToDoor}x door) | ` +
    `NPC=${meta.proportionQa.npcHeight}u (${meta.proportionQa.npcToGroundFloor}x ground floor) | ` +
    `f082 shockColor=${JSON.stringify(meta.shockColors[0])}`
  );

  if (MODE === "preview") {
    const previewFrames = BEATS.map(([f]) => f);
    for (const f of previewFrames) {
      const t0 = performance.now();
      const r = await page.evaluate((frame) => {
        const { exp } = window.__robuxViewer;
        exp.setSize(1080, 1920);
        exp.overlaysEnabled = true;
        exp.renderFrame(frame);
        exp.renderer.getContext().finish();
        return exp.captureComposite("image/jpeg", 0.96);
      }, f);
      const buf = decodeDataUrl(r);
      fs.writeFileSync(path.join(OUT_DIR, `beat_f${String(f).padStart(3, "0")}.jpg`), buf);
      console.log(`  [preview] f${String(f).padStart(3, "0")} ${(performance.now() - t0).toFixed(1)}ms (${buf.length.toLocaleString()} bytes)`);
    }
    buildPreviewSheetFromDir(OUT_DIR, path.join(OUT_DIR, "preview_sheet_voxel.png"), BEATS);

    // Render 16:9 diorama showcase still
    const dioramaUrl = await page.evaluate(() => {
      const { exp } = window.__robuxViewer;
      exp.renderShowcase16x9();
      return exp.captureComposite("image/png");
    });
    const dioramaBuf = decodeDataUrl(dioramaUrl);
    fs.writeFileSync(path.join(OUT_DIR, "voxel_diorama_16x9.png"), dioramaBuf);
    console.log(`  [preview] diorama 16:9 (${dioramaBuf.length.toLocaleString()} bytes)`);

    console.log(
      `[render_voxel] Preview done. errors=${consoleErrors.length} warnings=${consoleWarnings.length} failed_requests=${failedRequests.length}`
    );
    if (consoleErrors.length) console.log("  ERRORS:", consoleErrors.slice(0, 10));
    if (consoleWarnings.length) console.log("  WARNINGS:", consoleWarnings.slice(0, 10));
    if (failedRequests.length) console.log("  FAILED:", failedRequests.slice(0, 10));
    await browser.close();
    server.close();
    return;
  }

  // Full 195-frame deterministic capture + FFmpeg encode
  const tWallStart = performance.now();
  const framesBuf = [];
  const tWebgl = [];
  const tEncode = [];
  const tTotal = [];
  const jpegQual = 0.96;

  for (let f = 0; f < TOTAL_FRAMES; f++) {
    const tRt0 = performance.now();
    const r = await page.evaluate(({ frame, qual }) => {
      const { exp } = window.__robuxViewer;
      const t0 = performance.now();
      exp.setSize(1080, 1920);
      exp.overlaysEnabled = true;
      exp.renderFrame(frame);
      exp.renderer.getContext().finish();
      const t1 = performance.now();
      const url = exp.captureComposite("image/jpeg", qual);
      const t2 = performance.now();
      return { url, tWebgl: t1 - t0, tEncode: t2 - t1 };
    }, { frame: f, qual: jpegQual });
    const buf = decodeDataUrl(r.url);
    const tRt1 = performance.now();
    framesBuf.push(buf);
    tWebgl.push(r.tWebgl);
    tEncode.push(r.tEncode);
    tTotal.push(tRt1 - tRt0);
    if (f === 0 || f === TOTAL_FRAMES - 1 || (f + 1) % 30 === 0) {
      process.stdout.write(`  [voxel] f${f + 1}/${TOTAL_FRAMES} webgl=${r.tWebgl.toFixed(1)}ms enc=${r.tEncode.toFixed(1)}ms\n`);
    }
  }
  const frameCaptureSec = (performance.now() - tWallStart) / 1000;

  const tFf0 = performance.now();
  const outMp4 = path.join(OUT_DIR, "voxel_levitation_sneeze.mp4");
  await runFfmpegPipe(outMp4, FPS, framesBuf);
  const ffmpegSec = (performance.now() - tFf0) / 1000;
  const totalWallSec = (performance.now() - tWallStart) / 1000;
  const mp4Bytes = fs.statSync(outMp4).size;
  const probe = await runFfprobe(outMp4);

  const outSheet = path.join(OUT_DIR, "sheet_voxel_levitation_sneeze.png");
  buildVerticalSheetFromVideo(outMp4, outSheet, BEATS);
  const sheetBytes = fs.statSync(outSheet).size;

  // Capture crisp 1920x1080 elevated diorama showcase still
  const dioramaUrl = await page.evaluate(() => {
    const { exp } = window.__robuxViewer;
    exp.renderShowcase16x9();
    return exp.captureComposite("image/png");
  });
  const outDiorama = path.join(OUT_DIR, "voxel_diorama_16x9.png");
  const dioramaBuf = decodeDataUrl(dioramaUrl);
  fs.writeFileSync(outDiorama, dioramaBuf);

  const webglAll = stats(tWebgl);
  const webglWarm = stats(tWebgl.slice(1));
  const encAll = stats(tEncode);
  const totalAll = stats(tTotal);

  const timing = {
    task: "VOX1-001",
    title: "In This Town: The Levitation Sneeze — Clean Retro Voxel 3D",
    generated_at: new Date().toISOString(),
    renderer: "Three.js WebGL2 (ANGLE Metal)",
    gpu: gpuInfo,
    gpu_string: `${gpuInfo.vendor} | ${gpuInfo.renderer}`,
    viewer_ready_ms: viewerReadyMs,
    width: WIDTH,
    height: HEIGHT,
    fps: FPS,
    frames: TOTAL_FRAMES,
    duration_sec: +(TOTAL_FRAMES / FPS).toFixed(3),
    outputs: {
      mp4: outMp4,
      mp4_bytes: mp4Bytes,
      sheet: outSheet,
      sheet_bytes: sheetBytes,
      diorama_16x9: outDiorama,
      diorama_bytes: dioramaBuf.length,
      timing_json: path.join(OUT_DIR, "timing.json"),
    },
    scene_stats: meta.sceneStats,
    geometry_qa: meta.geometryQa,
    proportion_qa: meta.proportionQa,
    scooter_lowangle_clearance: meta.scooterClearance,
    f082_shockwave_colors: meta.shockColors,
    draw_calls: meta.sceneStats.drawCalls,
    triangle_count: meta.sceneStats.triangles,
    palette_count: meta.paletteAudit.totalUniqueUsed,
    palette_ceiling: meta.paletteAudit.paletteCeiling,
    palette_audit: meta.paletteAudit,
    webgl_ms_all: webglAll,
    webgl_ms_warm: webglWarm,
    capture_encode_ms: encAll,
    per_frame_total_ms: totalAll,
    frame_capture_sec: +frameCaptureSec.toFixed(3),
    ffmpeg_pipe_sec: +ffmpegSec.toFixed(3),
    total_wall_sec: +totalWallSec.toFixed(3),
    ffprobe: probe,
    console_errors: consoleErrors,
    console_warnings: consoleWarnings,
    failed_requests: failedRequests,
  };
  fs.writeFileSync(path.join(OUT_DIR, "timing.json"), JSON.stringify(timing, null, 2));

  console.log(
    `[render_voxel] DONE: ${outMp4} (${mp4Bytes.toLocaleString()} bytes) | ` +
    `webgl warm avg=${webglWarm.avg}ms p95=${webglWarm.p95}ms | enc avg=${encAll.avg}ms | ` +
    `capture=${frameCaptureSec.toFixed(2)}s ffmpeg=${ffmpegSec.toFixed(2)}s wall=${totalWallSec.toFixed(2)}s | ` +
    `probe=${probe?.codec_name}/${probe?.pix_fmt} ${probe?.width}x${probe?.height} ${probe?.nb_frames}f ${probe?.duration}s`
  );
  console.log(
    `[render_voxel] QA: palette=${meta.paletteAudit.totalUniqueUsed}/24 drawCalls=${meta.sceneStats.drawCalls} tris=${meta.sceneStats.triangles} ` +
    `consoleErrors=${consoleErrors.length} consoleWarnings=${consoleWarnings.length} failedRequests=${failedRequests.length}`
  );

  await browser.close();
  server.close();

  if (consoleErrors.length > 0 || failedRequests.length > 0 || meta.paletteAudit.totalUniqueUsed > 24) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
