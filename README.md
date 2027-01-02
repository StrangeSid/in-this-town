# In This Town — Modular Story-Short Production System

**One-liner:** Deterministic, manifest-driven code + data pipeline for 9:16 *In This Town* vertical story shorts — standardised voice, audio, 3D assets, staging, and QA so models spend their effort on stories, staging, animation, and polish instead of rebuilding infrastructure.

> Extracted from the original production workspace as a standalone repository.

## Key specs

| Dimension | Spec |
|---|---|
| Output | 9:16 vertical, **1080×1920 @ 30 fps**, H.264 `yuv420p` (TV range; never `yuvj420p`), AAC 48 kHz 160 kbps |
| Loudness | **-14.0 ± 0.5 LUFS**, true peak **<= -1.0 dBTP**, LRA **<= 4.0 LU** |
| Runtime | Fast variants **~30–90 s**; classic shorts **up to 2:15**. Automated G1 hard gate: `<= 400` words and est. `<= 90.9 s` at 264 wpm (longer classics split or re-gate) |
| Voice | Local **Kokoro ONNX** only; tape-speed resample via FFmpeg `asetrate` (narrator `am_adam` `1.30×`, centroid rise `>= 1.15×`); average **252–267 wpm**; distinct voices for narrator vs characters |
| Visual backend | **Blender 5.x EEVEE** primary, driven by `episode.json -> blender`; Roblox Studio secondary/legacy; Three.js fallback |
| Assets | Pre-generated `.blend` packs: 8 archetypes, 8 hairs, 10 accessories, 21 world assets, 4 VFX + 4 props, 7 sets, 90 anime faces, 20 animation clips, 13 poses, 8 camera presets, 4 moods |
| Audio | Local procedural 13 SFX + 9 music beds; sidechain-ducked under voice; two-pass loudnorm |
| Captions | Burned-in lower-third; `pop` (1 word) or `chunk` (2–3 words); centered `(504, 1140)`, max width 820 px; stress/name/number yellow |
| Safe zone | `x = 120..888`, `y = 288..1248` (1080×1920) — clear of Shorts/Reels/TikTok UI chrome |
| QA | Automated **G1, G2, G4, G5, G6** + manual **G3** stills gate + 7-point pre-render gate + scene-by-scene final watch |

## Architecture at a glance

```mermaid
flowchart TD
  A["episode.json + audio/lines_txt"] --> B["gen_voice.py: Kokoro ONNX + tape speed"]
  B --> C["qa_transcribe.py: audio/words.json"]
  C --> D["build_plan.py: plan.json"]
  D --> E["gen_audio.py: 13 SFX + 9 beds"]
  D --> F["render_blender.py: stills/ then frames/"]
  A --> F
  E --> G["assemble.py: ducked mix + captions + H.264/AAC MP4"]
  F --> G
  G --> H["qa_gate.py: G1 G2 G4 G5 G6"]
  H --> I["G3 + 7-point gate + full scene-by-scene watch"]
  I --> J["renders/output_name delivered"]
```

## What is standardised

