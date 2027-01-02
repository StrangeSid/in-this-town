# Shared Asset Packs

Pre-generated, episode-independent assets for the **Blender EEVEE primary visual backend** (and legacy Roblox Studio face textures). The authoritative machine-readable registry is [`assets/catalog.json`](catalog.json); `tools/blender/render_blender.py` and `tools/blender/build_assets.py` are the source of truth for geometry and defaults.

> **Rule:** Shared packs are read-only inputs for episodes. Never edit `.blend` files, faces, or overlays per episode. If an episode needs a new prop/look, add it via manifest parameters (`scale`, `color`, `archetype`, `accessories`, `hair`) or extend `tools/blender/build_assets.py` and regenerate deliberately.

## Pack Overview

| Pack | File | Collections | Contents |
|---|---|---|---|
| Rigs | `assets/blender/rigs.blend` | `BouxR6`, `BouxR6_Crowd`, `HairLibrary`, `AccessoryLibrary` | `BouxR6_Rig` (`BouxR6_Armature`), `BouxR6_Crowd_Rig` (`BouxR6_Crowd_Armature`), 8 hair meshes, 10 snap-on accessories |
| World | `assets/blender/world.blend` | `NatureLibrary`, `BuildingLibrary`, `PropLibrary` | 21 reusable nature, building, town, vehicle, furniture, and pet props |
| VFX | `assets/blender/vfx.blend` | `VFXLibrary` | 6 VFX objects (`vfx_fireball`, `vfx_heal_ring`, `vfx_lightning`, `vfx_smoke_puff`, `vfx_beam`, `vfx_impact_burst`) + 4 story props |
| Sets | `assets/blender/sets.blend` | `set_arena`, `set_great_hall`, `set_infirmary`, `set_town_street`, `set_grass_stage`, `set_living_room`, `set_classroom` | 7 modular sets |
| Anime faces | `assets/blender/faces/` | — | 90 legacy 1024×1024 RGBA PNGs + `layers/` (7 brows, 50 eyes, 11 mouths, 6 FX) + `cache/` (gitignored) |
| Outfits | `assets/blender/outfits/` | — | 8 clothing print PNGs: `tee`, `jacket_open`, `blazer_tie`, `hoodie`, `uniform`, `cardigan`, `onesie`, `hero_emblem` |
| Overlay previews | `assets/blender/overlays_preview/` | — | 8 preview PNGs (1080×1920) for the 8 overlay primitives |
| Drop-in hair | `assets/blender/hair/` | — | Empty (`.gitkeep`); optional UGC `.obj` / `.fbx` / `.glb` hair meshes |
| Legacy Studio faces | `faces/` | — | 28 `m_`/`f_` expression PNGs + 3 `screen_*.png` references |

## Pack Invariants

- **Units / axes**: `robux_studs` (`nominal_meters_per_unit: 0.3435`, `guy` = `5.24u`), Z-up, right-handed Blender space. Characters face `-Y`. Exact target dimensions live in `catalog.json -> scale_table`.
- **Origin**: top-level world/VFX/set assets are normalized to **ground-center `Z = 0`** (`join_objects(... origin=(0,0,0))`), so placing `pos: [x, y, 0]` grounds them cleanly. `env_cloud` is authored above ground and usually placed at `z ≈ 14–16`.
- **Asset Browser**: every top-level reusable asset and set collection is marked with `asset_mark()`.
- **Beveled shapes**: geometry is built from beveled boxes, cones, ico-spheres, and ribbon curves (`add_beveled_box`, `build_hair_mesh`) for a consistent stylized R6 look; no raw sharp cubes in final props.
- **Color conversion**: manifest colors are **sRGB floats `0..1`**. Blender materials convert to linear with exact piecewise **IEC 61966-2-1** (`exact_srgb_to_lin` in `build_assets.py`, matching `render_blender.py`). Do not pre-linearize values in `episode.json`.
- **Face textures**: flat-lit emission/alpha-blended plane (`Mat_Face`), zero shadows; `{eye_color}_{expr}.png` with `{eye_color}_{expr}_bandage.png` for bandaged variants. Missing color falls back to `dark_{expr}.png`.
- **Rig**: `BouxR6_Armature` bones are `Root`, `Torso`, `Head`, `Arm.L`, `Arm.R`, `Leg.L`, `Leg.R`; all animations/poses are defined as local Euler degrees on these bones.
- **No per-episode edits**: episodes reference shared assets by name; episode-specific bespoke geometry belongs in `tools/blender/build_assets.py` only when promoted for reuse.

