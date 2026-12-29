// Clean Retro Voxel 3D — "The Levitation Sneeze" (195f @ 30fps, 1080x1920 9:16 + 16:9 toggle)
// Inspired by The Touryst x MagicaVoxel x Crossy Road:
//   - 24-color locked palette (22 matte + 2 HDR emissive)
//   - AO-aware greedy meshed town diorama (1 draw call static)
//   - Cool-indigo 0..3 baked corner AO + micro-bevel fragment shader
//   - HDR-only UnrealBloomPass (threshold >= 1.05)
//   - Articulated 7-bone voxel R6 Milo (radio in RightHand propSocket) & Cafe NPC (cup in RightHand propSocket)

import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  C,
  PALETTE_HEX,
  PALETTE_LINEAR,
  HDR_EMISSIVE_IDS,
  VOXEL_SCALE,
  PaletteTracker,
  VoxelGrid,
  buildGreedyGeometry,
  createBevelBoxGeometry,
  createEmissiveBoxGeometry,
  createVoxelMatteMaterial,
  createVoxelEmissiveMaterial,
  hdrColorForPalette,
  createDuskSkyDome,
  validateBufferGeometry,
  mulberry32,
  clamp01,
  lerp,
  smoothstep,
  easeOutCubic,
  easeInQuad,
  easeInOutQuad,
  easeOutBack,
} from "./voxel_core.mjs";

const VS = VOXEL_SCALE; // 0.25 world units per voxel
export const TOTAL_FRAMES = 195;
export const FPS = 30;

// 22 detachable sidewalk tile definitions (each 2x1x2 voxels, flush at y=0..1)
// Grid: X_STARTS = [-6,-4,-2,0,2,4] x Z_STARTS = [1,3,5,7] = 24 minus (4,1) & (4,7) = 22 tiles!
const TILE_COORDS = (() => {
  const xs = [-6, -4, -2, 0, 2, 4];
  const zs = [1, 3, 5, 7];
  const omit = new Set(["4,1", "4,7"]);
  const out = [];
  for (let iz = 0; iz < zs.length; iz++) {
    for (let ix = 0; ix < xs.length; ix++) {
      const x0 = xs[ix];
      const z0 = zs[iz];
      if (omit.has(`${x0},${z0}`)) continue;
      const isCurb = z0 === 7;
      out.push({
        id: out.length,
        ix,
        iz,
        x0,
        z0,
        cx: x0 + 1, // voxel center X
        cz: z0 + 1, // voxel center Z
        isCurb,
        pal: isCurb ? C.COOL_GRAY : (ix + iz) % 2 === 0 ? C.WARM_CREAM : C.LIGHT_MIST,
      });
    }
  }
  return out;
})();

// Identify hero tiles by coordinate
const HERO_START_TILE_IDX = TILE_COORDS.findIndex((t) => t.x0 === -2 && t.z0 === 1); // center (-1, 2) -> world (-0.25, 0.50)
const HERO_HOP_TILE_IDX = TILE_COORDS.findIndex((t) => t.x0 === 0 && t.z0 === 1);    // center (1, 2)  -> world (0.25, 0.50)

