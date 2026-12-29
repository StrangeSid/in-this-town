// Chibi v3 — 512x512 Dynamic CanvasTexture Anime Face Renderer (N.SEKAI x Reborn Gray)
// Exports:
//   FACE_EXPRESSIONS: 12 named expressions
//   EYE_PALETTES: jewel iris color sets
//   createAnimeFace(characterOpts) -> { canvas, texture, draw(expr, lookX, lookY, blinkAmt, blushAmt, pupilScale) }
//
// Coordinate / mapping convention:
//   Canvas is 512x512 transparent RGBA mapped onto the flush curved face patch in chibi_v3.mjs.
//   u=0..1 maps left-to-right (viewer left = -X, viewer right = +X); v=1 top, v=0 bottom.
//   Outer perimeter feathers smoothly to alpha=0 (zero rectangular patch seam).
//   Upper eyebrows sit at y ~ 172..192, bangs sit strictly above y ~ 155 in 3D head space,
//   guaranteeing zero brow occlusion.

import * as THREE from "three";

export const FACE_EXPRESSIONS = [
  "neutral",
  "warm_smile",
  "smirk",
  "curious",
  "alert",
  "shock_O",
  "focus_narrow",
  "grit_effort",
  "gasp",
  "blink",
  "happy_closed",
  "soft_sad",
];

export const EYE_PALETTES = {
  cyan_sapphire: {
    top: "#0D1E44",
    mid: "#1A5EC4",
    bright: "#2EC6FF",
    accent: "#9CF4FF",
    ring: "#0A1530",
  },
  warm_amber: {
    top: "#452008",
    mid: "#B85910",
    bright: "#F49B24",
    accent: "#FFE07A",
    ring: "#301505",
  },
  espresso_warm: {
    top: "#221510",
    mid: "#5D3520",
    bright: "#A46238",
    accent: "#DFAB72",
    ring: "#1A0F0B",
  },
  hazel_brown: {
    top: "#1D1812",
    mid: "#5B4624",
    bright: "#A8873E",
    accent: "#E2C674",
    ring: "#16120C",
  },
  emerald_mint: {
    top: "#082B24",
    mid: "#127B66",
    bright: "#2EE0B4",
    accent: "#9BFFE2",
    ring: "#061F1A",
  },
  soft_amethyst: {
    top: "#24143E",
    mid: "#5E36A8",
    bright: "#9C6CF2",
    accent: "#DFC6FF",
    ring: "#1A0D2E",
  },
  rose_brown: {
    top: "#2B1319",
    mid: "#783242",
    bright: "#C96274",
    accent: "#FFB4C0",
    ring: "#1E0C11",
  },
};

// Per-expression facial acting map
const EXPR_SPECS = {
  neutral: {
    browY: 0, browTilt: 0, browInnerLift: 0, browArch: 1.0,
    eyeOpen: 1.0, eyeLiftY: 0, eyeSquintTop: 0, eyeSquintBot: 0,
    pupilScale: 1.0, mouth: "neutral", blush: 0.36, catchScale: 1.0,
  },
  warm_smile: {
    browY: -4, browTilt: -0.05, browInnerLift: -3, browArch: 1.15,
    eyeOpen: 0.93, eyeLiftY: 2, eyeSquintTop: 3, eyeSquintBot: 7,
    pupilScale: 1.05, mouth: "warm_smile", blush: 0.64, catchScale: 1.08,
  },
  smirk: {
    browY: -1, browTilt: 0.09, browInnerLift: 0, browArch: 1.08, browAsym: 1.0,
    eyeOpen: 0.88, eyeLiftY: 1, eyeSquintTop: 6, eyeSquintBot: 2,
    pupilScale: 0.98, mouth: "smirk", blush: 0.42, catchScale: 1.02,
  },
  curious: {
    browY: -3, browTilt: -0.04, browInnerLift: 0, browArch: 1.12, browAsym: -12,
    eyeOpen: 1.06, eyeLiftY: -1, eyeSquintTop: 0, eyeSquintBot: 0,
    pupilScale: 1.06, mouth: "curious", blush: 0.48, catchScale: 1.12,
  },
  alert: {
    browY: -8, browTilt: 0.08, browInnerLift: 4, browArch: 1.05,
    eyeOpen: 1.09, eyeLiftY: 0, eyeSquintTop: 0, eyeSquintBot: 0,
    pupilScale: 0.84, mouth: "alert", blush: 0.34, catchScale: 1.15,
  },
  shock_O: {
    browY: -16, browTilt: -0.07, browInnerLift: -6, browArch: 1.22,
    eyeOpen: 1.16, eyeLiftY: -1, eyeSquintTop: 0, eyeSquintBot: 0,
    pupilScale: 0.66, mouth: "shock_O", blush: 0.48, catchScale: 1.22,
  },
  focus_narrow: {
    browY: 5, browTilt: 0.22, browInnerLift: 12, browArch: 0.72,
    eyeOpen: 0.76, eyeLiftY: 0, eyeSquintTop: 10, eyeSquintBot: 3,
    pupilScale: 0.86, mouth: "focus_narrow", blush: 0.28, catchScale: 0.96,
  },
  grit_effort: {
    browY: 6, browTilt: 0.27, browInnerLift: 15, browArch: 0.66,
    eyeOpen: 0.82, eyeLiftY: 1, eyeSquintTop: 8, eyeSquintBot: 7,
    pupilScale: 0.86, mouth: "grit_effort", blush: 0.54, catchScale: 1.05,
  },
  gasp: {
    browY: -13, browTilt: -0.18, browInnerLift: -10, browArch: 1.18,
    eyeOpen: 1.12, eyeLiftY: -1, eyeSquintTop: 0, eyeSquintBot: 0,
    pupilScale: 0.72, mouth: "gasp", blush: 0.44, catchScale: 1.20,
  },
  blink: {
    browY: 2, browTilt: -0.02, browInnerLift: 0, browArch: 0.96,
    eyeOpen: 0.0, eyeLiftY: 0, eyeSquintTop: 0, eyeSquintBot: 0,
    pupilScale: 1.0, mouth: "neutral", blush: 0.38, catchScale: 0.0,
  },
  happy_closed: {
    browY: -7, browTilt: -0.06, browInnerLift: -4, browArch: 1.20,
    eyeOpen: 0.0, eyeLiftY: 0, eyeSquintTop: 0, eyeSquintBot: 0,
    pupilScale: 1.0, mouth: "happy_D", blush: 0.74, catchScale: 0.0,
  },
  soft_sad: {
    browY: -2, browTilt: -0.20, browInnerLift: -13, browArch: 0.86,
    eyeOpen: 0.90, eyeLiftY: 3, eyeSquintTop: 2, eyeSquintBot: 0,
    pupilScale: 1.08, mouth: "soft_sad", blush: 0.48, catchScale: 1.12,
  },
};

