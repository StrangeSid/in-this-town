#!/usr/bin/env node
// Headless Chrome (WebGL2 Metal/ANGLE) capture + benchmark driver for Speedster Castle Evacuation (300f @ 30fps 1080p).
// Usage:
//   node tools/threejs/render_speedster.mjs                      (full 300f render -> mp4 + sheet + timing.json)
//   node tools/threejs/render_speedster.mjs --mode preview       (12 key beats + extra inspection frames -> PNGs + sheet)
import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { startServer } from "./serve.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENV_ROOT = process.env.ITT_THREEJS_ENV || "/tmp/itt_threejs_env";
const require = createRequire(path.join(ENV_ROOT, "package.json"));
const { chromium } = require("playwright-core");

const CHROME_PATH = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const DEFAULT_OUT = "/Users/sid/.gemini/antigravity/brain/b56a8c8b-9b13-4c72-a8ea-ee636f579aa7/speedster-samples/threejs";
const PYTHON_BIN = fs.existsSync("/Users/sid/Documents/proj/robux/.venv/bin/python")
  ? "/Users/sid/Documents/proj/robux/.venv/bin/python"
  : "python3";

const BEATS = [
  [10, "f010 | Calm Royal Hall + chapter_tag"],
  [44, "f044 | BOOM! Fireball & debris blast"],
  [55, "f055 | TIME FREEZE snap flash + speedlines"],
  [62, "f062 | Frontal hero beat (smirk -> blue eyes)"],
  [88, "f088 | Save 1: Dog + slim cyan ribbons"],
  [128, "f128 | Save 2: Kid + foreground chair & fire"],
  [168, "f168 | Save 3: Girl + hovering chair punch-tap"],
  [208, "f208 | Save 4: Dad + mug/droplets + figure-8"],
  [228, "f228 | Empty Hall 5/5 + blazing fireball"],
  [238, "f238 | TIME. Resume blast rips empty hall"],
  [258, "f258 | Sunny lawn payoff + castle smoke"],
  [288, "f288 | Tight hero smirk + badge (09.60s)"],
];

const argv = process.argv.slice(2);
function getArg(flag, def = null) {
  const i = argv.indexOf(flag);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : def;
}
const MODE = getArg("--mode", "full");
const OUT_DIR = getArg("--out", MODE === "preview" ? "/tmp/qsjs_preview" : DEFAULT_OUT);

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
      "-crf", "16",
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
      "-show_entries", "stream=codec_name,pix_fmt,width,height,r_frame_rate,nb_frames,duration",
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

function buildSheetFromVideo(mp4Path, outPng, beats, cols = 4, tileW = 480, tileH = 270) {
  const py = `
import pathlib, subprocess, sys, tempfile
from PIL import Image, ImageDraw, ImageFont

mp4 = pathlib.Path(sys.argv[1])
out_png = pathlib.Path(sys.argv[2])
beats = [tuple(x.split("||", 1)) for x in sys.argv[3:]]
cols, tile_w, tile_h = 4, 480, 270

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
label_h = 36
gap = 6
W = cols * tile_w + (cols + 1) * gap
H = rows * (tile_h + label_h) + (rows + 1) * gap
canvas = Image.new("RGB", (W, H), (14, 21, 37))
draw = ImageDraw.Draw(canvas)
f = font(14, bold=True)
with tempfile.TemporaryDirectory(prefix="qsjs_sheet_") as td:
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
        draw.rectangle([x, y + tile_h, x + tile_w - 1, y + tile_h + label_h - 1], fill=(7, 10, 18))
        draw.rectangle([x + 8, y + tile_h + 7, x + 14, y + tile_h + label_h - 7], fill=(76, 201, 240))
        draw.text((x + 22, y + tile_h + 9), lbl, fill=(244, 239, 230), font=f)
canvas.save(out_png)
print(f"[sheet] wrote {out_png} {canvas.size}")
`;
  const args = ["-c", py, mp4Path, outPng, ...beats.map(([fr, lbl]) => `${fr}||${lbl}`)];
  const res = spawnSync(PYTHON_BIN, args, { encoding: "utf-8" });
  if (res.stdout) process.stdout.write(res.stdout);
  if (res.stderr) process.stderr.write(res.stderr);
  if (res.status !== 0) throw new Error(`Sheet builder failed (${res.status})`);
}