// ============================================================================
// 1. TOWN DIORAMA VOXEL BUILDER (Single Greedy-Meshed Static World)
// ============================================================================
function buildTownDioramaGrid() {
  const g = new VoxelGrid();

  // ---- A. DIORAMA PLINTH & ROAD BASE (y = -6..-1) ----
  // Floating sculpted MagicaVoxel plinth slab
  g.fillBox(-23, -6, -14, 23, -6, 16, C.DEEP_INDIGO);
  g.fillBox(-24, -5, -15, 24, -4, 17, C.INDIGO_DARK);
  g.fillBox(-24, -3, -15, 24, -2, 17, C.INDIGO_MID);

  // Road surface layer (y = -1, top plane y = 0 -> world y = 0)
  g.fillBox(-24, -1, -15, 24, -1, 17, C.BLUE_GRAY);

  // Main St. curb gutter shade along z = 9
  g.fillBox(-24, -1, 9, 24, -1, 9, C.SLATE_BLUE);

  // Main St. dashed center lane markers along z = 14
  for (let x = -18; x <= 18; x += 5) {
    if (x >= -12 && x <= -1) continue; // gap at crosswalk
    g.fillBox(x, -1, 14, x + 1, -1, 14, C.GOLDEN_CREAM);
  }

  // Main St. crisp crosswalk stripes (in front of cafe/storefront)
  for (let i = 0; i < 5; i++) {
    const x = -11 + i * 2;
    g.fillBox(x, -1, 10, x, -1, 15, i % 2 === 0 ? C.WARM_CREAM : C.LIGHT_MIST);
  }

  // Side alley curb & gutter along x = -18
  g.fillBox(-18, -1, -14, -18, -1, 8, C.SLATE_BLUE);

  // ---- B. SIDEWALK PLATFORM (y = 0, top plane y = 1 -> world y = 0.25) ----
  // Corner sidewalk spanning x in [-18, 13], z in [-14, 8]
  g.fillBox(-18, 0, -14, 13, 0, 8, C.WARM_CREAM);

  // Clean architectural paver border lines (subtle, planar, zero noise)
  for (let x = -18; x <= 13; x += 4) {
    g.fillBox(x, 0, -14, x, 0, 8, C.LIGHT_MIST);
  }
  for (let z = -14; z <= 8; z += 4) {
    g.fillBox(-18, 0, z, 13, 0, z, C.LIGHT_MIST);
  }

  // Crisp front curb lip along z = 8 (facing road z = 9)
  g.fillBox(-18, 0, 8, 13, 0, 8, C.COOL_GRAY);
  // Crisp side curb lip along x = 13
  g.fillBox(13, 0, -14, 13, 0, 8, C.COOL_GRAY);

  // Cut out the 22 recessed tile sockets in sidewalk y = 0 and dark teal tray at y = -1
  for (const t of TILE_COORDS) {
    g.clearBox(t.x0, 0, t.z0, t.x0 + 1, 0, t.z0 + 1);
    g.fillBox(t.x0, -1, t.z0, t.x0 + 1, -1, t.z0 + 1, C.DEEP_TEAL);
  }

  // ---- C. MAIN HERO 2-STORY CORNER STOREFRONT (x in [-15, -1], z in [-12, -3]) ----
  // Occupies world x [-3.75, 0.0], z [-3.0, -0.5], sitting on sidewalk y = 1 (world y = 0.25)
  g.fillBox(-15, 1, -12, -1, 20, -3, C.WARM_CREAM);

  // Terracotta brick base (y = 1..2)
  g.fillBox(-15, 1, -12, -1, 2, -3, C.TERRACOTTA);
  // Dark brick corner plinth quoins
  g.fillBox(-15, 1, -12, -14, 2, -11, C.DARK_BRICK);
  g.fillBox(-2, 1, -12, -1, 2, -11, C.DARK_BRICK);
  g.fillBox(-15, 1, -4, -14, 2, -3, C.DARK_BRICK);
  g.fillBox(-2, 1, -4, -1, 2, -3, C.DARK_BRICK);

  // Corner cream pilasters (y = 3..11)
  g.fillBox(-15, 3, -3, -15, 11, -3, C.LIGHT_MIST);
  g.fillBox(-1, 3, -3, -1, 11, -3, C.LIGHT_MIST);
  g.fillBox(-15, 3, -12, -15, 11, -12, C.LIGHT_MIST);

  // ---- FRONT (+Z) FACADE BAYS (wall layer z = -3) ----
  // 1) Big recessed shop/cafe window bay: x in [-8, -3], y in [4, 9]
  g.clearBox(-8, 4, -3, -3, 9, -3);
  // Recessed glowing warm cafe interior at z = -4
  g.fillBox(-8, 4, -4, -3, 9, -4, C.GOLDEN_CREAM);
  // Interior shading & shelf silhouettes at z = -4 (gives depth!)
  g.fillBox(-8, 4, -4, -3, 4, -4, C.WARM_AMBER);
  g.fillBox(-8, 8, -4, -3, 8, -4, C.TEAL);
  g.fillBox(-8, 6, -4, -8, 6, -4, C.DARK_BRICK);
  g.fillBox(-3, 6, -4, -3, 6, -4, C.DARK_BRICK);
  // Window mullions (1-voxel dark wood cross framing)
  g.fillBox(-7, 4, -4, -7, 9, -4, C.DARK_PLUM);
  g.fillBox(-5, 4, -4, -5, 9, -4, C.DARK_PLUM);
  g.fillBox(-8, 7, -4, -3, 7, -4, C.DARK_PLUM);
  // Protruding window sill + terracotta flower box (z = -2)
  g.fillBox(-9, 3, -2, -2, 3, -2, C.WARM_CREAM);
  g.fillBox(-7, 3, -2, -4, 3, -2, C.TERRACOTTA);
  // Tiny flowers & leaves perched on sill
  g.set(-7, 4, -2, C.LEAF_GREEN);
  g.set(-6, 4, -2, C.CORAL_PINK);
  g.set(-5, 4, -2, C.SUN_LIME);
  g.set(-4, 4, -2, C.BERRY_MAGENTA);

  // 2) Recessed shop doorway: x in [-13, -10], y in [1, 8]
  g.clearBox(-13, 1, -3, -10, 8, -3);
  // Door frame & dark wood door at z = -4
  g.fillBox(-13, 1, -4, -10, 8, -4, C.DARK_PLUM);
  g.fillBox(-13, 1, -3, -13, 8, -3, C.DARK_BRICK);
  g.fillBox(-10, 1, -3, -10, 8, -3, C.DARK_BRICK);
  g.fillBox(-13, 8, -3, -10, 8, -3, C.DARK_BRICK);
  // Door upper glass window & golden handle
  g.fillBox(-12, 5, -4, -11, 7, -4, C.SLATE_BLUE);
  g.set(-11, 4, -3, C.GOLDEN_CREAM);
  // Step stone
  g.fillBox(-13, 1, -2, -10, 1, -2, C.LIGHT_MIST);

  // 3) Striped cantilevered cafe awning over front window (y = 10..11, z = -2..0)
  const frontStripes = [
    C.PLUM, C.PLUM, C.BERRY_MAGENTA, C.BERRY_MAGENTA,
    C.GOLDEN_CREAM, C.GOLDEN_CREAM, C.PLUM, C.PLUM,
    C.BERRY_MAGENTA, C.BERRY_MAGENTA, C.GOLDEN_CREAM, C.GOLDEN_CREAM,
    C.SUNSET_ORANGE,
  ];
  for (let i = 0; i < frontStripes.length; i++) {
    const x = -14 + i;
    const col = frontStripes[i];
    g.fillBox(x, 11, -2, x, 11, -1, col);
    g.fillBox(x, 10, 0, x, 10, 0, col); // 1-voxel downward step at outer lip!
  }
  // Dark shadow band behind awning
  g.fillBox(-14, 10, -3, -2, 10, -3, C.DARK_BRICK);

  // ---- RIGHT (+X) FACADE BAYS (wall layer x = -1, camera-facing hero wall!) ----
  // 1) Recessed side window bay: z in [-9, -5], y in [4, 8]
  g.clearBox(-1, 4, -9, -1, 8, -5);
  // Glass recessed 1 voxel at x = -2
  g.fillBox(-2, 4, -9, -2, 8, -5, C.DEEP_TEAL);
  // Warm interior warm glint panel
  g.fillBox(-2, 5, -8, -2, 7, -6, C.WARM_AMBER);
  g.fillBox(-2, 6, -8, -2, 6, -6, C.GOLDEN_CREAM);
  // Mullions & shutters
  g.fillBox(-2, 4, -7, -2, 8, -7, C.DARK_PLUM);
  g.fillBox(-2, 6, -9, -2, 6, -5, C.DARK_PLUM);
  g.fillBox(-1, 4, -10, -1, 8, -10, C.SLATE_BLUE);
  g.fillBox(-1, 4, -4, -1, 8, -4, C.SLATE_BLUE);
  // Protruding sill at x = 0
  g.fillBox(0, 3, -10, 0, 3, -4, C.WARM_CREAM);

  // 2) Side striped awning wrap (y = 10..11, x = 0..1, z = -11..-4)
  const sideStripes = [C.SUNSET_ORANGE, C.WARM_AMBER, C.PLUM, C.DARK_BRICK, C.SUNSET_ORANGE, C.GOLDEN_CREAM, C.PLUM, C.SUNSET_ORANGE];
  for (let i = 0; i < sideStripes.length; i++) {
    const z = -11 + i;
    const col = sideStripes[i];
    g.fillBox(0, 11, z, 0, 11, z, col);
    g.fillBox(1, 10, z, 1, 10, z, col); // stepped outer lip
  }
  g.fillBox(-1, 10, -11, -1, 10, -4, C.DARK_BRICK);

  // 3) Hanging retro shop sign bracket on +X corner
  g.fillBox(0, 9, -4, 1, 9, -4, C.DARK_PLUM);
  g.fillBox(1, 7, -4, 1, 9, -4, C.BERRY_MAGENTA);
  g.set(1, 8, -4, C.WARM_CREAM);

  // ---- MID CORNICE BAND (y = 12, protruding 1 voxel!) ----
  g.fillBox(-16, 12, -13, 0, 12, -2, C.WARM_CREAM);
  // Subtle underside lip on exposed edges
  g.fillBox(-16, 11, -13, -16, 11, -2, C.DARK_BRICK);
  g.fillBox(-16, 11, -13, 0, 11, -13, C.DARK_BRICK);

  // ---- SECOND FLOOR WINDOWS (y = 15..18, crisp mullions -> zero AO bowtie/hourglass!) ----
  // Front (+Z) window 1: x in [-13, -11], crisp 4-pane mullions flush at z = -4
  g.clearBox(-13, 15, -3, -11, 18, -3);
  g.fillBox(-13, 15, -4, -11, 18, -4, C.DEEP_TEAL);
  g.fillBox(-13, 17, -4, -13, 17, -4, C.SLATE_BLUE); // subtle upper sky glint
  g.fillBox(-11, 17, -4, -11, 17, -4, C.SLATE_BLUE);
  g.fillBox(-12, 15, -4, -12, 18, -4, C.DARK_PLUM); // vertical mullion
  g.fillBox(-13, 16, -4, -11, 16, -4, C.DARK_PLUM); // horizontal mullion
  // Full-height clean shutters flush on facade
  g.fillBox(-14, 15, -3, -14, 18, -3, C.SLATE_BLUE);
  g.fillBox(-10, 15, -3, -10, 18, -3, C.SLATE_BLUE);
  g.fillBox(-14, 14, -2, -10, 14, -2, C.WARM_CREAM);

  // Front (+Z) window 2: x in [-7, -5], crisp 4-pane mullions flush at z = -4
  g.clearBox(-7, 15, -3, -5, 18, -3);
  g.fillBox(-7, 15, -4, -5, 18, -4, C.DEEP_TEAL);
  g.fillBox(-7, 17, -4, -7, 17, -4, C.SLATE_BLUE);
  g.fillBox(-5, 17, -4, -5, 17, -4, C.SLATE_BLUE);
  g.fillBox(-6, 15, -4, -6, 18, -4, C.DARK_PLUM); // vertical mullion
  g.fillBox(-7, 16, -4, -5, 16, -4, C.DARK_PLUM); // horizontal mullion
  // Full-height clean shutters flush on facade
  g.fillBox(-8, 15, -3, -8, 18, -3, C.SLATE_BLUE);
  g.fillBox(-4, 15, -3, -4, 18, -3, C.SLATE_BLUE);
  g.fillBox(-8, 14, -2, -4, 14, -2, C.WARM_CREAM);

  // Right (+X) second-floor window: z in [-9, -6], y in [15, 18], crisp panes
  g.clearBox(-1, 15, -9, -1, 18, -6);
  g.fillBox(-2, 15, -9, -2, 18, -6, C.DEEP_TEAL);
  g.fillBox(-2, 16, -8, -2, 17, -7, C.WARM_AMBER);
  g.fillBox(-2, 17, -8, -2, 17, -7, C.GOLDEN_CREAM);
  g.fillBox(-2, 15, -7, -2, 18, -7, C.DARK_PLUM); // vertical mullion
  g.fillBox(-2, 16, -9, -2, 16, -6, C.DARK_PLUM); // horizontal mullion
  g.fillBox(-1, 15, -10, -1, 18, -10, C.SLATE_BLUE);
  g.fillBox(-1, 15, -5, -1, 18, -5, C.SLATE_BLUE);
  g.fillBox(0, 14, -10, 0, 14, -5, C.WARM_CREAM);

  // Second-floor top trim band
  g.fillBox(-15, 20, -12, -1, 20, -3, C.LIGHT_MIST);

  // ---- UPPER CORNICE & STEPPED TERRACOTTA ROOF (y = 21..25) ----
  // Overhanging golden-cream cornice crown (y = 21)
  g.fillBox(-16, 21, -13, 0, 21, -2, C.GOLDEN_CREAM);
  // Stepped roof tiers (clean 1-voxel MagicaVoxel roof terraces)
  // Tier 1 (y = 22): inset 1
  g.fillBox(-15, 22, -12, -2, 22, -3, C.TERRACOTTA);
  // Roof rib stripes along tier 1 for crafted architectural read
  for (let x = -15; x <= -2; x += 2) {
    g.fillBox(x, 22, -12, x, 22, -3, C.DARK_BRICK);
  }
  // Tier 2 (y = 23): inset 2
  g.fillBox(-14, 23, -11, -3, 23, -4, C.SUNSET_ORANGE);
  // Tier 3 (y = 24): inset 3
  g.fillBox(-12, 24, -10, -5, 24, -5, C.TERRACOTTA);
  // Tier 4 ridge cap (y = 25)
  g.fillBox(-11, 25, -9, -6, 25, -6, C.DARK_BRICK);

  // Brick chimney (iconic skyline silhouette!)
  g.fillBox(-10, 21, -8, -8, 26, -7, C.TERRACOTTA);
  g.fillBox(-10, 27, -8, -8, 27, -7, C.WARM_CREAM);
  g.fillBox(-11, 27, -9, -7, 27, -6, C.WARM_CREAM);
  g.set(-9, 28, -7, C.DARK_PLUM);
  g.set(-8, 28, -8, C.DARK_PLUM);

  // ---- D. SECONDARY LEFT NEIGHBOR BUILDING (Muted Cool Slate/Teal, x in [-24, -19]) ----
  // Occupies world x [-6.0, -4.5], z [-3.0, -0.5], height y = 1..16
  g.fillBox(-24, 1, -12, -19, 15, -3, C.SLATE_BLUE);
  // Muted teal ground floor band
  g.fillBox(-24, 1, -12, -19, 5, -3, C.TEAL);
  // Cool gray upper floor
  g.fillBox(-24, 6, -12, -19, 14, -3, C.COOL_GRAY);
  // Recessed windows
  g.clearBox(-23, 7, -3, -21, 11, -3);
  g.fillBox(-23, 7, -4, -21, 11, -4, C.DEEP_TEAL);
  g.fillBox(-24, 6, -2, -19, 6, -2, C.LIGHT_MIST); // muted teal/slate parapet ledge
  // Side awning (z = -2..-1)
  g.fillBox(-24, 6, -2, -19, 6, -1, C.DEEP_TEAL);
  // Roof cornice & stepped cap
  g.fillBox(-25, 15, -13, -18, 15, -2, C.LIGHT_MIST);
  g.fillBox(-23, 16, -11, -20, 16, -4, C.WARM_CREAM);
  g.fillBox(-22, 17, -10, -21, 17, -5, C.INDIGO_MID);

  // ---- E. CHUNKY 3-TONE VOXEL TREE (x ~ 4, z ~ -5) ----
  // Terracotta planter box at base on sidewalk
  g.fillBox(2, 1, -7, 6, 1, -3, C.TERRACOTTA);
  g.clearBox(3, 1, -6, 5, 1, -4);
  g.fillBox(3, 1, -6, 5, 1, -4, C.DARK_BRICK);
  // Chunky trunk with flared roots & warm/cool bark
  g.fillBox(3, 1, -6, 5, 5, -4, C.DARK_PLUM);
  g.fillBox(4, 1, -6, 5, 5, -4, C.DARK_BRICK);
  g.fillBox(3, 6, -6, 5, 8, -4, C.DARK_PLUM);
  g.fillBox(4, 6, -5, 4, 8, -4, C.DARK_BRICK);
  // Side branch forked into canopy
  g.fillBox(5, 8, -6, 6, 10, -5, C.DARK_PLUM);
  g.fillBox(2, 8, -5, 3, 10, -4, C.DARK_PLUM);

  // Sculpted 3-tone foliage clusters (clean distance-field voxel blobs, zero noise!)
  const puffs = [
    { cx: 4.3, cy: 12.6, cz: -5.1, r: 4.35 },
    { cx: 1.9, cy: 10.7, cz: -3.5, r: 2.75 },
    { cx: 6.8, cy: 14.2, cz: -6.1, r: 3.05 },
    { cx: 4.0, cy: 16.0, cz: -5.3, r: 2.65 },
    { cx: 5.5, cy: 11.2, cz: -7.3, r: 2.75 },
  ];
  for (let x = 0; x <= 10; x++) {
    for (let y = 8; y <= 20; y++) {
      for (let z = -10; z <= 0; z++) {
        let inside = false;
        for (const p of puffs) {
          const dx = (x - p.cx);
          const dy = (y - p.cy);
          const dz = (z - p.cz);
          if (dx * dx + dy * dy + dz * dz <= p.r * p.r) {
            inside = true;
            break;
          }
        }
        if (inside) {
          // Clean height + sun-direction 3-tone ramp (deep teal -> forest -> leaf -> sunlit lime)
          const hScore = y * 0.72 + (z * 0.22 + x * 0.16);
          let pal;
          if (hScore >= 11.4) pal = C.SUN_LIME;
          else if (hScore >= 9.2) pal = C.LEAF_GREEN;
          else if (hScore >= 7.3) pal = C.FOREST_GREEN;
          else pal = C.TEAL;
          g.fillIfEmpty(x, y, z, pal);
        }
      }
    }
  }

  // Small companion bush/planter on right corner (x = 8..10, z = 6..7)
  g.fillBox(8, 1, 6, 10, 1, 7, C.TERRACOTTA);
  g.fillBox(8, 2, 6, 10, 2, 7, C.FOREST_GREEN);
  g.fillBox(8, 3, 6, 9, 3, 6, C.LEAF_GREEN);
  g.set(10, 3, 7, C.SUN_LIME);
  g.set(8, 3, 7, C.CORAL_PINK);

  // ---- F. VINTAGE STREETLAMP (Pole at x=5, z=-1; Lantern overhanging at x=5, z=0, y=13..14) ----
  // Stepped cast-iron pedestal (y = 1..3)
  g.fillBox(4, 1, -2, 6, 1, 0, C.DARK_PLUM);
  g.fillBox(4, 2, -2, 6, 2, 0, C.DARK_BRICK);
  g.fillBox(5, 3, -1, 5, 3, -1, C.DARK_PLUM);
  // Slender pole (y = 4..12)
  g.fillBox(5, 4, -1, 5, 11, -1, C.INDIGO_DARK);
  g.fillBox(5, 8, -1, 5, 8, -1, C.INDIGO_MID);
  g.fillBox(5, 12, -1, 5, 12, -1, C.DARK_PLUM);
  // Decorative bracket arm reaching to lantern center (x=5, z=0)
  g.fillBox(5, 12, 0, 5, 12, 0, C.DARK_PLUM);
  g.fillBox(4, 12, -1, 6, 12, -1, C.DARK_PLUM);
  // Lantern base plinth & 4 corner cage posts around core at (5, 13..14, 0)
  g.fillBox(4, 12, -1, 6, 12, 1, C.DARK_BRICK);
  for (const [lx, lz] of [[4, -1], [6, -1], [4, 1], [6, 1]]) {
    g.fillBox(lx, 13, lz, lx, 14, lz, C.DARK_PLUM);
  }
  // Lantern roof hood & finial (y = 15..16)
  g.fillBox(4, 15, -1, 6, 15, 1, C.DARK_PLUM);
  g.set(5, 15, 0, C.DARK_BRICK);
  g.set(5, 16, 0, C.SUNSET_ORANGE);
  g.set(5, 17, 0, C.DARK_PLUM);

  // ---- G. RETRO VOXEL SCOOTER (Parked FAR LEFT past crosswalk on Main St. road: x=-18..-13, z=10..11 — 100% outside S4-S5 frustum!) ----
  // Wheels resting on road top y = 0
  // Rear wheel (x=-15..-14, z=10..11, y=0..2)
  g.fillBox(-15, 0, 10, -14, 2, 11, C.DARK_PLUM);
  g.set(-15, 1, 11, C.COOL_GRAY);
  g.set(-14, 1, 11, C.COOL_GRAY);
  // Front wheel (x=-18..-17, z=10..11, y=0..2)
  g.fillBox(-18, 0, 10, -17, 2, 11, C.DARK_PLUM);
  g.set(-18, 1, 11, C.COOL_GRAY);
  g.set(-17, 1, 11, C.COOL_GRAY);
  // Floorboard
  g.fillBox(-16, 0, 10, -16, 0, 11, C.WARM_CREAM);
  // Chunky rear orange/cream cowl body
  g.fillBox(-15, 1, 10, -13, 2, 11, C.SUNSET_ORANGE);
  g.fillBox(-15, 2, 10, -13, 2, 11, C.WARM_CREAM);
  g.fillBox(-13, 2, 10, -13, 3, 11, C.WARM_AMBER);
  // Dark seat
  g.fillBox(-15, 3, 10, -13, 3, 11, C.INDIGO_DARK);
  // Front leg shield & headlight cowl
  g.fillBox(-18, 2, 10, -17, 4, 11, C.WARM_CREAM);
  g.fillBox(-18, 2, 10, -18, 3, 11, C.SUNSET_ORANGE);
  g.fillBox(-18, 4, 10, -18, 4, 11, C.WARM_AMBER);
  g.set(-18, 4, 11, C.GOLDEN_CREAM); // headlight lens
  // Handlebars & rear mirror stalk
  g.fillBox(-18, 5, 9, -18, 5, 12, C.DARK_PLUM);
  g.set(-18, 6, 11, C.DARK_PLUM);
  g.set(-18, 7, 11, C.COOL_GRAY);

  // ---- H. CAFE TERRACE TABLE & STOOL (Proportional to cute 1.6u Cafe NPC, inside 9:16 safe zone) ----
  // Bistro table at x=-9..-7, z=-1..1 (top at y=3 = 0.75u -> NPC waist height)
  g.fillBox(-8, 1, 0, -8, 2, 0, C.DARK_PLUM);
  g.fillBox(-9, 3, -1, -7, 3, 1, C.WARM_CREAM);
  g.fillBox(-8, 3, 0, -8, 3, 0, C.LIGHT_MIST);
  // Tiny table flower vase
  g.set(-8, 4, 0, C.SUNSET_ORANGE);
  g.set(-8, 5, 0, C.CORAL_PINK);
  // Cafe stool at x=-6, z=0
  g.fillBox(-6, 1, 0, -6, 1, 0, C.DARK_BRICK);
  g.set(-6, 2, 0, C.SLATE_BLUE);

  return g;
}

