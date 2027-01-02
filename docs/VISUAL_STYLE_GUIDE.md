# Visual Style Guide v2 — Robux Studs, Layered Anime & Overlay System

Authoritative machine registry: [`assets/catalog.json`](../assets/catalog.json) · Detailed packs: [asset-standard.md](asset-standard.md) · Staging/kinetics: [animation-and-cinematography.md](animation-and-cinematography.md) · Gates: [qa-gates.md](qa-gates.md) · Validator: [`scripts/validate_episode.py`](../scripts/validate_episode.py).

## Scale & Color Contract

- **Units:** `robux_studs` (`nominal_meters_per_unit: 0.3435`), Z-up, origin ground-center `Z = 0`.
- **Reference height:** `guy` = `5.24u` bare (`5.60u` with hair).
- **Grounding furniture:** `seat_top_z = 1.25u`, `table_top_z = 2.50u`, `table_underside_z = 2.35u` (seated thigh top clears by `0.12u`).
- **Exact `scale_table`:** 31 canonical asset dimensions (`env_*`, `vfx_*`, `prop_*`) live in `catalog.json -> scale_table` and must equal `TARGET_DIMS` in [`tools/blender/build_assets.py`](../tools/blender/build_assets.py).
- **Color transfer:** manifest colors stay sRGB `0..1`; shaders convert with exact piecewise `IEC-61966-2-1` (not `c**2.2`).

## Characters, Tiers & Outfits

- **Uniform archetype scales** (zero non-uniform shear): `guy 1.00`, `girl 0.94`, `dad 1.08`, `mom 0.97`, `grandpa 0.93`, `grandma 0.90`, `kid 0.74` (`head_scale 1.14`), `baby 0.48` (`head_scale 1.30`).
- **Tiers (`blender.characters.<id>.tier`):** `lead`, `support`, `crowd`. `crowd` uses the muted simplified `BouxR6_Crowd` rig (Rule #284: leads/support stay visually distinct from crowd).
- **Outfits:** 8 clothing print templates in `assets/blender/outfits/*.png`: `tee`, `jacket_open`, `blazer_tie`, `hoodie`, `uniform`, `cardigan`, `onesie`, `hero_emblem`. Optional `short_sleeve: true` swaps lower sleeve/cuff to skin.
- **Character color/facial fields:** `brow_color` (RGB), `colors.shoe` (plus existing keys), `bandage`, `hide_lapels`.

## Layered Faces v2

- **4-layer compositor** ([`tools/blender/face_compositor.py`](../tools/blender/face_compositor.py)) Z-order: under-FX (`dread_shadow`, `blush`) → eyes → tinted brows → `bandage` → mouth → over-FX (`tears_well`, `tears_stream`, `sweat_drop`).
- **Layer atlas (`assets/blender/faces/layers/`):** 7 `base_brows`, 50 `eyes` (5 colors × 10 states), 11 `mouth`, 6 `fx`.
- **v2 presets (14):** `neutral`, `determined`, `smile`, `smirk`, `grin`, `angry`, `shout`, `shocked`, `worried`, `sad`, `cry`, `wince`, `ko`, `power`; legacy aliases `blink`, `talk_a`, `talk_b` remain valid.
- **Legacy atlas:** all 90 `<color>_<expr>[_bandage].png` PNGs preserved in `assets/blender/faces/`.
- **Runtime cache:** `assets/blender/faces/cache/` (gitignored) keyed by deterministic SHA-1 of color/4-layer FaceKey/brow tint.

## VFX, Sets & Overlays

- **VFX (6):** `vfx_fireball`, `vfx_heal_ring`, `vfx_lightning`, `vfx_smoke_puff`, `vfx_beam` (`1.2×12.0×1.2u`, extends `-Y` from emitter origin), `vfx_impact_burst` (`4.6×0.6×4.6u`, faces `-Y`) + 4 story props.
- **Overlay primitives (8):** `charge_bar`, `hit_counter`, `price_badge`, `ranking_card`, `chapter_tag`, `speedlines_radial`, `speedlines_horiz`, `impact_flash`.
- **Episode overlays:** top-level `overlays[]` (required `type`; optional `scene`, `t0`/`t1`, `abs_t0`/`abs_t1`, `start_frame`/`end_frame`, `vs_pair`). Overlapping HUD intervals warn unless **both** cues set `"vs_pair": true`. No face overlap; max one focal HUD at a time.
- **Previews:** 8 RGBA PNGs at `1080×1920` in `assets/blender/overlays_preview/`, composited before captions by `assemble.py`.

## Choreography Macros (WP3)

- Declared under `blender.shots[].choreography[]` (alias `choreo[]`), required `type` + integer `at_frame >= 0`; `actor` required for rig macros.
- **Six macros (`catalog.choreography_macros`):** `power_charge` (18f coil → 4f burst → hold), `beam_cast` (12f gather → 3f thrust → 4f beam → 6f bloom → 15f recoil), `heal_pulse` (6f open → 18f ring rise), `impact_double_flash` (4f hit-stop → 6f knockback + `white_double` flash), `price_reveal` (1f snap or 10f pop + 12f shine), `counter_step` (8f steps + 20f hold, `HEAL_MINT → ALERT_CORAL`).
- **Grounding:** `sit_idle` at `Leg.L/R -90°` with `seat_top_z = 1.25u` gives `root_z = -0.26u` (flush on seats); `shake_head` twists spine/head on local `Y` (yaw), never `Z`. Face timelines preserve base brow state through blink/talk; choreography face overrides merge before final timeline build.

## Aspect & Gallery

- 9:16 (`1080×1920`) default and 16:9 (`1920×1080`) supported by renderer/assembly/overlays.
- Self-contained asset gallery: `python3 scripts/build_asset_gallery.py --out <outside-repo>/index.html` — zero `loading="lazy"`, zero `file://`, every `<img>` embeds `data:image/`.
