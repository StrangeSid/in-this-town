// Shared In This Town v2 constants (ported from tools/blender/render_blender.py & tools/overlays.py)

export const MOOD_FACE_EMIT = {
  day: 0.22,
  indoor: 0.18,
  sunset: 0.15,
  night: 0.08,
};

export const PROP_PROTECTED_TOKENS = [
  "Glass", "Tire", "Silver", "Lamp", "Tail", "Brass", "Screen", "Rim", "Blade", "Sole",
];

export const ARCHETYPES = {
  guy: {
    scale: 1.0, head_scale: 1.0, hair: "hair_spiky", eye_color: "dark",
    accessories: [],
    colors: {
      skin: [0.85, 0.62, 0.45], hair: [0.22, 0.16, 0.12],
      torso: [0.14, 0.16, 0.22], sleeve: [0.26, 0.44, 0.76],
      pants: [0.14, 0.15, 0.20],
    },
  },
  girl: {
    scale: 0.94, head_scale: 1.03, hair: "hair_long_wave", eye_color: "blue",
    accessories: ["acc_skirt"],
    colors: {
      skin: [0.90, 0.68, 0.53], hair: [0.46, 0.26, 0.16],
      torso: [0.95, 0.94, 0.96], sleeve: [0.88, 0.42, 0.58],
      pants: [0.16, 0.18, 0.26], skirt: [0.22, 0.26, 0.48],
    },
  },
  dad: {
    scale: 1.08, head_scale: 0.96, hair: "hair_slick", eye_color: "dark",
    accessories: ["acc_tie", "acc_mustache"],
    colors: {
      skin: [0.74, 0.50, 0.35], hair: [0.20, 0.15, 0.12],
      torso: [0.92, 0.94, 0.96], sleeve: [0.20, 0.26, 0.36],
      pants: [0.16, 0.18, 0.24],
    },
  },
  mom: {
    scale: 0.97, head_scale: 1.00, hair: "hair_bun", eye_color: "green",
    accessories: ["acc_skirt"],
    colors: {
      skin: [0.86, 0.63, 0.47], hair: [0.36, 0.20, 0.12],
      torso: [0.96, 0.92, 0.86], sleeve: [0.26, 0.58, 0.52],
      pants: [0.18, 0.22, 0.28], skirt: [0.18, 0.42, 0.40],
    },
  },
  grandpa: {
    scale: 0.93, head_scale: 1.02, hair: "hair_slick", eye_color: "dark",
    idle_torso_pitch: 6.0,
    accessories: ["acc_glasses", "acc_beard", "acc_cane"],
    colors: {
      skin: [0.80, 0.58, 0.43], hair: [0.82, 0.83, 0.86],
      torso: [0.48, 0.36, 0.26], sleeve: [0.44, 0.32, 0.22],
      pants: [0.24, 0.22, 0.20],
    },
  },
  grandma: {
    scale: 0.90, head_scale: 1.03, hair: "hair_bun", eye_color: "dark",
    idle_torso_pitch: 6.0,
    accessories: ["acc_glasses", "acc_skirt"],
    colors: {
      skin: [0.88, 0.66, 0.52], hair: [0.85, 0.86, 0.89],
      torso: [0.86, 0.76, 0.88], sleeve: [0.64, 0.44, 0.72],
      pants: [0.26, 0.22, 0.32], skirt: [0.44, 0.30, 0.52],
    },
  },
  kid: {
    scale: 0.74, head_scale: 1.14, hair: "hair_swept", eye_color: "gold",
    accessories: ["acc_cap", "acc_backpack"],
    colors: {
      skin: [0.88, 0.64, 0.46], hair: [0.28, 0.18, 0.10],
      torso: [0.96, 0.74, 0.20], sleeve: [0.22, 0.56, 0.86],
      pants: [0.18, 0.24, 0.42], cap: [0.86, 0.24, 0.20],
    },
  },
  baby: {
    scale: 0.48, head_scale: 1.30, hair: "hair_swept", eye_color: "blue",
    accessories: ["acc_pacifier"], hide_lapels: true,
    colors: {
      skin: [0.92, 0.72, 0.57], hair: [0.58, 0.40, 0.22],
      torso: [0.56, 0.84, 0.98], sleeve: [0.56, 0.84, 0.98],
      pants: [0.56, 0.84, 0.98],
    },
  },
};

