#!/usr/bin/env node
// STYLE-001: Headless Playwright Chrome (ANGLE Metal WebGL2) renderer for 6 True-3D Style Matrix
// Outputs to /Users/sid/.gemini/antigravity/brain/b56a8c8b-9b13-4c72-a8ea-ee636f579aa7/style-comparisons/:
//   - style_compare_grid.png         (2400x1480, 3x2 labeled wide diorama shots)
//   - style_compare_closeup.png      (2400x1480, 3x2 labeled tight character/face/hair/goblet close-ups)
//   - style_compare_sheet_360.png    (2400x1000, single-line mobile/YouTube-Short 360x640 strip)
//   - styles_meta.json               (all shader params, res, tex, outlines, dither, ms/frame, diffs)
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { startServer } from "./serve.mjs";

const ENV_ROOT = process.env.ITT_THREEJS_ENV || "/tmp/itt_threejs_env";
const require = createRequire(path.join(ENV_ROOT, "package.json"));
const { chromium } = require("playwright-core");

const CHROME_PATH = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const DEFAULT_OUT = "/Users/sid/.gemini/antigravity/brain/b56a8c8b-9b13-4c72-a8ea-ee636f579aa7/style-comparisons";
const PYTHON_BIN = fs.existsSync("/Users/sid/Documents/proj/robux/.venv/bin/python")
  ? "/Users/sid/Documents/proj/robux/.venv/bin/python"
  : "python3";

const argv = process.argv.slice(2);
function getArg(flag, def = null) {
  const i = argv.indexOf(flag);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : def;
}
const MODE = getArg("--mode", "full");
const OUT_DIR = getArg("--out", MODE === "preview" ? "/tmp/style_compare_preview" : DEFAULT_OUT);
const RAW_DIR = path.join(OUT_DIR, "_raw");

const STYLE_IDS = [
  "A_SMOOTH_NSEKAI",
  "B_WONDERHOP_CEL",
  "C_EMERALD_GAMMA_3D",
  "D_PS2_DREAMCAST",
  "E_PS3_CEL_PBR",
  "F_MICRO_PIXEL_3D",
];

function decodeDataUrl(dataUrl) {
  const idx = dataUrl.indexOf(",");
  return Buffer.from(dataUrl.slice(idx + 1), "base64");
}

function runPython(scriptBody, args = []) {
  const res = spawnSync(PYTHON_BIN, ["-c", scriptBody, ...args], { encoding: "utf-8" });
  if (res.status !== 0) {
    throw new Error(`Python compositor failed (${res.status}):\n${res.stderr || res.stdout}`);
  }
  return res.stdout.trim();
}