## Character Archetypes

Defined in `tools/blender/render_blender.py` `ARCHETYPES`; override any field in `episode.json -> blender.characters.<id>`. Colors are sRGB `0..1` `[r, g, b]`.

| Archetype | Scale | Head scale | Hair | Eyes | Accessories | Palette (skin / hair / torso / sleeve / pants[/extra]) |
|---|---|---|---|---|---|---|
| `guy` | 1.0, 1.0, 1.0 | 1.0 | `hair_spiky` | `dark` | — | `[0.94,0.79,0.67]` / `[0.22,0.16,0.12]` / `[0.14,0.16,0.22]` / `[0.26,0.44,0.76]` / `[0.14,0.15,0.20]` |
| `girl` | 0.94, 0.94, 0.94 | 1.03 | `hair_long_wave` | `blue` | `acc_skirt` | `[0.96,0.82,0.72]` / `[0.46,0.26,0.16]` / `[0.95,0.94,0.96]` / `[0.88,0.42,0.58]` / `[0.16,0.18,0.26]` + skirt `[0.22,0.26,0.48]` |
| `dad` | 1.08, 1.08, 1.08 | 0.96 | `hair_slick` | `dark` | `acc_tie`, `acc_mustache` | `[0.91,0.75,0.62]` / `[0.20,0.15,0.12]` / `[0.92,0.94,0.96]` / `[0.20,0.26,0.36]` / `[0.16,0.18,0.24]` |
| `mom` | 0.97, 0.97, 0.97 | 1.0 | `hair_bun` | `green` | `acc_skirt` | `[0.95,0.80,0.69]` / `[0.36,0.20,0.12]` / `[0.96,0.92,0.86]` / `[0.26,0.58,0.52]` / `[0.18,0.22,0.28]` + skirt `[0.18,0.42,0.40]` |
| `grandpa` | 0.93, 0.93, 0.93 | 1.02 | `hair_slick` | `dark` | `acc_glasses`, `acc_beard`, `acc_cane` | `[0.92,0.78,0.68]` / `[0.82,0.83,0.86]` / `[0.48,0.36,0.26]` / `[0.44,0.32,0.22]` / `[0.24,0.22,0.20]` |
| `grandma` | 0.90, 0.90, 0.90 | 1.03 | `hair_bun` | `dark` | `acc_glasses`, `acc_skirt` | `[0.94,0.80,0.70]` / `[0.85,0.86,0.89]` / `[0.86,0.76,0.88]` / `[0.64,0.44,0.72]` / `[0.26,0.22,0.32]` + skirt `[0.44,0.30,0.52]` |
| `kid` | 0.74, 0.74, 0.74 | 1.14 | `hair_swept` | `gold` | `acc_cap`, `acc_backpack` | `[0.95,0.80,0.68]` / `[0.28,0.18,0.10]` / `[0.96,0.74,0.20]` / `[0.22,0.56,0.86]` / `[0.18,0.24,0.42]` + cap `[0.86,0.24,0.20]` |
| `baby` | 0.48, 0.48, 0.48 | 1.30 | `hair_swept` | `blue` | `acc_pacifier` | `[0.97,0.84,0.75]` / `[0.58,0.40,0.22]` / `[0.56,0.84,0.98]` × sleeve/pants; `hide_lapels: true` |

