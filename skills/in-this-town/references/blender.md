# Stage 3 (Primary) — Blender EEVEE & Asset Library

Canonical asset conventions: [`docs/asset-standard.md`](../../../docs/asset-standard.md) · Animation & cinematography: [`docs/animation-and-cinematography.md`](../../../docs/animation-and-cinematography.md). Machine-readable registry: [`assets/catalog.json`](../../../assets/catalog.json).

Manifest-driven **Blender EEVEE** renders replace static Studio stills: headless, animated, shallow DoF, bloom, 3D anime hair, shared packs. Supports `9:16` (`1080x1920`) and `16:9` (`1920x1080`) on Blender 5.x (4.x fallback path).

## One-Time Setup

1. **Blender 5.x** (Apple Silicon): `brew install --cask blender` (or ensure `blender` on `PATH`).
2. **Anime face textures** (90 PNGs → `assets/blender/faces/`):
   `python3 tools/make_anime_faces.py` (`--colors dark,red,blue,green,gold`, `--bandage-colors dark`).
3. **Shared 3D packs** (run once or after editing `build_assets.py`):
   `blender --background --python tools/blender/build_assets.py` → `assets/blender/{rigs,world,vfx,sets}.blend`.
4. **Overlay previews** (optional): `python3 tools/overlays.py` → `assets/blender/overlays_preview/`.

> Shared packs are read-only per episode. Never regenerate or edit them while another agent uses them.

## Asset Pack Tables

| Pack | Collections | Exact contents |
|---|---|---|
| `rigs.blend` | `BouxR6`, `HairLibrary`, `AccessoryLibrary` | `BouxR6_Rig` (`BouxR6_Armature`; bones `Root`, `Torso`, `Head`, `Arm.L`, `Arm.R`, `Leg.L`, `Leg.R`), 8 hairs, 10 accessories |
| `world.blend` | `NatureLibrary`, `BuildingLibrary`, `PropLibrary` | 21 props (below) |
| `vfx.blend` | `VFXLibrary` | 4 VFX + 4 story props |
| `sets.blend` | 7 set collections | `set_arena`, `set_great_hall`, `set_infirmary`, `set_town_street`, `set_grass_stage`, `set_living_room`, `set_classroom` |
| `faces/` | — | 90 PNGs = 5 eye colors × 15 expressions + 15 `dark_*_bandage` variants |

**21 world props (`world.blend`)**: `env_tree_oak`, `env_tree_pine`, `env_bush`, `env_rock_cluster`, `env_flower_patch`, `env_cloud`, `env_house_small`, `env_house_two_story`, `env_shopfront`, `env_streetlamp`, `env_bench`, `env_fence`, `env_car`, `env_table`, `env_sofa`, `env_chair`, `env_desk_pc`, `env_tv_stand`, `env_mailbox`, `env_trashcan`, `env_dog`.

**VFX**: `vfx_fireball` (has child `vfx_fireball_core`; child not auto-appended), `vfx_heal_ring`, `vfx_lightning`, `vfx_smoke_puff`.
**Story props (`vfx.blend`)**: `prop_statue`, `prop_sword`, `prop_bed`, `prop_sign`.

**8 hairs**: `hair_spiky`, `hair_swept`, `hair_long_wave`, `hair_bob`, `hair_ponytail`, `hair_messy`, `hair_slick`, `hair_bun`. Optional drop-in UGC `.obj`/`.fbx`/`.glb`/`.gltf` in `assets/blender/hair/` referenced by filename.

**10 accessories (`bone @ anchor`)**: `acc_glasses`, `acc_mustache`, `acc_beard`, `acc_cap`, `acc_crown`, `acc_pacifier` → `Head @ [0,0,4.62]`; `acc_tie`, `acc_backpack` → `Torso @ [0,0,3.00]`; `acc_skirt` → `Root @ [0,0,2.00]`; `acc_cane` → `Arm.R @ [-1.49,0,2.00]`.

**Faces (`1024x1024` RGBA)**: colors `dark`, `red`, `blue`, `green`, `gold`; expressions `neutral`, `determined`, `smile`, `smirk`, `grin`, `angry`, `shout`, `shocked`, `worried`, `sad`, `cry`, `wince`, `blink`, `talk_a`, `talk_b`; bandage variants for `dark` only (`dark_<expr>_bandage.png`).

## Archetypes (8)

Set `"archetype": "<name>"` in `episode.json -> blender.characters.<id>`; override any field (`scale`, `head_scale`, `hair`, `eye_color`, `bandage`, `accessories`, `hide_lapels`, `colors`). Colors are sRGB `0..1` triplets converted to linear via `c**2.2` in shaders.

`guy`, `girl`, `dad`, `mom`, `grandpa`, `grandma`, `kid`, `baby` (full default scales, hair, eyes, accessories, palettes in `assets/catalog.json -> archetypes`).

Color keys: `skin`, `hair`, `torso`, `sleeve`, `pants`, `skirt`, `cap`, `glow_cuff`.

## Animations (20), Poses (13), Camera (8), Moods (4)

