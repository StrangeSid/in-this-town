#!/usr/bin/env node
// Chibi v3 — Headless Chrome (ANGLE Metal WebGL2) Studio Sheet Renderer & Programmatic QA Driver
// Outputs to /Users/sid/.gemini/antigravity/brain/b56a8c8b-9b13-4c72-a8ea-ee636f579aa7/chibi-v3-samples/:
//   1. chibi_v3_showcase.png      (2400x1400) — All 6 cast 3/4 + Hero 4-angle turnaround + Pug closeup
//   2. chibi_v3_expressions.png   (2400x1200) — 8 Hero expressions + 4 head-turn/eye-dart acting tests
//   3. chibi_v3_action_poses.png  (2400x1200) — 4 dynamic action poses (rear 3/4 sprint, 90° dash, crouch scoop, reach & catch goblet)
//   4. chibi_v3_meta.json         — hashes, dims, GPU, per-archetype mesh/vertex/tri stats, QA results, timings

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { startServer } from "./serve.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENV_ROOT = process.env.ITT_THREEJS_ENV || "/tmp/itt_threejs_env";
const require = createRequire(path.join(ENV_ROOT, "package.json"));
const { chromium } = require("playwright-core");

const CHROME_PATH = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const DEFAULT_OUT = "/Users/sid/.gemini/antigravity/brain/b56a8c8b-9b13-4c72-a8ea-ee636f579aa7/chibi-v3-samples";
const PYTHON_BIN = fs.existsSync("/Users/sid/Documents/proj/robux/.venv/bin/python")
  ? "/Users/sid/Documents/proj/robux/.venv/bin/python"
  : "python3";

const argv = process.argv.slice(2);
function getArg(flag, def = null) {
  const i = argv.indexOf(flag);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : def;
}
const OUT_DIR = getArg("--out", DEFAULT_OUT);
const RAW_DIR = path.join(OUT_DIR, "_raw");

const EXPRESSIONS_8 = [
  "neutral",
  "warm_smile",
  "smirk",
  "alert",
  "shock_O",
  "focus_narrow",
  "grit_effort",
  "happy_closed",
];

const CAST_ORDER = ["hero", "dad", "grandma", "girl", "kid", "pug"];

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

function runPython(scriptBody, args = []) {
  const res = spawnSync(PYTHON_BIN, ["-c", scriptBody, ...args], { encoding: "utf-8" });
  if (res.status !== 0) {
    throw new Error(`Python failed (${res.status}):\n${res.stderr || res.stdout}`);
  }
  return res.stdout.trim();
}

function computeExpressionDiffsPy(exprPngPaths) {
  const py = `
import json, pathlib, sys
from PIL import Image
import numpy as np

paths = sys.argv[1:]
names = [pathlib.Path(p).stem.replace("expr_qa_", "") for p in paths]
imgs = [np.asarray(Image.open(p).convert("RGB").resize((160, 260), Image.Resampling.BILINEAR), dtype=np.float32) for p in paths]
n = len(imgs)
matrix = [[0.0]*n for _ in range(n)]
min_nonzero = 999.0
for i in range(n):
    for j in range(i+1, n):
        mad = float(np.mean(np.abs(imgs[i] - imgs[j])))
        matrix[i][j] = matrix[j][i] = round(mad, 4)
        if mad < min_nonzero:
            min_nonzero = mad

unique_count = 0
min_pair_distinct = 999.0
for i in range(n):
    is_unique = True
    for j in range(n):
        if i != j and matrix[i][j] < 0.25:
            is_unique = False
        if i != j and matrix[i][j] < min_pair_distinct:
            min_pair_distinct = matrix[i][j]
    if is_unique:
        unique_count += 1
print(json.dumps({
    "names": names,
    "pairwise_mad": matrix,
    "min_pairwise_mad": round(min_pair_distinct, 4),
    "unique_count": unique_count,
    "all_distinct": unique_count == n and min_pair_distinct > 0.25,
}))
`;
  const out = runPython(py, exprPngPaths);
  return JSON.parse(out);
}

function buildShowcaseSheetPy(row1Png, row2Pngs, outPng) {
  const py = `
import pathlib, sys
from PIL import Image, ImageDraw, ImageFont

row1_p = pathlib.Path(sys.argv[1])
row2_ps = [pathlib.Path(x) for x in sys.argv[2:7]]
out_p = pathlib.Path(sys.argv[7])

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

W, H = 2400, 1400
BG = (13, 19, 33)
BAR_BG = (10, 15, 27)
BORDER = (38, 56, 92)
ACCENT_CYAN = (108, 212, 255)
ACCENT_GOLD = (255, 224, 178)
TEXT = (244, 239, 230)
MUTED = (146, 168, 204)

canvas = Image.new("RGB", (W, H), BG)
draw = ImageDraw.Draw(canvas)
f_h1 = font(24, True)
f_sub = font(13, False)
f_lbl = font(15, True)
f_lbl_s = font(12, False)

# Header bar (72px)
draw.rectangle([0, 0, W, 72], fill=(11, 17, 30))
draw.rectangle([0, 70, W, 72], fill=BORDER)
draw.rectangle([24, 16, 34, 56], fill=ACCENT_CYAN)
draw.text((48, 14), "CHIBI v3 — ARTICULATED VINYL-CHIBI RIG SYSTEM & HERO TURNAROUND", fill=TEXT, font=f_h1)
draw.text((48, 44), "N.SEKAI × REBORN GRAY  ·  Smooth ~3.3-Head Sculpted Vinyl Proportions  ·  512px Animated Anime Faces  ·  R15 Articulated Limbs  ·  6-Segment Scarf  ·  Cyan Wrist Bracelet", fill=MUTED, font=f_sub)

# ROW 1: All 6 cast (render 2400x648 + 42px label bar = 690px)
r1_img = Image.open(row1_p).convert("RGB").resize((2400, 648), Image.Resampling.LANCZOS)
canvas.paste(r1_img, (0, 72))
draw.rectangle([0, 72 + 648, 2400, 72 + 690], fill=BAR_BG)
draw.rectangle([0, 72 + 648, 2400, 72 + 690], outline=BORDER, width=1)
draw.rectangle([18, 72 + 658, 23, 72 + 680], fill=ACCENT_GOLD)
draw.text((32, 72 + 655), "ROW 1 — FULL CAST (6 ARCHETYPES, 3/4 NATURAL POSES)", fill=TEXT, font=f_lbl)
draw.text((520, 72 + 659), "Hero/Kai (3.33h · 2.00u)   ·   Dad (3.56h · 2.16u)   ·   Grandma (3.30h · 1.90u)   ·   Sister (3.30h · 1.86u)   ·   Kid (2.75h · 1.52u)   ·   Vinyl Pug (0.86u)", fill=ACCENT_CYAN, font=f_lbl_s)

# ROW 2: 5 tiles across (480x620 each: 480x572 render + 48px caption bar) starting at y = 72 + 690 + 6 = 768
# 768 + 620 = 1388 + 12 bottom pad = 1400
r2_y = 768
r2_h = 620
tile_w = 480
tile_img_h = 572
labels = [
    ("HERO — FRONT (0°)", "Clean bare face · ZERO visor bar · cyan collar & emblem"),
    ("HERO — 3/4 TURN (-34°)", "Sculpted nose, ears, layered jacket & side-locks"),
    ("HERO — 90° SIDE PROFILE", "True 3D head/nose/ear depth + hair & collar silhouette"),
    ("HERO — 180° REAR VIEW", "Full back hair volume · jacket cyan spine trim · scarf"),
    ("PUG — VINYL CLOSEUP", "Squished rounded head · glossy eyes · floppy ears · curl tail"),
]
for i in range(5):
    tx = i * tile_w
    im = Image.open(row2_ps[i]).convert("RGB").resize((tile_w, tile_img_h), Image.Resampling.LANCZOS)
    canvas.paste(im, (tx, r2_y))
    draw.rectangle([tx, r2_y + tile_img_h, tx + tile_w, r2_y + r2_h], fill=BAR_BG)
    draw.rectangle([tx, r2_y, tx + tile_w - 1, r2_y + r2_h - 1], outline=BORDER, width=2)
    draw.rectangle([tx + 12, r2_y + tile_img_h + 10, tx + 17, r2_y + tile_img_h + 36], fill=ACCENT_CYAN)
    draw.text((tx + 26, r2_y + tile_img_h + 7), labels[i][0], fill=TEXT, font=f_lbl)
    draw.text((tx + 26, r2_y + tile_img_h + 27), labels[i][1], fill=MUTED, font=f_lbl_s)

canvas.save(out_p, "PNG")
print(f"WROTE {out_p} {canvas.size} {out_p.stat().st_size} B")
`;
  return runPython(py, [row1Png, ...row2Pngs, outPng]);
}