| Layer | Standard asset / contract | Location |
|---|---|---|
| Episode contract | `episode.json` schema, canonical `lines[]` mirrored to `audio/lines_txt/*.txt`, `plan.json` timing schema | [`schemas/`](schemas/), [`templates/`](templates/), [`episodes/_template/`](episodes/_template/) |
| Script | 11-beat rule-first clock, 5-beat arc, 7 twist types, endings/banned list, 30 s worked example | [docs/story-format.md](docs/story-format.md), [`templates/script.md`](templates/script.md), [`episodes/01-mini-tear-tax/`](episodes/01-mini-tear-tax/) |
| Voice | Kokoro casting presets + tape-speed rules + forced alignment + word timings | [`tools/gen_voice.py`](tools/gen_voice.py), [`tools/qa_transcribe.py`](tools/qa_transcribe.py), local `models/` weights |
| Audio | 13 procedural SFX, 9 music beds, sidechain ducking, two-pass `-14 LUFS` master | [`tools/gen_audio.py`](tools/gen_audio.py), [`tools/assemble.py`](tools/assemble.py) |
| Characters | `BouxR6` 7-bone rig, 8 archetypes, 8 hair meshes, 10 snap-on accessories, 20 animation clips, 13 static poses | [`assets/blender/rigs.blend`](assets/blender/rigs.blend), [`tools/blender/animations.py`](tools/blender/animations.py) |
| Faces | 90 anime face PNGs: 5 iris colors × 15 expressions + bandage variants (1024×1024 RGBA) | [`assets/blender/faces/`](assets/blender/faces/), [`tools/make_anime_faces.py`](tools/make_anime_faces.py) |
| World, VFX & sets | 21 world/building/prop assets, 4 VFX + 4 props, 7 staging sets | [`assets/blender/world.blend`](assets/blender/world.blend), [`vfx.blend`](assets/blender/vfx.blend), [`sets.blend`](assets/blender/sets.blend) |
| Camera & light | 8 camera presets, arbitrary `cam_start`/`cam_end`, 4 lighting moods, AgX + bloom + shallow DoF | [`tools/blender/render_blender.py`](tools/blender/render_blender.py) |
| Overlays | 5 deterministic 2D motion-graphics generators (currently manual/unwired) | [`tools/overlays.py`](tools/overlays.py), [`assets/blender/overlays_preview/`](assets/blender/overlays_preview/) |
| Legacy Studio | 28 legacy face PNGs, `robux_lib.lua` R6 helper, `stills.py` / `render.py` | [`faces/`](faces/), [`tools/luau/robux_lib.lua`](tools/luau/robux_lib.lua) |
| QA | G1–G6 runner + evidence files + onset contact sheet + 7-point anti-pattern gate | [`tools/qa_gate.py`](tools/qa_gate.py), [docs/qa-gates.md](docs/qa-gates.md) |
| Machine registry | Authoritative asset catalog (packs, names, anchors, presets) | [`assets/catalog.json`](assets/catalog.json) |

## Repository map

```text
in-this-town/
├── README.md                  # This overview
├── AGENTS.md                  # Operational rules for AI agents
├── Makefile                   # Convenience targets: new, validate, beat, test, voice, align, plan, audio, stills, render, assemble, qa
├── requirements.txt           # Python deps (kokoro-onnx, faster-whisper, soundfile, numpy, pillow)
├── .gitignore                 # Ignores .venv, models/, decoded/generated audio, frames, frames_final, renders/*.mp4, .tmp
├── .github/workflows/validate.yml  # CI: unit tests, manifest validation, beat check
├── scripts/                   # Episode scaffolding, manifest validator, beat checker, unit tests, list_external_assets.py
├── references/                # 8 distilled creator/site reference guides (see references/README.md)
├── docs/                      # Architecture, workflow, standards, story/audio/QA playbooks + roadmap + external-assets-catalog.md
├── skills/in-this-town/       # Agent skill + stage references (script, voice-and-audio, blender, camera-and-places, qa)
├── assets/
│   ├── README.md              # Asset pack notes
│   ├── catalog.json           # Authoritative machine asset registry
│   ├── external/              # sources.json + README.md (downloaded packs/ gitignored)
│   └── blender/               # rigs.blend, world.blend, vfx.blend, sets.blend, faces/, hair/, overlays_preview/
├── tools/                     # Pipeline CLIs (gen_voice, qa_transcribe, build_plan, gen_audio, assemble, qa_gate, ...)
│   ├── blender/               # animations.py, build_assets.py, render_blender.py
│   └── luau/robux_lib.lua      # Legacy Roblox Studio R6 helper
├── faces/                     # Legacy Roblox Studio face PNGs (m_/f_ × 14 expressions + screen_*)
├── schemas/                   # episode.schema.json, plan.schema.json
├── templates/                 # episode.json, script.md, script_template.md, shot_card.md, plan_example.json
└── episodes/
    ├── README.md              # Episode conventions
    ├── _template/             # Starting point for a new episode
    ├── 00-asset-catalog/      # Blender asset showcase episode + stills/
    ├── 00-anim-showcase/      # Animation showcase manifest
    └── 01-mini-tear-tax/      # Reference 30 s worked example ("apology bricks", 122 words / 18 lines)
```