// ============================================================================
// 2. ARTICULATED VOXEL R6 CHARACTER RIGS (7 bones each + rigidly held props!)
// ============================================================================
function makeBoneMesh(grid, matMatte, tracker, offset = [0, 0, 0]) {
  const geom = buildGreedyGeometry(grid, { scale: VS, tracker, offset });
  const mesh = new THREE.Mesh(geom, matMatte);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function makeEmissiveBoneMesh(grid, matEmissive, tracker, offset = [0, 0, 0], hdrBoost = 1.85) {
  // HDR boost on HDR emissive palette entries (radio LED uses 1.15x so deep-teal casing stays clean!)
  const hdrPal = PALETTE_LINEAR.map((rgb, id) =>
    HDR_EMISSIVE_IDS.has(id) ? [rgb[0] * hdrBoost, rgb[1] * hdrBoost, rgb[2] * hdrBoost] : rgb
  );
  const geom = buildGreedyGeometry(grid, { scale: VS, tracker, offset, paletteLinear: hdrPal });
  const mesh = new THREE.Mesh(geom, matEmissive);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

function buildFaceExpressionMeshes(tracker, matMatte) {
  // Flush sub-voxel decals sitting 0.015u proud of the head front plane (+Z at z_voxel = 3.0 -> local 0.375u)
  // Build 1-voxel-thick grid on z=0 then compress Z via mesh.scale.z = 0.06 (0.06 * 0.25 = 0.015u proud, ZERO snout blocks!)
  const decals = {};
  const buildFace = (fn) => {
    const grid = new VoxelGrid();
    fn(grid);
    const geom = buildGreedyGeometry(grid, { scale: VS, tracker, offset: [-2, 0, 0] });
    const m = new THREE.Mesh(geom, matMatte);
    m.scale.z = 0.06;
    m.position.z = 1.5 * VS + 0.004; // flush 0.015u proud of head +Z face
    m.castShadow = false;
    m.receiveShadow = false;
    return m;
  };

  // 1. NORMAL — crisp 1x2 dark eyes + clean neutral mouth (no protruding pink snout!)
  decals.normal = buildFace((f) => {
    f.fillBox(0, 1, 0, 0, 2, 0, C.DEEP_INDIGO);
    f.fillBox(3, 1, 0, 3, 2, 0, C.DEEP_INDIGO);
    f.fillBox(1, 0, 0, 2, 0, 0, C.DARK_BRICK);
  });

  // 2. SNEEZE — flat squint eyes + furrowed brows + flush coral cheek blush + tiny 'o' mouth
  decals.sneeze = buildFace((f) => {
    f.fillBox(0, 1, 0, 0, 1, 0, C.DEEP_INDIGO);
    f.fillBox(3, 1, 0, 3, 1, 0, C.DEEP_INDIGO);
    f.fillBox(1, 2, 0, 2, 2, 0, C.INDIGO_DARK);
    f.fillBox(0, 0, 0, 0, 1, 0, C.CORAL_PINK);
    f.fillBox(3, 0, 0, 3, 1, 0, C.CORAL_PINK);
    f.set(1, 0, 0, C.DARK_BRICK);
  });

  // 3. SHOCK — wide white eyes with dark pupils + open O mouth
  decals.shock = buildFace((f) => {
    f.fillBox(0, 1, 0, 0, 2, 0, C.WARM_CREAM);
    f.set(0, 1, 0, C.DEEP_INDIGO);
    f.fillBox(3, 1, 0, 3, 2, 0, C.WARM_CREAM);
    f.set(3, 1, 0, C.DEEP_INDIGO);
    f.fillBox(1, 0, 0, 2, 1, 0, C.DEEP_INDIGO);
    f.set(1, 0, 0, C.CORAL_PINK);
  });

  // 4. DEADPAN — half-lidded flat eyes + flat deadpan mouth
  decals.deadpan = buildFace((f) => {
    f.fillBox(0, 1, 0, 0, 1, 0, C.DEEP_INDIGO);
    f.fillBox(3, 1, 0, 3, 1, 0, C.DEEP_INDIGO);
    f.fillBox(0, 2, 0, 0, 2, 0, C.INDIGO_DARK);
    f.fillBox(3, 2, 0, 3, 2, 0, C.INDIGO_DARK);
    f.fillBox(1, 0, 0, 2, 0, 0, C.DARK_BRICK);
  });

  return decals;
}

function buildMiloRig(tracker, matMatte, matEmissive) {
  // Cute diorama proportions (~2/3 of storefront ground-floor door-to-eave):
  // Legs 2 voxels (0.50u) + Torso 2 voxels (0.50u) + Head 3 voxels (0.75u) = 7 voxels (1.75u)
  // + proud spiky hair crest 0.55 voxel (0.1375u) => total height ~1.89u (~68% of 2.75u ground floor!)
  const root = new THREE.Group();
  root.name = "MiloRoot";

  // --- TorsoPivot at hip height y = 2 voxels = 0.50u ---
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 2 * VS, 0);
  root.add(torsoPivot);

  // Torso: 4 x 2 x 2 voxels (indigo jacket + bright sunset-orange hoodie chest stripe)
  const torsoGrid = new VoxelGrid();
  torsoGrid.fillBox(0, 0, 0, 3, 0, 1, C.INDIGO_MID); // indigo lower jacket
  torsoGrid.fillBox(0, 1, 0, 3, 1, 1, C.SUNSET_ORANGE); // signature bright orange hoodie stripe!
  // Bright warm amber chest accent & golden collar
  torsoGrid.fillBox(1, 1, 1, 2, 1, 1, C.WARM_AMBER);
  torsoGrid.fillBox(1, 1, 0, 2, 1, 0, C.WARM_AMBER);
  torsoGrid.fillBox(0, 0, 1, 0, 0, 1, C.INDIGO_DARK);
  torsoGrid.fillBox(3, 0, 1, 3, 0, 1, C.INDIGO_DARK);
  const torsoMesh = makeBoneMesh(torsoGrid, matMatte, tracker, [-2, 0, -1]);
  torsoPivot.add(torsoMesh);

  // --- HeadPivot at top of torso (y = 2 voxels = 0.50u above torsoPivot => world 1.00u) ---
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 2 * VS, 0);
  torsoPivot.add(headPivot);

  // Head: 4 x 3 x 3 voxels (offset [-2, 0, -1.5] => y in [1.00, 1.75] above feet)
  const headGrid = new VoxelGrid();
  headGrid.fillBox(0, 0, 0, 3, 2, 2, C.GOLDEN_CREAM);
  // Indigo under-hair back & sideburns
  headGrid.fillBox(0, 1, 0, 3, 2, 0, C.INDIGO_MID);
  headGrid.fillBox(0, 2, 0, 0, 2, 1, C.INDIGO_MID);
  headGrid.fillBox(3, 2, 0, 3, 2, 1, C.INDIGO_MID);
  // Cyan-blue hair top cap & front fringe (matte C.HDR_CYAN, zero bloom)
  headGrid.fillBox(1, 2, 1, 2, 2, 1, C.HDR_CYAN);
  headGrid.fillBox(0, 2, 1, 0, 2, 2, C.HDR_CYAN);
  headGrid.fillBox(3, 2, 1, 3, 2, 2, C.HDR_CYAN);
  const headMesh = makeBoneMesh(headGrid, matMatte, tracker, [-2, 0, -1.5]);
  headPivot.add(headMesh);

  // Spiky cyan voxel hair crest (0.55 voxel tall so total height stays ~2/3 of ground floor!)
  const hairCrestGrid = new VoxelGrid();
  hairCrestGrid.fillBox(0, 0, 0, 3, 0, 1, C.HDR_CYAN);
  hairCrestGrid.set(1, 0, 2, C.HDR_CYAN); // front swoop spike
  hairCrestGrid.set(2, 0, 2, C.HDR_CYAN);
  hairCrestGrid.set(3, 0, 0, C.HDR_CYAN); // rear spike
  const hairCrestMesh = makeBoneMesh(hairCrestGrid, matMatte, tracker, [-2, 3, -1.5]);
  hairCrestMesh.scale.y = 0.55;
  headPivot.add(hairCrestMesh);

  // Swappable face expression decals
  const faces = buildFaceExpressionMeshes(tracker, matMatte);
  for (const key of Object.keys(faces)) {
    faces[key].visible = key === "normal";
    headPivot.add(faces[key]);
  }

  // --- Right ArmPivot (anatomical right at local x = -2.65 voxels = -0.6625) + propSocket ---
  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(-2.65 * VS, 1.35 * VS, 0);
  torsoPivot.add(rightArmPivot);

  // Arm: 1 x 2 x 1 voxels extending [-2, 0] below shoulder pivot (cute 0.50u arm)
  const armGridR = new VoxelGrid();
  armGridR.fillBox(0, 0, 0, 0, 0, 0, C.INDIGO_MID); // sleeve upper
  armGridR.fillBox(0, 1, 0, 0, 1, 0, C.SUNSET_ORANGE); // bright orange cuff/hand
  const rightArmMesh = makeBoneMesh(armGridR, matMatte, tracker, [-0.5, -2.0, -0.5]);
  rightArmPivot.add(rightArmMesh);

  // Rigidly parented propSocket in Milo's RightHand
  const miloPropSocket = new THREE.Group();
  miloPropSocket.name = "MiloPropSocket";
  miloPropSocket.position.set(0, -1.85 * VS, 0.45 * VS);
  rightArmPivot.add(miloPropSocket);

  // Chunky Voxel Radio / Boombox (2 x 2 x 2 voxels = 0.50u cube) — rich deep-teal/indigo casing for crisp contrast!
  const radioGrid = new VoxelGrid();
  radioGrid.fillBox(0, 0, 0, 1, 1, 1, C.DEEP_TEAL); // rich deep teal casing
  // Back & side trim in dark indigo
  radioGrid.fillBox(0, 0, 0, 1, 1, 0, C.INDIGO_DARK);
  radioGrid.fillBox(0, 0, 0, 0, 1, 0, C.INDIGO_DARK);
  // Front face +Z (z=1): rich teal bezel + sunset-orange speaker rings + dark corners
  radioGrid.fillBox(0, 0, 1, 1, 1, 1, C.TEAL);
  radioGrid.set(0, 0, 1, C.SUNSET_ORANGE);
  radioGrid.set(1, 0, 1, C.SUNSET_ORANGE);
  // Top carry handle arch & dark indigo bumper
  radioGrid.set(0, 2, 0, C.WARM_CREAM);
  radioGrid.set(1, 2, 0, C.SLATE_BLUE);
  radioGrid.fillBox(0, 0, 0, 1, 0, 0, C.INDIGO_DARK);
  const radioMesh = makeBoneMesh(radioGrid, matMatte, tracker, [-1.0, -1.0, -1.0]);
  miloPropSocket.add(radioMesh);

  // Radio HDR Cyan LED Equalizer Bar (1.15x — crisp cyan accent, zero hot white-cyan bloom over deep-teal casing!)
  const radioLedGrid = new VoxelGrid();
  radioLedGrid.fillBox(0, 1, 2, 1, 1, 2, C.HDR_CYAN);
  const radioLedMesh = makeEmissiveBoneMesh(radioLedGrid, matEmissive, tracker, [-1.0, -1.0, -1.0], 1.15);
  miloPropSocket.add(radioLedMesh);

  // --- Left ArmPivot (anatomical left at local x = +2.65 voxels = +0.6625) ---
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(2.65 * VS, 1.35 * VS, 0);
  torsoPivot.add(leftArmPivot);

  const armGridL = new VoxelGrid();
  armGridL.fillBox(0, 0, 0, 0, 0, 0, C.INDIGO_MID);
  armGridL.fillBox(0, 1, 0, 0, 1, 0, C.SUNSET_ORANGE);
  const leftArmMesh = makeBoneMesh(armGridL, matMatte, tracker, [-0.5, -2.0, -0.5]);
  leftArmPivot.add(leftArmMesh);

  // --- Right & Left LegPivots at hip height y = 2 voxels (0.50u) ---
  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(-1.05 * VS, 2 * VS, 0);
  root.add(rightLegPivot);

  // Leg: 2 x 2 x 2 voxels (grid y=0..1 mapped to local y=-2..0 => feet bottom EXACTLY at y=0.0!)
  const rightLegGrid = new VoxelGrid();
  rightLegGrid.fillBox(0, 0, 0, 1, 0, 1, C.WARM_CREAM); // cream sneakers
  rightLegGrid.fillBox(0, 0, 1, 1, 0, 1, C.SUNSET_ORANGE); // orange sneaker toe
  rightLegGrid.fillBox(0, 1, 0, 1, 1, 1, C.INDIGO_MID); // indigo pants
  rightLegGrid.fillBox(0, 1, 0, 0, 1, 1, C.INDIGO_DARK);
  const rightLegMesh = makeBoneMesh(rightLegGrid, matMatte, tracker, [-1.0, -2.0, -1.0]);
  rightLegPivot.add(rightLegMesh);

  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(1.05 * VS, 2 * VS, 0);
  root.add(leftLegPivot);

  const leftLegGrid = new VoxelGrid();
  leftLegGrid.fillBox(0, 0, 0, 1, 0, 1, C.WARM_CREAM);
  leftLegGrid.fillBox(0, 0, 1, 1, 0, 1, C.SUNSET_ORANGE);
  leftLegGrid.fillBox(0, 1, 0, 1, 1, 1, C.INDIGO_MID);
  leftLegGrid.fillBox(1, 1, 0, 1, 1, 1, C.INDIGO_DARK);
  const leftLegMesh = makeBoneMesh(leftLegGrid, matMatte, tracker, [-1.0, -2.0, -1.0]);
  leftLegPivot.add(leftLegMesh);

  return {
    root,
    torsoPivot,
    headPivot,
    rightArmPivot,
    leftArmPivot,
    rightLegPivot,
    leftLegPivot,
    miloPropSocket,
    faces,
    radioLedMesh,
  };
}

