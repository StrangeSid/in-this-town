# Episode 02 — Speedster Castle Evacuation (QSBL-001)

Quicksilver-inspired bullet-time castle rescue scene in **Blender 5.3.1 EEVEE**, built on the standardized `in-this-town` v2 `BouxR6` rigs, `set_great_hall` + `set_grass_stage` sets, and `world.blend` / `vfx.blend` assets.

## Deliverables (outside repo)

Rendered outputs live outside git in:
`/Users/sid/.gemini/antigravity/brain/b56a8c8b-9b13-4c72-a8ea-ee636f579aa7/speedster-samples/blender/`

- `speedster_blender.mp4` — 1920×1080, 30 fps, H.264 `yuv420p`, 10.0s (300 frames) + Wonderhop HUD overlays
- `sheet_speedster_blender.png` — 4×3 contact sheet of 12 key beats (`f010, f044, f055, f062, f088, f128, f168, f208, f228, f238, f258, f288`)
- `timing.json` — exact Blender EEVEE wall-clock render timing, sec/frame, engine/GPU/sample config, and `ffprobe` verification

## Scene & Beat Structure

- **Scene 1 (`Hall_Blast_BulletTime`, spec frames `0..251`, `set_great_hall`)**:
  - `0..41`: Warm golden Calm Hall establishing push-in (`dad`, `grandma`, `girl`, `kid`, `dog`, `speedster`)
  - `42..53`: Explosion flash (`vfx_fireball`, fire wall plumes, floor blast cracks, shockwave dome/rings, 26+ blasting debris)
  - `54..55`: Crisp cyan-white 2-frame snap flash + radial speedlines
  - `56..233`: Cool silver-cyan bullet-time hall vs blazing amber-orange fireball/fire wall; double-shell Fresnel shockwave dome creeping `0.05×`; 3 concentric rings; 20+ frozen debris + `dad`'s floating mug & amber droplets; `speedster` silver-cyan ribbon trails saving dog, kid, girl, dad & grandma; foreground chair depth framing on Save 2; ultra-low under-debris sweep `z≈1.6..1.8` under flying timber/books; figure-8 trails & crane pull-back on empty hall
  - `234..251`: Warm snap flash + high-angle crane pull-back as explosion rips through the empty hall (`"TIME."`)
- **Scene 2 (`Outside_Payoff`, spec frames `252..299`, `set_grass_stage`)**:
  - Sunny golden grass lawn with a procedural stone castle hall facade (battlements, twin towers, royal crimson/gold banners, glowing archway, smoking ruins breach) + deep amber-orange fireball & billowing smoke rising behind; wide lawn establishing (`f258`) pushing in smoothly to tight medium hero portrait on `speedster` (`f288`, unobstructed `hero_stand` smirk + `hero_emblem`), all 5 rescued characters blinking/stunned on lawn (`dad` clutching his burnished gold goblet), live `CASTLE LAWN | 08.40s -> 09.96s` HUD timer.

## Programmatic Gates

`--mode preview` runs automated screen-bounds (`world_to_camera_view`) checks on all required subjects (`f088`, `f128`, `f168`, `f208`, `f228`, `f238`, `f258`, `f288`) and a `f258` vs `f288` pixel mean-abs-diff gate (`> 15.0`) before rendering the 12-beat check sheet.

## Reproducing

```bash
# Full pipeline (orchestrates Blender Scene 1 + Scene 2 + host-Python Wonderhop HUD + ffmpeg encode + sheet + timing.json)
/Users/sid/Documents/proj/robux/.venv/bin/python episodes/02-speedster-castle/build_and_render.py --mode all --samples 16 --cleanup

# Fast 12-beat visual check + programmatic gate into /tmp/qsbl_check2/
/Users/sid/Documents/proj/robux/.venv/bin/python episodes/02-speedster-castle/build_and_render.py --mode preview --samples 16
```

Notes:
- Reuses `tools/blender/render_blender.py` and `tools/blender/animations.py` read-only without modifying shared tools or `.blend` packs.
- Host `.venv/bin/python` handles Pillow/Wonderhop HUD compositing (`tools/overlays.py` tokens/helpers), 4×3 contact sheet assembly, and `ffprobe` verification.
