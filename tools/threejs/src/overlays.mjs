// Declarative Wonderhop x N.SEKAI Overlay Layer (Canvas2D)
// Recreates tactile cards, skewed ribbons, manga speedlines, impact flashes & punchy captions.
import {
  OVERLAY_TOKENS,
  resolveColorSpec,
} from "./constants.mjs";
import {
  cubicBezierEase,
  easePop,
  easeCounter,
  springOffset,
  stepsEase,
} from "./animations.mjs";

export {
  cubicBezierEase,
  easePop,
  easeCounter,
  springOffset,
  stepsEase,
};

const FONT_DISPLAY = '"Avenir Next", "Arial Black", "Helvetica Neue", sans-serif';
const FONT_CONDENSED = '"DIN Condensed", "Avenir Next Condensed", "Arial Narrow", sans-serif';
const FONT_COUNTER = '"Arial Rounded MT Bold", "Avenir Next", "Arial Black", sans-serif';
const FONT_MONO = '"DIN Alternate", "Menlo", "SF Mono", monospace';

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function fitFont(ctx, weight, family, text, sizePx, maxW, minSize = 14) {
  let sz = Math.max(minSize, Math.round(sizePx));
  ctx.font = `${weight} ${sz}px ${family}`;
  const tw = ctx.measureText(String(text)).width;
  if (tw > maxW && tw > 0) {
    sz = Math.max(minSize, Math.round(sz * (maxW / tw)));
    ctx.font = `${weight} ${sz}px ${family}`;
  }
  return sz;
}

function parseRgb(css) {
  if (css.startsWith("#")) {
    const h = css.slice(1);
    if (h.length === 6) return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  const m = css.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (m) return [+m[1], +m[2], +m[3]];
  return [255, 255, 255];
}

function safeBox(W, H) {
  if (W >= H) {
    return [Math.round(W * 0.06), Math.round(H * 0.08), Math.round(W * 0.94), Math.round(H * 0.92)];
  }
  const sx = W / 1080, sy = H / 1920;
  return [Math.round(120 * sx), Math.round(288 * sy), Math.round(888 * sx), Math.round(1248 * sy)];
}

function clampCenter(cx, cy, hw, hh, W, H) {
  const [x0, y0, x1, y1] = safeBox(W, H);
  const mw = Math.min(hw, (x1 - x0) / 2);
  const mh = Math.min(hh, (y1 - y0) / 2);
  return [
    Math.round(Math.min(Math.max(cx, x0 + mw), x1 - mw)),
    Math.round(Math.min(Math.max(cy, y0 + mh), y1 - mh)),
  ];
}

// Clamp card center to keep full card + shadow inside frame with a clean margin
function clampCardCenter(cx, cy, hw, hh, W, H, margin = 14) {
  return [
    Math.round(Math.min(Math.max(cx, hw + margin), W - hw - margin)),
    Math.round(Math.min(Math.max(cy, hh + margin), H - hh - margin)),
  ];
}

function drawTactileCard(ctx, w, h, {
  fill = OVERLAY_TOKENS.INK_SURFACE,
  border = OVERLAY_TOKENS.INK_OUTLINE,
  radius = 6,
  borderW = 4,
  shadowY = 8,
  bottomFill = null,
  splitY = 0,
  alpha = 1.0,
} = {}) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  // Hard zero-blur shadow
  if (shadowY > 0) {
    ctx.fillStyle = border;
    roundRectPath(ctx, 0, shadowY, w, h, radius);
    ctx.fill();
  }
  // Card body clipped to rounded rect
  ctx.save();
  roundRectPath(ctx, 0, 0, w, h, radius);
  ctx.clip();
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, w, h);
  if (bottomFill) {
    ctx.fillStyle = bottomFill;
    ctx.fillRect(0, splitY, w, h - splitY);
  }
  ctx.restore();
  // Border keyline
  if (borderW > 0) {
    ctx.strokeStyle = border;
    ctx.lineWidth = borderW;
    roundRectPath(ctx, borderW / 2, borderW / 2, w - borderW, h - borderW, Math.max(0, radius - borderW / 2));
    ctx.stroke();
  }
  ctx.restore();
}