Color keys recognized in `colors`: `skin`, `hair`, `torso`, `sleeve`, `pants`, `skirt`, `cap`, `glow_cuff`, `shoe`. Optional character fields: `tier` (`lead`/`support`/`crowd`), `outfit` (one of 8 templates), `short_sleeve`, `brow_color`.

## Hairs (`rigs.blend` / `HairLibrary`)

`hair_spiky`, `hair_swept`, `hair_long_wave`, `hair_bob`, `hair_ponytail`, `hair_messy`, `hair_slick`, `hair_bun`

Drop-in UGC hair: place `<hair_style>.obj`, `.fbx`, `.glb`, or `.gltf` in `assets/blender/hair/` and reference the filename in `characters.<id>.hair`. It is imported, joined, placed at head anchor `(0, 0, 4.62)`, colored, and bone-parented to `Head`.

## Accessories (`rigs.blend` / `AccessoryLibrary`)

| Accessory | Bone | Anchor `[x, y, z]` | Color key override |
|---|---|---|---|
| `acc_glasses` | `Head` | `[0, 0, 4.62]` | — |
| `acc_mustache` | `Head` | `[0, 0, 4.62]` | `hair` |
| `acc_beard` | `Head` | `[0, 0, 4.62]` | `hair` |
| `acc_cap` | `Head` | `[0, 0, 4.62]` | `cap` |
| `acc_crown` | `Head` | `[0, 0, 4.62]` | — |
| `acc_pacifier` | `Head` | `[0, 0, 4.62]` | — |
| `acc_tie` | `Torso` | `[0, 0, 3.00]` | — |
| `acc_backpack` | `Torso` | `[0, 0, 3.00]` | — |
| `acc_skirt` | `Root` | `[0, 0, 2.00]` | `skirt` |
| `acc_cane` | `Arm.R` | `[-1.49, 0, 2.00]` | — |

## World Props (`world.blend` — 21 assets)

`env_tree_oak`, `env_tree_pine`, `env_bush`, `env_rock_cluster`, `env_flower_patch`, `env_cloud`, `env_house_small`, `env_house_two_story`, `env_shopfront`, `env_streetlamp`, `env_bench`, `env_fence`, `env_car`, `env_table`, `env_sofa`, `env_chair`, `env_desk_pc`, `env_tv_stand`, `env_mailbox`, `env_trashcan`, `env_dog`

- Nature (`NatureLibrary`): `env_tree_oak`, `env_tree_pine`, `env_bush`, `env_rock_cluster`, `env_flower_patch`, `env_cloud`
- Buildings (`BuildingLibrary`): `env_house_small`, `env_house_two_story`, `env_shopfront`
- Props (`PropLibrary`): `env_streetlamp`, `env_bench`, `env_fence`, `env_car`, `env_table`, `env_sofa`, `env_chair`, `env_desk_pc`, `env_tv_stand`, `env_mailbox`, `env_trashcan`, `env_dog`

Reference in `shot.props` with `asset`, optional `pos`, `yaw`, `scale` (number or 3-array), `color`. Assets starting with `env_` load from `world.blend`; everything else in `props` loads from `vfx.blend`.

## VFX & Story Props (`vfx.blend` — `VFXLibrary`)

- VFX (`shot.vfx`): `vfx_fireball`, `vfx_heal_ring`, `vfx_lightning`, `vfx_smoke_puff`
- Story props (`shot.props`): `prop_statue`, `prop_sword`, `prop_bed`, `prop_sign`

## Sets (`sets.blend` — 7 modular sets)

`set_arena`, `set_great_hall`, `set_infirmary`, `set_town_street`, `set_grass_stage`, `set_living_room`, `set_classroom`

Interaction props such as furniture (`env_sofa`, `env_table`, `env_tv_stand`) are placed on top of sets via `shot.props`.