export const ACC_ANCHOR = {
  acc_glasses:  { bone: "Head",  restWorld: [0, 4.62, 0],  authorWorld: [0, 0, 4.62] },
  acc_mustache: { bone: "Head",  restWorld: [0, 4.62, 0],  authorWorld: [0, 0, 4.62] },
  acc_beard:    { bone: "Head",  restWorld: [0, 4.62, 0],  authorWorld: [0, 0, 4.62] },
  acc_cap:      { bone: "Head",  restWorld: [0, 4.62, 0],  authorWorld: [0, 0, 4.62] },
  acc_crown:    { bone: "Head",  restWorld: [0, 4.62, 0],  authorWorld: [0, 0, 4.62] },
  acc_pacifier: { bone: "Head",  restWorld: [0, 4.62, 0],  authorWorld: [0, 0, 4.62] },
  acc_tie:      { bone: "Torso", restWorld: [0, 3.00, 0],  authorWorld: [0, 0, 3.00] },
  acc_backpack: { bone: "Torso", restWorld: [0, 3.00, 0],  authorWorld: [0, 0, 3.00] },
  acc_skirt:    { bone: "Root",  restWorld: [0, 2.00, 0],  authorWorld: [0, 0, 2.00] },
  acc_cane:     { bone: "Arm.R", restWorld: [-1.49, 2.00, 0], authorWorld: [-1.49, 0, 2.00] },
};

// Bone rest world positions in Three.js Y-up (Blender (x,y,z) -> Three (x,z,-y))
export const BONE_REST_POS = {
  Root:  [0.0, 2.00, 0.0],
  Torso: [0.0, 2.00, 0.0],
  Head:  [0.0, 4.00, 0.0],
  "Arm.L": [1.48, 3.88, 0.0],
  "Arm.R": [-1.48, 3.88, 0.0],
  "Leg.L": [0.50, 2.00, 0.0],
  "Leg.R": [-0.50, 2.00, 0.0],
};

export const HAIR_COLORS = {
  hair_spiky: [0.85, 0.35, 0.15],
  hair_swept: [0.20, 0.40, 0.85],
  hair_long_wave: [0.55, 0.30, 0.75],
  hair_bob: [0.92, 0.45, 0.65],
  hair_ponytail: [0.20, 0.70, 0.40],
  hair_messy: [0.95, 0.70, 0.15],
  hair_slick: [0.15, 0.75, 0.80],
  hair_bun: [0.80, 0.25, 0.55],
};

export const ACC_COLORS = {
  acc_mustache: [0.25, 0.17, 0.11],
  acc_beard: [0.82, 0.83, 0.86],
  acc_cap: [0.86, 0.24, 0.20],
  acc_skirt: [0.22, 0.26, 0.48],
};

export const FACE_EXPRESSIONS = [
  "angry", "blink", "cry", "determined", "grin", "neutral", "sad", "shocked",
  "shout", "smile", "smirk", "talk_a", "talk_b", "wince", "worried",
];

export const OVERLAY_TOKENS = {
  INK_SURFACE: "rgba(14, 21, 37, 0.90)",
  CREAM_SURFACE: "#F4EFE6",
  INK_OUTLINE: "#070A12",
  TEXT_CREAM: "#F4EFE6",
  POWER_CYAN: "#4CC9F0",
  HEAL_MINT: "#5CE6A0",
  GOLD_PRESTIGE: "#F5C842",
  ALERT_CORAL: "#F05248",
  MUTED_SPENT: "rgba(72, 82, 102, 0.85)",
  WHITE: "#FFFFFF",
};

export function resolveColorSpec(c, fallback = "#F4EFE6") {
  if (c == null) return fallback;
  if (typeof c === "string") {
    const key = c.trim().toUpperCase();
    if (OVERLAY_TOKENS[key]) return OVERLAY_TOKENS[key];
    const aliases = {
      CYAN: OVERLAY_TOKENS.POWER_CYAN,
      MINT: OVERLAY_TOKENS.HEAL_MINT,
      GOLD: OVERLAY_TOKENS.GOLD_PRESTIGE,
      CORAL: OVERLAY_TOKENS.ALERT_CORAL,
      RED: OVERLAY_TOKENS.ALERT_CORAL,
      GREEN: OVERLAY_TOKENS.HEAL_MINT,
      CREAM: OVERLAY_TOKENS.TEXT_CREAM,
      INK: OVERLAY_TOKENS.INK_OUTLINE,
    };
    if (aliases[key]) return aliases[key];
    return c;
  }
  if (Array.isArray(c) && c.length >= 3) {
    const maxVal = Math.max(c[0], c[1], c[2]);
    if (maxVal <= 1.0) {
      return `rgb(${Math.round(c[0] * 255)}, ${Math.round(c[1] * 255)}, ${Math.round(c[2] * 255)})`;
    }
    return `rgb(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])})`;
  }
  return fallback;
}

export function desaturateRgb(rgb, amount = 0.35) {
  const r = rgb[0], g = rgb[1], b = rgb[2];
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  return [
    r + (luma - r) * amount,
    g + (luma - g) * amount,
    b + (luma - b) * amount,
  ];
}

export function resolveCharSpec(spec = {}) {
  const archName = spec.archetype;
  const base = archName && ARCHETYPES[archName] ? JSON.parse(JSON.stringify(ARCHETYPES[archName])) : {};
  const merged = { ...base };
  for (const [k, v] of Object.entries(spec)) {
    if (k === "colors") continue;
    merged[k] = v;
  }
  merged.colors = { ...(base.colors || {}), ...(spec.colors || {}) };
  return merged;
}