function drawShineSweep(ctx, w, h, radius, u, alphaBoost = 1.0) {
  if (u == null || u < 0 || u > 1) return;
  ctx.save();
  roundRectPath(ctx, 0, 0, w, h, radius);
  ctx.clip();
  const t = Math.tan((-18 * Math.PI) / 180);
  const cx = (-0.35 + 1.70 * u) * w;
  const cy = h / 2;
  const mainHW = Math.max(4, 0.085 * w);
  const trailHW = Math.max(2, 0.028 * w);
  const trailShift = mainHW + Math.max(6, 0.035 * w) + trailHW;

  const drawBand = (centerX, hw, a) => {
    const xt = centerX + (0 - cy) * t;
    const xb = centerX + (h - cy) * t;
    ctx.fillStyle = `rgba(255, 255, 255, ${a * alphaBoost})`;
    ctx.beginPath();
    ctx.moveTo(xt - hw, 0);
    ctx.lineTo(xt + hw, 0);
    ctx.lineTo(xb + hw, h);
    ctx.lineTo(xb - hw, h);
    ctx.closePath();
    ctx.fill();
  };
  drawBand(cx, mainHW, 0.30);
  drawBand(cx + trailShift, trailHW, 0.16);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// 1. chapter_tag
// ---------------------------------------------------------------------------
function drawChapterTag(ctx, spec, relFrame, W, H) {
  const s = (Math.min(W, H) / 1080.0) * (spec.scale ?? 1.0);
  const rw = Math.round(680 * s);
  const rh = Math.round(136 * s);
  const skewTan = Math.abs(Math.tan((-10 * Math.PI) / 180));
  const hw = rw / 2 + skewTan * (rh / 2) * 0.5 + 2;
  const hh = rh / 2 + 4 * s + 2;
  let slideX = 0, alpha = 1.0, sweepU = null;
  const total = spec.total_frames ?? spec.duration_frames ?? null;
  if (relFrame !== undefined && relFrame !== null) {
    const rel = Math.round(relFrame);
    if (rel < 10) {
      const u = Math.min(1, rel / 9);
      slideX = springOffset(-160 * s, 18 * s, 0, u);
      alpha = Math.min(1, 0.65 + rel * 0.35);
    } else if (rel >= 10 && rel < 22) {
      sweepU = (rel - 10 + 1) / 12;
    }
    if (total != null && rel >= total - 6) {
      const uOut = Math.min(1, (rel - (total - 6) + 1) / 6);
      slideX -= 240 * s * Math.pow(uOut, 1.5);
      alpha *= Math.max(0, 1 - 0.8 * uOut);
    }
  }

  let cx = spec.pos ? W * spec.pos[0] : W / 2;
  let cy = spec.pos ? H * spec.pos[1] : hh + 20;
  [cx, cy] = clampCardCenter(cx, cy, hw, hh, W, H, 14);

  ctx.save();
  ctx.translate(cx + slideX, cy);
  ctx.transform(1, 0, Math.tan((-10 * Math.PI) / 180), 1, 0, 0);
  ctx.translate(-rw / 2, -rh / 2);
  ctx.globalAlpha *= alpha;

  drawTactileCard(ctx, rw, rh, { fill: OVERLAY_TOKENS.INK_SURFACE, radius: 6 * s, borderW: 4 * s, shadowY: 8 * s });
  // 6px gold bottom lip inside keyline
  const b = 4 * s;
  ctx.save();
  roundRectPath(ctx, b, b, rw - 2 * b, rh - 2 * b, Math.max(2, 6 * s - b));
  ctx.clip();
  ctx.fillStyle = OVERLAY_TOKENS.GOLD_PRESTIGE;
  ctx.fillRect(b, rh - b - 6 * s, rw - 2 * b, 6 * s);
  ctx.restore();

  const padL = 34 * s;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const eb = String(spec.eyebrow || "").toUpperCase();
  const ti = String(spec.title || "").toUpperCase();
  if (eb) {
    fitFont(ctx, "900", FONT_DISPLAY, eb, 34 * s, rw - 2 * padL, 18 * s);
    ctx.fillStyle = OVERLAY_TOKENS.GOLD_PRESTIGE;
    ctx.fillText(eb, padL, 38 * s);
  }
  if (ti) {
    fitFont(ctx, "900", FONT_DISPLAY, ti, 58 * s, rw - 2 * padL, 26 * s);
    ctx.fillStyle = OVERLAY_TOKENS.TEXT_CREAM;
    ctx.fillText(ti, padL, 90 * s);
  }
  if (sweepU != null) drawShineSweep(ctx, rw, rh, 6 * s, sweepU);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// 2. price_badge
// ---------------------------------------------------------------------------
function drawPriceBadge(ctx, spec, relFrame, W, H) {
  const s = (Math.min(W, H) / 1080.0) * (spec.scale ?? 1.0);
  const rw = Math.round(350 * s);
  const rh = Math.round(130 * s);
  const topH = Math.round(44 * s);
  const skewTan = Math.abs(Math.tan((-10 * Math.PI) / 180));
  const hw = rw / 2 + skewTan * (rh / 2) * 0.5 + 2;
  const hh = rh / 2 + 4 * s + 2;
  const accent = resolveColorSpec(spec.accent, OVERLAY_TOKENS.ALERT_CORAL);
  const snap = spec.snap ?? true;
  const total = spec.total_frames ?? spec.duration_frames ?? null;
  let slideX = 0, alpha = 1.0, scale = 1.0, sweepU = null;

  if (relFrame !== undefined && relFrame !== null) {
    const rel = Math.round(relFrame);
    if (!snap && rel < 10) {
      const u = Math.min(1, rel / 9);
      slideX = springOffset(-150 * s, 18 * s, 0, u);
      alpha = Math.min(1, (rel + 1) / 2);
    } else if (snap && rel < 8) {
      // Snap pop-in with overshoot
      const u = Math.min(1, rel / 7);
      scale = 0.52 + 0.48 * easePop(u);
      alpha = Math.min(1, (rel + 1) / 2.5);
    }
    const sweepStart = snap ? 0 : 10;
    if (rel >= sweepStart && rel < sweepStart + 12) {
      sweepU = (rel - sweepStart + 1) / 12;
    }
    if (total != null && rel >= total - 6) {
      const uOut = Math.min(1, (rel - (total - 6) + 1) / 6);
      slideX -= 150 * s * Math.pow(uOut, 1.4);
      alpha *= Math.max(0, 1 - 0.6 * uOut);
    }
  }

  let cx = W * (spec.pos ? spec.pos[0] : 0.50);
  let cy = H * (spec.pos ? spec.pos[1] : 0.20);
  [cx, cy] = clampCardCenter(cx, cy, hw, hh, W, H, 14);

  ctx.save();
  ctx.translate(cx + slideX, cy);
  const skew = Math.tan((-10 * Math.PI) / 180);
  ctx.transform(1, 0, skew, 1, 0, 0);
  ctx.scale(scale, scale);
  ctx.translate(-rw / 2, -rh / 2);
  ctx.globalAlpha *= alpha;

  drawTactileCard(ctx, rw, rh, {
    fill: spec.fill || OVERLAY_TOKENS.INK_SURFACE,
    radius: 6 * s,
    borderW: 4 * s,
    shadowY: 8 * s,
    bottomFill: accent,
    splitY: topH,
  });

  // Label in top dark bar
  const labelTxt = String(spec.label || "").toUpperCase();
  const valueTxt = String(spec.value || "");
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (labelTxt) {
    fitFont(ctx, "900", FONT_DISPLAY, labelTxt, 32 * s, rw - 40 * s, 16 * s);
    ctx.fillStyle = OVERLAY_TOKENS.TEXT_CREAM;
    ctx.fillText(labelTxt, rw / 2, topH / 2 + 2 * s);
  }
  if (valueTxt) {
    fitFont(ctx, "900", FONT_CONDENSED, valueTxt, 60 * s, rw - 30 * s, 22 * s);
    const valCy = topH + (rh - 4 * s - topH) / 2;
    ctx.fillStyle = OVERLAY_TOKENS.INK_OUTLINE;
    ctx.fillText(valueTxt, rw / 2, valCy);
  }
  if (sweepU != null) drawShineSweep(ctx, rw, rh, 6 * s, sweepU);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// 3. charge_bar (chamfered INK backing bar + slots + smooth fill + gleam)
// ---------------------------------------------------------------------------
function chargeStateAt(active, events, relFrame) {
  let cur = active, prev = active, lastFrame = null;
  if (events && relFrame != null) {
    const evs = events.map((e) => [e.frame ?? 0, e.active ?? cur]).sort((a, b) => a[0] - b[0]);
    for (const [fr, val] of evs) {
      if (fr <= relFrame) {
        prev = cur;
        cur = val;
        lastFrame = fr;
      }
    }
  }
  const age = lastFrame != null ? relFrame - lastFrame : null;
  return { cur, prev, age };
}

function drawChargeBar(ctx, spec, relFrame, W, H) {
  const s = Math.min(W, H) / 1080.0;
  const total = Math.max(1, Math.round(spec.total ?? 8));
  const baseActive = Math.round(spec.active ?? total);
  const rel = relFrame ?? total;
  const { cur, prev, age } = chargeStateAt(baseActive, spec.events, relFrame);

  let yOff = 0, alpha = 1.0;
  if (relFrame != null && relFrame < 10) {
    const u = Math.min(1, relFrame / 9);
    yOff = -44 * s * (1 - easePop(u));
    alpha = Math.min(1, (relFrame + 1) / 3);
  }
  if (spec.total_frames != null && relFrame != null && relFrame >= spec.total_frames - 6) {
    const uOut = Math.min(1, (relFrame - (spec.total_frames - 6) + 1) / 6);
    yOff -= 60 * s * Math.pow(uOut, 1.4);
    alpha *= Math.max(0, 1 - uOut);
  }

  const barW = Math.min(Math.round(W * 0.86), Math.max(Math.round((64 + total * 72) * s), 260 * s));
  const barH = Math.round(96 * s);
  const shadowY = Math.round(6 * s);
  const yTop = Math.round(H * (spec.y_frac ?? 0.156) + yOff);
  const barX = Math.round((W - barW) / 2);

  // smooth fill progress represented as continuous value during tick age
  let smoothActive = cur;
  if (age != null && age >= 0 && age < 5 && cur !== prev) {
    smoothActive = prev + (cur - prev) * easeCounter((age + 1) / 5.0);
  }

  const catCol = resolveColorSpec(spec.color, OVERLAY_TOKENS.POWER_CYAN);
  const critical = cur <= 2;
  const pulseTri = critical ? [0, 0.5, 1.0, 0.5][Math.min(3, Math.floor(((rel % 15) / 15) * 4))] : 0;
  const curRgb = parseRgb(critical ? OVERLAY_TOKENS.ALERT_CORAL : catCol);

  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(barX, yTop);

  drawTactileCard(ctx, barW, barH, {
    fill: OVERLAY_TOKENS.INK_SURFACE,
    radius: 6 * s,
    borderW: 4 * s,
    shadowY,
  });

  const innerPad = 14 * s;
  const innerW = barW - 2 * innerPad;
  const innerH = barH - 2 * innerPad;
  const step = innerW / total;

  // Continuous smooth fill bar behind slots
  const fillFrac = Math.max(0, Math.min(total, smoothActive)) / total;
  if (fillFrac > 0.005) {
    ctx.save();
    roundRectPath(ctx, innerPad - 2 * s, innerPad - 2 * s, innerW + 4 * s, innerH + 4 * s, 4 * s);
    ctx.clip();
    const r = Math.min(255, Math.round(curRgb[0] * (1 + 0.25 * pulseTri)));
    const g = Math.min(255, Math.round(curRgb[1] * (1 + 0.25 * pulseTri)));
    const b = Math.min(255, Math.round(curRgb[2] * (1 + 0.25 * pulseTri)));
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.36)`;
    ctx.fillRect(innerPad, innerPad, innerW * fillFrac, innerH);
    ctx.restore();
  }

  // Draw slot tiles ('+' / bolt pills)
  const slotSpan = 60 * s;
  const halfW = Math.max(8, slotSpan * 0.44);
  const thick = Math.max(4, 18 * s);
  const olW = Math.max(2.5, 4 * s);
  const cy = barH / 2;
  const chLo = Math.min(cur, prev), chHi = Math.max(cur, prev);

  for (let i = 0; i < total; i++) {
    const cx = innerPad + (i + 0.5) * step;
    const isFilled = (i + 0.55) < smoothActive;
    const isActive = i < cur;
    let sc = 1.0, bright = 1.0;
    let changedNow = false;
    if (age != null && age >= 0 && age < 6 && i >= chLo && i < chHi) {
      changedNow = true;
      const p = stepsEase(4, (age + 1) / 6);
      sc = 1.38 - 0.38 * p;
      bright = 1.9 - 0.9 * p;
    }
    if (isActive && critical) {
      sc *= 1.0 + 0.10 * pulseTri;
      bright *= 1.0 + 0.35 * pulseTri;
    }

    const baseRgb = isActive ? curRgb : (isFilled ? curRgb : parseRgb(OVERLAY_TOKENS.MUTED_SPENT));
    const alphaMul = isActive ? 1.0 : (isFilled ? 0.72 : 0.78);
    const fr = Math.min(255, Math.round(baseRgb[0] * bright));
    const fg = Math.min(255, Math.round(baseRgb[1] * bright));
    const fb = Math.min(255, Math.round(baseRgb[2] * bright));

    const hw = halfW * sc;
    const ht = (thick / 2) * sc;

    // Outline '+' cross
    ctx.fillStyle = OVERLAY_TOKENS.INK_OUTLINE;
    roundRectPath(ctx, cx - hw - olW, cy - ht - olW, 2 * (hw + olW), 2 * (ht + olW), 5 * s);
    ctx.fill();
    roundRectPath(ctx, cx - ht - olW, cy - hw - olW, 2 * (ht + olW), 2 * (hw + olW), 5 * s);
    ctx.fill();

    // Inner fill '+' cross
    ctx.fillStyle = `rgba(${fr}, ${fg}, ${fb}, ${alphaMul})`;
    roundRectPath(ctx, cx - hw, cy - ht, 2 * hw, 2 * ht, 3 * s);
    ctx.fill();
    roundRectPath(ctx, cx - ht, cy - hw, 2 * ht, 2 * hw, 3 * s);
    ctx.fill();

    // Diagonal gloss highlight on active slots
    if (isActive && Math.abs(bright - 1.0) < 1.2) {
      ctx.save();
      ctx.globalAlpha *= 0.34;
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.moveTo(cx - hw * 0.55, cy - ht);
      ctx.lineTo(cx - hw * 0.15, cy - ht);
      ctx.lineTo(cx + hw * 0.45, cy + ht);
      ctx.lineTo(cx + hw * 0.05, cy + ht);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  // Gleam sweep on charge event
  if (age != null && age >= 0 && age < 8) {
    const u = (age + 1) / 8.0;
    drawShineSweep(ctx, barW, barH, 6 * s, u, 1.35);
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// 4. hit_counter
// ---------------------------------------------------------------------------
function drawHitCounter(ctx, spec, relFrame, W, H) {
  const s = Math.min(W, H) / 1080.0;
  const raw = spec.values ?? spec.text ?? [0];
  const seq = (Array.isArray(raw) ? raw : [raw]).map((v) => String(v));
  if (!seq.length) seq.push("0");
  const stepFrames = Math.max(1, Math.round(spec.step_frames ?? 8));
  const popFrames = Math.max(2, Math.round(spec.pop_frames ?? 10));
  const rel = relFrame ?? ((seq.length - 1) * stepFrames + popFrames + 2);
  const idx = Math.min(seq.length - 1, Math.floor(rel / stepFrames));
  const age = rel - idx * stepFrames;
  const txt = seq[idx];
  const climax = seq.length > 1 && idx === seq.length - 1;

  const scale = age < popFrames ? 1.55 - 0.55 * easeCounter(Math.max(0, Math.min(1, age / Math.max(1, popFrames - 1)))) : 1.0;
  let fill = resolveColorSpec(climax ? (spec.climax_color || OVERLAY_TOKENS.ALERT_CORAL) : (spec.color || OVERLAY_TOKENS.HEAL_MINT), OVERLAY_TOKENS.HEAL_MINT);
  if (relFrame != null && age === 0) fill = OVERLAY_TOKENS.WHITE;

  const [cx, cy] = clampCenter(W * (spec.pos ? spec.pos[0] : 0.24), H * (spec.pos ? spec.pos[1] : 0.22), 220 * s, 160 * s, W, H);

  // Climax 8-spike starburst
  if (climax) {
    const burstA = relFrame != null ? Math.min(1, (age + 1) / 4) : 1.0;
    const r2 = 260 * s * scale;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = `rgba(244, 239, 230, ${0.26 * burstA})`;
    for (let k = 0; k < 8; k++) {
      const ang = k * (Math.PI * 2 / 8) + Math.PI / 8;
      const rLen = r2 * (k % 2 === 0 ? 1.04 : 0.84);
      const rIn = r2 * 0.42;
      const bh = 0.115;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * rLen, Math.sin(ang) * rLen);
      ctx.lineTo(Math.cos(ang - bh) * rIn, Math.sin(ang - bh) * rIn);
      ctx.lineTo(Math.cos(ang + bh) * rIn, Math.sin(ang + bh) * rIn);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((-5 * Math.PI) / 180);
  const fontPx = Math.round(190 * s * scale);
  ctx.font = `900 ${fontPx}px ${FONT_COUNTER}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  const strokeW = Math.max(6, Math.round(18 * s * scale));
  const shadowDy = Math.round(10 * s * scale);

  // Hard shadow + outline
  ctx.strokeStyle = OVERLAY_TOKENS.INK_OUTLINE;
  ctx.fillStyle = OVERLAY_TOKENS.INK_OUTLINE;
  ctx.lineWidth = strokeW;
  ctx.strokeText(txt, 0, shadowDy);
  ctx.fillText(txt, 0, shadowDy);
  // Main numeral
  ctx.strokeText(txt, 0, 0);
  ctx.fillStyle = fill;
  ctx.fillText(txt, 0, 0);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// 5. speedlines_radial & 6. speedlines_horiz
// ---------------------------------------------------------------------------
function seededRng(seed) {
  let a = (seed * 9176 + 53) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawSpeedlinesRadial(ctx, spec, relFrame, W, H) {
  const count = Math.max(8, Math.round(spec.count ?? 52));
  const innerFrac = spec.inner_frac ?? 0.44;
  const seedIdx = relFrame != null ? Math.floor(relFrame / 3) % 3 : 0;
  const seed = (spec.seed ?? 0) * 3 + seedIdx;
  const rng = seededRng(seed);

  const s = Math.min(W, H) / 1080.0;
  const cx = W * (spec.center ? spec.center[0] : 0.5);
  const cy = H * (spec.center ? spec.center[1] : 0.5);
  const rx = (W * 0.5) * innerFrac * 0.96;
  const ry = (H * 0.5) * innerFrac * 0.96;
  const rCorner = Math.hypot(W * 0.5, H * 0.5) * 1.16 * 1.12;
  const stepAng = (Math.PI * 2) / count;

  ctx.save();
  for (let i = 0; i < count; i++) {
    const theta = i * stepAng + (rng() * 0.92 - 0.46) * stepAng;
    const ct = Math.cos(theta), st = Math.sin(theta);
    const denom = Math.sqrt((ct / rx) ** 2 + (st / ry) ** 2);
    const rEll = 1.0 / Math.max(denom, 1e-6);
    const r0 = rEll * (0.94 + rng() * 0.19);
    const r1 = rCorner * (0.98 + rng() * 0.16);
    // Half-width at 1x matching overlays.py (5..17px at 2x -> 2.5..8.5px half-width at 1x)
    let hw = (2.5 + rng() * 6.0) * s;
    if (rng() < 0.16) hw *= 1.42;

    // Dark contrast outer edge
    const hwD = hw + 2.4 * s;
    ctx.fillStyle = "rgba(7, 10, 18, 0.62)";
    ctx.beginPath();
    ctx.moveTo(cx + ct * (r0 - 1.5 * s), cy + st * (r0 - 1.5 * s));
    ctx.lineTo(cx + ct * (r1 + 4 * s) - st * hwD, cy + st * (r1 + 4 * s) + ct * hwD);
    ctx.lineTo(cx + ct * (r1 + 4 * s) + st * hwD, cy + st * (r1 + 4 * s) - ct * hwD);
    ctx.closePath();
    ctx.fill();

    // Crisp white tapered manga speedline
    ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
    ctx.beginPath();
    ctx.moveTo(cx + ct * r0, cy + st * r0);
    ctx.lineTo(cx + ct * r1 - st * hw, cy + st * r1 + ct * hw);
    ctx.lineTo(cx + ct * r1 + st * hw, cy + st * r1 - ct * hw);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawSpeedlinesHoriz(ctx, spec, relFrame, W, H) {
  const count = Math.max(4, Math.round(spec.count ?? 24));
  const step = relFrame != null ? Math.floor(relFrame / 3) : 0;
  const rng = seededRng((spec.seed ?? 0) * 3 + (step % 3));
  const phase = (spec.speed ?? 140) * step;

  ctx.save();
  const bands = [[0, 0.26 * H], [0.74 * H, H]];
  const perBand = [Math.floor(count / 2), count - Math.floor(count / 2)];
  for (let bi = 0; bi < 2; bi++) {
    const [b0, b1] = bands[bi];
    const bh = Math.max(1, b1 - b0);
    for (let k = 0; k < perBand[bi]; k++) {
      const y = b0 + (0.05 + rng() * 0.90) * bh;
      const th = 4.0 + rng() * 14.0;
      const len = (0.24 + rng() * 0.36) * W;
      const dir = rng() < 0.80 ? 1 : -1;
      const baseX = rng() * (W + len);
      const x0 = ((baseX + phase * dir) % (W + len)) - len;
      const x1 = x0 + len;
      const ht = th / 2;
      const tail = 0.38 * len;

      const pts = dir >= 0
        ? [[x0, y], [x0 + tail, y - ht], [x1, y - ht * 0.86], [x1, y + ht * 0.86], [x0 + tail, y + ht]]
        : [[x0, y - ht * 0.86], [x0 + len - tail, y - ht], [x1, y], [x0 + len - tail, y + ht], [x0, y + ht]];

      // Dark outline contrast
      ctx.fillStyle = "rgba(7, 10, 18, 0.52)";
      ctx.beginPath();
      const cxm = (x0 + x1) / 2;
      for (let j = 0; j < pts.length; j++) {
        const dx = pts[j][0] - cxm, dy = pts[j][1] - y;
        const norm = Math.max(1, Math.hypot(dx, dy));
        const px = pts[j][0] + (dx / norm) * 4.5;
        const py = pts[j][1] + (dy / norm) * 4.5;
        if (j === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "rgba(255, 255, 255, 0.84)";
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let j = 1; j < pts.length; j++) ctx.lineTo(pts[j][0], pts[j][1]);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// 7. impact_flash (white_double / elemental_bloom)
// ---------------------------------------------------------------------------
function drawImpactFlash(ctx, spec, relFrame, W, H, baseCanvas = null) {
  const preset = String(spec.preset || "white_double").toLowerCase();
  const rel = Math.round(relFrame ?? 0);
  if (preset === "white_double") {
    if (rel < 0 || rel >= 4) return;
    if (rel < 2) {
      ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
      ctx.fillRect(0, 0, W, H);
    } else if (rel === 2) {
      // High-contrast B&W frame composited UNDER existing overlays (destination-over)
      if (baseCanvas) {
        ctx.save();
        ctx.globalCompositeOperation = "destination-over";
        ctx.filter = "grayscale(1) contrast(1.9)";
        ctx.drawImage(baseCanvas, 0, 0, W, H);
        ctx.restore();
      } else {
        ctx.fillStyle = "rgba(128,128,128,1)";
        ctx.fillRect(0, 0, W, H);
      }
    } else if (rel === 3) {
      ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
      ctx.fillRect(0, 0, W, H);
    }
    return;
  }
  if (preset === "elemental_bloom") {
    if (rel < 0 || rel >= 6) return;
    const env = Math.pow(1.0 - rel / 6.0, 1.15);
    const col = parseRgb(resolveColorSpec(spec.color || "POWER_CYAN", OVERLAY_TOKENS.POWER_CYAN));
    const g = ctx.createRadialGradient(W * 0.5, H * 0.5, 0, W * 0.5, H * 0.5, Math.max(W, H) * 0.62);
    g.addColorStop(0.0, `rgba(255, 255, 255, ${0.85 * env})`);
    g.addColorStop(0.30, `rgba(${col[0]}, ${col[1]}, ${col[2]}, ${0.68 * env})`);
    g.addColorStop(0.75, `rgba(${col[0]}, ${col[1]}, ${col[2]}, ${0.22 * env})`);
    g.addColorStop(1.0, `rgba(${col[0]}, ${col[1]}, ${col[2]}, 0)`);
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------
// 8. Punchy word caption pop
// ---------------------------------------------------------------------------
function drawCaptionPop(ctx, spec, relFrame, W, H) {
  const s = Math.min(W, H) / 1080.0;
  const text = String(spec.text || "").toUpperCase();
  if (!text) return;
  const rel = relFrame ?? 0;
  const popDur = spec.pop_frames ?? 8;
  const scale = rel < popDur ? springOffset(0.78, 1.14, 1.0, Math.min(1, rel / Math.max(1, popDur))) : 1.0;
  const alpha = rel < 2 ? (rel + 1) / 3 : 1.0;

  const px = W * (spec.pos ? spec.pos[0] : 0.5);
  const py = H * (spec.pos ? spec.pos[1] : (W < H ? 0.76 : 0.84));
  const accent = resolveColorSpec(spec.color, OVERLAY_TOKENS.GOLD_PRESTIGE);

  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(((spec.tilt_deg ?? -3) * Math.PI) / 180);
  ctx.scale(scale, scale);
  ctx.globalAlpha *= alpha;

  const fontSize = (spec.size ?? (W < H ? 108 : 118)) * s;
  fitFont(ctx, "900", FONT_DISPLAY, text, fontSize, W * 0.84, 42 * s);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";

  const strokeW = (W < H ? 17 : 19) * s;
  const shadowDy = 11 * s;
  // Hard offset shadow
  ctx.strokeStyle = OVERLAY_TOKENS.INK_OUTLINE;
  ctx.fillStyle = OVERLAY_TOKENS.INK_OUTLINE;
  ctx.lineWidth = strokeW;
  ctx.strokeText(text, 0, shadowDy);
  ctx.fillText(text, 0, shadowDy);
  // Main cream/gold text with outline
  ctx.strokeText(text, 0, 0);
  ctx.fillStyle = spec.cream ? OVERLAY_TOKENS.CREAM_SURFACE : accent;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// 9. ranking_card
// ---------------------------------------------------------------------------
function drawRankingCard(ctx, spec, relFrame, W, H) {
  const s = Math.min(W, H) / 1080.0;
  const rows = spec.rows || [];
  const n = rows.length;

  // 65% dark vignette backdrop
  const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.08, W / 2, H / 2, Math.hypot(W, H) * 0.55);
  vig.addColorStop(0, "rgba(6, 9, 16, 0.65)");
  vig.addColorStop(1, "rgba(6, 9, 16, 0.78)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  const panelW = Math.min(Math.round(W * 0.84), Math.round(860 * s));
  const padX = Math.round(28 * s);
  const padY = Math.round(26 * s);
  const headerH = Math.round(88 * s);
  const gap = Math.round(14 * s);
  const rowH = Math.min(Math.round(104 * s), Math.round(76 * s));
  const panelH = 2 * padY + headerH + 18 * s + n * rowH + Math.max(0, n - 1) * gap;
  const panelX = Math.round((W - panelW) / 2);
  const panelY = Math.round((H - panelH) / 2);

  let dy = 0;
  if (relFrame != null && relFrame < 12) dy = springOffset(40 * s, -8 * s, 0, relFrame / 11);

  ctx.save();
  ctx.translate(panelX, panelY + dy);
  drawTactileCard(ctx, panelW, panelH, {
    fill: OVERLAY_TOKENS.INK_SURFACE,
    radius: 6 * s,
    borderW: 4 * s,
    shadowY: 8 * s,
  });

  // Gold header ribbon
  const headW = panelW - 64 * s;
  ctx.save();
  ctx.translate(32 * s, padY);
  ctx.transform(1, 0, Math.tan((-10 * Math.PI) / 180), 1, 0, 0);
  drawTactileCard(ctx, headW, headerH, {
    fill: OVERLAY_TOKENS.GOLD_PRESTIGE,
    radius: 6 * s,
    borderW: 4 * s,
    shadowY: 6 * s,
  });
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const titleTxt = String(spec.title || "RANKING").toUpperCase();
  fitFont(ctx, "900", FONT_DISPLAY, titleTxt, 44 * s, headW - 36 * s, 20 * s);
  ctx.fillStyle = OVERLAY_TOKENS.INK_OUTLINE;
  ctx.fillText(titleTxt, headW / 2, headerH / 2);
  ctx.restore();

  // Rows
  const rowW = panelW - 2 * padX;
  const rowsTop = padY + headerH + Math.round(18 * s);
  rows.forEach((r, i) => {
    const rowStart = i * 3;
    if (relFrame != null && relFrame < rowStart) return;
    const age = relFrame != null ? relFrame - rowStart : 99;
    const rowDy = age < 9 ? springOffset(20 * s, -3 * s, 0, age / 9) : 0;
    const rowAlpha = relFrame != null ? Math.min(1, (age + 1) / 2.5) : 1;
    const y = rowsTop + i * (rowH + gap) + rowDy;
    const highlight = !!r.highlight;

    ctx.save();
    ctx.globalAlpha *= rowAlpha;
    ctx.translate(padX, y);
    ctx.fillStyle = highlight ? OVERLAY_TOKENS.CREAM_SURFACE : "rgba(22, 32, 54, 0.95)";
    ctx.strokeStyle = OVERLAY_TOKENS.INK_OUTLINE;
    ctx.lineWidth = 4 * s;
    roundRectPath(ctx, 0, 0, rowW, rowH, 6 * s);
    ctx.fill();
    ctx.stroke();

    if (highlight) {
      ctx.fillStyle = OVERLAY_TOKENS.ALERT_CORAL;
      roundRectPath(ctx, 4 * s, 4 * s, 8 * s, rowH - 8 * s, 3 * s);
      ctx.fill();
    }
    const fg = highlight ? OVERLAY_TOKENS.INK_OUTLINE : OVERLAY_TOKENS.TEXT_CREAM;
    ctx.fillStyle = fg;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    fitFont(ctx, "900", FONT_MONO, String(r.rank ?? ""), 34 * s, 90 * s, 16 * s);
    ctx.fillText(String(r.rank ?? ""), (highlight ? 26 : 20) * s, rowH / 2);

    const statTxt = String(r.stat ?? "");
    ctx.textAlign = "right";
    fitFont(ctx, "900", FONT_MONO, statTxt, 32 * s, 210 * s, 14 * s);
    const statRight = rowW - 102 * s;
    ctx.fillText(statTxt, statRight, rowH / 2);
    const statW = ctx.measureText(statTxt).width;

    // Grade badge
    const grade = String(r.grade || "").toUpperCase();
    const gradeCol = grade === "S" ? OVERLAY_TOKENS.GOLD_PRESTIGE
      : grade === "F" ? OVERLAY_TOKENS.ALERT_CORAL
      : grade === "A" ? OVERLAY_TOKENS.POWER_CYAN
      : grade === "B" ? OVERLAY_TOKENS.HEAL_MINT
      : OVERLAY_TOKENS.MUTED_SPENT;
    const gs = 56 * s;
    ctx.save();
    ctx.translate(rowW - 56 * s, rowH / 2);
    ctx.rotate((-7 * Math.PI) / 180);
    ctx.fillStyle = gradeCol;
    ctx.strokeStyle = OVERLAY_TOKENS.INK_OUTLINE;
    ctx.lineWidth = 4 * s;
    roundRectPath(ctx, -gs / 2, -gs / 2, gs, gs, 6 * s);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = (grade === "S" || grade === "A" || grade === "B") ? OVERLAY_TOKENS.INK_OUTLINE : "#FFFFFF";
    ctx.textAlign = "center";
    fitFont(ctx, "900", FONT_COUNTER, grade, 38 * s, gs - 14 * s, 14 * s);
    ctx.fillText(grade, 0, 2 * s);
    ctx.restore();

    // Label
    ctx.textAlign = "left";
    ctx.fillStyle = fg;
    const labX = (highlight ? 86 : 76) * s;
    fitFont(ctx, "900", FONT_DISPLAY, String(r.label || "").toUpperCase(), 34 * s, Math.max(40, statRight - statW - 14 * s - labX), 14 * s);
    ctx.fillText(String(r.label || "").toUpperCase(), labX, rowH / 2);
    ctx.restore();
  });
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Draw all active overlays for a frame
// ---------------------------------------------------------------------------
export function drawOverlays(ctx, overlays, globalFrame, W, H, { baseCanvas = null } = {}) {
  if (!overlays || !overlays.length) return;
  // Pass 1: speedlines behind cards
  for (const spec of overlays) {
    if (globalFrame < spec.start_frame || globalFrame > spec.end_frame) continue;
    const rel = globalFrame - spec.start_frame;
    const typ = String(spec.type || "").toLowerCase();
    if (typ === "speedlines_radial") drawSpeedlinesRadial(ctx, spec, rel, W, H);
    else if (typ === "speedlines_horiz") drawSpeedlinesHoriz(ctx, spec, rel, W, H);
  }
  // Pass 2: cards / tags / bars / counters / cards / captions
  for (const spec of overlays) {
    if (globalFrame < spec.start_frame || globalFrame > spec.end_frame) continue;
    const rel = globalFrame - spec.start_frame;
    const typ = String(spec.type || "").toLowerCase();
    if (typ === "chapter_tag") drawChapterTag(ctx, spec, rel, W, H);
    else if (typ === "price_badge") drawPriceBadge(ctx, spec, rel, W, H);
    else if (typ === "charge_bar") drawChargeBar(ctx, spec, rel, W, H);
    else if (typ === "hit_counter") drawHitCounter(ctx, spec, rel, W, H);
    else if (typ === "caption_pop") drawCaptionPop(ctx, spec, rel, W, H);
    else if (typ === "ranking_card") drawRankingCard(ctx, spec, rel, W, H);
  }
  // Pass 3: impact flash on top
  for (const spec of overlays) {
    if (globalFrame < spec.start_frame || globalFrame > spec.end_frame) continue;
    const rel = globalFrame - spec.start_frame;
    const typ = String(spec.type || "").toLowerCase();
    if (typ === "impact_flash") drawImpactFlash(ctx, spec, rel, W, H, baseCanvas);
  }
}