function resolvePalette(opts) {
  if (opts.eyePalette && EYE_PALETTES[opts.eyePalette]) return EYE_PALETTES[opts.eyePalette];
  if (opts.eyeColors) return { ...EYE_PALETTES.cyan_sapphire, ...opts.eyeColors };
  return EYE_PALETTES[opts.defaultEyePalette || "cyan_sapphire"];
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Create a dynamic 512x512 anime face CanvasTexture.
 * @param {object} characterOpts
 * @param {string} [characterOpts.eyePalette] key of EYE_PALETTES or "hero"|"dad"|"grandma"|"girl"|"kid"
 * @param {object} [characterOpts.eyeColors] {top, mid, bright, accent, ring}
 * @param {number} [characterOpts.anisotropy=8]
 * @param {string} [characterOpts.lashColor="#191420"]
 * @param {string} [characterOpts.browColor]
 * @param {number} [characterOpts.browWidth=10]
 * @param {number} [characterOpts.eyeScale=1.0]
 * @param {number} [characterOpts.mouthScale=1.0]
 * @param {string} [characterOpts.faceStyle="hero"]
 * @returns {{ canvas: HTMLCanvasElement, texture: THREE.CanvasTexture, draw: Function, opts: object }}
 */
export function createAnimeFace(characterOpts = {}) {
  const opts = { ...characterOpts };
  // Map archetype names conveniently
  let paletteKey = opts.eyePalette || opts.defaultEyePalette || "cyan_sapphire";
  if (paletteKey === "hero") paletteKey = "cyan_sapphire";
  else if (paletteKey === "dad") paletteKey = "hazel_brown";
  else if (paletteKey === "grandma") paletteKey = "emerald_mint";
  else if (paletteKey === "girl") paletteKey = "soft_amethyst";
  else if (paletteKey === "kid") paletteKey = "warm_amber";
  else if (paletteKey === "pug") paletteKey = "espresso_warm";

  const palette = resolvePalette({ ...opts, eyePalette: paletteKey });
  const lashColor = opts.lashColor || "#140F1A";
  const browColor = opts.browColor || (opts.faceStyle === "grandma" ? "#5E6674" : "#1E1412");
  const browWidth = opts.browWidth ?? (opts.faceStyle === "girl" ? 10.5 : opts.faceStyle === "grandma" ? 9.5 : 13.0);
  const eyeScale = opts.eyeScale ?? (opts.faceStyle === "kid" ? 1.06 : 1.0);
  const mouthScale = opts.mouthScale ?? 1.0;
  const eyeSpacing = opts.eyeSpacing ?? 82; // half distance between eye centers (left=256-82, right=256+82)
  const eyeY = opts.eyeY ?? 276;
  const browYBase = opts.browY ?? 174;
  const mouthYBase = opts.mouthY ?? 388;

  let canvas;
  if (typeof document !== "undefined") {
    canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 512;
  } else {
    throw new Error("createAnimeFace requires a DOM canvas context");
  }
  const ctx = canvas.getContext("2d");

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = opts.anisotropy ?? 8;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.premultiplyAlpha = false;
  texture.needsUpdate = true;

  let lastKey = "";

  function drawEye(cx, cy, side, spec, lookX, lookY, blinkAmt, pupilScale, expr) {
    // side: -1 = viewer-left eye, +1 = viewer-right eye
    const s = eyeScale * 56;
    const rx = s;
    const baseRy = s * 1.14;
    const closed = expr === "blink" || expr === "happy_closed";
    const isHappyClosed = expr === "happy_closed";
    const effBlink = clamp(blinkAmt, 0, 1);

    if (closed || effBlink > 0.86) {
      // Closed eye lash arc
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      const arcLift = isHappyClosed ? -34 : 14;
      const arcDrop = isHappyClosed ? 8 : 16;
      const outerX = cx + side * (rx * 1.08);
      const innerX = cx - side * (rx * 1.02);
      const innerY = cy + (isHappyClosed ? 16 : 8);
      const outerY = cy + (isHappyClosed ? 2 : 10);
      const midX = cx + side * 2;
      const midY = cy + arcLift;

      // Soft lower lid fold hint
      ctx.beginPath();
      ctx.moveTo(innerX + side * 8, cy + 24);
      ctx.quadraticCurveTo(cx, cy + (isHappyClosed ? 20 : 30), outerX - side * 12, cy + 18);
      ctx.strokeStyle = "rgba(138, 88, 74, 0.45)";
      ctx.lineWidth = 3.6;
      ctx.stroke();

      // Thick curved upper lash
      ctx.beginPath();
      ctx.moveTo(innerX, innerY);
      ctx.bezierCurveTo(
        cx - side * rx * 0.55, cy + arcLift * 1.15,
        cx + side * rx * 0.50, cy + arcLift * 1.10,
        outerX, outerY
      );
      ctx.strokeStyle = lashColor;
      ctx.lineWidth = isHappyClosed ? 14.5 : 13.5;
      ctx.stroke();

      // Cute upturned outer lash wing
      ctx.beginPath();
      ctx.moveTo(outerX - side * 4, outerY + 2);
      ctx.quadraticCurveTo(outerX + side * 12, outerY - 4, outerX + side * 20, outerY - 13);
      ctx.lineWidth = 6.5;
      ctx.strokeStyle = lashColor;
      ctx.stroke();

      // Extra lash thickness at middle diamond ridge
      ctx.beginPath();
      ctx.moveTo(innerX + side * 12, innerY - 2);
      ctx.quadraticCurveTo(midX, midY - 4, outerX - side * 8, outerY - 2);
      ctx.lineWidth = 6.5;
      ctx.strokeStyle = lashColor;
      ctx.stroke();

      // Tiny outer eyelash tick
      if (!isHappyClosed) {
        ctx.beginPath();
        ctx.moveTo(outerX + side * 4, outerY + 5);
        ctx.lineTo(outerX + side * 12, outerY + 2);
        ctx.lineWidth = 4.0;
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    // Smoothly blend blink into open eye
    const openRaw = spec.eyeOpen * (1.0 - effBlink * 0.94);
    const openFactor = clamp(openRaw, 0.14, 1.28);
    const ry = baseRy * openFactor;
    const liftY = (spec.eyeLiftY || 0) * openFactor;
    const topCut = (spec.eyeSquintTop || 0) * 0.55;
    const botCut = (spec.eyeSquintBot || 0) * 0.45;
    const eyeCy = cy + liftY + botCut * 0.25;

    const innerX = cx - side * (rx * 0.94);
    const outerX = cx + side * (rx * 0.98);
    const innerY = eyeCy + ry * 0.14;
    const outerY = eyeCy - ry * 0.08;
    const topY = eyeCy - ry - topCut;
    const botY = eyeCy + ry * 0.90 - botCut;

    // Build almond sclera path (clockwise from inner corner)
    const buildScleraPath = () => {
      ctx.beginPath();
      ctx.moveTo(innerX, innerY);
      ctx.bezierCurveTo(
        innerX - side * rx * 0.08, topY + ry * 0.15,
        cx - side * rx * 0.45, topY - 4,
        cx, topY - 5
      );
      ctx.bezierCurveTo(
        cx + side * rx * 0.58, topY - 4,
        outerX + side * rx * 0.06, topY + ry * 0.22,
        outerX, outerY
      );
      ctx.bezierCurveTo(
        outerX + side * rx * 0.02, botY - ry * 0.10,
        cx + side * rx * 0.42, botY + 3,
        cx - side * 4, botY + 3
      );
      ctx.bezierCurveTo(
        cx - side * rx * 0.48, botY + 1,
        innerX + side * rx * 0.05, botY - ry * 0.18,
        innerX, innerY
      );
      ctx.closePath();
    };

    // 1. Sclera fill + soft top lid cast shadow
    ctx.save();
    buildScleraPath();
    const scleraGrad = ctx.createLinearGradient(cx, topY, cx, botY + 4);
    scleraGrad.addColorStop(0.0, "#C8D3E8");
    scleraGrad.addColorStop(0.22, "#EEF3FB");
    scleraGrad.addColorStop(0.55, "#FFFFFF");
    scleraGrad.addColorStop(1.0, "#EEF1F8");
    ctx.fillStyle = scleraGrad;
    ctx.fill();

    // 2. Clip iris/pupil/catchlights cleanly inside sclera bounds — zero spill outside eye white!
    ctx.save();
    buildScleraPath();
    ctx.clip();

    const lx = clamp(lookX, -1, 1);
    const ly = clamp(lookY, -1, 1);
    const shiftBoundX = Math.max(4, rx * 0.34);
    const shiftBoundY = Math.max(3, ry * 0.26);
    const irisX = cx + lx * shiftBoundX;
    const irisY = eyeCy + ly * shiftBoundY - 1.5;
    const foreshortenX = 1.0 - 0.14 * lx * lx;
    const foreshortenY = 1.0 - 0.12 * ly * ly;
    const irisRx = rx * 0.67 * foreshortenX;
    const irisRy = Math.min(ry * 0.98, baseRy * 0.90) * foreshortenY;

    // Soft outer iris glow/halo tint in sclera
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(irisX, irisY, irisRx * 1.08, irisRy * 1.06, 0, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(18, 26, 62, 0.20)";
    ctx.fill();
    ctx.restore();

    // Multi-stop gradient iris: dark jewel top -> vivid luminous jewel bottom
    const irisGrad = ctx.createLinearGradient(irisX, irisY - irisRy, irisX, irisY + irisRy);
    irisGrad.addColorStop(0.0, palette.top);
    irisGrad.addColorStop(0.28, palette.top);
    irisGrad.addColorStop(0.52, palette.mid);
    irisGrad.addColorStop(0.76, palette.bright);
    irisGrad.addColorStop(0.92, palette.accent);
    irisGrad.addColorStop(1.0, palette.bright);

    ctx.beginPath();
    ctx.ellipse(irisX, irisY, irisRx, irisRy, 0, 0, Math.PI * 2);
    ctx.fillStyle = irisGrad;
    ctx.fill();

    // Inner luminous crescent (jewel sheen at lower third)
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(irisX, irisY, irisRx * 0.99, irisRy * 0.99, 0, 0, Math.PI * 2);
    ctx.clip();

    const crescentGrad = ctx.createRadialGradient(
      irisX, irisY + irisRy * 0.48, irisRx * 0.08,
      irisX, irisY + irisRy * 0.42, irisRx * 1.15
    );
    crescentGrad.addColorStop(0.0, palette.accent);
    crescentGrad.addColorStop(0.42, palette.bright);
    crescentGrad.addColorStop(1.0, "rgba(0,0,0,0)");
    ctx.globalAlpha = 0.70;
    ctx.fillStyle = crescentGrad;
    ctx.beginPath();
    ctx.ellipse(irisX, irisY + irisRy * 0.32, irisRx * 0.92, irisRy * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1.0;

    // Upper iris shadow hood from lid
    const hoodGrad = ctx.createLinearGradient(irisX, irisY - irisRy, irisX, irisY + irisRy * 0.12);
    hoodGrad.addColorStop(0.0, "rgba(6, 8, 22, 0.58)");
    hoodGrad.addColorStop(1.0, "rgba(6, 8, 22, 0.0)");
    ctx.fillStyle = hoodGrad;
    ctx.fillRect(irisX - irisRx - 2, irisY - irisRy - 2, irisRx * 2 + 4, irisRy * 1.2);

    // Subtle radial spoke / depth ring inside iris
    ctx.beginPath();
    ctx.ellipse(irisX, irisY + 1, irisRx * 0.52, irisRy * 0.56, 0, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
    ctx.lineWidth = 3.2;
    ctx.stroke();

    // Pupil
    const effPupil = clamp((pupilScale ?? 1.0) * (spec.pupilScale ?? 1.0), 0.45, 1.45);
    const pupilRx = irisRx * 0.43 * effPupil;
    const pupilRy = irisRy * 0.46 * effPupil;
    const pupilGrad = ctx.createRadialGradient(irisX, irisY - 1, pupilRx * 0.2, irisX, irisY, Math.max(pupilRx, pupilRy));
    pupilGrad.addColorStop(0.0, "#05040A");
    pupilGrad.addColorStop(0.78, "#110D1E");
    pupilGrad.addColorStop(1.0, "rgba(16, 12, 28, 0.15)");
    ctx.beginPath();
    ctx.ellipse(irisX, irisY, pupilRx, pupilRy, 0, 0, Math.PI * 2);
    ctx.fillStyle = pupilGrad;
    ctx.fill();

    ctx.restore(); // end iris clip

    // Crisp dark limbal ring around iris
    ctx.beginPath();
    ctx.ellipse(irisX, irisY, irisRx, irisRy, 0, 0, Math.PI * 2);
    ctx.strokeStyle = palette.ring;
    ctx.lineWidth = 4.2;
    ctx.stroke();

    // Dual crisp white catchlights (primary upper-left oval + secondary lower-right circle)
    // Shift subtly with eye gaze inside sclera for glassy lens parallax
    const cScale = spec.catchScale ?? 1.0;
    const cl1X = irisX - irisRx * 0.38 + lx * 1.6;
    const cl1Y = irisY - irisRy * 0.40 + ly * 1.2;
    const cl1Rx = irisRx * 0.39 * cScale;
    const cl1Ry = irisRy * 0.29 * cScale;

    // Soft glow around primary catchlight
    const glowGrad = ctx.createRadialGradient(cl1X, cl1Y, cl1Rx * 0.2, cl1X, cl1Y, cl1Rx * 1.75);
    glowGrad.addColorStop(0.0, "rgba(255,255,255,0.50)");
    glowGrad.addColorStop(1.0, "rgba(255,255,255,0)");
    ctx.fillStyle = glowGrad;
    ctx.beginPath();
    ctx.ellipse(cl1X, cl1Y, cl1Rx * 1.75, cl1Ry * 1.75, -0.35, 0, Math.PI * 2);
    ctx.fill();

    // Primary crisp white catchlight
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.ellipse(cl1X, cl1Y, cl1Rx, cl1Ry, -0.38, 0, Math.PI * 2);
    ctx.fill();

    // Secondary lower-right catchlight
    const cl2X = irisX + irisRx * 0.38 + lx * 1.0;
    const cl2Y = irisY + irisRy * 0.34 + ly * 0.8;
    const cl2R = Math.min(irisRx, irisRy) * 0.19 * cScale;
    ctx.fillStyle = "rgba(255, 255, 255, 0.98)";
    ctx.beginPath();
    ctx.arc(cl2X, cl2Y, cl2R, 0, Math.PI * 2);
    ctx.fill();

    // Tiny secondary upper-right sparkle
    ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
    ctx.beginPath();
    ctx.ellipse(irisX + irisRx * 0.42, irisY - irisRy * 0.36, cl2R * 0.60, cl2R * 0.48, 0.3, 0, Math.PI * 2);
    ctx.fill();

    // Top lid shadow overlay over sclera + iris for anime depth
    const lidShadow = ctx.createLinearGradient(cx, topY - 4, cx, topY + ry * 0.65);
    lidShadow.addColorStop(0.0, "rgba(28, 22, 52, 0.34)");
    lidShadow.addColorStop(1.0, "rgba(28, 22, 52, 0.0)");
    ctx.fillStyle = lidShadow;
    ctx.fillRect(cx - rx * 1.15, topY - 8, rx * 2.3, ry * 0.85);

    ctx.restore(); // end sclera clip
    ctx.restore(); // end eye save

    // 3. Thick crisp curved upper lash arc (filled tapered sculpted lash + ink stroke)
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Subtle upper eyelid crease
    ctx.beginPath();
    ctx.moveTo(innerX + side * 10, topY + 2);
    ctx.quadraticCurveTo(cx, topY - 16, outerX - side * 8, topY - 2);
    ctx.strokeStyle = "rgba(104, 68, 58, 0.42)";
    ctx.lineWidth = 3.0;
    ctx.stroke();

    // Main thick curved upper lash arc
    ctx.beginPath();
    ctx.moveTo(innerX - side * 2, innerY + 1);
    ctx.bezierCurveTo(
      innerX + side * rx * 0.08, topY + 2,
      cx - side * rx * 0.40, topY - 11,
      cx + side * 1, topY - 13
    );
    ctx.bezierCurveTo(
      cx + side * rx * 0.52, topY - 10,
      outerX - side * rx * 0.14, topY + 4,
      outerX + side * 2, outerY - 2
    );
    ctx.strokeStyle = lashColor;
    ctx.lineWidth = 13.2;
    ctx.stroke();

    // Sculpted extra lash thickness along upper-outer ridge
    ctx.beginPath();
    ctx.moveTo(cx - side * rx * 0.42, topY - 3);
    ctx.bezierCurveTo(
      cx - side * rx * 0.05, topY - 20,
      cx + side * rx * 0.42, topY - 19,
      outerX + side * rx * 0.06, outerY - 6
    );
    ctx.strokeStyle = lashColor;
    ctx.lineWidth = 8.0;
    ctx.stroke();

    // Outer wing flick
    ctx.beginPath();
    ctx.moveTo(outerX - side * 4, outerY - 3);
    ctx.quadraticCurveTo(outerX + side * 12, outerY - 9, outerX + side * 21, outerY - 17);
    ctx.lineWidth = 5.6;
    ctx.strokeStyle = lashColor;
    ctx.stroke();

    // Soft subtle lower lash along outer 55% of lower lid
    const lowerStart = cx + side * rx * 0.18;
    const lowerMidX = cx + side * rx * 0.62;
    const lowerEndX = outerX - side * 2;
    ctx.beginPath();
    ctx.moveTo(lowerStart, botY + 0.5);
    ctx.quadraticCurveTo(lowerMidX, botY - 2, lowerEndX, outerY + 3);
    ctx.strokeStyle = "rgba(38, 24, 32, 0.78)";
    ctx.lineWidth = 3.8;
    ctx.stroke();

    // Delicate small outer bottom lash ticks
    ctx.beginPath();
    ctx.moveTo(lowerEndX - side * 6, outerY + 5);
    ctx.lineTo(lowerEndX + side * 4, outerY + 9);
    ctx.strokeStyle = lashColor;
    ctx.lineWidth = 3.2;
    ctx.stroke();

    ctx.restore();
  }

  function drawBrow(cx, baseY, side, spec, asymOffset) {
    // side: -1 viewer-left, +1 viewer-right
    const bw = browWidth;
    const innerX = cx - side * 30;
    const outerX = cx + side * 36;
    const yShift = (spec.browY || 0) + asymOffset;
    const innerLift = (spec.browInnerLift || 0) * -1; // positive innerLift means raised inner corner (sad)
    const tiltPx = (spec.browTilt || 0) * 42;
    const arch = (spec.browArch ?? 1.0) * 10;

    const innerY = baseY + yShift + innerLift + tiltPx * 0.65;
    const outerY = baseY + yShift - tiltPx * 0.35 + 4;
    const midX = cx + side * 2;
    const midY = Math.min(innerY, outerY) - arch;

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Soft under-brow tint
    ctx.beginPath();
    ctx.moveTo(innerX, innerY + 2);
    ctx.quadraticCurveTo(midX, midY + 1, outerX, outerY + 1);
    ctx.strokeStyle = browColor;
    ctx.lineWidth = bw;
    ctx.stroke();

    // Tapered pointed outer tail
    ctx.beginPath();
    ctx.moveTo(midX - side * 4, midY + 1);
    ctx.quadraticCurveTo(midX + side * 20, midY + 5, outerX + side * 10, outerY + 3);
    ctx.strokeStyle = browColor;
    ctx.lineWidth = bw * 0.62;
    ctx.stroke();
    ctx.restore();
  }

  function drawMouth(mouthType, blushAmt) {
    const mx = 256;
    const my = mouthYBase;
    const ms = mouthScale * 1.22;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Subtle lip shadow beneath mouth center
    ctx.beginPath();
    ctx.ellipse(mx, my + 14 * ms, 26 * ms, 8 * ms, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(224, 132, 118, ${(0.14 + 0.1 * Math.min(1, blushAmt)).toFixed(3)})`;
    ctx.fill();

    if (mouthType === "neutral") {
      ctx.beginPath();
      ctx.moveTo(mx - 30 * ms, my + 2);
      ctx.quadraticCurveTo(mx, my + 12 * ms, mx + 30 * ms, my + 2);
      ctx.strokeStyle = "#33191E";
      ctx.lineWidth = 5.8 * ms;
      ctx.stroke();
      // soft lip highlight
      ctx.beginPath();
      ctx.moveTo(mx - 18 * ms, my + 8 * ms);
      ctx.quadraticCurveTo(mx, my + 13 * ms, mx + 18 * ms, my + 8 * ms);
      ctx.strokeStyle = "rgba(255, 190, 180, 0.50)";
      ctx.lineWidth = 2.8 * ms;
      ctx.stroke();
    } else if (mouthType === "warm_smile") {
      // Wide warm curved smile with cute upturned corner dimples
      ctx.beginPath();
      ctx.moveTo(mx - 46 * ms, my - 8 * ms);
      ctx.quadraticCurveTo(mx, my + 30 * ms, mx + 46 * ms, my - 8 * ms);
      ctx.strokeStyle = "#33191E";
      ctx.lineWidth = 6.6 * ms;
      ctx.stroke();
      // Corner dimple ticks
      ctx.beginPath();
      ctx.moveTo(mx - 49 * ms, my - 14 * ms);
      ctx.lineTo(mx - 42 * ms, my - 4 * ms);
      ctx.moveTo(mx + 49 * ms, my - 14 * ms);
      ctx.lineTo(mx + 42 * ms, my - 4 * ms);
      ctx.strokeStyle = "#33191E";
      ctx.lineWidth = 4.6 * ms;
      ctx.stroke();
      // Warm inner lower lip highlight
      ctx.beginPath();
      ctx.moveTo(mx - 22 * ms, my + 12 * ms);
      ctx.quadraticCurveTo(mx, my + 20 * ms, mx + 22 * ms, my + 12 * ms);
      ctx.strokeStyle = "rgba(255, 155, 145, 0.65)";
      ctx.lineWidth = 3.8 * ms;
      ctx.stroke();
    } else if (mouthType === "smirk") {
      // Confident asymmetric half-smile
      ctx.beginPath();
      ctx.moveTo(mx - 34 * ms, my + 7 * ms);
      ctx.bezierCurveTo(mx - 4 * ms, my + 17 * ms, mx + 28 * ms, my + 8 * ms, mx + 46 * ms, my - 16 * ms);
      ctx.strokeStyle = "#33191E";
      ctx.lineWidth = 6.6 * ms;
      ctx.stroke();
      // Raised right cheek dimple tick
      ctx.beginPath();
      ctx.moveTo(mx + 49 * ms, my - 22 * ms);
      ctx.quadraticCurveTo(mx + 53 * ms, my - 12 * ms, mx + 45 * ms, my - 6 * ms);
      ctx.strokeStyle = "#33191E";
      ctx.lineWidth = 4.4 * ms;
      ctx.stroke();
    } else if (mouthType === "curious") {
      // Small playful tilted "hmm" mouth
      ctx.beginPath();
      ctx.moveTo(mx - 24 * ms, my + 2 * ms);
      ctx.quadraticCurveTo(mx - 2 * ms, my + 14 * ms, mx + 20 * ms, my - 3 * ms);
      ctx.strokeStyle = "#33191E";
      ctx.lineWidth = 6.0 * ms;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(mx + 36 * ms, my - 4 * ms, 8 * ms, 9 * ms, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#451C24";
      ctx.fill();
      ctx.strokeStyle = "#2A1317";
      ctx.lineWidth = 3.2 * ms;
      ctx.stroke();
    } else if (mouthType === "alert") {
      // Firm parted determined mouth with bright inner teeth sliver
      ctx.beginPath();
      ctx.moveTo(mx - 32 * ms, my - 2 * ms);
      ctx.quadraticCurveTo(mx, my + 7 * ms, mx + 32 * ms, my - 2 * ms);
      ctx.quadraticCurveTo(mx, my + 20 * ms, mx - 32 * ms, my - 2 * ms);
      ctx.closePath();
      ctx.fillStyle = "#622430";
      ctx.fill();
      ctx.strokeStyle = "#2B1418";
      ctx.lineWidth = 5.4 * ms;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(mx - 20 * ms, my + 1 * ms);
      ctx.quadraticCurveTo(mx, my + 5 * ms, mx + 20 * ms, my + 1 * ms);
      ctx.strokeStyle = "#FFFDF8";
      ctx.lineWidth = 4.0 * ms;
      ctx.stroke();
    } else if (mouthType === "shock_O") {
      // Wide open vertical oval O
      const rx = 24 * ms;
      const ry = 34 * ms;
      const grad = ctx.createRadialGradient(mx, my + 10 * ms, 4, mx, my, ry);
      grad.addColorStop(0.0, "#220910");
      grad.addColorStop(0.68, "#431622");
      grad.addColorStop(1.0, "#682836");
      ctx.beginPath();
      ctx.ellipse(mx, my + 2, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(mx, my + 2, rx - 1, ry - 1, 0, 0, Math.PI * 2);
      ctx.clip();
      ctx.beginPath();
      ctx.ellipse(mx, my + 26 * ms, rx * 0.78, ry * 0.46, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#DC5E70";
      ctx.fill();
      ctx.restore();
      ctx.beginPath();
      ctx.ellipse(mx, my + 2, rx, ry, 0, 0, Math.PI * 2);
      ctx.strokeStyle = "#241014";
      ctx.lineWidth = 6.2 * ms;
      ctx.stroke();
    } else if (mouthType === "focus_narrow") {
      // Firm tight straight/slightly downturned focused mouth
      ctx.beginPath();
      ctx.moveTo(mx - 38 * ms, my + 4 * ms);
      ctx.quadraticCurveTo(mx, my - 4 * ms, mx + 38 * ms, my + 4 * ms);
      ctx.strokeStyle = "#2A1418";
      ctx.lineWidth = 6.6 * ms;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(mx - 16 * ms, my + 14 * ms);
      ctx.lineTo(mx + 16 * ms, my + 14 * ms);
      ctx.strokeStyle = "rgba(130, 72, 68, 0.50)";
      ctx.lineWidth = 3.4 * ms;
      ctx.stroke();
    } else if (mouthType === "grit_effort") {
      // Wide clenched teeth effort shield mouth
      const hw = 48 * ms;
      const hh = 23 * ms;
      const r = 14 * ms;
      const mPath = () => {
        ctx.beginPath();
        ctx.moveTo(mx - hw + r, my - hh + 2);
        ctx.lineTo(mx + hw - r, my - hh + 2);
        ctx.quadraticCurveTo(mx + hw, my - hh + 2, mx + hw, my - hh + 2 + r * 0.6);
        ctx.lineTo(mx + hw - 5 * ms, my + hh - 2);
        ctx.quadraticCurveTo(mx + hw - 7 * ms, my + hh + 4, mx + hw - 18 * ms, my + hh + 4);
        ctx.lineTo(mx - hw + 18 * ms, my + hh + 4);
        ctx.quadraticCurveTo(mx - hw + 7 * ms, my + hh + 4, mx - hw + 5 * ms, my + hh - 2);
        ctx.lineTo(mx - hw, my - hh + 2 + r * 0.6);
        ctx.quadraticCurveTo(mx - hw, my - hh + 2, mx - hw + r, my - hh + 2);
        ctx.closePath();
      };
      mPath();
      ctx.fillStyle = "#2F121A";
      ctx.fill();
      ctx.save();
      mPath();
      ctx.clip();
      const teethGrad = ctx.createLinearGradient(mx, my - hh, mx, my + hh + 4);
      teethGrad.addColorStop(0.0, "#FFFFFF");
      teethGrad.addColorStop(0.45, "#F8F5EE");
      teethGrad.addColorStop(0.5, "#D6CFC4");
      teethGrad.addColorStop(0.55, "#F6F2E9");
      teethGrad.addColorStop(1.0, "#E6DFD3");
      ctx.fillStyle = teethGrad;
      ctx.fillRect(mx - hw - 2, my - hh, hw * 2 + 4, hh * 2 + 10);
      ctx.beginPath();
      ctx.moveTo(mx - hw, my + 1);
      ctx.lineTo(mx + hw, my + 1);
      ctx.strokeStyle = "#6E5C58";
      ctx.lineWidth = 4.0 * ms;
      ctx.stroke();
      for (let i = -2; i <= 2; i++) {
        const tx = mx + i * 17 * ms;
        ctx.beginPath();
        ctx.moveTo(tx, my - hh);
        ctx.lineTo(tx, my + hh + 4);
        ctx.strokeStyle = "rgba(98, 80, 76, 0.62)";
        ctx.lineWidth = 2.8 * ms;
        ctx.stroke();
      }
      ctx.restore();
      mPath();
      ctx.strokeStyle = "#241014";
      ctx.lineWidth = 6.2 * ms;
      ctx.stroke();
    } else if (mouthType === "gasp") {
      // Dramatic wide open angled gasp mouth
      const topW = 31 * ms;
      const botW = 24 * ms;
      const h = 42 * ms;
      const gPath = () => {
        ctx.beginPath();
        ctx.moveTo(mx - topW, my - h * 0.45);
        ctx.quadraticCurveTo(mx, my - h * 0.68, mx + topW, my - h * 0.45);
        ctx.quadraticCurveTo(mx + botW * 0.85, my + h * 0.72, mx, my + h * 0.84);
        ctx.quadraticCurveTo(mx - botW * 0.85, my + h * 0.72, mx - topW, my - h * 0.45);
        ctx.closePath();
      };
      gPath();
      const gGrad = ctx.createLinearGradient(mx, my - h * 0.6, mx, my + h * 0.9);
      gGrad.addColorStop(0.0, "#240B12");
      gGrad.addColorStop(0.65, "#461824");
      gGrad.addColorStop(1.0, "#6C2A38");
      ctx.fillStyle = gGrad;
      ctx.fill();
      ctx.save();
      gPath();
      ctx.clip();
      ctx.beginPath();
      ctx.ellipse(mx, my + h * 0.68, botW * 0.86, h * 0.42, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#DE6272";
      ctx.fill();
      ctx.restore();
      gPath();
      ctx.strokeStyle = "#241014";
      ctx.lineWidth = 6.2 * ms;
      ctx.stroke();
    } else if (mouthType === "happy_D") {
      // Wide joyful open D-smile
      const hw = 50 * ms;
      const depth = 40 * ms;
      const dPath = () => {
        ctx.beginPath();
        ctx.moveTo(mx - hw, my - 10 * ms);
        ctx.quadraticCurveTo(mx, my - 2 * ms, mx + hw, my - 10 * ms);
        ctx.bezierCurveTo(
          mx + hw * 0.86, my + depth * 0.92,
          mx - hw * 0.86, my + depth * 0.92,
          mx - hw, my - 10 * ms
        );
        ctx.closePath();
      };
      dPath();
      const dGrad = ctx.createLinearGradient(mx, my - 10 * ms, mx, my + depth);
      dGrad.addColorStop(0.0, "#36121C");
      dGrad.addColorStop(0.6, "#5B2130");
      dGrad.addColorStop(1.0, "#7C3044");
      ctx.fillStyle = dGrad;
      ctx.fill();
      ctx.save();
      dPath();
      ctx.clip();
      ctx.beginPath();
      ctx.moveTo(mx - hw, my - 12 * ms);
      ctx.quadraticCurveTo(mx, my - 4 * ms, mx + hw, my - 12 * ms);
      ctx.lineTo(mx + hw, my + 5 * ms);
      ctx.quadraticCurveTo(mx, my + 9 * ms, mx - hw, my + 5 * ms);
      ctx.closePath();
      ctx.fillStyle = "#FFFDF9";
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(mx, my + depth * 0.86, hw * 0.68, depth * 0.46, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#E67484";
      ctx.fill();
      ctx.restore();
      dPath();
      ctx.strokeStyle = "#261115";
      ctx.lineWidth = 6.4 * ms;
      ctx.stroke();
    } else if (mouthType === "soft_sad") {
      // Gentle quivering downturned arc
      ctx.beginPath();
      ctx.moveTo(mx - 32 * ms, my + 11 * ms);
      ctx.quadraticCurveTo(mx, my - 5 * ms, mx + 32 * ms, my + 11 * ms);
      ctx.strokeStyle = "#33191E";
      ctx.lineWidth = 6.0 * ms;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(mx - 16 * ms, my + 15 * ms);
      ctx.quadraticCurveTo(mx, my + 10 * ms, mx + 16 * ms, my + 15 * ms);
      ctx.strokeStyle = "rgba(240, 150, 145, 0.55)";
      ctx.lineWidth = 3.6 * ms;
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawBlush(blushAmt) {
    const alpha = clamp(blushAmt, 0, 1.5);
    if (alpha <= 0.01) return;
    const cheeks = [
      { x: 88, y: 330, rx: 50, ry: 24 },
      { x: 424, y: 330, rx: 50, ry: 24 },
    ];
    for (const c of cheeks) {
      ctx.save();
      const grad = ctx.createRadialGradient(c.x, c.y, 4, c.x, c.y, c.rx);
      grad.addColorStop(0.0, `rgba(255, 128, 124, ${(0.52 * Math.min(1.25, alpha)).toFixed(3)})`);
      grad.addColorStop(0.55, `rgba(255, 146, 136, ${(0.28 * Math.min(1.2, alpha)).toFixed(3)})`);
      grad.addColorStop(1.0, "rgba(255, 160, 146, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, c.rx, c.ry, 0, 0, Math.PI * 2);
      ctx.fill();

      // Cute anime diagonal blush hatch ticks on strong blush
      if (alpha > 0.56) {
        ctx.strokeStyle = `rgba(232, 96, 96, ${(0.42 * (alpha - 0.45)).toFixed(3)})`;
        ctx.lineWidth = 3.2;
        ctx.lineCap = "round";
        for (let i = -1; i <= 1; i++) {
          const bx = c.x + i * 12;
          ctx.beginPath();
          ctx.moveTo(bx + 4, c.y - 7);
          ctx.lineTo(bx - 4, c.y + 7);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  function draw(expr = "neutral", lookX = 0, lookY = 0, blinkAmt = 0, blushAmt = undefined, pupilScale = 1.0) {
    const validExpr = EXPR_SPECS[expr] ? expr : "neutral";
    const lx = clamp(Number.isFinite(+lookX) ? +lookX : 0, -1, 1);
    const ly = clamp(Number.isFinite(+lookY) ? +lookY : 0, -1, 1);
    const bl = clamp(Number.isFinite(+blinkAmt) ? +blinkAmt : 0, 0, 1);
    const spec = EXPR_SPECS[validExpr];
    const effBlush = blushAmt === undefined || blushAmt === null ? spec.blush : clamp(+blushAmt, 0, 1.5);
    const effPupil = Number.isFinite(+pupilScale) && +pupilScale > 0 ? +pupilScale : 1.0;

    const key = `${validExpr}|${lx.toFixed(3)}|${ly.toFixed(3)}|${bl.toFixed(3)}|${effBlush.toFixed(3)}|${effPupil.toFixed(3)}`;
    if (key === lastKey) return texture;
    lastKey = key;

    ctx.clearRect(0, 0, 512, 512);
    ctx.save();
    ctx.globalCompositeOperation = "source-over";

    // 1. Warm peach cheek blush ovals
    drawBlush(effBlush);

    // 2. Subtle warm under-eye shading & tiny nose hint
    ctx.save();
    // Subtle nose bridge / tip hint (complements sculpted 3D nose)
    ctx.beginPath();
    ctx.moveTo(252, 306);
    ctx.quadraticCurveTo(248, 314, 256, 317);
    ctx.strokeStyle = "rgba(154, 96, 82, 0.55)";
    ctx.lineWidth = 3.2;
    ctx.lineCap = "round";
    ctx.stroke();
    // Tiny bright skin-lit specular dot on nose tip
    ctx.beginPath();
    ctx.ellipse(258, 307, 3.4, 2.2, -0.3, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255, 244, 232, 0.65)";
    ctx.fill();
    ctx.restore();

    // 3. Eyes (left viewer side = side -1, right viewer side = side +1)
    drawEye(256 - eyeSpacing, eyeY, -1, spec, lx, ly, bl, effPupil, validExpr);
    drawEye(256 + eyeSpacing, eyeY, +1, spec, lx, ly, bl, effPupil, validExpr);

    // 4. Expressive brows (well above lash line, asym offset for smirk/curious)
    const asym = spec.browAsym || 0;
    drawBrow(256 - eyeSpacing, browYBase, -1, spec, asym < 0 ? asym : 0);
    drawBrow(256 + eyeSpacing, browYBase, +1, spec, asym < 0 ? 0 : asym);

    // 5. Stylized anime mouth
    drawMouth(spec.mouth, effBlush);

    // 6. Smooth outer perimeter feather to alpha=0 so curved patch blends flush with 3D vinyl head
    ctx.globalCompositeOperation = "destination-in";
    ctx.save();
    ctx.translate(256, 256);
    ctx.scale(1.0, 0.94);
    const edgeGrad = ctx.createRadialGradient(0, 0, 194, 0, 0, 256);
    edgeGrad.addColorStop(0.0, "rgba(255,255,255,1)");
    edgeGrad.addColorStop(0.84, "rgba(255,255,255,1)");
    edgeGrad.addColorStop(1.0, "rgba(255,255,255,0)");
    ctx.fillStyle = edgeGrad;
    ctx.fillRect(-260, -270, 520, 540);
    ctx.restore();

    ctx.restore();
    texture.needsUpdate = true;
    return texture;
  }

  // Initial draw
  draw("neutral", 0, 0, 0, undefined, 1.0);

  return {
    canvas,
    texture,
    draw,
    opts: { ...opts, eyePalette: paletteKey },
  };
}
