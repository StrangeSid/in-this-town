# Cast & staging recipes — shot grammar and rule effects in valid `episode.json`

Everything here is staged with today's schema (`blender.shots[]`) and names verified against [../assets/catalog.json](../assets/catalog.json): sets `set_arena`/`set_great_hall`/`set_infirmary`/`set_town_street`/`set_grass_stage`/`set_living_room`/`set_classroom`; moods `day`/`sunset`/`night`/`indoor`; anims (20) `idle_breathe walk run sneak talk talk_excited argue wave laugh cry nod shake_head sit_idle jump_joy shock_jump punch knockback point_dramatic power_up bow`; poses `relaxed idle hero_stand walk_a walk_b run_a run_b punch recoil kneel point shock crossed`; faces `neutral determined smile smirk grin angry shout shocked worried sad cry wince blink talk_a talk_b` × eye colours `dark red blue green gold`; `env_*` world props, `prop_*` props, `vfx_*` effects; `cam_move` ∈ `static push_in pull_out pan_left pan_right orbit_subtle impact_shake handheld`.

Conventions `[documented]`: figures ~5 units tall (head anchor z≈4.62), camera works from −Y, characters yaw ≈0–25° face the lens, `look` z≈3.0 = chest-up framing. Lens/fstop values are starting presets `[inferred]` — confirm with stills (`episodes/00-asset-catalog/`). Face carries the base expression for the whole shot; swap faces across shots, 1 frame before the body reaction `[measured]`.

## 7 shot-grammar templates

| # | Template (winning-film job) | lens / fstop | `cam_start` pattern | `cam_move` | Cast combo |
|---|---|---|---|---|---|
| 1 | Frontal hero + rule hook — rule action big in shot 1 | 45 / 0 blocky lane (2.8 soft lane) | `[0,-7,3.4]` look `[0,0,3.1]` | `push_in` | Lead centre `anim: talk`, `face: determined`, `pose: hero_stand` fallback; `prop_sign` beside |
| 2 | High/wide establishing — place + crowd geography in first 2 s | 28 / 0 | `[0,-16,10]` look `[0,2,1.5]` | `orbit_subtle` (or `push_in`) | Extras `anim: walk`/`idle_breathe`, `face: neutral`; lead enters late in shot |
| 3 | Reaction punch-in — face after rule lands | 60 / 0 (2.0 soft) | `[0.4,-4.2,3.6]` look `[0,0,3.4]` | `impact_shake` | `face: shocked`, `pose: shock`/`recoil`, `anim: shock_jump` |
| 4 | Insert / prop CU — named object, clock, counter, jar | 65 / 0 (2.0 soft) | tight on prop, e.g. `[0,-3.5,2.2]` look prop pos | `static` | No cast, or hand-side character edge-of-frame `pose: point` |
| 5 | Low-angle hero/monster — dominance/awe | 32 / 0 (2.8 soft) | `[0,-6,0.8]` look `[0,0,3.8]` | `push_in` | `pose: hero_stand`, `face: angry` hero / `shocked` witness; monster = scaled dark twin (recipe 3 below) |
| 6 | High-angle geometry — sinking, crowds, layouts | 35 / 0 | `[0,-9,11]` look `[0,0,0.5]` | `static` or `orbit_subtle` | Root-offset staging (z<0 sinks); crowd `anim: wave`/`idle_breathe` |
| 7 | Two-shot / group dialogue — quote lines land here | 40 / 0 | `[0,-10,4.2]` look `[0,0,3.0]` | `static` (cut between speakers) | Facing pair yaws ±20°, speaker `anim: talk`, listener `face: worried`/`smile`, `anim: idle_breathe` |

Cut discipline `[measured]`: new size or angle every shot, cuts on word onsets, median shot 1.0–1.4 s, no shot >2.2 s without a purposeful hold; punchline hold ≥1 s.

## 8 rule-effect staging recipes

Each snippet is one `blender.shots[]` entry. Twin character definitions (`hero_ice`, `hero_gold`, `shadow`) go in `blender.characters` — per-shot colour overrides don't exist in today's schema `[documented]`. "Future" = needs asset/roadmap support (weather, dynamic HUD counters, tint transitions, emissive eyes); overlays wiring is roadmap P1-3 in [../docs/roadmap.md](../docs/roadmap.md).