## Faces (`assets/blender/faces/` — 90 PNGs)

- **Colors (5)**: `dark`, `red`, `blue`, `green`, `gold`
- **Expressions (15)**: `neutral`, `determined`, `smile`, `smirk`, `grin`, `angry`, `shout`, `shocked`, `worried`, `sad`, `cry`, `wince`, `blink`, `talk_a`, `talk_b`
- **Bandage variants**: `dark` only (`dark_<expr>_bandage.png`)
- **Pattern**: `{color}_{expr}.png` and `{color}_{expr}_bandage.png`; size `1024×1024` RGBA.
- **Layered v2 atlas (`assets/blender/faces/layers/`)**: 7 `base_brows`, 50 `eyes` (5 colors × 10 states), 11 `mouth`, 6 `fx`; composed by `tools/blender/face_compositor.py` in exact 4-layer Z-order; runtime cache in `assets/blender/faces/cache/` (gitignored).
- **v2 presets (14 + 3 legacy aliases)**: adds `ko` and `power` to legacy expressions.
- **Auto performance**: multi-frame Blender renders auto-blink and RMS lip-sync (`build_face_timeline_v2`), swapping only eyes/mouth and preserving the brow state; legacy `blink`, `talk_a`, `talk_b` textures remain in the 90-PNG atlas.

## Overlays (`assets/blender/overlays_preview/`)

8 primitives in `tools/overlays.py` wired into `assemble.py` via `episode.json -> overlays[]` and `<work>/choreo_events/*.json` (composited before captions, 9:16 + 16:9):

- `charge_bar` → `charge_bar.png`
- `hit_counter` → `hit_counter.png`
- `price_badge` → `price_badge.png`
- `ranking_card` → `ranking_card.png`
- `chapter_tag` → `chapter_tag.png`
- `speedlines_radial` → `speedlines_radial.png`
- `speedlines_horiz` → `speedlines_horiz.png`
- `impact_flash` → `impact_flash_sample.png`

Overlapping HUD intervals warn in `validate_episode.py` unless both cues set `"vs_pair": true`.

## Animations (`tools/blender/animations.py` — 20 clips)

| Loop clip | Period (frames @30fps) |
|---|---:|
| `idle_breathe` | 48 |
| `walk` | 24 |
| `run` | 16 |
| `sneak` | 36 |
| `talk` | 30 |
| `talk_excited` | 20 |
| `argue` | 18 |
| `wave` | 18 |
| `laugh` | 14 |
| `cry` | 22 |
| `nod` | 20 |
| `shake_head` | 20 |
| `sit_idle` | 48 |

One-shot clips (7): `jump_joy`, `shock_jump`, `punch`, `knockback`, `point_dramatic`, `power_up`, `bow`.

All 20 (sorted): `argue`, `bow`, `cry`, `idle_breathe`, `jump_joy`, `knockback`, `laugh`, `nod`, `point_dramatic`, `power_up`, `punch`, `run`, `shake_head`, `shock_jump`, `sit_idle`, `sneak`, `talk`, `talk_excited`, `walk`, `wave`.

Loop periods are divided by `anim_speed` (clamped `>= 0.25`). One-shots are stamped across `[f_start, f_end]`.

## Static Poses (13)

`relaxed`, `idle`, `hero_stand`, `walk_a`, `walk_b`, `run_a`, `run_b`, `punch`, `recoil`, `kneel`, `point`, `shock`, `crossed`

Used via `pose` (and optional `pose_end` for pose-to-pose interpolation) when no `anim` is set.

## Camera Moves (8)

`static`, `push_in`, `pull_out`, `pan_left`, `pan_right`, `orbit_subtle`, `impact_shake`, `handheld`

Used via `shot.cam_move` when `cam_end` is absent; explicit `cam_end` overrides `cam_move`.

## Lighting Moods (4)

`day`, `sunset`, `night`, `indoor` (`indoor` swaps the sun/rim rig for soft area key + fill lights).