function buildSheetFromDir(frameDir, outPng, beats, cols = 4, tileW = 480, tileH = 270) {
  const py = `
import pathlib, sys
from PIL import Image, ImageDraw, ImageFont

frame_dir = pathlib.Path(sys.argv[1])
out_png = pathlib.Path(sys.argv[2])
beats = [tuple(x.split("||", 1)) for x in sys.argv[3:]]
cols, tile_w, tile_h = 4, 480, 270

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
label_h = 36
gap = 6
W = cols * tile_w + (cols + 1) * gap
H = rows * (tile_h + label_h) + (rows + 1) * gap
canvas = Image.new("RGB", (W, H), (14, 21, 37))
draw = ImageDraw.Draw(canvas)
f = font(14, bold=True)
for i, (fr, lbl) in enumerate(beats):
    fp = frame_dir / f"beat_f{int(fr):03d}.jpg"
    if not fp.exists():
        fp = frame_dir / f"beat_f{int(fr):03d}.png"
    im = Image.open(fp).convert("RGB").resize((tile_w, tile_h), Image.LANCZOS)
    x = gap + (i % cols) * (tile_w + gap)
    y = gap + (i // cols) * (tile_h + label_h + gap)
    canvas.paste(im, (x, y))
    draw.rectangle([x, y + tile_h, x + tile_w - 1, y + tile_h + label_h - 1], fill=(7, 10, 18))
    draw.rectangle([x + 8, y + tile_h + 7, x + 14, y + tile_h + label_h - 7], fill=(76, 201, 240))
    draw.text((x + 22, y + tile_h + 9), lbl, fill=(244, 239, 230), font=f)
canvas.save(out_png)
print(f"[sheet] wrote {out_png} {canvas.size}")
`;
  const args = ["-c", py, frameDir, outPng, ...beats.map(([fr, lbl]) => `${fr}||${lbl}`)];
  const res = spawnSync(PYTHON_BIN, args, { encoding: "utf-8" });
  if (res.stdout) process.stdout.write(res.stdout);
  if (res.stderr) process.stderr.write(res.stderr);
  if (res.status !== 0) throw new Error(`Sheet builder failed (${res.status})`);
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const { server, url } = await startServer(0);
  console.log(`[render_speedster] Server at ${url} (mode=${MODE}, out=${OUT_DIR})`);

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
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.on("console", (msg) => {
    const text = msg.text();
    if (msg.type() === "error") {
      consoleErrors.push(text);
      console.error("[browser console.error]", text);
    } else if (msg.type() === "warning") consoleWarnings.push(text);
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
  await page.goto(`${url}/speedster.html`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.__robuxViewer && window.__gpuInfo, null, { timeout: 90000 });
  const viewerReadyMs = Math.round(performance.now() - tNav);
  const gpuInfo = await page.evaluate(() => window.__gpuInfo);
  console.log(`[render_speedster] GPU: ${gpuInfo.vendor} | ${gpuInfo.renderer} | WebGL2=${gpuInfo.isWebGL2} (ready ${viewerReadyMs}ms)`);

  // Force exact 1920x1080 export size & pause loop for deterministic capture
  await page.evaluate(async () => {
    window.__robuxViewer.pauseLoop();
    const { renderer } = window.__robuxViewer;
    renderer.useOrbit = false;
    renderer.overlaysEnabled = true;
    renderer.setSize(1920, 1080);
    const t0 = performance.now();
    await window.__robuxViewer.prepareSpeedsterForRender();
    renderer.setSize(1920, 1080);
    window.__prepReloadMs = +(performance.now() - t0).toFixed(2);
  });

  // Automated 2D screen-bbox QA check
  const bboxChecks = await page.evaluate(() => window.__robuxViewer.verifySpeedsterBboxes());
  const isBboxCheckOk = (fc) =>
    fc.checks.hallIsEmpty !== undefined
      ? !!fc.checks.hallIsEmpty
      : !!(
          fc.checks.expectedCastInViewport &&
          fc.checks.expectedCastOnStage &&
          fc.checks.speedsterHairAndGlasses &&
          fc.checks.speedsterFaceInViewport &&
          fc.checks.nonOcclusion &&
          fc.checks.dogInViewportOnBeats
        );
  console.log("[render_speedster] 2D screen-bbox QA:");
  for (const fc of bboxChecks) {
    if (fc.checks.hallIsEmpty !== undefined) {
      console.log(`  f${String(fc.frame).padStart(3, "0")} (${fc.subshot}): hallIsEmpty=${fc.checks.hallIsEmpty} activeChars=${fc.checks.activeChars} OK=${isBboxCheckOk(fc)}`);
    } else {
      const s = fc.chars.speedster;
      const d = fc.dog;
      const ocStr = Object.keys(fc.occlusion.overlaps).length ? ` overlaps=${JSON.stringify(fc.occlusion.overlaps)}` : "";
      console.log(
        `  f${String(fc.frame).padStart(3, "0")} (${fc.subshot}): inView=${fc.checks.expectedCastInViewport} onStage=${fc.checks.expectedCastOnStage} ` +
        `spdHair+Glasses=${fc.checks.speedsterHairAndGlasses} faceOK=${fc.checks.speedsterFaceInViewport} nonOccl=${fc.checks.nonOcclusion} dogOK=${fc.checks.dogInViewportOnBeats} ` +
        `spdFace=${JSON.stringify(s?.facePx)}` + ocStr + (d ? ` dogPx=${JSON.stringify(d.px)}` : "") + ` OK=${isBboxCheckOk(fc)}`
      );
    }
  }

  if (MODE === "preview") {
    const previewFrames = [...BEATS.map(([f]) => f), 176, 276, 295];
    for (const f of previewFrames) {
      const t0 = performance.now();
      const r = await page.evaluate((frame) => {
        const { renderer } = window.__robuxViewer;
        renderer.setSize(1920, 1080);
        renderer.renderAt(frame);
        renderer.renderer.getContext().finish();
        return renderer.compositeAndEncode("image/jpeg", 0.92);
      }, f);
      const buf = decodeDataUrl(r);
      fs.writeFileSync(path.join(OUT_DIR, `beat_f${String(f).padStart(3, "0")}.jpg`), buf);
      console.log(`  [preview] f${String(f).padStart(3, "0")} ${(performance.now() - t0).toFixed(1)}ms (${buf.length.toLocaleString()} bytes)`);
    }
    buildSheetFromDir(OUT_DIR, path.join(OUT_DIR, "preview_sheet.png"), BEATS);
    fs.writeFileSync(path.join(OUT_DIR, "bbox_checks.json"), JSON.stringify({ gpu: gpuInfo, bboxChecks, consoleErrors, consoleWarnings, failedRequests }, null, 2));
    console.log(`[render_speedster] Preview done. errors=${consoleErrors.length} warnings=${consoleWarnings.length} failed_requests=${failedRequests.length}`);
    if (consoleErrors.length) console.log("  ERRORS:", consoleErrors.slice(0, 10));
    if (failedRequests.length) console.log("  FAILED:", failedRequests.slice(0, 10));
    await browser.close();
    server.close();
    return;
  }

  // Full 300-frame capture + benchmark
  const totalFrames = 300;
  const fps = 30;
  const tWallStart = performance.now();
  const framesBuf = [];
  const tWebgl = [];
  const tEncode = [];
  const tTotal = [];
  const jpegQual = 0.96;

  for (let f = 0; f < totalFrames; f++) {
    const tRt0 = performance.now();
    const r = await page.evaluate(({ frame, qual }) => {
      const { renderer } = window.__robuxViewer;
      const t0 = performance.now();
      renderer.renderAt(frame);
      renderer.renderer.getContext().finish();
      const t1 = performance.now();
      const url = renderer.compositeAndEncode("image/jpeg", qual);
      const t2 = performance.now();
      return { url, tWebgl: t1 - t0, tEncode: t2 - t1 };
    }, { frame: f, qual: jpegQual });
    const buf = decodeDataUrl(r.url);
    const tRt1 = performance.now();
    framesBuf.push(buf);
    tWebgl.push(r.tWebgl);
    tEncode.push(r.tEncode);
    tTotal.push(tRt1 - tRt0);
    if (f === 0 || f === totalFrames - 1 || (f + 1) % 30 === 0) {
      process.stdout.write(`  [speedster] f${f + 1}/${totalFrames} webgl=${r.tWebgl.toFixed(1)}ms enc=${r.tEncode.toFixed(1)}ms\n`);
    }
  }
  const frameCaptureSec = (performance.now() - tWallStart) / 1000;

  // Pipe to ffmpeg
  const tFf0 = performance.now();
  const outMp4 = path.join(OUT_DIR, "speedster_threejs.mp4");
  await runFfmpegPipe(outMp4, fps, framesBuf);
  const ffmpegSec = (performance.now() - tFf0) / 1000;
  const totalWallSec = (performance.now() - tWallStart) / 1000;
  const mp4Bytes = fs.statSync(outMp4).size;
  const probe = await runFfprobe(outMp4);

  // Contact sheet from exact encoded MP4
  const outSheet = path.join(OUT_DIR, "sheet_speedster_threejs.png");
  buildSheetFromVideo(outMp4, outSheet, BEATS);
  const sheetBytes = fs.statSync(outSheet).size;

  const webglAll = stats(tWebgl);
  const webglWarm = stats(tWebgl.slice(1));
  const encAll = stats(tEncode);
  const totalAll = stats(tTotal);

  const bboxAllOk = bboxChecks.every(isBboxCheckOk);

  const timing = {
    task: "QSTJS-001",
    generated_at: new Date().toISOString(),
    renderer: "Three.js WebGL2 (ANGLE Metal)",
    gpu: gpuInfo,
    viewer_ready_ms: viewerReadyMs,
    prep_reload_ms: await page.evaluate(() => window.__prepReloadMs || 0),
    width: 1920,
    height: 1080,
    fps,
    frames: totalFrames,
    mp4_file: outMp4,
    mp4_bytes: mp4Bytes,
    sheet_file: outSheet,
    sheet_bytes: sheetBytes,
    webgl_ms_all: webglAll,
    webgl_ms_warm: webglWarm,
    capture_encode_ms: encAll,
    per_frame_total_ms: totalAll,
    frame_capture_sec: +frameCaptureSec.toFixed(3),
    ffmpeg_pipe_sec: +ffmpegSec.toFixed(3),
    total_wall_sec: +totalWallSec.toFixed(3),
    sec_per_frame_webgl_warm: +(webglWarm.avg / 1000).toFixed(5),
    sec_per_frame_capture: +(frameCaptureSec / totalFrames).toFixed(5),
    sec_per_frame_end_to_end: +(totalWallSec / totalFrames).toFixed(5),
    estimated_60s_1800f_sec: +((totalWallSec / totalFrames) * 1800).toFixed(1),
    estimated_20min_36000f_sec: +((totalWallSec / totalFrames) * 36000).toFixed(1),
    ffprobe: probe,
    bbox_qa_all_passed: bboxAllOk,
    bbox_checks: bboxChecks,
    console_errors: consoleErrors,
    console_warnings: consoleWarnings,
    failed_requests: failedRequests,
  };
  fs.writeFileSync(path.join(OUT_DIR, "timing.json"), JSON.stringify(timing, null, 2));

  console.log(
    `[render_speedster] DONE: ${outMp4} (${mp4Bytes.toLocaleString()} bytes) | ` +
    `webgl warm avg=${webglWarm.avg}ms p95=${webglWarm.p95}ms | enc avg=${encAll.avg}ms | ` +
    `capture=${frameCaptureSec.toFixed(2)}s ffmpeg=${ffmpegSec.toFixed(2)}s wall=${totalWallSec.toFixed(2)}s ` +
    `(${(totalWallSec / totalFrames).toFixed(4)}s/f) | ` +
    `probe=${probe?.codec_name}/${probe?.pix_fmt} ${probe?.width}x${probe?.height} ${probe?.nb_frames}f ${probe?.duration}s`
  );
  console.log(`[render_speedster] QA: bboxAllOk=${bboxAllOk} consoleErrors=${consoleErrors.length} failedRequests=${failedRequests.length}`);

  await browser.close();
  server.close();

  if (consoleErrors.length > 0 || failedRequests.length > 0 || !bboxAllOk) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
