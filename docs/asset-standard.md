# Asset Standard

> [!NOTE] Verified external animated packs: [`external-assets-catalog.md`](external-assets-catalog.md), machine list [`../assets/external/sources.json`](../assets/external/sources.json), helper [`../scripts/list_external_assets.py`](../scripts/list_external_assets.py) (`make external`). Never bypass CAPTCHAs/anti-bot/login walls for gated sources.

Authoritative machine registry: [`assets/catalog.json`](../assets/catalog.json). Episodes select and configure these assets via `episode.json`; they do not rebuild infrastructure. Pack usage notes live in [`assets/README.md`](../assets/README.md).

## Invariants

- Every top-level asset in the `.blend` packs is marked with Blender's `asset_mark()` and normalized to origin `(0, 0, 0)`.
- Colors in manifests are **sRGB `0..1`** and converted to linear via `c ** 2.2` in the renderer.
- Character color/hair/accessory/eye/bandage fields live only in `blender.characters.<id>`; per-shot character entries override only staging/acting fields.
- `props` routing: names starting with `env_` load from `world.blend`; all other props load from `vfx.blend`.
- Never regenerate shared `.blend` packs while another worker is rendering from them (Rule #283). Regeneration rewrites whole files.

## Blender asset packs (`assets/blender/`)

| Pack | Marked collections | Contents |
|---|---|---|
| [`rigs.blend`](../assets/blender/rigs.blend) | `BouxR6` (asset), `HairLibrary`, `AccessoryLibrary` | R6 character rig, 8 hair meshes, 10 snap-on accessories |
| [`world.blend`](../assets/blender/world.blend) | `NatureLibrary`, `BuildingLibrary`, `PropLibrary` | 21 environment/building/interior assets |
| [`vfx.blend`](../assets/blender/vfx.blend) | `VFXLibrary` | 4 VFX + 4 props |
| [`sets.blend`](../assets/blender/sets.blend) | 7 marked set collections | 7 modular staging sets |
| [`faces/`](../assets/blender/faces/) | — | 90 anime face PNGs, 1024×1024 RGBA |
| [`hair/`](../assets/blender/hair/) | — | Drop-in UGC hair folder (`.obj`/`.fbx`/`.glb`/`.gltf`; empty by default) |
| [`overlays_preview/`](../assets/blender/overlays_preview/) | — | Preview images for 4 of 5 overlay generators (`speedlines_horiz` has no committed preview) |

### Rig `BouxR6`

- Armature object `BouxR6_Rig`, armature data `BouxR6_Armature`.
- 7 bones: `Root`, `Torso`, `Head`, `Arm.L`, `Arm.R`, `Leg.L`, `Leg.R`.
- Meshes: `Torso`, `LapelL`, `LapelR`, `Collar`, `Head`, `Face` (material `Mat_Face`, node `FaceTexture`), `ArmL`, `ArmR`, `LegL`, `LegR`, `GlowCuff`.
- `bandage` swaps the face texture to the bandaged variant; `hide_lapels` skips lapel meshes (used by `baby`).

### 8 Character archetypes (`blender.characters.<id>.archetype`)

Defaults live in `tools/blender/render_blender.py` (`ARCHETYPES`) and `assets/catalog.json`. Any field can be overridden per character: `scale`, `head_scale`, `hair`, `eye_color`, `bandage`, `accessories`, `hide_lapels`, `colors`.

| Archetype | Default hair | Eye color | Signature accessories |
|---|---|---|---|
| `guy` | `hair_spiky` | `dark` | — |
| `girl` | `hair_long_wave` | `blue` | `acc_skirt` |
| `dad` | `hair_slick` | `dark` | `acc_tie`, `acc_mustache` |
| `mom` | `hair_bun` | `green` | `acc_skirt` |
| `grandpa` | `hair_slick` | `dark` | `acc_glasses`, `acc_beard`, `acc_cane` |
| `grandma` | `hair_bun` | `dark` | `acc_glasses`, `acc_skirt` |
| `kid` | `hair_swept` | `gold` | `acc_cap`, `acc_backpack` |
| `baby` | `hair_swept` | `blue` | `acc_pacifier` (+ `hide_lapels`) |

Color keys available under `colors`: `skin`, `hair`, `torso`, `sleeve`, `pants`, `skirt`, `cap`, `glow_cuff`.

### 8 Hair meshes (`HairLibrary`)

| Asset | Style |
|---|---|
| `hair_spiky` | Short upward spikes |
| `hair_swept` | Side-swept fringe |
| `hair_long_wave` | Long wavy volume |
| `hair_bob` | Chin-length bob |
| `hair_ponytail` | Pulled-back ponytail |
| `hair_messy` | Tousled mop |
| `hair_slick` | Slicked/neat |
| `hair_bun` | Top/back bun |

**Drop-in UGC hair**: place `.obj`, `.fbx`, `.glb`, or `.gltf` files in `assets/blender/hair/` and set `"hair": "<filename>"` in `blender.characters.<id>`. The folder ships empty (`.gitkeep`) so the standard remains self-contained. See [`assets/README.md`](../assets/README.md) for loading details.

### 10 Accessories (`AccessoryLibrary`) and bone anchors

| Accessory | Bone | Anchor `[x, y, z]` |
|---|---|---|
| `acc_glasses`, `acc_mustache`, `acc_beard`, `acc_cap`, `acc_crown`, `acc_pacifier` | `Head` | `[0, 0, 4.62]` |
| `acc_tie`, `acc_backpack` | `Torso` | `[0, 0, 3.00]` |
| `acc_skirt` | `Root` | `[0, 0, 2.00]` |
| `acc_cane` | `Arm.R` | `[-1.49, 0, 2.00]` |

### 21 World assets (`world.blend`)

| Library | Assets |
|---|---|
| `NatureLibrary` | `env_tree_oak`, `env_tree_pine`, `env_bush`, `env_rock_cluster`, `env_flower_patch`, `env_cloud` |
| `BuildingLibrary` | `env_house_small`, `env_house_two_story`, `env_shopfront` |
| `PropLibrary` | `env_streetlamp`, `env_bench`, `env_fence`, `env_car`, `env_table`, `env_sofa`, `env_chair`, `env_desk_pc`, `env_tv_stand`, `env_mailbox`, `env_trashcan`, `env_dog` |

### 4 VFX + 4 props (`vfx.blend`)

| Kind | Assets |
|---|---|
| VFX | `vfx_fireball` (linked child `vfx_fireball_core`; current renderer does **not** auto-append the child), `vfx_heal_ring`, `vfx_lightning`, `vfx_smoke_puff` |
| Props | `prop_statue`, `prop_sword`, `prop_bed`, `prop_sign` |

### 7 Sets (`sets.blend`)

`set_arena`, `set_great_hall`, `set_infirmary`, `set_town_street` (default), `set_grass_stage`, `set_living_room`, `set_classroom`.

## 2D faces

### Anime face atlas (`assets/blender/faces/`, primary)

- 90 PNGs, 1024×1024 RGBA, generated by `tools/make_anime_faces.py`.
- Naming: `<iris_color>_<expression>.png`, plus `dark_<expression>_bandage.png` for bandaged variants.
- Iris colors (5): `dark`, `red`, `blue`, `green`, `gold`.
- Expressions (15): `neutral`, `determined`, `smile`, `smirk`, `grin`, `angry`, `shout`, `shocked`, `worried`, `sad`, `cry`, `wince`, `blink`, `talk_a`, `talk_b`.
- Runtime face performance: natural 3-frame blink every `78 + (seed % 23)` frames; talking cycles `(rel // 3) % 5` through `talk_a` / `talk_b` / base expression.

### Legacy Roblox Studio faces (`faces/`, root)

- 28 PNGs: `m_*` / `f_*` × 14 expressions (`neutral`, `smile`, `grin`, `laugh`, `cry`, `sad`, `worried`, `angry`, `shocked`, `smirk`, `blink`, `talk_a`, `talk_b`, `talk_c`), plus legacy `screen_*` images (e.g. `screen_face.png`, `screen_cry.png`, `screen_cry2.png`).
- Used only by the secondary/legacy Studio route (`tools/make_faces.py`, `tools/stills.py`, `tools/luau/boux_lib.lua`). `make_faces.py` does not generate `screen_face.png`; treat `screen_*` as static legacy assets.

## 20 Standardized animations (`tools/blender/animations.py`)

### Loop clips (13; period in frames at `anim_speed = 1.0`)

| Clip | Period | Clip | Period |
|---|---:|---|---:|
| `idle_breathe` | 48 | `talk` | 30 |
| `walk` | 24 | `talk_excited` | 20 |
| `run` | 16 | `argue` | 18 |
| `sneak` | 36 | `wave` | 18 |
| `sit_idle` | 48 | `laugh` | 14 |
| `cry` | 22 | `nod` | 20 |
| `shake_head` | 20 | | |

### One-shot clips (7)

`jump_joy`, `shock_jump`, `punch`, `knockback`, `point_dramatic`, `power_up`, `bow`.

Usage rules: valid `anim` takes precedence over `pose`/`pose_end`; `pose_end` applies only when no valid `anim` is set. `talking` defaults true for `talk`, `talk_excited`, and `argue`. See [animation-and-cinematography.md](animation-and-cinematography.md).

### 13 Static poses (`POSE_PRESETS`)

`relaxed`, `idle`, `hero_stand`, `walk_a`, `walk_b`, `run_a`, `run_b`, `punch`, `recoil`, `kneel`, `point`, `shock`, `crossed`.

### 8 Camera presets (`cam_move`)

`static`, `push_in`, `pull_out`, `pan_left`, `pan_right`, `orbit_subtle`, `impact_shake`, `handheld`. Arbitrary motion uses `cam_start` + `cam_end`; a valid `cam_end` ignores `cam_move`.

### 4 Lighting moods (`mood`)

`day`, `sunset`, `night`, `indoor` (soft area key/fill, no hotspots).

## 5 2D overlay generators (`tools/overlays.py`)

| Generator | Purpose |
|---|---|
| `speedlines_radial()` | Radial anime action lines around frame edges |
| `speedlines_horiz()` | Horizontal anime dash lines |
| `charge_bar(total=8, active=5)` | Draining charge/health HUD bar |
| `hit_counter("3")` | Pop-in outlined hit counter |
| `ranking_card(title, rows)` | Full-screen ranking/stat card |

Previews live in `assets/blender/overlays_preview/`. Current generators are manual and not yet wired into `assemble.py` ([roadmap.md](roadmap.md)).

## Voice, SFX & beds

### Kokoro voice presets (`episode.json -> cast`)

Local Kokoro ONNX only (`models/kokoro-v1.0.onnx`, `models/voices-v1.0.bin` in the repo root, gitignored weights). Tape speed uses FFmpeg `asetrate + aresample`; **never** `atempo`. Distinct voices for narrator vs characters (Rule #285).

| Role | Voice | Language | Base speed | Tape | Centroid rise target |
|---|---|---|---:|---:|---|
| `narrator` | `am_adam` | `en-us` | `1.05` | `1.30` | `>= 1.15x` (hard gate) |
| `hero` | `am_puck` | `en-us` | `1.00` | `1.20` | `>= 1.10x` |
| `friend` | `af_nicole` | `en-us` | `1.00` | `1.25` | `>= 1.12x` |
| `authority` / elder | `bm_george` (`en-gb`) or `am_michael` | `en-gb` / `en-us` | `0.98` | `1.05–1.10` | `>= 1.03x` |

Ep1 examples also cast `af_heart`, `am_echo`, and `af_bella`. Full rules: [voice-and-audio.md](voice-and-audio.md).

### 13 Procedural SFX (`tools/gen_audio.py`, 48 kHz mono 16-bit WAV → `audio/sfx/<name>.wav`)

`boom`, `scratch`, `ching`, `drop`, `sniff`, `squeak`, `puppy`, `oof_rev`, `dial`, `siren`, `shatter`, `rip`, `gasp`.

### 9 Procedural music beds (`audio/beds/<name>.wav`)

`bed_numbers`, `bed_piano_soft`, `bed_ukulele`, `bed_violin`, `bed_drone`, `bed_organ`, `bed_club`, `bed_riser`, `bed_jingle`.

Use manifest filenames with extension (e.g. `"file": "bed_numbers.wav"`). `gen_audio.py` currently keys several bed lengths to Ep1 scene IDs (`S2,S3,S4,S5,S7,S9,S12`); see [roadmap.md](roadmap.md) before adding beds to new episodes.

## Adding or regenerating assets safely

1. **Claim the asset lock.** Confirm with the user/team that no agent is rendering or editing shared packs (Rule #283).
2. **Never hand-edit `.blend` files** as the source of truth: edit [`tools/blender/build_assets.py`](../tools/blender/build_assets.py) (packs) or [`tools/make_anime_faces.py`](../tools/make_anime_faces.py) (faces), then regenerate.
3. **Regenerate commands** (run from the repo root):
   ```bash
   .venv/bin/python tools/make_anime_faces.py
   blender --background --python tools/blender/build_assets.py
   ```
4. **Update registry and catalog preview.** Add the new asset to [`assets/catalog.json`](../assets/catalog.json) (name, pack/collection, type, anchor if applicable), update [`assets/README.md`](../assets/README.md) and this file, then refresh the catalog episode with:
   ```bash
   blender --background --python tools/blender/render_blender.py -- --work episodes/00-asset-catalog --stills-only
   ```
5. **Verify** renders with `episodes/00-asset-catalog` and the animation showcase in `episodes/00-anim-showcase/`; inspect stills against the 7-point gate in [qa-gates.md](qa-gates.md).

Asset loading details and pack listings: [`assets/README.md`](../assets/README.md) · Schema validation: [`schemas/episode.schema.json`](../schemas/episode.schema.json) · Skill reference: [`skills/in-this-town/references/blender.md`](../skills/in-this-town/references/blender.md)
