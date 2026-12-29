// Live sample shot definitions (matching v2 Blender episodes & superpower demo)
import * as THREE from "three";
import { blenderToThree, DEG } from "./scene_core.mjs";
import {
  POSE_PRESETS,
  sampleOneshotKeyframes,
  sampleKeyframesAt,
  easePop,
} from "./animations.mjs";

// Shared archetype character configs from episodes/00-anim-showcase/episode.json
const SHOWCASE_CHARS = {
  guy:    { archetype: "guy", outfit: "hero_emblem" },
  girl:   { archetype: "girl", outfit: "uniform" },
  dad:    { archetype: "dad" },
  mom:    { archetype: "mom", outfit: "cardigan" },
  kid:    { archetype: "kid", outfit: "hoodie" },
  baby:   { archetype: "baby", outfit: "onesie" },
  grandma:{ archetype: "grandma", outfit: "cardigan" },
  grandpa:{ archetype: "grandpa", outfit: "cardigan" },
};

// ---------------------------------------------------------------------------
// Sample 1: family_day (1920x1080 still matching C1_family)
// ---------------------------------------------------------------------------
export function buildFamilyDayShot() {
  return {
    id: "family_day",
    title: "Family Lineup (C1_family)",
    aspect: "16:9",
    width: 1920,
    height: 1080,
    fps: 30,
    frames: 1,
    mood: "day",
    shadow_extent: 34,
    character_defs: SHOWCASE_CHARS,
    set: "set_grass_stage",
    cam_start: { pos: [0.5, -40.0, 8.2], look: [0.5, -2.5, 5.2], lens: 28 },
    cam_move: "static",
    characters: [
      { id: "baby",    pos: [-14.2, -2.5, 0], yaw: 8,  face: "smile",      pose: "relaxed" },
      { id: "kid",     pos: [-10.8, -2.5, 0], yaw: 5,  face: "grin",       pose: "relaxed" },
      { id: "girl",    pos: [-6.6,  -2.5, 0], yaw: 2,  face: "smile",      pose: "relaxed" },
      { id: "guy",     pos: [-2.2,  -2.5, 0], yaw: 0,  face: "determined", pose: "relaxed" },
      { id: "mom",     pos: [2.2,   -2.5, 0], yaw: -2, face: "smile",      pose: "relaxed" },
      { id: "dad",     pos: [6.6,   -2.5, 0], yaw: -4, face: "smirk",      pose: "relaxed" },
      { id: "grandma", pos: [11.0,  -2.5, 0], yaw: -6, face: "smile",      pose: "relaxed" },
      { id: "grandpa", pos: [15.2,  -2.5, 0], yaw: -8, face: "neutral",    pose: "relaxed" },
    ],
    props: [
      { asset: "env_tree_oak", pos: [-25, 5, 0] },
      { asset: "env_house_small", pos: [-9, 13, 0] },
      { asset: "env_house_two_story", pos: [8, 14, 0] },
      { asset: "env_tree_pine", pos: [24, 10, 0] },
      { asset: "env_bush", pos: [-13, 5, 0] },
      { asset: "env_bush", pos: [17, 5, 0] },
      { asset: "env_cloud", pos: [-11, 26, 14], scale: 1.4 },
      { asset: "env_cloud", pos: [12, 28, 15], scale: 1.6 },
    ],
    overlays: [],
  };
}