### 1. `sink` — every lie sinks you (cafeteria template)

Today: root-offset trick — legs below floor (z<0), floor line reads at waist/chin; camera drops to floor level as sink deepens.

```json
{
  "id": "S1",
  "set": "set_classroom",
  "mood": "day",
  "duration": 3.0,
  "characters": [
    {"id": "hero", "pos": [0, 0, -1.5], "yaw": 10, "face": "worried", "anim": "talk", "talking": true},
    {"id": "friend", "pos": [1.8, 0.6, 0], "yaw": -25, "face": "shocked", "pose": "kneel"}
  ],
  "props": [
    {"asset": "env_table", "pos": [0, 2.2, 0]},
    {"asset": "env_chair", "pos": [-2.5, 2.0, 0]},
    {"asset": "env_chair", "pos": [2.5, 2.0, 0]}
  ],
  "cam_start": {"pos": [0, -7.5, 1.6], "look": [0, 0, 2.6], "lens": 42, "fstop": 0},
  "cam_move": "push_in"
}
```

Cafeteria has no dedicated set — `set_classroom` + desk dressing is today's nearest kit `[inferred]`. Future: true floor-swallow animation/particles; today deepen z-offset across shots (−0.8 → −1.5 → −2.2).

### 2. `shadow-double` — your shadow stays behind

Today: a second character entry in near-black colours seated on the bench; red timer conveyed by successive `prop_sign` shots + captions. No shadow material exists yet.

```json
{
  "id": "S2",
  "set": "set_town_street",
  "mood": "night",
  "duration": 2.5,
  "characters": [
    {"id": "shadow", "pos": [0, 0.8, 0], "yaw": 15, "face": "neutral", "anim": "sit_idle"},
    {"id": "hero", "pos": [2.2, -0.4, 0], "yaw": -30, "face": "shocked", "anim": "idle_breathe"}
  ],
  "props": [
    {"asset": "env_bench", "pos": [0, 1.2, 0]},
    {"asset": "env_streetlamp", "pos": [-4, 2, 0]},
    {"asset": "prop_sign", "pos": [3.5, 2.5, 0], "yaw": -10}
  ],
  "cam_start": {"pos": [0.5, -8, 3.2], "look": [0.5, 0.4, 2.2], "lens": 40, "fstop": 0},
  "cam_move": "push_in"
}
```

`shadow` definition: `archetype: guy`, `hair: hair_messy`, `eye_color: dark`, colours all near-black (`skin/hair/torso/sleeve/pants` ≈ [0.06,0.06,0.08]). Future: silhouette/shadow material + dynamic countdown HUD (static sign + caption numbers until then).

### 3. `tall-monster` — something tall in the fog

Today: scaled-up dark `dad` twin, red iris faces, pine dressing at night. Fog/ash particles and emissive eyes are future support.

```json
{
  "id": "S3",
  "set": "set_grass_stage",
  "mood": "night",
  "duration": 2.8,
  "characters": [
    {"id": "monster", "pos": [0, 3.5, 0], "yaw": 0, "face": "angry", "pose": "hero_stand"},
    {"id": "hero", "pos": [-1.2, -1, 0], "yaw": 20, "face": "shocked", "anim": "idle_breathe"}
  ],
  "props": [
    {"asset": "env_tree_pine", "pos": [-6, 5, 0]},
    {"asset": "env_tree_pine", "pos": [6, 6, 0]},
    {"asset": "env_rock_cluster", "pos": [3, 1, 0]},
    {"asset": "prop_sign", "pos": [4.5, 3.2, 0], "yaw": -15}
  ],
  "cam_start": {"pos": [0, -7, 1.0], "look": [0, 1, 4.2], "lens": 32, "fstop": 0},
  "cam_move": "pull_out"
}
```

`monster` definition: `archetype: dad`, `scale: [1.25, 1.25, 1.7]`, `hair: hair_messy`, `eye_color: red`, dark colours. Pull-out sells scale against the small hero. Future: fog volume, emissive red eyes (red iris decals exist today).

### 4. `countdown-HUD` — MIN 1…10 / 59-second lab timer