function buildCafeNpcRig(tracker, matMatte) {
  // Cute muted Cafe NPC (~1.58u tall with 0.90 rig scale = ~57% of storefront door-to-eave height!)
  // 7-bone R6 rig, muted cool palette (Rule #284: lower chroma, zero HDR/neon!)
  const root = new THREE.Group();
  root.name = "CafeNpcRoot";

  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 2 * VS, 0);
  root.add(torsoPivot);

  // Torso: 3 x 2 x 2 voxels (muted cool gray shirt + muted teal cafe apron)
  const torsoGrid = new VoxelGrid();
  torsoGrid.fillBox(0, 0, 0, 2, 1, 1, C.COOL_GRAY);
  torsoGrid.fillBox(0, 0, 1, 2, 1, 1, C.TEAL); // front apron
  torsoGrid.fillBox(0, 0, 0, 2, 0, 0, C.TEAL); // back apron wrap
  torsoGrid.set(1, 0, 1, C.DEEP_TEAL); // apron pocket
  const torsoMesh = makeBoneMesh(torsoGrid, matMatte, tracker, [-1.5, 0, -1.0]);
  torsoPivot.add(torsoMesh);

  // HeadPivot at top of torso
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 2 * VS, 0);
  torsoPivot.add(headPivot);

  // Head: 3 x 3 x 3 voxels (muted amber skin, smooth dark hair cap, subtle glasses)
  const headGrid = new VoxelGrid();
  headGrid.fillBox(0, 0, 0, 2, 2, 2, C.WARM_AMBER);
  // Smooth dark hair cap
  headGrid.fillBox(0, 2, 0, 2, 2, 2, C.INDIGO_DARK);
  headGrid.fillBox(0, 1, 0, 2, 1, 0, C.INDIGO_DARK);
  headGrid.set(0, 1, 1, C.INDIGO_DARK);
  headGrid.set(2, 1, 1, C.INDIGO_DARK);
  // Calm face + dark glasses frame on front z = 2
  headGrid.set(0, 1, 2, C.DEEP_INDIGO);
  headGrid.set(1, 1, 2, C.DEEP_INDIGO);
  headGrid.set(2, 1, 2, C.DEEP_INDIGO);
  headGrid.set(1, 0, 2, C.DARK_BRICK);
  const headMesh = makeBoneMesh(headGrid, matMatte, tracker, [-1.5, 0, -1.5]);
  headPivot.add(headMesh);

  // Right ArmPivot + rigidly held Voxel Coffee Cup!
  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(-2.2 * VS, 1.5 * VS, 0);
  torsoPivot.add(rightArmPivot);

  // Arm: 1 x 3 x 1 voxels mapped to local y = -3..0 (NO double offset!)
  const armGridR = new VoxelGrid();
  armGridR.fillBox(0, 0, 0, 0, 1, 0, C.COOL_GRAY); // sleeve
  armGridR.fillBox(0, 2, 0, 0, 2, 0, C.WARM_AMBER); // hand
  const rightArmMesh = makeBoneMesh(armGridR, matMatte, tracker, [-0.5, -3, -0.5]);
  rightArmPivot.add(rightArmMesh);

  const npcPropSocket = new THREE.Group();
  npcPropSocket.position.set(0, -2.6 * VS, 0.40 * VS);
  rightArmPivot.add(npcPropSocket);

  // Voxel Coffee Cup (2 x 2 x 2 voxels) rigidly gripped in RightHand
  const cupGrid = new VoxelGrid();
  cupGrid.fillBox(0, 0, 0, 1, 0, 1, C.WARM_CREAM);
  cupGrid.set(1, 0, 1, C.SUNSET_ORANGE); // warm sleeve stripe
  cupGrid.fillBox(0, 1, 0, 1, 1, 1, C.DARK_PLUM); // coffee top
  cupGrid.set(0, 1, 0, C.DARK_BRICK); // crema highlight
  cupGrid.set(2, 0, 0, C.WARM_CREAM); // handle
  cupGrid.set(2, 1, 0, C.WARM_CREAM);
  const cupMesh = makeBoneMesh(cupGrid, matMatte, tracker, [-1.0, -1.0, -1.0]);
  npcPropSocket.add(cupMesh);

  // Left ArmPivot
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(2.2 * VS, 1.5 * VS, 0);
  torsoPivot.add(leftArmPivot);

  const armGridL = new VoxelGrid();
  armGridL.fillBox(0, 0, 0, 0, 1, 0, C.COOL_GRAY);
  armGridL.fillBox(0, 2, 0, 0, 2, 0, C.WARM_AMBER);
  const leftArmMesh = makeBoneMesh(armGridL, matMatte, tracker, [-0.5, -3, -0.5]);
  leftArmPivot.add(leftArmMesh);

  // Legs: 1 x 2 x 1 voxels mapped to local y = -2..0 (feet bottom at y = 0.0 exact!)
  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(-0.9 * VS, 2 * VS, 0);
  root.add(rightLegPivot);
  const legGridR = new VoxelGrid();
  legGridR.fillBox(0, 0, 0, 0, 0, 0, C.DEEP_INDIGO);
  legGridR.fillBox(0, 1, 0, 0, 1, 0, C.INDIGO_DARK);
  const rightLegMesh = makeBoneMesh(legGridR, matMatte, tracker, [-0.5, -2.0, -0.5]);
  rightLegPivot.add(rightLegMesh);

  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(0.9 * VS, 2 * VS, 0);
  root.add(leftLegPivot);
  const legGridL = new VoxelGrid();
  legGridL.fillBox(0, 0, 0, 0, 0, 0, C.DEEP_INDIGO);
  legGridL.fillBox(0, 1, 0, 0, 1, 0, C.INDIGO_DARK);
  const leftLegMesh = makeBoneMesh(legGridL, matMatte, tracker, [-0.5, -2.0, -0.5]);
  leftLegPivot.add(leftLegMesh);

  root.scale.setScalar(0.90);
  return {
    root,
    torsoPivot,
    headPivot,
    rightArmPivot,
    leftArmPivot,
    rightLegPivot,
    leftLegPivot,
    npcPropSocket,
  };
}

// ============================================================================
// 3. MAIN EXPERIMENT CONTROLLER
// ============================================================================
export class VoxelSneezeExperiment {
  constructor({ canvas, width = 1080, height = 1920, aspectMode = "9:16" }) {
    this.canvas = canvas;
    this.width = width;
    this.height = height;
    this.aspectMode = aspectMode;
    this.overlaysEnabled = true;
    this.useOrbit = false;
    this.freezeCamera = false;

    // Overlay canvas for crisp S5 caption (created automatically if absent)
    this.overlayCanvas = document.createElement("canvas");
    this.overlayCtx = this.overlayCanvas.getContext("2d");

    // Renderer
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "high-performance",
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    // Scene & Camera
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#1a2444");

    this.camera = new THREE.PerspectiveCamera(32, width / height, 0.25, 220);
    this.camera.position.set(16.5, 15.2, 21.5);
    this.lastLook = new THREE.Vector3(-1.4, 3.2, 0.45);
    this.camera.lookAt(this.lastLook);

    // OrbitControls (disabled by default; toggled in interactive viewer)
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.target.copy(this.lastLook);
    this.controls.enabled = false;

    // Palette & materials
    this.tracker = new PaletteTracker();
    this.matMatte = createVoxelMatteMaterial({
      aoShadowTint: new THREE.Vector3(0.56, 0.69, 1.14),
      bevelWidth: 0.056,
      bevelStrength: 0.28,
      voxelSeam: 0.06,
      rimStrength: 0.22,
      roughness: 0.84,
      metalness: 0.02,
    });
    this.matEmissive = createVoxelEmissiveMaterial();

    this._buildLighting();
    this._buildSky();
    this._buildStaticDiorama();
    this._buildCharacters();
    this._buildDynamicInstances();
    this._buildPostProcessing();

    // Palette audit (throws if > 24 colors or invalid id!)
    this.paletteAudit = this.tracker.audit();
    // Strict geometry & proportion assertions (VOX1-002)
    this.geometryAudit = this.validateAllSceneGeometries();

    // Expose deterministic render API
    this.setAspectMode(aspectMode);
    this.renderFrame(0);
    this.proportionAudit = this.measureCharacterProportions();
  }

  _buildLighting() {
    // 1. Warm golden-dusk key sun with tight 2048^2 shadow frustum
    this.sunLight = new THREE.DirectionalLight(0xffefd0, 2.35);
    this.sunLight.position.set(14, 22, 10);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 62;
    const S = 11.5;
    this.sunLight.shadow.camera.left = -S;
    this.sunLight.shadow.camera.right = S;
    this.sunLight.shadow.camera.top = S;
    this.sunLight.shadow.camera.bottom = -S;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.sunLight.target.position.set(-1.0, 1.5, 0.5);
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // 2. Cool indigo twilight sky / deep plum bounce fill
    this.hemiLight = new THREE.HemisphereLight(0x7da8e8, 0x2b2438, 1.05);
    this.scene.add(this.hemiLight);

    // 3. Subtle cool cyan back rim light for silhouette separation
    this.rimLight = new THREE.DirectionalLight(0x6bdcff, 0.46);
    this.rimLight.position.set(-10, 8, -12);
    this.scene.add(this.rimLight);

    // 4. Dynamic streetlamp PointLight (shifts warm amber <-> electric cyan in S3!)
    this.lampLight = new THREE.PointLight(0xffda88, 3.2, 9.5, 1.8);
    this.lampLight.position.set(5.5 * VS, 3.65, 0.5 * VS);
    this.scene.add(this.lampLight);
  }

  _buildSky() {
    this.skyDome = createDuskSkyDome();
    this.scene.add(this.skyDome);
  }

  _buildStaticDiorama() {
    // 1 single greedy-meshed static town mesh (1 draw call!)
    this.townGrid = buildTownDioramaGrid();
    this.townGeom = buildGreedyGeometry(this.townGrid, {
      scale: VS,
      tracker: this.tracker,
      paletteLinear: PALETTE_LINEAR,
    });
    this.townMesh = new THREE.Mesh(this.townGeom, this.matMatte);
    this.townMesh.castShadow = true;
    this.townMesh.receiveShadow = true;
    this.townMesh.name = "TownStaticDiorama";
    this.scene.add(this.townMesh);
  }

  _buildCharacters() {
    // Milo (Hero) — starts on Hero Start Tile (-1, 2) voxel = (-0.25, 0.25, 0.50) world
    this.milo = buildMiloRig(this.tracker, this.matMatte, this.matEmissive);
    this.scene.add(this.milo.root);

    // Cafe NPC (Background Extra, muted cool gray + teal apron, ~57% of door-to-eave) near cafe terrace
    this.cafeNpc = buildCafeNpcRig(this.tracker, this.matMatte);
    this.cafeNpc.root.position.set(-6.85 * VS, 1 * VS, 1.85 * VS);
    this.cafeNpc.root.rotation.y = 0.68; // faces toward Milo / camera 3/4
    this.scene.add(this.cafeNpc.root);
  }

  _buildDynamicInstances() {
    // ------------------------------------------------------------
    // A. MATTE DYNAMIC INSTANCED POOL (1 draw call):
    //    0..21:   22 detachable sidewalk tiles
    //    22..111: 90 matte bright spark/dust cubes
    //    112..117: 6 frozen anticipation dust motes
    //    118..125: 8 S4 impact dust puffs
    //    Total = 126 instances
    // ------------------------------------------------------------
    this.tileCount = TILE_COORDS.length; // 22
    this.matteSparkCount = 90;
    this.antMoteCount = 6;
    this.impactPuffCount = 8;
    this.matteDynTotal = this.tileCount + this.matteSparkCount + this.antMoteCount + this.impactPuffCount;

    const unitBoxMatte = createBevelBoxGeometry(1, 1, 1);
    this.matteDynMesh = new THREE.InstancedMesh(unitBoxMatte, this.matMatte, this.matteDynTotal);
    this.matteDynMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.matteDynMesh.castShadow = true;
    this.matteDynMesh.receiveShadow = true;
    this.matteDynMesh.frustumCulled = false;
    this.matteDynMesh.name = "MatteDynamicInstances";

    // Register palette colors for matte instances and pre-fill tile colors
    const tmpColor = new THREE.Color();
    const setInstancePal = (idx, palId) => {
      this.tracker.trackMatte(palId);
      const rgb = PALETTE_LINEAR[palId];
      tmpColor.setRGB(rgb[0], rgb[1], rgb[2]);
      this.matteDynMesh.setColorAt(idx, tmpColor);
    };

    for (let i = 0; i < this.tileCount; i++) {
      setInstancePal(i, TILE_COORDS[i].pal);
    }

    // Precompute deterministic spark trajectories (90 matte + 30 HDR cyan = 120 sparks total!)
    const rng = mulberry32(20261228);
    this.matteSparks = [];
    const matteSparkPals = [C.WARM_CREAM, C.GOLDEN_CREAM, C.SUN_LIME, C.SUNSET_ORANGE, C.COOL_GRAY, C.LIGHT_MIST];
    for (let i = 0; i < this.matteSparkCount; i++) {
      const ang = rng() * Math.PI * 2;
      const speed = 0.85 + rng() * 2.4;
      const up = 1.25 + rng() * 2.8;
      const pal = matteSparkPals[i % matteSparkPals.length];
      setInstancePal(this.tileCount + i, pal);
      this.matteSparks.push({
        idx: this.tileCount + i,
        vx: Math.cos(ang) * speed,
        vy: up,
        vz: Math.sin(ang) * speed,
        delay: rng() * 7,
        life: 36 + rng() * 13,
        size: 0.07 + rng() * 0.07,
        rx: rng() * Math.PI * 2,
        ry: rng() * Math.PI * 2,
        sx: (rng() - 0.5) * 12,
        sy: (rng() - 0.5) * 12,
      });
    }

    // 6 Frozen anticipation dust motes (S2)
    this.antMotes = [];
    const moteOffsets = [
      [-0.28, 0.68, 0.42],
      [0.27, 0.84, 0.38],
      [-0.10, 1.08, 0.30],
      [0.35, 0.56, 0.20],
      [-0.36, 0.48, 0.25],
      [0.06, 1.24, 0.44],
    ];
    for (let i = 0; i < this.antMoteCount; i++) {
      const idx = this.tileCount + this.matteSparkCount + i;
      setInstancePal(idx, i % 2 === 0 ? C.WARM_CREAM : C.LIGHT_MIST);
      this.antMotes.push({
        idx,
        off: moteOffsets[i],
        phase: i * 1.1,
      });
    }

    // 8 S4 impact dust puff cubes
    this.impactPuffs = [];
    for (let i = 0; i < this.impactPuffCount; i++) {
      const idx = this.tileCount + this.matteSparkCount + this.antMoteCount + i;
      const ang = (i / this.impactPuffCount) * Math.PI * 2 + 0.3;
      const spd = 0.90 + (i % 3) * 0.28;
      setInstancePal(idx, i % 2 === 0 ? C.WARM_CREAM : i % 3 === 0 ? C.COOL_GRAY : C.LIGHT_MIST);
      this.impactPuffs.push({
        idx,
        vx: Math.cos(ang) * spd,
        vy: 0.62 + (i % 2) * 0.25,
        vz: Math.sin(ang) * spd,
        size: 0.12 + (i % 3) * 0.028,
      });
    }
    if (this.matteDynMesh.instanceColor) this.matteDynMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.matteDynMesh);

    // ------------------------------------------------------------
    // B. HDR EMISSIVE DYNAMIC INSTANCED POOL (1 draw call):
    //    0..3:     streetlamp HDR core cubes (4 clustered blocks for rich voxel lantern!)
    //    4..5:     2 warm glowing cafe pendant lights inside recessed window bay
    //    6..29:    24 glowing cyan energy curb grid bars/nodes (revealed in S3)
    //    30..77:   48 HDR cyan shockwave ring voxels (32 outer + 16 inner echo)
    //    78..107:  30 HDR cyan spark cubes (combined w/ 90 matte = 120 spark cubes!)
    //    108..109: 2 stray floating cyan embers (S5 hold)
    //    Total = 110 instances -> 1 draw call!
    // ------------------------------------------------------------
    this.curbGridStart = 6;
    this.curbGridCount = 24;
    this.shockwaveStart = 30;
    this.shockwaveOuter = 32;
    this.shockwaveInner = 16;
    this.shockwaveCount = 48;
    this.cyanSparkStart = 78;
    this.cyanSparkCount = 30;
    this.emissiveDynTotal = 4 + 2 + this.curbGridCount + this.shockwaveCount + this.cyanSparkCount + 2;