Every episode lives in its own `episodes/<slug>/` folder: `episode.json`, `script.md`, `audio/lines_txt/`, generated `audio/lines/`, `audio/words.json`, `plan.json`, `audio/sfx/`, `audio/beds/`, `stills/`, `frames/`, `frames_final/`, `renders/<output_name>`, and `qa/`.

## Fast loop (5 steps)

```bash
# 0. Setup once
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
#    Provide local Kokoro weights: models/kokoro-v1.0.onnx + models/voices-v1.0.bin
#    Install Blender 5.x and FFmpeg/FFprobe.

# 1. Scaffold
make new SLUG=02-my-rule TITLE="In This Town: My Rule"     # or cp -R episodes/_template episodes/02-my-rule
E=episodes/02-my-rule

# 2. Script + validate (edit script.md, episode.json lines[], audio/lines_txt/*.txt)
make validate EPISODE=$E && make beat EPISODE=$E
.venv/bin/python tools/qa_gate.py --work "$E" --gates G1

# 3. Voice + forced alignment + timing plan
.venv/bin/python tools/gen_voice.py --work "$E" --samples   # optional audition
make voice EPISODE=$E && make align EPISODE=$E && make plan EPISODE=$E
.venv/bin/python tools/qa_gate.py --work "$E" --gates G2

# 4. SFX/beds + preview stills + polish (7-point gate) + final frames
make audio EPISODE=$E
make stills EPISODE=$E                                     # -> stills/<shot_id>.jpg
blender --background --python tools/blender/render_blender.py -- --work "$E" --samples 24

# 5. Assemble + QA + watch
make assemble EPISODE=$E
make qa EPISODE=$E
# Inspect qa/G6_line_onsets/onsets_sheet.png and watch renders/<output_name> scene-by-scene.
```

Notes: pass `EPISODE=...` explicitly to Make targets (the default is `episodes/01-mini-tear-tax`). `make render` uses `--samples 16` for faster iteration; use `--samples 24` for final delivery. For a fast preview-only pass, use `make stills` before rendering frames. Full flag reference: [docs/workflow.md](docs/workflow.md).

## Full stage table

| Stage | What happens | Command (direct) | Output | Gate |
|---|---|---|---|---|
| 0 Scaffold & manifest | Copy template; set slug/title/output/fps | `make new SLUG=<slug> TITLE="..."` or `cp -R episodes/_template episodes/<slug>` | `episode.json`, `script.md`, `shot_card.md`, `audio/lines_txt/` | Schema validation (`make validate`) + `make beat` |
| 1 Script | 11-beat script, lines, cast, scenes, shot cards | Edit `script.md`, `episode.json lines[]`, `audio/lines_txt/*.txt` | Locked lines | **G1** |
| 2 Voice | Kokoro TTS + tape resample | `.venv/bin/python tools/gen_voice.py --work <dir> [--samples]` | `audio/lines/<slug>.mp3` | Pitch/centroid check |
| 3 Alignment | Forced word timings | `.venv/bin/python tools/qa_transcribe.py --work <dir>` | `audio/words.json` | **G2** |
| 4 Plan | Global + per-place voice clock | `.venv/bin/python tools/build_plan.py --work <dir>` | `plan.json` | Plan schema |
| 5 SFX & beds | Procedural SFX + music beds | `.venv/bin/python tools/gen_audio.py --work <dir>` | `audio/sfx/*.wav`, `audio/beds/*.wav` | — |
| 6 Stage & animate | Blender EEVEE preview → frames (or Studio legacy) | `blender --background --python tools/blender/render_blender.py -- --work <dir> [--stills-only] [--scenes S1,S2]` | `stills/`, `frames/%06d.jpg` | **G3** + 7-point, **G4** |
| 7 Assemble | Ducking, loudnorm, cover-crop, captions, MP4 | `.venv/bin/python tools/assemble.py --work <dir>` | `audio/master.wav`, `renders/<output_name>` | **G5**, **G6** |
| 8 QA | Automated evidence + onset contact sheet | `.venv/bin/python tools/qa_gate.py --work <dir> --gates G1,G2,G4,G5,G6` | `qa/*` | All PASS |
| 9 Delivery | Scene-by-scene watch + sign-off | Human/agent visual review | Approved MP4 | End-to-end QA |

