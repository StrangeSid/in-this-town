#!/usr/bin/env node
// Headless Chrome (WebGL2 Metal/ANGLE) renderer + real benchmark for In This Town Three.js shots.
// Usage: node tools/threejs/render_video.mjs [--out DIR] [--only family_day,anim_showcase,superpower_nsekai]
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { startServer } from "./serve.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENV_ROOT = process.env.ITT_THREEJS_ENV || "/tmp/itt_threejs_env";
const require = createRequire(path.join(ENV_ROOT, "package.json"));
const { chromium } = require("playwright-core");

const CHROME_PATH = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const DEFAULT_OUT = "/Users/sid/.gemini/antigravity/brain/b56a8c8b-9b13-4c72-a8ea-ee636f579aa7/threejs-samples";

const argv = process.argv.slice(2);
function getArg(flag, def = null) {
  const i = argv.indexOf(flag);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : def;
}
const OUT_DIR = getArg("--out", DEFAULT_OUT);
const ONLY = getArg("--only", null);
const WANTED = ONLY ? new Set(ONLY.split(",")) : null;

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
      "-crf", "17",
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

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const { server, url } = await startServer(0);
  console.log(`[render] Server started at ${url}`);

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
  console.log(`[render] GPU: ${gpuInfo.vendor} | ${gpuInfo.renderer} | WebGL2=${gpuInfo.isWebGL2} (page ready ${viewerReadyMs}ms)`);

  // Pause viewer rAF loop so capture is deterministic
  await page.evaluate(() => window.__robuxViewer.pauseLoop());

  const benchmark = {
    generated_at: new Date().toISOString(),
    gpu: gpuInfo,
    viewer_ready_ms: viewerReadyMs,
    export_manifest: null,
    shots: {},
    console_errors: [],
    console_warnings: [],
    failed_requests: [],
  };

  const manifestPath = path.join(ENV_ROOT, "glb", "manifest.json");
  if (fs.existsSync(manifestPath)) {
    benchmark.export_manifest = JSON.parse(fs.readFileSync(manifestPath, "utf-8"));
  }

  // Helper: render still shot
  async function renderStill(shotKey, outFile, mime) {
    const tStart = performance.now();
    const res = await page.evaluate(async ({ shotKey, mime }) => {
      const { renderer, shotBuilders } = window.__robuxViewer;
      const def = shotBuilders[shotKey]();
      renderer.useOrbit = false;
      renderer.overlaysEnabled = true;
      renderer.setSize(def.width, def.height);
      const tPrep0 = performance.now();
      await renderer.prepareShot(def);
      const prepMs = performance.now() - tPrep0;
      const t0 = performance.now();
      renderer.renderAt(0);
      renderer.renderer.getContext().finish();
      const t1 = performance.now();
      const url = renderer.compositeAndEncode(mime, 0.98);
      const t2 = performance.now();
      return {
        url,
        prepMs: +prepMs.toFixed(2),
        webglMs: +(t1 - t0).toFixed(2),
        captureEncodeMs: +(t2 - t1).toFixed(2),
        width: def.width,
        height: def.height,
      };
    }, { shotKey, mime });
    const buf = decodeDataUrl(res.url);
    const outPath = path.join(OUT_DIR, outFile);
    fs.writeFileSync(outPath, buf);
    const wallMs = +(performance.now() - tStart).toFixed(1);
    console.log(`[render] still ${outFile} ${res.width}x${res.height} ${buf.length.toLocaleString()} bytes | prep=${res.prepMs}ms webgl=${res.webglMs}ms encode=${res.captureEncodeMs}ms wall=${wallMs}ms`);
    return {
      file: outFile,
      bytes: buf.length,
      width: res.width,
      height: res.height,
      scene_load_ms: res.prepMs,
      webgl_first_frame_ms: res.webglMs,
      capture_encode_ms: res.captureEncodeMs,
      wall_ms: wallMs,
    };
  }

  // Helper: render animated mp4 shot
  async function renderVideo(shotKey, outFile, fps, framesTotal) {
    const tWallStart = performance.now();
    const prep = await page.evaluate(async ({ shotKey }) => {
      const { renderer, shotBuilders } = window.__robuxViewer;
      const def = shotBuilders[shotKey]();
      renderer.useOrbit = false;
      renderer.overlaysEnabled = true;
      renderer.setSize(def.width, def.height);
      const t0 = performance.now();
      await renderer.prepareShot(def);
      const loadMs = performance.now() - t0;
      return { loadMs: +loadMs.toFixed(2), width: def.width, height: def.height, frames: def.frames };
    }, { shotKey });

    // Warm up shaders with 2 frames (still counted separately, not hidden)
    // Actually render all frames 0..N-1 directly for honest per-frame stats; first frame includes shader compile.
    const tFramesStart = performance.now();
    const framesBuf = [];
    const tWebgl = [];
    const tEncode = [];
    const tTotal = [];
    const tRoundTrip = [];
    const jpegQual = 0.95;

    for (let f = 0; f < framesTotal; f++) {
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
      tRoundTrip.push(tRt1 - tRt0);
      if (f === 0 || f === framesTotal - 1 || (f + 1) % 30 === 0) {
        process.stdout.write(`  [${shotKey}] f${f + 1}/${framesTotal} webgl=${r.tWebgl.toFixed(1)}ms enc=${r.tEncode.toFixed(1)}ms\n`);
      }
    }
    const tFramesEnd = performance.now();
    const frameCaptureSec = (tFramesEnd - tFramesStart) / 1000;

    // Pipe to ffmpeg
    const tFf0 = performance.now();
    const outPath = path.join(OUT_DIR, outFile);
    await runFfmpegPipe(outPath, fps, framesBuf);
    const ffmpegSec = (performance.now() - tFf0) / 1000;
    const wallSec = (performance.now() - tWallStart) / 1000;
    const bytes = fs.statSync(outPath).size;
    const probe = await runFfprobe(outPath);

    // Compute stats excluding frame 0 (shader compile) and including all frames
    const webglAll = stats(tWebgl);
    const webglWarm = stats(tWebgl.slice(1));
    const encAll = stats(tEncode);
    const totalAll = stats(tTotal);
    const roundTripAll = stats(tRoundTrip);

    console.log(
      `[render] ${outFile}: ${framesTotal}f in wall=${wallSec.toFixed(2)}s (capture=${frameCaptureSec.toFixed(2)}s + ffmpeg=${ffmpegSec.toFixed(2)}s) | ` +
      `load=${prep.loadMs}ms | webgl warm avg=${webglWarm.avg}ms p95=${webglWarm.p95}ms | enc avg=${encAll.avg}ms | ` +
      `end-to-end avg=${(wallSec / framesTotal).toFixed(4)}s/f | ${bytes.toLocaleString()} bytes | probe=${probe?.codec_name}/${probe?.pix_fmt} ${probe?.width}x${probe?.height} ${probe?.nb_frames}f`
    );

    return {
      file: outFile,
      bytes,
      width: prep.width,
      height: prep.height,
      fps,
      frames: framesTotal,
      scene_load_ms: prep.loadMs,
      webgl_ms_all: webglAll,
      webgl_ms_warm: webglWarm,
      capture_encode_ms: encAll,
      node_roundtrip_ms: roundTripAll,
      per_frame_total_ms: totalAll,
      frame_capture_sec: +frameCaptureSec.toFixed(3),
      ffmpeg_pipe_sec: +ffmpegSec.toFixed(3),
      total_wall_sec: +wallSec.toFixed(3),
      sec_per_frame_end_to_end: +(wallSec / framesTotal).toFixed(4),
      estimated_60s_1800f_sec: +((wallSec / framesTotal) * 1800).toFixed(1),
      estimated_20min_36000f_sec: +((wallSec / framesTotal) * 36000).toFixed(1),
      ffprobe: probe,
    };
  }

  if (!WANTED || WANTED.has("family_day")) {
    benchmark.shots.family_day = await renderStill("family_day", "tjs_family_day.png", "image/png");
  }
  if (!WANTED || WANTED.has("anim_showcase")) {
    benchmark.shots.anim_showcase = await renderVideo("anim_showcase", "tjs_anim_showcase.mp4", 30, 120);
  }
  if (!WANTED || WANTED.has("superpower_nsekai")) {
    benchmark.shots.superpower_nsekai = await renderVideo("superpower_nsekai", "tjs_superpower_nsekai.mp4", 30, 120);
  }

  benchmark.console_errors = consoleErrors;
  benchmark.console_warnings = consoleWarnings;
  benchmark.failed_requests = failedRequests;
  console.log(`[render] Console errors=${consoleErrors.length} warnings=${consoleWarnings.length} failed_requests=${failedRequests.length}`);
  if (consoleErrors.length) console.log("  ERRORS:", consoleErrors.slice(0, 5));
  if (consoleWarnings.length) console.log("  WARNINGS:", consoleWarnings.slice(0, 5));
  if (failedRequests.length) console.log("  FAILED:", failedRequests.slice(0, 5));

  fs.writeFileSync(path.join(OUT_DIR, "benchmark.json"), JSON.stringify(benchmark, null, 2));
  console.log(`[render] Wrote benchmark.json -> ${path.join(OUT_DIR, "benchmark.json")}`);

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