## Voice Presets

| Preset | Voice | Lang | Speed | Tape | Min centroid rise | Role |
|---|---|---|---:|---:|---:|---|
| `narrator` | `am_adam` | `en-us` | 1.05 | 1.30 | 1.15x | Narrator |
| `hero` | `am_puck` | `en-us` | 1.00 | 1.20 | 1.10x | Hero |
| `friend` | `af_nicole` | `en-us` | 1.00 | 1.25 | 1.12x | Friend |
| `authority` | `bm_george` | `en-gb` | 0.98 | 1.10 | 1.03x | Authority |
| `elder` | `am_michael` | `en-us` | 0.98 | 1.05 | 1.03x | Elder |

## Procedural SFX (`tools/gen_audio.py` — 13 files)

`boom`, `scratch`, `ching`, `drop`, `sniff`, `squeak`, `puppy`, `oof_rev`, `dial`, `siren`, `shatter`, `rip`, `gasp`

All are 48 kHz mono 16-bit WAVs written to `<work>/audio/sfx/<name>.wav`.

## Music Beds (`tools/gen_audio.py` — 9 files)

`bed_numbers`, `bed_piano_soft`, `bed_ukulele`, `bed_violin`, `bed_drone`, `bed_organ`, `bed_club`, `bed_riser`, `bed_jingle`

Written to `<work>/audio/beds/<name>.wav`. `bed_numbers` and `bed_piano_soft` are full-length beds sized to `plan.total + 1.0`; the rest are sized to specific scene IDs (`S2`, `S3`, `S4`, `S5`, `S7`, `S9`, `S12` with fallback) — see caveats below.

## Regeneration Commands

```bash
# 90 legacy anime face PNGs -> assets/blender/faces/
python3 tools/make_anime_faces.py
# optional: python3 tools/make_anime_faces.py --colors dark,red,blue,green,gold --bandage-colors dark

# 4 .blend packs -> assets/blender/{rigs,world,vfx,sets}.blend
blender --background --python tools/blender/build_assets.py

# 8 overlay preview PNGs -> assets/blender/overlays_preview/
python3 tools/overlays.py
```

(Inside the project virtualenv use `.venv/bin/python` if available.)

## Repository Hygiene

`.gitignore` excludes `*.blend1`, `__pycache__/`, `.DS_Store`, `models/`, `.venv/`, `assets/blender/faces/cache/`, `episodes/*/choreo_events/`, and per-episode render/frame/audio temp directories. Shared `assets/` packs, episode `renders/`, `stills/`, and `audio/lines_txt/` stay tracked. Avoid committing Blender backup `.blend1` files.

## Known Caveats

- **`vfx_fireball_core` child**: `vfx_fireball_core` is linked to `vfx_fireball` in `vfx.blend`; the current `render_blender.py` `append_object('vfx_fireball')` does not automatically append the separate child (tracked in `docs/roadmap.md` P1-2). Do not reference `vfx_fireball_core` directly in manifest.
- **Shared overwrite**: `build_assets.py` and `make_anime_faces.py` overwrite the shared `.blend` packs and PNGs in place. Coordinate before regenerating (see concurrent-agent lock protocol in project instructions) and never edit shared packs during an active episode render.
- **Hair dir drop-ins**: `assets/blender/hair/` is intentionally empty except `.gitkeep`; custom `.obj`/`.fbx`/`.glb` hair is resolved by exact filename in `characters.<id>.hair` before falling back to `rigs.blend` presets. Keep drop-in names distinct from the 8 built-in hair names.
- **Blender 5.x compositor**: `render_blender.py` uses `scene.compositing_node_group` on Blender 5.0+ and falls back to legacy `scene.node_tree` for older builds.
- **`env_cloud` origin**: cloud geometry is authored at `Z ≈ 6` and expected to be positioned at `z ≈ 14–16`.