- **Loop animations** (`anim`, optional `anim_speed`; period frames @30fps): `idle_breathe` (48), `walk` (24), `run` (16), `sneak` (36), `talk` (30), `talk_excited` (20), `argue` (18), `wave` (18), `laugh` (14), `cry` (22), `nod` (20), `shake_head` (20), `sit_idle` (48).
- **One-shot animations** (7): `jump_joy`, `shock_jump`, `punch`, `knockback`, `point_dramatic`, `power_up`, `bow`.
- **Static poses** (`pose`, optional `pose_end`): `relaxed`, `idle`, `hero_stand`, `walk_a`, `walk_b`, `run_a`, `run_b`, `punch`, `recoil`, `kneel`, `point`, `shock`, `crossed`.
- **Camera moves** (`cam_move`): `static`, `push_in`, `pull_out`, `pan_left`, `pan_right`, `orbit_subtle`, `impact_shake`, `handheld`.
- **Moods** (`mood`): `day`, `sunset`, `night`, `indoor`.

**Auto performance**: on multi-frame renders, `auto_blink` (default true unless `--stills-only`) blinks every ~78–100 frames for 3 frames; `talking: true` (default for `talk`/`talk_excited`/`argue`) cycles 3-frame `talk_a`/`talk_b` mouth flaps. Face updates run through `frame_change_pre`.

## Shot & Character Schema

`episode.json -> blender`:

```json
{
  "aspect": "9:16",
  "characters": {
    "hero": {"archetype": "kid", "hair": "hair_spiky", "eye_color": "dark", "accessories": [], "colors": {"skin": [0.95,0.8,0.68]}}
  },
  "shots": [{
    "id": "S1", "set": "set_town_street", "mood": "day", "duration": 4.0,
    "characters": [
      {"id": "hero", "pos": [0,0,0], "pos_end": [0,0,0], "yaw": 10, "yaw_end": 10,
       "face": "determined", "anim": "idle_breathe", "anim_speed": 1.0, "talking": true, "auto_blink": true}
    ],
    "props": [{"asset": "env_house_small", "pos": [-10,8,0], "yaw": 0, "scale": 1.0, "color": [0.9,0.9,0.9]}],
    "vfx": [{"asset": "vfx_heal_ring", "pos": [0,0,2.5], "scale": 1.0}],
    "cam_start": {"pos": [0,-10,4.2], "look": [0,0,3.4], "lens": 45, "fstop": 2.4},
    "cam_move": "push_in"
  }]
}
```

- **Shot timing**: if `plan.json` exists and a shot `id` matches a plan scene `id`, frames come from `floor(g0*fps)..ceil(g1*fps)`; otherwise shots pack sequentially using `duration` (default 2.0 s).
- **Character motion**: if `anim` names a valid clip it overrides `pose`/`pose_end`. `pos_end`/`yaw_end` keyframe movement. `archetype` on a shot character overrides the reusable definition for that shot.
- **Camera**: `cam_end` **takes precedence** over `cam_move` — if `cam_end` is present, camera interpolates `cam_start → cam_end`; otherwise `cam_move` preset is applied from `cam_start`. `fstop: 0` disables DoF.
- **Assets**: `props[].asset` starting with `env_` loads from `world.blend`; other prop assets (`prop_*`) and `vfx[].asset` load from `vfx.blend`. Characters/hair/accessories load from `rigs.blend`, set collection from `sets.blend`.
- Full schema: [`schemas/episode.schema.json`](../../../schemas/episode.schema.json).

## Renderer Commands

```bash
# Fast preview: one mid-shot still per shot -> <work>/stills/<shot_id>.jpg
blender --background --python tools/blender/render_blender.py -- --work episodes/<NN-slug> --stills-only

# Full animated frames -> <work>/frames/%06d.jpg (1080x1920 for 9:16)
blender --background --python tools/blender/render_blender.py -- --work episodes/<NN-slug> --samples 16

# Optional overrides
#   --aspect 9:16|16:9        (16:9 -> 1920x1080)
#   --scenes S1,S2            (shot IDs from blender.shots, NOT numeric 1,2)
```

- Default EEVEE samples: 24 (`--samples 16` for faster full renders).
- **Manual encode note**: if you want an MP4 straight from Blender frames (e.g. 16:9 long-form), encode manually:
  `ffmpeg -y -framerate 30 -start_number 0 -i <work>/frames/%06d.jpg -c:v libx264 -pix_fmt yuv420p -crf 18 <work>/renders/out.mp4`
- **16:9 caveat**: `tools/assemble.py` **only** outputs `1080x1920` and center-crops frames to 9:16; G6 expects `1080x1920`. For a true 16:9 deliverable, encode Blender's `1920x1080` frames separately rather than running `assemble.py`.

## Pre-Render 7-Point Gate

Before approving `--stills-only` previews, verify every shot against the 7-point anti-pattern gate (full checklist in [`docs/qa-gates.md`](../../../docs/qa-gates.md) and `templates/shot_card.md`): clean sightlines, grounded `Z=0` contact, silhouette/rim lighting separation, unobstructed in-world signs, caption safe-zone, shot variety, consistent stylized beveled assets.

## Caveats

- `vfx_fireball` has a linked child `vfx_fireball_core` in `vfx.blend`; the current `render_blender.py` does not automatically append the separate child (tracked in `docs/roadmap.md` P1-2). Do not reference `vfx_fireball_core` directly in manifest.
- Colors in `episode.json` are sRGB `0..1`; renderer converts with `c**2.2` — do not pre-linearize.
- Hair drop-ins in `assets/blender/hair/` take priority over built-in hair names; keep names distinct.
- `--stills-only` disables `auto_blink` by default; talking/lip-sync still requires multi-frame render.