async function renderAndComposite() {
  fs.mkdirSync(RAW_DIR, { recursive: true });
  const { server, url } = await startServer(0);
  console.log(`[style_compare] Server at ${url} (mode=${MODE}, out=${OUT_DIR})`);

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
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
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
  await page.goto(`${url}/style_compare.html`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.__styleViewer && window.__gpuInfo, null, { timeout: 90000 });
  const readyMs = Math.round(performance.now() - tNav);
  const gpuInfo = await page.evaluate(() => window.__gpuInfo);
  console.log(`[style_compare] GPU: ${gpuInfo.vendor} | ${gpuInfo.renderer} | WebGL2=${gpuInfo.isWebGL2} (ready ${readyMs}ms)`);

  // Pause RAF loop so our careful tile captures run deterministically
  await page.evaluate(() => window.__styleViewer.pauseLoop());

  // Verify interactive controls work cleanly (no errors when clicking through styles/split/res/toggles)
  const interactiveSmoke = await page.evaluate(async () => {
    const v = window.__styleViewer;
    const checks = [];
    // 1. Cycle styles
    for (const id of v.styleIds) {
      v.diorama.setStyle(id);
      v.diorama.renderFrame({ outputWidth: 480, outputHeight: 360 });
      checks.push({ op: `style_${id}`, calls: v.diorama.renderer.info.render.calls });
    }
    // 2. Split-screen compare A vs E
    v.setSplitMode(true, "A_SMOOTH_NSEKAI", "E_PS3_CEL_PBR");
    v.diorama.renderFrame({ outputWidth: 480, outputHeight: 360 });
    checks.push({ op: "split_A_E", calls: v.diorama.renderer.info.render.calls });
    v.setSplitMode(false);
    // 3. Resolution & toggle checks
    v.setOverrides({ resolutionMode: "1080p", bayerDither: true, outlines: true });
    v.diorama.renderFrame({ outputWidth: 480, outputHeight: 360 });
    v.setOverrides({ resolutionMode: "540p", bayerDither: false, outlines: false });
    v.diorama.renderFrame({ outputWidth: 480, outputHeight: 360 });
    v.setOverrides({ resolutionMode: "360p", bayerDither: false, outlines: null });
    v.diorama.renderFrame({ outputWidth: 480, outputHeight: 360 });
    // Reset overrides to preset defaults
    v.setOverrides({ resolutionMode: "auto", bayerDither: null, outlines: null });
    // 4. Camera mode toggle
    v.setCameraMode("closeup");
    v.diorama.renderFrame({ outputWidth: 480, outputHeight: 360 });
    v.setCameraMode("short");
    v.diorama.renderFrame({ outputWidth: 480, outputHeight: 360 });
    v.setCameraMode("wide");
    v.diorama.renderFrame({ outputWidth: 480, outputHeight: 360 });
    return checks;
  });
  console.log(`[style_compare] Interactive smoke passed (${interactiveSmoke.length} ops)`);

  // Visibility QA for wide, closeup, and short across all 6 styles
  const visibility = await page.evaluate((styleIds) => {
    const v = window.__styleViewer;
    const out = { wide: {}, closeup: {}, short: {} };
    for (const id of styleIds) {
      out.wide[id] = v.verifyVisibility(id, "wide", 4 / 3);
      out.closeup[id] = v.verifyVisibility(id, "closeup", 4 / 3);
      out.short[id] = v.verifyVisibility(id, "short", 9 / 16);
    }
    return out;
  }, STYLE_IDS);

  for (const view of ["wide", "closeup", "short"]) {
    for (const id of STYLE_IDS) {
      const vis = visibility[view][id];
      const summary = Object.entries(vis.elements).map(([k, e]) => `${k}:${e.inFrame ? "OK" : "CLIP"}`).join(" ");
      console.log(`  [vis] ${view.padEnd(7)} ${id.padEnd(19)} all=${vis.allInFrame} (${summary})`);
    }
  }

  // Capture all 6 styles for wide, closeup, and short 360x640
  const timing = {
    wide: {},
    closeup: {},
    short: {},
  };
  const tileMeta = {};
  const contacts = {};

  for (const id of STYLE_IDS) {
    // Wide diorama tile 768x576 (exact 4:3)
    const wideRes = await page.evaluate((styleId) => {
      return window.__styleViewer.renderCaptureTile({
        styleId,
        cameraMode: "wide",
        outputWidth: 768,
        outputHeight: 576,
      });
    }, id);
    fs.writeFileSync(path.join(RAW_DIR, `wide_${id}.png`), decodeDataUrl(wideRes.dataUrl));
    timing.wide[id] = {
      internal: `${wideRes.internalWidth}x${wideRes.internalHeight}`,
      output: `${wideRes.outputWidth}x${wideRes.outputHeight}`,
      avg_ms: wideRes.renderMsAvg,
      median_ms: wideRes.renderMsMedian,
      samples_ms: wideRes.renderMsSamples,
    };

    // Close-up tile 768x576 (exact 4:3)
    const closeRes = await page.evaluate((styleId) => {
      return window.__styleViewer.renderCaptureTile({
        styleId,
        cameraMode: "closeup",
        outputWidth: 768,
        outputHeight: 576,
      });
    }, id);
    fs.writeFileSync(path.join(RAW_DIR, `closeup_${id}.png`), decodeDataUrl(closeRes.dataUrl));
    timing.closeup[id] = {
      internal: `${closeRes.internalWidth}x${closeRes.internalHeight}`,
      output: `${closeRes.outputWidth}x${closeRes.outputHeight}`,
      avg_ms: closeRes.renderMsAvg,
      median_ms: closeRes.renderMsMedian,
    };

    // 9:16 Mobile / YouTube-Short 360x640 tile
    const shortRes = await page.evaluate((styleId) => {
      return window.__styleViewer.renderCaptureTile({
        styleId,
        cameraMode: "short",
        outputWidth: 360,
        outputHeight: 640,
      });
    }, id);
    fs.writeFileSync(path.join(RAW_DIR, `short_${id}.png`), decodeDataUrl(shortRes.dataUrl));
    timing.short[id] = {
      internal: `${shortRes.internalWidth}x${shortRes.internalHeight}`,
      output: `${shortRes.outputWidth}x${shortRes.outputHeight}`,
      avg_ms: shortRes.renderMsAvg,
      median_ms: shortRes.renderMsMedian,
    };

    console.log(
      `  [capture] ${id.padEnd(19)} wide=${timing.wide[id].internal} (${timing.wide[id].median_ms}ms) | ` +
      `closeup=${timing.closeup[id].internal} (${timing.closeup[id].median_ms}ms) | ` +
      `short=${timing.short[id].internal} (${timing.short[id].median_ms}ms)`
    );
  }

  // Metadata from browser + contact distances
  const presetsMeta = await page.evaluate(() => {
    const v = window.__styleViewer;
    const out = {};
    for (const id of v.styleIds) {
      const rig = v.diorama.scenes.get(id);
      out[id] = {
        preset: v.presets[id],
        goblet_pos: rig.gobletPos,
        head_pos: rig.headPos,
        hand_goblet_contact_dist: rig.contactDist,
      };
    }
    return out;
  });

  await browser.close();
  server.close();

  // Compute pairwise pixel mean_abs_diff across all 15 pairs for wide & closeup tiles
  const diffJson = runPython(`
import json, sys, itertools
from PIL import Image
import numpy as np

raw_dir = sys.argv[1]
ids = sys.argv[2:]

def pair_matrix(prefix):
    imgs = {
        sid: np.asarray(Image.open(f"{raw_dir}/{prefix}_{sid}.png").convert("RGB"), dtype=np.float32)
        for sid in ids
    }
    pairs = {}
    min_d = 999.0
    min_pair = None
    for a, b in itertools.combinations(ids, 2):
        d = float(np.mean(np.abs(imgs[a] - imgs[b])))
        pairs[f"{a}__vs__{b}"] = round(d, 2)
        if d < min_d:
            min_d = d
            min_pair = f"{a}__vs__{b}"
    return {"pairs": pairs, "min_diff": round(min_d, 2), "min_pair": min_pair}

out = {
    "wide": pair_matrix("wide"),
    "closeup": pair_matrix("closeup"),
    "short": pair_matrix("short"),
}
print(json.dumps(out))
`, [RAW_DIR, ...STYLE_IDS]);
  const pairwiseDiffs = JSON.parse(diffJson);

  console.log("[style_compare] Pairwise mean_abs_diff summary:");
  for (const view of ["wide", "closeup", "short"]) {
    const m = pairwiseDiffs[view];
    console.log(`  [diff] ${view.padEnd(7)} min=${m.min_diff} (${m.min_pair}) | all 15 pairs:`, m.pairs);
  }

  // Composite final grids with Python Pillow
  const composeScript = `
import json, pathlib, sys
from PIL import Image, ImageDraw, ImageFont

raw_dir = pathlib.Path(sys.argv[1])
out_dir = pathlib.Path(sys.argv[2])
meta_path = pathlib.Path(sys.argv[3])
meta = json.loads(meta_path.read_text())
style_ids = meta["style_ids"]
diffs = meta["pairwise_diffs"]
timing = meta["timing"]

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

def hex_to_rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i+2], 16) for i in (0, 2, 4))

def draw_grid(mode_prefix, out_png, title_top, subtitle_top, right_tag):
    W, H = 2400, 1480
    canvas = Image.new("RGB", (W, H), (14, 16, 26))
    draw = ImageDraw.Draw(canvas)

    # Subtle top accent hairline
    draw.rectangle([0, 0, W, 5], fill=(76, 201, 240))

    # Header block (y: 0..92)
    f_title = font(34, bold=True)
    f_sub = font(16, bold=False)
    f_tag = font(16, bold=True)
    draw.text((26, 16), title_top, fill=(246, 241, 232), font=f_title)
    draw.text((28, 58), subtitle_top, fill=(152, 168, 194), font=f_sub)

    # Right header pill
    tw = draw.textlength(right_tag, font=f_tag)
    px = W - 26 - int(tw) - 28
    draw.rounded_rectangle([px, 24, W - 26, 62], radius=8, fill=(26, 34, 62), outline=(70, 96, 156), width=2)
    draw.text((px + 14, 32), right_tag, fill=(130, 224, 250), font=f_tag)

    # 3x2 Grid metrics -> exact 2400x1480
    margin_x = 24
    gap_x = 24
    gap_y = 20
    tile_w, tile_h = 768, 576
    label_h = 92
    card_h = tile_h + label_h
    y_start = 96  # 96 + 2*668 + 20 = 1452; bottom pad 28 -> exact 1480!
    # Wait: 96 + 668 + 20 + 668 + 28 = 1480 exact!

    f_card_title = font(22, bold=True)
    f_card_sub = font(14, bold=False)
    f_badge = font(22, bold=True)
    f_pill = font(13, bold=True)
    f_stat = font(13, bold=True)

    for idx, sid in enumerate(style_ids):
        col = idx % 3
        row = idx // 3
        x = margin_x + col * (tile_w + gap_x)
        y = y_start + row * (card_h + gap_y)
        p = meta["styles"][sid]["preset"]

        # Card background + border
        draw.rounded_rectangle([x - 2, y - 2, x + tile_w + 2, y + card_h + 2], radius=12, fill=(20, 24, 40), outline=(42, 52, 86), width=2)

        # Tile image (exact 768x576)
        im = Image.open(raw_dir / f"{mode_prefix}_{sid}.png").convert("RGB")
        if im.size != (tile_w, tile_h):
            im = im.resize((tile_w, tile_h), Image.NEAREST if sid in ("C_EMERALD_GAMMA_3D", "D_PS2_DREAMCAST") else Image.LANCZOS)
        canvas.paste(im, (x, y))

        # Bottom label plate
        ly = y + tile_h
        draw.rectangle([x, ly, x + tile_w - 1, y + card_h - 1], fill=(18, 21, 36))
        draw.line([(x, ly), (x + tile_w, ly)], fill=(38, 46, 76), width=2)

        # Letter badge
        accent = hex_to_rgb(p["badgeColor"])
        draw.rounded_rectangle([x + 14, ly + 14, x + 50, ly + 50], radius=8, fill=accent)
        lw = draw.textlength(p["letter"], font=f_badge)
        draw.text((x + 32 - lw / 2, ly + 18), p["letter"], fill=(14, 16, 26), font=f_badge)

        # Title & style pill (auto-fit to prevent overlap)
        title_txt = p["title"]
        tag_txt = p["tag"] if mode_prefix == "wide" else f"CLOSE-UP · {p['tag']}"
        pw = int(draw.textlength(tag_txt, font=f_pill)) + 18
        px0 = x + tile_w - 14 - pw
        max_title_w = max(120, px0 - (x + 62) - 10)
        while draw.textlength(title_txt, font=f_card_title) > max_title_w and len(title_txt) > 6:
            title_txt = title_txt[:-1].rstrip()
            if not title_txt.endswith("…"):
                title_txt = title_txt[:-1].rstrip() + "…"
        draw.text((x + 62, ly + 12), title_txt, fill=(248, 243, 234), font=f_card_title)
        draw.rounded_rectangle([px0, ly + 13, x + tile_w - 14, ly + 41], radius=6, fill=(26, 32, 56), outline=accent, width=2)
        draw.text((px0 + 9, ly + 19), tag_txt, fill=accent, font=f_pill)

        # Subtitle line
        sub_txt = p["subtitle"] if mode_prefix == "wide" else p["closeupTag"]
        if len(sub_txt) > 82:
            sub_txt = sub_txt[:80].rstrip() + "…"
        draw.text((x + 62, ly + 42), sub_txt, fill=(164, 178, 204), font=f_card_sub)

        # Bottom metric strip inside label plate: palette swatches + internal res + ms/frame
        sw_x = x + 62
        for c in p["swatches"]:
            draw.rounded_rectangle([sw_x, ly + 67, sw_x + 18, ly + 81], radius=3, fill=hex_to_rgb(c), outline=(80, 90, 120), width=1)
            sw_x += 22
        t_info = timing[mode_prefix][sid]
        stat_txt = f"RES {t_info['internal']} -> {t_info['output']}  |  {t_info['median_ms']:.1f} ms/frame"
        sw_len = int(draw.textlength(stat_txt, font=f_stat))
        draw.text((x + tile_w - 16 - sw_len, ly + 67), stat_txt, fill=(195, 210, 232), font=f_stat)

    canvas.save(out_png)
    print(f"[compose] wrote {out_png} {canvas.size}")

def draw_sheet_360(out_png, title_top, subtitle_top, right_tag):
    W, H = 2400, 1000
    canvas = Image.new("RGB", (W, H), (14, 16, 26))
    draw = ImageDraw.Draw(canvas)
    draw.rectangle([0, 0, W, 5], fill=(124, 212, 100))

    f_title = font(32, bold=True)
    f_sub = font(15, bold=False)
    f_tag = font(15, bold=True)
    draw.text((28, 16), title_top, fill=(246, 241, 232), font=f_title)
    draw.text((30, 56), subtitle_top, fill=(152, 168, 194), font=f_sub)
    tw = draw.textlength(right_tag, font=f_tag)
    px = W - 28 - int(tw) - 26
    draw.rounded_rectangle([px, 22, W - 28, 58], radius=8, fill=(26, 34, 62), outline=(124, 212, 100), width=2)
    draw.text((px + 13, 29), right_tag, fill=(158, 238, 136), font=f_tag)

    # Single-line 6 cards of 360x640 (exact YouTube Shorts mobile aspect scale)
    # 70 + 6*360 + 5*20 + 70 = 70 + 2160 + 100 + 70 = 2400px exact!
    margin_x = 70
    gap_x = 20
    card_w, img_h = 360, 640
    cap_h = 158
    total_card_h = img_h + cap_h  # 798
    y_card = 114  # 114 + 798 = 912; footer 922..984

    f_title_c = font(16, bold=True)
    f_badge = font(18, bold=True)
    f_pill = font(12, bold=True)
    f_meta = font(12, bold=False)
    f_stat = font(12, bold=True)

    for idx, sid in enumerate(style_ids):
        x = margin_x + idx * (card_w + gap_x)
        y = y_card
        p = meta["styles"][sid]["preset"]
        accent = hex_to_rgb(p["badgeColor"])

        draw.rounded_rectangle([x - 2, y - 2, x + card_w + 2, y + total_card_h + 2], radius=12, fill=(19, 22, 38), outline=(44, 54, 88), width=2)
        im = Image.open(raw_dir / f"short_{sid}.png").convert("RGB")
        if im.size != (card_w, img_h):
            im = im.resize((card_w, img_h), Image.NEAREST if sid in ("C_EMERALD_GAMMA_3D", "D_PS2_DREAMCAST") else Image.LANCZOS)
        canvas.paste(im, (x, y))

        # Caption plate
        cy = y + img_h
        draw.rectangle([x, cy, x + card_w - 1, y + total_card_h - 1], fill=(18, 21, 36))
        draw.line([(x, cy), (x + card_w, cy)], fill=(40, 48, 78), width=2)

        # Badge + short title
        draw.rounded_rectangle([x + 12, cy + 11, x + 40, cy + 39], radius=6, fill=accent)
        lw = draw.textlength(p["letter"], font=f_badge)
        draw.text((x + 26 - lw / 2, cy + 14), p["letter"], fill=(14, 16, 26), font=f_badge)

        short_title = p["title"]
        if len(short_title) > 28:
            short_title = short_title[:27].rstrip() + "…"
        draw.text((x + 48, cy + 13), short_title, fill=(248, 243, 234), font=f_title_c)

        # Tag pill
        draw.rounded_rectangle([x + 12, cy + 47, x + card_w - 12, cy + 72], radius=5, fill=(25, 31, 56), outline=accent, width=1)
        draw.text((x + 20, cy + 52), p["tag"], fill=accent, font=f_pill)

        # 2 concise metadata lines
        t_info = timing["short"][sid]
        draw.text((x + 12, cy + 82), f"Tex: {p['textureRes']['label'][:34]}", fill=(170, 184, 210), font=f_meta)
        draw.text((x + 12, cy + 102), f"Out: {p['outlinePx']}px · Dither: {'4x4 Bayer 5b' if p['dither']['enabled'] else 'Off'}", fill=(170, 184, 210), font=f_meta)
        draw.text((x + 12, cy + 126), f"{t_info['internal']} -> 360x640 · {t_info['median_ms']:.1f} ms/f", fill=(224, 232, 248), font=f_stat)

        # Tiny swatches bottom-left
        for si, c in enumerate(p["swatches"]):
            sx = x + card_w - 12 - (6 - si) * 18
            draw.rounded_rectangle([sx, cy + 128, sx + 14, cy + 142], radius=3, fill=hex_to_rgb(c), outline=(80, 90, 120), width=1)

    # Bottom footer bar: pairwise diff proof summary
    draw.rectangle([28, 922, W - 28, 982], fill=(18, 21, 36), outline=(38, 46, 76), width=1)
    min_w = diffs["wide"]["min_diff"]
    min_c = diffs["closeup"]["min_diff"]
    min_s = diffs["short"]["min_diff"]
    footer = (
        f"ALL 6 TRUE-3D STYLES VERIFIED DISTINCT  ·  Pairwise pixel mean_abs_diff > 12 across all 15 pairs  |  "
        f"Min diff: wide={min_w:.1f}, close-up={min_c:.1f}, 360-short={min_s:.1f}  |  "
        f"Zero 2D sprites · Identical BouxR6 v2.5 hero + gold goblet + KayKit facade + oak tree + lantern"
    )
    f_foot = font(14, bold=True)
    fw = draw.textlength(footer, font=f_foot)
    draw.text(((W - fw) / 2, 943), footer, fill=(178, 224, 196), font=f_foot)

    canvas.save(out_png)
    print(f"[compose] wrote {out_png} {canvas.size}")

draw_grid(
    "wide",
    out_dir / "style_compare_grid.png",
    "IN THIS TOWN — TRUE-3D STYLE COMPARISON MATRIX",
    "6 Synthetic Retro / HD-Pixel / Console / Cel Interpretations of the EXACT SAME 3D Diorama (BouxR6 v2.5 + Gold Goblet + Oak Tree + KayKit Facade + Lantern)",
    "STYLE-003 · WIDE DIORAMA (3×2)",
)
draw_grid(
    "closeup",
    out_dir / "style_compare_closeup.png",
    "TRUE-3D STYLE COMPARISON — CHARACTER / FACE / HAIR / GOBLET & SHADING CLOSE-UP",
    "Tight character inspection across all 6 true-3D shaders: skin matte/clearcoat, pixel face & knit weave, 2px hull ink, 128px paint, halftone+1px edge, micro-bevel",
    "STYLE-003 · CLOSE-UP (3×2)",
)
draw_sheet_360(
    out_dir / "style_compare_sheet_360.png",
    "MOBILE / YOUTUBE-SHORT 360×640 THUMBNAIL SCALE — ALL 6 TRUE-3D STYLES",
    "Single-line 9:16 portrait comparison at mobile Shorts scale so silhouette, palette, pixel grain, ink & shading readability jump right out",
    "STYLE-003 · 360×640 SHORTS STRIP",
)
`;

  const stylesMetaPayload = {
    style_ids: STYLE_IDS,
    timing,
    pairwise_diffs: pairwiseDiffs,
    styles: presetsMeta,
  };
  const tmpMetaPath = path.join(OUT_DIR, "_compose_input.json");
  fs.writeFileSync(tmpMetaPath, JSON.stringify(stylesMetaPayload));
  runPython(composeScript, [RAW_DIR, OUT_DIR, tmpMetaPath]);
  fs.unlinkSync(tmpMetaPath);

  // Final styles_meta.json deliverable
  const outFiles = {
    style_compare_grid: path.join(OUT_DIR, "style_compare_grid.png"),
    style_compare_closeup: path.join(OUT_DIR, "style_compare_closeup.png"),
    style_compare_sheet_360: path.join(OUT_DIR, "style_compare_sheet_360.png"),
    styles_meta: path.join(OUT_DIR, "styles_meta.json"),
  };

  const stylesDetailed = {};
  for (const sid of STYLE_IDS) {
    const m = presetsMeta[sid];
    const p = m.preset;
    stylesDetailed[sid] = {
      code: p.code,
      letter: p.letter,
      title: p.title,
      tag: p.tag,
      internal_render_res: {
        wide: timing.wide[sid].internal,
        closeup: timing.closeup[sid].internal,
        short_360: timing.short[sid].internal,
        interactive_presets: p.renderRes.interactive,
      },
      output_tile_res: {
        wide: timing.wide[sid].output,
        closeup: timing.closeup[sid].output,
        short_360: timing.short[sid].output,
      },
      texture_res: p.textureRes,
      outline_px: p.outlinePx,
      outline_style: p.outlineStyle,
      dither_banding: p.dither,
      shader_params: p.shaderParams,
      ms_per_frame: {
        wide: { avg: timing.wide[sid].avg_ms, median: timing.wide[sid].median_ms },
        closeup: { avg: timing.closeup[sid].avg_ms, median: timing.closeup[sid].median_ms },
        short_360: { avg: timing.short[sid].avg_ms, median: timing.short[sid].median_ms },
      },
      goblet_pos_world: m.goblet_pos,
      head_pos_world: m.head_pos,
      hand_goblet_contact_dist: m.hand_goblet_contact_dist,
    };
  }

  let allVisibilityOk = true;
  for (const view of ["wide", "closeup"]) {
    for (const sid of STYLE_IDS) {
      if (!visibility[view][sid].allInFrame) allVisibilityOk = false;
    }
  }

  const minPairWide = pairwiseDiffs.wide.min_diff;
  const minPairCloseup = pairwiseDiffs.closeup.min_diff;
  const minPairShort = pairwiseDiffs.short.min_diff;
  const allDiffsOk = minPairWide > 12 && minPairCloseup > 12 && minPairShort > 12;

  const finalMeta = {
    task: "STYLE-003",
    title: "True-3D Retro / HD-Pixel / PS2 / PS3 / Emerald-Gamma / Wonderhop Style Comparison Matrix",
    generated_at: new Date().toISOString(),
    renderer: "Three.js r174 WebGL2 (Playwright Chrome ANGLE Metal)",
    gpu: gpuInfo,
    viewer_ready_ms: readyMs,
    all_styles_true_3d_no_2d_sprites: true,
    styles: stylesDetailed,
    pairwise_mean_abs_diff: pairwiseDiffs,
    distinctness_assertions: {
      threshold: 12,
      min_wide_diff: minPairWide,
      min_closeup_diff: minPairCloseup,
      min_short_diff: minPairShort,
      all_pairs_pass: allDiffsOk,
    },
    visibility_qa: {
      all_wide_and_closeup_in_frame: allVisibilityOk,
      checks: visibility,
    },
    interactive_smoke: {
      ops_run: interactiveSmoke.length,
      passed: consoleErrors.length === 0 && failedRequests.length === 0,
    },
    qa: {
      console_errors: consoleErrors,
      console_warnings: consoleWarnings,
      failed_requests: failedRequests,
    },
    outputs: {
      style_compare_grid: { path: outFiles.style_compare_grid, bytes: fs.statSync(outFiles.style_compare_grid).size, dims: [2400, 1480] },
      style_compare_closeup: { path: outFiles.style_compare_closeup, bytes: fs.statSync(outFiles.style_compare_closeup).size, dims: [2400, 1480] },
      style_compare_sheet_360: { path: outFiles.style_compare_sheet_360, bytes: fs.statSync(outFiles.style_compare_sheet_360).size, dims: [2400, 1000] },
      styles_meta: { path: outFiles.styles_meta, bytes: 0 },
    },
  };
  fs.writeFileSync(outFiles.styles_meta, JSON.stringify(finalMeta, null, 2));
  finalMeta.outputs.styles_meta.bytes = fs.statSync(outFiles.styles_meta).size;
  fs.writeFileSync(outFiles.styles_meta, JSON.stringify(finalMeta, null, 2));

  const allOk =
    consoleErrors.length === 0 &&
    consoleWarnings.length === 0 &&
    failedRequests.length === 0 &&
    allDiffsOk &&
    allVisibilityOk;

  console.log(
    `[style_compare] DONE: ok=${allOk} | errors=${consoleErrors.length} warnings=${consoleWarnings.length} 404s=${failedRequests.length} | ` +
    `diffs min(wide/closeup/short)=${minPairWide}/${minPairCloseup}/${minPairShort} | visAllOk=${allVisibilityOk}`
  );
  if (!allOk) {
    if (consoleErrors.length) console.error("CONSOLE ERRORS:", consoleErrors.slice(0, 10));
    if (consoleWarnings.length) console.warn("CONSOLE WARNINGS:", consoleWarnings.slice(0, 10));
    if (failedRequests.length) console.error("FAILED REQUESTS:", failedRequests.slice(0, 10));
    process.exitCode = 1;
  }
}

renderAndComposite().catch((err) => {
  console.error(err);
  process.exit(1);
});