// ---------------------------------------------------------------------------
// Sample 2: anim_showcase (1920x1080 @ 30fps, 120f: A1 street act + A2 living room)
// ---------------------------------------------------------------------------
export function buildAnimShowcaseShot() {
  return {
    id: "anim_showcase",
    title: "Animation Showcase (A1 Street Act + A2 Living Room)",
    aspect: "16:9",
    width: 1920,
    height: 1080,
    fps: 30,
    frames: 120,
    character_defs: SHOWCASE_CHARS,
    overlays: [],
    subshots: [
      {
        id: "A1_street_act",
        label: "A1_street_act",
        f0: 0,
        f1: 59,
        set: "set_grass_stage",
        mood: "day",
        shadow_extent: 34,
        characters: [
          { id: "guy",  pos: [-9.0, -3.0, 0], pos_end: [-2.5, -3.0, 0], yaw: 82,  face: "smile", anim: "walk" },
          { id: "kid",  pos: [-4.2, 0.6, 0],  yaw: 12,  face: "grin",  anim: "jump_joy" },
          { id: "girl", pos: [1.6, -2.4, 0],  yaw: -14, face: "grin",  anim: "wave" },
          { id: "dad",  pos: [6.4, -2.4, 0],  yaw: -24, face: "smirk", anim: "talk", talking: true },
        ],
        props: [
          { asset: "env_house_small", pos: [-18, 14, 0], yaw: 6 },
          { asset: "env_house_two_story", pos: [0, 13, 0], yaw: 0 },
          { asset: "env_shopfront", pos: [18.5, 13, 0], yaw: -6 },
          { asset: "env_tree_oak", pos: [-29, 3, 0] },
          { asset: "env_tree_pine", pos: [27.5, 10, 0] },
          { asset: "env_mailbox", pos: [-8.2, 1.4, 0], yaw: -15 },
          { asset: "env_dog", pos: [1.8, -3.6, 0], yaw: 35 },
          { asset: "env_bench", pos: [8.0, 0.6, 0] },
          { asset: "env_streetlamp", pos: [11.2, 1.8, 0] },
          { asset: "env_cloud", pos: [-10, 24, 15], scale: 1.5 },
          { asset: "env_cloud", pos: [10, 26, 16], scale: 1.7 },
        ],
        cam_start: { pos: [-0.5, -32.0, 7.5], look: [-0.5, -1.5, 5.5], lens: 30 },
        cam_move: "push_in",
      },
      {
        id: "A2_living_room",
        label: "A2_living_room",
        f0: 60,
        f1: 119,
        set: "set_living_room",
        mood: "indoor",
        shadow_extent: 16,
        characters: [
          { id: "grandma", pos: [-2.1, 3.6, 0.0], yaw: 8,   face: "smile", anim: "sit_idle" },
          { id: "grandpa", pos: [2.1, 3.6, 0.0],  yaw: -8,  face: "smile", anim: "sit_idle" },
          { id: "mom",     pos: [-6.2, 0.6, 0.0], yaw: 34,  face: "smile", anim: "talk_excited", talking: true },
          { id: "baby",    pos: [5.2, 0.4, 0.0],  yaw: -28, face: "grin",  anim: "laugh" },
        ],
        props: [
          { asset: "env_sofa", pos: [0.0, 3.9, 0.0], yaw: 0 },
          { asset: "env_table", pos: [0.0, -1.4, 0.0], yaw: 0 },
          { asset: "env_tv_stand", pos: [7.0, 6.0, 0.0], yaw: -28 },
          { asset: "env_dog", pos: [1.8, -3.6, 0.0], yaw: -35 },
        ],
        cam_start: { pos: [0.0, -14.8, 4.6], look: [0.0, 1.8, 2.6], lens: 33 },
        cam_move: "orbit_subtle",
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// Sample 3: superpower_nsekai (1080x1920 9:16 @ 30fps, 120f)
// ---------------------------------------------------------------------------
const SUPER_CHARS = {
  hero: {
    archetype: "guy",
    hair: "hair_spiky",
    eye_color: "blue",
    outfit: "hero_emblem",
    short_sleeve: true,
    glow_cuff: [0.298, 0.788, 0.941],
    accessories: [],
    colors: {
      skin: [0.94, 0.79, 0.67],
      hair: [0.22, 0.16, 0.12],
      torso: [0.16, 0.21, 0.32],
      sleeve: [0.20, 0.50, 0.90],
      pants: [0.14, 0.16, 0.24],
    },
  },
  rival: {
    archetype: "dad",
    hair: "hair_slick",
    eye_color: "red",
    outfit: "jacket_open",
    glow_cuff: [0.941, 0.322, 0.282],
    accessories: [],
    colors: {
      skin: [0.88, 0.72, 0.58],
      hair: [0.12, 0.09, 0.08],
      torso: [0.16, 0.14, 0.18],
      sleeve: [0.36, 0.12, 0.14],
      pants: [0.12, 0.12, 0.16],
    },
  },
};

function smoothPulse(f, f0, fPeak, f1) {
  if (f < f0 || f > f1) return 0;
  if (f <= fPeak) {
    const u = (f - f0) / Math.max(1e-6, fPeak - f0);
    return easePop(Math.max(0, Math.min(1, u)));
  }
  const u = (f - fPeak) / Math.max(1e-6, f1 - fPeak);
  return Math.max(0, 1 - u * u);
}

export function buildSuperpowerShot() {
  const HERO_REST = [-1.35, 0.25, 0]; // Blender coords
  const RIVAL_REST = [1.35, 0.12, 0];

  const heroPowerKeys = sampleOneshotKeyframes("power_up", 0, 33);
  // Exact Blender choreography.py beam_cast thrust/recoil keys (two-handed chest thrust)
  const heroCastKeys = [
    [34, { Torso: [-4, 0, 0], Head: [6, 0, 0], "Arm.L": [-26, 0, 18], "Arm.R": [-26, 0, -18], "Leg.L": [-10, 0, 0], "Leg.R": [10, 0, 0] }, 0.0, 0.95],
    [44, { Torso: [14, 0, 0], Head: [-6, 0, 0], "Arm.L": [-90, 0, -10], "Arm.R": [-90, 0, 10], "Leg.L": [-14, 0, 0], "Leg.R": [14, 0, 0] }, 0.0, 1.08],
    [62, { Torso: [14, 0, 0], Head: [-6, 0, 0], "Arm.L": [-90, 0, -10], "Arm.R": [-90, 0, 10], "Leg.L": [-14, 0, 0], "Leg.R": [14, 0, 0] }, 0.0, 1.08],
    [70, { Torso: [10, 0, 0], Head: [-4, 0, 0], "Arm.L": [-86, 0, -10], "Arm.R": [-86, 0, 10], "Leg.L": [-12, 0, 0], "Leg.R": [12, 0, 0] }, 0.0, 1.0],
    [92, { Torso: [8, 0, 0], Head: [-4, 0, 0], "Arm.L": [-82, 0, -8], "Arm.R": [-82, 0, 8], "Leg.L": [-10, 0, 0], "Leg.R": [10, 0, 0] }, 0.0, 1.0],
  ];
  const rivalKnockKeys = sampleOneshotKeyframes("knockback", 46, 94);
  const rivalShockKeys = sampleOneshotKeyframes("shock_jump", 35, 46);

  const heroChestB = [HERO_REST[0] + 0.55, HERO_REST[1] - 0.05, 3.65];
  const rivalChestB = [RIVAL_REST[0] - 0.35, RIVAL_REST[1], 3.70];
  const impactMidB = [
    (heroChestB[0] + rivalChestB[0]) * 0.5 + 0.15,
    (heroChestB[1] + rivalChestB[1]) * 0.5 - 0.05,
    3.72,
  ];

  return {
    id: "superpower_nsekai",
    title: "N.SEKAI Arena Duel (9:16)",
    aspect: "9:16",
    width: 1080,
    height: 1920,
    fps: 30,
    frames: 120,
    mood: "night",
    shadow_extent: 22,
    character_defs: SUPER_CHARS,
    set: "set_arena",
    cam_start: { pos: [0.0, -12.3, 3.55], look: [0.0, 0.25, 3.30], lens: 28.5 },
    props: [
      { asset: "env_streetlamp", pos: [-5.4, 2.4, 0], yaw: 15 },
      { asset: "env_streetlamp", pos: [5.4, 2.4, 0], yaw: -15 },
    ],
    dynamicLights: [
      ["heroAura", 0x4cc9f0, 70],
      ["impact", 0xd8f4ff, 150],
      ["beamMid", 0x4cc9f0, 48],
    ],
    vfx: [
      { id: "beam", asset: "vfx_beam", color: [0.30, 0.78, 1.0] },
      { id: "impact", asset: "vfx_impact_burst", color: [1.0, 0.86, 0.44] },
      { id: "lightning", asset: "vfx_lightning", color: [0.45, 0.86, 1.0] },
      { id: "chargeRing", asset: "vfx_heal_ring", color: [0.22, 0.78, 1.0] },
      { id: "chargeOrb", asset: "vfx_fireball", color: [0.22, 0.80, 1.0] },
      { id: "smoke", asset: "vfx_smoke_puff" },
    ],
    characters: [
      {
        id: "hero",
        pos: HERO_REST,
        yaw: 28,
        face: "determined",
        pose: "idle",
        anim: "idle_breathe",
        face_sequence: [
          { f0: 0, f1: 20, face: "determined" },
          { f0: 21, f1: 33, face: "shout" },
          { f0: 34, f1: 74, face: "shout" },
          { f0: 75, f1: 119, face: "determined" },
        ],
      },
      {
        id: "rival",
        pos: RIVAL_REST,
        yaw: -28,
        face: "smirk",
        pose: "idle",
        anim: "idle_breathe",
        face_sequence: [
          { f0: 0, f1: 34, face: "smirk" },
          { f0: 35, f1: 47, face: "shocked" },
          { f0: 48, f1: 70, face: "wince" },
          { f0: 71, f1: 96, face: "worried" },
          { f0: 97, f1: 119, face: "sad" },
        ],
      },
    ],

    // Pre-spawn character override for superpower choreography
    characterOverride(c, ctx) {
      const { localFrame: f } = ctx;
      const KNOCK_SLIDE = 0.72;
      if (c.id === "hero") {
        if (f <= 36) {
          const st = sampleKeyframesAt(heroPowerKeys, f);
          return { poseState: st, expr: f >= 22 ? "shout" : "determined" };
        }
        if (f <= 92) {
          const st = sampleKeyframesAt(heroCastKeys, f);
          return { poseState: st, expr: f <= 72 ? "shout" : "determined" };
        }
        return { poseState: { pose: POSE_PRESETS.hero_stand, rootZ: 0.0, scaleY: 1.0 }, expr: "determined" };
      }
      if (c.id === "rival") {
        const p0 = blenderToThree(RIVAL_REST);
        if (f < 35) {
          return { pos: p0, yawDeg: -28, expr: "smirk" };
        }
        if (f <= 46) {
          const st = sampleKeyframesAt(rivalShockKeys, f - 35);
          return { poseState: st, expr: "shocked" };
        }
        const kbT = Math.max(0, Math.min(1, (f - 46) / 26));
        const slide = (1 - Math.pow(1 - kbT, 2.2)) * KNOCK_SLIDE;
        const st = sampleKeyframesAt(rivalKnockKeys, f);
        let expr = "wince";
        if (f >= 72) expr = "worried";
        if (f >= 100) expr = "sad";
        return {
          pos: [p0[0] + slide, p0[1] + 0.12 * Math.sin(Math.min(1, kbT) * Math.PI), p0[2]],
          yawDeg: -28 - slide * 5,
          poseState: st,
          expr,
        };
      }
      return null;
    },

    customCamera(localFrame) {
      const f = localFrame;
      const u = Math.max(0, Math.min(1, f / 119));
      const easeU = u * u * (3 - 2 * u);
      // Heroic push-in that keeps both fighters and the full ARENA scoreboard inside 9:16 frame
      let px = 0.0;
      let py = -12.3 + easeU * 0.95;
      let pz = 3.55 + easeU * 0.18;
      // Gently pan right during rival knockback so both duelists stay inside 9:16 frame
      const follow = f >= 44
        ? 0.26 * Math.max(0, Math.min(1, (f - 44) / 14)) * Math.max(0.25, 1 - Math.max(0, f - 92) / 36)
        : 0;
      let lx = easeU * 0.08 + follow;
      let ly = 0.25 + easeU * 0.92;
      let lz = 3.30;
      let lens = 28.5 + easeU * 1.0;

      // Impact camera shake (f46..66, decaying)
      if (f >= 46 && f <= 66) {
        const age = f - 46;
        const amp = 0.58 * Math.exp(-age / 4.8);
        const s1 = Math.sin(age * 2.7 + 0.3) * amp;
        const s2 = Math.cos(age * 3.9 + 1.1) * amp * 0.72;
        const s3 = Math.sin(age * 5.3 + 2.0) * amp * 0.45;
        px += s1 * 0.80;
        pz += s2 * 0.50;
        lx += s3 * 0.55;
        lz += s2 * 0.25;
        lens += amp * 1.8;
      }
      // Subtle power-up tremor (f16..34)
      if (f >= 16 && f <= 34) {
        const amp = 0.05 * Math.min(1, (f - 16) / 12);
        px += Math.sin(f * 3.1) * amp;
        pz += Math.cos(f * 2.6) * amp * 0.7;
      }
      return { pos: [px, py, pz], look: [lx, ly, lz], lens };
    },

    choreo({ st, localFrame: f }) {
      const heroB = HERO_REST;
      const rivalB = RIVAL_REST;
      const KNOCK_SLIDE = 0.72;
      const kbSlide = f >= 46 ? (1 - Math.pow(1 - Math.max(0, Math.min(1, (f - 46) / 26)), 2.2)) * KNOCK_SLIDE : 0;
      const rivalCurX = rivalB[0] + kbSlide;

      const setVfx = (id, visible, posB, scale, rotZ = 0) => {
        const obj = st.vfxMap.get(id);
        if (!obj) return null;
        obj.visible = visible;
        if (visible) {
          obj.position.set(...blenderToThree(posB));
          if (typeof scale === "number") obj.scale.setScalar(scale);
          else if (Array.isArray(scale)) obj.scale.set(scale[0], scale[1], scale[2]);
          obj.rotation.set(0, 0, rotZ);
        }
        return obj;
      };

      // Charge aura ring at hero feet (f6..42)
      const ringEnv = smoothPulse(f, 6, 30, 42);
      if (ringEnv > 0.01) {
        const sc = 0.85 + 0.92 * Math.min(1, (f - 6) / 28) + 0.07 * Math.sin(f * 0.9);
        setVfx("chargeRing", true, [heroB[0], heroB[1], 0.55], sc, f * 0.08);
      } else {
        setVfx("chargeRing", false, heroB, 0.1);
      }

      // Charge orb at hero outstretched hand (f12..46)
      const orbEnv = smoothPulse(f, 12, 34, 46);
      if (orbEnv > 0.01) {
        const orbPos = [heroB[0] + 0.70, heroB[1] - 0.20, 3.55 + 0.10 * Math.sin(f * 0.6)];
        const sc = (0.14 + 0.40 * Math.min(1, (f - 12) / 22)) * (0.93 + 0.10 * Math.sin(f * 1.3));
        setVfx("chargeOrb", true, orbPos, sc, f * 0.22);
      } else {
        setVfx("chargeOrb", false, heroB, 0.05);
      }

      // Beam from hero hand -> rival chest (f35..64), tracking rival slide
      const beamEnv = f >= 35 && f <= 64 ? smoothPulse(f, 35, 40, 64) : 0;
      if (beamEnv > 0.01) {
        const beam = st.vfxMap.get("beam");
        if (beam) {
          beam.visible = true;
          const startV = new THREE.Vector3(...blenderToThree([heroB[0] + 0.55, heroB[1] - 0.05, 3.68]));
          const endV = new THREE.Vector3(...blenderToThree([rivalCurX - 0.42, rivalB[1], 3.72]));
          const lenFrac = Math.max(0.10, Math.min(1.0, (f - 34) / 4));
          const dir = endV.clone().sub(startV);
          const targetV = startV.clone().addScaledVector(dir, lenFrac);
          beam.position.copy(startV);
          beam.lookAt(targetV);
          const thickness = (0.48 + 0.18 * beamEnv) * (0.94 + 0.06 * Math.sin(f * 2.1));
          beam.scale.set(thickness, thickness, lenFrac * (0.92 + 0.07 * Math.sin(f * 1.7)));
        }
      } else {
        setVfx("beam", false, heroB, 0.01);
      }

      // Impact burst: fast punchy amber-white starburst at rival chest (f43..58)
      const impactX = (heroB[0] + 0.55 + rivalCurX - 0.35) * 0.5 + 0.08;
      const impactY = (heroB[1] + rivalB[1]) * 0.5 - 0.04;
      if (f >= 43 && f <= 58) {
        let sc;
        if (f <= 46) sc = 0.22 + 0.74 * ((f - 43) / 3);
        else sc = Math.max(0.04, 0.96 * Math.pow(1 - (f - 46) / 12.5, 1.35));
        setVfx("impact", true, [impactX, impactY, 3.72], sc, f * 0.14);
      } else {
        setVfx("impact", false, [impactX, impactY, 3.72], 0.01);
      }

      // Brief lightning bolt across rival at impact (f44..53)
      const lightEnv = f >= 44 && f <= 53 ? smoothPulse(f, 44, 45.5, 53) : 0;
      if (lightEnv > 0.01) {
        const sc = 0.40 + 0.42 * lightEnv;
        setVfx("lightning", true, [rivalCurX - 0.12, rivalB[1], 3.9], sc, (f % 4) * 0.25 - 0.3);
      } else {
        setVfx("lightning", false, rivalB, 0.01);
      }

      // Stylized smoke puff behind rival after knockback (f49..100)
      const smokeEnv = smoothPulse(f, 49, 62, 102);
      if (smokeEnv > 0.01) {
        const sx = rivalCurX + 0.55;
        const sc = 0.45 + 0.65 * Math.min(1, (f - 49) / 16);
        setVfx("smoke", true, [sx, rivalB[1] - 0.05, 1.45], sc, -kbSlide * 0.7);
      } else {
        setVfx("smoke", false, rivalB, 0.01);
      }

      // Dynamic lights
      const heroLight = st.dynLights.find((d) => d.id === "heroAura")?.light;
      const impactLight = st.dynLights.find((d) => d.id === "impact")?.light;
      const beamLight = st.dynLights.find((d) => d.id === "beamMid")?.light;

      if (heroLight) {
        const chargePulse = smoothPulse(f, 4, 32, 48);
        const afterGlow = f > 48 ? Math.max(0, 1 - (f - 48) / 40) * 0.40 : 0;
        heroLight.intensity = 70 * Math.max(chargePulse, afterGlow);
        const lpos = blenderToThree([heroB[0] + 0.35, heroB[1] - 0.1, 3.55]);
        heroLight.position.set(lpos[0], lpos[1] + 0.15 * Math.sin(f * 0.4), lpos[2]);
      }
      if (impactLight) {
        const flash = f >= 43 && f <= 60 ? smoothPulse(f, 43, 45.5, 60) : 0;
        impactLight.intensity = 150 * flash;
        const ipos = blenderToThree([impactX, impactY, 3.72]);
        impactLight.position.set(ipos[0], ipos[1], ipos[2]);
      }
      if (beamLight) {
        const bEnv = f >= 35 && f <= 64 ? smoothPulse(f, 35, 40, 64) : 0;
        beamLight.intensity = 48 * bEnv;
        const mpos = blenderToThree([
          (heroB[0] + 0.55 + rivalCurX - 0.42) * 0.5,
          heroB[1],
          3.68,
        ]);
        beamLight.position.set(mpos[0], mpos[1], mpos[2]);
      }
      return null;
    },

    // Clean layout (TJS1-003): side-by-side top row above ARENA box (>=24px clear gaps)
    // f0-30: chapter_tag top-left (scale 0.86) + f5-44: TEAR TAX ¥100 top-right (scale 0.88)
    // f10-40: charge_bar y=0.256 (between ARENA box bottom 459 and fighter heads 637)
    // f47+: hit_counter y=0.295 | f74+: climax CLASH VALUE ¥100 top-right [0.76, 0.060]
    overlays: [
      {
        type: "chapter_tag", start_frame: 0, end_frame: 34, total_frames: 34,
        eyebrow: "CHAPTER 01", title: "N.SEKAI DUEL",
        pos: [0.31, 0.065], scale: 0.86,
      },
      {
        type: "price_badge", start_frame: 5, end_frame: 44, total_frames: 40,
        label: "TEAR TAX", value: "¥100", accent: "ALERT_CORAL",
        pos: [0.822, 0.065], scale: 0.88, snap: true,
      },
      {
        type: "charge_bar", start_frame: 10, end_frame: 40, total_frames: 30,
        total: 8, active: 1, color: "POWER_CYAN", y_frac: 0.256,
        events: [
          { frame: 6, active: 3 },
          { frame: 13, active: 5 },
          { frame: 20, active: 7 },
          { frame: 25, active: 8 },
        ],
      },
      {
        type: "caption_pop", start_frame: 12, end_frame: 34,
        text: "POWER UP!", color: "POWER_CYAN", pos: [0.50, 0.81], size: 104, tilt_deg: -4,
      },
      {
        type: "speedlines_horiz", start_frame: 30, end_frame: 45,
        count: 24, speed: 170, seed: 2,
      },
      {
        type: "speedlines_radial", start_frame: 44, end_frame: 68,
        count: 52, inner_frac: 0.44, seed: 5, center: [0.50, 0.52],
      },
      {
        type: "impact_flash", start_frame: 46, end_frame: 49,
        preset: "white_double",
      },
      {
        type: "hit_counter", start_frame: 47, end_frame: 114,
        values: [12, 30, 60, 100], step_frames: 9, pop_frames: 10,
        pos: [0.50, 0.295], color: "HEAL_MINT", climax_color: "ALERT_CORAL",
      },
      {
        type: "caption_pop", start_frame: 50, end_frame: 68,
        text: "BEAM CAST!", color: "GOLD_PRESTIGE", pos: [0.50, 0.81], size: 98, tilt_deg: -3,
      },
      {
        type: "price_badge", start_frame: 74, end_frame: 118, total_frames: 44,
        label: "CLASH VALUE", value: "¥100", accent: "GOLD_PRESTIGE",
        pos: [0.76, 0.060], scale: 0.92, snap: true,
      },
      {
        type: "caption_pop", start_frame: 74, end_frame: 117,
        text: "¥100 CLASH!", color: "GOLD_PRESTIGE", pos: [0.50, 0.81], size: 102, tilt_deg: -4,
      },
    ],
  };
}