Today: no dynamic counter in the renderer. Stage the number as a readable sign per shot + caption/SFX word cues; check the catalog `hit_counter` overlay generator exists but is **not wired into assembly yet** (roadmap P1-3) `[documented]`. Static-sign staging:

```json
{
  "id": "S4",
  "set": "set_infirmary",
  "mood": "indoor",
  "duration": 2.0,
  "characters": [
    {"id": "hero", "pos": [0, 0, 0], "yaw": 12, "face": "worried", "anim": "idle_breathe"}
  ],
  "props": [
    {"asset": "prop_sign", "pos": [0, 1.5, 3.4]},
    {"asset": "env_desk_pc", "pos": [-3.5, 2.5, 0], "yaw": -15},
    {"asset": "env_table", "pos": [3, 2, 0]}
  ],
  "cam_start": {"pos": [0, -6.5, 3.4], "look": [0, 0.3, 3.0], "lens": 45, "fstop": 0},
  "cam_move": "static"
}
```

Future: dynamic HUD counter asset + overlay wiring; until then never fake it with an invalid prop name.

### 5. `turn-to-ice` — freezes solid in the snow

Today: twin character entry with ice-blue palette; `shocked`→`neutral` face swap across the cut sells the freeze. Snowfall particles are future support.

```json
{
  "id": "S5",
  "set": "set_town_street",
  "mood": "day",
  "duration": 2.5,
  "characters": [
    {"id": "hero_ice", "pos": [0, 0, 0], "yaw": 8, "face": "neutral", "pose": "crossed"},
    {"id": "friend", "pos": [2.4, -0.5, 0], "yaw": -35, "face": "shout", "anim": "point_dramatic"}
  ],
  "props": [
    {"asset": "env_house_small", "pos": [-9, 7, 0]},
    {"asset": "env_tree_pine", "pos": [8, 6, 0]},
    {"asset": "env_bench", "pos": [-5, 1, 0]}
  ],
  "cam_start": {"pos": [0, -8, 3.6], "look": [0, 0, 3.0], "lens": 42, "fstop": 0},
  "cam_move": "push_in"
}
```

`hero_ice` = lead's definition with colours shifted cold (`skin` [0.75,0.85,0.95], `torso`/`sleeve` pale blue, `hair` icy white-blue). Future: animated tint transition + snow particles.

### 6. `turn-to-gold` — brag turns it solid gold

Today: twin gold-palette entry; `props[].color` tints the car gold in the CU insert (template 4), wide group shot holds the tableau.

```json
{
  "id": "S6",
  "set": "set_town_street",
  "mood": "day",
  "duration": 2.5,
  "characters": [
    {"id": "hero_gold", "pos": [0, 0, 0], "yaw": 0, "face": "neutral", "pose": "hero_stand"},
    {"id": "friend", "pos": [2.6, -0.6, 0], "yaw": -30, "face": "shocked", "anim": "idle_breathe"}
  ],
  "props": [
    {"asset": "env_car", "pos": [-1.5, 2.5, 0], "yaw": 80, "color": [0.88, 0.66, 0.18]},
    {"asset": "env_house_two_story", "pos": [8, 8, 0]},
    {"asset": "env_fence", "pos": [0, 5, 0]}
  ],
  "cam_start": {"pos": [0, -11, 5.5], "look": [0, 0.8, 2.4], "lens": 34, "fstop": 0},
  "cam_move": "push_in"
}
```

`hero_gold` = lead's definition with gold colours (`skin` [0.9,0.72,0.3], `torso`/`sleeve` [0.85,0.62,0.15], `pants` [0.7,0.5,0.12]). Gold `glow_cuff` colour key exists for sparkle accents `[documented]`. Future: animated material transition + ash particles.

### 7. `floor-swallow/glitch` — whisper, floor opens, lab glitches

Today: hard cut between sets sells the teleport (library classroom → white `set_infirmary` lab); `vfx_smoke_puff` burst + `impact_shake` sells the swallow. Screen-glitch effect is future support.

