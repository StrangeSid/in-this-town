#!/usr/bin/env node
// Speedster Castle Evacuation v2 — Headless Chrome (WebGL2 Metal/ANGLE) Capture + QA Driver
// Modes:
//   --mode full      -> 360f 1920x1080 MP4 + 16-beat sheet + holding proof sheet + v1 vs v2 + timing.json
//   --mode preview   -> FAST 16-beat sheet + 4 holding panels + contact & 2D bbox QA + timing_preview.json
// Outputs to: /Users/sid/.gemini/antigravity/brain/b56a8c8b-9b13-4c72-a8ea-ee636f579aa7/speedster-v2-samples/
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { startServer } from "./serve.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENV_ROOT = process.env.ITT_THREEJS_ENV || "/tmp/itt_threejs_env";
const require = createRequire(path.join(ENV_ROOT, "package.json"));
const { chromium } = require("playwright-core");

const CHROME_PATH = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const DEFAULT_OUT = "/Users/sid/.gemini/antigravity/brain/b56a8c8b-9b13-4c72-a8ea-ee636f579aa7/speedster-v2-samples";
const OLD_V1_SHEET = "/Users/sid/.gemini/antigravity/brain/b56a8c8b-9b13-4c72-a8ea-ee636f579aa7/speedster-samples/threejs/sheet_speedster_threejs.png";
const PYTHON_BIN = fs.existsSync("/Users/sid/Documents/proj/robux/.venv/bin/python")
  ? "/Users/sid/Documents/proj/robux/.venv/bin/python"
  : "python3";

const BEATS_16 = [
  [10,  "CUT 1  | f010 | Wide Establishing KayKit Hall (30mm)"],
  [44,  "CUT 2  | f044 | Low Hero-vs-Threat Blast (+6° Dutch)"],
  [60,  "CUT 3  | f060 | Tight Wrist / Bracelet Macro (95mm)"],
  [74,  "CUT 4  | f074 | Tight Eye / Visor Macro Snap (90mm)"],
  [92,  "CUT 5  | f092 | Frontal Strut + Clockwork Rune Ring"],
  [120, "CUT 6  | f120 | Save 1: Cradle Pug (chest_carry_socket)"],
  [158, "CUT 7  | f158 | Save 2: Shoulder Carry Kid (y=1.45 Crawl)"],
  [186, "CUT 8A | f186 | Save 3: OTS Setup Behind Girl (42mm)"],
  [198, "CUT 8B | f198 | Save 3: Dutch Chair Redirect (-15°)"],
  [220, "CUT 9A | f220 | Save 4: Dad Dash (+14° Dutch)"],
  [231, "CUT 9B | f231 | Save 4: Goblet Macro Catch (85mm)"],
  [240, "CUT 9C | f240 | Save 5: OTS Grandma Rescue (+5°)"],
  [250, "CUT 9D | f250 | Doorway Exit Snap (-12° Dutch)"],
  [278, "CUT 10 | f278 | Empty Hall + \"TIME.\" Resume Blast"],
  [310, "CUT 11A| f310 | Sunny Castle Lawn + Medieval Village"],
  [346, "CUT 11B| f346 | Hero Smirk Push-In (42mm)"],
];