## Non-negotiable rules

1. **Manifest-first:** one `episode.json` per episode; keep `lines[].text` byte-equivalent to `audio/lines_txt/<slug>.txt`; no hardcoded episode data in shared tools.
2. **Voice is the clock + Rule #285:** local Kokoro TTS only; fast, punchy tape-speed delivery (`am_adam` `1.30×`, centroid rise `>= 1.15×`); distinct voices for narrator vs characters; never ship slow/default TTS; verify rendered rate and pitch.
3. **Visual character identity (Rule #284):** every character has a fixed signature look; main/recurring characters are consistently distinguishable from background extras; no name overlays.
4. **Safe zone & delivery spec:** faces/signs inside `x=120..888`, `y=288..1248`; captions at `(504, 1140)`, max 820 px; 1080×1920 @ 30 fps, H.264 `yuv420p` TV range, AAC 48 kHz, `-14 ± 0.5 LUFS`, TP `<= -1.0 dBTP`, LRA `<= 4.0`.
5. **Pre-render gate:** pass the 7-point anti-pattern checklist on `--stills-only` previews before full renders ([docs/qa-gates.md](docs/qa-gates.md)).
6. **Zero-skip end-to-end QA (Rule #286):** fix every gate FAIL, inspect the onset sheet, and watch the final MP4 scene-by-scene — confirm every scripted scene/line is present and pacing matches the reference before delivery.
7. **Usage lock (Rule #283):** one active worker per `episodes/<slug>/`; confirm ownership before editing shared `tools/`, `schemas/`, `templates/`, `assets/` or regenerating `.blend` packs; never consume another worker's in-progress outputs.
8. **Standardised assets & no debug flags in delivery:** use catalogued rigs/sets/props/faces/overlays; never raw un-beveled cubes; never deliver with `--no-duck`, `--allow-partial`, `--skip-captions`, or preview-only samples.

## Documentation map

| Doc | Read when |
|---|---|
| [docs/architecture.md](docs/architecture.md) | Module map, dependency graph, manifest/plan contracts, concurrency model |
| [docs/workflow.md](docs/workflow.md) | Setup, exact stage commands/flags, outputs, safe zone, delivery specs |
| [docs/story-format.md](docs/story-format.md) | Writing scripts: arcs, 11-beat clock, rules, twists, endings, line contract |
| [docs/asset-standard.md](docs/asset-standard.md) | All standard assets, names, anchors, animations, poses, cameras, meters, safe regeneration |
| [docs/animation-and-cinematography.md](docs/animation-and-cinematography.md) | Performance, clips, camera/lens/DoF, shot grammar, lighting, 7-point gate, anti-patterns |
| [docs/voice-and-audio.md](docs/voice-and-audio.md) | Kokoro casting, tape/centroid math, alignment, plan clock, SFX/beds/mix, captions, troubleshooting |
| [docs/qa-gates.md](docs/qa-gates.md) | G1–G6 criteria, evidence, 7-point gate, delivery check, sign-off template |
| [docs/iteration-playbook.md](docs/iteration-playbook.md) | Fast change→command→gate matrix, previews/targeted renders, recovery, hygiene |
| [docs/agent-playbook.md](docs/agent-playbook.md) | Agent roles, load-stage routing, focus checklist, handoff templates, lock protocol |
| [docs/research-benchmarks.md](docs/research-benchmarks.md) | Evidence-based targets and scorecard vs measured reference |
| [references/README.md](references/README.md) | 8 distilled creator/site reference guides: winning patterns, hooks, staging recipes, blueprints |
| [docs/external-assets-catalog.md](docs/external-assets-catalog.md) | Verified CC0 external animated packs + gated-source policy (never bypass CAPTCHAs/anti-bot/login walls) |
| [docs/roadmap.md](docs/roadmap.md) | Known gaps, P0/P1/P2 refactors and acceptance criteria |

Known implementation gaps (legacy Ep1 scene-ID coupling, 16:9 encode path, unwired overlays, manual G3) are tracked with acceptance criteria in [docs/roadmap.md](docs/roadmap.md).