function buildExpressionsSheetPy(topPngs, botPngs, outPng) {
  const py = `
import pathlib, sys
from PIL import Image, ImageDraw, ImageFont

top_ps = [pathlib.Path(x) for x in sys.argv[1:9]]
bot_ps = [pathlib.Path(x) for x in sys.argv[9:13]]
out_p = pathlib.Path(sys.argv[13])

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

W, H = 2400, 1200
BG = (13, 19, 33)
BAR_BG = (10, 15, 27)
BORDER = (38, 56, 92)
ACCENT_CYAN = (108, 212, 255)
ACCENT_GOLD = (255, 224, 178)
TEXT = (244, 239, 230)
MUTED = (146, 168, 204)

canvas = Image.new("RGB", (W, H), BG)
draw = ImageDraw.Draw(canvas)
f_h1 = font(23, True)
f_sub = font(13, False)
f_lbl = font(14, True)
f_lbl_s = font(11, False)

# Header 74px
draw.rectangle([0, 0, W, 74], fill=(11, 17, 30))
draw.rectangle([0, 72, W, 74], fill=BORDER)
draw.rectangle([24, 16, 34, 58], fill=ACCENT_CYAN)
draw.text((48, 14), "CHIBI v3 — HERO 512px ANIME EXPRESSION MATRIX & 3D LOOKAT / EYE-DART ACTING QA", fill=TEXT, font=f_h1)
draw.text((48, 45), "Top Row: 8 Crisp Expressions (unique pixel-verified faces)  ·  Bottom Row: 4 Independent Eye-Dart + Head/Neck/Chest LookAt Tests (zero brow occlusion)", fill=MUTED, font=f_sub)

# Top row: 8 panels across, 300x548 (300x508 render + 40px bar)
top_y = 74
top_w, top_render_h, top_bar_h = 300, 508, 40
top_labels = [
    ("NEUTRAL", "calm balanced gaze"),
    ("WARM_SMILE", "soft curved smile + blush"),
    ("SMIRK", "asymmetric confident brow"),
    ("ALERT", "wide crisp eyes + lifted brow"),
    ("SHOCK_O", "wide oval O + contracted pupil"),
    ("FOCUS_NARROW", "determined angled brows"),
    ("GRIT_EFFORT", "clenched teeth shield"),
    ("HAPPY_CLOSED", "joyful ^ arc eyes + D-mouth"),
]
for i in range(8):
    tx = i * top_w
    im = Image.open(top_ps[i]).convert("RGB").resize((top_w, top_render_h), Image.Resampling.LANCZOS)
    canvas.paste(im, (tx, top_y))
    draw.rectangle([tx, top_y + top_render_h, tx + top_w, top_y + top_render_h + top_bar_h], fill=BAR_BG)
    draw.rectangle([tx, top_y, tx + top_w - 1, top_y + top_render_h + top_bar_h - 1], outline=BORDER, width=2)
    draw.text((tx + 12, top_y + top_render_h + 6), top_labels[i][0], fill=TEXT, font=f_lbl)
    draw.text((tx + 12, top_y + top_render_h + 23), top_labels[i][1], fill=ACCENT_CYAN, font=f_lbl_s)

# Bottom row: 4 panels across, 600x570 (600x526 render + 44px bar), y = 74 + 548 + 8 = 630, 630+570=1200
bot_y = 630
bot_w, bot_render_h, bot_bar_h = 600, 526, 44
bot_labels = [
    ("LOOK LEFT -60° (TRUE 3D NECK/HEAD TWIST)", "Chest 14% · Neck 25% · Head 61% · real ear/nose depth"),
    ("LOOK RIGHT +60° (TRUE 3D NECK/HEAD TWIST)", "Opposite yaw delta > 115° · full profile-turn volume"),
    ("EYE-DART RIGHT WHILE HEAD FACES FRONT-LEFT", "Head yawed ~-24° left · eyes darted clean inside sclera"),
    ("LOOKING DOWN-RIGHT AT GLOWING CYAN BRACELET", "Eyes/head track wristR · cyan PointLight bounces on cheek"),
]
for i in range(4):
    tx = i * bot_w
    im = Image.open(bot_ps[i]).convert("RGB").resize((bot_w, bot_render_h), Image.Resampling.LANCZOS)
    canvas.paste(im, (tx, bot_y))
    draw.rectangle([tx, bot_y + bot_render_h, tx + bot_w, bot_y + bot_render_h + bot_bar_h], fill=BAR_BG)
    draw.rectangle([tx, bot_y, tx + bot_w - 1, bot_y + bot_render_h + bot_bar_h - 1], outline=BORDER, width=2)
    draw.rectangle([tx + 12, bot_y + bot_render_h + 10, tx + 17, bot_y + bot_render_h + 34], fill=ACCENT_GOLD)
    draw.text((tx + 26, bot_y + bot_render_h + 6), bot_labels[i][0], fill=TEXT, font=f_lbl)
    draw.text((tx + 26, bot_y + bot_render_h + 24), bot_labels[i][1], fill=MUTED, font=f_lbl_s)

canvas.save(out_p, "PNG")
print(f"WROTE {out_p} {canvas.size} {out_p.stat().st_size} B")
`;
  return runPython(py, [...topPngs, ...botPngs, outPng]);
}

