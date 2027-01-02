---
name: in-this-town
description: Produce "In This Town" Roblox-style vertical story shorts (1080x1920, 30 fps) from script brief to QA-verified MP4 using manifest-driven Blender EEVEE (primary), Roblox Studio (secondary), and local Kokoro audio tools.
---

# In This Town — Production Skill

Follow this skill when creating, revising, or QA-checking an episode in `episodes/<NN-slug>/`.
Load **only** the reference file for the stage you are actively working on.

## Stage Routing

| Stage | Docs / Reference | Primary Tools / Assets |
|---|---|---|
| Brief, script, beats, pacing, hook/twist | `docs/story-format.md` + `templates/script.md` + `references/script.md` | `templates/script_template.md`, `scripts/beat_check.py` |
| Voice, TTS, alignment, SFX, beds, ducking | `docs/voice-and-audio.md` + `references/voice-and-audio.md` | `tools/gen_voice.py`, `tools/qa_transcribe.py`, `tools/build_plan.py`, `tools/gen_audio.py` |
| Blender assets, animation, cinematography (Primary) | `docs/asset-standard.md` + `docs/animation-and-cinematography.md` + `references/blender.md` + `assets/catalog.json` | `tools/blender/build_assets.py`, `tools/blender/animations.py`, `tools/blender/render_blender.py`, `tools/make_anime_faces.py`, `tools/overlays.py` |
| Roblox Studio sets & stills (Secondary) | `references/camera-and-places.md` | `tools/stills.py`, `tools/render.py`, `tools/studio_client.py`, `tools/make_faces.py`, `tools/luau/robux_lib.lua` |
| QA, render assembly, delivery | `docs/qa-gates.md` + `docs/workflow.md` + `references/qa.md` | `tools/qa_gate.py`, `tools/assemble.py`, `tools/render.py`, `templates/shot_card.md` |
| Creative / staging / hook refs | `references/README.md` (8 distilled guides: patterns, hooks, staging recipes, blueprints) | — |
| External animated packs | `docs/external-assets-catalog.md` + `assets/external/sources.json` (verified CC0 packs; never bypass gated sources — no CAPTCHA/anti-bot/login-wall bypass) | `scripts/list_external_assets.py` (`make external`) |

## Non-Negotiable Rules

1. **Manifest-driven & validated**: Every episode lives in `episodes/<NN-slug>/episode.json` (plus `audio/lines_txt/<slug>.txt`). Shared `assets/` packs and `tools/` are read-only per episode. Run `python3 scripts/validate_episode.py <episode>` before rendering.
2. **Voice is clock**: Generate and align all voice lines (`tools/gen_voice.py` → `tools/qa_transcribe.py` → `tools/build_plan.py`) **before** locking shot durations or rendering frames. Shot timing comes from `plan.json`.
3. **Local Kokoro only, signature pacing**: Synthesize with local `kokoro-onnx` models (no cloud TTS). Narrator uses `am_adam` at `1.30x` tape speed (pitch-rising FFmpeg `asetrate`, never `atempo`), verified by spectral centroid rise `>= 1.15x` over raw TTS. Target average `252–267 wpm`, zero internal gaps `>= 0.80 s`. Use distinct narrator versus character voices (`am_puck`, `af_nicole`, `bm_george`, `am_michael`).
4. **Script budget (G1)**: Total lines `<= 400` words and estimated runtime `<= 90.9 s` at 264 wpm (`4.4 w/s`); open with `"In this town, …"`; every line must be showable.
5. **Universal safe zone**: Keep faces, props, signs, and captions inside `x = 120..888`, `y = 288..1248` on `1080x1920`. Captions center at `(504, 1140)`, max width `820 px`.
6. **Broadcast-clean delivery**: Final MP4 must be `1080x1920`, `30 fps`, H.264 `yuv420p` (TV range, never `yuvj420p`), AAC `48 kHz`, integrated `-14.0 ± 0.5 LUFS`, true peak `<= -1.0 dBTP`, `LRA <= 4.0 LU`, with music ducked under voice.
7. **Zero-skip QA**: Run `tools/qa_gate.py --work <episode> --gates G1,G2,G4,G5,G6` and fix every `FAIL`. Visually inspect `qa/G6_line_onsets/onsets_sheet.png` **and** watch every scene/line of the final cut scene by scene (confirm every scripted line made it in, pacing matches, no missing/failed renders).
8. **Visual character identity**: Give each recurring character a fixed signature look (hair, eye color, accessories, palette) and keep main/recurring characters visually distinct from background NPCs. Identify characters visually — **no name overlays**.
9. **Shared-resource lock protocol**: Multiple agents may share assets/packs/outputs. Never consume, modify, or regenerate a shared `.blend`, face pack, audio file, or render while another agent may be using it; confirm assigned assets before touching them.