const argv = process.argv.slice(2);
function getArg(flag, def = null) {
  const i = argv.indexOf(flag);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : def;
}
const MODE = getArg("--mode", "full");
const OUT_DIR = getArg("--out", DEFAULT_OUT);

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
function sha256File(p) {
  if (!p || !fs.existsSync(p)) return null;
  const h = crypto.createHash("sha256");
  h.update(fs.readFileSync(p));
  return h.digest("hex");
}
function runPythonCompositor(scriptBody, args = []) {
  const res = spawnSync(PYTHON_BIN, ["-c", scriptBody, ...args], { encoding: "utf-8" });
  if (res.status !== 0) {
    throw new Error(`Python compositor failed (${res.status}):\n${res.stderr || res.stdout}`);
  }
  return res.stdout.trim();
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

function buildBeatsSheetFromDir(frameDir, outPng, beats) {
  const py = `
import pathlib, sys
from PIL import Image, ImageDraw, ImageFont

frame_dir = pathlib.Path(sys.argv[1])
out_png = pathlib.Path(sys.argv[2])
beats = [tuple(x.split("||", 1)) for x in sys.argv[3:]]
cols, rows = 4, 4
tile_w, tile_h = 480, 270
label_h = 38
gap = 8
W = cols * tile_w + (cols + 1) * gap
H = rows * (tile_h + label_h) + (rows + 1) * gap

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

canvas = Image.new("RGB", (W, H), (9, 13, 22))
draw = ImageDraw.Draw(canvas)
f = font(15, bold=True)
fb = font(11, bold=False)

for i, (fr, lbl) in enumerate(beats):
    fp = frame_dir / f"beat_f{int(fr):03d}.jpg"
    if not fp.exists():
        fp = frame_dir / f"beat_f{int(fr):03d}.png"
    im = Image.open(fp).convert("RGB").resize((tile_w, tile_h), Image.Resampling.LANCZOS)
    x = gap + (i % cols) * (tile_w + gap)
    y = gap + (i // cols) * (tile_h + label_h + gap)
    canvas.paste(im, (x, y))
    draw.rectangle([x - 1, y - 1, x + tile_w, y + tile_h + label_h], outline=(34, 50, 82), width=1)
    draw.rectangle([x, y + tile_h, x + tile_w, y + tile_h + label_h], fill=(10, 15, 27))
    draw.rectangle([x + 8, y + tile_h + 7, x + 14, y + tile_h + label_h - 7], fill=(76, 201, 240))
    draw.text((x + 22, y + tile_h + 4), lbl, fill=(244, 239, 230), font=f)
    sec = int(fr) / 30.0
    draw.text((x + 22, y + tile_h + 22), f"f{int(fr):03d} / 360 · {sec:.2f}s · 1920x1080 @ 30fps", fill=(126, 150, 188), font=fb)

canvas.save(out_png, "PNG")
print(f"WROTE {out_png} {canvas.size} {out_png.stat().st_size} B")
`;
  return runPythonCompositor(py, [frameDir, outPng, ...beats.map(([fr, lbl]) => `${fr}||${lbl}`)]);
}

function buildHoldingProofSheet(panelPaths, stats, outPng) {
  const py = `
import pathlib, sys
from PIL import Image, ImageDraw, ImageFont

out_png = pathlib.Path(sys.argv[1])
p1, p2, p3, p4 = [pathlib.Path(x) for x in sys.argv[2:6]]
s1, s2, s3, s4 = sys.argv[6:10]

tiles = [
    (p1, "1. CRADLE PUG (chest_carry_socket)", s1),
    (p2, "2. CARRY KID UPRIGHT (shoulderL_socket)", s2),
    (p3, "3. RIGHTING DAD'S GOLD GOBLET (handR_socket)", s3),
    (p4, "4. CHAIR PUSH REDIRECT (solveWorldContactPush)", s4),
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
canvas = Image.new("RGB", (W, H), (9, 13, 22))
draw = ImageDraw.Draw(canvas)
f_title = font(22, True)
f_sub = font(15, False)
gap = 10
pw, ph = (W - gap * 3) // 2, (H - gap * 3) // 2

for i, (p, title, sub) in enumerate(tiles):
    col, row = i % 2, i // 2
    x = gap + col * (pw + gap)
    y = gap + row * (ph + gap)
    im = Image.open(p).convert("RGB").resize((pw, ph), Image.Resampling.LANCZOS)
    canvas.paste(im, (x, y))
    bar_h = 78
    overlay = Image.new("RGBA", (pw, bar_h), (12, 18, 32, 224))
    canvas.paste(overlay, (x, y + ph - bar_h), overlay)
    draw.rectangle([x, y + ph - bar_h, x + pw - 1, y + ph - 1], outline=(56, 76, 114, 255), width=2)
    draw.rectangle([x + 14, y + ph - bar_h + 12, x + 19, y + ph - 14], fill=(245, 200, 66))
    draw.text((x + 30, y + ph - bar_h + 9), title, font=f_title, fill=(244, 239, 230))
    draw.text((x + 30, y + ph - bar_h + 43), sub, font=f_sub, fill=(108, 226, 250))

canvas.save(out_png, "PNG")
print(f"WROTE {out_png} {canvas.size} {out_png.stat().st_size} B")
`;
  return runPythonCompositor(py, [
    outPng, ...panelPaths, ...stats,
  ]);
}

function buildV1VsV2Sheet(v1Path, v2Path, outPng) {
  const py = `
import pathlib, sys
from PIL import Image, ImageDraw, ImageFont

v1_path = pathlib.Path(sys.argv[1])
v2_path = pathlib.Path(sys.argv[2])
out_png = pathlib.Path(sys.argv[3])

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

im1 = Image.open(v1_path).convert("RGB")
im2 = Image.open(v2_path).convert("RGB")

# Fit both sheets side-by-side aligned to equal height
target_h = 1080
h1 = target_h
w1 = int(im1.width * (h1 / im1.height))
h2 = target_h
w2 = int(im2.width * (h2 / im2.height))
im1r = im1.resize((w1, h1), Image.Resampling.LANCZOS)
im2r = im2.resize((w2, h2), Image.Resampling.LANCZOS)

header_h = 68
gap = 14
W = w1 + w2 + gap * 3
H = header_h + target_h + gap * 2
canvas = Image.new("RGB", (W, H), (8, 11, 20))
draw = ImageDraw.Draw(canvas)
f_h = font(24, True)
f_s = font(14, False)

# Left header
draw.rectangle([gap, gap, gap + w1, gap + header_h], fill=(24, 16, 18))
draw.rectangle([gap, gap, gap + 8, gap + header_h], fill=(240, 82, 72))
draw.text((gap + 22, gap + 9), "v1 BASELINE — speedster-samples/threejs/sheet_speedster_threejs.png", fill=(244, 239, 230), font=f_h)
draw.text((gap + 22, gap + 40), "300f (10.0s) · 12 std format · set_great_hall + primitive debris · floating mug · 5s+gaps", fill=(232, 132, 124), font=f_s)

# Right header
rx = gap * 2 + w1
draw.rectangle([rx, gap, rx + w2, gap + header_h], fill=(10, 22, 36))
draw.rectangle([rx, gap, rx + 8, gap + header_h], fill=(76, 201, 240))
draw.text((rx + 22, gap + 9), "v2 FLAGSHIP — speedster-v2-samples/sheet_speedster_v2_beats.png", fill=(244, 239, 230), font=f_h)
draw.text((rx + 22, gap + 40), "360f (12.0s) · 11 angles / 16 beats · KayKit Hall + 25 CC0 GLBs + BouxR6 v2.5 + True Bone Holding", fill=(114, 220, 248), font=f_s)

draw.rectangle([gap, gap + header_h + 6, gap + w1, gap + header_h + 6 + h1], outline=(38, 52, 82), width=2)
draw.rectangle([rx, gap + header_h + 6, rx + w2, gap + header_h + 6 + h2], outline=(56, 110, 156), width=2)
canvas.paste(im1r, (gap, gap + header_h + 7))
canvas.paste(im2r, (rx, gap + header_h + 7))

canvas.save(out_png, "PNG")
print(f"WROTE {out_png} {canvas.size} {out_png.stat().st_size} B")
`;
  return runPythonCompositor(py, [v1Path, v2Path, outPng]);
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const panelsDir = path.join(OUT_DIR, MONTH_SAFE(MODE));
  fs.mkdirSync(panelsDir, { recursive: true });

  const { server, url } = await startServer(0);
  console.log(`[speedster-v2] Server started at ${url} (mode=${MODE}, out=${OUT_DIR})`);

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
    } else if (msg.type() === "warning") {
      consoleWarnings.push(text);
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
  await page.goto(`${url}/speedster_v2.html`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.__robuxViewer && window.__gpuInfo, null, { timeout: 90000 });
  const viewerReadyMs = Math.round(performance.now() - tNav);
  const gpuInfo = await page.evaluate(() => window.__gpuInfo);
  console.log(`[speedster-v2] GPU: ${gpuInfo.vendor} | ${gpuInfo.renderer} | WebGL2=${gpuInfo.isWebGL2} (ready ${viewerReadyMs}ms)`);

  await page.evaluate(() => {
    window.__robuxViewer.pauseLoop();
    const { renderer } = window.__robuxViewer;
    renderer.useOrbit = false;
    renderer.overlaysEnabled = true;
    renderer.setSize(1920, 1080);
  });

  // 1. Measure exact holding contacts (all 4 interactions)
  const contacts = await page.evaluate(() => window.__robuxViewer.measureHoldingContacts());
  console.log("[speedster-v2] Holding contacts:", JSON.stringify(contacts, null, 2));

  // 2. Automated 2D screen-bbox QA over all 16 beats + key intermediate frames
  const bboxChecks = await page.evaluate(() => window.__robuxViewer.verifySpeedsterV2Bboxes());
  const isBeatOk = (fc) => {
    if (fc.checks.hallIsEmpty !== undefined) return fc.checks.hallIsEmpty;
    return Object.values(fc.checks).every(Boolean);
  };
  for (const fc of bboxChecks) {
    console.log(
      `  [bbox] f${String(fc.frame).padStart(3, "0")} (${fc.subshot}): ` +
      JSON.stringify(fc.checks) +
      (Object.keys(fc.overlaps).length ? ` ov=${JSON.stringify(fc.overlaps)}` : "") +
      (Object.keys(fc.headOverlaps || {}).length ? ` hov=${JSON.stringify(fc.headOverlaps)}` : "") +
      ` OK=${isBeatOk(fc)}`
    );
  }

  // 2b. Strict review assertions (NDC [-0.85, 0.85] faces/hands/grants, ray-cone blockers, empty hall, bloom/hair, amber droplets)
  const strictChecks = await page.evaluate(() => window.__robuxViewer.verifyV2StrictAssertions());
  for (const [k, v] of Object.entries(strictChecks.results)) {
    let detail = "";
    if (v.blockers?.length) detail += ` blockers=${JSON.stringify(v.blockers)}`;
    if (v.minRightMarginPx !== undefined) detail += ` minRightMarginPx=${v.minRightMarginPx} maxRightEdgeX=${v.maxRightEdgeX}<=${v.limitRightEdgeX} textW=${v.textW} pad=${v.minTextPadPx}`;
    console.log(`  [strict] ${k} pass=${v.pass}${detail}`);
  }
  console.log(`  [strict] allPassed=${strictChecks.allPassed} failed=${JSON.stringify(strictChecks.failed)}`);

  // 3. Render 4 tight close-up holding proof panels (960x540)
  const panelKeys = ["pug", "kid", "goblet", "chair"];
  const panelMeta = {};
  const panelPaths = [];
  for (const pk of panelKeys) {
    // Import panel function via module inside page
    const res = await page.evaluate(async (key) => {
      const mod = await import("/src/speedster_v2_shot.mjs");
      const { renderer } = window.__robuxViewer;
      return mod.renderHoldingProofPanel(renderer, key, 960, 540);
    }, pk);
    const buf = decodeDataUrl(res.dataUrl);
    const fp = path.join(panelsDir, `proof_${pk}.png`);
    fs.writeFileSync(fp, buf);
    panelPaths.push(fp);
    panelMeta[pk] = res.meta;
    console.log(`  [proof] ${pk} (${buf.length} B): ndcSafe=${res.meta.ndcSafe} blockersClear=${res.meta.blockersClear}${res.meta.blockers?.length ? " blockers=" + JSON.stringify(res.meta.blockers) : ""}`);
  }
  const proofAllPassed = panelKeys.every((k) => panelMeta[k].ndcSafe && panelMeta[k].blockersClear);

  // Build 2x2 sheet_speedster_v2_holding.png
  const holdingPng = path.join(OUT_DIR, "sheet_speedster_v2_holding.png");
  const holdingInfo = buildHoldingProofSheet(
    panelPaths,
    [
      `Dual-Hand Surface Contact: L=${panelMeta.pug.surfaceContactL} / R=${panelMeta.pug.surfaceContactR} studs (<=0.25) | Head Y=${panelMeta.pug.pugHeadWorldY} > Fists Y=${panelMeta.pug.fistsWorldY}`,
      `HandL-to-Kid Surface: ${panelMeta.kid.handLToKidSurface} studs (<=0.25) | Hero/Kid Head Overlap: ${panelMeta.kid.overlapHeroKidHeadPx} px`,
      `HandR Palm Contact: ${panelMeta.goblet.handToGobletSurface} studs (<=0.25) | Goblet UpY=${panelMeta.goblet.gobletUprightY} | ${panelMeta.goblet.dropletsCount} Lathe Amber Droplets`,
      `solveWorldContactPush: ${panelMeta.chair.solveWorldContactPushDist} studs | Surface: ${panelMeta.chair.surfaceContact} studs (<=0.25) | Hit-Stop 2f`,
    ],
    holdingPng
  );
  console.log(`[speedster-v2] Holding proof: ${holdingInfo}`);

  if (MODE === "preview") {
    for (const [f] of BEATS_16) {
      const t0 = performance.now();
      const dataUrl = await page.evaluate((frame) => {
        const { renderer } = window.__robuxViewer;
        renderer.renderAt(frame);
        renderer.renderer.getContext().finish();
        return renderer.compositeAndEncode("image/jpeg", 0.94);
      }, f);
      const buf = decodeDataUrl(dataUrl);
      fs.writeFileSync(path.join(panelsDir, `beat_f${String(f).padStart(3, "0")}.jpg`), buf);
      console.log(`  [preview] f${String(f).padStart(3, "0")} ${(performance.now() - t0).toFixed(1)}ms`);
    }
    const beatsPng = path.join(OUT_DIR, "sheet_speedster_v2_beats.png");
    const beatsInfo = buildBeatsSheetFromDir(panelsDir, beatsPng, BEATS_16);
    console.log(`[speedster-v2] Beats sheet: ${beatsInfo}`);

    // Build v1 vs v2 comparison if v1 exists
    if (fs.existsSync(OLD_V1_SHEET)) {
      const vsPng = path.join(OUT_DIR, "speedster_v1_vs_v2.png");
      console.log("[speedster-v2] Compare:", buildV1VsV2Sheet(OLD_V1_SHEET, beatsPng, vsPng));
    }

    const previewSummary = {
      mode: "preview",
      generated_at: new Date().toISOString(),
      gpu: gpuInfo,
      viewer_ready_ms: viewerReadyMs,
      holding_contacts: contacts,
      holding_proof_panels: panelMeta,
      proof_panels_all_passed: proofAllPassed,
      strict_assertions: strictChecks,
      strict_all_passed: strictChecks.allPassed,
      bbox_qa: bboxChecks,
      console_errors: consoleErrors,
      console_warnings: consoleWarnings,
      failed_requests: failedRequests,
      hashes_sha256: {
        sheet_beats: sha256File(beatsPng),
        sheet_holding: sha256File(holdingPng),
        sheet_compare: fs.existsSync(path.join(OUT_DIR, "speedster_v1_vs_v2.png")) ? sha256File(path.join(OUT_DIR, "speedster_v1_vs_v2.png")) : null,
      },
    };
    fs.writeFileSync(path.join(OUT_DIR, "timing_preview.json"), JSON.stringify(previewSummary, null, 2));
    console.log(`[speedster-v2] Preview done. err=${consoleErrors.length} warn=${consoleWarnings.length} 404/fail=${failedRequests.length} strictOk=${strictChecks.allPassed} proofOk=${proofAllPassed}`);
    await browser.close();
    server.close();
    if (consoleErrors.length || consoleWarnings.length || failedRequests.length || !strictChecks.allPassed || !proofAllPassed) {
      process.exitCode = 1;
    }
    return;
  }

  // ============================================================
  // FULL RENDER: 360 frames @ 1920x1080 30fps -> MP4
  // ============================================================
  const totalFrames = 360;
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
      process.stdout.write(`  [speedster-v2] f${f + 1}/${totalFrames} webgl=${r.tWebgl.toFixed(1)}ms enc=${r.tEncode.toFixed(1)}ms\n`);
    }
  }
  const frameCaptureSec = (performance.now() - tWallStart) / 1000;

  // Pipe frames to ffmpeg
  const tFf0 = performance.now();
  const outMp4 = path.join(OUT_DIR, "speedster_threejs_v2.mp4");
  await runFfmpegPipe(outMp4, fps, framesBuf);
  const ffmpegSec = (performance.now() - tFf0) / 1000;
  const totalWallSec = (performance.now() - tWallStart) / 1000;
  const mp4Bytes = fs.statSync(outMp4).size;
  const probe = await runFfprobe(outMp4);

  // Write captured 16 beat JPEGs to panelsDir (from exact rendered frames) & build 4x4 beats sheet
  for (const [f] of BEATS_16) {
    fs.writeFileSync(path.join(panelsDir, `beat_f${String(f).padStart(3, "0")}.jpg`), framesBuf[f]);
  }
  const beatsPng = path.join(OUT_DIR, "sheet_speedster_v2_beats.png");
  const beatsInfo = buildBeatsSheetFromDir(panelsDir, beatsPng, BEATS_16);
  const beatsBytes = fs.statSync(beatsPng).size;
  console.log(`[speedster-v2] Beats sheet: ${beatsInfo}`);

  // Side-by-side v1 vs v2 comparison
  let vsPng = null;
  if (fs.existsSync(OLD_V1_SHEET)) {
    vsPng = path.join(OUT_DIR, "speedster_v1_vs_v2.png");
    console.log("[speedster-v2] Compare:", buildV1VsV2Sheet(OLD_V1_SHEET, beatsPng, vsPng));
  }

  const webglAll = stats(tWebgl);
  const webglWarm = stats(tWebgl.slice(1));
  const encAll = stats(tEncode);
  const totalAll = stats(tTotal);

  // Build concise per-cut contact distance verification map
  const perCutContacts = {
    "Cut 6 (f102-139) Save 1 Pug Cradle": { socket: "chest_carry_socket", surfaceContactL: contacts.pug_cradle.surfaceContactL, surfaceContactR: contacts.pug_cradle.surfaceContactR, maxDist: contacts.pug_cradle.maxSurfaceContact },
    "Cut 7 (f140-177) Save 2 Kid Shoulder Carry": { socket: "shoulderL_socket", handLToKidSurface: contacts.kid_shoulder_carry.handLToKidSurface, maxDist: contacts.kid_shoulder_carry.maxSurfaceContact, overlapHeroKidHeadPx: contacts.kid_shoulder_carry.overlapHeroKidHeadPx },
    "Cut 8B (f194-213) Save 3 Chair Push Redirect": { socket: "handR_socket", solveWorldContactPushDist: contacts.chair_push_redirect.solveWorldContactPushDist, surfaceContact: contacts.chair_push_redirect.surfaceContact, maxDist: contacts.chair_push_redirect.maxSurfaceContact },
    "Cut 9A-9B (f214-235) Save 4 Dad Goblet Catch": { socket: "handR_socket", handToGobletSurface: contacts.dad_goblet.hall.handToGobletSurface, maxDist: contacts.dad_goblet.hall.handToGobletSurface, droplets: contacts.dad_goblet.hall.dropletsCount },
    "Cut 11A-11B (f296-359) Outside Dad Goblet": { socket: "handR_socket", dadHandToGobletSurface: contacts.dad_goblet.outside.dadHandToGobletSurface, maxDist: contacts.dad_goblet.outside.dadHandToGobletSurface },
  };

  // Verify ffprobe matches strict delivery spec: 1920x1080, 30fps, 360 frames, 12.000s, h264, yuv420p
  const probeChecks = {
    width_1920: probe?.width === 1920,
    height_1080: probe?.height === 1080,
    fps_30: probe?.r_frame_rate === "30/1",
    frames_360: Number(probe?.nb_frames) === 360,
    duration_12s: Math.abs(Number(probe?.duration) - 12.0) < 0.02,
    codec_h264: probe?.codec_name === "h264",
    pix_fmt_yuv420p: probe?.pix_fmt === "yuv420p",
  };
  const probeAllOk = Object.values(probeChecks).every(Boolean);

  const timing = {
    task: "QSTJS2-001",
    generated_at: new Date().toISOString(),
    renderer: "Three.js WebGL2 (ANGLE Metal)",
    gpu: gpuInfo,
    gpu_string: `${gpuInfo.vendor} | ${gpuInfo.renderer} | WebGL2=${gpuInfo.isWebGL2}`,
    viewer_ready_ms: viewerReadyMs,
    width: 1920,
    height: 1080,
    fps,
    frames: totalFrames,
    mp4_file: outMp4,
    mp4_bytes: mp4Bytes,
    sheet_beats_file: beatsPng,
    sheet_beats_bytes: beatsBytes,
    sheet_holding_file: holdingPng,
    sheet_holding_bytes: fs.statSync(holdingPng).size,
    sheet_compare_file: vsPng,
    sheet_compare_bytes: vsPng ? fs.statSync(vsPng).size : null,
    webgl_ms_all: webglAll,
    webgl_ms_warm: webglWarm,
    webgl_ms_per_frame_avg: webglWarm.avg,
    capture_encode_ms: encAll,
    capture_ms_per_frame_avg: +(frameCaptureSec * 1000 / totalFrames).toFixed(3),
    per_frame_total_ms: totalAll,
    frame_capture_sec: +frameCaptureSec.toFixed(3),
    ffmpeg_pipe_sec: +ffmpegSec.toFixed(3),
    total_wall_sec: +totalWallSec.toFixed(3),
    sec_per_frame_webgl_warm: +(webglWarm.avg / 1000).toFixed(5),
    sec_per_frame_capture: +(frameCaptureSec / totalFrames).toFixed(5),
    sec_per_frame_end_to_end: +(totalWallSec / totalFrames).toFixed(5),
    ffprobe: probe,
    ffprobe_checks: probeChecks,
    ffprobe_all_passed: probeAllOk,
    holding_contacts: contacts,
    per_cut_contacts: perCutContacts,
    holding_proof_panels: panelMeta,
    proof_panels_all_passed: proofAllPassed,
    strict_assertions: strictChecks,
    strict_all_passed: strictChecks.allPassed,
    bbox_qa: bboxChecks,
    bbox_qa_all_passed: bboxChecks.every(isBeatOk),
    hashes_sha256: {
      mp4: sha256File(outMp4),
      sheet_beats: sha256File(beatsPng),
      sheet_holding: sha256File(holdingPng),
      sheet_compare: vsPng ? sha256File(vsPng) : null,
    },
    console_errors: consoleErrors,
    console_warnings: consoleWarnings,
    failed_requests: failedRequests,
  };
  fs.writeFileSync(path.join(OUT_DIR, "timing.json"), JSON.stringify(timing, null, 2));

  console.log(
    `[speedster-v2] DONE: ${outMp4} (${mp4Bytes.toLocaleString()} bytes) | ` +
    `webgl warm avg=${webglWarm.avg}ms p95=${webglWarm.p95}ms | enc avg=${encAll.avg}ms | ` +
    `capture=${frameCaptureSec.toFixed(2)}s ffmpeg=${ffmpegSec.toFixed(2)}s wall=${totalWallSec.toFixed(2)}s | ` +
    `probe=${probe?.codec_name}/${probe?.pix_fmt} ${probe?.width}x${probe?.height} ${probe?.nb_frames}f ${probe?.duration}s`
  );
  console.log(`[speedster-v2] QA: err=${consoleErrors.length} warn=${consoleWarnings.length} fail=${failedRequests.length} probeOk=${probeAllOk} bboxOk=${timing.bbox_qa_all_passed} strictOk=${strictChecks.allPassed} proofOk=${proofAllPassed}`);

  await browser.close();
  server.close();
  if (consoleErrors.length || consoleWarnings.length || failedRequests.length || !probeAllOk || !timing.bbox_qa_all_passed || !strictChecks.allPassed || !proofAllPassed) {
    process.exitCode = 1;
  }
}

function MONTH_SAFE(s) {
  return `_panels_${s}`;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