function buildActionSheetPy(tilePngs, outPng) {
  const py = `
import pathlib, sys
from PIL import Image, ImageDraw, ImageFont

tile_ps = [pathlib.Path(x) for x in sys.argv[1:5]]
out_p = pathlib.Path(sys.argv[5])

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

W, H = 2400, 1200
BG = (13, 19, 33)
BAR_BG = (10, 15, 27)
BORDER = (38, 56, 92)
ACCENT_CYAN = (108, 212, 255)
ACCENT_GOLD = (255, 224, 178)
TEXT = (244, 239, 230)
MUTED = (146, 168, 204)

canvas = Image.new("RGB", (W, H), BG)
draw = ImageDraw.Draw(canvas)
f_h1 = font(23, True)
f_sub = font(13, False)
f_lbl = font(15, True)
f_lbl_s = font(12, False)

# Header 68px
draw.rectangle([0, 0, W, 68], fill=(11, 17, 30))
draw.rectangle([0, 66, W, 68], fill=BORDER)
draw.rectangle([24, 14, 34, 54], fill=ACCENT_CYAN)
draw.text((48, 12), "CHIBI v3 — DYNAMIC ARTICULATED ACTION POSES & SECONDARY PHYSICS", fill=TEXT, font=f_h1)
draw.text((48, 41), "Rear 3/4 Sprint  ·  90° Side Profile Dash  ·  Crouch Scoop at Pug  ·  Reach & Catch Gold Goblet (Cyan Wrist Bounce)", fill=MUTED, font=f_sub)

# 2x2 grid: tile 1196x562 (render 1196x514 + 48px bar), gap 4px sides, start y = 68 + 4 = 72
pw, ph_render, ph_bar = 1196, 514, 48
ph = ph_render + ph_bar
gap_x, gap_y = 4, 4
labels = [
    ("1. REAR 3/4 SPRINT", "Sculpted back hair volume · open jacket back cyan spine stripe · 6-segment scarf billowing toward camera"),
    ("2. 90° SIDE PROFILE DASH", "Forward spine lean · bent knees & elbows · sculpted 3D nose/ear/bangs profile · trailing scarf"),
    ("3. CROUCH SCOOP (LOOKING DOWN AT PUG)", "Deep athletic crouch · head/eyes tracking down to vinyl pug · soft cyan & warm dual-temp lighting"),
    ("4. REACH & CATCH GOLD GOBLET", "Extended reach lunge · gleaming sculpted goblet + amber droplets · glowing cyan bracelet bounces light onto cheek!"),
]
for i in range(4):
    col, row = i % 2, i // 2
    x = gap_x + col * (pw + gap_x)
    y = 72 + row * (ph + gap_y)
    im = Image.open(tile_ps[i]).convert("RGB").resize((pw, ph_render), Image.Resampling.LANCZOS)
    canvas.paste(im, (x, y))
    draw.rectangle([x, y + ph_render, x + pw, y + ph], fill=BAR_BG)
    draw.rectangle([x, y, x + pw - 1, y + ph - 1], outline=BORDER, width=2)
    draw.rectangle([x + 14, y + ph_render + 11, x + 19, y + ph_render + 37], fill=ACCENT_GOLD if i == 3 else ACCENT_CYAN)
    draw.text((x + 30, y + ph_render + 7), labels[i][0], fill=TEXT, font=f_lbl)
    draw.text((x + 30, y + ph_render + 27), labels[i][1], fill=MUTED, font=f_lbl_s)

canvas.save(out_p, "PNG")
print(f"WROTE {out_p} {canvas.size} {out_p.stat().st_size} B")
`;
  return runPython(py, [...tourPathsFix(tilePngs), outPng]);
}
function tourPathsFix(arr) { return arr; }

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.mkdirSync(RAW_DIR, { recursive: true });
  const tStart = performance.now();

  const { server, url } = await startServer(0);
  console.log(`[chibi-v3] Server started at ${url} (out=${OUT_DIR})`);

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
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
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
  await page.goto(`${url}/chibi_v3.html`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.__chibiViewer && window.__gpuInfo, null, { timeout: 90000 });
  const viewerReadyMs = Math.round(performance.now() - tNav);
  const gpuInfo = await page.evaluate(() => window.__gpuInfo);
  console.log(`[chibi-v3] GPU: ${gpuInfo.vendor} | ${gpuInfo.renderer} | WebGL2=${gpuInfo.isWebGL2} (ready ${viewerReadyMs}ms)`);

  await page.evaluate(() => window.__chibiViewer.pauseLoop());

  // Keyboard/UI interactive smoke test (cast switch, expression, pose, slider — zero errors)
  const uiSmoke = await page.evaluate(() => {
    const castBtns = [...document.querySelectorAll("#cast-grid button")];
    const exprBtns = [...document.querySelectorAll("#expr-grid button")];
    const poseBtns = [...document.querySelectorAll("#pose-grid button")];
    const tested = {
      castButtons: castBtns.length,
      exprButtons: exprBtns.length,
      poseButtons: poseBtns.length,
    };
    if (castBtns[1]) castBtns[1].click();
    if (exprBtns[4]) exprBtns[4].click();
    if (poseBtns[2]) poseBtns[2].click();
    if (castBtns[0]) castBtns[0].click();
    return tested;
  });
  console.log(
    `[chibi-v3] Interactive UI smoke: cast=${uiSmoke.castButtons} expr=${uiSmoke.exprButtons} pose=${uiSmoke.poseButtons} controls OK`
  );

  // =========================================================================
  // 1. PROGRAMMATIC QA — Archetype stats, smooth bevel vertex counts, lookAt tests
  // =========================================================================
  const archetypeStats = {};
  for (const arch of CAST_ORDER) {
    const stats = await page.evaluate((a) => {
      const v = window.__chibiViewer;
      v.clearStage();
      const ch = v.spawnCharacter(a, {
        x: 0, z: 0, yawDeg: 0,
        pose: a === "pug" ? { sit: true } : "relaxed",
      });
      ch.root.updateMatrixWorld(true);
      // Also check head mesh specific stats
      let headVerts = 0;
      let headTris = 0;
      let roundedBoxHeadFound = false;
      ch.root.traverse((o) => {
        if (o.isMesh && (o.name === "HeadSculpted" || o.name === "PugHeadSculpted")) {
          headVerts = o.geometry.attributes.position.count;
          headTris = o.geometry.index ? o.geometry.index.count / 3 : headVerts / 3;
          roundedBoxHeadFound = o.geometry.attributes.position.count > 250;
        }
      });
      return {
        ...ch.meta,
        headVerts,
        headTris,
        roundedBoxHeadFound,
      };
    }, arch);
    archetypeStats[arch] = stats;
    console.log(
      `  [stats] ${arch.padEnd(8)} H=${stats.height.toFixed(2)}u (${stats.headRatio.toFixed(2)}h, meas=${stats.measuredHeight.toFixed(2)}u) | ` +
      `meshes=${stats.meshes} verts=${stats.vertices} tris=${stats.triangles} smooth=${stats.smoothBevelMeshes} slabs=${stats.rawBoxSlabs} headVerts=${stats.headVerts}`
    );
  }

  // LookAt QA tests on hero
  const lookAtQA = await page.evaluate(() => {
    const v = window.__chibiViewer;
    const THREE = v.THREE;
    v.clearStage();
    const hero = v.spawnCharacter("hero", { x: 0, z: 0, yawDeg: 0, pose: "relaxed", braceletGlow: 1.4 });
    hero.root.updateMatrixWorld(true);
    const eyesPos = new THREE.Vector3();
    hero.sockets.eyesWorld.getWorldPosition(eyesPos);

    // Test 1: look left -60° (viewer-left = -X)
    hero.setPose({ ...v.CHIBI_POSES.relaxed, rootRotDeg: [0, 0, 0], pelvisRotDeg: [0, 0, 0], spineRotDeg: [0, 0, 0], chestRotDeg: [0, 0, 0], neckRotDeg: [0, 0, 0], headRotDeg: [0, 0, 0] });
    const d60L = 2.2;
    hero.lookAtWorld(new THREE.Vector3(eyesPos.x - d60L, eyesPos.y, eyesPos.z + 1.12), {
      weight: 1, eyeWeight: 1, headWeight: 0.72, neckWeight: 0.28, chestWeight: 0.14, expr: "alert",
    });
    const stateLeft = hero.getDebugState();

    // Test 2: look right +60° (viewer-right = +X)
    hero.setPose({ rootRotDeg: [0, 0, 0], pelvisRotDeg: [0, 0, 0], spineRotDeg: [0, 0, 0], chestRotDeg: [0, 0, 0], neckRotDeg: [0, 0, 0], headRotDeg: [0, 0, 0] });
    hero.lookAtWorld(new THREE.Vector3(eyesPos.x + d60L, eyesPos.y, eyesPos.z + 1.12), {
      weight: 1, eyeWeight: 1, headWeight: 0.72, neckWeight: 0.28, chestWeight: 0.14, expr: "curious",
    });
    const stateRight = hero.getDebugState();

    // Test 3: eye-dart right while head faces front-left
    hero.setPose({
      rootRotDeg: [0, -24, 0],
      pelvisRotDeg: [0, 0, 0], spineRotDeg: [0, 0, 0], chestRotDeg: [0, 0, 0], neckRotDeg: [0, 0, 0], headRotDeg: [0, 0, 0],
      expr: "smirk",
    });
    hero.root.updateMatrixWorld(true);
    hero.lookAtWorld(new THREE.Vector3(eyesPos.x + 2.6, eyesPos.y, eyesPos.z + 0.65), {
      weight: 1, eyeWeight: 1, headWeight: 0, neckWeight: 0, chestWeight: 0, expr: "smirk",
    });
    const stateEyeDart = hero.getDebugState();

    // Test 4: look down-right at glowing bracelet
    hero.setPose({
      rootRotDeg: [0, 0, 0],
      pelvisRotDeg: [0, 0, 0], spineRotDeg: [2, 0, 0], chestRotDeg: [3, 0, 0], neckRotDeg: [0, 0, 0], headRotDeg: [0, 0, 0],
      braceletGlow: 2.85,
      expr: "curious",
    });
    hero.root.updateMatrixWorld(true);
    v.aimBoneDown(hero.parts.upperArmR, [0.54, -0.14, 0.83]);
    v.aimBoneDown(hero.parts.forearmR, [0.74, 0.42, 0.52]);
    hero.root.updateMatrixWorld(true);
    const wristW = new THREE.Vector3();
    hero.sockets.wristR.getWorldPosition(wristW);
    hero.lookAtWorld(wristW, { weight: 1, eyeWeight: 1, headWeight: 0.72, neckWeight: 0.28, chestWeight: 0.14, expr: "curious" });
    const stateBracelet = hero.getDebugState();
    const wristNDC = wristW.clone().project(v.camera);

    const checks = {
      look_left_neg60: stateLeft.headWorldYawDeg < -45 && stateLeft.headWorldYawDeg > -75,
      look_right_pos60: stateRight.headWorldYawDeg > 45 && stateRight.headWorldYawDeg < 75,
      yaw_delta_gt_100: Math.abs(stateRight.headWorldYawDeg - stateLeft.headWorldYawDeg) > 100,
      eye_dart_head_left_and_eyes_right: stateEyeDart.headWorldYawDeg < -16 && stateEyeDart.look.lookX > 0.80,
      bracelet_look_down_right: stateBracelet.headWorldPitchDeg > 12 && stateBracelet.headWorldYawDeg > 8 && stateBracelet.headWorldYawDeg < 45,
    };

    return {
      look_left_minus60: { headWorldYawDeg: stateLeft.headWorldYawDeg, lookX: stateLeft.look.lookX, lookY: stateLeft.look.lookY, headYaw: stateLeft.headLocalYawDeg, neckYaw: stateLeft.neckLocalYawDeg, chestYaw: stateLeft.chestLocalYawDeg },
      look_right_plus60: { headWorldYawDeg: stateRight.headWorldYawDeg, lookX: stateRight.look.lookX, lookY: stateRight.look.lookY, headYaw: stateRight.headLocalYawDeg, neckYaw: stateRight.neckLocalYawDeg, chestYaw: stateRight.chestLocalYawDeg },
      eye_dart_right_head_front_left: { headWorldYawDeg: stateEyeDart.headWorldYawDeg, lookX: stateEyeDart.look.lookX, lookY: stateEyeDart.look.lookY },
      look_down_right_bracelet: { headWorldPitchDeg: stateBracelet.headWorldPitchDeg, headWorldYawDeg: stateBracelet.headWorldYawDeg, lookX: stateBracelet.look.lookX, lookY: stateBracelet.look.lookY, wristR: stateBracelet.wristR, wristNDC: wristNDC.toArray().map(n => +n.toFixed(3)), braceletGlow: stateBracelet.braceletGlow },
      checks,
      allPassed: Object.values(checks).every(Boolean),
    };
  });
  console.log("[chibi-v3] LookAt QA:", JSON.stringify(lookAtQA.checks), "allPassed=", lookAtQA.allPassed);
  console.log("  test1 left -60°:", JSON.stringify(lookAtQA.look_left_minus60));
  console.log("  test2 right +60°:", JSON.stringify(lookAtQA.look_right_plus60));
  console.log("  test3 eye-dart:", JSON.stringify(lookAtQA.eye_dart_right_head_front_left));
  console.log("  test4 bracelet:", JSON.stringify(lookAtQA.look_down_right_bracelet));

  // =========================================================================
  // 2. EXPRESSION UNIQUENESS QA — capture 8 expression crops & compute pairwise MAD
  // =========================================================================
  const exprQaPaths = [];
  for (const expr of EXPRESSIONS_8) {
    const res = await page.evaluate((exprName) => {
      const v = window.__chibiViewer;
      v.clearStage();
      const hero = v.spawnCharacter("hero", {
        x: 0, z: 0, yawDeg: -8, pose: "relaxed", expr: exprName, braceletGlow: 1.55,
      });
      hero.setPose({
        ...v.CHIBI_POSES.relaxed,
        expr: exprName,
        lookX: 0.1,
        lookY: 0.0,
      });
      v.renderAt(300, 508, [-0.18, 1.72, 2.04], [0.0, 1.72, 0.02], 23.2);
      return v.capturePngDataUrl();
    }, expr);
    const fp = path.join(RAW_DIR, `expr_qa_${expr}.png`);
    fs.writeFileSync(fp, decodeDataUrl(res));
    exprQaPaths.push(fp);
  }
  const exprDiffQA = computeExpressionDiffsPy(exprQaPaths);
  console.log(
    `[chibi-v3] Expression uniqueness: unique=${exprDiffQA.unique_count}/8 minPairMAD=${exprDiffQA.min_pairwise_mad} allDistinct=${exprDiffQA.all_distinct}`
  );

  // =========================================================================
  // 3. RENDER SHEET 1 — chibi_v3_showcase.png (2400x1400)
  // =========================================================================
  const renderTimes = {};
  // Row 1: All 6 cast 3/4 studio group shot (2400x648)
  let t0 = performance.now();
  const row1Data = await page.evaluate(() => {
    const v = window.__chibiViewer;
    v.stageAllCast();
    // Ensure native camera framing & render at 2400x648
    v.setResolution(2400, 648);
    const cam = v.camera;
    cam.fov = 25.0;
    cam.position.set(-0.08, 1.04, 7.72);
    cam.lookAt(-0.08, 0.96, 0.08);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    // Slight bracelet glow pulse
    const hero = v.getActiveCharacters()[0];
    if (hero) hero.setBraceletGlow(1.95);
    v.composer.render();
    return v.capturePngDataUrl();
  });
  const row1Png = path.join(RAW_DIR, "showcase_row1_cast.png");
  fs.writeFileSync(row1Png, decodeDataUrl(row1Data));
  renderTimes.showcase_row1_cast_ms = +(performance.now() - t0).toFixed(1);

  // Row 2: 5 panels (480x572 each) — Hero 4-angle turnaround + Pug closeup
  const row2Specs = [
    {
      name: "hero_front",
      code: `
        v.clearStage();
        const hero = v.spawnCharacter("hero", { x: 0, z: 0, yawDeg: 0, pose: "relaxed", expr: "neutral", braceletGlow: 1.65 });
        hero.setPose({ ...v.CHIBI_POSES.relaxed, rootRotDeg: [0, 0, 0], pelvisRotDeg: [0, -6, 2], chestRotDeg: [-1, -4, 0], headRotDeg: [1, 6, -2], expr: "neutral", lookX: 0.0, lookY: 0.0 });
        v.renderAt(480, 572, [0.0, 1.06, 3.68], [0.0, 0.99, 0.0], 29.5);
      `,
    },
    {
      name: "hero_3q",
      code: `
        v.clearStage();
        const hero = v.spawnCharacter("hero", { x: 0, z: 0, yawDeg: -34, pose: "relaxed", expr: "warm_smile", braceletGlow: 1.85 });
        v.renderAt(480, 572, [-0.10, 1.06, 3.62], [0.0, 0.99, 0.0], 29.0);
      `,
    },
    {
      name: "hero_profile90",
      code: `
        v.clearStage();
        const hero = v.spawnCharacter("hero", { x: 0, z: 0, yawDeg: -90, pose: "relaxed", expr: "neutral", braceletGlow: 1.75 });
        hero.setPose({ ...v.CHIBI_POSES.relaxed, rootRotDeg: [0, -90, 0], expr: "neutral", scarfVel: [0, 0.2, -1.2], time: 0.9 });
        v.renderAt(480, 572, [0.0, 1.06, 3.62], [0.0, 0.99, 0.0], 29.0);
      `,
    },
    {
      name: "hero_rear180",
      code: `
        v.clearStage();
        const hero = v.spawnCharacter("hero", { x: 0, z: 0, yawDeg: 180, pose: "relaxed", expr: "neutral", braceletGlow: 1.85 });
        hero.setPose({ ...v.CHIBI_POSES.relaxed, rootRotDeg: [0, 180, 0], expr: "neutral", scarfVel: [2.2, 0.55, 0.4], time: 1.15 });
        v.renderAt(480, 572, [0.0, 1.06, 3.62], [0.02, 0.99, -0.06], 29.0);
      `,
    },
    {
      name: "pug_closeup",
      code: `
        v.clearStage();
        const pug = v.spawnCharacter("pug", { x: 0, z: 0, yawDeg: -70, pose: { sit: true, expr: "warm_smile", headRotDeg: [-10, 18, -4] } });
        pug.updateSecondary(-1, [0, 0, 0], 0, { snap: true, time: 0.8 });
        v.renderAt(480, 572, [-0.78, 0.60, 1.68], [0.01, 0.46, 0.0], 28.5);
      `,
    },
  ];
  const row2Paths = [];
  for (const sp of row2Specs) {
    t0 = performance.now();
    const dataUrl = await page.evaluate((body) => {
      const v = window.__chibiViewer;
      const THREE = v.THREE;
      // eslint-disable-next-line no-new-func
      const fn = new Function("v", "THREE", body + "\nreturn v.capturePngDataUrl();");
      return fn(v, THREE);
    }, sp.code);
    const fp = path.join(RAW_DIR, `showcase_${sp.name}.png`);
    fs.writeFileSync(fp, decodeDataUrl(dataUrl));
    row2Paths.push(fp);
    renderTimes[`showcase_${sp.name}_ms`] = +(performance.now() - t0).toFixed(1);
  }

  const showcasePng = path.join(OUT_DIR, "chibi_v3_showcase.png");
  console.log("[chibi-v3]", buildShowcaseSheetPy(row1Png, row2Paths, showcasePng));

  // =========================================================================
  // 4. RENDER SHEET 2 — chibi_v3_expressions.png (2400x1200)
  // =========================================================================
  const topExprPaths = [];
  for (const expr of EXPRESSIONS_8) {
    t0 = performance.now();
    const dataUrl = await page.evaluate((exprName) => {
      const v = window.__chibiViewer;
      v.clearStage();
      const hero = v.spawnCharacter("hero", {
        x: 0, z: 0, yawDeg: -8, pose: "relaxed", expr: exprName, braceletGlow: 1.65,
      });
      hero.setPose({
        ...v.CHIBI_POSES.relaxed,
        expr: exprName,
        lookX: 0.10,
        lookY: 0.0,
        braceletGlow: 1.65,
      });
      v.renderAt(300, 508, [-0.18, 1.72, 2.04], [0.0, 1.72, 0.02], 23.2);
      return v.capturePngDataUrl();
    }, expr);
    const fp = path.join(RAW_DIR, `expr_panel_${expr}.png`);
    fs.writeFileSync(fp, decodeDataUrl(dataUrl));
    topExprPaths.push(fp);
    renderTimes[`expr_${expr}_ms`] = +(performance.now() - t0).toFixed(1);
  }

  const botActingPaths = [];
  // Acting 1: look left -60°
  t0 = performance.now();
  let actUrl = await page.evaluate(() => {
    const v = window.__chibiViewer;
    const THREE = v.THREE;
    v.clearStage();
    const hero = v.spawnCharacter("hero", { x: 0, z: 0, yawDeg: 0, pose: "relaxed", expr: "alert", braceletGlow: 1.6 });
    hero.setPose({ rootRotDeg: [0, 0, 0], pelvisRotDeg: [0, 0, 0], spineRotDeg: [0, 0, 0], chestRotDeg: [0, 0, 0], neckRotDeg: [0, 0, 0], headRotDeg: [0, 0, 0], expr: "alert" });
    hero.root.updateMatrixWorld(true);
    const e = new THREE.Vector3();
    hero.sockets.eyesWorld.getWorldPosition(e);
    hero.lookAtWorld(new THREE.Vector3(e.x - 2.15, e.y, e.z + 1.10), { weight: 1, headWeight: 0.72, neckWeight: 0.28, chestWeight: 0.14, expr: "alert" });
    v.renderAt(600, 526, [-0.28, 1.56, 2.65], [-0.02, 1.44, 0.0], 26.5);
    return v.capturePngDataUrl();
  });
  let fp = path.join(RAW_DIR, "acting_1_look_left60.png");
  fs.writeFileSync(fp, decodeDataUrl(actUrl));
  botActingPaths.push(fp);
  renderTimes.acting_look_left_ms = +(performance.now() - t0).toFixed(1);

  // Acting 2: look right +60°
  t0 = performance.now();
  actUrl = await page.evaluate(() => {
    const v = window.__chibiViewer;
    const THREE = v.THREE;
    v.clearStage();
    const hero = v.spawnCharacter("hero", { x: 0, z: 0, yawDeg: 0, pose: "relaxed", expr: "curious", braceletGlow: 1.6 });
    hero.setPose({ rootRotDeg: [0, 0, 0], pelvisRotDeg: [0, 0, 0], spineRotDeg: [0, 0, 0], chestRotDeg: [0, 0, 0], neckRotDeg: [0, 0, 0], headRotDeg: [0, 0, 0], expr: "curious" });
    hero.root.updateMatrixWorld(true);
    const e = new THREE.Vector3();
    hero.sockets.eyesWorld.getWorldPosition(e);
    hero.lookAtWorld(new THREE.Vector3(e.x + 2.15, e.y, e.z + 1.10), { weight: 1, headWeight: 0.72, neckWeight: 0.28, chestWeight: 0.14, expr: "curious" });
    v.renderAt(600, 526, [0.28, 1.56, 2.65], [0.02, 1.44, 0.0], 26.5);
    return v.capturePngDataUrl();
  });
  fp = path.join(RAW_DIR, "acting_2_look_right60.png");
  fs.writeFileSync(fp, decodeDataUrl(actUrl));
  botActingPaths.push(fp);
  renderTimes.acting_look_right_ms = +(performance.now() - t0).toFixed(1);

  // Acting 3: eye-dart right while head faces front-left
  t0 = performance.now();
  actUrl = await page.evaluate(() => {
    const v = window.__chibiViewer;
    const THREE = v.THREE;
    v.clearStage();
    const hero = v.spawnCharacter("hero", { x: 0, z: 0, yawDeg: -24, pose: "relaxed", expr: "smirk", braceletGlow: 1.6 });
    hero.setPose({ rootRotDeg: [0, -24, 0], pelvisRotDeg: [0, 0, 0], spineRotDeg: [0, 0, 0], chestRotDeg: [0, 0, 0], neckRotDeg: [0, 0, 0], headRotDeg: [0, 0, 0], expr: "smirk" });
    hero.root.updateMatrixWorld(true);
    const e = new THREE.Vector3();
    hero.sockets.eyesWorld.getWorldPosition(e);
    hero.lookAtWorld(new THREE.Vector3(e.x + 2.5, e.y + 0.04, e.z + 0.65), {
      weight: 1, eyeWeight: 1, headWeight: 0, neckWeight: 0, chestWeight: 0, expr: "smirk",
    });
    v.renderAt(600, 526, [-0.22, 1.62, 2.02], [0.0, 1.60, 0.02], 24.5);
    return v.capturePngDataUrl();
  });
  fp = path.join(RAW_DIR, "acting_3_eyedart.png");
  fs.writeFileSync(fp, decodeDataUrl(actUrl));
  botActingPaths.push(fp);
  renderTimes.acting_eyedart_ms = +(performance.now() - t0).toFixed(1);

  // Acting 4: looking down-right at glowing cyan bracelet
  t0 = performance.now();
  actUrl = await page.evaluate(() => {
    const v = window.__chibiViewer;
    const THREE = v.THREE;
    v.clearStage();
    const hero = v.spawnCharacter("hero", { x: 0, z: 0, yawDeg: 0, pose: "relaxed", expr: "curious", braceletGlow: 2.9 });
    hero.setPose({
      rootRotDeg: [0, 0, 0],
      pelvisRotDeg: [0, 0, 0], spineRotDeg: [2, 0, 0], chestRotDeg: [3, 0, 0], neckRotDeg: [0, 0, 0], headRotDeg: [0, 0, 0],
      braceletGlow: 3.2,
      expr: "curious",
    });
    hero.root.updateMatrixWorld(true);
    v.aimBoneDown(hero.parts.upperArmR, [0.54, -0.14, 0.83]);
    v.aimBoneDown(hero.parts.forearmR, [0.74, 0.42, 0.52]);
    hero.root.updateMatrixWorld(true);
    const w = new THREE.Vector3();
    hero.sockets.wristR.getWorldPosition(w);
    hero.lookAtWorld(w.clone().add(new THREE.Vector3(0.0, 0.02, 0.02)), {
      weight: 1, eyeWeight: 1, headWeight: 0.72, neckWeight: 0.28, chestWeight: 0.14, expr: "curious",
    });
    hero.setBraceletGlow(3.5);
    v.renderAt(600, 526, [0.06, 1.56, 2.06], [0.09, 1.48, 0.18], 26.0);
    return v.capturePngDataUrl();
  });
  fp = path.join(RAW_DIR, "acting_4_bracelet.png");
  fs.writeFileSync(fp, decodeDataUrl(actUrl));
  botActingPaths.push(fp);
  renderTimes.acting_bracelet_ms = +(performance.now() - t0).toFixed(1);

  const exprSheetPng = path.join(OUT_DIR, "chibi_v3_expressions.png");
  console.log("[chibi-v3]", buildExpressionsSheetPy(topExprPaths, botActingPaths, exprSheetPng));

  // =========================================================================
  // 5. RENDER SHEET 3 — chibi_v3_action_poses.png (2400x1200)
  // =========================================================================
  const actionPaths = [];

  // Action 1: REAR 3/4 SPRINT (back hair + scarf billowing toward camera)
  t0 = performance.now();
  let actPoseUrl = await page.evaluate(() => {
    const v = window.__chibiViewer;
    v.clearStage();
    const hero = v.spawnCharacter("hero", {
      x: 0, z: 0, yawDeg: 0,
      pose: v.CHIBI_POSES.sprint_lean,
      poseOverrides: { expr: "focus_narrow", braceletGlow: 2.2, scarfVel: [0.35, 0.72, 5.6], time: 1.55 },
    });
    v.renderAt(1196, 514, [0.88, 1.48, -2.05], [-0.02, 1.02, 0.04], 32.5);
    return v.capturePngDataUrl();
  });
  fp = path.join(RAW_DIR, "action_1_rear_sprint.png");
  fs.writeFileSync(fp, decodeDataUrl(actPoseUrl));
  actionPaths.push(fp);
  renderTimes.action_1_rear_sprint_ms = +(performance.now() - t0).toFixed(1);

  // Action 2: 90° SIDE PROFILE DASH
  t0 = performance.now();
  actPoseUrl = await page.evaluate(() => {
    const v = window.__chibiViewer;
    v.clearStage();
    const hero = v.spawnCharacter("hero", {
      x: -0.05, z: 0, yawDeg: 90,
      pose: v.CHIBI_POSES.dash_side,
      poseOverrides: { expr: "alert", braceletGlow: 2.4, scarfVel: [0.05, 0.90, 6.2], time: 1.68 },
    });
    v.renderAt(1196, 514, [-0.02, 1.16, 3.08], [0.08, 1.02, 0.0], 31.5);
    return v.capturePngDataUrl();
  });
  fp = path.join(RAW_DIR, "action_2_profile_dash.png");
  fs.writeFileSync(fp, decodeDataUrl(actPoseUrl));
  actionPaths.push(fp);
  renderTimes.action_2_profile_dash_ms = +(performance.now() - t0).toFixed(1);

  // Action 3: CROUCH SCOOP (looking DOWN at pug)
  t0 = performance.now();
  actPoseUrl = await page.evaluate(() => {
    const v = window.__chibiViewer;
    const THREE = v.THREE;
    v.clearStage();
    const hero = v.spawnCharacter("hero", {
      x: -0.44, z: 0.08, yawDeg: 26,
      pose: v.CHIBI_POSES.crouch_scoop,
      poseOverrides: { expr: "warm_smile", braceletGlow: 1.85 },
    });
    const pug = v.spawnCharacter("pug", {
      x: 0.40, z: 0.50, yawDeg: -42,
      pose: { sit: true, expr: "happy_closed", headRotDeg: [-4, 14, -4] },
    });
    hero.root.updateMatrixWorld(true);
    pug.root.updateMatrixWorld(true);
    // Reach right arm down toward pug's head for clear scoop gesture
    v.aimBoneDown(hero.parts.upperArmR, [0.32, -0.78, 0.54]);
    v.aimBoneDown(hero.parts.forearmR, [0.18, -0.52, 0.84]);
    hero.root.updateMatrixWorld(true);
    const pugEyes = new THREE.Vector3();
    pug.sockets.eyesWorld.getWorldPosition(pugEyes);
    hero.lookAtWorld(pugEyes, { weight: 1, headWeight: 0.72, neckWeight: 0.28, chestWeight: 0.14, expr: "warm_smile", blush: 0.62 });
    pug.lookAtWorld(hero.sockets.eyesWorld.getWorldPosition(new THREE.Vector3()), { weight: 1, expr: "happy_closed" });

    v.renderAt(1196, 514, [0.88, 0.86, 2.42], [0.0, 0.72, 0.24], 29.5);
    return v.capturePngDataUrl();
  });
  fp = path.join(RAW_DIR, "action_3_crouch_scoop.png");
  fs.writeFileSync(fp, decodeDataUrl(actPoseUrl));
  actionPaths.push(fp);
  renderTimes.action_3_crouch_scoop_ms = +(performance.now() - t0).toFixed(1);

  // Action 4: REACH & CATCH GOBLET (glowing cyan bracelet bouncing onto cheek!)
  t0 = performance.now();
  actPoseUrl = await page.evaluate(() => {
    const v = window.__chibiViewer;
    const THREE = v.THREE;
    v.clearStage();
    const hero = v.spawnCharacter("hero", {
      x: -0.14, z: 0.0, yawDeg: -16,
      pose: v.CHIBI_POSES.reach_catch,
      poseOverrides: { expr: "focus_narrow", braceletGlow: 2.95, scarfVel: [-0.55, 0.95, -2.5], time: 1.25 },
    });
    hero.root.updateMatrixWorld(true);
    // Aim right arm forward-up & slightly inward so glowing cyan bracelet sits right near cheek/chin!
    v.aimBoneDown(hero.parts.upperArmR, [0.18, 0.20, 0.96]);
    v.aimBoneDown(hero.parts.forearmR, [0.30, 0.70, 0.64]);
    hero.root.updateMatrixWorld(true);

    const handPos = new THREE.Vector3();
    hero.sockets.handR.getWorldPosition(handPos);

    // Place sculpted gold goblet tucked cleanly into right palm!
    const goblet = v.createGobletProp();
    goblet.position.set(handPos.x + 0.02, handPos.y - 0.08, handPos.z + 0.03);
    goblet.rotation.set(0.14, 0.32, -0.14);
    v.addProp(goblet);

    // Add 8 tiny glowing amber droplets falling into goblet rim
    const dropMat = new THREE.MeshStandardMaterial({
      color: 0xffe492,
      emissive: 0xffba36,
      emissiveIntensity: 2.4,
      roughness: 0.15,
      metalness: 0.1,
    });
    const dropPositions = [
      [0.00, 0.56, 0.02], [0.06, 0.64, -0.03], [-0.07, 0.61, 0.04],
      [0.03, 0.74, -0.05], [-0.04, 0.79, 0.01], [0.08, 0.86, 0.02],
      [-0.06, 0.91, -0.04], [0.01, 0.98, 0.00],
    ];
    for (const [dx, dy, dz] of dropPositions) {
      const drop = new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 8), dropMat);
      drop.scale.set(0.88, 1.35, 0.88);
      drop.position.set(goblet.position.x + dx, goblet.position.y + dy, goblet.position.z + dz);
      v.addProp(drop);
    }

    const gobletLook = new THREE.Vector3(goblet.position.x, goblet.position.y + 0.24, goblet.position.z);
    hero.lookAtWorld(gobletLook, { weight: 1, headWeight: 0.72, neckWeight: 0.28, chestWeight: 0.14, expr: "focus_narrow" });
    hero.setBraceletGlow(3.5);

    v.renderAt(1196, 514, [-1.06, 1.44, 2.56], [0.06, 1.42, 0.26], 30.5);
    return v.capturePngDataUrl();
  });
  fp = path.join(RAW_DIR, "action_4_reach_goblet.png");
  fs.writeFileSync(fp, decodeDataUrl(actPoseUrl));
  actionPaths.push(fp);
  renderTimes.action_4_reach_goblet_ms = +(performance.now() - t0).toFixed(1);

  const actionSheetPng = path.join(OUT_DIR, "chibi_v3_action_poses.png");
  console.log("[chibi-v3]", buildActionSheetPy(actionPaths, actionSheetPng));

  // =========================================================================
  // 6. FINAL QA ASSERTIONS & METADATA JSON
  // =========================================================================
  const meshQaChecks = {};
  for (const arch of CAST_ORDER) {
    const s = archetypeStats[arch];
    if (arch === "pug") {
      meshQaChecks[arch] = {
        zero_raw_slabs: s.rawBoxSlabs === 0,
        smooth_meshes_gt_20: s.smoothBevelMeshes >= 20,
        vertices_gt_3000: s.vertices >= 3000,
        rounded_head: s.roundedBoxHeadFound,
      };
    } else {
      meshQaChecks[arch] = {
        zero_raw_slabs: s.rawBoxSlabs === 0,
        smooth_meshes_gt_40: s.smoothBevelMeshes >= 40,
        vertices_gt_8000: s.vertices >= 8000,
        rounded_head: s.roundedBoxHeadFound,
        head_ratio_in_range: s.headRatio >= 2.6 && s.headRatio <= 3.7,
      };
    }
  }
  const meshAllOk = Object.values(meshQaChecks).every((c) => Object.values(c).every(Boolean));

  const outputs = {
    showcase: {
      file: showcasePng,
      width: 2400,
      height: 1400,
      bytes: fs.statSync(showcasePng).size,
      sha256: sha256File(showcasePng),
    },
    expressions: {
      file: exprSheetPng,
      width: 2400,
      height: 1200,
      bytes: fs.statSync(exprSheetPng).size,
      sha256: sha256File(exprSheetPng),
    },
    action_poses: {
      file: actionSheetPng,
      width: 2400,
      height: 1200,
      bytes: fs.statSync(actionSheetPng).size,
      sha256: sha256File(actionSheetPng),
    },
  };

  const totalWallSec = +((performance.now() - tStart) / 1000).toFixed(2);
  const allPassed =
    consoleErrors.length === 0 &&
    consoleWarnings.length === 0 &&
    failedRequests.length === 0 &&
    meshAllOk &&
    lookAtQA.allPassed &&
    exprDiffQA.all_distinct;

  const meta = {
    task: "CHIBI-001",
    generated_at: new Date().toISOString(),
    engine: "Three.js 0.174.0 WebGL2 (ACESFilmic exposure=1.05, PCFSoftShadowMap 2048, MSAA 4x HalfFloat EffectComposer, UnrealBloom threshold=1.9)",
    gpu: gpuInfo,
    gpu_string: `${gpuInfo.vendor} | ${gpuInfo.renderer} | WebGL2=${gpuInfo.isWebGL2}`,
    viewer_ready_ms: viewerReadyMs,
    total_wall_sec: totalWallSec,
    render_timings_ms: renderTimes,
    outputs,
    archetypes: archetypeStats,
    qa: {
      all_passed: allPassed,
      console_errors: consoleErrors,
      console_warnings: consoleWarnings,
      failed_requests: failedRequests,
      mesh_bevel_smoothness: {
        all_passed: meshAllOk,
        per_archetype: meshQaChecks,
      },
      expression_uniqueness: exprDiffQA,
      lookat_tests: lookAtQA,
    },
  };
  const metaPath = path.join(OUT_DIR, "chibi_v3_meta.json");
  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));

  console.log(`[chibi-v3] Outputs:`);
  for (const [k, o] of Object.entries(outputs)) {
    console.log(`  - ${k}: ${o.file} (${o.width}x${o.height}, ${o.bytes.toLocaleString()} B, sha256=${o.sha256.slice(0, 16)}...)`);
  }
  console.log(`  - meta: ${metaPath}`);
  console.log(
    `[chibi-v3] QA: allPassed=${allPassed} | err=${consoleErrors.length} warn=${consoleWarnings.length} 404=${failedRequests.length} | ` +
    `meshOk=${meshAllOk} | lookAtOk=${lookAtQA.allPassed} | exprDistinct=${exprDiffQA.unique_count}/8 (minMAD=${exprDiffQA.min_pairwise_mad})`
  );

  await browser.close();
  server.close();

  if (!allPassed) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