    const unitBoxEmi = createEmissiveBoxGeometry(1, 1, 1);
    this.emissiveDynMesh = new THREE.InstancedMesh(unitBoxEmi, this.matEmissive, this.emissiveDynTotal);
    this.emissiveDynMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.emissiveDynMesh.castShadow = false;
    this.emissiveDynMesh.receiveShadow = false;
    this.emissiveDynMesh.frustumCulled = false;
    this.emissiveDynMesh.name = "EmissiveDynamicInstances";

    // Pre-initialize all emissive instance colors (1.75x-1.95x HDR: crosses bloom 1.05 without white clipping!)
    const initWarm = new THREE.Color().setRGB(
      PALETTE_LINEAR[C.HDR_WARM][0] * 1.95,
      PALETTE_LINEAR[C.HDR_WARM][1] * 1.95,
      PALETTE_LINEAR[C.HDR_WARM][2] * 1.95
    );
    const initCyan = new THREE.Color().setRGB(
      PALETTE_LINEAR[C.HDR_CYAN][0] * 1.78,
      PALETTE_LINEAR[C.HDR_CYAN][1] * 1.78,
      PALETTE_LINEAR[C.HDR_CYAN][2] * 1.78
    );
    for (let i = 0; i < this.emissiveDynTotal; i++) {
      this.emissiveDynMesh.setColorAt(i, i < 6 ? initWarm : initCyan);
    }
    if (this.emissiveDynMesh.instanceColor) this.emissiveDynMesh.instanceColor.needsUpdate = true;

    // 30 HDR cyan sparks (total spark cubes = 90 + 30 = 120!)
    const rng2 = mulberry32(7771337);
    this.cyanSparks = [];
    for (let i = 0; i < this.cyanSparkCount; i++) {
      this.tracker.trackEmissive(C.HDR_CYAN);
      const ang = (i / this.cyanSparkCount) * Math.PI * 2 + (rng2() - 0.5) * 0.25;
      const speed = 1.05 + rng2() * 2.35;
      const up = 1.45 + rng2() * 2.85;
      this.cyanSparks.push({
        idx: this.cyanSparkStart + i,
        vx: Math.cos(ang) * speed,
        vy: up,
        vz: Math.sin(ang) * speed,
        delay: rng2() * 8,
        life: 34 + rng2() * 12,
        size: 0.08 + rng2() * 0.07,
        rx: rng2() * Math.PI * 2,
        ry: rng2() * Math.PI * 2,
        sx: (rng2() - 0.5) * 15,
        sy: (rng2() - 0.5) * 15,
      });
    }
    // Track static-layer HDR emissives (lamp warm + cyan, cafe pendants, curb grid, shockwave, embers)
    this.tracker.trackEmissive(C.HDR_WARM);
    this.tracker.trackEmissive(C.HDR_CYAN);

    this.scene.add(this.emissiveDynMesh);