```json
{
  "id": "S7",
  "set": "set_infirmary",
  "mood": "indoor",
  "duration": 2.2,
  "characters": [
    {"id": "hero", "pos": [0, 0.5, 0], "yaw": 15, "face": "shocked", "anim": "shock_jump"},
    {"id": "dad", "pos": [2.8, 1.2, 0], "yaw": -25, "face": "determined", "anim": "idle_breathe"}
  ],
  "props": [
    {"asset": "env_desk_pc", "pos": [-3, 2.5, 0], "yaw": -10},
    {"asset": "env_table", "pos": [0, 3.5, 0]}
  ],
  "vfx": [
    {"asset": "vfx_smoke_puff", "pos": [0, 0.5, 1.5], "scale": 1.4}
  ],
  "cam_start": {"pos": [0, -7, 3.8], "look": [0, 0.6, 2.8], "lens": 40, "fstop": 0},
  "cam_move": "impact_shake"
}
```

Glitch timing trick until `screen_fx` exists: 1-frame `static` insert shot + `vfx_lightning` accent, then back on hero. Future: glitch/screen-space effects, true floor opening.

### 8. `party-vs-solo` — everybody parties except me (huss)

Today: alternating group-dance shots (varied anims/faces, nobody synced) with solo hero shots on the same court set. There is **no basketball asset in the catalog** — stage the solo beat with empty-hand `idle_breathe`/`walk`, don't invent a prop name.

```json
{
  "id": "S8",
  "set": "set_arena",
  "mood": "night",
  "duration": 2.4,
  "characters": [
    {"id": "friend", "pos": [-2.4, 1.5, 0], "yaw": 20, "face": "grin", "anim": "wave"},
    {"id": "girl", "pos": [0, 2.2, 0], "yaw": 0, "face": "smile", "anim": "jump_joy"},
    {"id": "kid", "pos": [2.4, 1.5, 0], "yaw": -20, "face": "grin", "anim": "laugh"},
    {"id": "hero", "pos": [0, -1.5, 0], "yaw": 5, "face": "sad", "anim": "idle_breathe"}
  ],
  "props": [
    {"asset": "env_streetlamp", "pos": [-6, 4, 0]},
    {"asset": "env_streetlamp", "pos": [6, 4, 0]},
    {"asset": "env_bench", "pos": [5, -1, 0]}
  ],
  "cam_start": {"pos": [0, -11, 6], "look": [0, 0.8, 2.2], "lens": 34, "fstop": 0},
  "cam_move": "orbit_subtle"
}
```

Solo cutaway: template 1 framing on `hero` alone, `face: determined`, `anim: walk` with `pos_end` crossing the court. Future: ball/sport props, crowd-dance loops.

## Silhouette recipes (Rule #284: distinct visual IDs, no name overlays)

Identify characters by look, never by on-screen name labels. Lead vs background must read at thumbnail size `[inferred]` from winning-film practice `[measured]`.

| Role | Archetype base | Hair | Eyes | Accessories | Colour job |
|---|---|---|---|---|---|
| Lead hero | `guy` or `girl` | `hair_spiky` / `hair_long_wave` | `dark` / `blue` | none (clean silhouette) | One saturated signature torso colour, repeated every episode |
| Sidekick | `kid` (or `girl`) | `hair_swept` | `gold` / `green` | `acc_cap` or `acc_backpack` (one only) | Complementary second colour; smaller scale reads younger |
| Authority | `dad` | `hair_slick` | `dark` | `acc_tie` + `acc_glasses` | Muted navy/charcoal torso, white shirt cue |
| Elder | `grandpa` / `grandma` | `hair_slick` / `hair_bun` (greys) | `dark` | `acc_glasses` + `acc_beard` / `acc_skirt`, `acc_cane` for grandpa | Warm brown / dusty purple, stooped scale slightly <1.0 height |
| Kid | `kid` | `hair_swept` | `gold` | `acc_cap` + `acc_backpack` | Bright primary mix, big-head archetype (head_scale 1.16) |
| Background extra | `guy` / `girl` / `mom` variants | `hair_messy` / `hair_bob` / `hair_ponytail` | `dark` / `green` | none, or `acc_skirt` only | Desaturated/muted palettes, no signature colour, simple faces (`neutral`/`smile`) |

Rules of thumb `[inferred]`: leads get the only saturated torso in frame and the cleanest hair silhouette; extras never share the lead's hair+top-colour combo; authority/elder read by accessory stack (tie/glasses/beard/cane), not by face colour. All archetype defaults, hairs, and accessories above are catalog entries in [../assets/catalog.json](../assets/catalog.json) `[documented]`.