    // Pre-allocate scratch objects
    this._m4 = new THREE.Matrix4();
    this._pos = new THREE.Vector3();
    this._quat = new THREE.Quaternion();
    this._eul = new THREE.Euler();
    this._scl = new THREE.Vector3();
    this._col = new THREE.Color();
    this._cCyan = new THREE.Color();
    this._cWarm = new THREE.Color();
  }

  _buildPostProcessing() {
    this.composer = new EffectComposer(this.renderer);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);

    // High threshold (>= 1.05) so ONLY HDR emissive voxels bloom softly — zero white washout!
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(this.width, this.height),
      0.55, // strength
      0.38, // radius
      1.05  // threshold (>= 1.05 per spec)
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
  }

  setAspectMode(mode) {
    this.aspectMode = mode;
    if (mode === "16:9") {
      this.setSize(1920, 1080);
    } else {
      this.setSize(1080, 1920);
    }
  }

  setSize(w, h) {
    this.width = w;
    this.height = h;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();

    // Match overlay canvas
    this.overlayCanvas.width = w;
    this.overlayCanvas.height = h;
  }

  // Pure deterministic tile lift height (in voxel units) at frame f (0..194)
  _getTileLiftVoxels(tile, f) {
    const isHeroStart = tile.id === HERO_START_TILE_IDX;
    const isHeroHop = tile.id === HERO_HOP_TILE_IDX;
    // Flank tiles highlighted in S4 low-angle 3-frozen-block beat
    const isFlankRight = tile.x0 === 2 && tile.z0 === 1;
    const isFlankFront = tile.x0 === 0 && tile.z0 === 3;
    const heroDist = Math.hypot(tile.cx - (-1), tile.cz - 2);
    const fStart = 73 + heroDist * 0.85 + tile.iz * 0.45;

    if (f <= fStart) return 0;

    const rel = easeOutCubic((f - fStart) / 12);

    let peak;
    if (isHeroHop) {
      peak = 4.15;
    } else if (isHeroStart) {
      peak = 2.75;
    } else if (isFlankRight || isFlankFront) {
      peak = 3.15;
    } else {
      peak = 2.35 + 1.55 / (1 + heroDist * 0.22);
    }

    // Staggered sine levitation wave during S3
    const waveSin = Math.sin((f - 73) * 0.175 - tile.ix * 0.55 - tile.iz * 0.42);
    let lift;
    if (isHeroHop || isFlankRight || isFlankFront) {
      // Keep 3 hero blocks clearly frozen around Milo during S4 f127..133
      lift = rel * (peak * 0.93 + 0.07 * peak * waveSin);
    } else {
      lift = rel * (peak * 0.84 + 0.16 * peak * waveSin);
    }

    // S4 gravity snap-back: accelerating drop f134 -> f139 (slams flush at f139!)
    if (f >= 134) {
      const dropT = clamp01((f - 134) / 5.0);
      lift *= 1.0 - easeInQuad(dropT);
      if (f === 139 || f === 140) lift = 0.0;
    }
    return Math.max(0, lift);
  }

  _getTileLiftForId(tileId, f) {
    const tile = TILE_COORDS[tileId];
    return tile ? this._getTileLiftVoxels(tile, f) * VS : 0;
  }

  // Draw crisp S5 lower-third caption on overlay canvas (inside 9:16 safe zone!)
  _drawOverlay(f) {
    const ctx = this.overlayCtx;
    const w = this.width;
    const h = this.height;
    ctx.clearRect(0, 0, w, h);

    if (!this.overlaysEnabled) return;
    if (f < 161) return;

    // Pop-in from f161..f168, clean hold to f194
    const pop = clamp01((f - 161) / 7);
    const alpha = clamp01(pop * 1.4);
    const scale = f < 168 ? lerp(1.14, 1.0, easeOutBack(pop)) : 1.0;

    ctx.save();
    ctx.globalAlpha = alpha;

    const isPortrait = h > w;
    // In 9:16 (1080x1920): safe zone x=120..888, y=288..1248 -> caption center at y=1138 (safely inside 1248!)
    const cx = w * 0.5;
    const cy = isPortrait ? 1144 : Math.round(h * 0.865);

    const pillW = isPortrait ? 700 : 1080;
    const pillH = isPortrait ? 142 : 114;
    const rad = 22;

    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    // Drop shadow
    ctx.shadowColor = "rgba(8, 10, 22, 0.65)";
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 10;
    ctx.fillStyle = "rgba(18, 19, 34, 0.93)";
    this._roundRect(ctx, -pillW / 2, -pillH / 2, pillW, pillH, rad);
    ctx.fill();

    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    // Crisp indigo-slate inner border
    ctx.strokeStyle = "#3f4c6e";
    ctx.lineWidth = 4;
    this._roundRect(ctx, -pillW / 2 + 3, -pillH / 2 + 3, pillW - 6, pillH - 6, rad - 3);
    ctx.stroke();

    // Subtle top accent bar (electric cyan -> warm amber highlight)
    ctx.fillStyle = "#38e4f0";
    this._roundRect(ctx, -pillW / 2 + 26, -pillH / 2 - 5, 110, 7, 3);
    ctx.fill();
    ctx.fillStyle = "#f7cf7d";
    this._roundRect(ctx, -pillW / 2 + 144, -pillH / 2 - 5, 74, 7, 3);
    ctx.fill();

    // Bold crisp ASCII typography (zero tofu!)
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const mainFontSize = isPortrait ? 35 : 38;
    ctx.font = `800 ${mainFontSize}px "Avenir Next", "Helvetica Neue", Arial, sans-serif`;
    ctx.fillStyle = "#f4efe4";

    if (isPortrait) {
      ctx.fillText("IN THIS TOWN,", 0, -28);
      // Second line with warm golden highlight on NEVER SNEEZE
      const line2a = "NEVER SNEEZE ";
      const line2b = "ON MAIN ST.";
      const wA = ctx.measureText(line2a).width;
      const wB = ctx.measureText(line2b).width;
      const startX = -(wA + wB) / 2;
      ctx.textAlign = "left";
      ctx.fillStyle = "#f7cf7d";
      ctx.fillText(line2a, startX, 20);
      ctx.fillStyle = "#f4efe4";
      ctx.fillText(line2b, startX + wA, 20);
    } else {
      const t1 = "IN THIS TOWN, ";
      const t2 = "NEVER SNEEZE ";
      const t3 = "ON MAIN ST.";
      const w1 = ctx.measureText(t1).width;
      const w2 = ctx.measureText(t2).width;
      const w3 = ctx.measureText(t3).width;
      const startX = -(w1 + w2 + w3) / 2;
      ctx.textAlign = "left";
      ctx.fillStyle = "#f4efe4";
      ctx.fillText(t1, startX, 0);
      ctx.fillStyle = "#f7cf7d";
      ctx.fillText(t2, startX + w1, 0);
      ctx.fillStyle = "#f4efe4";
      ctx.fillText(t3, startX + w1 + w2, 0);
    }
    ctx.restore();
  }

  _roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  // ============================================================================
  // DETERMINISTIC 195-FRAME CHOREOGRAPHY (frame in 0..194)
  // ============================================================================
  renderFrame(frame) {
    const f = Math.max(0, Math.min(TOTAL_FRAMES - 1, Math.round(frame)));
    this.currentFrame = f;
    const t = f / FPS;

    // 1. HERO MILO CHOREOGRAPHY
    this._animateMilo(f, t);

    // 2. CAFE NPC CHOREOGRAPHY
    this._animateCafeNpc(f, t);

    // 3. CAMERA CHOREOGRAPHY (S1-S3 diorama FOV 32 -> S4-S5 low-angle FOV 44)
    this._animateCamera(f, t);

    // 4. 22 LEVITATING TILES + CYAN CURB GRID + SHOCKWAVE + 120 SPARKS + MOTES + DUST + LAMP
    this._animateDynamicWorld(f, t);

    // 5. OVERLAY CAPTION
    this._drawOverlay(f);

    // 6. RENDER WORLD (plus overlay canvas drawn onto main canvas if compositing during browser play)
    this.composer.render();

    // Only composite overlay into the GL canvas directly if needed? No: in interactive mode,
    // composite via overlay canvas in DOM OR draw onto GL canvas before readback!
    // For deterministic readback (canvas.toDataURL), composite overlay right onto the WebGL canvas!
    if (this.overlaysEnabled && f >= 161) {
      const glCtx = this.renderer.getContext();
      // Safe approach: draw onto overlay DOM canvas in viewer AND blit to 2d? WebGL context cannot get 2D context.
      // Instead, create a small helper: in viewer we overlay a DOM canvas; for canvas.toDataURL capture we
      // draw the overlay onto the GL canvas via a tiny 2D copy-readback or composite in Viewer.
      // Even cleaner: use drawImage from overlayCanvas onto a scratch 2D canvas when capturing!
      void glCtx;
    }
  }

  // Composite GL canvas + S5 overlay canvas into one PNG/JPEG data URL (deterministic!)
  captureComposite(mime = "image/png", quality = 0.95) {
    const out = this._compCanvas || (this._compCanvas = document.createElement("canvas"));
    if (out.width !== this.width || out.height !== this.height) {
      out.width = this.width;
      out.height = this.height;
    }
    const ctx = out.getContext("2d");
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.drawImage(this.canvas, 0, 0, this.width, this.height);
    if (this.overlaysEnabled) {
      ctx.drawImage(this.overlayCanvas, 0, 0, this.width, this.height);
    }
    return out.toDataURL(mime, quality);
  }

  _animateMilo(f, t) {
    const m = this.milo;
    // Hero Tile positions in world coords
    const startTile = TILE_COORDS[HERO_START_TILE_IDX];
    const hopTile = TILE_COORDS[HERO_HOP_TILE_IDX];

    // Voxel (-3, 2) is Tile 0 center? Let's walk from (-3, 2) onto Start Tile (-1, 2) in 2 crisp 6f R6 steps!
    const xStartVo = -3.0 * VS;
    const xMidVo = startTile.cx * VS; // -0.25
    const xHopVo = hopTile.cx * VS;   // +0.25
    const zMainVo = startTile.cz * VS; // 0.50
    const sidewalkTopY = 1.0 * VS;    // 0.25

    // --- S1 (f0..54): 2 snappy crisp R6 bounce steps ---
    let px = xStartVo;
    let pz = zMainVo;
    let py = sidewalkTopY;
    let yaw = 0.82; // facing +X/+Z toward camera 3/4
    let torsoX = 0;
    let torsoY = 0;
    let torsoZ = 0;
    let headX = 0;
    let headY = 0;
    let headZ = 0;
    let rArmX = -0.28; // holding radio comfortably out/forward
    let rArmZ = 0.16;
    let lArmX = 0.08;
    let lArmZ = -0.10;
    let rLegX = 0;
    let lLegX = 0;
    let radioSpinZ = 0;
    let radioSpinY = 0;
    let faceKey = "normal";

    // S1 walk: Step 1 f4..18, Step 2 f20..34, settle f35..54
    let stepProgress = 0; // 0 -> settled on start tile
    let legSwing = 0;
    let bounceY = 0;

    if (f < 35) {
      // Two crisp 7-frame R6 steps (f4..18 and f20..34)
      if (f >= 4 && f < 19) {
        const u = (f - 4) / 14;
        stepProgress = easeInOutQuad(u);
        const s = Math.sin(u * Math.PI);
        bounceY = 0.09 * Math.abs(Math.sin(u * Math.PI * 2)) + 0.05 * s;
        legSwing = Math.sin(u * Math.PI * 2) * 0.58;
      } else if (f >= 19 && f < 34) {
        const u = (f - 19) / 14;
        stepProgress = 0.5 + 0.5 * easeInOutQuad(u);
        bounceY = 0.09 * Math.abs(Math.sin(u * Math.PI * 2)) + 0.05 * Math.sin(u * Math.PI);
        legSwing = Math.sin(u * Math.PI * 2) * 0.58;
      } else if (f >= 34) {
        stepProgress = 1.0;
      }
      px = lerp(xStartVo, xMidVo, stepProgress);
      py = sidewalkTopY + bounceY + Math.sin(t * 4.0) * 0.012;
      torsoX = 0.08 + Math.abs(legSwing) * 0.08;
      torsoY = -legSwing * 0.14;
      headX = -0.05 + Math.sin(t * 4.0) * 0.03;
      rLegX = legSwing;
      lLegX = -legSwing;
      lArmX = legSwing * 0.65;
      rArmX = -0.30 - legSwing * 0.22;
      headY = Math.sin(t * 2.0) * 0.08;
    } else {
      // Settled idle stance on Start Tile
      px = xMidVo;
      py = sidewalkTopY + Math.sin(t * 3.0) * 0.015;
      torsoX = 0.02;
      rArmX = -0.34;
      lArmX = 0.06;
    }

    // --- S2 (f55..72): Anticipation — lean back -14°, squint eyes, micro-shiver ---
    if (f >= 55 && f < 73) {
      const uAnt = smoothstep(55, 67, f);
      const shiver = f >= 66 ? Math.sin((f - 66) * 3.2) * 0.018 * clamp01((f - 65) / 4) : 0;
      px = xMidVo + shiver * 0.6;
      py = sidewalkTopY;
      torsoX = lerp(0.02, -0.244, uAnt); // -14 degrees lean back!
      torsoY = lerp(0, -0.06, uAnt);
      headX = lerp(0, 0.14, uAnt) + shiver * 1.5; // counter-tilt keeps squint face visible to elevated cam
      headY = lerp(0, -0.12, uAnt);
      headZ = shiver * 2.0;
      yaw = 0.72;
      // Arms tense & pull radio slightly back
      rArmX = lerp(-0.34, -0.72, uAnt);
      rArmZ = lerp(0.16, 0.34, uAnt);
      lArmX = lerp(0.06, -0.38, uAnt);
      lArmZ = lerp(-0.1, -0.28, uAnt);
      // Slight knee crouch pre-sneeze
      rLegX = lerp(0, 0.16, uAnt);
      lLegX = lerp(0, -0.16, uAnt);
      faceKey = "sneeze";
    }

    // --- S3 (f73..126): ACHOO! Shockwave burst, radio spins 360°, Milo hops onto floating tile! ---
    if (f >= 73 && f < 127) {
      faceKey = f < 104 ? "shock" : "normal";
      yaw = 0.72;

      // Hero Start tile lifts Milo in early S3, then Milo hops onto Hero Hop Tile at f96..112!
      const startLift = this._getTileLiftForId(HERO_START_TILE_IDX, f);
      const hopLift = this._getTileLiftForId(HERO_HOP_TILE_IDX, f);

      px = xMidVo;
      pz = zMainVo;

      if (f >= 96 && f < 112) {
        // Hero hop arc onto higher floating voxel step!
        const uHop = (f - 96) / 16;
        const eHop = easeInOutQuad(uHop);
        const arc = Math.sin(uHop * Math.PI) * 0.26;
        px = lerp(xMidVo, xHopVo, eHop);
        pz = lerp(zMainVo, zMainVo + 0.02, eHop);
        const baseLift = lerp(startLift, hopLift, eHop);
        py = sidewalkTopY + baseLift + arc;
        // Heroic mid-air pose
        const poseBlend = Math.sin(uHop * Math.PI);
        rLegX = -0.42 * poseBlend + 0.12;
        lLegX = 0.50 * poseBlend - 0.10;
        torsoX = 0.04 - 0.10 * poseBlend;
        torsoY = 0.12 * poseBlend;
        headX = 0.08;
        lArmX = -0.45 * poseBlend;
        lArmZ = -0.42 * poseBlend - 0.1;
        rArmX = -1.05;
        rArmZ = 0.36;
      } else if (f >= 112) {
        // Standing heroically atop elevated floating Hero Hop Tile!
        px = xHopVo;
        pz = zMainVo + 0.02;
        py = sidewalkTopY + hopLift;
        torsoX = -0.05 + Math.sin((f - 112) * 0.15) * 0.03;
        torsoY = -0.10;
        headX = 0.08;
        headY = 0.05;
        rLegX = -0.18;
        lLegX = 0.10;
        rArmX = -0.82;
        rArmZ = 0.42;
        lArmX = 0.22;
        lArmZ = -0.44;
      } else {
        // f73..96: explosive ACHOO snap!
        const snap = smoothstep(73, 79, f);
        const settle = smoothstep(82, 96, f);
        torsoX = lerp(-0.244, 0.36, snap) * (1 - 0.65 * settle);
        torsoY = lerp(0, 0.12, snap) * (1 - 0.5 * settle);
        headX = lerp(0.14, 0.18, snap) * (1 - 0.45 * settle);
        rArmX = lerp(-0.72, -1.42, snap) * (1 - 0.35 * settle);
        rArmZ = lerp(0.34, 0.48, snap);
        lArmX = lerp(-0.38, 0.42, snap);
        lArmZ = lerp(-0.28, -0.52, snap);
        py = sidewalkTopY + startLift + Math.sin(clamp01((f - 73) / 10) * Math.PI) * 0.10;
        rLegX = lerp(0.12, -0.20, snap);
        lLegX = lerp(-0.12, 0.20, snap);
      }

      // Radio spins full 360° during ACHOO burst f73..97!
      const spinT = easeOutCubic(clamp01((f - 73) / 24));
      radioSpinZ = spinT * Math.PI * 2;
      radioSpinY = Math.sin(clamp01((f - 73) / 20) * Math.PI) * 0.45;
    }

    // --- S4 (f127..162): Whip cut to low-angle, gravity snap-back f134..139, landing & deadpan blink ---
    if (f >= 127 && f < 163) {
      const hopLift = this._getTileLiftForId(HERO_HOP_TILE_IDX, f);
      px = xHopVo;
      pz = zMainVo + 0.02;

      if (f < 134) {
        // 3 frozen floating blocks beat — heroic perched pose (unobstructed face & radio!)
        py = sidewalkTopY + hopLift;
        torsoX = -0.05;
        torsoY = -0.10;
        rArmX = -0.80;
        rArmZ = 0.42;
        lArmX = 0.22;
        lArmZ = -0.42;
        rLegX = -0.18;
        lLegX = 0.12;
        faceKey = "shock";
      } else if (f < 139) {
        // Gravity snap-back drop f134..139!
        py = sidewalkTopY + hopLift;
        rLegX = 0.12;
        lLegX = -0.12;
        torsoX = 0.04;
        rArmX = -0.62;
        lArmX = -0.25;
        faceKey = "shock";
      } else {
        // Landed at f139! Squash recovery + deadpan blink at f150..154!
        py = sidewalkTopY;
        const impactT = clamp01((f - 139) / 7);
        const squash = Math.exp(-impactT * 3.8) * Math.cos(impactT * 10);
        pz = zMainVo + 0.02 - squash * 0.04;
        torsoX = 0.28 * squash;
        headX = -0.18 * squash;
        rLegX = -0.35 * squash;
        lLegX = 0.35 * squash;
        rArmX = lerp(-0.62, -0.42, smoothstep(139, 146, f));
        rArmZ = 0.22;
        lArmX = lerp(-0.25, 0.08, smoothstep(139, 146, f));
        // Turn slightly more frontal toward camera in deadpan hold
        yaw = lerp(0.72, 0.62, smoothstep(139, 148, f));
        // Deadpan blink at f144..150 so f148 snap-back beat shows crisp deadpan glare!
        faceKey = f >= 144 ? "deadpan" : "normal";
      }
    }

    // --- S5 (f163..194): Clean freeze-frame hold, deadpan stare + radio steady ---
    if (f >= 163) {
      const hopLift = this._getTileLiftForId(HERO_HOP_TILE_IDX, f); // 0
      px = xHopVo;
      pz = zMainVo + 0.02;
      py = sidewalkTopY + hopLift + Math.sin(t * 2.4) * 0.012;
      yaw = 0.62;
      torsoX = 0.01 + Math.sin(t * 2.4) * 0.015;
      torsoY = 0;
      headX = -0.02;
      rArmX = -0.42 + Math.sin(t * 2.4) * 0.02;
      rArmZ = 0.22;
      lArmX = 0.08;
      lArmZ = -0.08;
      rLegX = 0;
      lLegX = 0;
      faceKey = "deadpan";
    }

    // Apply transforms
    m.root.position.set(px, py, pz);
    m.root.rotation.set(0, yaw, 0);

    m.torsoPivot.rotation.set(torsoX, torsoY, torsoZ);
    m.headPivot.rotation.set(headX, headY, headZ);
    m.rightArmPivot.rotation.set(rArmX, 0, rArmZ);
    m.leftArmPivot.rotation.set(lArmX, 0, lArmZ);
    m.rightLegPivot.rotation.set(rLegX, 0, 0);
    m.leftLegPivot.rotation.set(lLegX, 0, 0);

    // Flip radio 360° around propSocket + angle front speakers & cyan LED clearly toward camera
    const radioYaw = f >= 127 ? 0.34 : -0.35;
    m.miloPropSocket.rotation.set(0.15, radioYaw + radioSpinY, radioSpinZ);

    // Swap face expression visibility
    for (const key of Object.keys(m.faces)) {
      m.faces[key].visible = key === faceKey;
    }
  }

  _animateCafeNpc(f, t) {
    const n = this.cafeNpc;
    // Standing slightly near cafe terrace table, muted calm motions
    n.torsoPivot.rotation.set(0, 0, 0);
    n.headPivot.rotation.set(0, 0, 0);
    n.rightLegPivot.rotation.set(0, 0, 0);
    n.leftLegPivot.rotation.set(0, 0, 0);

    // Right arm holds coffee cup in propSocket (raises to sip in S1!)
    if (f < 55) {
      // Gentle sipping cycle (14-frame sip hold; f9..f20 = peaking sip, f30..41 = open hold)
      const phase = (f + 11) % 36;
      const sip = phase < 14 ? Math.sin((phase / 14) * Math.PI) : 0;
      n.rightArmPivot.rotation.set(-0.72 - sip * 1.05, 0.18, -0.34 - sip * 0.22);
      n.headPivot.rotation.set(-sip * 0.12, -0.10, 0);
      n.leftArmPivot.rotation.set(0.08, 0, 0.14);
      n.root.position.y = 1 * VS;
    } else if (f < 73) {
      // S2: pauses sipping, turns head toward Milo
      const u = smoothstep(55, 65, f);
      n.rightArmPivot.rotation.set(lerp(-0.72, -0.88, u), 0.18, -0.36);
      n.headPivot.rotation.set(0, lerp(-0.10, 0.20, u), 0);
      n.leftArmPivot.rotation.set(0.1, 0, 0.14);
      n.root.position.y = 1 * VS;
    } else if (f < 127) {
      // S3: startled jump! Cup bobs upward/off-counter rhythm with levitation wave!
      const shock = smoothstep(73, 77, f);
      const bob = Math.sin((f - 73) * 0.36) * 0.5 + 0.5;
      const hopBob = Math.abs(Math.sin((f - 73) * 0.24)) * 0.20 * shock;
      n.root.position.y = 1 * VS + hopBob;
      n.torsoPivot.rotation.set(-0.10 * shock, -0.16 * shock, 0);
      n.headPivot.rotation.set(-0.18 * shock + bob * 0.08, 0.22 * shock, 0);
      // Right arm lifts cup up & bobs excitedly!
      n.rightArmPivot.rotation.set(-0.85 - 1.15 * shock - bob * 0.25 * shock, 0.18, -0.34 - 0.38 * shock);
      n.leftArmPivot.rotation.set(-0.5 * shock - bob * 0.3, 0, 0.65 * shock);
    } else {
      // S4-S5: settles back, cautiously finishes tiny sip
      const settle = smoothstep(134, 146, f);
      n.root.position.y = 1 * VS;
      n.torsoPivot.rotation.set(lerp(-0.10, 0, settle), 0, 0);
      n.headPivot.rotation.set(0, lerp(0.22, -0.10, settle), 0);
      n.rightArmPivot.rotation.set(lerp(-1.9, -0.80, settle), 0.18, lerp(-0.72, -0.34, settle));
      n.leftArmPivot.rotation.set(0.08, 0, 0.14);
    }
  }

  _animateCamera(f, t) {
    // Allow OrbitControls override in viewer
    if (this.useOrbit) {
      this.camera.clearViewOffset();
      this.controls.update();
      this.lastLook.copy(this.controls.target);
      return;
    }
    if (this.freezeCamera) return;

    const isPortrait = this.height >= this.width;
    let camPos, lookAt, fov;

    if (f < 127) {
      // S1-S3: Elevated 3/4 diorama, FOV 32° (tuned for cute diorama scale)
      fov = 32;
      this.camera.clearViewOffset();
      // Slow push-in across S1, tension zoom in S2, slight pull-back in S3
      const pushS1 = smoothstep(0, 54, f);
      const zoomS2 = smoothstep(55, 72, f);
      const burstBack = smoothstep(73, 106, f);

      const dBase = isPortrait ? 22.8 : 20.2;
      const d = dBase - pushS1 * 0.85 - zoomS2 * 0.60 + burstBack * 0.65;
      if (isPortrait) {
        fov = lerp(32.0, 30.2, zoomS2) + burstBack * (32.2 - 30.2);
      } else {
        fov = lerp(32.0, 30.5, zoomS2) + burstBack * (32.5 - 30.5);
      }

      const target = isPortrait
        ? new THREE.Vector3(-1.18, 2.48, 0.25)
        : new THREE.Vector3(-1.65, 2.55, 0.20);

      const dir = new THREE.Vector3(16.5, 15.2, 21.5).normalize();
      // Slight camera recoil punch at f73..84 on ACHOO!
      const recoil = f >= 73 ? Math.exp(-(f - 73) * 0.16) * 0.34 : 0;
      const camDist = d + recoil;

      camPos = target.clone().addScaledVector(dir, camDist);

      // 2% subtle handheld drift
      const hh = isPortrait ? 0.05 : 0.04;
      camPos.x += Math.sin(t * 1.35 + 0.4) * hh;
      camPos.y += Math.sin(t * 1.85 + 1.1) * hh * 0.7;
      camPos.z += Math.cos(t * 1.25 + 0.8) * hh;

      // Subtle diorama tilt during S3 levitation
      if (f >= 73 && f < 127) {
        const tiltAmt = smoothstep(73, 82, f);
        camPos.y += tiltAmt * 0.22;
        target.y += tiltAmt * 0.16;
      }
      lookAt = target;
    } else {
      // S4-S5: Heroic low-angle FOV 44° (cut at f127!) with vertical PC shift into safe zone
      fov = isPortrait ? 44 : 36;
      const target = isPortrait
        ? new THREE.Vector3(0.08, 1.24, 0.34)
        : new THREE.Vector3(0.12, 1.32, 0.22);
      const camBase = isPortrait
        ? new THREE.Vector3(5.45, 0.62, 7.55)
        : new THREE.Vector3(5.80, 0.72, 8.00);

      // Fast 28-frame whip-arc settle at f127..131
      const whipT = clamp01((f - 127) / 5);
      const whipSettle = (1 - easeOutCubic(whipT)) * 0.40;
      // Track Milo slightly upward while he is still levitating (f127..134)
      const levTrack = f < 134 ? (1 - clamp01((f - 127) / 15)) * 0.45 : 0;

      camPos = camBase.clone();
      camPos.x += whipSettle * 0.55 + Math.sin(t * 1.1) * 0.025;
      camPos.y += whipSettle * 0.25 + levTrack * 0.12 + Math.sin(t * 1.5 + 0.7) * 0.015;

      // Heavy 2-frame impact screen shake at f139..142 when tiles slam flush!
      if (f >= 139 && f <= 142) {
        const decay = 1 - (f - 139) / 4;
        const shake = Math.sin((f - 139) * 7.5) * 0.085 * decay;
        camPos.y += shake;
        camPos.x -= shake * 0.65;
        target.y += shake * 0.5;
      }

      lookAt = target.clone();
      lookAt.y += levTrack * 0.22;

      // Vertical lens shift (upward-tilted low-angle PC shift) frames Milo in upper-middle
      // safe zone (y ~380..920) while caption sits cleanly below (y ~1075..1215) in 9:16!
      if (isPortrait) {
        this.camera.setViewOffset(this.width, this.height, 0, 225, this.width, this.height);
      } else {
        this.camera.clearViewOffset();
      }
    }

    this.camera.fov = fov;
    this.camera.position.copy(camPos);
    this.lastLook.copy(lookAt);
    this.camera.lookAt(lookAt);
    this.camera.updateProjectionMatrix();
    this.controls.target.copy(lookAt);
  }

  _animateDynamicWorld(f, t) {
    const m4 = this._m4;
    const pos = this._pos;
    const quat = this._quat;
    const eul = this._eul;
    const scl = this._scl;
    const matte = this.matteDynMesh;
    const emi = this.emissiveDynMesh;

    // Helper to write transform + optionally hide via zero scale
    const setM = (mesh, idx, x, y, z, rx, ry, rz, sx, sy, sz) => {
      if (sx <= 0.0001 || sy <= 0.0001 || sz <= 0.0001) {
        pos.set(0, -999, 0);
        quat.identity();
        scl.set(0.0001, 0.0001, 0.0001);
      } else {
        pos.set(x, y, z);
        eul.set(rx, ry, rz);
        quat.setFromEuler(eul);
        scl.set(sx, sy, sz);
      }
      m4.compose(pos, quat, scl);
      mesh.setMatrixAt(idx, m4);
    };

    // ---- A. 22 LEVITATING SIDEWALK TILES ----
    for (let i = 0; i < this.tileCount; i++) {
      const tile = TILE_COORDS[i];
      const liftVox = this._getTileLiftVoxels(tile, f);
      const liftWorld = liftVox * VS;
      const wx = tile.cx * VS;
      const wz = tile.cz * VS;
      const wy = 0.5 * VS + liftWorld; // flush center y=0.125, top y=0.25

      const floatFactor = clamp01(liftVox / 2.5);
      const rx = Math.sin(f * 0.14 + tile.ix * 0.8) * 0.07 * floatFactor;
      const rz = Math.cos(f * 0.16 + tile.iz * 0.9) * 0.07 * floatFactor;
      // Crisp subtle impact squash at f139..142
      let syScale = 0.25;
      if (f >= 139 && f <= 142) {
        const imp = (f - 139);
        syScale = imp === 0 ? 0.17 : 0.25;
      }
      setM(matte, i, wx, wy, wz, rx, 0, rz, 0.50, syScale, 0.50);
    }

    // ---- B. 120 BURST SPARK CUBES (90 matte + 30 HDR cyan) ----
    const burstOrigin = { x: -0.25, y: 0.72 + this._getTileLiftForId(HERO_START_TILE_IDX, f), z: 0.56 };
    const updateSparks = (list, isEmissive) => {
      for (const s of list) {
        const localF = f - 73 - s.delay;
        if (localF < 0 || localF > s.life) {
          setM(isEmissive ? emi : matte, s.idx, 0, 0, 0, 0, 0, 0, 0, 0, 0);
          continue;
        }
        const ts = localF / FPS;
        const u = localF / s.life;
        const drag = (1 - Math.exp(-ts * 1.8)) / 1.8;
        const x = burstOrigin.x + s.vx * drag;
        const y = burstOrigin.y + s.vy * drag - 2.2 * ts * ts;
        const z = burstOrigin.z + s.vz * drag;
        const sc = s.size * (1.0 - u * u * 0.85) * smoothstep(0, 0.08, u);
        setM(
          isEmissive ? emi : matte,
          s.idx,
          x, Math.max(0.06, y), z,
          s.rx + ts * s.sx,
          s.ry + ts * s.sy,
          u * 2.5,
          sc, sc, sc
        );
      }
    };
    updateSparks(this.matteSparks, false);
    updateSparks(this.cyanSparks, true);

    // ---- C. 6 FROZEN ANTICIPATION DUST MOTES (S2: f55..72) ----
    const startTileWorldX = -0.25;
    const startTileTopY = 0.25 + this._getTileLiftForId(HERO_START_TILE_IDX, f);
    const startTileWorldZ = 0.50;
    for (let i = 0; i < this.antMoteCount; i++) {
      const mote = this.antMotes[i];
      if (f < 54 || f > 78) {
        setM(matte, mote.idx, 0, 0, 0, 0, 0, 0, 0, 0, 0);
        continue;
      }
      // Rise cleanly f54..61, then FREEZE dead-still mid-air f61..72 (tiny shiver f66..72)
      const rise = easeOutCubic(clamp01((f - 54) / 7));
      const shiver = f >= 66 && f <= 72 ? Math.sin((f - 66) * 3.0 + mote.phase) * 0.008 : 0;
      const burstOut = f >= 73 ? easeOutCubic(clamp01((f - 73) / 5)) : 0;
      const sc = f >= 73 ? lerp(0.080, 0.001, burstOut) : 0.080 * rise;
      const mx = startTileWorldX + mote.off[0] + shiver + burstOut * mote.off[0] * 1.5;
      const my = 0.25 + mote.off[1] * rise - burstOut * 0.25;
      const mz = startTileWorldZ + mote.off[2] + shiver + burstOut * mote.off[2] * 1.5;
      setM(matte, mote.idx, mx, my, mz, 0.4, mote.phase, 0.2, sc, sc, sc);
    }

    // ---- D. 8 S4 IMPACT DUST PUFF CUBES (f139..158) ----
    const landX = TILE_COORDS[HERO_HOP_TILE_IDX].cx * VS;
    const landZ = TILE_COORDS[HERO_HOP_TILE_IDX].cz * VS;
    for (let i = 0; i < this.impactPuffCount; i++) {
      const p = this.impactPuffs[i];
      if (f < 139 || f > 158) {
        setM(matte, p.idx, 0, 0, 0, 0, 0, 0, 0, 0, 0);
        continue;
      }
      const u = (f - 139) / 19;
      const ts = (f - 139) / FPS;
      const drag = (1 - Math.exp(-ts * 2.4)) / 2.4;
      const x = landX + p.vx * drag * 1.45;
      const y = 0.30 + p.vy * ts * (1 - u * 0.55);
      const z = landZ + p.vz * drag * 1.45;
      const sc = p.size * 1.15 * (1 - u * u) * smoothstep(0, 0.10, u);
      setM(matte, p.idx, x, y, z, u * 2.2 + i, u * 1.8, i * 0.5, sc, sc, sc);
    }

    // ---- E. HDR EMISSIVE DYNAMIC BATCH ----
    // Lamp color & intensity state: warm amber <-> blazing cyan beacon in S3!
    const lampCyanT = (f >= 73 && f < 140)
      ? smoothstep(73, 76.5, f) * (1 - smoothstep(134, 142, f))
      : 0;
    const flickerS2 = (f >= 55 && f < 73)
      ? 1 + Math.sin(f * 2.7) * 0.14 * clamp01((f - 55) / 10)
      : 1.0;
    const lampPulse = (f >= 73 && f < 127) ? (1.0 + 0.18 * Math.sin((f - 73) * 0.42)) : 1.0;

    // Color blending between HDR warm (1.95x) and HDR cyan (2.05x beacon — crosses 1.05 bloom without white clip!)
    const warmRgb = PALETTE_LINEAR[C.HDR_WARM];
    const cyanRgb = PALETTE_LINEAR[C.HDR_CYAN];
    const warmMul = 1.95 * flickerS2;
    const cyanMul = 2.05 * lampPulse;
    const mixX = Math.cos(lampCyanT * Math.PI * 0.5);
    const mixY = Math.sin(lampCyanT * Math.PI * 0.5);
    this._cWarm.setRGB(
      warmRgb[0] * warmMul * mixX + cyanRgb[0] * cyanMul * mixY,
      warmRgb[1] * warmMul * mixX + cyanRgb[1] * cyanMul * mixY,
      warmRgb[2] * warmMul * mixX + cyanRgb[2] * cyanMul * mixY
    );
    this._cCyan.setRGB(cyanRgb[0] * 1.88, cyanRgb[1] * 1.88, cyanRgb[2] * 1.88);

    // 0..3: Streetlamp HDR lantern core cubes at (5.5*VS, 3.5, 0.5*VS)
    const lampX = 5.5 * VS;
    const lampY = 13.85 * VS;
    const lampZ = 0.5 * VS;
    const lampBulge = 1.0 + 0.18 * lampCyanT + 0.05 * Math.sin(f * 0.5) * lampCyanT;
    const lampCoreCoords = [
      [0, 0, 0, 0.24 * lampBulge, 0.44 * lampBulge, 0.24 * lampBulge],
      [0, 0.16, 0, 0.16 * lampBulge, 0.18 * lampBulge, 0.16 * lampBulge],
      [0, -0.16, 0, 0.16 * lampBulge, 0.18 * lampBulge, 0.16 * lampBulge],
      [0, 0, 0, 0.28 * lampBulge, 0.32 * lampBulge, 0.28 * lampBulge],
    ];
    for (let i = 0; i < 4; i++) {
      const c = lampCoreCoords[i];
      setM(emi, i, lampX + c[0], lampY + c[1], lampZ + c[2], 0, 0, 0, c[3], c[4], c[5]);
      emi.setColorAt(i, this._cWarm);
    }

    // Update lamp PointLight color/intensity (richer cyan beacon bounce in S3!)
    this.lampLight.color.setRGB(
      lerp(1.0, cyanRgb[0], lampCyanT),
      lerp(0.84, cyanRgb[1], lampCyanT),
      lerp(0.52, cyanRgb[2], lampCyanT)
    );
    this.lampLight.intensity = lerp(3.2 * flickerS2, 13.5 * lampPulse, lampCyanT);

    // 4..5: 2 warm HDR cafe pendant lamps inside front recessed window bay
    const pendantPositions = [
      [-7.0 * VS, 7.4 * VS, -4.5 * VS],
      [-4.2 * VS, 7.4 * VS, -4.5 * VS],
    ];
    for (let i = 0; i < 2; i++) {
      const p = pendantPositions[i];
      setM(emi, 4 + i, p[0], p[1], p[2], 0, 0, 0, 0.14, 0.16, 0.10);
      emi.setColorAt(4 + i, this._cWarm);
    }

    // 6..29: 24 GLOWING CYAN ENERGY CURB GRID BARS (revealed under 22 tiles in S3 — 1.82x HDR, soft bloom zero white clip!)
    const gridActive = (f >= 74 && f < 140)
      ? smoothstep(74, 80, f) * (1 - smoothstep(138, 140, f))
      : 0;
    const gridPulse = 1.84 + 0.14 * Math.sin(f * 0.45);
    this._cCyan.setRGB(cyanRgb[0] * gridPulse, cyanRgb[1] * gridPulse, cyanRgb[2] * gridPulse);
    const gridPals = [];
    let gIdx = this.curbGridStart;
    const trayY = 0.022;
    if (gridActive > 0.01) {
      // 7 longitudinal bars along Z (x = -6, -4, -2, 0, 2, 4, 6 -> world -1.5..1.5)
      for (const xv of [-6, -4, -2, 0, 2, 4, 6]) {
        const wx = (xv + 0.0) * VS;
        const xClamp = Math.abs(xv) === 6 ? (xv > 0 ? wx - 0.04 : wx + 0.04) : wx;
        const lenZ = 2.0 * gridActive;
        setM(emi, gIdx, xClamp, trayY, 1.25, 0, 0, 0, 0.055, 0.036, lenZ);
        emi.setColorAt(gIdx, this._cCyan);
        gridPals.push(gIdx);
        gIdx++;
      }
      // 5 transverse bars along X (z = 1, 3, 5, 7, 9 -> world 0.25..2.25)
      for (const zv of [1, 3, 5, 7, 9]) {
        const wz = zv * VS;
        const zClamp = zv === 9 ? wz - 0.04 : wz;
        const lenX = 3.0 * gridActive;
        setM(emi, gIdx, 0.0, trayY, zClamp, 0, 0, 0, lenX, 0.036, 0.055);
        emi.setColorAt(gIdx, this._cCyan);
        gridPals.push(gIdx);
        gIdx++;
      }
    } else {
      for (let k = 0; k < this.curbGridCount; k++) {
        setM(emi, this.curbGridStart + k, 0, 0, 0, 0, 0, 0, 0, 0, 0);
      }
    }

    // 30..77: 48 HDR CYAN EXPANDING SHOCKWAVE RING VOXELS (burst from radio f73..118!)
    const shockOrigin = {
      x: -0.25,
      y: 0.85 + this._getTileLiftForId(HERO_START_TILE_IDX, Math.min(f, 100)),
      z: 0.58,
    };
    const shockColor = this._cCyan;
    // Outer ring: 32 cubes
    if (f >= 73 && f < 120) {
      const uOut = clamp01((f - 73) / 38);
      const rOut = easeOutCubic(uOut) * 4.2; // expands cleanly across street corner
      const fadeOut = 1 - smoothstep(0.72, 1.0, uOut);
      const sizeOut = lerp(0.24, 0.11, uOut) * fadeOut;
      const spinOut = uOut * 0.55;
      for (let i = 0; i < this.shockwaveOuter; i++) {
        const a = (i / this.shockwaveOuter) * Math.PI * 2 + spinOut;
        const waveY = Math.sin(a * 4 + uOut * 6) * 0.10;
        const x = shockOrigin.x + Math.cos(a) * rOut;
        const y = shockOrigin.y + waveY + uOut * 0.35;
        const z = shockOrigin.z + Math.sin(a) * rOut;
        setM(
          emi,
          this.shockwaveStart + i,
          x, y, z,
          a * 0.5, -a, uOut * 2.2,
          sizeOut * 1.15, sizeOut * 0.7, sizeOut * 1.15
        );
        emi.setColorAt(this.shockwaveStart + i, shockColor);
      }
    } else {
      for (let i = 0; i < this.shockwaveOuter; i++) {
        setM(emi, this.shockwaveStart + i, 0, 0, 0, 0, 0, 0, 0, 0, 0);
      }
    }
    // Inner echo ring: 16 cubes (6-frame delayed)
    if (f >= 79 && f < 120) {
      const uIn = clamp01((f - 79) / 30);
      const rIn = easeOutCubic(uIn) * 2.5;
      const fadeIn = 1 - smoothstep(0.68, 1.0, uIn);
      const sizeIn = lerp(0.17, 0.08, uIn) * fadeIn;
      const spinIn = -uIn * 0.8;
      for (let i = 0; i < this.shockwaveInner; i++) {
        const a = (i / this.shockwaveInner) * Math.PI * 2 + spinIn;
        const x = shockOrigin.x + Math.cos(a) * rIn;
        const y = shockOrigin.y + 0.20 + Math.sin(a * 3 + uIn * 5) * 0.07;
        const z = shockOrigin.z + Math.sin(a) * rIn;
        setM(
          emi,
          this.shockwaveStart + this.shockwaveOuter + i,
          x, y, z,
          0.4, a, uIn * 3.0,
          sizeIn, sizeIn, sizeIn
        );
        emi.setColorAt(this.shockwaveStart + this.shockwaveOuter + i, shockColor);
      }
    } else {
      for (let i = 0; i < this.shockwaveInner; i++) {
        setM(emi, this.shockwaveStart + this.shockwaveOuter + i, 0, 0, 0, 0, 0, 0, 0, 0, 0);
      }
    }

    // 78..107: 30 HDR CYAN SPARK CUBES (already updated in updateSparks above — 1.88x HDR)
    const sparkCyanMul = 1.88 + 0.10 * Math.exp(-Math.max(0, f - 73) * 0.08);
    this._cCyan.setRGB(cyanRgb[0] * sparkCyanMul, cyanRgb[1] * sparkCyanMul, cyanRgb[2] * sparkCyanMul);
    for (const s of this.cyanSparks) {
      emi.setColorAt(s.idx, this._cCyan);
    }

    // 108..109: 2 STRAY GLOWING CYAN VOXEL EMBERS (S5 hold f162..194)
    for (let i = 0; i < 2; i++) {
      const idx = this.cyanSparkStart + this.cyanSparkCount + i;
      if (f < 161) {
        setM(emi, idx, 0, 0, 0, 0, 0, 0, 0, 0, 0);
      } else {
        const u = clamp01((f - 161) / 33);
        const emberMul = 1.82 + 0.12 * Math.sin(f * 0.35 + i * 2.0);
        this._cCyan.setRGB(cyanRgb[0] * emberMul, cyanRgb[1] * emberMul, cyanRgb[2] * emberMul);
        const ex = landX + (i === 0 ? 0.48 : -0.42) + Math.sin(u * 5.0 + i * 2.1) * 0.08;
        const ey = 1.25 + i * 0.30 + u * 0.54;
        const ez = landZ + (i === 0 ? -0.10 : 0.22) + Math.cos(u * 4.2 + i) * 0.06;
        const sc = 0.095 * Math.min(1, u * 6) * (1 - smoothstep(0.88, 1.0, u));
        setM(emi, idx, ex, ey, ez, u * 2.0, u * 3.0, 0, sc, sc, sc);
        emi.setColorAt(idx, this._cCyan);
      }
    }

    matte.instanceMatrix.needsUpdate = true;
    emi.instanceMatrix.needsUpdate = true;
    if (emi.instanceColor) emi.instanceColor.needsUpdate = true;
    if (matte.instanceColor) matte.instanceColor.needsUpdate = true;
    void gridPals;
  }

  // Crisp 16:9 elevated diorama showcase camera + calm S1 golden-dusk pose
  renderShowcase16x9() {
    this.setSize(1920, 1080);
    this.overlaysEnabled = false;
    this.useOrbit = false;
    this.freezeCamera = false;

    // Lively hero pose: Milo mid first R6 step holding radio (f=12), Cafe NPC mid-sip with cup raised (f=11)
    this._animateMilo(12, 12 / FPS);
    this._animateCafeNpc(11, 11 / FPS);
    this._animateDynamicWorld(12, 12 / FPS);

    // Elevated diorama camera showing ENTIRE street corner:
    // - Main 2-story cream/terracotta storefront + stepped roof & chimney
    // - Secondary slate/teal neighbor building + side alley
    // - 3-tone chunky voxel tree + planter
    // - Streetlamp + glazed lantern
    // - Retro orange/cream scooter + crosswalk + Main St.
    // - Cafe table + NPC sipping coffee cup
    // - Milo holding voxel radio + 22 flush tiles + floating plinth!
    this.camera.fov = 30.5;
    this.camera.clearViewOffset();
    const camPos = new THREE.Vector3(11.0, 10.0, 14.1);
    const lookAt = new THREE.Vector3(-1.65, 2.25, 0.22);
    this.camera.position.copy(camPos);
    this.lastLook.copy(lookAt);
    this.camera.lookAt(lookAt);
    this.camera.updateProjectionMatrix();

    this._drawOverlay(0);
    this.composer.render();

    // Leave 1920x1080 buffer active for crisp captureComposite()
    return this.captureComposite("image/png");
  }

  // Measure exact main-scene draw calls & triangle count (excludes post-process quad)
  measureSceneStats() {
    const prevAuto = this.renderer.info.autoReset;
    this.renderer.info.autoReset = false;
    this.renderer.info.reset();
    // Render main scene directly once to capture exact scene calls/tris
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.scene, this.camera);
    const stats = {
      drawCalls: this.renderer.info.render.calls,
      triangles: Math.round(this.renderer.info.render.triangles),
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      staticTownStats: this.townGeom.userData.voxelStats,
      matteInstanceCount: this.matteDynTotal,
      emissiveInstanceCount: this.emissiveDynTotal,
      tileCount: this.tileCount,
      totalSparkCubes: this.matteSparkCount + this.cyanSparkCount,
    };
    this.renderer.info.autoReset = prevAuto;
    return stats;
  }

  getGpuInfo() {
    const gl = this.renderer.getContext();
    const isWebGL2 = typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext;
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    return {
      isWebGL2,
      vendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
      renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      version: gl.getParameter(gl.VERSION),
    };
  }

  getRendererInfo() {
    return this.getGpuInfo();
  }

  // Programmatic geometry & proportion assertions (VOX1-002)
  validateAllSceneGeometries() {
    const results = [];
    this.scene.traverse((obj) => {
      if (!obj.isMesh) return;
      const label = obj.name || (obj.parent?.name ? `${obj.parent.name}_part` : "mesh");
      const res = validateBufferGeometry(obj.geometry, label);
      if (obj.isInstancedMesh) {
        res.instances = obj.count;
        res.hasInstanceColor = !!obj.instanceColor;
        const colAttr = obj.geometry.attributes.color;
        if (obj.material?.vertexColors && (!colAttr || colAttr.count !== obj.geometry.attributes.position.count)) {
          res.ok = false;
          res.errors.push("missing or mismatched vertex color attribute for vertexColors material");
        }
        if (obj.material?.vertexColors && !obj.instanceColor) {
          res.ok = false;
          res.errors.push("missing instanceColor on InstancedMesh");
        }
      }
      results.push(res);
    });
    const allOk = results.every((r) => r.ok);
    if (!allOk) {
      const failed = results.filter((r) => !r.ok);
      throw new Error(`Geometry validation failed: ${JSON.stringify(failed)}`);
    }
    return { allOk, meshCount: results.length, totalTriangles: results.reduce((a, r) => a + r.triCount * (r.instances || 1), 0), meshes: results };
  }

  measureCharacterProportions() {
    this.scene.updateMatrixWorld(true);
    const bodyBox = (rootObj, propSocket) => {
      const box = new THREE.Box3();
      rootObj.updateMatrixWorld(true);
      rootObj.traverse((o) => {
        if (!o.isMesh || !o.visible) return;
        let p = o;
        let inProp = false;
        while (p && p !== rootObj) {
          if (p === propSocket) { inProp = true; break; }
          p = p.parent;
        }
        if (inProp) return;
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        const gb = o.geometry.boundingBox;
        const corners = [
          [gb.min.x, gb.min.y, gb.min.z], [gb.max.x, gb.min.y, gb.min.z],
          [gb.min.x, gb.max.y, gb.min.z], [gb.max.x, gb.max.y, gb.min.z],
          [gb.min.x, gb.min.y, gb.max.z], [gb.max.x, gb.min.y, gb.max.z],
          [gb.min.x, gb.max.y, gb.max.z], [gb.max.x, gb.max.y, gb.max.z],
        ];
        for (const [cx, cy, cz] of corners) {
          const v = new THREE.Vector3(cx, cy, cz).applyMatrix4(o.matrixWorld);
          box.expandByPoint(v);
        }
      });
      return box;
    };
    const miloBox = bodyBox(this.milo.root, this.milo.miloPropSocket);
    const npcBox = bodyBox(this.cafeNpc.root, this.cafeNpc.npcPropSocket);
    const miloFullBox = new THREE.Box3().setFromObject(this.milo.root);
    const npcFullBox = new THREE.Box3().setFromObject(this.cafeNpc.root);
    const miloHeight = +(miloBox.max.y - miloBox.min.y).toFixed(4);
    const npcHeight = +(npcBox.max.y - npcBox.min.y).toFixed(4);
    const sidewalkTopY = 1.0 * VS; // 0.25
    // Storefront ground floor door-to-eave: y=1..12 voxels => 11 voxels = 2.75 world units
    const doorToEaveHeight = 11.0 * VS; // 2.75
    const doorHeight = 8.0 * VS; // 2.00
    const facade2StoryEaveHeight = 20.0 * VS; // 5.00
    const miloToGroundFloor = +(miloHeight / doorToEaveHeight).toFixed(3);
    const npcToGroundFloor = +(npcHeight / doorToEaveHeight).toFixed(3);
    const miloToDoor = +(miloHeight / doorHeight).toFixed(3);
    const miloTo2Story = +(miloHeight / facade2StoryEaveHeight).toFixed(3);
    const checks = {
      miloFeetAlignedToRoot: Math.abs(miloBox.min.y - this.milo.root.position.y) < 0.03,
      npcFeetAlignedToRoot: Math.abs(npcBox.min.y - this.cafeNpc.root.position.y) < 0.03,
      miloFeetOnSidewalk: Math.abs(miloBox.min.y - sidewalkTopY) < 0.03,
      npcFeetOnSidewalk: Math.abs(npcBox.min.y - sidewalkTopY) < 0.03,
      miloFullBoxNotUnderground: miloFullBox.min.y >= sidewalkTopY - 0.03,
      npcFullBoxNotUnderground: npcFullBox.min.y >= sidewalkTopY - 0.03,
      miloRatioInHalfToTwoThirdsPlus: miloToGroundFloor >= 0.48 && miloToGroundFloor <= 0.76,
      npcRatioInHalfToTwoThirds: npcToGroundFloor >= 0.45 && npcToGroundFloor <= 0.70,
      miloNotTallerThanDoorToEave: miloHeight < doorToEaveHeight,
    };
    const criticalChecks = [
      checks.miloFeetAlignedToRoot,
      checks.npcFeetAlignedToRoot,
      checks.miloFullBoxNotUnderground,
      checks.npcFullBoxNotUnderground,
      checks.miloRatioInHalfToTwoThirdsPlus,
      checks.npcRatioInHalfToTwoThirds,
      checks.miloNotTallerThanDoorToEave,
    ];
    const ok = criticalChecks.every(Boolean);
    if (!ok) {
      throw new Error(`Proportion validation failed: ${JSON.stringify({ miloHeight, npcHeight, miloToGroundFloor, checks })}`);
    }
    return {
      ok,
      sidewalkTopY,
      doorToEaveHeight,
      doorHeight,
      facade2StoryEaveHeight,
      miloHeight,
      npcHeight,
      miloToGroundFloor,
      npcToGroundFloor,
      miloToDoor,
      miloTo2Story,
      miloBoxMinY: +miloBox.min.y.toFixed(4),
      miloBoxMaxY: +miloBox.max.y.toFixed(4),
      npcBoxMinY: +npcBox.min.y.toFixed(4),
      npcBoxMaxY: +npcBox.max.y.toFixed(4),
      checks,
    };
  }
}
